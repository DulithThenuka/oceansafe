package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.sql.Timestamp;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime/vessels/{vesselId}/voyages")
class VoyageController {
    private final JdbcTemplate db;
    private final VesselAccess access;
    VoyageController(JdbcTemplate db,VesselAccess access) { this.db=db; this.access=access; }
    record Departure(@NotNull UUID id,@NotBlank @Size(max=120) String origin,
        @NotBlank @Size(max=120) String destination,@NotNull @PastOrPresent Instant departedAt,
        @NotNull Instant expectedAt,@NotNull @PositiveOrZero Integer openingFood,
        @NotBlank @Size(max=500) String openingMedicine,
        @Size(max=100) List<@NotNull @Valid Waypoint> waypoints) {}
    record Waypoint(@NotNull @DecimalMin("-90") @DecimalMax("90") java.math.BigDecimal latitude,
                    @NotNull @DecimalMin("-180") @DecimalMax("180") java.math.BigDecimal longitude) {}
    record RouteChange(@NotNull @PositiveOrZero Integer version,
                       @NotNull @Size(max=100) List<@NotNull @Valid Waypoint> waypoints) {}

    private void writePoints(UUID voyageId,List<Waypoint> points) {
        if(points==null || points.isEmpty())return;
        if(points.size()==1)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var batch=new ArrayList<Object[]>();
        for(int i=0;i<points.size();i++){
            var p=points.get(i);
            batch.add(new Object[]{voyageId,i+1,p.latitude(),p.longitude()});
        }
        db.batchUpdate("INSERT INTO voyage_waypoints(voyage_id,sequence_no,latitude,longitude) VALUES(?,?,?,?)",batch);
    }


    @GetMapping
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    FleetController.Result<List<Map<String,Object>>> list(@PathVariable UUID vesselId,Authentication actor) {
        access.requireAccess(vesselId,actor);
        var trips=db.queryForList("""
            SELECT id,origin,destination,departed_at,expected_at,arrived_at,opening_food,opening_medicine,eta_version,route_version,reached_waypoint
            FROM voyages WHERE vessel_id=? ORDER BY departed_at DESC,id
            """,vesselId);
        var histories = new HashMap<Object,List<Map<String,Object>>>();
        for (var row : db.queryForList("""
            SELECT r.* FROM voyage_eta_revisions r JOIN voyages v ON v.id=r.voyage_id
            WHERE v.vessel_id=? ORDER BY r.version DESC
            """,vesselId)) {
            histories.computeIfAbsent(row.get("voyage_id"),key -> new ArrayList<>()).add(row);
        }
        var routes=new HashMap<Object,List<Map<String,Object>>>();
        for(var point:db.queryForList("""
            SELECT w.voyage_id,w.latitude,w.longitude FROM voyage_waypoints w
            JOIN voyages v ON v.id=w.voyage_id WHERE v.vessel_id=? ORDER BY w.voyage_id,w.sequence_no
            """,vesselId)) {
            var voyageId=point.remove("voyage_id");
            routes.computeIfAbsent(voyageId,key->new ArrayList<>()).add(point);
        }
        for(var trip:trips)trip.put("waypoints",routes.getOrDefault(trip.get("id"),List.of()));
        for (var trip : trips) trip.put("eta_revisions", histories.getOrDefault(trip.get("id"),List.of()));
        return new FleetController.Result<>(true,trips);
    }

    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void depart(@PathVariable UUID vesselId,@Valid @RequestBody Departure d,Authentication actor) {
        access.requireAccess(vesselId,actor);
        if(!d.expectedAt().isAfter(d.departedAt()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        access.lockVessel(vesselId);
        int count=db.update("""
            INSERT INTO voyages(id,vessel_id,origin,destination,departed_at,expected_at,opening_food,opening_medicine,started_by)
            SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(
                SELECT 1 FROM voyages WHERE vessel_id=? AND (arrived_at IS NULL OR arrived_at>?))
            ON CONFLICT DO NOTHING
            """,d.id(),vesselId,d.origin().strip(),d.destination().strip(),Timestamp.from(d.departedAt()),
            Timestamp.from(d.expectedAt()),d.openingFood(),d.openingMedicine().strip(),actor.getName(),
            vesselId,Timestamp.from(d.departedAt()));
        if(count==0)throw new ResponseStatusException(HttpStatus.CONFLICT);
        writePoints(d.id(),d.waypoints());
    }

    @PostMapping("/{id}/route")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void route(@PathVariable UUID vesselId,@PathVariable UUID id,@Valid @RequestBody RouteChange change,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        int updated=db.update("""
            UPDATE voyages SET route_version=route_version+1,reached_waypoint=0
            WHERE id=? AND vessel_id=? AND route_version=? AND arrived_at IS NULL
            """,id,vesselId,change.version());
        if(updated==0)throw new ResponseStatusException(HttpStatus.CONFLICT);
        db.update("DELETE FROM voyage_waypoints WHERE voyage_id=?",id);
        writePoints(id,change.waypoints());
    }

    record Progress(@NotNull @PositiveOrZero Integer version,@NotNull @Min(1) @Max(100) Integer waypoint) {}

    @PostMapping("/{id}/route/progress")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void progress(@PathVariable UUID vesselId,@PathVariable UUID id,@Valid @RequestBody Progress next,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        int changed=db.update("""
            UPDATE voyages SET reached_waypoint=?,route_version=route_version+1
            WHERE id=? AND vessel_id=? AND arrived_at IS NULL AND route_version=? AND reached_waypoint=?
              AND EXISTS(SELECT 1 FROM voyage_waypoints WHERE voyage_id=? AND sequence_no=?)
            """,next.waypoint(),id,vesselId,next.version(),next.waypoint()-1,id,next.waypoint());
        if(changed==0)throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    record EtaChange(@NotNull @PositiveOrZero Integer version, @NotNull Instant expectedAt,
                     @NotBlank @Size(max=500) String reason) {}

    @PostMapping("/{id}/eta")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reviseEta(@PathVariable UUID vesselId,@PathVariable UUID id,
                          @Valid @RequestBody EtaChange change,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        var eta=Timestamp.from(change.expectedAt());
        int saved=db.update("""
            INSERT INTO voyage_eta_revisions(voyage_id,version,previous_eta,revised_eta,reason,revised_by)
            SELECT id,eta_version+1,expected_at,?,?,? FROM voyages
            WHERE id=? AND vessel_id=? AND arrived_at IS NULL AND eta_version=?
              AND expected_at<>? AND departed_at<? AND clock_timestamp()<?
            """,eta,change.reason().strip(),actor.getName(),id,vesselId,change.version(),eta,eta,eta);
        if(saved==0) throw new ResponseStatusException(HttpStatus.CONFLICT);
        db.update("UPDATE voyages SET expected_at=?,eta_version=eta_version+1 WHERE id=?",eta,id);
    }

    @PostMapping("/{id}/arrive")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void arrive(@PathVariable UUID vesselId,@PathVariable UUID id,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        int count=db.update("""
            UPDATE voyages SET arrived_at=COALESCE(arrived_at,clock_timestamp()),closed_by=COALESCE(closed_by,?)
            WHERE vessel_id=? AND id=?
            """,actor.getName(),vesselId,id);
        if(count==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}
