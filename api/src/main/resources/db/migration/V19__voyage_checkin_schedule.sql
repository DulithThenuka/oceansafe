ALTER TABLE voyages ADD COLUMN checkin_hours integer CHECK (checkin_hours BETWEEN 1 AND 24);

CREATE INDEX checkins_by_trip_time ON vessel_checkins(voyage_id, observed_at DESC)
    WHERE voyage_id IS NOT NULL;

CREATE VIEW active_checkin_schedules AS
WITH active AS (
    SELECT t.id,t.vessel_id,v.vessel_name,t.checkin_hours,t.departed_at,
           (SELECT max(c.observed_at) FROM vessel_checkins c WHERE c.voyage_id=t.id) AS last_position
    FROM voyages t JOIN vessels v ON v.id=t.vessel_id WHERE t.arrived_at IS NULL
)
SELECT id,vessel_id,vessel_name,checkin_hours,last_position,
       COALESCE(last_position,departed_at) + make_interval(0,0,0,0,checkin_hours) AS due_at
FROM active;
