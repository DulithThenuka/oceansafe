import {useEffect,useState,useRef} from 'react';
import {ArrowUpRight,BookOpen,CalendarClock,ChevronRight,ClipboardCheck,Clock3,HeartPulse,LifeBuoy,RefreshCw,Send,Ship,TriangleAlert,Users,Utensils} from 'lucide-react';
import {request,type Vessel} from './api';
import {CaptainInbox} from './CaptainInbox';
import {BridgeMap} from './BridgeMap';
import type {Logged} from './voyageCsv';
import {CheckinSchedule} from './CheckinSchedule';
import {VoyageAssistance} from './VoyageAssistance';
import type {Session} from './main';
import './digitalBridge.css';

type Trip={id:string;origin:string;destination:string;departed_at:string;expected_at:string;arrived_at:string|null;
  waypoints:{latitude:number;longitude:number}[];reached_waypoint:number};
type Schedule={checkin_hours:number|null;due_at:string|null};
type State={trip?:Trip;rows:Logged[];schedule?:Schedule;reportError?:boolean;scheduleError?:boolean;refreshed:number};
const local=(date:string)=>new Date(date).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const duration=(value:number)=>{
  const minutes=Math.ceil(Math.abs(value)/60000);
  const days=Math.floor(minutes/1440),hours=Math.floor(minutes/60)%24;
  return [days?days+(days===1?' day':' days'):'',hours?hours+'h':'',!days?minutes%60+'m':''].filter(Boolean).join(' ');
};

export function DigitalBridge({vessel,session}:{vessel:Vessel;session:Session}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [tool,setTool]=useState<'schedule'|'support'>();
  function open(next:'schedule'|'support'){
    setTool(next);dialog.current?.showModal();
  }
  const [data,setData]=useState<State>();
  const [failed,fail]=useState(false);
  const [loading,load]=useState(true);
  const [version,refresh]=useState(0);
  const [reading,seek]=useState<string|null>(null);
  const [now,tick]=useState(Date.now);
  const [offline,disconnect]=useState(!navigator.onLine);
  const path='vessels/'+vessel.id;
  useEffect(()=>{
    const update=()=>{disconnect(!navigator.onLine);refresh(n=>n+1);};
    const lost=()=>disconnect(true);
    const timer=setInterval(()=>tick(Date.now()),15000);
    const poll=setInterval(()=>{if(!document.hidden&&navigator.onLine)update();},60000);
    const events=['online','observation-received','voyage-updated'];
    events.forEach(e=>window.addEventListener(e,update));
    window.addEventListener('offline',lost);
    return ()=>{clearInterval(timer);clearInterval(poll);events.forEach(e=>window.removeEventListener(e,update));window.removeEventListener('offline',lost);};
  },[]);
  useEffect(()=>{
    let active=true;
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),15000);
    const opts:RequestInit={signal:abort.signal,cache:'no-store'};
    async function read(){
      load(true);
      try{
        const trip=(await request<Trip[]>(path+'/voyages',opts)).find(t=>!t.arrived_at);
        const next:State={trip,rows:[],refreshed:Date.now()};
        if(trip){
          const [logs,schedule]=await Promise.allSettled([
            request<Logged[]>(path+'/checkins',opts),
            request<Schedule[]>(path+'/voyages/'+trip.id+'/checkin-schedule',opts)
          ]);
          if(logs.status==='fulfilled')next.rows=logs.value.filter(r=>r.voyageId===trip.id)
            .sort((a,b)=>Date.parse(b.entry.observedAt)-Date.parse(a.entry.observedAt));
          else next.reportError=true;
          if(schedule.status==='fulfilled')next.schedule=schedule.value[0];
          else next.scheduleError=true;
        }
        if(active){setData(next);fail(false);tick(Date.now());}
      }catch{if(active)fail(true);}
      finally{clearTimeout(timer);if(active)load(false);}
    }
    void read();
    return ()=>{active=false;clearTimeout(timer);abort.abort();};
  },[path,version]);
  const trip=data?.trip, schedule=data?.schedule;
  const link=trip?'#voyage/'+vessel.id+'/trip/'+trip.id:'#voyage';
  const due=schedule?.due_at?Date.parse(schedule.due_at)-now:null;
  const late=trip&&Date.parse(trip.expected_at)<now;
  const rows=data?.rows??[];
  const at=Math.max(0,rows.findIndex(r=>r.entry.id===reading));
  const report=rows[at]?.entry;
  const shortcuts=[
    {title:'Voyage log',href:link,Icon:BookOpen},{title:'Crew roster',href:'#crew',Icon:Users},
    {title:'Report outbox',href:'#outbox',Icon:Send},{title:'Assistance dispatch',href:'#dispatch',Icon:LifeBuoy},
    {title:'Food inventory',href:'#food-stock',Icon:Utensils},{title:'Medical inventory',href:'#medical-stock',Icon:HeartPulse}
  ];
  return <div className="digitalBridge">
    <div className="dbTitle">
      <div><span><Ship/> Captain’s bridge <i/> {vessel.registrationNumber}</span><h1>{vessel.vesselName}</h1></div>
      <div className="dbButtons">
        <button title="Refresh bridge" aria-label="Refresh bridge" disabled={loading} onClick={()=>refresh(n=>n+1)}><RefreshCw/></button>
        <a href="#hazards"><TriangleAlert/>Hazards</a>
        {trip&&!offline&&!failed&&<button className="dbSupport" onClick={()=>open('support')}><LifeBuoy/>Assistance</button>}
        {offline?<a className="dbMain" href="#outbox">Report outbox <Send/></a>:
        trip?<a className="dbMain" href={link+'/checkin'}>Record check-in <ArrowUpRight/></a>:
        data&&!failed&&<a className="dbMain" href="#readiness">Prepare voyage <ArrowUpRight/></a>}
      </div>
    </div>
    {trip&&due!==null&&due<=0&&!offline&&!failed&&<div className="dsUrgent" role="alert">
      <TriangleAlert/><div><strong>Check-in overdue by {duration(due)}</strong>
      <small>Due {local(schedule!.due_at!)} · Local time</small></div>
      <a href={link+'/checkin'}>Submit position <ArrowUpRight/></a>
    </div>}
    {(offline||failed)&&<div role="alert" className="dbBanner">{offline?'Offline. Use the report outbox.':'Voyage refresh failed. Try refreshing the bridge.'}
      {data&&' Last successful update '+new Date(data.refreshed).toLocaleString()+'.'}</div>}
    {data?.reportError&&<div role="alert" className="dbBanner">Check-in history unavailable. Refresh the bridge to retry.</div>}
    <dialog ref={dialog} className="dbDialog" aria-label={tool==='support'?'Assistance requests':'Scheduled check-ins'} onClose={()=>{setTool(undefined);refresh(n=>n+1);}}>
      <div className="dbBetween"><strong>{vessel.vesselName}</strong><button className="secondary" onClick={()=>dialog.current?.close()}>Close</button></div>
      {trip&&tool==='schedule'&&<CheckinSchedule key={trip.id} session={session} path={path+'/voyages/'+trip.id+'/checkin-schedule'}/>}
      {trip&&tool==='support'&&<VoyageAssistance key={trip.id} session={session} path={path+'/voyages/'+trip.id+'/assistance'} active/>}
      {!trip&&<p>This voyage is no longer active.</p>}
    </dialog>
    <div className="dbLayout">
      <div className="dbColumn">
        {trip&&data?<BridgeMap key={trip.id} plan={trip.waypoints||[]} rows={rows} at={at} seek={seek} unavailable={!!data.reportError}/>:
          <section className="dbCard dbPort"><div><small>Home harbor · {vessel.homeHarbor}</small>
            <h2 className={loading?'dsLoading':undefined}>{failed?'Voyage unavailable':loading?'Loading voyage…':'No active voyage'}</h2>
            {data&&!failed&&<a href="#readiness"><ClipboardCheck/> Review departure readiness <ArrowUpRight/></a>}</div></section>}
        {trip&&<section className="dbCard dbReadings">
          <div className="dbBetween"><h2>{at?'Earlier report':'Latest report'}</h2>{report&&<small>{local(report.observedAt)}</small>}</div>
          {report?<><div className="dbMetrics">
            <div><Users/> People aboard<strong>{report.peopleOnBoard}</strong></div>
            <div><Utensils/> Food portions<strong>{report.foodPortions}</strong></div>
            <div><HeartPulse/> Medical stores<p>{report.medicalStores||'No notes'}</p></div>
          </div>
          <details key={report.id}><summary>Captain’s log entry</summary><p>{report.logEntry||'No entry'}</p></details></>:
          data?.reportError?<p>Report data unavailable.</p>:<div className="dsFirst">
            <ClipboardCheck/><p>Record your first position to start the voyage track and report crew and supplies.</p>
            {!failed&&<a href={offline?'#outbox':link+'/checkin'}>{offline?'Report outbox':'First check-in'} <ArrowUpRight/></a>}</div>}
        </section>}
        <section className="dbCard dbLinks"><h2>On board</h2><div>{shortcuts.map(({title,href,Icon})=>
          <a key={href} href={href}><Icon/>{title}<ChevronRight/></a>)}</div></section>
      </div>
      <div className="dbColumn dbWatch">
        {trip&&<section className="dbCard dbPassage">
          <div className="dbBetween"><h2>Current voyage</h2><a href={link}>Open log <ArrowUpRight/></a></div>
          <div className="dbPorts"><strong>{trip.origin}</strong><i/><strong>{trip.destination}</strong></div>
          <div className="dbTimes"><div><small>Departed · Local</small>{local(trip.departed_at)}</div>
            <div><small>ETA · Local</small>{local(trip.expected_at)}</div></div>
          {late&&<p className="dbLate">ETA passed · Arrival unconfirmed</p>}
          {!!trip.waypoints?.length&&<div className="dbProgress">
            <progress value={trip.reached_waypoint??0} max={trip.waypoints.length} aria-label="Confirmed waypoints"/>
            <small>{trip.reached_waypoint??0} of {trip.waypoints.length} waypoints confirmed</small></div>}
        </section>}
        {trip&&<section className={'dbCard dbDue'+(due!==null&&due<=0?' dbBehind':'')}>
          <CalendarClock/><div><small>Next check-in</small>
            {data?.scheduleError?<strong role="alert">Schedule unavailable</strong>:due===null?<strong>{schedule?'Scheduling off':'No active schedule'}</strong>:
              <><strong>{due<=0?'Overdue by ':'Due in '}{duration(due)}</strong><small>{local(schedule!.due_at!)} · Local</small></>}
          </div>
          <button className="dbSchedule" disabled={offline||failed} onClick={()=>open('schedule')}>Manage schedule <ArrowUpRight/></button>
        </section>}
        <section className="dbInbox"><CaptainInbox/></section>
        <div className="dbSync"><Clock3/>{loading?'Refreshing voyage…':data?'Voyage loaded '+new Date(data.refreshed).toLocaleTimeString()+' · Local':'No voyage data'}</div>
      </div>
    </div>
  </div>;
}
