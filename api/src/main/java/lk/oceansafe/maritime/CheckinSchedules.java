package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime")
class CheckinSchedules {
    private final JdbcTemplate db;
    private final VesselAccess access;
    private static final String SCHEDULE = "/vessels/{vesselId}/voyages/{tripId}/checkin-schedule";

    CheckinSchedules(JdbcTemplate db, VesselAccess access) {
        this.db=db;
        this.access=access;
    }

    @GetMapping(SCHEDULE)
    FleetController.Result<List<Map<String,Object>>> get(@PathVariable UUID vesselId, @PathVariable UUID tripId,
            Authentication actor) {
        access.requireAccess(vesselId,actor);
        return new FleetController.Result<>(true,db.queryForList("""
            SELECT checkin_hours,last_position,due_at FROM active_checkin_schedules
            WHERE vessel_id=? AND id=?
            """,vesselId,tripId));
    }

    record Interval(@NotNull @Min(0) @Max(24) Integer hours) {}

    @PostMapping(SCHEDULE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void update(@PathVariable UUID vesselId, @PathVariable UUID tripId,
            @Valid @RequestBody Interval interval, Authentication actor) {
        access.requireAccess(vesselId,actor);
        int changed=db.update("""
            UPDATE voyages SET checkin_hours=NULLIF(?,0)
            WHERE vessel_id=? AND id=? AND arrived_at IS NULL
            """,interval.hours(),vesselId,tripId);
        if(changed==0)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @GetMapping("/missed-checkins")
    FleetController.Result<List<Map<String,Object>>> missed() {
        return new FleetController.Result<>(true,db.queryForList("""
            SELECT id,vessel_id,vessel_name,last_position,due_at FROM active_checkin_schedules
            WHERE due_at < now() ORDER BY due_at,vessel_name,id
            """));
    }
}
