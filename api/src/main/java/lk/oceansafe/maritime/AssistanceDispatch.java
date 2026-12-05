package lk.oceansafe.maritime;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/dispatch")
class AssistanceDispatch {
    private final JdbcTemplate db;
    private final boolean reef,tide;
    AssistanceDispatch(JdbcTemplate db,@Value("${ship.captain.password:}") String first,
                       @Value("${ship.second.captain.password:}") String second){
        this.db=db;reef=!first.isBlank();tide=!second.isBlank();
    }
    record Assignment(@NotNull UUID support,@NotBlank @Size(max=500) String supplies,
                      @NotNull @Future Instant eta,@Min(0) int previousAttempt,@Positive Integer portions,UUID batchId){}
    record Action(@NotNull @Pattern(regexp="accept|decline|eta|handover") String action,
                  @Min(0) int version,@Size(max=500) String note,Instant eta){}
    private List<Map<String,Object>> supports(){
        return db.queryForList("""
            SELECT DISTINCT v.id,v.vessel_name,stock.available,f.arrival_balance AS surplus,
                f.net-f.arrival_balance AS expected_use FROM vessels v JOIN vessel_food_stock stock ON stock.id=v.id JOIN hazard_ship_accounts a ON a.vessel_id=v.id
            LEFT JOIN voyage_food_forecasts f ON f.vessel_id=v.id
            WHERE v.status='ACTIVE' AND ((a.username='captain' AND ?) OR (a.username='captain2' AND ?))
            ORDER BY v.vessel_name,v.id
            """,reef,tide);
    }

    @GetMapping
    Map<String,Object> board(Authentication actor){
        boolean shore=VesselAccess.isShore(actor);
        boolean fleet=shore || actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        var rows=db.queryForList("""
            SELECT a.id AS request_id,m.status AS meeting_status,a.plan_request_id,c.planned,c.remaining,c.received,c.arranged,
                n.arrival_balance,n.uncovered,n.arranged AS voyage_arranged,n.expected_at AS arrival_eta,t.id AS voyage_id,t.vessel_id,v.vessel_name,a.category,a.details,a.requested_portions,d.food_portions,a.bandage_boxes,b.code AS batch_code,b.expiry::text AS batch_expiry,
                a.delivered_at,a.delivered_by,a.delivery_note,a.confirmed_at,a.confirmed_by,
                d.id,d.support_id,s.vessel_name AS support_name,d.supplies,d.eta,d.state,d.attempt,d.version,
                d.assigned_at,d.assigned_by,d.response_note,d.responded_by,d.responded_at,
                COALESCE(d.support_id=own.vessel_id,false) AS is_support,
                COALESCE(t.vessel_id=own.vessel_id,false) AS is_recipient,
                CASE WHEN ? OR t.vessel_id=own.vessel_id THEN (
                    SELECT string_agg(w.report_id::text,',' ORDER BY w.report_id) FROM incident_assistance l
                    JOIN warning_deliveries w ON w.id=l.delivery_id WHERE l.request_id=coalesce(a.plan_request_id,a.id)) END AS incidents
            FROM voyage_assistance a JOIN voyages t ON t.id=a.voyage_id JOIN vessels v ON v.id=t.vessel_id
            LEFT JOIN food_request_coverage c ON c.id=a.id
            LEFT JOIN hazard_ship_accounts own ON own.username=?
            LEFT JOIN voyage_resupply_needs n ON n.id=t.id AND (? OR t.vessel_id=own.vessel_id)
            LEFT JOIN LATERAL (SELECT * FROM assistance_dispatch x WHERE x.request_id=a.id
                ORDER BY x.attempt DESC LIMIT 1) d ON true
            LEFT JOIN LATERAL (SELECT status FROM meeting_status WHERE dispatch_id=d.id ORDER BY revision DESC LIMIT 1) m ON true
            LEFT JOIN bandage_batches b ON b.id=d.batch_id
            LEFT JOIN vessels s ON s.id=d.support_id
            WHERE a.accepted_at IS NOT NULL AND (d.id IS NOT NULL OR (? AND a.delivered_at IS NULL))
              AND (? OR t.vessel_id=own.vessel_id OR d.support_id=own.vessel_id)
            ORDER BY a.confirmed_at NULLS FIRST,d.eta NULLS LAST,a.requested_at,a.id
            """,fleet,actor.getName(),fleet,shore,fleet);
        var batches=shore?db.queryForList("""
            SELECT vessel_id,batch_id,code,expiry::text AS expiry,available FROM bandage_inventory
            WHERE days_left>=0 AND available>0 ORDER BY expiry,code
            """):List.of();
        return Map.of("rows",rows,"supports",shore?supports():List.of(),"batches",batches);
    }
    private void lock(UUID request){
        if(db.queryForList("SELECT id FROM voyage_assistance WHERE id=? FOR UPDATE",UUID.class,request).isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
    private static void require(boolean condition){
        if(!condition)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
    @PostMapping("/{request}/assign")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void assign(@PathVariable UUID request,@Valid @RequestBody Assignment form,Authentication actor){
        lock(request);
        require(supports().stream().anyMatch(s->form.support().equals(s.get("id"))));
        db.queryForObject("SELECT id FROM vessels WHERE id=? FOR UPDATE",UUID.class,form.support());
        require(db.update("""
            INSERT INTO assistance_dispatch(request_id,attempt,support_id,supplies,eta,assigned_by,food_portions,batch_id)
            SELECT a.id,?,stock.id,?,?,?,qty.portions,qty.batch FROM voyage_assistance a JOIN voyages t ON t.id=a.voyage_id
            JOIN vessel_food_stock stock ON stock.id=? AND stock.id<>t.vessel_id
            CROSS JOIN (SELECT ?::integer AS portions,?::uuid AS batch) qty
            WHERE a.id=? AND a.accepted_at IS NOT NULL AND a.delivered_at IS NULL
              AND ((a.category='Food' AND qty.portions>0 AND (a.requested_portions IS NULL OR a.requested_portions=qty.portions)
                       AND stock.available>=qty.portions)
                   OR (a.category<>'Food' AND qty.portions IS NULL))
              AND ((a.bandage_boxes IS NULL AND qty.batch IS NULL) OR EXISTS (
                    SELECT 1 FROM bandage_inventory b WHERE b.batch_id=qty.batch AND b.vessel_id=stock.id
                      AND b.available>=a.bandage_boxes AND b.expiry>=(?::timestamptz AT TIME ZONE 'Asia/Colombo')::date))
              AND a.plan_request_id IS NULL AND NOT EXISTS (SELECT 1 FROM voyage_assistance p WHERE p.plan_request_id=a.id)
              AND (SELECT count(*) FROM assistance_dispatch WHERE request_id=a.id)=?
            ON CONFLICT DO NOTHING
            """,form.previousAttempt()+1,form.supplies().strip(),Timestamp.from(form.eta()),actor.getName(),
                form.support(),form.portions(),form.batchId(),request,Timestamp.from(form.eta()),form.previousAttempt())==1);
    }
    record Allocation(@NotNull UUID id,@NotNull UUID support,@Positive int portions,@NotNull @Future Instant eta){}
    @PostMapping("/{request}/plan")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void plan(@PathVariable UUID request,@Valid @RequestBody Allocation form,Authentication actor){
        lock(request);
        var vessel=db.queryForObject("SELECT t.vessel_id FROM voyage_assistance a JOIN voyages t ON t.id=a.voyage_id WHERE a.id=?",UUID.class,request);
        require(!form.support().equals(vessel));
        db.queryForList("SELECT id FROM vessels WHERE id IN (?,?) ORDER BY id FOR UPDATE",UUID.class,vessel,form.support());
        require(supports().stream().anyMatch(s->form.support().equals(s.get("id"))));
        var eta=Timestamp.from(form.eta());
        int added=db.update("""
            INSERT INTO voyage_assistance(id,voyage_id,plan_request_id,category,details,requested_by,requested_portions,accepted_at,accepted_by)
            SELECT ?,a.voyage_id,a.id,'Food',a.details,a.requested_by,?,clock_timestamp(),?
            FROM voyage_assistance a JOIN food_request_coverage c ON c.id=a.id
            JOIN voyage_resupply_needs n ON n.id=a.voyage_id
            JOIN voyage_food_forecasts donor ON donor.vessel_id=?
            WHERE a.id=? AND a.accepted_at IS NOT NULL AND a.delivered_at IS NULL
              AND NOT EXISTS(SELECT 1 FROM assistance_dispatch d WHERE d.request_id=a.id AND d.state<>'Declined')
              AND least(donor.available,donor.arrival_balance)>=? AND donor.arrival_balance IS NOT NULL
              AND c.remaining>=? AND n.uncovered>=? AND n.expected_at>=?
            ON CONFLICT DO NOTHING
            """,form.id(),form.portions(),actor.getName(),form.support(),request,form.portions(),form.portions(),form.portions(),eta);
        if(added==0){
            require(Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM voyage_assistance a JOIN assistance_dispatch d ON d.request_id=a.id
                    WHERE a.id=? AND a.plan_request_id=? AND d.support_id=? AND a.requested_portions=? AND d.assigned_by=?)
                """,Boolean.class,form.id(),request,form.support(),form.portions(),actor.getName())));
            return;
        }
        db.update("""
            INSERT INTO assistance_dispatch(request_id,attempt,support_id,supplies,eta,assigned_by,food_portions)
            VALUES(?,1,?,'Food portions',?,?,?)
            """,form.id(),form.support(),eta,actor.getName(),form.portions());
    }

    @PostMapping("/{request}/{id}/action")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void act(@PathVariable UUID request,@PathVariable UUID id,@Valid @RequestBody Action form,Authentication actor){
        lock(request);
        var rows=db.queryForList("""
            SELECT d.state,d.food_portions,d.support_id,d.batch_id,d.eta,a.bandage_boxes FROM assistance_dispatch d JOIN hazard_ship_accounts own ON own.vessel_id=d.support_id
            JOIN voyage_assistance a ON a.id=d.request_id
            WHERE own.username=? AND d.id=? AND a.id=? AND d.version=? AND a.delivered_at IS NULL
            """,actor.getName(),id,request,form.version());
        require(!rows.isEmpty());
        var dispatch=rows.get(0);
        var state=dispatch.get("state");
        var batch=dispatch.get("batch_id");
        if(batch!=null && !"decline".equals(form.action())){
            Instant target=switch(form.action()){
                case "eta" -> form.eta();
                case "accept" -> ((Timestamp)dispatch.get("eta")).toInstant();
                default -> Instant.now();
            };
            if(target==null || !Boolean.TRUE.equals(db.queryForObject("""
                SELECT expiry >= (greatest(clock_timestamp(),?::timestamptz) AT TIME ZONE 'Asia/Colombo')::date
                FROM bandage_batches WHERE id=?
                """,Boolean.class,Timestamp.from(target),batch)))throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY);
        }
        switch(form.action()){
            case "accept","decline" -> {
                require("Assigned".equals(state) || ("decline".equals(form.action()) && batch!=null && "Underway".equals(state)));
                if(form.action().equals("decline"))require(form.note()!=null && !form.note().isBlank());
                db.update("UPDATE assistance_dispatch SET state=?,response_note=?,responded_by=?,responded_at=clock_timestamp(),version=version+1 WHERE id=?",
                    form.action().equals("accept")?"Underway":"Declined",form.note(),actor.getName(),id);
            }
            case "eta" -> {
                require("Underway".equals(state) && form.eta()!=null && form.eta().isAfter(Instant.now()));
                db.update("UPDATE assistance_dispatch SET eta=?,version=version+1 WHERE id=?",Timestamp.from(form.eta()),id);
            }
            case "handover" -> {
                require("Underway".equals(state) && form.note()!=null && !form.note().isBlank());
                if(batch!=null){
                    db.queryForObject("SELECT id FROM vessels WHERE id=? FOR UPDATE",UUID.class,dispatch.get("support_id"));
                    require(db.update("""
                        UPDATE bandage_counts c SET boxes=boxes-? WHERE vessel_id=? AND batch_id=? AND boxes>=?
                        AND EXISTS(SELECT 1 FROM bandage_batches b WHERE b.id=c.batch_id
                            AND b.expiry>=(clock_timestamp() AT TIME ZONE 'Asia/Colombo')::date)
                        """,dispatch.get("bandage_boxes"),dispatch.get("support_id"),batch,dispatch.get("bandage_boxes"))==1);
                }
                if(dispatch.get("food_portions")!=null){
                    var vessel=dispatch.get("support_id");
                    db.queryForObject("SELECT id FROM vessels WHERE id=? FOR UPDATE",UUID.class,vessel);
                    require(Boolean.TRUE.equals(db.queryForObject("SELECT aboard>=? FROM vessel_food_stock WHERE id=?",
                        Boolean.class,dispatch.get("food_portions"),vessel)));
                }
                db.update("UPDATE voyage_assistance SET delivered_by=?,delivered_at=clock_timestamp(),delivery_note=? WHERE id=?",
                    actor.getName(),form.note().strip(),request);
                db.update("UPDATE assistance_dispatch SET state='Handed over',version=version+1 WHERE id=?",id);
            }
        }
    }
}
