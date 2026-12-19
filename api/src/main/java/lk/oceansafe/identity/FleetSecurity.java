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
                                    @Value("${fleet.second.officer.password:}") String watchPassword,
                                    @Value("${fleet.viewer.password}") String viewerPassword,
                                    @Value("${ship.crew.password:}") String crewPassword,
                                    @Value("${ship.reef.crew.password:}") String reefCrewPassword,
                                    @Value("${ship.captain.password:}") String captainPassword,
                                    @Value("${ship.second.captain.password:}") String secondPassword) {
        var encoder = PasswordEncoderFactories.createDelegatingPasswordEncoder();
        var officer = User.withUsername("officer").password(encoder.encode(officerPassword))
            .roles("MARITIME_AUTHORITY").build();
        var viewer = User.withUsername("viewer").password(encoder.encode(viewerPassword))
            .roles("FLEET_MANAGER").build();
        var accounts = new InMemoryUserDetailsManager(officer, viewer);
        if (!watchPassword.isBlank()) accounts.createUser(User.withUsername("officer2")
            .password(encoder.encode(watchPassword)).roles("MARITIME_AUTHORITY").build());
        if (!crewPassword.isBlank()) accounts.createUser(User.withUsername("crew")
            .password(encoder.encode(crewPassword)).roles("SHIP_CREW").build());
        if (!reefCrewPassword.isBlank()) accounts.createUser(User.withUsername("reefcrew")
            .password(encoder.encode(reefCrewPassword)).roles("SHIP_CREW").build());
        if (!captainPassword.isBlank()) accounts.createUser(User.withUsername("captain")
            .password(encoder.encode(captainPassword)).roles("SHIP_CAPTAIN").build());
        if (!secondPassword.isBlank()) accounts.createUser(User.withUsername("captain2")
            .password(encoder.encode(secondPassword)).roles("SHIP_CAPTAIN").build());
        return accounts;
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http) throws Exception {
        String notices = "/api/v1/maritime/vessels/*/voyages/*/notices";
        String assistance = "/api/v1/maritime/vessels/*/voyages/*/assistance";
        String schedule = "/api/v1/maritime/vessels/*/voyages/*/checkin-schedule";
        return http.authorizeHttpRequests(auth -> auth
            .requestMatchers(HttpMethod.GET, "/api/v1/maritime/position-requests").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, "/api/v1/maritime/position-requests").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, schedule).hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, schedule, "/api/v1/maritime/vessels/*/voyages/*/route", "/api/v1/maritime/vessels/*/voyages/*/route/progress").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/maritime/missed-checkins").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, "/api/v1/maritime/captain/tasks").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/maritime/overdue-arrivals", "/api/v1/maritime/supplies", "/api/v1/maritime/assistance").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, notices).hasAnyRole("MARITIME_AUTHORITY","SHIP_CAPTAIN","SHIP_CREW")
            .requestMatchers(HttpMethod.POST, notices+"/*/acknowledge").hasRole("SHIP_CREW")
            .requestMatchers(HttpMethod.POST, notices).hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, assistance, "/api/v1/maritime/vessels/*/voyages/*/timeline").hasAnyRole("MARITIME_AUTHORITY","SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, assistance, assistance+"/*/confirm").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, assistance+"/*/accept",assistance+"/*/deliver").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, "/offline.html","/outbox-worker.js","/assets/**").permitAll()
            .requestMatchers(HttpMethod.GET, "/api/v1/outbox/profile").hasAnyRole("SHIP_CAPTAIN","SHIP_CREW")
            .requestMatchers(HttpMethod.GET, "/api/v1/session").authenticated()
            .requestMatchers(HttpMethod.GET, "/api/v1/notifications/stream").hasAnyRole("MARITIME_AUTHORITY","FLEET_MANAGER","SHIP_CAPTAIN","SHIP_CREW")
            .requestMatchers(HttpMethod.GET,"/api/v1/analytics").hasAnyRole("MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST,"/api/v1/analytics/cost").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, "/api/v1/activity").hasAnyRole("MARITIME_AUTHORITY","FLEET_MANAGER","SHIP_CAPTAIN","SHIP_CREW")
            .requestMatchers(HttpMethod.GET,"/api/v1/replays","/api/v1/replays/*").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.GET,"/api/v1/copilot").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST,"/api/v1/copilot/intent").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.GET, "/api/v1/mission").hasAnyRole("MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.GET, "/api/v1/manager/overview", "/api/v1/manager/voyages/*", "/api/v1/manager/completed-voyages").hasRole("FLEET_MANAGER")
            .requestMatchers(HttpMethod.GET, "/api/v1/food-forecasts","/api/v1/food-stock","/api/v1/medical-stock").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST, "/api/v1/food-forecasts/*/*/rate","/api/v1/food-stock/*","/api/v1/medical-stock/*").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/rendezvous/*").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST, "/api/v1/rendezvous/*/propose").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, "/api/v1/rendezvous/*/reply").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/dispatch").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST, "/api/v1/dispatch/*/assign","/api/v1/dispatch/*/plan").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, "/api/v1/dispatch/*/*/action").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/incidents").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST, "/api/v1/incidents/*/open", "/api/v1/incidents/*/follow-up").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, "/api/v1/incidents/*/response").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/hazards/*/reroute").hasAnyRole("MARITIME_AUTHORITY","SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/*/reroute").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/*/reroute/*/review").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, "/api/v1/hazards/nearby", "/api/v1/hazards/*/route-matches").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, "/api/v1/hazards").hasAnyRole("MARITIME_AUTHORITY","SHIP_CREW","SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/earthquakes").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards").hasAnyRole("SHIP_CREW","SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/hazards/*/messages")
                .hasAnyRole("MARITIME_AUTHORITY","SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/*/messages")
                .hasAnyRole("MARITIME_AUTHORITY","SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/*/actions").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/*/actions/*/complete").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/*/route-warning", "/api/v1/hazards/*/review", "/api/v1/hazards/*/close").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST, "/api/v1/hazards/*/acknowledge").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET, "/api/v1/maritime/vessels/*/voyages", "/api/v1/maritime/vessels", "/api/v1/maritime/vessels/*/checkins",
                "/api/v1/maritime/vessels/*/crew").hasAnyRole("MARITIME_AUTHORITY", "SHIP_CAPTAIN", "SHIP_CREW")
            .requestMatchers(HttpMethod.POST, "/api/v1/maritime/vessels/*/voyages", "/api/v1/maritime/vessels/*/voyages/*/arrive",
                "/api/v1/maritime/vessels/*/voyages/*/eta",
                "/api/v1/maritime/vessels/*/checkins",
                "/api/v1/maritime/vessels/*/crew", "/api/v1/maritime/vessels/*/crew/*/sign-off").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST, "/api/v1/maritime/vessels").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET, "/api/v1/maritime/positions",
                "/api/v1/maritime/harbors", "/api/v1/gis/zones").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET,"/api/v1/equipment/*").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST,"/api/v1/equipment/*","/api/v1/equipment/*/link").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET,"/api/v1/repairs").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST,"/api/v1/repairs/report").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST,"/api/v1/repairs/*/assign","/api/v1/repairs/*/verify","/api/v1/post-voyage/*/actions/*/repair").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST,"/api/v1/repairs/*/repair").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET,"/api/v1/post-voyage/*").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST,"/api/v1/post-voyage/*/submit").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST,"/api/v1/post-voyage/*/review").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST,"/api/v1/post-voyage/*/actions/*/complete").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET,"/api/v1/readiness").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.GET,"/api/v1/readiness/*/hazards").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST,"/api/v1/readiness/draft","/api/v1/readiness/*/depart","/api/v1/readiness/*/revise").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.POST,"/api/v1/readiness/*/approve","/api/v1/readiness/*/return").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.GET,"/api/v1/searches","/api/v1/searches/*").hasAnyRole("SHIP_CAPTAIN","MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST,"/api/v1/searches","/api/v1/searches/*/assign","/api/v1/searches/*/close").hasRole("MARITIME_AUTHORITY")
            .requestMatchers(HttpMethod.POST,"/api/v1/searches/*/accept","/api/v1/searches/*/decline","/api/v1/searches/*/report").hasRole("SHIP_CAPTAIN")
            .requestMatchers(HttpMethod.GET,"/api/v1/watch").hasAnyRole("MARITIME_AUTHORITY","FLEET_MANAGER")
            .requestMatchers(HttpMethod.POST,"/api/v1/watch","/api/v1/watch/*/accept").hasRole("MARITIME_AUTHORITY")
            .requestMatchers("/api/**").denyAll()
            .anyRequest().authenticated())
            .exceptionHandling(errors -> errors.defaultAuthenticationEntryPointFor(
                new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED), new AntPathRequestMatcher("/api/**")))
            .formLogin(form -> form.loginPage("/login").defaultSuccessUrl("/", true).permitAll())
            .logout(logout -> logout.logoutSuccessUrl("/login?logout").permitAll())
            .csrf(Customizer.withDefaults()).build();
    }
}
