import {useEffect,useRef,useState} from 'react';
import {Rendezvous} from './Rendezvous';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type Row={meeting_status:string|null;plan_request_id:string|null;planned:boolean|null;remaining:number|null;arranged:number|null;received:number|null;arrival_balance:number|null;voyage_arranged:number|null;uncovered:number|null;arrival_eta:string|null;bandage_boxes:number|null;batch_code:string|null;batch_expiry:string|null;requested_portions:number|null;food_portions:number|null;id:string|null;request_id:string;vessel_id:string;voyage_id:string;vessel_name:string;category:string;details:string;
  state:'Assigned'|'Underway'|'Declined'|'Handed over'|null;version:number;attempt:number|null;supplies:string|null;
  support_name:string|null;eta:string|null;response_note:string|null;assigned_by:string|null;assigned_at:string|null;
  responded_by:string|null;responded_at:string|null;is_support:boolean;is_recipient:boolean;incidents:string|null;delivery_note:string|null;
  delivered_at:string|null;delivered_by:string|null;confirmed_at:string|null;confirmed_by:string|null};
type Support={surplus:number|null;expected_use:number|null;available:number;id:string;vessel_name:string};
type Batch={vessel_id:string;batch_id:string;code:string;expiry:string;available:number};
type Board={batches:Batch[];rows:Row[];supports:Support[]};
type Save=(url:string,body:unknown)=>Promise<boolean>;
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
  useEffect(()=>{
    const update=()=>refresh(v=>v+1);
    window.addEventListener('rendezvous-updated',update);
    return ()=>window.removeEventListener('rendezvous-updated',update);
  },[]);
  async function save(url:string,body:unknown){
    setBusy(true);setNotice('');
    try{
      const res=await sessionPost(url,session,body,AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return false;}
      if(!res.ok)throw Error(res.status===409?'The assignment changed. Review the refreshed record before trying again.':
        res.status===422?'The batch expires before this delivery time. Choose an earlier ETA or return the assignment to shore.':
        res.status===400?'Check the supplies, note and delivery time.':'Could not save the dispatch update.');
      setNotice('Dispatch updated.');return true;
    }catch(e){setNotice(e instanceof Error?e.message:'Connection interrupted. Check the refreshed record.');return false;}
    finally{setBusy(false);setLoading(true);refresh(v=>v+1);}
  }
  const visible=board?.rows.filter(r=>requestId?r.request_id===requestId:
    filter==='Awaiting meeting agreement'?!!r.id && (r.state==='Assigned' || r.state==='Underway') && r.meeting_status!=='Confirmed':
    filter==='Overdue'?overdue(r):filter==='Completed'?!!r.confirmed_at:!r.confirmed_at);
  return <><section className="hero"><h1>Assistance dispatch</h1></section>
    <section className="panel"><div className="heading"><h2>{requestId?'Delivery detail':'Deliveries'}</h2>
      <button disabled={busy || loading} onClick={()=>refresh(v=>v+1)}>Refresh deliveries</button></div>
      {requestId?<a href="#dispatch">All deliveries</a>:<label>Show<select value={filter} onChange={e=>setFilter(e.target.value)}>
        {['Outstanding','Awaiting meeting agreement','Overdue','Completed'].map(f=><option key={f}>{f}</option>)}</select></label>}
      {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
      {loading && !board && <p>Loading deliveries…</p>}
      {visible?.length===0 && <p>{requestId?'No dispatch available for this request.':'No matching deliveries.'}</p>}
      {visible?.map(r=><Delivery key={r.request_id+':'+r.attempt+':'+r.version} r={r} session={session}
        batches={board!.batches} supports={board!.supports} busy={busy || loading} save={save}/>)}
    </section></>;
}

function Delivery({r,supports,batches,session,busy,save}:{r:Row;batches:Batch[];supports:Support[];session:Session;busy:boolean;save:Save}){
  const [support,setSupport]=useState('');
  const [eta,setEta]=useState('');
  const medical=r.bandage_boxes!=null;
  const [batchId,setBatchId]=useState('');
  const etaDay=eta && Number.isFinite(Date.parse(eta))?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(eta)):'';
  const eligible=batches.filter(b=>b.available>=(r.bandage_boxes??0) && b.expiry>=etaDay);
  const food=r.category==='Food';
  const [portions,setPortions]=useState(String(r.requested_portions??''));
  const [supplies,setSupplies]=useState(food?'Food portions':medical?'Boxed bandages':'');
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
  const canPlan=session.canRegister && food && !!r.requested_portions && !r.plan_request_id && !r.delivered_at &&
    (!r.state || r.state==='Declined') && (r.planned || (r.uncovered??0)>0);
  return <article className="logRecord"><h3>{r.vessel_name} · {r.category}</h3>
    <strong>{r.confirmed_at?'Receipt confirmed':r.delivered_at?'Awaiting receipt':r.planned?'Resupply plan':r.state==='Declined'?(r.plan_request_id?'Declined · portions returned to plan':'Declined · awaiting reassignment'):r.state??'Awaiting assignment'}
      {overdue(r) && ' · Overdue'}</strong><p>{r.details}</p>
    {medical && <p>Bandages · {r.bandage_boxes} boxes{r.batch_code && <> · Batch {r.batch_code} · Expires {r.batch_expiry}</>}</p>}
    {r.food_portions!=null && <p>{r.food_portions} food portions · {r.confirmed_at?'Received':r.delivered_at?'In transit':r.state==='Declined'?'Reservation released':'Reserved'}</p>}
    {r.support_name && <p>Support vessel · {r.support_name} · {r.supplies}</p>}
    {r.assigned_at && <p>Assigned by {r.assigned_by} · {local(r.assigned_at)}</p>}
    {r.id && (r.state!=='Declined' || r.meeting_status) && <Rendezvous id={r.id} session={session} state={r.state} status={r.meeting_status}/>}
    {r.eta && <p>Delivery ETA · {local(r.eta)}</p>}
    {r.responded_at && <p>{r.responded_by} · {local(r.responded_at)}{r.response_note && ' · '+r.response_note}</p>}
    {r.delivered_at && <p>Handed over by {r.delivered_by} · {local(r.delivered_at)} · {r.delivery_note}</p>}
    {r.confirmed_at && <p>Received by {r.confirmed_by} · {local(r.confirmed_at)}</p>}
    {r.incidents?.split(',').map((id,i)=><p key={id}><a href={'#incidents/'+id}>View linked incident {i+1}</a></p>)}
    {r.planned && <p>{r.received} received · {r.arranged} arranged · {r.remaining} still to arrange</p>}
    {r.plan_request_id && <p>Delivery against a food resupply plan</p>}
    {canPlan && <Resupply r={r} choices={choices} busy={busy} save={save}/>}
    {validation && <p role="alert">{validation}</p>}
    {!canPlan && !r.plan_request_id && !r.planned && session.canRegister && !r.delivered_at && (!r.state || r.state==='Declined') && (choices.length?
      <form onSubmit={e=>{e.preventDefault();const time=futureEta();if(time)void save(url+'/assign',{support,supplies:supplies.trim(),portions:food?Number(portions):null,batchId:medical?batchId:null,eta:time,previousAttempt:r.attempt??0});}}>
        <fieldset disabled={busy}><label>Support vessel<select required value={support} onChange={e=>{setSupport(e.target.value);setBatchId('');}}>
          <option value="">Select vessel</option>{choices.map(s=><option key={s.id} value={s.id} disabled={medical && !eligible.some(b=>b.vessel_id===s.id)}>{s.vessel_name}{medical && !eligible.some(b=>b.vessel_id===s.id) && ' · No eligible batch'}{food && ' · '+s.available+' portions available'}</option>)}</select></label>
          {food && <label>Portions to send<input type="number" min="1" max="2147483647" step="1" required readOnly={r.requested_portions!=null}
            value={portions} onChange={e=>setPortions(e.target.value)}/></label>}
          {food && support && Number(portions)>(choices.find(s=>s.id===support)?.available??0) && <p role="alert">This vessel has too few available portions.</p>}
          <label>Supplies to deliver<input required maxLength={500} value={supplies} onChange={e=>setSupplies(e.target.value)}/></label>
          <label>Delivery ETA (local time)<input required type="datetime-local" value={eta} onChange={e=>setEta(e.target.value)}/></label>
          {medical && <label>Bandage batch<select required value={batchId} onChange={e=>setBatchId(e.target.value)}>
            <option value="">Select a batch valid at handover</option>{eligible.filter(b=>b.vessel_id===support).map(b=>
              <option key={b.batch_id} value={b.batch_id}>{b.code} · {b.available} boxes available · expires {b.expiry}</option>)}</select></label>}
          {medical && !eligible.some(b=>choices.some(s=>s.id===b.vessel_id)) && <p>No support vessel has enough boxes in one eligible batch.</p>}
          <button disabled={(medical && !eligible.some(b=>b.vessel_id===support && b.batch_id===batchId)) || !supplies.trim() || (food && Number(portions)>(choices.find(s=>s.id===support)?.available??0))}>Assign support vessel</button></fieldset></form>:<p>No other active vessel has a receiving captain.</p>)}
    {r.is_support && session.canManageVoyage && r.state==='Assigned' && <fieldset disabled={busy}>
      <button onClick={()=>act('accept')}>Accept and mark underway</button>
      <label>Reason for declining<input value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label>
      <button disabled={!note.trim()} onClick={()=>act('decline')}>Decline assignment</button></fieldset>}
    {r.is_support && session.canManageVoyage && r.state==='Underway' && <fieldset disabled={busy}>
      <label>Revised ETA (local time)<input type="datetime-local" value={eta} onChange={e=>setEta(e.target.value)}/></label>
      <button onClick={()=>{const time=futureEta();if(time)act('eta',time);}}>Update ETA</button>
      <label>Handover note<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
      <button disabled={!note.trim()} onClick={()=>act('handover')}>Record handover</button>
      {medical && <button className="secondary" disabled={!note.trim()} onClick={()=>act('decline')}>Return assignment to shore with note</button>}</fieldset>}
    {r.is_recipient && session.canManageVoyage && r.delivered_at && !r.confirmed_at && <button disabled={busy} onClick={()=>
      void save('/api/v1/maritime/vessels/'+r.vessel_id+'/voyages/'+r.voyage_id+'/assistance/'+r.request_id+'/confirm',{})}>Confirm receipt</button>}
  </article>;
}

function Resupply({r,choices,busy,save}:{r:Row;choices:Support[];busy:boolean;save:Save}){
  const [support,setSupport]=useState('');
  const [amount,setAmount]=useState('');
  const [eta,setEta]=useState('');
  const [error,setError]=useState('');
  const pending=useRef<{key:string;id:string}|null>(null);
  const donor=choices.find(s=>s.id===support);
  const need=Math.min(r.remaining??0,r.uncovered??0);
  const limit=(s:Support)=>Math.max(0,Math.min(s.available,s.surplus??0,need));
  const qty=Number(amount);
  const valid=donor && Number.isInteger(qty) && qty>0 && qty<=limit(donor);
  return <section><h4>Plan resupply</h4>
    <p>Requested · {r.requested_portions} portions · Still needed on this voyage after arranged deliveries · {r.uncovered??'Forecast unavailable'}</p>
    <table><thead><tr><th>Support vessel</th><th>Available</th><th>Expected use to arrival¹</th><th>Estimated surplus</th></tr></thead>
      <tbody>{choices.map(s=><tr key={s.id}><th scope="row">{s.vessel_name}</th><td>{s.available}</td>
        <td>{s.expected_use??'Unknown'}</td><td>{s.surplus==null?'Forecast needed':Math.max(0,s.surplus)}</td></tr>)}</tbody></table>
    <p>¹ Expected use from the last physical count through arrival.</p>
    {!choices.some(s=>limit(s)>0)?<p>No allocation available. Check the open quantity and the support vessels’ active voyage forecasts.</p>:
      <form onSubmit={async e=>{
        e.preventDefault();if(!valid || !r.arrival_eta)return;
        const time=Date.parse(eta);
        if(!(time>Date.now() && time<=Date.parse(r.arrival_eta))){setError('Choose a future delivery time at or before the receiving voyage’s ETA.');return;}
        const key=[support,qty,time].join('/');
        if(pending.current?.key!==key)pending.current={id:crypto.randomUUID(),key};
        setError('');
        if(await save(endpoint+'/'+r.request_id+'/plan',{id:pending.current.id,support,portions:qty,eta:new Date(time).toISOString()})){
          pending.current=null;setAmount('');setSupport('');setEta('');
        }
      }}><fieldset disabled={busy}><label>Support vessel<select required value={support} onChange={e=>{
        const s=choices.find(x=>x.id===e.target.value);setSupport(e.target.value);setAmount(s?String(limit(s)):'');
      }}><option value="">Select vessel</option>{choices.map(s=><option key={s.id} value={s.id} disabled={!limit(s)}>{s.vessel_name}</option>)}</select></label>
        <label>Portions to allocate<input required type="number" min="1" max={donor?limit(donor):undefined} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <label>Delivery ETA (local time)<input required type="datetime-local" value={eta} onChange={e=>setEta(e.target.value)}/></label>
        {valid && <p>Projected at arrival if planned deliveries are received · {donor.vessel_name}: {donor.surplus!-qty} portions · {r.vessel_name}: {r.arrival_balance!+(r.voyage_arranged??0)+qty} portions.
          {' '}{(r.remaining??0)-qty} portions of this request would remain unassigned.</p>}
        {error && <p role="alert">{error}</p>}
        <button disabled={!valid}>Assign planned delivery</button>
      </fieldset></form>}
  </section>;
}
