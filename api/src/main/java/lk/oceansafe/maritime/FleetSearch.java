package lk.oceansafe.maritime;

import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/searches")
class FleetSearch {
    private final JdbcTemplate db;
    private final boolean reefEnabled,tideEnabled;

    FleetSearch(JdbcTemplate db,@Value("${ship.captain.password:}") String reef,
                @Value("${ship.second.captain.password:}") String tide) {
        this.db=db;
        reefEnabled=!reef.isBlank();
        tideEnabled=!tide.isBlank();
    }
    private static final String VISIBLE="""
        FROM search_board b WHERE (? OR b.support_id=(SELECT vessel_id FROM hazard_ship_accounts WHERE username=?))
        """;
    private boolean fleet(Authentication a) {
        return VesselAccess.isShore(a) || a.getAuthorities().stream().anyMatch(r->r.getAuthority().equals("ROLE_FLEET_MANAGER"));
    }
    @GetMapping
    List<Map<String,Object>> list(Authentication a) {
        return db.queryForList("SELECT b.id,b.vessel_name,b.state "+VISIBLE+
            " ORDER BY b.closed_at NULLS FIRST,b.opened_at DESC",fleet(a),a.getName());
    }
    private List<Map<String,Object>> candidates(UUID id) {
        return db.queryForList("""
            SELECT v.id,v.vessel_name,fix.observed_at,
                ST_Distance(ST_SetSRID(ST_MakePoint(b.longitude::float8,b.latitude::float8),4326)::geography,
                    ST_SetSRID(ST_MakePoint(fix.longitude::float8,fix.latitude::float8),4326)::geography)/1852 AS miles
            FROM search_board b JOIN vessels v ON v.id<>b.vessel_id AND v.status='ACTIVE'
            JOIN hazard_ship_accounts a ON a.vessel_id=v.id
            LEFT JOIN LATERAL (SELECT latitude,longitude,observed_at FROM vessel_checkins WHERE vessel_id=v.id
                ORDER BY observed_at DESC,received_at DESC,id LIMIT 1) fix ON true
            WHERE b.id=? AND ((a.username='captain' AND ?) OR (a.username='captain2' AND ?))
            ORDER BY miles NULLS LAST,v.vessel_name
            """,id,reefEnabled,tideEnabled);
    }
    @GetMapping("/{id}")
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> detail(@PathVariable UUID id,Authentication a) {
        var rows=db.queryForList("SELECT b.* "+VISIBLE+" AND b.id=?",fleet(a),a.getName(),id);
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var events=db.queryForList("""
            SELECT recorded_at,actor,activity,note FROM fleet_search_events WHERE search_id=? ORDER BY version
            """,id);
        var reports=db.queryForList("""
            SELECT k.id,k.latitude,k.longitude,k.observed_at,k.received_at FROM fleet_searches c
            JOIN vessel_checkins k ON k.voyage_id=c.voyage_id AND k.received_at>=c.opened_at
                AND (c.closed_at IS NULL OR k.received_at<=c.closed_at)
            WHERE c.id=? ORDER BY k.received_at DESC,k.id
            """,id);
        return Map.of("record",rows.get(0),"events",events,"reports",reports,"supports",
            VesselAccess.isShore(a) && "Open".equals(rows.get(0).get("state"))?candidates(id):List.of());
    }
    record Opening(@NotNull UUID voyage,@NotNull java.time.Instant dueAt) {}
    @PostMapping
    @Transactional
    public UUID open(@Valid @RequestBody Opening form,Authentication a) {
        var ids=db.queryForList("""
            INSERT INTO fleet_searches(voyage_id,missed_at)
            SELECT id,due_at FROM active_checkin_schedules WHERE id=? AND due_at<now()
                AND date_trunc('milliseconds',due_at)=date_trunc('milliseconds',?::timestamptz)
            ON CONFLICT DO NOTHING RETURNING id
            """,UUID.class,form.voyage(),java.sql.Timestamp.from(form.dueAt()));
        if(ids.isEmpty()) throw conflict();
        UUID id=ids.get(0);
        event(id,0,a,"Opened","Scheduled check-in missed.");
        return id;
    }

    record Update(@NotNull @Min(0) Integer version,UUID support,@Size(max=700) String note) {}
    private ResponseStatusException conflict(){return new ResponseStatusException(HttpStatus.CONFLICT);}
    private void event(UUID id,int version,Authentication a,String activity,String note) {
        db.update("INSERT INTO fleet_search_events(search_id,version,actor,activity,note) VALUES (?,?,?,?,?)",
            id,version,a.getName(),activity,note);
    }
    @PostMapping("/{id}/{action}")
    @Transactional
    public void update(@PathVariable UUID id,@PathVariable String action,@Valid @RequestBody Update form,Authentication a) {
        var rows=db.queryForList("SELECT state,support_id,version FROM fleet_searches WHERE id=? FOR UPDATE",id);
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var row=rows.get(0);
        UUID support=(UUID)row.get("support_id");
        boolean shore=VesselAccess.isShore(a);
        if(!shore && db.queryForList("SELECT vessel_id FROM hazard_ship_accounts WHERE username=? AND vessel_id=?",
                a.getName(),support).isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!form.version().equals(row.get("version")) || "Closed".equals(row.get("state")))throw conflict();
        String state=(String)row.get("state"),note=form.note()==null?"":form.note().strip(),activity;
        switch(action) {
            case "assign" -> {
                if(!shore || !state.equals("Open"))throw conflict();
                var vessel=candidates(id).stream().filter(r->r.get("id").equals(form.support())).findFirst().orElseThrow(this::conflict);
                support=form.support();state="Assigned";activity="Assigned to "+vessel.get("vessel_name");
            }
            case "accept","decline" -> {
                if(shore || !state.equals("Assigned"))throw conflict();
                if(action.equals("accept")){state="Searching";activity="Assignment accepted";}
                else {state="Open";support=null;activity="Assignment declined";}
            }
            case "report" -> {
                if(shore || !state.equals("Searching"))throw conflict();
                activity="Search report";
            }
            case "close" -> {
                if(!shore)throw conflict();
                state="Closed";activity="Closed";
            }
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        if(note.isBlank() && !action.equals("accept"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        db.update("""
            UPDATE fleet_searches SET support_id=?,state=?,version=version+1,
                closed_at=CASE WHEN ?='Closed' THEN clock_timestamp() END WHERE id=?
            """,support,state,state,id);
        event(id,form.version()+1,a,activity,note);
    }
}
