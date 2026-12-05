package lk.oceansafe.hazards;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
class HazardRouteMatches {
    private final JdbcTemplate db;
    HazardRouteMatches(JdbcTemplate db) { this.db=db; }

    @GetMapping("/api/v1/hazards/{reportId}/route-matches")
    List<Map<String,Object>> preview(@PathVariable UUID reportId) {
        return db.queryForList("""
            WITH segments AS (
                SELECT t.id AS voyage_id,v.id AS vessel_id,v.vessel_name,t.reached_waypoint,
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
            SELECT voyage_id,vessel_id,vessel_name,reached_waypoint,start_no,end_no,
                   metres/1852 AS miles,ST_Y(point) AS latitude,ST_X(point) AS longitude
            FROM matches ORDER BY metres,vessel_name,voyage_id
            """,reportId);
    }
}
