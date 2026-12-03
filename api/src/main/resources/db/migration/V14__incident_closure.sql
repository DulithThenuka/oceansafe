ALTER TABLE hazard_reports
    ADD COLUMN closed_at timestamptz,
    ADD COLUMN closed_by text,
    ADD COLUMN outcome varchar(1000),
    ADD CONSTRAINT valid_incident_closure CHECK (
        (closed_at IS NULL AND closed_by IS NULL AND outcome IS NULL) OR
        (closed_at IS NOT NULL AND decision IS NOT DISTINCT FROM 'Issued' AND closed_by IS NOT NULL
         AND outcome IS NOT NULL AND btrim(outcome)<>'')
    );
