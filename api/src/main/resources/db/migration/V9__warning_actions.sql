CREATE TABLE warning_actions (
    id uuid PRIMARY KEY,
    hazard_id uuid NOT NULL REFERENCES hazard_reports(id),
    description varchar(300) NOT NULL CHECK (btrim(description) <> ''),
    assigned_by text NOT NULL,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    completed_by text,
    completed_at timestamptz,
    CHECK ((completed_at IS NULL) = (completed_by IS NULL))
);
CREATE INDEX warning_actions_by_report ON warning_actions(hazard_id,assigned_at,id);
