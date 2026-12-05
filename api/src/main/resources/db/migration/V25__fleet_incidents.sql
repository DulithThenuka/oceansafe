CREATE TABLE fleet_incidents (
    report_id uuid PRIMARY KEY REFERENCES hazard_reports(id),
    opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    opened_by text NOT NULL
);
CREATE TABLE incident_responses (
    delivery_id uuid PRIMARY KEY REFERENCES warning_deliveries(id),
    version integer NOT NULL DEFAULT 0,
    captain_status text CHECK(captain_status IN ('Crew and vessel safe','Monitoring','Assistance needed')),
    captain_note text,
    captain_by text,
    captain_at timestamptz,
    next_action text,
    officer text,
    completed boolean NOT NULL DEFAULT false
);
CREATE TABLE incident_assistance (
    delivery_id uuid NOT NULL REFERENCES incident_responses(delivery_id),
    request_id uuid NOT NULL REFERENCES voyage_assistance(id),
    PRIMARY KEY(delivery_id,request_id)
);
