import {CheckinSchedule} from './CheckinSchedule';
import {DepartureCheck} from './DepartureCheck';
import {VoyageTimeline} from './VoyageTimeline';
import {ArrivalSummary} from './ArrivalSummary';
import {CrewNotices} from './CrewNotices';
import {PostVoyage} from './PostVoyage';
import {sessionPost} from './sessionPost';
import {useEffect,useRef,useState} from 'react';
import {request,type Vessel} from './api';
import type {Session} from './main';
import {VoyageAssistance} from './VoyageAssistance';
import {VesselLog} from './VoyageLog';

import {RouteEditor,type Waypoint} from './RouteEditor';

type Revision={version:number;previous_eta:string;revised_eta:string;reason:string;revised_by:string;revised_at:string};
type Trip={id:string;route_version:number;reached_waypoint:number;waypoints:Waypoint[];origin:string;destination:string;departed_at:string;expected_at:string;
  arrived_at:string|null;opening_food:number;opening_medicine:string;eta_version:number;eta_revisions:Revision[]};
type Crew={id:string;full_name:string;department:string;duty:string;signed_on_at:string;signed_off_at:string|null};
const local=(value:string)=>new Date(value).toLocaleString();

export function TripHistory({vessel,session,initialTrip,initialRequest}:{vessel:Vessel;session:Session;initialTrip?:string;initialRequest?:string}){
  const path='vessels/'+vessel.id+'/voyages';
  const [trips,setTrips]=useState<Trip[]|null>(null);
  const [choice,select]=useState(initialTrip || '');
  const [draft,setDraft]=useState<{tripId:string;version:number;points:Waypoint[]}|null>(null);
  const [crew,setCrew]=useState<Crew[]>([]);
  const [version,refresh]=useState(0);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const id=useRef(crypto.randomUUID());
  useEffect(()=>{
    const controller=new AbortController();
    const options={signal:controller.signal};
    Promise.all([request<Trip[]>(path,options),request<Crew[]>('vessels/'+vessel.id+'/crew',options)])
      .then(([history,roster])=>{if(!controller.signal.aborted){setTrips(history);setCrew(roster);setError('');}})
      .catch(()=>{if(!controller.signal.aborted)setError('Voyage history could not be refreshed.');});
    return ()=>controller.abort();
  },[path,vessel.id,version]);
  const active=trips?.find(t=>!t.arrived_at);
  const selectedId=choice || trips?.[0]?.id || 'legacy';
  const trip=trips?.find(t=>t.id===selectedId);
  async function save(suffix:string,payload:unknown){
    setBusy(true);setMessage('');
    try{
      const res=await sessionPost('/api/v1/maritime/'+path+suffix,session,payload);
      if(res.status===401){location.assign('/login');return false;}
      if(res.status===409 && suffix.endsWith('/progress'))throw new Error('Voyage or route progress changed. Check the refreshed next waypoint.');
      if(res.status===409 && suffix.endsWith('/route'))throw new Error('The route changed or the voyage ended. Cancel your edits and reopen the latest route.');
      if(res.status===409 && suffix.endsWith('/eta')) throw new Error('Review the refreshed voyage. It must still be active and the revised ETA must be different and in the future.');
      if(res.status===409) throw new Error('Check voyage history. Departure must follow the last arrival and the vessel can have only one active voyage.');
      if(!res.ok) throw new Error('Voyage could not be saved (HTTP '+res.status+'). Check the voyage details and retry.');
      return true;
    }catch(e){setMessage(e instanceof Error?e.message:'Save failed.');return false;}
    finally{setBusy(false);refresh(v=>v+1);}
  }
  const aboard=trip?crew.filter(m=>new Date(m.signed_on_at).getTime()<=(trip.arrived_at?Date.parse(trip.arrived_at):Date.now()) &&
    (!m.signed_off_at || Date.parse(m.signed_off_at)>Date.parse(trip.departed_at))):[];
  return <>
    <section className="panel"><div className="heading"><h2>Voyages</h2><button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh voyages</button></div>
    {error && <p role="alert">{error}</p>}{(active || message==='Arrival recorded.' || !session.canManageVoyage) && message && <p role="status">{message}</p>}
    {trips===null ? <p>Loading voyages…</p> : <>
      <label>Voyage history<select value={selectedId} onChange={e=>select(e.target.value)}>
        {trips.map(t=><option key={t.id} value={t.id}>{t.origin} → {t.destination} · {local(t.departed_at)} · {t.arrived_at?'Arrived':'At sea'}</option>)}
        <option value="legacy">Check-ins outside recorded voyages</option></select></label>
      {trip && <article><h3>{trip.origin} → {trip.destination}</h3><p>Departed {local(trip.departed_at)}{!trip.arrived_at && ' · ETA '+local(trip.expected_at)}</p>
        {trip.arrived_at ? <ArrivalSummary departed={trip.departed_at} arrived={trip.arrived_at}
          eta={trip.expected_at} revisions={trip.eta_revisions}/> : <p>At sea</p>}
        <p>Departure supplies · {trip.opening_food} food portions · {trip.opening_medicine}</p>
        {trip.eta_revisions.length>0 && <details><summary>ETA revisions ({trip.eta_revisions.length})</summary>
          <ul>{trip.eta_revisions.map(r=><li key={r.version}>{local(r.previous_eta)} → {local(r.revised_eta)}
            <br/>{r.reason} · {r.revised_by} · {local(r.revised_at)}</li>)}</ul></details>}
        {!trip.arrived_at && session.canManageVoyage && <details key={trip.id+'-'+trip.eta_version}><summary>Revise ETA</summary>
          <form className="checkin" onSubmit={async e=>{
            e.preventDefault();
            const data=new FormData(e.currentTarget);
            const expectedAt=new Date(String(data.get('expectedAt')));
            const reason=String(data.get('reason')).trim();
            if(!reason){setMessage('Enter a reason for the ETA revision.');return;}
            if(expectedAt.getTime()<=Date.now() || expectedAt.getTime()===Date.parse(trip.expected_at)){
              setMessage('Choose a different ETA in the future.');return;
            }
            if(await save('/'+trip.id+'/eta',{version:trip.eta_version,expectedAt:expectedAt.toISOString(),reason}))
              setMessage('ETA updated.');
          }}>
            <label>Revised arrival (local time)<input type="datetime-local" name="expectedAt" required/></label>
            <label>Reason for revision<input name="reason" required maxLength={500}/></label>
            <button disabled={busy}>Save revised ETA</button>
          </form></details>}
        {trip.waypoints.length>0 && <section><h4>Route progress</h4>
          <p>{trip.reached_waypoint?'Reached waypoint '+trip.reached_waypoint+' of '+trip.waypoints.length:'Progress unconfirmed'}</p>
          {trip.reached_waypoint<trip.waypoints.length ? <p>Next: waypoint {trip.reached_waypoint+1} · {trip.waypoints[trip.reached_waypoint].latitude}°, {trip.waypoints[trip.reached_waypoint].longitude}°</p> : <p>Final waypoint reached.</p>}
          {session.canManageVoyage && !trip.arrived_at && draft?.tripId!==trip.id && trip.reached_waypoint<trip.waypoints.length &&
            <button disabled={busy} onClick={async()=>{
              const waypoint=trip.reached_waypoint+1;
              if(await save('/'+trip.id+'/route/progress',{version:trip.route_version,waypoint}))setMessage('Waypoint '+waypoint+' reached.');
            }}>Mark waypoint {trip.reached_waypoint+1} reached</button>}
        </section>}
        {session.canManageVoyage && !trip.arrived_at && (draft?.tripId===trip.id ?
          <section><RouteEditor points={draft.points} disabled={busy} change={points=>setDraft({...draft,points})}/>
            {trip.reached_waypoint>0 && <p>Saving this edited route resets waypoint progress.</p>}
            <button disabled={busy || draft.points.length===1} onClick={async()=>{
              if(await save('/'+trip.id+'/route',{version:draft.version,waypoints:draft.points})){
                setDraft(null);setMessage('Planned route saved.');
              }
            }}>Save route</button>
            <button className="secondary" disabled={busy} onClick={()=>setDraft(null)}>Cancel edits</button></section> :
          <button onClick={()=>setDraft({tripId:trip.id,version:trip.route_version,points:trip.waypoints})}>Edit planned route</button>)}
        <details><summary>Crew who served on this voyage ({aboard.length})</summary>
          {(session.canRegister || session.shipboard) && <ul>{aboard.map(m=><li key={m.id}>{m.full_name} · {m.department} · {m.duty}</li>)}</ul>}
        </details>
        {!trip.arrived_at && session.canManageVoyage && <button disabled={busy} onClick={async()=>{
          if(window.confirm('Record arrival now and close this voyage?') && await save('/'+trip.id+'/arrive',{}))
            setMessage('Arrival recorded.');
        }}>Record arrival now</button>}
      </article>}
      {!active && session.canManageVoyage && <details><summary>Start a voyage</summary>
        <DepartureCheck homePort={vessel.homeHarbor} crewCount={crew.filter(m=>!m.signed_off_at).length}
          lastArrival={trips[0]?.arrived_at ?? null} busy={busy} message={message} start={async fields=>{
            const voyageId=id.current;
            if(!await save('',{...fields,id:voyageId}))return false;
            select(voyageId);id.current=crypto.randomUUID();setMessage('Voyage started.');
            return true;
          }}/></details>}
    </>}</section>
    {trip?.arrived_at && (session.canManageVoyage || session.canRegister) && <PostVoyage key={trip.id} id={trip.id} session={session}/>}
    {trip && (session.canManageVoyage || session.canRegister) && <VoyageTimeline key={trip.id} path={path+'/'+trip.id+'/timeline'} revision={version}/>}
    {trip && !trip.arrived_at && (session.canManageVoyage || session.canRegister) &&
      <CheckinSchedule key={trip.id} path={path+'/'+trip.id+'/checkin-schedule'} session={session}/>}
    {trip && <CrewNotices key={trip.id} path={path+'/'+trip.id+'/notices'} active={!trip.arrived_at} session={session}/>}
    {trip && (session.canManageVoyage || session.canRegister) && <VoyageAssistance key={trip.id} initialRequest={trip.id===initialTrip ? initialRequest : undefined}
      path={path+'/'+trip.id+'/assistance'} active={!trip.arrived_at} session={session}/>}
    {trips && <VesselLog key={selectedId} vessel={vessel} session={session} voyageId={trip?.id} planned={trip?.waypoints}
      writable={trip ? !trip.arrived_at : !active} />}
  </>;
}
