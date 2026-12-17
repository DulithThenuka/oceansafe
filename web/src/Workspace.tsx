import {useState,useRef,useEffect} from 'react';
import {ArrowUpRight,ArrowDown,ArrowUp,Star,Ship,GripVertical,RefreshCw,Check,Settings2,Anchor,Clock3,Maximize,Minimize,X,LayoutGrid,Bell,Compass} from 'lucide-react';
import type {Session} from './main';
import {request,type Vessel} from './api';
import {useWorkspaceAlerts} from './WatchAlerts';
import {role,priority} from './notificationFeed';
import './workspace.css';

const labels={alerts:'Watch list',favorites:'Favorite vessels',links:'Quick actions',fleet:'Vessel status',ports:'Home harbors',clock:'Watch clocks'};
type Id=keyof typeof labels;
type Layout={order:Id[];wide:Partial<Record<Id,number>>;stars:string[];links:string[];compact:boolean};
const icons={alerts:Bell,favorites:Star,links:Compass,fleet:Ship,ports:Anchor,clock:Clock3};
const destinations:Record<string,string>={mission:'Mission control',map:'Marine map',fleet:'Fleet registry',voyage:'Voyage log',hazards:'Hazard reports',assistance:'Assistance inbox',search:'Search and rescue',ship:'Vessel home',tasks:'Action inbox',outbox:'Report outbox',crew:'Crew roster',dashboard:'Fleet dashboard',globe:'Global command',readiness:'Voyage readiness',repairs:'Maintenance',notifications:'Notifications','vessel-3d':'Vessel intelligence'};
function preset(s:Session){
 const ship=s.shipboard,manager=s.fleetManager;
 const choices=manager?['dashboard','mission','globe','search','vessel-3d','notifications','fleet']:
 s.canRegister?['map','voyage','hazards','assistance','mission','search','fleet','notifications','repairs','readiness','vessel-3d','globe']:
 s.canManageVoyage?['ship','tasks','voyage','hazards','crew','search','outbox','notifications','readiness','repairs','vessel-3d']:
 ship?['ship','hazards','voyage','outbox','notifications','crew']:['fleet','voyage','hazards','crew'];
 const order:Id[]=manager?['fleet','favorites','alerts','links','ports']:s.canRegister?['alerts','links','favorites','fleet','ports']:
 s.canManageVoyage?['alerts','clock','links','favorites']:ship?['links','alerts','favorites','clock']:['favorites','fleet','links','ports'];
 const layout:Layout={order,stars:[],wide:{alerts:2,favorites:s.canManageVoyage?1:2,links:s.canManageVoyage?2:1,ports:3},links:choices.slice(0,4),compact:false};
 return {choices,layout};
}
function restore(key:string,s:Session){
 const {choices,layout}=preset(s);
 try{
  const raw=JSON.parse(localStorage.getItem(key)||'null') as Layout;
  const order=Array.from(new Set(raw.order.filter(id=>Object.hasOwn(labels,id)&&(id!=='alerts'||role(s)!=='Viewer')&&(id!=='ports'||!s.shipboard))));
  const links=raw.links.filter(item=>choices.includes(item));
  if(order.length&&links.length&&Array.isArray(raw.stars)&&raw.wide)return {...raw,order,links};
 }catch{}
 return layout;
}
function Clocks(){
 const [now,set]=useState(new Date());
 useEffect(()=>{const id=setInterval(()=>set(new Date()),1000);return ()=>clearInterval(id)},[]);
 return <>{['UTC','Asia/Colombo'].map(zone=><div className="pwLine" key={zone}>{zone==='UTC'?'UTC':'Colombo'}<strong>{now.toLocaleTimeString('en-GB',{timeZone:zone})}</strong></div>)}</>;
}
type Row={vessel_id:string;vessel_name:string;registration_number:string;status:string;harbor:string;vessel_type:string};
async function fleet(s:Session,signal:AbortSignal){
 const options={signal,cache:'no-store' as const};
 if(!s.fleetManager)return request<Vessel[]>('vessels',options);
 const res=await fetch('/api/v1/manager/overview',options);
 if(!res.ok)throw Error();
 const data:{vessels:Row[]}=await res.json();
 return data.vessels.filter(v=>v.vessel_id).map(v=>({id:v.vessel_id,vesselName:v.vessel_name,registrationNumber:v.registration_number,status:v.status,homeHarbor:v.harbor,vesselType:v.vessel_type}));
}
export default function Workspace({session:s}:{session:Session}){
 const key='oceansafe:workspace:1:'+JSON.stringify([s.username,role(s)]);
 const {layout,choices}=preset(s);
 const [saved,save]=useState(()=>restore(key,s)),[draft,edit]=useState<Layout|null>(null);
 const board=draft??saved;
 const [focus,zoom]=useState<Id>(),[error,fail]=useState(false),[temp,warn]=useState(false);
 const [list,set]=useState<Vessel[]>(),[tick,reload]=useState(0),[query,search]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 const [drag,grab]=useState<Id>(),[over,hover]=useState<Id>();
 const hub=useWorkspaceAlerts();
 useEffect(()=>{
  const ctl=new AbortController();
  fail(false);set(undefined);
  fleet(s,ctl.signal).then(rows=>{if(!ctl.signal.aborted)set(rows)}).catch(()=>{if(!ctl.signal.aborted)fail(true)});
  return ()=>ctl.abort();
 },[s,tick]);
 function persist(data:Layout){
  save(data);edit(null);
  try{localStorage.setItem(key,JSON.stringify(data));warn(false)}catch{warn(true)}
 }
 function adjust(next:Partial<Layout>){const data={...board,...next};if(draft)edit(data);else persist(data)}
 function move(from:Id,to:Id){
  if(!draft||from===to)return;
  const order=board.order.filter(id=>id!==from);
  order.splice(board.order.indexOf(to),0,from);adjust({order});
 }
 const rows=list||[],active=rows.filter(v=>v.status==='ACTIVE').length;
 const stars=rows.filter(v=>board.stars.includes(v.id));
 const ports=Array.from(new Set(rows.map(v=>v.homeHarbor)));
 const alerts=hub.rows.filter(a=>a.active).sort((a,b)=>a.level-b.level||Number(a.read)-Number(b.read)||b.seen-a.seen);
 const emergencies=alerts.filter(a=>a.level===0);
 const toggle=(arr:string[],id:string)=>arr.includes(id)?arr.filter(x=>x!==id):arr.concat(id);
 const pick=()=>{search('');dialog.current?.showModal()};
 function content(id:Id){
  if(id==='clock')return <Clocks/>;
  if(id==='links')return <div className="pwLinks">{board.links.map(x=><a key={x} href={'#'+x}>{x==='fleet'&&s.fleetManager?'Fleet overview':destinations[x]}<ArrowUpRight/></a>)}</div>;
  if(id==='alerts')return <>
   {hub.failed&&<p role="alert">Feed incomplete. Some alerts may be stale.</p>}
   {!alerts.length&&<p>{hub.checked?'No active alerts in this feed.':hub.failed?'Feed unavailable':'Checking records…'}</p>}
   {alerts.slice(0,focus?undefined:4).map(a=><a className={'pwLine pwAlert tone'+a.level} key={a.id} href={a.href||'#notifications'} onClick={()=>hub.mark([a.id],true)}>
    <span><small>{priority[a.level]} · {a.vessel}{!a.read&&' · Unread'}</small>{a.title}</span><ArrowUpRight/></a>)}
   <a className="pwMore" href="#notifications">Notification history <ArrowUpRight/></a></>;
  if(error)return <p role="alert">Vessels unavailable. Use Refresh to retry.</p>;
  if(!list)return <p>Loading vessels…</p>;
  if(!rows.length)return <p>No vessels available.</p>;
  if(id==='favorites')return <>
   {!stars.length&&<p>Choose vessels for quick access to {s.fleetManager?'vessel intelligence':'their voyage logs'}.</p>}
   {stars.map(v=><a key={v.id} className="pwLine" href={(s.fleetManager?'#vessel-3d/':'#voyage/')+v.id}><Ship/><span>{v.vesselName}<small>{v.registrationNumber} · {v.homeHarbor}</small></span><ArrowUpRight/></a>)}
   <button className="pwMore" onClick={pick}><Star/>Choose vessels</button></>;
  if(id==='ports')return <div className="pwPorts">{ports.map(port=><div key={port}><strong>{rows.filter(v=>v.homeHarbor===port).length}</strong>{port||'Unassigned'}</div>)}</div>;
  return <><div className="pwTotal">{active}<span> / {rows.length} active</span></div>
   <div className="pwMeter"><div style={{width:100*active/rows.length+'%'}}/></div>
   <div className="pwLine">Maintenance <strong>{rows.length-active}</strong></div></>;
 }
 const available=(Object.keys(labels) as Id[]).filter(id=>(id!=='alerts'||hub.enabled)&&(id!=='ports'||!s.shipboard));
 return <div className={'pw'+(board.compact?' pwDense':'')}>
  <div className="pwHero"><div><small><LayoutGrid/>{role(s)} · {s.username}</small><h1>My workspace</h1>
  <span>{list?rows.length+' accessible vessel'+(rows.length===1?'':'s'):error?'Vessels unavailable':'Loading vessels…'}{hub.enabled&&hub.checked?'  ·  '+alerts.filter(a=>!a.read).length+' unread alerts':''}</span></div>
  <div className="pwButtons">
   {focus?<button onClick={()=>zoom(undefined)}><Minimize/>Exit focus</button>:draft?<><button onClick={()=>edit(null)}>Cancel</button><button className="pwLime" onClick={()=>persist(board)}><Check/>Save layout</button></>:<>
    <button aria-label="Refresh workspace" title="Refresh workspace" onClick={()=>{reload(n=>n+1);hub.refresh()}}><RefreshCw/></button>
    <button className="pwLime" onClick={()=>edit(saved)}><Settings2/>Customize</button></>}
  </div></div>
  {temp&&<p role="status">Storage unavailable. Changes last until you leave this page.</p>}
  {hub.enabled&&hub.failed&&<a className="pwWarning" href="#notifications">Alert updates incomplete · Review feed</a>}
  {!!emergencies.length&&<a className="pwWarning" href={emergencies[0].href||'#notifications'}><Bell/>{emergencies.length} open search and rescue {emergencies.length===1?'case':'cases'} · {emergencies[0].vessel}<ArrowUpRight/></a>}
  {draft&&<div className="pwEdit">
   <b>Panels</b><div>{available.map(id=><button key={id} aria-pressed={board.order.includes(id)} disabled={board.order.length===1&&board.order[0]===id} onClick={()=>adjust({order:board.order.includes(id)?board.order.filter(x=>x!==id):[...board.order,id]})}>{labels[id]}</button>)}</div>
   <b>Quick actions</b><div>{choices.map(x=><button key={x} aria-pressed={board.links.includes(x)} disabled={board.links.length===1&&board.links[0]===x} onClick={()=>adjust({links:toggle(board.links,x)})}>{x==='fleet'&&s.fleetManager?'Fleet overview':destinations[x]}</button>)}</div>
   <div><button aria-pressed={board.compact} onClick={()=>adjust({compact:!board.compact})}>Compact spacing</button>
   <button onClick={()=>edit({...layout,stars:board.stars})}>Restore {role(s)} layout</button></div>
   <p>Drag a handle or use the arrows to reorder. Width applies on wide screens. Keep at least one panel and one shortcut.</p>
  </div>}
  <div className="pwGrid">{board.order.map((id,i)=>{
   if(focus&&focus!==id)return null;
   const Icon=icons[id],width=board.wide[id]||1;
   return <section key={id} className={'pwTile pwW'+(focus?3:width)+(over===id?' pwOver':'')}
    onDragOver={e=>{if(drag){e.preventDefault();hover(id)}}}
    onDrop={e=>{if(drag){e.preventDefault();move(drag,id);grab(undefined);hover(undefined)}}}>
    {draft&&<div className="pwBar"><span draggable onDragStart={e=>{e.dataTransfer.setData('text/plain',id);grab(id)}} onDragEnd={()=>{grab(undefined);hover(undefined)}}><GripVertical/>Move</span>
     <button aria-label={'Move '+labels[id]+' up'} disabled={!i} onClick={()=>move(id,board.order[i-1])}><ArrowUp/></button>
     <button aria-label={'Move '+labels[id]+' down'} disabled={i===board.order.length-1} onClick={()=>move(id,board.order[i+1])}><ArrowDown/></button>
     <select value={width} aria-label={labels[id]+' width'} onChange={e=>adjust({wide:{...board.wide,[id]:Number(e.target.value)}})}>{['Small','Medium','Full'].map((x,j)=><option key={x} value={j+1}>{x}</option>)}</select></div>}
    <div className="pwTitle"><Icon/><h2>{labels[id]}</h2>{!draft&&<button title={focus?'Exit focus':'Focus '+labels[id]} aria-label={focus?'Exit panel focus':'Focus '+labels[id]} onClick={()=>zoom(focus?undefined:id)}>{focus?<Minimize/>:<Maximize/>}</button>}</div>
    {content(id)}
   </section>
  })}</div>
  <dialog ref={dialog} aria-label="Favorite vessels" className="pwDialog"><div className="pwTitle"><Star/><h2>Favorite vessels</h2><button aria-label="Close" onClick={()=>dialog.current?.close()}><X/></button></div>
   <input aria-label="Find vessel" placeholder="Name or registration" value={query} onChange={e=>search(e.target.value)}/>
   {rows.filter(v=>(v.vesselName+' '+v.registrationNumber).toLowerCase().includes(query.toLowerCase())).map(v=><button key={v.id} className="pwLine" aria-pressed={board.stars.includes(v.id)} onClick={()=>adjust({stars:toggle(board.stars,v.id)})}><span>{v.vesselName}<small>{v.registrationNumber}</small></span><Star/></button>)}
   {!rows.some(v=>(v.vesselName+' '+v.registrationNumber).toLowerCase().includes(query.toLowerCase()))&&<p>No matching vessels.</p>}
   <button className="pwLime" onClick={()=>dialog.current?.close()}>Done</button>
  </dialog>
 </div>;
}
