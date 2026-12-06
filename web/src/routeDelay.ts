type Point={latitude:number;longitude:number};
const radians=Math.PI/180;
const earthRadiusNm=6371008.8/1852;

function length(points:Point[]){
  let total=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    const lat=Math.sin((b.latitude-a.latitude)*radians/2);
    const lon=Math.sin((b.longitude-a.longitude)*radians/2);
    const h=lat*lat+Math.cos(a.latitude*radians)*Math.cos(b.latitude*radians)*lon*lon;
    total+=2*earthRadiusNm*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
  }
  return total;
}
function same(a:Point,b:Point){
  return a.latitude===b.latitude && (a.longitude-b.longitude)%360===0;
}
export function compareRoutes(original:Point[],draft:Point[],reached:number,knots:number){
  const start=Math.max(0,reached-1);
  const before=original.slice(start),after=draft.slice(start);
  if(before.length<2 || after.length<2 || !Number.isFinite(knots) || knots<=0 ||
      !same(before[0],after[0]) || !same(before[before.length-1],after[after.length-1]) ||
      original.slice(0,reached).some((p,i)=>!draft[i] || !same(p,draft[i])))return null;
  const current=length(before),proposed=length(after);
  return {current,proposed,minutes:Math.round((proposed-current)/knots*60)};
}
