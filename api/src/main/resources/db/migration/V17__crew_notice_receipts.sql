CREATE TABLE crew_notice_receipts (
    notice_id uuid NOT NULL REFERENCES voyage_crew_notices(id),
    username text NOT NULL,
    acknowledged_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (notice_id,username)
);
