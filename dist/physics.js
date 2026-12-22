import {powertrain,gearFor} from './drivetrain.js'
import {grip,settleGrip} from './grip.js'
import {suspend} from './course.js'
// SI units. Origin is the centre of the rear group. The two axle groups
// share vertical load via a pitch DOF. Cab mounts respond independently.
export const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const {abs,min,max,cos,sin,tan,atan,sign,exp}=Math
export function model(v){
let axes=v?[1.48,3.49,6.04,7.48]:[1.48,3.56,7.02,8.46,9.90],rear=v?6.76:8.46
return {v,axes,L:v?8.91:11.79,R:v?.553:.52,rear,wheelbase:rear-(axes[0]+axes[1])/2,
mass:v?23800:30200,tareMass:v?13800:14200,payload:v?10000:16000,liftThreshold:10000,liftMax:.098,
fuelCap:v?290:350,kmpl:v?2.75:3.5,idleBurn:v?3.5/3600:2.5/3600,
power:v?559000:455000,traction:v?85200:77400,
brakeForce:v?148000:174000,response:v?.122:.174,delay:v?.08:.128,
cg:v?1.49:1.62,load:v?.43:.39,
...reset(v)}
}
export function reset(v){return {ignition:'running',crank:0,guided:false,exitDistance:0,x:v?-3.66:3.66,z:v?2.12:-1.74,yaw:0,speed:0,rpm:v?585:695,gear:1,dir:1,brake:0,applied:0,pedal:0,lift:0,liftGoal:0,fuel:30,temp:32,air:v?8.4:8.2,
steer:0,angle:0,curve:0,rev:0,yawRate:0,sideSpeed:0,frontSlip:0,rearSlip:0,slip:"",radius:Infinity,wheel:0,travel:0,rotation:0,acc:0,ay:0,pitch:0,pitchVel:0,roll:0,rollVel:0,sway:0,swayVel:0,dip:0,dipVel:0,heave:0,heaveVel:0,neck:0,neckVel:0,trip:0,ride:null,grade:0,auto:0,stop:false,run:null,record:null,shift:0,braking:0}}
function spring(t,axis,goal,w,damp,dt){
let vel=axis+'Vel'
t[vel]+=dt*(w*w*(goal-t[axis])-2*damp*w*t[vel]);t[axis]+=t[vel]*dt
}
export function advance(t,input,dt){
let {v,mass,wheelbase:L,cg,speed:old,dir}=t,a=abs(old),km=a*3.6
if(t.ignition!=='running'){
 t.speed=t.travel=t.pedal=0
 t.temp=max(30,(t.temp??32)+(32-(t.temp??32))*dt*.008)
 t.air=max(6,(t.air??8.2)-dt*.003)
 if(t.ignition==='starting'){
  t.crank=min(1,t.crank+dt/.82)
  t.rpm=(v?585:695)*(t.crank+.32*sin(t.crank*Math.PI)**3)
  if(t.crank===1)t.ignition='running'
 }
 return
}
let {gas,brake,steer}=input
let rolling=(t.auto&&!t.guided)||t.ride?.auto||(t.run&&t.run.lead>0)
if(t.auto||t.ride?.auto){gas=t.guided?clamp(t.auto/3.6-a,0,.76):.22;steer=brake=0}

if(t.ride?.stop){steer=gas=0;brake=.55}
if(t.run){gas=steer=0;brake=rolling?0:1;if(rolling)t.run.lead-=dt}
// Full rack travel remains available at every speed.
let demand=clamp(steer,-1,1)
const winding=sign(demand)===sign(t.steer)&&abs(demand)>abs(t.steer)
const rackSpeed=winding?(v?1.39:1.19):2.25
t.steer+=clamp(demand-t.steer,-rackSpeed*dt,rackSpeed*dt)
const request=t.steer*(.58+.42*abs(t.steer))
t.angle+=((v?.539:.566)*request-t.angle)*(1-exp(-dt/(v?.076:.105)))
if(!demand&&abs(t.angle)<.00001)t.angle=0
const footBrake=t.ride?.stop?0:brake
const throttle=brake>.018?0:gas
t.pedal+=(throttle-t.pedal)*(1-exp(-dt/.118))
t.applied=brake>.01?t.applied+dt:0
t.brake+=((t.applied>t.delay?brake:0)-t.brake)*(1-exp(-dt/t.response))
let drive=powertrain(t,km,dt)
const braking=t.brake*t.brakeForce
const {drift,loss}=grip(t,drive,braking,dt),ay=t.ay
let resistance=a>.0001?mass*(9.81*.0075+loss+(t.gear?1-t.pedal:0)*min(.21,a*.1))+4.25*a*a:0
if(a>.01||drive>0)resistance+=mass*9.81*t.grade*dir
let speed=rolling?old:dir*max(0,a+dt*(drive-braking-resistance)/mass)
let ax=(speed-old)/dt,ds=.5*(speed+old)*dt
t.wheel-=ds/t.R;t.travel=ds;t.rotation=t.yawRate*dt
t.trip+=abs(ds)
let theta=t.yaw-.5*t.rotation
t.x+=cos(theta)*drift*dt-sin(theta)*ds;t.z-=cos(theta)*ds+sin(theta)*drift*dt;t.yaw-=t.rotation
if(abs(t.yaw)>Math.PI)t.yaw-=sign(t.yaw)*2*Math.PI
t.speed=speed;t.acc=ax;if(!speed)settleGrip(t)
if(t.ride)suspend(t,dt)
// Nose down gives negative pitch. Separate chassis, cab and driver's seat responses.
spring(t,'pitch',clamp(ax*cg/(L*(v?93:74)),-.025,.018),v?9.9:8.2,.5,dt)
spring(t,'roll',ay*(v?.014:.017),7.1,.53,dt)
spring(t,'dip',ax*(v?.0067:.0085)-t.pitchVel*.024,v?11.7:10.1,v?.39:.33,dt)
spring(t,'heave',ax*(v?.0037:.0046)-t.pitchVel*.042,12.2,.39,dt)
spring(t,'sway',ay*.009,9.2,.43,dt)
spring(t,'neck',ax*.009,13.2,.42,dt)
// Live truck telemetry: real-world fuel consumption (litres), coolant temp, and air brake pressure.
const kmpl=t.kmpl||(v?2.75:3.5),cap=t.fuelCap||(v?290:350),idle=t.idleBurn||(v?3.5/3600:2.5/3600)
const loadFactor=.82+.5*t.pedal+max(0,t.grade||0)*2.5
const burnL=(abs(ds)/(kmpl*1000))*loadFactor+idle*(.75+.55*(t.rev||0))*dt
t.fuel=clamp((t.fuel??30)-burnL,0,cap)
const tempGoal=88+16*t.pedal+(v?0:2)-min(6,a*.25)
const tempRate=(t.temp??32)<80?.085:.045
t.temp=clamp((t.temp??32)+(tempGoal-(t.temp??32))*dt*tempRate,30,115)
const charge=(.24+.28*(t.rev||0))*dt*(max(0,9.4-(t.air??8.2))/3)
t.air=clamp((t.air??8.2)+charge-t.brake*dt*.95,0,10)
if(!rolling&&footBrake>.01&&a>.1&&!t.record)t.record={km,dist:0,time:0,peak:0,nose:0}
if(t.record){
let r=t.record;r.time+=dt;r.dist+=abs(ds);r.peak=max(r.peak,-ax*dir/9.81);r.nose=max(r.nose,abs(t.pitch+t.dip)*180/Math.PI)
if(!speed){t.result=r;t.record=null;t.run=null}
else if(gas>.04&&brake<.01)t.record=null
}
}
export function start(t,km){
Object.assign(t,reset(t.v));t.speed=km/3.6;t.run={lead:1};t.gear=gearFor(t.v,km);t.result=null
}
// Separating axes for oriented truck bodies in the plane.
export function overlaps(a,b){
const corners=t=>[[-1.28,-t.rear],[1.28,-t.rear],[1.28,t.L-t.rear],[-1.28,t.L-t.rear]].map(([x,z])=>[t.x+x*cos(t.yaw)+z*sin(t.yaw),t.z-x*sin(t.yaw)+z*cos(t.yaw)])
let u=corners(a),v=corners(b)
for(let angle of [a.yaw,b.yaw])for(let k of [angle,angle+Math.PI/2]){
let f=([x,z])=>x*cos(k)-z*sin(k),p=u.map(f),q=v.map(f)
if(max(...p)<min(...q)||max(...q)<min(...p))return false}
return true
}

// Weight-responsive pneumatic lift axle for the Eicher Pro 6048 XP (axle index 2).
export function setLoad(t,kg){
 t.payload=clamp(kg,0,24000)
 t.mass=t.tareMass+t.payload
 if(!t.v)t.liftGoal=t.payload<t.liftThreshold?1:0
}
export function advanceLiftAxle(t,dt){
 if(t.v||!t.updateLiftAxle)return
 if(t.ignition==='running'){
  const delta=(t.liftGoal||0)-(t.lift||0)
  const step=1.35*dt
  if(abs(delta)>1e-4)t.lift=abs(delta)<=step?t.liftGoal:t.lift+sign(delta)*step
 }
 t.updateLiftAxle()
}

// Ackermann wheel pointing and wheel-specific rolling distances.
export function wheelPose(t,w){
const rack=tan(t.angle)/t.wheelbase
const along=1-w.s*1.062*rack
const across=w.i<2?(t.rear-w.z)*rack:0
w.heading=-atan(across/along)
// Lifted pusher axle clears the road so it does not spin with travel.
if(!t.v&&w.i===2&&(t.lift||0)>.15)return
w.phase=((w.phase||0)-t.travel*Math.hypot(along,across)/t.R)%(2*Math.PI)
}
