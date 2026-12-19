WITH counts AS (
 SELECT vessel_id,voyage_id,observed_at AS at_time,food_portions AS portions,id,1 AS seq,received_at
 FROM vessel_checkins WHERE voyage_id IS NOT NULL AND observed_at<:hi
 UNION ALL
 SELECT vessel_id,id,departed_at,opening_food,id,0,departed_at FROM voyages WHERE departed_at<:hi
), intervals AS (
 SELECT *,lag(portions) OVER w AS prior,lag(at_time) OVER w AS since
 FROM counts WINDOW w AS (PARTITION BY voyage_id ORDER BY at_time,seq,received_at,id)
), transfers AS (
 SELECT t.vessel_id,a.confirmed_at AS stamp,d.food_portions AS change
 FROM assistance_dispatch d JOIN voyage_assistance a ON a.id=d.request_id JOIN voyages t ON t.id=a.voyage_id
 WHERE d.state='Handed over' AND d.food_portions IS NOT NULL
 UNION ALL
 SELECT d.support_id,a.delivered_at,-d.food_portions
 FROM assistance_dispatch d JOIN voyage_assistance a ON a.id=d.request_id
 WHERE d.state='Handed over' AND d.food_portions IS NOT NULL
), facts(vessel,stamp,kind,id,label,val,revision,original) AS (
 SELECT vessel_id,arrived_at,'arrival',id,origin||' → '||destination,
   extract(epoch FROM arrived_at-expected_at)/3600,0,
   extract(epoch FROM arrived_at-coalesce((SELECT previous_eta FROM voyage_eta_revisions e
     WHERE e.voyage_id=t.id AND version=1),expected_at))/3600
 FROM voyages t
 UNION ALL
 SELECT vessel_id,at_time,'food',id,'Food',prior::bigint-portions+
   coalesce((SELECT sum(change) FROM transfers x WHERE x.vessel_id=i.vessel_id AND stamp>since AND stamp<=at_time),0),0,NULL
 FROM intervals i WHERE seq=1 AND since<at_time
 UNION ALL
 SELECT vessel_id,reported_at,'repair',r.id,description,h.amount,coalesce(h.revision,0),NULL
 FROM vessel_repairs r LEFT JOIN LATERAL (SELECT amount,revision FROM repair_cost_history
 WHERE repair_id=r.id ORDER BY revision DESC LIMIT 1) h ON true
 UNION ALL
 SELECT recipient_id,i.opened_at,'incident',d.report_id,'Incident',1,0,NULL
 FROM fleet_incidents i JOIN warning_deliveries d ON d.report_id=i.report_id
 UNION ALL
 SELECT t.vessel_id,s.opened_at,'search',s.id,'Missed check-in search',1,0,NULL
 FROM fleet_searches s JOIN voyages t ON t.id=s.voyage_id
)
SELECT vessel,to_char(stamp AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,kind,id,label,val,revision,original
FROM facts WHERE stamp>=:lo AND stamp<:hi ORDER BY stamp DESC,id
