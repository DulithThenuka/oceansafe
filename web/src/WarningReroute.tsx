import {useEffect,useState} from 'react';
import type {Session} from './main';
import {RouteEditor,type Waypoint} from './RouteEditor';
import {VoyageTrack} from './VoyageTrack';
import {compareRoutes} from './routeDelay';
import {sessionPost} from './sessionPost';

type Proposal={id:string;status:string;reason:string;original_points:string;proposed_points:string;proposed_eta:string;
  delta_minutes:number;review_note:string|null;eta_version:number;route_version:number};
type Detail={trip:{issued_version:number;route_end:number;points:string;expected_at:string;reached_waypoint:number;route_version:number;eta_version:number;
  arrived_at:string|null;closed_at:string|null};history:Proposal[];hazards:{id:string;details:string;miles:number}[]};
function localInput(value:string){
  const d=new Date(value);
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,19);
}

export function WarningReroute({delivery,session,hazard}:{delivery:string;session:Session;hazard:Waypoint}){
  const [open,setOpen]=useState(false);
  return <section><button className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>
    {open?'Hide route decision':session.canManageVoyage?'Respond to route warning':'Review route decision'}</button>
    {open && <RouteDecision hazard={hazard} delivery={delivery} session={session}/>}</section>;
}

function RouteDecision({delivery,session,hazard}:{delivery:string;session:Session;hazard:Waypoint}){
  const url='/api/v1/hazards/'+delivery+'/reroute';
  const [data,setData]=useState<Detail|null>(null);
  const [version,refresh]=useState(0);
  const [points,setPoints]=useState<Waypoint[]>([]);
  const [eta,setEta]=useState('');
  const [speed,setSpeed]=useState('12');
  const [reason,setReason]=useState('');
  const [mode,setMode]=useState<'keep'|'change'>('change');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [loadError,setLoadError]=useState('');
  useEffect(()=>{
    const abort=new AbortController();let active=true;
    setData(null);setLoadError('');
    const timer=setTimeout(()=>abort.abort(),15000);
    async function load(){
      try{
        const response=await fetch(url,{signal:abort.signal,cache:'no-store'});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw Error('Could not load the route decision.');
        const d:Detail=await response.json();
        if(active){setPoints(JSON.parse(d.trip.points));setEta(localInput(d.trip.expected_at));setData(d);}
      }catch(e){if(active)setLoadError(abort.signal.aborted?'Request timed out.':String(e));}
      finally{clearTimeout(timer);}
    }
    void load();return ()=>{active=false;abort.abort();clearTimeout(timer);};
  },[url,version]);
  async function submit(path:string,body:unknown){
    setBusy(true);setMessage('');
    try{
      const res=await sessionPost(url+path,session,body,AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return;}
      if(res.status===409){setMessage('The voyage or decision changed. Review the latest route, progress and ETA.');refresh(v=>v+1);return;}
      if(!res.ok)throw Error('Could not save the decision. Check the waypoints, ETA and note.');
      setReason('');setMessage('Route decision saved.');refresh(v=>v+1);
    }catch(e){setMessage(e instanceof Error?e.message:'Could not save the decision.');}
    finally{setBusy(false);}
  }
  const latest=data?.history[0];
  const pending=latest?.status==='Pending'?latest:null;
  const active=data && !data.trip.closed_at && !data.trip.arrived_at;
  const stale=pending && data && (pending.route_version!==data.trip.route_version || pending.eta_version!==data.trip.eta_version ||
    new Date(pending.proposed_eta).getTime()<=Date.now() || !active);
  const canPropose=active && session.canManageVoyage && (!latest || latest.status==='Changes requested');
  const original:Waypoint[]=data?JSON.parse(data.trip.points):[];
  const comparison=data && compareRoutes(original,points,data.trip.reached_waypoint,Number(speed));
  const estimate=data && comparison?Date.parse(data.trip.expected_at)+comparison.minutes*60000:NaN;
  const usable=Number.isFinite(new Date(estimate).getTime()) && estimate>Date.now() && new Date(estimate).getFullYear()<10000;
  return <section><h4>Route decision</h4>
    {message && <p role="status">{message}</p>}{loadError && <p role="alert">{loadError} <button onClick={()=>refresh(v=>v+1)}>Retry</button></p>}
    {!data && !loadError && <p>Loading route…</p>}
    {data && <>{data.history.map(p=><article key={p.id}><strong>{p.status}</strong>
      <p>Captain’s reason · {p.reason}</p><p>ETA · {new Date(p.proposed_eta).toLocaleString()} ({p.delta_minutes>0?'+':''}{p.delta_minutes} min)</p>
      {p.review_note && <p>Shore review · {p.review_note}</p>}</article>)}
      {!latest && !canPropose && <p>No route decision recorded.</p>}
      {canPropose && <form onSubmit={e=>{
        e.preventDefault();
        if(mode==='change' && (points.length<2 || JSON.stringify(points)===JSON.stringify(JSON.parse(data.trip.points)))){
          setMessage('Change the planned route and include at least two waypoints.');return;
        }
        if(mode==='change'){
          const original:Waypoint[]=JSON.parse(data.trip.points);
          if(points.length<=data.trip.reached_waypoint || original.slice(0,data.trip.reached_waypoint).some((p,i)=>
            p.latitude!==points[i]?.latitude || p.longitude!==points[i]?.longitude)){
            setMessage('Keep the confirmed waypoints unchanged and include a waypoint still ahead.');return;
          }
          if(!(Date.parse(eta)>Date.now())){setMessage('Choose a proposed ETA in the future.');return;}
        }
        void submit('',{keep:mode==='keep',routeVersion:data.trip.route_version,etaVersion:data.trip.eta_version,
          reason,points:mode==='keep'?[]:points,eta:mode==='keep'?null:new Date(eta).toISOString()});
      }}><label>Captain’s decision<select value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
        <option value="change">Propose route change</option><option value="keep">Keep current route</option></select></label>
        {mode==='change' && <><p>Last confirmed waypoint · {data.trip.reached_waypoint || 'None'}. Preserve confirmed waypoints.</p>
          <p>Current plan in purple · Proposed route in dashed teal · Reported hazard in orange.
            {data.trip.issued_version===data.trip.route_version?' The thick orange line marks the warned leg.':' The route has changed since the warning was issued.'}</p>
          <RouteEditor points={points} change={setPoints} disabled={busy} assessment={{original,hazard,reached:data.trip.reached_waypoint,leg:data.trip.issued_version===data.trip.route_version?data.trip.route_end-1:null}}/>
          <h4>Voyage delay assessment</h4>
          <label>Assumed sailing speed (knots)<input type="number" min="0.1" step="any" value={speed} onChange={e=>setSpeed(e.target.value)}/></label>
          {comparison && Number.isFinite(new Date(estimate).getTime())?<><p>Remaining planned distance · {comparison.current.toFixed(1)} NM<br/>
            Proposed distance · {comparison.proposed.toFixed(1)} NM</p>
            <p>Distance change · {(comparison.proposed-comparison.current).toFixed(1)} NM · {Math.abs(comparison.minutes)} min {comparison.minutes<0?'earlier':'later'} at {speed} knots</p>
            <p>Current ETA · {new Date(data.trip.expected_at).toLocaleString()}<br/>Estimated ETA · {new Date(estimate).toLocaleString()}</p>
            <button type="button" className="secondary" disabled={busy || !usable} onClick={()=>setEta(localInput(new Date(estimate).toISOString()))}>Use estimated ETA</button></>:
            <p>For a time comparison, enter a positive speed and keep the same remaining start and destination waypoints.</p>}
          <p>Distance follows the waypoint legs from the last confirmed waypoint, or the first waypoint when progress is unconfirmed.</p>
          <label>Proposed ETA (local time)<input type="datetime-local" step="1" required value={eta} onChange={e=>setEta(e.target.value)}/></label></>}
        <label>Reason<input required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <button disabled={busy || !reason.trim()}>{mode==='keep'?'Record decision':'Send proposal to shore'}</button></form>}
      {pending && <><p>Current route in purple · Proposed route in dashed green</p>
        <VoyageTrack rows={[]} planned={JSON.parse(data.trip.points)} proposed={JSON.parse(pending.proposed_points)}/>
        {stale && <p role="alert">The voyage, progress or ETA changed, or the proposal expired. A fresh review is required.</p>}
        {session.canRegister && <><h4>Reported hazards within 25 NM of the proposed remaining route</h4>
          {data.hazards.length?data.hazards.map(h=><p key={h.id}>{h.details} · {h.miles.toFixed(2)} NM</p>):<p>No matching open reports.</p>}
          <label>Review note<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
          <button disabled={busy || !reason.trim() || !!stale} onClick={()=>void submit('/'+pending.id+'/review',{accept:true,note:reason})}>Accept route and ETA</button>
          <button className="secondary" disabled={busy || !reason.trim()} onClick={()=>void submit('/'+pending.id+'/review',{accept:false,note:reason})}>Request changes</button></>}
      </>}
    </>}
  </section>;
}
