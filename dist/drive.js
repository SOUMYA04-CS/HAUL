import {axleOverloaded} from './physics.js'
import {contact} from './contact.js'
import {settleGrip} from './grip.js'
import {gearFor,isClutchDisengaged} from './drivetrain.js'
import {canCrankStarter,triggerStartupAnimations,clearStartupAnimations} from './electrical.js'
import {recordStarterAttempt,recordVehicleImpact} from './failure-risk.js'
import {isFailureActive} from './failures.js'
import {computeTruckTyreStates,applyTruckTyreDeformation} from './tyres.js'
import {exitPose,exitLength,guide,onApron,onLinkRoad,linkHeight,inDepot,worldToLocal} from './garage.js'
import {pathAt,total,highwayStart,locate,sampleRoadHeight,ROAD_BY_ID,DESTINATIONS,describeLocation,zones,ride,linkRide} from './course.js'
import {T,pi} from './parts.js'
import {roughRoad} from './land.js'
import {cityWorld} from './city.js'
import {classifySurface} from './dust.js'
const {min,max,abs,cos,sin,atan,round}=Math
const $=id=>document.getElementById(id)
export let mode='flat',city,lane
export function choose(n,scene,gpu){
 mode=n;document.body.dataset.mode=n
 if(n==='town'&&!city)city=cityWorld(scene,gpu)
 if(n==='lane'&&!lane)lane=roughRoad(scene)
 if(city)city.root.visible=n==='town'
 if(lane)lane.root.visible=n==='lane'
 scene.userData.extra=n!=='flat'
 scene.fog=n==='town'?new T.Fog(0xcdd6cc,140,480):null
 $('floor').dataset.city=n==='town'?'1':''
 for(let name of ['town','flat','lane']){
  const el=$(name)
  if(el){el.classList.toggle('active',name===n);el.setAttribute('aria-pressed',name===n)}
 }
}
export function spawn(t,auto=false){
 t.auto=0;t.stop=false
 if(mode==='lane')ride(t,auto?+$('pace').value:0)
 if(mode==='town'){
  const loc=$('destination').value||'garage'
  t.station=false;t.roadY=0
  if(loc==='spawn'){
   Object.assign(t,{x:0,z:0,yaw:0,roadY:0,speed:0,ignition:'off',acc:false,rpm:0,crank:0,guided:false,exitDistance:0,s:0,remaining:0,handbrake:true,springBrake:true,parkAirReleased:false,handbrakeAnim:1,handbrakeWarn:0,hbPrompted:false,hbNoticeCd:0});clearStartupAnimations(t)
   if(t.handbrakePivot)t.handbrakePivot.rotation.x=.56
   return
  }
  if(loc==='garage'){
   Object.assign(t,exitPose(0),{speed:0,roadY:0,ignition:'off',acc:false,rpm:0,crank:0,guided:false,exitDistance:0,s:0,remaining:total-40,handbrake:true,springBrake:true,parkAirReleased:false,handbrakeAnim:1,handbrakeWarn:0,hbPrompted:false,hbNoticeCd:0});clearStartupAnimations(t)
   if(t.handbrakePivot)t.handbrakePivot.rotation.x=.56
   linkRide(t,linkHeight)
   return
  }
  const dest=DESTINATIONS[loc]
  if(dest&&ROAD_BY_ID[dest.road]){
   const rd=ROAD_BY_ID[dest.road],p=rd.sample(dest.s,dest.lane??-2.38)
   Object.assign(t,{x:p.x,z:p.z,yaw:p.yaw,roadY:p.y})
   t.s=dest.road==='nh116a_bridge'?dest.s:0
   t._spawnRoad=dest.road
  }else if(dest&&Number.isFinite(dest.x)&&Number.isFinite(dest.z)){
   Object.assign(t,{x:dest.x,z:dest.z,yaw:dest.yaw||0,roadY:0,s:0})
  }else{
   const sVal=Number.isFinite(+loc)?+loc:0
   const p=pathAt(sVal,-2.38)
   Object.assign(t,{x:p.x,z:p.z,yaw:p.yaw,roadY:p.y})
   t.s=sVal;t._spawnRoad='gt_main'
  }
  if(auto){t.auto=40;t.speed=demoSpeed(t);t.gear=gearFor(t.v,t.speed*3.6);t.remaining=max(0,total-40-t.s)}
 }
}
export function demoExit(t){
 if(axleOverloaded(t)||!inDepot(t)||t.trip>.01||t.ignition!=='running')return false
 t.handbrake=false;t.handbrakeWarn=0;t.hbPrompted=false;t.hbNoticeCd=0
 t.guided=true;t.auto=36;t.dir=1;t.gear=gearFor(t.v,36);t.stop=false
 return true
}
let ignitionSequence=0
export function ignite(t){
 if(t.rolled){
  t.startBlocked='Truck rolled over · Press R to reset'
  return false
 }
 if(t.ignition!=='off'&&t.ignition!=='stalled')return false
 if(t.engineSeized||isFailureActive(t,'engineBreakdown')){
  t.startBlocked=t.engineSeized?'Engine seized · Service truck to repair':'Engine breakdown · Repair engine before restarting'
  return false
 }
 if(t.ignition==='stalled'&&t.manualClutch&&t.gear>0&&!isClutchDisengaged(t)){
  t.startBlocked='Press clutch or select Neutral to restart'
  return false
 }
 const check=canCrankStarter(t)
 if(!check.ok){
  if(check.state==='click'||check.state==='overheated')recordStarterAttempt(t,.65)
  t.startBlocked=check.reason
  return false
 }
 recordStarterAttempt(t,1.0)
 const fromOff=t.ignition==='off'
 const wasAcc=!!t.acc
 t.startBlocked='';t.starterFailed='';t.starterCrankTime=0
 t.acc=true;t.stalled=false;t.ignition='starting';t.crank=0
 t.ignitionSequence=++ignitionSequence;t.startupElapsed=0;t.startupFlareAge=null
 if(fromOff)triggerStartupAnimations(t,{sweep:true,boot:!wasAcc,forceBoot:!wasAcc})
 return true
}
// Slow the demo for the same lights as the AI cars. Track the cab nose,
// not the rear axle, and clear the junction if already over the stop line.
function demoSpeed(t){
 const cruise=t.auto/3.6
 if(t.station||t.guided)return cruise
 for(const light of (city?.signals||[])){
  if((light.sig.road&&light.sig.road!=='gt_main')||light.sig.type!=='traffic'||light.phase==='green')continue
  const gap=light.sig.s-t.s-t.rear
  if(gap<=0||gap>52)continue
  if(light.phase==='amber'&&t.speed>4&&gap<t.speed*t.speed/7.6+5.2)continue
  return min(cruise,Math.sqrt(5.6*max(0,gap-5.2)))
 }
 return cruise
}
// Track accelerate-while-handbrake-engaged warnings (popup message + dashboard tablet display).
export function checkHandbrakeAccelerate(t,gas,dt){
 if((t.handbrakeWarn||0)>0)t.handbrakeWarn=max(0,t.handbrakeWarn-dt)
 if((t.hbNoticeCd||0)>0)t.hbNoticeCd=max(0,t.hbNoticeCd-dt)
 if(!t.handbrake){t.handbrakeWarn=0;t.hbPrompted=false;t.hbNoticeCd=0;return ''}
 const blocked=t.ignition==='running'&&!t.auto&&!t.ride?.auto
 if(blocked&&gas>.05){
  t.handbrakeWarn=3.2
  if(!t.hbPrompted||t.hbNoticeCd<=0){
   t.hbPrompted=true
   t.hbNoticeCd=2.0
   return 'Handbrake engaged! Disable handbrake (Press Y or Park lever)'
  }
 }else if(gas<=.05){
  t.hbPrompted=false
  t.hbNoticeCd=0
 }
 return ''
}
export function before(t,input){
 t._surfaceMode=mode
 t.surface=classifySurface(t.x,t.z,mode,t.roadY||0)
 t.grade=mode==='town'?(sampleRoadHeight(t.x-sin(t.yaw),t.z-cos(t.yaw),t.roadY||0)-sampleRoadHeight(t.x+sin(t.yaw),t.z+cos(t.yaw),t.roadY||0))*.5:0
 if(t.ignition==='off'&&abs(t.speed)<.01&&abs(t.grade)<.004)return {gas:0,steer:0,brake:input.brake||0,clutch:input.clutch||0}
 if(t.ignition!=='running')return {...input,gas:0}

 if(input.gas>.09||input.brake>.06||abs(input.steer)>.05){
  if(t.ride){t.ride.stop=false;t.ride.auto=0}
  t.auto=0;t.stop=false;t.guided=false
 }
 t.demoSpeed=mode==='town'&&t.auto?demoSpeed(t):null
 if(t.stop){input={gas:0,steer:0,brake:.56};if(!t.speed)t.stop=false}
 return input
}
export function move(t,old,dt){
 if(mode!=='town')return
 if(onLinkRoad(t.x,t.z)&&!t.ride)linkRide(t,linkHeight)
 else if(t.ride?.link&&!inDepot(t)&&!onApron(t.x,t.z)&&!onLinkRoad(t.x,t.z)&&((t.roadY||0)>.25||(worldToLocal(t.x,t.z).z<-20&&t.ride.activity<.002)))t.ride=null
 if(!dt)city.animate(0,t)
 if(t.guided){
  if(!t.travel){city.animate(dt,t);return}
  old.exitDistance=t.exitDistance
  guide(t,t.travel)
  t.yawRate=t.curve*t.speed;t.sideSpeed=t.yawRate*t.load*t.wheelbase;t.slip=""
 }else if(t.auto){
  if(t.station){
   if(t.z<-301){t.stop=true;t.auto=0}
  }else{
   const p0=pathAt(t.s,-2.38),p1=pathAt(min(total,t.s+t.travel),-2.38)
   const ds=max(0,t.travel)
   t.s=min(total-30,t.s+ds);t.remaining-=ds
   Object.assign(t,pathAt(t.s,-2.38))
   const dYaw=Math.atan2(sin(p1.yaw-p0.yaw),cos(p1.yaw-p0.yaw))
   t.curve=ds>1e-4?dYaw/ds:0;t.angle=atan(t.curve*t.wheelbase);t.ay=t.curve*t.speed*t.speed
   t.yawRate=t.curve*t.speed;t.sideSpeed=t.yawRate*t.load*t.wheelbase;t.slip=""
   if(t.remaining<=0||t.s>=total-32){t.stop=true;t.auto=0}
  }
 }
 let warning
 if(t.travel){
  warning=contact(t,old,city)
  if(warning){
   const hitSpd=abs(t.speed||0)
   if(hitSpd>1.5)recordVehicleImpact(t,min(1,max(.18,(hitSpd-1.5)/10)))
   settleGrip(t)
   t.trip=Math.max(0,t.trip-abs(t.travel));t.wheel+=t.travel/t.R
   Object.assign(t,old,{speed:0,travel:0,pedal:0,auto:0,guided:false,record:null})
  }
 }
 if(dt)city.animate(dt,t)
 if(warning)return warning+' · reverse or steer away'
}
export function place(t){
 let q=t.ride,f=t.frame,c=t.cab
 const refY=t.roadY||0
 const centerY=mode==='town'?sampleRoadHeight(t.x,t.z,refY):0
 const fx=t.x-sin(t.yaw)*t.rear,fz=t.z-cos(t.yaw)*t.rear
 const bx=t.x+sin(t.yaw)*(t.L-t.rear),bz=t.z+cos(t.yaw)*(t.L-t.rear)
 const rawFront=mode==='town'?sampleRoadHeight(fx,fz,centerY):0
 const rawBack=mode==='town'?sampleRoadHeight(bx,bz,centerY):0
 const front=(centerY>.5&&abs(rawFront-centerY)>2.4)?centerY:rawFront
 const back=(centerY>.5&&abs(rawBack-centerY)>2.4)?centerY:rawBack
 const roadY=back+(front-back)*(t.L-t.rear)/t.L
 t.roadY=roadY
 // Sample left & right wheel-track heights so the truck chassis tilts cleanly into banked curves!
 let roadRoll=0
 if(mode==='town'&&centerY>.4){
  const halfT=1.15
  const lx=t.x-cos(t.yaw)*halfT,lz=t.z+sin(t.yaw)*halfT
  const rx=t.x+cos(t.yaw)*halfT,rz=t.z-sin(t.yaw)*halfT
  const rawL=sampleRoadHeight(lx,lz,centerY),rawR=sampleRoadHeight(rx,rz,centerY)
  if(abs(rawL-centerY)<1.0&&abs(rawR-centerY)<1.0)roadRoll=atan((rawR-rawL)/(halfT*2))
 }
 t.roadRoll=roadRoll
 const rollTilt=t.rolled?t.roll:0
 t.root.rotation.set(atan((front-back)/t.L),t.yaw,roadRoll+rollTilt*.82,'YXZ')
 t.root.position.y=roadY+(rollTilt?Math.sin(abs(rollTilt))*0.62:0)
 t.root.updateMatrix()
 const staticSag=t.staticSag||0
 f.position.y=1.1-staticSag+(q?q.y+(q.cg-t.L*.512)*q.p:0)
 if(q){
  f.rotation.x+=q.p;f.rotation.z+=q.r
  c.position.y+=q.cab-q.y-(q.cg-1.24)*q.p;c.rotation.x+=q.tilt-q.p;c.rotation.z+=q.lean-q.r
 }
 computeTruckTyreStates(t)
 for(let [i,w] of t.wheels.entries()){
  if(!t.v&&w.i===2&&t.lift>.02){
   w.guard.position.y=.018*t.lift;w.pivot.rotation.z=0
   w.pivot.position.y=t.R+t.lift*t.liftMax
   if(w.beam){w.beam.position.y=w.pivot.position.y;w.beam.rotation.z=0}
   continue
  }
  const isInner=(t.ay>0&&w.s>0)||(t.ay<0&&w.s<0)
  const liftOff=!t.rolled&&isInner?(t.innerLift||0):0
  const drop=liftOff>0?0:(w.tyreDrop||0)
  const pairL=t.wheels[i&~1],pairR=t.wheels[i|1]
  const dL=pairL?.tyreDrop||0,dR=pairR?.tyreDrop||0
  w.guard.position.y=q?q.w[i].y-min(t.v?.024:.052,max(-.105,q.w[i].y-q.y-q.w[i].a*q.p-q.w[i].b*q.r)):-drop*.65
  w.pivot.position.y=t.R+(q?q.w[i].y:-drop)+liftOff
  w.pivot.rotation.z=q?atan((q.w[i|1].y-q.w[i&~1].y)/2.124):(pairL&&pairR?atan((dL-dR)/2.124):0)
  if(w.beam){
   w.beam.position.y=t.R+(q?(q.w[i].y+q.w[i+1].y)*.5:-(dL+dR)*.5)
   w.beam.rotation.z=w.pivot.rotation.z
  }
 }
 applyTruckTyreDeformation(t)
 // Resolve the air spring endpoints after posing the beam.
 t.updateLiftAxle?.()
 for(let obj of t.origin.children)if(obj.userData.floor)obj.visible=mode==='flat'
}
export function readings(t){
 if(mode==='flat')return
 let q=t.ride,running=!!(q?.auto||t.auto),off=t.ignition!=='running'
 $('tour').classList.toggle('ignite',off)
 $('tour').disabled=t.ignition==='starting'
 if(t.ignition==='empty'){
  $('tour').textContent='Reset · 30 L';$('tour').disabled=false
  $('tour').title='Reset truck and restore 30 L'
  $('where').textContent='Out of fuel';$('metres').textContent='Reset (R)'
  $('fill').style.width='0%'
  return
 }
 $('tour').title=off?'Start engine (` / ~)':'Start or stop demo (P)'
 if(off){
  $('tour').textContent=t.ignition==='off'?'Start engine':t.ignition==='stalled'?'Restart engine':'Starting…'
  $('where').textContent=t.ignition==='stalled'?'Engine stalled':'Garage'
  $('metres').textContent=t.ignition==='off'?'Engine off':t.ignition==='stalled'?'Press ` / ~ to start':'Starting…'
  $('fill').style.width=t.crank*100+'%'
  return
 }
 $('tour').textContent=running?'■ Stop':q&&!q.link?'▶ Auto run':'▶ Demo'
 $('tour').classList.toggle('active',running)
 if(q&&!q.link){
  let d=q.progress
  $('where').textContent=q.done?'Run complete':abs(t.x)>5.5?'Off course':zones[d<27?0:d<51?1:d<72?2:d<99?3:4]
  $('metres').textContent=round(max(0,min(120,d)))+' / 120 m'
  $('fill').style.width=max(0,min(100,d/1.2))+'%'
  $('travel').textContent=round(q.travel*1000);$('bounce').textContent=round(q.peak*1000)
  $('lean').textContent=(q.roll*180/pi).toFixed(1)
  $('plot').setAttribute('d','M0 17 '+q.trace.map((v,i)=>'L'+(240+2*(i+1-q.trace.length))+' '+(17-max(-15,min(15,v*73))).toFixed(2)).join(' '))
 }else{
  if(t.guided||onApron(t.x,t.z)){
   $('where').textContent=inDepot(t)?'Garage':'Offroad Link'
   $('metres').textContent=t.guided?'Demo':'Manual'
   $('fill').style.width=t.exitDistance/exitLength*100+'%'
   return
  }
  const locInfo=describeLocation(t.x,t.z,t.roadY||0)
  const a=locate(t.x,t.z),s=a.s
  $('where').textContent=locInfo.place
  $('metres').textContent=(s/1000).toFixed(2)+' km'
  $('fill').style.width=max(0,min(100,s/total*100))+'%'
 }
}
