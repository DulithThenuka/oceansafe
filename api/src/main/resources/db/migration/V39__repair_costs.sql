CREATE TABLE repair_cost_history (
 repair_id uuid REFERENCES vessel_repairs(id),
 revision integer NOT NULL CHECK (revision > 0),
 amount numeric(12,2) NOT NULL CHECK (amount >= 0),
 recorded_by text NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(repair_id,revision)
);
