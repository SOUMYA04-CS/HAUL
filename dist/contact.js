import {sampleRoadHeight} from './course.js'
const {abs,cos,sin,hypot,floor,max}=Math

// Oriented rectangles use the same local +X and +Z axes as the renderer.
export function body(x,z,yaw,w,l,y=0,height=2){
 const c=cos(yaw),s=sin(yaw)
 return {x,z,c,s,w,l,y,top:y+height,dx:abs(c)*w+abs(s)*l,dz:abs(s)*w+abs(c)*l}
}
export function truckBody(t,p=t){
 const offset=t.L/2-t.rear
 const x=p.x+offset*sin(p.yaw),z=p.z+offset*cos(p.yaw)
 const level=sampleRoadHeight(x,z,t.roadY??0)
 return body(x,z,p.yaw,1.28,t.L/2,level,3.8)
}
export function intersects(a,b){
 const x=b.x-a.x,z=b.z-a.z
 if(abs(x)>a.dx+b.dx||abs(z)>a.dz+b.dz||a.y>=b.top||b.y>=a.top)return false
 const c=abs(a.c*b.c+a.s*b.s),s=abs(a.s*b.c-a.c*b.s)
 return abs(x*a.c-z*a.s)<=a.w+c*b.w+s*b.l &&
  abs(z*a.c+x*a.s)<=a.l+s*b.w+c*b.l &&
  abs(x*b.c-z*b.s)<=b.w+c*a.w+s*a.l &&
  abs(z*b.c+x*b.s)<=b.l+s*a.w+c*a.l
}

// Register visible solids before scenery is combined into render batches.
// Painted lines, low field ridges, roofs and the bridge deck remain passable.
export function scenery(){
 const bins=new Map()
 function insert(b){
  for(let x=floor((b.x-b.dx)/12);x<=floor((b.x+b.dx)/12);x++)
   for(let z=floor((b.z-b.dz)/12);z<=floor((b.z+b.dz)/12);z++){
    const key=x+65536*z
    if(!bins.has(key))bins.set(key,[])
    bins.get(key).push(b)
   }
 }
 function capture(g){
  g.updateWorldMatrix(true,true)
  g.traverse(o=>{
   if(!o.isMesh||o.userData.deck)return
   const cylinder=o.geometry.type==='CylinderGeometry'
   if(!cylinder&&o.geometry.type!=='BoxGeometry')return
   const m=o.matrixWorld.elements
   if(cylinder&&abs(m[5])<.01)return
   const h=(abs(m[5])+(cylinder?0:abs(m[1])+abs(m[9])))/2
   const base=m[13]-h,top=m[13]+h
   if(top<.225||base>.35&&!o.userData.rail)return
   const r=cylinder?max(1,o.geometry.parameters.radiusBottom):.5
   const w=hypot(m[0],m[2])*r,l=hypot(m[8],m[10])*r
   const shape=body(m[12],m[14],Math.atan2(-m[2],m[0]),w,l,base,top-base)
   shape.support=o.userData.support
   shape.kerb=!!o.userData.rail||top<.4
   insert(shape)
  })
 }
 function hit(a){
  for(let x=floor((a.x-a.dx)/12);x<=floor((a.x+a.dx)/12);x++)
   for(let z=floor((a.z-a.dz)/12);z<=floor((a.z+a.dz)/12);z++){
    const bin=bins.get(x+65536*z)
    if(bin)for(const b of bin){
     if(b.support&&a.y>0)continue
     if(intersects(a,b))return b
    }
   }
 }
 function addBox(x,z,yaw,w,l,y,h,kerb=true){
  const shape=body(x,z,yaw,w,l,y,h)
  shape.kerb=kerb
  insert(shape)
 }
 return {capture,hit,addBox}
}
export function contact(t,old,world){
 const dx=t.x-old.x,dz=t.z-old.z
 const angle=Math.atan2(sin(t.yaw-old.yaw),cos(t.yaw-old.yaw))
 const steps=max(1,Math.ceil((hypot(dx,dz)+abs(angle)*t.L)/.22))
 const oldBox=truckBody(t,old)
 const stuckSolid=world.solids.hit(oldBox)
 const endBox=truckBody(t)
 for(let i=1;i<=steps;i++){
  const f=i/steps
  const box=truckBody(t,{x:old.x+dx*f,z:old.z+dz*f,yaw:old.yaw+angle*f})
  const solid=world.solids.hit(box)
  if(solid){
   // Never soft-lock if already grazing a barrier: allow any escape move that increases separation!
   if(stuckSolid&&(solid===stuckSolid||hypot(endBox.x-solid.x,endBox.z-solid.z)>hypot(oldBox.x-solid.x,oldBox.z-solid.z)+1e-4)){
    continue
   }
   return solid.kerb?'Road edge · kerb or rail':'Obstacle contact'
  }
  for(const car of world.cars)if(intersects(box,car.box))return 'Traffic contact'
  for(const car of world.parked)if(intersects(box,car))return 'Parked vehicle contact'
 }
}
