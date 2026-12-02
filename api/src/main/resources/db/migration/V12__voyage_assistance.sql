CREATE TABLE voyage_assistance (
    id uuid PRIMARY KEY,
    voyage_id uuid NOT NULL REFERENCES voyages(id),
    category text NOT NULL CHECK (category IN ('Food','Medical supplies','Repairs','Other support')),
    details varchar(1000) NOT NULL CHECK (btrim(details)<>''),
    requested_by text NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT now(),
    accepted_by text,
    accepted_at timestamptz,
    delivered_by text,
    delivered_at timestamptz,
    delivery_note varchar(500),
    confirmed_by text,
    confirmed_at timestamptz,
    CHECK ((accepted_at IS NULL)=(accepted_by IS NULL)),
    CHECK ((delivered_at IS NULL)=(delivered_by IS NULL) AND (delivered_at IS NULL)=(delivery_note IS NULL)),
    CHECK ((confirmed_at IS NULL)=(confirmed_by IS NULL)),
    CHECK (delivered_at IS NULL OR accepted_at IS NOT NULL),
    CHECK (confirmed_at IS NULL OR delivered_at IS NOT NULL)
);
CREATE INDEX assistance_history ON voyage_assistance(voyage_id,requested_at DESC);
