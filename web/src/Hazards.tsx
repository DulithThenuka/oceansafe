import {enqueue,remembered} from './outbox';
import {matchesStatus,matchesSearch,type HazardFilter} from './hazardFilters';
import {sessionPost} from './sessionPost';
import {WarningReroute} from './WarningReroute';
import {ReviewWarning} from './ReviewWarning';
import {useCallback, useEffect, useRef, useState} from 'react';
import {WarningThread} from './WarningThread';
import {WarningChecklist, type WarningAction} from './WarningChecklist';
import type {Session} from './main';

export type Hazard = {usgs_event_id?:string|null;closed_at:string|null;closed_by:string|null;outcome:string|null;id:string;source:string;details:string;latitude:number;longitude:number;
  observed_at:string;received_at:string;reviewed_at:string|null;decision:'Issued'|'Dismissed'|null;review_note:string|null;
  candidates:{id:string;name:string;fix:string|null;miles:number|null;recent:boolean|null}[];
  deliveries:{followUpComplete:boolean|null;routeStart:number|null;routeEnd:number|null;id:string;name:string;miles:number;acknowledged:string|null;actions:WarningAction[]}[]};
const endpoint='/api/v1/hazards';
function newDraft(){return {id:crypto.randomUUID(), observedAt:'', latitude:'', longitude:'', details:''};}
function restoreDraft(draftKey:string){
  const blank=newDraft();
  try {
    const stored=JSON.parse(localStorage.getItem(draftKey) || 'null');
    if(stored && Object.keys(blank).every(k=>typeof stored[k]==='string')) return {...blank,...stored} as typeof blank;
  } catch { /* A fresh form is available when browser storage is unavailable. */ }
  return blank;
}
const time=(s:string)=>new Date(s).toLocaleString();
export function Hazards({session,reportId,deliveryId}:{session:Session;reportId?:string;deliveryId?:string}){
  const [rows,setRows]=useState<Hazard[]>([]);
  const [filter,setFilter]=useState<HazardFilter>('All');
  const [search,setSearch]=useState('');
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const draftKey=`oceansafe:${session.username}:hazard-draft`;
  const [draft,setDraft]=useState(()=>restoreDraft(draftKey));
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
  useEffect(()=>{const update=()=>void load();window.addEventListener('observation-received',update);
    return ()=>window.removeEventListener('observation-received',update);},[load]);
  async function post(path:string,body:unknown,message:string){
    setBusy(true);setNotice('');
    try{
      const res=await sessionPost(endpoint+path,session,body);
      if(res.status===401){location.assign('/login');return false;}
      if(res.status===409){
        const conflict=await res.clone().json().catch(()=>null);
        await load();
        if(Array.isArray(conflict?.changed)){
          const names=rows.flatMap(r=>r.candidates).filter(c=>conflict.changed.includes(c.id)).map(c=>c.name);
          throw new Error('Selection changed for '+[...new Set(names.length?names:conflict.changed)].join(', ')+'. Review the refreshed routes and select again.');
        }
        if(conflict?.reviewed)throw new Error('This report has already been reviewed.');
      }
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
  const term=search.trim().toLowerCase();
  const visibleRows=reportId ? rows.filter(r=>r.id===reportId)
    : rows.filter(r=>matchesStatus(r,filter) && matchesSearch(r,term));
  return <><section className="hero"><p className="region">SHIP &amp; SHORE · TRAINING</p><h1>Hazard reports</h1>
    <p>{session.canManageVoyage?'Report observations to shore and acknowledge warnings for your vessel.':session.shipboard?'Report a vessel observation to shore.':'Review vessel observations and track warning acknowledgments.'}</p></section>
    {session.shipboard && <section className="panel"><h2>Report an observation</h2>
      <form className="checkin" onSubmit={async e=>{e.preventDefault();
        const p=remembered();
        if(p?.username===session.username && session.shipboard){
          setBusy(true);
          try{
            await enqueue(p,'Hazard observation',{...draft,observedAt:new Date(draft.observedAt).toISOString(),
              latitude:Number(draft.latitude),longitude:Number(draft.longitude)},null);
            setDraft(newDraft());localStorage.removeItem(draftKey);setNotice('Saved to your Report outbox. It will send when connected.');
          }catch(e){setNotice(e instanceof Error?e.message:'Could not save the report on this device.');}
          finally{setBusy(false);}return;
        }
        saveDraft();
        if(await post('',{...draft,observedAt:new Date(draft.observedAt).toISOString(),
          latitude:Number(draft.latitude),longitude:Number(draft.longitude)},'Report received by shore.')){
          setDraft(newDraft());try{localStorage.removeItem(draftKey);}catch{/* Storage may be disabled. */}
        }}}>
        <fieldset disabled={busy}><div className="filters"><label>Observed at (local time)<input type="datetime-local" required {...input('observedAt')}/></label>
        <label>Latitude (°)<input type="number" step="any" min="-90" max="90" required {...input('latitude')}/></label>
        <label>Longitude (°)<input type="number" step="any" min="-180" max="180" required {...input('longitude')}/></label></div>
        <label>What did you observe?<textarea required maxLength={1000} {...input('details')}/></label>
        <div className="actions"><button className="secondary" type="button" onClick={saveDraft}>Save draft on device</button><button>Submit to shore</button></div></fieldset>
      </form></section>}
    <p role="status">{notice}</p><section className="panel"><div className="heading"><h2>{session.canManageVoyage?'Vessel reports and warnings':'Report history'}</h2>
    <button className="secondary" onClick={load}>Refresh</button></div>
    {!reportId && <div className="filters">
      <label>Search reports<input type="search" placeholder="Vessel, observation, review note or outcome"
        value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <label>Report status<select value={filter} onChange={e=>setFilter(e.target.value as HazardFilter)}>
        <option value="All">All reports</option><option value="Pending">Awaiting shore review</option>
        <option value="Issued">Warning issued</option>
        {(session.canRegister || session.canManageVoyage) && <option value="Unacknowledged">Awaiting acknowledgment</option>}
        <option value="Dismissed">Dismissed</option><option value="Closed">Closed</option>
      </select></label>
      {(filter!=='All' || search) && <button type="button" className="secondary" onClick={()=>{setSearch('');setFilter('All');}}>Clear filters</button>}
    </div>}
    {reportId && <p>{deliveryId ? <>{session.canManageVoyage ? <a href="#tasks">Back to action inbox</a> : <a href="#follow-up">Back to warning follow-up</a>} · <a href={'#hazards/'+reportId}>Full report</a></> : <a href="#map">Back to marine map</a>} · <a href="#hazards">Show all reports</a></p>}
    {error && <p role="alert">{error}</p>}{!loaded && !error && <p>Loading…</p>}{loaded && !visibleRows.length && <p>{reportId?'This report is unavailable.':rows.length?'No reports match these filters.':(session.canManageVoyage?'No reports from your vessel or incoming warnings yet.':'No reports yet.')}</p>}
    {visibleRows.map(r=><article className="logRecord" key={r.id}><strong>{r.closed_at?'Closed':r.decision==='Issued'?'Warning issued':r.decision || 'Awaiting shore review'}</strong>
      <h3>{r.source} · {time(r.observed_at)}</h3><p>{r.details}</p><p>{r.latitude}°, {r.longitude}° · Received by shore {time(r.received_at)}</p>
      {r.usgs_event_id && <p><a href={'https://earthquake.usgs.gov/earthquakes/eventpage/'+encodeURIComponent(r.usgs_event_id)}
        target="_blank" rel="noopener noreferrer">USGS event {r.usgs_event_id}</a></p>}
      {r.review_note && <p>Shore review · {r.review_note}</p>}
      {session.canRegister && !r.decision && <ReviewWarning report={r} busy={busy}
        issueRoute={body=>post('/'+r.id+'/route-warning',body,'Route warning issued.')} review={(decision,note,recipients)=>post('/'+r.id+'/review',{decision,note,recipients},'Review recorded.')}/>}
      {session.canRegister && r.decision==='Issued' && <p>{r.deliveries.filter(d=>d.acknowledged).length} of {r.deliveries.length} vessels acknowledged</p>}
      {r.deliveries.some(d=>d.followUpComplete!=null) && (session.canRegister || session.canManageVoyage) &&
        <p><a href={'#incidents/'+r.id}>View fleet incident</a></p>}
      {session.canRegister && !r.closed_at && r.decision==='Issued' && r.deliveries.length>=2 &&
        r.deliveries.every(d=>d.followUpComplete==null) && <button disabled={busy} onClick={async()=>{
          setBusy(true);
          try{
            const response=await sessionPost('/api/v1/incidents/'+r.id+'/open',session,{},AbortSignal.timeout(15000));
            if(response.status===401){location.assign('/login');return;}
            if(!response.ok)throw Error('Could not open this incident. Refresh the report and try again.');
            location.hash='incidents/'+r.id;
          }catch(e){setNotice(e instanceof Error?e.message:'Could not open incident.');}finally{setBusy(false);}
        }}>Open incident</button>}
      {deliveryId && !r.deliveries.some(d=>d.id===deliveryId) && <p>This warning delivery is unavailable.</p>}
      {r.deliveries.filter(d=>!deliveryId || d.id===deliveryId).map(d=><section className="panel" key={d.id}><h3>{d.name}</h3>
        <p>{d.miles.toFixed(d.routeStart==null?1:2)} NM {d.routeStart!=null && <>from planned route between waypoints {d.routeStart} and {d.routeEnd} </>}at issue · {d.acknowledged?'Acknowledged '+time(d.acknowledged):'Awaiting captain acknowledgment'}</p>
        {d.routeStart!=null && (session.canRegister || session.canManageVoyage) && <WarningReroute hazard={r} delivery={d.id} session={session}/>}
        {session.canManageVoyage && !d.acknowledged && <button disabled={busy} onClick={()=>void post('/'+d.id+'/acknowledge',{},'Warning acknowledged.')}>Acknowledge warning</button>}
        {(session.canRegister || session.canManageVoyage) && <><WarningChecklist reportId={d.id} actions={d.actions}
          acknowledged={Boolean(d.acknowledged)} officer={session.canRegister && !r.closed_at} captain={session.canManageVoyage && !r.closed_at} busy={busy} post={post}/>
          <WarningThread reportId={d.id} session={session} closed={Boolean(r.closed_at)}/></>}
      </section>)}
      {r.closed_at && <p><strong>Closed by {r.closed_by} · {time(r.closed_at)}</strong><br/>{r.outcome}</p>}
      {session.canRegister && r.decision==='Issued' && !r.closed_at && <CloseIncident report={r} busy={busy}
        close={outcome=>post('/'+r.id+'/close',{outcome},'Incident closed.')}/>}
    </article>)}</section></>;
}

function CloseIncident({report,busy,close}:{report:Hazard;busy:boolean;close:(outcome:string)=>Promise<boolean>}) {
  const [outcome,setOutcome]=useState('');
  const waiting=report.deliveries.filter(d=>!d.acknowledged).map(d=>d.name);
  const unfinished=report.deliveries.filter(d=>d.actions.some(a=>!a.completedAt)).map(d=>d.name);
  const openFollowUps=report.deliveries.filter(d=>d.followUpComplete===false).map(d=>d.name);
  const ready=!openFollowUps.length && report.deliveries.length>0 && !waiting.length && !unfinished.length;
  return <section className="warningChecklist"><h4>Incident closure</h4>
    {openFollowUps.length>0 && <p>Open incident follow-up · {openFollowUps.join(', ')}</p>}
    {waiting.length>0 && <p>Awaiting acknowledgment · {waiting.join(', ')}</p>}
    {unfinished.length>0 && <p>Open checklist actions · {unfinished.join(', ')}</p>}
    {ready && <form onSubmit={e=>{e.preventDefault();void close(outcome.trim());}}>
      <label>Final outcome<textarea required maxLength={1000} value={outcome}
        onChange={e=>setOutcome(e.target.value)}/></label>
      <button disabled={busy || !outcome.trim()}>Close incident</button>
    </form>}
  </section>;
}
