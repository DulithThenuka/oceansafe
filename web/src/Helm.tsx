import {Children,Fragment,isValidElement,useEffect,useRef,useState,type ReactNode,type ReactElement} from 'react';
import {Anchor, Bell, BookOpen, Boxes, CircleAlert, ClipboardCheck, Clock, Grid2X2, Inbox, LifeBuoy, LogOut, Map, Menu, PackageOpen, Pill, Search, Send, Ship, ShipWheel, TriangleAlert, Truck, Users, Utensils, Waves, Wrench, X} from 'lucide-react';
import type {Session} from './main';
import {Appearance} from './Appearance';
import {forget} from './outbox';

const icons:Record<string,typeof Ship>={
  ship:ShipWheel, dashboard:Ship, fleet:Grid2X2,map:Map,tasks:Inbox,outbox:Send,voyage:BookOpen,crew:Users,search:LifeBuoy,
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
  const role=session.fleetManager?'Fleet manager':session.canManageVoyage?'Captain':session.shipboard?'Crew':session.canRegister?'Officer':'Viewer';
  function open(){setQuery('');modal.current?.showModal();input.current?.focus();}
  useEffect(()=>{
    document.title=(current || 'Workspace')+' · OceanSafe';
    function hotkey(e:KeyboardEvent){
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
      <a className="wordmark" href={session.shipboard?'#ship':'#fleet'}><Waves/>OceanSafe</a>
      <button className="finder" onClick={open} aria-label="Search workspace"><Search size={17}/><span>Search workspace</span><kbd>Ctrl K</kbd></button>
      <Appearance/>
      <form className="identity" onSubmit={()=>forget()} action="/logout" method="post">
        <b>{session.username.slice(0,2).toUpperCase()}</b><div>{session.username}<small>{role}</small></div>
        <input type="hidden" name="_csrf" value={session.csrfToken}/>
        <button aria-label="Sign out" title="Sign out"><LogOut size={18}/></button>
      </form>
    </header>
    <nav className="rail" aria-label="Workspace">
      <button aria-label="All pages" onClick={open}><Menu size={19}/><span>All pages</span></button>
      {links.map(renderLink)}
    </nav>
    <dialog className="jump" ref={modal} aria-label="Workspace pages">
      <div><Search size={20}/><input type="search" aria-label="Find a page" ref={input} value={query}
        onChange={e=>setQuery(e.target.value)} placeholder="Find a page" onKeyDown={e=>{
          if(e.key==='Enter'&&matches.length){window.scrollTo(0,0);location.hash=(suggestions[0]||matches[0]).props.href;modal.current?.close();}
        }}/><button aria-label="Close" onClick={()=>modal.current?.close()}><X size={20}/></button></div>
      {suggestions.length>0&&<><p className="navCaption">Recent pages</p>{suggestions.map(renderLink)}<p className="navCaption">Workspace</p></>}
      {matches.filter(link=>!suggestions.includes(link)).map(renderLink)}{!matches.length&&<p>No matching pages.</p>}
    </dialog>
  </>;
}
