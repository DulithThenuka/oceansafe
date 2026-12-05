import {useEffect,useState} from 'react';
import {request} from './api';

type TimelineEvent = {event_time:string; title:string; actor:string; detail:string; report_id:string|null; delivery_id:string|null};

export function VoyageTimeline({path,revision}:{path:string;revision:number}) {
  const [events,setEvents] = useState<TimelineEvent[]|null>(null);
  const [failed,setFailed] = useState(false);
  const [version,refresh] = useState(0);
  useEffect(()=>{
    const changed = () => refresh(v=>v+1);
    window.addEventListener('voyage-updated',changed);
    return () => window.removeEventListener('voyage-updated',changed);
  },[]);
  useEffect(()=>{
    const controller = new AbortController();
    request<TimelineEvent[]>(path,{signal:controller.signal,cache:'no-store'}).then(rows=>{
      if (!controller.signal.aborted) {setEvents(rows); setFailed(false);}
    }).catch(()=>{if (!controller.signal.aborted) setFailed(true);});
    const timer = setTimeout(()=>refresh(v=>v+1),30000);
    return ()=>{controller.abort(); clearTimeout(timer);};
  },[path,revision,version]);

  return <section className="panel"><div className="heading"><h2>Voyage timeline</h2>
    <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh timeline</button></div>
    {failed && <p role="alert">Could not refresh the timeline. Try again.</p>}
    {!failed && events===null && <p>Loading timeline…</p>}
    {!failed && events?.length===0 && <p>No events for this voyage.</p>}
    {events && events.length>0 && <ol>{events.map((event,index)=>
      <li className="logRecord" key={index}><strong>{event.report_id && event.delivery_id
        ? <a href={'#hazards/'+event.report_id+'/delivery/'+event.delivery_id}>{event.title}</a>
        : event.title}</strong>
        <p><time dateTime={event.event_time}>{new Date(event.event_time).toLocaleString()}</time> · {event.actor}</p>
        <p>{event.detail}</p></li>)}</ol>}
  </section>;
}
