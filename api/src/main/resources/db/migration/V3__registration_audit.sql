CREATE TABLE vessel_registration_audit (
    vessel_id uuid PRIMARY KEY REFERENCES vessels(id),
    actor_username text NOT NULL,
    registered_at timestamptz NOT NULL DEFAULT now()
);
