package lk.oceansafe.maritime;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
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
class AnalyticsStudio {
    private final NamedParameterJdbcTemplate db;
    private final String events;
    AnalyticsStudio(NamedParameterJdbcTemplate db) throws IOException {
        this.db=db;
        events=new ClassPathResource("analytics.sql").getContentAsString(StandardCharsets.UTF_8);
    }
    @GetMapping("/api/v1/analytics")
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ,timeout=25)
    public ResponseEntity<?> read(Authentication user,@RequestParam("from") java.time.LocalDate from,
                                  @RequestParam("to") java.time.LocalDate to) {
        if(from.getYear()<1 || to.getYear()>9999 || from.isAfter(to) || from.plusDays(365).isBefore(to))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var rows=db.queryForList(events,Map.of("lo",from.atStartOfDay(java.time.ZoneOffset.UTC).toOffsetDateTime(),
                "hi",to.plusDays(1).atStartOfDay(java.time.ZoneOffset.UTC).toOffsetDateTime()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of(
                "account",user.getName(),"rows",rows,"vessels",db.queryForList(
                "SELECT id,vessel_name,registration_number FROM vessels ORDER BY vessel_name,id",Map.of())));
    }

    record Cost(java.util.UUID id,Integer revision,java.math.BigDecimal amount) {}
    @PostMapping("/api/v1/analytics/cost")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void save(Authentication user,@RequestBody Cost cost) {
        if(cost.id()==null || cost.revision()==null || cost.revision()<0 || cost.amount()==null
                || cost.amount().signum()<0 || cost.amount().scale()>2
                || cost.amount().compareTo(new java.math.BigDecimal("9999999999.99"))>0)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        int count=db.update("""
            INSERT INTO repair_cost_history(repair_id,revision,amount,recorded_by)
            SELECT r.id,:rev+1,:amount,:actor FROM vessel_repairs r
            WHERE r.id=:id AND :rev=coalesce((SELECT max(revision) FROM repair_cost_history WHERE repair_id=r.id),0)
            ON CONFLICT DO NOTHING
            """,Map.of("rev",cost.revision(),"amount",cost.amount(),"actor",user.getName(),"id",cost.id()));
        if(count!=1) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
