ALTER TABLE voyage_assistance ADD COLUMN plan_request_id uuid REFERENCES voyage_assistance(id),
    ADD CONSTRAINT food_plan_delivery CHECK (plan_request_id IS NULL OR
        (plan_request_id<>id AND category='Food' AND requested_portions IS NOT NULL));
CREATE INDEX food_plan_children ON voyage_assistance(plan_request_id) WHERE plan_request_id IS NOT NULL;

-- A delivery uses the existing request, dispatch, and receipt workflow.
-- Its parent keeps the original quantity even after several partial deliveries.
CREATE VIEW food_request_coverage AS
SELECT a.id,a.voyage_id,a.requested_portions,parts.planned,parts.arranged,parts.received,
       a.requested_portions-parts.arranged-parts.received AS remaining
FROM voyage_assistance a CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE r.plan_request_id=a.id)>0 AS planned,
           coalesce(sum(d.food_portions) FILTER (WHERE d.state<>'Declined' AND r.confirmed_at IS NULL),0) AS arranged,
           coalesce(sum(d.food_portions) FILTER (WHERE d.state='Handed over' AND r.confirmed_at IS NOT NULL),0) AS received
    FROM voyage_assistance r JOIN assistance_dispatch d ON d.request_id=r.id
    WHERE r.plan_request_id=a.id OR r.id=a.id
) parts
WHERE a.category='Food' AND a.plan_request_id IS NULL;

CREATE VIEW voyage_resupply_needs AS
SELECT f.*,coalesce(p.arranged,0) AS arranged,
    CASE WHEN f.shortage IS NOT NULL THEN greatest(0,f.shortage-coalesce(p.arranged,0)) END AS uncovered
FROM voyage_food_forecasts f LEFT JOIN (
    SELECT voyage_id,sum(arranged) AS arranged FROM food_request_coverage GROUP BY voyage_id
) p ON p.voyage_id=f.id;
