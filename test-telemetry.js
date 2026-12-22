import assert from 'node:assert/strict'
import {model,reset,setLoad,advanceLiftAxle,advance} from './dist/physics.js'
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
function bump(kg,cm){
 const t=model(false);setLoad(t,kg)
 for(let i=0;i<120;i++)advanceLiftAxle(t,dt)
 t.x=t.z=0
 const q=linkRide(t,(x,z)=>Math.abs(z+1.44)<.4?cm/100:0)
 for(let i=0;i<120;i++)suspend(t,dt)
 return q.peak
}
assert(bump(16000,5)>.005)
assert.equal(bump(8000,5),0)
assert(bump(8000,15)>.005)
const e=model(false)
setLoad(e,8000)
for(let i=0;i<120;i++)advanceLiftAxle(e,dt)
assert.equal(e.lift,1)
Object.assign(e,reset(false))
assert.equal(e.lift,0);assert.equal(e.liftGoal,0)
assert.equal(e.mass,e.tareMass+e.payload);assert(e.payload>=e.liftThreshold)
console.log('Axle clearance, high obstacle and reset passed')
