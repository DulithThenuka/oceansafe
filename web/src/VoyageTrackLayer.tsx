import {useEffect,useRef,useState,type RefObject} from 'react';
import * as L from 'leaflet';
import {request} from './api';
import {trackPoints} from './trackPoints';

type Trip={id:string;origin:string;destination:string;departed_at:string};
type Fix={voyageId:string|null;entry:{latitude:number;longitude:number;observedAt:string}};
type History={trips:Trip[];fixes:Fix[]};

export function VoyageTrackLayer({map,id,name,version,close}:{map:RefObject<L.Map|null>;id:string;
  name:string;version:number;close:()=>void}) {
  const [history,setHistory]=useState<History|null>(null);
  const [choice,select]=useState('');
  const [error,setError]=useState(false);
  const focused=useRef('');
  useEffect(()=>{
    const abort=new AbortController();
    const options={signal:abort.signal};
    Promise.all([request<Trip[]>('vessels/'+id+'/voyages',options),
      request<Fix[]>('vessels/'+id+'/checkins',options)]).then(([trips,fixes])=>{
        if(!abort.signal.aborted){setHistory({trips,fixes});setError(false);}
      }).catch(()=>{if(!abort.signal.aborted)setError(true);});
    return ()=>abort.abort();
  },[id,version]);

  const tripId=choice || history?.trips[0]?.id;
  const count=history?.fixes.filter(row=>row.voyageId===tripId).length ?? 0;
  useEffect(()=>{
    const view=map.current;
    if(!view || !history || !tripId)return;
    const fixes=history.fixes.filter(row=>row.voyageId===tripId);
    const points=trackPoints(fixes);
    if(!points.length){focused.current='';return;}
    const layer=L.layerGroup().addTo(view);
    if(points.length>1)L.polyline(points,{color:'#185b85',dashArray:'6 5'}).addTo(layer);
    points.forEach((point,i)=>{
      const when=fixes[fixes.length-1-i].entry.observedAt;
      L.circleMarker(point,{radius:5,color:'#185b85',fillOpacity:1})
        .bindTooltip(new Date(when).toLocaleString()).addTo(layer);
    });
    if(focused.current!==tripId){
      view.fitBounds(L.latLngBounds(points),{padding:[30,30],maxZoom:11});
      focused.current=tripId;
    }
    return ()=>{layer.remove();};
  },[map,tripId,history]);

  return <section className="panel"><div className="heading"><h3>{name} · Voyage track</h3>
    <button className="secondary" onClick={close}>Hide track</button></div>
    {error && <p role="alert">Could not refresh the track. Use Refresh positions to retry.</p>}
    {!history && !error && <p>Loading voyage history…</p>}
    {history && (history.trips.length===0 ? <p>No recorded voyages for this vessel.</p> :
      <><label>Voyage to display<select value={tripId} onChange={e=>select(e.target.value)}>
        {history.trips.map(t=><option key={t.id} value={t.id}>{t.origin} → {t.destination} · {new Date(t.departed_at).toLocaleString()}</option>)}
      </select></label>
      <p>{count===0?'No check-ins recorded for this voyage.':count===1?'One reported position.':
        count+' reported positions. Dashed lines connect check-ins in time order.'}</p></>)}
  </section>;
}
