import {group,pi,both} from './parts.js'
import {board,paving,sheet as pavement} from './land.js'
import {pathAt,isRoadBlocked2D} from './course.js'

// Stage 2: HAUL Garage Bay 01 sits in the open field south-west of GT Road NW
// between Nababhat Interchange and Zoological Park, completely clear of NH 19 & GT Road West.
// The rough dirt offroad link road merges tangentially into GT Road at s=0 (-840, -910).
const originPose=pathAt(0,0)
export const GARAGE_ORIGIN=Object.freeze({x:originPose.x,z:originPose.z,yaw:originPose.yaw})
const cG=Math.cos(originPose.yaw),sG=Math.sin(originPose.yaw)

export function localToWorld(lx,lz){
 return {
  x:originPose.x+lx*cG+lz*sG,
  z:originPose.z-lx*sG+lz*cG
 }
}
export function worldToLocal(wx,wz){
 const dx=wx-originPose.x,dz=wz-originPose.z
 return {
  x:dx*cG-dz*sG,
  z:dx*sG+dz*cG
 }
}

const X=82.0,Z=165.0,laneX=-2.38,blend=120.0,step=.25
const clamp=u=>Math.max(0,Math.min(1,u))
function centre(z){
 const u=clamp(z/blend)
 return laneX+(X-laneX)*u*u*(3-2*u)
}
function slope(z){
 const u=clamp(z/blend)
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
   const mid=(lo+hi)>>1
   if(lengths[mid]<distance)lo=mid
   else hi=mid
  }
  z=Z-step*(lo+(distance-lengths[lo])/(lengths[hi]-lengths[lo]))
 }
 const w=localToWorld(centre(z),z)
 return {x:w.x,z:w.z,yaw:originPose.yaw+Math.atan(slope(z))}
}
export function guide(t,ds){
 t.exitDistance+=ds
 const pose=exitPose(t.exitDistance)
 Object.assign(t,pose)
 const loc=worldToLocal(t.x,t.z)
 t.curve=loc.z>0&&loc.z<blend?(X-laneX)*6*(1-2*loc.z/blend)/(blend**2*(1+slope(loc.z)**2)**1.5):0
 t.radius=t.curve?1/Math.abs(t.curve):Infinity
 t.angle=Math.atan(t.curve*t.wheelbase)
 t.ay=t.curve*t.speed*t.speed
 if(t.exitDistance>=exitLength){t.guided=false;t.s=Math.max(0,-loc.z)}
}
export function onApron(wx,wz){
 const {x,z}=worldToLocal(wx,wz)
 if(z<=0||z>Z+4)return false
 const u=Math.abs(x-centre(z))
 if(z>Z-12.5)return u<4.6
 if(z>Z-29)return u<8.3
 return u<4.75
}
const linkEnd=Z-32
export function onLinkRoad(wx,wz){
 const {x,z}=worldToLocal(wx,wz)
 return z>0&&z<=linkEnd+4&&Math.abs(x-centre(z))<5.6
}
export function inDepot(t){
 const {x,z}=worldToLocal(t.x,t.z)
 return z>Z-29&&z<Z+7&&Math.abs(x-X)<11
}
export function yieldPoint(t){
 const {x,z}=worldToLocal(t.x,t.z)
 return z<110&&z>8&&Math.abs(x-centre(z))<5?-40:null
}
export function garageDistance(wx,wz){
 const {x,z}=worldToLocal(wx,wz)
 if(z<=0||z>Z+4||Math.abs(x-centre(z))>11)return null
 const idx=Math.min(lengths.length-1,Math.max(0,Math.round((Z-z)/step)))
 return Math.max(0,exitLength-lengths[idx])
}

const {sin,cos,abs,max,min,PI,hypot,floor}=Math
const smooth=x=>(x=min(1,max(0,x)),x*x*(3-2*x))
const linkFeatures=[
 [-1.1,10,.9,1.1,-.13],[1.05,13.5,.75,.95,-.095],[2.3,11.5,.5,.58,-.082],
 [.95,18,1.05,1.2,-.155],[-1.95,16.5,.55,.8,-.09],[-.9,21.5,.6,.9,-.1],
 [.05,24,.5,.62,-.07],[-1.25,27.5,1.15,.9,-.14],[1.2,28,.8,.95,-.108],
 [-.45,32,.95,1.15,-.085],[1.1,34.5,.95,1.25,-.135],[-2.1,36,.62,.82,-.122],
 [-1.05,41.5,.62,.72,.13],[2.2,42.5,.66,.84,.2],[.9,45.5,.76,.68,.15],
 [-.15,48,.45,.76,.098],[-1.15,50.5,.96,.94,.182],[1.15,53,.56,.74,.138],
 [1.05,56.5,.86,.94,.192],[-1.12,58.5,.74,.68,.12],[-2.35,60,.58,.62,.175],
 [-1.0,63.5,.55,.76,.14],[1.08,66,.6,.64,.11],[.1,68.5,.76,.88,.12],
 [-1.1,98,.82,.9,-.115],[1.1,102,.85,.95,-.128],[-.2,106,.6,.74,-.088]
]
let lSeed=417
const lRnd=()=>((lSeed=Math.imul(lSeed,1664525)+1013904223>>>0)/4294967296)
for(let i=0;i<84;i++){
 const w=.22+lRnd()*.48
 linkFeatures.push([(lRnd()>.5?1:-1)*(3.65+lRnd()*.75),6+lRnd()*102,w,w*1.28,Math.min(.28,w*(.24+.32*lRnd()))])
}
for(let i=0;i<44;i++)linkFeatures.push([lRnd()*5.8-2.9,40+lRnd()*28,.13+.25*lRnd(),.13+.26*lRnd(),.032+.055*lRnd()])
const linkBins=Array.from({length:142},(_,i)=>linkFeatures.filter(a=>abs(i-3-a[1])<3))
function rawLinkHeight(u,d){
 if(d<=0||d>=linkEnd||abs(u)>=4.92)return 0
 const gtClear=smooth((linkEnd-d-4)/10)
 if(gtClear<=0)return 0
 let h=.005*(sin(3*u+d*4.5)+.45*cos(u*10.7-d*5.9))*smooth(d/4)*gtClear
 if(d>71&&d<92){
  const w=d-71
  h+=(.035+.008*sin(w*1.4))*sin(w*3.4+.038*w*w+.22*sin(u*1.7))*smooth(w*.7)*smooth((21-w)*.7)
 }
 if(d>92&&d<114)for(let i=0;i<4;i++){
  const k=(d-95-i*4.4)/1.75
  if(abs(k)<1)h+=(i<2?.136:.168)*(.5+.5*cos(PI*k))*smooth((u*(i%2?1:-1)+.73)/1.4)*smooth(3.55-abs(u))
 }
 for(const [cu,cd,w,l,y] of linkBins[floor(d)+3]||[]){
  const a=(u-cu)/w,b=(d-cd)/l
  if(abs(a)>1.3||abs(b)>1.3)continue
  const j=sin(a*5+b*3+cu)*.057+.034*sin(b*10-a*3+cd)
  if(y<0){const r=hypot(a,b)+j;h+=y*smooth((1-r)*3.6)*(.82+.18*smooth(1-r))+.014*smooth((.116-abs(r-1.01))/.092)}
  else h=max(h,y*max(0,min(1-.21*abs(a+.42*b)+.077*b+j,(1-max(abs(a),abs(b)*.89,abs(.77*a+.68*b),abs(.66*a-.83*b))-j)*1.76)))
 }
 return h*smooth((4.92-abs(u))*1.8)*smooth(d/5)*gtClear
}
const linkCols=51,linkRows=535,linkGrid=new Float32Array(linkCols*linkRows)
for(let j=0;j<linkRows;j++)for(let i=0;i<linkCols;i++)linkGrid[j*linkCols+i]=rawLinkHeight((i-25)*.2,j*.25)
function linkGridAt(u,d){
 if(abs(u)>=4.92||d<=0||d>=linkEnd)return 0
 const fu=u*5+25,fd=d*4,i=min(linkCols-2,max(0,floor(fu))),j=min(linkRows-2,max(0,floor(fd)))
 const a=fu-i,b=fd-j,k=j*linkCols+i
 return a+b<1?linkGrid[k]*(1-a-b)+linkGrid[k+1]*a+linkGrid[k+linkCols]*b:linkGrid[k+linkCols+1]*(a+b-1)+linkGrid[k+1]*(1-b)+linkGrid[k+linkCols]*(1-a)
}
export function linkHeight(wx,wz){
 const {x,z}=worldToLocal(wx,wz)
 if(z<=8||z>=linkEnd)return 0
 return linkGridAt(x-centre(z),linkEnd-z)
}
export function isOnGarageDirt(wx,wz){
 const {x,z}=worldToLocal(wx,wz)
 return z>8&&z<linkEnd&&Math.abs(x-centre(z))<5.2
}
export function isNearGarageZone(wx,wz,pad=10){
 const {x,z}=worldToLocal(wx,wz)
 if(z>=Z-36-pad&&z<=Z+18+pad&&Math.abs(x-X)<14+pad)return true
 if(z>=-6&&z<=linkEnd+8&&Math.abs(x-centre(z))<6.5+pad)return true
 return false
}

function solid(p){
 const loc=worldToLocal(p.x,p.z)
 const u=Math.abs(loc.x-X),f=Z-loc.z,y=p.y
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
 const anchor=group(root,originPose.x,0,originPose.z)
 anchor.rotation.y=originPose.yaw
 const lot=group(anchor),bay=group(anchor,X,0,Z)
 const deck=group(bay),roof=group(bay),back=group(bay)
 const navy=0x1b3447,steel=0x577183,sheet=0x9fb1ba,cream=0xf6f5e9,amber=0xffb822,orange=0xef5b24,dark=0x212631
 const concrete=paving(320,672,(ctx,w,h)=>{
  const im=ctx.createImageData(w,h),pixels=im.data
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const p=4*(i+j*w),u=i/16-10,f=(h-j)/16-10
   const bayFloor=Math.abs(u)<6.1&&f<10.5&&f>-5.5
   let v=(bayFloor?137:173)+(Math.random()-.5)*12
   if(!bayFloor&&(i%72===0||j%96===0))v-=24
   pixels[p]=v;pixels[p+1]=v+4;pixels[p+2]=v+(bayFloor?10:4);pixels[p+3]=255
  }
  ctx.putImageData(im,0,0)
 })
 pavement(anchor,concrete,20,40,(i,j)=>[X-10+i,0,Z+10-j*42/40])
 for(const s of both){
  b(lot,sheet,X+10*s,.77,Z-11,.25,1.54,42)
  for(let i=0;i<8;i++)b(lot,navy,X+9.98*s,.86,Z+10-i*6,.37,1.72,.32)
  b(lot,steel,X+7.6*s,.68,Z-31.9,4.8,1.36,.2)
  if(tree)for(let i=0;i<5;i++)tree(lot,X+14*s,Z+9-i*9,5.5+i%3)
  for(let d=26;d<33;d+=3){
   tube(lot,cream,X+4.91*s,.48,Z-d,.11,.96,'y',10)
   tube(lot,orange,X+4.91*s,.68,Z-d,.117,.19,'y',10)
  }
 }
 b(lot,steel,X,.78,Z+10,20,1.56,.2)
 const segs=6,segLen=linkEnd/segs
 for(let k=0;k<segs;k++){
  const d0=k*segLen
  const roughMat=paving(256,256,(ctx,w,h)=>{
   const im=ctx.createImageData(w,h),px=im.data
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i/(w-1)-.5)*9.84,a=abs(u),d=d0+(1-j/(h-1))*segLen
    const y=linkGridAt(u,d),n1=Math.random()-.5
    const slope=(linkGridAt(u+.06,d)-linkGridAt(u-.06,d)-linkGridAt(u,d+.06)+linkGridAt(u,d-.06))*6.5
    const patch=sin(u*1.1+d*.19)*.5+sin(d*.43-u*1.7)*.3+cos(u*2.8+d*.81)*.2
    const rut=Math.exp(-(((abs(u)-1.06)/.62)**2))*(.65+.35*sin(d*.55+u*2))
    const edgeNoise=sin(d*.38+u*.9)*.28+cos(d*.85)*.16
    const grass=Math.min(1,Math.max(0,(a-3.7+edgeNoise)/.95))
    let r=146+patch*16-rut*24+n1*22,g=114+patch*12-rut*19+n1*18,bCol=76+patch*9-rut*14+n1*14
    const dust=Math.min(1,Math.max(0,(a-2.35+edgeNoise*.6)/1.35))
    r+=dust*24;g+=dust*20;bCol+=dust*12
    if(y<-.01){
     const depth=Math.min(1,abs(y)/.12),wet=Math.min(1,Math.max(0,(abs(y)-.055)/.065))
     r=r*(1-depth*.62)+46*depth*.62-wet*8;g=g*(1-depth*.64)+34*depth*.64-wet*6;bCol=bCol*(1-depth*.66)+22*depth*.66+wet*6
    }else if(y>.022){
     const rock=Math.min(1,(y-.022)/.12),speckle=sin(u*19+d*15)*.5+n1*.8
     r=r*(1-rock*.58)+(148+speckle*18)*rock*.58;g=g*(1-rock*.58)+(134+speckle*15)*rock*.58;bCol=bCol*(1-rock*.58)+(112+speckle*13)*rock*.58
    }
    if(grass>0){
     const gr=116+n1*16+patch*10,gg=132+n1*18+patch*12,gb=70+n1*10
     r=r*(1-grass)+gr*grass;g=g*(1-grass)+gg*grass;bCol=bCol*(1-grass)+gb*grass
    }
    const scale=min(1.42,max(.36,1+slope))
    const p=4*(j*w+i)
    px[p]=min(255,max(0,r*scale));px[p+1]=min(255,max(0,g*scale));px[p+2]=min(255,max(0,bCol*scale));px[p+3]=255
   }
   ctx.putImageData(im,0,0)
  })
  const patch=pavement(anchor,roughMat,26,38,(i,j)=>{
   const d=d0+j/38*segLen,z=linkEnd-d,u=(i/26-.5)*9.84
   const lx=centre(z)+u,wp=localToWorld(lx,z)
   const onPaved=isRoadBlocked2D(wp.x,wp.z,.35)
   const nearPaved=!onPaved&&isRoadBlocked2D(wp.x,wp.z,2.4)
   const h=onPaved?-.055:nearPaved?(linkGridAt(u,d)*.25-.02):(linkGridAt(u,d)+(z<12?-.03*(12-z)/12:0))
   return [lx,h,z]
  })
  patch.userData.roughLink=true
 }
 for(const side of both){
  for(let j=0;j<10;j++){
   const z=linkEnd-8-j*11,x=centre(z)+side*5.36
   const wp=localToWorld(x,z)
   if(isRoadBlocked2D(wp.x,wp.z,1.8))continue
   b(lot,cream,x,.42,z,.17,.84,.19)
   b(lot,dark,x,.64,z,.18,.26,.2)
   b(lot,amber,x,.64,z+.108,.14,.12,.025)
  }
 }
 function sign(x,z,caption,bg='#146159',fg='#fff'){
  board(lot,caption,x,2.6,z,4.9,1.21,0,bg,fg)
  for(const u of [-1.96,1.96])tube(lot,navy,x+u,1.14,z,.068,2.28)
 }
 sign(X-8.1,Z-38,'↑   GT ROAD')
 sign(X+8.1,Z-36,'OFFROAD · DIRT','#f2b705','#171e26')
 sign(centre(45)-8.2,45,'↑   BARDHAMAN CITY')

 b(back,sheet,0,3,5.58,12.35,6,.19)
 b(back,navy,0,1,5.43,12.3,2,.15)
 b(back,orange,0,2.1,5.43,12.3,.19,.15)
 board(back,'B A Y    0 1',0,4.28,5.44,3.55,1.08,pi,'#163046')
 b(roof,navy,0,6.14,-2.65,13.34,.27,17.41)
 b(roof,sheet,0,6.34,-2.65,13.53,.17,17.65)
 for(const z of [5.3,1.45,-2.5,-6.45]){
  b(roof,steel,0,5.87,z,12.35,.29,.23)
  for(const s of both)b(roof,cream,s*3.08,5.68,z,2.67,.09,.22)
 }
 b(roof,navy,0,5.68,-10.63,12.6,1.34,.46)
 b(roof,orange,0,5.03,-10.91,12.58,.105,.11)
 board(roof,'HAUL   GARAGE',.16,5.72,-10.96,5.94,1.08,pi,'#172e42')
 board(roof,'BAY  01',-4.16,5.72,-10.96,2.24,1.08,pi,'#ffb822','#172e42')
 board(roof,'EXIT    ↑    GT ROAD',0,5.56,-10.36,6.4,.84,0)
 for(const sign of both){
  const side=group(bay),x=sign*6.07
  b(side,sheet,x,3,-2.52,.16,6,16.12)
  b(side,navy,x,1,-2.52,.21,2,16.12)
  b(side,orange,x,2.1,-2.52,.23,.18,16.12)
  for(let z of [5.3,1.45,-2.5,-6.45,-10.4]){
   b(side,navy,x*.96,3,z,.38,6,.38)
   b(side,amber,x*.96,.99,z,.42,1.98,.42)
  }
  b(deck,amber,sign*2.22,.024,-5.2,.13,.015,19.5)
  b(deck,amber,sign*2.65,.024,-23.5,.1,.015,17)
  b(deck,navy,sign*5.55,.095,-10.89,.62,.19,.72)
  tube(deck,amber,sign*5.55,.69,-10.89,.135,1.33)
  batch(side)
 }
 b(deck,amber,0,.024,4.47,4.48,.015,.15)
 for(const part of [lot,deck,roof,back])batch(part)
 return anchor
}
