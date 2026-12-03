import {VoyageTrackLayer} from './VoyageTrackLayer';
import {useEffect, useRef, useState, type RefObject} from 'react';
import * as L from 'leaflet';
import {request} from './api';

type Position = {id:string; vesselName:string; registrationNumber:string; latitude:number|null;
  longitude:number|null; observedAt:string|null};

export function FleetPositions({map}:{map:RefObject<L.Map | null>}) {
  const [fleet,setFleet]=useState<Position[]|null>(null);
  const [error,setError]=useState('');
  const [version,refresh]=useState(0);
  const [selected,setSelected]=useState<Position|null>(null);
  const firstView=useRef(true);

  useEffect(()=>{
    const abort=new AbortController();
    request<Position[]>('positions',{signal:abort.signal}).then(data=>{
      if(!abort.signal.aborted){setFleet(data);setError('');}
    }).catch(()=>{if(!abort.signal.aborted)setError('Could not refresh vessel positions.');});
    return ()=>abort.abort();
  },[version]);
  useEffect(()=>{
    const timer=setInterval(()=>refresh(v=>v+1),30000);
    return ()=>clearInterval(timer);
  },[]);

  useEffect(()=>{
    const view=map.current;
    if(!view || !fleet)return;
    const layer=L.layerGroup().addTo(view);
    const bounds=L.latLngBounds([]);
    for(const v of fleet){
      if(v.latitude===null || v.longitude===null || !v.observedAt)continue;
      const point=L.latLng(v.latitude,v.longitude);
      bounds.extend(point);
      const popup=document.createElement('div');
      const title=document.createElement('strong');
      title.textContent=v.vesselName+' · '+v.registrationNumber;
      const stamp=document.createElement('p');
      stamp.textContent='Last reported '+new Date(v.observedAt).toLocaleString();
      const link=document.createElement('a');
      link.href='#voyage/'+v.id;
      link.textContent='Open voyage log';
      const track=document.createElement('button');
      track.type='button';
      track.textContent='Show voyage track';
      track.onclick=()=>setSelected(v);
      popup.append(title,stamp,link,track);
      L.circleMarker(point,{radius:7,color:'#053e48',fillColor:'#16a49d',fillOpacity:1,
        weight:2,pane:'markerPane'}).bindPopup(popup).addTo(layer);
    }
    if(firstView.current && bounds.isValid()){
      view.fitBounds(bounds,{padding:[32,32],maxZoom:10});
      firstView.current=false;
    }
    return ()=>{layer.remove();};
  },[map,fleet]);

  return <section aria-label="Fleet positions"><div className="heading"><h2>Fleet positions</h2>
    <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh positions</button></div>
    <p>Positions come from vessel check-ins. This view refreshes every 30 seconds.</p>
    {error && <p role="alert">{error}</p>}
    {!fleet && !error && <p>Loading fleet…</p>}
    {fleet && (fleet.length===0 ? <p>No vessels registered.</p> :
      <div className="scroll"><table><thead><tr><th>Vessel</th><th>Last reported position</th><th>Observed at (local time)</th><th>History</th></tr></thead>
        <tbody>{fleet.map(v=><tr key={v.id}><th scope="row">{v.vesselName}<br/><small>{v.registrationNumber}</small></th>
          <td>{v.latitude!==null && v.longitude!==null ?
            <button className="secondary" onClick={()=>map.current?.setView([v.latitude!,v.longitude!],10)}>
              {v.latitude.toFixed(4)}°, {v.longitude.toFixed(4)}°
            </button> : 'Awaiting first check-in'}</td>
          <td>{v.observedAt ? new Date(v.observedAt).toLocaleString() : '—'}</td>
          <td><button className="secondary" onClick={()=>setSelected(v)}>Show voyage track</button>{' '}
            <a href={'#voyage/'+v.id}>Voyage log</a></td>
        </tr>)}</tbody></table></div>)}
    {selected && <VoyageTrackLayer key={selected.id} id={selected.id} name={selected.vesselName}
      map={map} version={version} close={()=>setSelected(null)}/>}
  </section>;
}
