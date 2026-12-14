import {documentBlob} from './briefingPdf';
import {type Journey,type Entry,utc,fmt} from './replayData';

export async function investigation(j:Journey,focus:Entry|undefined){
 await document.fonts.ready;
 const canvas=document.createElement('canvas');canvas.width=1190;canvas.height=1684;
 const ctx=canvas.getContext('2d')!;ctx.scale(2,2);
 const pages:Uint8Array[]=[],ink='#102e27',gray='#415b52';
 let y=0;
 function text(s:string,x:number,t:number,size=11,color=ink,width=510,bold=false){
  ctx.font=(bold?'bold ':'')+size+'px sans-serif';ctx.fillStyle=color;ctx.fillText(s,x,t,width);
 }
 function page(){
  ctx.fillStyle='white';ctx.fillRect(0,0,595,842);
  ctx.fillStyle=ink;ctx.fillRect(0,0,595,107);
  text('OCEANSAFE    /    BLACK BOX                                   VOYAGE INVESTIGATION',36,31,10,'#d2ff77',515,true);
  text(j.trip.name+'   /   '+j.trip.reg,36,64,20,'white',520,true);
  text(j.trip.origin+' → '+j.trip.destination,36,89,11,'white');y=134;
 }
 function finish(){
  text('Voyage ID  '+j.trip.id,36,810,9,gray);text('Page '+(pages.length+1),508,810,9);
  pages.push(Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.93).split(',')[1]),c=>c.charCodeAt(0)));
 }
 page();
 text(utc(j.start)+'   —   '+utc(j.end),36,y,12,ink,520,true);y+=22;
 text(j.fixes.length+' position reports  /  '+(j.versions.length-1)+' accepted route changes  /  '+j.entries.length+' events',36,y);y+=21;
 text('Only reported positions are listed. Distances are estimated to the active waypoint path.',36,y,10,gray);y+=16;
 text('Hazard coordinates describe the hazard. Gaps in reports do not establish a vessel’s path.',36,y,10,gray);y+=23;
 if(focus){text('Selected event    '+utc(focus.t)+'    '+focus.title,36,y,11,ink,515,true);y+=24}
 for(const e of j.entries){
  if(y+75>787){finish();page()}
  ctx.fillStyle=focus===e?'#e3f8c5':'#f0f5f2';ctx.fillRect(32,y-11,531,68);
  text(utc(e.t),40,y+4,10,ink,147,true);text(e.title,194,y+4,11,ink,352,true);
  text(e.note,40,y+24,10,gray,510);
  text((e.kind==='fix'&&e.p?fmt(e.p)+'   /   ':'')+'Record '+e.id,40,y+43,9,gray,510);
  y+=75;
 }
 finish();
 const a=document.createElement('a');a.href=URL.createObjectURL(documentBlob(pages));a.download='OceanSafe-Replay-'+j.trip.id+'.pdf';
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
