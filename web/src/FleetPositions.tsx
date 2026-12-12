import {ArrowUpRight,LocateFixed,RefreshCw,Route,Search} from 'lucide-react';
import {VoyageTrackLayer} from './VoyageTrackLayer';
import {useEffect, useMemo, useRef, useState, type RefObject} from 'react';
import * as L from 'leaflet';
import {request} from './api';

const labels={recent:'Within 6 hours',outside:'Outside the 6-hour window',unreported:'No check-in'} as const;
type Freshness=keyof typeof labels;
type Position = {id:string; vesselName:string; registrationNumber:string; latitude:number|null;
  longitude:number|null; observedAt:string|null; freshness:Freshness};

export function FleetPositions({map,onOpen,onCounts,viewing}:{map:RefObject<L.Map|null>;onOpen:()=>void;viewing:boolean;
  onCounts:(data:{total:number;reported:number;recent:number;loaded:boolean;failed:boolean})=>void}) {
  const reveal=useRef(onOpen);reveal.current=onOpen;
  const [query,search]=useState('');
  const [updated,stamp]=useState('');
  const [focused,focus]=useState('');
  const [note,message]=useState('');
  const list=useRef<HTMLDivElement>(null);
  const [fleet,setFleet]=useState<Position[]|null>(null);
  const [error,setError]=useState('');
  const [version,refresh]=useState(0);
  const [selected,setSelected]=useState<Position|null>(null);
  const [filter,setFilter]=useState<'all'|Freshness>('all');
  const visible=useMemo(()=>fleet?.filter(v=>(filter==='all'||v.freshness===filter)&&
    (v.vesselName+' '+v.registrationNumber).toLowerCase().includes(query.trim().toLowerCase())),[fleet,filter,query]);
  const firstView=useRef(true);

  useEffect(()=>{
    const abort=new AbortController();
    const timeout=setTimeout(()=>abort.abort(),15000);
    let active=true;
    request<Position[]>('positions',{signal:abort.signal,cache:'no-store'}).then(data=>{
      if(!abort.signal.aborted){setFleet(data);setError('');stamp(new Date().toLocaleTimeString());}
    }).catch(()=>{if(active)setError('Could not refresh vessel positions.');}).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;abort.abort();clearTimeout(timeout);};
  },[version]);
  useEffect(()=>{
    const timer=setInterval(()=>refresh(v=>v+1),30000);
    return ()=>clearInterval(timer);
  },[]);

  useEffect(()=>{
    if(fleet&&selected&&!visible?.some(v=>v.id===selected.id))setSelected(null);
  },[visible,selected,fleet]);
  useEffect(()=>{
    onCounts({total:fleet?.length??0,reported:fleet?.filter(isPositioned).length??0,
      recent:fleet?.filter(v=>v.freshness==='recent'&&isPositioned(v)).length??0,
      loaded:fleet!==null,failed:!!error});
  },[fleet,error,onCounts]);

  function locate(v:Position){
    if(!isPositioned(v))return;
    setSelected(null);focus(v.id);message('');
    const view=map.current;
    if(!view)return;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('osLite'))view.setView([v.latitude!,v.longitude!],10);
    else view.flyTo([v.latitude!,v.longitude!],10,{duration:.7});
  }
  useEffect(()=>{
    const view=map.current;
    if(!view)return;
    const layer=L.layerGroup().addTo(view);
    const bounds=L.latLngBounds([]);
    for(const v of visible||[]){
      if(!isPositioned(v))continue;
      const point=L.latLng(v.latitude!,v.longitude!);
      bounds.extend(point);
      const icon=L.divIcon({className:'mcPin '+(selected?.id===v.id?'miSelected ':'')+(v.freshness==='recent'?'mcFresh':'mcOld')+(focused===v.id?' mcPicked':''),
        iconSize:[30,30],iconAnchor:[15,15],html:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12V7h14v5M9 7V4h6v3M12 10l10 4-4 6H6l-4-6zM12 10v10"/></svg>'});
      const label=document.createElement('span');
      label.textContent=v.vesselName+' · '+labels[v.freshness];
      L.marker(point,{icon,title:v.vesselName,alt:v.vesselName,riseOnHover:true,zIndexOffset:focused===v.id?200:0})
        .bindTooltip(label,{direction:'top',offset:[0,-13]})
        .on('click',()=>{
          focus(v.id);setSelected(v);reveal.current();message('');
          requestAnimationFrame(()=>list.current?.closest('.mcBody')?.scrollTo(0,0));
        }).addTo(layer);
    }
    function fit(){
      if(bounds.isValid()){
        view!.fitBounds(bounds,{paddingTopLeft:[48,112],paddingBottomRight:[48,65],maxZoom:10});
        message('');
      }else{reveal.current();message('No reported positions match this view.');}
    }
    view.on('fitfleet',fit);
    if(firstView.current&&bounds.isValid()){fit();firstView.current=false;}
    return ()=>{view.off('fitfleet',fit);layer.remove();};
  },[map,visible,focused,selected,viewing]);

  return <section aria-label="Fleet positions">
    <div className="heading"><h2>Fleet positions</h2>
      <button className="secondary" title="Refresh positions" aria-label="Refresh positions" onClick={()=>refresh(v=>v+1)}><RefreshCw/></button></div>
    <p className="mcSub">{updated?'Updated '+updated+' · ':''}Checks every 30 seconds</p>
    <label className="mcFind"><Search/><input type="search" placeholder="Vessel or registration" aria-label="Find a vessel" value={query}
      onChange={e=>{search(e.target.value);message('');setSelected(null);}}/></label>
    <label><select aria-label="Position freshness" value={filter} onChange={e=>{
      firstView.current=true;setSelected(null);setFilter(e.target.value as typeof filter);message('');focus('');
    }}>
      <option value="all">All vessels</option>
      {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></label>
    {note&&<p role="status">{note}</p>}
    {error&&<p role="alert">{error}</p>}
    {!fleet&&!error&&<p>Loading fleet…</p>}
    {selected&&<VoyageTrackLayer key={selected.id} id={selected.id} name={selected.vesselName}
      map={map} version={version} viewing={viewing} close={()=>{focus('');setSelected(null)}}/>}
    {fleet&&!visible?.length&&<p>{fleet.length?'No matching vessels.':'No vessels registered.'}</p>}
    {selected&&<button className="miBack secondary" onClick={()=>{setSelected(null);focus('')}}>Show fleet list</button>}
    <div hidden={!!selected} ref={list} className="mcList">
      {visible?.map(v=><article className={focused===v.id?'mcChosen':''} key={v.id}>
        <div className="mcBetween"><strong>{v.vesselName}</strong><small>{v.registrationNumber}</small></div>
        <span className={'mcFlag '+v.freshness}>{labels[v.freshness]}</span>
        {isPositioned(v)&&<>
          <button className="mcLocate" onClick={()=>locate(v)}><LocateFixed/>{v.latitude!.toFixed(4)}°, {v.longitude!.toFixed(4)}°</button>
          <time dateTime={v.observedAt!}>Observed {new Date(v.observedAt!).toLocaleString()}</time>
        </>}
        <div className="mcBetween"><button className="secondary" onClick={()=>{
          setSelected(v);focus(v.id);list.current?.closest('.mcBody')?.scrollTo(0,0);
        }}><Route/> Voyage track</button><a href={'#voyage/'+v.id}>Voyage log <ArrowUpRight/></a></div>
      </article>)}
    </div>
  </section>;
}
function isPositioned(v:Position){return v.latitude!=null&&v.longitude!=null&&!!v.observedAt;}
