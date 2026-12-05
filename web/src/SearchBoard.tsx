import {useState,useEffect} from 'react';
import type {FormEvent} from 'react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';

type Summary={id:string;vessel_name:string;state:string};
type Fix={latitude:number;longitude:number;observed_at:string;received_at:string};
type Case=Summary & Partial<Fix> & {version:number;missed_at:string;support_name:string|null;next_action:string};
type Support={id:string;vessel_name:string;miles:number|null;observed_at:string|null};
type Detail={record:Case;supports:Support[];events:{activity:string;actor:string;recorded_at:string;note:string}[];reports:(Fix & {id:string})[]};
const base='/api/v1/searches';
const local=(s:string)=>new Date(s).toLocaleString();

export function SearchBoard({session,id}:{session:Session;id?:string}){
  const [list,setList]=useState<Summary[]>([]);
  const [detail,setDetail]=useState<Detail|null>(null);
  const [revision,refresh]=useState(0);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),15000);
    let active=true;
    setLoading(true);setError('');
    (async()=>{
      try{
        const response=await fetch(id?base+'/'+encodeURIComponent(id):base,{cache:'no-store',signal:abort.signal});
        if(response.status===401){location.assign('/login');return;}
        if(!response.ok)throw Error(response.status===404?'This case is unavailable to this account.':'Could not load search cases.');
        const data=await response.json();
        if(active){if(id)setDetail(data);else setList(data);}
      }catch(e){if(active){setDetail(null);setList([]);setError(e instanceof Error?e.message:'Could not load search cases.');}}
      finally{clearTimeout(timer);if(active)setLoading(false);}
    })();
    return ()=>{active=false;clearTimeout(timer);abort.abort();};
  },[id,revision]);
  async function act(action:string,note:string,support?:string){
    if(!detail || saving)return;
    setSaving(true);setNotice('');
    try{
      const response=await sessionPost(base+'/'+id+'/'+action,session,{version:detail.record.version,note,support},AbortSignal.timeout(15000));
      if(response.status===401){location.assign('/login');return;}
      if(!response.ok)throw Error(response.status===409?'The case changed. Review the refreshed case.':'Action could not be saved. Check your entries.');
      if(action==='decline'){location.hash='#search';return;}
      setNotice('Case updated.');
    }catch(e){setNotice(e instanceof Error?e.message:'Could not save your update.');}
    finally{setSaving(false);setLoading(true);refresh(n=>n+1);}
  }
  function submit(e:FormEvent<HTMLFormElement>,action:string){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    void act(action,String(data.get('note')||''),String(data.get('support')||'')||undefined);
  }
  const c=detail?.record;
  const busy=saving || loading;
  function noteForm(action:string,label:string,button:string){
    return <form onSubmit={e=>submit(e,action)}><label>{label}<textarea required name="note" maxLength={700}/></label>
      <button disabled={busy}>{button}</button></form>;
  }
  return <><section className="hero"><h1>Search and rescue</h1></section>
    <section className="panel"><div className="heading"><h2>{id?'Search case':'Search cases'}</h2>
    <button className="secondary" disabled={busy} onClick={()=>refresh(n=>n+1)}>Refresh</button></div>
    {id && <a href="#search">All search cases</a>}
    {notice && <p role="status">{notice}</p>}{loading && <p role="status">Loading cases…</p>}{error && <p role="alert">{error}</p>}
    {!id && !loading && !error && <>{session.canRegister && <p>Open a case from a vessel’s missed check-in in <a href="#overdue">Overdue arrivals</a>.</p>}
    {!list.length && <p>No search cases for this account.</p>}
    {list.map(row=><p key={row.id}><a href={'#search/'+row.id}>{row.vessel_name} · {row.state}</a></p>)}</>}
    {c && <><h3>{c.vessel_name} · {c.state}</h3><p>Missed check-in · {local(c.missed_at)}</p>
    <p>{c.observed_at && c.received_at?'Last reported position · '+c.latitude+'°, '+c.longitude+'° · Observed '+local(c.observed_at)+' · Received '+local(c.received_at):'No position reported for this voyage.'}</p>
    {c.support_name && <p>Assisting vessel · {c.support_name}</p>}<p>{c.next_action}</p></>}</section>
    {c && detail && <><section className="panel"><h2>Response timeline</h2>
    {detail.events.map((e,i)=><article key={i}><strong>{e.activity}</strong><p>{local(e.recorded_at)} · {e.actor}</p>{e.note && <p>{e.note}</p>}</article>)}</section>
    <section className="panel"><h2>Check-ins received during the search</h2>
    {!detail.reports.length && <p>No check-ins received during this case.</p>}
    {detail.reports.map(r=><p key={r.id}>{r.latitude}°, {r.longitude}° · Observed {local(r.observed_at)} · Received {local(r.received_at)}</p>)}</section>
    {session.canRegister && c.state==='Open' && <section className="panel"><h2>Assign an assisting vessel</h2>
      {detail.supports.length?<form onSubmit={e=>submit(e,'assign')}><label>Assisting vessel<select name="support" required defaultValue=""><option disabled value="">Choose a vessel</option>
      {detail.supports.map(s=><option key={s.id} value={s.id}>{s.vessel_name} · {s.miles==null?'Distance unknown':s.miles.toFixed(1)+' NM between reported positions'}{s.observed_at?' · observed '+local(s.observed_at):''}</option>)}</select></label>
      <label>Assignment instructions<textarea required name="note" maxLength={700}/></label><button disabled={busy}>Send assignment</button></form>:<p>No other active vessel has an enabled captain account.</p>}</section>}
    {session.canManageVoyage && c.state==='Assigned' && <section className="panel"><h2>Assignment response</h2>
      <button disabled={busy} onClick={()=>void act('accept','')}>Accept assignment</button>
      {noteForm('decline','Reason for declining','Decline assignment')}</section>}
    {session.canManageVoyage && c.state==='Searching' && <section key={c.version} className="panel"><h2>Report a finding</h2>
      {noteForm('report','Sighting or search update','Send report')}</section>}
    {session.canRegister && c.state!=='Closed' && <section className="panel"><h2>Close search</h2>
      {noteForm('close','Outcome','Record outcome and close case')}</section>}</>}</>;
}
