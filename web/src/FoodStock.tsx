import {useEffect,useState} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type Stock={id:string;vessel_name:string;aboard:number;reserved:number;available:number;shortfall:number;
  in_transit:number;at:string|null;source:string|null;last_count:number|null};
const endpoint='/api/v1/food-stock';

export function FoodStock({session}:{session:Session}){
  const [rows,setRows]=useState<Stock[]|null>(null);
  const [refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    async function load(){
      try{
        const res=await fetch(endpoint,{cache:'no-store',signal:controller.signal});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw Error('Could not load food inventory.');
        const data:Stock[]=await res.json();
        if(active){setRows(data);setError('');}
      }catch(e){if(active)setError(controller.signal.aborted?'Inventory refresh timed out.':e instanceof Error?e.message:'Could not load inventory.');}
      finally{clearTimeout(timer);}
    }
    void load();
    return ()=>{active=false;controller.abort();clearTimeout(timer);};
  },[refresh]);
  async function count(r:Stock,portions:number){
    setBusy(true);setMessage('');
    try{
      const res=await sessionPost(endpoint+'/'+r.id,session,{portions,previousBalance:r.aboard},AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return;}
      if(!res.ok)throw Error(res.status===409?'Stock changed while you were counting. Check the refreshed balance before saving again.':'Could not save the count.');
      setMessage('Physical count saved.');
    }catch(e){setMessage(e instanceof Error?e.message:'Could not save the count.');}
    finally{setBusy(false);setRefresh(v=>v+1);}
  }
  return <><section className="hero"><h1>Food inventory</h1></section><section className="panel">
    <div className="heading"><h2>Food portions by vessel</h2><button disabled={busy} onClick={()=>setRefresh(v=>v+1)}>Refresh stock</button></div>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    {!rows && !error && <p>Loading inventory…</p>}
    {rows?.length===0 && <p>No vessel assigned.</p>}
    {rows?.map(r=><article className="logRecord" key={r.id}><h3>{r.vessel_name}</h3>
      <p><strong>{r.available} available</strong> · {r.aboard} recorded aboard · {r.reserved} reserved · {r.in_transit} incoming in transit</p>
      {r.at?<p>{r.source} · {r.last_count} counted · {new Date(r.at).toLocaleString()}</p>:<p>No physical count recorded. The balance starts at zero and includes confirmed incoming portions.</p>}
      {r.shortfall>0?<p role="status">Short by {r.shortfall} portions against existing commitments.</p>:
        r.available===0 && <p>No portions available for a new assignment.</p>}
      {session.canManageVoyage && <form key={r.aboard+':'+r.at} onSubmit={e=>{
        e.preventDefault();void count(r,Number(new FormData(e.currentTarget).get('portions')));
      }}><label>Physical count aboard (include reserved portions)<input name="portions" type="number" min="0" max="2147483647" step="1" required/></label>
        <button disabled={busy}>Save physical count</button></form>}
    </article>)}
  </section></>;
}
