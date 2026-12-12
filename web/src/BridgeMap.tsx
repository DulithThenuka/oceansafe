/// <reference types="vite/client" />
import {useEffect,useMemo,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Focus,Layers,Maximize2,Minimize2} from 'lucide-react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {trackPoints} from './trackPoints';
import type {Logged} from './voyageCsv';

type Point={latitude:number;longitude:number};
// Marine Command includes an offline, simplified coast. Earlier builds use their usual OSM tiles.
type Coast={overviewCoast:(map:L.Map,failed:()=>void)=>()=>void};
const coast=import.meta.glob<Coast>('./OverviewCoast.ts',{eager:true})['./OverviewCoast.ts'];
const stamp=(value:string)=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const fitOptions:L.FitBoundsOptions={paddingTopLeft:[50,82],paddingBottomRight:[50,55],maxZoom:10,animate:false};

export function BridgeMap({rows,plan,at,seek,unavailable}:{unavailable:boolean;rows:Logged[];plan:Point[];at:number;seek:(id:string|null)=>void}){
  const canvas=useRef<HTMLDivElement>(null);
  const map=useRef<L.Map|null>(null);
  const [planned,toggle]=useState(true);
  const [expanded,expand]=useState(false);
  const [missing,fail]=useState(false);
  const [useCoast,switchMap]=useState(Boolean(coast));
  const [retry,reload]=useState(0);
  const first=useRef(true);
  const fixes=useMemo(()=>trackPoints(rows),[rows]);
  const route=useMemo(()=>{
    const line=trackPoints([...plan].reverse().map(entry=>({entry})));
    const delta=fixes.length&&line.length?360*Math.round((fixes[0][1]-line[0][1])/360):0;
    return line.map(([lat,lon]):L.LatLngTuple=>[lat,lon+delta]);
  },[plan,fixes]);
  const bounds=useMemo(()=>L.latLngBounds([...fixes,...(planned?route:[])]),[fixes,planned,route]);
  const chosen=rows[at]?.entry;
  const point=fixes[fixes.length-1-at];

  useEffect(()=>{
    if(!canvas.current)return;
    const view=L.map(canvas.current,{zoomControl:false,minZoom:0,zoomSnap:0.25,zoomAnimation:false,maxZoom:19,scrollWheelZoom:false,attributionControl:true}).setView([7.8,80.8],7);
    map.current=view;
    view.createPane('mcLand').style.zIndex='240';
    L.control.zoom({position:'bottomleft'}).addTo(view);
    const resize=new ResizeObserver(()=>view.invalidateSize({animate:false}));
    resize.observe(canvas.current);
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')expand(false);};
    window.addEventListener('keydown',escape);
    return ()=>{window.removeEventListener('keydown',escape);resize.disconnect();view.remove();map.current=null;};
  },[]);
  useEffect(()=>{
    const view=map.current;
    if(!view)return;
    fail(false);
    if(useCoast&&coast)return coast.overviewCoast(view,()=>fail(true));
    const base=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'})
      .on('tileerror',()=>fail(true)).addTo(view);
    return ()=>{base.remove();};
  },[retry,useCoast]);
  useEffect(()=>{
    const view=map.current;
    if(!view)return;
    const layer=L.layerGroup().addTo(view);
    if(planned&&route.length){
      L.polyline(route,{weight:2,color:'#ffc879',dashArray:'6 8',interactive:false}).addTo(layer);
      route.forEach((p,i)=>L.circleMarker(p,{radius:5,color:'#ffcd86',fillColor:'#694718',fillOpacity:1,weight:2})
        .bindTooltip('Planned waypoint '+(i+1)).addTo(layer));
    }
    if(fixes.length>1)L.polyline(fixes,{color:'#a4fede',weight:3,dashArray:'3 5',interactive:false}).addTo(layer);
    fixes.forEach((p,i)=>{
      const n=rows.length-i-1;
      const entry=rows[n].entry;
      L.circleMarker(p,{radius:6,weight:2,color:'#06251c',fillColor:n?'#97f8d6':'#dcff69',fillOpacity:1})
        .bindTooltip(stamp(entry.observedAt)).on('click',()=>seek(n?entry.id:null)).addTo(layer);
    });
    if(first.current&&bounds.isValid()){view.fitBounds(bounds,fitOptions);first.current=false;}
    return ()=>{layer.remove();};
  },[bounds,rows,planned,route,fixes,seek]);
  useEffect(()=>{
    const view=map.current;
    if(!view||!point)return;
    const marker=L.circleMarker(point,{interactive:false,radius:13,color:at?'#99f6e0':'#d8ff69',weight:2,fillOpacity:.24}).addTo(view);
    if(!view.getBounds().contains(point))view.panTo(point,{animate:false});
    return ()=>{marker.remove();};
  },[point,at]);
  function move(n:number){
    seek(n?rows[n].entry.id:null);
    map.current?.panTo(fixes[rows.length-1-n],{animate:false});
  }
  return <section className={'dbCard dbPlot'+(expanded?' dbExpanded':'')}>
    <div className="dbMapArea">
      <div ref={canvas} className="dbMap" aria-label="Voyage check-ins and planned waypoints"/>
      <div className="dbMapHeader">
        <span>Voyage track</span>
        <div>
          {coast&&<button aria-label="Simplified coast" title={useCoast?'Switch to OpenStreetMap':'Switch to simplified coast'} aria-pressed={useCoast} onClick={()=>switchMap(!useCoast)}><Layers/></button>}
          <button aria-label="Fit route" title="Fit route" onClick={()=>bounds.isValid()?map.current?.fitBounds(bounds,fitOptions):map.current?.setView([7.8,80.8],7)}><Focus/></button>
          <button aria-label={expanded?'Exit full screen':'Full screen'} title={expanded?'Exit full screen':'Full screen'} onClick={()=>expand(!expanded)}>{expanded?<Minimize2/>:<Maximize2/>}</button>
        </div>
      </div>
      {missing&&<button className="dbRetry" onClick={()=>reload(n=>n+1)}>Map incomplete · Retry</button>}
      <div className="dbLegend">
        <span>Reported</span>{route.length>0&&<button aria-pressed={planned} onClick={()=>{first.current=true;toggle(!planned);}}>{planned?'Planned':'Show plan'}</button>}
      </div>
      {useCoast&&<small className="dbSource">Natural Earth · Simplified coast</small>}
    </div>
    <div className="dbInspector">
      <div><small>{at?'Earlier check-in':'Latest check-in'}</small>
        {chosen?<><strong>{chosen.latitude.toFixed(4)}°, {chosen.longitude.toFixed(4)}°</strong><time>{stamp(chosen.observedAt)} · Local</time></>:<strong>{unavailable?'Reports unavailable':'Awaiting first report'}</strong>}</div>
      {rows.length>1&&<div className="dbScrub">
        <button aria-label="Previous check-in" disabled={at===rows.length-1} onClick={()=>move(at+1)}><ChevronLeft/></button>
        <input type="range" aria-label="Check-in history" min="0" max={rows.length-1} value={rows.length-1-at} onChange={e=>move(rows.length-1-Number(e.target.value))}/>
        <button aria-label="Newer check-in" disabled={!at} onClick={()=>move(at-1)}><ChevronRight/></button>
        <button disabled={!at} onClick={()=>move(0)}>Latest</button>
      </div>}
    </div>
  </section>;
}
