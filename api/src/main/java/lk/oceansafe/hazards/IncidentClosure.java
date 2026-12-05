package lk.oceansafe.hazards;

import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class IncidentClosure {
    private final JdbcTemplate db;
    IncidentClosure(JdbcTemplate db) { this.db = db; }
    record Closure(@NotBlank @Size(max=1000) String outcome) {}

    // Assignment and message writes hold the same parent lock until their transaction ends.
    static void requireOpenDelivery(JdbcTemplate db,UUID warningId) {
        var open=db.queryForList("""
            SELECT h.id FROM hazard_reports h JOIN warning_deliveries d ON d.report_id=h.id
            WHERE d.id=? AND h.closed_at IS NULL FOR UPDATE OF h
            """,UUID.class,warningId);
        if(open.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping("/api/v1/hazards/{id}/close")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void close(@PathVariable UUID id,@Valid @RequestBody Closure closure,Authentication actor) {
        var locked=db.queryForList("SELECT id FROM hazard_reports WHERE id=? FOR UPDATE",UUID.class,id);
        if(locked.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        String outcome=closure.outcome().strip();
        int changed=db.update("""
            UPDATE hazard_reports h SET closed_at=COALESCE(closed_at,now()),closed_by=?,outcome=?
            WHERE h.id=? AND h.decision='Issued'
              AND (closed_at IS NULL OR (closed_by=? AND outcome=?))
              AND EXISTS(SELECT 1 FROM warning_deliveries d WHERE d.report_id=h.id)
              AND NOT EXISTS(SELECT 1 FROM warning_deliveries d WHERE d.report_id=h.id AND d.acknowledged_at IS NULL)
              AND NOT EXISTS(SELECT 1 FROM incident_responses r JOIN warning_deliveries d ON d.id=r.delivery_id
                             WHERE d.report_id=h.id AND NOT r.completed)
              AND NOT EXISTS(SELECT 1 FROM warning_actions a JOIN warning_deliveries d ON d.id=a.warning_id
                             WHERE d.report_id=h.id AND a.completed_at IS NULL)
            """,actor.getName(),outcome,id,actor.getName(),outcome);
        if(changed==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
