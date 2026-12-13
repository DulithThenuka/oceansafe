import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Sparkles,ArrowUpRight,RefreshCw,Download,X,MessagesSquare,Sunrise,Ship,Wind,Wrench,PackageOpen,ChevronRight,RadioTower} from 'lucide-react';
import type {Session} from './main';
import {when,type Snapshot} from './copilotFacts';
import {assess,day,summarize,trend,type Assessment} from './intelligence';
import './briefing.css';

export default function Briefing({session,chat}:{session:Session;chat:(id:string)=>void}){
 const modal=useRef<HTMLDialogElement>(null),panel=useRef<HTMLDivElement>(null);
 const [snapshot,save]=useState<Snapshot>(),[busy,load]=useState(true),[failed,fail]=useState(false);
 const [id,select]=useState(''),[filter,show]=useState('All'),[now,tick]=useState(Date.now),[pdf,exporting]=useState(''),[revision,refresh]=useState(0);
 const captain=session.canManageVoyage;
 useEffect(()=>{
  let active=true,controller:AbortController|undefined,last=0;
  async function read(){
   if(controller||document.hidden)return;
   controller=new AbortController();const timer=setTimeout(()=>controller?.abort(),15000);load(true);
   try{
    const response=await fetch('/api/v1/copilot',{signal:controller.signal,cache:'no-store'});
    if(!response.ok)throw Error();
    const data:Snapshot=await response.json();
    if(data.user!==session.username||data.vessels.some(v=>!Number.isInteger(v.prior)))throw Error();
    if(active){save(data);fail(false);last=Date.now();tick(last)}
   }catch{if(active){save(undefined);fail(true)}}
   finally{clearTimeout(timer);controller=undefined;if(active)load(false)}
  }
  function check(){
   const t=Date.now();tick(t);
   if(t-last>=300000||day(t)!==day(last))void read();
  }
  function weather(){tick(Date.now())}
  void read();
  const interval=setInterval(check,30000);
  document.addEventListener('visibilitychange',check);window.addEventListener('forecast-viewed',weather);
  return ()=>{active=false;clearInterval(interval);controller?.abort();document.removeEventListener('visibilitychange',check);window.removeEventListener('forecast-viewed',weather)};
 },[session.username,revision]);
 const rows=(snapshot?.vessels||[]).map(v=>assess(v,session.fleetManager,captain,now)).sort((a,b)=>
  Number(!!b.emergencies.length)-Number(!!a.emergencies.length)||b.score-a.score||a.v.reg.localeCompare(b.v.reg));
 const stats=summarize(rows);
 const visible=rows.filter(r=>filter==='All'||(filter==='Flagged'?r.score:r.gaps.length));
 const current=visible.find(r=>r.v.id===id)??visible[0];
 const close=()=>modal.current?.close();
 const ask=(key:string)=>{close();chat(key)};
 async function download(list:Assessment[],handover:boolean){
  exporting('Preparing…');
  try{const {report}=await import('./briefingPdf');await report(list,handover,session.username);exporting('')}
  catch{exporting('Export failed. Try again.')}
 }
 const waiting=pdf==='Preparing…';
 const label=captain?'Captain handover':'Daily fleet briefing';
 return <>
  <button className="aiLaunch" title={label} aria-label="Open copilot" onClick={()=>{modal.current?.showModal();refresh(x=>x+1)}}>
   <Sparkles/><span>Copilot</span>{failed?<b>!</b>:stats.review>0&&<b>{stats.review}</b>}
  </button>
  {createPortal(<dialog className="br" aria-label={label} ref={modal}>
   <div className="brHead"><div><small><Sunrise/>OceanSafe AI　 /　{day(rows[0]?.v.sampled||now)}</small><h2>{label}</h2></div>
    <div className="brTools"><button aria-label="Refresh briefing" disabled={busy} onClick={()=>refresh(x=>x+1)}><RefreshCw/></button>
    <button onClick={()=>ask('')}><MessagesSquare/>Ask Copilot</button>
    {!captain&&<button className="brPrimary" disabled={busy||!rows.length||waiting} onClick={()=>download(rows,false)}><Download/>Executive PDF</button>}
    <button aria-label="Close briefing" onClick={close}><X/></button></div>
   </div>
   {pdf&&<p role="status">{pdf}</p>}
   {!rows.length?<p role="status">{failed?'Briefing unavailable. Refresh or sign in again.':busy?'Preparing briefing…':'No assigned vessels.'}</p>:<>
    <div className="brMetrics">
     <div><small><RadioTower/>For review</small><strong>{stats.review} / {rows.length}</strong><span>{stats.gaps} with data gaps</span></div>
     <div><small><PackageOpen/>Supply alerts</small><strong>{stats.supply}</strong><span>Vessels flagged</span></div>
     <div><small><Wrench/>New repairs · 7 days</small><strong>{stats.recent}</strong><span>{trend(stats.recent,stats.prior)} · {stats.verified} verified</span></div>
     <div><small><Wind/>Forecast coverage</small><strong>{captain?'Shore only':stats.covered+' / '+rows.length}</strong><span>{captain?'Check with the duty officer':'Loaded in the last 15 min'}</span></div>
    </div>
    <div className={'brGrid'+(captain&&rows.length===1?' brSolo':'')}>
     {(!captain||rows.length>1)&&<div className="brQueue">
      <div className="brBar">{['All','Flagged','Data gaps'].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>{show(f);select('')}}>{f}</button>)}</div>
      {visible.map(r=><button className="brSelect" key={r.v.id} aria-pressed={r===current} onClick={()=>{select(r.v.id);if(panel.current)panel.current.scrollTop=0}}>
       <b data-high={r.score>=25}>{r.score}</b><span>{r.v.name}<small>{r.v.reg} · {r.status}</small></span><ChevronRight/></button>)}
     </div>}
     {!current?<p>No matching vessels.</p>:<div className="brPanel" ref={panel}>
      <div className="brTitle"><div><small>{current.v.reg}　 /　{current.status}</small>
       <a href={'#vessel-3d/'+current.v.id} onClick={close}>{current.v.name} <ArrowUpRight/></a>
       <p>{current.route}</p></div>
       <div className="brRing" style={{background:'conic-gradient('+(current.score>=25?'#ffb57c':'#d5ff69')+' '+current.score+'%,#31493e 0)'}}><strong>{current.score}<small>/ 100</small></strong></div>
      </div>
      <div className="brActions"><button onClick={()=>ask(current.v.id)}><Sparkles/>Ask about vessel</button>
       <button disabled={busy||waiting} onClick={()=>download([current],true)}><Download/>Handover PDF</button></div>
      <h3>Attention score</h3>
      {current.reasons.map((r,i)=><a key={i} href={r.link} onClick={close} className="brReason"><b>+{r.points}</b><span>{r.name}<p>{r.detail}</p></span><ArrowUpRight/></a>)}
      <p>{current.reasons.length?'Points add up to '+current.raw+' and are capped at 100.':'No recorded flags.'} Active cases appear first. Scores prioritize review and do not certify safety.</p>
      {!!current.gaps.length&&<p className="brGap">Missing information · {current.gaps.join(' · ')}</p>}
      <h3>Watch handover</h3>
      {current.notes.map(([label,message])=><div key={label} className="brNote"><small>{label}</small>{message}</div>)}
      {!!current.jobs.length&&<details><summary>Open repair records ({current.jobs.length})</summary>
       {current.jobs.map(j=><a className="brReason" key={j.href} href={j.href} onClick={close}>{j.title} · {j.text}<ArrowUpRight/></a>)}</details>}
     </div>}
    </div>
    <div className="brFoot"><small>{busy?'Updating…':'Records · '+when(rows[0].v.sampled)}</small><small>Read only · Automatic refresh every 5 min while visible</small></div>
   </>}
  </dialog>,document.body)}
 </>;
}
