import {useEffect,useRef} from 'react';
import * as L from 'leaflet';
import {trackPoints} from './trackPoints';

import {routeLine,type Waypoint} from './RouteEditor';

export type TrackFix={latitude:number;longitude:number;observedAt:string};

export type VoyageWarning={route_start:number|null;route_end:number|null;distance_nm:number;id:string;latitude:number;longitude:number;details:string;issued_at:string;acknowledged_at:string|null};

// Rows are newest first, matching the check-in history and manager detail APIs.
export function VoyageTrack({rows,warnings,mapRequest,planned,proposed}:{proposed?:Waypoint[];planned?:Waypoint[];rows:{entry:TrackFix}[];warnings?:VoyageWarning[];mapRequest?:{id:string}}) {
  const element=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const warningMarkers=useRef(new Map<string,L.CircleMarker>());
  const fitted=useRef<boolean|null>(null);
  useEffect(()=>{
    if(!element.current)return;
    const view=L.map(element.current);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    }).addTo(view);
    map.current=view;
    return ()=>{view.remove();map.current=null;fitted.current=null;};
  },[]);
  useEffect(()=>{
    const view=map.current;
    if(!view)return;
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
    const bounds=L.latLngBounds(points);
    if(planned?.length){
      const line=routeLine(planned);
      L.polyline(line,{color:'#723d91',weight:3}).bindTooltip('Planned route').addTo(layer);
      line.forEach((p,i)=>{
        L.circleMarker(p,{radius:4,color:'#723d91'}).bindTooltip('Planned waypoint '+(i+1)).addTo(layer);
        bounds.extend(p);
      });
    }
    if(proposed?.length){
      const line=routeLine(proposed);
      L.polyline(line,{color:'#087773',weight:4,dashArray:'8 6'}).bindTooltip('Proposed route').addTo(layer);
      line.forEach(p=>bounds.extend(p));
    }
    for(const warning of warnings ?? []){
      const longitude=warning.longitude;
      const anchor=points.at(-1)?.[1] ?? (bounds.isValid()?bounds.getCenter().lng:longitude);
      const point:L.LatLngTuple=[warning.latitude,longitude+360*Math.round((anchor-longitude)/360)];
      const popup=document.createElement('div');
      const title=document.createElement('strong');
      title.textContent=warning.details;
      const issued=document.createElement('p');
      issued.textContent='Issued · '+new Date(warning.issued_at).toLocaleString();
      const status=document.createElement('p');
      status.textContent=warning.acknowledged_at?'Acknowledged · '+new Date(warning.acknowledged_at).toLocaleString():'Awaiting acknowledgment';
      popup.append(title,issued,status);
      const marker=L.circleMarker(point,{radius:9,color:'#862d17',fillColor:'#f39240',fillOpacity:1})
        .bindTooltip('Vessel warning').bindPopup(popup).addTo(layer);
      warningMarkers.current.set(warning.id,marker);
      bounds.extend(point);
    }
    const overlayVisible=Boolean(warnings?.length);
    if(bounds.isValid() && fitted.current!==overlayVisible){
      view.fitBounds(bounds,{padding:[30,30],maxZoom:10});
      fitted.current=overlayVisible;
    }
    return ()=>{warningMarkers.current.clear();layer.remove();};
  },[rows,warnings,planned,proposed]);
  useEffect(()=>{
    if(!mapRequest)return;
    const marker=warningMarkers.current.get(mapRequest.id);
    if(!marker || !map.current)return;
    element.current?.scrollIntoView({block:'center'});
    map.current.setView(marker.getLatLng(),Math.max(map.current.getZoom(),10),{animate:false});
    marker.openPopup();
  },[mapRequest]);
  return <div ref={element} className="mapCanvas" aria-label={warnings?.length?"Reported positions and vessel warnings":"Reported vessel positions"}/>;
}
