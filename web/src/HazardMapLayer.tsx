import {useEffect, useMemo, useRef, useState, type RefObject} from 'react';
import * as L from 'leaflet';
import {HazardLegs} from './HazardLegs';
import type {Hazard} from './Hazards';

import {matchesStatus,type HazardFilter} from './hazardFilters';
const status=(r:Hazard)=>r.closed_at?'Closed':r.decision==='Issued'?'Warning issued':r.decision || 'Awaiting review';
const reportLink=(id:string)=>'#hazards/'+encodeURIComponent(id);

export function HazardMapLayer({map,onError}:{onError:(failed:boolean)=>void;map:RefObject<L.Map|null>}) {
  const [reports,setReports]=useState<Hazard[]|null>(null);
  const [filter,setFilter]=useState<HazardFilter>('Current');
  const [error,setError]=useState('');
  const [version,refresh]=useState(0);
  useEffect(()=>{onError(Boolean(error));},[error,onError]);
  const markers=useRef(new Map<string,L.Marker>());
  useEffect(()=>{
    const abort=new AbortController();
    async function load(){
      try{
        const res=await fetch('/api/v1/hazards',{signal:abort.signal});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw new Error();
        const data:Hazard[]=await res.json();
        if(!abort.signal.aborted){setReports(data);setError('');}
      } catch{if(!abort.signal.aborted)setError('Hazard reports could not be refreshed.');}
    }
    void load();
    const timer=setTimeout(()=>refresh(v=>v+1),30000);
    return ()=>{abort.abort();clearTimeout(timer);};
  },[version]);

  const [assessed,setAssessed]=useState<string|null>(null);
  const visible=useMemo(()=>(reports || []).filter(r=>matchesStatus(r,filter)),[reports,filter]);

  useEffect(()=>{
    const view=map.current;
    if(!view)return;
    const layer=L.layerGroup().addTo(view);
    const lookup=markers.current;
    for(const report of visible){
      const label=status(report);
      const icon=L.divIcon({className:'hazardPin '+(report.decision || 'Pending'),
        html:'!',iconSize:[22,22],iconAnchor:[11,11]});
      const marker=L.marker([report.latitude,report.longitude],{icon,title:report.source+' · '+label});
      const popup=document.createElement('div');
      const title=document.createElement('strong');
      title.textContent=report.source+' · '+label;
      const info=document.createElement('p');
      info.textContent=report.details;
      const stamp=document.createElement('p');
      stamp.textContent='Observed '+new Date(report.observed_at).toLocaleString();
      const link=document.createElement('a');
      link.href=reportLink(report.id);link.textContent='Open hazard report';
      popup.append(title,info,stamp,link);
      marker.bindPopup(popup).addTo(layer);lookup.set(report.id,marker);
    }
    return ()=>{layer.remove();lookup.clear();};
  },[map,visible]);

  const selected=visible.find(r=>r.id===assessed && !r.decision);
  function locate(report:Hazard){
    map.current?.setView([report.latitude,report.longitude],10);
    markers.current.get(report.id)?.openPopup();
    map.current?.getContainer().scrollIntoView({block:'center'});
  }
  return <section className="mapReports" aria-label="Reported hazards">
    <div className="heading"><h2>Reported hazards</h2><button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh reports</button></div>
    <label>Review status<select value={filter} onChange={e=>setFilter(e.target.value as HazardFilter)}>
      <option value="Current">Awaiting review and issued</option><option value="Pending">Awaiting review</option>
      <option value="Issued">Warning issued</option><option value="Dismissed">Dismissed</option><option value="Closed">Closed</option><option value="All">All reports</option>
    </select></label>
    {selected && <HazardLegs key={selected.id} report={selected} map={map}/>}
    {error && <p role="alert">{error}</p>}{!reports && !error && <p>Loading reports…</p>}
    {reports && !visible.length && <p>No reports match this filter.</p>}
    {!!visible.length && <div className="scroll"><table><thead><tr><th>Report source</th><th>Observation</th><th>Review status</th><th>Location</th></tr></thead>
      <tbody>{visible.map(r=><tr key={r.id}><th scope="row">{r.source}</th><td><a href={reportLink(r.id)}>{r.details}</a><br/>
        <small>{new Date(r.observed_at).toLocaleString()}</small></td><td>{status(r)}</td><td>
        <button className="secondary" onClick={()=>locate(r)}>{r.latitude.toFixed(4)}°, {r.longitude.toFixed(4)}°</button>
        {!r.decision && <button className="secondary" aria-pressed={r.id===assessed} onClick={()=>setAssessed(r.id===assessed?null:r.id)}>Assess routes</button>}</td></tr>)}</tbody></table></div>}
  </section>;
}
