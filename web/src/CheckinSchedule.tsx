import {useEffect,useState} from 'react';
import {request} from './api';
import {sessionPost} from './sessionPost';
import type {Session} from './main';

type Schedule = {checkin_hours:number|null; last_position:string|null; due_at:string|null};
type Missed = {id:string; vessel_id:string; vessel_name:string; last_position:string|null; due_at:string};
const local=(date:string)=>new Date(date).toLocaleString();

function useScheduleRows<T>(path:string) {
  const [rows,setRows]=useState<T[]|null>(null);
  const [failed,setFailed]=useState(false);
  const [version,setVersion]=useState(0);
  const refresh=()=>setVersion(n=>n+1);
  useEffect(()=>{
    window.addEventListener('voyage-updated',refresh);
    const timer=setInterval(refresh,30000);
    return ()=>{window.removeEventListener('voyage-updated',refresh);clearInterval(timer);};
  },[]);
  useEffect(()=>{
    const abort=new AbortController();
    request<T[]>(path,{signal:abort.signal,cache:'no-store'}).then(data=>{
      if(!abort.signal.aborted){setRows(data);setFailed(false);}
    }).catch(()=>{if(!abort.signal.aborted)setFailed(true);});
    return ()=>abort.abort();
  },[path,version]);
  return {rows,failed,refresh};
}

export function CheckinSchedule({path,session}:{path:string;session:Session}) {
  const {rows,failed,refresh}=useScheduleRows<Schedule>(path);
  const [choice,setChoice]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const schedule=rows?.[0];
  async function save(){
    if(choice===null || busy)return;
    setBusy(true);setNotice('');
    try {
      const response=await sessionPost('/api/v1/maritime/'+path,session,{hours:choice});
      if(response.status===401){location.assign('/login');return;}
      if(!response.ok)throw new Error(response.status===409?'This voyage is no longer active.':'Could not save the schedule. Try again.');
      setChoice(null);setNotice('Schedule saved.');refresh();
    }catch(e){setNotice(e instanceof Error?e.message:'Could not save the schedule.');}
    finally{setBusy(false);}
  }
  return <section className="panel"><h2>Scheduled check-ins</h2>
    {failed && <p role="alert">Could not refresh the schedule. <button onClick={refresh}>Retry</button></p>}
    {rows===null && !failed && <p>Loading schedule…</p>}
    {rows?.length===0 && <p>No active schedule for this voyage.</p>}
    {schedule && <>
      <p>{schedule.last_position?'Last position reported · '+local(schedule.last_position):'No position reported since departure.'}</p>
      <p>{schedule.due_at?'Next check-in due · '+local(schedule.due_at):'Check-in scheduling is off.'}</p>
      {session.canManageVoyage && <form onSubmit={e=>{e.preventDefault();void save();}}>
        <label>Check-in interval<select disabled={busy} value={choice ?? schedule.checkin_hours ?? 0}
          onChange={e=>{setChoice(Number(e.target.value));setNotice('');}}>
          <option value={0}>Off</option>
          {Array.from({length:24},(_,i)=>i+1).map(h=><option key={h} value={h}>Every {h} {h===1?'hour':'hours'}</option>)}
        </select></label>
        <button disabled={busy || choice===null || choice===(schedule.checkin_hours ?? 0)}>{busy?'Saving…':'Save interval'}</button>
      </form>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

export function MissedCheckins() {
  const {rows,failed,refresh}=useScheduleRows<Missed>('missed-checkins');
  return <section className="panel"><div className="heading"><h2>Missed check-ins</h2>
    <button className="secondary" onClick={refresh}>Refresh check-ins</button></div>
    {failed && <p role="alert">Could not refresh missed check-ins. Try again.</p>}
    {!failed && rows===null && <p>Loading check-ins…</p>}
    {!failed && rows?.length===0 && <p>No vessels have missed a scheduled check-in.</p>}
    {rows?.map(row=><article className="logRecord" key={row.id}><h3>{row.vessel_name}</h3>
      <p>Check-in due {local(row.due_at)} · {Math.max(0,Math.floor((Date.now()-Date.parse(row.due_at))/60000))} min overdue</p>
      <p>{row.last_position?'Last reported position · '+local(row.last_position):'No position reported since departure.'}</p>
      <a href={'#voyage/'+row.vessel_id+'/trip/'+row.id}>Open voyage log</a></article>)}
  </section>;
}
