CREATE TABLE warning_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id uuid NOT NULL REFERENCES hazard_reports(id),
    recipient_id uuid NOT NULL REFERENCES vessels(id),
    recipient_fix_at timestamptz NOT NULL,
    distance_nm double precision NOT NULL,
    acknowledged_at timestamptz,
    acknowledged_by text,
    UNIQUE(report_id,recipient_id)
);
-- Keep old warning URLs and their checklist and message history valid.
INSERT INTO warning_deliveries(id,report_id,recipient_id,recipient_fix_at,distance_nm,acknowledged_at,acknowledged_by)
SELECT id,id,recipient_id,recipient_fix_at,distance_nm,acknowledged_at,acknowledged_by
FROM hazard_reports WHERE decision='Issued';
ALTER TABLE warning_actions DROP CONSTRAINT warning_actions_hazard_id_fkey;
ALTER TABLE warning_actions RENAME COLUMN hazard_id TO warning_id;
ALTER TABLE warning_actions ADD FOREIGN KEY(warning_id) REFERENCES warning_deliveries(id);
ALTER TABLE warning_messages DROP CONSTRAINT warning_messages_hazard_id_fkey;
ALTER TABLE warning_messages RENAME COLUMN hazard_id TO warning_id;
ALTER TABLE warning_messages ADD FOREIGN KEY(warning_id) REFERENCES warning_deliveries(id);
ALTER TABLE hazard_reports DROP COLUMN recipient_id, DROP COLUMN recipient_fix_at, DROP COLUMN distance_nm,
    DROP COLUMN acknowledged_at,DROP COLUMN acknowledged_by;

INSERT INTO hazard_ship_accounts(username,vessel_id)
SELECT 'captain2',id FROM vessels WHERE registration_number='DEMO-044';
DROP VIEW hazard_candidates;
CREATE VIEW hazard_candidates AS
SELECT h.id AS report_id,v.id AS vessel_id,v.vessel_name,a.username,c.observed_at AS fix_at,
    ST_Distance(ST_SetSRID(ST_MakePoint(h.longitude,h.latitude),4326)::geography,
                ST_SetSRID(ST_MakePoint(c.longitude::float8,c.latitude::float8),4326)::geography)/1852 AS miles,
    c.observed_at BETWEEN now()-interval '6 hours' AND now() AS recent
FROM hazard_reports h JOIN hazard_ship_accounts a ON a.username IN ('captain','captain2')
JOIN vessels v ON v.id=a.vessel_id AND v.id<>h.source_id
LEFT JOIN LATERAL (SELECT latitude,longitude,observed_at FROM vessel_checkins WHERE vessel_id=v.id
    ORDER BY observed_at DESC,received_at DESC,id LIMIT 1) c ON true
WHERE h.decision IS NULL;
