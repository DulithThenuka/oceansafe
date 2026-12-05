import {useState,useEffect} from 'react';

type Match={voyage_id:string;vessel_id:string;vessel_name:string;reached_waypoint:number;
  start_no:number;end_no:number;miles:number;latitude:number;longitude:number};

export function RouteMatches({reportId}:{reportId:string}){
  const [open,setOpen]=useState(false);
  const [version,refresh]=useState(0);
  const [rows,setRows]=useState<Match[]|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!open)return;
    const abort=new AbortController();
    let active=true;
    const timer=setTimeout(()=>abort.abort(),15000);
    setRows(null);setError('');
    async function load(){
      try{
        const res=await fetch('/api/v1/hazards/'+reportId+'/route-matches',{signal:abort.signal,cache:'no-store'});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw new Error('Could not load route matches (HTTP '+res.status+').');
        const data:Match[]=await res.json();
        if(active)setRows(data);
      }catch(e){if(active)setError(abort.signal.aborted?'Route preview timed out. Refresh to retry.':e instanceof Error?e.message:'Could not load routes.');}
      finally{clearTimeout(timer);}
    }
    void load();
    return ()=>{active=false;abort.abort();clearTimeout(timer);};
  },[reportId,open,version]);
  return <section><button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>
    {open?'Hide route matches':'Preview route matches'}</button>
    {open && <><div className="heading"><h3>Route matches</h3><button type="button" className="secondary" onClick={()=>refresh(n=>n+1)}>Refresh matches</button></div>
      <p>Remaining planned segments within 25 NM of this report. Routes with unconfirmed progress are checked in full.</p>
      {error && <p role="alert">{error}</p>}{!error && !rows && <p>Checking routes…</p>}
      {rows?.length===0 && <p>No matching remaining segments on other active voyages.</p>}
      {rows?.map(m=><article className="logRecord" key={m.voyage_id}><strong>{m.vessel_name} · {m.miles.toFixed(2)} NM</strong>
        <p>Waypoints {m.start_no} → {m.end_no} · Closest point {m.latitude.toFixed(5)}°, {m.longitude.toFixed(5)}°</p>
        <p>{m.reached_waypoint?'Last confirmed waypoint: '+m.reached_waypoint:'Progress unconfirmed'}</p>
        <a href={'#voyage/'+m.vessel_id+'/trip/'+m.voyage_id}>Open voyage</a></article>)}
    </>}
  </section>;
}
