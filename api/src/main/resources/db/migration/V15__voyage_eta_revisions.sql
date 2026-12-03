ALTER TABLE voyages ADD COLUMN eta_version integer NOT NULL DEFAULT 0;

CREATE TABLE voyage_eta_revisions (
    voyage_id uuid NOT NULL REFERENCES voyages(id),
    version integer NOT NULL CHECK (version > 0),
    previous_eta timestamptz NOT NULL,
    revised_eta timestamptz NOT NULL CHECK (revised_eta <> previous_eta),
    reason varchar(500) NOT NULL,
    revised_by text NOT NULL,
    revised_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (voyage_id, version)
);
