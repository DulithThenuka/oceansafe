import {useEffect,useMemo,useRef,useState} from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {Clapperboard,Download,ScanSearch,Play,Pause,SkipForward,SkipBack,LocateFixed,Users,Utensils,Route,Clock,Navigation,AlertTriangle,ArrowUpRight} from 'lucide-react';
import {overviewCoast} from './OverviewCoast';
import {prepare,position,utc,fmt,type Entry,type Point,type Trip,type Data,type Journey} from './replayData';
import './replay.css';

const base='/api/v1/replays';
async function read<T,>(url:string,signal:AbortSignal):Promise<T>{
 const response=await fetch(url,{signal,cache:'no-store'});
 if(response.status===401)location.assign('/login');
 if(!response.ok)throw Error();
 return response.json();
}
export default function Replay({initial}:{initial?:string}){
 const [trips,list]=useState<Trip[]>(),[id,choose]=useState(''),[data,store]=useState<Data>(),[error,fail]=useState(false),[tick,retry]=useState(0);
 useEffect(()=>{
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),20000);
  let active=true;
  fail(false);store(undefined);
  (async()=>{
   try{
    if(!id){const rows=await read<Trip[]>(base,c.signal);if(active){list(rows);if(initial&&!rows.some(r=>r.id===initial))fail(true);else choose(initial??rows[0]?.id??'')}}
    else{const result=await read<Data>(base+'/'+id,c.signal);if(active)store(result)}
   }catch{if(active)fail(true)}finally{clearTimeout(timer)}
  })();
  return ()=>{active=false;c.abort();clearTimeout(timer)};
 },[id,tick]);
 const journey=useMemo(()=>data&&data.trip.id===id?prepare(data):undefined,[data,id]);
 return <div className="rp">
  <div className="rpHead"><div><small><Clapperboard/>OceanSafe　 /　 Black box</small><h1>Voyage replay</h1></div>
   {!!trips?.length&&<label>Completed voyage<select value={id} onChange={e=>choose(e.target.value)}>
    {!id&&<option value="" disabled>Select a completed voyage</option>}
    {trips.map(t=><option key={t.id} value={t.id}>{t.name} · {t.reg} · {t.origin} → {t.destination} · {utc(Date.parse(t.start_at))}</option>)}
   </select></label>}
  </div>
  {error?<p role="alert">Could not load this voyage. <button onClick={()=>{list(undefined);choose('');retry(tick+1)}}>Retry</button></p>:
    journey?<Player key={id} j={journey}/>:<p>{trips?.length===0?'No completed voyages for this account.':'Loading voyage records…'}</p>}
 </div>;
}
const safety=(e:Entry)=>!['fix','port','route'].includes(e.kind);
function Player({j}:{j:Journey}){
 const {start,end,entries,trip}=j;
 const [t,time]=useState(start),[play,run]=useState(false),[speed,rate]=useState(1),[inspect,mode]=useState(false);
 const [index,select]=useState(0),[only,filter]=useState(false),[exporting,status]=useState(''),[zoom,frame]=useState(0);
 const events=useRef<HTMLDivElement>(null);
 const duration=end-start;
 const state=position(j,t);
 const current=inspect?entries[index]:entries.filter(e=>e.t<=t).at(-1)!;
 const seen=current.t<=t;
 const active=entries.indexOf(current);
 const count=entries.filter(e=>safety(e)&&e.t<=t).length;
 const route=j.route(t);
 useEffect(()=>{
  if(!play)return;
  let last=performance.now();
  function pause(){if(document.hidden)run(false)}
  document.addEventListener('visibilitychange',pause);
  const timer=setInterval(()=>{
   const clock=performance.now(),delta=Math.min(250,clock-last);last=clock;
   time(x=>Math.min(end,x+duration*speed*delta/60000));
  },50);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',pause)};
 },[play,speed,duration,end]);
 useEffect(()=>{if(t>=end&&play)run(false)},[t,end,play]);
 useEffect(()=>{
  const el=events.current,button=el?.querySelector<HTMLElement>('[aria-current=true]');
  if(button&&el)el.scrollTop=button.offsetTop-el.clientHeight*.3;
 },[active,only]);
 function seek(x:number){run(false);time(x);select(Math.max(0,entries.filter(e=>e.t<=x).length-1))}
 function jump(e:Entry){run(false);time(e.t);select(entries.indexOf(e));mode(true)}
 function toggle(){if(!play){if(t>=end)time(start);mode(false)}run(!play)}
 function investigation(){run(false);select(active);mode(!inspect)}
 async function download(){
  run(false);status('Preparing…');
  try{await (await import('./replayReport')).investigation(j,inspect?current:undefined);status('')}catch{status('Retry export')}
 }
 return <>
  <div className="rpGrid">
   <div className="rpStage">
    <Chart j={j} t={t} selected={inspect?current:undefined} jump={jump} zoom={zoom}/>
    <div className="rpTop"><span><Navigation/>{trip.name}</span><button title="Fit voyage" aria-label="Fit voyage" onClick={()=>frame(zoom+1)}><LocateFixed/></button></div>
    <div className="rpLegend"><i/>Reported track<i/>Planned<i/>Offset</div>
    <div className="rpFix"><small>{state.label}</small><strong>{state.p?fmt(state.p):'Position unknown'}</strong></div>
    <div className="rpCredit">Natural Earth · Historical reconstruction only</div>
   </div>
   <div className="rpControls">
    <div className="rpLine"><b><Clock/>{utc(t)}</b><span>{duration?Math.round(100*(t-start)/duration):100}% elapsed</span></div>
    <div className="rpRail">
     <input aria-label="Voyage time" aria-valuetext={utc(t)} type="range" min={start} max={end} step="any" disabled={!duration} value={t} onChange={e=>seek(+e.target.value)}/>
     {entries.map((e,i)=><i key={i} data-case={safety(e)} style={{left:(e.t-start)/(duration||1)*100+'%'}}/>)}
    </div>
    <div className="rpLine">
     <div className="rpButtons">
      <button aria-label="Previous event" disabled={inspect?active===0:!entries.some(e=>e.t<t)} onClick={()=>jump(inspect?entries[active-1]:entries.filter(e=>e.t<t).at(-1)!)}><SkipBack/></button>
      <button className="rpPlay" aria-label={play?'Pause':'Play'} disabled={!duration} onClick={toggle}>{play?<Pause/>:<Play/>}</button>
      <button aria-label="Next event" disabled={active===entries.length-1} onClick={()=>jump(entries[active+1])}><SkipForward/></button>
     </div>
     <span>{60/speed} s per voyage</span>
     <div className="rpButtons">{[.5,1,2,4].map(n=><button key={n} aria-pressed={speed===n} onClick={()=>rate(n)}>{n}×</button>)}</div>
    </div>
   </div>
   <div className="rpFeed">
    <div className="rpLine"><h2>Event log</h2><button aria-pressed={only} onClick={()=>filter(!only)}>Safety only</button></div>
    <small>Full voyage · Select an event to inspect</small>
    <div className="rpScroll" ref={events}>
     {entries.map((e,i)=>only&&!safety(e)?null:<button key={i} aria-current={e===current} onClick={()=>jump(e)} data-case={safety(e)}><i/><span>{e.title}<small>{utc(e.t).slice(5)}</small></span><ArrowUpRight/></button>)}
     {only&&!entries.some(safety)&&<p>No recorded safety events.</p>}
    </div>
    {inspect&&<div className="rpSummary"><b>{current.title}</b><small>{utc(current.t)}</small><p>{current.note}</p></div>}
    <div className="rpTools"><button aria-pressed={inspect} onClick={investigation}><ScanSearch/>{inspect?'Exit inspection':'Investigate'}</button>
    <button disabled={exporting==='Preparing…'} onClick={download}><Download/>{exporting||'Report PDF'}</button></div>
   </div>
  </div>
  <div className="rpStats">
   <div><small><Users/>People aboard</small><b>{state.last?.people_on_board??'—'}</b></div>
   <div><small><Utensils/>Food portions</small><b>{state.last?.food_portions??trip.opening_food}</b></div>
   <div><small><Route/>Last fix offset</small><b>{state.last?.offset?'~'+state.last.offset.nm.toFixed(1)+' NM':'—'}</b></div>
   <div><small><AlertTriangle/>Safety events so far</small><b>{count}</b></div>
  </div>
  <div className="rpDetail" aria-live="polite">
   <small>{inspect?'Investigation':'Last event'} · {utc(current.t)}</small><h2>{current.title}</h2>
   <p>{current.note}</p>
   {inspect&&seen&&<><p>{current.kind!=='fix'&&state.last?'Last vessel report · '+fmt(state.last.p)+' · '+utc(state.last.t):''}</p>
    <p>Plan · {route.points.length} waypoints · Record {current.id}</p></>}
  </div>
  <p>Positions between check-ins are interpolated. Counts change only at recorded updates. Offsets estimate distance from the nearest planned leg at each report. Missing data cannot establish the actual path.</p>
 </>;
}
function Chart({j,t,selected,jump,zoom}:{j:Journey;t:number;selected?:Entry;jump:(e:Entry)=>void;zoom:number}){
 const ref=useRef<HTMLDivElement>(null),map=useRef<L.Map>(),moving=useRef<L.Marker>(),tail=useRef<L.Polyline>();
 const [failed,fail]=useState(false);
 const state=position(j,t),plan=j.route(t);
 const active=j.entries.filter(e=>e.t<=t);
 const markers=active.filter(e=>e.p&&safety(e));
 useEffect(()=>{
  const m=map.current=L.map(ref.current!,{attributionControl:false,zoomControl:false,minZoom:1,maxZoom:14,zoomSnap:.25,scrollWheelZoom:false}).setView([7,80],5);
  m.createPane('mcLand').style.zIndex='220';
  L.control.zoom({position:'bottomright'}).addTo(m);
  const remove=overviewCoast(m,()=>fail(true));
  moving.current=L.marker([0,0],{interactive:false,keyboard:false,zIndexOffset:500,icon:L.divIcon({className:'rpBoat',html:'<i></i>',iconSize:[34,34]})});
  tail.current=L.polyline([],{color:'#d4ff75',dashArray:'3 5',weight:3}).addTo(m);
  const resize=new ResizeObserver(()=>m.invalidateSize());resize.observe(ref.current!);
  return ()=>{resize.disconnect();remove();m.remove()};
 },[j]);
 useEffect(()=>{
  const pts=[...j.fixes.map(f=>f.p),...j.versions.flatMap(v=>v.points),...j.entries.flatMap(e=>e.p?[e.p]:[])];
  if(pts.length)map.current!.fitBounds(L.latLngBounds(pts),{padding:[55,72],maxZoom:9,animate:false});
 },[j,zoom]);
 useEffect(()=>{
  const m=map.current!,layer=L.layerGroup().addTo(m);
  function line(points:Point[],color:string,dashArray?:string){
   const parts:Point[][]=[[]];
   points.forEach((p,i)=>{if(i&&Math.abs(p[1]-points[i-1][1])>180)parts.push([]);parts.at(-1)!.push(p)});
   L.polyline(parts,{weight:dashArray?2:3,color,dashArray,interactive:false}).addTo(layer);
  }
  line(plan.points,'#ffca79','6 7');
  plan.points.forEach(p=>L.circleMarker(p,{color:'#ffc979',radius:3,weight:1,fillOpacity:1}).addTo(layer));
  const fixes=j.fixes.slice(0,state.index+1);
  line(fixes.map(f=>f.p),'#cbfc64');
  for(const f of fixes)L.circleMarker(f.p,{radius:4,weight:2,color:'#d6ff86',fillColor:'#0d392f',fillOpacity:1}).addTo(layer)
   .on('click',()=>jump(j.entries.find(e=>e.kind==='fix'&&e.id===f.id)!));
  if(state.last?.offset)line([state.last.p,state.last.offset.foot],'#86e6ff','3 4');
  if(selected&&selected.kind==='search'&&!selected.p&&state.last){
   const note=document.createElement('span');note.textContent='Last vessel fix';
   L.marker(state.last.p,{interactive:false,keyboard:false,icon:L.divIcon({className:'rpKnown',html:note,iconSize:[50,50]})}).addTo(layer);
  }
  const byRecord=new Map(markers.map(e=>[e.id,e]));
  for(const e of byRecord.values()){
   const chosen=selected?.id===e.id;
   L.marker(e.p!,{title:e.title,icon:L.divIcon({className:'rpHaz'+(chosen?' highlighted':''),html:'!',iconSize:[26,26]})}).addTo(layer).on('click',()=>jump(e));
  }
  return ()=>{layer.remove()};
 },[j,state.index,markers.length,plan,selected]);
 useEffect(()=>{
  const m=map.current!,pin=moving.current!,p=state.p;
  if(!p){pin.remove();tail.current!.setLatLngs([]);return}
  pin.setLatLng(p);if(!m.hasLayer(pin))pin.addTo(m);
  const last=state.last!,to=j.fixes[state.index+1]?.p??p,from=j.fixes[state.index+1]?last.p:j.fixes[state.index-1]?.p??p;
  const dx=((to[1]-from[1]+540)%360-180)*Math.cos(p[0]*Math.PI/180);
  const el=pin.getElement()?.firstElementChild as HTMLElement|undefined;
  if(el)el.style.transform='rotate('+Math.atan2(dx,to[0]-from[0])+'rad)';
  tail.current!.setLatLngs(Math.abs(p[1]-last.p[1])>180?[]:[last.p,p]);
 },[j,t]);
 useEffect(()=>{if(selected&&(selected.p||state.last))map.current?.panInside(selected.p??state.last!.p,{padding:[70,80],animate:false})},[selected]);
 return <><div className="rpMap" ref={ref} aria-label="Voyage map"/>{failed&&<p className="rpFail">Coastline unavailable</p>}</>;
}
