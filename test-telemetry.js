import assert from 'node:assert/strict'
import {model,reset,setLoad,advanceLiftAxle,advance,axleOverloaded,toggleLiftAxle,wheelPose,start} from './dist/physics.js'
import {linkRide,suspend} from './dist/course.js'
import {updateInstruments,fuelRate,temperature,fuelText} from './dist/telemetry.js'
const dt=1/120,gas={gas:1,brake:0,steer:0}
for(const v of [false,true]){
 const t=model(v)
 assert.equal(t.fuelCap,v?315:350)
 assert.equal(fuelText(t),'30')
 assert.equal(temperature(t),'32 °C')
 assert.equal(t.tyres.flat().length,v?12:16)
 assert.equal(new Set(t.tyres.flat()).size,v?12:16)
 t.ignition='off'
 for(let i=0;i<120;i++)advance(t,gas,dt)
 assert.equal(t.fuel,30)
 t.ignition='running'
 for(let i=0;i<120;i++)advance(t,{...gas,gas:0},dt)
 assert(Math.abs(30-t.fuel-t.idleBurn)<1e-7)
 if(!v){
  assert.equal(t.payload,0);assert.equal(t.mass,t.tareMass)
  const light=fuelRate(t,60/3.6,0)
  setLoad(t,16000)
  assert(fuelRate(t,60/3.6,0)>light)
 }
 const speed=60/3.6,start=t.fuel,cold=t.tyres[0][0].bar
 t.pedal=.2;t.rev=.6;t.rpm=1400
 for(let i=0;i<7200;i++)updateInstruments(t,dt,speed,0)
 assert(Math.abs((start-t.fuel)-1/t.kmpl)<.0001)
 assert(t.temp>32&&t.tyres[0][0].bar>cold)
 const base=fuelRate(t,speed,0)
 t.grade=.08;assert(fuelRate(t,speed,0)>base)
 t.grade=0;assert(fuelRate(t,speed,1)>base)
 t.speed=4;t.fuel=.0000001
 advance(t,gas,dt)
 assert.equal(t.fuel,0);assert.equal(t.ignition,'empty');assert(t.speed>0)
 for(let i=0;i<600;i++)advance(t,{...gas,brake:1},dt)
 assert.equal(t.speed,0)
 for(let i=0;i<120;i++)advance(t,gas,dt)
 assert.equal(t.speed,0);assert.equal(t.fuel,0)
 console.log(v?'Volvo':'Eicher','idle, 1 km cruise, acceleration, hill, dry tank, pressure and temperature passed')
}
{
 const t=model(false),brakeTank=t.air,full=t.liftAir
 toggleLiftAxle(t)
 assert(!axleOverloaded(t))
 for(let i=0;i<120;i++)advanceLiftAxle(t,dt)
 assert.equal(t.lift,1)
 const up=t.liftAir
 assert(up<full)
 toggleLiftAxle(t)
 for(let i=0;i<120;i++)advanceLiftAxle(t,dt)
 assert.equal(t.lift,0)
 assert(t.liftAir<up)
 assert.equal(t.air,brakeTank)
 for(let i=0;i<2400;i++)advanceLiftAxle(t,dt)
 assert.equal(t.liftAir,full)
}
// Only one inner dual hits the rock. The other side must stay still.
// Try a hole, a low bump and a rock either side of the clearance.
for(const dir of [-1,1])for(const cm of [-15,5,9.7,10,18]){
 const t=model(false)
 t.x=t.z=0
 toggleLiftAxle(t)
 for(let i=0;i<120;i++)advanceLiftAxle(t,dt)
 let h=cm/100
 const q=linkRide(t,(x,z)=>Math.abs(z+1.44)<.4&&Math.abs(x-.746)<.05?h:0)
 const right={i:2,s:1,z:t.axes[2],phase:0},left={...right,s:-1}
 t.travel=dir*dt*6
 for(let i=0;i<10;i++){suspend(t,dt);wheelPose(t,right);wheelPose(t,left)}
 assert.equal(left.phase,0)
 if(h>t.liftMax){
  assert(right.phase*dir<0&&Math.abs(right.phase)<.32*10*Math.abs(t.travel)/t.R)
 }else assert.equal(right.phase,0)
 assert.equal(q.peak,0)
 h=0
 for(let i=0;i<120;i++){suspend(t,dt);wheelPose(t,right)}
 assert.equal(q.w[5].brushSpeed,0)
}
console.log('Empty startup, reservoir draw and recharge, per-side brush spin and decay passed')
// Isolate the pusher so there is no input from the other four axles.
for(const cm of [-15,5,30]){
 const t=model(false)
 t.x=t.z=0
 setLoad(t,8000)
 assert.equal(t.liftGoal,0)
 toggleLiftAxle(t)
 assert.equal(t.payload,8000)
 for(let i=0;i<120;i++)advanceLiftAxle(t,dt)
 assert.equal(t.lift,1)
 const q=linkRide(t,(x,z)=>Math.abs(z+1.44)<.4?cm/100:0)
 for(let i=0;i<120;i++)suspend(t,dt)
 assert.equal(q.peak,0)
 assert.equal(q.w[4].support,0)
 assert(Math.abs(q.w.reduce((s,w)=>s+w.support,0)-1)<1e-10)
 const w={i:2,s:1,z:t.axes[2],phase:1}
 t.travel=.1;wheelPose(t,w);assert.equal(w.phase,1)
 toggleLiftAxle(t)
 for(let i=0;i<120;i++){advanceLiftAxle(t,dt);suspend(t,dt)}
 assert.equal(t.lift,0)
 assert.equal(q.w[4].support,q.w[4].weight)
 assert(q.peak>.005)
 wheelPose(t,w);assert.notEqual(w.phase,1)
}
for(const dir of [-1,1]){
 const t=model(false)
 t.dir=dir
 setLoad(t,16000)
 t.ignition='off'
 toggleLiftAxle(t);assert.equal(t.liftGoal,0)
 t.ignition='running'
 toggleLiftAxle(t)
 assert(axleOverloaded(t))
 assert.equal(t.payload,16000)
 const {x,z,yaw}=t
 start(t,40)
 assert.equal(t.speed,0)
 linkRide(t,()=>0)
 t.auto=t.ride.auto=30;t.guided=true;t.grade=-.1
 for(let i=0;i<120;i++)advance(t,{...gas,steer:1},dt)
 assert.equal(t.lift,1)
 assert.equal(t.auto,0);assert.equal(t.ride.auto,0)
 setLoad(t,9500);assert(!axleOverloaded(t))
 setLoad(t,10000);assert(axleOverloaded(t))
 assert.equal(t.liftGoal,1)
 toggleLiftAxle(t)
 for(let i=0;i<88;i++)advance(t,gas,dt)
 assert(axleOverloaded(t));assert.equal(t.speed,0)
 assert.deepEqual([t.x,t.z,t.yaw,t.trip],[x,z,yaw,0])
 for(let i=0;i<60;i++)advance(t,gas,dt)
 assert(!axleOverloaded(t));assert.equal(t.lift,0)
 assert(t.speed*dir>0);assert(t.trip>0)
 toggleLiftAxle(t);assert.equal(t.liftGoal,0)
 setLoad(t,0);assert.equal(t.payload,10000)
 Object.assign(t,reset(false))
 assert.equal(t.lift,0);assert.equal(t.liftGoal,0)
 assert.equal(t.mass,t.tareMass+t.payload);assert.equal(t.payload,0)
}
console.log('Manual lift, isolated pothole and rocks, load transfer, overload lock and release passed')
