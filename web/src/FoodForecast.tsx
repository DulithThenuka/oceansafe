import {useEffect,useRef,useState} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type FoodRequest={planned:boolean;received:number;arranged:number;remaining:number|null;id:string;portions:number|null;details:string;eta:string|null;status:string};
type Forecast={arranged:number;uncovered:number|null;id:string;vessel_id:string;vessel_name:string;origin:string;destination:string;expected_at:string;
  counted_at:string|null;source:string|null;last_count:number|null;aboard:number;reserved:number;available:number;in_transit:number;
  crew:number|null;crew_source:string|null;food_rate:number|null;food_rate_version:number;daily:number|null;hours_left:number|null;
  arrival_balance:number|null;shortage:number|null;as_of:string;requests:FoodRequest[]};
const endpoint='/api/v1/food-forecasts';
const local=(s:string)=>new Date(s).toLocaleString();
type Save=(url:string,body:unknown,message:string)=>Promise<boolean>;

export function FoodForecast({session}:{session:Session}){
  const [rows,setRows]=useState<Forecast[]|null>(null);
  const [version,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    async function load(){
      try{
        const res=await fetch(endpoint,{cache:'no-store',signal:controller.signal});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw Error('Could not load the forecast.');
        const data:Forecast[]=await res.json();
        if(active){setRows(data);setError('');}
      }catch(e){if(active)setError(controller.signal.aborted?'Forecast refresh timed out.':e instanceof Error?e.message:'Could not load the forecast.');}
      finally{clearTimeout(timeout);}
    }
    void load();const timer=setInterval(()=>refresh(v=>v+1),60000);
    return ()=>{active=false;controller.abort();clearTimeout(timeout);clearInterval(timer);};
  },[version]);
  async function save(url:string,body:unknown,message:string){
    setBusy(true);setNotice('');
    try{
      const res=await sessionPost(url,session,body,AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return false;}
      if(!res.ok)throw Error(res.status===409?'The voyage changed. Review the refreshed forecast.':'Could not save. Check your inputs and connection.');
      setNotice(message);return true;
    }catch(e){setNotice(e instanceof Error?e.message:'Could not save.');return false;}
    finally{setBusy(false);refresh(v=>v+1);}
  }
  return <><section className="hero"><h1>Voyage supply forecast</h1><p>Food coverage for active voyages</p></section>
    <section className="panel"><div className="heading"><h2>Active voyages</h2><button disabled={busy} onClick={()=>refresh(v=>v+1)}>Refresh forecasts</button></div>
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      {!rows && !error && <p>Loading forecasts…</p>}{rows?.length===0 && <p>No active voyages for this account.</p>}
      {rows?.map(r=><Trip key={r.id} r={r} session={session} busy={busy} save={save}/>)}
    </section></>;
}

function Trip({r,session,busy,save}:{r:Forecast;session:Session;busy:boolean;save:Save}){
  const [requesting,setRequesting]=useState(false);
  const [amount,setAmount]=useState('');
  const pending=useRef<{id:string;portions:number;details:string}|null>(null);
  const overdue=Date.parse(r.expected_at)<=Date.parse(r.as_of);
  const voyage='#voyage/'+r.vessel_id+'/trip/'+r.id;
  return <article className="logRecord"><h3>{r.vessel_name} · {r.origin} → {r.destination}</h3>
    <p>ETA · {local(r.expected_at)}</p>
    {r.shortage!=null && <p><strong>{r.shortage>0?r.shortage+' portions short at arrival':'Projected food covers the voyage'}</strong>
      {' · Projected balance '+r.arrival_balance+' portions'}</p>}
    {overdue && <p>ETA has passed. The captain can revise it in the voyage log.</p>}
    <p>{r.available} available from inventory · {r.aboard} recorded aboard · {r.reserved} reserved</p>
    {r.counted_at?<p>Last count · {r.last_count} portions · {r.source} · {local(r.counted_at)}</p>:
      <p>A physical food count is needed. The captain can enter it in Food inventory.</p>}
    <p>{r.crew!=null && r.crew>0?r.crew+' people · '+r.crew_source:'Crew count needed. Record people aboard in a voyage check-in.'}</p>
    {r.food_rate==null?<p>Daily usage estimate needed from the captain.</p>:
      <p>{r.food_rate} portions per person per day{r.daily!=null && ' · '+r.daily+' portions per day'}</p>}
    {r.hours_left!=null && <p>Estimated coverage remaining · {r.hours_left===0?'0 hours':r.hours_left<1?'less than 1 hour':Number(r.hours_left.toFixed(1))+' hours'} as of {local(r.as_of)}</p>}
    {r.daily!=null && r.counted_at && <p>The estimate applies the current daily rate from the last physical count. Expected use through arrival is rounded up to whole portions.</p>}
    <p>Incoming, awaiting receipt · {r.in_transit} portions</p>
    {session.canManageVoyage && <form key={r.food_rate_version} onSubmit={e=>{
      e.preventDefault();const rate=Number(new FormData(e.currentTarget).get('rate'));
      void save(endpoint+'/'+r.vessel_id+'/'+r.id+'/rate',{portions:rate,version:r.food_rate_version},'Usage estimate saved.');
    }}><label>Daily portions per person<input type="number" min="0.001" max="99999.999" step="0.001" required name="rate" defaultValue={r.food_rate??''}/></label>
      <button disabled={busy}>Save usage estimate</button></form>}
    {r.uncovered!=null && <p>Deliveries arranged · {r.arranged} portions · Shortage still to arrange · {r.uncovered}</p>}
    <h4>Open food requests ({r.requests.length})</h4>
    {r.requests.map(a=><p key={a.id}>{a.portions!=null?a.portions+' portions · ':''}{a.details} · {a.status}
      {a.planned && <> · {a.received} received · {a.arranged} arranged · {a.remaining} still to arrange</>}
      {a.eta && ' · Delivery ETA '+local(a.eta)} {session.canRegister && a.status!=='Requested' && a.status!=='Awaiting receipt' &&
        <a href={'#dispatch/'+a.id}>{a.portions && (a.planned || (r.uncovered??0)>0) && a.status==='Accepted by shore'?'Plan resupply':'Manage dispatch'}</a>}</p>)}
    {session.canRegister && <p><a href={voyage}>Review voyage and assistance requests</a></p>}
    {session.canManageVoyage && <><p><a href={voyage}>Open voyage log</a> · <a href="#food-stock">Food inventory</a></p>
      {r.shortage!=null && r.shortage>0 && (!requesting?
        <button disabled={busy} onClick={()=>{setAmount(String(r.shortage));setRequesting(true);}}>Prepare food request</button>:
        <form onSubmit={async e=>{
          e.preventDefault();const portions=Number(amount);
          const details='Food for projected shortage on voyage to '+r.destination;
          if(pending.current?.portions!==portions)pending.current={id:crypto.randomUUID(),portions,details};
          if(await save('/api/v1/maritime/vessels/'+r.vessel_id+'/voyages/'+r.id+'/assistance',
            {...pending.current,category:'Food'},'Food request sent to shore.')){setRequesting(false);pending.current=null;}
        }}>
          {r.requests.length>0 && <p>Review the open requests above before requesting more food.</p>}
          <label>Portions to request<input type="number" required min="1" max="2147483647" step="1" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
          <button disabled={busy}>Send food request</button> <button className="secondary" type="button" disabled={busy} onClick={()=>setRequesting(false)}>Cancel</button>
        </form>)}</>}
  </article>;
}
