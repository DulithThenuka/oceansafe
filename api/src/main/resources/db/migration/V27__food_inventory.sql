ALTER TABLE voyage_assistance ADD COLUMN requested_portions integer
    CHECK (requested_portions IS NULL OR (category='Food' AND requested_portions>0));
ALTER TABLE assistance_dispatch ADD COLUMN food_portions integer CHECK(food_portions>0);
CREATE TABLE vessel_food_counts (
    vessel_id uuid PRIMARY KEY REFERENCES vessels(id),
    portions integer NOT NULL CHECK(portions>=0),
    counted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    counted_by text NOT NULL
);

-- Each physical count is an absolute baseline. Only later transfers adjust it.
CREATE VIEW vessel_food_stock AS
WITH balances AS (
    SELECT v.id,v.vessel_name,n.portions AS last_count,n.at,n.source,
           COALESCE(n.portions,0)::bigint + incoming.received - outgoing.sent AS aboard,
           outgoing.reserved,incoming.in_transit
    FROM vessels v LEFT JOIN LATERAL (
        SELECT * FROM (
            (SELECT departed_at AS at,opening_food AS portions,'Departure' AS source FROM voyages
             WHERE vessel_id=v.id ORDER BY departed_at DESC,id LIMIT 1)
            UNION ALL
            (SELECT observed_at,food_portions,'Check-in' FROM vessel_checkins WHERE vessel_id=v.id
             ORDER BY observed_at DESC,received_at DESC,id LIMIT 1)
            UNION ALL
            SELECT counted_at,portions,'Captain count' FROM vessel_food_counts WHERE vessel_id=v.id
        ) counts ORDER BY at DESC,source LIMIT 1
    ) n ON true
    CROSS JOIN LATERAL (
        SELECT COALESCE(sum(d.food_portions) FILTER (WHERE d.state IN ('Assigned','Underway')),0) AS reserved,
               COALESCE(sum(d.food_portions) FILTER (WHERE d.state='Handed over'
                   AND a.delivered_at>COALESCE(n.at,'-infinity')),0) AS sent
        FROM assistance_dispatch d JOIN voyage_assistance a ON a.id=d.request_id WHERE d.support_id=v.id
    ) outgoing
    CROSS JOIN LATERAL (
        SELECT COALESCE(sum(d.food_portions) FILTER (WHERE a.confirmed_at>COALESCE(n.at,'-infinity')),0) AS received,
               COALESCE(sum(d.food_portions) FILTER (WHERE a.confirmed_at IS NULL),0) AS in_transit
        FROM voyages t JOIN voyage_assistance a ON a.voyage_id=t.id JOIN assistance_dispatch d ON d.request_id=a.id
        WHERE t.vessel_id=v.id AND d.state='Handed over'
    ) incoming
)
SELECT balances.*,greatest(0,aboard-reserved) AS available,greatest(0,reserved-aboard) AS shortfall FROM balances;
