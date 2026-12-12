import {useEffect,useState} from 'react';
import {request} from './api';

type Task = {kind:'acknowledge'|'action'|'receipt'|'position'; id:string; vessel_id:string;
  report_id:string|null; delivery_id:string|null; voyage_id:string|null; details:string; created_at:string};

const labels = {acknowledge:'Acknowledge warning', action:'Complete checklist action', receipt:'Confirm delivery', position:'Report current position'};

export function CaptainInbox({compact=false}:{compact?:boolean}) {
  const [tasks,setTasks] = useState<Task[]|null>(null);
  const [failed,setFailed] = useState(false);
  const [version,refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<Task[]>('captain/tasks',{signal:controller.signal,cache:'no-store'}).then(rows => {
      if (!controller.signal.aborted) {setTasks(rows); setFailed(false);}
    }).catch(() => {if (!controller.signal.aborted) setFailed(true);});
    const timer = setTimeout(() => refresh(v=>v+1),30000);
    return () => {controller.abort(); clearTimeout(timer);};
  },[version]);

  return <>{!compact&&<section className="hero"><h1>Captain’s action inbox</h1><p>Pending tasks for your vessel.</p></section>}
    <section className="panel"><div className="heading"><h2>Pending tasks</h2>
      <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh inbox</button></div>
      {failed && <p role="alert">Could not refresh tasks. Try again.</p>}
      {!failed && tasks===null && <p>Loading tasks…</p>}
      {!failed && tasks?.length===0 && <p>Your vessel has no pending tasks.</p>}
      {tasks?.map(task => <article className="logRecord" key={task.kind+task.id}>
        <h3><a href={task.kind==='position' ? '#voyage/'+task.vessel_id+'/trip/'+task.voyage_id+'/checkin' : task.kind==='receipt'
          ? '#voyage/'+task.vessel_id+'/trip/'+task.voyage_id+'/request/'+task.id
          : '#hazards/'+task.report_id+'/delivery/'+task.delivery_id}>{labels[task.kind]}</a></h3>
        <p>{task.details}</p><time dateTime={task.created_at}>{new Date(task.created_at).toLocaleString()}</time>
      </article>)}
    </section></>;
}
