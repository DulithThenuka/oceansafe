import {lazy,Suspense,useState} from 'react';
import type {Session} from './main';
const ReviewBody=lazy(()=>import('./PostVoyageBody'));

export function PostVoyage({id,session}:{id:string;session?:Session}){
  const [open,setOpen]=useState(false);
  return <section className="panel"><button aria-expanded={open} className="secondary" onClick={()=>setOpen(!open)}>
    {open?'Hide post-voyage review':'Review completed voyage'}</button>
    {open && <Suspense fallback={<p>Loading report…</p>}><ReviewBody id={id} session={session}/></Suspense>}</section>;
}
