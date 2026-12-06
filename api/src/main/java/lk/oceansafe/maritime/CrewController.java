package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.security.core.Authentication;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime/vessels/{vesselId}/crew")
class CrewController {
    private final JdbcTemplate db;
    private final VesselAccess access;
    CrewController(JdbcTemplate db, VesselAccess access) { this.db = db; this.access = access; }

    record Assignment(@NotNull UUID id, @NotBlank @Size(max=120) String fullName,
        @NotNull @Pattern(regexp="Command|Deck|Engineering|Medical|Catering|Other") String department,
        @NotBlank @Size(max=100) String duty) {}

    @GetMapping
    FleetController.Result<List<Map<String,Object>>> list(@PathVariable UUID vesselId, Authentication actor) {
        access.requireAccess(vesselId, actor);
        return new FleetController.Result<>(true, db.queryForList("""
            SELECT id,full_name,department,duty,signed_on_at,signed_off_at
            FROM crew_assignments WHERE vessel_id=? ORDER BY department,lower(full_name),signed_on_at,id
            """, vesselId));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @org.springframework.transaction.annotation.Transactional
    public void board(@PathVariable UUID vesselId,@Valid @RequestBody Assignment a,Authentication actor) {
        access.requireAccess(vesselId, actor);
        access.lockVessel(vesselId);
        int count = db.update("""
            INSERT INTO crew_assignments(id,vessel_id,full_name,department,duty,signed_on_by)
            SELECT ?,id,?,?,?,? FROM vessels WHERE id=? ON CONFLICT(id) DO NOTHING
            """,a.id(),a.fullName().strip(),a.department(),a.duty().strip(),actor.getName(),vesselId);
        if (count == 0 && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM crew_assignments WHERE id=? AND vessel_id=? AND full_name=?
                AND department=? AND duty=? AND signed_on_by=?)
            """,Boolean.class,a.id(),vesselId,a.fullName().strip(),a.department(),a.duty().strip(),actor.getName())))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping("/{id}/sign-off")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @org.springframework.transaction.annotation.Transactional
    public void signOff(@PathVariable UUID vesselId,@PathVariable UUID id,Authentication actor) {
        access.requireAccess(vesselId, actor);
        access.lockVessel(vesselId);
        int count = db.update("""
            UPDATE crew_assignments SET signed_off_at=COALESCE(signed_off_at,now()),
                signed_off_by=COALESCE(signed_off_by,?) WHERE vessel_id=? AND id=?
            """,actor.getName(),vesselId,id);
        if (count == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}
