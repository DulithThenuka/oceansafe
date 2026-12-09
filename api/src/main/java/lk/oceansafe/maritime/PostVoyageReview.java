package lk.oceansafe.maritime;

import java.time.LocalDate;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/post-voyage/{id}")
class PostVoyageReview {
    private final JdbcTemplate db;
    private final VesselAccess access;
    private final VesselRepairs repairs;
    PostVoyageReview(JdbcTemplate db,VesselAccess access,VesselRepairs repairs){this.db=db;this.access=access;this.repairs=repairs;}
    record Report(@NotBlank @Size(max=2000) String explanation,
                  @NotNull @Size(max=30) List<@NotBlank @Size(max=500) String> flags){}
    record Assignment(UUID id,@Size(max=500) String description,@NotNull @Pattern(regexp="captain|officer") String owner,@NotNull LocalDate due,boolean repair){}
    record Review(@Size(max=1000) String note,@NotNull @Size(max=60) List<@NotNull @Valid Assignment> actions){}
    record Completion(@NotBlank @Size(max=500) String outcome){}

    private Map<String,Object> voyage(UUID id,Authentication actor){
        var rows=db.queryForList("""
            SELECT t.vessel_id,v.vessel_name,t.origin,t.destination,t.departed_at,t.arrived_at,t.expected_at,
                coalesce(first.previous_eta,t.expected_at) AS original_eta
            FROM voyages t JOIN vessels v ON v.id=t.vessel_id
            LEFT JOIN voyage_eta_revisions first ON first.voyage_id=t.id AND first.version=1
            WHERE t.id=? AND t.arrived_at IS NOT NULL
            """,id);
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var trip=rows.get(0);
        if(actor.getAuthorities().stream().noneMatch(r->r.getAuthority().equals("ROLE_FLEET_MANAGER")))
            access.requireAccess((UUID)trip.get("vessel_id"),actor);
        return trip;
    }

    @GetMapping
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> detail(@PathVariable UUID id,Authentication actor){
        var trip=voyage(id,actor);
        var evidence=db.queryForList("""
            SELECT 'Warning' AS kind,h.reviewed_at AS stamp,h.details AS description FROM voyages t
            JOIN warning_deliveries d ON d.recipient_id=t.vessel_id JOIN hazard_reports h ON h.id=d.report_id
            WHERE t.id=? AND h.decision='Issued' AND (d.route_voyage_id=t.id OR
                (d.route_voyage_id IS NULL AND h.reviewed_at BETWEEN t.departed_at AND t.arrived_at))
            UNION ALL SELECT 'Route decision · '||status,submitted_at,reason FROM route_proposals WHERE voyage_id=?
            UNION ALL SELECT 'ETA revision',revised_at,reason FROM voyage_eta_revisions WHERE voyage_id=?
            UNION ALL SELECT 'Assistance · '||category,requested_at,details FROM voyage_assistance WHERE voyage_id=?
            ORDER BY stamp,kind,description
            """,id,id,id,id);
        return Map.of("trip",trip,"evidence",evidence,
            "reports",db.queryForList("SELECT * FROM post_voyage_reports WHERE voyage_id=?",id),
            "actions",db.queryForList("SELECT * FROM post_voyage_actions WHERE voyage_id=? ORDER BY due_on,description,id",id));
    }
    private void require(boolean ok){if(!ok)throw new ResponseStatusException(HttpStatus.CONFLICT);}
    @PostMapping("/submit")
    @Transactional
    public void submit(@PathVariable UUID id,@Valid @RequestBody Report r,Authentication actor){
        voyage(id,actor);
        require(db.update("""
            INSERT INTO post_voyage_reports(voyage_id,explanation,submitted_by) VALUES(?,?,?) ON CONFLICT DO NOTHING
            """,id,r.explanation().strip(),actor.getName())==1);
        for(String flag:r.flags())db.update("INSERT INTO post_voyage_actions(voyage_id,description) VALUES(?,?)",id,flag.strip());
    }
    @PostMapping("/review")
    @Transactional
    public void review(@PathVariable UUID id,@Valid @RequestBody Review r,Authentication actor){
        voyage(id,actor);
        var authors=db.queryForList("SELECT submitted_by FROM post_voyage_reports WHERE voyage_id=? AND reviewed_at IS NULL FOR UPDATE",String.class,id);
        require(!authors.isEmpty());
        for(var a:r.actions()){
            String owner=a.owner().equals("captain")?authors.get(0):actor.getName();
            UUID actionId=a.id();
            if(actionId==null){
                if(a.description()==null || a.description().isBlank())throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                actionId=UUID.randomUUID();
                db.update("INSERT INTO post_voyage_actions(id,voyage_id,description,owner,due_on) VALUES(?,?,?,?,?)",
                    actionId,id,a.description().strip(),owner,a.due());
            }else require(db.update("UPDATE post_voyage_actions SET owner=?,due_on=? WHERE id=? AND voyage_id=? AND owner IS NULL",
                owner,a.due(),actionId,id)==1);
            if(a.repair())repairs.convert(id,actionId,actor);
        }
        require(db.update("""
            UPDATE post_voyage_reports SET reviewed_by=?,reviewed_at=clock_timestamp(),review_note=?
            WHERE voyage_id=? AND NOT EXISTS(SELECT 1 FROM post_voyage_actions WHERE voyage_id=? AND owner IS NULL)
            """,actor.getName(),r.note(),id,id)==1);
    }
    @PostMapping("/actions/{task}/repair")
    @Transactional
    public void convert(@PathVariable UUID id,@PathVariable UUID task,Authentication actor){
        voyage(id,actor);
        repairs.convert(id,task,actor);
    }
    @PostMapping("/actions/{task}/complete")
    @Transactional
    public void complete(@PathVariable UUID id,@PathVariable UUID task,@Valid @RequestBody Completion c,Authentication actor){
        voyage(id,actor);
        require(db.update("""
            UPDATE post_voyage_actions SET closed_at=clock_timestamp(),outcome=?
            WHERE id=? AND voyage_id=? AND owner=? AND closed_at IS NULL AND repair_id IS NULL
            """,c.outcome().strip(),task,id,actor.getName())==1);
    }
}
