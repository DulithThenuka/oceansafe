import {useEffect, useState} from 'react';
import {request} from './api';

type AssistanceRequest = {
  id:string; voyage_id:string; vessel_id:string; vessel_name:string; origin:string; destination:string;
  category:string; details:string; requested_at:string; accepted_at:string|null; delivered_at:string|null;
  delivered_by:string|null; delivery_note:string|null; confirmed_by:string|null; confirmed_at:string|null;
};

export function AssistanceInbox() {
  const [completed,setCompleted] = useState(false);
  const [query,setQuery] = useState('');
  const [items,setItems] = useState<AssistanceRequest[]|null>(null);
  const [version,refresh] = useState(0);
  const [error,setError] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    request<AssistanceRequest[]>('assistance?completed='+completed,{signal:controller.signal}).then(rows=>{
      if (!controller.signal.aborted) { setItems(rows); setError(false); }
    }).catch(()=>{ if (!controller.signal.aborted) setError(true); });
    return ()=>controller.abort();
  },[version,completed]);
  const term=query.trim().toLowerCase();
  const visible=items?.filter(item=>!completed || [item.vessel_name,item.category,item.delivery_note ?? '']
    .some(value=>value.toLowerCase().includes(term)));

  return <><section className="hero"><h1>Assistance inbox</h1>
    <p>Review open requests and deliveries confirmed by captains.</p></section>
    <section className="panel"><div className="heading"><h2>{completed?'Confirmed deliveries':'Open requests'}</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh requests</button></div>
      <label>Show<select value={completed?'completed':'open'} onChange={e=>{
        setItems(null);setError(false);setQuery('');setCompleted(e.target.value==='completed');
      }}>
        <option value="open">Open requests</option><option value="completed">Confirmed deliveries</option>
      </select></label>
      {completed && <label>Search confirmed deliveries<input type="search" placeholder="Vessel, category or delivery note"
        value={query} onChange={e=>setQuery(e.target.value)}/></label>}
      {error && <p role="alert">Could not refresh the inbox. Try again.</p>}
      {items===null && !error && <p>Loading requests…</p>}
      {visible?.length===0 && !error && <p>{completed ? (items?.length?'No matching deliveries.':'No deliveries confirmed yet.') : 'No open assistance requests.'}</p>}
      {visible?.map(item=><article key={item.id} className="logRecord">
        <h3>{item.vessel_name} · {item.category}</h3>
        <strong>{item.confirmed_at?'Receipt confirmed':item.delivered_at?'Awaiting captain confirmation':item.accepted_at?'Accepted by shore':'Awaiting shore acceptance'}</strong>
        <p>{item.details}</p>
        <p>{item.origin} → {item.destination} · {new Date(item.requested_at).toLocaleString()}</p>
        {item.confirmed_at && <><p>Delivered by {item.delivered_by} · {item.delivered_at && new Date(item.delivered_at).toLocaleString()} · {item.delivery_note}</p>
          <p>Receipt confirmed by {item.confirmed_by} · {new Date(item.confirmed_at).toLocaleString()}</p></>}
        {item.accepted_at && !item.delivered_at && <p><a href={'#dispatch/'+item.id}>Manage dispatch</a></p>}
        <a href={`#voyage/${item.vessel_id}/trip/${item.voyage_id}`}>Open voyage</a>
      </article>)}</section></>;
}
