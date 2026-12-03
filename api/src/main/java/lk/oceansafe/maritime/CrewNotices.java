package lk.oceansafe.maritime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/maritime/vessels/{vesselId}/voyages/{tripId}/notices")
class CrewNotices {
    private final JdbcTemplate db;
    private final VesselAccess access;

    CrewNotices(JdbcTemplate db, VesselAccess access) {
        this.db=db;
        this.access=access;
    }

    record Notice(@NotNull UUID id, @NotBlank @Size(max=1000) String message) {}

    record Receipt(String username, Instant acknowledged_at) {}
    record NoticeView(UUID id, String message, Instant posted_at, String posted_by, List<Receipt> receipts) {}

    @GetMapping
    FleetController.Result<List<NoticeView>> list(@PathVariable UUID vesselId,
            @PathVariable UUID tripId, Authentication actor) {
        access.requireAccess(vesselId,actor);
        boolean crew=actor.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_SHIP_CREW"));
        List<NoticeView> history=db.query("""
            SELECT n.id,n.message,n.posted_at,n.posted_by,r.username,r.acknowledged_at
            FROM voyage_crew_notices n JOIN voyages t ON t.id=n.voyage_id
            LEFT JOIN crew_notice_receipts r ON r.notice_id=n.id AND (? OR r.username=?)
            WHERE t.vessel_id=? AND t.id=? ORDER BY n.posted_at DESC,n.id,r.acknowledged_at,r.username
            """,rs -> {
                var notices=new LinkedHashMap<UUID,NoticeView>();
                while(rs.next()) {
                    UUID id=rs.getObject("id",UUID.class);
                    NoticeView notice=notices.get(id);
                    if(notice==null) {
                        notice=new NoticeView(id,rs.getString("message"),rs.getTimestamp("posted_at").toInstant(),
                            rs.getString("posted_by"),new ArrayList<>());
                        notices.put(id,notice);
                    }
                    String reader=rs.getString("username");
                    if(reader!=null) notice.receipts().add(new Receipt(reader,rs.getTimestamp("acknowledged_at").toInstant()));
                }
                return List.copyOf(notices.values());
            },!crew,actor.getName(),vesselId,tripId);
        return new FleetController.Result<>(true,history);
    }

    @PostMapping("/{noticeId}/acknowledge")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void acknowledge(@PathVariable UUID vesselId,@PathVariable UUID tripId,@PathVariable UUID noticeId,
                            Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        int inserted=db.update("""
            INSERT INTO crew_notice_receipts(notice_id,username)
            SELECT n.id,? FROM voyage_crew_notices n JOIN voyages t ON t.id=n.voyage_id
            WHERE n.id=? AND t.id=? AND t.vessel_id=? AND t.arrived_at IS NULL
            ON CONFLICT DO NOTHING
            """,actor.getName(),noticeId,tripId,vesselId);
        if(inserted==0 && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM crew_notice_receipts r JOIN voyage_crew_notices n ON n.id=r.notice_id
                JOIN voyages t ON t.id=n.voyage_id WHERE r.notice_id=? AND r.username=? AND t.id=? AND t.vessel_id=?)
            """,Boolean.class,noticeId,actor.getName(),tripId,vesselId)))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void post(@PathVariable UUID vesselId,@PathVariable UUID tripId,
                     @RequestBody @Valid Notice notice,Authentication actor) {
        access.requireAccess(vesselId,actor);
        access.lockVessel(vesselId);
        String message=notice.message().strip();
        int count=db.update("""
            INSERT INTO voyage_crew_notices(id,voyage_id,message,posted_by)
            SELECT ?,id,?,? FROM voyages WHERE id=? AND vessel_id=? AND arrived_at IS NULL
            ON CONFLICT(id) DO NOTHING
            """,notice.id(),message,actor.getName(),tripId,vesselId);
        if(count==0 && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM voyage_crew_notices n JOIN voyages t ON t.id=n.voyage_id
                WHERE n.id=? AND n.voyage_id=? AND t.vessel_id=? AND n.message=? AND n.posted_by=?)
            """,Boolean.class,notice.id(),tripId,vesselId,message,actor.getName())))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
