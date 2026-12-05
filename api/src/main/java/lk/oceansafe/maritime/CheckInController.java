package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import org.springframework.security.core.Authentication;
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
    private final VesselAccess access;
    CheckInController(JdbcTemplate db, VesselAccess access) { this.db = db; this.access = access; }

    record Entry(@NotNull UUID id, @NotNull @PastOrPresent Instant observedAt,
        @NotNull @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude,
        @NotNull @PositiveOrZero Integer peopleOnBoard, @NotNull @PositiveOrZero Integer foodPortions,
        @NotBlank @Size(max=500) String medicalStores, @NotBlank @Size(max=1500) String logEntry) {}
    record Logged(Entry entry, Instant receivedAt, String recordedBy, UUID voyageId, long signedCrewCount) {}

    @GetMapping
    FleetController.Result<List<Logged>> history(@PathVariable UUID vesselId, Authentication actor) {
        access.requireAccess(vesselId, actor);
        var rows = db.query("""
            SELECT c.*, (SELECT count(*) FROM crew_assignments a
                WHERE a.vessel_id=c.vessel_id AND a.signed_on_at<=c.observed_at
                  AND (a.signed_off_at IS NULL OR a.signed_off_at>c.observed_at)) AS signed_crew_count
            FROM vessel_checkins c WHERE c.vessel_id=?
            ORDER BY observed_at DESC, received_at DESC, id
            """, (r, n) -> new Logged(new Entry(r.getObject("id", UUID.class),
                r.getTimestamp("observed_at").toInstant(), r.getBigDecimal("latitude"),
                r.getBigDecimal("longitude"), r.getInt("people_on_board"), r.getInt("food_portions"),
                r.getString("medical_stores"), r.getString("log_entry")),
                r.getTimestamp("received_at").toInstant(), r.getString("recorded_by"),r.getObject("voyage_id",UUID.class),
                r.getLong("signed_crew_count")), vesselId);
        return new FleetController.Result<>(true, rows);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @org.springframework.transaction.annotation.Transactional
    public void submit(@PathVariable UUID vesselId, @RequestParam(required=false) UUID voyageId, @RequestParam(required=false) String outboxOwner, @Valid @RequestBody Entry entry, Authentication actor) {
        access.requireAccess(vesselId, actor);
        if(outboxOwner!=null && (!actor.getName().equals(outboxOwner) || voyageId==null))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        access.lockVessel(vesselId);
        // Check the original receipt before applying rules for new entries.
        // Older clients omit voyageId and let the server attach the active voyage.
        boolean received=Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM vessel_checkins
                WHERE id=? AND vessel_id=? AND recorded_by=? AND (? OR voyage_id=?)
                  AND observed_at=? AND latitude=? AND longitude=? AND people_on_board=?
                  AND food_portions=? AND medical_stores=? AND log_entry=?)
            """,Boolean.class,entry.id(),vesselId,actor.getName(),voyageId==null,voyageId,
            Timestamp.from(entry.observedAt()),entry.latitude(),entry.longitude(),entry.peopleOnBoard(),
            entry.foodPortions(),entry.medicalStores().strip(),entry.logEntry().strip()));
        if(received) return;
        var active=db.queryForList("SELECT id FROM voyages WHERE vessel_id=? AND arrived_at IS NULL",
            UUID.class,vesselId);
        UUID current=active.isEmpty()?null:active.get(0);
        if(voyageId!=null && !voyageId.equals(current)){
            if(outboxOwner==null)throw new ResponseStatusException(HttpStatus.CONFLICT);
            int archived=db.update("""
                INSERT INTO vessel_checkins(id,vessel_id,observed_at,latitude,longitude,people_on_board,food_portions,
                    medical_stores,log_entry,recorded_by,voyage_id)
                SELECT ?,vessel_id,?,?,?,?,?,?,?,?,id FROM voyages
                WHERE id=? AND vessel_id=? AND ? BETWEEN departed_at AND arrived_at ON CONFLICT(id) DO NOTHING
                """,entry.id(),Timestamp.from(entry.observedAt()),entry.latitude(),entry.longitude(),entry.peopleOnBoard(),
                    entry.foodPortions(),entry.medicalStores().strip(),entry.logEntry().strip(),actor.getName(),voyageId,vesselId,Timestamp.from(entry.observedAt()));
            if(archived!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
            return;
        }
        int inserted = db.update("""
            INSERT INTO vessel_checkins(id,vessel_id,observed_at,latitude,longitude,people_on_board,
                food_portions,medical_stores,log_entry,recorded_by,voyage_id)
            SELECT ?,v.id,?,?,?,?,?,?,?,?,t.id FROM vessels v LEFT JOIN voyages t ON t.vessel_id=v.id AND t.arrived_at IS NULL
            WHERE v.id=? AND (t.id IS NULL OR t.departed_at<=?) ON CONFLICT(id) DO NOTHING
            """, entry.id(), Timestamp.from(entry.observedAt()), entry.latitude(), entry.longitude(),
            entry.peopleOnBoard(), entry.foodPortions(), entry.medicalStores().strip(),
            entry.logEntry().strip(), actor.getName(), vesselId,Timestamp.from(entry.observedAt()));
        if (inserted == 0) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if(current!=null)db.update("""
            UPDATE position_requests SET response_id=? WHERE voyage_id=?
              AND response_id IS NULL AND requested_at < ?
            """,entry.id(),current,Timestamp.from(entry.observedAt()));
    }
}
