package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class FleetSupplies {
    private final JdbcTemplate db;

    FleetSupplies(JdbcTemplate db) {
        this.db = db;
    }

    @GetMapping("/api/v1/maritime/supplies")
    FleetController.Result<List<Map<String,Object>>> list() {
        return new FleetController.Result<>(true, db.queryForList("""
            SELECT v.id, v.vessel_name, v.registration_number, latest.*
            FROM vessels v
            LEFT JOIN LATERAL (
                SELECT reports.* FROM (
                    (SELECT c.observed_at AS reported_at, c.food_portions, c.medical_stores,
                            'Check-in' AS source, c.voyage_id
                     FROM vessel_checkins c WHERE c.vessel_id=v.id
                     ORDER BY c.observed_at DESC, c.received_at DESC, c.id LIMIT 1)
                    UNION ALL
                    (SELECT t.departed_at, t.opening_food, t.opening_medicine, 'Departure', t.id
                     FROM voyages t WHERE t.vessel_id=v.id
                     ORDER BY t.departed_at DESC, t.id LIMIT 1)
                ) reports ORDER BY reported_at DESC, source LIMIT 1
            ) latest ON true
            ORDER BY v.vessel_name, v.registration_number
            """));
    }
}
