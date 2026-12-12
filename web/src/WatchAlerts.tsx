import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,Bell,CheckCircle2,Clock,Inbox,RefreshCw,TriangleAlert,X} from 'lucide-react';
import {request,type Vessel} from './api';
import type {Session} from './main';

type Item={title:string;detail:string;href:string;time:string;level:'warning'|'late'|'task'};
type Task={kind:'acknowledge'|'receipt'|'position'|'action';details:string;id:string;report_id:string;delivery_id:string;voyage_id:string;vessel_id:string;created_at:string};
type Voyage={id:string;arrived_at:string|null;vessel_name:string;due_at:string|null;expected_at:string};
type Manager={activeVoyages:Voyage[];incidents:{recipient:string|null;source:string;decision:string;closed_at:string|null;observed_at:string;acknowledged_at:string|null}[]};
type Notice={message:string;posted_at:string;receipts:{username:string}[]};
const rank={warning:0,late:1,task:2};
const titles={acknowledge:'Acknowledge warning',receipt:'Confirm delivery',position:'Report position',action:'Complete checklist'};
async function collect(s:Session,signal:AbortSignal){
 const options={signal,cache:'no-store' as const};
 const list:Item[]=[];
 function deadline(name:string,time:string|null,arrival=false){
  if(time&&Date.parse(time)<=Date.now())list.push({level:'late',title:arrival?'Arrival overdue':'Check-in overdue',detail:name,time,href:s.fleetManager?'#fleet':'#overdue'});
 }
 if(s.fleetManager){
  const res=await fetch('/api/v1/manager/overview',options);
  if(res.status===401)location.assign('/login');
  if(!res.ok)throw Error();
  const data:Manager=await res.json();
  for(const v of data.activeVoyages){deadline(v.vessel_name,v.due_at);deadline(v.vessel_name,v.expected_at,true)}
  for(const i of data.incidents)if(i.decision==='Issued'&&!i.closed_at)
   list.push({title:i.acknowledged_at?'Open warning':'Awaiting acknowledgment',detail:i.recipient||i.source,level:'warning',time:i.observed_at,href:'#incidents'});
 }else if(s.canManageVoyage){
  const tasks=await request<Task[]>('captain/tasks',options);
  for(const t of tasks)list.push({level:t.kind==='acknowledge'?'warning':'task',title:titles[t.kind],detail:t.details,time:t.created_at,
   href:t.kind==='position'||t.kind==='receipt'?'#voyage/'+t.vessel_id+'/trip/'+t.voyage_id+(t.kind==='position'?'/checkin':'/request/'+t.id):'#hazards/'+t.report_id+'/delivery/'+t.delivery_id});
 }else if(s.canRegister){
  const [missed,arrivals]=await Promise.all(['missed-checkins','overdue-arrivals'].map(p=>request<Voyage[]>(p,options)));
  missed.forEach(v=>deadline(v.vessel_name,v.due_at));
  arrivals.forEach(v=>deadline(v.vessel_name,v.expected_at,true));
 }else if(s.shipboard){
  const [vessel]=await request<Vessel[]>('vessels',options);
  if(vessel){
   const path='vessels/'+vessel.id+'/voyages';
   const active=(await request<Voyage[]>(path,options)).find(v=>!v.arrived_at);
   if(active)for(const n of await request<Notice[]>(path+'/'+active.id+'/notices',options)){
    if(!n.receipts.some(r=>r.username===s.username))list.push({level:'task',title:'Crew notice',detail:n.message,time:n.posted_at,href:'#voyage/'+vessel.id+'/trip/'+active.id});
   }
  }
 }
 return list.sort((a,b)=>rank[a.level]-rank[b.level]||Date.parse(a.time)-Date.parse(b.time));
}

export function WatchAlerts({session}:{session:Session}){
 const [rows,set]=useState<Item[]>(),[error,fail]=useState(false),[stamp,updated]=useState(''),[tick,reload]=useState(0),[busy,loading]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const refresh=()=>reload(n=>n+1);
 useEffect(()=>{
  const timer=setInterval(()=>{if(!document.hidden)refresh()},60000);
  window.addEventListener('online',refresh);
  return ()=>{clearInterval(timer);window.removeEventListener('online',refresh)};
 },[]);
 useEffect(()=>{
  let current=true;const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);
  loading(true);
  collect(session,c.signal).then(items=>{if(current){set(items);fail(false);updated(new Date().toLocaleTimeString())}})
   .catch(()=>{if(current)fail(true)}).finally(()=>{clearTimeout(timer);if(current)loading(false)});
  return ()=>{current=false;c.abort();clearTimeout(timer)};
 },[session,tick]);
 const scope=session.fleetManager?'Fleet deadlines and open warnings':session.canRegister?'Missed check-ins and overdue arrivals':session.canManageVoyage?'Pending tasks for your vessel':'Crew notices awaiting acknowledgment';
 return <>
  <button className="dsBell" aria-label="Notifications" title={error?'Notifications unavailable':(rows?.length??'…')+' outstanding'} onClick={()=>{dialog.current?.showModal();refresh()}}>
   <Bell/>{(error||!!rows?.length)&&<b aria-hidden="true">{error?'!':rows!.length>99?'99+':rows!.length}</b>}
  </button>
  <dialog className="dsAlerts" ref={dialog} aria-label="Notifications">
   <div className="dsFlex"><h2>Notifications</h2><button aria-label="Refresh notifications" disabled={busy} onClick={refresh}><RefreshCw/></button><button aria-label="Close notifications" onClick={()=>dialog.current?.close()}><X/></button></div>
   <p>{scope}</p>
   <small aria-live="polite">{busy?'Checking for updates…':stamp?'Last checked '+stamp:''}</small>
   {error&&<p role="alert">Refresh failed. {stamp?'Showing earlier results. ':''}Check your connection and retry.</p>}
   {!error&&rows?.length===0&&<div className="dsClear"><CheckCircle2/>Nothing pending</div>}
   {rows?.map((r,i)=>{const Icon=r.level==='warning'?TriangleAlert:r.level==='late'?Clock:Inbox;
    return <a className={'dsItem '+r.level} key={r.href+i} href={r.href} onClick={()=>{dialog.current?.close();window.scrollTo(0,0)}}>
     <Icon/><span><strong>{r.title}</strong>{r.detail}<small>{new Date(r.time).toLocaleString()}</small></span><ArrowUpRight/></a>})}
  </dialog>
 </>
}
