import {useEffect,useState,type RefObject} from 'react';
import * as L from 'leaflet';
import type {Hazard} from './Hazards';
import {routeLine} from './RouteEditor';

type Leg={voyage_id:string;vessel_name:string;start_no:number;end_no:number;start_lat:number;start_lon:number;
  end_lat:number;end_lon:number;miles:number};

export function HazardLegs({report,map}:{report:Hazard;map:RefObject<L.Map|null>}){
  const [rows,setRows]=useState<Leg[]|null>(null),[error,setError]=useState('');
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    setRows(null);setError('');
    (async()=>{
      try{
        const response=await fetch('/api/v1/hazards/'+report.id+'/route-matches',{signal:controller.signal,cache:'no-store'});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw Error();
        const data:Leg[]=await response.json();
        if(active)setRows(data);
      }catch{if(active)setError('Could not load affected routes.');}
      finally{clearTimeout(timer);}
    })();
    return ()=>{active=false;clearTimeout(timer);controller.abort();};
  },[report.id,revision]);
  useEffect(()=>{
    const view=map.current;
    if(!view || !rows)return;
    const group=L.layerGroup().addTo(view);
    const centre:L.LatLngTuple=[report.latitude,report.longitude];
    const bounds=L.latLngBounds([centre]);
    L.circle(centre,{radius:25*1852,color:'#af411d',fillOpacity:0.06}).addTo(group);
    for(const leg of rows){
      const line=routeLine([{latitude:leg.start_lat,longitude:leg.start_lon},{latitude:leg.end_lat,longitude:leg.end_lon}]);
      const shift=360*Math.round((report.longitude-(line[0][1]+line[1][1])/2)/360);
      line.forEach(p=>{p[1]+=shift;bounds.extend(p);});
      const label=document.createElement('span');label.textContent=leg.vessel_name+' · Waypoints '+leg.start_no+' → '+leg.end_no;
      L.polyline(line,{color:'#af411d',weight:5}).bindTooltip(label).addTo(group);
    }
    view.fitBounds(bounds,{padding:[30,30],maxZoom:9});
    return ()=>{group.remove();};
  },[map,report.latitude,report.longitude,rows]);
  return <section><div className="heading"><h3>Voyage hazard assessment</h3><button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh assessment</button></div>
    <p>{report.details}</p>{error?<p role="alert">{error}</p>:!rows?<p>Checking remaining routes…</p>:<>
    {rows.length?<><p>Closest matching leg on each voyage within 25 NM.</p><ul>{rows.map(r=><li key={r.voyage_id}>{r.vessel_name} · Waypoints {r.start_no} → {r.end_no} · {r.miles.toFixed(2)} NM from report</li>)}</ul>
    <a href={'#hazards/'+report.id}>Review vessels and issue warning</a></>:<p>No remaining route on another active voyage matches this report.</p>}</>}</section>;
}
