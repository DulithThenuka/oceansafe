package lk.oceansafe.maritime;

import java.sql.Date;
import java.time.LocalDate;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/medical-stock")
class MedicalStock {
    private final JdbcTemplate db;
    private final VesselAccess access;
    MedicalStock(JdbcTemplate db,VesselAccess access){this.db=db;this.access=access;}
    record Count(@NotBlank @Size(max=80) String code,@NotNull LocalDate expiry,@Min(0) int boxes,@Min(0) Long previous){}
    @GetMapping
    List<Map<String,Object>> list(Authentication actor){
        boolean fleet=VesselAccess.isShore(actor) || actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        return db.queryForList("""
            SELECT v.id,v.vessel_name,b.batch_id,b.code,b.expiry::text AS expiry,b.days_left,b.boxes,b.reserved,b.available
            FROM vessels v LEFT JOIN bandage_inventory b ON b.vessel_id=v.id
            WHERE ? OR EXISTS(SELECT 1 FROM hazard_ship_accounts a WHERE a.vessel_id=v.id AND a.username=?)
            ORDER BY v.vessel_name,v.id,b.expiry,b.code
            """,fleet,actor.getName());
    }
    @PostMapping("/{vessel}")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void count(@PathVariable UUID vessel,@Valid @RequestBody Count form,Authentication actor){
        access.requireAccess(vessel,actor);access.lockVessel(vessel);
        var batch=db.queryForObject("""
            INSERT INTO bandage_batches(code,expiry) VALUES(?,?)
            ON CONFLICT(code,expiry) DO UPDATE SET code=excluded.code RETURNING id
            """,UUID.class,form.code().strip(),Date.valueOf(form.expiry()));
        int saved=form.previous()==null
            ?db.update("INSERT INTO bandage_counts VALUES(?,?,?) ON CONFLICT DO NOTHING",vessel,batch,form.boxes())
            :db.update("UPDATE bandage_counts SET boxes=? WHERE vessel_id=? AND batch_id=? AND boxes=?",
                       form.boxes(),vessel,batch,form.previous());
        if(saved!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
