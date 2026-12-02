package lk.oceansafe.identity;

import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
class SessionController {
    record SessionView(String username, boolean canRegister, boolean shipboard, boolean canManageVoyage, boolean fleetManager, String csrfToken, String csrfHeader) {}

    @GetMapping("/api/v1/session")
    SessionView session(Authentication user, CsrfToken csrf) {
        boolean canRegister = user.getAuthorities().stream()
            .anyMatch(a -> a.getAuthority().equals("ROLE_MARITIME_AUTHORITY"));
        boolean captain = user.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_SHIP_CAPTAIN"));
        boolean shipboard = captain || user.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_SHIP_CREW"));
        boolean manager = user.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_FLEET_MANAGER"));
        return new SessionView(user.getName(), canRegister, shipboard, captain, manager, csrf.getToken(), csrf.getHeaderName());
    }
}
