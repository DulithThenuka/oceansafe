CREATE TABLE assistance_dispatch (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id uuid NOT NULL REFERENCES voyage_assistance(id),
    attempt integer NOT NULL CHECK(attempt>0),
    support_id uuid NOT NULL REFERENCES vessels(id),
    supplies varchar(500) NOT NULL,
    eta timestamptz NOT NULL,
    assigned_by text NOT NULL,
    assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    state text NOT NULL DEFAULT 'Assigned' CHECK(state IN ('Assigned','Declined','Underway','Handed over')),
    responded_at timestamptz,
    responded_by text,
    response_note varchar(500),
    version integer NOT NULL DEFAULT 0,
    UNIQUE(request_id,attempt)
);
CREATE UNIQUE INDEX assistance_one_dispatch ON assistance_dispatch(request_id) WHERE state<>'Declined';
CREATE INDEX assistance_dispatch_support ON assistance_dispatch(support_id);
