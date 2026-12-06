CREATE TABLE post_voyage_reports (
    voyage_id uuid PRIMARY KEY REFERENCES voyages(id),
    explanation varchar(2000) NOT NULL CHECK (btrim(explanation)<>''),
    submitted_by text NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    reviewed_by text,
    reviewed_at timestamptz,
    review_note varchar(1000),
    CHECK ((reviewed_by IS NULL)=(reviewed_at IS NULL))
);
CREATE TABLE post_voyage_actions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    voyage_id uuid NOT NULL REFERENCES post_voyage_reports(voyage_id),
    description varchar(500) NOT NULL CHECK (btrim(description)<>''),
    owner text,
    due_on date,
    closed_at timestamptz,
    outcome varchar(500),
    CHECK ((owner IS NULL)=(due_on IS NULL)),
    CHECK ((closed_at IS NULL)=(outcome IS NULL)),
    CHECK (closed_at IS NULL OR owner IS NOT NULL)
);
CREATE INDEX post_voyage_actions_by_voyage ON post_voyage_actions(voyage_id);
