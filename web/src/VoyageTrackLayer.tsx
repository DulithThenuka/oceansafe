import {useEffect,useMemo,useRef,useState,type RefObject} from 'react';
import * as L from 'leaflet';
import {createPortal} from 'react-dom';
import {align,between,course} from './trackMath';
import {Pause,Play,X,SkipBack,SkipForward,Focus,ArrowUpRight} from 'lucide-react';
import {request} from './api';
import {trackPoints} from './trackPoints';

type Trip={id:string;origin:string;destination:string;departed_at:string;waypoints?:{latitude:number;longitude:number}[]};
type Fix={voyageId:string|null;entry:{latitude:number;longitude:number;observedAt:string;foodPortions?:number;peopleOnBoard?:number}};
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
        if(active){
          setHistory({trips,fixes});setError(false);
          select(old=>old||trips[0]?.id||'');
        }
      }).catch(()=>{if(active)setError(true);}).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;abort.abort();clearTimeout(timeout);};
  },[id,version]);

  const [split,compare]=useState(false);
  const [percent,slide]=useState(50);
  const [speed,rate]=useState(1);
  const [planned,show]=useState(true);
  const [estimate,allow]=useState(false);
  const trip=history?.trips.find(t=>t.id===choice)??history?.trips[0];
  const tripId=trip?.id;
  useEffect(()=>{
    if(tripId&&choice&&choice!==tripId){select(tripId);seek(null);play(false);compare(false)}
  },[tripId,choice]);
  const fixes=useMemo(()=>tripId?history!.fixes.filter(r=>r.voyageId===tripId):[],[tripId,history]);
  const points=useMemo(()=>trackPoints(fixes),[fixes]);
  const plan=useMemo(()=>align(trackPoints([...(trip?.waypoints??[])].reverse().map(entry=>({entry}))),points[0]),[trip,points]);
  const comparing=split&&planned&&plan.length>0&&points.length>0;
  const last=points.length-1;
  const cursor=Math.min(step??last,last);
  const index=Math.floor(cursor);
  const frac=cursor-index;
  const fix=fixes[last-index]?.entry;
  const next=fixes[last-index-1]?.entry;
  const a=points[index],b=points[index+1];
  const pos=a&&frac&&b?between(a,b,frac):a;
  const when=fix?Date.parse(fix.observedAt):0;
  const at=frac&&next?when+frac*(Date.parse(next.observedAt)-when):when;
  const start=frac?index:index-1;
  const bearing=start>=0?course(points[start],points[start+1]):null;
  const distance=useMemo(()=>points.map((p,i)=>i?L.latLng(points[i-1]).distanceTo(p)/1852:0),[points]);
  const nm=distance.slice(0,index+1).reduce((s,n)=>s+n,0)+(distance[index+1]??0)*frac;
  const host=map.current?.getContainer().parentElement;
  const bounds=useMemo(()=>L.latLngBounds([...points,...(planned?plan:[])]),[points,plan,planned]);
  useEffect(()=>{
    const view=map.current;
    if(!view)return;
    const before=view.getPane('miPlan')||view.createPane('miPlan');
    const after=view.getPane('miActual')||view.createPane('miActual');
    before.style.zIndex='425';after.style.zIndex='430';
    const clip=()=>{
      if(!comparing||!viewing)return;
      const edge=view.containerPointToLayerPoint([view.getSize().x*percent/100,0]).x;
      before.style.clipPath='polygon(-99999px -99999px,'+edge+'px -99999px,'+edge+'px 99999px,-99999px 99999px)';
      after.style.clipPath='polygon('+edge+'px -99999px,99999px -99999px,99999px 99999px,'+edge+'px 99999px)';
    };
    clip();view.on('move resize',clip);
    return ()=>{view.off('move resize',clip);before.style.clipPath='';after.style.clipPath=''};
  },[map,percent,comparing,viewing]);
  function fit(){
    const view=map.current;
    if(!view||!bounds.isValid())return;
    const {x,y}=view.getSize();
    const rail=x>650&&!view.getContainer().closest('.mcFull')?123:32;
    view.stop().fitBounds(bounds,{paddingTopLeft:[rail,Math.min(y*.2,100)],paddingBottomRight:[36,Math.min(y*.43,174)],maxZoom:10,animate:false});
  }
  function jump(n:number){play(false);seek(Math.max(0,Math.min(last,n)))}
  useEffect(()=>{
    if(!playing)return;
    if(!viewing||index>=last||error){play(false);return}
    const timer=setTimeout(()=>seek(index+1),1600/speed);
    return ()=>clearTimeout(timer);
  },[index,last,playing,viewing,speed,error]);
  useEffect(()=>{
    const stop=()=>{if(document.hidden)play(false)};
    document.addEventListener('visibilitychange',stop);
    return ()=>document.removeEventListener('visibilitychange',stop);
  },[]);
  useEffect(()=>{
    const view=map.current;
    if(!view||!tripId||!viewing)return;
    const layer=L.layerGroup().addTo(view);
    if(planned&&plan.length){
      L.polyline(plan,{pane:"miPlan",color:'#ffc577',weight:2.5,dashArray:'7 7',interactive:false}).addTo(layer);
      plan.forEach((p,i)=>L.circleMarker(p,{pane:"miPlan",radius:5,color:'#ffd28a',fillColor:'#563e23',fillOpacity:1})
        .bindTooltip('Planned waypoint '+(i+1)).addTo(layer));
    }
    if(last>0)L.polyline(points,{pane:"miActual",color:'#a3d9d9',weight:2.5,opacity:.6,dashArray:'3 6',interactive:false}).addTo(layer);
    points.forEach((p,i)=>{
      const when=fixes[last-i].entry.observedAt;
      L.circleMarker(p,{pane:"miActual",radius:5,color:'#083335',fillColor:'#8bf4eb',fillOpacity:1})
       .bindTooltip('Report '+(i+1)+' · '+new Date(when).toLocaleString()).on('click',()=>jump(i)).addTo(layer);
    });
    const key=tripId+':'+planned;
    if(bounds.isValid()&&focused.current!==key){fit();focused.current=key}
    view.on('resize',fit);
    return ()=>{view.off('resize',fit);layer.remove()};
  },[map,tripId,points,fixes,viewing,planned,plan,bounds]);
  useEffect(()=>{
    const view=map.current;
    if(!view||!viewing||!pos)return;
    const layer=L.layerGroup().addTo(view);
    if(index>0)L.polyline(points.slice(0,index+1),{pane:"miActual",color:'#72eee1',weight:3.5,interactive:false}).addTo(layer);
    const arrow=bearing===null?'●':'<svg viewBox="0 0 28 28" style="transform:rotate('+bearing+'deg)"><path d="M14 2 24 25 14 20 4 25Z"/></svg>';
    const icon=L.divIcon({className:'miCursor'+(frac?' miEstimate':''),iconSize:[34,34],html:arrow});
    const text=document.createElement('span');
    text.textContent=frac?'Estimate':name+' · '+(index+1)+'/'+points.length;
    if(!comparing)L.marker(pos,{icon,interactive:false,keyboard:false,zIndexOffset:450}).bindTooltip(text,{permanent:true,direction:'auto',offset:[18,0],className:'miTag'}).addTo(layer);
    const pixel=view.latLngToContainerPoint(pos),size=view.getSize();
    if(step!==null&&(pixel.x<40||pixel.x>size.x-40||pixel.y<60||pixel.y>size.y-125))
      view.panTo(pos,{animate:false});
    return ()=>{layer.remove()};
  },[map,index,frac,points,viewing,step,name,bearing,comparing]);
  const stamp=new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
  return <section className="mcTrack miInspect">
    <div className="mcBetween"><strong>{name}</strong><button className="secondary" aria-label="Hide track" onClick={close}><X/></button></div>
    {error&&<p role="alert">Track refresh failed. Refresh positions to retry.</p>}
    {!history&&!error&&<p>Loading voyage history…</p>}
    {history&&(!trip?<p>No recorded voyages.</p>:<>
      <label>Voyage<select value={tripId} onChange={e=>{select(e.target.value);compare(false);play(false);seek(null);focused.current=''}}>
        {history.trips.map(t=><option key={t.id} value={t.id}>{t.origin} → {t.destination} · {new Date(t.departed_at).toLocaleDateString()}</option>)}
      </select></label>
      <div className="miSwitch">
        <button aria-pressed={planned} disabled={!plan.length} onClick={()=>{compare(false);show(!planned)}}>{plan.length?'Planned route':'No plan'}</button>
        {plan.length>0&&fix&&<button aria-pressed={comparing} onClick={()=>{show(true);compare(!comparing);slide(50)}}>Compare</button>}
        <button aria-label="Fit voyage" onClick={fit} disabled={!bounds.isValid()}><Focus/> Fit</button>
      </div>
      {fix?<><p className="miStatus">{frac?'Interpolated estimate':'Reported check-in'} · {stamp}</p>
      <strong>{pos[0].toFixed(4)}°, {L.latLng(pos).wrap().lng.toFixed(4)}°</strong>
      <div className="miData"><div>Track length<b>{nm.toFixed(1)} NM</b></div><div>Leg bearing<b>{bearing===null?'—':Math.round(bearing)%360+'°'}</b></div>
        {!frac&&<><div>People aboard<b>{fix.peopleOnBoard??'—'}</b></div><div>Food portions<b>{fix.foodPortions??'—'}</b></div></>}
      </div>
      {last>0&&<label className="miCheck"><input type="checkbox" checked={estimate} onChange={e=>{allow(e.target.checked);jump(index)}}/>Estimate between reports</label>}
      <small>Lines join check-ins. Bearing is calculated from the leg, not a live heading. {estimate&&'Drag between points for a linear estimate only.'}</small>
      </>:<p>No check-ins for this voyage.</p>}
      <a className="miLink" href={'#voyage/'+id+'/trip/'+tripId}>Open voyage log <ArrowUpRight/></a>
    </>)}
    {host&&viewing&&comparing&&createPortal(<div className="miSplit">
      <span style={{left:percent+'%'}}/><input type="range" min="0" max="100" value={percent}
       aria-label="Compare planned route on left with reported track on right" onChange={e=>slide(Number(e.target.value))}/>
    </div>,host)}
    {host&&viewing&&fix&&createPortal(<div className={'miDock'+(frac?' miGuess':'')}>
      <div className="miInfo"><strong>{name}</strong><span>{frac?'Estimate':'Report '+(index+1)+' / '+points.length} · {stamp}</span>
      <button aria-label="Close replay" onClick={close}><X/></button></div>
      {last>0&&<div className="miControls">
        <button aria-label="Previous report" disabled={cursor===0} onClick={()=>jump(Math.ceil(cursor)-1)}><SkipBack/></button>
        <button className="miPlay" disabled={error} aria-label={playing?'Pause playback':'Play track'} onClick={()=>{
          if(index===last)seek(0);play(!playing);
        }}>{playing?<Pause/>:<Play/>}</button>
        <button aria-label="Next report" disabled={index===last} onClick={()=>jump(index+1)}><SkipForward/></button>
        <input aria-label="Voyage timeline" type="range" min="0" max={last} step={estimate ? 0.01 : 1} value={cursor}
          aria-valuetext={(frac?'Estimated ':'Reported ')+stamp} onChange={e=>jump(Number(e.target.value))}/>
        <button title="Playback speed" aria-label="Playback speed" onClick={()=>rate(speed===4?1:speed*2)}>{speed}×</button>
      </div>}
      <div className="miLegend">{comparing?<button onClick={()=>compare(false)}>Planned ← Compare → Reported · Exit</button>:<><span>Reported</span>{planned&&plan.length>0&&<span>Planned</span>}</>}<small>{error?'Refresh failed':last?'One step per report':'Single report'}</small></div>
    </div>,host)}
  </section>;
}
