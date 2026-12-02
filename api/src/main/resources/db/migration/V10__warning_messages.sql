CREATE TABLE warning_messages (
    id uuid PRIMARY KEY,
    hazard_id uuid NOT NULL REFERENCES hazard_reports(id),
    sender text NOT NULL,
    body varchar(1500) NOT NULL CHECK (btrim(body) <> ''),
    sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX warning_message_history ON warning_messages(hazard_id,sent_at,id);
