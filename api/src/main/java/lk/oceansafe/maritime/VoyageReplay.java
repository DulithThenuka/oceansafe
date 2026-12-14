package lk.oceansafe.maritime;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/replays")
class VoyageReplay {
    private final JdbcTemplate db;
    VoyageReplay(JdbcTemplate db){this.db=db;}

    private static final String ACCESS = """
        SELECT t.id,t.vessel_id,v.vessel_name AS name,v.registration_number AS reg,t.origin,t.destination,
               t.departed_at AS start_at,t.arrived_at AS end_at,t.opening_food
        FROM voyages t JOIN vessels v ON v.id=t.vessel_id
        WHERE t.arrived_at IS NOT NULL AND (? OR EXISTS (
            SELECT 1 FROM hazard_ship_accounts a WHERE a.username=? AND a.vessel_id=t.vessel_id))
        """;
    private boolean fleet(Authentication a){
        return VesselAccess.isShore(a)||a.getAuthorities().stream().anyMatch(r->r.getAuthority().equals("ROLE_FLEET_MANAGER"));
    }
    @GetMapping
    List<Map<String,Object>> list(Authentication a){
        return db.queryForList(ACCESS+" ORDER BY t.arrived_at DESC,t.id",fleet(a),a.getName());
    }
    record Replay(Map<String,Object> trip,List<Map<String,Object>> plan,List<Map<String,Object>> changes,
                  List<Map<String,Object>> fixes,List<Map<String,Object>> events){}
    @GetMapping("/{id}")
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Replay replay(@PathVariable("id") UUID id,Authentication a){
        var rows=db.queryForList(ACCESS+" AND t.id=?",fleet(a),a.getName(),id);
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var plan=db.queryForList("""
            SELECT latitude,longitude FROM voyage_waypoints WHERE voyage_id=? ORDER BY sequence_no
            """,id);
        var changes=db.queryForList("""
            SELECT id,reviewed_at AS at_time,original_points::text AS before_json,proposed_points::text AS after_json
            FROM route_proposals WHERE voyage_id=? AND status='Accepted' AND reviewed_at IS NOT NULL
            ORDER BY reviewed_at,route_version,id
            """,id);
        var fixes=db.queryForList("""
            SELECT c.id,c.observed_at AS at_time,c.received_at,c.latitude,c.longitude,c.people_on_board,c.food_portions
            FROM vessel_checkins c JOIN voyages t ON t.id=c.voyage_id AND t.vessel_id=c.vessel_id
            WHERE t.id=? AND c.observed_at BETWEEN t.departed_at AND t.arrived_at
            ORDER BY c.observed_at,c.received_at,c.id
            """,id);
        var events=db.queryForList("""
            WITH trip AS (SELECT * FROM voyages WHERE id=?),
            notices AS (
                SELECT h.id,h.latitude,h.longitude,h.reviewed_at,d.acknowledged_at,h.closed_at,i.opened_at
                FROM trip t JOIN warning_deliveries d ON d.recipient_id=t.vessel_id
                JOIN hazard_reports h ON h.id=d.report_id
                LEFT JOIN fleet_incidents i ON i.report_id=h.id
                WHERE (d.route_voyage_id IS NULL OR d.route_voyage_id=t.id) AND h.decision='Issued'
            ), events AS (
                SELECT h.id,h.observed_at AS at_time,'hazard' AS kind,'Hazard observed' AS title,h.latitude,h.longitude
                FROM trip t JOIN hazard_reports h ON h.source_id=t.vessel_id
                UNION ALL
                SELECT n.id,e.stamp,e.kind,e.title,n.latitude,n.longitude FROM notices n
                CROSS JOIN LATERAL (VALUES
                   (n.reviewed_at,'warning','Warning issued'),
                   (n.acknowledged_at,'ack','Warning acknowledged'),
                   (n.opened_at,'incident','Incident opened'),
                   (n.closed_at,'closed','Warning closed')
                ) e(stamp,kind,title)
                UNION ALL
                SELECT s.id,e.recorded_at,'search',CASE WHEN ? THEN e.activity ELSE 'Case update' END,NULL,NULL FROM trip t
                JOIN fleet_searches s ON s.voyage_id=t.id JOIN fleet_search_events e ON e.search_id=s.id
                UNION ALL
                SELECT a.id,e.stamp,'assistance',a.category||' · '||e.title,NULL,NULL FROM trip t
                JOIN voyage_assistance a ON a.voyage_id=t.id CROSS JOIN LATERAL (VALUES
                  (a.requested_at,'Requested'),(a.accepted_at,'Accepted'),(a.delivered_at,'Delivered'),(a.confirmed_at,'Receipt confirmed')
                ) e(stamp,title)
            )
            SELECT e.* FROM events e CROSS JOIN trip t WHERE e.at_time BETWEEN t.departed_at AND t.arrived_at
            ORDER BY e.at_time,e.kind,e.id
            """,id,fleet(a));
        return new Replay(rows.get(0),plan,changes,fixes,events);
    }
}
