package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class VoyageTimeline {
    private final JdbcTemplate db;
    private final VesselAccess access;

    VoyageTimeline(JdbcTemplate db, VesselAccess access) {
        this.db = db;
        this.access = access;
    }

    @GetMapping("/api/v1/maritime/vessels/{vesselId}/voyages/{tripId}/timeline")
    FleetController.Result<List<Map<String,Object>>> list(@PathVariable UUID vesselId,
            @PathVariable UUID tripId, Authentication actor) {
        access.requireAccess(vesselId, actor);
        return new FleetController.Result<>(true, db.queryForList("""
            WITH trip AS (SELECT * FROM voyages WHERE vessel_id=? AND id=?),
            warnings AS (
                SELECT d.id AS delivery_id,h.id AS report_id,h.details,h.reviewed_at,h.reviewed_by,
                       d.acknowledged_at,d.acknowledged_by
                FROM trip JOIN warning_deliveries d ON d.recipient_id=trip.vessel_id
                JOIN hazard_reports h ON h.id=d.report_id
                WHERE h.decision='Issued'
                  AND h.reviewed_at BETWEEN trip.departed_at AND COALESCE(trip.arrived_at,now())
            ), followups AS (
                SELECT r.* FROM position_requests r JOIN trip ON trip.id=r.voyage_id
            ), assistance AS (
                SELECT a.* FROM voyage_assistance a JOIN trip ON trip.id=a.voyage_id
            ), events(event_time, step, source_id, title, actor, detail) AS (
                SELECT departed_at, 1, CAST(id AS text), 'Departed', started_by,
                       origin || ' → ' || destination FROM trip
                UNION ALL
                SELECT c.observed_at, 2, CAST(c.id AS text),
                       CASE WHEN f.id IS NULL THEN 'Position check-in' ELSE 'Responded to shore request' END,
                       c.recorded_by, c.latitude || '°, ' || c.longitude || '° · ' || c.log_entry ||
                       CASE WHEN f.id IS NULL THEN '' ELSE ' · Shore wait: ' ||
                           CAST(date_trunc('second', c.received_at - f.requested_at) AS text) END
                FROM vessel_checkins c JOIN trip ON trip.id=c.voyage_id
                LEFT JOIN followups f ON f.response_id=c.id
                UNION ALL
                SELECT requested_at, 2, CAST(id AS text), 'Position update requested', requested_by,
                       'Shore requested a fresh position after a missed check-in.' FROM followups
                UNION ALL
                SELECT r.revised_at, 3, CAST(r.version AS text), 'ETA revised', r.revised_by,
                       CAST(r.previous_eta AS text) || ' → ' || CAST(r.revised_eta AS text) || ' · ' || r.reason
                FROM voyage_eta_revisions r JOIN trip ON trip.id=r.voyage_id
                UNION ALL
                SELECT requested_at, 4, CAST(id AS text), 'Assistance requested', requested_by,
                       category || ' · ' || details FROM assistance
                UNION ALL
                SELECT accepted_at, 5, CAST(id AS text), 'Assistance accepted', accepted_by,
                       category || ' · ' || details FROM assistance WHERE accepted_at IS NOT NULL
                UNION ALL
                SELECT delivered_at, 6, CAST(id AS text), 'Delivery recorded', delivered_by,
                       category || ' · ' || details || ' · ' || delivery_note FROM assistance WHERE delivered_at IS NOT NULL
                UNION ALL
                SELECT confirmed_at, 7, CAST(id AS text), 'Receipt confirmed', confirmed_by,
                       category || ' · ' || details FROM assistance WHERE confirmed_at IS NOT NULL
                UNION ALL
                SELECT arrived_at, 8, CAST(id AS text), 'Arrived', closed_by, destination ||
                       CASE WHEN EXISTS(SELECT 1 FROM followups WHERE response_id IS NULL)
                            THEN ' · Voyage ended before a response.' ELSE '' END
                FROM trip WHERE arrived_at IS NOT NULL
            ), checklist AS (
                SELECT a.*,w.report_id,w.delivery_id
                FROM warnings w JOIN warning_actions a ON a.warning_id=w.delivery_id
            ), timeline AS (
                SELECT events.*,CAST(NULL AS uuid) AS report_id,CAST(NULL AS uuid) AS delivery_id FROM events
                UNION ALL
                SELECT p.submitted_at,13,p.id::text,CASE WHEN p.status='Kept route' THEN 'Captain kept route' ELSE 'Route change proposed' END,
                       p.submitted_by,p.reason,d.report_id,d.id FROM voyage_route_decisions p JOIN trip ON trip.id=p.voyage_id
                       JOIN warning_deliveries d ON d.id=p.delivery_id
                UNION ALL
                SELECT p.reviewed_at,14,p.id::text,'Route review · ' || p.status,p.reviewed_by,
                       p.review_note || ' · Proposed ETA change: ' || p.delta_minutes || ' min',d.report_id,d.id
                       FROM voyage_route_decisions p JOIN trip ON trip.id=p.voyage_id JOIN warning_deliveries d ON d.id=p.delivery_id
                       WHERE p.reviewed_at IS NOT NULL
                UNION ALL
                SELECT reviewed_at,9,CAST(delivery_id AS text),'Warning issued',reviewed_by,details,
                       report_id,delivery_id FROM warnings
                UNION ALL
                SELECT acknowledged_at,10,CAST(delivery_id AS text),'Warning acknowledged',acknowledged_by,
                       details,report_id,delivery_id FROM warnings WHERE acknowledged_at IS NOT NULL
                UNION ALL
                SELECT assigned_at,11,CAST(id AS text),'Action assigned',assigned_by,description,
                       report_id,delivery_id FROM checklist
                UNION ALL
                SELECT completed_at,12,CAST(id AS text),'Action completed',completed_by,description,
                       report_id,delivery_id FROM checklist WHERE completed_at IS NOT NULL
            )
            SELECT event_time,title,actor,detail,report_id,delivery_id FROM timeline
            ORDER BY event_time,step,source_id
            """, vesselId, tripId));
    }
}
