, events(vessel_id,trip_id,at_time,kind,title,detail,source,record_id,related_id) AS (
  SELECT v.id,t.id,e.stamp,'Voyage',e.title,t.origin||' → '||t.destination,'trip',t.id,NULL::uuid
  FROM visible v JOIN voyages t ON t.vessel_id=v.id
  CROSS JOIN LATERAL (VALUES(t.departed_at,'Departed'),(t.arrived_at,'Arrived')) e(stamp,title)
  UNION ALL
  SELECT v.id,c.voyage_id,c.observed_at,'Check-in','Position reported',
         c.latitude||'°, '||c.longitude||'°','trip',c.id,NULL
  FROM visible v JOIN vessel_checkins c ON c.vessel_id=v.id
  WHERE NOT :manager OR c.voyage_id IS NOT NULL
  UNION ALL
  SELECT v.id,NULL,e.stamp,'Crew',e.title,m.full_name||' · '||m.duty,'crew',m.id,NULL
  FROM visible v JOIN crew_assignments m ON m.vessel_id=v.id
  CROSS JOIN LATERAL (VALUES(m.signed_on_at,'Crew member joined'),(m.signed_off_at,'Crew member signed off')) e(stamp,title)
  WHERE NOT :manager
  UNION ALL
  SELECT v.id,r.voyage_id,e.stamp,'Maintenance',e.title,r.description,'repair',r.id,NULL
  FROM visible v JOIN vessel_repairs r ON r.vessel_id=v.id
  CROSS JOIN LATERAL (VALUES(r.reported_at,'Defect reported'),(r.repaired_at,'Repair completed'),
                            (r.verified_at,'Repair verified')) e(stamp,title)
  WHERE :operations OR :manager
  UNION ALL
  SELECT v.id,t.id,e.stamp,CASE WHEN a.category IN ('Food','Medical supplies') THEN 'Supplies' ELSE 'Assistance' END,
         e.title,a.category,'request',a.id,NULL
  FROM visible v JOIN voyages t ON t.vessel_id=v.id JOIN voyage_assistance a ON a.voyage_id=t.id
  CROSS JOIN LATERAL (VALUES(a.requested_at,'Assistance requested'),(a.accepted_at,'Request accepted'),
                           (a.delivered_at,'Delivery recorded'),(a.confirmed_at,'Receipt confirmed')) e(stamp,title)
  WHERE :operations OR (:manager AND e.stamp BETWEEN t.departed_at AND t.arrived_at)
  UNION ALL
  SELECT v.id,NULL,h.observed_at,'Hazard','Hazard observed',h.details,'report',h.id,NULL
  FROM visible v JOIN hazard_reports h ON h.source_id=v.id WHERE NOT :manager
  UNION ALL
  SELECT v.id,NULL,e.stamp,'Hazard',e.title,'Issued to '||v.vessel_name,'warning',h.id,d.id
  FROM visible v JOIN warning_deliveries d ON d.recipient_id=v.id
  JOIN hazard_reports h ON h.id=d.report_id
  LEFT JOIN fleet_incidents i ON i.report_id=h.id
  CROSS JOIN LATERAL (VALUES(h.reviewed_at,'Warning issued'),(d.acknowledged_at,'Warning acknowledged'),
                           (i.opened_at,'Incident opened'),(h.closed_at,'Warning closed')) e(stamp,title)
  WHERE h.decision='Issued' AND (e.title<>'Incident opened' OR :operations OR :manager)
  UNION ALL
  SELECT v.id,CASE WHEN :fleet THEN s.voyage_id END,e.recorded_at,'Emergency','Search and rescue',
         e.activity,'search',s.id,NULL
  FROM fleet_searches s JOIN voyages t ON t.id=s.voyage_id
  JOIN visible v ON (:fleet AND v.id=t.vessel_id) OR (:captain AND v.id=s.support_id)
  JOIN fleet_search_events e ON e.search_id=s.id
)
SELECT * FROM events
WHERE at_time >= (CAST(:startDay AS date)::timestamp AT TIME ZONE 'UTC')
  AND at_time < ((CAST(:endDay AS date)+1)::timestamp AT TIME ZONE 'UTC')
ORDER BY at_time DESC, vessel_id,source,record_id,title,related_id,detail
LIMIT 5001
