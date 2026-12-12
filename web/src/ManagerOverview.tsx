import {useEffect,useRef,useState} from 'react';
import {CompletedVoyages,type HistoryFilter} from './CompletedVoyages';
import {ManagerVoyageDetail} from './ManagerVoyageDetail';
import * as L from 'leaflet';

type Vessel={vessel_name:string;registration_number:string;status:string;harbor:string;
  latitude:number|null;longitude:number|null;observed_at:string|null;people_on_board:number|null;
  roster_count:number;origin:string|null;destination:string|null;departed_at:string|null;
  expected_at:string|null;arrived_at:string|null;food_portions:number|null;supply_at:string|null;medical_requests:number};
type Incident={id:string;source:string;recipient:string|null;latitude:number;longitude:number;
  observed_at:string;decision:string;closed_at:string|null;acknowledged_at:string|null;open_actions:number};
type ActiveVoyage={route_warnings:number;last_route_delta:number|null;id:string;vessel_name:string;destination:string;expected_at:string;
  last_position:string|null;due_at:string|null;awaiting_since:string|null;pending_count:number;oldest_warning:string|null};
type Summary={vessels:Vessel[];incidents:Incident[];activeVoyages:ActiveVoyage[]};
const time=(s:string)=>new Date(s).toLocaleString();

function ActiveVoyages({voyages,pendingOnly,setPendingOnly,open}:{voyages:ActiveVoyage[];pendingOnly:boolean;
  setPendingOnly:(value:boolean)=>void;open:(id:string,warnings?:boolean)=>void}) {
  const visible=pendingOnly ? voyages.filter(v=>v.awaiting_since!==null) : voyages;
  return <section aria-labelledby="activeVoyages"><div className="heading"><h2 id="activeVoyages">Active voyages</h2>
    <label>Show <select value={pendingOnly?'pending':'all'} onChange={e=>setPendingOnly(e.target.value==='pending')}>
      <option value="all">All active voyages</option><option value="pending">Awaiting response</option>
    </select></label></div>
    {visible.length===0 ? <p>{pendingOnly?'No active voyages are awaiting a response.':'No active voyages.'}</p> :
      <div className="scroll"><table aria-label="Active voyages"><thead><tr>
        {['Vessel','Destination','Latest ETA','Last position reported','Next check-in due','Shore request','Warning acknowledgments'].map(s=><th scope="col" key={s}>{s}</th>)}
      </tr></thead><tbody>{visible.map(v=><tr key={v.id}><th scope="row">{v.vessel_name}<br/><button className="secondary" aria-label={'View voyage for '+v.vessel_name} onClick={()=>open(v.id)}>View voyage</button></th>
        <td>{v.destination}</td><td>{time(v.expected_at)}
          {v.route_warnings>0 && <div>{v.route_warnings} open route warning(s)</div>}
          {v.last_route_delta!=null && <div>Last approved reroute · {v.last_route_delta>0?'+':''}{v.last_route_delta} min</div>}</td>
        <td>{v.last_position?time(v.last_position):'Awaiting first check-in'}</td>
        <td>{v.due_at?time(v.due_at):'Scheduling off'}</td>
        <td>{v.awaiting_since?'Awaiting response since '+time(v.awaiting_since):'No pending request'}</td>
        <td>{v.pending_count>0 ? <><button className="secondary" aria-label={v.pending_count+' pending warnings for '+v.vessel_name}
          onClick={()=>open(v.id,true)}>{v.pending_count} pending</button>
          {v.oldest_warning && <div>Oldest issued · {time(v.oldest_warning)}</div>}</> : '0 pending'}</td>
      </tr>)}</tbody></table></div>}
  </section>;
}

function Positions({summary}:{summary:Summary}){
  const canvas=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const fitted=useRef(false);
  useEffect(()=>{
    if(!canvas.current)return;
    const view=L.map(canvas.current,{zoomAnimation:false}).setView([7,80],6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(view);
    map.current=view;return ()=>{view.remove();map.current=null;};
  },[]);
  useEffect(()=>{
    if(!map.current)return;
    const view=map.current, layer=L.layerGroup().addTo(view), bounds=L.latLngBounds([]);
    function point(lat:number,lon:number,label:string,color:string){
      const caption=document.createElement('span');caption.textContent=label;
      L.circleMarker([lat,lon],{radius:7,color,fillOpacity:0.8}).bindPopup(caption).addTo(layer);
      bounds.extend([lat,lon]);
    }
    for(const v of summary.vessels)if(v.latitude!==null && v.longitude!==null && v.observed_at)
      point(v.latitude,v.longitude,v.vessel_name+' · '+time(v.observed_at),'#146766');
    for(const i of summary.incidents)if(i.decision==='Issued' && !i.closed_at)point(i.latitude,i.longitude,'Issued warning · '+i.source+' · '+time(i.observed_at),'#ac372c');
    if(!fitted.current && bounds.isValid()){view.fitBounds(bounds,{padding:[30,30],maxZoom:10});fitted.current=true;}
    return ()=>{layer.remove();};
  },[summary]);
  return <div ref={canvas} className="mapCanvas" aria-label="Vessel positions and issued warnings"/>;
}

export function ManagerOverview(){
  const [completed,setCompleted]=useState(false);
  const [historyFilter,setHistoryFilter]=useState<HistoryFilter>({from:'',to:'',group:'all'});
  const [historyVessel,setHistoryVessel]=useState('');
  const [selected,setSelected]=useState<{id:string;warnings:boolean}|null>(null);
  function open(id:string,warnings=false){setSelected({id,warnings});}
  const [pendingOnly,setPendingOnly]=useState(false);
  const [data,setData]=useState<Summary|null>(null);
  const [version,refresh]=useState(0);
  const [error,setError]=useState('');
  const awaitingResponses=data?.activeVoyages.filter(v=>v.awaiting_since!==null).length ?? 0;
  const pendingWarnings=data?.activeVoyages.reduce((total,v)=>total+v.pending_count,0) ?? 0;
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try{
        const res=await fetch('/api/v1/manager/overview',{signal:controller.signal});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw new Error();
        const summary:Summary=await res.json();
        if(!controller.signal.aborted){setData(summary);setError('');}
      }catch{if(!controller.signal.aborted)setError('Could not refresh the fleet overview.');}
    }
    void load();const timer=setTimeout(()=>refresh(v=>v+1),30000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[version]);
  if(selected)return <ManagerVoyageDetail key={selected.id} id={selected.id} initialPending={selected.warnings} completed={completed} back={()=>{
    setSelected(null);refresh(v=>v+1);
  }}/>;
  return <div className="managerDashboard"><section className="hero managerHero"><p className="region">Fleet Manager · Read-only</p><h1>Fleet overview</h1>
    <p>Voyages, crew counts, supplies and reviewed incidents across the fleet.</p><span className="managerLive">Operations view · refreshes every 30 seconds</span></section>
    <section className="managerMetrics" aria-label="Fleet at a glance">
      <div><span>Registered vessels</span><strong>{data ? data.vessels.length : '—'}</strong></div>
      <div><span>Active voyages</span><strong>{data ? data.activeVoyages.length : '—'}</strong></div>
      <div><span>Awaiting response</span><strong>{data ? awaitingResponses : '—'}</strong></div>
      <div><span>Pending warning acknowledgments</span><strong>{data ? pendingWarnings : '—'}</strong></div>
    </section>
    <section className="panel"><div className="heading"><h2>Fleet status</h2><button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh overview</button></div>
    {error && <p role="alert">{error}</p>}{!data && !error && <p>Loading fleet…</p>}
    {data && <><label>Voyage list<select value={completed?'completed':'active'} onChange={e=>setCompleted(e.target.value==='completed')}>
      <option value="active">Active voyages</option><option value="completed">Completed voyages</option>
    </select></label>
    {completed ? <CompletedVoyages revision={version} vessel={historyVessel} choose={id=>{setHistoryVessel(id);setHistoryFilter({...historyFilter,group:'all'});}} filter={historyFilter} change={setHistoryFilter} open={open}/> : <ActiveVoyages voyages={data.activeVoyages} pendingOnly={pendingOnly} setPendingOnly={setPendingOnly} open={open}/> }<Positions summary={data}/><p>Teal marks last reported vessel positions. Red marks issued warnings.</p>
      {!data.vessels.length ? <p>No registered vessels.</p> : <div className="scroll"><table><thead><tr>
        {['Vessel','Latest voyage','Last position','Crew','Supplies'].map(s=><th key={s}>{s}</th>)}
      </tr></thead><tbody>{data.vessels.map(v=><tr key={v.registration_number}>
        <th scope="row">{v.vessel_name}<br/><small>{v.registration_number} · {v.harbor}</small></th>
        <td>{v.departed_at ? <>{v.origin} → {v.destination}<br/>{v.arrived_at?'Arrived '+time(v.arrived_at):'At sea · ETA '+time(v.expected_at!)}</> : 'No recorded voyage'}</td>
        <td>{v.observed_at ? <>{v.latitude}°, {v.longitude}°<br/>{time(v.observed_at)}</> : 'Awaiting first check-in'}</td>
        <td>{v.roster_count} signed aboard<br/>{v.people_on_board===null?'No reported headcount':v.people_on_board+' at last check-in'}</td>
        <td>{v.food_portions===null?'Food quantity unreported':v.food_portions+' food portions'}{v.supply_at && <><br/>{time(v.supply_at)}</>}<br/>{v.medical_requests} open medical supply requests</td>
      </tr>)}</tbody></table></div>}
      <h2>Reviewed incidents</h2>{!data.incidents.length ? <p>No reviewed incidents.</p> : <div className="scroll"><table><thead><tr>
        {['Reported by','Observed','Status','Recipient','Open actions'].map(s=><th key={s}>{s}</th>)}
        </tr></thead><tbody>{data.incidents.map(i=><tr key={i.id}><th scope="row">{i.source}</th>
          <td>{time(i.observed_at)}<br/>{i.latitude}°, {i.longitude}°</td>
          <td>{i.closed_at?'Closed · '+time(i.closed_at):i.decision==='Dismissed'?'Dismissed':i.acknowledged_at?'Acknowledged':'Awaiting acknowledgment'}</td><td>{i.recipient || '—'}</td><td>{i.open_actions}</td>
        </tr>)}</tbody></table></div>}</>}
    </section></div>;
}
