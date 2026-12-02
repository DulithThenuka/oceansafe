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
    HazardController(JdbcTemplate db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    record Report(@NotNull UUID id, @NotNull @PastOrPresent Instant observedAt,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
        @NotBlank @Size(max=1000) String details) {}
    record Review(@NotNull @Pattern(regexp="Issued|Dismissed") String decision,
                  @NotBlank @Size(max=500) String note) {}

    @GetMapping
    List<Map<String,Object>> list(Authentication actor) throws JsonProcessingException {
        boolean shore = actor.getAuthorities().stream().anyMatch(a ->
            Set.of("ROLE_MARITIME_AUTHORITY","ROLE_FLEET_VIEWER").contains(a.getAuthority()));
        var reports = db.queryForList("""
            SELECT h.id, s.vessel_name AS source, h.details, h.latitude,h.longitude,h.observed_at,
                   h.received_at,h.decision,h.review_note,h.reviewed_by,h.reviewed_at,h.acknowledged_at,
                   recipient.id AS review_vessel_id,recipient.vessel_name AS review_vessel,
                   latest.observed_at AS latest_fix_at,
                   r.vessel_name AS recipient,h.distance_nm,c.vessel_name AS candidate,c.miles,c.fix_at,
                   COALESCE((SELECT json_agg(json_build_object(
                       'id',w.id,'description',w.description,'assignedBy',w.assigned_by,
                       'completedBy',w.completed_by,'completedAt',w.completed_at
                   ) ORDER BY w.assigned_at,w.id)
                   FROM warning_actions w WHERE w.hazard_id=h.id AND (? OR h.recipient_id=a.vessel_id)),
                   '[]'::json)::text AS actions
            FROM hazard_reports h JOIN vessels s ON s.id=h.source_id
            LEFT JOIN vessels r ON r.id=h.recipient_id
            LEFT JOIN hazard_candidates c ON c.report_id=h.id
            LEFT JOIN hazard_ship_accounts a ON a.username=?
            LEFT JOIN hazard_ship_accounts target ON target.username='captain' AND h.decision IS NULL AND ?
            LEFT JOIN vessels recipient ON recipient.id=target.vessel_id AND recipient.id<>h.source_id
            LEFT JOIN LATERAL (SELECT observed_at FROM vessel_checkins WHERE vessel_id=recipient.id
                               ORDER BY observed_at DESC,received_at DESC,id LIMIT 1) latest ON true
            WHERE ? OR h.source_id=a.vessel_id OR h.recipient_id=a.vessel_id
            ORDER BY h.received_at DESC,h.id
            """,shore,actor.getName(),shore,shore);
        for (var report : reports) {
            report.put("actions", json.readTree((String) report.get("actions")));
        }
        return reports;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void submit(@Valid @RequestBody Report r, Authentication actor) {
        int count = db.update("""
            INSERT INTO hazard_reports(id,source_id,reported_by,observed_at,latitude,longitude,details)
            SELECT ?,vessel_id,username,?,?,?,? FROM hazard_ship_accounts WHERE username=?
            ON CONFLICT(id) DO NOTHING
            """,r.id(),Timestamp.from(r.observedAt()),r.latitude(),r.longitude(),r.details().strip(),actor.getName());
        if (count==0) {
            boolean replay = Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM hazard_reports WHERE id=? AND reported_by=? AND observed_at=?
                  AND latitude=? AND longitude=? AND details=?)
                """,Boolean.class,r.id(),actor.getName(),Timestamp.from(r.observedAt()),r.latitude(),r.longitude(),r.details().strip()));
            if (!replay) throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }

    @PostMapping("/{id}/review")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void review(@PathVariable UUID id,@Valid @RequestBody Review review, Authentication actor) {
        String note=review.note().strip();
        int count = review.decision().equals("Dismissed") ? db.update("""
            UPDATE hazard_reports SET decision='Dismissed',reviewed_at=now(),reviewed_by=?,review_note=?
            WHERE id=? AND decision IS NULL
            """,actor.getName(),note,id) : db.update("""
            UPDATE hazard_reports h SET decision='Issued',reviewed_at=now(),reviewed_by=?,review_note=?,
                recipient_id=c.vessel_id,recipient_fix_at=c.fix_at,distance_nm=c.miles
            FROM hazard_candidates c WHERE h.id=? AND h.decision IS NULL AND c.report_id=h.id AND c.miles<=25
            """,actor.getName(),note,id);
        if(count==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    record Action(@NotNull UUID id, @NotBlank @Size(max=300) String description) {}

    @PostMapping("/{id}/actions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void assign(@PathVariable UUID id, @Valid @RequestBody Action input, Authentication actor) {
        String description = input.description().strip();
        int changed = db.update("""
            INSERT INTO warning_actions(id,hazard_id,description,assigned_by)
            SELECT ?,id,?,? FROM hazard_reports WHERE id=? AND decision='Issued'
            ON CONFLICT(id) DO NOTHING
            """,input.id(),description,actor.getName(),id);
        if (changed == 0) {
            boolean replay = Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM warning_actions
                    WHERE id=? AND hazard_id=? AND description=? AND assigned_by=?)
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
            FROM hazard_reports h JOIN hazard_ship_accounts a ON a.vessel_id=h.recipient_id
            WHERE w.id=? AND w.hazard_id=h.id AND h.id=? AND a.username=?
                AND h.decision='Issued' AND h.acknowledged_at IS NOT NULL
            """,actionId,id,actor.getName());
        if (changed == 0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping("/{id}/acknowledge")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void acknowledge(@PathVariable UUID id,Authentication actor) {
        int count=db.update("""
            UPDATE hazard_reports h SET acknowledged_by=a.username,acknowledged_at=now()
            FROM hazard_ship_accounts a WHERE h.id=? AND h.decision='Issued' AND h.recipient_id=a.vessel_id
            AND a.username=? AND h.acknowledged_at IS NULL
            """,id,actor.getName());
        if(count==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
