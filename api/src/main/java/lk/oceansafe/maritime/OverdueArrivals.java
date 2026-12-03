package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class OverdueArrivals {
    private final JdbcTemplate db;

    OverdueArrivals(JdbcTemplate db) {
        this.db = db;
    }

    @GetMapping("/api/v1/maritime/overdue-arrivals")
    FleetController.Result<List<Map<String,Object>>> list() {
        return new FleetController.Result<>(true, db.queryForList("""
            SELECT t.id, t.vessel_id, v.vessel_name, t.destination, t.expected_at,
                   floor(extract(epoch FROM (now() - t.expected_at)) / 60)::bigint AS minutes_overdue,
                   (SELECT max(c.observed_at) FROM vessel_checkins c
                    WHERE c.vessel_id=t.vessel_id AND c.voyage_id=t.id) AS last_checkin
            FROM voyages t JOIN vessels v ON v.id=t.vessel_id
            WHERE t.arrived_at IS NULL AND t.expected_at < now()
            ORDER BY t.expected_at, v.vessel_name, t.id
            """));
    }
}
