package lk.oceansafe.maritime;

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
@RequestMapping("/api/v1/repairs")
class VesselRepairs {
    private final JdbcTemplate db;
    VesselRepairs(JdbcTemplate db){this.db=db;}
    record Defect(@NotNull UUID id,UUID voyage,@NotBlank @Size(max=700) String description){}
    record Assignment(@NotNull @Pattern(regexp="captain|officer") String owner,@NotNull LocalDate due){}
    record Note(@NotBlank @Size(max=500) String note){}
    private void changed(int n){if(n!=1)throw new ResponseStatusException(HttpStatus.CONFLICT);}

    @GetMapping
    Map<String,Object> board(Authentication actor){
        boolean captain=actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_SHIP_CAPTAIN"));
        var rows=db.queryForList("""
            SELECT * FROM repair_register WHERE (? OR vessel_id=(SELECT vessel_id FROM hazard_ship_accounts WHERE username=?))
            ORDER BY verified_at NULLS FIRST,overdue DESC,due_on,reported_at DESC,id
            """,!captain,actor.getName());
        var voyages=captain?db.queryForList("""
            SELECT t.id,t.origin,t.destination,t.departed_at FROM voyages t JOIN hazard_ship_accounts a ON a.vessel_id=t.vessel_id
            WHERE a.username=? ORDER BY t.departed_at DESC,t.id
            """,actor.getName()):List.of();
        return Map.of("rows",rows,"voyages",voyages);
    }
    @PostMapping("/report")
    void report(@Valid @RequestBody Defect d,Authentication actor){
        int added=db.update("""
            INSERT INTO vessel_repairs(id,vessel_id,voyage_id,description,reported_by)
            SELECT ?,a.vessel_id,?::uuid,?,a.username FROM hazard_ship_accounts a
            WHERE a.username=? AND (?::uuid IS NULL OR EXISTS(SELECT 1 FROM voyages WHERE id=? AND vessel_id=a.vessel_id))
            ON CONFLICT DO NOTHING
            """,d.id(),d.voyage(),d.description().strip(),actor.getName(),d.voyage(),d.voyage());
        if(added==0 && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM vessel_repairs r JOIN hazard_ship_accounts a ON a.vessel_id=r.vessel_id
                WHERE r.id=? AND r.reported_by=a.username AND a.username=? AND r.voyage_id IS NOT DISTINCT FROM ?::uuid AND r.description=?)
            """,Boolean.class,d.id(),actor.getName(),d.voyage(),d.description().strip())))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
    @PostMapping("/{id}/assign")
    void assign(@PathVariable UUID id,@Valid @RequestBody Assignment a,Authentication actor){
        changed(db.update("""
            UPDATE vessel_repairs SET owner=CASE WHEN ?='captain' THEN reported_by ELSE ? END,due_on=?,assigned_by=?
            WHERE id=? AND owner IS NULL
            """,a.owner(),actor.getName(),a.due(),actor.getName(),id));
    }
    @PostMapping("/{id}/repair")
    void repaired(@PathVariable UUID id,@Valid @RequestBody Note n,Authentication actor){
        changed(db.update("""
            UPDATE vessel_repairs SET repaired_by=?,repaired_at=clock_timestamp(),repair_note=?
            WHERE id=? AND owner IS NOT NULL AND repaired_at IS NULL AND
            (owner=? OR vessel_id=(SELECT vessel_id FROM hazard_ship_accounts WHERE username=?))
            """,actor.getName(),n.note().strip(),id,actor.getName(),actor.getName()));
    }
    @PostMapping("/{id}/verify")
    @Transactional
    public void verify(@PathVariable UUID id,@Valid @RequestBody Note n,Authentication actor){
        changed(db.update("""
            UPDATE vessel_repairs SET verified_by=?,verified_at=clock_timestamp(),verification_note=?
            WHERE id=? AND repaired_at IS NOT NULL AND verified_at IS NULL
            """,actor.getName(),n.note().strip(),id));
        db.update("""
            UPDATE post_voyage_actions SET closed_at=clock_timestamp(),outcome=? WHERE repair_id=? AND closed_at IS NULL
            """,n.note().strip(),id);
    }

    // Called in the review transaction so the task and its source always agree.
    void convert(UUID voyage,UUID action,Authentication officer){
        UUID repair=UUID.randomUUID();
        changed(db.update("""
            INSERT INTO vessel_repairs(id,vessel_id,voyage_id,description,reported_by,owner,due_on,assigned_by)
            SELECT ?,v.vessel_id,v.id,a.description,?,a.owner,a.due_on,?
            FROM post_voyage_actions a JOIN voyages v ON v.id=a.voyage_id
            WHERE a.id=? AND v.id=? AND a.owner IS NOT NULL AND a.closed_at IS NULL AND a.repair_id IS NULL
            """,repair,officer.getName(),officer.getName(),action,voyage));
        changed(db.update("UPDATE post_voyage_actions SET repair_id=? WHERE id=? AND closed_at IS NULL AND repair_id IS NULL",repair,action));
    }
}
