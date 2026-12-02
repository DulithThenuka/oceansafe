import {useCallback, useEffect, useRef, useState} from 'react';
import {WarningThread} from './WarningThread';
import {WarningChecklist, type WarningAction} from './WarningChecklist';
import type {Session} from './main';

export type Hazard = {actions:WarningAction[]; id:string; source:string; details:string; latitude:number; longitude:number;
  observed_at:string; decision:'Issued'|'Dismissed'|null; review_note:string|null;
  recipient:string|null; acknowledged_at:string|null; candidate:string|null; miles:number|null;
  fix_at:string|null; distance_nm:number|null};
const endpoint='/api/v1/hazards';
const draftKey='oceansafe:crew:hazard-draft';
function newDraft(){return {id:crypto.randomUUID(), observedAt:'', latitude:'', longitude:'', details:''};}
function restoreDraft(){
  const blank=newDraft();
  try {
    const stored=JSON.parse(localStorage.getItem(draftKey) || 'null');
    if(stored && Object.keys(blank).every(k=>typeof stored[k]==='string')) return {...blank,...stored} as typeof blank;
  } catch { /* A fresh form is available when browser storage is unavailable. */ }
  return blank;
}
const time=(s:string)=>new Date(s).toLocaleString();
export function Hazards({session,reportId}:{session:Session;reportId?:string}){
  const [rows,setRows]=useState<Hazard[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [draft,setDraft]=useState(restoreDraft);
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const generation=useRef(0);
  const load=useCallback(async()=>{
    const version=++generation.current;
    try{
      const res=await fetch(endpoint);
      if(res.status===401){location.assign('/login');return;}
      if(!res.ok)throw new Error();
      const data:Hazard[]=await res.json();
      if(version===generation.current){setRows(data);setError('');setLoaded(true);}
    } catch {if(version===generation.current)setError('Could not refresh reports. Check your connection.');}
  },[]);
  useEffect(()=>{void load();const timer=setInterval(()=>void load(),30000);
    return ()=>{clearInterval(timer);generation.current++;};},[load]);
  async function post(path:string,body:unknown,message:string){
    setBusy(true);setNotice('');
    try{
      const res=await fetch(endpoint+path,{method:'POST',
        headers:{'Content-Type':'application/json',[session.csrfHeader]:session.csrfToken},body:JSON.stringify(body)});
      if(res.status===401){location.assign('/login');return false;}
      if(!res.ok)throw new Error(res.status===409?'The report or vessel position has changed. Refresh and review it again.':'Could not save. Check the fields and your session.');
      setNotice(message);await load();return true;
    }catch(e){setNotice(e instanceof TypeError?'Connection unavailable. Try again when connected.':String(e instanceof Error?e.message:e));return false;}
    finally{setBusy(false);}
  }
  function saveDraft(){
    try{localStorage.setItem(draftKey,JSON.stringify(draft));setNotice('Draft saved on this device. Submit when connected.');return true;}
    catch{setNotice('Browser storage is unavailable. Keep this form open.');return false;}
  }
  const input=(key:'observedAt'|'latitude'|'longitude'|'details')=>({
    value:draft[key],onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setDraft({...draft,[key]:e.target.value})
  });
  const visibleRows=reportId ? rows.filter(r=>r.id===reportId) : rows;
  return <><section className="hero"><p className="region">SHIP &amp; SHORE · TRAINING</p><h1>Hazard reports</h1>
    <p>{session.username==='crew'?'Southern Star · Report a crew observation to shore.':session.username==='captain'?'Reef Surveyor · Review and acknowledge warnings addressed to your vessel.':'Review crew observations and track vessel acknowledgments.'}</p></section>
    {session.username==='crew' && <section className="panel"><h2>Report an observation</h2>
      <form className="checkin" onSubmit={async e=>{e.preventDefault();saveDraft();
        if(await post('',{...draft,observedAt:new Date(draft.observedAt).toISOString(),
          latitude:Number(draft.latitude),longitude:Number(draft.longitude)},'Report received by shore.')){
          setDraft(newDraft());try{localStorage.removeItem(draftKey);}catch{/* Storage may be disabled. */}
        }}}>
        <fieldset disabled={busy}><div className="filters"><label>Observed at (local time)<input type="datetime-local" required {...input('observedAt')}/></label>
        <label>Latitude (°)<input type="number" step="any" min="-90" max="90" required {...input('latitude')}/></label>
        <label>Longitude (°)<input type="number" step="any" min="-180" max="180" required {...input('longitude')}/></label></div>
        <label>What did the crew observe?<textarea required maxLength={1000} {...input('details')}/></label>
        <div className="actions"><button className="secondary" type="button" onClick={saveDraft}>Save draft on device</button><button>Submit to shore</button></div></fieldset>
      </form></section>}
    <p role="status">{notice}</p><section className="panel"><div className="heading"><h2>{session.username==='captain'?'Vessel inbox':'Report history'}</h2>
    <button className="secondary" onClick={load}>Refresh</button></div>
    {reportId && <p><a href="#map">Back to marine map</a> · <a href="#hazards">Show all reports</a></p>}
    {error && <p role="alert">{error}</p>}{!loaded && !error && <p>Loading…</p>}{loaded && !visibleRows.length && <p>{reportId?'This report is unavailable.':'No reports yet.'}</p>}
    {visibleRows.map(r=><article className="logRecord" key={r.id}><strong>{r.acknowledged_at?'Acknowledged':r.decision==='Issued'?'Awaiting captain acknowledgment':r.decision || 'Awaiting shore review'}</strong>
      <h3>{r.source} · {time(r.observed_at)}</h3><p>{r.details}</p><p>{r.latitude}°, {r.longitude}°</p>
      {r.review_note && <p>Shore review · {r.review_note}</p>}
      {r.recipient && <p>Sent to {r.recipient} · {r.distance_nm?.toFixed(1)} NM from report at review</p>}
      {r.acknowledged_at && <p>Acknowledged {time(r.acknowledged_at)}</p>}
      {session.canRegister && !r.decision && <form onSubmit={e=>{e.preventDefault();
        const btn=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
        void post('/'+r.id+'/review',{decision:btn.value,note:notes[r.id]},'Review recorded.');
      }}><p>{r.candidate && r.fix_at ? r.candidate+' · '+r.miles?.toFixed(1)+' NM · position reported '+time(r.fix_at) : 'Awaiting a recent Reef Surveyor position.'} Pilot range: 25 NM. Maximum position age: 6 hours.</p>
        <label>Shore review note<input required maxLength={500} value={notes[r.id] || ''} onChange={e=>setNotes({...notes,[r.id]:e.target.value})}/></label>
        <div className="actions"><button className="secondary" value="Dismissed" disabled={busy}>Dismiss report</button>
        <button value="Issued" disabled={busy || r.miles===null || r.miles>25}>Issue vessel warning</button></div></form>}
      {session.username==='captain' && !r.acknowledged_at && <button disabled={busy} onClick={()=>void post('/'+r.id+'/acknowledge',{},'Warning acknowledged.')}>Acknowledge warning</button>}
      {r.decision==='Issued' && session.username!=='crew' && <WarningChecklist reportId={r.id} actions={r.actions}
        acknowledged={Boolean(r.acknowledged_at)} officer={session.canRegister} captain={session.username==='captain'}
        busy={busy} post={post}/>}
      {r.decision==='Issued' && session.username!=='crew' && <WarningThread reportId={r.id} session={session}/>}
    </article>)}</section></>;
}
