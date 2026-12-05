package lk.oceansafe.maritime;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/v1/hazards/{delivery}/reroute")
class RouteProposals {
    private final JdbcTemplate db;
    private final VesselAccess access;
    private final ObjectMapper json;
    RouteProposals(JdbcTemplate db,VesselAccess access,ObjectMapper json){
        this.db=db; this.access=access; this.json=json;
    }
    record Proposal(boolean keep,int routeVersion,int etaVersion,@NotBlank @Size(max=500) String reason,
                    Instant eta,@NotNull @Size(max=100) List<VoyageController.@Valid @NotNull Waypoint> points){}
    record Decision(boolean accept,@NotBlank @Size(max=500) String note){}

    private Map<String,Object> context(UUID delivery,Authentication actor,boolean lock){
        var ids=db.queryForList("SELECT recipient_id FROM warning_deliveries WHERE id=? AND route_voyage_id IS NOT NULL",UUID.class,delivery);
        if(ids.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        access.requireAccess(ids.get(0),actor);
        if(lock)access.lockVessel(ids.get(0));
        return db.queryForMap("""
            SELECT t.id,t.route_version,t.eta_version,t.expected_at,t.reached_waypoint,t.arrived_at,
                   h.closed_at,d.route_end,d.route_version AS issued_version,h.id AS report_id,
                   COALESCE((SELECT jsonb_agg(jsonb_build_object('latitude',latitude,'longitude',longitude) ORDER BY sequence_no)
                       FROM voyage_waypoints WHERE voyage_id=t.id),'[]'::jsonb)::text AS points
            FROM warning_deliveries d JOIN voyages t ON t.id=d.route_voyage_id JOIN hazard_reports h ON h.id=d.report_id
            WHERE d.id=?
            """+(lock?" FOR UPDATE OF h":""),delivery);
    }
    private static void require(boolean ok){if(!ok)throw new ResponseStatusException(HttpStatus.CONFLICT);}
    @GetMapping
    @Transactional(readOnly=true,isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Map<String,Object> detail(@PathVariable UUID delivery,Authentication actor){
        var trip=context(delivery,actor,false);
        var history=db.queryForList("""
            SELECT id,submitted_at,submitted_by,status,reason,route_version,eta_version,original_eta,proposed_eta,
                   original_points::text AS original_points,proposed_points::text AS proposed_points,
                   delta_minutes,reviewed_by,review_note FROM voyage_route_decisions
            WHERE delivery_id=? ORDER BY submitted_at DESC,id
            """,delivery);
        var hazards=db.queryForList("""
            WITH points AS (
                SELECT n,ST_SetSRID(ST_MakePoint((v->>'longitude')::float8,(v->>'latitude')::float8),4326) AS a
                FROM route_proposals p CROSS JOIN LATERAL jsonb_array_elements(p.proposed_points) WITH ORDINALITY AS e(v,n)
                WHERE p.delivery_id=? AND p.status='Pending' AND n>=greatest(1,?)
            ), segments AS (SELECT a,lead(a) OVER(ORDER BY n) AS b FROM points),
            paths AS (SELECT (CASE WHEN ST_Equals(a,b) THEN a ELSE ST_MakeLine(a,b) END)::geography AS line
                      FROM segments WHERE b IS NOT NULL)
            SELECT h.id,h.details,min(ST_Distance(line,point))/1852 AS miles
            FROM hazard_reports h CROSS JOIN paths CROSS JOIN LATERAL
                (SELECT ST_SetSRID(ST_MakePoint(h.longitude,h.latitude),4326)::geography AS point) pos
            WHERE h.closed_at IS NULL AND h.decision IS DISTINCT FROM 'Dismissed' AND ST_DWithin(line,point,25*1852)
            GROUP BY h.id,h.details ORDER BY miles,h.id
            """,delivery,trip.get("reached_waypoint"));
        // Shore can inspect all reports. Captains see only their delivered warning here.
        if(!VesselAccess.isShore(actor))hazards.removeIf(h->!trip.get("report_id").equals(h.get("id")));
        return Map.of("trip",trip,"history",history,"hazards",hazards);
    }
    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void propose(@PathVariable UUID delivery,@Valid @RequestBody Proposal proposal,Authentication actor) throws JsonProcessingException {
        var t=context(delivery,actor,true);
        require(t.get("arrived_at")==null && t.get("closed_at")==null && t.get("route_version").equals(proposal.routeVersion())
                && t.get("eta_version").equals(proposal.etaVersion()));
        var old=t.get("points").toString();
        var points=proposal.keep()?old:json.writeValueAsString(proposal.points());
        var eta=(Timestamp)t.get("expected_at");
        if(!proposal.keep()){
            if(proposal.eta()==null || !proposal.eta().isAfter(Instant.now()) || proposal.points().size()<2)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            eta=Timestamp.from(proposal.eta());
            var valid=db.queryForObject("""
                SELECT ?::jsonb<>?::jsonb AND NOT EXISTS (
                    SELECT 1 FROM jsonb_array_elements(?::jsonb) WITH ORDINALITY e(point,n)
                    WHERE n<=? AND point IS DISTINCT FROM (?::jsonb->(n::int-1)))
                """,Boolean.class,old,points,old,t.get("reached_waypoint"),points);
            require(Boolean.TRUE.equals(valid) && proposal.points().size()>(int)t.get("reached_waypoint"));
        }
        int added=db.update("""
            INSERT INTO route_proposals(delivery_id,voyage_id,route_version,eta_version,original_points,proposed_points,
                original_eta,proposed_eta,reason,submitted_by,status) VALUES(?,?,?,?,?::jsonb,?::jsonb,?,?,?,?,?)
            ON CONFLICT DO NOTHING
            """,delivery,t.get("id"),proposal.routeVersion(),proposal.etaVersion(),old,points,t.get("expected_at"),eta,
                proposal.reason().strip(),actor.getName(),proposal.keep()?"Kept route":"Pending");
        require(added==1);
    }

    @PostMapping("/{id}/review")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void review(@PathVariable UUID delivery,@PathVariable UUID id,@Valid @RequestBody Decision decision,Authentication actor){
        var t=context(delivery,actor,true);
        var pending=db.queryForList("SELECT *,proposed_points::text AS points FROM route_proposals WHERE id=? AND delivery_id=? AND status='Pending'",id,delivery);
        require(!pending.isEmpty());
        var p=pending.get(0);
        if(decision.accept()){
            require(t.get("arrived_at")==null && t.get("closed_at")==null && t.get("route_version").equals(p.get("route_version"))
                    && t.get("eta_version").equals(p.get("eta_version")) && ((Timestamp)p.get("proposed_eta")).toInstant().isAfter(Instant.now()));
            var voyage=t.get("id");
            db.update("DELETE FROM voyage_waypoints WHERE voyage_id=?",voyage);
            db.update("""
                INSERT INTO voyage_waypoints(voyage_id,sequence_no,latitude,longitude)
                SELECT ?,n,(point->>'latitude')::numeric,(point->>'longitude')::numeric
                FROM jsonb_array_elements(?::jsonb) WITH ORDINALITY e(point,n)
                """,voyage,p.get("points"));
            int revised=db.update("""
                INSERT INTO voyage_eta_revisions(voyage_id,version,previous_eta,revised_eta,reason,revised_by)
                SELECT id,eta_version+1,expected_at,?,?,? FROM voyages WHERE id=? AND expected_at<>?
                """,p.get("proposed_eta"),p.get("reason"),actor.getName(),voyage,p.get("proposed_eta"));
            db.update("UPDATE voyages SET route_version=route_version+1,expected_at=?,eta_version=eta_version+? WHERE id=?",
                    p.get("proposed_eta"),revised,voyage);
        }
        db.update("UPDATE route_proposals SET status=?,review_note=?,reviewed_by=?,reviewed_at=clock_timestamp() WHERE id=?",
                decision.accept()?"Accepted":"Changes requested",decision.note().strip(),actor.getName(),id);
    }
}
