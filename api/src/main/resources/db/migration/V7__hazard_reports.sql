CREATE TABLE hazard_ship_accounts (
    username text PRIMARY KEY,
    vessel_id uuid NOT NULL REFERENCES vessels(id)
);
INSERT INTO hazard_ship_accounts(username, vessel_id)
SELECT account, v.id FROM (VALUES ('crew','DEMO-041'), ('captain','DEMO-042')) a(account, reg)
JOIN vessels v ON v.registration_number=a.reg;

CREATE TABLE hazard_reports (
    id uuid PRIMARY KEY,
    source_id uuid NOT NULL REFERENCES vessels(id),
    reported_by text NOT NULL,
    observed_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    details varchar(1000) NOT NULL,
    decision text CHECK (decision IN ('Issued','Dismissed')),
    review_note varchar(500),
    reviewed_by text,
    reviewed_at timestamptz,
    recipient_id uuid REFERENCES vessels(id),
    recipient_fix_at timestamptz,
    distance_nm double precision,
    acknowledged_by text,
    acknowledged_at timestamptz
);

CREATE VIEW hazard_candidates AS
SELECT h.id AS report_id, v.id AS vessel_id, v.vessel_name,
       c.observed_at AS fix_at,
       ST_Distance(ST_SetSRID(ST_MakePoint(h.longitude,h.latitude),4326)::geography,
                   ST_SetSRID(ST_MakePoint(c.longitude::float8,c.latitude::float8),4326)::geography)/1852 AS miles
FROM hazard_reports h
JOIN hazard_ship_accounts a ON a.username='captain'
JOIN vessels v ON v.id=a.vessel_id AND v.id<>h.source_id
JOIN LATERAL (SELECT latitude,longitude,observed_at FROM vessel_checkins
              WHERE vessel_id=v.id ORDER BY observed_at DESC,received_at DESC,id LIMIT 1) c ON true
WHERE h.decision IS NULL AND c.observed_at BETWEEN now()-interval '6 hours' AND now();
