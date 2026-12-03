package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.Authentication;
import java.util.Locale;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime")
class FleetController {
    record Harbor(UUID id, String name) {}
    enum Kind { FISHING_BOAT, RESEARCH, PATROL }
    record Registration(@NotBlank @Size(max=200) String vesselName,
        @NotBlank @Pattern(regexp="[A-Za-z0-9][A-Za-z0-9-]{1,99}") String registrationNumber,
        @NotNull Kind vesselType, @NotNull UUID homeHarborId) {}
    record Vessel(UUID id, String vesselName, String registrationNumber,
        String vesselType, String homeHarbor, String status) {}
    record Result<T>(boolean success, T data) {}
    private final JdbcClient db;
    FleetController(JdbcClient db) { this.db = db; }

    record Position(UUID id, String vesselName, String registrationNumber, Double latitude,
                    Double longitude, java.time.OffsetDateTime observedAt, String freshness) {}

    @GetMapping("/positions")
    Result<List<Position>> positions() {
        return new Result<>(true, db.sql("""
            SELECT v.id, v.vessel_name, v.registration_number, c.latitude, c.longitude, c.observed_at,
                   CASE WHEN c.observed_at IS NULL THEN 'unreported'
                        WHEN c.observed_at BETWEEN now()-interval '6 hours' AND now() THEN 'recent'
                        ELSE 'outside' END AS freshness
            FROM vessels v LEFT JOIN LATERAL (
                SELECT latitude, longitude, observed_at FROM vessel_checkins
                WHERE vessel_id=v.id ORDER BY observed_at DESC, received_at DESC, id LIMIT 1
            ) c ON true ORDER BY lower(v.vessel_name), v.registration_number
            """).query(Position.class).list());
    }

    @GetMapping("/harbors")
    Result<List<Harbor>> harbors() {
        return new Result<>(true, db.sql("SELECT id, name FROM harbors ORDER BY name").query(Harbor.class).list());
    }

    @GetMapping("/vessels")
    Result<List<Vessel>> vessels(Authentication actor) {
        return new Result<>(true, db.sql("""
            SELECT v.id, v.vessel_name, v.registration_number, v.vessel_type, h.name AS home_harbor, v.status
            FROM vessels v JOIN harbors h ON h.id = v.home_harbor_id
            WHERE :shore OR EXISTS(SELECT 1 FROM hazard_ship_accounts a
                WHERE a.username=:username AND a.vessel_id=v.id)
            ORDER BY v.created_at DESC, v.registration_number
            """).param("shore", VesselAccess.isShore(actor)).param("username",actor.getName()).query(Vessel.class).list());
    }

    @PostMapping("/vessels")
    @ResponseStatus(HttpStatus.CREATED)
    Result<Vessel> register(@Valid @RequestBody Registration input, java.security.Principal actor) {
        try {
            var vessel = db.sql("""
                WITH added AS (
                    INSERT INTO vessels(vessel_name, registration_number, vessel_type, home_harbor_id)
                    SELECT :name, :number, :kind, id FROM harbors WHERE id = :harbor
                    RETURNING *
                ), audit AS (
                    INSERT INTO vessel_registration_audit(vessel_id, actor_username)
                    SELECT id, :actor FROM added
                )
                SELECT a.id, a.vessel_name, a.registration_number, a.vessel_type, h.name AS home_harbor, a.status
                FROM added a JOIN harbors h ON h.id = a.home_harbor_id
                """).param("actor", actor.getName()).param("name", input.vesselName().strip())
                    .param("number", input.registrationNumber().toUpperCase(Locale.ROOT))
                    .param("kind", input.vesselType().name()).param("harbor", input.homeHarborId())
                    .query(Vessel.class).optional();
            return new Result<>(true, vessel.orElseThrow(() ->
                new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown home harbor")));
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Registration number already exists");
        }
    }
}
