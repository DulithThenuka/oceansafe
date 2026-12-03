CREATE TABLE voyage_crew_notices (
    id uuid PRIMARY KEY,
    voyage_id uuid NOT NULL REFERENCES voyages(id),
    message varchar(1000) NOT NULL CHECK (btrim(message) <> ''),
    posted_by text NOT NULL,
    posted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voyage_notice_history ON voyage_crew_notices(voyage_id, posted_at DESC);
INSERT INTO hazard_ship_accounts(username,vessel_id)
SELECT 'reefcrew',vessel_id FROM hazard_ship_accounts WHERE username='captain';
