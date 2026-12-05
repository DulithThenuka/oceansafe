package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestParam;

@RestController
class AssistanceInbox {
    private final JdbcTemplate db;

    AssistanceInbox(JdbcTemplate db) {
        this.db = db;
    }

    @GetMapping("/api/v1/maritime/assistance")
    FleetController.Result<List<Map<String,Object>>> requests(@RequestParam(defaultValue="false") boolean completed) {
        return new FleetController.Result<>(true, db.queryForList("""
            SELECT a.id, a.voyage_id, t.vessel_id, v.vessel_name, t.origin, t.destination,
                   a.category, a.details, a.requested_at, a.accepted_at, a.delivered_at,
                   a.delivered_by, a.delivery_note, a.confirmed_by, a.confirmed_at
            FROM voyage_assistance a
            JOIN voyages t ON t.id = a.voyage_id
            JOIN vessels v ON v.id = t.vessel_id
            WHERE a.plan_request_id IS NULL AND (a.confirmed_at IS NOT NULL) = ?
            ORDER BY a.confirmed_at DESC, (a.accepted_at IS NOT NULL), (a.delivered_at IS NOT NULL), a.requested_at, a.id
            """,completed));
    }
}
