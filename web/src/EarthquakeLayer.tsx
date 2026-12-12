import {NearbyVessels} from './NearbyVessels';
import {useEffect,useRef,useState,type RefObject} from 'react';
import * as L from 'leaflet';
import {earthquakeFeed,parseEarthquakes} from './earthquakeFeed';

type Snapshot = ReturnType<typeof parseEarthquakes> & {refreshed:number};
const local=(time:number)=>new Date(time).toLocaleString();

import {sessionPost} from './sessionPost';
import type {Session} from './main';

export function EarthquakeLayer({map,session,onOpen}:{onOpen:()=>void;map:RefObject<L.Map|null>;session:Session}) {
  const reveal=useRef(onOpen);reveal.current=onOpen;
  const [enabled,setEnabled]=useState(false);
  const [data,setData]=useState<Snapshot|null>(null);
  const [selected,setSelected]=useState('');
  const [error,setError]=useState(false);
  const [version,refresh]=useState(0);

  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),15000);
    let timer:number;
    async function load() {
      try {
        const res=await fetch(earthquakeFeed,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
        if(!res.ok) throw new Error();
        const snapshot=parseEarthquakes(await res.json());
        if(active){setData({...snapshot,refreshed:Date.now()});setError(false);}
      } catch { if(active)setError(true); }
      finally {
        clearTimeout(timeout);
        if(active)timer=window.setTimeout(()=>refresh(v=>v+1),60000);
      }
    }
    void load();
    return ()=>{active=false;controller.abort();clearTimeout(timeout);clearTimeout(timer);};
  },[enabled,version]);

  useEffect(()=>{
    if(!enabled || !data || !map.current)return;
    const layer=L.layerGroup().addTo(map.current);
    for(const event of data.events){
      const title=document.createElement('span');
      title.textContent='M'+event.magnitude+' · '+event.place;
      L.circleMarker([event.latitude,event.longitude],{radius:event.id===selected?10:7,
        color:'#54226b',fillColor:'#b078c6',fillOpacity:0.85})
        .bindTooltip(title).on('click',()=>{setSelected(event.id);reveal.current();}).addTo(layer);
    }
    return ()=>{layer.remove();};
  },[map,enabled,data,selected]);

  const event=data?.events.find(item=>item.id===selected);
  const [opening,setOpening]=useState(false);
  const [failure,setFailure]=useState<{id:string;message:string}|null>(null);
  async function openReview(id:string) {
    setOpening(true);setFailure(null);
    try {
      const res=await sessionPost('/api/v1/hazards/earthquakes',session,{eventId:id});
      if(res.status===401){location.assign('/login');return;}
      if(res.status===409)throw new Error('This event has left the current feed. Refresh earthquakes.');
      if(!res.ok)throw new Error('Could not open the review. Check the connection and try again.');
      const result:{id:string}=await res.json();
      location.hash='#hazards/'+encodeURIComponent(result.id);
    }catch(e){setFailure({id,message:e instanceof Error?e.message:'Could not open review.'});}
    finally{setOpening(false);}
  }
  return <section className="mapReports" aria-label="Natural hazards"><h2>Natural hazards</h2>
    <label><span><input type="checkbox" style={{width:'auto'}} checked={enabled}
      onChange={e=>{setEnabled(e.target.checked);setError(false);setSelected('');setData(null);}}/> Show USGS earthquakes</span></label>
    {enabled && <>
      <p>Worldwide · Magnitude 4.5 and above · Past 24 hours</p>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh earthquakes</button>
      {error && <p role="alert">USGS could not be refreshed. {data?'Showing the last successful download.':'Try again when connected.'}</p>}
      {!data && !error && <p role="status">Loading earthquakes…</p>}
      {data && <><p>Last refreshed {local(data.refreshed)}{data.generated!==null && ' · Feed generated '+local(data.generated)}</p>
        {data.skipped>0 && <p>Incomplete event records skipped: {data.skipped}</p>}
        {!data.events.length ? <p>No earthquake locations to display in this feed.</p> :
          <label>Select an earthquake<select value={event?.id ?? ''} onChange={e=>{
            const found=data.events.find(item=>item.id===e.target.value);
            setSelected(e.target.value);
            if(found)map.current?.setView([found.latitude,found.longitude],6);
          }}><option value="">Choose an event</option>{data.events.map(item=>
            <option key={item.id} value={item.id}>M{item.magnitude} · {item.place}</option>)}</select></label>}
      </>}
      {event && <article className="zoneInfo"><h3>M{event.magnitude} · {event.place}</h3>
        <p>{local(event.time)} · {event.latitude}°, {event.longitude}°{event.depth!==null && ' · Depth '+event.depth+' km'}</p>
        <a href={event.source} target="_blank" rel="noopener noreferrer">View USGS event details</a>
        <NearbyVessels key={event.id+'/'+event.latitude+'/'+event.longitude} latitude={event.latitude} longitude={event.longitude}/>
        <p><button disabled={opening} onClick={()=>void openReview(event.id)}>{opening?'Opening…':'Create shore review'}</button></p>
        {failure?.id===event.id && <p role="alert">{failure.message}</p>}</article>}
    </>}
  </section>;
}
