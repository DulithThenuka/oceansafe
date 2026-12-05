CREATE TABLE dispatch_meetings (
    dispatch_id uuid NOT NULL REFERENCES assistance_dispatch(id),
    revision integer NOT NULL CHECK(revision>0),
    latitude numeric NOT NULL CHECK(latitude BETWEEN -90 AND 90),
    longitude numeric NOT NULL CHECK(longitude BETWEEN -180 AND 180),
    meet_at timestamptz NOT NULL,
    proposed_by text NOT NULL,
    proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(dispatch_id,revision)
);
CREATE TABLE meeting_replies (
    dispatch_id uuid NOT NULL,
    revision integer NOT NULL,
    vessel_id uuid NOT NULL REFERENCES vessels(id),
    decision text NOT NULL CHECK(decision IN ('Accepted','Change requested')),
    note varchar(500) NOT NULL,
    replied_by text NOT NULL,
    replied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(dispatch_id,revision,vessel_id),
    FOREIGN KEY(dispatch_id,revision) REFERENCES dispatch_meetings(dispatch_id,revision)
);
CREATE VIEW meeting_status AS
SELECT m.*,CASE WHEN bool_or(r.decision='Change requested') THEN 'Change requested'
                WHEN count(*) FILTER(WHERE r.decision='Accepted')=2 THEN 'Confirmed'
                ELSE 'Awaiting agreement' END AS status
FROM dispatch_meetings m LEFT JOIN meeting_replies r USING(dispatch_id,revision)
GROUP BY m.dispatch_id,m.revision;
