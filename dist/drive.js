import {axleOverloaded} from './physics.js'
import {contact} from './contact.js'
import {settleGrip} from './grip.js'
import {gearFor,isClutchDisengaged} from './drivetrain.js'
import {canCrankStarter,triggerStartupAnimations,clearStartupAnimations} from './electrical.js'
import {recordStarterAttempt,recordVehicleImpact} from './failure-risk.js'
import {isFailureActive} from './failures.js'
import {computeTruckTyreStates,applyTruckTyreDeformation} from './tyres.js'
import {exitPose,exitLength,guide,onApron,onLinkRoad,linkHeight,inDepot} from './garage.js'
import {pathAt,total,highwayStart,locate,bridge,places,zones,ride,linkRide} from './course.js'
import {T,pi} from './parts.js'
import {roughRoad} from './land.js'
import {cityWorld} from './city.js'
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
 scene.fog=n==='town'?new T.Fog(0xcdd6cc,82,255):null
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
  let loc=$('destination').value
  t.station=loc==='station'
  if(loc==='garage'){
   Object.assign(t,exitPose(0),{speed:0,ignition:'off',acc:false,rpm:0,crank:0,guided:false,exitDistance:0,s:0,remaining:total-40,handbrake:true,springBrake:true,parkAirReleased:false,handbrakeAnim:1,handbrakeWarn:0,hbPrompted:false,hbNoticeCd:0});clearStartupAnimations(t)
   if(t.handbrakePivot)t.handbrakePivot.rotation.x=.56
   linkRide(t,linkHeight)
   return
  }
  t.station?Object.assign(t,{x:41,z:-278,yaw:0}):Object.assign(t,pathAt(+loc,-2.38))
  t.s=t.station?0:+loc
  if(auto){t.auto=t.station?16:40;t.speed=demoSpeed(t);t.gear=gearFor(t.v,t.speed*3.6);t.remaining=max(0,total-40-t.s)}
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
 for(const light of city.signals){
  if(light.sig.type!=='traffic'||light.phase==='green')continue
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
 t.grade=mode==='town'&&abs(locate(t.x,t.z).offset)<9?(bridge(1-t.z,t.x)-bridge(-1-t.z,t.x))*.5*cos(t.yaw):0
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
 else if(t.ride?.link&&t.z<-20&&t.ride.activity<.002)t.ride=null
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
 let grade=mode==='town'&&abs(locate(t.x,t.z).offset)<10
 let front=grade?bridge(-t.z+t.rear*cos(t.yaw),t.x):0,back=grade?bridge(-t.z-(t.L-t.rear)*cos(t.yaw),t.x):0
 const rollTilt=t.rolled?t.roll:0
 t.root.rotation.set(atan((front-back)/t.L),t.yaw,rollTilt*.82,'YXZ')
 t.root.position.y=back+(front-back)*(t.L-t.rear)/t.L+(rollTilt?Math.sin(abs(rollTilt))*0.62:0)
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
   $('where').textContent=inDepot(t)?'Garage':t.z<36?'GT Road':'Link road'
   $('metres').textContent=t.guided?'Demo':'Manual'
   $('fill').style.width=t.exitDistance/exitLength*100+'%'
   return
  }
  let a=locate(t.x,t.z),s=a.s,station=t.x>=8&&t.x<=114&&t.z< -260&&t.z> -355&&abs(a.offset)>9
  const place=station?'Bardhaman Jn':abs(a.offset)>12?'Off road':s<145?'GT Market':s<255?'Curzon Gate':s<370?'Station Road':s<highwayStart?'Rail flyover':s<960?'NH 19 East':s<1220?'Saktigarh Village':s<1440?'NH 19 · Durgapur Exp':s<1555?'Palsit Toll Plaza':s<1840?'Palsit Village':'NH 19 · Kolkata Rd'
  $('where').textContent=place
  $('metres').textContent=station?max(0,round(330+t.z))+' m':(s/1000).toFixed(2)+' km'
  $('fill').style.width=(station?max(0,min(100,(-t.z-260)*1.8)):s/total*100)+'%'
 }
}
