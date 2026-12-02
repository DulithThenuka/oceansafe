package lk.oceansafe.hazards;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/hazards/{reportId}/messages")
class WarningMessages {
    private final JdbcTemplate db;
    WarningMessages(JdbcTemplate db) { this.db = db; }

    record Message(@NotNull UUID id, @NotBlank @Size(max=1500) String body) {}

    private void requireThread(UUID reportId, Authentication actor) {
        boolean shore = actor.getAuthorities().stream().anyMatch(a ->
            a.getAuthority().equals("ROLE_MARITIME_AUTHORITY") || a.getAuthority().equals("ROLE_FLEET_VIEWER"));
        Boolean visible = db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM hazard_reports h
                WHERE h.id=? AND h.decision='Issued' AND (? OR EXISTS(
                    SELECT 1 FROM hazard_ship_accounts a WHERE a.username=? AND a.vessel_id=h.recipient_id)))
            """,Boolean.class,reportId,shore,actor.getName());
        if (!Boolean.TRUE.equals(visible)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @GetMapping
    List<Map<String,Object>> list(@PathVariable UUID reportId, Authentication actor) {
        requireThread(reportId, actor);
        return db.queryForList("""
            SELECT id,sender,body,sent_at FROM warning_messages
            WHERE hazard_id=? ORDER BY sent_at,id
            """,reportId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void send(@PathVariable UUID reportId, @Valid @RequestBody Message message, Authentication actor) {
        requireThread(reportId, actor);
        String body=message.body().strip();
        int count=db.update("""
            INSERT INTO warning_messages(id,hazard_id,sender,body) VALUES (?,?,?,?)
            ON CONFLICT(id) DO NOTHING
            """,message.id(),reportId,actor.getName(),body);
        if (count==0) {
            Boolean replay=db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM warning_messages WHERE id=? AND hazard_id=? AND sender=? AND body=?)
                """,Boolean.class,message.id(),reportId,actor.getName(),body);
            if (!Boolean.TRUE.equals(replay)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }
}
