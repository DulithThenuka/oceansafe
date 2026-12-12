import type {LatLngTuple} from 'leaflet';
const rad=Math.PI/180;
export function course(a:LatLngTuple,b:LatLngTuple){
 const dl=(b[1]-a[1])*rad,p=a[0]*rad,q=b[0]*rad;
 const x=Math.sin(dl)*Math.cos(q),y=Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(dl);
 return Math.hypot(x,y)<1e-10?null:(Math.atan2(x,y)/rad+360)%360;
}
export function between(a:LatLngTuple,b:LatLngTuple,f:number):LatLngTuple{
 return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
}
export function align(plan:LatLngTuple[],anchor?:LatLngTuple){
 if(!anchor||!plan.length)return plan;
 const shift=360*Math.round((anchor[1]-plan[0][1])/360);
 return plan.map(([lat,lon]):LatLngTuple=>[lat,lon+shift]);
}
