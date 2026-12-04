package lk.oceansafe.hazards;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class EarthquakeReviews {
    private static final URI FEED=URI.create("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson");
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final JdbcTemplate db;
    private final ObjectMapper json;

    EarthquakeReviews(JdbcTemplate db,ObjectMapper json) { this.db=db; this.json=json; }

    record Selection(@NotNull @Pattern(regexp="[A-Za-z0-9_-]{1,100}") String eventId) {}
    record ReviewId(UUID id) {}

    @PostMapping("/api/v1/hazards/earthquakes")
    ReviewId open(@Valid @RequestBody Selection selection,Authentication actor) {
        String lookup="SELECT id FROM hazard_reports WHERE usgs_event_id=?";
        var existing=db.queryForList(lookup,UUID.class,selection.eventId());
        if(!existing.isEmpty()) return new ReviewId(existing.get(0));

        JsonNode events=loadEvents();
        for(JsonNode feature:events) {
            if(!selection.eventId().equals(feature.path("id").asText())) continue;
            var props=feature.path("properties");
            var geometry=feature.path("geometry");
            var coordinates=geometry.path("coordinates");
            if(!"earthquake".equals(props.path("type").asText()) || !"Point".equals(geometry.path("type").asText())
                || !coordinates.path(0).isNumber() || !coordinates.path(1).isNumber()
                || !props.path("mag").isNumber() || !props.path("time").isIntegralNumber())
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
            double lat=coordinates.get(1).asDouble(),lon=coordinates.get(0).asDouble();
            if(Math.abs(lat)>90 || Math.abs(lon)>180) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
            String place=props.path("place").asText("Location unnamed");
            String details="Magnitude "+props.get("mag").asText()+" earthquake · "+place;
            db.update("""
                INSERT INTO hazard_reports(id,usgs_event_id,reported_by,observed_at,latitude,longitude,details)
                VALUES (?,?,?,?,?,?,?) ON CONFLICT(usgs_event_id) DO NOTHING
                """,UUID.randomUUID(),selection.eventId(),actor.getName(),Timestamp.from(Instant.ofEpochMilli(
                    props.get("time").asLong())),lat,lon,details.substring(0,Math.min(details.length(),1000)));
            return new ReviewId(db.queryForObject(lookup,UUID.class,selection.eventId()));
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    private JsonNode loadEvents() {
        try {
            var request=HttpRequest.newBuilder(FEED).timeout(Duration.ofSeconds(12)).GET().build();
            var response=http.send(request,HttpResponse.BodyHandlers.ofString());
            if(response.statusCode()!=200) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
            var feed=json.readTree(response.body());
            if(feed==null || !feed.path("features").isArray()) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
            return feed.get("features");
        } catch(IOException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        } catch(InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }
}
