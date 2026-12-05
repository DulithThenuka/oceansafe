package lk.oceansafe.maritime;

import java.security.Principal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/watch")
class WatchHandover {
    private final JdbcTemplate db;
    WatchHandover(JdbcTemplate db) { this.db = db; }
    record Publication(String note, String nextAction, Instant dueAt, Long previousId) {}

    @GetMapping
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> board() {
        var history = db.queryForList("""
            SELECT id,author,note,next_action,due_at,published_at,accepted_by,accepted_at
            FROM fleet_handovers ORDER BY id DESC LIMIT 20
            """);
        var work = db.queryForList("SELECT * FROM watch_open_work ORDER BY vessel,detail,key");
        if (history.isEmpty()) return Map.of("history",history,"work",work,"changes",List.of(),"reports",List.of());
        var latest = history.get(0);
        var changes = db.queryForList("""
            WITH saved AS (
                SELECT item.* FROM fleet_handovers h,
                jsonb_to_recordset(h.snapshot) AS item(key text,vessel text,detail text,link text) WHERE h.id=?
            )
            SELECT coalesce(w.vessel,s.vessel) vessel,s.detail AS before,w.detail AS after
            FROM saved s FULL JOIN watch_open_work w USING(key)
            WHERE s.detail IS DISTINCT FROM w.detail ORDER BY vessel,coalesce(w.key,s.key)
            """,latest.get("id"));
        var reports = db.queryForList("""
            SELECT c.id,v.vessel_name AS vessel,c.observed_at,c.received_at
            FROM vessel_checkins c JOIN vessels v ON v.id=c.vessel_id
            WHERE c.received_at>=? ORDER BY c.received_at DESC,c.id
            """,latest.get("published_at"));
        return Map.of("history",history,"work",work,"changes",changes,"reports",reports);
    }

    @PostMapping
    @Transactional
    public void publish(@RequestBody Publication p, Principal user) {
        if (p.note()==null || p.note().isBlank() || p.note().length()>1500 ||
            p.nextAction()==null || p.nextAction().isBlank() || p.nextAction().length()>500 || p.dueAt()==null)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        db.execute("LOCK TABLE fleet_handovers IN SHARE ROW EXCLUSIVE MODE");
        var last = db.queryForList("SELECT id,accepted_by FROM fleet_handovers ORDER BY id DESC LIMIT 1");
        if (last.isEmpty() ? p.previousId()!=null : !Objects.equals(last.get(0).get("id"),p.previousId())
            || !user.getName().equals(last.get(0).get("accepted_by")))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        db.update("""
            INSERT INTO fleet_handovers(author,note,next_action,due_at,snapshot)
            SELECT ?,?,?,?,coalesce(jsonb_agg(to_jsonb(w)),'[]'::jsonb) FROM watch_open_work w
            """,user.getName(),p.note().strip(),p.nextAction().strip(),Timestamp.from(p.dueAt()));
    }

    @PostMapping("/{id}/accept")
    public void accept(@PathVariable long id, Principal user) {
        if (db.update("""
            UPDATE fleet_handovers SET accepted_by=?,accepted_at=clock_timestamp()
            WHERE id=? AND accepted_by IS NULL AND author<>?
            """,user.getName(),id,user.getName())!=1)
            throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
