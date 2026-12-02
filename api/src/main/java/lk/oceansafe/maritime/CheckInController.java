package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.security.Principal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime/vessels/{vesselId}/checkins")
class CheckInController {
    private final JdbcTemplate db;
    CheckInController(JdbcTemplate db) { this.db = db; }

    record Entry(@NotNull UUID id, @NotNull @PastOrPresent Instant observedAt,
        @NotNull @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude,
        @NotNull @PositiveOrZero Integer peopleOnBoard, @NotNull @PositiveOrZero Integer foodPortions,
        @NotBlank @Size(max=500) String medicalStores, @NotBlank @Size(max=1500) String logEntry) {}
    record Logged(Entry entry, Instant receivedAt, String recordedBy) {}

    @GetMapping
    FleetController.Result<List<Logged>> history(@PathVariable UUID vesselId) {
        var rows = db.query("""
            SELECT * FROM vessel_checkins WHERE vessel_id=?
            ORDER BY observed_at DESC, received_at DESC, id
            """, (r, n) -> new Logged(new Entry(r.getObject("id", UUID.class),
                r.getTimestamp("observed_at").toInstant(), r.getBigDecimal("latitude"),
                r.getBigDecimal("longitude"), r.getInt("people_on_board"), r.getInt("food_portions"),
                r.getString("medical_stores"), r.getString("log_entry")),
                r.getTimestamp("received_at").toInstant(), r.getString("recorded_by")), vesselId);
        return new FleetController.Result<>(true, rows);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void submit(@PathVariable UUID vesselId, @Valid @RequestBody Entry entry, Principal actor) {
        int inserted = db.update("""
            INSERT INTO vessel_checkins(id,vessel_id,observed_at,latitude,longitude,people_on_board,
                food_portions,medical_stores,log_entry,recorded_by)
            SELECT ?,id,?,?,?,?,?,?,?,? FROM vessels WHERE id=? ON CONFLICT(id) DO NOTHING
            """, entry.id(), Timestamp.from(entry.observedAt()), entry.latitude(), entry.longitude(),
            entry.peopleOnBoard(), entry.foodPortions(), entry.medicalStores().strip(),
            entry.logEntry().strip(), actor.getName(), vesselId);
        if (inserted == 0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
