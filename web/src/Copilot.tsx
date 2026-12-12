import {createPortal} from 'react-dom';
import {useEffect,useRef,useState} from 'react';
import {ArrowUp,ArrowUpRight,BookOpen,Check,ChevronRight,LifeBuoy,PackageOpen,Plus,RadioTower,Ship,Sparkles,Wind,Wrench,X} from 'lucide-react';
import type {Session} from './main';
import {sessionPost} from './sessionPost';
import {match,facts,classify,topics,when,type Snapshot,type Topic,type Vessel} from './copilotFacts';
import './copilot.css';

const prompts=[
 ['Which vessels require my attention today?',RadioTower,'Attention'],
 ['Summarize open incidents and searches',LifeBuoy,'Emergencies'],
 ['Show projected supply shortages',PackageOpen,'Supplies'],
 ['What maintenance needs review?',Wrench,'Maintenance'],
 ['Summarize active voyages',Ship,'Voyages'],
 ['Summarize my last viewed weather forecasts',Wind,'Weather']
] as const;
type Answer={question:string;headline:string;groups:{v:Vessel;items:ReturnType<typeof facts>}[];note:string;topic?:Topic;scope:string};
const base='/api/v1/copilot';
export default function Copilot({session}:{session:Session}){
 const dialog=useRef<HTMLDialogElement>(null),log=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
 const [records,save]=useState<Snapshot>(),[history,write]=useState<Answer[]>([]),[scope,select]=useState('');
 const [query,type]=useState(''),[busy,load]=useState(false),[error,fail]=useState('');
 const controller=useRef<AbortController>();
 useEffect(()=>()=>controller.current?.abort(),[]);
 useEffect(()=>{const el=log.current;if(!el)return;
  const last=el.querySelector<HTMLElement>('article:last-child');
  el.scrollTop=!busy&&last?last.offsetTop:el.scrollHeight},[history,busy,error]);
 const captain=session.canManageVoyage;
 async function run(question=''){
  if(controller.current)return;
  const c=controller.current=new AbortController();
  const timeout=setTimeout(()=>c.abort(),32000);
  load(true);fail('');
  try{
   const res=await fetch(base,{cache:'no-store',signal:c.signal});
   if(!res.ok){if([401,403].includes(res.status)){save(undefined);write([]);type('');select('')}throw Error()}
   const data:Snapshot=await res.json();
   if(data.user!==session.username){save(undefined);write([]);throw Error()}
   if(c.signal.aborted)return;
   if(records?.vessels.some(old=>!data.vessels.some(v=>v.id===old.id)))write([]);
   save(data);
   const names=data.vessels;
   if(!question)return;
   const output:Answer={question,headline:'',groups:[],note:'Read-only · No changes made',scope:''};
   const emit=(headline:string)=>{output.headline=headline;write(h=>[...h.slice(-11),output]);type('')};
   if(!names.length)return emit('No vessels are available to this account.');
   if(/\b(delete|approve|assign|submit|dispatch|send|acknowledge|cancel|close|confirm|start|modify|update|change)\b/i.test(question)&&!/^what|^which|^how/i.test(question))
    return emit('I can show records for review. Any action must be completed by an authorized person in its original screen.');
   const named=match(question,names);
   if(scope&&named.length>1&&named.every(v=>v.name===named[0].name)&&named.some(v=>v.id===scope))named.splice(0,named.length,named.find(v=>v.id===scope)!);
   if(named.some(v=>named.some(w=>w.id!==v.id&&w.name.toLowerCase()===v.name.toLowerCase())))
    return emit('Several vessels share this name. Select one by registration and ask again without the shared name.');
   const all=/\b(all vessels|fleet-wide|entire fleet|whole fleet)\b/i.test(question);
   const target=named.length===1?named[0].id:all||named.length?'':scope;
   const rows=named.length?named:names.filter(r=>!target||target===r.id);
   if(!rows.length)return emit('The selected vessel is unavailable. Select another vessel.');
   let q=question;
   for(const v of named)for(const term of [v.name,v.reg])q=q.replaceAll(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),' ');
   const previous=history.at(-1)?.topic;
   let topic=classify(q,previous);
   let method='Built-in rules';
   if(data.localModel){
    try{
     const result=await sessionPost(base+'/intent',session,{text:question},c.signal);
     const intent=result.ok?(await result.json()).topic:'fallback';
     if(Object.hasOwn(topics,intent)&&(!topic||topic===intent)){topic=intent;method='Local AI · record lookup'}
    }catch{if(c.signal.aborted)throw Error()}
   }
   if(!topic&&named.length)topic=previous??'overview';
   if(c.signal.aborted)return;
   if(!topic)return emit('Try asking about a voyage, supplies, repairs, incidents or a vessel by registration.');
   if(topic==='weather'&&captain)return emit('Environmental forecasts are available to shore roles only.');
   output.topic=topic;output.scope=rows.length===1?rows[0].reg:rows.length+' vessels';
   if(target!==scope)select(target);
   const groups=rows.map(v=>({v,items:facts(v,topic!,session.fleetManager,captain,q)}));
   if(topic==='repair'&&/overdue/i.test(q))for(const g of groups)g.items=g.items.filter(i=>i.level===2);
   if(topic==='voyage'&&/overdue|missed|late\b/i.test(q))for(const g of groups)g.items=g.items.filter(i=>i.level===2);
   if(topic==='food'&&/shortage|shortfall/i.test(q))for(const g of groups)g.items=g.items.filter(i=>i.level>0);
   output.groups=groups.filter(g=>g.items.length).sort((a,b)=>b.items[0].level-a.items[0].level);
   const n=output.groups.length,count=output.groups.reduce((s,g)=>s+g.items.length,0);
   output.note=method+' · '+when(rows[0].sampled)+' · '+output.scope;
   if(!n)return emit('No matching items in the available '+topics[topic].toLowerCase()+' records. Missing data may limit this result.');
   emit(topic==='attention'?n+' of '+rows.length+' vessels need review':topics[topic]+' · '+count+(count===1?' finding':' findings'));
  }catch{fail('Could not refresh authorized records. Retry or reload OceanSafe. Previous answers may be outdated.')}
  finally{clearTimeout(timeout);controller.current=undefined;load(false)}
 }
 function clear(){write([]);type('');select('');fail('');input.current?.focus()}
 const title=records?.vessels.find(v=>v.id===scope)?.name||'Accessible fleet';
 return <>
 <button className="aiLaunch" title="Maritime copilot" aria-label="Open copilot" onClick={()=>{dialog.current?.showModal();void run();input.current?.focus()}}><Sparkles/><span>Copilot</span></button>
 {createPortal(<dialog ref={dialog} className="aiShell" aria-label="Maritime intelligence copilot" onClose={()=>controller.current?.abort()}>
 <div className="aiLayout">
  <div className="aiBar"><b><Sparkles/>OceanSafe AI</b><span>Read only</span>
   <button disabled={busy} onClick={clear}><Plus/>New chat</button>
   <button aria-label="Close copilot" onClick={()=>dialog.current?.close()}><X/></button></div>
  <aside><small>Conversation scope</small>
   <select aria-label="Copilot vessel" disabled={busy} value={scope} onChange={e=>select(e.target.value)}>
    <option value="">{captain?'Assigned vessel':'All vessels'}</option>
    {records?.vessels.map(v=><option key={v.id} value={v.id}>{v.name} · {v.reg}</option>)}</select>
   <small>Quick questions</small>
   {prompts.slice(0,captain?5:6).map(([q,Icon,label])=><button key={q} disabled={busy} onClick={()=>run(q)}><Icon/>{label}<ChevronRight/></button>)}
   <p><BookOpen/>Answers link to source records. Review the evidence before acting.</p>
  </aside>
  <div className="aiMain">
   <div className="aiLog" role="log" ref={log}>
   {!history.length&&!busy&&!error&&<div className="aiIntro"><Sparkles/><h2>What needs attention?</h2><p>Ask about {scope?title:captain?'your vessel':'your fleet'}, or choose a question.</p>
   {prompts.slice(0,3).map(([q,Icon])=><button key={q} onClick={()=>run(q)}><Icon/>{q}<ArrowUpRight/></button>)}</div>}
   {history.map((a,index)=><article key={index+a.question}>
    <div className="aiQuestion">{a.question}</div><h2><Sparkles/>{a.headline}</h2><small>{a.note}</small>
    {a.groups.map(({v,items})=><section key={v.id}>
     <div className="aiVessel"><a href={'#vessel-3d/'+v.id} onClick={()=>dialog.current?.close()}><Ship/>{v.name}<ArrowUpRight/></a><small>{v.reg}</small></div>
     {items.map((i,k)=><a key={k} className="aiFact" data-level={i.level} href={i.href} onClick={()=>{dialog.current?.close();window.scrollTo(0,0)}}>
      <i/><div><strong>{i.title}</strong><p>{i.text}</p><small>{i.source} <ArrowUpRight/></small></div></a>)}
     {!captain&&<button disabled={busy} onClick={()=>{select(v.id);input.current?.focus()}}>{scope===v.id?<Check/>:<Plus/>}{scope===v.id?'Selected':'Ask about this vessel'}</button>}
    </section>)}
   </article>)}
   {busy&&<p role="status">Reading authorized records…</p>}
   {error&&<p role="alert">{error} <button onClick={()=>run(query.trim())}>Retry</button></p>}
   </div>
   <form onSubmit={e=>{e.preventDefault();if(query.trim()&&!busy)void run(query.trim())}}>
    <div><input aria-label="Ask OceanSafe" ref={input} maxLength={400} value={query} disabled={busy} onChange={e=>type(e.target.value)} placeholder={'Ask about '+(scope?title:captain?'your vessel':'the fleet')+'…'}/>
    <button disabled={busy||!query.trim()} aria-label="Ask"><ArrowUp/></button></div>
    <small>{records?.localModel?'Local AI enabled · Rules fallback':'Built-in rules'} · Human approval required for actions</small>
   </form>
  </div>
 </div>
 </dialog>,document.body)}</>;
}
