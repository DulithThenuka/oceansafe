package lk.oceansafe.maritime;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
class VesselAccess {
    private final JdbcTemplate db;
    VesselAccess(JdbcTemplate db) { this.db = db; }

    static boolean isShore(Authentication actor) {
        return actor.getAuthorities().stream().anyMatch(a ->
            a.getAuthority().equals("ROLE_MARITIME_AUTHORITY") || a.getAuthority().equals("ROLE_FLEET_VIEWER"));
    }

    void lockVessel(UUID vesselId) {
        db.queryForObject("SELECT id FROM vessels WHERE id=? FOR UPDATE",UUID.class,vesselId);
    }

    void requireAccess(UUID vesselId, Authentication actor) {
        if (isShore(actor)) return;
        Boolean assigned = db.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM hazard_ship_accounts WHERE username=? AND vessel_id=?)
            """, Boolean.class, actor.getName(), vesselId);
        if (!Boolean.TRUE.equals(assigned)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }
}
