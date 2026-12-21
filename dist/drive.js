import {settleGrip} from './grip.js'
import {gearFor} from './drivetrain.js'
import {exitPose,exitLength,guide,onApron,onLinkRoad,linkHeight,inDepot} from './garage.js'
import {pathAt,total,locate,bridge,wrap,zones,ride,linkRide} from './course.js'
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
 scene.fog=n==='town'?new T.Fog(0xcdd6cc,76,250):null
 $('floor').dataset.city=n==='town'?'1':''
 for(let name of ['town','flat','lane']){
  $(name).classList.toggle('active',name===n)
  $(name).setAttribute('aria-pressed',name===n)
 }
}
export function spawn(t,auto=false){
 t.auto=0;t.stop=false
 if(mode==='lane')ride(t,auto?+$('pace').value:0)
 if(mode==='town'){
  let loc=$('destination').value
  t.station=loc==='station'
  if(loc==='garage'){
   Object.assign(t,exitPose(0),{speed:0,ignition:'off',rpm:0,crank:0,guided:false,exitDistance:0,s:0,remaining:total})
   linkRide(t,linkHeight)
   return
  }
  t.station?Object.assign(t,{x:41,z:-251,yaw:0}):Object.assign(t,pathAt(+loc,-2.38))
  t.s=t.station?0:+loc
  if(auto){t.auto=t.station?16:36;t.speed=t.auto/3.6;t.gear=gearFor(t.v,t.auto);t.remaining=total}
 }
}
export function demoExit(t){
 if(!inDepot(t)||t.trip>.01||t.ignition!=='running')return false
 t.guided=true;t.auto=36;t.dir=1;t.gear=gearFor(t.v,36);t.stop=false
 return true
}
export function ignite(t){
 if(t.ignition!=='off')return false
 t.ignition='starting'
 return true
}
export function before(t,input){
 if(t.ignition!=='running')return {gas:0,steer:0,brake:0}

 if(input.gas>.09||input.brake>.06||abs(input.steer)>.05){
  if(t.ride){t.ride.stop=false;t.ride.auto=0}
  t.auto=0;t.stop=false;t.guided=false
 }
 t.grade=mode==='town'&&abs(locate(t.x,t.z).offset)<9?(bridge(1-t.z)-bridge(-1-t.z))*.5*cos(t.yaw):0
 if(t.stop){input={gas:0,steer:0,brake:.56};if(!t.speed)t.stop=false}
 return input
}
export function move(t,old,dt){
 if(mode!=='town')return
 if(onLinkRoad(t.x,t.z)&&!t.ride)linkRide(t,linkHeight)
 else if(t.ride?.link&&t.z<-20&&t.ride.activity<.002)t.ride=null
 city.animate(dt,t)
 if(t.guided){
  if(!t.travel)return
  old.exitDistance=t.exitDistance
  guide(t,t.travel)
  t.yawRate=t.curve*t.speed;t.sideSpeed=t.yawRate*t.load*t.wheelbase;t.slip=""
 }else if(t.auto){
  if(t.station){
   if(t.z<-286){t.stop=true;t.auto=0}
  }else{
   const curved=t.s>520&&t.s<765.05||t.s>1285.05
   let ds=t.travel*(curved?78/80.38:1)
   t.s=wrap(t.s+ds);t.remaining-=ds
   Object.assign(t,pathAt(t.s,-2.38))
   t.curve=curved?1/80.38:0;t.angle=atan(t.curve*t.wheelbase);t.ay=t.curve*t.speed*t.speed
   t.yawRate=t.curve*t.speed;t.sideSpeed=t.yawRate*t.load*t.wheelbase;t.slip=""
   if(t.remaining<=0){t.stop=true;t.auto=0}
  }
  return
 }
 if(!t.travel)return
 let yaw=t.yaw,c=cos(yaw),s=sin(yaw)
 for(let dz of [-t.rear,t.L-t.rear])for(let side of [-1.28,1.28]){
  let x=t.x+side*c+dz*s,z=t.z-side*s+dz*c,offset=locate(x,z).offset
  let approach=x>=0&&x<92&&(-z>186&&-z<217||x>=12&&-z>213&&-z<301)
  const island=abs(z+276)<3.2&&[17,33,49,65,81].some(px=>abs(x-px)<5.5)
  const parked=abs(z+291)<5.9&&x>54&&x<78
  if(abs(offset)>8.72&&!approach&&!onApron(x,z)||island||parked){
   settleGrip(t);Object.assign(t,old,{speed:0,pedal:0,auto:0,guided:false});return 'Road edge · reverse or reset'
  }
 }
 const ty=abs(locate(t.x,t.z).offset)<10?bridge(-t.z):0
 const tBox=[[-1.28,-t.rear],[1.28,-t.rear],[1.28,t.L-t.rear],[-1.28,t.L-t.rear]].map(([lx,lz])=>[t.x+lx*c+lz*s,t.z-lx*s+lz*c])
 for(let car of city.cars){
  let p=car.g.position
  if(abs(p.y-ty)>2.5||Math.hypot(p.x-t.x,p.z-t.z)>t.L+car.long+2)continue
  let cc=cos(car.yaw),cs=sin(car.yaw),cw=car.wide||1,cl=car.long||2.2
  const cBox=[[-cw,-cl],[cw,-cl],[cw,cl],[-cw,cl]].map(([lx,lz])=>[p.x+lx*cc+lz*cs,p.z-lx*cs+lz*cc])
  let hit=true
  for(let ang of [yaw,car.yaw])for(let k of [ang,ang+pi/2]){
   const ax=cos(k),az=-sin(k)
   let aMin=Infinity,aMax=-Infinity,bMin=Infinity,bMax=-Infinity
   for(let [px,pz] of tBox){const v=px*ax+pz*az;if(v<aMin)aMin=v;if(v>aMax)aMax=v}
   for(let [px,pz] of cBox){const v=px*ax+pz*az;if(v<bMin)bMin=v;if(v>bMax)bMax=v}
   if(aMax<bMin||bMax<aMin){hit=false;break}
  }
  if(hit){
   settleGrip(t);Object.assign(t,old,{speed:0,pedal:0,auto:0,guided:false});return 'Traffic contact · reverse or reset'
  }
 }
}
export function place(t){
 let q=t.ride,f=t.frame,c=t.cab
 let grade=mode==='town'&&abs(locate(t.x,t.z).offset)<10
 let front=grade?bridge(-t.z+t.rear*cos(t.yaw)):0,back=grade?bridge(-t.z-(t.L-t.rear)*cos(t.yaw)):0
 t.root.rotation.set(atan((front-back)/t.L),t.yaw,0,'YXZ')
 t.root.position.y=back+(front-back)*(t.L-t.rear)/t.L
 t.root.updateMatrix()
 f.position.y=1.1+(q?q.y+(q.cg-t.L*.512)*q.p:0)
 if(q){
  f.rotation.x+=q.p;f.rotation.z+=q.r
  c.position.y+=q.cab-q.y-(q.cg-1.24)*q.p;c.rotation.x+=q.tilt-q.p;c.rotation.z+=q.lean-q.r
 }
 for(let [i,w] of t.wheels.entries()){
  w.guard.position.y=q?q.w[i].y-min(t.v?.024:.052,max(-.105,q.w[i].y-q.y-q.w[i].a*q.p-q.w[i].b*q.r)):0
  w.pivot.position.y=t.R+(q?q.w[i].y:0)
  w.pivot.rotation.z=q?atan((q.w[i|1].y-q.w[i&~1].y)/2.124):0
  if(w.beam){
   w.beam.position.y=t.R+(q?(q.w[i].y+q.w[i+1].y)*.5:0)
   w.beam.rotation.z=w.pivot.rotation.z
  }
 }
 for(let obj of t.origin.children)if(obj.userData.floor)obj.visible=mode==='flat'
}
export function readings(t){
 if(mode==='flat')return
 let q=t.ride,running=!!(q?.auto||t.auto),off=t.ignition!=='running'
 $('tour').classList.toggle('ignite',off)
 $('tour').disabled=t.ignition==='starting'
 $('tour').title=off?'Start engine (E)':'Start or stop demo (P)'
 if(off){
  $('tour').textContent=t.ignition==='off'?'Start engine':'Starting…'
  $('where').textContent='Garage'
  $('metres').textContent=t.ignition==='off'?'Engine off':'Starting…'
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
  let a=locate(t.x,t.z),s=a.s,station=abs(a.offset)>10
  $('where').textContent=station?'Bardhaman Jn':s<85?'GT Market':s<143?'Curzon Gate':s<218?'Station Road':s<515?'Rail flyover':s<753?'NH 19 link':s<1320?'NH 19':'City approach'
  $('metres').textContent=station?max(0,round(300+t.z))+' m':(s/1000).toFixed(2)+' km'
  $('fill').style.width=(station?max(0,min(100,(-t.z-251)*2)):s/total*100)+'%'
 }
}
