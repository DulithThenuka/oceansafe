CREATE TABLE marine_zones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    description text NOT NULL,
    source text NOT NULL,
    boundary geometry(Polygon,4326) NOT NULL,
    CHECK (NOT ST_IsEmpty(boundary) AND ST_IsValid(boundary))
);
CREATE INDEX marine_zones_boundary_idx ON marine_zones USING gist(boundary);
INSERT INTO marine_zones(name, description, source, boundary) VALUES (
    'Galle offshore training zone',
    'Fictional hazard boundary for demonstrating map selection off the southern coast of Sri Lanka.',
    'OceanSafe portfolio fixture',
    ST_GeomFromText('POLYGON((80.10 5.90,80.23 5.87,80.28 5.96,80.15 5.99,80.10 5.90))',4326)
);
