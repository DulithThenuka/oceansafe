import {enqueue,remembered} from './outbox';
import {blankCheckin,checkinDraftKey,clearCheckin,loadCheckin} from './checkinDraft';
import type {Waypoint} from './RouteEditor';
import {VoyageTrack} from './VoyageTrack';
import {downloadVoyageLog, type Logged} from './voyageCsv';
import {sessionPost} from './sessionPost';
import {useEffect, useRef, useState} from 'react';
import {TripHistory} from './TripHistory';
import {request, type Vessel} from './api';
import type {Session} from './main';

const stamp = (value:string) => new Date(value).toISOString().replace('T',' ').slice(0,16) + ' UTC';

export function VesselLog({vessel,session,voyageId,writable,planned}:{vessel:Vessel;session:Session;voyageId?:string;writable:boolean;planned?:Waypoint[]}) {
  const path = 'vessels/'+vessel.id+'/checkins';
  const [rows,setRows] = useState<Logged[]|null>(null);
  const [version,refresh] = useState(0);
  const [error,setError] = useState('');
  const draftKey=checkinDraftKey(session.username,vessel.id,voyageId);
  const [initial]=useState(()=>loadCheckin(draftKey));
  const snapshot=useRef(initial.snapshot);
  const [draft,setDraft]=useState(initial.draft);
  const [status,setStatus] = useState(initial.snapshot?'Saved draft restored.':'');
  const [busy,setBusy] = useState(false);
  function field(name:Exclude<keyof typeof draft,'id'>) {
    return {value:draft[name],onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>{
      setDraft({...draft,[name]:event.target.value});setStatus('');
    }};
  }
  function saveDraft() {
    try {
      const text=JSON.stringify(draft);
      localStorage.setItem(draftKey,text);snapshot.current=text;
      setStatus('Draft saved in this browser.');
    } catch {setStatus('Could not save on this device. Keep the form open.');}
  }
  function discard() {
    if(!window.confirm('Discard this check-in draft?'))return;
    try {
      clearCheckin(draftKey,snapshot.current);snapshot.current=null;
      setDraft(blankCheckin());setStatus('Draft discarded.');
    } catch {setStatus('Could not remove the saved draft from this browser.');}
  }
  useEffect(()=>{
    let active = true;
    setError('');
    request<Logged[]>(path).then(data=>{if(active)setRows(data.filter(row=>row.voyageId===(voyageId || null)))}).catch(()=>{
      if(active)setError('Could not refresh the log. Check the connection and try again.');
    });
    return ()=>{active=false};
  },[path,version,voyageId]);
  useEffect(()=>{const update=()=>refresh(n=>n+1);window.addEventListener('observation-received',update);
    return ()=>window.removeEventListener('observation-received',update);},[]);
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data=draft;
    const payload = {...data,observedAt:new Date(String(data.observedAt)).toISOString(),
      latitude:Number(data.latitude),longitude:Number(data.longitude),peopleOnBoard:Number(data.peopleOnBoard),
      foodPortions:Number(data.foodPortions)};
    setBusy(true);setStatus('');
    try {
      const profile=remembered();
      if(voyageId && profile?.captain && profile.username===session.username && profile.vessel===vessel.id){
        await enqueue(profile,'Check-in',payload,voyageId);
        try{clearCheckin(draftKey,snapshot.current);snapshot.current=null;}catch{}
        setDraft(blankCheckin());setStatus('Saved to your Report outbox. It will send when connected.');return;
      }
      const res = await sessionPost('/api/v1/maritime/'+path+(voyageId?'?voyageId='+voyageId:''),session,payload);
      if(res.status===401){location.assign('/login');return}
      if(res.status===409) throw new Error('Refresh the log. Check that the voyage is active, the observation follows departure, and an earlier submission with different details was not already recorded.');
      if(!res.ok) throw new Error('Check the fields, observation time and account permissions.');
      setDraft(blankCheckin());refresh(v=>v+1);
      try {
        clearCheckin(draftKey,snapshot.current);snapshot.current=null;
        setStatus('Check-in recorded.');
      } catch {setStatus('Check-in recorded. The local draft could not be removed.');}
    } catch(e){setStatus(e instanceof TypeError
      ? 'Could not confirm the check-in. Keep the details unchanged and click Save check-in again when connected.'
      : e instanceof Error?e.message:'Check-in failed.')}
    finally{setBusy(false)}
  }
  return <>
    <section className="panel"><div className="heading"><h2>{vessel.vesselName}</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh log</button></div>
      <p>{vessel.registrationNumber} · {vessel.homeHarbor}</p>{error && <p role="alert">{error}</p>}
      {Boolean(planned?.length) && <details><summary>Planned route · {planned?.length} waypoints</summary>
        <ol>{planned?.map((p,i)=><li key={i}>{p.latitude}°, {p.longitude}°</li>)}</ol></details>}
      {rows && !rows.length && Boolean(planned?.length) && <VoyageTrack rows={rows} planned={planned}/>}
      {rows === null ? (!error && <p>Loading check-ins…</p>) : rows.length === 0 ? <p>Awaiting first position report.</p> :
      <><p>Last reported position · {stamp(rows[0].entry.observedAt)} · {rows[0].entry.latitude}°, {rows[0].entry.longitude}°</p>
        <VoyageTrack key={vessel.id} rows={rows} planned={planned}/><p>Dashed lines connect reported positions in observation order. Movement between reports is unknown.</p>
        <div className="heading"><h2>Captain’s log</h2>
          {(session.canManageVoyage || session.canRegister) && <button type="button" className="secondary"
            onClick={()=>downloadVoyageLog(vessel,voyageId,rows)}>Download check-ins (CSV)</button>}
        </div>{rows.map(({entry,receivedAt,recordedBy,signedCrewCount})=><article className="logRecord" key={entry.id}>
          <h3>{stamp(entry.observedAt)}</h3><p>{entry.logEntry}</p>
          <p>{entry.peopleOnBoard} people aboard · {entry.foodPortions} food portions remaining</p>
          <p>{signedCrewCount} crew signed aboard at observation · {signedCrewCount===entry.peopleOnBoard
            ? 'Counts match' : entry.peopleOnBoard>signedCrewCount
              ? (entry.peopleOnBoard-signedCrewCount)+' more people reported than signed crew'
              : (signedCrewCount-entry.peopleOnBoard)+' more signed crew than people reported'}</p>
          <p>Medical supplies · {entry.medicalStores}</p>
          <small>{entry.latitude}°, {entry.longitude}° · Recorded by {recordedBy} · Received {stamp(receivedAt)}</small>
        </article>)}</>}
    </section>
    {session.canManageVoyage && writable && <section className="panel"><h2>Record a vessel check-in</h2>
      <form onSubmit={submit} className="checkin"><div className="filters">
        <label>Observed at (your local time)<input name="observedAt" step="1" autoFocus={window.location.hash==='#voyage/'+vessel.id+'/trip/'+voyageId+'/checkin'} disabled={busy} {...field('observedAt')} type="datetime-local" required/></label>
        <label>Latitude (°)<input name="latitude" disabled={busy} {...field('latitude')} type="number" min="-90" max="90" step="any" required/></label>
        <label>Longitude (°)<input name="longitude" disabled={busy} {...field('longitude')} type="number" min="-180" max="180" step="any" required/></label>
        <label>People aboard<input name="peopleOnBoard" disabled={busy} {...field('peopleOnBoard')} type="number" min="0" step="1" required/></label>
        <label>Food portions remaining<input name="foodPortions" disabled={busy} {...field('foodPortions')} type="number" min="0" step="1" required/></label></div>
        <label>Medical supplies remaining (items and quantities)<textarea name="medicalStores" disabled={busy} {...field('medicalStores')} maxLength={500} required/></label>
        <label>Captain’s log entry<textarea name="logEntry" disabled={busy} {...field('logEntry')} rows={3} maxLength={1500} required/></label>
        <div className="actions"><button type="button" className="secondary" disabled={busy} onClick={saveDraft}>Save draft on device</button>
          <button type="button" className="secondary" disabled={busy} onClick={discard}>Discard draft</button>
          <button disabled={busy}>{busy?'Saving…':'Save check-in'}</button></div><span role="status">{status}</span>
      </form></section>}
  </>;
}

export function VoyageLog({vessels,session,initialId,returnReport,initialTrip,initialRequest}:{vessels:Vessel[];session:Session;initialId?:string;returnReport?:string;initialTrip?:string;initialRequest?:string}) {
  const [id,select] = useState(initialId || vessels[0]?.id);
  const vessel = vessels.find(v=>v.id===id);
  return <><section className="hero"><p className="region">SHIP &amp; SHORE</p><h1>Voyage log</h1>
    <p>Review a crew’s last reported position, supplies and daily notes.</p></section>
    {returnReport && <p><a href={'#hazards/'+encodeURIComponent(returnReport)}>Return to warning review</a></p>}
    <label className="vesselPicker">Vessel<select value={vessel?.id || ''} onChange={e=>select(e.target.value)}>
      {!vessel && <option value="">Select a registered vessel</option>}
      {vessels.map(v=><option key={v.id} value={v.id}>{v.vesselName} · {v.registrationNumber}</option>)}</select></label>
    {vessel && <TripHistory key={vessel.id} initialRequest={id===initialId ? initialRequest : undefined} initialTrip={id===initialId ? initialTrip : undefined} vessel={vessel} session={session}/>}</>;
}
