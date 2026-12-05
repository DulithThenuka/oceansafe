import {useEffect,useRef,useState} from 'react';
import {request} from './api';
import {sessionPost} from './sessionPost';
import type {Session} from './main';

type Schedule = {checkin_hours:number|null; last_position:string|null; due_at:string|null};
type Missed = {id:string; vessel_id:string; vessel_name:string; last_position:string|null; due_at:string};
const local=(date:string)=>new Date(date).toLocaleString();

function useScheduleRows<T>(path:string) {
  const [rows,setRows]=useState<T[]|null>(null);
  const [failed,setFailed]=useState('');
  const [version,setVersion]=useState(0);
  const refresh=()=>setVersion(n=>n+1);
  useEffect(()=>{
    window.addEventListener('voyage-updated',refresh);
    const timer=setInterval(refresh,30000);
    return ()=>{window.removeEventListener('voyage-updated',refresh);clearInterval(timer);};
  },[]);
  useEffect(()=>{
    const abort=new AbortController();
    let active=true;
    const timeout=setTimeout(()=>abort.abort(),15000);
    request<T[]>(path,{signal:abort.signal,cache:'no-store'}).then(data=>{
      if(active){setRows(data);setFailed('');}
    }).catch(error=>{
      if(active)setFailed(abort.signal.aborted?'The server took too long to load the schedule.':
        error instanceof Error?error.message:'Could not load scheduled check-ins.');
    }).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;clearTimeout(timeout);abort.abort();};
  },[path,version]);
  return {rows,failed,refresh};
}

export function CheckinSchedule({path,session}:{path:string;session:Session}) {
  const {rows,failed,refresh}=useScheduleRows<Schedule>(path);
  const [choice,setChoice]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const saving=useRef<AbortController|null>(null);
  useEffect(()=>()=>{saving.current?.abort();saving.current=null;},[]);
  const schedule=rows?.[0];
  async function save(){
    if(choice===null || saving.current)return;
    const controller=new AbortController();
    saving.current=controller;
    const timeout=setTimeout(()=>controller.abort(),15000);
    setBusy(true);setNotice('');
    try {
      const response=await sessionPost('/api/v1/maritime/'+path,session,{hours:choice},controller.signal);
      if(saving.current!==controller)return;
      if(response.status===401){location.assign('/login');return;}
      if(!response.ok)throw new Error(response.status===409?'This voyage is no longer active.':'Could not save the schedule (HTTP '+response.status+').');
      setChoice(null);setNotice(choice===0?'Check-in scheduling turned off.':'Saved interval: '+choice+' hour'+(choice===1?'':'s')+'.');refresh();
    }catch(e){
      if(saving.current===controller){
        setNotice(controller.signal.aborted?'Save timed out. Refresh and check the current interval before retrying.':
          e instanceof Error?e.message:'Could not save the schedule.');
        refresh();
      }
    }finally{
      clearTimeout(timeout);
      if(saving.current===controller){saving.current=null;setBusy(false);}
    }
  }
  return <section className="panel"><div className="heading"><h2>Scheduled check-ins</h2>
    <button className="secondary" onClick={refresh}>Refresh schedule</button></div>
    {failed && <p role="alert">{failed}</p>}
    {rows===null && !failed && <p>Loading schedule…</p>}
    {rows?.length===0 && <p>No active schedule for this voyage.</p>}
    {schedule && <>
      <p>Current interval · {schedule.checkin_hours ? schedule.checkin_hours+' h' : 'Off'}</p>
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

type FollowUp = {id:string;voyage_id:string;vessel_id:string;vessel_name:string;requested_at:string;
  requested_by:string;received_at:string|null;recorded_by:string|null;arrived_at:string|null};

export function MissedCheckins({session}:{session:Session}) {
  const history=useScheduleRows<FollowUp>('position-requests');
  const [sending,setSending]=useState<string|null>(null);
  const [notice,setNotice]=useState('');
  async function openSearch(row:Missed){
    setSending(row.id);setNotice('');
    try {
      const response=await sessionPost('/api/v1/searches',session,{voyage:row.id,dueAt:row.due_at},AbortSignal.timeout(15000));
      if(response.status===401){location.assign('/login');return;}
      if(!response.ok)throw Error(response.status===409?'This missed check-in changed or already has a case. Open Search and rescue to review it.':'Could not open the search case.');
      location.hash='#search/'+await response.json();
    }catch(e){setNotice(e instanceof Error?e.message:'Could not open the search case.');}
    finally{setSending(null);refresh();}
  }
  async function followUp(row:Missed){
    if(sending)return;
    setSending(row.id);setNotice('');
    try {
      const response=await sessionPost('/api/v1/maritime/position-requests',session,
        {vesselId:row.vessel_id,voyageId:row.id,dueAt:row.due_at},AbortSignal.timeout(15000));
      if(response.status===401){location.assign('/login');return;}
      if(!response.ok)throw new Error(response.status===409?'The schedule changed. Review the refreshed list.':'Could not request an update (HTTP '+response.status+').');
      setNotice('Position update requested for '+row.vessel_name+'.');
    }catch(e){setNotice(e instanceof Error?e.message:'Could not send the request.');}
    finally{setSending(null);refresh();history.refresh();}
  }
  const {rows,failed,refresh}=useScheduleRows<Missed>('missed-checkins');
  return <section className="panel"><div className="heading"><h2>Missed check-ins</h2>
    <button className="secondary" onClick={()=>{refresh();history.refresh();}}>Refresh check-ins</button></div>
    {failed && <p role="alert">{failed}</p>}
    {!failed && rows===null && <p>Loading check-ins…</p>}
    {!failed && rows?.length===0 && <p>No vessels have missed a scheduled check-in.</p>}
    {notice && <p role="status">{notice}</p>}
    {rows?.map(row=>{
      const pending=history.rows?.find(r=>r.voyage_id===row.id && !r.received_at && !r.arrived_at);
      return <article className="logRecord" key={row.id}><h3>{row.vessel_name}</h3>
      <p>Check-in due {local(row.due_at)} · {Math.max(0,Math.floor((Date.now()-Date.parse(row.due_at))/60000))} min overdue</p>
      <p>{row.last_position?'Last reported position · '+local(row.last_position):'No position reported since departure.'}</p>
      <a href={'#voyage/'+row.vessel_id+'/trip/'+row.id}>Open voyage log</a>
      <button className="secondary" disabled={sending!==null} onClick={()=>void openSearch(row)}>Open search case</button>
      {pending ? <p>Requested by {pending.requested_by} · {local(pending.requested_at)}</p> :
        <button className="secondary" disabled={sending!==null || !history.rows} onClick={()=>void followUp(row)}>
          {sending===row.id?'Sending…':'Request position update'}</button>}
    </article>})}
    <h3>Position request history</h3>
    {history.failed && <p role="alert">{history.failed}</p>}
    {history.rows?.length===0 && <p>No position updates requested yet.</p>}
    {history.rows?.map(r=><article className="logRecord" key={r.id}>
      <strong>{r.vessel_name}</strong><p>Requested by {r.requested_by} · {local(r.requested_at)}</p>
      <p>{r.received_at?'Responded by '+r.recorded_by+' · '+local(r.received_at):r.arrived_at?'Voyage ended before a response.':'Awaiting a fresh position.'}</p>
      <a href={'#voyage/'+r.vessel_id+'/trip/'+r.voyage_id}>Open voyage log</a>
    </article>)}
  </section>;
}
