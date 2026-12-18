import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight,BookOpen,Compass,History,LayoutGrid,RefreshCw,Search,Ship,Star,TriangleAlert,Users,Wrench,X} from 'lucide-react';
import type {Session} from './main';
import {buildIndex,matches,normalize,type Hit,type Kind,type Action} from './commandIndex';
import {role} from './notificationFeed';
import './commands.css';

type Props={session:Session;close:()=>void;pins:string[];pin:(href:string)=>void;recent:string[];pages:(Action&{group:string})[]};
const icons={Vessels:Ship,Voyages:BookOpen,Incidents:TriangleAlert,Crew:Users,Maintenance:Wrench,Pages:LayoutGrid};
const kinds=Object.keys(icons) as Kind[];
function read(key:string,tab=false):string[]{
 try{
  const a=JSON.parse((tab?sessionStorage:localStorage).getItem(key)||'[]');
  if(Array.isArray(a))return a.filter(x=>typeof x==='string');
 }catch{}
 return [];
}
export function CommandPalette({session,close,pins,pin,recent,pages}:Props){
 const scope='oceansafe:commands:1:'+JSON.stringify([session.username,role(session)]);
 const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null);
 const [term,query]=useState(''),[category,filter]=useState('All'),[chosen,select]=useState('');
 const [history,remember]=useState(()=>read(scope,true)),[stars,save]=useState(()=>read(scope));
 const [hits,set]=useState<Hit[]>([]),[loading,busy]=useState(true),[errors,fail]=useState<string[]>([]);
 const [tick,retry]=useState(0),[volatile,warn]=useState(false);
 useLayoutEffect(()=>{
  const node=dialog.current!,before=document.activeElement;
  node.showModal();input.current?.focus();
  return ()=>{node.close();if(before instanceof HTMLElement&&before.isConnected)before.focus({preventScroll:true})};
 },[]);
 useEffect(()=>{
  const controller=new AbortController();
  let disposed=false;
  busy(true);fail([]);set([]);
  const timer=setTimeout(()=>controller.abort(),18000);
  buildIndex(session,controller.signal).then(({hits,failed})=>{
   if(!disposed){set(hits);fail(failed)}
  }).catch(()=>{if(!disposed)fail(['Record search'])}).finally(()=>{clearTimeout(timer);if(!disposed)busy(false)});
  return ()=>{disposed=true;clearTimeout(timer);controller.abort()};
 },[session,tick]);
 const favorite=(item:Hit)=>(item.kind==='Pages'?pins:stars).includes(item.stable||item.href);
 const all=useMemo(()=>[...hits,...pages.map(({title,href,group}):Hit=>({title,href,kind:'Pages',note:group,text:group,actions:[]}))],[hits,pages]);
 const needle=normalize(term);
 const found=useMemo(()=>needle?all.filter(h=>matches(h,needle)):all,[all,needle]);
 const categories=['All','Favorites',...kinds.filter(k=>k==='Pages'||hits.some(h=>h.kind===k))];
 const buckets=new Map<string,Hit[]>();
 function group(label:string,items:Hit[]){if(items.length)buckets.set(label,items)}
 if(category==='Favorites')group('Favorites',found.filter(favorite));
 else if(category!=='All')group(category,found.filter(h=>h.kind===category));
 else{
  if(!needle){
   group('Favorites',found.filter(favorite));
   group('Recent pages',recent.flatMap(url=>found.filter(h=>h.href===url&&!favorite(h))).slice(0,3));
  }
  const used=new Set(Array.from(buckets.values()).flat().map(h=>h.stable||h.href));
  const order=needle?kinds.slice().sort((a,b)=>Number(found.some(h=>h.kind===b&&normalize(h.title).startsWith(needle)))-Number(found.some(h=>h.kind===a&&normalize(h.title).startsWith(needle)))):kinds;
  for(const kind of order){
   const rows=found.filter(h=>h.kind===kind&&!used.has(h.stable||h.href));
   if(needle)rows.sort((a,b)=>Number(normalize(b.title).startsWith(needle))-Number(normalize(a.title).startsWith(needle)));
   group(kind,rows);
  }
 }
 const items=Array.from(buckets.values()).flat();
 const id=(h:Hit)=>h.kind+':'+(h.stable||h.href);
 const index=Math.max(0,items.findIndex(h=>id(h)===chosen));
 const selected=items[index];
 useLayoutEffect(()=>{
  document.getElementById('cmd-'+index)?.scrollIntoView({block:'nearest'});
  const preview=dialog.current?.querySelector('.cmdPreview');if(preview)preview.scrollTop=0;
 },[index,selected?.href,category,term]);
 function store(values:string[],tab=false){
  if(tab)remember(values);else save(values);
  try{(tab?sessionStorage:localStorage).setItem(scope,JSON.stringify(values))}catch{warn(true)}
 }
 function star(item:Hit){
  if(item.kind==='Pages')pin(item.href);
  else store(favorite(item)?stars.filter(x=>x!==(item.stable||item.href)):[item.stable||item.href,...stars]);
 }
 function open(href:string){
  const q=term.trim();
  if(q)store([q,...history.filter(t=>t!==q)].slice(0,5),true);
  close();location.hash=href;window.scrollTo(0,0);
 }
 function search(q:string){query(q);select('');input.current?.focus()}
 let count=0;
 return createPortal(<dialog className="cmd" ref={dialog} aria-label="Search workspace" onCancel={e=>{e.preventDefault();close()}}
  onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();close()}}}>
  <div className="cmdHead"><Search/><input ref={input} aria-label="Search workspace" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="cmdResults"
   aria-activedescendant={selected?'cmd-'+index:undefined} placeholder="Search pages and records" autoComplete="off" maxLength={120} value={term}
   onChange={e=>search(e.target.value)} onKeyDown={e=>{
    if(!selected||e.nativeEvent.isComposing)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     e.preventDefault();select(id(items[(index+items.length+(e.key==='ArrowDown'?1:-1))%items.length]));
    }else if(e.key==='Enter'){e.preventDefault();open(selected.href)}
    else if(e.altKey&&e.key.toLowerCase()==='s'){e.preventDefault();star(selected)}
   }}/>
   {term&&<button aria-label="Clear search" onClick={()=>search('')}><X/></button>}
   <button aria-label="Close search" onClick={close}>Esc</button>
  </div>
  <div className="cmdTabs">{categories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>{filter(c);search(term)}}>{c}</button>)}</div>
  {!term&&history.length>0&&<div className="cmdRecent"><History/><span>Recent</span>{history.map(q=><button key={q} onClick={()=>{filter('All');search(q)}}>{q}</button>)}<button onClick={()=>store([],true)}>Clear history</button></div>}
  {!!errors.length&&<div className="cmdError" role="alert">Unavailable · {errors.join(', ')} <button onClick={()=>{filter('All');retry(tick+1)}}>Retry</button></div>}
  <div className="cmdGrid">
   <div className="cmdList" id="cmdResults" role="listbox" aria-label="Search results">
    {Array.from(buckets,([name,rows])=><div key={name} role="group" aria-label={name}><h3>{name} <span>{rows.length}</span></h3>
     {rows.map(h=>{
      const Icon=icons[h.kind],i=count++;
      return <div key={id(h)} id={'cmd-'+i} role="option" aria-selected={index===i} onClick={()=>select(id(h))} onDoubleClick={()=>open(h.href)}>
       <Icon/><span>{h.title}<small>{h.note}</small></span>{favorite(h)&&<Star className="cmdFav"/>}
      </div>
     })}
    </div>)}
    {!selected&&<p>{loading?'Searching…':category==='Favorites'&&!needle?'Star a result to keep it here.':'No results. Try another name or category.'}</p>}
   </div>
   {selected&&<section className="cmdPreview" aria-label="Record preview">
    <div className={'cmdBanner'+(selected.kind==='Vessels'?' cmdSea':'')}>
     <div><span><Compass/>{selected.kind}</span>
      <button aria-label="Favorite" aria-pressed={favorite(selected)} onClick={()=>star(selected)}><Star/></button></div>
     <h2>{selected.title}</h2><p>{selected.note}</p>{selected.kind==='Vessels'&&selected.actions[0]?.title.startsWith('Current voyage')&&<p>{selected.actions[0].title}</p>}
    </div>
    <div className="cmdActions">
     {selected.detail&&<p>{selected.detail}</p>}
     <button className="cmdGo" onClick={()=>open(selected.href)}>{selected.kind==='Pages'?'Open page':selected.kind==='Vessels'&&selected.href.includes('/trip/')?'Open current voyage':'Open record'}<ArrowUpRight/></button>
     {selected.actions.filter(a=>a.href!==selected.href).map(a=><button key={a.href} onClick={()=>open(a.href)}>{a.title}<ArrowUpRight/></button>)}
    </div>
   </section>}
  </div>
  <div className="cmdFoot"><span role="status">{volatile?'Storage unavailable':loading?'Loading records…':items.length+' results'}</span>
   <span>↑ ↓ Select　 ↵ Open　 Alt S Favorite</span>
   <button aria-label="Refresh records" disabled={loading} onClick={()=>{filter('All');retry(tick+1)}}><RefreshCw/></button></div>
 </dialog>,document.body)
}
