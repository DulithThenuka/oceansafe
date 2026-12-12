import * as T from 'three';
export const sections=['Engines','Crew','Food storage','Medical supplies','Navigation','Maintenance'];
type P=[number,number,number];
const white=0xf1f5ed, trim=0x123139, sea=0x126467, steel=0x739095, glass=0x123644, orange=0xff782b, mint=0xafdc56;
export function createShip(kind:string){
 const fishing=kind==='FISHING_BOAT',patrol=kind==='PATROL';
 const paint=fishing?0x22649c:patrol?0x627883:sea;
 const ship=new T.Group();
 const parts=sections.map((_,id)=>{const g=new T.Group();g.userData.id=id;ship.add(g);return g});
 const [engine,crew,food,med,nav,work]=parts;
 const boxGeo=new T.BoxGeometry(), round=new T.CylinderGeometry(1,1,1,16),sphere=new T.SphereGeometry(1,16,12);
 const mats=new Map<number,T.MeshStandardMaterial>();
 function mesh(g:T.Group,geo:T.BufferGeometry,c:number,x:number,y:number,z:number){
  if(!mats.has(c))mats.set(c,new T.MeshStandardMaterial({color:c,roughness:.62,metalness:.11,side:T.DoubleSide}));
  const m=new T.Mesh(geo,mats.get(c));m.position.set(x,y,z);g.add(m);return m
 }
 function box(g:T.Group,c:number,x:number,y:number,z:number,w:number,h:number,d:number){
  const m=mesh(g,boxGeo,c,x,y,z);m.scale.set(w,h,d);return m
 }
 function cyl(g:T.Group,c:number,x:number,y:number,z:number,r:number,h:number){
  const m=mesh(g,round,c,x,y,z);m.scale.set(r,h,r);return m
 }
 function rod(g:T.Group,c:number,a:P,b:P,r=.018){
  const v=new T.Vector3(...b).sub(new T.Vector3(...a));
  const m=cyl(g,c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,v.length());
  m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
 }
 // Transverse sections from the squared stern to the flared bow.
 const half=[[-5.85,1.06],[-5.55,1.39],[-4.6,1.53],[-2,1.6],[1.65,1.6],[3.24,1.48],[4.25,1.24],[5.22,.78],[5.85,.29],[6.13,0]];
 if(patrol){
  for(const pt of half){pt[1]*=.94;if(pt[0]>3)pt[0]+=(pt[0]-3)*.36}
 }
 if(fishing)for(const pt of half)pt[1]*=1.06;
 const outline=[...half,...half.slice(0,-1).reverse().map(([x,z])=>[x,-z])];
 function ring(y:number,w:number,l:number):P[]{return outline.map(([x,z])=>[x*l,y+Math.max(0,x-3.3)*.135,z*w])}
 const hull=new T.Group();ship.add(hull);
 const deck=ring(0,1,1);
 function skin(a:P[],b:P[],c:number){
  const vertices:number[]=[];
  a.forEach((p,i)=>{const j=(i+1)%a.length;vertices.push(...p,...a[j],...b[j],...b[j],...b[i],...p)});
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();mesh(hull,geo,c,0,0,0)
 }
 const flat=(y:number)=>outline.map(()=>[0,y,0] as P);
 skin(flat(0),deck,0x6e8d86);
 skin(deck,ring(-.12,1,1),white);
 skin(ring(-.12,1,1),ring(-.87,.96,.97),paint);
 skin(ring(-.87,.96,.97),ring(-.98,.94,.96),0x85cbb0);
 skin(ring(-.98,.94,.96),ring(-1.18,.88,.94),trim);
 skin(ring(-1.18,.88,.94),ring(-1.66,.56,.85),0xb9452e);
 skin(ring(-1.66,.56,.85),flat(-1.66),0x722e21);
 for(let i=0;i<deck.length;i++){
  const a=deck[i],b=deck[(i+1)%deck.length];
  for(const h of [.17,.35])rod(ship,white,[a[0],a[1]+h,a[2]],[b[0],b[1]+h,b[2]]);
  const count=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/.55);
  for(let j=0;j<count;j++){
   const v=new T.Vector3(...a).lerp(new T.Vector3(...b),j/count);
   cyl(ship,white,v.x,v.y+.17,v.z,.018,.35)
  }
 }
 for(const s of [-1,1]){
  for(let i=0;i<8;i++)cyl(ship,trim,-2.3+i*.57,-.38,s*1.574,.092,.06).rotation.x=Math.PI/2;
  for(const x of [-4.55,-3.7,2.7])box(ship,trim,x,-.44,s*(x===2.7?1.5:1.54),.17,.66,.12);
  cyl(ship,trim,4.46,.29,.45*s,.17,.24);
  rod(ship,steel,[4.5,.35,s*.45],[5.57,.39,.2*s],.04);
  // Twin propulsion units with filters, manifolds and pipework.
  const z=s*.61;
  box(engine,trim,-3.48,.13,z,1.78,.24,.85);
  box(engine,0x338784,-3.43,.51,z,1.41,.59,.74);
  for(let i=0;i<5;i++){
   box(engine,steel,-3.98+i*.27,.85,z,.2,.19,.59);
   cyl(engine,trim,-3.98+i*.27,.96,z,.06,.05);
  }
  rod(engine,orange,[-4.1,.7,z+.36*s],[-2.69,.7,z+.36*s],.054);
  cyl(engine,white,-2.71,.66,z,.16,.63);
  rod(engine,steel,[-4.35,.48,z],[-4.08,.48,z],.23);
 }
 // Stores and medical lockers.
 for(const g of [food,med]){
  const z=g===food?-.72:.72,c=g===food?0xd4aa51:0xd4e4dd;
  box(g,trim,-1.57,.085,z,1.72,.15,1.12);
  box(g,c,-1.57,.54,z,1.64,.82,1.03);
  for(let i=0;i<9;i++)box(g,c,-2.32+i*.186,.54,z,.047,.89,1.1);
  box(g,c,-1.57,1,z,1.73,.09,1.12);
  for(const x of [-2.17,-.98])box(g,trim,x,1.05,z,.06,.016,1.08);
 }
 box(med,0xcb3d39,-1.57,1.064,.72,.58,.025,.19);
 box(med,0xcb3d39,-1.57,1.064,.72,.19,.025,.58);
 // Two accommodation levels and launch boats.
 box(crew,white,1.54,.46,0,3.55,.91,2.32);
 box(crew,trim,1.48,.96,0,3.71,.1,2.56);
 box(crew,white,1.68,1.37,0,2.95,.75,2.12);
 box(crew,white,1.54,1.78,0,3.37,.11,2.54);
 for(const s of [-1,1]){
  for(let i=0;i<7;i++){
   box(crew,glass,.17+i*.45,.55,s*1.165,.26,.3,.025);
   box(crew,glass,.46+i*.41,1.43,s*1.064,.25,.29,.033)
  }
  const boat=mesh(crew,sphere,orange,.67,1.22,s*1.31);boat.scale.set(.73,.205,.24);
  box(crew,white,.65,1.37,s*1.31,.57,.1,.27);
  for(const x of [.28,1.06])box(crew,steel,x,1.23,s*1.31,.045,.37,.46);
 }
 box(crew,sea,.1,2.03,0,.68,1.35,.91);
 box(crew,trim,.1,2.64,0,.74,.28,.97);
 for(const z of [-.23,.23])cyl(crew,trim,.1,2.87,z,.14,.32);
 // Wheelhouse, radar mast, aerials and radomes.
 box(nav,sea,2.06,2.04,0,1.92,.38,2.21);
 box(nav,glass,2.12,2.46,0,1.92,.52,2.32);
 for(const s of [-1,1]){
  for(let i=0;i<5;i++)box(nav,white,1.17+.47*i,2.46,s*1.16,.055,.54,.05);
  if(s===1)for(let i=0;i<6;i++)box(nav,white,3.08,2.46,-1.13+.45*i,.05,.54,.05);
  cyl(nav,steel,1.6,2.94,s*.78,.09,.34);
  mesh(nav,sphere,white,1.6,3.18,s*.78).scale.setScalar(.23);
  rod(nav,white,[2.14,2.76,.44*s],[2.14,3.82,0],.046);
  cyl(nav,steel,2.62,3.12,s*.91,.018,.77)
 }
 box(nav,white,2.12,2.78,0,2.13,.12,2.57);
 cyl(nav,white,2.14,3.56,0,.057,1.75);
 box(nav,trim,2.14,3.7,0,.16,.08,1.45);
 box(nav,white,2.14,4.13,0,.17,.13,1.35);
 cyl(nav,mint,2.14,4.49,0,.071,.14);
 if(fishing){
  // Net gantry with braces, two outriggers, a drum and float line.
  for(const s of [-1,1]){
   rod(work,0xf5b642,[-5.3,.05,s*1.1],[-4.72,3.26,s*1.1],.082);
   rod(work,0xf5b642,[-3.8,0,s*1.1],[-4.72,3.26,s*1.1],.058);
   rod(work,white,[-4.72,3.26,s*1.1],[-3.5,3.8,s*2.3],.055);
   rod(work,trim,[-3.5,3.8,s*2.3],[-2.6,.2,s*1.4],.017);
   for(let i=0;i<8;i++)mesh(work,sphere,i%2?orange:white,-3.86+.32*i,.29,s*1.42).scale.setScalar(.135);
  }
  rod(work,0xf5b642,[-4.72,3.26,-1.1],[-4.72,3.26,1.1],.085);
  rod(work,sea,[-5.1,.56,-.86],[-5.1,.56,.86],.44);
  for(let i=-4;i<=4;i++)rod(work,steel,[-5.1,.56,i*.2],[-5.1,.56,i*.2+.032],.46);
  crew.scale.x=.86;nav.scale.x=.86;
 }else if(patrol){
  // Low wheelhouse and a covered rescue tender.
  crew.scale.y=.8;nav.scale.y=.8;
  for(const s of [-1,1]){
   box(ship,orange,1.85,-.48,s*1.49,.37,.77,.045).rotation.z=-.48;
   rod(nav,steel,[1.4,2.74,s*.9],[.88,4.68,s*1.1],.024);
  }
  box(work,steel,-5.08,.26,0,1.1,.45,2);
  mesh(work,sphere,trim,-5.06,.61,0).scale.set(.51,.35,1.18);
  mesh(work,sphere,orange,-5.06,.77,0).scale.set(.45,.25,1.06);
  box(nav,trim,2.2,2.94,0,.28,.09,1.76);
  for(const s of [-1,1])box(nav,0x357bce,2.2,3.04,s*.56,.25,.13,.59);
 }else{
 // Aft service crane, cable drum and hook.
 cyl(work,trim,-5.14,.21,0,.43,.41);
 cyl(work,orange,-5.14,.72,0,.34,.76);
 rod(work,orange,[-5.14,1,0],[-5.64,2.23,0],.17);
 rod(work,orange,[-5.64,2.23,0],[-3.9,2.54,0],.14);
 rod(work,steel,[-5.12,1.32,0],[-4.73,2.34,0],.065);
 rod(work,trim,[-3.91,2.54,0],[-3.91,1.61,0],.019);
 box(work,orange,-3.91,1.59,0,.12,.18,.11);
 }
 // Below-deck cutaway, with independent bulkheads and machinery.
 const interior=new T.Group();ship.add(interior);interior.visible=false;
 const bays=[-4.78,-2.42,-.58,1.28,3.32];
 for(const x of bays)box(interior,steel,x,-.62,0,.075,1.18,2.35);
 box(interior,0x365659,-.75,-1.22,0,8.22,.09,2.26);
 for(const s of [-1,1]){
  rod(interior,0xba8944,[-4.56,-.74,s*.57],[-2.66,-.74,s*.57],.32);
  for(let j=0;j<3;j++)box(interior,0xf1c67d,-2.06+j*.53,-.87,s*.65,.45,.52,.67);
  box(interior,0xa8e3db,.35,-.85,s*.58,1.4,.53,.79);
  for(const x of [1.85,2.73]){box(interior,white,x,-.72,s*.6,.63,.14,.94);box(interior,0x59a7c9,x,-.61,s*.6,.56,.09,.82)}
 }
 const shifts:P[]=[[-.55,1.7,1.35],[.4,1.45,.95],[-.7,1.9,-1.8],[.08,1.45,2.12],[1.22,2.76,-.42],[-1.34,1.2,-.3]];
 const anchors:P[]=[[-3.55,1,.77],[2,.76,1.3],[-1.62,1.16,-.8],[-1.5,1.11,.87],[2.12,4.62,0],[-5.54,2.37,0]];
 if(patrol){anchors[5]=[-5.1,.94,0];anchors[4][1]=3.88}
 if(fishing)anchors[5]=[-4.72,3.28,0];
 hull.children.forEach(obj=>{if(obj instanceof T.Mesh)obj.material=obj.material.clone()});
 return {ship,parts,shifts,anchors,hull,interior};
}
