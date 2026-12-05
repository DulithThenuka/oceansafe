package lk.oceansafe.maritime;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/rendezvous/{id}")
class Rendezvous {
    private final JdbcTemplate db;
    Rendezvous(JdbcTemplate db){this.db=db;}
    record Proposal(@Min(0) int previous,@NotNull @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
                    @NotNull @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude,@NotNull @Future Instant meetAt){}
    record Reply(@Positive int revision,@NotNull @Pattern(regexp="Accepted|Change requested") String decision,
                 @NotNull @Size(max=500) String note){}
    private Map<String,Object> context(UUID id,Authentication actor,boolean lock){
        boolean fleet=VesselAccess.isShore(actor) || actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        var result=db.queryForList("""
            SELECT d.state,d.support_id,t.vessel_id,own.vessel_id AS own_id FROM assistance_dispatch d
            JOIN voyage_assistance a ON a.id=d.request_id JOIN voyages t ON t.id=a.voyage_id
            LEFT JOIN hazard_ship_accounts own ON own.username=?
            WHERE d.id=? AND (? OR own.vessel_id IN (d.support_id,t.vessel_id))
            """+(lock?" FOR UPDATE OF d":""),actor.getName(),id,fleet);
        if(result.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var row=result.get(0);
        if(lock && !Set.of("Assigned","Underway").contains(row.get("state")))throw new ResponseStatusException(HttpStatus.CONFLICT);
        return row;
    }

    @GetMapping
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> detail(@PathVariable UUID id,Authentication actor){
        var row=context(id,actor,false);
        var history=db.queryForList("SELECT * FROM meeting_status WHERE dispatch_id=? ORDER BY revision DESC",id);
        var replies=db.queryForList("""
            SELECT r.revision,r.vessel_id,v.vessel_name,r.decision,r.note,r.replied_by,r.replied_at
            FROM meeting_replies r JOIN vessels v ON v.id=r.vessel_id WHERE dispatch_id=? ORDER BY revision DESC,replied_at
            """,id);
        var vessels=db.queryForList("""
            SELECT v.id,v.vessel_name FROM vessels v WHERE v.id IN (?,?) ORDER BY v.vessel_name
            """,row.get("support_id"),row.get("vessel_id"));
        List<Map<String,Object>> routes=List.of(),fixes=List.of();
        if(VesselAccess.isShore(actor)){
            routes=db.queryForList("""
                SELECT t.vessel_id,w.latitude,w.longitude FROM voyages t JOIN voyage_waypoints w ON w.voyage_id=t.id
                WHERE t.vessel_id IN (?,?) AND t.arrived_at IS NULL ORDER BY t.vessel_id,w.sequence_no
                """,row.get("support_id"),row.get("vessel_id"));
            fixes=db.queryForList("""
                SELECT DISTINCT ON(vessel_id) vessel_id,latitude,longitude,observed_at FROM vessel_checkins
                WHERE vessel_id IN (?,?) ORDER BY vessel_id,observed_at DESC,received_at DESC,id DESC
                """,row.get("support_id"),row.get("vessel_id"));
        }
        return Map.of("dispatch",row,"history",history,"replies",replies,"vessels",vessels,"routes",routes,"fixes",fixes);
    }

    @PostMapping("/propose")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void propose(@PathVariable UUID id,@Valid @RequestBody Proposal form,Authentication actor){
        context(id,actor,true);
        int changed=db.update("""
            INSERT INTO dispatch_meetings(dispatch_id,revision,latitude,longitude,meet_at,proposed_by)
            SELECT ?,?,?,?, ?,? WHERE (SELECT coalesce(max(revision),0) FROM dispatch_meetings WHERE dispatch_id=?)=?
            """,id,form.previous()+1,form.latitude(),form.longitude(),Timestamp.from(form.meetAt()),actor.getName(),id,form.previous());
        if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
    @PostMapping("/reply")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void reply(@PathVariable UUID id,@Valid @RequestBody Reply form,Authentication actor){
        var row=context(id,actor,true);
        if(form.decision().equals("Change requested") && form.note().isBlank())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        int changed=db.update("""
            INSERT INTO meeting_replies(dispatch_id,revision,vessel_id,decision,note,replied_by)
            SELECT m.dispatch_id,m.revision,?,?,?,? FROM dispatch_meetings m WHERE m.dispatch_id=? AND m.revision=?
              AND m.meet_at>clock_timestamp() AND NOT EXISTS(SELECT 1 FROM dispatch_meetings n
                    WHERE n.dispatch_id=m.dispatch_id AND n.revision>m.revision)
            ON CONFLICT DO NOTHING
            """,row.get("own_id"),form.decision(),form.note().strip(),actor.getName(),id,form.revision());
        if(changed!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
