import {useEffect,useState} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';
import {RouteEditor,type Waypoint} from './RouteEditor';
import {VoyageTrack} from './VoyageTrack';

type Plan={origin:string;destination:string;eta:string|null;food:number|null;medicine:string;hours:number|null;points:Waypoint[]};
type Crew={id:string;name:string;duty:string};
type Repair={vessel_id:string;id:string;description:string;status:string;overdue:boolean};
type Row={id:string;vessel_name:string;status:string;version:number;details:string;roster:string;roster_current:boolean;crew_count:number;
  at_sea:boolean;vessel_id:string;voyage_id:string|null;arrived_at:string|null};
type Entry={plan_id:string;version:number;activity:string;actor:string;recorded_at:string;note:string};
type Board={repairs:Repair[];rows:Row[];events:Entry[];crew:string};
type Save=(path:string,body:unknown)=>Promise<void>;
const base='/api/v1/readiness';
const blank:Plan={origin:'',destination:'',eta:null,food:null,medicine:'',hours:null,points:[]};
const local=(s:string)=>new Date(s).toLocaleString();
function localInput(s:string|null){
  if(!s)return '';
  const d=new Date(s);
  return new Date(d.getTime()-60000*d.getTimezoneOffset()).toISOString().slice(0,16);
}
function issues(p:Plan){
  return [!p.origin.trim() && 'Enter the departure port.',!p.destination.trim() && 'Enter the destination.',
    (!p.eta || Date.parse(p.eta)<=Date.now()) && 'Choose a future ETA.',
    (p.food===null || !Number.isInteger(p.food) || p.food<0 || p.food>2147483647) && 'Enter whole food portions (zero or more).',
    !p.medicine.trim() && 'Describe the opening medical supplies.',
    (!p.hours || !Number.isInteger(p.hours) || p.hours<1 || p.hours>24) && 'Choose a check-in interval from 1 to 24 hours.',
    p.points.length<2 && 'Add at least two route waypoints.'].filter(Boolean);
}
function Editor({row,crew,busy,save}:{row?:Row;crew:Crew[];busy:boolean;save:Save}){
  const [id]=useState(()=>row?.id??crypto.randomUUID());
  const [p,set]=useState<Plan>(()=>row?JSON.parse(row.details):blank);
  const missing=issues(p);
  function persist(submit:boolean){void save('/draft',{id,version:row?.version??0,plan:p,submit,crew:crew.map(c=>c.id)});}
  return <section className="panel"><h2>Prepare voyage</h2><fieldset disabled={busy}>
    <label>Departure port<input maxLength={120} value={p.origin} onChange={e=>set({...p,origin:e.target.value})}/></label>
    <label>Destination<input maxLength={120} value={p.destination} onChange={e=>set({...p,destination:e.target.value})}/></label>
    <label>Expected arrival (local time)<input type="datetime-local" value={localInput(p.eta)} onChange={e=>set({...p,eta:e.target.value?new Date(e.target.value).toISOString():null})}/></label>
    <label>Opening food portions<input type="number" min="0" step="1" value={p.food??''} onChange={e=>set({...p,food:e.target.value===''?null:Number(e.target.value)})}/></label>
    <label>Opening medical supplies<textarea maxLength={500} value={p.medicine} onChange={e=>set({...p,medicine:e.target.value})}/></label>
    <label>Check-in interval (hours)<select value={p.hours??''} onChange={e=>set({...p,hours:Number(e.target.value)||null})}>
      <option value="">Select interval</option>{Array.from({length:24},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
    <p>Current signed-on crew · {crew.map(c=>c.name+' ('+c.duty+')').join(', ')||'None recorded'} · <a href="#crew">Manage roster</a></p>
    <RouteEditor points={p.points} change={points=>set({...p,points})} disabled={busy}/>
    {missing.length>0 && <ul>{missing.map(msg=><li key={String(msg)}>{msg}</li>)}</ul>}
    <button className="secondary" onClick={()=>persist(false)}>Save draft</button>
    <button disabled={!!missing.length} onClick={()=>persist(true)}>Submit to shore</button></fieldset></section>;
}
type Hazard={id:string;details:string;leg:number;miles:number};
function NearRoute({id,onReady}:{id:string;onReady:(ready:boolean)=>void}){
  const [rows,setRows]=useState<Hazard[]|null>(null),[failed,fail]=useState(false),[revision,refresh]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();let active=true;
    const timer=setTimeout(()=>abort.abort(),15000);
    onReady(false);setRows(null);fail(false);
    (async()=>{
      try{
        const r=await fetch(base+'/'+id+'/hazards',{cache:'no-store',signal:abort.signal});
        if(!r.ok)throw Error();
        const data=await r.json();if(active){setRows(data);onReady(true);}
      }catch{if(active)fail(true);}
      finally{clearTimeout(timer);}
    })();
    return ()=>{active=false;clearTimeout(timer);abort.abort();};
  },[id,revision,onReady]);
  return <section><h3>Reported hazards within 25 NM</h3>{failed?<p role="alert">Hazard check unavailable.</p>:rows===null?<p>Checking route…</p>:
    rows.length?rows.map(h=><p key={h.id}>{h.details} · Waypoints {h.leg} → {Number(h.leg)+1} · {h.miles.toFixed(1)} NM</p>):<p>No open reports match the saved route.</p>}
    <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh hazards</button></section>;
}
function OpenRepairs({rows}:{rows:Repair[]}){
  return <><h3>Open vessel repairs</h3>{rows.length?<ul>{rows.map(r=><li key={r.id}>
    <a href={'#repairs/'+r.id}>{r.description}</a> · {r.status}{r.overdue && ' · Overdue'}</li>)}</ul>:<p>No open repairs recorded.</p>}</>;
}
function PlanDetail({row,repairs,history,session,busy,save}:{row:Row;repairs:Repair[];history:Entry[];session:Session;busy:boolean;save:Save}){
  const [note,setNote]=useState('');
  const [ready,setReady]=useState(false);
  const p:Plan=JSON.parse(row.details),crew:Crew[]=JSON.parse(row.roster);
  const pending=row.status==='Awaiting review',approved=row.status==='Approved';
  const valid=row.roster_current && !!p.eta && Date.parse(p.eta)>Date.now();
  function act(action:string){void save('/'+row.id+'/'+action,{version:row.version,note});}
  return <section className="panel"><h2>{row.vessel_name} · {row.arrived_at?'Arrived':row.status==='Departed'?'Underway':row.status}</h2>
    <p>{p.origin||'Departure pending'} → {p.destination||'Destination pending'} · ETA {p.eta?local(p.eta):'pending'}</p>
    <p>Food portions · {p.food??'pending'} · Medical supplies · {p.medicine||'pending'} · Check-in interval · {p.hours?p.hours+' h':'pending'}</p>
    <p>Crew on saved plan · {session.fleetManager?row.crew_count+' signed on':crew.map(c=>c.name+' ('+c.duty+')').join(', ')||'None recorded'}</p>
    {!row.voyage_id && <OpenRepairs rows={repairs}/>}
    {p.points.length>0 && <VoyageTrack rows={[]} planned={p.points}/>}
    {(pending || approved) && !valid && <p role="alert">The roster or ETA has changed. The captain must revise and resubmit.</p>}
    {session.canRegister && pending && <><NearRoute id={row.id} onReady={setReady}/>
      <label>Shore review note<textarea maxLength={700} value={note} onChange={e=>setNote(e.target.value)}/></label>
      <button disabled={busy || !ready || !valid} onClick={()=>act('approve')}>Approve this plan</button>
      <button className="secondary" disabled={busy || !note.trim()} onClick={()=>act('return')}>Request changes</button></>}
    {session.canManageVoyage && (approved || pending) && <button className="secondary" disabled={busy} onClick={()=>act('revise')}>Reopen for editing</button>}
    {session.canManageVoyage && approved && <>{row.at_sea && <p>A voyage is already underway for this vessel.</p>}
      <button disabled={busy || !valid || row.at_sea} onClick={()=>act('depart')}>Start approved voyage now</button></>}
    {row.voyage_id && !session.fleetManager && <a href={'#voyage/'+row.vessel_id+'/trip/'+row.voyage_id}>Open voyage log</a>}
    <h3>Plan history</h3>{history.map(e=><p key={e.version}>{local(e.recorded_at)} · {e.activity} by {e.actor}{e.note && ' · '+e.note}</p>)}</section>;
}
export function Readiness({session}:{session:Session}){
  const [data,setData]=useState<Board|null>(null),[selected,select]=useState('');
  const [revision,refresh]=useState(0),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{
    let active=true;const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),15000);
    setLoading(true);
    (async()=>{
      try{
        const res=await fetch(base,{cache:'no-store',signal:abort.signal});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw Error();
        const d:Board=await res.json();if(active)setData(d);
      }catch{if(active)setError('Could not refresh readiness. Try again.');}
      finally{clearTimeout(timer);if(active)setLoading(false);}
    })();
    return ()=>{active=false;clearTimeout(timer);abort.abort();};
  },[revision]);
  async function save(path:string,body:unknown){
    setBusy(true);setError('');setNotice('');
    try{
      const r=await sessionPost(base+path,session,body,AbortSignal.timeout(15000));
      if(r.status===401){location.assign('/login');return;}
      if(!r.ok)throw Error(r.status===409?'Voyage, roster or plan changed. Review the refreshed details.':'Could not save. Check your entries and try again.');
      setNotice('Voyage readiness updated.');
      if(path==='/draft')select((body as {id:string}).id);
    }catch(e){setError(e instanceof Error?e.message:'Could not save.');}
    finally{setBusy(false);setLoading(true);refresh(n=>n+1);}
  }
  const open=data?.rows.find(r=>!r.voyage_id);
  const row=data?.rows.find(r=>r.id===selected)??open??data?.rows[0];
  return <><section className="hero"><h1>Voyage readiness</h1></section><section className="panel"><div className="heading"><h2>Voyage plans</h2>
    <button className="secondary" disabled={busy||loading} onClick={()=>{setError('');refresh(n=>n+1);}}>Refresh plans</button></div>
    {error && <p role="alert">{error}</p>}{(loading || notice) && <p role="status">{loading?'Loading plans…':notice}</p>}
    {data && (data.rows.length?<label>Plan<select value={row?.id} onChange={e=>select(e.target.value)}>{data.rows.map(r=><option key={r.id} value={r.id}>{r.vessel_name} · {JSON.parse(r.details).destination||'Draft'} · {r.arrived_at?'Arrived':r.status==='Departed'?'Underway':r.status}</option>)}</select></label>:<p>No saved voyage plans yet.</p>)}</section>
    {row && data && <PlanDetail key={row.id+'/'+row.version} row={row} repairs={data.repairs.filter(r=>r.vessel_id===row.vessel_id)} session={session} save={save} busy={busy||loading} history={data.events.filter(e=>e.plan_id===row.id)}/>}
    {session.canManageVoyage && data && !open && <section className="panel"><OpenRepairs rows={data.repairs}/></section>}
    {session.canManageVoyage && data && (!open || (row===open && ['Preparing','Changes requested'].includes(open.status))) &&
      <Editor key={open?open.id+'/'+open.version:'new'} row={open} crew={JSON.parse(data.crew)} save={save} busy={busy||loading}/>}</>;
}
