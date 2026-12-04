ALTER TABLE hazard_reports ALTER COLUMN source_id DROP NOT NULL,
    ADD COLUMN usgs_event_id varchar(100) UNIQUE,
    ADD CONSTRAINT hazard_origin CHECK ((source_id IS NULL) <> (usgs_event_id IS NULL));

CREATE OR REPLACE VIEW hazard_candidates AS
SELECT h.id AS report_id,v.id AS vessel_id,v.vessel_name,a.username,c.observed_at AS fix_at,
    ST_Distance(ST_SetSRID(ST_MakePoint(h.longitude,h.latitude),4326)::geography,
                ST_SetSRID(ST_MakePoint(c.longitude::float8,c.latitude::float8),4326)::geography)/1852 AS miles,
    c.observed_at BETWEEN now()-interval '6 hours' AND now() AS recent
FROM hazard_reports h JOIN hazard_ship_accounts a ON a.username IN ('captain','captain2')
JOIN vessels v ON v.id=a.vessel_id AND v.id IS DISTINCT FROM h.source_id
LEFT JOIN LATERAL (SELECT latitude,longitude,observed_at FROM vessel_checkins WHERE vessel_id=v.id
    ORDER BY observed_at DESC,received_at DESC,id LIMIT 1) c ON true
WHERE h.decision IS NULL;
