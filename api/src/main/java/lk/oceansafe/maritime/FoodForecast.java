package lk.oceansafe.maritime;

import java.math.BigDecimal;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.JsonProcessingException;

@RestController
@RequestMapping("/api/v1/food-forecasts")
class FoodForecast {
    private final JdbcTemplate db;
    private final VesselAccess access;
    private final ObjectMapper json;
    FoodForecast(JdbcTemplate db,VesselAccess access,ObjectMapper json){this.db=db;this.access=access;this.json=json;}
    @GetMapping
    List<Map<String,Object>> list(Authentication actor) throws JsonProcessingException {
        boolean fleet=VesselAccess.isShore(actor) || actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        var rows=db.queryForList("""
            SELECT f.*,COALESCE((SELECT json_agg(json_build_object('id',a.id,'portions',a.requested_portions,
                'planned',c.planned,'remaining',c.remaining,'received',c.received,'arranged',c.arranged,'details',a.details,'eta',d.eta,'status',CASE WHEN a.delivered_at IS NOT NULL THEN 'Awaiting receipt'
                    WHEN d.state IS NOT NULL THEN d.state WHEN a.accepted_at IS NOT NULL THEN 'Accepted by shore'
                    ELSE 'Requested' END) ORDER BY a.requested_at)
                FROM voyage_assistance a JOIN food_request_coverage c ON c.id=a.id LEFT JOIN assistance_dispatch d ON d.request_id=a.id AND d.state<>'Declined'
                WHERE a.voyage_id=f.id AND a.category='Food' AND a.confirmed_at IS NULL),'[]')::text AS requests
            FROM voyage_resupply_needs f WHERE ? OR EXISTS(SELECT 1 FROM hazard_ship_accounts a WHERE a.vessel_id=f.vessel_id AND a.username=?)
            ORDER BY CASE WHEN f.shortage>0 THEN 0 WHEN f.shortage IS NULL THEN 1 ELSE 2 END,
                f.hours_left NULLS LAST,f.expected_at,f.vessel_name
            """,fleet,actor.getName());
        for(var row:rows)row.put("requests",json.readTree((String)row.get("requests")));
        return rows;
    }
    record Rate(@NotNull @DecimalMin("0.001") @Digits(integer=5,fraction=3) BigDecimal portions,@Min(0) int version){}
    @PostMapping("/{vessel}/{trip}/rate")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void rate(@PathVariable UUID vessel,@PathVariable UUID trip,@Valid @RequestBody Rate form,Authentication actor){
        access.requireAccess(vessel,actor);
        access.lockVessel(vessel);
        int changed=db.update("""
            UPDATE voyages SET food_rate=?,food_rate_version=food_rate_version+1
            WHERE id=? AND vessel_id=? AND arrived_at IS NULL AND food_rate_version=?
            """,form.portions(),trip,vessel,form.version());
        if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
