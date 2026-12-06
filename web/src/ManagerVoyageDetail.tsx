import {useEffect,useMemo,useRef,useState} from 'react';

import {PostVoyage} from './PostVoyage';
import {VoyageTrack,type TrackFix,type VoyageWarning} from './VoyageTrack';

import type {Waypoint} from './RouteEditor';

type Detail={
  proposals:{id:string;status:string;reason:string;submitted_by:string;review_note:string|null;reviewed_by:string|null;delta_minutes:number;original_eta:string;proposed_eta:string}[];
  waypoints:Waypoint[];
  track:TrackFix[];warnings:VoyageWarning[];
  voyage:{vessel_name:string;origin:string;destination:string;expected_at:string;arrived_at:string|null;
    due_at:string|null;observed_at:string|null;latitude:number|null;longitude:number|null};
  requests:{id:string;requested_at:string;requested_by:string;received_at:string|null;recorded_by:string|null}[];
};
const local=(s:string)=>new Date(s).toLocaleString();

function waitTime(start:string,end:string) {
  const seconds=Math.max(0,Math.floor((Date.parse(end)-Date.parse(start))/1000));
  return seconds<60 ? seconds+' s' : Math.floor(seconds/60)+' min '+seconds%60+' s';
}

export function ManagerVoyageDetail({id,completed,initialPending,back}:{id:string;completed:boolean;initialPending:boolean;back:()=>void}) {
  const [showWarnings,setShowWarnings]=useState(false);
  const [pendingOnly,setPendingOnly]=useState(initialPending);
  const logHeading=useRef<HTMLHeadingElement>(null);
  const [mapRequest,setMapRequest]=useState<{id:string}>();
  const [data,setData]=useState<Detail|null>(null);
  const [error,setError]=useState('');
  const [version,refresh]=useState(0);
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    async function load(){
      try{
        const response=await fetch('/api/v1/manager/voyages/'+id,{signal:controller.signal,cache:'no-store'});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw new Error('Could not load voyage details (HTTP '+response.status+').');
        const detail:Detail=await response.json();
        if(active){setData(detail);setError('');}
      }catch(e){if(active)setError(controller.signal.aborted?'Voyage refresh timed out. Try again.':
        e instanceof Error?e.message:'Could not load voyage details.');}
      finally{clearTimeout(timeout);}
    }
    void load();
    const timer=setTimeout(()=>refresh(v=>v+1),30000);
    return ()=>{active=false;controller.abort();clearTimeout(timeout);clearTimeout(timer);};
  },[id,version]);
  const loaded=data!==null;
  useEffect(()=>{
    if(loaded && initialPending){
      logHeading.current?.focus({preventScroll:true});
      logHeading.current?.scrollIntoView({block:'start'});
    }
  },[loaded,initialPending]);
  const track=data?.track;
  const rows=useMemo(()=>track?.map(entry=>({entry})) ?? [],[track]);
  const visibleWarnings=data?.warnings.filter(w=>!pendingOnly || !w.acknowledged_at) ?? [];
  const v=data?.voyage;
  return <section className="panel"><button className="secondary" onClick={back}>{completed?'Back to completed voyages':'Back to active voyages'}</button>
    <div className="heading"><h2>{v?v.vessel_name:'Voyage details'}</h2>
      <button className="secondary" onClick={()=>refresh(n=>n+1)}>Refresh voyage</button></div>
    {error && <p role="alert">{error}</p>}{!data && !error && <p>Loading voyage…</p>}
    {v && data && <><h3>{v.origin} → {v.destination}</h3>
      <p>Latest ETA · {local(v.expected_at)}{v.arrived_at && ' · Arrived '+local(v.arrived_at)}</p>
      <p>Last position · {v.observed_at?v.latitude+'°, '+v.longitude+'° · '+local(v.observed_at):'Awaiting first check-in'}</p>
      <p>Next check-in · {v.arrived_at?'Voyage ended':v.due_at?local(v.due_at):'Scheduling off'}</p>
      {!!data.proposals.length && <section><h3>Route decisions</h3>{data.proposals.map(p=><article key={p.id}>
        <strong>{p.status}</strong><p>{p.submitted_by} · {p.reason}</p>
        <p>ETA {local(p.original_eta)} → {local(p.proposed_eta)} ({p.delta_minutes>0?'+':''}{p.delta_minutes} min)</p>
        {p.review_note && <p>{p.reviewed_by} · {p.review_note}</p>}</article>)}</section>}
      {v.arrived_at && <PostVoyage key={id} id={id}/>}
      <h3>Track map</h3>
      <label><input type="checkbox" checked={showWarnings} onChange={e=>{setShowWarnings(e.target.checked);setMapRequest(undefined);}}/> Show warnings ({data.warnings.length})</label>
      {data.track.length>0 ? <p>Reported track · {data.track.length} {data.track.length===1?'position':'positions'}</p> : <p>No positions reported for this voyage.</p>}
      {data.waypoints.length>0 && <p>Planned route · {data.waypoints.length} waypoints (purple line)</p>}
      {(data.waypoints.length>0 || data.track.length>0 || (showWarnings && data.warnings.length>0)) &&
        <VoyageTrack planned={data.waypoints} rows={rows} mapRequest={mapRequest} warnings={showWarnings?data.warnings:undefined}/>}
      <section aria-labelledby="voyageWarningLog"><div className="heading"><h3 id="voyageWarningLog" ref={logHeading} tabIndex={-1}>Voyage warning log</h3>
        <label>Show<select value={pendingOnly?'pending':'all'} onChange={e=>setPendingOnly(e.target.value==='pending')}>
          <option value="all">All warnings</option><option value="pending">Awaiting acknowledgment</option>
        </select></label></div>
        {visibleWarnings.length===0 ? <p>{data.warnings.length?'All voyage warnings have been acknowledged.':'No warnings issued to this vessel during this voyage.'}</p> :
          <div className="scroll"><table aria-label="Voyage warning log"><thead><tr>
            {['Hazard','Issued','Acknowledgment','Map'].map(h=><th key={h} scope="col">{h}</th>)}
          </tr></thead><tbody>{visibleWarnings.map(w=><tr key={w.id}>
            <th scope="row">{w.details}{w.route_start!=null && <p>{w.distance_nm.toFixed(2)} NM from planned route between waypoints {w.route_start} and {w.route_end} at issue</p>}</th><td>{local(w.issued_at)}</td>
            <td>{w.acknowledged_at?'Acknowledged · '+local(w.acknowledged_at):'Awaiting acknowledgment'}</td>
            <td><button className="secondary" onClick={()=>{setShowWarnings(true);setMapRequest({id:w.id});}}>Show on map</button></td>
          </tr>)}</tbody></table></div>}
      </section>
      <h3>Recent position requests</h3>
      {!data.requests.length && <p>No position updates requested on this voyage.</p>}
      {data.requests.map(r=><article className="logRecord" key={r.id}>
        <strong>Position update requested</strong><p>{local(r.requested_at)} · {r.requested_by}</p>
        {r.received_at?<p>Responded by {r.recorded_by} · {local(r.received_at)} · Shore waited {waitTime(r.requested_at,r.received_at)}</p>:
          <p>{v.arrived_at?'Voyage ended before a response.':'Awaiting response'}</p>}
      </article>)}</>}
  </section>;
}
