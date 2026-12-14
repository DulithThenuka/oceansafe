import {useReduced} from './motion';
import {forecasts} from './copilotFacts';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,CloudSun,Wind,Waves,Navigation,LocateFixed,Pause,Play,RefreshCw,Orbit} from 'lucide-react';
import * as L from 'leaflet';
import {overviewCoast} from './OverviewCoast';
import {forecast,locations,type Forecast,type Point,type Conditions} from './weatherData';
import {field} from './weatherField';
import './environment.css';

type Area=NonNullable<ReturnType<typeof locations>>;
type Vessel={id:string;reg:string;name:string;plan:Point[];fix?:Point;observed_at:string|null;reached_waypoint:number};
const utc=(n:number)=>new Date(n).toLocaleString('en-GB',{timeZone:'UTC',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})+' UTC';
const show=(v?:number,s='')=>v==null?'—':Number(v.toFixed(1))+s;

export default function Environment({fleet,vessel,pick,close}:{fleet:Vessel[];vessel:Vessel;pick:(id:string)=>void;close:()=>void}){
 const area=locations(vessel.fix,vessel.plan,vessel.reached_waypoint);
 return <div className="wx">
  <div className="wxHead"><div><button onClick={close}><ArrowLeft/>Mission control</button><h1>Environmental intelligence</h1></div>
   <select aria-label="Forecast vessel" value={vessel.id} onChange={e=>pick(e.target.value)}>
    {fleet.map(v=><option value={v.id} key={v.id}>{v.name} · {v.reg}</option>)}</select></div>
  {area?<Region vesselId={vessel.id} key={vessel.id+JSON.stringify(area)} area={area} observed={vessel.observed_at}/>:<p>No position or route is available for this vessel. Select another vessel.</p>}
 </div>;
}
function Region({vesselId,area,observed}:{vesselId:string;area:Area;observed:string|null}){
 const {points,lat,lon,stops}=area;
 const [data,set]=useState<Forecast>(),[loading,busy]=useState(false),[failed,fail]=useState(false);
 const [step,jump]=useState(0),[playing,play]=useState(false),[selected,choose]=useState(0);
 const [vector,mode]=useState('Wind'),[waves,shade]=useState(true),[storms,track]=useState(true);
 const [maxWind,limitWind]=useState(40),[maxWave,limitWave]=useState(2.5);
 const [coastError,coastFail]=useState(false);
 const map=useRef<L.Map>(),root=useRef<HTMLDivElement>(null),abort=useRef<AbortController>();
 function home(){map.current?.fitBounds([[lat-4,lon-6],[lat+4,lon+6]],{padding:[12,12],animate:false})}
 useEffect(()=>{
  const m=map.current=L.map(root.current!,{minZoom:1,maxZoom:11,zoomSnap:.1,attributionControl:false,zoomControl:false,scrollWheelZoom:false});
  m.createPane('mcLand').style.zIndex='220';m.createPane('weather').style.zIndex='210';
  L.control.zoom({position:'bottomright'}).addTo(m);
  home();const remove=overviewCoast(m,()=>coastFail(true));
  const resize=new ResizeObserver(()=>m.invalidateSize());resize.observe(root.current!);
  return ()=>{abort.current?.abort();resize.disconnect();remove();m.remove()};
 },[]);
 async function load(){
  const controller=abort.current=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),22000);
  busy(true);play(false);fail(false);set(undefined);jump(0);
  try{
   const d=await forecast(points,controller.signal,!!data);
   if(d.errors.length===3)fail(true);else set(d);
  }catch{fail(true)}finally{clearTimeout(timeout);busy(false)}
 }
 useEffect(()=>{
  if(!playing)return;
  const timer=setInterval(()=>jump(x=>(x+1)%49),1100);
  return ()=>clearInterval(timer);
 },[playing]);
 const quiet=useReduced();
 const frame=data?.frames[step];
 useEffect(()=>{
  if(frame&&!coastError)return field(map.current!,lat,lon,frame,vector==='Wind',vector==='Currents',waves);
 },[frame,vector,waves,coastError,quiet]);
 useEffect(()=>{
  const m=map.current!,layer=L.layerGroup().addTo(m);
  function path(pts:Point[],color:string,dashArray?:string){
   pts.slice(1).forEach((p,i)=>{if(Math.abs(pts[i][1]-p[1])<180)L.polyline([pts[i],p],{color,dashArray,weight:2,interactive:false}).addTo(layer)});
  }
  path(stops.map(s=>s.point),'#defc86','4 7');
  stops.forEach((s,i)=>{
   const el=document.createElement('span');el.textContent=s.name;
   const icon=L.divIcon({html:el,className:'wxStop'+(selected===i?' wxChosen':''),iconSize:[22,22]});
   const pin=L.marker(s.point,{icon,title:s.name,zIndexOffset:selected===i?500:0}).addTo(layer).on('click',()=>choose(i));
   pin.getElement()?.setAttribute('data-wp',s.name.startsWith('WP')?s.name.slice(3):'●');
   pin.getElement()?.setAttribute('aria-label',s.name);
  });
  if(storms)data?.storms.forEach(s=>{
   path(s.track.map(t=>t.point),'#ff907b');
   const last=s.track.at(-1)!;
   const el=document.createElement('span');el.textContent=s.title;
   const icon=L.divIcon({className:'wxStorm',html:el,iconSize:[30,30]});
   const note=document.createElement('div');note.textContent=s.title+' · '+utc(last.time);
   L.marker(last.point,{icon,title:s.title}).addTo(layer).bindPopup(note);
  });
  return ()=>{layer.remove()};
 },[data,storms,selected]);
 const risk=(d:Conditions)=> (d.wave??0)>=maxWave||(d.wind??0)>=maxWind;
 const values=stops.map((_,i)=>frame?.[35+i]??{});
 const now=values[selected]??{},missing=now.wave==null||now.wind==null;
 useEffect(()=>{
  if(!data){if(loading||failed)forecasts.delete(vesselId);return}
  const readings=data.frames[step].slice(35);
  forecasts.set(vesselId,{loaded:data.loaded,at:data.start+step*3600000,count:readings.length,
   wind:readings.flatMap(r=>r.wind==null?[]:[r.wind]),wave:readings.flatMap(r=>r.wave==null?[]:[r.wave]),review:readings.some(risk)});
  window.dispatchEvent(new Event("forecast-viewed"));
 },[data,step,maxWind,maxWave,loading,failed,vesselId]);
 const stamp=data?utc(data.start+step*3600000):'';
 const disabled=!data||loading;
 return <>
 <div className="wxGrid">
  <div className="wxChart">
   <div className="msSea" ref={root} aria-label="Regional forecast and reported storm tracks"/>
   <div className="wxLayers">
    {(['Wind','Currents'] as const).map((v,i)=><button key={v} disabled={disabled} aria-pressed={vector===v} onClick={()=>mode(vector===v?'':v)}>
     {i?<Navigation/>:<Wind/>}{v}</button>)}
    <button disabled={disabled} aria-pressed={waves} onClick={()=>shade(!waves)}><Waves/>Waves</button>
    <button disabled={disabled} aria-pressed={storms} onClick={()=>track(!storms)}><Orbit/>Storms</button>
    <button title="Fit region" aria-label="Fit region" onClick={home}><LocateFixed/></button>
   </div>
   {frame?.slice(0,35).some(d=>d.wave!=null)&&data&&waves&&!coastError&&!data.errors.includes('Marine')&&<div className="wxScale">Wave height · m<div/><span>0　 1　 2　 3　 4　 5+</span></div>}
   <div className="wxCredit">Natural Earth · Regional estimates · Not for navigation</div>
   {coastError&&<p role="alert">Coastline unavailable. Weather shading disabled.</p>}
  </div>
  <aside>
   <div className="wxLine"><small><CloudSun/>Route forecast</small>{data&&<button aria-label="Refresh forecast" onClick={load}><RefreshCw/></button>}</div>
   {!data?<div className="wxIntro">
    <h2>Explore the next 48 hours</h2>
    <p>Load a regional grid and up to six upcoming waypoints. Open-Meteo receives approximate coordinates rounded to 0.25°. Vessel names and IDs stay here.</p>
    <p>NASA EONET provides reported storm positions. Open data for non-commercial use.</p>
    {failed&&<p role="alert">Forecast unavailable. Check your connection and try again.</p>}
    <button disabled={loading} onClick={load}>{loading?'Loading forecasts…':failed?'Retry forecast':'Load forecast'}</button>
   </div>:<>
    <h2>{stops[selected]?.name??'Route complete'}</h2>
    <p>{stamp}</p>
    {stops[selected]&&<p className="wxCaption">{points[35+selected].join('°, ')}° · {selected===0&&observed?'Fix '+utc(Date.parse(observed)):'Forecast sample'}</p>}
    {data.errors.length>0&&<p role="alert">Unavailable · {data.errors.join(', ')}</p>}
    {!!stops.length&&<>
    <div className="wxReadings">{[
     ['Wind · from',show(now.wind,' km/h'),show(now.from,'°')],['Waves',show(now.wave,' m'),'Significant height'],
     ['Current · toward',show(now.flow,' km/h'),show(now.to,'°')]
    ].map(([a,b,c])=><div key={a}><small>{a}</small><strong>{b}</strong>{c}</div>)}</div>
    <div className="wxFlag" data-alert={risk(now)}>{risk(now)?'Review · threshold reached':missing?'Incomplete forecast':'Below selected thresholds'}</div>
    <div className="wxLine wxLabels"><span>Route sample</span><span>Wind · km/h　 Waves · m</span></div>
    {stops.map((s,i)=><button key={s.name} className="wxRow" aria-pressed={selected===i} onClick={()=>{choose(i);map.current?.panTo(s.point)}}>
      <span>{risk(values[i])?'⚠ ':''}{s.name}</span><span>{show(values[i].wind)}</span><span>{show(values[i].wave)}</span></button>)}
    <details><summary>Review thresholds · {maxWind} km/h · {maxWave} m</summary>
     <p>Illustrative settings for comparison only. These are not vessel operating limits.</p>
     <label>Wind · {maxWind} km/h<input type="range" min="5" max="120" step="5" value={maxWind} onChange={e=>limitWind(+e.target.value)}/></label>
     <label>Waves · {maxWave} m<input type="range" min=".5" max="10" step=".5" value={maxWave} onChange={e=>limitWave(+e.target.value)}/></label>
    </details></>}
   </>}
  </aside>
  {data&&<div className="wxTime">
   <div className="wxLine"><button aria-label={playing?'Pause timeline':'Play timeline'} onClick={()=>play(!playing)}>{playing?<Pause/>:<Play/>}</button>
    <strong>{stamp}</strong><span>+{step} h</span></div>
   <input type="range" aria-label="Forecast hour" min="0" max="48" value={step} onChange={e=>{play(false);jump(+e.target.value)}}/>
   <div className="wxLine">{[0,6,12,18,24,30,36,42,48].map(x=><button key={x} onClick={()=>{play(false);jump(x)}}>+{x}h</button>)}</div>
  </div>}
  {data&&<section className="wxCases"><h2>Storm tracks</h2><p>Latest reported positions worldwide · independent of forecast time</p>
   {data.errors.includes('Storms')?'Storm feed unavailable':!data.storms.length?'No open storm point tracks returned.':data.storms.map((s,i)=>{
    const last=s.track.at(-1)!;
    return <button key={i} onClick={()=>{track(true);map.current?.setView(last.point,5)}}>{s.title}<small>{utc(last.time)}</small></button>;
   })}</section>}
 </div>
 <p className="wxNote">{data&&'Retrieved '+utc(data.loaded)+' · '}Forecast values are for the same hour at every sample, independent of arrival time. Shading and arrows interpolate a 2° grid. Blank areas and dashes indicate unavailable coverage. Storm reports may be delayed. Check official advisories.</p>
 <div className="wxSources"><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> · <a href="https://eonet.gsfc.nasa.gov/" target="_blank" rel="noreferrer">NASA EONET</a></div>
 </>;
}
