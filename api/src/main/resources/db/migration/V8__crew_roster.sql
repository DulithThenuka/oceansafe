CREATE TABLE crew_assignments (
    id uuid PRIMARY KEY,
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    full_name varchar(120) NOT NULL CHECK (btrim(full_name) <> ''),
    department text NOT NULL CHECK (department IN ('Command','Deck','Engineering','Medical','Catering','Other')),
    duty varchar(100) NOT NULL CHECK (btrim(duty) <> ''),
    signed_on_at timestamptz NOT NULL DEFAULT now(),
    signed_on_by text NOT NULL,
    signed_off_at timestamptz,
    signed_off_by text,
    CHECK ((signed_off_at IS NULL) = (signed_off_by IS NULL))
);
CREATE INDEX crew_by_vessel ON crew_assignments(vessel_id,department,full_name);
