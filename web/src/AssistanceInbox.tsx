import {useEffect, useState} from 'react';
import {request} from './api';

type OpenRequest = {
  id:string; voyage_id:string; vessel_id:string; vessel_name:string; origin:string; destination:string;
  category:string; details:string; requested_at:string; accepted_at:string|null; delivered_at:string|null;
};

export function AssistanceInbox() {
  const [items,setItems] = useState<OpenRequest[]|null>(null);
  const [version,refresh] = useState(0);
  const [error,setError] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    request<OpenRequest[]>('assistance',{signal:controller.signal}).then(rows=>{
      if (!controller.signal.aborted) { setItems(rows); setError(false); }
    }).catch(()=>{ if (!controller.signal.aborted) setError(true); });
    return ()=>controller.abort();
  },[version]);

  return <><section className="hero"><h1>Assistance inbox</h1>
    <p>Track fleet requests until the captain confirms receipt.</p></section>
    <section className="panel"><div className="heading"><h2>Open requests</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh requests</button></div>
      {error && <p role="alert">Could not refresh the inbox. Try again.</p>}
      {items===null && !error && <p>Loading requests…</p>}
      {items?.length===0 && <p>No open assistance requests.</p>}
      {items?.map(item=><article key={item.id} className="logRecord">
        <h3>{item.vessel_name} · {item.category}</h3>
        <strong>{item.delivered_at?'Awaiting captain confirmation':item.accepted_at?'Accepted by shore':'Awaiting shore acceptance'}</strong>
        <p>{item.details}</p>
        <p>{item.origin} → {item.destination} · {new Date(item.requested_at).toLocaleString()}</p>
        <a href={`#voyage/${item.vessel_id}/trip/${item.voyage_id}`}>Open voyage</a>
      </article>)}</section></>;
}
