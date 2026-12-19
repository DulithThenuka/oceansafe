package lk.oceansafe.maritime;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ActivityCenter {
    private final NamedParameterJdbcTemplate db;
    private final String events;
    private static final String SCOPE = """
        WITH visible AS (
          SELECT id, vessel_name, registration_number FROM vessels
          WHERE :fleet OR id IN (SELECT vessel_id FROM hazard_ship_accounts WHERE username=:username)
        )
        """;

    ActivityCenter(NamedParameterJdbcTemplate db) throws IOException {
        this.db = db;
        events = new ClassPathResource("activity.sql").getContentAsString(StandardCharsets.UTF_8);
    }

    record Feed(String account, List<Map<String,Object>> vessels,
                List<Map<String,Object>> trips, List<Map<String,Object>> events, boolean truncated) {}

    @GetMapping("/api/v1/activity")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ, timeout=25)
    public ResponseEntity<Feed> activity(Authentication user,
            @RequestParam(name="from",defaultValue="0001-01-01") String from,
            @RequestParam(name="to",defaultValue="9999-12-31") String to) {
        var roles = user.getAuthorities().stream().map(a->a.getAuthority()).toList();
        boolean officer = roles.contains("ROLE_MARITIME_AUTHORITY");
        boolean manager = roles.contains("ROLE_FLEET_MANAGER");
        boolean captain = roles.contains("ROLE_SHIP_CAPTAIN");
        if (!officer && !manager && !captain && !roles.contains("ROLE_SHIP_CREW"))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        try {
            if (!from.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") || !to.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")
                    || from.startsWith("0000") || to.startsWith("0000")
                    || Instant.parse(from+"T00:00:00Z").isAfter(Instant.parse(to+"T00:00:00Z")))
                throw new IllegalArgumentException();
        } catch (java.time.DateTimeException | IllegalArgumentException badDate) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var args = Map.of("fleet",officer||manager,"manager",manager,"captain",captain,
                "operations",officer||captain,"username",user.getName(),"startDay",from,"endDay",to);
        var vessels = db.queryForList(SCOPE+" SELECT * FROM visible ORDER BY vessel_name,id",args);
        var trips = db.queryForList(SCOPE+"""
            SELECT t.id,t.vessel_id,t.origin,t.destination,t.departed_at,t.arrived_at
            FROM voyages t JOIN visible v ON t.vessel_id=v.id ORDER BY t.departed_at DESC,t.id
            """,args);
        var rows = db.queryForList(SCOPE+events,args);
        boolean more = rows.size()>5000;
        if (more) rows.remove(rows.size()-1);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new Feed(user.getName(),vessels,trips,rows,more));
    }
}
