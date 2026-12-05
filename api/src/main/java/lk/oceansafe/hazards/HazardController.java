package lk.oceansafe.hazards;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/hazards")
class HazardController {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final boolean firstEnabled;
    private final boolean secondEnabled;
    HazardController(JdbcTemplate db, ObjectMapper json,
        @org.springframework.beans.factory.annotation.Value("${ship.captain.password:}") String firstPassword,
        @org.springframework.beans.factory.annotation.Value("${ship.second.captain.password:}") String secondPassword) {
        this.db = db;
        this.json = json;
        firstEnabled = !firstPassword.isBlank();
        secondEnabled = !secondPassword.isBlank();
    }

    record Report(@NotNull UUID id, @NotNull @PastOrPresent Instant observedAt,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
        @NotBlank @Size(max=1000) String details) {}
    record Review(@NotNull @Pattern(regexp="Issued|Dismissed") String decision,
                  @NotBlank @Size(max=500) String note, @Size(max=100) Set<@NotNull UUID> recipients) {}

    @GetMapping("/nearby")
    List<Map<String,Object>> nearby(@RequestParam double latitude,@RequestParam double longitude) {
        if(!Double.isFinite(latitude) || Math.abs(latitude)>90 ||
           !Double.isFinite(longitude) || Math.abs(longitude)>180)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return db.queryForList("""
            SELECT v.id,v.vessel_name,v.registration_number,c.observed_at,
                   ST_Distance(ST_SetSRID(ST_MakePoint(?,?),4326)::geography,
                               ST_SetSRID(ST_MakePoint(c.longitude::float8,c.latitude::float8),4326)::geography)/1852 AS miles,
                   c.observed_at BETWEEN now()-interval '6 hours' AND now() AS recent,
                   EXISTS(SELECT 1 FROM hazard_ship_accounts a WHERE a.vessel_id=v.id
                     AND ((a.username='captain' AND ?) OR (a.username='captain2' AND ?))) AS receiving
            FROM vessels v LEFT JOIN LATERAL (
                SELECT latitude,longitude,observed_at FROM vessel_checkins WHERE vessel_id=v.id
                ORDER BY observed_at DESC,received_at DESC,id LIMIT 1
            ) c ON true ORDER BY miles NULLS LAST,v.vessel_name,v.id
            """,longitude,latitude,firstEnabled,secondEnabled);
    }

    @GetMapping
    List<Map<String,Object>> list(Authentication actor) throws JsonProcessingException {
        boolean shore = actor.getAuthorities().stream().anyMatch(a ->
            a.getAuthority().equals("ROLE_MARITIME_AUTHORITY"));
        var reports = db.queryForList("""
            SELECT h.id,COALESCE(s.vessel_name,'USGS earthquake') AS source,h.usgs_event_id,h.details,h.latitude,h.longitude,h.observed_at,h.received_at,
                   h.decision,h.review_note,h.reviewed_by,h.reviewed_at,h.closed_at,h.closed_by,h.outcome,
                   COALESCE((SELECT json_agg(json_build_object('id',c.vessel_id,'name',c.vessel_name,
                       'fix',c.fix_at,'miles',c.miles,'recent',c.recent) ORDER BY c.vessel_name)
                     FROM hazard_candidates c WHERE c.report_id=h.id AND ?
                     AND ((c.username='captain' AND ?) OR (c.username='captain2' AND ?))), '[]')::text AS candidates,
                   COALESCE((SELECT json_agg(json_build_object('id',d.id,'name',v.vessel_name,'miles',d.distance_nm,
                       'followUpComplete',(SELECT completed FROM incident_responses WHERE delivery_id=d.id),
                       'routeStart',d.route_start,'routeEnd',d.route_end,
                       'acknowledged',d.acknowledged_at,'actions',COALESCE((SELECT json_agg(json_build_object(
                           'id',w.id,'description',w.description,'assignedBy',w.assigned_by,
                           'completedBy',w.completed_by,'completedAt',w.completed_at) ORDER BY w.assigned_at,w.id)
                           FROM warning_actions w WHERE w.warning_id=d.id),'[]')) ORDER BY v.vessel_name)
                     FROM warning_deliveries d JOIN vessels v ON v.id=d.recipient_id
                     WHERE d.report_id=h.id AND (? OR d.recipient_id=a.vessel_id)), '[]')::text AS deliveries
            FROM hazard_reports h LEFT JOIN vessels s ON s.id=h.source_id
            LEFT JOIN hazard_ship_accounts a ON a.username=?
            WHERE ? OR h.source_id=a.vessel_id OR EXISTS(SELECT 1 FROM warning_deliveries d
                WHERE d.report_id=h.id AND d.recipient_id=a.vessel_id)
            ORDER BY h.received_at DESC,h.id
            """,shore,firstEnabled,secondEnabled,shore,actor.getName(),shore);
        for (var report : reports) {
            for (String field : List.of("candidates","deliveries"))
                report.put(field, json.readTree((String) report.get(field)));
        }
        return reports;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void submit(@Valid @RequestBody Report r, Authentication actor,@RequestParam(required=false) String outboxOwner,
                @RequestParam(required=false) UUID outboxVessel) {
        if(outboxOwner!=null && (!actor.getName().equals(outboxOwner) || outboxVessel==null))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        int count = db.update("""
            INSERT INTO hazard_reports(id,source_id,reported_by,observed_at,latitude,longitude,details)
            SELECT ?,vessel_id,username,?,?,?,? FROM hazard_ship_accounts WHERE username=? AND (?::uuid IS NULL OR vessel_id=?)
            ON CONFLICT(id) DO NOTHING
            """,r.id(),Timestamp.from(r.observedAt()),r.latitude(),r.longitude(),r.details().strip(),actor.getName(),outboxVessel,outboxVessel);
        if (count==0) {
            boolean replay = Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM hazard_reports WHERE id=? AND reported_by=? AND observed_at=?
                  AND latitude=? AND longitude=? AND details=? AND (?::uuid IS NULL OR source_id=?))
                """,Boolean.class,r.id(),actor.getName(),Timestamp.from(r.observedAt()),r.latitude(),r.longitude(),r.details().strip(),outboxVessel,outboxVessel));
            if (!replay) throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }

    @PostMapping("/{id}/review")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @org.springframework.transaction.annotation.Transactional
    public void review(@PathVariable UUID id,@Valid @RequestBody Review review, Authentication actor) {
        var pending=db.queryForList("SELECT id FROM hazard_reports WHERE id=? AND decision IS NULL FOR UPDATE",UUID.class,id);
        if(pending.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if(review.decision().equals("Issued")) {
            Set<UUID> selected=review.recipients();
            // Older clients could issue only to the original pilot captain.
            if(selected==null) selected=new HashSet<>(db.queryForList(
                "SELECT vessel_id FROM hazard_candidates WHERE report_id=? AND username='captain'",UUID.class,id));
            if(selected.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            for(UUID recipient:selected) {
                int count=db.update("""
                    INSERT INTO warning_deliveries(report_id,recipient_id,recipient_fix_at,distance_nm)
                    SELECT report_id,vessel_id,fix_at,miles FROM hazard_candidates
                    WHERE report_id=? AND vessel_id=? AND recent AND miles<=25
                    AND ((username='captain' AND ?) OR (username='captain2' AND ?))
                    """,id,recipient,firstEnabled,secondEnabled);
                if(count!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
            }
        }
        db.update("UPDATE hazard_reports SET decision=?,reviewed_at=now(),reviewed_by=?,review_note=? WHERE id=?",
            review.decision(),actor.getName(),review.note().strip(),id);
    }

    record Action(@NotNull UUID id, @NotBlank @Size(max=300) String description) {}

    @PostMapping("/{id}/actions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @org.springframework.transaction.annotation.Transactional
    public void assign(@PathVariable UUID id, @Valid @RequestBody Action input, Authentication actor) {
        IncidentClosure.requireOpenDelivery(db,id);
        String description = input.description().strip();
        int changed = db.update("""
            INSERT INTO warning_actions(id,warning_id,description,assigned_by)
            SELECT ?,id,?,? FROM warning_deliveries WHERE id=?
            ON CONFLICT(id) DO NOTHING
            """,input.id(),description,actor.getName(),id);
        if (changed == 0) {
            boolean replay = Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM warning_actions
                    WHERE id=? AND warning_id=? AND description=? AND assigned_by=?)
                """,Boolean.class,input.id(),id,description,actor.getName()));
            if (!replay) throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }

    @PostMapping("/{id}/actions/{actionId}/complete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void complete(@PathVariable UUID id, @PathVariable UUID actionId, Authentication actor) {
        int changed = db.update("""
            UPDATE warning_actions w SET completed_at=COALESCE(w.completed_at,now()),
                completed_by=COALESCE(w.completed_by,a.username)
            FROM warning_deliveries h JOIN hazard_ship_accounts a ON a.vessel_id=h.recipient_id
            WHERE w.id=? AND w.warning_id=h.id AND h.id=? AND a.username=?
                AND h.acknowledged_at IS NOT NULL
            """,actionId,id,actor.getName());
        if (changed == 0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping("/{id}/acknowledge")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void acknowledge(@PathVariable UUID id,Authentication actor) {
        int count=db.update("""
            UPDATE warning_deliveries h SET acknowledged_by=COALESCE(h.acknowledged_by,a.username),acknowledged_at=COALESCE(h.acknowledged_at,now())
            FROM hazard_ship_accounts a WHERE h.id=? AND h.recipient_id=a.vessel_id
            AND a.username=?
            """,id,actor.getName());
        if(count==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
