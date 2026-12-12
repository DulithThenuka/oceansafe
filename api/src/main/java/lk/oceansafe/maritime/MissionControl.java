package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MissionControl {
    private final JdbcTemplate db;
    MissionControl(JdbcTemplate db) { this.db = db; }

    @GetMapping("/api/v1/mission")
    List<Map<String,Object>> snapshot() {
        return db.queryForList("""
            SELECT v.id,v.vessel_name AS name,v.registration_number AS reg,v.vessel_type AS kind,v.status,
                   t.origin,t.destination,t.expected_at,t.reached_waypoint,s.due_at,
                   now() AS sampled, s.due_at<=now() AS late,t.expected_at<=now() AS delayed,
                   (SELECT json_agg(json_build_array(w.latitude,w.longitude) ORDER BY w.sequence_no)::text
                      FROM voyage_waypoints w WHERE w.voyage_id=t.id) AS plan,
                   track.path,track.observed_at,
                   (SELECT json_agg(json_build_object('id',b.id,'state',b.state) ORDER BY b.id)::text
                      FROM search_board b WHERE b.vessel_id=v.id AND b.state<>'Closed') AS rescues,
                   (SELECT json_agg(json_build_object('id',h.id,'ack',d.acknowledged_at IS NOT NULL,
                              'incident',i.report_id IS NOT NULL) ORDER BY h.reviewed_at DESC)::text
                      FROM warning_deliveries d JOIN hazard_reports h ON h.id=d.report_id
                      LEFT JOIN fleet_incidents i ON i.report_id=h.id
                      WHERE d.recipient_id=v.id AND h.closed_at IS NULL AND h.decision='Issued'
                        AND (i.report_id IS NOT NULL OR d.acknowledged_at IS NULL)) AS warnings,
                   (SELECT count(*) FROM vessel_repairs r WHERE r.vessel_id=v.id
                       AND r.verified_at IS NULL AND r.due_on<current_date) AS overdue
            FROM vessels v
            LEFT JOIN voyages t ON t.vessel_id=v.id AND t.arrived_at IS NULL
            LEFT JOIN active_checkin_schedules s ON s.id=t.id
            LEFT JOIN LATERAL (
                SELECT json_agg(json_build_array(f.latitude,f.longitude)
                        ORDER BY f.observed_at,f.received_at,f.id DESC)::text AS path,max(f.observed_at) AS observed_at
                FROM (SELECT id,latitude,longitude,observed_at,received_at FROM vessel_checkins
                      WHERE vessel_id=v.id AND (t.id IS NULL OR voyage_id=t.id)
                      ORDER BY observed_at DESC,received_at DESC,id LIMIT (CASE WHEN t.id IS NULL THEN 1 ELSE 80 END)) f
            ) track ON true
            ORDER BY lower(v.vessel_name),v.registration_number
            """);
    }
}
