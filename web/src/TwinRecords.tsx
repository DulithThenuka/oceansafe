import {useEffect,useState,type FormEvent} from 'react';
import {ArrowUpRight,Plus,RefreshCw,TriangleAlert} from 'lucide-react';
import {sections} from './vesselModel';
import {sessionPost} from './sessionPost';
import type {Session} from './main';
import {ShipStage} from './ShipStage';
import './twin.css';

const keys=['engine','crew','food','medical','navigation','maintenance'];
type Item={id:string;tag:string;section:string;label:string};
type Job={id:string;equipment_id:string|null;description:string;status:string;overdue:boolean};
type Board={items:Item[];repairs:Job[]};
type Props={id:string;kind:string;session:Session;tick:number;n:number;inspect:(n:number)=>void;refresh:()=>void;children:React.ReactNode};
export function TwinRecords({id,kind,session,tick,n,inspect,refresh,children}:Props){
 const path='/api/v1/equipment/'+id;
 const [board,set]=useState<Board>(),[failed,fail]=useState(false),[busy,saving]=useState(false);
 const [message,notify]=useState(''),[revision,update]=useState(0);
 const [adding,add]=useState(false);
 const edit=session.canManageVoyage||session.canRegister;
 useEffect(()=>{
  let active=true;
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);
  fetch(path,{cache:'no-store',signal:c.signal}).then(async r=>{
   if(r.status===401)location.assign('/login');
   if(!r.ok)throw Error();
   const data=await r.json();
   if(!Array.isArray(data.items)||!Array.isArray(data.repairs))throw Error();
   if(active){set(data);fail(false)}
  }).catch(()=>{if(active)fail(true)}).finally(()=>clearTimeout(timer));
  return ()=>{active=false;c.abort();clearTimeout(timer)}
 },[path,tick,revision]);
 useEffect(()=>{
  const timer=setInterval(()=>{if(!document.hidden)update(x=>x+1)},60000);
  return ()=>clearInterval(timer)
 },[]);
 const items=board?.items??[],jobs=board?.repairs??[];
 const active=jobs.filter(j=>j.status!=='Verified');
 const linked=active.filter(j=>j.equipment_id);
 const faults=items.filter(i=>linked.some(j=>j.equipment_id===i.id)).map(i=>keys.indexOf(i.section));
 async function submit(e:FormEvent<HTMLFormElement>,job?:Job){
  e.preventDefault();if(busy||!edit||failed)return;
  const form=new FormData(e.currentTarget);
  const equipment=form.get('equipment')||null;
  if(job&&equipment===job.equipment_id){notify('Choose a different assignment first.');return}
  notify('');saving(true);
  try{
   const r=await sessionPost(path+(job?'/link':''),session,job?{repair:job.id,previous:job.equipment_id,equipment}:
    {tag:String(form.get('tag')).trim(),label:String(form.get('label')).trim(),section:form.get('section')},AbortSignal.timeout(15000));
   if(r.status===409){notify(job?'This repair changed. Check its latest assignment.':'That tag is already registered on this vessel.');update(x=>x+1);return}
   if(!r.ok)throw Error();
   if(!job)add(false);
   notify(job?'Repair assignment saved.':'Equipment registered.');refresh();
  }catch{notify('Save could not be confirmed. Refresh the register before retrying.')}
  finally{saving(false)}
 }
 return <>
 <div className="viGrid"><ShipStage kind={kind} selected={n} pick={inspect} faults={faults}/>{children}</div>
 <div className="vtStrip"><span>{failed?'Equipment refresh failed · indicators may be stale':board?linked.length+' linked open repair'+(linked.length===1?'':'s')+' · '+(active.length-linked.length)+' unassigned':'Loading equipment…'}</span>
  <a href="#vessel-3d" onClick={e=>{e.preventDefault();document.getElementById('vtRegister')?.scrollIntoView({block:'start'})}}>Equipment register ↓</a></div>
 <div className="viTabs">{sections.map((section,i)=><button key={section} aria-pressed={i===n} onClick={()=>inspect(i)}>
   <small>0{i+1}</small><span>{section}</span>{faults.includes(i)&&<TriangleAlert aria-label="Linked open repair"/>}</button>)}</div>
 <div id="vtRegister" className="vtRegister">
  <div className="vtTop"><h2>Equipment register</h2><button title="Refresh register" aria-label="Refresh register" onClick={refresh}><RefreshCw/></button>
  {edit&&board&&<button disabled={failed||busy} onClick={()=>{add(!adding);notify('')}}>{adding?'Cancel':<><Plus/> Add equipment</>}</button>}</div>
  {message&&<p role="status">{message}</p>}
  {failed?<p role="alert">Register unavailable. Refresh to retry. The model may show older assignments.</p>:!board?<p>Loading records…</p>:<>
  {adding&&edit&&<form className="vtAdd" onSubmit={e=>submit(e)}>
   <label>Section<select name="section" defaultValue={keys[n]}>{keys.map((k,i)=><option value={k} key={k}>{sections[i]}</option>)}</select></label>
   <label>Equipment tag<input required maxLength={40} pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{0,39}" name="tag" placeholder="PUMP-01"/></label>
   <label>Equipment name<input required maxLength={100} name="label" placeholder="Cooling pump"/></label>
   <button disabled={busy}>Register</button>
  </form>}
  <div className="vtCols"><div><h3>Equipment · {items.length}</h3>
   {items.length===0&&<p>No equipment registered for this vessel.</p>}
   {items.map(i=>{
    const s=keys.indexOf(i.section),count=linked.filter(j=>j.equipment_id===i.id).length;
    return <button key={i.id} className="vtItem" onClick={()=>{inspect(s);document.querySelector('.viStage')?.scrollIntoView({block:'center'})}}>
     <span>{i.label}<small>{i.tag} · {sections[s]}</small></span>{count>0&&<b>{count} open</b>}<ArrowUpRight/></button>
   })}</div>
   <div><h3>Repair links · {jobs.length}</h3>
    {jobs.length===0&&<p>No repairs recorded.</p>}
    {jobs.map(j=>{
     const item=items.find(i=>i.id===j.equipment_id);
     return <div key={j.id} className="vtJob"><a href={'#repairs/'+j.id}>{j.description}<ArrowUpRight/></a>
     <small>{j.overdue?'Overdue · ':''}{j.status} · {item?.tag??'Unassigned'}</small>
     {edit&&j.status!=='Verified'&&items.length>0&&<form onSubmit={e=>submit(e,j)}>
      <select key={j.equipment_id||'none'} name="equipment" aria-label={'Equipment for '+j.description} defaultValue={j.equipment_id??''}>
       <option value="">Unassigned</option>{items.map(i=><option key={i.id} value={i.id}>{i.tag} · {i.label}</option>)}</select>
      <button disabled={busy}>Save link</button></form>}
     </div>
    })}
   </div></div></>}
 </div>
 </>
}
