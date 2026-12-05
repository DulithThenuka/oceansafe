import {useEffect,useRef,useState} from 'react';
import * as L from 'leaflet';
import {routeLine,type Waypoint} from './RouteEditor';
import {sessionPost} from './sessionPost';
import type {Session} from './main';

type Proposal=Waypoint & {revision:number;meet_at:string;proposed_by:string;proposed_at:string;status:string};
type Reply={revision:number;vessel_id:string;vessel_name:string;decision:string;note:string;replied_by:string;replied_at:string};
type Data={dispatch:{state:string;support_id:string;own_id:string|null};history:Proposal[];replies:Reply[];
  vessels:{id:string;vessel_name:string}[];routes:(Waypoint & {vessel_id:string})[];
  fixes:(Waypoint & {vessel_id:string;observed_at:string})[]};
type Props={id:string;session:Session;state:string|null;status:string|null};
type Post=(path:string,body:unknown)=>Promise<void>;
const local=(s:string)=>new Date(s).toLocaleString();

export function Rendezvous({id,session,state,status}:Props){
  const [open,setOpen]=useState(false);
  return <section><button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>
    {open?'Hide rendezvous':'Rendezvous'} · {state==='Declined'?'Assignment declined':status??'No proposal'}</button>
    {open && <MeetingDetail id={id} session={session}/>}</section>;
}

function MeetingDetail({id,session}:Pick<Props,'id'|'session'>){
  const url='/api/v1/rendezvous/'+id;
  const [data,setData]=useState<Data|null>(null);
  const [refresh,reload]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    async function load(){
      try{
        const response=await fetch(url,{signal:controller.signal,cache:'no-store'});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw Error('Could not load this rendezvous.');
        const result:Data=await response.json();if(live){setData(result);setError('');}
      }catch(e){if(live)setError(controller.signal.aborted?'Rendezvous refresh timed out.':e instanceof Error?e.message:'Could not refresh.');}
      finally{clearTimeout(timeout);}
    }
    void load();const timer=setTimeout(()=>reload(n=>n+1),30000);
    return ()=>{live=false;controller.abort();clearTimeout(timeout);clearTimeout(timer);};
  },[url,refresh]);
  async function post(path:string,body:unknown){
    setBusy(true);setMessage('');
    try{
      const res=await sessionPost(url+'/'+path,session,body,AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return;}
      if(!res.ok)throw Error(res.status===409?'The proposal or delivery changed. Review the latest revision.':'Could not save. Check the meeting time and fields.');
      setMessage('Rendezvous updated.');window.dispatchEvent(new Event('rendezvous-updated'));
    }catch(e){setMessage(e instanceof Error?e.message:'Could not save.');}
    finally{setBusy(false);reload(n=>n+1);}
  }
  const latest=data?.history[0];
  const active=data && ['Assigned','Underway'].includes(data.dispatch.state);
  return <div className="panel"><div className="heading"><h4>Meeting point and time</h4>
    <button type="button" className="secondary" disabled={busy} onClick={()=>reload(n=>n+1)}>Refresh meeting</button></div>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    {!data && !error && <p>Loading meeting…</p>}
    {data && <>{latest?<><strong>Revision {latest.revision} · {latest.status}</strong>
      <p>{local(latest.meet_at)} · {latest.latitude}°, {latest.longitude}°</p>
      {data.vessels.map(v=>{const reply=data.replies.find(r=>r.revision===latest.revision && r.vessel_id===v.id);
        return <p key={v.id}>{v.vessel_name} · {reply?.decision??'Awaiting response'}{reply?.note && ' · '+reply.note}</p>;})}</>:<p>No meeting proposed yet.</p>}
      {session.canRegister && <OfficerMap key={latest?.revision??0} data={data} editable={!!active} busy={busy} post={post}/>}
      {session.canManageVoyage && active && latest && !data.replies.some(r=>r.revision===latest.revision && r.vessel_id===data.dispatch.own_id) &&
        (Date.parse(latest.meet_at)>Date.now()?<CaptainReply key={latest.revision} revision={latest.revision} post={post} busy={busy}/>:
        <p>The proposed time has passed. Shore can propose a new meeting.</p>)}
      {!!data.history.length && <details><summary>Proposal and response history</summary>{data.history.map(p=><article key={p.revision}>
        <strong>Revision {p.revision} · {p.status}</strong><p>{local(p.meet_at)} · {p.latitude}°, {p.longitude}°</p>
        <p>Proposed by {p.proposed_by} · {local(p.proposed_at)}</p>
        {data.replies.filter(r=>r.revision===p.revision).map(r=><p key={r.vessel_id}>{r.vessel_name} · {r.decision} · {r.replied_by} · {local(r.replied_at)} {r.note}</p>)}
      </article>)}</details>}
    </>}
  </div>;
}

function CaptainReply({revision,post,busy}:{revision:number;post:Post;busy:boolean}){
  const [note,setNote]=useState('');
  return <fieldset disabled={busy}><legend>Respond to revision {revision}</legend>
    <label>Note or requested change<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <button type="button" onClick={()=>void post('reply',{revision,decision:'Accepted',note})}>Accept meeting</button>
    <button type="button" className="secondary" disabled={!note.trim()} onClick={()=>void post('reply',{revision,decision:'Change requested',note})}>Request change</button>
  </fieldset>;
}

function OfficerMap({data,editable,busy,post}:{data:Data;editable:boolean;busy:boolean;post:Post}){
  const latest=data.history[0];
  const [lat,setLat]=useState(latest?.latitude.toString()??'');
  const [lon,setLon]=useState(latest?.longitude.toString()??'');
  const initial=latest?new Date(latest.meet_at):null;
  const [time,setTime]=useState(initial?new Date(initial.getTime()-initial.getTimezoneOffset()*60000).toISOString().slice(0,16):'');
  const [error,setError]=useState('');
  const canvas=useRef<HTMLDivElement>(null), map=useRef<L.Map|null>(null), fitted=useRef(false);
  useEffect(()=>{
    if(!canvas.current)return;
    const view=L.map(canvas.current).setView([7,80.5],6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(view);
    const observer=new ResizeObserver(()=>view.invalidateSize());observer.observe(canvas.current);
    map.current=view;return ()=>{observer.disconnect();view.remove();map.current=null;fitted.current=false;};
  },[]);
  useEffect(()=>{
    const view=map.current;if(!view)return;
    const layer=L.layerGroup().addTo(view),bounds=L.latLngBounds([]);
    const reference=latest?.longitude??data.fixes[0]?.longitude??data.routes[0]?.longitude??0;
    const wrap=(lng:number)=>lng+360*Math.round((reference-lng)/360);
    for(const v of data.vessels){
      const color=v.id===data.dispatch.support_id?'#723d91':'#087773';
      const line=routeLine(data.routes.filter(p=>p.vessel_id===v.id));
      const shift=line.length?wrap(line[0][1])-line[0][1]:0;
      const path:L.LatLngTuple[]=line.map(([y,x])=>[y,x+shift]);
      if(path.length){L.polyline(path,{color}).addTo(layer);path.forEach(p=>bounds.extend(p));}
      const fix=data.fixes.find(p=>p.vessel_id===v.id);
      if(fix){const p:L.LatLngTuple=[fix.latitude,wrap(fix.longitude)];bounds.extend(p);
        const label=document.createElement('span');label.textContent=v.vessel_name+' · '+local(fix.observed_at);
        L.circleMarker(p,{color,fillOpacity:1,radius:6}).bindTooltip(label).addTo(layer);}
    }
    if(latest)bounds.extend([latest.latitude,wrap(latest.longitude)]);
    if(bounds.isValid()&&!fitted.current){view.fitBounds(bounds,{padding:[25,25],maxZoom:10});fitted.current=true;}
    return ()=>{layer.remove();};
  },[data,latest]);
  useEffect(()=>{
    const view=map.current;if(!view)return;
    function click(e:L.LeafletMouseEvent){if(editable && !busy){const p=e.latlng.wrap();setLat(Math.max(-90,Math.min(90,p.lat)).toFixed(6));setLon(p.lng.toFixed(6));}}
    view.on('click',click);
    const y=Number(lat),x=Number(lon),center=view.getCenter().lng;
    const marker=lat && lon && Number.isFinite(x+y) && Math.abs(y)<=90 && Math.abs(x)<=180?
      L.circleMarker([y,x+360*Math.round((center-x)/360)],{radius:9,color:'#b54213'}).bindTooltip('Meeting point').addTo(view):null;
    return ()=>{view.off('click',click);marker?.remove();};
  },[lat,lon,editable,busy]);
  return <section><div className="mapCanvas" ref={canvas} aria-label="Vessel routes, last check-ins and meeting point"/>
    {data.vessels.map(v=>{const fix=data.fixes.find(f=>f.vessel_id===v.id);
      return <p key={v.id}><strong>{v.vessel_name}</strong> · {v.id===data.dispatch.support_id?'Support (purple)':'Receiving (green)'} ·
        {' '}{data.routes.some(p=>p.vessel_id===v.id)?'Planned route shown':'No active planned route'} ·
        {' '}{fix?'Last check-in '+local(fix.observed_at)+' · '+fix.latitude+'°, '+fix.longitude+'°':'No check-in recorded'}</p>;})}
    {editable && <form onSubmit={e=>{e.preventDefault();if(!(Date.parse(time)>Date.now())){setError('Choose a future meeting time.');return;}
      setError('');void post('propose',{previous:latest?.revision??0,latitude:Number(lat),longitude:Number(lon),meetAt:new Date(time).toISOString()});}}>
      <fieldset disabled={busy}><legend>{latest?'Revise meeting':'Propose meeting'}</legend><p>Click the map or enter coordinates.</p>
        <label>Latitude<input type="number" required step="any" min="-90" max="90" value={lat} onChange={e=>setLat(e.target.value)}/></label>
        <label>Longitude<input type="number" required step="any" min="-180" max="180" value={lon} onChange={e=>setLon(e.target.value)}/></label>
        <label>Meeting time (local)<input type="datetime-local" required value={time} onChange={e=>setTime(e.target.value)}/></label>
        {error && <p role="alert">{error}</p>}<button>{latest?'Send revised proposal':'Send meeting proposal'}</button>
      </fieldset></form>}
  </section>;
}
