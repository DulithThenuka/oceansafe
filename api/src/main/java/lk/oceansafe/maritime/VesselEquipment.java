package lk.oceansafe.maritime;

import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/equipment/{vessel}")
class VesselEquipment {
    private final JdbcTemplate db;
    private final VesselAccess access;
    VesselEquipment(JdbcTemplate db,VesselAccess access){this.db=db;this.access=access;}

    record Item(@NotNull @Pattern(regexp="engine|crew|food|medical|navigation|maintenance") String section,
                @NotNull @Pattern(regexp="[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}") String tag,
                @NotBlank @Size(max=100) String label){}
    record Link(@NotNull UUID repair, UUID equipment, UUID previous){}

    @GetMapping
    Map<String,Object> records(@PathVariable("vessel") UUID vessel,Authentication actor){
        if(actor.getAuthorities().stream().noneMatch(a->a.getAuthority().equals("ROLE_FLEET_MANAGER")))
            access.requireAccess(vessel,actor);
        var items=db.queryForList("""
            SELECT id,section,tag,label,registered_by,created_at
            FROM vessel_equipment WHERE vessel_id=? ORDER BY section,tag
            """,vessel);
        var repairs=db.queryForList("""
            SELECT r.id,r.equipment_id,s.description,s.status,s.overdue,s.due_on
            FROM vessel_repairs r JOIN repair_register s ON s.id=r.id
            WHERE r.vessel_id=? ORDER BY r.verified_at NULLS FIRST,s.overdue DESC,r.reported_at DESC
            """,vessel);
        return Map.of("items",items,"repairs",repairs);
    }

    @PostMapping
    @Transactional
    void add(@PathVariable("vessel") UUID vessel,@Valid @RequestBody Item item,Authentication actor){
        access.requireAccess(vessel,actor);
        int n=db.update("""
            INSERT INTO vessel_equipment(vessel_id,section,tag,label,registered_by)
            SELECT id,?,?,?,? FROM vessels WHERE id=? ON CONFLICT(vessel_id,tag) DO NOTHING
            """,item.section(),item.tag().toUpperCase(Locale.ROOT),item.label().strip(),actor.getName(),vessel);
        if(n!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping("/link")
    @Transactional
    void link(@PathVariable("vessel") UUID vessel,@Valid @RequestBody Link link,Authentication actor){
        access.requireAccess(vessel,actor);
        int n=db.update("""
            UPDATE vessel_repairs SET equipment_id=?
            WHERE id=? AND vessel_id=? AND verified_at IS NULL
              AND equipment_id IS NOT DISTINCT FROM ?::uuid
              AND (?::uuid IS NULL OR EXISTS (
                  SELECT 1 FROM vessel_equipment WHERE vessel_id=? AND id=?))
            """,link.equipment(),link.repair(),vessel,link.previous(),link.equipment(),vessel,link.equipment());
        if(n!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
