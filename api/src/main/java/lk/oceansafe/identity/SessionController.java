package lk.oceansafe.identity;

import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
class SessionController {
    record SessionView(String username, boolean canRegister, String csrfToken, String csrfHeader) {}

    @GetMapping("/api/v1/session")
    SessionView session(Authentication user, CsrfToken csrf) {
        boolean canRegister = user.getAuthorities().stream()
            .anyMatch(a -> a.getAuthority().equals("ROLE_MARITIME_AUTHORITY"));
        return new SessionView(user.getName(), canRegister, csrf.getToken(), csrf.getHeaderName());
    }
}
