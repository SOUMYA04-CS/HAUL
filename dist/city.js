import {fleet,makeCar,roadWheel} from './fleet.js'
import {body,truckBody,intersects,scenery} from './contact.js'
import {market} from './market.js'
import {garage,yieldPoint,onApron} from './garage.js'
import {T,group,mesh,box,cyl,line,tor,bake,mat,decal,pi,both,V} from './parts.js'
import {mergeGeometries} from './buffer.js'
import {streets,board,surface} from './land.js'
import {bridge,length,total,locate,pathAt,wrap} from './course.js'
const {sin,cos,abs,min,max,hypot,floor}=Math
const palette=new Map(),ink=0x222d35,concrete=0xb1afa5,white=0xf2eee2,glass=0x304557,red=0xcb4831,blue=0x2077ae,yellow=0xffbd30
function paint(c){if(!palette.has(c))palette.set(c,mat(c,.81,.03));return palette.get(c)}
const b=(p,c,...args)=>box(p,paint(c),...args)
const tube=(p,c,...args)=>cyl(p,paint(c),...args)
const rod=(p,c,...args)=>line(p,paint(c),...args)
const solid=mat(0xffffff,.82,0,{vertexColors:true})
function batch(g){
 bake(g)
 let many=[]
 for(let o of [...g.children]){
  if(o.material.map)continue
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
let ball=new T.DodecahedronGeometry(1,0)
function crown(g,c,x,y,z,w,h){
 let o=mesh(g,ball,paint(c),x,y,z);o.scale.set(w,h,w);o.rotation.y=rnd()*6
}
function tree(g,x,z,h=6){
 tube(g,0x69503b,x,h*.35,z,.14,h*.7,'y',7,.23)
 for(let i=0;i<4;i++){
  let a=i*2+.5
  crown(g,[0x486b38,0x78943d,0x3f672f,0x658232][i],x+cos(a)*h*.19,h*(.69+i*.088),z+sin(a)*h*.19,h*.289,h*(i===3?.36:.285))
 }
}
const names=['MITHAI','BENGAL TYRES','SITABHOG','STATION TEA','BARDHAMAN STORES','MOBILE POINT','BASU TEXTILES','ROY PHARMA','BOOK HOUSE','CITY CYCLES','HOTEL BENGAL','DELHI DHABA','SWEETS & SNACKS','GT MOTORS','MITRA ELECTRIC','MARKET ROAD']
function building(g,side,d,i){
 let p=group(g,side*16.5,0,-d);p.rotation.y=-side*pi/2
 let levels=1+floor(rnd()*4),w=12.9,h=4+levels*3.2
 let color=pick([0xe3c99a,0xf4ddaa,0x9ec4bd,0xe3a08b,0xd9d8cb,0xb9cfdf,0xe8c287,0xc49676])
 b(p,color,0,h/2,0,w,h,8)
 b(p,white,0,h,0,w+.34,.28,8.46)
 b(p,color,0,h+.45,3.95,w,.9,.2)
 b(p,0x404649,-3.1,h+.85,.6,2,1.7,2)
 tube(p,ink,2,h+1.1,1,.88,2.2,'y',10)
 let shop=pick([0x9e3525,0x117576,0x164d87,0xcd4c25,0x165b49])
 b(p,ink,0,1.45,4.02,w-.4,2.9,.08)
 for(let j=-2;j<=2;j++){
  let x=2.46*j
  b(p,j%2?0x57717a:0x475661,x,1.42,4.09,2.21,2.62,.09)
  b(p,concrete,x-1.23,1.39,4.15,.17,2.8,.24)
  if(j%2)for(let a=0;a<6;a++)b(p,0x829398,x,.48+a*.38,4.15,2.2,.04,.04)
  else b(p,0xa9c6c8,x,.74,4.15,2.15,.94,.015)
 }
 b(p,shop,0,3.47,4.2,w-.13,1.1,.35)
 board(p,names[i%names.length],0,3.47,4.39,9.45,1.07,0,'#'+shop.toString(16))
 for(let j=0;j<14;j++)b(p,j%2?shop:white,(j-6.5)*.91,2.81,4.68,.911,.12,1.5).rotation.x=.22
 for(let j=0;j<levels;j++){
  let y=5.57+3.2*j
  for(let x of [-4.7,-1.6,1.6,4.7]){
   b(p,white,x,y,4.03,1.97,2.12,.14)
   b(p,glass,x,y,4.12,1.77,1.89,.065)
   b(p,concrete,x,y,4.18,.065,1.9,.06)
   b(p,white,x,y+.99,4.31,2.19,.12,.65)
  }
  if(j%2===0){
   b(p,white,0,y-1.02,4.51,7.32,.19,1.12)
   for(let k=0;k<3;k++)b(p,ink,0,y-.73+.31*k,5,.05+7.11,.052,.056)
   for(let k=-5;k<=5;k++)b(p,ink,k*.697,y-.55,5,.052,.94,.059)
  }
 }
}
function gateway(g){
 let p=group(g,0,0,-118),stone=0xe9ca8e,cream=0xfff5de,detail=0xbd854a
 // A broad central arch and two smaller side arches, scaled for heavy vehicles.
 for(let side of both){
  for(let u of [10.2,15.6]){
   let x=side*u,H=u<12?16:10
   b(p,stone,x,H/2,0,2,H,3.1)
   for(let j of [0,1,5,H-1,H])b(p,cream,x,j+.25,0,2.43,.46,3.54)
   for(let k of both)for(let z of [-1.54,1.54])tube(p,cream,x+k*.68,H/2,z,.235,H-1,'y',10)
   tube(p,detail,x,H+.85,0,.96,1.02,'y',8)
   tube(p,cream,x,H+1.88,0,.07,1.14,'y',8,1.04)
   tube(p,detail,x,H+2.75,0,.105,.77)
  }
  b(p,stone,side*12.9,8.5,0,4,2.2,2.9)
  b(p,cream,side*12.9,9.57,0,4.4,.42,3.17)
 }
 for(let [x,r,y] of [[0,9.34,6],[-12.9,1.88,5.9],[12.9,1.88,5.9]]){
  for(let i=0;i<32;i++){
   let a=(i+.5)*pi/32
   b(p,i%2?cream:stone,x+r*cos(a),y+sin(a)*r,0,r*.11,r>2?1.52:.62,3.07).rotation.z=a-pi/2
  }
 }
 b(p,stone,0,16.24,0,20.5,1.3,3)
 for(let k of both)b(p,cream,0,16.24+k*.66,0,21,.23,3.42)
 board(p,'BIJOY TORAN    •    BARDHAMAN',0,16.23,1.53,13,1,0,'#9e5c31')
 for(let i=-2;i<=2;i++){
  let h=i===0?2.66:1.2
  tube(p,cream,i*3.1,17+h/2,0,.28,h,'y',9,.55)
  crown(p,cream,i*3.1,17+h,0,.41,.47)
 }
}
function station(g){
 let p=group(g,41,0,-319)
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
 tube(p,white,0,11.83,7.65,1.71,.3,'z',32)
 rod(p,ink,[0,11.83,7.9],[0,13,7.9],.082)
 rod(p,ink,[0,11.83,7.9],[.92,11.56,7.9],.085)
 board(p,'BARDHAMAN JUNCTION',0,8.56,7.78,17,2.3,0,'#ffd444','#191e24')
 b(p,blue,18,5.78,10.5,67,.3,7)
 for(let i=-2;i<10;i++)tube(p,cream,5.3*i,2.88,13.28,.14,5.76)
 b(p,concrete,16,.32,-21,125,.64,12)
 b(p,blue,23,5.57,-21,87,.3,11)
 for(let i=0;i<9;i++)b(p,ink,i*10-17,3,-21,.29,5.55,.29)
 // Station approach and plaza.
 b(g,0x8c918e,61,-.074,-266,104,.1,99)
 for(let d=224;d<300;d+=6)for(let x of [36,46])b(g,white,x,.003,-d,.15,.018,3.3)
 for(let x=53;x<86;x+=6)b(g,white,x,.005,-291,.15,.017,11)
 for(let x=17;x<=96;x+=16){
  b(g,concrete,x,.12,-276,9,.25,4)
  tree(g,x,-276,5.8)
 }
 for(let d=193;d<226;d+=3)b(g,0x71777b,26,-.05,-d,37,.09,3.04)
 for(let x of [18,47,78,109,138]){
  board(g,'BARDHAMAN JN',x,2.54,-352,8,1.66,0,'#f5c440','#191e24')
  for(let sign of both)b(g,ink,x+sign*3.52,1.63,-352,.12,2,.12)
 }
}
function tracks(g){
 for(let z of [-361,-370]){
  b(g,0x625d55,70,.05,z,540,.1,4.4)
  for(let s of both)b(g,ink,70,.24,z+s*.81,540,.16,.13)
  for(let x=-90;x<245;x+=2.2)b(g,0x403a31,x,.13,z,.3,.12,3)
 }
}
const cream=0xffebc5
function flyover(g,x){
 for(let d=238;d<501;d+=19){
  if(abs(d-366)<15)continue
  let y=bridge(d)
  b(g,concrete,x,y*.5-.51,-d,4.4,y,2).userData.support=true
  b(g,concrete,x,y-1.29,-d,15.5,.88,2.2).userData.support=true
 }
 for(let s of both)for(let d of [328,404]){
  let xx=x+s*9.6
  b(g,white,xx,19,-d,1.38,23,1.9)
  b(g,blue,xx,30.61,-d,1.52,1.64,2)
  for(let j=1;j<=8;j++)for(let a of both)rod(g,white,[xx,24+j*.76,-d],[xx,9,-d+a*(4+j*4.1)],.081)
  rod(g,white,[xx,26,-d],[x,32,-d],.44)
 }
 for(let d=218;d<516;d+=2){
  let y=bridge(d+1),ang=Math.atan((bridge(d+2)-bridge(d))*.5)
  const deck=b(g,0x777e84,x,y-.576,-d-1,18.41,1.06,2.045);deck.rotation.x=ang;deck.userData.deck=true
  for(let s of both){
   const rail=b(g,d%4?ink:yellow,x+s*8.95,y+.4,-d-1,.45,.81,2.045);rail.rotation.x=ang;rail.userData.rail=true
   b(g,concrete,x+s*8.95,y+.86,-d-1,.52,.13,2.045).rotation.x=ang
  }
 }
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
// Independent driving preferences, reproducible without advancing the scenery RNG.
function driver(i,bus,auto){
 const pace=(i*.618033989+.32)%1
 const speed=(auto?22+7*pace:bus?27+8*pace:31+16*pace)/3.6
 const highway=(auto?33+9*pace:bus?46+11*pace:56+23*pace)/3.6
 return {speed,highway,accel:(auto?1.4:bus?1.05:2.2)+pace,headway:1.55-.5*pace}
}
function cruise(car){
 // Ease into the NH 19 straight and slow down before either end.
 const edge=min(car.s-total/2,total/2+length-car.s)
 const blend=max(0,min(1,edge/105))
 return car.speed+(car.highway-car.speed)*blend
}
function train(root){
 let p=group(root)
 for(let j=0;j<7;j++){
  let g=group(p,-j*17,0,0)
  b(g,j?0x2869a6:0xcd4b28,0,2.3,0,16.66,3.22,3.15)
  b(g,white,0,2.74,0,16.7,1.12,3.19)
  b(g,concrete,0,4.02,0,16.8,.33,3.23)
  for(let s of both){
   for(let i=-5;i<=5;i++)b(g,glass,i*1.34,2.78,s*1.61,.98,.84,.09)
   for(let a of [-6,-4.8,4.8,6])tube(g,ink,a,.76,s*1.13,.51,.47,'z',10)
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
 function block(x,z,build,span=25){
  let g=group(root);build(g);staticBatch(g);blocks.push({g,x,z,span})
 }
 market({block,b,tube,rod,paint,tree})
 for(let i=0;i<17;i++){
  let d=6+i*13
  if(i===9)continue
  block(0,-d,g=>{
   for(let side of both){
    if(d>178&&side>0||d<90&&side<0)continue
    building(g,side,d,i+(side>0?5:0))
    b(g,0xbebbb2,side*10.8,.065,-d,3.65,.16,13.07)
    for(let j=-6;j<=6;j++)b(g,j%2?white:blue,side*9.19,.16,-d+j,.34,.36,1)
    if(i%3===0)tree(g,side*10.42,-d+4.7,5.6)
    if(i%2){
     let x=side*10
     tube(g,0x485254,x,5,-d,.09,10,'y',7)
     for(let h of [8.8,9.7])rod(g,ink,[x,h,-d],[x,h,-d+26],.027)
     b(g,ink,x,9,-d,1.35,.098,.13)
    }
   }
  })
 }
 block(0,-118,g=>{gateway(g)
 for(let s of both){
  b(g,0x797f82,s*28,-.055,-123,38,.1,10)
  for(let x=-7;x<=7;x+=2)b(g,white,x,.023,-107,.88,.03,3.5)
  tree(g,s*18,-108,7.5)
 }})
 block(55,-292,station,125)
 block(70,-365,tracks,180)
 for(let x of [0,156])block(x,-366,g=>flyover(g,x),175)
 for(let i=0;i<52;i++){
  let s=i*total/52,p=pathAt(s)
  if(s<90||s>total-50)continue
  block(p.x,p.z,g=>{
   let lamp=pathAt(s,-8.66),y=bridge(-lamp.z),d=-p.z
   let post=group(g,lamp.x,y,lamp.z);post.rotation.y=lamp.yaw
   tube(post,ink,0,4.45,0,.085,8.9,'y',7)
   rod(post,ink,[0,8.78,0],[2.43,9.8,0],.096)
   b(post,white,2.4,9.8,0,1.06,.12,.48)
   if(s<209)return
   for(let side of both){
    if(side===1&&d>170&&d<399)continue
    for(let j=0;j<4;j++){
     let f=pathAt(s+j*7,side*(12+rnd()*9))
     if(f.z>0&&f.z<90&&f.x<5)continue
     if(abs(-f.z-365)<18||f.x>8&&f.x<110&&f.z< -183&&f.z> -350)continue
     tree(g,f.x,f.z,5+rnd()*6)
    }
    const stepS=total/52/6
    for(let j=0;j<6;j++){
     const sK=s+(j-2.5)*stepS
     if(sK<209||sK>total-50||side<0&&sK>total-68)continue
     const kp=pathAt(sK,side*8.91),dK=-kp.z
     if(dK>218&&dK<516||side===1&&dK>170&&dK<399)continue
     const curved=sK>520&&sK<765.05||sK>1285.05
     const kLen=(curved?stepS*(78-side*8.91)/78:stepS)+.12
     const seg=b(g,j%2?white:ink,kp.x,.16,kp.z,.22,.35,kLen)
     seg.rotation.y=kp.yaw
    }
    if(d>218&&d<516||side<0&&s>total-68)continue
    if(s>700&&s<1360&&i%3===0){
     let a=group(g,p.x,0,p.z);a.rotation.y=p.yaw
     b(a,pick([0xd1ccac,0x9cbecc,0xc88453]),side*36,4,0,21,8,26)
     b(a,blue,side*36,8,0,22,.56,26.8)
     b(a,glass,side*25.4,5.3,0,.18,1.73,22)
    }
   }
  },42)
 }
 for(let [s,caption] of [[79,'↑  GT ROAD     •     STATION  ↗'],[163,'↑  FLYOVER   |   STATION  →'],[448,'NH 19   •   DURGAPUR  ↗'],[759,'↑   NH 19   •   KOLKATA'],[1238,'BARDHAMAN   CITY   ↗'],[1490,'↑  CURZON GATE']]){
  let p=pathAt(s)
  block(p.x,p.z,g=>{
   let a=group(g,p.x,bridge(-p.z),p.z);a.rotation.y=p.yaw
   for(let k of both)tube(a,ink,k*8.61,3.95,0,.12,7.9)
   b(a,ink,0,7.5,0,17.4,.21,.36)
   board(a,caption,-3.66,7.55,.21,9.3,1.87)
  })
 }
 let railway=train(root);railway.position.set(101,0,-361)
 let modelIndex=0
 const templates=new Map()
 function passenger(spec,color){
  const key=spec[0]+color
  if(!templates.has(key))templates.set(key,makeCar(spec,paint,batch,color))
  const g=templates.get(key).clone()
  // A lightweight shell replaces fine trim at a distance.
  const detail=g.children[0],far=group()
  const [,l,w,h,r]=spec
  b(far,color,0,h*.397,0,w,h*.46,l)
  b(far,glass,0,h*.779,l*.072,w*.896,h*.336,l*.575)
  b(far,color,0,h*.956,l*.072,w*.903,h*.082,l*.575)
  for(const s of both){
   b(far,red,s*w*.36,h*.51,l*.5,.24,.114,.037)
   b(far,cream,s*w*.36,h*.51,-l*.5,.24,.114,.037)
   tube(far,ink,0,r,l*.31*s,r,w+.04,'x',10)
  }
  batch(far)
  const shell=far.children[0];g.add(shell);shell.visible=false
  return {g,detail,shell,long:l/2+(spec[10]==='jeep'?.25:.105),wide:w/2+.10,height:h+.04}
 }
 for(let i=0;i<32;i++){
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
  Object.assign(car,driver(i,bus,auto),{dir,of,s:wrap(47.8*i+52),wheels,wheelbase,travel:0,heading:0,steer:0})
  car.curSpeed=cruise(car)
  placeCar(car,car.s)
  cars.push(car)
 }
 for(let i=0;i<4;i++){
  const car=passenger(fleet[1+i*2],fleet[1+i*2][9]),x=57+i*6
  root.add(car.g);car.g.position.set(x,0,-291)
  parked.push(body(x,-291,0,car.wide,car.long,0,car.height))
 }
 function carPose(car,s){
  const a=pathAt(s,car.of),yaw=a.yaw+(car.dir<0?pi:0)
  return {a,yaw,box:body(a.x,a.z,yaw,car.wide,car.long,bridge(-a.z),car.height)}
 }
 function placeCar(car,s,pose=carPose(car,s),rolling=false){
  const {a,yaw,box}=pose,d=-a.z
  if(rolling){
   // Only count accepted movement. Unwrap the yaw change where the route loops.
   const prev=car.box,ds=hypot(box.x-prev.x,box.y-prev.y,box.z-prev.z)
   const turn=Math.atan2(sin(yaw-car.yaw),cos(yaw-car.yaw))
   car.travel+=ds
   car.heading+=turn
   car.steer=ds>1e-6?Math.atan(car.wheelbase*turn/ds):0
  }else car.steer=0
  car.s=s;car.yaw=yaw;car.box=box
  car.g.position.set(a.x,box.y,a.z)
  car.g.rotation.set(car.dir*Math.atan((bridge(d+1)-bridge(d-1))*.5)*cos(a.yaw),yaw,0,'YXZ')
 }
 function refresh(t){
  for(const car of cars){
   const distance=hypot(car.box.x-t.x,car.box.z-t.z)
   car.g.visible=distance<(gpu?225:128)
   if(car.detail){
    car.detail.visible=distance<(gpu?65:36)
    car.shell.visible=!car.detail.visible
   }
   if(!car.g.visible)continue
   for(const wheel of car.wheels){
    wheel.visible=!car.detail||car.detail.visible
    if(!wheel.visible)continue
    // Local forward is -Z in both lanes. Outer tyres travel farther in bends.
    const path=car.travel+wheel.position.x*car.heading
    wheel.rotation.set(-path/wheel.userData.radius%(2*pi),wheel.position.z<0?car.steer:0,0,'YXZ')
   }
  }
  for(let {g,x,z,span} of blocks)g.visible=hypot(t.x-x,t.z-z)<span+(gpu?205:115)
 }
 function animate(dt,t){
  if(!dt){
   for(const car of cars)placeCar(car,car.s)
   refresh(t);return
  }
  const playerBox=t.L?truckBody(t):null
  clock+=dt
  railway.position.set((clock*15+255)%576-154,0,-361)
  let player=locate(t.x,t.z),giveWay=yieldPoint(t)
  const ty=abs(player.offset)<10?bridge(-t.z):0
  // Full 4-corner truck footprint along the road so angled or parked trucks block oncoming/same-lane cars properly.
  const rear=t.rear||0,L=t.L||0,yaw=t.yaw||0,tc=cos(yaw),ts=sin(yaw),halfW=L?1.28:0
  let pMinS=0,pMaxS=0,pMinO=player.offset,pMaxO=player.offset
  if(L){
   pMinS=Infinity;pMaxS=-Infinity;pMinO=Infinity;pMaxO=-Infinity
   for(const [lx,lz] of [[-halfW,-rear],[halfW,-rear],[halfW,L-rear],[-halfW,L-rear]]){
    const cx=t.x+lx*tc+lz*ts,cz=t.z-lx*ts+lz*tc,cl=locate(cx,cz)
    const ds=wrap(cl.s-player.s+total*.5)-total*.5
    if(ds<pMinS)pMinS=ds;if(ds>pMaxS)pMaxS=ds
    if(cl.offset<pMinO)pMinO=cl.offset;if(cl.offset>pMaxO)pMaxO=cl.offset
   }
  }
  const truckSMin=player.s+pMinS,truckSMax=player.s+pMaxS
  for(let car of cars){
   let {g,dir,of}=car
   let target=cruise(car),halt=false
   // Give a departing truck a gap in the kerb lane. Cars past the line clear it.
   if(dir>0&&giveWay!==null){
    let yieldGap=wrap(giveWay-car.s)
    if(yieldGap<18)target*=max(0,(yieldGap-1)/17)
   }
   const sameLevel=abs(g.position.y-ty)<2.5
   const latOverlap=sameLevel&&!(of+car.wide+.35<pMinO||of-car.wide-.35>pMaxO)
   if(latOverlap&&!(onApron(t.x,t.z)&&t.z>10)){
    // Signed distance from car's front bumper to the truck's nearest face along car travel direction.
    const truckNear=dir>0?truckSMin:truckSMax
    const truckFar=dir>0?truckSMax:truckSMin
    const frontS=car.s+dir*car.long,backS=car.s-dir*car.long
    const bumperGap=wrap((truckNear-frontS)*dir+total*.5)-total*.5
    const pastTruck=wrap((backS-truckFar)*dir+total*.5)-total*.5
    if(bumperGap>=0&&bumperGap<50){
     if(bumperGap<=3.2){target=0;halt=true}
     else if(bumperGap<=3.8){target=0}
     else target=min(target,(bumperGap-3.8)/car.headway,Math.sqrt(12*(bumperGap-3.8)))
    }else if(bumperGap<0&&pastTruck<0){
     // Car body overlaps the truck span: hold still instead of driving through it.
     target=0;halt=true
    }
   }
   for(let u of cars)if(u!==car&&u.of===of){
    const d=wrap((u.s-car.s)*dir)
    const gap=d-car.long-u.long-3
    if(gap<=0){target=0;break}
    if(gap<45)target=min(target,gap/car.headway,Math.sqrt(u.curSpeed*u.curSpeed+10*gap))
   }
   car.curSpeed=halt?0:max(car.curSpeed-7*dt,min(target,car.curSpeed+car.accel*dt))
   if(car.curSpeed>0){
    const next=wrap(car.s+car.curSpeed*dir*dt),candidate=carPose(car,next)
    if((playerBox&&intersects(playerBox,candidate.box))||cars.some(u=>u!==car&&u.of===of&&intersects(u.box,candidate.box)))car.curSpeed=0
    else placeCar(car,next,candidate,true)
   }
  }
 }
 return {root,cars,animate,solids,parked,refresh,placeCar}
}
