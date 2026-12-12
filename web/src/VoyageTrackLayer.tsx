import {useEffect,useMemo,useRef,useState,type RefObject} from 'react';
import * as L from 'leaflet';
import {Pause,Play,X} from 'lucide-react';
import {request} from './api';
import {trackPoints} from './trackPoints';

type Trip={id:string;origin:string;destination:string;departed_at:string};
type Fix={voyageId:string|null;entry:{latitude:number;longitude:number;observedAt:string}};
type History={trips:Trip[];fixes:Fix[]};

export function VoyageTrackLayer({map,id,name,version,close,viewing}:{map:RefObject<L.Map|null>;id:string;
  name:string;version:number;close:()=>void;viewing:boolean}) {
  const [history,setHistory]=useState<History|null>(null);
  const [choice,select]=useState('');
  const [error,setError]=useState(false);
  const focused=useRef('');
  const [playing,play]=useState(false);
  const [step,seek]=useState<number|null>(null);
  useEffect(()=>{
    const abort=new AbortController();
    const options:RequestInit={signal:abort.signal,cache:'no-store'};
    let active=true;
    const timeout=setTimeout(()=>abort.abort(),15000);
    Promise.all([request<Trip[]>('vessels/'+id+'/voyages',options),
      request<Fix[]>('vessels/'+id+'/checkins',options)]).then(([trips,fixes])=>{
        if(active){setHistory({trips,fixes});setError(false);}
      }).catch(()=>{if(active)setError(true);}).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;abort.abort();clearTimeout(timeout);};
  },[id,version]);

  const tripId=history?.trips.find(t=>t.id===choice)?.id||history?.trips[0]?.id;
  const fixes=useMemo(()=>tripId?history!.fixes.filter(r=>r.voyageId===tripId):[],[tripId,history]);
  const points=useMemo(()=>trackPoints(fixes),[fixes]);
  const last=points.length-1;
  const index=Math.min(step??last,last);
  const fix=fixes[last-index]?.entry;
  useEffect(()=>{
    if(!playing)return;
    if(!viewing||index>=last){play(false);return;}
    const timer=setTimeout(()=>seek(index+1),1200);
    return ()=>clearTimeout(timer);
  },[index,last,playing,viewing]);
  useEffect(()=>{
    const view=map.current;
    if(!view||!tripId||!points.length)return;
    const layer=L.layerGroup().addTo(view);
    if(points.length>1)L.polyline(points,{color:'#36c8ef',weight:4,dashArray:'6 6'}).addTo(layer);
    points.forEach((point,i)=>{
      const when=fixes[fixes.length-1-i].entry.observedAt;
      L.circleMarker(point,{radius:5,color:'#063952',fillColor:'#69eaff',fillOpacity:1})
        .bindTooltip(new Date(when).toLocaleString()).on('click',()=>{play(false);seek(i);}).addTo(layer);
    });
    if(focused.current!==tripId){
      view.fitBounds(L.latLngBounds(points),{paddingTopLeft:[35,110],paddingBottomRight:[35,68],maxZoom:11});
      focused.current=tripId;
    }
    return ()=>{layer.remove();};
  },[map,tripId,points,fixes]);

  useEffect(()=>{
    const view=map.current;
    if(!view||!points[index])return;
    const marker=L.circleMarker(points[index],{radius:13,color:'#00e0ff',weight:3,fillOpacity:.15,interactive:false}).addTo(view);
    if(viewing&&!view.getBounds().contains(points[index]))view.panTo(points[index],{animate:false});
    return ()=>{marker.remove();};
  },[map,index,points,viewing]);

  return <section className="mcTrack"><div className="mcBetween"><strong>{name} · Voyage track</strong>
    <button className="secondary" aria-label="Hide track" onClick={close}><X/></button></div>
    {error&&<p role="alert">Track refresh failed. Refresh positions to retry.</p>}
    {!history&&!error&&<p>Loading voyage history…</p>}
    {history&&(!history.trips.length?<p>No recorded voyages.</p>:<>
      <label>Voyage<select value={tripId} onChange={e=>{select(e.target.value);play(false);seek(null);}}>
        {history.trips.map(t=><option key={t.id} value={t.id}>{t.origin} → {t.destination} · {new Date(t.departed_at).toLocaleString()}</option>)}
      </select></label>
      {fix?<><p>{index+1} / {points.length} · {new Date(fix.observedAt).toLocaleString()}<br/>{fix.latitude.toFixed(4)}°, {fix.longitude.toFixed(4)}°</p>
        {last>0&&<>
          <div className="mcBetween"><button aria-label={playing?'Pause playback':'Play track'} onClick={()=>{
            if(index===last)seek(0);play(!playing);
          }}>{playing?<Pause/>:<Play/>}</button>
          <input aria-label="Reported position" type="range" min="0" max={last} value={index}
            onChange={e=>{play(false);seek(Number(e.target.value));}}/></div>
          <small>One step per check-in. Dashed lines connect reported points.</small>
        </>}</>:<p>No check-ins recorded for this voyage.</p>}
    </>)}
  </section>;
}
