package lk.oceansafe.maritime;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class CaptainTasks {
    private final JdbcTemplate db;

    CaptainTasks(JdbcTemplate db) {
        this.db = db;
    }

    @GetMapping("/api/v1/maritime/captain/tasks")
    FleetController.Result<List<Map<String,Object>>> list(Principal captain) {
        return new FleetController.Result<>(true, db.queryForList("""
            WITH own AS (SELECT vessel_id FROM hazard_ship_accounts WHERE username=?),
            warnings AS (
                SELECT d.id AS delivery_id, d.report_id, d.recipient_id AS vessel_id,
                       d.acknowledged_at, h.details || CASE WHEN d.route_start IS NULL THEN '' ELSE
                           ' · ' || round(d.distance_nm::numeric,2) || ' NM from planned route between waypoints '
                           || d.route_start || ' and ' || d.route_end END AS details, h.reviewed_at
                FROM own JOIN warning_deliveries d ON d.recipient_id=own.vessel_id
                JOIN hazard_reports h ON h.id=d.report_id
                WHERE h.decision='Issued' AND h.closed_at IS NULL
            ), tasks AS (
                SELECT 'acknowledge' AS kind, delivery_id AS id, vessel_id, report_id,
                       delivery_id, CAST(NULL AS uuid) AS voyage_id, details, reviewed_at AS created_at
                FROM warnings WHERE acknowledged_at IS NULL
                UNION ALL
                SELECT 'action', a.id, w.vessel_id, w.report_id, w.delivery_id, NULL,
                       a.description, a.assigned_at
                FROM warnings w JOIN warning_actions a ON a.warning_id=w.delivery_id
                WHERE a.completed_at IS NULL AND w.acknowledged_at IS NOT NULL
                UNION ALL
                SELECT 'position', r.id, t.vessel_id, NULL, NULL, t.id,
                       'Position update requested by ' || r.requested_by, r.requested_at
                FROM own JOIN voyages t ON t.vessel_id=own.vessel_id
                JOIN position_requests r ON r.voyage_id=t.id
                WHERE t.arrived_at IS NULL AND r.response_id IS NULL
                UNION ALL
                SELECT 'receipt', a.id, t.vessel_id, NULL, NULL, t.id,
                       a.category || ' · ' || a.details, a.delivered_at
                FROM own JOIN voyages t ON t.vessel_id=own.vessel_id
                JOIN voyage_assistance a ON a.voyage_id=t.id
                WHERE a.delivered_at IS NOT NULL AND a.confirmed_at IS NULL
            )
            SELECT * FROM tasks ORDER BY created_at, kind, id
            """, captain.getName()));
    }
}
