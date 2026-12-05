import {useEffect,useState} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type Stock={id:string;vessel_name:string;batch_id:string|null;code:string|null;expiry:string|null;days_left:number|null;
  boxes:number|null;reserved:number|null;available:number|null};
const endpoint='/api/v1/medical-stock';

export function MedicalStock({session}:{session:Session}){
  const [rows,setRows]=useState<Stock[]|null>(null);
  const [refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    async function load(){
      try{
        const res=await fetch(endpoint,{cache:'no-store',signal:controller.signal});
        if(res.status===401){location.assign('/login');return;}
        if(!res.ok)throw Error('Could not load medical inventory.');
        const data:Stock[]=await res.json();
        if(active){setRows(data);setError('');}
      }catch(e){if(active)setError(controller.signal.aborted?'Refresh timed out.':e instanceof Error?e.message:'Could not load medical inventory.');}
      finally{clearTimeout(timeout);}
    }
    void load();return ()=>{active=false;controller.abort();clearTimeout(timeout);};
  },[refresh]);
  async function record(id:string,code:string,expiry:string,boxes:number,previous:number|null){
    setBusy(true);setMessage('');
    try{
      const res=await sessionPost(endpoint+'/'+id,session,{code,expiry,boxes,previous},AbortSignal.timeout(15000));
      if(res.status===401){location.assign('/login');return;}
      if(!res.ok)throw Error(res.status===409?'The batch exists or its count changed. Check the current row and update its count.':'Could not save this batch count.');
      setMessage('Batch count saved.');
    }catch(e){setMessage(e instanceof Error?e.message:'Could not save the count.');}
    finally{setBusy(false);setRefresh(v=>v+1);}
  }
  const groups=new Map<string,Stock[]>();
  for(const row of rows??[]){const group=groups.get(row.id);if(group)group.push(row);else groups.set(row.id,[row]);}
  return <><section className="hero"><h1>Medical inventory</h1></section><section className="panel">
    <div className="heading"><h2>Boxed bandages</h2><button disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Refresh batches</button></div>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {!rows && !error && <p>Loading batches…</p>}{rows?.length===0 && <p>No vessels assigned.</p>}
    {Array.from(groups,([id,stock])=>{
      const available=stock.reduce((sum,r)=>sum+(r.days_left!=null && r.days_left>=0?r.available??0:0),0);
      return <article className="logRecord" key={id}><h3>{stock[0].vessel_name}</h3><p>{available} unexpired boxes available</p>
        {stock.filter(r=>r.batch_id).map(r=><section key={r.batch_id}><strong>Batch {r.code}</strong>
          <p>{r.boxes} aboard · {r.reserved} reserved · Expires {r.expiry}
            {r.days_left!<0?' · Expired':r.days_left!<=30?' · Expires within 30 days':''}</p>
          {(r.reserved??0)>(r.boxes??0) && <p>Short by {r.reserved!-r.boxes!} reserved boxes.</p>}
          {session.canManageVoyage && <form key={r.boxes} onSubmit={e=>{e.preventDefault();void record(id,r.code!,r.expiry!,Number(new FormData(e.currentTarget).get('boxes')),r.boxes);}}>
            <label>Physical count, including reserved boxes<input required type="number" name="boxes" min="0" max="2147483647"/></label>
            <button disabled={busy}>Save count</button></form>}</section>)}
        {session.canManageVoyage && <details><summary>Add a batch</summary><form onSubmit={e=>{
          e.preventDefault();const f=new FormData(e.currentTarget);void record(id,String(f.get('code')).trim(),String(f.get('expiry')),Number(f.get('boxes')),null);
        }}><label>Batch number<input required name="code" maxLength={80}/></label><label>Expiry date<input required type="date" name="expiry"/></label>
          <label>Boxes aboard<input required type="number" name="boxes" min="0" max="2147483647"/></label><button disabled={busy}>Add batch</button></form></details>}
      </article>;
    })}
  </section></>;
}
