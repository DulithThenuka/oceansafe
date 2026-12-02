CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE harbors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL UNIQUE
);
CREATE TABLE vessels (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_number varchar(100) NOT NULL UNIQUE,
    vessel_name varchar(200) NOT NULL CHECK (btrim(vessel_name) <> ''),
    vessel_type text NOT NULL CHECK (vessel_type IN ('FISHING_BOAT','RESEARCH','PATROL')),
    home_harbor_id uuid NOT NULL REFERENCES harbors(id),
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','MAINTENANCE')),
    created_at timestamptz NOT NULL DEFAULT now()
);
