package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ManagerVoyage {
    private final JdbcTemplate db;
    ManagerVoyage(JdbcTemplate db) { this.db=db; }

    record Detail(Map<String,Object> voyage,List<Map<String,Object>> requests,List<Map<String,Object>> track,
                  List<Map<String,Object>> warnings,List<Map<String,Object>> waypoints,List<Map<String,Object>> proposals) {}

    @GetMapping("/api/v1/manager/voyages/{id}")
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Detail detail(@PathVariable UUID id) {
        var voyages=db.queryForList("""
            SELECT v.vessel_name,t.origin,t.destination,t.expected_at,t.arrived_at,s.due_at,
                   c.latitude,c.longitude,c.observed_at
            FROM voyages t JOIN vessels v ON v.id=t.vessel_id
            LEFT JOIN active_checkin_schedules s ON s.id=t.id
            LEFT JOIN vessel_checkins c ON c.id=(SELECT p.id FROM vessel_checkins p
                WHERE p.voyage_id=t.id ORDER BY p.observed_at DESC,p.received_at DESC,p.id DESC LIMIT 1)
            WHERE t.id=?
            """,id);
        if(voyages.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var requests=db.queryForList("""
            SELECT r.id,r.requested_at,r.requested_by,c.received_at,c.recorded_by
            FROM position_requests r LEFT JOIN vessel_checkins c ON c.id=r.response_id AND c.voyage_id=r.voyage_id
            WHERE r.voyage_id=? ORDER BY r.requested_at DESC,r.id
            """,id);
        var track=db.queryForList("""
            SELECT latitude,longitude,observed_at AS "observedAt" FROM vessel_checkins
            WHERE voyage_id=? ORDER BY observed_at DESC,received_at DESC,id DESC
            """,id);
        var warnings=db.queryForList("""
            SELECT d.id,h.latitude,h.longitude,d.route_start,d.route_end,d.distance_nm,h.details,h.reviewed_at AS issued_at,d.acknowledged_at
            FROM voyages t JOIN warning_deliveries d ON d.recipient_id=t.vessel_id
            JOIN hazard_reports h ON h.id=d.report_id
            WHERE t.id=? AND h.decision='Issued'
              AND (d.route_voyage_id=t.id OR (d.route_voyage_id IS NULL AND h.reviewed_at BETWEEN t.departed_at AND COALESCE(t.arrived_at,now())))
            ORDER BY h.reviewed_at,d.id
            """,id);
        var waypoints=db.queryForList("""
            SELECT latitude,longitude FROM voyage_waypoints WHERE voyage_id=? ORDER BY sequence_no
            """,id);
        var proposals=db.queryForList("""
            SELECT id,status,reason,submitted_by,submitted_at,review_note,reviewed_by,original_eta,proposed_eta,delta_minutes
            FROM voyage_route_decisions WHERE voyage_id=? ORDER BY submitted_at DESC,id
            """,id);
        return new Detail(voyages.get(0),requests,track,warnings,waypoints,proposals);
    }
}
