CREATE TABLE fleet_searches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    voyage_id uuid NOT NULL REFERENCES voyages(id),
    missed_at timestamptz NOT NULL,
    opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    closed_at timestamptz,
    support_id uuid REFERENCES vessels(id),
    state text NOT NULL DEFAULT 'Open' CHECK (state IN ('Open','Assigned','Searching','Closed')),
    version integer NOT NULL DEFAULT 0,
    UNIQUE(voyage_id,missed_at),
    CHECK ((state='Closed')=(closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_search_per_active_voyage ON fleet_searches(voyage_id) WHERE closed_at IS NULL;
CREATE TABLE fleet_search_events (
    search_id uuid NOT NULL REFERENCES fleet_searches(id),
    version integer NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    actor text NOT NULL,
    activity text NOT NULL,
    note varchar(700) NOT NULL,
    PRIMARY KEY(search_id,version)
);
CREATE VIEW search_board AS
SELECT c.*,t.vessel_id,v.vessel_name,s.vessel_name AS support_name,
    fix.latitude,fix.longitude,fix.observed_at,fix.received_at,
    e.note AS latest_note,e.activity AS latest_activity,
    CASE c.state WHEN 'Open' THEN 'Shore to assign assistance'
        WHEN 'Assigned' THEN 'Await captain response'
        WHEN 'Searching' THEN 'Review findings and follow up'
        ELSE 'Search closed' END AS next_action
FROM fleet_searches c JOIN voyages t ON t.id=c.voyage_id JOIN vessels v ON v.id=t.vessel_id
LEFT JOIN vessels s ON s.id=c.support_id
LEFT JOIN LATERAL (SELECT latitude,longitude,observed_at,received_at FROM vessel_checkins
    WHERE voyage_id=t.id AND (c.closed_at IS NULL OR received_at<=c.closed_at) ORDER BY observed_at DESC,received_at DESC,id LIMIT 1) fix ON true
JOIN fleet_search_events e ON e.search_id=c.id AND e.version=c.version;

ALTER VIEW watch_open_work RENAME TO watch_routine_work;
CREATE VIEW watch_open_work AS
SELECT * FROM watch_routine_work UNION ALL
SELECT 'search/'||id,vessel_name,'Search · '||state||coalesce(' · '||support_name,'')||
       ' · '||latest_activity||CASE WHEN latest_note='' THEN '' ELSE ': '||latest_note END||' · '||next_action,'#search/'||id
FROM search_board WHERE closed_at IS NULL;
