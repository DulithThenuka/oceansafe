CREATE TABLE route_proposals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id uuid NOT NULL REFERENCES warning_deliveries(id),
    voyage_id uuid NOT NULL REFERENCES voyages(id),
    route_version integer NOT NULL,
    eta_version integer NOT NULL,
    original_points jsonb NOT NULL,
    proposed_points jsonb NOT NULL,
    original_eta timestamptz NOT NULL,
    proposed_eta timestamptz NOT NULL,
    reason text NOT NULL,
    submitted_by text NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    status text NOT NULL CHECK(status IN ('Pending','Kept route','Accepted','Changes requested')),
    reviewed_by text,
    reviewed_at timestamptz,
    review_note text
);
CREATE UNIQUE INDEX route_proposal_open ON route_proposals(delivery_id)
    WHERE status IN ('Pending','Kept route','Accepted');
CREATE INDEX route_proposals_voyage ON route_proposals(voyage_id);
CREATE VIEW voyage_route_decisions AS
SELECT p.*,round(extract(epoch FROM proposed_eta-original_eta)/60)::integer AS delta_minutes
FROM route_proposals p;
