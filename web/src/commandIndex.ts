import type {Session} from './main';
import type {Vessel} from './api';
import type {Hazard} from './Hazards';
import {role} from './notificationFeed';

export type Action={title:string;href:string};
export type Kind='Vessels'|'Voyages'|'Incidents'|'Crew'|'Maintenance'|'Pages';
export type Hit=Action & {stable?:string;kind:Kind;note:string;text:string;actions:Action[];detail?:string};
type Trip={id:string;origin:string;destination:string;arrived_at:string|null;departed_at:string;expected_at:string};
type Crew={id:string;full_name:string;department:string;duty:string;signed_off_at?:string};
type Repair={id:string;vessel_id:string;vessel_name:string;description:string;status:string;overdue:boolean};
type ManagerTrip=Trip & {vessel_name:string};
type Overview={
 vessels:{vessel_id:string;vessel_name:string;registration_number:string;harbor:string;status:string;vessel_type:string;food_portions:number|null;roster_count:number}[];
 incidents:{id:string;source:string;recipient:string|null;decision:string;closed_at:string|null;observed_at:string}[];
 activeVoyages:ManagerTrip[];
};
const date=(iso:string)=>iso?new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';
export const normalize=(text:string)=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function matches(hit:Hit,q:string){
 const hay=normalize([hit.title,hit.note,hit.text,hit.detail,hit.href,...hit.actions.map(a=>a.title)].join(' '));
 return normalize(q).split(' ').every(word=>hay.includes(word)||hay.replaceAll(' ','').includes(word));
}

export async function buildIndex(s:Session,signal:AbortSignal){
 const hits:Hit[]=[],failures=new Set<string>(),vessels=new Map<string,Hit>();
 async function get<T>(path:string):Promise<T>{
  const res=await fetch('/api/v1/'+path,{signal,cache:'no-store'});
  if(res.status===401)location.assign('/login');
  if(!res.ok)throw Error('Unavailable');
  const data=await res.json();
  return path.startsWith('maritime/')?data.data:data;
 }
 async function attempt(label:string,work:()=>Promise<void>){
  try{await work()}catch(e){if(signal.aborted)throw e;failures.add(label)}
 }
 function add(kind:Kind,title:string,note:string,href:string,text='',detail=''){
  const row:Hit={kind,title,note,href,text,detail,actions:[]};hits.push(row);return row;
 }
 function vessel(v:Vessel,detail=''){
  const twin='#vessel-3d/'+v.id,log='#voyage/'+v.id;
  const record=add('Vessels',v.vesselName,v.registrationNumber+' · '+v.homeHarbor,s.fleetManager?twin:log,
   v.vesselType+' '+v.status,[(v.vesselType||'').replaceAll('_',' ').toLowerCase(),v.status,detail].filter(Boolean).join(' · '));
  record.stable="vessel/"+v.id;vessels.set(v.id,record);
  if(s.canRegister||s.canManageVoyage||s.fleetManager){
   for(const [title,suffix] of [['Digital twin',''],['Maintenance','/maintenance'],['Food supplies','/food'],['Medical supplies','/medical']])
    record.actions.push({title,href:twin+suffix});
  }
  record.actions.push({title:'Activity timeline',href:'#activity/'+v.id});
  if(!s.fleetManager)record.actions.push({title:'Crew roster',href:'#crew/'+v.id});
  return record;
 }
 function byName(name:string){
  const found=Array.from(vessels.values()).filter(v=>v.title===name);
  return found.length===1?found[0]:undefined;
 }
 function incident(name:string,hit:Hit){
  const v=byName(name);
  if(v&&!v.actions.some(a=>a.href===hit.href))v.actions.push({title:hit.title+' · '+hit.note,href:hit.href});
 }
 function trip(t:Trip,name:string,href:string,record?:Hit){
  const route=[t.origin,t.destination].filter(Boolean).join(' → ')||name;
  add('Voyages',route,name+' · '+(t.arrived_at?'Arrived':'Underway'),href,record?.note||'',
    [t.departed_at?'Departed '+date(t.departed_at):'',t.arrived_at?'Arrived '+date(t.arrived_at):t.expected_at?'ETA '+date(t.expected_at):''].filter(Boolean).join(' · '));
  if(!t.arrived_at&&record){
   record.actions.unshift({title:'Current voyage · '+route,href});
   record.href=href;
  }
 }
 if(s.fleetManager){
  await attempt('Fleet overview',async()=>{
   const data=await get<Overview>('manager/overview');
   for(const v of data.vessels)if(v.vessel_id)vessel({id:v.vessel_id,vesselName:v.vessel_name,registrationNumber:v.registration_number,homeHarbor:v.harbor,vesselType:v.vessel_type,status:v.status},
    v.roster_count+' crew · '+(v.food_portions==null?'No food report':v.food_portions+' portions'));
   for(const t of data.activeVoyages)trip(t,t.vessel_name,'#fleet/trip/'+t.id,byName(t.vessel_name));
   for(const h of data.incidents){
    const hit=add('Incidents',h.closed_at?'Closed warning':h.decision==='Issued'?'Vessel warning':'Hazard · '+h.decision,
     [h.source,h.recipient].filter(Boolean).join(' → '),'#fleet/warning/'+h.id,'hazard',date(h.observed_at));
    incident(h.source,hit);if(h.recipient)incident(h.recipient,hit);
   }
  });
  await attempt('Completed voyages',async()=>{
   for(const t of await get<ManagerTrip[]>('manager/completed-voyages'))trip(t,t.vessel_name,'#fleet/arrival/'+t.id);
  });
 }else if(s.canRegister||s.shipboard){
  const tasks:(()=>Promise<void>)[]=[];
  await attempt('Vessels',async()=>{
   for(const v of await get<Vessel[]>('maritime/vessels')){
    const record=vessel(v),base='maritime/vessels/'+v.id;
    tasks.push(()=>attempt('Voyages',async()=>{
     for(const t of await get<Trip[]>(base+'/voyages'))trip(t,v.vesselName,'#voyage/'+v.id+'/trip/'+t.id,record);
    }),()=>attempt('Crew',async()=>{
     for(const m of await get<Crew[]>(base+'/crew'))add('Crew',m.full_name,v.vesselName+' · '+m.duty,'#crew/'+v.id+'/'+m.id,v.registrationNumber,
      m.department+' · '+(m.signed_off_at?'Signed off '+date(m.signed_off_at):'On board'));
    }));
   }
  });
  tasks.unshift(()=>attempt('Hazards',async()=>{
   for(const h of await get<Hazard[]>('hazards')){
    const base='#hazards/'+h.id;
    const hit=add('Incidents',h.closed_at?'Closed warning':h.decision==='Issued'?'Vessel warning':'Hazard report',h.source+' · '+date(h.observed_at),base,
     'hazard '+h.deliveries.map(d=>d.name).join(' '),h.details);
    incident(h.source,hit);
    for(const d of h.deliveries){
     const href=base+'/delivery/'+d.id;
     hit.actions.push({title:d.name+' · '+(d.acknowledged?'Acknowledged':'Pending'),href});
     incident(d.name,{...hit,href});
    }
   }
  }));
  async function worker(){while(tasks.length&&!signal.aborted)await tasks.shift()!()}
  await Promise.all(Array.from({length:4},worker));
 }
 if(s.canRegister||s.canManageVoyage||s.fleetManager){
  await Promise.all([attempt('Maintenance',async()=>{
   for(const r of (await get<{rows:Repair[]}>('repairs')).rows){
    const v=vessels.get(r.vessel_id);if(!v)continue;
    add('Maintenance',r.description,r.vessel_name+' · '+r.status,'#repairs/'+r.id,v.note,r.overdue?'Overdue':'');
   }
  }),attempt('Search and rescue',async()=>{
   for(const r of await get<{id:string;state:string;vessel_name:string}[]>('searches')){
    const hit=add('Incidents','Search and rescue',r.vessel_name+' · '+r.state,'#search/'+r.id,'emergency');
    incident(r.vessel_name,hit);
   }
  })]);
 }
 const identity=await get<Session>('session');
 if(identity.username!==s.username||role(identity)!==role(s)){location.reload();throw Error('Session changed')}
 return {hits,failed:Array.from(failures)};
}
