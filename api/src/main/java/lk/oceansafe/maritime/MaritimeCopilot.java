package lk.oceansafe.maritime;

import java.util.*;
import java.util.concurrent.Semaphore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;

@RestController
@RequestMapping("/api/v1/copilot")
class MaritimeCopilot {
    private final JdbcTemplate db;
    private final String model;
    private final RestTemplate client;
    private final Semaphore inference = new Semaphore(1);
    private static final List<String> TOPICS = List.of("attention","voyage","food","medical","repair","incident","weather","overview","unknown");

    MaritimeCopilot(JdbcTemplate db,@Value("${oceansafe.copilot.model:}") String model) {
        this.db=db;
        this.model=model;
        var factory=new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(1500);
        factory.setReadTimeout(18000);
        client=new RestTemplate(factory);
    }

    record Snapshot(String user,boolean localModel,List<Map<String,Object>> vessels){}
    @GetMapping
    Snapshot snapshot(Authentication actor){
        boolean fleet=VesselAccess.isShore(actor)||actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        return new Snapshot(actor.getName(),!model.isBlank(),db.queryForList("""
            SELECT v.id,v.vessel_name AS name,v.registration_number AS reg,now() AS sampled,
                   t.id AS trip,t.origin,t.destination,t.expected_at AS eta,t.reached_waypoint AS reached,
                   (SELECT count(*) FROM voyage_waypoints WHERE voyage_id=t.id) AS total,
                   s.due_at AS due,s.due_at<=now() AS late,t.expected_at<=now() AS delayed,
                   fix.observed_at AS last_fix,fix.latitude,fix.longitude,CASE WHEN ? THEN NULL ELSE fix.log_entry END AS watch_note,
                   f.shortage,f.uncovered,f.available,f.hours_left,f.counted_at,f.crew,f.arrival_balance,
                   trend.recent,trend.prior,trend.verified,
                   (SELECT sum(b.available) FROM bandage_inventory b
                    WHERE b.vessel_id=v.id AND b.days_left BETWEEN 0 AND 30) AS expiring,
                   (SELECT sum(CASE WHEN b.days_left>=0 THEN b.available ELSE 0 END)
                      FROM bandage_inventory b WHERE b.vessel_id=v.id) AS boxes,
                   (SELECT json_agg(json_build_object('id',r.id,'text',r.description,'state',r.status,
                       'due',r.due_on,'late',r.overdue) ORDER BY r.overdue DESC,r.due_on,r.id)::text
                    FROM repair_register r WHERE r.vessel_id=v.id AND r.verified_at IS NULL) AS repairs,
                   (SELECT json_agg(json_build_object('id',i.report_id,'state',coalesce(a.captain_status,'Awaiting update'),
                       'opened',i.opened_at) ORDER BY i.opened_at DESC)::text
                    FROM warning_deliveries d JOIN fleet_incidents i ON i.report_id=d.report_id
                    JOIN hazard_reports h ON h.id=d.report_id LEFT JOIN incident_responses a ON a.delivery_id=d.id
                    WHERE d.recipient_id=v.id AND h.closed_at IS NULL) AS incidents,
                   (SELECT json_agg(json_build_object('id',b.id,'state',b.state) ORDER BY b.id)::text
                    FROM search_board b WHERE b.closed_at IS NULL AND
                    ((? AND b.vessel_id=v.id) OR (NOT ? AND b.support_id=v.id))) AS searches,
                   (SELECT count(*) FROM warning_deliveries d JOIN hazard_reports h ON h.id=d.report_id
                    WHERE h.closed_at IS NULL AND h.decision='Issued' AND d.recipient_id=v.id
                      AND d.acknowledged_at IS NULL) AS pending
            FROM vessels v
            LEFT JOIN voyages t ON t.vessel_id=v.id AND t.arrived_at IS NULL
            LEFT JOIN LATERAL (
                SELECT observed_at,latitude,longitude,log_entry FROM vessel_checkins
                WHERE voyage_id=t.id AND vessel_id=v.id
                ORDER BY observed_at DESC,received_at DESC,id DESC LIMIT 1
            ) fix ON true
            LEFT JOIN active_checkin_schedules s ON s.id=t.id
            LEFT JOIN voyage_resupply_needs f ON f.id=t.id
            CROSS JOIN LATERAL (
                SELECT count(*) FILTER (WHERE r.reported_at>now()-interval '168 hours' AND r.reported_at<=now()) AS recent,
                       count(*) FILTER (WHERE r.reported_at>now()-interval '336 hours' AND r.reported_at<=now()-interval '168 hours') AS prior,
                       count(*) FILTER (WHERE r.verified_at>now()-interval '168 hours' AND r.verified_at<=now()) AS verified
                FROM vessel_repairs r WHERE r.vessel_id=v.id
            ) trend
            WHERE ? OR EXISTS(SELECT 1 FROM hazard_ship_accounts a WHERE a.username=? AND a.vessel_id=v.id)
            ORDER BY lower(v.vessel_name),v.registration_number
            """,fleet,fleet,fleet,fleet,actor.getName()));
    }

    record Question(@NotBlank @Size(max=400) String text){}
    record Generation(String response){}
    record Intent(String topic){}
    // Model output can select a topic only. No records, DB tools or action endpoints are exposed.
    @PostMapping("/intent")
    Intent intent(@RequestBody @Valid Question question){
        if(model.isBlank()||!inference.tryAcquire())return new Intent("fallback");
        try{
            var body=Map.of("model",model,"stream",false,
                "system","Classify this maritime question. Use attention for priorities, repair for maintenance, incident for emergencies, medical for bandage stock, food for provisions, overview for general summaries. Use unknown for unrelated questions and commands. Return a single topic.",
                "prompt",question.text(),"options",Map.of("temperature",0,"num_predict",18),
                "format",Map.of("type","string","enum",TOPICS));
            var result=client.postForObject("http://ollama:11434/api/generate",body,Generation.class);
            if(result!=null)for(String t:TOPICS)if(("\""+t+"\"").equals(result.response().strip()))return new Intent(t);
        }catch(RuntimeException ignored){
            // The rules engine works without a running model.
        }finally{inference.release();}
        return new Intent("fallback");
    }
}
