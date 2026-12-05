CREATE TABLE fleet_handovers (
    id bigserial PRIMARY KEY,
    author text NOT NULL,
    note varchar(1500) NOT NULL CHECK (btrim(note)<>''),
    next_action varchar(500) NOT NULL CHECK (btrim(next_action)<>''),
    due_at timestamptz NOT NULL,
    published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    snapshot jsonb NOT NULL,
    accepted_by text CHECK (accepted_by<>author),
    accepted_at timestamptz,
    CHECK ((accepted_by IS NULL)=(accepted_at IS NULL))
);
CREATE UNIQUE INDEX one_pending_handover ON fleet_handovers ((true)) WHERE accepted_at IS NULL;

CREATE VIEW watch_open_work AS
SELECT 'warning/'||d.id AS key,v.vessel_name AS vessel,'Warning awaiting acknowledgment' AS detail,
       '#hazards/'||d.report_id||'/delivery/'||d.id AS link
FROM warning_deliveries d JOIN vessels v ON v.id=d.recipient_id JOIN hazard_reports h ON h.id=d.report_id
WHERE d.acknowledged_at IS NULL AND h.closed_at IS NULL
UNION ALL
SELECT 'schedule/'||s.id,s.vessel_name,'Scheduled check-in overdue','#voyage/'||s.vessel_id||'/trip/'||s.id
FROM active_checkin_schedules s WHERE s.due_at<=now()
UNION ALL
SELECT 'assistance/'||a.id,v.vessel_name,a.category||' · '||
    CASE WHEN a.delivered_at IS NOT NULL THEN 'awaiting vessel receipt'
         WHEN d.state IS NOT NULL THEN d.state
         WHEN a.accepted_at IS NOT NULL THEN 'accepted by shore' ELSE 'requested' END||
    CASE WHEN f.remaining IS NOT NULL THEN ' · '||f.remaining||' portions to arrange' ELSE '' END,
    CASE WHEN d.id IS NOT NULL THEN '#dispatch/'||a.id ELSE '#voyage/'||t.vessel_id||'/trip/'||t.id||'/request/'||a.id END
FROM voyage_assistance a JOIN voyages t ON t.id=a.voyage_id JOIN vessels v ON v.id=t.vessel_id
LEFT JOIN assistance_dispatch d ON d.request_id=a.id AND d.state<>'Declined'
LEFT JOIN food_request_coverage f ON f.id=a.id
WHERE a.confirmed_at IS NULL AND (f.planned IS DISTINCT FROM true OR f.remaining>0);
