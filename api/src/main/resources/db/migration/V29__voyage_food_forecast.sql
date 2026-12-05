ALTER TABLE voyages
    ADD COLUMN food_rate numeric(8,3) CHECK(food_rate>0),
    ADD COLUMN food_rate_version integer NOT NULL DEFAULT 0;

CREATE VIEW voyage_food_forecasts AS
WITH inputs AS (
    SELECT t.id,t.vessel_id,s.vessel_name,t.origin,t.destination,t.expected_at,
        t.food_rate,t.food_rate_version,s.at AS counted_at,s.last_count,s.source,
        s.aboard,s.reserved,s.in_transit,s.available,
        COALESCE(c.people_on_board,NULLIF(roster.crew,0)) AS crew,
        CASE WHEN c.people_on_board IS NOT NULL THEN 'Voyage check-in'
             WHEN roster.crew>0 THEN 'Active crew roster' END AS crew_source,
        CURRENT_TIMESTAMP AS as_of
    FROM voyages t JOIN vessel_food_stock s ON s.id=t.vessel_id
    LEFT JOIN LATERAL (SELECT people_on_board FROM vessel_checkins WHERE voyage_id=t.id
        ORDER BY observed_at DESC,received_at DESC,id DESC LIMIT 1) c ON true
    CROSS JOIN LATERAL (SELECT count(*) AS crew FROM crew_assignments
        WHERE vessel_id=t.vessel_id AND signed_off_at IS NULL) roster
    WHERE t.arrived_at IS NULL
), consumption AS (
    SELECT inputs.*,CASE WHEN crew>0 THEN crew*food_rate END AS daily,
        aboard-reserved AS net FROM inputs
), projections AS (
    SELECT consumption.*,
        CASE WHEN counted_at IS NOT NULL AND daily IS NOT NULL AND expected_at>as_of
             THEN net-ceil(daily*greatest(0,extract(epoch FROM expected_at-counted_at))/86400) END AS arrival_balance,
        CASE WHEN counted_at IS NOT NULL AND daily IS NOT NULL THEN
             greatest(0,net*24/daily-greatest(0,extract(epoch FROM as_of-counted_at))/3600) END AS hours_left
    FROM consumption
)
SELECT projections.*,CASE WHEN arrival_balance IS NOT NULL THEN greatest(0,-arrival_balance) END AS shortage
FROM projections;
