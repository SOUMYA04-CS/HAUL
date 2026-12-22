import {fleet,makeCar,roadWheel} from './fleet.js'
import {body,truckBody,intersects,scenery} from './contact.js'
import {market} from './market.js'
import {garage,yieldPoint,onApron} from './garage.js'
import {T,group,mesh,box,cyl,line,tor,bake,mat,decal,pi,both,V} from './parts.js'
import {mergeGeometries} from './buffer.js'
import {streets,board,surface} from './land.js'
import {bridge,total,highwayStart,flyoverCenter,locate,pathAt,signals,signalPhase,places} from './course.js'
const {sin,cos,abs,min,max,hypot,floor}=Math
const palette=new Map(),ink=0x222d35,concrete=0xb1afa5,white=0xf2eee2,glass=0x304557,red=0xcb4831,blue=0x2077ae,yellow=0xffbd30,cream=0xffebc5
function paint(c){if(!palette.has(c))palette.set(c,mat(c,.81,.03));return palette.get(c)}
const b=(p,c,...args)=>box(p,paint(c),...args)
const tube=(p,c,...args)=>cyl(p,paint(c),...args)
const rod=(p,c,...args)=>line(p,paint(c),...args)
const solid=mat(0xffffff,.82,0,{vertexColors:true})
function batch(g){
 bake(g)
 let many=[]
 for(let o of [...g.children]){
  if(o.material.map||o.userData.dynamic)continue
  let a=o.geometry,c=o.material.color,colors=new Float32Array(a.attributes.position.count*3)
  for(let i=0;i<colors.length;i+=3)c.toArray(colors,i)
  a.setAttribute('color',new T.BufferAttribute(colors,3))
  many.push(a);g.remove(o)
 }
 if(many.length){let o=mesh(g,mergeGeometries(many),solid);o.castShadow=o.receiveShadow=true}
 return g
}
let seed=1491
const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const pick=a=>a[floor(rnd()*a.length)]
const ball=new T.DodecahedronGeometry(1,0)
const coneGeo=new T.ConeGeometry(1,1,6)
function crown(g,c,x,y,z,w,h){
 let o=mesh(g,ball,paint(c),x,y,z);o.scale.set(w,h,w);o.rotation.y=rnd()*6
}
function tree(g,x,z,h=6){
 tube(g,0x69503b,x,h*.35,z,.14,h*.7,'y',6,.23)
 for(let i=0;i<3;i++){
  let a=i*2.1+.5
  crown(g,[0x486b38,0x78943d,0x3f672f][i],x+cos(a)*h*.18,h*(.7+i*.09),z+sin(a)*h*.18,h*.31,h*(i===2?.35:.29))
 }
}
function palmTree(g,x,z,h=9.5){
 tube(g,0x6b5842,x,h*.48,z,.13,h*.96,'y',6,.21)
 for(let i=0;i<5;i++){
  const a=i*pi*2/5+rnd()*.3
  const f=b(g,i%2?0x4f7d32:0x3f6b28,x+cos(a)*1.4,h*.94,z+sin(a)*1.4,2.8,.12,.68)
  f.rotation.y=-a;f.rotation.z=-.38
 }
}
const names=['MITHAI','BENGAL TYRES','SITABHOG','STATION TEA','BARDHAMAN STORES','MOBILE POINT','BASU TEXTILES','ROY PHARMA','BOOK HOUSE','CITY CYCLES','HOTEL BENGAL','DELHI DHABA','SWEETS & SNACKS','GT MOTORS','MITRA ELECTRIC','MARKET ROAD','TINKONIA BAZAR','RANIGANJ HARDWARE','BANK OF BENGAL','CITY CLINIC']
function building(g,side,d,i){
 let p=group(g,side*16.5,0,-d);p.rotation.y=-side*pi/2
 let levels=1+floor(rnd()*4),w=12.9,h=4+levels*3.2
 let color=pick([0xe3c99a,0xf4ddaa,0x9ec4bd,0xe3a08b,0xd9d8cb,0xb9cfdf,0xe8c287,0xc49676])
 b(p,color,0,h/2,0,w,h,8)
 b(p,white,0,h,0,w+.34,.28,8.46)
 b(p,color,0,h+.45,3.95,w,.9,.2)
 b(p,0x404649,-3.1,h+.85,.6,2,1.7,2)
 tube(p,ink,2,h+1.1,1,.88,2.2,'y',8)
 let shop=pick([0x9e3525,0x117576,0x164d87,0xcd4c25,0x165b49])
 b(p,ink,0,1.45,4.02,w-.4,2.9,.08)
 for(let j=-2;j<=2;j++){
  let x=2.46*j
  b(p,j%2?0x57717a:0x475661,x,1.42,4.09,2.21,2.62,.09)
  b(p,concrete,x-1.23,1.39,4.15,.17,2.8,.24)
  if(j%2)b(p,0x829398,x,1.4,4.15,2.2,1.8,.03)
  else b(p,0xa9c6c8,x,.74,4.15,2.15,.94,.015)
 }
 b(p,shop,0,3.47,4.2,w-.13,1.1,.35)
 board(p,names[i%names.length],0,3.47,4.39,9.45,1.07,0,'#'+shop.toString(16))
 b(p,shop,0,2.81,4.68,w-.3,.12,1.5).rotation.x=.22
 for(let j=0;j<levels;j++){
  let y=5.57+3.2*j
  for(let x of [-4.7,-1.6,1.6,4.7]){
   b(p,white,x,y,4.03,1.97,2.12,.14)
   b(p,glass,x,y,4.12,1.77,1.89,.065)
   b(p,white,x,y+.99,4.31,2.19,.12,.65)
  }
  if(j%2===0){
   b(p,white,0,y-1.02,4.51,7.32,.19,1.12)
   b(p,ink,0,y-.55,5,7.2,.9,.05)
  }
 }
}
function busShelter(g,side,d){
 const p=group(g,side*11.1,0,-d);p.rotation.y=-side*pi/2
 b(p,0x1f4f6b,0,2.6,0,5.2,.18,2.2)
 b(p,0x33444f,0,1.3,-0.95,4.9,2.4,.12)
 b(p,0x8ea4ab,0,1.4,-0.86,3.8,1.3,.06)
 b(p,0xd99b26,0,.55,-0.55,3.4,.12,.55)
 for(const x of [-2.35,2.35])tube(p,ink,x,1.3,-.85,.08,2.6,'y',6)
 board(p,'BURDWAN BUS STOP',0,2.95,0.6,3.8,.52,0,'#174a58')
}
function gateway(g){
 let p=group(g,0,0,-places.gate),stone=0xe9ca8e,creamC=0xfff5de,detail=0xbd854a
 // Broad central arch and two side arches scaled for heavy vehicles.
 for(let side of both){
  for(let u of [10.2,15.6]){
   let x=side*u,H=u<12?16:10
   b(p,stone,x,H/2,0,2,H,3.1)
   for(let j of [0,1,5,H-1,H])b(p,creamC,x,j+.25,0,2.43,.46,3.54)
   for(let k of both)for(let z of [-1.54,1.54])tube(p,creamC,x+k*.68,H/2,z,.235,H-1,'y',8)
   tube(p,detail,x,H+.85,0,.96,1.02,'y',8)
   tube(p,creamC,x,H+1.88,0,.07,1.14,'y',8,1.04)
   tube(p,detail,x,H+2.75,0,.105,.77)
  }
  b(p,stone,side*12.9,8.5,0,4,2.2,2.9)
  b(p,creamC,side*12.9,9.57,0,4.4,.42,3.17)
 }
 for(let [x,r,y] of [[0,9.34,6],[-12.9,1.88,5.9],[12.9,1.88,5.9]]){
  for(let i=0;i<24;i++){
   let a=(i+.5)*pi/24
   b(p,i%2?creamC:stone,x+r*cos(a),y+sin(a)*r,0,r*.14,r>2?1.52:.62,3.07).rotation.z=a-pi/2
  }
 }
 b(p,stone,0,16.24,0,20.5,1.3,3)
 for(let k of both)b(p,creamC,0,16.24+k*.66,0,21,.23,3.42)
 board(p,'BIJOY TORAN    •    BARDHAMAN',0,16.23,1.53,13,1,0,'#9e5c31')
 for(let i=-2;i<=2;i++){
  let h=i===0?2.66:1.2
  tube(p,creamC,i*3.1,17+h/2,0,.28,h,'y',8,.55)
  crown(p,creamC,i*3.1,17+h,0,.41,.47)
 }
}
function station(g){
 let p=group(g,41,0,-328)
 b(p,0xd69d6a,19,4,0,66,8,14)
 for(let i=-1;i<=5;i++){
  let x=i*9.6
  b(p,0xa8432e,x,4,7,8.8,7.8,.22)
  for(let j of [-1,1]){
   b(p,cream,x+2*j,3,7.2,3.6,6,.34)
   b(p,glass,x+2*j,2.88,7.43,2.98,5.45,.22)
  }
 }
 b(p,cream,19,8.2,0,67,.45,15)
 b(p,0x9d4937,0,7,0,12,14,15)
 b(p,cream,0,14.2,0,12.8,.5,16)
 tube(p,0xa94737,0,16.3,0,2.54,4,'y',8,7.9)
 tube(p,white,0,19.2,0,.11,2.15)
 tube(p,white,0,11.83,7.65,1.71,.3,'z',24)
 rod(p,ink,[0,11.83,7.9],[0,13,7.9],.082)
 rod(p,ink,[0,11.83,7.9],[.92,11.56,7.9],.085)
 board(p,'BARDHAMAN JUNCTION',0,8.56,7.78,17,2.3,0,'#ffd444','#191e24')
 b(p,blue,18,5.78,10.5,67,.3,7)
 for(let i=-2;i<10;i++)tube(p,cream,5.3*i,2.88,13.28,.14,5.76,'y',6)
 b(p,concrete,32,.32,-21,92,.64,12)
 b(p,blue,32,5.57,-21,82,.3,11)
 for(let i=0;i<9;i++)b(p,ink,i*9.5-5,3,-21,.29,5.55,.29)
 // Station approach plaza branching east from GT Road (s=290..330).
 b(g,0x8c918e,61,-.074,-306,104,.1,72)
 for(let x of [22,62,82,98]){
  b(g,concrete,x,.12,-292,8,.25,4)
  tree(g,x,-292,5.6)
 }
 board(g,'BARDHAMAN JN',47,2.54,-362,8,1.66,0,'#f5c440','#191e24')
 for(let sign of both)b(g,ink,47+sign*3.52,1.63,-362,.12,2,.12)
}
function tracks(g){
 for(let z of [-485,-494]){
  b(g,0x625d55,70,.05,z,540,.1,4.4)
  for(let s of both)b(g,ink,70,.24,z+s*.81,540,.16,.13)
  for(let x=-90;x<245;x+=3.2)b(g,0x403a31,x,.13,z,.3,.12,3)
 }
}
function flyover(g,x){
 for(let d=390;d<595;d+=22){
  if(abs(d-flyoverCenter)<18)continue
  let y=bridge(d,x)
  b(g,concrete,x,y*.5-.51,-d,4.4,y,2).userData.support=true
  b(g,concrete,x,y-1.29,-d,15.5,.88,2.2).userData.support=true
 }
 for(let s of both)for(let d of [452,528]){
  let xx=x+s*9.6
  b(g,white,xx,19,-d,1.38,23,1.9)
  b(g,blue,xx,30.61,-d,1.52,1.64,2)
  for(let j=1;j<=6;j++)for(let a of both)rod(g,white,[xx,24+j*.95,-d],[xx,9,-d+a*(4+j*4.8)],.081)
  rod(g,white,[xx,26,-d],[x,32,-d],.44)
 }
 for(let d=372;d<608;d+=3){
  let y=bridge(d+1.5,x),ang=Math.atan((bridge(d+3,x)-bridge(d,x))/3)
  const deck=b(g,0x777e84,x,y-.576,-d-1.5,18.41,1.06,3.06);deck.rotation.x=ang;deck.userData.deck=true
  for(let s of both){
   const rail=b(g,d%6?ink:yellow,x+s*8.95,y+.4,-d-1.5,.45,.81,3.06);rail.rotation.x=ang;rail.userData.rail=true
   b(g,concrete,x+s*8.95,y+.86,-d-1.5,.52,.13,3.06).rotation.x=ang
  }
 }
}
// Traditional rural West Bengal cottage / village shop.
function cottage(g,x,z,yaw,color,roofColor,shopTitle,side){
 const p=group(g,x,0,z);p.rotation.y=yaw
 const w=7.2+rnd()*2.2,d=5.2+rnd()*1.6,h=3.2+rnd()*.8
 b(p,color,0,h/2,0,w,h,d)
 // Sloped terracotta or tin roof.
 b(p,roofColor,0,h+.52,0,w+.7,1.05,d+.8)
 b(p,0x4c2e1f,0,h+1.08,0,w+.75,.16,1.1)
 b(p,ink,0,1.05,d/2+.05,1.7,2.1,.1)
 for(const sx of [-2.2,2.2]){
  b(p,0x3f4c52,sx,1.65,d/2+.06,1.1,1.05,.08)
  b(p,white,sx,1.65,d/2+.1,.06,1.08,.04)
 }
 // Front verandah porch with posts.
 b(p,concrete,0,.18,d/2+.85,w,.36,1.8)
 b(p,roofColor,0,2.45,d/2+.9,w+.2,.14,1.95).rotation.x=.14
 for(const sx of [-w*.44,0,w*.44])tube(p,0x5a4434,sx,1.25,d/2+1.6,.09,2.3,'y',6)
 if(shopTitle){
  const bg=side>0?'#b53b1f':'#145b4a'
  board(p,shopTitle,0,2.92,d/2+1.82,4.6,.72,0,bg,'#fff4d1')
 }
}
function villagePond(g,x,z,w,d){
 // Pukur (village pond) with concrete ghat steps.
 b(g,0x8a7d60,x,.02,z,w+3.5,.06,d+3.5)
 b(g,0x2f6c78,x,.05,z,w,.04,d)
 for(let i=0;i<3;i++)b(g,concrete,x,.06+i*.1,z-d/2-.9+i*.55,3.8,.12,.6)
}
function waterTower(g,x,z){
 const p=group(g,x,0,z)
 for(const sx of [-1.8,1.8])for(const sz of [-1.8,1.8])tube(p,concrete,sx,6.5,sz,.28,13,'y',6)
 for(const y of [4,8])b(p,concrete,0,y,0,4,.35,4)
 tube(p,0xd4d2c7,0,15.5,0,3.4,5,'y',14)
 b(p,0x2c6f9c,0,15.6,0,6.9,.65,6.9)
 const cap=mesh(p,coneGeo,paint(0x9ea5aa),0,19.1,0);cap.scale.set(3.8,2.4,3.8)
}
function villageTemple(g,x,z){
 const p=group(g,x,0,z)
 b(p,0xf5dfc2,0,2.2,0,6.8,4.4,6.8)
 b(p,0xc84b2c,0,4.55,0,7.2,.4,7.2)
 b(p,0x2e2a28,0,1.25,3.45,1.6,2.5,.12)
 // Shikhara stepped spire.
 for(let i=0;i<4;i++){
  const s=5.2-i*1.1
  b(p,i%2?0xf5dfc2:0xc84b2c,0,5.2+i*1.25,0,s,1.3,s)
 }
 const spire=mesh(p,coneGeo,paint(0xe0b248),0,11.1,0);spire.scale.set(.7,1.8,.7)
}
function tollPlaza(g,s){
 const p0=pathAt(s),p=group(g,p0.x,0,p0.z);p.rotation.y=p0.yaw
 // Wide NH 19 toll canopy + islands + FASTag booths spanning all 4 lanes.
 b(p,0x82898e,0,-.06,0,32,.12,34)
 b(p,0x1d4d7a,0,7.6,0,30,1.7,10.5)
 b(p,0xffbd30,0,6.75,0,30.2,.28,10.7)
 board(p,'NH 19   •   PALSIT TOLL PLAZA',0,7.65,5.32,19,1.25,0,'#174168','#fff')
 board(p,'NH 19   •   PALSIT TOLL PLAZA',0,7.65,-5.32,19,1.25,pi,'#174168','#fff')
 for(const x of [-10.4,0,10.4]){
  b(p,concrete,x,.22,0,1.15,.44,18)
  b(p,white,x,1.9,0,1.1,3.2,4.4)
  b(p,glass,x,2.35,0,1.16,1.1,2.6)
  b(p,0x1d4d7a,x,3.55,0,1.22,.35,4.8)
  // Vertical canopy support pillars.
  for(const z of [-4.2,4.2])tube(p,white,x,5.2,z,.22,4.8,'y',8)
  // Yellow-black bollards at booth noses.
  for(const z of [-8.4,8.4])tube(p,yellow,x,.55,z,.2,1.1,'y',8)
 }
}
// Create a single working 3-aspect traffic light intersection or village beacon.
function buildSignal(root,sig){
 const p=pathAt(sig.s),y=bridge(-p.z,p.x)
 const g=group(root,p.x,y,p.z);g.rotation.y=p.yaw
 const mats=sig.type==='traffic'
  ?{red:mat(0x2a0c0c,.35,0,{emissive:0xff2211,emissiveIntensity:0}),
    amber:mat(0x2e1f08,.35,0,{emissive:0xffa800,emissiveIntensity:0}),
    green:mat(0x0b2c17,.35,0,{emissive:0x19e368,emissiveIntensity:0})}
  :{amber:mat(0x2e1f08,.35,0,{emissive:0xffa800,emissiveIntensity:0})}
 const sides=sig.type==='traffic'?both:[1,-1]
 for(const s of sides){
  // Cantilever mast-arm extending over the lane.
  tube(g,ink,s*9.4,3.7,0,.15,7.4,'y',8)
  rod(g,ink,[s*9.4,6.9,0],[s*3.4,6.9,0],.12)
  const head=group(g,s*4.2,6.45,0)
  b(head,ink,0,0,0,.62,sig.type==='traffic'?1.55:.72,.44)
  if(sig.type==='traffic'){
   for(const [idx,col] of ['red','amber','green'].entries()){
    const ly=.46-idx*.46
    for(const z of [.23,-.23]){
     const lamp=mesh(head,new T.CircleGeometry(.17,12),mats[col],0,ly,z)
     if(z<0)lamp.rotation.y=pi
     lamp.userData.dynamic=true
    }
   }
  }else{
   for(const z of [.23,-.23]){
    const lamp=mesh(head,new T.CircleGeometry(.19,12),mats.amber,0,0,z)
    if(z<0)lamp.rotation.y=pi
    lamp.userData.dynamic=true
   }
  }
 }
 return {sig,mats,phase:''}
}
function vehicle(bus,color,auto=false){
 let g=group(),w=bus?2.46:auto?1.52:1.84,l=bus?9.8:auto?2.84:4.35
 b(g,color,0,bus?1.74:.73,0,w,bus?2.8:.82,l)
 b(g,glass,0,bus?2.29:1.38,0,w+.01,bus?1.16:.68,bus?l+.04:l*.68)
 b(g,auto?yellow:white,0,bus?3.1:1.77,0,w+.04,.13,bus?l:l*.72)
 for(let s of both){
  for(let k of both){
   b(g,k>0?red:cream,s*w*.37,.82,k*(l/2+.03),w*.19,.22,.08)
   b(g,color,s*w*.49,bus?2.32:1.39,k*l*(bus?.494:.334),.09,bus?1.35:.78,.098)
  }
  b(g,ink,0,.5,s*l*.5,w,.165,.11)
  b(g,yellow,0,.72,s*(l*.5+.046),.46,.13,.04)
  if(bus)for(let i=-4;i<=4;i++)b(g,white,s*w*.5,2.32,i,.04,1.25,.088)
 }
 if(bus){b(g,yellow,0,1.52,0,w+.05,.22,l+.04);board(g,'BURDWAN',0,2.81,-l*.5-.04,2,.36,pi,'#20262b','#ffca41')}
 if(auto)b(g,yellow,0,1.02,0,w+.04,.22,l+.03)
 batch(g)
 if(auto){
  roadWheel(g,paint,batch,0,-l*.42,.278,5,.15)
  for(const side of both)roadWheel(g,paint,batch,side*(w/2-.048),l*.32,.278,5,.16)
 }else{
  for(const side of both)for(const end of both)
   roadWheel(g,paint,batch,side*(w/2-.076),end*l*.32,.48,7,.25)
 }
 return g
}
function driver(i,bus,auto){
 const pace=(i*.618033989+.32)%1
 const speed=(auto?22+7*pace:bus?27+8*pace:31+16*pace)/3.6
 const highway=(auto?33+9*pace:bus?46+11*pace:56+23*pace)/3.6
 return {speed,highway,accel:(auto?1.4:bus?1.05:2.2)+pace,headway:1.55-.5*pace}
}
function cruise(car){
 if(car.s<highwayStart-40)return car.speed
 const blend=max(0,min(1,(car.s-(highwayStart-40))/120))
 // Gently slow near villages (Saktigarh & Palsit) and toll plaza.
 let v=car.speed+(car.highway-car.speed)*blend
 if(abs(car.s-places.toll)<45)v=min(v,18/3.6)
 else if(abs(car.s-places.saktigarh)<90||abs(car.s-places.palsit)<90)v=min(v,34/3.6)
 return v
}
function train(root){
 let p=group(root)
 for(let j=0;j<7;j++){
  let g=group(p,-j*17,0,0)
  b(g,j?0x2869a6:0xcd4b28,0,2.3,0,16.66,3.22,3.15)
  b(g,white,0,2.74,0,16.7,1.12,3.19)
  b(g,concrete,0,4.02,0,16.8,.33,3.23)
  for(let s of both){
   for(let i=-4;i<=4;i+=2)b(g,glass,i*1.65,2.78,s*1.61,1.1,.84,.09)
   for(let a of [-5.8,5.8])tube(g,ink,a,.76,s*1.13,.51,.47,'z',8)
   b(g,glass,s*8.36,2.83,0,.08,.9,2.61)
  }
  batch(g)
 }
 return p
}

export function cityWorld(scene,gpu){
 let root=group(scene),blocks=[],cars=[],clock=0
 streets(root)
 const solids=scenery(),parked=[]
 function staticBatch(g){solids.capture(g);return batch(g)}
 garage(root,{b,tube,batch:staticBatch,tree})
 function block(x,z,build,span=32){
  let g=group(root);build(g);staticBatch(g);blocks.push({g,x,z,span})
 }
 market({block,b,tube,rod,paint,tree})

 // 1. Bigger Burdwan City (GT Market -> Curzon Gate -> Station Road, s = 0..370 m)
 for(let i=0;i<26;i++){
  let d=8+i*13.6
  if(abs(d-places.gate)<15||abs(d-places.station)<18)continue
  block(0,-d,g=>{
   for(let side of both){
    if(d<90&&side<0)continue
    if(d>280&&d<355&&side>0)continue // Open to Bardhaman Junction plaza
    building(g,side,d,i+(side>0?5:0))
    b(g,0xbebbb2,side*10.8,.065,-d,3.65,.16,13.6)
    for(let j=-6;j<=6;j+=2)b(g,j%4?white:blue,side*9.19,.16,-d+j,.34,.36,1.4)
    if(i%3===0)tree(g,side*10.42,-d+4.7,5.6)
    if(i%4===1)busShelter(g,side,d)
    if(i%2){
     let x=side*10
     tube(g,0x485254,x,5,-d,.09,10,'y',6)
     rod(g,ink,[x,8.9,-d],[x,8.9,-d+27.2],.025)
     b(g,ink,x,9,-d,1.35,.098,.13)
    }
   }
  },36)
 }
 // Curzon Gate (Bijoy Toran)
 block(0,-places.gate,g=>{
  gateway(g)
  for(let s of both){
   b(g,0x797f82,s*28,-.055,-places.gate-5,38,.1,10)
   tree(g,s*18,-places.gate+10,7.5)
  }
 },45)
 // Bardhaman Junction & Railway Tracks under the Cable-Stayed Flyover
 block(55,-328,station,125)
 block(70,-490,tracks,190)
 block(0,-490,g=>flyover(g,0),180)

 // 2. Working animated 3-aspect Traffic Lights & Village Flashing Beacons
 const lightRefs=signals.map(sig=>buildSignal(root,sig))

 // 3. Scenic Highway Corridor, Streetlamps, Kerbs, Trees, and Paddy Fields (optimized chunks)
 for(let c=0;c<24;c++){
  const s0=c*total/24,s1=(c+1)*total/24,sm=(s0+s1)*.5,pm=pathAt(sm)
  block(pm.x,pm.z,g=>{
   for(let j=0;j<3;j++){
    const s=s0+(j+.5)*(s1-s0)/3
    if(s<90||s>total-15)continue
    const p=pathAt(s),y=bridge(-p.z,p.x)
    const lamp=pathAt(s,-8.66)
    const post=group(g,lamp.x,y,lamp.z);post.rotation.y=lamp.yaw
    tube(post,ink,0,4.45,0,.085,8.9,'y',6)
    rod(post,ink,[0,8.78,0],[2.43,9.8,0],.09)
    b(post,white,2.4,9.8,0,1.06,.12,.48)
    if(s>370&&s<605)continue // Flyover handles its own railings
    for(const side of both){
     if(side===1&&s>275&&s<360)continue // Station plaza
     const kp=pathAt(s,side*8.91)
     const seg=b(g,j%2?white:ink,kp.x,.16,kp.z,.22,.35,(s1-s0)/3+.1)
     seg.rotation.y=kp.yaw
     // Scatter roadside trees & palms outside city shops
     if(s>375){
      const f=pathAt(s,side*(14+rnd()*12))
      if(s>630&&rnd()>.62)palmTree(g,f.x,f.z,8+rnd()*3.5)
      else tree(g,f.x,f.z,5.5+rnd()*5)
     }
    }
   }
  },62)
 }

 // 4. Green West Bengal Paddy Fields along NH 19 (Saktigarh & Palsit countryside)
 for(const [sStart,sEnd] of [[780,960],[1210,1430],[1550,1850]]){
  const pm=pathAt((sStart+sEnd)/2)
  block(pm.x,pm.z,g=>{
   for(let s=sStart;s<sEnd;s+=55)for(const side of both){
    if(abs(s-places.palsit)<85&&side>0)continue
    const fp=pathAt(s,side*38)
    const patch=b(g,pick([0x7fa046,0x8eab49,0x6e8f3b,0x9cb454]),fp.x,-.08,fp.z,44,.08,48)
    patch.rotation.y=fp.yaw
    b(g,0x597036,fp.x,-.02,fp.z,44,.06,.7).rotation.y=fp.yaw
   }
  },140)
 }

 // 5. Village 1: SAKTIGARH (s = 975..1200, famous for Lyangcha sweet shops on NH 19)
 const saktShops=['SAKTIGARH LYANGCHA','LYANGCHA BHAVAN','NH 19 DHABA','GRAMIN CHAI','SWEET HOUSE','BENGAL BAKERY']
 {
  const pm=pathAt(places.saktigarh)
  block(pm.x,pm.z,g=>{
   let k=0
   for(let s=985;s<=1185;s+=28){
    for(const side of both){
     const p=pathAt(s,side*18.5)
     const title=k%2===0?saktShops[(k>>1)%saktShops.length]:''
     cottage(g,p.x,p.z,p.yaw+(side>0?-pi/2:pi/2),pick([0xe8d0a6,0xd69a74,0xcde0c9,0xf1e3c4]),pick([0x9e3f28,0x7d3623,0x496170]),title,side)
     k++
    }
   }
   const pd=pathAt(places.saktigarh-35,-36)
   villagePond(g,pd.x,pd.z,18,14)
   const sc=pathAt(places.saktigarh+40,34)
   villageTemple(g,sc.x,sc.z)
   for(const off of [-22,22]){
    const bp=pathAt(places.saktigarh+off,13.5)
    palmTree(g,bp.x,bp.z,10.5)
   }
   const signP=pathAt(970,-11.5)
   const sg=group(g,signP.x,0,signP.z);sg.rotation.y=signP.yaw
   tube(sg,ink,-2,2.4,0,.12,4.8,'y',6);tube(sg,ink,2,2.4,0,.12,4.8,'y',6)
   board(sg,'SAKTIGARH  •  LYANGCHA VILLAGE',0,4.1,0,5.2,1.1,0,'#1c6b45','#fff4d1')
  },160)
 }

 // 6. PALSIT TOLL PLAZA (s = 1495, iconic NH 19 toll gate)
 {
  const tp=pathAt(places.toll)
  block(tp.x,tp.z,g=>tollPlaza(g,places.toll),80)
 }

 // 7. Village 2: PALSIT (s = 1580..1830, NH 19 market village)
 const palShops=['PALSIT BAZAR','PALSIT DHABA','NH 19 TEA & SNACKS','KRISHAN STORES','CYCLE REPAIR','MAA DURGA SWEETS']
 {
  const pm=pathAt(places.palsit)
  block(pm.x,pm.z,g=>{
   let k=0
   for(let s=1595;s<=1805;s+=30){
    for(const side of both){
     const p=pathAt(s,side*19)
     const title=k%2===0?palShops[(k>>1)%palShops.length]:''
     cottage(g,p.x,p.z,p.yaw+(side>0?-pi/2:pi/2),pick([0xeadbb7,0xd5b59c,0xbfd3d9,0xe3be88]),pick([0x963a24,0x4c5d6b,0x7f4c2f]),title,side)
     k++
    }
   }
   const wt=pathAt(places.palsit-25,-34)
   waterTower(g,wt.x,wt.z)
   const pd=pathAt(places.palsit+35,36)
   villagePond(g,pd.x,pd.z,16,13)
   const signP=pathAt(1575,-11.5)
   const sg=group(g,signP.x,0,signP.z);sg.rotation.y=signP.yaw
   tube(sg,ink,-2,2.4,0,.12,4.8,'y',6);tube(sg,ink,2,2.4,0,.12,4.8,'y',6)
   board(sg,'PALSIT VILLAGE  •  NH 19',0,4.1,0,5.2,1.1,0,'#174a7a','#fff')
  },170)
 }

 // 8. Open Highway Turnaround Apron & End Barrier (NO circle loop!)
 {
  const ep=pathAt(total)
  block(ep.x,ep.z,g=>{
   const a=group(g,ep.x,0,ep.z);a.rotation.y=ep.yaw
   b(a,0x797f82,0,-.06,12,26,.12,28)
   for(let x=-10;x<=10;x+=4)b(a,yellow,x,.65,-2,3.4,1.1,.55)
   board(a,'NH 19  •  KOLKATA →',0,3.2,-3,8.5,1.6,0,'#155b38','#fff')
  },60)
 }

 // 9. Highway & City Overhead Direction Gantries
 for(let [s,caption] of [
  [78,'↑  GT ROAD  •  CURZON GATE'],
  [265,'↑  FLYOVER   |   STATION  →'],
  [655,'NH 19   •   SAKTIGARH  ↗'],
  [930,'SAKTIGARH  150 m  •  NH 19'],
  [1365,'PALSIT TOLL PLAZA  130 m'],
  [1540,'↑  PALSIT VILLAGE  •  KOLKATA']
 ]){
  let p=pathAt(s)
  block(p.x,p.z,g=>{
   let a=group(g,p.x,bridge(-p.z,p.x),p.z);a.rotation.y=p.yaw
   for(let k of both)tube(a,ink,k*8.61,3.95,0,.12,7.9,'y',6)
   b(a,ink,0,7.5,0,17.4,.21,.36)
   board(a,caption,-3.66,7.55,.21,9.3,1.87)
  },40)
 }

 let railway=train(root);railway.position.set(101,0,-485)
 let modelIndex=0
 const templates=new Map()
 function passenger(spec,color){
  const key=spec[0]+color
  if(!templates.has(key))templates.set(key,makeCar(spec,paint,batch,color))
  const g=templates.get(key).clone()
  const detail=g.children[0],far=group()
  const [,l,w,h,r]=spec
  b(far,color,0,h*.397,0,w,h*.46,l)
  b(far,glass,0,h*.779,l*.072,w*.896,h*.336,l*.575)
  b(far,color,0,h*.956,l*.072,w*.903,h*.082,l*.575)
  for(const s of both){
   b(far,red,s*w*.36,h*.51,l*.5,.24,.114,.037)
   b(far,cream,s*w*.36,h*.51,-l*.5,.24,.114,.037)
   tube(far,ink,0,r,l*.31*s,r,w+.04,'x',8)
  }
  batch(far)
  const shell=far.children[0];g.add(shell);shell.visible=false
  return {g,detail,shell,long:l/2+(spec[10]==='jeep'?.25:.105),wide:w/2+.10,height:h+.04}
 }
 // 28 optimized traffic vehicles spread cleanly along the 1.9 km corridor.
 for(let i=0;i<28;i++){
  let dir=i%2===0?1:-1,of=dir>0?-6.14:i%4===1?2.27:6.14
  const bus=i%7===0,auto=!bus&&i%5===0
  let car
  if(bus||auto){
   car={g:vehicle(bus,bus?blue:0x228a57,auto),long:bus?4.98:1.5,wide:bus?1.31:.84,height:bus?3.18:1.85}
   car.g.name=bus?'Burdwan bus':'Auto rickshaw'
  }else{
   const spec=fleet[modelIndex%fleet.length]
   car=passenger(spec,modelIndex<8?spec[9]:pick([white,0x8f9ca6,0xd9dbd2,spec[9],0x293241]))
   modelIndex++
  }
  root.add(car.g)
  const wheels=car.g.children.filter(o=>o.userData.radius)
  const wheelbase=wheels.find(o=>o.position.z>0).position.z-wheels.find(o=>o.position.z<0).position.z
  Object.assign(car,driver(i,bus,auto),{dir,of,s:40+i*((total-80)/28),wheels,wheelbase,travel:0,heading:0,steer:0})
  car.curSpeed=cruise(car)
  placeCar(car,car.s)
  cars.push(car)
 }
 for(let i=0;i<4;i++){
  const car=passenger(fleet[1+i*2],fleet[1+i*2][9]),x=57+i*6
  root.add(car.g);car.g.position.set(x,0,-306)
  parked.push(body(x,-306,0,car.wide,car.long,0,car.height))
 }
 function carPose(car,s){
  const a=pathAt(s,car.of),yaw=a.yaw+(car.dir<0?pi:0)
  return {a,yaw,box:body(a.x,a.z,yaw,car.wide,car.long,bridge(-a.z,a.x),car.height)}
 }
 function placeCar(car,s,pose=carPose(car,s),rolling=false){
  const {a,yaw,box}=pose,d=-a.z
  if(rolling){
   const prev=car.box,ds=hypot(box.x-prev.x,box.y-prev.y,box.z-prev.z)
   const turn=Math.atan2(sin(yaw-car.yaw),cos(yaw-car.yaw))
   car.travel+=ds;car.heading+=turn
   car.steer=ds>1e-6?Math.atan(car.wheelbase*turn/ds):0
  }else car.steer=0
  car.s=s;car.yaw=yaw;car.box=box
  car.g.position.set(a.x,box.y,a.z)
  car.g.rotation.set(car.dir*Math.atan((bridge(d+1,a.x)-bridge(d-1,a.x))*.5)*cos(a.yaw),yaw,0,'YXZ')
 }
 function updateSignals(){
  for(const ref of lightRefs){
   const ph=signalPhase(ref.sig,clock)
   if(ph===ref.phase)continue
   ref.phase=ph
   if(ref.sig.type==='traffic'){
    ref.mats.red.emissiveIntensity=ph==='red'?2.2:0
    ref.mats.amber.emissiveIntensity=ph==='amber'?2.0:0
    ref.mats.green.emissiveIntensity=ph==='green'?2.1:0
   }else{
    ref.mats.amber.emissiveIntensity=ph==='amber'?1.8:0
   }
  }
 }
 function refresh(t){
  const visDist=gpu?220:125,detDist=gpu?60:34
  for(const car of cars){
   const distance=hypot(car.box.x-t.x,car.box.z-t.z)
   car.g.visible=distance<visDist
   if(car.detail){
    car.detail.visible=distance<detDist
    car.shell.visible=!car.detail.visible
   }
   if(!car.g.visible)continue
   for(const wheel of car.wheels){
    wheel.visible=!car.detail||car.detail.visible
    if(!wheel.visible)continue
    const path=car.travel+wheel.position.x*car.heading
    wheel.rotation.set(-path/wheel.userData.radius%(2*pi),wheel.position.z<0?car.steer:0,0,'YXZ')
   }
  }
  for(let {g,x,z,span} of blocks)g.visible=hypot(t.x-x,t.z-z)<span+(gpu?210:115)
 }
 function animate(dt,t){
  updateSignals()
  if(!dt){
   for(const car of cars)placeCar(car,car.s)
   refresh(t);return
  }
  const playerBox=t.L?truckBody(t):null
  clock+=dt
  railway.position.set((clock*15+255)%576-154,0,-485)
  let player=locate(t.x,t.z),giveWay=yieldPoint(t)
  const ty=abs(player.offset)<10?bridge(-t.z,t.x):0
  // Full 4-corner truck footprint along the road.
  const rear=t.rear||0,L=t.L||0,yaw=t.yaw||0,tc=cos(yaw),ts=sin(yaw),halfW=L?1.28:0
  let pMinS=0,pMaxS=0,pMinO=player.offset,pMaxO=player.offset
  if(L){
   pMinS=Infinity;pMaxS=-Infinity;pMinO=Infinity;pMaxO=-Infinity
   for(const [lx,lz] of [[-halfW,-rear],[halfW,-rear],[halfW,L-rear],[-halfW,L-rear]]){
    const cx=t.x+lx*tc+lz*ts,cz=t.z-lx*ts+lz*tc,cl=locate(cx,cz)
    const ds=cl.s-player.s
    if(ds<pMinS)pMinS=ds;if(ds>pMaxS)pMaxS=ds
    if(cl.offset<pMinO)pMinO=cl.offset;if(cl.offset>pMaxO)pMaxO=cl.offset
   }
  }
  const truckSMin=player.s+pMinS,truckSMax=player.s+pMaxS
  for(let car of cars){
   let {g,dir,of}=car
   let target=cruise(car),halt=false
   // Obey red / amber traffic lights cleanly at stop lines.
   for(const ref of lightRefs){
    if(ref.sig.type!=='traffic'||ref.phase==='green')continue
    const stopGap=(ref.sig.s-car.s)*dir-car.long-5.2
    if(stopGap>0&&stopGap<38){
     if(stopGap<2.2){target=0;halt=true}
     else target=min(target,Math.sqrt(9*(stopGap-1.5)))
    }
   }
   // Yield to a departing truck merging from the garage link road.
   if(dir>0&&giveWay!==null&&car.s<30){
    const yieldGap=15-car.s
    if(yieldGap>0&&yieldGap<18)target*=max(0,(yieldGap-1)/17)
   }
   const sameLevel=abs(g.position.y-ty)<2.5
   const latOverlap=sameLevel&&!(of+car.wide+.35<pMinO||of-car.wide-.35>pMaxO)
   if(latOverlap&&!(onApron(t.x,t.z)&&t.z>10)){
    const truckNear=dir>0?truckSMin:truckSMax
    const truckFar=dir>0?truckSMax:truckSMin
    const frontS=car.s+dir*car.long,backS=car.s-dir*car.long
    const bumperGap=(truckNear-frontS)*dir
    const pastTruck=(backS-truckFar)*dir
    if(bumperGap>=0&&bumperGap<50){
     if(bumperGap<=3.2){target=0;halt=true}
     else if(bumperGap<=3.8)target=0
     else target=min(target,(bumperGap-3.8)/car.headway,Math.sqrt(12*(bumperGap-3.8)))
    }else if(bumperGap<0&&pastTruck<0){
     target=0;halt=true
    }
   }
   // Fast same-lane spacing check (skip faraway vehicles).
   for(let u of cars)if(u!==car&&u.of===of){
    const d=(u.s-car.s)*dir
    if(d<=0||d>65)continue
    const gap=d-car.long-u.long-3
    if(gap<=0){target=0;break}
    target=min(target,gap/car.headway,Math.sqrt(u.curSpeed*u.curSpeed+10*gap))
   }
   car.curSpeed=halt?0:max(car.curSpeed-7*dt,min(target,car.curSpeed+car.accel*dt))
   if(car.curSpeed>0){
    let next=car.s+car.curSpeed*dir*dt
    // Open linear highway respawn at the opposite end (no circle loop).
    if(next>total-22||next<16){
     const entry=dir>0?20:total-26,spawn=carPose(car,entry)
     const occupied=playerBox&&intersects(playerBox,spawn.box)
     const queued=cars.some(u=>u!==car&&u.of===of&&abs(u.s-entry)<u.long+car.long+4)
     if(occupied||queued)car.curSpeed=0
     else placeCar(car,entry,spawn)
     continue
    }
    const candidate=carPose(car,next)
    if((playerBox&&intersects(playerBox,candidate.box))||cars.some(u=>u!==car&&u.of===of&&abs(u.s-next)<16&&intersects(u.box,candidate.box)))car.curSpeed=0
    else placeCar(car,next,candidate,true)
   }
  }
 }
 return {root,cars,animate,solids,parked,refresh,placeCar,signals:lightRefs}
}
