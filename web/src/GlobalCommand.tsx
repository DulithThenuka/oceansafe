import {useReduced} from './motion';
import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,Box,Clapperboard,Earth,Focus,Maximize,Minimize,Minus,Orbit,Pause,Play,Plus,RadioTower,RefreshCw,Route,Search,Ship,SunMoon,Tornado} from 'lucide-react';
import {earthScene} from './earthScene';
import {events,parseFleet,coords,stamp,type Vessel,type EventPin,type Point} from './globeData';
import './globalCommand.css';

type Replay={id:string;vessel_id:string;end_at:string};
const none:EventPin[]=[];
async function get(path:string,signal:AbortSignal){
 const r=await fetch('/api/v1/'+path,{signal,cache:'no-store'});
 if(r.status===401)location.assign('/login');
 if(!r.ok)throw Error();return r.json();
}
export default function GlobalCommand(){
 const root=useRef<HTMLDivElement>(null),space=useRef<HTMLDivElement>(null),engine=useRef<ReturnType<typeof earthScene>>();
 const [fleet,set]=useState<Vessel[]>([]),[history,save]=useState<Replay[]>(),[id,choose]=useState('');
 const [busy,load]=useState(true),[error,fail]=useState(false),[tick,refresh]=useState(0),[broken,unavailable]=useState(false);
 const [spin,rotate]=useState(false),[studio,light]=useState(true),[tracks,lines]=useState(true),[full,present]=useState(false);
 const quiet=useReduced();
 const [motion,animate]=useState(!quiet);
 useEffect(()=>{if(quiet){animate(false);rotate(false)}},[quiet]);
 const [layer,toggle]=useState(false),[eventId,inspect]=useState(''),[external,receive]=useState<{pins:EventPin[];errors:string[]}>(),[q,search]=useState('');
 const pins=layer&&external?external.pins:none;
 const event=pins.find(e=>e.id===eventId);
 const v=fleet.find(b=>b.id===id)??fleet.find(b=>b.fix)??fleet[0];
 const replay=history?.find(r=>r.vessel_id===v?.id);
 useEffect(()=>{
  const c=new AbortController(),limit=setTimeout(()=>c.abort(),20000);
  let active=true;load(true);fail(false);
  get('mission',c.signal).then(rows=>{if(active)set(parseFleet(rows))}).catch(()=>{if(active){set([]);fail(true)}}).finally(()=>{if(active)load(false)});
  get('replays',c.signal).then(rows=>{if(active)save(rows)}).catch(()=>{if(active)save(undefined)});
  return ()=>{active=false;c.abort();clearTimeout(limit)};
 },[tick]);
 useEffect(()=>{
  if(!layer)return;
  let active=true;const c=new AbortController(),timer=setTimeout(()=>c.abort(),18000);
  receive(undefined);
  events(c.signal).then(result=>{if(active)receive(result)}).finally(()=>clearTimeout(timer));
  return ()=>{active=false;clearTimeout(timer);c.abort()};
 },[layer,tick]);
 useEffect(()=>{
  const host=space.current!;
  try{engine.current=earthScene(host,()=>unavailable(true),()=>rotate(false))}
  catch{unavailable(true)}
  const fs=()=>present(document.fullscreenElement===root.current);
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')present(false)};
  document.addEventListener('fullscreenchange',fs);window.addEventListener('keydown',key);
  return ()=>{window.removeEventListener('keydown',key);document.removeEventListener('fullscreenchange',fs);engine.current?.dispose()};
 },[]);
 useEffect(()=>{engine.current?.update(fleet,pins,tracks)},[fleet,pins,tracks]);
 useEffect(()=>{engine.current?.settings(spin,studio,motion)},[spin,studio,motion,quiet]);
 function fly(p?:Point){rotate(false);engine.current?.fly(p)}
 function vessel(b:Vessel){inspect('');choose(b.id);if(b.fix)fly(b.fix)}
 function incident(e:EventPin){inspect(e.id);fly(e.point)}
 async function screen(){
  if(full){if(document.fullscreenElement)await document.exitFullscreen();present(false);return}
  present(true);try{await root.current!.requestFullscreen()}catch{/* Fixed viewport mode remains available. */}
 }
 const visible=fleet.filter(b=>(b.name+' '+b.reg).toLowerCase().includes(q.trim().toLowerCase()));
 return <div className={'gc'+(full?' gcFull':'')} ref={root}>
  <div className="gcStage">
   <div className="gcSpace" ref={space} aria-label="Interactive Earth">
    {!broken&&fleet.map(b=>b.fix&&<button hidden key={b.id} className="gcPin" data-pin={b.id} aria-pressed={!event&&v===b} aria-label={'Locate '+b.name+' '+b.reg} onClick={()=>vessel(b)}>
     <i/><span>{b.name}</span></button>)}
    {!broken&&pins.map(e=><button hidden key={e.id} data-pin={e.id} className="gcPin gcDisaster" aria-label={'Show '+e.title} aria-pressed={event===e} onClick={()=>incident(e)}><i/><span>{e.title}</span></button>)}
   </div>
   <div className="gcTitle"><small><Orbit/>OceanSafe　 /　 Earth view</small><h1>Global command</h1>
    <p>{busy?'Reading fleet…':error?'Fleet unavailable':fleet.filter(b=>b.fix).length+' of '+fleet.length+' vessels positioned'}　·　{studio?'Studio lighting':'Approx. UTC sunlight'}</p></div>
   <div className="gcScreen"><button aria-label={full?'Exit presentation':'Full screen'} title="Presentation mode" onClick={screen}>{full?<Minimize/>:<Maximize/>}</button></div>
   {broken?<div className="gcFallback">3D Earth unavailable. Enable WebGL 2 or use <a href="#mission">Mission control</a>.</div>:<>
   <div className="gcZoom"><button title="Zoom in" aria-label="Zoom in" onClick={()=>engine.current?.zoom(.65)}><Plus/></button>
    <button title="Zoom out" aria-label="Zoom out" onClick={()=>engine.current?.zoom(1.6)}><Minus/></button>
    <button title="Reset Earth" aria-label="Reset Earth" onClick={()=>fly()}><Earth/></button></div>
   <div className="gcDock">
    <button aria-label="Rotate Earth" title="Rotate Earth" aria-pressed={spin} onClick={()=>rotate(!spin)}><Orbit/><span>Rotate</span></button>
    <button aria-label="Voyage routes" title="Voyage routes" aria-pressed={tracks} onClick={()=>lines(!tracks)}><Route/><span>Routes</span></button>
    <button aria-label="Route animation" title="Route animation" aria-pressed={motion} onClick={()=>animate(!motion)}>{motion?<Pause/>:<Play/>}</button>
    <button aria-label="UTC sunlight" title="UTC sunlight" aria-pressed={!studio} onClick={()=>light(!studio)}><SunMoon/><span>Day / night</span></button>
    <button aria-label="Storms and earthquakes" title="Load NASA EONET and USGS" aria-pressed={layer} onClick={()=>{toggle(!layer);inspect('')}}><Tornado/><span>Events</span></button>
   </div>
   <div className="gcKey">{tracks&&<><i/>Reported <i/>Planned</>}{layer&&<><i style={{borderColor:"#ff826a"}}/>Natural events</>}</div></>}
   <small className="gcCredit">NASA Earth Observatory · Static imagery · Illustrative routes</small>
  </div>
  <div className="gcSide">
   <section className="gcCard">
    <div className="gcLine"><small><RadioTower/>{event?event.source:v?.reg||'Fleet'}</small>
     <button aria-label="Refresh data" title="Refresh data" disabled={busy} onClick={()=>refresh(tick+1)}><RefreshCw/></button></div>
    {event?<><h2>{event.title}</h2><p>{coords(event.point)}</p><p>{stamp(event.time)}</p>
     <button onClick={()=>{inspect('');fly(v?.fix)}}>Return to vessel</button></>:v?<>
     <h2>{v.name}</h2><p>{v.destination?v.origin+' → '+v.destination:'No active voyage'}</p>
     <div className="gcFix"><div><strong>{v.fix?coords(v.fix):'No reported position'}</strong><p>{v.fix?'Last fix · '+stamp(v.observed_at):'Awaiting a check-in'}</p></div>
      {v.fix&&!broken&&<button aria-label="Focus vessel" title="Focus vessel" onClick={()=>fly(v.fix)}><Focus/></button>}</div>
     <div className="gcLine"><span>{v.path.length} fixes</span><span>{v.plan.length} waypoints</span></div>
     <a className="gcPrimary" href={'#vessel-3d/'+v.id}><Box/>Digital twin<ArrowUpRight/></a>
     {replay?<a href={'#replay/'+replay.id} title={'Arrived '+stamp(replay.end_at)}><Clapperboard/>Black Box · Latest replay<ArrowUpRight/></a>:<p>{history?'No completed voyage':busy?'Checking archive…':'Replay archive unavailable'}</p>}
    </>:<p>{error?'Could not load the fleet. Retry with Refresh data.':busy?'Loading fleet…':'No registered vessels.'}</p>}
   </section>
   <section className="gcRoster">
    <div className="gcLine"><h2>{layer?'Natural events':'Fleet'}</h2><span>{layer?pins.length:visible.length}</span></div>
    {layer?<><p>Open storms · NASA EONET<br/>M4.5+ earthquakes · USGS, past day</p>
      {!external?<p>Loading events…</p>:<>{!!external.errors.length&&<p role="alert">Unavailable · {external.errors.join(', ')}</p>}
       {!pins.length&&!external.errors.length&&<p>No matching events returned.</p>}</>}
      <div className="gcScroll">{pins.map(e=><button key={e.id} aria-pressed={event===e} onClick={()=>incident(e)}><Tornado/><span>{e.title}<small>{stamp(e.time)}</small></span></button>)}</div>
      <button onClick={()=>{toggle(false);inspect('')}}>Show fleet</button></>:<>
      <label><Search/><input aria-label="Find vessel" type="search" placeholder="Name or registration" value={q} onChange={e=>search(e.target.value)}/></label>
      <div className="gcScroll">{visible.map(b=><button key={b.id} aria-pressed={v===b} onClick={()=>vessel(b)}><Ship/><span>{b.name}<small>{b.reg} · {b.fix?'Position reported':'No fix'}</small></span></button>)}
       {!visible.length&&!busy&&<p>No matches.</p>}</div></>}
   </section>
  </div>
 </div>;
}
