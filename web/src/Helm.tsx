import Copilot from './Copilot';
import {Children,Fragment,isValidElement,useEffect,useRef,useState,type ReactNode,type ReactElement} from 'react';
import {Globe2,Clapperboard,RadioTower,Anchor, Bell, BookOpen, Boxes, CircleAlert, ClipboardCheck, Clock, Grid2X2, Inbox, LifeBuoy, LogOut, Map, Menu, PackageOpen, Pill, Search, Send, Ship, ShipWheel, TriangleAlert, Truck, Users, Utensils, Waves, Wrench, X} from 'lucide-react';
import type {Session} from './main';
import {Appearance} from './Appearance';
import {WatchAlerts} from './WatchAlerts';
import {Star} from 'lucide-react';
import './designSystem.css';
import {forget} from './outbox';

const icons:Record<string,typeof Ship>={
  globe:Globe2,replay:Clapperboard,mission:RadioTower,'vessel-3d':Boxes,ship:ShipWheel, dashboard:Ship, fleet:Grid2X2,map:Map,tasks:Inbox,outbox:Send,voyage:BookOpen,crew:Users,search:LifeBuoy,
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
    ['Overview','fleet','globe','mission','vessel-3d','ship','bridge','dashboard','map','tasks'],
    ['Operations','voyage','replay','crew','watch','outbox','readiness'],
    ['Safety','incidents','hazards','follow-up','overdue','search'],
    ['Logistics','supplies','assistance','dispatch','food-stock','medical-stock','food-forecast'],
    ['Engineering','repairs']
  ];
  const current=links.find(l=>l.props['aria-current'])?.props.children;
  const [query,setQuery]=useState('');
  const modal=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [recent,remember]=useState<string[]>([]);
  const active=links.find(l=>l.props['aria-current'])?.props.href;
  useEffect(()=>{
    if(active)remember(old=>[active,...old.filter(item=>item!==active)].slice(0,5));
  },[active]);
  const suggestions=query.trim()?[]:recent.slice(1).flatMap(url=>links.filter(l=>l.props.href===url));
  const matches=links.filter(l=>l.props.children.toLowerCase().includes(query.trim().toLowerCase()));
  const starred=query.trim()?[]:pins.flatMap(url=>links.filter(l=>l.props.href===url));
  function grouped(items:Link[],menu=false){
    const sections=(menu?[['Pinned',starred] as const,['Recent pages',suggestions.filter(l=>!starred.includes(l))] as const]:[]);
    const remaining=items.filter(l=>!sections.some(([,values])=>values.includes(l)));
    const blocks=[...sections,...groups.map(([name,...ids])=>[name,remaining.filter(l=>ids.includes(l.props.href.slice(1)))] as const),
      ['Other',remaining.filter(l=>!groups.some(g=>g.includes(l.props.href.slice(1))))] as const];
    return blocks.map(([name,values])=>values.length?<Fragment key={name}>
      <p className="dsGroup">{name}</p>
      {values.map(link=>menu?<section key={link.props.href} className="dsChoice">{renderLink(link)}
        <button aria-label={'Pin '+link.props.children} aria-pressed={pins.includes(link.props.href)}
          onClick={()=>pin(link.props.href)}><Star size={17}/></button></section>:renderLink(link))}
    </Fragment>:null);
  }
  const role=session.fleetManager?'Fleet manager':session.canManageVoyage?'Captain':session.shipboard?'Crew':session.canRegister?'Officer':'Viewer';
  function open(){setQuery('');modal.current?.showModal();input.current?.focus();}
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
    <header className="helm">
      <button className="menuButton" aria-label="Open navigation" onClick={open}><Menu/></button>
      <a className="wordmark" href={session.shipboard?links.find(l=>['#ship','#bridge'].includes(l.props.href))?.props.href||'#voyage':'#fleet'}><Waves/>OceanSafe</a>
      <button className="finder" onClick={open} aria-label="Search workspace"><Search size={17}/><span>Search workspace</span><kbd>Ctrl K</kbd></button>
      {(session.canRegister||session.fleetManager||session.canManageVoyage)&&<Copilot key={session.username} session={session}/>}
      <WatchAlerts key={session.username} session={session}/>
      <Appearance/>
      <form className="identity" onSubmit={()=>forget()} action="/logout" method="post">
        <b>{session.username.slice(0,2).toUpperCase()}</b><div>{session.username}<small>{role}</small></div>
        <input type="hidden" name="_csrf" value={session.csrfToken}/>
        <button aria-label="Sign out" title="Sign out"><LogOut size={18}/></button>
      </form>
    </header>
    <nav className="rail" aria-label="Workspace">
      <button aria-label="All pages" onClick={open}><Menu size={19}/><span>All pages</span></button>
      {grouped(links)}
    </nav>
    <dialog className="jump" ref={modal} aria-label="Workspace pages">
      <div><Search size={20}/><input type="search" aria-label="Find a page" ref={input} value={query}
        onChange={e=>setQuery(e.target.value)} placeholder="Find a page" onKeyDown={e=>{
          if(e.key==='Enter'&&matches.length){window.scrollTo(0,0);location.hash=modal.current?.querySelector('a')?.hash||matches[0].props.href;modal.current?.close();}
        }}/><button aria-label="Close" onClick={()=>modal.current?.close()}><X size={20}/></button></div>
      {grouped(matches,true)}{!matches.length&&<p>No matching pages. Try a shorter search.</p>}
    </dialog>
  </>;
}
