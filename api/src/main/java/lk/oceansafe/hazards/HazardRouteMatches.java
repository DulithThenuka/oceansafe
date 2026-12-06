package lk.oceansafe.hazards;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.HashMap;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
class HazardRouteMatches {
    private final JdbcTemplate db;
    private final boolean firstEnabled;
    private final boolean secondEnabled;

    HazardRouteMatches(JdbcTemplate db, @Value("${ship.captain.password:}") String first,
            @Value("${ship.second.captain.password:}") String second) {
        this.db=db;
        firstEnabled=!first.isBlank();
        secondEnabled=!second.isBlank();
    }

    @GetMapping("/api/v1/hazards/{reportId}/route-matches")
    List<Map<String,Object>> preview(@PathVariable UUID reportId) {
        return db.queryForList("""
            WITH segments AS (
                SELECT t.id AS voyage_id,v.id AS vessel_id,v.vessel_name,t.route_version,t.reached_waypoint,
                       a.sequence_no AS start_no,b.sequence_no AS end_no,
                       ST_SetSRID(ST_MakePoint(a.longitude::float8,a.latitude::float8),4326) AS p1,
                       ST_SetSRID(ST_MakePoint(b.longitude::float8,b.latitude::float8),4326) AS p2,
                       ST_SetSRID(ST_MakePoint(h.longitude,h.latitude),4326)::geography AS hazard
                FROM hazard_reports h JOIN voyages t ON t.arrived_at IS NULL AND t.vessel_id IS DISTINCT FROM h.source_id
                JOIN vessels v ON v.id=t.vessel_id
                JOIN voyage_waypoints a ON a.voyage_id=t.id AND a.sequence_no>=t.reached_waypoint
                JOIN voyage_waypoints b ON b.voyage_id=t.id AND b.sequence_no=a.sequence_no+1
                WHERE h.id=? AND h.decision IS NULL
            ), paths AS (
                SELECT segments.*,
                       (CASE WHEN ST_Equals(p1,p2) THEN p1 ELSE ST_MakeLine(p1,p2) END)::geography AS path
                FROM segments
            ), nearby AS (
                SELECT paths.*,ST_Distance(path,hazard) AS metres FROM paths
                WHERE ST_DWithin(path,hazard,25*1852)
            ), closest AS (
                SELECT DISTINCT ON (voyage_id) * FROM nearby ORDER BY voyage_id,metres,start_no
            ), matches AS (
                SELECT closest.*,ST_ClosestPoint(path,hazard)::geometry AS point FROM closest
            )
            SELECT voyage_id,vessel_id,vessel_name,route_version,reached_waypoint,start_no,end_no,
                   EXISTS(SELECT 1 FROM hazard_ship_accounts a WHERE a.vessel_id=matches.vessel_id
                     AND ((a.username='captain' AND ?) OR (a.username='captain2' AND ?))) AS receiving,
                   ST_Y(p1) AS start_lat,ST_X(p1) AS start_lon,ST_Y(p2) AS end_lat,ST_X(p2) AS end_lon,
                   metres/1852 AS miles,ST_Y(point) AS latitude,ST_X(point) AS longitude
            FROM matches ORDER BY metres,vessel_name,voyage_id
            """,reportId,firstEnabled,secondEnabled);
    }

    record Selection(@NotNull UUID vesselId,@NotNull UUID voyageId,int version,int startNo,int endNo) {}
    record Request(@NotBlank @Size(max=500) String note,@NotEmpty @Size(max=100) List<@NotNull @Valid Selection> recipients) {}

    @PostMapping("/api/v1/hazards/{reportId}/route-warning")
    @Transactional
    public ResponseEntity<?> issue(@PathVariable UUID reportId,@Valid @RequestBody Request request,Principal officer) {
        var ids=request.recipients().stream().map(Selection::vesselId).distinct().sorted().toList();
        if (ids.size()!=request.recipients().size()) return ResponseEntity.badRequest().build();
        if (db.queryForList("SELECT id FROM hazard_reports WHERE id=? AND decision IS NULL FOR UPDATE",
                UUID.class,reportId).isEmpty()) return ResponseEntity.status(409).body(Map.of("reviewed",true));
        // Route replacements, progress updates and arrivals lock the same vessel first.
        for (var id:ids) db.queryForList("SELECT id FROM vessels WHERE id=? FOR UPDATE",UUID.class,id);
        var current=new HashMap<UUID,Map<String,Object>>();
        for (var row:preview(reportId)) current.put((UUID)row.get("vessel_id"),row);
        var changed=request.recipients().stream().filter(s->{
            var row=current.get(s.vesselId());
            return row==null || !Boolean.TRUE.equals(row.get("receiving")) || !s.voyageId().equals(row.get("voyage_id"))
                || s.version()!=((Number)row.get("route_version")).intValue()
                || s.startNo()!=((Number)row.get("start_no")).intValue() || s.endNo()!=((Number)row.get("end_no")).intValue();
        }).map(Selection::vesselId).toList();
        if (!changed.isEmpty()) return ResponseEntity.status(409).body(Map.of("changed",changed));
        for (var id:ids) {
            var row=current.get(id);
            db.update("""
                INSERT INTO warning_deliveries(report_id,recipient_id,distance_nm,route_voyage_id,route_version,route_start,route_end)
                VALUES (?,?,?,?,?,?,?)
                """,reportId,id,row.get("miles"),row.get("voyage_id"),row.get("route_version"),row.get("start_no"),row.get("end_no"));
        }
        db.update("UPDATE hazard_reports SET decision='Issued',review_note=?,reviewed_by=?,reviewed_at=clock_timestamp() WHERE id=?",
                request.note().trim(),officer.getName(),reportId);
        return ResponseEntity.noContent().build();
    }
}
