import {useEffect,useRef,useState} from 'react';
import {request} from './api';
import {sessionPost} from './sessionPost';
import type {Session} from './main';

type Notice={id:string;message:string;posted_at:string;posted_by:string;receipts:{username:string;acknowledged_at:string}[]};

export function CrewNotices({path,active,session}:{path:string;active:boolean;session:Session}) {
  const [rows,setRows]=useState<Notice[]|null>(null);
  const [draft,setDraft]=useState('');
  const [feedback,setFeedback]=useState('');
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const [version,refresh]=useState(0);
  const pending=useRef<{id:string;message:string}|null>(null);
  useEffect(()=>{
    const abort=new AbortController();
    request<Notice[]>(path,{signal:abort.signal}).then(data=>{
      if(!abort.signal.aborted){setRows(data);setError(false);}
    }).catch(()=>{if(!abort.signal.aborted)setError(true);});
    return ()=>abort.abort();
  },[path,version]);

  async function post(event:React.FormEvent) {
    event.preventDefault();
    const message=draft.trim();
    if(!message){setFeedback('Enter an instruction for the crew.');return;}
    if(pending.current?.message!==message) pending.current={id:crypto.randomUUID(),message};
    setBusy(true);setFeedback('');
    try {
      const res=await sessionPost('/api/v1/maritime/'+path,session,pending.current);
      if(res.status===401){location.assign('/login');return;}
      if(res.status===409)throw new Error('Refresh the voyage and check that it is still active.');
      if(!res.ok)throw new Error('Could not post this notice. Try again.');
      setDraft('');pending.current=null;setFeedback('Notice posted.');refresh(v=>v+1);
    }catch(e){setFeedback(e instanceof Error?e.message:'Could not post this notice.');}
    finally{setBusy(false);}
  }
  async function acknowledge(id:string) {
    setBusy(true);setFeedback('');
    try {
      const res=await sessionPost('/api/v1/maritime/'+path+'/'+id+'/acknowledge',session,{});
      if(res.status===401){location.assign('/login');return;}
      if(res.status===409)throw new Error('Refresh the voyage. Only active voyages accept new acknowledgments.');
      if(!res.ok)throw new Error('Could not acknowledge this notice. Try again.');
      setFeedback('Notice acknowledged.');refresh(v=>v+1);
    }catch(e){setFeedback(e instanceof Error?e.message:'Could not acknowledge this notice.');}
    finally{setBusy(false);}
  }
  const crew=session.shipboard && !session.canManageVoyage;
  return <section className="panel"><div className="heading"><h2>Crew noticeboard</h2>
    <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh notices</button></div>
    {active && session.canManageVoyage && <form onSubmit={post}><fieldset disabled={busy}>
      <label>Instruction for this voyage<textarea required maxLength={1000} value={draft}
        onChange={e=>setDraft(e.target.value)}/></label><button>Post notice</button></fieldset></form>}
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">Could not refresh crew notices. Try again.</p>}
    {rows===null && !error && <p>Loading notices…</p>}
    {rows?.length===0 && !error && <p>No notices for this voyage.</p>}
    {rows?.map(n=><article key={n.id} className="logRecord"><p style={{whiteSpace:'pre-wrap'}}>{n.message}</p>
      <small>{n.posted_by} · {new Date(n.posted_at).toLocaleString()}</small>
      {n.receipts.map(r=><p key={r.username}>Acknowledged by {r.username} · {new Date(r.acknowledged_at).toLocaleString()}</p>)}
      {!crew && !n.receipts.length && <p>No crew acknowledgments recorded.</p>}
      {crew && active && !n.receipts.length && <p><button disabled={busy} onClick={()=>void acknowledge(n.id)}>Acknowledge notice</button></p>}
    </article>)}
  </section>;
}
