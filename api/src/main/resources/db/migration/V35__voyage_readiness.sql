CREATE TABLE readiness_plans (
    id uuid PRIMARY KEY,
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    status text NOT NULL CHECK(status IN ('Preparing','Awaiting review','Changes requested','Approved','Departed')),
    version integer NOT NULL DEFAULT 1,
    details jsonb NOT NULL,
    roster jsonb NOT NULL,
    voyage_id uuid UNIQUE REFERENCES voyages(id),
    CHECK ((status='Departed')=(voyage_id IS NOT NULL))
);
CREATE UNIQUE INDEX readiness_one_preparation ON readiness_plans(vessel_id) WHERE voyage_id IS NULL;
CREATE TABLE readiness_events (
    plan_id uuid NOT NULL REFERENCES readiness_plans(id),
    version integer NOT NULL,
    activity text NOT NULL,
    actor text NOT NULL,
    note varchar(700) NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(plan_id,version)
);
CREATE VIEW readiness_rosters AS
SELECT v.id,coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.full_name,'duty',c.duty)
    ORDER BY c.full_name,c.id) FILTER(WHERE c.id IS NOT NULL),'[]'::jsonb) crew
FROM vessels v LEFT JOIN crew_assignments c ON c.vessel_id=v.id AND c.signed_off_at IS NULL GROUP BY v.id;
