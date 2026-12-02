package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.sql.Timestamp;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime/vessels/{vesselId}/voyages")
class VoyageController {
    private final JdbcTemplate db;
    private final VesselAccess access;
    VoyageController(JdbcTemplate db,VesselAccess access) { this.db=db; this.access=access; }
    record Departure(@NotNull UUID id,@NotBlank @Size(max=120) String origin,
        @NotBlank @Size(max=120) String destination,@NotNull @PastOrPresent Instant departedAt,
        @NotNull Instant expectedAt,@NotNull @PositiveOrZero Integer openingFood,
        @NotBlank @Size(max=500) String openingMedicine) {}

    @GetMapping
    FleetController.Result<List<Map<String,Object>>> list(@PathVariable UUID vesselId,Authentication actor) {
        access.requireAccess(vesselId,actor);
        return new FleetController.Result<>(true,db.queryForList("""
            SELECT id,origin,destination,departed_at,expected_at,arrived_at,opening_food,opening_medicine
            FROM voyages WHERE vessel_id=? ORDER BY departed_at DESC,id
            """,vesselId));
    }

    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void depart(@PathVariable UUID vesselId,@Valid @RequestBody Departure d,Authentication actor) {
        access.requireAccess(vesselId,actor);
        if(!d.expectedAt().isAfter(d.departedAt()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        access.lockVessel(vesselId);
        int count=db.update("""
            INSERT INTO voyages(id,vessel_id,origin,destination,departed_at,expected_at,opening_food,opening_medicine,started_by)
            SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(
                SELECT 1 FROM voyages WHERE vessel_id=? AND (arrived_at IS NULL OR arrived_at>?))
            ON CONFLICT DO NOTHING
            """,d.id(),vesselId,d.origin().strip(),d.destination().strip(),Timestamp.from(d.departedAt()),
            Timestamp.from(d.expectedAt()),d.openingFood(),d.openingMedicine().strip(),actor.getName(),
            vesselId,Timestamp.from(d.departedAt()));
        if(count==0)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping("/{id}/arrive")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void arrive(@PathVariable UUID vesselId,@PathVariable UUID id,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        int count=db.update("""
            UPDATE voyages SET arrived_at=COALESCE(arrived_at,clock_timestamp()),closed_by=COALESCE(closed_by,?)
            WHERE vessel_id=? AND id=?
            """,actor.getName(),vesselId,id);
        if(count==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}
