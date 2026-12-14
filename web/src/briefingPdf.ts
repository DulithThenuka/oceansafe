import {day,summarize,trend,type Assessment} from './intelligence';
import {when} from './copilotFacts';

// Encode locally rendered A4 pages. The browser supplies glyphs for multilingual names.
export function documentBlob(pages:Uint8Array[]){
 const parts:BlobPart[]=[],offsets:number[]=[0],encoder=new TextEncoder();
 let size=0;
 function put(value:string|Uint8Array){
  const data=typeof value==='string'?encoder.encode(value):value;
  parts.push(data as BlobPart);size+=data.length;
 }
 function object(n:number,body:string){offsets[n]=size;put(n+' 0 obj\n'+body+'\nendobj\n')}
 put('%PDF-1.4\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 pages.forEach((bytes,i)=>{
  const n=3+i*3;
  object(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im '+(n+2)+' 0 R >> >> /Contents '+(n+1)+' 0 R >>');
  const stream='q 595 0 0 842 0 0 cm /Im Do Q';
  object(n+1,'<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  offsets[n+2]=size;
  put((n+2)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');
  put(bytes);put('\nendstream\nendobj\n');
 });
 const start=size;
 put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(const offset of offsets.slice(1))put(String(offset).padStart(10,'0')+' 00000 n \n');
 put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}

export async function report(rows:Assessment[],handover:boolean,user:string){
 await document.fonts.ready;
 const pages:Uint8Array[]=[],canvas=document.createElement('canvas');
 canvas.width=1190;canvas.height=1684;
 const c=canvas.getContext('2d')!;c.scale(2,2);
 const stamp=rows[0].v.sampled,title=handover?'Captain handover':'Fleet intelligence';
 const ink='#102e26',muted='#466357',accent='#d5ff70';
 let y=0,section='';
 function text(s:string,x:number,top:number,size=11,bold=false,color=ink,width=515){
  c.font=(bold?'650 ':'420 ')+size+'px "DM Sans Variable", sans-serif';
  c.fillStyle=color;c.fillText(s,x,top,width);
 }
 function rect(x:number,t:number,w:number,h:number,color:string){c.fillStyle=color;c.fillRect(x,t,w,h)}
 function finish(){
  rect(40,787,515,1,'#cedbd5');
  text('OceanSafe   /   '+user+'   /   Review before acting',40,807,9,false,muted,420);
  text('P. '+(pages.length+1),520,807,9,true);
  pages.push(Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.94).split(',')[1]),ch=>ch.charCodeAt(0)));
 }
 function start(){
  rect(0,0,595,842,'white');rect(0,0,595,105,ink);
  text('OCEANSAFE     /     '+day(stamp).toUpperCase(),40,31,10,true,accent);
  text(title,40,75,27,true,'white');
  text(when(stamp),410,74,10,false,'white',145);y=135;
  if(section){text(section+'   /   continued',40,y,13,true);y+=32}
 }
 function room(h:number){if(y+h>778){finish();start()}}
 function lines(s:string,x=40,w=515,size=11){
  c.font='420 '+size+'px "DM Sans Variable", sans-serif';
  let line='';
  for(const word of s.split(/\s+/)){
   if(c.measureText(line+word).width>w&&line){room(18);text(line,x,y,size,false,muted,w);y+=16;line=''}
   for(const ch of word){
    if(c.measureText(line+ch).width>w){room(18);text(line,x,y,size,false,muted,w);y+=16;line=''}
    line+=ch;
   }
   line+=' ';
  }
  room(18);text(line,x,y,size,false,muted,w);y+=20;
 }
 function block(label:string,message:string){
  room(47);text(label,40,y,11,true);y+=16;lines(message);y+=4;
 }
 start();
 if(!handover){
  const s=summarize(rows);
  ['Vessels','For review','Supply alerts','Forecasts loaded'].forEach((label,i)=>{
   const x=40+i*130;
   rect(x,y-10,124,62,'#edf5f0');text(label,x+10,y+8,9,true,muted);text(String([rows.length,s.review,s.supply,s.covered][i]),x+10,y+39,22,true);
  });
  y+=83;block('Maintenance · rolling seven days',s.recent+' reports compared with '+s.prior+' in the previous seven days. '+s.verified+' repairs verified in the latest period.');
  block('How to read this report','Active cases appear first. Scores sum the displayed review points, capped at 100. Missing data earns no points. Scores do not certify safety. '+s.gaps+' vessels have data gaps.');
  section='Fleet review';text(section,40,y,16,true);y+=27;
  for(const r of rows){
   room(60);rect(40,y-13,515,1,'#d8e6de');
   text(r.v.name+' · '+r.v.reg,40,y+4,12,true,ink,310);
   text(r.status+'  /  '+r.score,380,y+4,11,true,r.score>=25?'#a3421c':ink,175);y+=22;
   lines(r.reasons.map(a=>a.name).join(' · ')||r.gaps.join(' · ')||'No recorded flags');y+=8;
  }
  finish();section='';start();
 }
 for(const r of rows){
  if(section){finish();section='';start()}
  section=r.v.name+' · '+r.v.reg;
  rect(40,y-10,515,47,'#e2f0e9');text(section,51,y+10,15,true,ink,365);
  text(r.status,51,y+26,9,true,muted);text(r.score+' / 100',464,y+17,15,true,ink,85);y+=59;
  if(handover)lines('Review points are capped at 100. Missing data earns no points. Verify all records before transfer.');
  for(const [label,detail] of r.notes)block(label,detail);
  if(r.v.trip)block('Inventory evidence',r.v.counted_at?'Food count at '+when(r.v.counted_at)+'. Projected ETA balance: '+(r.v.arrival_balance??'unknown')+' portions.':'No food count recorded.');
  if(r.gaps.length)block('Missing information',r.gaps.join(' · '));
  if(!r.reasons.length)block('Review queue','No recorded flags.');
  for(const item of r.reasons)block('+'+item.points+'   '+item.name,item.detail);
  for(const j of r.jobs.slice(1))block(j.title,j.text);
  if(handover){
   room(95);y+=12;block('Watch transfer','Outgoing _____________________    Incoming _____________________    Time __________');
   lines('Notes ____________________________________________________________________');
  }
  y+=12;
 }
 finish();
 const url=URL.createObjectURL(documentBlob(pages)),a=document.createElement('a');
 a.href=url;a.download='OceanSafe-'+(handover?'Handover':'Executive')+'-'+day(stamp).replaceAll(' ','-')+'.pdf';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
