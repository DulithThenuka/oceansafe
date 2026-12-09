import {useEffect,useState,type FormEvent} from 'react';
import {sessionPost} from './sessionPost';
import type {Session} from './main';

type Repair={id:string;vessel_name:string;vessel_id:string;voyage_id:string|null;origin:string;destination:string;
  description:string;status:'Reported'|'Assigned'|'Awaiting verification'|'Verified';overdue:boolean;
  owner:string|null;due_on:string|null;assigned_by:string|null;reported_by:string;reported_at:string;
  repaired_by:string|null;repaired_at:string|null;repair_note:string|null;
  verified_by:string|null;verified_at:string|null;verification_note:string|null};
type Voyage={id:string;origin:string;destination:string;departed_at:string};
type Board={rows:Repair[];voyages:Voyage[]};
const base='/api/v1/repairs';
const local=(s:string)=>new Date(s).toLocaleString();
function fields(event:FormEvent<HTMLFormElement>){
  event.preventDefault();return new FormData(event.currentTarget);
}

export function RepairBoard({session,selected}:{session:Session;selected?:string}){
  const [board,setBoard]=useState<Board|null>(null),[filter,setFilter]=useState('Open');
  const [revision,refresh]=useState(0),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
  const [reportId,newReport]=useState(()=>crypto.randomUUID());
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    const timeout=setTimeout(()=>controller.abort(),15000);
    setLoading(true);
    (async()=>{
      try{
        const r=await fetch(base,{cache:'no-store',signal:controller.signal});
        if(r.status===401){location.assign('/login');return;}
        if(!r.ok)throw Error();
        const data:Board=await r.json();if(active)setBoard(data);
      }catch{if(active)setError('Could not load vessel repairs. Refresh to retry.');}
      finally{clearTimeout(timeout);if(active)setLoading(false);}
    })();
    return ()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[revision]);
  async function save(path:string,body:unknown,message:string){
    setSaving(true);setError('');setNotice('');
    try{
      const r=await sessionPost(base+path,session,body,AbortSignal.timeout(15000));
      if(r.status===401){location.assign('/login');return;}
      if(!r.ok)throw Error(r.status===409?'The record changed or the action is unavailable. Check the refreshed register.':'Could not save the repair. Check your entries.');
      setNotice(message);if(path==='/report'){newReport(crypto.randomUUID());setFilter('Open');}
    }catch(e){setError(e instanceof Error?e.message:'Could not save the repair.');}
    finally{setSaving(false);setLoading(true);refresh(v=>v+1);}
  }
  const busy=loading||saving;
  const rows=board?.rows.filter(r=>selected?r.id===selected:filter==='Open'?r.status!=='Verified':filter==='Overdue'?r.overdue:r.status===filter);
  return <><section className="hero"><h1>Vessel maintenance</h1></section>
    <section className="panel"><div className="heading"><h2>Repair register</h2><button className="secondary" disabled={busy}
      onClick={()=>{setError('');refresh(v=>v+1);}}>Refresh repairs</button></div>
      {selected?<a href="#repairs">All repairs</a>:<label>Show<select value={filter} onChange={e=>setFilter(e.target.value)}>
      {['Open','Overdue','Awaiting verification','Verified'].map(s=><option key={s}>{s}</option>)}</select></label>}
      {error && <p role="alert">{error}</p>}<p role="status">{loading?'Loading repairs…':notice}</p>
      {rows?.length===0 && <p>{selected?'Repair unavailable to this account.':'No repairs match this view.'}</p>}
      {rows?.map(r=><article className="logRecord" key={r.id}><h3>{r.vessel_name} · {r.status}{r.overdue && ' · Overdue'}</h3>
        <p>{r.description}</p><p>Logged by {r.reported_by} · {local(r.reported_at)}</p>
        {r.voyage_id && <p>Voyage · {session.fleetManager?r.origin+' → '+r.destination:<a href={'#voyage/'+r.vessel_id+'/trip/'+r.voyage_id}>{r.origin} → {r.destination}</a>}</p>}
        {r.owner && <p>Owner · {r.owner} · Due {r.due_on} · Assigned by {r.assigned_by}</p>}
        {r.repaired_at && <p>Repair by {r.repaired_by} · {local(r.repaired_at)} · {r.repair_note}</p>}
        {r.verified_at && <p>Verified by {r.verified_by} · {local(r.verified_at)} · {r.verification_note}</p>}
        {session.canRegister && r.status==='Reported' && <form onSubmit={e=>{
          const f=fields(e);void save('/'+r.id+'/assign',{owner:f.get('owner'),due:f.get('due')},'Repair assigned.');
        }}><fieldset disabled={busy}><label>Owner<select required name="owner"><option value="captain">{r.reported_by} (captain)</option>
          <option value="officer">{session.username} (shore officer)</option></select></label>
          <label>Due date<input name="due" type="date" required/></label><button>Assign repair</button></fieldset></form>}
        {r.status==='Assigned' && (session.canManageVoyage || session.username===r.owner) && <form onSubmit={e=>{
          const f=fields(e);void save('/'+r.id+'/repair',{note:f.get('note')},'Repair sent to shore for verification.');
        }}><label>Work completed<textarea required name="note" maxLength={500}/></label><button disabled={busy}>Send for verification</button></form>}
        {session.canRegister && r.status==='Awaiting verification' && <form onSubmit={e=>{
          const f=fields(e);void save('/'+r.id+'/verify',{note:f.get('note')},'Repair verified and closed.');
        }}><label>Verification result<textarea required name="note" maxLength={500}/></label><button disabled={busy}>Verify and close repair</button></form>}
      </article>)}</section>
    {board && session.canManageVoyage && !selected && <section className="panel"><h2>Report equipment defect</h2>
      <form key={reportId} onSubmit={e=>{
        const f=fields(e);void save('/report',{id:reportId,voyage:f.get('voyage')||null,description:f.get('description')},'Defect reported.');
      }}><fieldset disabled={busy}><label>Equipment and defect<textarea name="description" required maxLength={700}/></label>
        <label>Linked voyage<select name="voyage" defaultValue=""><option value="">Vessel only</option>
        {board.voyages.map(v=><option key={v.id} value={v.id}>{v.origin} → {v.destination} · {local(v.departed_at)}</option>)}</select></label>
        <button>Report defect</button></fieldset></form></section>}</>;
}
