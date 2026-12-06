import {useEffect,useRef,useState} from 'react';
import * as L from 'leaflet';
import {trackPoints} from './trackPoints';

export type Waypoint={latitude:number;longitude:number};
export function routeLine(points:Waypoint[]) {
  return trackPoints(points.slice().reverse().map(entry=>({entry})));
}
function coordinates(point:L.LatLng):Waypoint {
  const p=point.wrap();
  return {latitude:Number(Math.max(-90,Math.min(90,p.lat)).toFixed(6)),longitude:Number(p.lng.toFixed(6))};
}
export function RouteEditor({points,change,disabled=false,assessment}:{assessment?:{original:Waypoint[];leg:number|null;reached:number;hazard:Waypoint};points:Waypoint[];change:(p:Waypoint[])=>void;disabled?:boolean}){
  const canvas=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const [adding,setAdding]=useState(false);
  useEffect(()=>{
    if(!canvas.current)return;
    const view=L.map(canvas.current).setView([7,80.5],6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(view);
    const observer=new ResizeObserver(()=>view.invalidateSize());
    observer.observe(canvas.current);
    map.current=view;
    return ()=>{observer.disconnect();view.remove();map.current=null;};
  },[]);
  const fitted=useRef(false);
  useEffect(()=>{
    const view=map.current;
    if(!view)return;
    const layers=L.layerGroup().addTo(view);
    const line=routeLine(points);
    if(assessment){
      const original=routeLine(assessment.original);
      const leg=assessment.leg;
      L.polyline(original,{color:'#723d91',weight:3}).bindTooltip('Current plan').addTo(layers);
      if(leg!==null && original[leg-1] && original[leg]){
        L.polyline([original[leg-1],original[leg]],{color:'#bb4c15',weight:7}).bindTooltip('Warned leg at issue').addTo(layers);
      }
      const h=assessment.hazard,anchor=original[Math.max(0,(leg??1)-1)]?.[1]??h.longitude;
      L.circleMarker([h.latitude,h.longitude+360*Math.round((anchor-h.longitude)/360)],{color:'#a53613',radius:8,fillOpacity:1})
        .bindTooltip('Reported hazard').addTo(layers);
    }
    if(line.length>1)L.polyline(line,assessment?{color:'#087773',dashArray:'7 6'}:{color:'#723d91'}).addTo(layers);
    line.forEach((position,index)=>{
      const marker=L.marker(position,{draggable:!disabled && index>=(assessment?.reached??0),
        icon:L.divIcon({className:'routePoint',html:String(index+1),iconSize:[26,26],iconAnchor:[13,13]}),
        title:'Waypoint '+(index+1)}).addTo(layers);
      marker.on('dragend',()=>change(points.map((p,i)=>i===index?coordinates(marker.getLatLng()):p)));
    });
    if(line.length && !fitted.current){
      view.fitBounds(L.latLngBounds(line),{padding:[30,30],maxZoom:10});fitted.current=true;
    }
    function click(e:L.LeafletMouseEvent){
      if(adding && !disabled && points.length<100)change([...points,coordinates(e.latlng)]);
    }
    view.on('click',click);
    return ()=>{view.off('click',click);layers.remove();};
  },[points,change,disabled,adding,assessment]);
  return <section><h4>Planned route</h4>
    <p>Use Add waypoints, then click the map in sailing order. Drag a numbered marker to move it.</p>
    <button type="button" className="secondary" disabled={disabled || points.length>=100} aria-pressed={adding}
      onClick={()=>setAdding(!adding)}>{adding?'Finish adding':'Add waypoints'}</button>
    <div className="mapCanvas" ref={canvas} aria-label="Planned route editor"/>
    <ol>{points.map((p,i)=><li key={i}>{p.latitude}°, {p.longitude}° <button type="button" className="secondary"
      aria-label={'Remove waypoint '+(i+1)} disabled={disabled || i<(assessment?.reached??0)} onClick={()=>change(points.filter((_,n)=>n!==i))}>Remove</button>
      {assessment && i<points.length-1 && i+1>=assessment.reached && <button type="button" className="secondary" disabled={disabled || points.length>=100}
        onClick={()=>{
          const leg=routeLine([p,points[i+1]]);
          const mid=coordinates(L.latLng((leg[0][0]+leg[1][0])/2,(leg[0][1]+leg[1][1])/2));
          change([...points.slice(0,i+1),mid,...points.slice(i+1)]);
        }}>Insert detour point after waypoint {i+1}</button>}</li>)}</ol>
    {points.length===1 && <p role="status">Add a second waypoint to form a route, or remove the first to leave the route empty.</p>}
  </section>;
}
