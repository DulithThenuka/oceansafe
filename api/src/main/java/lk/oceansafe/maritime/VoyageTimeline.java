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
            assistance AS (
                SELECT a.* FROM voyage_assistance a JOIN trip ON trip.id=a.voyage_id
            ), events(event_time, step, source_id, title, actor, detail) AS (
                SELECT departed_at, 1, CAST(id AS text), 'Departed', started_by,
                       origin || ' → ' || destination FROM trip
                UNION ALL
                SELECT c.observed_at, 2, CAST(c.id AS text), 'Position check-in', c.recorded_by,
                       c.latitude || '°, ' || c.longitude || '° · ' || c.log_entry
                FROM vessel_checkins c JOIN trip ON trip.id=c.voyage_id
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
                SELECT arrived_at, 8, CAST(id AS text), 'Arrived', closed_by, destination
                FROM trip WHERE arrived_at IS NOT NULL
            )
            SELECT event_time, title, actor, detail FROM events ORDER BY event_time, step, source_id
            """, vesselId, tripId));
    }
}
