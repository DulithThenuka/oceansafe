package lk.oceansafe.maritime;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import lk.oceansafe.maritime.VoyageController.Waypoint;

@RestController
@RequestMapping("/api/v1/readiness")
class VoyageReadiness {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final VoyageController voyages;
    private final VesselAccess access;
    VoyageReadiness(JdbcTemplate db,ObjectMapper json,VoyageController voyages,VesselAccess access){
        this.db=db; this.json=json; this.voyages=voyages; this.access=access;
    }
    record Plan(@NotNull @Size(max=120) String origin,@NotNull @Size(max=120) String destination,Instant eta,
        @PositiveOrZero Integer food,@NotNull @Size(max=500) String medicine,@Min(1) @Max(24) Integer hours,
        @NotNull @Size(max=100) List<@Valid @NotNull Waypoint> points){}
    record Draft(@NotNull UUID id,@Min(0) int version,@Valid @NotNull Plan plan,boolean submit,@NotNull List<@NotNull UUID> crew){}
    record Decision(@Min(1) int version,@Size(max=700) String note){}
    private static void check(boolean ok,String reason){
        if(!ok)throw new ResponseStatusException(HttpStatus.CONFLICT,reason);
    }
    private static boolean captain(Authentication actor){
        return actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_SHIP_CAPTAIN"));
    }
    private UUID own(Authentication actor){
        var rows=db.queryForList("SELECT vessel_id FROM hazard_ship_accounts WHERE username=?",UUID.class,actor.getName());
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return rows.get(0);
    }
    @GetMapping
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> board(Authentication actor){
        boolean ship=captain(actor);
        boolean namedRoster=ship || VesselAccess.isShore(actor);
        var rows=db.queryForList("""
            SELECT p.id,p.vessel_id,v.vessel_name,p.status,p.version,p.details::text AS details,CASE WHEN ? THEN p.roster::text ELSE '[]' END AS roster,
                jsonb_array_length(p.roster) AS crew_count,
                p.roster=r.crew AS roster_current,p.voyage_id,t.arrived_at,
                EXISTS(SELECT 1 FROM voyages a WHERE a.vessel_id=v.id AND a.arrived_at IS NULL) AS at_sea
            FROM readiness_plans p JOIN vessels v ON v.id=p.vessel_id JOIN readiness_rosters r ON r.id=v.id
            LEFT JOIN voyages t ON t.id=p.voyage_id WHERE (? OR v.id=(SELECT vessel_id FROM hazard_ship_accounts WHERE username=?))
            ORDER BY (p.voyage_id IS NULL) DESC,v.vessel_name,t.departed_at DESC
            """,namedRoster,!ship,actor.getName());
        var events=db.queryForList("""
            SELECT e.* FROM readiness_events e JOIN readiness_plans p ON p.id=e.plan_id
            WHERE (? OR p.vessel_id=(SELECT vessel_id FROM hazard_ship_accounts WHERE username=?))
            ORDER BY e.plan_id,e.version
            """,!ship,actor.getName());
        var crew=ship?db.queryForObject("SELECT crew::text FROM readiness_rosters WHERE id=?",String.class,own(actor)):"[]";
        var repairs=db.queryForList("""
            SELECT id,vessel_id,description,status,overdue FROM repair_register WHERE verified_at IS NULL
              AND (? OR vessel_id=(SELECT vessel_id FROM hazard_ship_accounts WHERE username=?))
            ORDER BY overdue DESC,due_on,id
            """,!ship,actor.getName());
        return Map.of("rows",rows,"events",events,"crew",crew,"repairs",repairs);
    }
    @GetMapping("/{id}/hazards")
    List<Map<String,Object>> hazards(@PathVariable UUID id){
        return db.queryForList("""
            WITH pts AS (
                SELECT n,ST_SetSRID(ST_MakePoint((p->>'longitude')::float8,(p->>'latitude')::float8),4326) AS a
                FROM readiness_plans r CROSS JOIN LATERAL jsonb_array_elements(r.details->'points') WITH ORDINALITY e(p,n)
                WHERE r.id=?
            ), legs AS (SELECT n,a,lead(a) OVER(ORDER BY n) b FROM pts),
            paths AS (SELECT n,(CASE WHEN ST_Equals(a,b) THEN a ELSE ST_MakeLine(a,b) END)::geography line FROM legs WHERE b IS NOT NULL)
            SELECT DISTINCT ON(h.id) h.id,h.details,n AS leg,ST_Distance(line,fix)/1852 AS miles
            FROM paths CROSS JOIN hazard_reports h CROSS JOIN LATERAL
                (SELECT ST_SetSRID(ST_MakePoint(h.longitude,h.latitude),4326)::geography fix) pt
            WHERE h.closed_at IS NULL AND h.decision IS DISTINCT FROM 'Dismissed' AND ST_DWithin(line,fix,25*1852)
            ORDER BY h.id,miles,n
            """,id);
    }
    private void event(UUID id,int version,String activity,Authentication actor,String note){
        db.update("INSERT INTO readiness_events(plan_id,version,activity,actor,note) VALUES(?,?,?,?,?)",
            id,version,activity,actor.getName(),note);
    }
    @PostMapping("/draft")
    @Transactional
    public void save(@Valid @RequestBody Draft d,Authentication actor) throws JsonProcessingException {
        UUID vessel=own(actor);
        access.lockVessel(vessel);
        Plan p=d.plan();
        if(d.submit() && (p.origin().isBlank() || p.destination().isBlank() || p.eta()==null ||
            !p.eta().isAfter(Instant.now()) || p.food()==null || p.medicine().isBlank() || p.hours()==null || p.points().size()<2))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if(d.submit()){
            var crew=db.queryForList("SELECT id FROM crew_assignments WHERE vessel_id=? AND signed_off_at IS NULL",UUID.class,vessel);
            check(new HashSet<>(crew).equals(new HashSet<>(d.crew())),"Roster changed since draft was displayed");
        }
        String status=d.submit()?"Awaiting review":"Preparing",details=json.writeValueAsString(p);
        int count;
        if(d.version()==0){
            count=db.update("""
                INSERT INTO readiness_plans(id,vessel_id,status,details,roster)
                SELECT ?,id,?,?::jsonb,crew FROM readiness_rosters WHERE id=? ON CONFLICT DO NOTHING
                """,d.id(),status,details,vessel);
        }else{
            count=db.update("""
                UPDATE readiness_plans p SET details=?::jsonb,roster=r.crew,status=?,version=version+1
                FROM readiness_rosters r WHERE p.id=? AND p.vessel_id=r.id AND r.id=? AND p.version=?
                AND p.status IN ('Preparing','Changes requested')
                """,details,status,d.id(),vessel,d.version());
        }
        check(count==1,"Plan changed");
        event(d.id(),d.version()+1,d.submit()?"Submitted":"Draft saved",actor,"");
    }
    @PostMapping("/{id}/{action}")
    @Transactional
    public void transition(@PathVariable UUID id,@PathVariable String action,@Valid @RequestBody Decision d,Authentication actor) throws JsonProcessingException {
        var ids=db.queryForList("SELECT vessel_id FROM readiness_plans WHERE id=?",UUID.class,id);
        if(ids.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        UUID vessel=ids.get(0);
        access.requireAccess(vessel,actor);
        access.lockVessel(vessel);
        var row=db.queryForMap("""
            SELECT p.status,p.version,p.details::text, p.roster=r.crew AS roster_current
            FROM readiness_plans p JOIN readiness_rosters r ON r.id=p.vessel_id WHERE p.id=? FOR UPDATE OF p
            """,id);
        check(row.get("version").equals(d.version()),"Plan changed");
        String previous=row.get("status").toString(),status,activity,note=d.note()==null?"":d.note().strip();
        Plan p=json.readValue(row.get("details").toString(),Plan.class);
        UUID trip=null;
        switch(action){
            case "approve","return" -> {
                check(VesselAccess.isShore(actor) && previous.equals("Awaiting review"),"Review has changed");
                if(action.equals("return") && note.isBlank())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                status=action.equals("approve")?"Approved":"Changes requested";activity=status;
            }
            case "revise" -> {
                check(captain(actor) && (previous.equals("Approved") || previous.equals("Awaiting review")),"Plan cannot be revised");
                status="Preparing";activity="Reopened for editing";
            }
            case "depart" -> {
                check(captain(actor) && previous.equals("Approved"),"Approval required");
                status="Departed";activity=status;trip=id;
            }
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if(action.equals("approve") || action.equals("depart")){
            check(Boolean.TRUE.equals(row.get("roster_current")) && p.eta().isAfter(Instant.now()),"Roster or ETA needs revision");
        }
        if(trip!=null){
            voyages.depart(vessel,new VoyageController.Departure(trip,p.origin(),p.destination(),Instant.now(),p.eta(),p.food(),p.medicine(),p.points()),actor);
            db.update("UPDATE voyages SET checkin_hours=? WHERE id=?",p.hours(),trip);
        }
        db.update("UPDATE readiness_plans SET status=?,voyage_id=?,version=version+1 WHERE id=?",status,trip,id);
        event(id,d.version()+1,activity,actor,note);
    }
}
