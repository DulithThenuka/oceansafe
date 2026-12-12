import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowUpRight,Boxes,ChevronRight,Globe2,LocateFixed,RadioTower,RefreshCw,Search,Siren,TriangleAlert,Ship,Route,Expand,Shrink} from 'lucide-react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {overviewCoast} from './OverviewCoast';
import * as T from 'three';
import {createShip} from './vesselModel';
import './mission.css';
import Environment from './Environment';
import {CloudSun} from 'lucide-react';

type Point=[number,number];
type Issue={title:string;link:string;urgent:boolean};
type Row={id:string;name:string;reg:string;kind:string;status:string;origin:string|null;destination:string|null;
 expected_at:string|null;due_at:string|null;observed_at:string|null;sampled:string;late:boolean;delayed:boolean;
 reached_waypoint:number;overdue:number;path:string|null;plan:string|null;rescues:string|null;warnings:string|null};
function read(row:Row,manager:boolean){
 const issues:Issue[]=[];
 const add=(title:string,link:string,urgent=false)=>issues.push({title,link,urgent});
 for(const x of JSON.parse(row.rescues||'[]'))add('Search & rescue · '+x.state,'#search/'+x.id,true);
 for(const x of JSON.parse(row.warnings||'[]')){
  if(x.incident)add('Open incident'+(x.ack?'':' · awaiting response'),'#incidents/'+x.id,true);
  else add('Warning unacknowledged',manager?'#fleet':'#hazards/'+x.id);
 }
 if(row.late)add('Check-in overdue',manager?'#fleet':'#overdue');
 if(row.delayed)add('Arrival overdue',manager?'#fleet':'#overdue');
 if(row.overdue)add('Overdue repairs · '+row.overdue,'#repairs');
 const path:Point[]=JSON.parse(row.path||'[]'),plan:Point[]=JSON.parse(row.plan||'[]');
 return {...row,path,plan,fix:path.at(-1),issues,urgent:issues.some(i=>i.urgent)};
}
type Boat=ReturnType<typeof read>;
const time=(s:string|null)=>s?new Date(s).toLocaleString('en-GB',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC':'—';
const color=(b:Boat)=>b.urgent?'#ff816d':b.issues.length?'#ffca75':'#86e8df';
function FleetMap({boats,current,pick,focus}:{boats:Boat[];current:Boat;pick:(id:string)=>void;focus:number}){
 const root=useRef<HTMLDivElement>(null),map=useRef<L.Map>(),first=useRef(true);
 const [failed,fail]=useState(false),[wide,expand]=useState(false),[tracks,toggle]=useState(true);
 function fit(){
  const m=map.current,pts=boats.flatMap(b=>b.fix?[b.fix]:[]);
  if(pts.length)m?.fitBounds(L.latLngBounds(pts),{padding:[66,88],maxZoom:8,animate:false});
  else m?.setView([15,0],1);
 }
 useEffect(()=>{
  const el=root.current!;
  const m=map.current=L.map(el,{attributionControl:false,maxZoom:12,minZoom:1,zoomSnap:.25,worldCopyJump:false,
    maxBounds:[[-88,-210],[88,210]],scrollWheelZoom:false,zoomControl:false}).setView([10,60],2);
  m.createPane('mcLand').style.zIndex='220';
  L.control.zoom({position:'bottomright'}).addTo(m);
  const remove=overviewCoast(m,()=>fail(true));
  const resize=new ResizeObserver(()=>m.invalidateSize());resize.observe(el);
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')expand(false)};
  window.addEventListener('keydown',escape);
  return ()=>{window.removeEventListener('keydown',escape);resize.disconnect();remove();m.remove();first.current=true};
 },[]);
 useEffect(()=>{
  const m=map.current!,group=L.layerGroup().addTo(m);
  if(first.current){fit();first.current=false}
  function line(pts:Point[],stroke:string,dashArray?:string){
   // Never draw a trans-Pacific segment the long way round the world.
   let part:Point[]=[];
   const flush=()=>{if(part.length>1)L.polyline(part,{color:stroke,weight:2,dashArray,interactive:false}).addTo(group)};
   for(const p of pts){if(part.length&&Math.abs(p[1]-part.at(-1)![1])>180){flush();part=[]}part.push(p)}
   flush();
  }
  if(tracks){
   line(current.plan,'#fdca79','5 8');
   for(const pt of current.plan)L.circleMarker(pt,{radius:3,color:'#ffcf81',fillColor:'#162e2a',fillOpacity:1,weight:1.5,interactive:false}).addTo(group);
   line(current.path,'#d4ff66');
  }
  for(const b of boats){
   if(!b.fix)continue;
   const selected=b.id===current.id;
   const pin=document.createElement('div');pin.className='msBeacon'+(selected?' chosen':'');
   pin.style.setProperty('--pin',selected?'#d4ff66':color(b));
   const label=document.createElement('span');label.textContent=boats.some(x=>x.name===b.name&&x.id!==b.id)?b.name+' · '+b.reg:b.name;pin.append(label);
   const marker=L.marker(b.fix,{title:b.name,alt:b.name,zIndexOffset:selected?1000:0,icon:L.divIcon({html:pin,className:'msPoint',iconSize:[30,30]})}).addTo(group);
   marker.on('click',()=>pick(b.id));marker.getElement()?.setAttribute('aria-label',b.name+' '+b.reg);
  }
  return ()=>{group.remove()};
 },[boats,current,tracks]);
 useEffect(()=>{if(focus&&current.fix)map.current?.panTo(current.fix,{animate:false})},[focus]);
 return <section className={'msMap'+(wide?' msWide':'')}>
  <div ref={root} className="msSea" aria-label="Map of last reported vessel positions"/>
  <div className="msTools"><button onClick={fit}><LocateFixed/>Fleet</button>
   <button aria-label="World view" title="World view" onClick={()=>map.current?.setView([15,0],Math.max(1,Math.log2(root.current!.clientWidth/256)-.1))}><Globe2/></button>
   <button aria-pressed={tracks} aria-label="Show voyage tracks" title="Voyage tracks" onClick={()=>toggle(!tracks)}><Route/></button>
   <button aria-label={wide?'Exit full screen':'Full screen'} onClick={()=>expand(!wide)}>{wide?<Shrink/>:<Expand/>}</button></div>
  <div className="msKey">{failed?'Coastline unavailable':!current.fix?'No position report':tracks?<><i/>Reported <i/>Planned</>:'Tracks hidden'}</div>
  <small>Natural Earth · Overview only · Not for navigation</small>
 </section>;
}

function Model({kind}:{kind:string}){
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=box.current!;
  let renderer:T.WebGLRenderer;
  try{renderer=new T.WebGLRenderer({alpha:true,antialias:true})}catch{el.textContent='3D unavailable on this device';return}
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-8,8,4,-4,.1,100);
  const {ship}=createShip(kind),sun=new T.DirectionalLight(0xfff3df,2.3);
  sun.position.set(-2,9,6);scene.add(ship,sun,new T.HemisphereLight(0xeaffff,0x83a99a,1.9));
  camera.position.set(10,8,18);camera.lookAt(0,1,0);
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));el.replaceChildren(renderer.domElement);
  const resize=new ResizeObserver(()=>{
   const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
   renderer.setSize(w,h);camera.zoom=Math.min(1,w/h/2);
   camera.left= -4*w/h;camera.right=-camera.left;camera.updateProjectionMatrix();renderer.render(scene,camera);
  });resize.observe(el);
  const spin=(e:PointerEvent)=>{if(el.hasPointerCapture(e.pointerId)){ship.rotation.y+=e.movementX*.015;renderer.render(scene,camera)}};
  el.onpointerdown=e=>el.setPointerCapture(e.pointerId);el.onpointermove=spin;
  return ()=>{resize.disconnect();el.onpointerdown=el.onpointermove=null;
   ship.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Line){o.geometry.dispose();[o.material].flat().forEach(m=>m.dispose())}});
   renderer.dispose();el.replaceChildren()};
 },[kind]);
 return <div className="msModel" ref={box} title="Drag to rotate"/>;
}

export default function Mission({manager=false}:{manager?:boolean}){
 const [weather,openWeather]=useState(false);
 const [fleet,set]=useState<Boat[]>(),[error,fail]=useState(false),[busy,load]=useState(true),[tick,refresh]=useState(0);
 const [id,select]=useState(''),[focus,center]=useState(0),[query,search]=useState(''),[urgent,filter]=useState(false);
 useEffect(()=>{
  const c=new AbortController();let active=true;
  load(true);
  const timeout=setTimeout(()=>c.abort(),15000);
  fetch('/api/v1/mission',{cache:'no-store',signal:c.signal}).then(async r=>{
   if(r.status===401){location.assign('/login');return}
   if(r.status===403&&active)set(undefined);
   if(!r.ok)throw Error();
   const data:Row[]=await r.json();
   if(active){set(data.map(r=>read(r,manager)));fail(false)}
  }).catch(()=>{if(active)fail(true)}).finally(()=>{clearTimeout(timeout);if(active)load(false)});
  const timer=setTimeout(()=>refresh(t=>t+1),60000);
  return ()=>{active=false;c.abort();clearTimeout(timer);clearTimeout(timeout)};
 },[tick,manager]);
 const alerts=useMemo(()=>fleet?.flatMap(b=>b.issues.map(i=>({...i,b}))).sort((a,b)=>Number(b.urgent)-Number(a.urgent))??[],[fleet]);
 const b=fleet?.find(x=>x.id===id)??fleet?.find(x=>x.destination)??fleet?.[0];
 function pick(key:string){select(key);center(n=>n+1)}
 const rows=fleet?.filter(x=>(x.name+' '+x.reg).toLowerCase().includes(query.trim().toLowerCase()));
 const cases=new Set(alerts.filter(i=>i.urgent).map(i=>i.link)).size;
 const list=alerts.filter(i=>!urgent||i.urgent);
 if(weather&&fleet&&b)return <div className="ms">
  {error&&<p role="alert">Fleet update failed. Using the previous route.</p>}
  <Environment fleet={fleet} vessel={b} pick={pick} close={()=>openWeather(false)}/>
 </div>;
 return <div className="ms">
  <header><div><small><RadioTower/> Fleet operations</small><h1>Mission control</h1></div>
   <div>{b&&<span>{busy?'Updating…':'Updated '+time(b.sampled)}</span>}<button title="Refresh fleet" aria-label="Refresh fleet" disabled={busy} onClick={()=>refresh(t=>t+1)}><RefreshCw/></button></div>
  </header>
  {error&&<p role="alert">Fleet update failed. {fleet?'Showing an older snapshot. ':''}Retry with Refresh fleet.</p>}
  {!b||!fleet?(!error&&<p>{busy?'Loading fleet…':'No registered vessels.'}</p>):<>
   <div className="msStats"><button className="wxLaunch" onClick={()=>openWeather(true)}><CloudSun/>Environment</button><span><Ship/>{fleet.length} vessels</span><span><Route/>{fleet.filter(x=>x.destination).length} underway</span>
    <span><Siren/>{cases} open {cases===1?'case':'cases'}</span><span><TriangleAlert/>{alerts.length} alerts</span></div>
   <div className="msGrid">
    <FleetMap boats={fleet} current={b} pick={pick} focus={focus}/>
    <section className="msInfo">
     <div className="msLine"><small><Boxes/>{b.reg}</small><a href={'#vessel-3d/'+b.id}>Digital twin <ArrowUpRight/></a></div>
     <h2>{b.name}</h2><Model kind={b.kind}/>
     <div className="msLine"><strong>{b.origin||'No active voyage'}</strong>{b.destination&&<> → <strong>{b.destination}</strong></>}</div>
     {b.destination&&<><progress max={b.plan.length||1} value={b.reached_waypoint} aria-label="Confirmed waypoints"/>
      <div className="msLine"><span>{b.plan.length?b.reached_waypoint+' / '+b.plan.length+' waypoints':'No planned waypoints'}</span><span>ETA {time(b.expected_at)}</span></div></>}
     <div className="msFix">{b.fix?<>Last fix · {b.fix.map(n=>n.toFixed(3)+'°').join(', ')}<br/>{time(b.observed_at)}</>:'Awaiting position report'}</div>
    </section>
    <section className="msFleet">
     <div className="msLine"><h2>Fleet <em>{fleet.length}</em></h2><label><Search/><input type="search" aria-label="Find vessel" placeholder="Find vessel" value={query} onChange={e=>search(e.target.value)}/></label></div>
     <div className="msList">{rows?.map(x=><button key={x.id} aria-pressed={x.id===b.id} onClick={()=>pick(x.id)}>
      <i style={{background:color(x)}}/><span>{x.name}<small>{x.reg}</small></span><span>{x.destination||'No active voyage'}<small>{x.fix?time(x.observed_at):'No position'}</small></span>
      <span>{x.issues.length?x.issues.length+(x.issues.length===1?' alert':' alerts'):'—'}</span><ChevronRight/></button>)}{!rows?.length&&<p>No matching vessel.</p>}</div>
    </section>
    <section className="msAlerts"><div className="msLine"><h2>Alert queue</h2><button aria-pressed={urgent} onClick={()=>filter(!urgent)}>Cases only</button></div>
     <div className="msList">{list.map((i,k)=><div key={i.link+k}><button onClick={()=>pick(i.b.id)}>{i.urgent?<Siren/>:<TriangleAlert/>}<span>{i.title}<small>{i.b.name} · {i.b.reg}</small></span></button>
      <a href={i.link} aria-label={'Open '+i.title+' for '+i.b.name}><ArrowUpRight/></a></div>)}
      {!list.length&&<p>{urgent?'No open cases.':'No pending alerts.'}</p>}</div>
    </section>
   </div>
  </>}
 </div>;
}
