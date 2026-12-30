// Bardhaman OSM map foundation (5,200 m E-W x 3,800 m N-S).
// Standard compass: +X = East, -X = West, -Z = North, +Z = South.
import {
 BRIDGE_SPEC,JUNCTION6_DECK,isOnJunction6Deck,CARGO_PAD,isOnCargoPad,BRIDGE_PONDS,
 BRIDGE_LANDMARKS,BRIDGE_DESTINATIONS,
 createBardhamanBridgeRoads,
 STATION_SPEC,stPt,isOnStationForecourt,
 CITY_LANDMARKS,CITY_DESTINATIONS,DAMODAR_RIVER_PTS,createBardhamanCityRoads
} from './sections/index.js'
import {BARDHAMAN_MAP_TRANSFORM,bardhamanToGame,projectUtm45N} from './sections/bardhamanProjection.js'

const {sin,cos,abs,max,min,PI,hypot,floor,ceil,atan2}=Math

export {BARDHAMAN_MAP_TRANSFORM,bardhamanToGame,projectUtm45N,BRIDGE_SPEC,JUNCTION6_DECK,isOnJunction6Deck,CARGO_PAD,isOnCargoPad,BRIDGE_PONDS,BRIDGE_LANDMARKS,BRIDGE_DESTINATIONS,STATION_SPEC,stPt,isOnStationForecourt,CITY_LANDMARKS,CITY_DESTINATIONS,DAMODAR_RIVER_PTS}

export const WORLD_BOUNDS=Object.freeze({
 minX:-2650,maxX:2550,
 minZ:-1900,maxZ:1900,
 width:5200,height:3800,
 longestKm:5.20
})

export const ORIGIN_PAD=Object.freeze({
 x:0,z:0,halfW:30,halfL:30,width:60,height:60
})

export function isOnOriginPad(x,z,pad=0){
 return abs(x-ORIGIN_PAD.x)<=ORIGIN_PAD.halfW+pad&&abs(z-ORIGIN_PAD.z)<=ORIGIN_PAD.halfL+pad
}

function lerpAngle(a,b,f){
 let d=b-a
 while(d>PI)d-=2*PI
 while(d<-PI)d+=2*PI
 return a+d*f
}

function catmullRom(p0,p1,p2,p3,t){
 const t2=t*t,t3=t2*t
 return [
  .5*((2*p1[0])+(-p0[0]+p2[0])*t+(2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2+(-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3),
  .5*((2*p1[1])+(-p0[1]+p2[1])*t+(2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2+(-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3)
 ]
}

export function buildSpline(spec){
 const ctrl=spec.ctrl,n=ctrl.length,step=spec.step||2
 const raw=[]
 for(let i=0;i<n-1;i++){
  const p0=ctrl[max(0,i-1)],p1=ctrl[i],p2=ctrl[i+1],p3=ctrl[min(n-1,i+2)]
  const segLen=hypot(p2[0]-p1[0],p2[1]-p1[1])
  const sub=max(12,ceil(segLen/1.5))
  for(let k=0;k<(i<n-2?sub:sub+1);k++)raw.push(catmullRom(p0,p1,p2,p3,k/sub))
 }
 const cum=[0]
 for(let i=1;i<raw.length;i++)cum.push(cum[i-1]+hypot(raw[i][0]-raw[i-1][0],raw[i][1]-raw[i-1][1]))
 const length=cum[cum.length-1]
 const count=ceil(length/step)+1
 const xs=new Float32Array(count),zs=new Float32Array(count),ys=new Float32Array(count),yaws=new Float32Array(count),ss=new Float32Array(count),ws=new Float32Array(count),banks=new Float32Array(count)
 let j=0
 for(let i=0;i<count;i++){
  const sc=min(length,i*step)
  while(j<cum.length-2&&cum[j+1]<sc)j++
  const d=cum[j+1]-cum[j],f=d>1e-9?(sc-cum[j])/d:0
  xs[i]=raw[j][0]+(raw[j+1][0]-raw[j][0])*f
  zs[i]=raw[j][1]+(raw[j+1][1]-raw[j][1])*f
  ss[i]=sc
 }
 for(let i=0;i<count;i++){
  const i0=max(0,i-1),i1=min(count-1,i+1)
  yaws[i]=atan2(-(xs[i1]-xs[i0]),-(zs[i1]-zs[i0]))
  ys[i]=spec.elev?spec.elev(ss[i],length,xs[i],zs[i]):0
  ws[i]=spec.widthAt?spec.widthAt(ss[i],length):spec.width
 }
 // Smooth highway superelevation (banking slope dy/d_offset: + raises right on left turns, - raises left on right turns)
 if(spec.maxBank>0){
  const sm=(e0,e1,v)=>{const u=max(0,min(1,(v-e0)/max(1e-5,e1-e0)));return u*u*(3-2*u)}
  const rawK=new Float32Array(count)
  for(let i=1;i<count-1;i++){
   let dy=yaws[i+1]-yaws[i-1]
   while(dy>PI)dy-=2*PI
   while(dy<-PI)dy+=2*PI
   rawK[i]=dy/max(1e-4,ss[i+1]-ss[i-1])
  }
  const win=14,rng=typeof spec.bankRange==='function'?spec.bankRange(length):spec.bankRange
  const bLo=rng?rng[0]:-1e9,bHi=rng?rng[1]:1e9
  const refR=spec.bankRefR||65
  for(let i=0;i<count;i++){
   let ksum=0,wsum=0
   for(let m=max(0,i-win);m<=min(count-1,i+win);m++){
    const wt=1-abs(m-i)/(win+1)
    ksum+=rawK[m]*wt;wsum+=wt
   }
   const kSm=wsum>0?ksum/wsum:0
   const sc=ss[i],yc=ys[i]
   // Strictly flat at ground level (y < 0.7 m) & smoothly tapered across spiral transition zones
   let env=sm(.7,2.2,yc)
   if(rng)env*=sm(bLo,bLo+36,sc)*(1-sm(bHi-36,bHi,sc))
   const maxB=typeof spec.maxBankAt==='function'?spec.maxBankAt(sc,length):spec.maxBank
   banks[i]=max(-maxB,min(maxB,kSm*refR*maxB))*env
  }
 }
 function widthAt(st){
  const s=max(0,min(length,st))
  const u=s/step,i=min(count-2,floor(u)),ds=ss[i+1]-ss[i],f=ds>1e-9?(s-ss[i])/ds:0
  return ws[i]+(ws[i+1]-ws[i])*f
 }
 function halfWAt(st){return widthAt(st)*.5}
 function bankAt(st){
  const s=max(0,min(length,st))
  const u=s/step,i=min(count-2,floor(u)),ds=ss[i+1]-ss[i],f=ds>1e-9?(s-ss[i])/ds:0
  return banks[i]+(banks[i+1]-banks[i])*f
 }
 function sample(st,offset=0){
  const s=max(0,min(length,st))
  const u=s/step,i=min(count-2,floor(u)),ds=ss[i+1]-ss[i],f=ds>1e-9?(s-ss[i])/ds:0
  const x=xs[i]+(xs[i+1]-xs[i])*f
  const z=zs[i]+(zs[i+1]-zs[i])*f
  const yc=ys[i]+(ys[i+1]-ys[i])*f
  const yaw=lerpAngle(yaws[i],yaws[i+1],f)
  const bank=banks[i]+(banks[i+1]-banks[i])*f
  return {x:x+offset*cos(yaw),y:yc+offset*bank,z:z-offset*sin(yaw),yaw,s,bank}
 }
 return {
  id:spec.id,name:spec.name,kind:spec.kind,width:spec.width,halfW:spec.width*.5,
  driveable:spec.driveable!==false,elevated:!!spec.elevated,oneWay:!!spec.oneWay,
  step,count,length,xs,zs,ys,yaws,ss,ws,banks,widthAt,halfWAt,bankAt,sample
 }
}

const PROTECTED_BRIDGE_ROADS=createBardhamanBridgeRoads(buildSpline)
const PROTECTED_BY_ID=Object.fromEntries(PROTECTED_BRIDGE_ROADS.map(r=>[r.id,r]))
const CITY_ROADS=createBardhamanCityRoads(buildSpline,PROTECTED_BY_ID)
export const ROADS=Object.freeze([...PROTECTED_BRIDGE_ROADS,...CITY_ROADS])
export const ROAD_BY_ID=Object.freeze(Object.fromEntries(ROADS.map(r=>[r.id,r])))
export const PRIMARY_ROAD=ROAD_BY_ID.nh116a_bridge
export const GT_HIGHWAY_START_S=BRIDGE_SPEC.sJunction

export const RAIL_LINE=null
export const DVC_CANAL=null
export const STATION_HUB=null
export const CARGO_YARD=CARGO_PAD
export const DOWN_JOINT=null

export const LANDMARKS=Object.freeze([...BRIDGE_LANDMARKS,...CITY_LANDMARKS])
export const LANDMARK_BY_ID=Object.freeze(Object.fromEntries(LANDMARKS.map(l=>[l.id,l])))
export const DESTINATIONS=Object.freeze({...BRIDGE_DESTINATIONS,...CITY_DESTINATIONS})
export const BENCHMARK_ZONES=Object.freeze([
 {id:'bridge',name:'Bardhaman Cable-Stayed Bridge',road:'nh116a_bridge',s:440,lane:-5.0},
 {id:'nababhat',name:'Nababhat Junction (NH 19 × RT 13)',road:'route13_gt_nw',s:700,lane:-3.2},
 {id:'central',name:'Curzon Gate · Central Bardhaman',road:'gt_road_central',s:395,lane:-2.8},
 {id:'ulhas',name:'Ulhas (NH 19 East × Route 13)',road:'nh19_corridor',s:4420,lane:-4.5}
])
export const MAP_SIGNALS=Object.freeze([])

// Fast 2D spatial grid index for O(1) multi-road distance & elevation queries
const CELL=64,GX0=floor(WORLD_BOUNDS.minX/CELL)-1,GZ0=floor(WORLD_BOUNDS.minZ/CELL)-1
const GW=ceil((WORLD_BOUNDS.width+128)/CELL)+2,GH=ceil((WORLD_BOUNDS.height+128)/CELL)+2
const grid=Array.from({length:GW*GH},()=>[])
for(let rIdx=0;rIdx<ROADS.length;rIdx++){
 const rd=ROADS[rIdx]
 for(let i=0;i<rd.count;i++){
  const gx=floor(rd.xs[i]/CELL)-GX0,gz=floor(rd.zs[i]/CELL)-GZ0
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
   const cx=gx+dx,cz=gz+dz
   if(cx<0||cx>=GW||cz<0||cz>=GH)continue
   const cell=grid[cz*GW+cx]
   if(!cell.length||cell[cell.length-1].r!==rIdx||i-cell[cell.length-1].i>4){
    cell.push({r:rIdx,i})
   }
  }
 }
}

function closestOnRoad(rd,x,z,hintIdx){
 const xs=rd.xs,zs=rd.zs,n=rd.count
 let best=hintIdx,bd=Infinity
 const lo=max(0,hintIdx-14),hi=min(n-1,hintIdx+14)
 for(let i=lo;i<=hi;i++){
  const dx=x-xs[i],dz=z-zs[i],d=dx*dx+dz*dz
  if(d<bd){bd=d;best=i}
 }
 const yaw=rd.yaws[best],vx=-sin(yaw),vz=-cos(yaw)
 const maxProj=(rd.step||2)*1.5
 const proj=max(-maxProj,min(maxProj,(x-xs[best])*vx+(z-zs[best])*vz))
 const s=max(0,min(rd.length,rd.ss[best]+proj))
 const p=rd.sample(s,0)
 const lat=(x-p.x)*cos(p.yaw)-(z-p.z)*sin(p.yaw)
 const dist=hypot(x-p.x,z-p.z)
 const halfW=rd.halfWAt?rd.halfWAt(s):rd.halfW
 const bank=p.bank||0
 const latC=max(-halfW-1.2,min(halfW+1.2,lat))
 return {road:rd,s,lat,dist,y:p.y+latC*bank,yaw:p.yaw,halfW,bank}
}

export function queryRoadNetwork(x,z,refY=0){
 if(!ROADS.length)return []
 const gx=floor(x/CELL)-GX0,gz=floor(z/CELL)-GZ0
 if(gx<0||gx>=GW||gz<0||gz>=GH)return []
 const entries=grid[gz*GW+gx]
 if(!entries.length)return []
 const seen=new Map()
 for(const e of entries){
  const rd=ROADS[e.r]
  const hit=closestOnRoad(rd,x,z,e.i)
  const prev=seen.get(rd.id)
  if(!prev||hit.dist<prev.dist)seen.set(rd.id,hit)
 }
 const out=[...seen.values()]
 out.sort((a,b)=>{
  const da=abs(a.y-refY),db=abs(b.y-refY)
  if(abs(da-db)>2.0)return da-db
  return a.dist-b.dist
 })
 return out
}

export function sampleRoadHeight(x,z,refY=0){
 if(refY>3.5&&isOnJunction6Deck(x,z,1.8))return JUNCTION6_DECK.y
 const hits=queryRoadNetwork(x,z,refY)
 if(!hits.length)return 0
 let best=null,bestScore=Infinity
 for(const h of hits){
  if(h.dist>h.halfW+3.5)continue
  const dy=abs(h.y-refY)
  if(dy>4.0)continue
  const onDeck=h.dist<=h.halfW+.4
  const score=dy*4.5+(onDeck?h.dist*.25:h.dist+4)
  if(score<bestScore){bestScore=score;best=h}
 }
 return best?best.y:0
}

export function isOnAnyPavedRoad(x,z,refY=0){
 if(refY>3.5&&isOnJunction6Deck(x,z,.6))return {onRoad:true,shoulder:false,roadId:'nh116a_bridge',y:JUNCTION6_DECK.y}
 const hits=queryRoadNetwork(x,z,refY)
 for(const h of hits){
  if(abs(h.y-refY)>3.2&&h.dist>h.halfW)continue
  if(h.dist<=h.halfW+.18)return {onRoad:true,shoulder:false,roadId:h.road.id,y:h.y}
  if(h.dist<=h.halfW+2.8&&abs(h.y-refY)<2.5)return {onRoad:false,shoulder:true,roadId:h.road.id,y:h.y}
 }
 return null
}

export function isRoadBlocked2D(x,z,pad=2.5,excludeId=null){
 const hits=queryRoadNetwork(x,z,0)
 for(const h of hits){
  if(h.road.id===excludeId)continue
  if(h.dist<h.halfW+pad)return true
 }
 return false
}

export function isSameLevelRoadBlocked(x,z,y=0,pad=2.0,excludeId=null){
 const hits=queryRoadNetwork(x,z,y)
 for(const h of hits){
  if(h.road.id===excludeId)continue
  if(abs(h.y-y)>1.2)continue
  if(h.dist<h.halfW+pad)return true
 }
 return false
}

export function isRailOrCanalBlocked2D(){return false}
export function isOnCargoYard(x,z,pad=0){return isOnCargoPad(x,z,pad)}
export function isInStationComplex(){return false}

export function describeLocation(x,z,y=0){
 if(isOnCargoPad(x,z,4))return {place:'Cargo Section (50×50)',zone:'Bridge Section',landmark:LANDMARK_BY_ID.cargo||null}
 if(isOnStationForecourt(x,z,6))return {place:'Barddhaman Jn Station',zone:'Station Section',landmark:LANDMARK_BY_ID.station||null}
 for(const lm of LANDMARKS){
  if(hypot(x-lm.x,z-lm.z)<110){
   return {place:lm.name,zone:lm.zone,landmark:lm}
  }
 }
 const hits=queryRoadNetwork(x,z,y)
 if(hits.length&&hits[0].dist<hits[0].road.halfW+8){
  const rid=hits[0].road.id
  const zn=rid==='nh19_corridor'?'NH 19 Corridor':rid.startsWith('route13')||rid==='gt_road_central'?'Route 13 · GT Road':rid==='kalna_road_east'?'East Bardhaman':'Bardhaman'
  return {place:hits[0].road.name,zone:zn,landmark:null}
 }
 return {place:'Bardhaman Outskirts',zone:'Bardhaman',landmark:null}
}
