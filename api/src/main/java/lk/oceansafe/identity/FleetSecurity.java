package lk.oceansafe.identity;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.util.matcher.AntPathRequestMatcher;
import org.springframework.http.HttpStatus;

@Configuration
class FleetSecurity {
    @Bean
    UserDetailsService localAccounts(@Value("${fleet.officer.password}") String officerPassword,
                                    @Value("${fleet.viewer.password}") String viewerPassword) {
        var encoder = PasswordEncoderFactories.createDelegatingPasswordEncoder();
        var officer = User.withUsername("officer").password(encoder.encode(officerPassword))
            .roles("MARITIME_AUTHORITY").build();
        var viewer = User.withUsername("viewer").password(encoder.encode(viewerPassword))
            .roles("FLEET_VIEWER").build();
        return new InMemoryUserDetailsManager(officer, viewer);
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.authorizeHttpRequests(auth -> auth
            .requestMatchers(HttpMethod.POST, "/api/v1/maritime/vessels").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, "/api/v1/session", "/api/v1/maritime/vessels",
                "/api/v1/maritime/harbors", "/api/v1/gis/zones").hasAnyRole("MARITIME_AUTHORITY", "FLEET_VIEWER")
            .requestMatchers("/api/**").denyAll()
            .anyRequest().authenticated())
            .exceptionHandling(errors -> errors.defaultAuthenticationEntryPointFor(
                new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED), new AntPathRequestMatcher("/api/**")))
            .formLogin(form -> form.defaultSuccessUrl("/", true).permitAll())
            .logout(logout -> logout.logoutSuccessUrl("/login?logout").permitAll())
            .csrf(Customizer.withDefaults()).build();
    }
}
