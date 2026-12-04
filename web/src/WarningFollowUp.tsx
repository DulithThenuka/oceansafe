import {useEffect,useState} from 'react';
import type {Hazard} from './Hazards';

function waitingSince(issued:string) {
  const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(issued))/60000));
  if(minutes===0)return 'Less than a minute';
  if(minutes<60)return minutes+' min';
  return Math.floor(minutes/60)+' h '+(minutes%60)+' min';
}

export function WarningFollowUp() {
  const [reports,setReports]=useState<Hazard[]|null>(null);
  const [view,setView]=useState('acknowledgments');
  const [error,setError]=useState(false);
  const [version,refresh]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try {
        const res=await fetch('/api/v1/hazards',{signal:controller.signal,cache:'no-store'});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw new Error();
        const data:Hazard[]=await res.json();
        if(!controller.signal.aborted){setReports(data);setError(false);}
      }catch{if(!controller.signal.aborted)setError(true);}
    }
    void load();
    const timer=setTimeout(()=>refresh(v=>v+1),30000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[version]);

  const waiting=view==='acknowledgments';
  const rows=(reports ?? []).filter(r=>r.decision==='Issued' && !r.closed_at)
    .flatMap(report=>report.deliveries.map(delivery=>({
      report,delivery,actions:delivery.actions.filter(a=>!a.completedAt)
    })))
    .filter(row=>waiting ? !row.delivery.acknowledged : row.actions.length>0)
    .sort((a,b)=>Date.parse(a.report.reviewed_at!)-Date.parse(b.report.reviewed_at!)
      || a.delivery.name.localeCompare(b.delivery.name));

  return <><section className="hero"><h1>Warning follow-up</h1>
    <p>Track acknowledgments and unfinished actions for each receiving vessel.</p></section>
    <section className="panel"><div className="heading"><h2>Vessel inbox</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh inbox</button></div>
      <label>Show<select value={view} onChange={e=>setView(e.target.value)}>
        <option value="acknowledgments">Awaiting acknowledgment</option>
        <option value="actions">Open checklist actions</option></select></label>
      {error && <p role="alert">Could not refresh the inbox. Try again.</p>}
      {reports===null && !error && <p>Loading warnings…</p>}
      {reports && !rows.length && !error && <p>{waiting?'No vessels awaiting acknowledgment.':'No open checklist actions.'}</p>}
      {rows.map(({report,delivery,actions})=><article className="logRecord" key={delivery.id}>
        <h3>{delivery.name}</h3><p>Warning source · {report.source}</p><p>{report.details}</p>
        {report.reviewed_at && <p>Issued {new Date(report.reviewed_at).toLocaleString()}
          {waiting && ' · Waiting '+waitingSince(report.reviewed_at)}</p>}
        {!waiting && <ul>{actions.map(a=><li key={a.id}>{a.description}</li>)}</ul>}
        <a href={`#hazards/${report.id}/delivery/${delivery.id}`}>Open vessel checklist and messages</a>
      </article>)}
    </section></>;
}
