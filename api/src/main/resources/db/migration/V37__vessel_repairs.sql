CREATE TABLE vessel_repairs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    voyage_id uuid,
    description varchar(700) NOT NULL CHECK (btrim(description)<>''),
    reported_by text NOT NULL,
    reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    owner text,
    due_on date,
    assigned_by text,
    repaired_by text,
    repaired_at timestamptz,
    repair_note varchar(700),
    verified_by text,
    verified_at timestamptz,
    verification_note varchar(700),
    FOREIGN KEY(vessel_id,voyage_id) REFERENCES voyages(vessel_id,id),
    CHECK ((owner IS NULL)=(due_on IS NULL) AND (owner IS NULL)=(assigned_by IS NULL)),
    CHECK ((repaired_at IS NULL)=(repair_note IS NULL) AND (repaired_at IS NULL)=(repaired_by IS NULL)),
    CHECK ((verified_at IS NULL)=(verification_note IS NULL) AND (verified_at IS NULL)=(verified_by IS NULL)),
    CHECK (repaired_at IS NULL OR owner IS NOT NULL),
    CHECK (verified_at IS NULL OR repaired_at IS NOT NULL)
);
CREATE INDEX repair_vessel_history ON vessel_repairs(vessel_id,reported_at);
ALTER TABLE post_voyage_actions ADD COLUMN repair_id uuid UNIQUE REFERENCES vessel_repairs(id);
CREATE VIEW repair_register AS
SELECT r.*,v.vessel_name,t.origin,t.destination,
    CASE WHEN verified_at IS NOT NULL THEN 'Verified' WHEN repaired_at IS NOT NULL THEN 'Awaiting verification'
         WHEN owner IS NOT NULL THEN 'Assigned' ELSE 'Reported' END AS status,
    coalesce(verified_at IS NULL AND due_on<(now() AT TIME ZONE 'Asia/Colombo')::date,false) AS overdue
FROM vessel_repairs r JOIN vessels v ON v.id=r.vessel_id LEFT JOIN voyages t ON t.id=r.voyage_id;
