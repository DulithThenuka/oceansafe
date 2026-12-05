ALTER TABLE voyages ADD COLUMN route_version integer NOT NULL DEFAULT 0;
CREATE TABLE voyage_waypoints (
    voyage_id uuid NOT NULL REFERENCES voyages(id),
    sequence_no integer NOT NULL CHECK(sequence_no BETWEEN 1 AND 100),
    latitude numeric NOT NULL CHECK(latitude BETWEEN -90 AND 90),
    longitude numeric NOT NULL CHECK(longitude BETWEEN -180 AND 180),
    PRIMARY KEY(voyage_id,sequence_no)
);
