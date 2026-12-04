import {useEffect, useState} from 'react';
import type {Session} from './main';
import {MissedCheckins} from './CheckinSchedule';
import {request} from './api';

type Arrival = {
  id:string; vessel_id:string; vessel_name:string; destination:string;
  expected_at:string; minutes_overdue:number; last_checkin:string|null;
};

function duration(minutes:number) {
  if (minutes === 0) return 'Less than a minute';
  if (minutes < 60) return minutes+' min';
  return Math.floor(minutes/60)+' h '+(minutes%60)+' min';
}

export function OverdueArrivals({session}:{session:Session}) {
  const [rows,setRows] = useState<Arrival[]|null>(null);
  const [error,setError] = useState(false);
  const [version,refresh] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    request<Arrival[]>('overdue-arrivals',{signal:controller.signal}).then(data=>{
      if (!controller.signal.aborted) { setRows(data); setError(false); }
    }).catch(()=>{ if (!controller.signal.aborted) setError(true); })
      .finally(()=>{
        if (!controller.signal.aborted) timer=setTimeout(()=>refresh(v=>v+1),60000);
      });
    return ()=>{ controller.abort(); clearTimeout(timer); };
  },[version]);

  return <><section className="hero"><h1>Overdue arrivals</h1>
    <p>Active voyages past their latest ETA, with no recorded arrival.</p></section>
    <section className="panel"><div className="heading"><h2>Awaiting arrival</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh arrivals</button></div>
      {error && <p role="alert">Could not refresh arrivals. Try again.</p>}
      {!error && rows===null && <p>Loading voyages…</p>}
      {!error && rows?.length===0 && <p>No active voyages are past their ETA.</p>}
      {rows?.map(row=><article className="logRecord" key={row.id}>
        <h3>{row.vessel_name} → {row.destination}</h3>
        <p><strong>{duration(row.minutes_overdue)} past ETA</strong> · Expected {new Date(row.expected_at).toLocaleString()}</p>
        <p>{row.last_checkin?'Last voyage check-in · '+new Date(row.last_checkin).toLocaleString():'No check-in recorded for this voyage.'}</p>
        <a href={`#voyage/${row.vessel_id}/trip/${row.id}`}>Open voyage log</a>
      </article>)}
    </section><MissedCheckins session={session}/></>;
}
