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
export function RouteEditor({points,change,disabled=false}:{points:Waypoint[];change:(p:Waypoint[])=>void;disabled?:boolean}){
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
    if(line.length>1)L.polyline(line,{color:'#723d91'}).addTo(layers);
    line.forEach((position,index)=>{
      const marker=L.marker(position,{draggable:!disabled,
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
  },[points,change,disabled,adding]);
  return <section><h4>Planned route</h4>
    <p>Use Add waypoints, then click the map in sailing order. Drag a numbered marker to move it.</p>
    <button type="button" className="secondary" disabled={disabled || points.length>=100} aria-pressed={adding}
      onClick={()=>setAdding(!adding)}>{adding?'Finish adding':'Add waypoints'}</button>
    <div className="mapCanvas" ref={canvas} aria-label="Planned route editor"/>
    <ol>{points.map((p,i)=><li key={i}>{p.latitude}°, {p.longitude}° <button type="button" className="secondary"
      aria-label={'Remove waypoint '+(i+1)} disabled={disabled} onClick={()=>change(points.filter((_,n)=>n!==i))}>Remove</button></li>)}</ol>
    {points.length===1 && <p role="status">Add a second waypoint to form a route, or remove the first to leave the route empty.</p>}
  </section>;
}
