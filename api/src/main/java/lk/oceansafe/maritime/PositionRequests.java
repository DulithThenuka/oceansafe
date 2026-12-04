package lk.oceansafe.maritime;

import java.security.Principal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime")
class PositionRequests {
    private final JdbcTemplate db;
    private final VesselAccess access;

    PositionRequests(JdbcTemplate db,VesselAccess access) {
        this.db=db;
        this.access=access;
    }

    record FollowUp(@NotNull UUID vesselId,@NotNull UUID voyageId,@NotNull Instant dueAt) {}

    @PostMapping("/position-requests")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void request(@Valid @RequestBody FollowUp followUp,Principal officer) {
        access.lockVessel(followUp.vesselId());
        var due=Timestamp.from(followUp.dueAt());
        int count=db.update("""
            INSERT INTO position_requests(voyage_id,due_at,requested_by)
            SELECT id,due_at,? FROM active_checkin_schedules
            WHERE vessel_id=? AND id=? AND due_at=? AND due_at<clock_timestamp()
            ON CONFLICT DO NOTHING
            """,officer.getName(),followUp.vesselId(),followUp.voyageId(),due);
        if(count==0 && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM position_requests r JOIN voyages t ON t.id=r.voyage_id
              WHERE t.vessel_id=? AND t.id=? AND (r.due_at=? OR r.response_id IS NULL))
            """,Boolean.class,followUp.vesselId(),followUp.voyageId(),due)))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @GetMapping("/position-requests")
    FleetController.Result<List<Map<String,Object>>> history() {
        return new FleetController.Result<>(true,db.queryForList("""
            SELECT r.id,r.voyage_id,t.vessel_id,v.vessel_name,r.requested_by,r.requested_at,
                   c.recorded_by,c.received_at,c.observed_at,t.arrived_at
            FROM position_requests r JOIN voyages t ON t.id=r.voyage_id
            JOIN vessels v ON v.id=t.vessel_id LEFT JOIN vessel_checkins c ON c.id=r.response_id
            ORDER BY r.requested_at DESC,r.id
            """));
    }
}
