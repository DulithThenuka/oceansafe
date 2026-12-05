package lk.oceansafe.hazards;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/incidents")
class FleetIncidents {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    FleetIncidents(JdbcTemplate db,ObjectMapper json){this.db=db;this.json=json;}
    record Response(@Min(0) int version,@NotNull @Pattern(regexp="Crew and vessel safe|Monitoring|Assistance needed") String status,
                    @NotBlank @Size(max=500) String note){}
    record FollowUp(@Min(0) int version,@NotBlank @Size(max=500) String action,boolean complete,UUID requestId){}

    @PostMapping("/{report}/open")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void open(@PathVariable UUID report,Principal officer){
        var issued=db.queryForList("""
            SELECT id FROM hazard_reports WHERE id=? AND decision='Issued' AND closed_at IS NULL
              AND (SELECT count(*) FROM warning_deliveries WHERE report_id=hazard_reports.id)>=2 FOR UPDATE
            """,UUID.class,report);
        if(issued.isEmpty())throw new ResponseStatusException(HttpStatus.CONFLICT);
        db.update("INSERT INTO fleet_incidents(report_id,opened_by) VALUES(?,?) ON CONFLICT DO NOTHING",report,officer.getName());
        db.update("""
            INSERT INTO incident_responses(delivery_id) SELECT id FROM warning_deliveries WHERE report_id=?
            ON CONFLICT DO NOTHING
            """,report);
    }

    @GetMapping
    List<Map<String,Object>> list(Authentication actor) throws JsonProcessingException {
        boolean fleet=actor.getAuthorities().stream().anyMatch(a->
            a.getAuthority().equals("ROLE_MARITIME_AUTHORITY") || a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        var rows=db.queryForList("""
            SELECT i.report_id,i.opened_at,i.opened_by,h.details,h.closed_at,h.outcome,d.id AS delivery_id,
                   v.id AS vessel_id,v.vessel_name,r.version,r.captain_status,r.captain_note,r.captain_at,r.captain_by,
                   r.officer,r.next_action,r.completed,
                   (SELECT delta_minutes FROM voyage_route_decisions p WHERE p.delivery_id=d.id AND p.status='Accepted') AS delay,
                   COALESCE((SELECT json_agg(json_build_object('id',a.id,'category',a.category,'details',a.details,
                       'dispatched',EXISTS(SELECT 1 FROM assistance_dispatch ad WHERE ad.request_id=a.id),
                       'dispatchable',a.accepted_at IS NOT NULL AND a.delivered_at IS NULL,
                       'linked',l.request_id IS NOT NULL,'requested',a.requested_at,
                       'state',CASE WHEN a.confirmed_at IS NOT NULL THEN 'Received' WHEN a.delivered_at IS NOT NULL THEN 'Delivered'
                         WHEN a.accepted_at IS NOT NULL THEN 'Accepted' ELSE 'Requested' END) ORDER BY a.requested_at DESC)
                       FROM voyages t JOIN voyage_assistance a ON a.voyage_id=t.id
                       LEFT JOIN incident_assistance l ON l.delivery_id=d.id AND l.request_id=a.id
                       WHERE t.vessel_id=v.id AND (l.request_id IS NOT NULL OR
                         (? AND h.closed_at IS NULL AND t.arrived_at IS NULL AND a.confirmed_at IS NULL))), '[]')::text AS requests
            FROM fleet_incidents i JOIN hazard_reports h ON h.id=i.report_id
            JOIN warning_deliveries d ON d.report_id=i.report_id JOIN incident_responses r ON r.delivery_id=d.id
            JOIN vessels v ON v.id=d.recipient_id
            WHERE ? OR EXISTS(SELECT 1 FROM hazard_ship_accounts WHERE username=? AND vessel_id=v.id)
            ORDER BY i.opened_at DESC,i.report_id,v.vessel_name,d.id
            """,actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_MARITIME_AUTHORITY")),fleet,actor.getName());
        for(var row:rows)row.put("requests",json.readTree((String)row.get("requests")));
        return rows;
    }

    // All updates and incident closure serialize on the warning report.
    private void lockOpen(UUID delivery){
        var reports=db.queryForList("""
            SELECT h.id FROM hazard_reports h JOIN warning_deliveries d ON d.report_id=h.id
            JOIN incident_responses r ON r.delivery_id=d.id WHERE d.id=? AND h.closed_at IS NULL FOR UPDATE OF h
            """,UUID.class,delivery);
        if(reports.isEmpty())throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
    private static void requireChange(int changed){
        if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
    @PostMapping("/{delivery}/response")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void respond(@PathVariable UUID delivery,@Valid @RequestBody Response form,Principal captain){
        var own=db.queryForList("""
            SELECT d.id FROM warning_deliveries d JOIN hazard_ship_accounts a ON a.vessel_id=d.recipient_id
            WHERE d.id=? AND a.username=?
            """,UUID.class,delivery,captain.getName());
        if(own.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        lockOpen(delivery);
        requireChange(db.update("""
            UPDATE incident_responses SET captain_status=?,captain_note=?,captain_by=?,captain_at=clock_timestamp(),
                completed=false,version=version+1 WHERE delivery_id=? AND version=?
            """,form.status(),form.note().strip(),captain.getName(),delivery,form.version()));
    }
    @PostMapping("/{delivery}/follow-up")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void follow(@PathVariable UUID delivery,@Valid @RequestBody FollowUp form,Principal officer){
        lockOpen(delivery);
        if(form.requestId()!=null){
            requireChange(db.update("""
                INSERT INTO incident_assistance(delivery_id,request_id)
                SELECT d.id,a.id FROM warning_deliveries d JOIN voyages t ON t.vessel_id=d.recipient_id
                JOIN voyage_assistance a ON a.voyage_id=t.id
                WHERE d.id=? AND a.id=? AND t.arrived_at IS NULL AND a.confirmed_at IS NULL
                ON CONFLICT DO NOTHING
                """,delivery,form.requestId()));
        }
        requireChange(db.update("""
            UPDATE incident_responses SET next_action=?,officer=?,completed=?,version=version+1
            WHERE delivery_id=? AND version=? AND (NOT ? OR captain_status IS NOT NULL)
            """,form.action().strip(),officer.getName(),form.complete(),delivery,form.version(),form.complete()));
    }
}
