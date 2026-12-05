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
@RequestMapping("/api/v1/maritime/vessels/{vesselId}/voyages/{tripId}/assistance")
class AssistanceController {
    private final JdbcTemplate db;
    private final VesselAccess access;
    AssistanceController(JdbcTemplate db, VesselAccess access) { this.db=db; this.access=access; }
    record Submission(@NotNull UUID id, @NotNull @Pattern(regexp="Food|Medical supplies|Repairs|Other support") String category,
                      @NotBlank @Size(max=1000) String details,@Positive Integer portions,@Positive Integer bandageBoxes) {}
    record Delivery(@NotBlank @Size(max=500) String note) {}

    @GetMapping
    FleetController.Result<List<Map<String,Object>>> list(@PathVariable UUID vesselId,@PathVariable UUID tripId,Authentication actor) {
        access.requireAccess(vesselId,actor);
        return new FleetController.Result<>(true,db.queryForList("""
            SELECT a.*,c.planned,c.remaining,EXISTS(SELECT 1 FROM assistance_dispatch d WHERE d.request_id=a.id AND d.state<>'Declined') AS dispatched
            FROM voyage_assistance a JOIN voyages v ON v.id=a.voyage_id LEFT JOIN food_request_coverage c ON c.id=a.id
            WHERE v.vessel_id=? AND v.id=? ORDER BY a.requested_at DESC,a.id
            """,vesselId,tripId));
    }

    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void submit(@PathVariable UUID vesselId,@PathVariable UUID tripId,@Valid @RequestBody Submission s,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        if(s.portions()!=null && !"Food".equals(s.category()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if(s.bandageBoxes()!=null && !"Medical supplies".equals(s.category()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String details=s.details().strip();
        int changed=db.update("""
            INSERT INTO voyage_assistance(id,voyage_id,category,details,requested_by,requested_portions,bandage_boxes)
            SELECT ?,id,?,?,?,?,? FROM voyages WHERE vessel_id=? AND id=? AND arrived_at IS NULL
            ON CONFLICT(id) DO NOTHING
            """,s.id(),s.category(),details,actor.getName(),s.portions(),s.bandageBoxes(),vesselId,tripId);
        if(changed==0 && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM voyage_assistance a JOIN voyages v ON v.id=a.voyage_id
                WHERE a.id=? AND v.id=? AND v.vessel_id=? AND a.category=? AND a.details=? AND a.requested_by=? AND a.requested_portions IS NOT DISTINCT FROM ? AND a.bandage_boxes IS NOT DISTINCT FROM ?)
            """,Boolean.class,s.id(),tripId,vesselId,s.category(),details,actor.getName(),s.portions(),s.bandageBoxes()))) conflict();
    }

    @PostMapping("/{id}/accept")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void accept(@PathVariable UUID vesselId,@PathVariable UUID tripId,@PathVariable UUID id,Authentication actor) {
        access.requireAccess(vesselId,actor);
        int changed=db.update("""
            UPDATE voyage_assistance a SET accepted_by=?,accepted_at=COALESCE(accepted_at,now()) FROM voyages v
            WHERE a.id=? AND a.voyage_id=v.id AND v.id=? AND v.vessel_id=? AND (accepted_by IS NULL OR accepted_by=?)
            """,actor.getName(),id,tripId,vesselId,actor.getName());
        if(changed==0) conflict();
    }

    @PostMapping("/{id}/deliver")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deliver(@PathVariable UUID vesselId,@PathVariable UUID tripId,@PathVariable UUID id,@Valid @RequestBody Delivery delivery,Authentication actor) {
        access.requireAccess(vesselId,actor);
        db.queryForList("SELECT id FROM voyage_assistance WHERE id=? FOR UPDATE",UUID.class,id);
        String note=delivery.note().strip();
        int changed=db.update("""
            UPDATE voyage_assistance a SET delivered_by=?,delivery_note=?,delivered_at=COALESCE(delivered_at,now())
            FROM voyages v WHERE a.id=? AND a.voyage_id=v.id AND v.id=? AND v.vessel_id=?
              AND NOT EXISTS(SELECT 1 FROM assistance_dispatch d WHERE d.request_id=a.id AND d.state<>'Declined')
              AND a.plan_request_id IS NULL AND NOT EXISTS(SELECT 1 FROM voyage_assistance p WHERE p.plan_request_id=a.id)
              AND a.bandage_boxes IS NULL AND accepted_by=? AND (delivered_at IS NULL OR delivery_note=?)
            """,actor.getName(),note,id,tripId,vesselId,actor.getName(),note);
        if(changed==0) conflict();
    }

    @PostMapping("/{id}/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void confirm(@PathVariable UUID vesselId,@PathVariable UUID tripId,@PathVariable UUID id,Authentication actor) {
        access.requireAccess(vesselId,actor);
        db.queryForList("SELECT id FROM voyage_assistance WHERE id=(SELECT plan_request_id FROM voyage_assistance WHERE id=?) FOR UPDATE",UUID.class,id);
        db.queryForList("SELECT id FROM voyage_assistance WHERE id=? FOR UPDATE",UUID.class,id);
        access.lockVessel(vesselId);
        int changed=db.update("""
            UPDATE voyage_assistance a SET confirmed_by=COALESCE(confirmed_by,?),confirmed_at=COALESCE(confirmed_at,clock_timestamp())
            FROM voyages v WHERE a.id=? AND a.voyage_id=v.id AND v.id=? AND v.vessel_id=? AND delivered_at IS NOT NULL
            """,actor.getName(),id,tripId,vesselId);
        if(changed==0) conflict();
        db.update("""
            UPDATE voyage_assistance p SET delivered_at=child.delivered_at,delivered_by=child.delivered_by,delivery_note='All planned food deliveries received',
                confirmed_at=clock_timestamp(),confirmed_by=?
            FROM food_request_coverage c,voyage_assistance child WHERE p.id=c.id AND p.confirmed_at IS NULL AND c.received=p.requested_portions
              AND child.id=? AND p.id=child.plan_request_id
            """,actor.getName(),id);
    }

    private static void conflict() { throw new ResponseStatusException(HttpStatus.CONFLICT); }
}
