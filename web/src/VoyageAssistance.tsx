import {sessionPost} from './sessionPost';
import {useEffect,useRef,useState} from 'react';
import {request} from './api';
import type {Session} from './main';

type Item={plan_request_id:string|null;planned:boolean|null;remaining:number|null;bandage_boxes:number|null;requested_portions:number|null;dispatched:boolean;id:string;category:string;details:string;requested_by:string;requested_at:string;
  accepted_by:string|null;accepted_at:string|null;delivered_by:string|null;delivered_at:string|null;
  delivery_note:string|null;confirmed_by:string|null;confirmed_at:string|null};
const when=(s:string)=>new Date(s).toLocaleString();

export function VoyageAssistance({path,active,session,initialRequest}:{path:string;active:boolean;session:Session;initialRequest?:string}){
  const [items,setItems]=useState<Item[]|null>(null);
  const [version,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [categoryChoice,setCategoryChoice]=useState('Food');
  const pending=useRef<{bandageBoxes:number|null;portions:number|null;category:string;details:string;id:string}|null>(null);
  useEffect(()=>{
    const abort=new AbortController();
    request<Item[]>(path,{signal:abort.signal}).then(rows=>{
      if(!abort.signal.aborted){setItems(rows);setError('');}
    }).catch(()=>{if(!abort.signal.aborted)setError('Could not refresh requests.');});
    const timer=setTimeout(()=>refresh(v=>v+1),30000);
    return ()=>{abort.abort();clearTimeout(timer);};
  },[path,version]);
  const target = useRef<HTMLElement>(null);
  const focused = useRef<string>();
  useEffect(()=>{
    if(initialRequest && focused.current!==initialRequest && target.current){
      target.current.focus();
      focused.current=initialRequest;
    }
  },[initialRequest,items]);
  async function post(suffix:string,payload:unknown,message:string){
    setBusy(true);setNotice('');
    try{
      const res=await sessionPost('/api/v1/maritime/'+path+suffix,session,payload);
      if(res.status===401){location.assign('/login');return false;}
      if(!res.ok)throw new Error(res.status===409?'This action is no longer available. Check the voyage and request status.':'Could not save. Check the fields and connection.');
      setNotice(message);return true;
    }catch(e){setNotice(e instanceof Error?e.message:'Could not save.');return false;}
    finally{setBusy(false);refresh(v=>v+1);}
  }
  return <section className="panel"><div className="heading"><h2>Assistance requests</h2>
    <button className="secondary" onClick={()=>refresh(v=>v+1)}>Refresh requests</button></div>
    {active && session.canManageVoyage && <form onSubmit={async e=>{
      e.preventDefault();const form=e.currentTarget, data=new FormData(form);
      const choice=String(data.get('category'));
      const bandageBoxes=choice==='Boxed bandages'?Number(data.get('boxes')):null;
      const category=bandageBoxes!=null?'Medical supplies':choice, details=String(data.get('details')).trim();
      if(!details){setNotice('Describe the support needed.');return;}
      const portions=category==='Food'?Number(data.get('portions')):null;
      if(pending.current?.bandageBoxes!==bandageBoxes || pending.current?.portions!==portions || pending.current?.details!==details || pending.current.category!==category)
        pending.current={id:crypto.randomUUID(),category,details,portions,bandageBoxes};
      if(await post('',pending.current,'Request sent to shore.')){form.reset();setCategoryChoice('Food');pending.current=null;}
    }}><fieldset disabled={busy}><label>Support category<select name="category" value={categoryChoice} onChange={e=>setCategoryChoice(e.target.value)}>
      {['Food','Boxed bandages','Medical supplies','Repairs','Other support'].map(s=><option key={s}>{s}</option>)}</select></label>
      {categoryChoice==='Boxed bandages' && <label>Boxes requested<input type="number" min="1" max="2147483647" required name="boxes"/></label>}
      {categoryChoice==='Food' && <label>Food portions requested<input name="portions" type="number" required min="1" max="2147483647" step="1"/></label>}
      <label>What support is needed?<textarea name="details" required maxLength={1000} placeholder="e.g. Arrange 40 food portions at Mirissa"/></label>
      <button>Send request to shore</button></fieldset></form>}
    <p role="status">{notice}</p>{error && <p role="alert">{error}</p>}
    {items===null ? (!error && <p>Loading requests…</p>) : !items.length ? <p>No assistance requests for this voyage.</p> :
      items.map(item=><article className="logRecord" key={item.id} ref={item.id===initialRequest ? target : undefined} tabIndex={item.id===initialRequest ? -1 : undefined}><h3>{item.category} · {item.confirmed_at?'Receipt confirmed':item.delivered_at?'Awaiting receipt confirmation':item.accepted_at?'Accepted by shore':'Awaiting shore acceptance'}</h3>
        {item.planned && <p>Resupply plan · {item.remaining} portions still to arrange</p>}
        {item.plan_request_id && <p>Partial food delivery · <a href={'#dispatch/'+item.id}>View delivery</a></p>}
        <p>{item.details}{item.bandage_boxes!=null && <> · Bandages · {item.bandage_boxes} boxes</>}{item.requested_portions!=null && <> · {item.requested_portions} portions</>}</p><p>Requested by {item.requested_by} · {when(item.requested_at)}</p>
        {item.accepted_at && <p>Accepted by {item.accepted_by} · {when(item.accepted_at)}</p>}
        {item.delivered_at && <p>Delivery recorded by {item.delivered_by} · {when(item.delivered_at)} · {item.delivery_note}</p>}
        {item.confirmed_at && <p>Receipt confirmed by {item.confirmed_by} · {when(item.confirmed_at)}</p>}
        {session.canRegister && !item.accepted_at && <button disabled={busy} onClick={()=>void post('/'+item.id+'/accept',{},'Request accepted.')}>Accept request</button>}
        {!item.plan_request_id && item.accepted_at && (item.dispatched || (session.canRegister && !item.delivered_at)) &&
          <p><a href={'#dispatch/'+item.id}>{item.planned?'Manage resupply plan':item.dispatched?'Track dispatch':'Assign support vessel'}</a></p>}
        {!item.planned && !item.plan_request_id && item.bandage_boxes==null && !item.dispatched && item.accepted_by===session.username && !item.delivered_at && <form onSubmit={e=>{
          e.preventDefault();const note=String(new FormData(e.currentTarget).get('note')).trim();
          if(note)void post('/'+item.id+'/deliver',{note},'Delivery recorded.');else setNotice('Enter a delivery note.');
        }}><label>Delivery note<input name="note" required maxLength={500}/></label><button disabled={busy}>Record delivery</button></form>}
        {session.canManageVoyage && item.delivered_at && !item.confirmed_at && <button disabled={busy}
          onClick={()=>void post('/'+item.id+'/confirm',{},'Receipt confirmed.')}>Confirm receipt</button>}
      </article>)}
  </section>;
}
