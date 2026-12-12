import * as L from 'leaflet';
import {wrap,type Conditions} from './weatherData';

// Ocean-only layer. Generalized land is painted above the canvas by OverviewCoast.
export function field(map:L.Map,lat:number,lon:number,data:Conditions[],wind:boolean,flow:boolean,waves:boolean){
 const pane=map.getPane('weather')!;
 const canvas=L.DomUtil.create('canvas','',pane),ctx=canvas.getContext('2d')!;
 const image=document.createElement('canvas'),paint=image.getContext('2d')!;
 const palette=[[20,72,136],[10,169,184],[59,197,145],[252,203,86],[246,102,75],[170,70,152]];
 const vectors=data.map(d=>{
  const angle=wind?d.from:d.to,speed=wind?d.wind:d.flow;
  if(angle==null||speed==null)return;
  const a=(angle+(wind?180:0))*Math.PI/180;
  return [Math.sin(a)*speed,-Math.cos(a)*speed];
 });
 function cell(x:number,y:number){
  const pos=map.containerPointToLatLng([x,y]);
  const a=3+wrap(pos.lng-lon)/2,b=2+(lat-pos.lat)/2;
  if(a<0||a>6||b<0||b>4)return;
  const i=Math.min(5,Math.floor(a)),j=Math.min(3,Math.floor(b)),u=a-i,v=b-j,k=i+7*j;
  return {indexes:[k,k+1,k+7,k+8],weights:[(1-u)*(1-v),u*(1-v),(1-u)*v,u*v]};
 }
 let dots:{x:number;y:number;dx:number;dy:number;phase:number}[]=[];
 let timer=0,t=0;
 function render(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if(waves)ctx.drawImage(image,0,0,canvas.width,canvas.height);
  ctx.strokeStyle=wind?'#edffff':'#87faff';ctx.lineWidth=wind?1.35:1.9;ctx.lineCap='round';
  for(const d of dots){
   const p=(d.phase+t)%1,x=d.x+d.dx*(p-.5),y=d.y+d.dy*(p-.5);
   const a=Math.atan2(d.dy,d.dx),r=flow?15:Math.min(19,Math.hypot(d.dx,d.dy)*.34);
   ctx.globalAlpha=flow?.95:.8*Math.sin(Math.PI*p);
   ctx.beginPath();ctx.moveTo(x-r*Math.cos(a),y-r*Math.sin(a));ctx.lineTo(x,y);
   if(flow||!timer){for(const side of [-.6,.6]){ctx.moveTo(x,y);ctx.lineTo(x-5*Math.cos(a+side),y-5*Math.sin(a+side))}}
   ctx.stroke();
  }
  ctx.globalAlpha=1;
 }
 function redraw(){
  L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));
  const {x:w,y:h}=map.getSize();canvas.width=w;canvas.height=h;
  image.width=Math.ceil(w/5);image.height=Math.ceil(h/5);
  if(waves)for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
   const c=cell(x*5,y*5);if(!c)continue;
   const n=c.indexes.reduce((sum,i,j)=>sum+(data[i].wave??NaN)*c.weights[j],0);
   if(!Number.isFinite(n))continue;
   const z=Math.min(n,5),k=Math.min(4,Math.floor(z));
   const rgb=palette[k].map((v,i)=>Math.round(v+(palette[k+1][i]-v)*(z-k)));
   paint.fillStyle='rgba('+rgb.join(',')+',.75)';paint.fillRect(x,y,1,1);
  }
  dots=[];
  const step=wind?17:46;
  if(flow||wind)for(let y=6;y<h;y+=step)for(let x=6;x<w;x+=step){
   const c=cell(x,y);if(!c)continue;
   const [dx,dy]=[0,1].map(k=>c.indexes.reduce((s,i,j)=>s+(vectors[i]?.[k]??NaN)*c.weights[j],0));
   const mag=Math.hypot(dx,dy);if(!Number.isFinite(mag)||mag<.01)continue;
   const f=Math.min(75,mag*(wind?1.6:12)+12)/mag;
   dots.push({x,y,dx:dx*f,dy:dy*f,phase:Math.abs(Math.sin(x*72+y*41)*13)%1});
  }
  render();
 }
 if((wind||flow)&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&!document.documentElement.classList.contains('osLite')){
  timer=window.setInterval(()=>{if(!document.hidden&&dots.length){t+=.035;render()}},65);
 }
 map.on('moveend resize',redraw);redraw();
 return ()=>{clearInterval(timer);map.off('moveend resize',redraw);canvas.remove()};
}
