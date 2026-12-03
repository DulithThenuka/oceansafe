import {sessionPost} from './sessionPost';
import {useEffect,useRef,useState} from 'react';
import type {Session} from './main';

type Message = {id:string; sender:string; body:string; sent_at:string};

export function WarningThread({reportId,session,closed}:{reportId:string;session:Session;closed:boolean}) {
  const [open,setOpen]=useState(false);
  const [rows,setRows]=useState<Message[]|null>(null);
  const [version,refresh]=useState(0);
  const [body,setBody]=useState('');
  const [sending,setSending]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const pending=useRef<{id:string;body:string}|null>(null);
  const path='/api/v1/hazards/'+reportId+'/messages';

  useEffect(()=>{
    if(!open)return;
    const abort=new AbortController();
    async function read(){
      try {
        const response=await fetch(path,{signal:abort.signal});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw new Error();
        const data:Message[]=await response.json();
        if(!abort.signal.aborted){setRows(data);setError('');}
      } catch {if(!abort.signal.aborted)setError('Messages could not be refreshed.');}
    }
    void read();
    const timer=setTimeout(()=>refresh(v=>v+1),15000);
    return ()=>{abort.abort();clearTimeout(timer);};
  },[open,path,version]);

  async function send(event:React.FormEvent) {
    event.preventDefault();
    const text=body.trim();
    if(!text || sending)return;
    if(pending.current?.body!==text)pending.current={id:crypto.randomUUID(),body:text};
    setSending(true);setNotice('');
    try{
      const response=await sessionPost(path,session,pending.current);
      if(response.status===401){location.assign('/login');return;}
      if(!response.ok)throw new Error('Message could not be sent (HTTP '+response.status+').');
      pending.current=null;setBody('');setNotice('Message sent.');refresh(v=>v+1);
    } catch(e){setNotice(e instanceof Error && e.message?e.message:'Send could not be confirmed. Retry to confirm the same message.');}
    finally {setSending(false);}
  }

  return <details className="warningChecklist" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Ship-to-shore messages</summary>
    {open && <><button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh messages</button>
      {error && <p role="alert">{error}</p>}
      {rows===null ? (!error && <p>Loading messages…</p>) : rows.length===0 ? <p>No messages yet.</p> :
        <ol>{rows.map(m=><li key={m.id}><strong>{m.sender}</strong>{' · '}
          <time dateTime={m.sent_at}>{new Date(m.sent_at).toLocaleString()}</time>
          <p style={{whiteSpace:'pre-wrap'}}>{m.body}</p></li>)}</ol>}
      {!closed && (session.canRegister || session.canManageVoyage) && <form onSubmit={send}>
        <label>Message<textarea required rows={3} maxLength={1500} disabled={sending} value={body}
          onChange={e=>setBody(e.target.value)}/></label>
        <button disabled={sending || !body.trim()}>{sending?'Sending…':'Send message'}</button>
      </form>}
      <p role="status">{notice}</p></>}
  </details>;
}
