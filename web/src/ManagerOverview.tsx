import {useEffect,useRef,useState} from 'react';
import * as L from 'leaflet';

type Vessel={vessel_name:string;registration_number:string;status:string;harbor:string;
  latitude:number|null;longitude:number|null;observed_at:string|null;people_on_board:number|null;
  roster_count:number;origin:string|null;destination:string|null;departed_at:string|null;
  expected_at:string|null;arrived_at:string|null;food_portions:number|null;supply_at:string|null;medical_requests:number};
type Incident={id:string;source:string;recipient:string|null;latitude:number;longitude:number;
  observed_at:string;decision:string;closed_at:string|null;acknowledged_at:string|null;open_actions:number};
type Summary={vessels:Vessel[];incidents:Incident[]};
const time=(s:string)=>new Date(s).toLocaleString();

function Positions({summary}:{summary:Summary}){
  const canvas=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const fitted=useRef(false);
  useEffect(()=>{
    if(!canvas.current)return;
    const view=L.map(canvas.current).setView([7,80],6);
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
  const [data,setData]=useState<Summary|null>(null);
  const [version,refresh]=useState(0);
  const [error,setError]=useState('');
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
  return <><section className="hero"><p className="region">Fleet Manager · Read-only</p><h1>Fleet overview</h1>
    <p>Voyages, crew counts, supplies and reviewed incidents across the fleet.</p></section>
    <section className="panel"><div className="heading"><h2>Fleet status</h2><button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh overview</button></div>
    {error && <p role="alert">{error}</p>}{!data && !error && <p>Loading fleet…</p>}
    {data && <><Positions summary={data}/><p>Teal marks last reported vessel positions. Red marks issued warnings.</p>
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
    </section></>;
}
