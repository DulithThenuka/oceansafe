package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime/vessels/{vesselId}/voyages/{tripId}/notices")
class CrewNotices {
    private final JdbcTemplate db;
    private final VesselAccess access;

    CrewNotices(JdbcTemplate db, VesselAccess access) {
        this.db=db;
        this.access=access;
    }

    record Notice(@NotNull UUID id, @NotBlank @Size(max=1000) String message) {}

    @GetMapping
    FleetController.Result<List<Map<String,Object>>> list(@PathVariable UUID vesselId,
            @PathVariable UUID tripId, Authentication actor) {
        access.requireAccess(vesselId,actor);
        return new FleetController.Result<>(true,db.queryForList("""
            SELECT n.id,n.message,n.posted_at,n.posted_by
            FROM voyage_crew_notices n JOIN voyages t ON t.id=n.voyage_id
            WHERE t.vessel_id=? AND t.id=? ORDER BY n.posted_at DESC,n.id
            """,vesselId,tripId));
    }

    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void post(@PathVariable UUID vesselId,@PathVariable UUID tripId,
                     @RequestBody @Valid Notice notice,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        String message=notice.message().strip();
        int count=db.update("""
            INSERT INTO voyage_crew_notices(id,voyage_id,message,posted_by)
            SELECT ?,id,?,? FROM voyages WHERE id=? AND vessel_id=? AND arrived_at IS NULL
            ON CONFLICT(id) DO NOTHING
            """,notice.id(),message,actor.getName(),tripId,vesselId);
        if(count==0 && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM voyage_crew_notices n JOIN voyages t ON t.id=n.voyage_id
                WHERE n.id=? AND n.voyage_id=? AND t.vessel_id=? AND n.message=? AND n.posted_by=?)
            """,Boolean.class,notice.id(),tripId,vesselId,message,actor.getName())))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
