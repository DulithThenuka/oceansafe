import type {Session} from './main';
import {request,type Vessel} from './api';

export const priority=['Emergency','Priority','Routine'] as const;
export type Alert={id:string;vessel:string;title:string;level:0|1|2;href:string;at:string;detail?:string};
export type Entry=Alert & {read:boolean;active:boolean;seen:number};
type Voyage={id:string;vessel_id:string;vessel_name:string;expected_at:string;due_at:string;arrived_at?:string};
type Manager={activeVoyages:Voyage[];incidents:{id:string;source:string;recipient?:string;observed_at:string;decision:string;closed_at?:string;acknowledged_at?:string}[]};
type Task={id:string;kind:keyof typeof titles;vessel_id:string;voyage_id:string;report_id:string;delivery_id:string;details:string;created_at:string};
const titles={acknowledge:'Acknowledge warning',receipt:'Confirm delivery',position:'Report position',action:'Complete warning checklist'};
export function role(s:Session){
 return s.fleetManager?'Manager':s.canRegister?'Officer':s.canManageVoyage?'Captain':s.shipboard?'Crew':'Viewer';
}
export async function collect(s:Session,signal:AbortSignal){
 const options={signal,cache:'no-store' as const};
 const raw=async<T,>(path:string):Promise<T>=>{
  const r=await fetch('/api/v1/'+path,options);
  if(r.status===401)location.assign('/login');
  if(!r.ok)throw Error('Source unavailable');
  return r.json();
 };
 const rows:Alert[]=[];
 const add=(id:string,vessel:string,title:string,level:Alert['level'],href:string,at='',detail?:string)=>{
  rows.push({id,vessel,title,level,href,at,detail});
 };
 const voyage=(v:string,t:string)=>'#voyage/'+v+'/trip/'+t;
 function deadline(v:Voyage,arrival=false){
  const at=arrival?v.expected_at:v.due_at;
  if(!at||Date.parse(at)>Date.now())return;
  add((arrival?'arrival':'checkin')+v.id+at,v.vessel_name,arrival?'Arrival overdue':'Check-in overdue',1,
      s.fleetManager?'#fleet/trip/'+v.id:voyage(v.vessel_id,v.id),at);
 }
 async function rescue(){
  const cases=await raw<{id:string;state:string;vessel_name:string}[]>('searches');
  for(const c of cases)if(c.state!=='Closed')add('sar'+c.id+c.state,c.vessel_name,'Search and rescue · '+c.state,0,'#search/'+c.id);
 }
 async function officer(){
  const [missed,late,requests,hazards]=await Promise.all([
   request<Voyage[]>('missed-checkins',options),request<Voyage[]>('overdue-arrivals',options),
   request<{id:string;vessel_id:string;vessel_name:string;voyage_id:string;category:string;requested_at:string;accepted_at?:string;delivered_at?:string}[]>('assistance?completed=false',options),
   raw<{id:string;source:string;decision?:string;received_at:string;details:string;closed_at?:string;deliveries:{id:string;name:string;acknowledged?:string}[]}[]>('hazards')
  ]);
  missed.forEach(v=>deadline(v));late.forEach(v=>deadline(v,true));
  for(const a of requests)if(!a.delivered_at)add('help'+a.id+!!a.accepted_at,a.vessel_name,
   a.category+(a.accepted_at?' · Dispatch pending':' · Assistance requested'),a.accepted_at?2:1,
   a.accepted_at?'#dispatch/'+a.id:voyage(a.vessel_id,a.voyage_id)+'/request/'+a.id,a.requested_at);
  for(const h of hazards){
   if(!h.decision)add('report'+h.id,h.source,'Review hazard report',1,'#hazards/'+h.id,h.received_at,h.details);
   if(h.decision==='Issued'&&!h.closed_at)for(const d of h.deliveries)if(!d.acknowledged)
    add('warning'+d.id,d.name,'Warning awaiting acknowledgment',1,'#hazards/'+h.id+'/delivery/'+d.id,h.received_at);
  }
 }
 async function manager(){
  const data=await raw<Manager>('manager/overview');
  for(const v of data.activeVoyages){deadline(v);deadline(v,true)}
  for(const i of data.incidents)if(i.decision==='Issued'&&!i.closed_at)
   add('warning'+i.id+!!i.acknowledged_at,i.recipient||i.source,i.acknowledged_at?'Open warning':'Warning awaiting acknowledgment',
    i.acknowledged_at?2:1,'#fleet/warning/'+i.id,i.observed_at);
 }
 async function ship(){
  const [v]=await request<Vessel[]>('vessels',options);
  if(!v)return '';
  vessel=v.id;
  if(s.canManageVoyage){
   for(const t of await request<Task[]>('captain/tasks',options)){
    if(t.vessel_id!==v.id)continue;
    add(t.kind+t.id,v.vesselName,titles[t.kind],t.kind==='receipt'?2:1,
      t.kind==='position'||t.kind==='receipt'?voyage(v.id,t.voyage_id)+(t.kind==='position'?'/checkin':'/request/'+t.id)
      :'#hazards/'+t.report_id+'/delivery/'+t.delivery_id,t.created_at,t.details);
   }
  }else{
   const path='vessels/'+v.id+'/voyages';
   const active=(await request<Voyage[]>(path,options)).find(t=>!t.arrived_at);
   if(active)for(const n of await request<{id:string;message:string;posted_at:string;receipts:{username:string}[]}[]>(path+'/'+active.id+'/notices',options))
    if(!n.receipts.some(r=>r.username===s.username))add('notice'+n.id,v.vesselName,'Crew notice',2,voyage(v.id,active.id),n.posted_at,n.message);
  }
  return v.id;
 }
 let vessel='';
 // A failed routine feed must not hide an incoming search-and-rescue alert.
 const [regular,emergency]=await Promise.allSettled([
  s.fleetManager?manager():s.canRegister?officer():ship(),
  s.fleetManager||s.canRegister||s.canManageVoyage?rescue():Promise.resolve()
 ]);
 const identity=await raw<Session>('session');
 if(identity.username!==s.username||role(identity)!==role(s)){location.reload();throw Error('Account changed')}
 if(s.shipboard&&regular.status==='rejected'&&!vessel)throw Error('No vessel identity');
 return {rows,regularFailed:regular.status==='rejected',rescueFailed:emergency.status==='rejected',key:'oceansafe:notifications:v1:'+JSON.stringify([s.username,role(s),vessel])};
}

export function reconcile(old:Entry[],rows:Alert[],now:number):Entry[]{
 const previous=new Map(old.map(r=>[r.id,r]));
 const latest=new Map(rows.map(r=>[r.id,r]));
 const active=Array.from(latest.values(),r=>{
  const before=previous.get(r.id);
  return {...r,active:true,read:before?.active?before.read:false,seen:before?.active?before.seen:now};
 });
 const past=old.filter(r=>!latest.has(r.id)).sort((a,b)=>b.seen-a.seen).slice(0,100)
  .map(r=>({...r,active:false,detail:undefined}));
 return [...active,...past];
}
