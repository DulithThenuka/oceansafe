import {useEffect, useState} from 'react';
import {request} from './api';

type SupplyReport = {
  id:string; vessel_name:string; registration_number:string; reported_at:string|null;
  food_portions:number|null; medical_stores:string|null; source:string|null; voyage_id:string|null;
};

export function FleetSupplies() {
  const [rows,setRows] = useState<SupplyReport[]|null>(null);
  const [version,refresh] = useState(0);
  const [error,setError] = useState(false);

  useEffect(()=>{
    const controller = new AbortController();
    request<SupplyReport[]>('supplies',{signal:controller.signal}).then(data=>{
      if (!controller.signal.aborted) { setRows(data); setError(false); }
    }).catch(()=>{ if (!controller.signal.aborted) setError(true); });
    return ()=>controller.abort();
  },[version]);

  return <>
    <section className="hero"><h1>Fleet supplies</h1>
      <p>Food and medical stores from each vessel’s latest departure or check-in.</p></section>
    <section className="panel"><div className="heading"><h2>Last reported supplies</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh supplies</button></div>
      {error && <p role="alert">Could not refresh supply reports. Try again.</p>}
      {rows===null && !error && <p>Loading supplies…</p>}
      {rows?.length===0 && <p>No vessels registered.</p>}
      {rows?.map(row=><article className="logRecord" key={row.id}>
        <h3>{row.vessel_name} · {row.registration_number}</h3>
        {row.reported_at ? <>
          <p><strong>{row.food_portions} food portions</strong></p>
          <p>Medical supplies · {row.medical_stores}</p>
          <p>{row.source} · {new Date(row.reported_at).toLocaleString()}</p>
          <a href={`#voyage/${row.id}/trip/${row.voyage_id ?? 'legacy'}`}>View voyage log</a>
        </> : <p>Awaiting first supply report.</p>}
      </article>)}
    </section></>;
}
