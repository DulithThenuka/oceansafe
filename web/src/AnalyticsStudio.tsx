import {useEffect,useState} from 'react';
import {ChartNoAxesCombined,Download,Clock3,Utensils,Wrench,ShieldAlert,RefreshCw,ArrowUpRight} from 'lucide-react';
import type {Session} from './main';
import './analytics.css';

type Row={id:string;vessel:string;kind:'food'|'arrival'|'repair'|'incident'|'search';day:string;val:number|null;revision:number;original:number|null;label:string};
type Data={account:string;rows:Row[];vessels:{id:string;vessel_name:string;registration_number:string}[]};
const day=86400000,iso=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{maximumFractionDigits:2});
const date=(s:string)=>new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const preset=(n:number)=>({from:iso(Date.now()-(n-1)*day),to:iso(Date.now())});
const metrics=['On-time arrivals','Estimated food use','Maintenance · LKR','Incidents'];
const icons=[Clock3,Utensils,Wrench,ShieldAlert];
const notes=[
 'Arrivals on or before the final ETA, grouped by arrival date. Original ETA uses the first recorded plan.',
 'Estimated portions used between voyage counts, adjusted for recorded transfers. Assigned to the check-in date. Stock increases are excluded. Unrecorded changes can affect estimates.',
 'Latest known amounts in LKR, grouped by repair report date. Totals exclude unpriced repairs.',
 'Distinct incidents opened for warning recipients. A shared incident counts once across the fleet. Search cases are counted separately.'
];
const count=(n:number,label:string)=>n+' '+label+(n===1?'':'s');
function stats(rows:Row[]){
 const list=(kind:Row['kind'])=>rows.filter(r=>r.kind===kind);
 const arrivals=list('arrival'),food=list('food'),repairs=list('repair'),priced=repairs.filter(r=>r.val!==null);
 const used=food.filter(r=>r.val!==null&&r.val>=0);
 const rate=(field:'original'|'val')=>arrivals.length?Math.round(100*arrivals.filter(r=>Number(r[field])<=0).length/arrivals.length):null;
 const sum=(rs:Row[])=>rs.length?rs.reduce((s,r)=>s+Math.round(Number(r.val)*100),0)/100:null;
 const values=[rate('val'),sum(used),sum(priced),new Set(list('incident').map(r=>r.id)).size];
 return {values,text:values.map((n,i)=>fmt(n)+(i===0&&n!==null?'%':'')),original:rate('original'),
 hints:[count(arrivals.length,'arrival')+' · '+fmt(rate('original'))+(arrivals.length?'%':'')+' original ETA',
 count(used.length,'estimate')+' · '+count(food.length-used.length,'increase'),priced.length+' of '+repairs.length+' priced',count(list('search').length,'search case')]};
}
function exportReport(title:string,groups:string[][],total:ReturnType<typeof stats>,trend:string[][]){
 const safe=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const table=[['Vessel','Original on time','Final on time','Portions','LKR','Incidents','Coverage'],...groups].map((g,i)=>'<tr>'+g.map(v=>i?'<td>'+safe(v)+'</td>':'<th>'+safe(v)+'</th>').join('')+'</tr>').join('');
 const html='<!doctype html><meta charset="utf-8"><title>OceanSafe executive report</title><style>body{font:15px/1.55 system-ui;color:#123931;max-width:1100px;margin:5% auto;padding:2%}th,td{padding:10px;text-align:left;border-bottom:1px solid #bcc}table{border-collapse:collapse;width:100%}h1{border-top:5px solid #189477;padding-top:25px}li{margin:10px 0}@page{size:landscape}</style><b>OceanSafe / Executive report</b><h1>'+safe(title)+'</h1>Generated '+new Date().toISOString()+'<ul>'+metrics.map((m,i)=>'<li>'+m+' <b>'+total.text[i]+'</b> · '+total.hints[i]+'</li>').join('')+'</ul><table>'+table+'</table><h2>Trend by interval</h2><table><tr><th>UTC</th><th>On time</th><th>Portions</th><th>LKR</th><th>Incidents</th></tr>'+trend.map(g=>'<tr>'+g.map(v=>'<td>'+safe(v)+'</td>').join('')+'</tr>').join('')+'</table><h2>Reading the figures</h2>'+notes.map(n=>'<p>'+n+'</p>').join('')+'<p>— indicates unavailable data. Use your browser’s Print command to save a PDF.</p>';
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));link.download='OceanSafe-Executive-'+iso(Date.now())+'.html';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
export default function AnalyticsStudio({session}:{session:Session}){
 const [range,set]=useState(()=>preset(30)),[vessel,choose]=useState(''),[metric,pick]=useState(0),[point,focus]=useState<number|null>(null);
 const [data,load]=useState<Data>(),[error,fail]=useState(''),[tick,reload]=useState(0),[saving,save]=useState(false),[message,say]=useState('');
 const {from,to}=range,start=Date.parse(from),days=1+(Date.parse(to)-start)/day;
 const valid=days>=1&&days<=366&&from.length===10&&to.length===10;
 useEffect(()=>{
  load(undefined);fail('');focus(null);
  if(!valid)return;
  const c=new AbortController();
  fetch('/api/v1/analytics?'+new URLSearchParams({from,to}),{signal:c.signal,cache:'no-store'})
   .then(async r=>{if(!r.ok)throw Error();const d:Data=await r.json();if(d.account!==session.username)throw Error();if(!c.signal.aborted)load(d)})
   .catch(()=>{if(!c.signal.aborted)fail('Analytics unavailable. Check your session and refresh.')});
  return ()=>c.abort();
 },[from,to,tick,session.username]);
 async function change(r:Row,amount:string){
  save(true);say('');
  try{
   const res=await fetch('/api/v1/analytics/cost',{method:'POST',headers:{'Content-Type':'application/json',[session.csrfHeader]:session.csrfToken},body:JSON.stringify({id:r.id,revision:r.revision,amount:Number(amount)})});
   if(res.status!==204){say(res.status===409?'Cost changed elsewhere. Refresh before editing.':'Cost could not be saved. Check the amount and your session.');return}
   say('Cost recorded.');reload(x=>x+1);
  }catch{say('Connection interrupted. Refresh to verify the amount.')}finally{save(false)}
 }
 const ships=data?.vessels||[],name=(id:string)=>ships.find(v=>v.id===id)?.vessel_name||'Fleet';
 const rows=(data?.rows||[]).filter(r=>!vessel||r.vessel===vessel);
 const byShip=new Map<string,Row[]>();
 for(const r of rows){
  if(!byShip.has(r.vessel))byShip.set(r.vessel,[]);
  byShip.get(r.vessel)!.push(r);
 }
 const total=stats(rows),groups=ships.filter(v=>!vessel||v.id===vessel).map(v=>{
  const rs=byShip.get(v.id)||[],s=stats(rs);
  return {...v,s,report:[v.vessel_name+' · '+v.registration_number,fmt(s.original)+(s.original===null?'':'%'),...s.text,s.hints.join(' / ')]};
 });
 const step=Math.max(1,Math.ceil(days/12));
 const series=Array.from({length:valid?Math.ceil(days/step):0},(_,i)=>{
  const a=iso(start+i*step*day),b=iso(start+Math.min(days-1,(i+1)*step-1)*day);
  const s=stats(rows.filter(r=>r.day>=a&&r.day<=b));
  return {report:[a+' – '+b,...s.text],label:date(a)+(a===b?'':' – '+date(b)),value:s.values[metric],text:s.text[metric]};
 });
 const high=metric===0?100:Math.max(1,...series.map(p=>p.value||0));
 const active=point===null?series.length-1:Math.min(point,series.length-1);
 const repairs=rows.filter(r=>r.kind==='repair');
 return <section className="an10">
 <div className="anHero"><div><small><ChartNoAxesCombined/> Fleet intelligence · UTC</small><h1>Analytics studio</h1></div>
 <button aria-label="Refresh analytics" onClick={()=>reload(x=>x+1)}><RefreshCw/></button>
 <button className="anLime" disabled={!data||!valid||!rows.length} onClick={()=>exportReport(name(vessel)+' · '+from+' to '+to+' UTC',groups.map(g=>g.report),total,series.map(x=>x.report))}><Download/>Executive report</button></div>
 <div className="anTools">
 <select aria-label="Vessel" value={vessel} onChange={e=>choose(e.target.value)}><option value="">All vessels</option>{ships.map(v=><option key={v.id} value={v.id}>{v.vessel_name} · {v.registration_number}</option>)}</select>
 {[7,30,90].map(n=><button key={n} aria-pressed={from===preset(n).from&&to===preset(n).to} onClick={()=>set(preset(n))}>{n}D</button>)}
 <label>From<input type="date" value={from} onChange={e=>set({...range,from:e.target.value})}/></label>
 <label>Through<input type="date" value={to} onChange={e=>set({...range,to:e.target.value})}/></label></div>
 {!valid?<p role="alert">Select an ordered range of 1 to 366 days.</p>:error?<p role="alert">{error}</p>:!data?<p role="status">Loading fleet records…</p>:!rows.length?<p>No records in this range. Try a wider period or select all vessels.</p>:<>
 <div className="anCards">{metrics.map((m,i)=>{const Icon=icons[i];return <button key={m} onClick={()=>{pick(i);focus(null)}} aria-pressed={metric===i}><span><Icon/>{m}</span><strong>{total.text[i]}</strong><span>{total.hints[i]}</span></button>})}</div>
 <div className="anGrid"><div className="anPanel">
 <h2>{metrics[metric]} <span>{step}-day intervals</span></h2>
 <p aria-live="polite">{series[active]?.label}　<b>{series[active]?.text}</b></p>
 <div className="anPlot">{series.map((p,i)=><button key={i} aria-label={p.label+' · '+p.text} aria-pressed={active===i} onMouseEnter={()=>focus(i)} onFocus={()=>focus(i)} onClick={()=>focus(i)}>
 <i style={{height:(p.value||0)/high*100+'%'}}>{p.value===null?'—':''}</i></button>)}</div>
 <div className="anAxis"><span>{date(from)}</span><span>{date(to)}</span></div>
 <p>{notes[metric]}</p></div>
 <div className="anPanel"><h2>Voyage efficiency</h2><p>On time against plan</p>
 {['Original ETA','Final ETA'].map((x,i)=>{const val=i?total.values[0]:total.original;return <div className="anGauge" key={x}>{x}<b>{fmt(val)}{val!==null&&'%'}</b><div><i style={{width:(val||0)+'%'}}/></div></div>})}
 <a href={'#activity'+(vessel?'/'+vessel:'')}>Activity center <ArrowUpRight/></a></div></div>
 <div className="anPanel"><h2>Vessel comparison <span>Choose a vessel to filter</span></h2>
 <div className="anScroll"><table><thead><tr>{['Vessel','Original','Final','Portions','LKR','Incidents','Priced repairs'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
 {groups.map(g=><tr key={g.id}><td><button onClick={()=>choose(vessel?'':g.id)}>{g.vessel_name} · {g.registration_number}</button></td>{g.report.slice(1,6).map((x,i)=><td key={i}>{x}</td>)}<td>{g.s.hints[2]}</td></tr>)}</tbody></table></div></div>
 <div className="anPanel"><h2>Arrival comparison <span>Hours vs. final ETA</span></h2>
 {rows.filter(r=>r.kind==='arrival').map(r=><div className="anRow" key={r.id}><span>{r.day} · {name(r.vessel)} · {r.label}</span><b>{r.val===0?'On time':fmt(Math.abs(Number(r.val)))+' h '+(Number(r.val)>0?'late':'early')}</b></div>)}
 {total.original===null&&<p>No arrivals recorded.</p>}</div>
 <div className="anPanel"><h2>Maintenance ledger <span>LKR · by report date</span></h2>
 <p role="status">{message}</p>
 {!repairs.length&&<p>No repairs reported.</p>}
 {repairs.map(r=><div className="anRow" key={r.id}><span>{r.day} · {name(r.vessel)} · {r.label}</span>
 {session.canRegister&&!session.fleetManager?<form onSubmit={e=>{e.preventDefault();change(r,String(new FormData(e.currentTarget).get('amount')))}}><input aria-label={'Cost for '+r.label} name="amount" type="number" required min="0" max="9999999999.99" step="0.01" placeholder="Unpriced" defaultValue={r.val??''}/><button disabled={saving}>Save cost</button></form>:<b>{r.val===null?'Unpriced':fmt(r.val)}</b>}</div>)}</div>
 </>}
 </section>
}
