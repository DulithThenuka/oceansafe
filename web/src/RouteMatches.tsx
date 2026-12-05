import {useState,useEffect} from 'react';

type Match={route_version:number;receiving:boolean;voyage_id:string;vessel_id:string;vessel_name:string;reached_waypoint:number;
  start_no:number;end_no:number;miles:number;latitude:number;longitude:number};

export function RouteMatches({reportId,busy,issue}:{reportId:string;busy:boolean;issue:(body:unknown)=>Promise<boolean>}){
  const [open,setOpen]=useState(false);
  const [version,refresh]=useState(0);
  const [rows,setRows]=useState<Match[]|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [note,setNote]=useState('');
  const [feedback,setFeedback]=useState('');
  function reload(){setRows(null);setSelected([]);refresh(n=>n+1);}
  async function send(){
    if(!selected.length || !note.trim()){setFeedback('Select a receiving vessel and enter a route warning note.');return;}
    setFeedback('');
    const recipients=(rows??[]).filter(m=>selected.includes(m.vessel_id)).map(m=>({
      vesselId:m.vessel_id,voyageId:m.voyage_id,version:m.route_version,startNo:m.start_no,endNo:m.end_no
    }));
    if(!await issue({note:note.trim(),recipients}))reload();
  }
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
  return <section><button type="button" className="secondary" aria-expanded={open} disabled={busy} onClick={()=>{setSelected([]);setOpen(!open);}}>
    {open?'Hide route matches':'Preview route matches'}</button>
    {open && <><div className="heading"><h3>Route matches</h3><button type="button" className="secondary" disabled={busy} onClick={reload}>Refresh matches</button></div>
      <p>Remaining planned segments within 25 NM of this report. Routes with unconfirmed progress are checked in full.</p>
      {error && <p role="alert">{error}</p>}{!error && !rows && <p>Checking routes…</p>}
      {rows?.length===0 && <p>No matching remaining segments on other active voyages.</p>}
      {rows?.map(m=><article className="logRecord" key={m.voyage_id}><label><span><input style={{width:'auto'}} type="checkbox" disabled={busy || !m.receiving}
          checked={selected.includes(m.vessel_id)} onChange={e=>setSelected(e.target.checked?[...selected,m.vessel_id]:selected.filter(id=>id!==m.vessel_id))}/> <strong>{m.vessel_name} · {m.miles.toFixed(2)} NM</strong></span></label>{!m.receiving && <p>No receiving captain configured.</p>}
        <p>Waypoints {m.start_no} → {m.end_no} · Closest point {m.latitude.toFixed(5)}°, {m.longitude.toFixed(5)}°</p>
        <p>{m.reached_waypoint?'Last confirmed waypoint: '+m.reached_waypoint:'Progress unconfirmed'}</p>
        <a href={'#voyage/'+m.vessel_id+'/trip/'+m.voyage_id}>Open voyage</a></article>)}
      {rows?.some(m=>m.receiving) && <><label>Route warning note<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
        <button type="button" disabled={busy} onClick={()=>void send()}>Issue route warning ({selected.length})</button>
        {feedback && <p role="alert">{feedback}</p>}</>}
    </>}
  </section>;
}
