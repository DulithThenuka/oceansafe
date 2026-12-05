package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/food-stock")
class FoodInventory {
    private final JdbcTemplate db;
    private final VesselAccess access;
    FoodInventory(JdbcTemplate db,VesselAccess access){this.db=db;this.access=access;}

    @GetMapping
    List<Map<String,Object>> list(Authentication actor){
        boolean fleet=VesselAccess.isShore(actor) || actor.getAuthorities().stream()
            .anyMatch(a->a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        return db.queryForList("""
            SELECT s.* FROM vessel_food_stock s WHERE ? OR EXISTS (
                SELECT 1 FROM hazard_ship_accounts a WHERE a.vessel_id=s.id AND a.username=?)
            ORDER BY s.vessel_name,s.id
            """,fleet,actor.getName());
    }
    record Count(@NotNull @Min(0) Integer portions,@NotNull Long previousBalance){}
    @PostMapping("/{vessel}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void count(@PathVariable UUID vessel,@Valid @RequestBody Count count,Authentication actor){
        access.requireAccess(vessel,actor);
        access.lockVessel(vessel);
        int saved=db.update("""
            INSERT INTO vessel_food_counts(vessel_id,portions,counted_by)
            SELECT id,?,? FROM vessel_food_stock WHERE id=? AND aboard=?
            ON CONFLICT (vessel_id) DO UPDATE SET portions=excluded.portions,counted_by=excluded.counted_by,
                counted_at=excluded.counted_at
            """,count.portions(),actor.getName(),vessel,count.previousBalance());
        if(saved!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
