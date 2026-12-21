import {group,pi,both} from './parts.js'
import {board,paving,sheet as pavement} from './land.js'
import {total} from './course.js'

// The outlying depot faces the city. The road joins the inner lane tangentially
// just before the market. Keep mesh, steering assistance and collisions together.
const X=-25.5,Z=190,laneX=-2.38,blend=110,step=.25
const clamp=u=>Math.max(0,Math.min(1,u))
function centre(z){
 let u=clamp(z/blend)
 return laneX+(X-laneX)*u*u*(3-2*u)
}
function slope(z){
 let u=clamp(z/blend)
 return (X-laneX)*6*u*(1-u)/blend
}
const lengths=[0]
for(let i=1;i<=Z/step;i++){
 const z=Z-i*step
 lengths.push(lengths[i-1]+Math.hypot(step,centre(z)-centre(z+step)))
}
export const exitLength=lengths.at(-1)
export function exitPose(distance){
 let z=Z-distance
 if(distance>=exitLength)z=exitLength-distance
 else if(z<blend){
  let lo=0,hi=lengths.length-1
  while(hi-lo>1){
   let mid=(lo+hi)>>1
   if(lengths[mid]<distance)lo=mid
   else hi=mid
  }
  z=Z-step*(lo+(distance-lengths[lo])/(lengths[hi]-lengths[lo]))
 }
 return {x:centre(z),z,yaw:Math.atan(slope(z))}
}
export function guide(t,ds){
 t.exitDistance+=ds
 Object.assign(t,exitPose(t.exitDistance))
 t.curve=t.z>0&&t.z<blend?(X-laneX)*6*(1-2*t.z/blend)/(blend**2*(1+slope(t.z)**2)**1.5):0
 t.radius=t.curve?1/Math.abs(t.curve):Infinity
 t.angle=Math.atan(t.curve*t.wheelbase)
 t.ay=t.curve*t.speed*t.speed
 if(t.exitDistance>=exitLength){t.guided=false;t.s=-t.z}
}
function local(x,z){return {u:x-X,f:Z-z}}
export function onApron(x,z){
 if(z<=0||z>Z+4)return false
 const u=Math.abs(x-centre(z))
 if(z>Z-12.5)return u<3.72
 if(z>Z-29)return u<8.3
 return u<3.4
}
export function inDepot(t){return t.z>Z-29&&t.z<Z+7&&Math.abs(t.x-X)<11}
export function yieldPoint(t){
 return t.x<0&&t.z<125&&t.z>8&&Math.abs(t.x-centre(t.z))<5?total-54:null
}

export function garageDistance(x,z){
 if(z<=0||z>Z+4||Math.abs(x-centre(z))>11)return null
 const idx=Math.min(lengths.length-1,Math.max(0,Math.round((Z-z)/step)))
 return Math.max(0,exitLength-lengths[idx])
}

// Fraction of the way from the truck to the camera that is clear of the building.
function solid(p){
 const u=Math.abs(p.x-X),f=Z-p.z,y=p.y
 const side=u>5.45&&u<6.45&&f>-5.8&&f<11.2&&y<6.5
 const rear=u<6.45&&f>-5.8&&f<-5.05&&y<6.5
 const top=u<7&&f>-6.4&&f<11.3&&y>5.3&&y<6.7
 const fascia=u<6.5&&f>10.2&&f<11.3&&y>4.95&&y<6.7
 return side||rear||top||fascia
}
export function holdCamera(from,to){
 const n=200,p={}
 for(let i=1;i<=n;i++){
  for(const a of 'xyz')p[a]=from[a]+(to[a]-from[a])*i/n
  if(solid(p))return (i-1)/n
 }
 return 1
}
export function garage(root,{b,tube,batch,tree}){
 const lot=group(root),bay=group(root,X,0,Z)
 const deck=group(bay),roof=group(bay),back=group(bay)
 const navy=0x1b3447,steel=0x577183,sheet=0x9fb1ba,cream=0xf6f5e9,amber=0xffb822,orange=0xef5b24,dark=0x212631
 const concrete=paving(320,672,(ctx,w,h)=>{
  let im=ctx.createImageData(w,h),pixels=im.data
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   let p=4*(i+j*w),u=i/16-10,f=(h-j)/16-10
   let bayFloor=Math.abs(u)<6.1&&f<10.5&&f> -5.5
   let v=(bayFloor?137:173)+(Math.random()-.5)*12
   if(!bayFloor&&(i%72===0||j%96===0))v-=24
   pixels[p]=v;pixels[p+1]=v+4;pixels[p+2]=v+(bayFloor?10:4);pixels[p+3]=255
  }
  ctx.putImageData(im,0,0)
 })
 pavement(root,concrete,25,52,(i,j)=>[X-10+i*.8,0,Z+10-j*42/52])
 for(let s of both){
  b(lot,sheet,X+10*s,.77,Z-11,.25,1.54,42)
  for(let i=0;i<8;i++)b(lot,navy,X+9.98*s,.86,Z+10-i*6,.37,1.72,.32)
  b(lot,steel,X+7.6*s,.68,Z-31.9,4.8,1.36,.2)
  for(let i=0;i<6;i++)tree(lot,X+14*s,Z+9-i*8,5+i%3)
  for(let d=26;d<33;d+=3){
   tube(lot,cream,X+4.91*s,.48,Z-d,.11,.96,'y',10)
   tube(lot,orange,X+4.91*s,.68,Z-d,.117,.19,'y',10)
  }
 }
 b(lot,steel,X,.78,Z+10,20,1.56,.2)
 // A single, two-way access road. Keep the final length under the main
 // carriageway to avoid coplanar faces and preserve its through markings.
 const asphalt=paving(256,640,(ctx,w,h)=>{
  let im=ctx.createImageData(w,h),px=im.data
  for(let i=0;i<px.length;i+=4){
   let k=i/4%w,c=(k<16||k>240?143:88)+18*Math.random()
   px[i]=c;px[i+1]=c+3;px[i+2]=c+4;px[i+3]=255
  }
  ctx.putImageData(im,0,0)
  ctx.fillStyle='#efede1'
  for(let x of [19,234])ctx.fillRect(x,0,3,h)
 })
 for(let k=0;k<8;k++)pavement(root,asphalt,12,24,(i,j)=>{
  const z=(8-k-j/24)*(Z-32)/8
  return [centre(z)+(i-6)*.82,-.018,z]
 })
 for(let side of both){
  for(let j=0;j<11;j++){
   let z=150-j*11,x=centre(z)+side*5.36
   b(lot,cream,x,.42,z,.17,.84,.19)
   b(lot,dark,x,.64,z,.18,.26,.2)
   b(lot,amber,x,.64,z+.108,.14,.12,.025)
   if(j%2===0&&z>48)tree(lot,centre(z)+side*(10+j%5),z,5.4+j%3)
  }
  // Low field boundaries and standing crops beyond the approach road.
  for(let j=0;j<5;j++){
   let z=85+j*26,x=X+side*(side>0?48:41)
   let width=side>0?62:53
   b(lot,[0x95ae50,0xb0ba62,0xadc35b,0x94b563,0xbac463][j],x,-.14,z,width,.23,25.7)
   for(let k=-4;k<=4;k++)b(lot,0x79974f,x,.025,z+2.62*k,width,.08,.19)
   b(lot,0x897a46,x,.08,z-12.8,width,.2,.65)
   tree(lot,x+side*(j*9-18),z+11,5+j%3)
  }
 }
 function sign(x,z,caption){
  board(lot,caption,x,2.6,z,4.9,1.21,0,'#146159')
  for(let u of [-1.96,1.96])tube(lot,navy,x+u,1.14,z,.068,2.28)
 }
 sign(X-8.1,Z-38,'↑   GT ROAD')
 sign(centre(55)-8.2,55,'↑   GT MARKET')
 for(let d of [15,23,31,45,78,118,154]){
  let {x,z,yaw}=exitPose(d),arrow=group(lot,x,.022,z)
  arrow.rotation.y=yaw
  b(arrow,cream,0,0,.45,.24,.018,2.69)
  for(let s of both)b(arrow,cream,s*.51,0,-.42,.26,.019,1.54).rotation.y=s*.76
 }

 b(back,sheet,0,3,5.58,12.35,6,.19)
 b(back,navy,0,1,5.43,12.3,2,.15)
 b(back,orange,0,2.1,5.43,12.3,.19,.15)
 board(back,'B A Y    0 1',0,4.28,5.44,3.55,1.08,pi,'#163046')
 b(roof,navy,0,6.14,-2.65,13.34,.27,17.41)
 b(roof,sheet,0,6.34,-2.65,13.53,.17,17.65)
 for(let z of [5.3,1.45,-2.5,-6.45,-10.4]){
  b(roof,steel,0,5.87,z,12.35,.29,.23)
  for(let sign of both)b(roof,cream,sign*3.08,5.68,z,2.67,.09,.22)
 }
 b(roof,navy,0,5.68,-10.63,12.6,1.34,.46)
 b(roof,orange,0,5.03,-10.91,12.58,.105,.11)
 board(roof,'HAUL   GARAGE',.16,5.72,-10.96,5.94,1.08,pi,'#172e42')
 board(roof,'BAY  01',-4.16,5.72,-10.96,2.24,1.08,pi,'#ffb822','#172e42')
 board(roof,'EXIT    ↑    GT ROAD',0,5.63,-10.38,6.6,.99,0)
 for(let sign of both){
  let side=group(bay)
  let x=sign*6.07
  b(side,sheet,x,3,-2.52,.16,6,16.12)
  b(side,navy,x,1,-2.52,.21,2,16.12)
  b(side,orange,x,2.1,-2.52,.23,.18,16.12)
  for(let i=0;i<42;i++)b(side,steel,x,4.14,5.39-i*.386,.21,3.71,.05)
  for(let z of [5.3,1.45,-2.5,-6.45,-10.4]){
   b(side,navy,x*.96,3,z,.38,6,.38)
   b(side,amber,x*.96,.99,z,.42,1.98,.42)
   for(let i=0;i<4;i++)b(side,dark,x*.96,.25+.46*i,z,.43,.21,.43)
  }
  b(deck,amber,sign*2.22,.024,-5.2,.13,.015,19.5)
  b(deck,amber,sign*2.65,.024,-23.5,.1,.015,17)
  b(deck,navy,sign*5.55,.095,-10.89,.62,.19,.72)
  tube(deck,amber,sign*5.55,.69,-10.89,.135,1.33)
  for(let h of [.58,1.01])tube(deck,dark,sign*5.55,h,-10.89,.142,.18)
  for(let j=0;j<3;j++){
   let z=-2.6+j*1.28
   for(let k=0;k<=j+1;k++)tube(side,dark,x*.84,.195+k*.36,z,.52,.335,'y',20)
  }
  let a=x*.86
  b(side,orange,a,.76,-6.65,1.03,1.49,2.56)
  b(side,dark,a,1.56,-6.65,1.12,.12,2.69)
  for(let i=0;i<5;i++){
   b(side,navy,a,.24+i*.27,-7.94,.94,.235,.028)
   b(side,sheet,a,.27+i*.27,-7.97,.61,.04,.04)
  }
  batch(side)
 }
 b(deck,amber,0,.024,4.47,4.48,.015,.15)
 for(let part of [lot,deck,roof,back])batch(part)
 // Roof and walls stay solid; holdCamera keeps the camera from passing through them.
 return ()=>{}
}
