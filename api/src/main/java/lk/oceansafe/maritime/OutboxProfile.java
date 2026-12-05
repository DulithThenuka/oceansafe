package lk.oceansafe.maritime;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
class OutboxProfile {
    private final JdbcTemplate db;
    private final SecureRandom random=new SecureRandom();
    OutboxProfile(JdbcTemplate db){this.db=db;}
    @GetMapping("/api/v1/outbox/profile")
    @Transactional
    public ResponseEntity<Map<String,Object>> profile(Authentication actor){
        var key=new byte[32];random.nextBytes(key);
        db.update("""
            INSERT INTO outbox_keys(username,device_key) SELECT username,? FROM hazard_ship_accounts
            WHERE username=? ON CONFLICT DO NOTHING
            """,Base64.getEncoder().encodeToString(key),actor.getName());
        var rows=db.queryForList("""
            SELECT a.username,k.device_key,v.id AS vessel,v.vessel_name,t.id AS voyage,t.departed_at
            FROM hazard_ship_accounts a JOIN outbox_keys k USING(username)
            JOIN vessels v ON v.id=a.vessel_id LEFT JOIN voyages t ON t.vessel_id=v.id AND t.arrived_at IS NULL
            WHERE a.username=?
            """,actor.getName());
        if(rows.isEmpty())return ResponseEntity.notFound().build();
        var data=rows.get(0);
        data.put("captain",actor.getAuthorities().stream().anyMatch(a->a.getAuthority().equals("ROLE_SHIP_CAPTAIN")));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
    }
}
