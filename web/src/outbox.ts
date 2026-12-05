import type {Session} from './main';
import {sessionPost} from './sessionPost';

export type Profile={username:string;vessel:string;vessel_name:string;voyage:string|null;departed_at:string|null;captain:boolean;device_key:string};
export type Body={id:string;observedAt:string;latitude:number;longitude:number;peopleOnBoard?:number;foodPortions?:number;
  medicalStores?:string;logEntry?:string;details?:string};
type Kind='Check-in'|'Hazard observation';
export type Report={kind:Kind;voyage:string|null;body:Body;status:'Saved on device'|'Sending'|'Received by shore'|'Needs attention';message?:string};
const accountKey='oceansafe:outbox-account';
const tabKey='oceansafe:outbox-profile';
const prefix=(p:Profile)=>'oceansafe:outbox:'+JSON.stringify([p.username,p.vessel])+':';
export const changed=()=>window.dispatchEvent(new Event('outbox-changed'));
export function identify(name:string){
  if(localStorage.getItem(accountKey)!==name){localStorage.setItem(accountKey,name);sessionStorage.removeItem(tabKey);}
}
export function forget(){
  sessionStorage.removeItem(tabKey);localStorage.removeItem(accountKey);
}
export function remembered():Profile|null{
  try{
    const p=JSON.parse(sessionStorage.getItem(tabKey)??'null') as Profile|null;
    return p && p.username===localStorage.getItem(accountKey)?p:null;
  }catch{return null;}
}
export function watchAccount(event:StorageEvent){
  if(event.key===accountKey || event.key===null){sessionStorage.removeItem(tabKey);location.reload();}
  else if(event.key?.startsWith('oceansafe:outbox:'))changed();
}
export async function prepare(name:string){
  const res=await fetch('/api/v1/outbox/profile',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('Could not prepare offline reporting.');
  const p:Profile=await res.json();
  if(p.username!==name || localStorage.getItem(accountKey)!==name)throw Error('The account changed.');
  sessionStorage.setItem(tabKey,JSON.stringify(p));changed();return p;
}
function assertOwner(p:Profile){
  const active=remembered();
  if(active?.username!==p.username || active.vessel!==p.vessel)throw Error('Reopen the Outbox as the original account.');
}
const decode=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const encode=(b:ArrayBuffer|Uint8Array)=>btoa(String.fromCharCode(...new Uint8Array(b)));
function key(p:Profile){return crypto.subtle.importKey('raw',decode(p.device_key),'AES-GCM',false,['encrypt','decrypt']);}
async function read(p:Profile,id:string):Promise<Report|null>{
  assertOwner(p);const raw=localStorage.getItem(prefix(p)+id);if(!raw)return null;
  const [iv,data]=JSON.parse(raw) as string[];
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:new TextEncoder().encode(prefix(p)+id)},await key(p),decode(data));
  assertOwner(p);return JSON.parse(new TextDecoder().decode(bytes));
}
async function write(p:Profile,r:Report){
  const slot=prefix(p)+r.body.id,iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(slot)},await key(p),new TextEncoder().encode(JSON.stringify(r)));
  assertOwner(p);localStorage.setItem(slot,JSON.stringify([encode(iv),encode(bytes)]));changed();
}
function ids(p:Profile){assertOwner(p);return Object.keys(localStorage).filter(k=>k.startsWith(prefix(p))).map(k=>k.slice(prefix(p).length));}
export async function reports(p:Profile){
  const all=await Promise.all(ids(p).map(id=>read(p,id)));
  return all.filter((r):r is Report=>!!r).sort((a,b)=>b.body.observedAt.localeCompare(a.body.observedAt));
}
export async function enqueue(p:Profile,kind:Kind,body:Body,voyage:string|null){
  if(!Number.isFinite(Date.parse(body.observedAt)) || Date.parse(body.observedAt)>Date.now())throw Error('Choose an observation time at or before now.');
  if(kind==='Check-in' && (!p.captain || !voyage || !body.logEntry?.trim() || !body.medicalStores?.trim()))throw Error('Select an active voyage and complete the check-in fields.');
  if(kind==='Hazard observation' && !body.details?.trim())throw Error('Describe the hazard observation.');
  await navigator.locks.request(prefix(p)+body.id,async()=>{
    const existing=await read(p,body.id);
    if(existing){
      if(JSON.stringify(existing.body)!==JSON.stringify(body) || existing.voyage!==voyage)throw Error('This report ID is already saved with different details.');
    }else await write(p,{kind,body,voyage,status:'Saved on device'});
  });
  window.dispatchEvent(new Event('outbox-queued'));
}
export async function sync(p:Profile,retryId?:string){
  if(!navigator.onLine)return;
  await navigator.locks.request(prefix(p)+'sync',{ifAvailable:true},async lock=>{
    if(!lock)return;
    const pending=(await reports(p)).reverse().filter(r=>r.status!=='Received by shore' && (r.status!=='Needs attention' || r.body.id===retryId));
    if(!pending.length)return;
    const identity=await fetch('/api/v1/session',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(identity.status===401){forget();location.assign('/login');return;}
    if(!identity.ok)return;
    const account:Session=await identity.json();
    if(account.username!==p.username || !account.shipboard || account.canManageVoyage!==p.captain){
      sessionStorage.removeItem(tabKey);location.reload();return;
    }
    for(const entry of pending){
      const stop=await navigator.locks.request(prefix(p)+entry.body.id,async()=>{
        const r=await read(p,entry.body.id);if(!r || r.status==='Received by shore')return false;
        const query=new URLSearchParams({outboxOwner:p.username});
        const check=r.kind==='Check-in';
        if(check)query.set('voyageId',r.voyage!);else query.set('outboxVessel',p.vessel);
        const url=(check?'/api/v1/maritime/vessels/'+p.vessel+'/checkins':'/api/v1/hazards')+'?'+query;
        await write(p,{...r,status:'Sending',message:undefined});
        let res:Response;
        try{res=await sessionPost(url,account,r.body,AbortSignal.timeout(12000));}
        catch{await write(p,{...r,status:'Saved on device',message:'Delivery unconfirmed. Will retry.'});return true;}
        if(res.status===204){
          await write(p,{...r,status:'Received by shore',message:undefined});
          window.dispatchEvent(new Event('observation-received'));return false;
        }
        if(res.status===401 || res.status===403 || res.status>=500 || res.status===429 || res.status===408 || res.redirected){
          await write(p,{...r,status:'Saved on device',message:'Waiting for the original sign-in or shore connection.'});
          return true;
        }
        await write(p,{...r,status:'Needs attention',message:'Shore rejected this report (HTTP '+res.status+'). Review the observation time and vessel details.'});return false;
      });
      if(stop)break;
    }
  });
}
