CREATE TABLE voyages (
    id uuid PRIMARY KEY,
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    origin varchar(120) NOT NULL,
    destination varchar(120) NOT NULL,
    departed_at timestamptz NOT NULL,
    expected_at timestamptz NOT NULL CHECK(expected_at > departed_at),
    arrived_at timestamptz CHECK(arrived_at >= departed_at),
    opening_food integer NOT NULL CHECK(opening_food >= 0),
    opening_medicine varchar(500) NOT NULL,
    started_by text NOT NULL,
    closed_by text,
    UNIQUE(vessel_id,id)
);
CREATE UNIQUE INDEX one_active_voyage ON voyages(vessel_id) WHERE arrived_at IS NULL;
CREATE INDEX voyage_history ON voyages(vessel_id,departed_at DESC);
ALTER TABLE vessel_checkins ADD COLUMN voyage_id uuid,
    ADD FOREIGN KEY(vessel_id,voyage_id) REFERENCES voyages(vessel_id,id);
