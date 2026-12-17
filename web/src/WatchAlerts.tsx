import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowUpRight,Bell,Check,CheckCheck,ChevronRight,Clock3,History,Inbox,Radio,RefreshCw,Search,Settings2,Ship,TriangleAlert,Volume2,X} from 'lucide-react';
import {collect,priority,reconcile,role,type Entry} from './notificationFeed';
import type {Session} from './main';
import './notifications.css';

type Settings={sound:'Off'|'Emergency'|'All';volume:number;group:boolean;unread:boolean};
const defaults:Settings={sound:'Off',volume:35,group:true,unread:false};
const stamp=(t:number|string)=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function read(key:string):Entry[]{
 try{
  const items=JSON.parse(localStorage.getItem(key)||'[]');
  return Array.isArray(items)?items.filter(r=>r&&typeof r.id==='string'&&typeof r.title==='string'&&typeof r.vessel==='string'&&[0,1,2].includes(r.level)&&Number.isFinite(r.seen)):[];
 }catch{return []}
}
function useAlerts(session:Session|null){
 const pref='oceansafe:alert-prefs:'+session?.username;
 const [prefs,change]=useState<Settings>(()=>{
  try{return {...defaults,...JSON.parse(localStorage.getItem(pref)||'{}')}}catch{return defaults}
 });
 const settings=useRef(prefs),audio=useRef<AudioContext>();
 const [blocked,block]=useState(false),[volatile,warn]=useState(false);
 const [rows,set]=useState<Entry[]>([]),items=useRef<Entry[]>([]),store=useRef('');
 const [live,connect]=useState(false),[failed,fail]=useState(false),[busy,loading]=useState(false),[checked,stampAt]=useState(0);
 const run=useRef<()=>void>(()=>{});
 const enabled=!!session&&role(session)!=='Viewer';
 function save(next:Entry[]){
  items.current=next;set(next);
  if(store.current)try{
   localStorage.setItem(store.current,JSON.stringify(next.map(({detail,href,...r})=>r)));
  }catch{warn(true)}
 }
 function configure(next:Settings){
  settings.current=next;change(next);
  if(next.sound==='Off')block(false);
  try{localStorage.setItem(pref,JSON.stringify(next))}catch{warn(true)}
 }
 async function tone(){
  try{
   const ctx=audio.current??=new AudioContext();
   if(ctx.state!=='running'){
    block(true);await ctx.resume();
   }
   if(ctx.state!=='running')return;
   block(false);
   const osc=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime;
   osc.frequency.value=680;osc.frequency.setValueAtTime(860,now+.11);
   gain.gain.setValueAtTime(0,now);
   gain.gain.linearRampToValueAtTime(Math.min(1,Math.max(0,settings.current.volume/100))*.18,now+.02);
   gain.gain.linearRampToValueAtTime(0,now+.32);
   osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(now+.34);
  }catch{block(true)}
 }
 function mark(ids:string[],value:boolean){
  const chosen=new Set(ids);
  save(items.current.map(r=>chosen.has(r.id)?{...r,read:value}:r));
 }
 useEffect(()=>{
  if(!enabled||!session)return;
  const account=session;
  let stopped=false,pending=false,request:AbortController|undefined,channel:EventSource|undefined;
  async function sync(){
   if(stopped||document.hidden)return;
   if(request){pending=true;return}
   request=new AbortController();
   const controller=request,limit=setTimeout(()=>controller.abort(),15000);
   loading(true);
   try{
    const {rows:updates,key,regularFailed,rescueFailed}=await collect(account,controller.signal);
    if(stopped)return;
    const initial=store.current!==key;
    const old=initial?read(key):items.current;
    const partial=regularFailed||rescueFailed;
    if(partial){
     for(const r of old){
      if(r.active&&(r.level===0?rescueFailed:regularFailed)&&!updates.some(u=>u.id===r.id))
       updates.push({...r,href:initial?'':r.href});
     }
    }
    const active=new Set(old.filter(r=>r.active).map(r=>r.id));
    const mode=settings.current.sound;
    if(!initial&&mode!=='Off'&&updates.some(r=>!active.has(r.id)&&(mode==='All'||r.level===0)))void tone();
    store.current=key;
    save(reconcile(old,updates,Date.now()));stampAt(Date.now());fail(partial);
   }catch{if(!stopped)fail(true)}
   finally{
    clearTimeout(limit);request=undefined;
    if(!stopped){loading(false);if(pending){pending=false;void sync()}}
   }
  }
  function start(){
   if(document.hidden||channel||!('EventSource' in window))return;
   channel=new EventSource('/api/v1/notifications/stream');
   channel.addEventListener('ready',()=>{connect(true);if(!request)void sync()});
   channel.addEventListener('refresh',sync);
   channel.onerror=()=>connect(false);
  }
  function visibility(){
   if(document.hidden){channel?.close();channel=undefined;connect(false)}
   else{start();void sync()}
  }
  function storage(e:StorageEvent){
   if(e.key!==store.current||!e.newValue)return;
   const other=new Map(read(store.current).map(r=>[r.id,r.read]));
   items.current=items.current.map(r=>({...r,read:other.get(r.id)??r.read}));set(items.current);
  }
  run.current=sync;visibility();
  const timer=setInterval(()=>{start();void sync()},30000);
  window.addEventListener('storage',storage);window.addEventListener('online',visibility);
  document.addEventListener('visibilitychange',visibility);
  return ()=>{
   stopped=true;clearInterval(timer);channel?.close();request?.abort();
   window.removeEventListener('storage',storage);window.removeEventListener('online',visibility);
   document.removeEventListener('visibilitychange',visibility);void audio.current?.close();
  };
 },[session,enabled]);
 return {rows,prefs,configure,mark,tone,blocked,volatile,live,checked,busy,failed,enabled,refresh:()=>run.current()};
}
const Hub=createContext<ReturnType<typeof useAlerts>|null>(null);
export function Notifications({session,children}:{session:Session|null;children:ReactNode}){
 return <Hub.Provider value={useAlerts(session)}>{children}</Hub.Provider>;
}
export function WatchAlerts(){
 const hub=useContext(Hub)!;
 const dialog=useRef<HTMLDialogElement>(null);
 const [round,reset]=useState(0);
 const count=hub.rows.filter(r=>r.active&&!r.read).length;
 if(!hub.enabled)return null;
 const close=()=>dialog.current?.close();
 return <>
  <button className="dsBell" aria-label="Notifications" aria-describedby="ncCount" title={count+' unread active alerts'}
    onClick={()=>{reset(n=>n+1);dialog.current?.showModal();hub.refresh()}}>
   <Bell/>{(!!count||hub.failed)&&<b aria-hidden>{count>99?'99+':count||'!'}</b>}
  </button>
  <span className="hzReader" id="ncCount" role="status">{count} unread active notifications{hub.failed?' · Refresh failed':''}</span>
  <dialog className="ncDrawer" ref={dialog} aria-label="Notifications">
   <NotificationHistory key={round} close={close}/>
  </dialog>
 </>;
}
export function NotificationHistory({close}:{close?:()=>void}){
 const {rows,prefs,configure,mark,tone,blocked,volatile,live,checked,busy,failed,refresh}=useContext(Hub)!;
 const [filter,select]=useState(prefs.unread?'Unread':close?'Active':'All');
 const [query,search]=useState(''),[options,settings]=useState(false);
 const pool=close?rows.filter(r=>r.active):rows;
 const visible=pool.filter(r=>(filter==='All'||(filter==='Active'?r.active:filter==='Unread'?!r.read:filter==='Read'?r.read:r.level===0))&&
  (r.vessel+' '+r.title+' '+(r.detail||'')).toLowerCase().includes(query.trim().toLowerCase()))
  .sort((a,b)=>Number(b.active)-Number(a.active)||a.level-b.level||Number(a.read)-Number(b.read)||b.seen-a.seen);
 const groups=new Map<string,Entry[]>();
 for(const r of visible){const key=prefs.group?r.vessel:'';if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(r)}
 const unread=visible.filter(r=>!r.read).map(r=>r.id);
 const current=rows.filter(r=>r.active);
 const emergency=current.filter(r=>r.level===0).length;
 const controls=<div className="ncTools">
   <button aria-label="Refresh notifications" title="Refresh" disabled={busy} onClick={refresh}><RefreshCw/></button>
   <button aria-label="Notification preferences" title="Preferences" aria-expanded={options} onClick={()=>settings(!options)}><Settings2/></button>
   {close&&<button aria-label="Close notifications" onClick={close}><X/></button>}
 </div>;
 return <div className={'nc '+(close?'ncMini':'ncPage')}>
  <div className="ncHead"><div><small><Radio/> OceanSafe　/　{close?'Inbox':'Activity'}</small>
    <h1>{close?'Notifications':'Notification history'}</h1></div>{controls}</div>
  <div className="ncSync" role="status"><i className={live&&!failed?'on':''}/>{failed?'Update incomplete':live?'Live updates':'30 s refresh'} · {checked?'Checked '+stamp(checked):failed?'Retry refresh':'Checking records…'}</div>
  {failed&&<p role="alert">Could not refresh all sources. {checked?'Some alerts may be out of date. ':''}Check your connection and retry.</p>}
  {volatile&&<p role="alert">Browser storage unavailable. Changes last for this session.</p>}
  {blocked&&<p role="alert">Sound is unavailable. Use Test sound in preferences to enable playback.</p>}
  <div className="ncGrid"><div>
   {options&&<section className="ncPrefs"><h2>Preferences</h2>
    <label><input type="checkbox" checked={prefs.group} onChange={e=>configure({...prefs,group:e.target.checked})}/>Group by vessel</label>
    <label><input type="checkbox" checked={prefs.unread} onChange={e=>configure({...prefs,unread:e.target.checked})}/>Show unread first when opening</label>
    <label>Sound for new alerts<select value={prefs.sound} onChange={e=>{configure({...prefs,sound:e.target.value as Settings['sound']});if(e.target.value!=='Off')void tone()}}>
      <option>Off</option><option value="Emergency">Emergencies only</option><option value="All">All notifications</option></select></label>
    <label>Volume · {prefs.volume}%<input aria-label="Volume" type="range" value={prefs.volume} onChange={e=>configure({...prefs,volume:Number(e.target.value)})}/></label>
    <button onClick={()=>void tone()}><Volume2/>Test sound</button>
    <p>Sounds play while OceanSafe is visible and your browser permits audio.</p>
   </section>}
   <div className="ncNav"><label><Search/><input type="search" aria-label="Search notifications" placeholder="Search vessels or alerts" value={query} onChange={e=>search(e.target.value)}/></label>
   <div className="ncFilters">{(close?['Active','Unread','Emergency']:['All','Active','Unread','Read','Emergency']).map(t=>
    <button key={t} aria-pressed={t===filter} onClick={()=>select(t)}>{t}</button>)}</div></div>
   <div className="ncRow"><span>{visible.length} {visible.length===1?'notification':'notifications'}</span>
    {!!unread.length&&<button onClick={()=>mark(unread,true)}><CheckCheck/>Mark shown as read</button>}</div>
   {!visible.length&&<div className="ncEmpty"><Inbox/>{!checked?(failed?'Notifications unavailable':'Checking records…'):pool.length?'No matching notifications':'No notifications yet'}</div>}
   {Array.from(groups,([vessel,entries])=><section className="ncGroup" key={vessel}>
    {vessel&&<h2><Ship/>{vessel}<small>{entries.length}</small></h2>}
    {entries.map(r=><article key={r.id} className={'ncCard ncL'+r.level+(r.read?' ncSeen':'')}>
     <div className="ncMeta">{r.level===0?<TriangleAlert/>:r.level===1?<Clock3/>:<Bell/>}{priority[r.level]}
      {!r.active&&<span>Past</span>}<time title={'First seen '+stamp(r.seen)}>{r.at?stamp(r.at):'Seen '+stamp(r.seen)}</time></div>
     {!vessel&&<small>{r.vessel}</small>}<h3>{r.title}</h3>
     {r.detail&&<p>{r.detail}</p>}
     <div className="ncRow">{r.active&&r.href?<a href={r.href} onClick={()=>{mark([r.id],true);close?.();window.scrollTo(0,0)}}>Open record <ArrowUpRight/></a>:<span>{r.active?'Record unavailable':'Previously reported'}</span>}
      <button onClick={()=>mark([r.id],!r.read)}>{r.read?<Check/>:<i/>}{r.read?'Mark unread':'Mark read'}</button></div>
    </article>)}
   </section>)}
  </div>
  {!close&&<aside className="ncSummary"><small><Radio/> Current activity</small>
    <strong>{current.filter(r=>!r.read).length}</strong><span>Unread active alerts</span>
    <div><TriangleAlert/>Emergencies<b>{emergency}</b></div>
    <div><Ship/>Vessels involved<b>{new Set(current.map(r=>r.vessel)).size}</b></div>
    <div><History/>Past notifications<b>{rows.length-current.length}</b></div>
    <p>Reading an alert leaves the operational task open. Emergency priority indicates an open search and rescue case.</p>
    <p>This browser keeps active alerts and up to 100 past notifications seen by this account. Past items have left the active feed.</p>
  </aside>}</div>
  {close&&<a className="ncLink" href="#notifications" onClick={()=>{close();window.scrollTo(0,0)}}><History/>Notification history<ChevronRight/></a>}
 </div>;
}

export function useWorkspaceAlerts(){return useContext(Hub)!}
