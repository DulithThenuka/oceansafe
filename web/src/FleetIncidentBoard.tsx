import {useEffect,useState} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type LinkedRequest={dispatched:boolean;dispatchable:boolean;id:string;category:string;details:string;state:string;requested:string;linked:boolean};
type Row={report_id:string;details:string;closed_at:string|null;outcome:string|null;opened_by:string;opened_at:string;
  delivery_id:string;vessel_id:string;vessel_name:string;version:number;captain_status:string|null;captain_note:string|null;
  captain_at:string|null;captain_by:string|null;officer:string|null;next_action:string|null;completed:boolean;
  delay:number|null;requests:LinkedRequest[]};
type Save=(path:string,body:unknown)=>Promise<void>;
const local=(s:string)=>new Date(s).toLocaleString();

export function FleetIncidentBoard({session,reportId}:{session:Session;reportId?:string}){
  const [rows,setRows]=useState<Row[]|null>(null);
  const [version,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [loadError,setLoadError]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let current=true;
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),15000);
    setLoading(true);setLoadError('');
    async function load(){
      try{
        const res=await fetch('/api/v1/incidents',{signal:abort.signal,cache:'no-store'});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw Error('Could not load incidents.');
        const data:Row[]=await res.json();
        if(current)setRows(data);
      }catch(e){if(current)setLoadError(abort.signal.aborted?'Refresh timed out.':e instanceof Error?e.message:'Could not load incidents.');}
      finally{clearTimeout(timer);if(current)setLoading(false);}
    }
    void load();
    return ()=>{current=false;clearTimeout(timer);abort.abort();};
  },[version]);
  async function save(path:string,body:unknown){
    setBusy(true);setMessage('');
    try{
      const res=await sessionPost('/api/v1/incidents/'+path,session,body,AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return;}
      if(res.status===409){setMessage('The incident changed. Review the refreshed vessel row before saving again.');}
      else if(!res.ok)throw Error('Could not save this update.');
      else setMessage('Incident updated.');
      setLoading(true);refresh(v=>v+1);
    }catch(e){setMessage(e instanceof Error?e.message:'Could not save. Refresh to check the latest response.');}
    finally{setBusy(false);}
  }
  const groups=new Map<string,Row[]>();
  for(const r of rows??[]){
    if(reportId && r.report_id!==reportId)continue;
    const group=groups.get(r.report_id);
    if(group)group.push(r);else groups.set(r.report_id,[r]);
  }
  return <><section className="hero"><h1>Fleet incidents</h1></section><section className="panel">
    <div className="heading"><h2>{reportId?'Incident detail':'Incident board'}</h2>
      <button disabled={busy || loading} onClick={()=>refresh(v=>v+1)}>Refresh incidents</button></div>
    {reportId && <a href="#incidents">All incidents</a>}
    {loadError && <p role="alert">{loadError}</p>}{message && <p role="status">{message}</p>}
    {loading && <p role="status">Refreshing incidents…</p>}
    {rows && !groups.size && <p>{reportId?'This incident is unavailable.':'No incidents for this account yet.'}</p>}
    {Array.from(groups,([id,group])=>{
      const first=group[0];
      return <article className="logRecord" key={id}><h3>{first.details}</h3>
        <p>{first.closed_at?'Closed':'Open'} · Opened by {first.opened_by} · {local(first.opened_at)}</p>
        {!session.fleetManager && <a href={'#hazards/'+id}>Open warning{session.canRegister && !first.closed_at?' and closure details':''}</a>}
        {first.outcome && <p>Outcome · {first.outcome}</p>}
        {group.map(r=><VesselRow key={r.delivery_id+':'+r.version} row={r} session={session} busy={busy || loading} save={save}/>)}
      </article>;
    })}
  </section></>;
}

function VesselRow({row:r,session,busy,save}:{row:Row;session:Session;busy:boolean;save:Save}){
  const [status,setStatus]=useState(r.captain_status??'Monitoring');
  const [note,setNote]=useState(r.captain_note??'');
  const [action,setAction]=useState(r.next_action??'');
  const [complete,setComplete]=useState(r.completed);
  const [request,setRequest]=useState('');
  const available=r.requests.filter(a=>!a.linked);
  return <section className="panel"><h4>{r.vessel_name} · {r.completed?'Follow-up complete':'Follow-up open'}</h4>
    <p>{r.captain_status??'Awaiting captain response'}{r.captain_note && ' · '+r.captain_note}</p>
    {r.captain_at && <p>{r.captain_by} · {local(r.captain_at)}</p>}
    {r.next_action && <p>Shore follow-up · {r.officer} · {r.next_action}</p>}
    {r.delay!=null && <p>Accepted reroute · ETA change {r.delay>0?'+':''}{r.delay} min</p>}
    {r.requests.filter(a=>a.linked).map(a=><p key={a.id}>Assistance · {a.category} · {a.state} · {a.details}
      {(a.dispatched || (session.canRegister && a.dispatchable)) && <> · <a href={'#dispatch/'+a.id}>View dispatch</a></>}</p>)}
    {!r.closed_at && session.canManageVoyage && <details><summary>Update crew and vessel status</summary>
      <form onSubmit={e=>{e.preventDefault();void save(r.delivery_id+'/response',{version:r.version,status,note});}}>
        <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>
          {['Monitoring','Crew and vessel safe','Assistance needed'].map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Crew and vessel update<textarea required maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
        {status==='Assistance needed' && <p><a href="#voyage">Open voyage log to submit an assistance request</a></p>}
        <button disabled={busy || !note.trim()}>Send vessel update</button>
      </form></details>}
    {!r.closed_at && session.canRegister && <details><summary>Manage follow-up</summary>
      <form onSubmit={e=>{e.preventDefault();void save(r.delivery_id+'/follow-up',{version:r.version,action,complete,requestId:request||null});}}>
        <label>Next action or outcome<textarea required maxLength={500} value={action} onChange={e=>setAction(e.target.value)}/></label>
        {available.length>0 && <label>Link assistance request<select value={request} onChange={e=>setRequest(e.target.value)}>
          <option value="">Choose a request (optional)</option>{available.map(a=><option key={a.id} value={a.id}>
            {a.category} · {local(a.requested)} · {a.details}</option>)}</select></label>}
        <label><span><input style={{width:'auto'}} type="checkbox" checked={complete} disabled={!r.captain_status}
          onChange={e=>setComplete(e.target.checked)}/> Mark this vessel’s follow-up complete</span></label>
        <button disabled={busy || !action.trim()}>Save shore follow-up</button>
      </form></details>}
  </section>;
}
