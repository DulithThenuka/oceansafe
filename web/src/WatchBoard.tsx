import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type Note={id:number;author:string;note:string;next_action:string;due_at:string;published_at:string;accepted_by:string|null;accepted_at:string|null};
type Work={key:string;vessel:string;detail:string;link:string};
type Board={history:Note[];work:Work[];changes:{vessel:string;before:string|null;after:string|null}[];
  reports:{id:string;vessel:string;observed_at:string;received_at:string}[]};
const url='/api/v1/watch';
const local=(value:string)=>new Date(value).toLocaleString();

function WatchNote({entry}:{entry:Note}){
  return <article><h3>Watch from {entry.author}</h3><p>Published {local(entry.published_at)}</p>
    <p style={{whiteSpace:'pre-wrap'}}>{entry.note}</p><p><strong>Next action</strong> · {entry.next_action}</p>
    <p>Due {local(entry.due_at)}</p><p>{entry.accepted_at?
      'Accepted by '+entry.accepted_by+' · '+local(entry.accepted_at):'Awaiting another shore officer'}</p></article>;
}

export function WatchBoard({session}:{session:Session}){
  const [board,setBoard]=useState<Board|null>(null);
  const [revision,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const latest=board?.history[0];
  useEffect(()=>{
    const abort=new AbortController();
    setLoading(true);
    (async()=>{
      try{
        const response=await fetch(url,{cache:'no-store',signal:abort.signal});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw Error();
        const result:Board=await response.json();
        if(!abort.signal.aborted)setBoard(result);
      }catch{if(!abort.signal.aborted){setBoard(null);setError('Could not load the watch. Refresh to retry.');}}
      finally{if(!abort.signal.aborted)setLoading(false);}
    })();
    return ()=>abort.abort();
  },[revision]);
  async function save(endpoint:string,body:unknown,message:string){
    setError('');setNotice('');setBusy(true);
    try{
      const response=await sessionPost(endpoint,session,body);
      if(response.status===401){location.assign('/login');return;}
      if(response.status===409)throw Error('The watch changed. Review the latest handover.');
      if(!response.ok)throw Error('Could not save the handover. Check your entries and try again.');
      setNotice(message);
    }catch(e){setError(e instanceof Error?e.message:'Could not reach shore. Refresh to verify the handover.');}
    finally{setBusy(false);setLoading(true);refresh(n=>n+1);}
  }
  function publish(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    void save(url,{note:data.get('note'),nextAction:data.get('action'),dueAt:new Date(String(data.get('due'))).toISOString(),
      previousId:latest?.id??null},'Handover published.');
  }
  return <><section className="hero"><h1>Fleet watch handover</h1></section>
    <section className="panel"><div className="heading"><h2>Current watch</h2>
    <button className="secondary" disabled={busy || loading} onClick={()=>{setError('');refresh(n=>n+1);}}>Refresh watch</button></div>
    <p role="status">{loading?'Loading watch…':notice}</p>{error && <p role="alert">{error}</p>}
    {board && (latest?<WatchNote entry={latest}/>:<p>No handover has been published.</p>)}</section>
    {board && <><section className="panel"><h2>Open work by vessel</h2>
    {board.work.length===0 && <p>No pending warnings, overdue check-ins or outstanding assistance.</p>}
    {board.work.map((w,i)=><div key={w.key}>{board.work[i-1]?.vessel!==w.vessel && <h3>{w.vessel}</h3>}
      {session.canRegister || w.link.startsWith('#dispatch/') || w.link.startsWith('#search/')?<a href={w.link}>{w.detail}</a>:<span>{w.detail}</span>}</div>)}</section>
    {latest && <section className="panel"><h2>Changes since publication</h2>
    {board.changes.map((c,i)=><p key={i}><strong>{c.vessel}</strong> · {c.before && c.after?c.before+' → '+c.after:
      c.before?'Cleared · '+c.before:'New · '+c.after}</p>)}
    {board.reports.map(r=><p key={r.id}><strong>{r.vessel}</strong> · Check-in observed {local(r.observed_at)} · Received ashore {local(r.received_at)}</p>)}
    {!board.changes.length && !board.reports.length && <p>No changes since this handover was published.</p>}
    {session.canRegister && !latest.accepted_by && latest.author!==session.username &&
      <button disabled={busy || loading} onClick={()=>void save(url+'/'+latest.id+'/accept',{},'Watch accepted.')}>Accept watch as {session.username}</button>}</section>}
    {session.canRegister && (!latest || latest.accepted_by===session.username) && <section className="panel"><h2>Leave a handover</h2>
    <form onSubmit={publish}><label>Watch note<textarea required name="note" maxLength={1500}/></label>
    <label>Next action<input required name="action" maxLength={500}/></label>
    <label>Follow up by (local time)<input required type="datetime-local" name="due"/></label>
    <button disabled={busy || loading}>Publish handover</button></form></section>}
    {board.history.length>1 && <section className="panel"><details><summary>Previous handovers</summary>
      {board.history.slice(1).map(entry=><WatchNote key={entry.id} entry={entry}/>)}</details></section>}</>}</>;
}
