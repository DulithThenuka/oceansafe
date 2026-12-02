CREATE TABLE vessel_checkins (
    id uuid PRIMARY KEY,
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    observed_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    latitude numeric NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude numeric NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    people_on_board integer NOT NULL CHECK (people_on_board >= 0),
    food_portions integer NOT NULL CHECK (food_portions >= 0),
    medical_stores varchar(500) NOT NULL,
    log_entry varchar(1500) NOT NULL,
    recorded_by text NOT NULL
);
CREATE INDEX vessel_checkins_history ON vessel_checkins(vessel_id, observed_at DESC, received_at DESC);
