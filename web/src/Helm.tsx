import {usePageMotion} from './motion';
import Copilot from './Copilot';
import {Children,Fragment,isValidElement,useEffect,useRef,useState,type ReactNode,type ReactElement} from 'react';
import {Globe2,Clapperboard,RadioTower,Anchor, Bell, BookOpen, Boxes, CircleAlert, ClipboardCheck, Clock, Grid2X2, Inbox, LifeBuoy, LogOut, Map, Menu, PackageOpen, Pill, Search, Send, Ship, ShipWheel, TriangleAlert, Truck, Users, Utensils, Waves, Wrench, X} from 'lucide-react';
import type {Session} from './main';
import {Appearance} from './Appearance';
import {WatchAlerts} from './WatchAlerts';
import './horizon.css';
import {PanelLeftClose,PanelLeftOpen,ChevronRight,History,Star,LayoutGrid} from 'lucide-react';
import './designSystem.css';
import {forget} from './outbox';

const icons:Record<string,typeof Ship>={
  workspace:LayoutGrid,notifications:Bell,globe:Globe2,replay:Clapperboard,mission:RadioTower,'vessel-3d':Boxes,ship:ShipWheel, dashboard:Ship, fleet:Grid2X2,map:Map,tasks:Inbox,outbox:Send,voyage:BookOpen,crew:Users,search:LifeBuoy,
  readiness:ClipboardCheck,repairs:Wrench,watch:Clock,overdue:Bell,supplies:Boxes,assistance:PackageOpen,
  'follow-up':CircleAlert,incidents:TriangleAlert,dispatch:Truck,'food-stock':Utensils,
  'medical-stock':Pill,'food-forecast':Anchor,hazards:TriangleAlert
};
type Link=ReactElement<{href:string;children:string;'aria-current'?:'page'}>;
// Keep the existing role-filtered links as the single source for navigation and search.
function flatten(nodes:ReactNode):Link[]{
  return Children.toArray(nodes).flatMap(node=>{
    if(!isValidElement<{children:ReactNode}>(node))return [];
    return node.type===Fragment?flatten(node.props.children):[node as Link];
  });
}

export function Helm({session,children}:{session:Session;children:ReactNode}){
  const links=flatten(children);
  const key='oceansafe:pins:'+session.username;
  const [pins,setPins]=useState<string[]>(()=>{
    try{const items=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(items)?items:[]}catch{return []}
  });
  function pin(url:string){
    const next=pins.includes(url)?pins.filter(x=>x!==url):[url,...pins];
    setPins(next);try{localStorage.setItem(key,JSON.stringify(next))}catch{/* Session only */}
  }
  const groups=[
    ['Overview','workspace','notifications','fleet','globe','mission','vessel-3d','ship','bridge','dashboard','map','tasks'],
    ['Operations','voyage','replay','crew','watch','outbox','readiness'],
    ['Safety','incidents','hazards','follow-up','overdue','search'],
    ['Logistics','supplies','assistance','dispatch','food-stock','medical-stock','food-forecast'],
    ['Engineering','repairs']
  ];
  const current=links.find(l=>l.props['aria-current'])?.props.children;
  const [query,setQuery]=useState('');
  const modal=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const active=links.find(l=>l.props['aria-current'])?.props.href;
  usePageMotion(active);
  const section=groups.find(g=>g.includes(active?.slice(1)||''))?.[0]||'Workspace';
  const pref='oceansafe:horizon:'+session.username+':';
  const [wide,expand]=useState(()=>{
    try{return (localStorage.getItem(pref+'sidebar')??(innerWidth>=1400?'open':'closed'))==='open'}catch{return false}
  });
  const [recent,remember]=useState<string[]>(()=>{
    try{const rows=JSON.parse(localStorage.getItem(pref+'history')||'[]');
      return Array.isArray(rows)?rows.filter(x=>typeof x==='string').slice(0,9):[];
    }catch{return []}
  });
  const [tab,select]=useState('Pages');
  const [highlight,mark]=useState(0);
  const rail=useRef<HTMLElement>(null);
  useEffect(()=>{
    select('Pages');
    if(active)remember(old=>[active,...old.filter(item=>item!==active)].slice(0,9));
  },[active]);
  useEffect(()=>{
    try{localStorage.setItem(pref+'history',JSON.stringify(recent))}catch{/* Storage is optional. */}
  },[recent,pref]);
  useEffect(()=>{
    const node=rail.current?.querySelector<HTMLElement>('a[aria-current]');
    if(node&&rail.current){
      const box=rail.current.getBoundingClientRect(),pos=node.getBoundingClientRect();
      if(pos.top<box.top||pos.bottom>box.bottom)rail.current.scrollTop+=pos.top-box.top-32;
    }
  },[active,wide,tab]);
  function toggle(){
    try{localStorage.setItem(pref+'sidebar',wide?'closed':'open')}catch{/* Session only. */}
    expand(!wide);select('Pages');
  }
  const resolve=(urls:string[])=>[...new Set(urls)].flatMap(url=>links.filter(l=>l.props.href===url));
  const starred=resolve(pins),previous=resolve(recent.filter(url=>url!==active));
  const needle=query.trim().toLowerCase();
  const ordered=(items:Link[])=>[
    ...groups.map(([name,...ids])=>[name,items.filter(l=>ids.includes(l.props.href.slice(1)))] as const),
    ['Other',items.filter(l=>!groups.some(g=>g.includes(l.props.href.slice(1))))] as const
  ];
  const pages=tab==='Pinned'?[['Pinned pages',starred] as const]:tab==='Recent'?[['Recently visited',previous] as const]:ordered(links);
  const quick=needle?[]:[...starred,...previous.filter(l=>!starred.includes(l)).slice(0,3)];
  const matches=links.filter(l=>!quick.includes(l)&&
    (l.props.children+' '+l.props.href.slice(1)+' '+(groups.find(g=>g.includes(l.props.href.slice(1)))?.[0]||'')).toLowerCase().includes(needle));
  const results=[['Shortcuts',quick] as const,...ordered(matches)];
  const choices=results.flatMap(([,items])=>items);
  function star(l:Link){
    const saved=pins.includes(l.props.href);
    return <button className="hzStar" aria-label={(saved?'Unpin ':'Pin ')+l.props.children} title={saved?'Remove from pinned':'Pin page'}
      aria-pressed={saved} onClick={()=>{pin(l.props.href);mark(0)}}><Star size={16}/></button>;
  }
  function rows(blocks:typeof pages,searching=false){
    return blocks.map(([name,items])=>items.length?<Fragment key={name}>
      <p className="dsGroup">{name}</p>
      {items.map(l=><div key={l.props.href} className={'hzRow'+(searching&&choices[highlight]===l?' hzFocus':'')}>
        {renderLink(l)}{(searching||wide)&&star(l)}
      </div>)}
    </Fragment>:null);
  }
  const role=session.fleetManager?'Fleet manager':session.canManageVoyage?'Captain':session.shipboard?'Crew':session.canRegister?'Officer':'Viewer';
  function open(){mark(0);setQuery('');modal.current?.showModal();input.current?.focus();}
  useEffect(()=>{
    document.title=(current || 'Workspace')+' · OceanSafe';
    function hotkey(e:KeyboardEvent){
      if(document.querySelector('dialog[open]'))return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open();}
    }
    window.addEventListener('keydown',hotkey);
    return ()=>window.removeEventListener('keydown',hotkey);
  },[current]);
  function renderLink({props}:Link){
    const Icon=icons[props.href.slice(1)]||Ship;
    return <a key={props.href} {...props} title={props.children} onClick={e=>{modal.current?.close();if(e.detail)e.currentTarget.blur();window.scrollTo(0,0);}}>
      <Icon size={19} aria-hidden="true"/><span>{props.children}</span>
    </a>;
  }
  return <>
    <header className="helm hzBar">
      <button className="menuButton" aria-label="Open navigation" onClick={open}><Menu/></button>
      <a className="wordmark" href={session.shipboard?links.find(l=>['#ship','#bridge'].includes(l.props.href))?.props.href||'#voyage':'#fleet'}><Waves/>OceanSafe</a>
      <div className="hzPath" aria-label="Current location"><span>{section}</span><ChevronRight size={15}/><strong>{current||'Workspace'}</strong></div>
      <button className="finder" onClick={open} aria-label="Search workspace"><Search size={17}/><span>Search workspace</span><kbd>Ctrl K</kbd></button>
      {(session.canRegister||session.fleetManager||session.canManageVoyage)&&<Copilot key={session.username} session={session}/>}
      <WatchAlerts/>
      <Appearance key={session.username} account={session.username}/>
      <form className="identity" onSubmit={()=>forget()} action="/logout" method="post">
        <b>{session.username.slice(0,2).toUpperCase()}</b><div>{session.username}<small>{role}</small></div>
        <input type="hidden" name="_csrf" value={session.csrfToken}/>
        <button aria-label="Sign out" title="Sign out"><LogOut size={18}/></button>
      </form>
    </header>
    <aside className={'hzRail'+(wide?' hzWide':'')}>
      <div className="hzTop">
        {wide&&<strong>Workspace</strong>}
        <button onClick={toggle} title={wide?'Collapse sidebar':'Expand sidebar'} aria-expanded={wide} aria-controls="hzPages"
          aria-label={wide?'Collapse sidebar':'Expand sidebar'}>{wide?<PanelLeftClose/>:<PanelLeftOpen/>}</button>
      </div>
      {wide&&<div className="hzTabs" role="group" aria-label="Navigation views">
        {(['Pages','Pinned','Recent'] as const).map((name,i)=>{
          const Icon=[LayoutGrid,Star,History][i];
          return <button key={name} aria-pressed={tab===name} onClick={()=>select(name)}><Icon/>{name}</button>;
        })}
      </div>}
      <nav id="hzPages" ref={rail} aria-label="Workspace">
        {rows(pages)}
        {tab==='Pinned'&&!starred.length&&<p>Use the star beside a page to pin it here.</p>}
        {tab==='Recent'&&!previous.length&&<p>Other pages you visit will appear here.</p>}
        {tab==='Recent'&&!!previous.length&&<button className="hzClear" onClick={()=>remember(active?[active]:[])}>Clear history</button>}
      </nav>
      {wide&&<button className="hzBrowse" onClick={open}><Search/>Find a page <kbd>Ctrl K</kbd></button>}
    </aside>
    <dialog className="jump hzJump" ref={modal} aria-label="Workspace pages">
      <div className="hzInput"><Search size={20}/><input type="search" aria-label="Find a page" ref={input} value={query}
        onChange={e=>{setQuery(e.target.value);mark(0);if(modal.current)modal.current.scrollTop=0}} placeholder="Search pages or sections" onKeyDown={e=>{
          if(!choices.length||e.nativeEvent.isComposing)return;
          if(e.key==='Enter'){e.preventDefault();modal.current?.querySelector<HTMLAnchorElement>('.hzFocus a')?.click()}
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){
            e.preventDefault();mark((highlight+choices.length+(e.key==='ArrowDown'?1:-1))%choices.length);
            requestAnimationFrame(()=>modal.current?.querySelector('.hzFocus')?.scrollIntoView({block:'nearest'}));
          }
        }}/><button aria-label="Close" onClick={()=>modal.current?.close()}><X size={20}/></button></div>
      <span className="hzReader" role="status">{choices.length} pages. {choices[highlight]?.props.children}</span>
      {rows(results,true)}{!choices.length&&<p>No matching pages. Try a shorter search.</p>}
    </dialog>
  </>;
}
