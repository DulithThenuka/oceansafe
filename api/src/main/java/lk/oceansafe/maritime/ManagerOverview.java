package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class ManagerOverview {
    private final JdbcTemplate db;
    ManagerOverview(JdbcTemplate db) { this.db = db; }

    record Overview(List<Map<String,Object>> vessels, List<Map<String,Object>> incidents,
                    List<Map<String,Object>> activeVoyages) {}

    @GetMapping("/api/v1/manager/completed-voyages")
    List<Map<String,Object>> completed() {
        return db.queryForList("""
            SELECT t.id,t.vessel_id,v.vessel_name,v.registration_number,t.origin,t.destination,
                   t.departed_at,t.arrived_at,t.expected_at,stats.requests,stats.answered,stats.wait_seconds,
                   CASE WHEN p.reviewed_at IS NOT NULL THEN 'Reviewed' WHEN p.submitted_at IS NOT NULL THEN 'Awaiting shore review'
                        ELSE 'Awaiting captain report' END AS review_status,
                   (SELECT count(*) FROM post_voyage_actions a WHERE a.voyage_id=t.id AND a.closed_at IS NULL) AS open_followups
            FROM voyages t JOIN vessels v ON v.id=t.vessel_id
            LEFT JOIN post_voyage_reports p ON p.voyage_id=t.id
            CROSS JOIN LATERAL (
                SELECT count(*) AS requests,count(c.id) AS answered,
                       coalesce(sum(extract(epoch FROM (c.received_at-r.requested_at))),0) AS wait_seconds
                FROM position_requests r LEFT JOIN vessel_checkins c
                  ON c.id=r.response_id AND c.voyage_id=t.id AND c.received_at<=t.arrived_at
                WHERE r.voyage_id=t.id AND r.requested_at<=t.arrived_at
            ) stats
            WHERE t.arrived_at IS NOT NULL ORDER BY t.arrived_at DESC,t.id
            """);
    }

    @GetMapping("/api/v1/manager/overview")
    Overview overview() {
        var vessels = db.queryForList("""
            SELECT v.id AS vessel_id,v.vessel_name,v.registration_number,v.vessel_type,v.status,h.name AS harbor,
                   c.latitude,c.longitude,c.observed_at,c.people_on_board,
                   (SELECT count(*) FROM crew_assignments a WHERE a.vessel_id=v.id AND a.signed_off_at IS NULL) AS roster_count,
                   t.origin,t.destination,t.departed_at,t.expected_at,t.arrived_at,
                   CASE WHEN t.departed_at IS NOT NULL AND (c.observed_at IS NULL OR t.departed_at>c.observed_at)
                        THEN t.opening_food ELSE c.food_portions END AS food_portions,
                   greatest(c.observed_at,t.departed_at) AS supply_at,
                   (SELECT count(*) FROM voyage_assistance a JOIN voyages trip ON trip.id=a.voyage_id
                    WHERE trip.vessel_id=v.id AND a.category='Medical supplies' AND a.confirmed_at IS NULL) AS medical_requests
            FROM vessels v JOIN harbors h ON h.id=v.home_harbor_id
            LEFT JOIN LATERAL (SELECT latitude,longitude,observed_at,people_on_board,food_portions FROM vessel_checkins
                WHERE vessel_id=v.id ORDER BY observed_at DESC,received_at DESC,id LIMIT 1) c ON true
            LEFT JOIN LATERAL (SELECT origin,destination,departed_at,expected_at,arrived_at,opening_food FROM voyages
                WHERE vessel_id=v.id ORDER BY departed_at DESC,id LIMIT 1) t ON true
            ORDER BY lower(v.vessel_name),v.registration_number
            """);
        var incidents = db.queryForList("""
            SELECT COALESCE(d.id,h.id) AS id,COALESCE(source.vessel_name,'USGS earthquake') AS source,target.vessel_name AS recipient,
                   h.latitude,h.longitude,h.observed_at,h.decision,h.closed_at,d.acknowledged_at,
                   (SELECT count(*) FROM warning_actions a WHERE a.warning_id=d.id AND a.completed_at IS NULL) AS open_actions
            FROM hazard_reports h LEFT JOIN vessels source ON source.id=h.source_id
            LEFT JOIN warning_deliveries d ON d.report_id=h.id
            LEFT JOIN vessels target ON target.id=d.recipient_id
            WHERE h.decision IS NOT NULL ORDER BY h.reviewed_at DESC,h.id
            """);
        var activeVoyages = db.queryForList("""
            WITH pending AS (
                SELECT trip.id,count(*) AS total,min(h.reviewed_at) AS oldest
                FROM voyages trip JOIN warning_deliveries d ON d.recipient_id=trip.vessel_id
                JOIN hazard_reports h ON h.id=d.report_id
                WHERE trip.arrived_at IS NULL AND d.acknowledged_at IS NULL AND h.decision='Issued'
                  AND h.reviewed_at BETWEEN trip.departed_at AND now()
                GROUP BY trip.id
            )
            SELECT s.id,s.vessel_name,t.destination,t.expected_at,s.last_position,s.due_at,
                   (SELECT count(*) FROM warning_deliveries w JOIN hazard_reports h ON h.id=w.report_id
                    WHERE w.route_voyage_id=t.id AND h.closed_at IS NULL) AS route_warnings,
                   (SELECT delta_minutes FROM voyage_route_decisions p WHERE p.voyage_id=t.id AND p.status='Accepted'
                    ORDER BY reviewed_at DESC,id LIMIT 1) AS last_route_delta,
                   r.requested_at AS awaiting_since,coalesce(p.total,0) AS pending_count,p.oldest AS oldest_warning
            FROM active_checkin_schedules s JOIN voyages t ON t.id=s.id
            LEFT JOIN pending p ON p.id=s.id
            LEFT JOIN position_requests r ON r.voyage_id=s.id AND r.response_id IS NULL
            ORDER BY r.requested_at ASC NULLS LAST,lower(s.vessel_name),s.id
            """);
        return new Overview(vessels,incidents,activeVoyages);
    }
}
