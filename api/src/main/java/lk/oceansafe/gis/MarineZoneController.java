package lk.oceansafe.gis;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/gis")
class MarineZoneController {
    private final JdbcClient db;

    MarineZoneController(JdbcClient db) {
        this.db = db;
    }

    @GetMapping(value = "/zones", produces = "application/geo+json")
    String zones() {
        return db.sql("""
            SELECT json_build_object(
                'type', 'FeatureCollection',
                'features', COALESCE(json_agg(json_build_object(
                    'type', 'Feature',
                    'id', id,
                    'geometry', ST_AsGeoJSON(boundary)::json,
                    'properties', json_build_object('name', name, 'description', description, 'source', source)
                ) ORDER BY name, id), '[]'::json)
            )::text FROM marine_zones
            """).query(String.class).single();
    }
}
