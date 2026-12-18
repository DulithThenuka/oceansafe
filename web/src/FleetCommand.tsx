import {Count} from './motion';
/// <reference types="vite/client" />
import {useEffect,useRef,useState} from 'react';
import {Activity,ArrowUpRight,ChevronRight,Focus,Layers,RefreshCw,Ship,TriangleAlert,Wrench,X,Navigation,Radio,Search} from 'lucide-react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {ManagerOverview as Records} from './ManagerOverview';
import {ManagerVoyageDetail} from './ManagerVoyageDetail';
import './fleetCommand.css';

type Vessel={vessel_name:string;registration_number:string;harbor:string;status:string;latitude:number|null;longitude:number|null;
 observed_at:string|null;roster_count:number;people_on_board:number|null;food_portions:number|null;supply_at:string|null;medical_requests:number;
 origin:string|null;destination:string|null;departed_at:string|null;expected_at:string|null;arrived_at:string|null};
type Trip={id:string;vessel_name:string;destination:string;expected_at:string;due_at:string|null;awaiting_since:string|null;route_warnings:number;pending_count:number};
type Incident={id:string;source:string;recipient:string|null;latitude:number;longitude:number;observed_at:string;decision:string;closed_at:string|null;acknowledged_at:string|null;open_actions:number};
type Summary={vessels:Vessel[];activeVoyages:Trip[];incidents:Incident[]};
type Arrival={id:string;vessel_name:string;arrived_at:string;expected_at:string};
type Repair={id:string;vessel_name:string;status:string;description:string;overdue:boolean;due_on:string|null};
type Picked={kind:'ship'|'warning'|'trip'|'arrival';id:string};
type Coast={overviewCoast:(map:L.Map,failed:()=>void)=>()=>void};
const coast=import.meta.glob<Coast>('./OverviewCoast.ts',{eager:true})['./OverviewCoast.ts'];
const date=(s:string|null)=>s?new Date(s).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'Unreported';
const atSea=(v:Vessel)=>!!v.departed_at&&!v.arrived_at;
const fix=(v:Vessel)=>v.observed_at&&v.latitude!=null&&v.longitude!=null;
const issued=(i:Incident)=>i.decision==='Issued'&&!i.closed_at;
const late=(s:string|null)=>!!s&&Date.parse(s)<Date.now();
const issues=(v:Trip)=>[late(v.expected_at)&&'ETA passed',late(v.due_at)&&'Check-in overdue',v.awaiting_since&&'Awaiting reply',v.pending_count>0&&v.pending_count+' pending',v.route_warnings>0&&v.route_warnings+' route warnings'].filter(Boolean).join(' · ');
function useFeed<T,>(path:string,tick:number){
 const [data,set]=useState<T>(),[failed,fail]=useState(false);
 useEffect(()=>{
  const c=new AbortController();let active=true;
  const timer=setTimeout(()=>c.abort(),15000);
  fetch('/api/v1/'+path,{signal:c.signal,cache:'no-store'}).then(r=>{
   if(r.status===401)location.assign('/login');
   if(!r.ok)throw Error();return r.json();
  }).then(value=>{if(active){set(value);fail(false)}}).catch(()=>{if(active)fail(true)}).finally(()=>clearTimeout(timer));
  return ()=>{active=false;c.abort();clearTimeout(timer)};
 },[path,tick]);
 return {data,failed};
}
function Chart({data,pick}:{data:Summary;pick:(v:Picked)=>void}){
 const node=useRef<HTMLDivElement>(null),map=useRef<L.Map>(),bounds=useRef(L.latLngBounds([]));
 const [warnings,show]=useState(true),[labels,label]=useState(true),[error,fail]=useState(false);
 const first=useRef(true);
 function fit(){if(bounds.current.isValid())map.current?.fitBounds(bounds.current,{padding:[55,60],maxZoom:9,animate:false});else map.current?.setView([7.6,80.7],7)}
 useEffect(()=>{
  const view=L.map(node.current!,{zoomAnimation:false,zoomControl:false,scrollWheelZoom:false,minZoom:2,maxZoom:16}).setView([7.6,80.7],7);
  map.current=view;view.createPane('mcLand').style.zIndex='240';
  L.control.zoom({position:'bottomleft'}).addTo(view);
  const cleanup=coast?.overviewCoast(view,()=>fail(true));
  if(!cleanup)L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).on('tileerror',()=>fail(true)).addTo(view);
  const observer=new ResizeObserver(()=>view.invalidateSize());observer.observe(node.current!);
  return ()=>{observer.disconnect();cleanup?.();view.remove()};
 },[]);
 useEffect(()=>{
  const view=map.current!,layer=L.layerGroup().addTo(view),box=L.latLngBounds([]);
  function pin(point:L.LatLngTuple,name:string,key:Picked,color:string){
   const icon=L.divIcon({className:'fcPin '+color,html:'<i></i>',iconSize:[26,26]});
   const text=document.createElement('span');text.textContent=name;
   L.marker(point,{icon,title:name,alt:name}).bindTooltip(text,{permanent:labels,direction:'auto',offset:[9,0]}).on('click',()=>pick(key)).addTo(layer);
   box.extend(point);
  }
  data.vessels.forEach(v=>{if(fix(v))pin([v.latitude!,v.longitude!],v.vessel_name,{kind:'ship',id:v.registration_number},atSea(v)?'sea':'port')});
  if(warnings)data.incidents.filter(issued).forEach(i=>pin([i.latitude,i.longitude],'Warning · '+(i.recipient||i.source),{kind:'warning',id:i.id},'warn'));
  bounds.current=box;if(first.current&&box.isValid()){first.current=false;fit()}
  return ()=>{layer.remove()};
 },[data,warnings,labels,pick]);
 return <div className="fcChart">
  <div ref={node} className="fcCanvas" aria-label="Last reported positions and issued warnings"/>
  <div className="fcTop"><b><Radio/> Last reports</b><div>
   <button aria-pressed={warnings} onClick={()=>show(!warnings)} title="Warnings"><TriangleAlert/></button>
   <button aria-pressed={labels} onClick={()=>label(!labels)} title="Map labels"><Layers/></button>
   <button onClick={fit} title="Fit fleet"><Focus/></button></div></div>
  <span className="fcKey">{error?'Base map unavailable':!data.vessels.some(fix)?'No reported positions':<><i/>At sea<i/>Other{warnings&&<><i/>Warning</>}</>}</span>
 </div>
}
function History({rows,pick}:{rows:Arrival[];pick:(v:Picked)=>void}){
 const [index,set]=useState(0);
 const list=[...rows].sort((a,b)=>Date.parse(b.arrived_at)-Date.parse(a.arrived_at)).slice(0,14).reverse();
 const selected=list[Math.max(0,list.length-1-index)];
 const delta=(a:Arrival)=>Math.round((Date.parse(a.arrived_at)-Date.parse(a.expected_at))/60000);
 const max=Math.max(1,...list.map(a=>Math.abs(delta(a))));
 if(!selected)return <p>No completed voyages.</p>;
 return <><div className="fcBars">{list.map((a,i)=><button key={a.id} aria-label={a.vessel_name+' '+delta(a)+' minutes vs ETA'} aria-pressed={a===selected} onClick={()=>pick({kind:"arrival",id:a.id})} onFocus={()=>set(list.length-1-i)} onMouseEnter={()=>set(list.length-1-i)}>
  <i style={{height:4+Math.abs(delta(a))*96/max+'%',background:delta(a)>0?'#ffaf75':'#caff60'}}/></button>)}</div>
  <button className="fcRow" onClick={()=>pick({kind:'arrival',id:selected.id})}><span>{selected.vessel_name}<small>{date(selected.arrived_at)}</small></span>{Math.abs(delta(selected))} min {delta(selected)>0?'late':delta(selected)<0?'early':'· on time'}<ArrowUpRight/></button>
  <small>Last {list.length} arrivals · amber means late · select for details</small></>
}
export function ManagerOverview({initial=''}:{initial?:string}){
 const [path,kind,id]=initial.split('/');
 const target:Picked|null=path==='#fleet'&&id&&(kind==='trip'||kind==='warning'||kind==='arrival')?{kind,id}:null;
 const [tick,refresh]=useState(0),[tab,change]=useState('Priority'),[query,search]=useState('');
 const [picked,pick]=useState<Picked|null>(target),[records,toggle]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const {data,failed}=useFeed<Summary>('manager/overview',tick);
 const arrivals=useFeed<Arrival[]>('manager/completed-voyages',tick);
 const repairs=useFeed<{rows:Repair[]}>('repairs',tick);
 const [stamp,mark]=useState('');
 useEffect(()=>{if(data)mark(new Date().toLocaleTimeString())},[data]);
 useEffect(()=>{const timer=setInterval(()=>refresh(n=>n+1),30000);return ()=>clearInterval(timer)},[]);
 useEffect(()=>{if(picked&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[picked,data]);
 const reload=<button onClick={()=>refresh(n=>n+1)}><RefreshCw/>Refresh</button>;
 if(records)return <><button onClick={()=>toggle(false)}>Back to command center</button><Records/></>;
 if(!data)return <section className="panel" role="status">{failed?'Fleet reports unavailable.':'Loading fleet…'} {reload}</section>;
 const {vessels,activeVoyages:trips}=data;
 const open=data.incidents.filter(issued).sort((a,b)=>Number(!!a.acknowledged_at)-Number(!!b.acknowledged_at));
 const work=repairs.failed?undefined:repairs.data?.rows.filter(r=>r.status!=='Verified').sort((a,b)=>Number(b.overdue)-Number(a.overdue)||(a.due_on||'z').localeCompare(b.due_on||'z'));
 const active=vessels.filter(v=>v.status==='ACTIVE').length;
 const overdue=trips.filter(t=>late(t.due_at));
 const priority=trips.filter(t=>issues(t)).sort((a,b)=>Number(late(b.due_at))-Number(late(a.due_at)));
 const fleet=vessels.filter(v=>[v.vessel_name,v.registration_number,v.harbor].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 const ship=vessels.find(v=>v.registration_number===picked?.id);
 const incident=data.incidents.find(i=>i.id===picked?.id);
 const ratio=vessels.length?Math.round(active*100/vessels.length):0;
 const row=(v:Vessel,supply=false)=><button className="fcRow" key={v.registration_number} onClick={()=>pick({kind:'ship',id:v.registration_number})}>
  <Ship/><span>{v.vessel_name}<small>{supply?(v.food_portions??'—')+' portions · '+v.medical_requests+' medical requests':v.registration_number+' · '+v.harbor}</small>
  {supply&&v.food_portions!=null&&<meter aria-label="Portions relative to largest report" value={v.food_portions} max={Math.max(1,...vessels.map(v=>v.food_portions??0))}/>}</span><ChevronRight/></button>;
 const trip=(t:Trip)=><button className="fcRow" key={t.id} onClick={()=>pick({kind:'trip',id:t.id})}>
  <Navigation/><span>{t.vessel_name}<small>{t.destination} · ETA {date(t.expected_at)}</small>{issues(t)&&<em>{issues(t)}</em>}</span><ChevronRight/></button>;
 return <div className="fc">
  <header><div><small>FLEET MANAGER　 /　 READ ONLY</small><h1>Command center</h1></div>
   <div><small aria-live="polite">{failed?'Refresh failed · Last success ':'Updated '}{stamp}</small>{reload}<button className="fcLime" onClick={()=>toggle(true)}>Fleet records <ArrowUpRight/></button></div></header>
  <div className="fcStats">
   <button onClick={()=>change('Fleet')}><span>Active vessels<strong><Count value={active}/> / {vessels.length}</strong></span><b style={{background:'conic-gradient(#d1ff66 '+ratio+'%,#ffffff17 0)'}}><i>{vessels.length?ratio+'%':'—'}</i></b></button>
   <button onClick={()=>change('Voyages')}><span>At sea<strong><Count value={trips.length}/></strong></span><Navigation/></button>
   <button onClick={()=>change('Priority')}><span>Overdue check-ins<strong>{overdue.length}</strong></span><Radio/></button>
   <button onClick={()=>change('Priority')}><span>Open warnings<strong>{open.length}</strong></span><TriangleAlert/></button>
  </div>
  <div className="fcGrid"><Chart data={data} pick={pick}/>
   <article className="fcWatch"><h2>Fleet watch <Activity/></h2>
    <div className="fcTabs">{['Priority','Voyages','Fleet'].map(t=><button key={t} aria-pressed={t===tab} onClick={()=>change(t)}>{t}</button>)}</div>
    {tab==='Fleet'&&<label><Search/><input type="search" placeholder="Vessel, registration or harbor" aria-label="Search vessels" value={query} onChange={e=>search(e.target.value)}/></label>}
    <div className="fcScroll" key={tab}>
    {tab==='Fleet'?fleet.length?fleet.map(v=>row(v)):<p>No matching vessels.</p>:tab==='Voyages'?trips.length?trips.map(trip):<p>No active voyages.</p>:<>
    {open.map(i=><button key={i.id} className="fcRow fcAlert" onClick={()=>pick({kind:'warning',id:i.id})}><TriangleAlert/><span>{i.recipient||i.source}<small>{i.acknowledged_at?'Acknowledged':'Awaiting acknowledgment'} · {date(i.observed_at)}</small></span><ChevronRight/></button>)}
    {priority.map(trip)}
    {!open.length&&!priority.length&&<p>No open warnings or voyage issues reported.</p>}</>}
    </div><a href="#incidents">Fleet incidents <ArrowUpRight/></a>
   </article></div>
  <div className="fcLower">
   <article><h2>Arrival performance <Activity/></h2>{arrivals.failed?<p>History unavailable.</p>:arrivals.data?<History rows={arrivals.data} pick={pick}/>:<p>Loading arrivals…</p>}</article>
   <article><h2>Supply reports <Ship/></h2><div className="fcScroll">{vessels.length?vessels.map(v=>row(v,true)):<p>No vessels.</p>}</div></article>
   <article><h2>Maintenance <Wrench/></h2><div className="fcScroll">{!work?<p>{repairs.failed?'Repairs unavailable.':'Loading repairs…'}</p>:work.length?work.map(r=><a className="fcRow" key={r.id} href={'#repairs/'+r.id}><span>{r.vessel_name}<small>{r.description}</small><em>{r.overdue?'Overdue':r.status} · {r.due_on||'No due date'}</em></span><ArrowUpRight/></a>):<p>No outstanding repairs.</p>}</div><a href="#repairs">All repairs <ArrowUpRight/></a></article>
  </div>
  {picked&&<dialog className="fcDrawer" aria-label="Fleet details" ref={dialog} onClose={()=>pick(null)}>
   <button onClick={()=>dialog.current?.close()}><X/>Close</button>
   {failed&&<p role="alert">Last refresh failed. Showing earlier reports.</p>}
   {picked.kind==='ship'?(ship?<><h2>{ship.vessel_name}</h2><p>{ship.registration_number} · {ship.harbor} · {ship.status}</p>
    <h3>Latest voyage</h3><p>{ship.departed_at?ship.origin+' → '+ship.destination:'No voyage recorded'}</p>
    {ship.departed_at&&<p>Departed {date(ship.departed_at)}<br/>{ship.arrived_at?'Arrived '+date(ship.arrived_at):'ETA '+date(ship.expected_at)}</p>}
    {atSea(ship)&&ship.expected_at&&Date.parse(ship.expected_at)>Date.parse(ship.departed_at!)&&<><progress aria-label="Time elapsed to ETA" value={Math.min(1,Math.max(0,(Date.now()-Date.parse(ship.departed_at!))/(Date.parse(ship.expected_at)-Date.parse(ship.departed_at!))))}/><small>Time elapsed from departure to ETA</small></>}
    <h3>Last reported position</h3><p>{fix(ship)?ship.latitude+'°, '+ship.longitude+'° · '+date(ship.observed_at):'No position reported'}</p>
    <h3>People aboard</h3><p>{ship.roster_count} on roster · {ship.people_on_board??'—'} last reported</p>
    <h3>Supplies</h3><p>{ship.food_portions??'—'} food portions · {date(ship.supply_at)}<br/>{ship.medical_requests} open medical requests</p>
    {atSea(ship)&&<button onClick={()=>{change('Voyages');dialog.current?.close()}}>Browse active voyages</button>}</>:<p>Vessel unavailable.</p>):
   picked.kind==='warning'?(incident?<><h2>{incident.closed_at?'Closed warning':incident.decision==='Issued'?'Issued warning':'Hazard · '+incident.decision}</h2><p>Source · {incident.source}</p><p>Recipient · {incident.recipient||'Unspecified'}</p><p>{incident.latitude}°, {incident.longitude}° · {date(incident.observed_at)}</p>
    <p>{incident.closed_at?'Closed '+date(incident.closed_at):incident.decision!=='Issued'?incident.decision:incident.acknowledged_at?'Acknowledged '+date(incident.acknowledged_at):'Awaiting acknowledgment'} · {incident.open_actions} open actions</p><a href="#incidents">Fleet incidents <ArrowUpRight/></a></>:<p>Incident unavailable.</p>):
   <ManagerVoyageDetail key={picked.id} id={picked.id} completed={picked.kind==='arrival'} initialPending={false} back={()=>dialog.current?.close()}/>}
  </dialog>}
 </div>
}
