import {gearFor} from './drivetrain.js'
import {getSuspensionFailureSeverity} from './failures.js'
import {computeWheelTyreState} from './tyres.js'
import {getSpec} from './specs.js'
import {
 WORLD_BOUNDS,ORIGIN_PAD,isOnOriginPad,ROADS,ROAD_BY_ID,PRIMARY_ROAD,GT_HIGHWAY_START_S,
 RAIL_LINE,DVC_CANAL,LANDMARKS,LANDMARK_BY_ID,DESTINATIONS,BENCHMARK_ZONES,
 BRIDGE_SPEC,CARGO_PAD,isOnCargoPad,BRIDGE_PONDS,STATION_SPEC,stPt,isOnStationForecourt,DAMODAR_RIVER_PTS,
 MAP_SIGNALS,queryRoadNetwork,sampleRoadHeight,isOnAnyPavedRoad,describeLocation,
 isRoadBlocked2D,isSameLevelRoadBlocked,isRailOrCanalBlocked2D,
 STATION_HUB,CARGO_YARD,DOWN_JOINT,isOnCargoYard,isInStationComplex
} from './worldMap.js'

export {
 WORLD_BOUNDS,ORIGIN_PAD,isOnOriginPad,ROADS,ROAD_BY_ID,PRIMARY_ROAD,RAIL_LINE,DVC_CANAL,
 LANDMARKS,LANDMARK_BY_ID,DESTINATIONS,BENCHMARK_ZONES,
 BRIDGE_SPEC,CARGO_PAD,isOnCargoPad,BRIDGE_PONDS,STATION_SPEC,stPt,isOnStationForecourt,DAMODAR_RIVER_PTS,
 queryRoadNetwork,sampleRoadHeight,isOnAnyPavedRoad,describeLocation,
 isRoadBlocked2D,isSameLevelRoadBlocked,isRailOrCanalBlocked2D,
 STATION_HUB,CARGO_YARD,DOWN_JOINT,isOnCargoYard,isInStationComplex
}

// Stage 2: Expanded 5.2 km x 3.7 km Bardhaman-inspired road network.
// Primary `pathAt` / `locate` spline follows GT Road (Garage -> Zoo -> V-Mart ->
// Bardhaman Station GT Underpass -> Khosbagan -> Curzon Gate -> Clock Tower ->
// Sripally -> Alisha Bus Stand -> Ulhas -> Sharanya Hospital on NH 19 East).
const {sin,cos,abs,max,min,PI,hypot,floor,atan2}=Math

export const length=GT_HIGHWAY_START_S
export const total=PRIMARY_ROAD?PRIMARY_ROAD.length:0
export const highwayStart=GT_HIGHWAY_START_S
export const wrap=s=>total>0?((s%total+total)%total):0
export const flyoverCenter=0

export function pathAt(st,offset=0){
 if(!PRIMARY_ROAD)return {x:offset,y:0,z:-st,yaw:0,s:st}
 return PRIMARY_ROAD.sample(st,offset)
}

export function locate(x,z){
 if(!PRIMARY_ROAD)return {s:0,offset:x}
 const r=PRIMARY_ROAD,xs=r.xs,zs=r.zs,n=r.count
 let best=0,bd=Infinity
 for(let i=0;i<n;i+=16){
  const dx=x-xs[i],dz=z-zs[i],d=dx*dx+dz*dz
  if(d<bd){bd=d;best=i}
 }
 const lo=max(0,best-20),hi=min(n-1,best+20)
 for(let i=lo;i<=hi;i++){
  const dx=x-xs[i],dz=z-zs[i],d=dx*dx+dz*dz
  if(d<bd){bd=d;best=i}
 }
 const yaw=r.yaws[best],vx=-sin(yaw),vz=-cos(yaw)
 const proj=(x-xs[best])*vx+(z-zs[best])*vz
 let s=max(0,min(total,r.ss[best]+proj)),p=r.sample(s,0)
 for(let k=0;k<3;k++){
  s=max(0,min(total,s+(x-p.x)*(-sin(p.yaw))+(z-p.z)*(-cos(p.yaw))))
  p=r.sample(s,0)
 }
 return {s,offset:(x-p.x)*cos(p.yaw)-(z-p.z)*sin(p.yaw)}
}

// Legacy helper kept for compatibility; prefers true two-level sampleRoadHeight(x, z, refY)
export function bridge(d,x=0,refY=0){
 return sampleRoadHeight(x,-d,refY)
}

// Urban traffic lights along GT Road (old Saktigarh/Palsit village beacons removed)
export const signals=MAP_SIGNALS
export const CYCLE=26
export function signalPhase(sig,clock){
 if(sig.type==='beacon')return (Math.floor(clock*2)%2)?'amber':'off'
 const t=((clock+sig.offset)%CYCLE+CYCLE)%CYCLE
 return t<14?'green':t<17?'amber':'red'
}

// Stage 2 Bardhaman landmarks (old Saktigarh/Palsit/Toll removed)
export const places=Object.freeze({
 garage:0,
 junction6:412,
 bridge:550,
 wowbiryani:1035
})

export const zones=['Potholes','Boulders','Washboard','Offset humps','Runout']
const features=[
[-1.07,3.15,.87,1.04,-.128],[1.1,5.8,.7,.9,-.088],[2.32,3,.48,.54,-.078],
[1.04,9.4,1.03,1.18,-.155],[-1.95,7.4,.52,.75,-.085],[-.97,11.5,.56,.84,-.091],[.02,13.5,.48,.57,-.065],[-1.26,16.4,1.14,.87,-.135],[1.23,16.6,.77,.91,-.102],[-.48,20.3,.95,1.12,-.079],[1.14,22,.91,1.2,-.13],[-2.16,23,.6,.79,-.121],[-1.16,25,.63,.78,-.091],
[-1.06,29.3,.59,.68,.128],[2.39,28.8,.64,.83,.22],[.89,31.3,.74,.65,.148],[-.12,33.4,.43,.75,.095],[-1.13,35,.96,.94,.185],[1.16,36.5,.54,.71,.133],[1.08,39,.84,.93,.19],[-1.1,39.18,.72,.65,.115],[-2.46,40,.55,.58,.18],[-1.02,42.2,.51,.73,.137],[1.1,43,.57,.59,.104],[.08,45,.73,.86,.115],[1.08,46.93,.79,.91,.172],[-1.1,48.24,.6,.87,.132]]
let seed=182
const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
for(let i=0;i<124;i++){
 let w=.21+rnd()*.57
 features.push([(rnd()>.5?1:-1)*(3.8+rnd()*.72),rnd()*117-14,w,w*1.3,w*(.28+.4*rnd())])
}
for(let i=0;i<58;i++)features.push([rnd()*6-3,27.6+rnd()*22,.12+.26*rnd(),.12+.27*rnd(),.03+.055*rnd()])
const bins=Array.from({length:172},(_,i)=>features.filter(a=>abs(i-22-a[1])<3))
const smooth=x=>(x=min(1,max(0,x)),x*x*(3-2*x))
export function shape(x,d){
 let h=0
 if(d>0&&d<99){
  h=.005*(sin(3*x+d*4.7)+.45*cos(x*11.3-d*6.1))*smooth(d)*smooth(99-d)
  if(d>51&&d<72){let u=d-51;h+=(.037+.009*sin(u*1.46))*sin(u*3.54+.043*u*u+.25*sin(x*1.8))*smooth(u*.8)*smooth((21-u)*.8)}
  if(d>72)for(let i=0;i<6;i++){
   let u=(d-74.8-i*3.94)/1.82
   if(abs(u)<1)h+=(i<3?.144:.186)*(.5+.5*cos(PI*u))*smooth((x*(i%2?1:-1)+.73)/1.4)*smooth(3.65-abs(x))
  }
 }
 for(let [cx,cd,w,l,y] of bins[floor(d)+22]||[]){
  let a=(x-cx)/w,b=(d-cd)/l
  if(abs(a)>1.3||abs(b)>1.3)continue
  let j=sin(a*5+b*3+cx)*.057+.034*sin(b*10-a*3+cd)
  if(y<0){let r=hypot(a,b)+j;h+=y*smooth((1-r)*3.6)*(.82+.18*smooth(1-r))+.014*smooth((.116-abs(r-1.01))/.092)}
  else h=max(h,y*max(0,min(1-.21*abs(a+.42*b)+.077*b+j,(1-max(abs(a),abs(b)*.89,abs(.77*a+.68*b),abs(.66*a-.83*b))-j)*1.76)))
 }
 return h*smooth((5.5-abs(x))*2)
}
export const grid=new Float32Array(111*1701)
let built=false
export function build(){
 if(built)return
 for(let i=0;i<=1700;i++)for(let j=0;j<=110;j++)grid[i*111+j]=shape((j-55)*.1,(i-200)*.1)
 built=true
}
export function height(x,d){
 if(abs(x)>=5.5||d<=-20||d>=150)return 0
 let u=x*10+55,v=d*10+200,i=floor(u),j=floor(v),a=u-i,b=v-j,k=j*111+i
 return a+b<1?grid[k]*(1-a-b)+grid[k+1]*a+grid[k+111]*b:grid[k+112]*(a+b-1)+grid[k+1]*(1-b)+grid[k+111]*(1-a)
}
export function ride(t,km=0){
 build()
 let cg=t.rear-t.load*t.wheelbase,w=[]
 for(let [i,z] of t.axes.entries())for(let side of [-1,1])w.push({i,z,side,a:cg-z,b:side*(i<2?1.062:.904),weight:i<2?t.load/4:(1-t.load)/(t.axes.length-2)/2,y:0,v:0,road:0})
 t.x=0;t.z=t.rear;t.yaw=0;t.speed=km/3.6
 if(km)t.gear=gearFor(t.v,km)
 return t.ride={w,cg,auto:km,y:0,p:0,r:0,vy:0,vp:0,vr:0,cab:0,tilt:0,lean:0,eye:0,vcab:0,vtilt:0,vlean:0,veye:0,travel:0,peak:0,roll:0,progress:0,trace:[],tick:0,activity:0}
}
// Attaches the same axle/cab suspension solver to a world-space rough road without resetting truck pose.
export function linkRide(t,heightAt){
 let cg=t.rear-t.load*t.wheelbase,w=[]
 for(let [i,z] of t.axes.entries())for(let side of [-1,1])w.push({i,z,side,a:cg-z,b:side*(i<2?1.062:.904),weight:i<2?t.load/4:(1-t.load)/(t.axes.length-2)/2,y:0,v:0,road:0})
 return t.ride={w,cg,link:true,heightAt,auto:0,y:0,p:0,r:0,vy:0,vp:0,vr:0,cab:0,tilt:0,lean:0,eye:0,vcab:0,vtilt:0,vlean:0,veye:0,travel:0,peak:0,roll:0,progress:0,trace:[],tick:0,activity:0}
}
function mount(q,key,target,speed,k,d,h){
 let v='v'+key
 q[v]+=h*(k*k*(target-q[key])+2*k*d*(speed-q[v]))
 q[key]+=h*q[v]
}
// A brush can turn a raised tyre without extending the suspension or
// supporting chassis weight. Integrate a short, damped spin on each side.
function brush(t,q,w,outer,inner,dt){
 // Test both tyre tracks against the pitched, rolled frame, including
 // the tread arc sampled below. A depression alone cannot drive a wheel.
 const bottom=t.lift*t.liftMax+q.y+w.a*q.p+(t.L*.512-w.z)*t.pitch
 const slope=w.side*(q.r+t.roll*.72)
 const overlap=max(outer-max(0,bottom+1.062*slope),inner-max(0,bottom+.746*slope))
 const hit=overlap>0&&t.travel!==0
 const rate=hit?22:9
 const target=hit?t.travel/(dt*t.R)*min(.32,.09+4*overlap):0
 w.brushSpeed=target+((w.brushSpeed||0)-target)*Math.exp(-rate*dt)
 if(abs(w.brushSpeed)<.01)w.brushSpeed=0
 w.brushTurn=w.brushSpeed*dt
}
// Polytropic air spring with a levelled ride height. The effective gas
// volume includes the end chambers. The bump stops limit deep compression.
function airForce(t,gap,rel){
 const k=69+22*t.payload/24000
 const height=.32,gamma=1.3
 return k*height/gamma*((height/max(.16,height-gap))**gamma-1)+5.85*rel
}
export function suspend(t,dt){
 // Filter only the load fed back into tyre deformation. Instantaneous contact
 // forces can alternate between loaded and unloaded as the rolling radius changes.
 const tyreLoadBlend=-Math.expm1(-dt/.045) // 45 ms response, independent of tick rate
 let q=t.ride,c=cos(t.yaw),s=sin(t.yaw),arm=q.cg-1.24,v=t.v
 q.progress=-t.z+t.rear*c
 // An airborne pusher is locked to the chassis. When grounded with low or zero air pressure,
 // tyres still track the road under unsprung weight while unsupported payload redistributes to axles 3 & 4.
 const raised=!v&&(t.lift||0)>.02
 const eSpec=!v?getSpec(false):null
 const liftSupportFrac=!v?(raised?0:max(0,min(1,((t.liftAir??8.5)-eSpec.liftAirSupportZeroBar)/max(.1,eSpec.liftAirSupportFullBar-eSpec.liftAirSupportZeroBar)))):1
 for(let w of q.w){
  let l=t.rear-w.z,x=t.x+w.side*1.062*c-s*l,d=-t.z+w.side*1.062*s+c*l
  let road=-1,inner=-1
  for(let i=-3;i<=3;i++){
   let a=.122*i,u=x-a*s,b=d+c*a,g=t.R-Math.sqrt(t.R*t.R-a*a)
   road=max(road,(q.heightAt?q.heightAt(u,-b):height(u,b))-g)
   if(w.i>=2)inner=max(inner,(q.heightAt?q.heightAt(u-c*w.side*.316,-(b-s*w.side*.316)):height(u-c*w.side*.316,b-s*w.side*.316))-g)
  }
  w.roadRawOuter=road;w.roadRawInner=inner
  if(raised&&w.i===2){
   w.road=max(road,inner)
   w.tyreDrop=0;w.tyreStiff=1;w.normalForce=-9.81
   w.support=0
   brush(t,q,w,road,inner,dt)
   continue
  }
  const tyreSt=computeWheelTyreState(t,{i:w.i,s:w.side},w)
  if(w.i>=2){
   const d0=tyreSt.slots[0]?.deflection||0,d1=tyreSt.slots[1]?.deflection||0
   w.road=max(road-d0,inner-d1)
   const avgP=((tyreSt.slots[0]?.pressureRatio??1)+(tyreSt.slots[1]?.pressureRatio??1))*.5
   w.tyreStiff=max(.45,min(1,.45+.55*avgP))
  }else{
   const d0=tyreSt.slots[0]?.deflection||0
   w.road=road-d0
   w.tyreStiff=max(.45,min(1,.45+.55*(tyreSt.slots[0]?.pressureRatio??1)))
  }
  w.tyreDrop=tyreSt.hubDrop
  if(!v&&w.i===2){
   w.brushSpeed=w.brushTurn=0
   w.support=w.weight*liftSupportFrac
  }else if(!v&&w.i>2){
   w.support=w.weight*(1+.5*(1-liftSupportFrac))
  }else{
   w.support=w.weight
  }
 }
 let h=dt*.5,energy=0
 let fComp=0,rComp=0,fDamp=0,rDamp=0,fCnt=0,rCnt=0,maxTrav=0
 for(let j=0;j<2;j++){
  let F=0,P=0,B=0
  for(let w of q.w){
   if(raised&&w.i===2){w.gap=w.rel=w.springForce=w.damperForce=w.bumpForce=0;continue}
   let gap=w.y-q.y-w.a*q.p-w.b*q.r,rel=w.v-q.vy-w.a*q.vp-w.b*q.vr,mu=w.i<2?.084:.115
   const rearRedist=!v&&w.i>2?(1+.5*(1-liftSupportFrac)):1
   const loadScale=1+(t.payload/24000)*(w.i<2?.12:.24*rearRedist)
   let kSpring=(v?121:90)*loadScale,cDamp=(v?8.6:6.22)*Math.sqrt(loadScale)
   const dampFailSev=getSuspensionFailureSeverity(t,'shockAbsorberFailure',w.i,w.side)
   const sprFailSev=getSuspensionFailureSeverity(t,'springFailure',w.i,w.side)
   const dampMult=dampFailSev>=.95?.08:max(.08,1-dampFailSev*.90)
   const sprMult=max(.22,1-sprFailSev*.75)
   const sprSagOffset=sprFailSev*(w.i<2?.038:.052)
   const effGap=gap-sprSagOffset
   const isLiftAxle=!v&&w.i===2
   let sF=(isLiftAxle?airForce(t,effGap,0)*liftSupportFrac:kSpring*effGap)*sprMult
   let dF=(isLiftAxle?(1.1+4.75*liftSupportFrac)*rel:cDamp*rel)*dampMult
   let bF=640*max(0,gap-.091)+420*min(0,gap+.127)
   let f=sF+dF+bF
   let n=max(-9.81*(1+mu),(v?510:430)*(w.tyreStiff??1)*(w.road-w.y)-3.4*w.v)
   w.v+=h*(n-f)/mu;w.y+=h*w.v
   const minClear=w.road-(.045+(w.tyreDrop||0)*.15)
   if(w.y<minClear){w.y=minClear;w.v=max(0,w.v)}
   if(j===1){
    w.gap=gap;w.rel=rel;w.springForce=sF;w.damperForce=dF;w.bumpForce=bF
    const previousLoad=w.normalForce??0
    w.normalForce=previousLoad+(n-previousLoad)*tyreLoadBlend
    maxTrav=max(maxTrav,abs(gap))
    if(w.i<2){fComp+=gap;fDamp+=dF;fCnt++}
    else{rComp+=gap;rDamp+=dF;rCnt++}
   }
   F+=f*w.support;P+=w.a*f*w.support;B+=w.b*f*w.support
   energy+=rel*rel*w.support*.5
   if(!q.done)q.travel=max(q.travel,abs(gap))
  }
  q.vy+=h*F;q.y+=h*q.vy;q.vp+=h*P/(t.L*.283)**2;q.p+=h*q.vp;q.vr+=h*(B/1.31-1.46*q.vr);q.r+=h*q.vr
  mount(q,'cab',q.y+q.p*arm,q.vy+q.vp*arm,v?11.3:10.2,v?.49:.4,h)
  mount(q,'tilt',q.p,q.vp,11.2,.45,h);mount(q,'lean',q.r,q.vr,10.5,.44,h)
  mount(q,'eye',q.cab,q.vcab,13.4,.55,h)
 }
 if(!v){
  t.liftContactL=!raised&&q.w[4]&&q.w[4].normalForce>-9.6
  t.liftContactR=!raised&&q.w[5]&&q.w[5].normalForce>-9.6
 }
 t.susp={
  frontCompression:(t.staticFrontSag||0)+(fCnt?fComp/fCnt:0),
  rearCompression:(t.staticRearSag||0)+(rCnt?rComp/rCnt:0),
  frontDamper:fCnt?fDamp/fCnt:0,
  rearDamper:rCnt?rDamp/rCnt:0,
  maxTravel:max(maxTrav,t.staticFrontSag||0,t.staticRearSag||0),
  raisedAxle:raised
 }
 if(raised)for(const w of q.w)if(w.i===2){
  // Match sprung position and velocity for a clean handoff on release.
  w.y=q.y+w.a*q.p+w.b*q.r
  w.v=q.vy+w.a*q.vp+w.b*q.vr
 }
 q.activity+=(Math.sqrt(energy)-q.activity)*.13
 if(!q.done){
  q.peak=max(q.peak,abs(q.cab));q.roll=max(q.roll,abs(q.lean))
  if(++q.tick%4===0){q.trace.push(q.cab);if(q.trace.length>120)q.trace.shift()}
  if(!q.link&&q.progress>=120){q.done=true;if(q.auto){q.stop=true;q.auto=0}}
 }
 if(q.stop&&!t.speed)q.stop=false
}
