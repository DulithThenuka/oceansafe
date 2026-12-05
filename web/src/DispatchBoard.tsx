import {useEffect,useState} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type Row={requested_portions:number|null;food_portions:number|null;id:string|null;request_id:string;vessel_id:string;voyage_id:string;vessel_name:string;category:string;details:string;
  state:'Assigned'|'Underway'|'Declined'|'Handed over'|null;version:number;attempt:number|null;supplies:string|null;
  support_name:string|null;eta:string|null;response_note:string|null;assigned_by:string|null;assigned_at:string|null;
  responded_by:string|null;responded_at:string|null;is_support:boolean;is_recipient:boolean;incidents:string|null;delivery_note:string|null;
  delivered_at:string|null;delivered_by:string|null;confirmed_at:string|null;confirmed_by:string|null};
type Support={available:number;id:string;vessel_name:string};
type Board={rows:Row[];supports:Support[]};
type Save=(url:string,body:unknown)=>Promise<void>;
const endpoint='/api/v1/dispatch';
const local=(time:string)=>new Date(time).toLocaleString();
function overdue(r:Row){return (r.state==='Assigned' || r.state==='Underway') && r.eta!==null && Date.parse(r.eta)<Date.now();}

export function DispatchBoard({session,requestId}:{session:Session;requestId?:string}){
  const [board,setBoard]=useState<Board|null>(null);
  const [version,refresh]=useState(0);
  const [filter,setFilter]=useState('Outstanding');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    const abort=new AbortController();let current=true;
    setLoading(true);setError('');
    const timeout=setTimeout(()=>abort.abort(),15000);
    async function load(){
      try{
        const response=await fetch(endpoint,{cache:'no-store',signal:abort.signal});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw Error('Could not load assistance dispatch.');
        const result:Board=await response.json();
        if(current)setBoard(result);
      }catch(e){if(current)setError(abort.signal.aborted?'Refresh timed out.':e instanceof Error?e.message:'Could not load dispatch.');}
      finally{clearTimeout(timeout);if(current)setLoading(false);}
    }
    void load();
    const timer=setTimeout(()=>refresh(v=>v+1),60000);
    return ()=>{current=false;abort.abort();clearTimeout(timeout);clearTimeout(timer);};
  },[version]);
  async function save(url:string,body:unknown){
    setBusy(true);setNotice('');
    try{
      const res=await sessionPost(url,session,body,AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return;}
      if(!res.ok)throw Error(res.status===409?'The assignment changed. Review the refreshed record before trying again.':
        res.status===400?'Check the supplies, note and delivery time.':'Could not save the dispatch update.');
      setNotice('Dispatch updated.');
    }catch(e){setNotice(e instanceof Error?e.message:'Connection interrupted. Check the refreshed record.');}
    finally{setBusy(false);setLoading(true);refresh(v=>v+1);}
  }
  const visible=board?.rows.filter(r=>requestId?r.request_id===requestId:
    filter==='Overdue'?overdue(r):filter==='Completed'?!!r.confirmed_at:!r.confirmed_at);
  return <><section className="hero"><h1>Assistance dispatch</h1></section>
    <section className="panel"><div className="heading"><h2>{requestId?'Delivery detail':'Deliveries'}</h2>
      <button disabled={busy || loading} onClick={()=>refresh(v=>v+1)}>Refresh deliveries</button></div>
      {requestId?<a href="#dispatch">All deliveries</a>:<label>Show<select value={filter} onChange={e=>setFilter(e.target.value)}>
        {['Outstanding','Overdue','Completed'].map(f=><option key={f}>{f}</option>)}</select></label>}
      {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
      {loading && !board && <p>Loading deliveries…</p>}
      {visible?.length===0 && <p>{requestId?'No dispatch available for this request.':'No matching deliveries.'}</p>}
      {visible?.map(r=><Delivery key={r.request_id+':'+r.attempt+':'+r.version} r={r} session={session}
        supports={board!.supports} busy={busy || loading} save={save}/>)}
    </section></>;
}

function Delivery({r,supports,session,busy,save}:{r:Row;supports:Support[];session:Session;busy:boolean;save:Save}){
  const [support,setSupport]=useState('');
  const [eta,setEta]=useState('');
  const food=r.category==='Food';
  const [portions,setPortions]=useState(String(r.requested_portions??''));
  const [supplies,setSupplies]=useState(food?'Food portions':'');
  const [note,setNote]=useState('');
  const [validation,setValidation]=useState('');
  const choices=supports.filter(s=>s.id!==r.vessel_id);
  const url=endpoint+'/'+r.request_id;
  function futureEta(){
    if(!(Date.parse(eta)>Date.now())){setValidation('Choose a delivery time in the future.');return null;}
    setValidation('');return new Date(eta).toISOString();
  }
  function act(action:string,time?:string){
    void save(url+'/'+r.id+'/action',{version:r.version,action,note:note.trim(),eta:time??null});
  }
  return <article className="logRecord"><h3>{r.vessel_name} · {r.category}</h3>
    <strong>{r.confirmed_at?'Receipt confirmed':r.delivered_at?'Awaiting receipt':r.state==='Declined'?'Declined · awaiting reassignment':r.state??'Awaiting assignment'}
      {overdue(r) && ' · Overdue'}</strong><p>{r.details}</p>
    {r.food_portions!=null && <p>{r.food_portions} food portions · {r.confirmed_at?'Received':r.delivered_at?'In transit':r.state==='Declined'?'Reservation released':'Reserved'}</p>}
    {r.support_name && <p>Support vessel · {r.support_name} · {r.supplies}</p>}
    {r.assigned_at && <p>Assigned by {r.assigned_by} · {local(r.assigned_at)}</p>}
    {r.eta && <p>Delivery ETA · {local(r.eta)}</p>}
    {r.responded_at && <p>{r.responded_by} · {local(r.responded_at)}{r.response_note && ' · '+r.response_note}</p>}
    {r.delivered_at && <p>Handed over by {r.delivered_by} · {local(r.delivered_at)} · {r.delivery_note}</p>}
    {r.confirmed_at && <p>Received by {r.confirmed_by} · {local(r.confirmed_at)}</p>}
    {r.incidents?.split(',').map((id,i)=><p key={id}><a href={'#incidents/'+id}>View linked incident {i+1}</a></p>)}
    {validation && <p role="alert">{validation}</p>}
    {session.canRegister && !r.delivered_at && (!r.state || r.state==='Declined') && (choices.length?
      <form onSubmit={e=>{e.preventDefault();const time=futureEta();if(time)void save(url+'/assign',{support,supplies:supplies.trim(),portions:food?Number(portions):null,eta:time,previousAttempt:r.attempt??0});}}>
        <fieldset disabled={busy}><label>Support vessel<select required value={support} onChange={e=>setSupport(e.target.value)}>
          <option value="">Select vessel</option>{choices.map(s=><option key={s.id} value={s.id}>{s.vessel_name}{food && ' · '+s.available+' portions available'}</option>)}</select></label>
          {food && <label>Portions to send<input type="number" min="1" max="2147483647" step="1" required readOnly={r.requested_portions!=null}
            value={portions} onChange={e=>setPortions(e.target.value)}/></label>}
          {food && support && Number(portions)>(choices.find(s=>s.id===support)?.available??0) && <p role="alert">This vessel has too few available portions.</p>}
          <label>Supplies to deliver<input required maxLength={500} value={supplies} onChange={e=>setSupplies(e.target.value)}/></label>
          <label>Delivery ETA (local time)<input required type="datetime-local" value={eta} onChange={e=>setEta(e.target.value)}/></label>
          <button disabled={!supplies.trim() || (food && Number(portions)>(choices.find(s=>s.id===support)?.available??0))}>Assign support vessel</button></fieldset></form>:<p>No other active vessel has a receiving captain.</p>)}
    {r.is_support && session.canManageVoyage && r.state==='Assigned' && <fieldset disabled={busy}>
      <button onClick={()=>act('accept')}>Accept and mark underway</button>
      <label>Reason for declining<input value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label>
      <button disabled={!note.trim()} onClick={()=>act('decline')}>Decline assignment</button></fieldset>}
    {r.is_support && session.canManageVoyage && r.state==='Underway' && <fieldset disabled={busy}>
      <label>Revised ETA (local time)<input type="datetime-local" value={eta} onChange={e=>setEta(e.target.value)}/></label>
      <button onClick={()=>{const time=futureEta();if(time)act('eta',time);}}>Update ETA</button>
      <label>Handover note<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
      <button disabled={!note.trim()} onClick={()=>act('handover')}>Record handover</button></fieldset>}
    {r.is_recipient && session.canManageVoyage && r.delivered_at && !r.confirmed_at && <button disabled={busy} onClick={()=>
      void save('/api/v1/maritime/vessels/'+r.vessel_id+'/voyages/'+r.voyage_id+'/assistance/'+r.request_id+'/confirm',{})}>Confirm receipt</button>}
  </article>;
}
