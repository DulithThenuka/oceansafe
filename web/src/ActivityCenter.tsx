import {useEffect,useState} from 'react';
import {ArrowUpRight,ArrowDownUp,CalendarDays,Download,History,RefreshCw,Ship,Users,Wrench,TriangleAlert,Package,LifeBuoy,MapPin,HandHelping,ChevronDown} from 'lucide-react';
import type {Session} from './main';
import './activity.css';

const icons={Voyage:Ship,'Check-in':MapPin,Crew:Users,Maintenance:Wrench,Hazard:TriangleAlert,Emergency:LifeBuoy,Supplies:Package,Assistance:HandHelping};
type Vessel={id:string;vessel_name:string;registration_number:string};
type Trip={id:string;vessel_id:string;origin:string;destination:string;departed_at:string;arrived_at:string|null};
type EventRow={vessel_id:string;trip_id:string|null;at_time:string;kind:keyof typeof icons;title:string;detail:string;source:string;record_id:string;related_id:string|null};
type Feed={account:string;vessels:Vessel[];trips:Trip[];events:EventRow[];truncated:boolean};
const day=(stamp:string)=>new Date(stamp).toISOString().slice(0,10);
const time=(stamp:string)=>new Date(stamp).toISOString().slice(11,19);
const date=(stamp:string)=>new Date(stamp).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function link(e:EventRow,manager:boolean,trip?:Trip){
 const base='#voyage/'+e.vessel_id+(trip?'/trip/'+trip.id:'');
 switch(e.source){
  case 'crew':return '#crew/'+e.vessel_id+'/'+e.record_id;
  case 'repair':return '#repairs/'+e.record_id;
  case 'search':return '#search/'+e.record_id;
  case 'report':return '#hazards/'+e.record_id;
  case 'warning':return manager?'#fleet/warning/'+e.related_id:'#hazards/'+e.record_id+'/delivery/'+e.related_id;
  case 'request':return manager?'#replay/'+e.trip_id:base+'/request/'+e.record_id;
  default:return manager?'#fleet/'+(trip?.arrived_at?'arrival':'trip')+'/'+e.trip_id:base;
 }
}
function cell(value:string){
 const safe=/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value)?"'"+value:value;
 return '"'+safe.replaceAll('"','""')+'"';
}
export default function ActivityCenter({session,initial}:{session:Session;initial?:string}){
 const [feed,set]=useState<Feed>(),[error,fail]=useState(false),[tick,refresh]=useState(0);
 const [vessel,choose]=useState(initial||''),[voyage,select]=useState(''),[kind,filter]=useState('');
 const [from,start]=useState(''),[to,end]=useState(''),[asc,sort]=useState(false),[limit,more]=useState(40);
 const invalid=!!from&&!!to&&from>to;
 useEffect(()=>{
  if(invalid)return;
  let alive=true;
  const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),30000);
  const params=new URLSearchParams();
  if(from)params.set('from',from);
  if(to)params.set('to',to);
  set(undefined);fail(false);
  fetch('/api/v1/activity?'+params,{cache:'no-store',signal:ctl.signal}).then(async res=>{
   if(res.status===401)location.assign('/login');
   if(!res.ok)throw Error();
   const data:Feed=await res.json();
   if(data.account!==session.username){location.reload();return}
   if(alive)set(data);
  }).catch(()=>{if(alive)fail(true)}).finally(()=>clearTimeout(timeout));
  return ()=>{alive=false;ctl.abort();clearTimeout(timeout)};
 },[from,to,tick,session.username,invalid]);
 useEffect(()=>more(40),[from,to,vessel,voyage,kind,asc]);
 const ships=new Map(feed?.vessels.map(v=>[v.id,v]));
 const trips=new Map(feed?.trips.map(t=>[t.id,t]));
 const selected=trips.get(voyage);
 const missing=!!feed&&!!((vessel&&!ships.has(vessel))||(voyage&&!selected));
 const rows=(invalid||missing?[]:feed?.events||[]).filter(e=>{
  if(vessel&&vessel!==e.vessel_id)return false;
  if(!selected)return true;
  if(e.trip_id)return selected.id===e.trip_id;
  const when=Date.parse(e.at_time);
  return selected.vessel_id===e.vessel_id&&when>=Date.parse(selected.departed_at)&&(!selected.arrived_at||when<=Date.parse(selected.arrived_at));
 });
 const events=rows.filter(e=>!kind||e.kind===kind);
 if(asc)events.reverse();
 function focus(id:string){choose(id);select('')}
 function reset(){focus('');filter('');start('');end('');sort(false)}
 const association=(e:EventRow)=>e.trip_id?'Voyage record':selected?'During voyage':'Vessel record';
 function download(){
  const lines=[['Time (UTC)','Vessel','Registration','Category','Event','Details','Association','Voyage ID','Record ID','Delivery ID','OceanSafe route'],...events.map(e=>{
   const v=ships.get(e.vessel_id)!;
   return [new Date(e.at_time).toISOString(),v.vessel_name,v.registration_number,e.kind,e.title,e.detail,association(e),e.trip_id||'',e.record_id,e.related_id||'',link(e,session.fleetManager,trips.get(e.trip_id||''))];
  })];
  const blob=new Blob(['\uFEFF'+lines.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='OceanSafe-Activity-'+day(new Date().toISOString())+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 }
 const counts=Object.keys(icons).map(name=>({name,n:rows.filter(e=>e.kind===name).length})).filter(x=>x.n).sort((a,b)=>b.n-a.n);
 const current=ships.get(vessel);
 return <div className="ac9">
  <div className="acHead">
   <div><small><History/> Operations · UTC</small><h1>Activity center</h1>
   <p>{current?current.vessel_name+' · '+current.registration_number:session.shipboard?'Assigned vessel':'Fleet history'}</p></div>
   <div><button title="Refresh activity" aria-label="Refresh activity" onClick={()=>refresh(tick+1)}><RefreshCw/></button>
    <button className="acExport" disabled={!events.length||feed?.truncated||invalid} onClick={download}><Download/>Export CSV</button></div>
  </div>
  <div className="acFilters">
   <label>Vessel<select value={vessel} onChange={e=>focus(e.target.value)}><option value="">All accessible vessels</option>
    {feed?.vessels.map(v=><option key={v.id} value={v.id}>{v.vessel_name} · {v.registration_number}</option>)}</select></label>
   <label>Voyage<select value={voyage} onChange={e=>{select(e.target.value);if(e.target.value)choose(trips.get(e.target.value)!.vessel_id)}}>
    <option value="">All voyages</option>{feed?.trips.filter(t=>!vessel||t.vessel_id===vessel).map(t=><option value={t.id} key={t.id}>{!vessel?ships.get(t.vessel_id)?.vessel_name+' · ':''}{t.origin} → {t.destination} · {date(t.departed_at)} {time(t.departed_at).slice(0,5)}</option>)}</select></label>
   <label>Event<select value={kind} onChange={e=>filter(e.target.value)}><option value="">All events</option>{Object.keys(icons).map(k=><option key={k}>{k}</option>)}</select></label>
   <label>From (UTC)<input type="date" value={from} onChange={e=>start(e.target.value)}/></label>
   <label>Through (UTC)<input type="date" value={to} onChange={e=>end(e.target.value)}/></label>
   <button onClick={reset}>Reset</button>
  </div>
  {invalid?<p role="alert">Choose an end date on or after the start date.</p>:error?<p role="alert">Activity could not load. Check your connection and refresh.</p>:!feed?<p role="status">Loading activity…</p>:missing?<p role="alert">Record unavailable. Reset filters to see accessible records.</p>:<>
   {feed.truncated&&<p role="alert">Showing only the 5,000 latest events in this date range. Narrow the dates to enable a complete export.</p>}
   <div className="acBody">
    <div className="acFeed">
     <div className="acTop"><h2>Timeline <span aria-live="polite">{events.length}</span></h2><button onClick={()=>sort(!asc)}><ArrowDownUp/>{asc?'Oldest first':'Newest first'}</button></div>
     {!events.length&&<p>No matching activity. Try another date range or reset the filters.</p>}
     {events.slice(0,limit).map((e,i)=>{
      const v=ships.get(e.vessel_id)!,t=trips.get(e.trip_id||''),Icon=icons[e.kind];
      return <div key={[e.record_id,e.title,e.at_time,e.related_id,i].join(':')}>
       {(!i||day(e.at_time)!==day(events[i-1].at_time))&&<h3><CalendarDays/>{date(e.at_time)}</h3>}
       <details className={'acEvent k'+e.kind}>
        <summary><time dateTime={e.at_time}>{time(e.at_time)}</time><i><Icon/></i>
         <span><strong>{e.title}</strong><small>{v.vessel_name} · {e.kind}{selected&&!e.trip_id?' · During voyage':''}</small></span><ChevronDown/></summary>
        <div><p>{e.detail}</p><small>{v.registration_number} · {association(e)}{t?' · '+t.origin+' → '+t.destination:''}</small>
        <div className="acActions"><a href={link(e,session.fleetManager,t)}>Open {e.source==='trip'&&e.kind==='Check-in'?'voyage log':session.fleetManager&&e.source==='request'?'voyage replay':'record'} <ArrowUpRight/></a>
        {!vessel&&<button onClick={()=>focus(v.id)}>View vessel</button>}
        {t&&!selected&&<button onClick={()=>{choose(v.id);select(t.id)}}>View voyage</button>}</div></div>
       </details>
      </div>
     })}
     {limit<events.length&&<button onClick={()=>more(limit+40)}>Show more events</button>}
    </div>
    <aside>
     <div className="acPhoto"><Ship/><h2>{current?.vessel_name||'Fleet activity'}</h2><span>{selected?selected.origin+' → '+selected.destination:rows.length+(rows.length===1?' event':' events')+(current?'':' · '+new Set(rows.map(e=>e.vessel_id)).size+' vessel'+(new Set(rows.map(e=>e.vessel_id)).size===1?'':'s'))}</span></div>
     <div className="acStats"><h2>Event breakdown</h2>
      {counts.map(({name,n})=><button key={name} aria-pressed={kind===name} onClick={()=>filter(kind===name?'':name)}><span>{name}<b>{n}</b></span><i><i style={{width:100*n/counts[0].n+'%'}}/></i></button>)}
      <p>Times and inclusive dates use UTC. Expand an event to open its source.</p>
      {selected&&<p>“During voyage” means the vessel and time match. The source has no voyage ID.</p>}
      <p>Only records available to your role are included.</p>
     </div>
    </aside>
   </div>
  </>}
 </div>
}
