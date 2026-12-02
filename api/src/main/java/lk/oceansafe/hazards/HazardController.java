package lk.oceansafe.hazards;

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
    HazardController(JdbcTemplate db) { this.db = db; }

    record Report(@NotNull UUID id, @NotNull @PastOrPresent Instant observedAt,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
        @NotBlank @Size(max=1000) String details) {}
    record Review(@NotNull @Pattern(regexp="Issued|Dismissed") String decision,
                  @NotBlank @Size(max=500) String note) {}

    @GetMapping
    List<Map<String,Object>> list(Authentication actor) {
        boolean shore = actor.getAuthorities().stream().anyMatch(a ->
            Set.of("ROLE_MARITIME_AUTHORITY","ROLE_FLEET_VIEWER").contains(a.getAuthority()));
        return db.queryForList("""
            SELECT h.id, s.vessel_name AS source, h.details, h.latitude,h.longitude,h.observed_at,
                   h.received_at,h.decision,h.review_note,h.reviewed_by,h.reviewed_at,h.acknowledged_at,
                   r.vessel_name AS recipient,h.distance_nm,c.vessel_name AS candidate,c.miles,c.fix_at
            FROM hazard_reports h JOIN vessels s ON s.id=h.source_id
            LEFT JOIN vessels r ON r.id=h.recipient_id
            LEFT JOIN hazard_candidates c ON c.report_id=h.id
            LEFT JOIN hazard_ship_accounts a ON a.username=?
            WHERE ? OR h.source_id=a.vessel_id OR h.recipient_id=a.vessel_id
            ORDER BY h.received_at DESC,h.id
            """,actor.getName(),shore);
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
