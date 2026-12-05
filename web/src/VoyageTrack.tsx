import {useEffect,useRef} from 'react';
import * as L from 'leaflet';
import {trackPoints} from './trackPoints';

export type TrackFix={latitude:number;longitude:number;observedAt:string};

// Rows are newest first, matching the check-in history and manager detail APIs.
export function VoyageTrack({rows}:{rows:{entry:TrackFix}[]}) {
  const element=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const fitted=useRef(false);
  useEffect(()=>{
    if(!element.current)return;
    const view=L.map(element.current);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    }).addTo(view);
    map.current=view;
    return ()=>{view.remove();map.current=null;fitted.current=false;};
  },[]);
  useEffect(()=>{
    const view=map.current;
    if(!view || !rows.length)return;
    const layer=L.layerGroup().addTo(view);
    const points=trackPoints(rows);
    if(points.length>1)L.polyline(points,{color:'#087773',dashArray:'5 6'}).bindTooltip('Reported track').addTo(layer);
    points.forEach((point,i)=>{
      const latest=i===points.length-1;
      const fix=rows[points.length-1-i].entry;
      const popup=document.createElement('span');
      popup.textContent=(latest?'Latest report · ':'')+fix.latitude+'°, '+fix.longitude+'° · '+new Date(fix.observedAt).toLocaleString();
      L.circleMarker(point,{radius:latest?8:5,color:latest?'#004c55':'#087773',fillOpacity:1})
        .bindTooltip(latest?'Latest report':new Date(fix.observedAt).toLocaleString())
        .bindPopup(popup).addTo(layer);
    });
    if(!fitted.current){
      view.fitBounds(L.latLngBounds(points),{padding:[30,30],maxZoom:10});
      fitted.current=true;
    }
    return ()=>{layer.remove();};
  },[rows]);
  return <div ref={element} className="mapCanvas" aria-label="Reported vessel positions"/>;
}
