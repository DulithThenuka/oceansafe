import {reduced} from './motion';
import {useEffect,useState} from 'react';
import {ArrowUpRight,Box,Compass,Cog,HeartPulse,RefreshCw,Users,Utensils,Wrench} from 'lucide-react';
import {request,type Vessel} from './api';
import type {Session} from './main';
import type {Logged} from './voyageCsv';
import {TwinRecords} from './TwinRecords';
import {sections} from './vesselModel';
import './vesselCenter.css';

type Summary={vessel_id:string;vessel_type:string;vessel_name:string;registration_number:string;harbor:string;status:string;roster_count:number;
 latitude:number|null;longitude:number|null;observed_at:string|null;people_on_board:number|null};
type Repair={id:string;vessel_id:string;description:string;status:string;overdue:boolean;due_on:string|null};
type Food={id:string;aboard:number;available:number;reserved:number;in_transit:number;at:string|null};
type Batch={id:string;batch_id:string|null;code:string;boxes:number;available:number;expiry:string;days_left:number};
type Member={department:string;signed_off_at:string|null};
function reveal(selector:string){
 if(matchMedia('(max-width:970px)').matches){
   requestAnimationFrame(()=>document.querySelector(selector)?.scrollIntoView({block:'nearest',behavior:reduced()?'instant':'smooth'}))
 }
}
const icons=[Cog,Users,Utensils,HeartPulse,Compass,Wrench];
const when=(d?:string|null)=>d?new Date(d).toLocaleString():'No report';
function useData<T,>(path:string,tick:number){
 const [data,save]=useState<T>(),[error,fail]=useState(false),[busy,load]=useState(false);
 useEffect(()=>{
  if(!path)return;
  load(true);
  const c=new AbortController(),opts={signal:c.signal,cache:'no-store' as const};
  let active=true;
  const timer=setTimeout(()=>c.abort(),15000);
  async function get(){
   if(!path.startsWith('/'))return request<T>(path,opts);
   const response=await fetch('/api/v1'+path,opts);
   if(response.status===401)location.assign('/login');
   if(!response.ok)throw Error();
   return response.json() as Promise<T>;
  }
  get().then(rows=>{if(active){save(rows);fail(false)}}).catch(()=>{if(active)fail(true)}).finally(()=>{clearTimeout(timer);if(active)load(false)});
  return ()=>{active=false;clearTimeout(timer);c.abort()}
 },[path,tick]);
 return {data,error,busy};
}
function Metric({label,value}:{label:string;value?:string|number|null}){
 return <div className="viMetric"><span>{label}</span><strong>{value??'—'}</strong></div>
}
function Inspector({v,summary,n,tick,refresh}:{v:Vessel;summary?:Summary;n:number;tick:number;refresh:()=>void}){
 const path='vessels/'+v.id;
 const crew=useData<Member[]>(summary?'':path+'/crew',tick);
 const logs=useData<Logged[]>(summary?'':path+'/checkins',tick);
 const food=useData<Food[]>('/food-stock',tick),med=useData<Batch[]>('/medical-stock',tick);
 const repairs=useData<{rows:Repair[]}>('/repairs',tick);
 const roster=crew.data?.filter(m=>!m.signed_off_at);
 const last=logs.data?.[0]?.entry,stamp=summary?.observed_at??last?.observedAt;
 const lat=summary?.latitude??last?.latitude,lon=summary?.longitude??last?.longitude;
 const stock=food.data?.find(r=>r.id===v.id);
 const batches=med.data?.filter(r=>r.id===v.id&&r.batch_id);
 const jobs=repairs.data?.rows.filter(r=>r.vessel_id===v.id);
 const open=jobs?.filter(j=>j.status!=='Verified');
 const busy=crew.busy||logs.busy||food.busy||med.busy||repairs.busy;
 const Icon=icons[n];
 const link=['#repairs',summary?'#fleet':'#crew','#food-stock','#medical-stock',summary?'#fleet':'#voyage/'+v.id,'#repairs'][n];
 const failed=[repairs.error,crew.error||logs.error,food.error,med.error,logs.error,repairs.error][n];
 const loading=[!jobs,!summary&&(!roster||!logs.data),!food.data,!batches,!summary&&!logs.data,!jobs][n];
 return <aside className="viInspect">
  <div className="viLine"><span className="viKicker">Section 0{n+1} / 06</span><button disabled={busy} aria-label="Refresh vessel records" onClick={refresh}><RefreshCw/></button></div>
  <div className="viLine viName"><Icon/><h2>{sections[n]}</h2></div>
  <div className="viRecords" key={n} aria-live="polite">
   {failed?<p role="alert">Could not refresh this section. Check the connection and retry.</p>:loading?<p>Loading records…</p>:<>
    {n===0&&<>
      <p>Engine telemetry is unavailable. Review manually linked equipment and repairs below.</p>
      <div className="viPair"><Metric label="Registry status" value={v.status}/><Metric label="Open vessel repairs" value={open?.length}/></div>
      <p>Repair counts cover the entire vessel. Select Maintenance to review each record.</p>
    </>}
    {n===1&&<>
      <div className="viPair"><Metric label="Signed aboard" value={summary?.roster_count??roster?.length}/><Metric label="Last headcount" value={summary?.people_on_board??last?.peopleOnBoard}/></div>
      <p>Last check-in · {when(stamp)}</p>
      {roster&&[...new Set(roster.map(m=>m.department))].map(d=><div className="viRow" key={d}>{d}<b>{roster.filter(m=>m.department===d).length}</b></div>)}
      {summary&&<p>Manager view shows crew totals only.</p>}
    </>}
    {n===2&&(stock?<><div className="viPair"><Metric label="Available portions" value={stock.available}/><Metric label="Recorded aboard" value={stock.aboard}/></div>
     <div className="viRow">Reserved<b>{stock.reserved}</b></div><div className="viRow">In transit<b>{stock.in_transit}</b></div>
     <p>{stock.at?'Last physical count · '+when(stock.at):'No physical count. Balances include confirmed deliveries.'}</p></>:<p>No food record for this vessel.</p>)}
    {n===3&&(batches?.length?<><div className="viPair"><Metric label="Available boxes" value={batches.reduce((sum,b)=>sum+(b.days_left>=0?b.available:0),0)}/><Metric label="Bandage batches" value={batches.length}/></div>
     {batches.map(b=><div className="viRow" key={b.batch_id}><span>{b.code}<small>{b.days_left<0?'Expired':'Expires'} · {b.expiry}</small></span><b>{b.boxes} aboard</b></div>)}<p>Available boxes exclude expired and reserved stock.</p></>:<p>No bandage batches recorded.</p>)}
    {n===4&&<>
     <Metric label="Last reported position" value={lat!=null&&lon!=null?lat.toFixed(4)+'°, '+lon.toFixed(4)+'°':'No check-in'}/>
     {stamp&&<p>{when(stamp)}</p>}
     <p>The model shows a wheelhouse, radar mast and antennas. Equipment diagnostics are unavailable. Positions come from vessel check-ins.</p>
    </>}
    {n===5&&<><div className="viPair"><Metric label="Open repairs" value={open?.length}/><Metric label="Overdue" value={open?.filter(r=>r.overdue).length}/></div>
     {!jobs?.length&&<p>No repair records.</p>}
     {jobs?.map(r=><a className="viRow" key={r.id} href={'#repairs/'+r.id}><span>{r.description}<small>{r.overdue?'Overdue · ':''}{r.status}{r.due_on?' · '+r.due_on:''}</small></span><ArrowUpRight/></a>)}
    </>}
   </>}
  </div>
  <button className="viReturn" onClick={()=>reveal(".viStage")}>Back to model</button>
  <a className="viGo" href={link}>{['View maintenance',summary?'Fleet overview':'Crew roster','Food inventory','Medical inventory',summary?'Fleet overview':'Voyage log','Maintenance board'][n]}<ArrowUpRight/></a>
 </aside>
}
export default function VesselCenter({session,vessels,ready,error,initial,section}:{section?:string;initial?:string;session:Session;vessels:Vessel[];ready:boolean;error:string}){
 const [id,choose]=useState(initial??''),[n,pick]=useState(section==="food"?2:section==="medical"?3:section==="maintenance"?5:4),[tick,reload]=useState(0);
 const refresh=()=>reload(t=>t+1);
 function inspect(i:number){pick(i);reveal(".viInspect")}
 const manager=useData<{vessels:Summary[]}>(session.fleetManager?'/manager/overview':'',tick);
 const rows=session.fleetManager?manager.data?.vessels:vessels;
 const fleet:Vessel[]=session.fleetManager?(manager.data?.vessels||[]).filter(r=>r.vessel_id).map(r=>({id:r.vessel_id,vesselName:r.vessel_name,registrationNumber:r.registration_number,homeHarbor:r.harbor,status:r.status,vesselType:r.vessel_type})):vessels;
 const v=id?fleet.find(row=>row.id===id):fleet[0];
 if(id&&rows&&!v&&(ready||manager.data))return <p role="alert">Vessel unavailable. <a href="#vessel-3d">View available vessels</a></p>;
 if(manager.error||(!session.fleetManager&&error&&!ready))return <section className="panel">Fleet unavailable. <button onClick={()=>session.fleetManager?refresh():location.reload()}>Retry</button></section>;
 if(!v)return <section className="panel">{session.fleetManager?!rows?'Loading fleet…':rows.length?'Rebuild the OceanSafe API to load vessel IDs.':'No registered vessels.':ready?'No assigned vessel.':'Loading vessels…'}</section>;
 return <div className="vi">
  <div className="viHead">
   <div><span className="viKicker"><Box/> Digital twin 2.0</span><h1>{v.vesselName}</h1><p>{v.registrationNumber}　·　{v.homeHarbor}</p></div>
   {fleet.length>1&&<label>Vessel<select value={v.id} onChange={e=>choose(e.target.value)}>{fleet.map(r=><option key={r.id} value={r.id}>{r.vesselName} · {r.registrationNumber}</option>)}</select></label>}
  </div>
  <TwinRecords key={v.id} kind={v.vesselType} session={session} id={v.id} n={n} inspect={inspect} refresh={refresh} tick={tick}>
   <Inspector key={v.id} v={v} summary={manager.data?.vessels.find(r=>r.vessel_id===v.id)} n={n} tick={tick} refresh={refresh}/></TwinRecords>
  <p className="viNote">Illustrative vessel layout and water. Orange indicates linked open repairs. No hardware sensors connected.</p>
 </div>
}
