import {useEffect,useState,type FormEvent} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';
import {comparison} from './ArrivalSummary';

type Action={id:string;repair_id:string|null;description:string;owner:string|null;due_on:string|null;closed_at:string|null;outcome:string|null};
type Report={explanation:string;submitted_by:string;submitted_at:string;reviewed_at:string|null;reviewed_by:string|null;review_note:string|null};
type Trip={vessel_name:string;origin:string;destination:string;departed_at:string;arrived_at:string;expected_at:string;original_eta:string};
type Detail={trip:Trip;evidence:{kind:string;stamp:string;description:string}[];reports:Report[];actions:Action[]};
const local=(time:string)=>new Date(time).toLocaleString();

export default function ReviewBody({id,session}:{id:string;session?:Session}){
  const base='/api/v1/post-voyage/'+id;
  const [data,setData]=useState<Detail|null>(null),[revision,refresh]=useState(0);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  const [extras,setExtras]=useState<string[]>([]);
  useEffect(()=>{
    let active=true;const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);setLoading(true);
    (async()=>{
      try{
        const r=await fetch(base,{cache:'no-store',signal:controller.signal});
        if(r.status===401){location.assign('/login');return;}
        if(!r.ok)throw Error();
        const result:Detail=await r.json();if(active)setData(result);
      }catch{if(active)setError('Could not load this completed voyage. Refresh to retry.');}
      finally{clearTimeout(timer);if(active)setLoading(false);}
    })();
    return ()=>{active=false;controller.abort();clearTimeout(timer);};
  },[base,revision]);
  async function save(path:string,body:unknown){
    if(!session)return;
    setBusy(true);setError('');setNotice('');
    try{
      const r=await sessionPost(base+path,session,body,AbortSignal.timeout(15000));
      if(r.status===401){location.assign('/login');return;}
      if(!r.ok)throw Error(r.status===409?'The review changed. Check the latest report and assignments.':'Could not save. Check the entries and permissions.');
      setNotice('Saved.');setExtras([]);
    }catch(e){setError(e instanceof Error?e.message:'Could not save.');}
    finally{setLoading(true);setBusy(false);refresh(n=>n+1);}
  }
  const trip=data?.trip, report=data?.reports[0],disabled=busy||loading;
  function fields(e:FormEvent<HTMLFormElement>){e.preventDefault();return new FormData(e.currentTarget);}
  const text=(f:FormData,k:string)=>String(f.get(k)??'').trim();
  function submit(e:FormEvent<HTMLFormElement>){
    const f=fields(e),flags=text(f,'flags').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(flags.length>30 || flags.some(s=>s.length>500)){setError('Enter up to 30 follow-ups, each 500 characters or fewer.');return;}
    void save('/submit',{explanation:text(f,'explanation'),flags});
  }
  function review(e:FormEvent<HTMLFormElement>){
    const f=fields(e);
    const existing=(data?.actions??[]).map(a=>({id:a.id,owner:text(f,'owner'+a.id),due:text(f,'due'+a.id),repair:f.has('repair'+a.id)}));
    const added=extras.map(key=>({description:text(f,'description'+key),owner:text(f,'owner'+key),due:text(f,'due'+key),repair:f.has('repair'+key)}));
    void save('/review',{note:text(f,'note'),actions:[...existing,...added]});
  }
  function assignment(key:string){
    return <><label>Owner<select name={'owner'+key} required defaultValue="">
      <option value="" disabled>Select owner</option><option value="captain">{report?.submitted_by} (captain)</option>
      <option value="officer">{session?.username} (shore officer)</option></select></label>
      <label>Due date<input name={'due'+key} type="date" required/></label>
      <label><input type="checkbox" name={'repair'+key}/> Create repair task</label></>;
  }
  return <><div className="heading"><h2>Post-voyage review</h2><button className="secondary" disabled={disabled}
    onClick={()=>{setError('');refresh(n=>n+1);}}>Refresh review</button></div>
    {error && <p role="alert">{error}</p>}<p role="status">{loading?'Loading report…':notice}</p>
    {trip && data && <><h3>{trip.vessel_name} · {trip.origin} → {trip.destination}</h3>
    <p>Departed {local(trip.departed_at)} · Arrived {local(trip.arrived_at)}</p>
    <p>Original ETA · {local(trip.original_eta)} · {comparison(Date.parse(trip.arrived_at),trip.original_eta)}<br/>
      Final ETA · {local(trip.expected_at)} · {comparison(Date.parse(trip.arrived_at),trip.expected_at)}</p>
    <h3>Voyage records</h3>{data.evidence.length?<ul>{data.evidence.map((v,i)=><li key={i}>{local(v.stamp)} · {v.kind} · {v.description}</li>)}</ul>:<p>No warnings, route decisions, ETA revisions or assistance requests recorded.</p>}
    {!report && (session?.canManageVoyage?<form onSubmit={submit}><fieldset disabled={disabled}><label>Captain’s arrival explanation
      <textarea name="explanation" maxLength={2000} required/></label><label>Follow-ups for shore (one per line, optional)
      <textarea name="flags"/></label><button>Submit arrival report</button></fieldset></form>:<p>Awaiting the captain’s arrival report.</p>)}
    {report && <><h3>Captain’s arrival report</h3><p>{report.submitted_by} · {local(report.submitted_at)}</p><p>{report.explanation}</p>
    <p>{report.reviewed_at?'Reviewed by '+report.reviewed_by+' · '+local(report.reviewed_at):'Awaiting shore review'}</p>
    {report.review_note && <p>Shore note · {report.review_note}</p>}
    {session?.canRegister && !report.reviewed_at?<form onSubmit={review}><fieldset disabled={disabled}><h3>Follow-up assignments</h3>
      {data.actions.map(a=><fieldset key={a.id}><legend>{a.description}</legend>{assignment(a.id)}</fieldset>)}
      {extras.map(k=><fieldset key={k}><label>Additional follow-up<input required maxLength={500} name={'description'+k}/></label>{assignment(k)}
      <button type="button" className="secondary" onClick={()=>setExtras(xs=>xs.filter(x=>x!==k))}>Remove follow-up</button></fieldset>)}
      <button type="button" className="secondary" disabled={extras.length+data.actions.length>=60} onClick={()=>setExtras(xs=>[...xs,crypto.randomUUID()])}>Add follow-up</button>
      <label>Shore review note (optional)<textarea name="note" maxLength={1000}/></label><button>Finish shore review</button>
    </fieldset></form>:<><h3>Follow-ups</h3>{!data.actions.length && <p>No follow-ups recorded.</p>}
      {data.actions.map(a=><article key={a.id}><strong>{a.description}</strong><p>{a.owner?a.owner+' · Due '+a.due_on:'Awaiting assignment'}
        {a.closed_at?' · Completed '+local(a.closed_at):' · Open'}</p>{a.outcome && <p>{a.outcome}</p>}
        {a.repair_id && <a href={'#repairs/'+a.repair_id}>View repair task</a>}
        {session?.canRegister && !a.closed_at && !a.repair_id && <button disabled={disabled} onClick={()=>void save('/actions/'+a.id+'/repair',{})}>Create repair task</button>}
        {session && a.owner===session.username && !a.closed_at && !a.repair_id && <form onSubmit={e=>void save('/actions/'+a.id+'/complete',{outcome:text(fields(e),'outcome')})}>
        <label>Outcome<input required maxLength={500} name="outcome"/></label><button disabled={disabled}>Complete follow-up</button></form>}</article>)}</>}</>}
    </>}</>;
}
