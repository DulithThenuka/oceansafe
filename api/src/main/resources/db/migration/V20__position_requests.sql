CREATE TABLE position_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    voyage_id uuid NOT NULL REFERENCES voyages(id),
    due_at timestamptz NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    requested_by text NOT NULL,
    response_id uuid REFERENCES vessel_checkins(id),
    UNIQUE(voyage_id,due_at)
);
CREATE UNIQUE INDEX one_open_position_request ON position_requests(voyage_id) WHERE response_id IS NULL;
