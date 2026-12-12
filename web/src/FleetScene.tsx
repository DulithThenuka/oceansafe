import {useEffect,useRef,useState} from 'react';
import {Anchor,ArrowUpRight,ChevronDown,ChevronLeft,ChevronRight,Compass,Map,Pause,Play,Plus,RefreshCw,Search,Ship,Users,Utensils,X} from 'lucide-react';
import {WaterLight} from './WaterLight';
import {kinds,request} from './api';
import type {Logged} from './voyageCsv';
import './fleetStudio.css';

type Row={vesselName:string;registrationNumber:string;homeHarbor:string;status:string;id?:string;vesselType?:string;people?:number|null;observed?:string|null};
type Props={rows:Row[];register?:()=>void;filter?:(port:string)=>void;selected?:string};
const colors=['#d6ff69','#f0faf3','#7db498','#ffce76'];
const stamp=(iso:string)=>new Date(iso).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const status=(row:Row)=>row.status==='ACTIVE'?'Active':'Maintenance';

function groups(rows:Row[],key:(r:Row)=>string){
  const totals=new globalThis.Map<string,number>();
  for(const row of rows){const name=key(row);totals.set(name,(totals.get(name)??0)+1);}
  return [...totals].sort((a,b)=>b[1]-a[1]);
}
function Clock(){
  const [now,set]=useState(new Date());
  useEffect(()=>{const timer=setInterval(()=>set(new Date()),1000);return ()=>clearInterval(timer);},[]);
  return <time dateTime={now.toISOString()}>{now.toISOString().slice(11,19)} UTC</time>;
}
function Overview({rows,ports}:{rows:Row[];ports:[string,number][]}){
  const active=rows.filter(v=>v.status==='ACTIVE').length;
  const ratio=rows.length?active/rows.length:0;
  const biggest=ports[0]?.[1]||1;
  return <div className="osStats">
    <div>Registered <Ship/><strong>{rows.length}</strong>
      <div className="osDots" aria-hidden>{Array.from({length:24},(_,i)=><i key={i} className={i<Math.min(rows.length,24)?'on':''}/>)}</div>
    </div>
    <div>Home harbors <Anchor/><strong>{ports.length}</strong>
      <div className="osStems" aria-hidden>{ports.slice(0,10).map(([name,n])=><i key={name} style={{height:Math.max(8,26*n/biggest)}}/>)}</div>
    </div>
    <div>Maintenance<strong>{rows.length-active}</strong>
      <div className="osMeter" aria-hidden>{Array.from({length:20},(_,i)=><i key={i} className={rows.length&&i<Math.round(20*(1-ratio))?'on':''}/>)}</div>
    </div>
    <div>Active share
      <div className="osGauge">
        <svg viewBox="0 0 120 68" aria-hidden><path d="M8 61a52 52 0 0 1 104 0" pathLength="100"/>
          <path d="M8 61a52 52 0 0 1 104 0" pathLength="100" style={{strokeDasharray:ratio*100+' 100'}}/></svg>
        <b>{rows.length?Math.round(ratio*100)+'%':'—'}</b>
      </div>
    </div>
  </div>;
}

function Checkins({vessel,onReading}:{vessel:Row;onReading:(value?:Logged['entry'])=>void}){
  const [rows,setRows]=useState<Logged[]>([]);
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [metric,change]=useState<'foodPortions'|'peopleOnBoard'>('foodPortions');
  const [index,inspect]=useState<number|null>(null);
  const [revision,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let alive=true;
    const timeout=setTimeout(()=>controller.abort(),12000);
    setState('loading');
    request<Logged[]>('vessels/'+vessel.id+'/checkins',{signal:controller.signal,cache:'no-store'})
      .then(data=>{
        if(!alive)return;
        setRows([...data].sort((a,b)=>Date.parse(a.entry.observedAt)-Date.parse(b.entry.observedAt)).slice(-12));
        inspect(null);setState('ready');
      }).catch(()=>{if(alive)setState('error');}).finally(()=>clearTimeout(timeout));
    return ()=>{alive=false;clearTimeout(timeout);controller.abort();};
  },[revision,vessel.id]);
  const max=Math.max(1,...rows.map(r=>r.entry[metric]));
  const point=rows[index??rows.length-1]?.entry;
  useEffect(()=>{onReading(state==='ready'?point:undefined);},[point,state,onReading]);
  const unit=metric==='foodPortions'?'portions':'aboard';
  return <>
    <div className="osLine"><h2>Check-in history</h2>
      <div className="osControls">
        <button aria-label="Food portions" title="Food portions" aria-pressed={metric==='foodPortions'} onClick={()=>change('foodPortions')}><Utensils/></button>
        <button aria-label="People aboard" title="People aboard" aria-pressed={metric==='peopleOnBoard'} onClick={()=>change('peopleOnBoard')}><Users/></button>
        <button aria-label="Refresh reports" title="Refresh reports" disabled={state==='loading'} onClick={()=>retry(n=>n+1)}><RefreshCw/></button>
      </div>
    </div>
    <small className="chartCaption">{vessel.vesselName} · Up to 12 reports across voyages</small>
    {state==='error'?<p role="alert">Reports unavailable. Use refresh to retry.</p>:state==='loading'?<p className="waitReports" role="status">Loading reports…</p>:
      !point?<div className="emptyReports"><Compass/><div><strong>No check-ins yet</strong>
        <small>Reports for {vessel.vesselName} will appear here.</small></div>
        <a href={'#voyage/'+vessel.id}>Voyage log <ArrowUpRight/></a></div>:<>
      <div className="osReading" aria-live="polite"><b>{point[metric]} {unit}</b> {stamp(point.observedAt)}</div>
      <div className="osBars">{rows.map(({entry},i)=>
        <button key={entry.id||i} aria-label={stamp(entry.observedAt)+' · '+entry[metric]+' '+unit}
          aria-pressed={entry===point} onFocus={()=>inspect(i)} onPointerEnter={()=>inspect(i)} onClick={()=>inspect(i)}>
          <span><i style={{height:Math.max(3,entry[metric]/max*100)+'%'}}/></span>
          <small>{new Date(entry.observedAt).toLocaleDateString(undefined,{day:'numeric',month:'numeric'})}</small>
        </button>)}</div></>}
  </>;
}

export function FleetScene({rows,register,filter,selected}:Props){
  const [reading,setReading]=useState<Logged['entry']>();
  const [focus,choose]=useState('');
  const [open,toggle]=useState(false);
  const [search,setSearch]=useState('');
  const [group,setGroup]=useState('');
  const [view,setView]=useState<'reports'|'harbors'>(register?'reports':'harbors');
  const [paused,pause]=useState(()=>{try{return localStorage.getItem('oceansafe:still')==='true';}catch{return false;}});
  const [limited,limit]=useState(true);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>limit(media.matches||document.documentElement.classList.contains('osLite'));
    update();media.addEventListener('change',update);window.addEventListener('oceansafe-display',update);
    return ()=>{media.removeEventListener('change',update);window.removeEventListener('oceansafe-display',update);};
  },[]);
  function motion(){
    try{localStorage.setItem('oceansafe:still',String(!paused));}catch{/* Volatile preference. */}
    pause(!paused);
  }
  const trigger=useRef<HTMLButtonElement>(null);
  const matches=rows.filter(v=>(!group||(v.vesselType||v.homeHarbor)===group)&&
    [v.vesselName,v.registrationNumber,v.homeHarbor].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const vessel=rows.find(v=>v.registrationNumber===focus)??rows[0];
  const ports=groups(rows,v=>v.homeHarbor);
  const mix=groups(rows,v=>v.vesselType||v.homeHarbor);
  const typed=!!rows[0]?.vesselType;
  const isOpen=open&&!!vessel;
  useEffect(()=>{
    function escape(e:KeyboardEvent){if(e.key==='Escape'){toggle(false);trigger.current?.focus();}}
    if(isOpen)window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[isOpen]);
  function step(n:number){
    const next=(rows.indexOf(vessel)+n+rows.length)%rows.length;
    setReading(undefined);choose(rows[next].registrationNumber);
  }
  return <section className={'scene osStudio'+((limited||paused)?' osStill':'')}>
    <div className="osPhoto" aria-hidden><div/>{!limited&&!paused&&<WaterLight/>}</div>
    <div className="osStage">
      <div className="osTop">
        <div><h1>{filter?'Fleet registry':'Fleet dashboard'}</h1><div className="osTime"><Compass/> Sri Lanka <Clock/></div></div>
        <div className="osTools">
          {register&&<a href="#map"><Map/> Marine map <ArrowUpRight/></a>}
          {!limited&&<button aria-label={paused?'Play motion':'Pause motion'} title={paused?'Play motion':'Pause motion'} onClick={motion}>{paused?<Play/>:<Pause/>}</button>}
        </div>
      </div>
      {vessel&&<div className="osSpot">
        <small className="osCaption">Vessel spotlight</small>
        <div className="osSelector">
          {rows.length>1&&<button aria-label="Previous vessel" onClick={()=>step(-1)}><ChevronLeft/></button>}
          <button ref={trigger} aria-expanded={open} aria-controls="osDetails" onClick={()=>toggle(!open)}><Ship/><span>{vessel.vesselName}</span><ChevronDown/></button>
          {rows.length>1&&<button aria-label="Next vessel" onClick={()=>step(1)}><ChevronRight/></button>}
        </div>
        <div className="osBeacon" aria-hidden><i/></div>
      </div>}
      {isOpen&&<div id="osDetails" className="osGlass" key={vessel.registrationNumber}>
        <div className="osLine"><small>{vessel.registrationNumber}</small><button aria-label="Close vessel details" onClick={()=>{toggle(false);trigger.current?.focus();}}><X/></button></div>
        <h2>{vessel.vesselName}</h2><p>{vessel.vesselType?kinds[vessel.vesselType]:'Vessel'} · {status(vessel)}</p>
        <div className="osLine">Home harbor <b>{vessel.homeHarbor}</b></div>
        {register&&view==='reports'&&reading&&<div className="osFix">
          <small>Selected report · {stamp(reading.observedAt)}</small>
          <div>{reading.latitude}°, {reading.longitude}°</div>
          <div className="osLine"><span>{reading.peopleOnBoard} aboard</span><span>{reading.foodPortions} portions</span></div>
        </div>}
        {!vessel.id&&<p>{vessel.observed?'Reported '+stamp(vessel.observed)+' · '+(vessel.people??'—')+' aboard':'No position report'}</p>}
        <a className="osPrimary" href={vessel.id?'#voyage/'+vessel.id:'#fleet'}>{vessel.id?'Open voyage log':'Fleet overview'}<ArrowUpRight/></a>
      </div>}
    </div>
    <aside className="osSide">
      <section className="osGlass osSummary">
        <div className="osLine"><h2>Fleet overview</h2><small>{register?'Officer':'Read-only'}</small></div>
        <Overview rows={rows} ports={ports}/>
        {register?<button className="osPrimary" onClick={register}><Plus/> Register vessel</button>:
          !filter?<a className="osPrimary" href="#fleet">Open fleet overview <ArrowUpRight/></a>:null}
      </section>
      <section className="osGlass osRoster">
        <div className="osLine"><h2>Vessels</h2><small>{matches.length} of {rows.length}</small></div>
        <label><Search/><input aria-label="Find vessel" placeholder="Name, harbor or registration" type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        {group&&<button className="osClear" onClick={()=>setGroup('')}>{kinds[group]||group} <X/></button>}
        <div className="osList">
          {!matches.length&&<p>No vessels found.</p>}
          {matches.map(v=><button key={v.registrationNumber} aria-pressed={v===vessel} onClick={()=>{
            if(v!==vessel)setReading(undefined);choose(v.registrationNumber);toggle(true);
            if(window.innerWidth<961)trigger.current?.scrollIntoView({block:'center'});
          }}>
            <b>{v.vesselName.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()}</b>
            <span>{v.vesselName}<small>{v.homeHarbor} · {v.registrationNumber}</small></span>
            <i title={status(v)} aria-label={status(v)} className={v.status==='ACTIVE'?'osGreen':''}/><ChevronRight/>
          </button>)}
        </div>
      </section>
    </aside>
    <section className="osGlass osMix">
      <div className="osLine"><h2>{typed?'Vessel mix':'Harbor mix'}</h2><small>{rows.length} total</small></div>
      <div className="osMixContent">
        <svg viewBox="0 0 120 120" aria-hidden>{mix.slice(0,4).map(([name,n],i)=>
          <g key={name} opacity={!group||group===name?1:.22}>
            <circle cx="60" cy="60" r={54-10*i} stroke="#ffffff12"/>
            <circle cx="60" cy="60" r={54-10*i} pathLength="100" stroke={colors[i]} strokeDasharray={100*n/rows.length+' 100'}/>
          </g>)}</svg>
        <div>{mix.map(([name,n],i)=><button key={name} aria-pressed={group===name} onClick={()=>{setGroup(group===name?'':name);setSearch('');
            if(window.innerWidth<801)document.querySelector('.osRoster')?.scrollIntoView({block:'center'});}}>
          <span><i style={{background:colors[i]||'#9faeaa'}}/>{kinds[name]||name}</span><b>{n} <small>· {Math.round(n*100/rows.length)}%</small></b>
        </button>)}</div>
      </div>
    </section>
    <section className="osGlass osChart">
      {register&&<button className="osSwap" onClick={()=>{setReading(undefined);setView(view==='reports'?'harbors':'reports');}}>{view==='reports'?'Harbors':'Reports'} <ArrowUpRight/></button>}
      {view==='reports'&&vessel?.id?<Checkins key={vessel.id} vessel={vessel} onReading={setReading}/>:<>
        <h2>Home harbors</h2><small>Registered vessels by harbor</small>
        <div className="osBars osHarbors">{ports.map(([name,n])=>
          <button key={name} aria-label={name+' · '+n} title={name+' · '+n} aria-pressed={filter?selected===name:group===name}
            onClick={()=>filter?filter(selected===name?'':name):setGroup(group===name?'':name)}>
            {n}<span><i style={{height:100*n/ports[0][1]+'%'}}/></span><small>{name}</small>
          </button>)}</div>
      </>}
    </section>
  </section>;
}
type ManagerRow={vessel_name:string;registration_number:string;status:string;harbor:string;people_on_board:number|null;observed_at:string|null};

export function ManagerDashboard(){
  const [rows,setRows]=useState<Row[]|null>(null);
  const [failed,setFailed]=useState(false);
  const [version,refresh]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    let mounted=true;
    async function load(){
      try{
        const response=await fetch('/api/v1/manager/overview',{cache:'no-store',signal:controller.signal});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw new Error();
        const data:{vessels:ManagerRow[]}=await response.json();
        if(mounted)setRows(data.vessels.map(v=>({
          vesselName:v.vessel_name,registrationNumber:v.registration_number,status:v.status,homeHarbor:v.harbor,people:v.people_on_board,observed:v.observed_at
        })));
      }catch{if(mounted)setFailed(true);}
      finally{clearTimeout(timeout);}
    }
    void load();
    return ()=>{mounted=false;clearTimeout(timeout);controller.abort();};
  },[version]);
  return <>
    {rows&&<FleetScene rows={rows}/>}
    <section className="panel heading">
      {failed?<span role="alert">Could not load fleet data.</span>:!rows?<span role="status">Loading fleet…</span>:null}
      <a href="#fleet">Open fleet overview →</a>
      <button className="secondary" disabled={!failed&&!rows} onClick={()=>{
        setRows(null);setFailed(false);refresh(n=>n+1);
      }}>Refresh dashboard</button>
    </section>
  </>;
}
