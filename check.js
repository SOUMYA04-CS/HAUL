import {model,advance,start} from './dist/physics.js'
import {gears,shiftGear,neutralGear,gearFor,displayGear} from './dist/drivetrain.js'
import {wheelPose,overlaps} from './dist/physics.js'
import assert from 'node:assert/strict'
for(let v of [false,true]){
let prev=0
for(let k of [20,40,60,80]){
let t=model(v);start(t,k)
let dip=0,p=0,down=0
for(let i=0;i<1400;i++){
advance(t,{gas:0,steer:0,brake:0},1/120)
dip=Math.min(dip,t.dip+t.pitch)
p=Math.max(p,t.dip+t.pitch)
down=Math.min(down,t.heave+(t.L*.512-1.24)*t.pitch+1.24*t.dip)
}
console.log(v,k,t.result, {rebound:p*57.3,down})
assert(t.result.dist>prev && Math.abs(t.result.km-k)<1e-8&&Math.abs(t.dip)<1e-4&&p>0 &&down<-.02 && !t.speed)
prev=t.result.dist
}
let t=model(v),dt=1/120
const run=(seconds,gas,brake,steer)=>{for(let i=0;i<120*seconds;i++)advance(t,{gas,brake,steer},dt)}
run(10,1,0,0)
assert(t.gear===1&&t.speed*3.6<15&&t.speed*3.6>11)
assert.equal(shiftGear(t,-1),'')
assert.equal(displayGear(t),'N')
const coast=t.speed;run(1,1,0,0);assert(t.speed<coast)
run(5,0,1,0);assert(!t.speed)
shiftGear(t,1);assert.equal(displayGear(t),'1')
let elapsed=0,sprint=0
for(let i=0;i<120*125;i++){
 if(t.rev>=.93&&t.gear<gears(v).length)assert.equal(shiftGear(t,1),'')
 const selected=t.gear
 advance(t,{gas:1,steer:0,brake:0},dt)
 assert.equal(t.gear,selected)
 elapsed+=dt
 if(!sprint&&t.speed*3.6>=60)sprint=elapsed
}
assert(sprint>0&&sprint<18&&t.speed*3.6>(v?130:120))
console.log(v?'Volvo':'Eicher','terminal km/h',(t.speed*3.6).toFixed(1),'to 60 s',sprint.toFixed(1))
assert.equal(shiftGear(t,-1),'')
assert.equal(t.gear,gears(v).length-1)
assert.ok(t.downshiftJerk>0&&t.overRevDownshiftTimer>0)
assert.equal(shiftGear(t,1),'')
assert.equal(t.gear,gears(v).length)
// Dedicated neutral gear works while rolling and auto-matches speed on re-engagement.
assert.equal(neutralGear(t),'')
assert.equal(displayGear(t),'N')
const highCoast=t.speed;run(1,1,0,0);assert(t.speed<highCoast)
assert.equal(shiftGear(t,1),'')
assert.equal(t.gear,gearFor(v,t.speed*3.6))
run(10,0,1,0);assert(!t.speed&&t.gear>0)
t.dir=-1;t.gear=1;run(4,1,0,0);assert(t.speed<0);run(6,0,1,0);assert(!t.speed)
assert.equal(neutralGear(t),'');assert.equal(displayGear(t),'N')
assert.equal(neutralGear(t),'');assert.equal(displayGear(t),'R')
t.dir=1;t.gear=1
for(let dir of [-1,1]){
 t=model(v);run(3,1,0,dir)
 assert(t.angle*dir>.5&&t.yaw*dir<0&&!t.slip)
 let inner={s:dir,i:0,z:1.48},outer={s:-dir,i:0,z:1.48}
 wheelPose(t,inner);wheelPose(t,outer)
 assert(Math.abs(inner.heading)>Math.abs(outer.heading)&&Math.abs(inner.phase)<Math.abs(outer.phase))
 const parking=t.radius
 start(t,80);t.run=null
 run(2,1,0,dir)
 assert(t.angle*dir>.5&&t.radius>parking*4&&t.slip==='Understeer')
 assert(t.brake===0&&t.pedal>.99&&t.speed*3.6>60)
 console.log('Full lock',dir,t.slip,'radius',t.radius.toFixed(2),'brake',t.brake)
 start(t,100);t.run=null;run(.6,.3,0,.35*dir)
 let skid=false
 for(let i=0;i<480;i++){
  advance(t,{gas:0,steer:.35*dir,brake:1},dt)
  if(t.slip==='Oversteer'&&t.yawRate*dir>.4&&t.sideSpeed*dir< -2)skid=true
  assert(Number.isFinite(t.yaw)&&Math.abs(t.yaw)<=Math.PI)
 }
 assert(skid&&!t.speed&&!t.sideSpeed&&!t.yawRate)
 console.log('Braking oversteer and recovery passed',dir)
}
}
import {synth} from './dist/diesel.js'
for(const rpm of [640,1260,1960])for(const load of [0,1]){
 let a=synth(false,rpm,load),b=synth(true,rpm,load),cross=0
 for(let i=0;i<a.length;i++){
  assert(Math.abs(a[i])<1&&Math.abs(b[i])<1)
  cross+=a[i]*b[i]/a.length
 }
 let similarity=cross/.235**2
 console.log('Sound banks',rpm,load?'load':'idle','correlation',similarity.toFixed(2))
 assert(Math.abs(similarity)<.85)
}
import {changeSignal,selfCancel,syncLights} from './dist/lights.js'
import {readFileSync} from 'node:fs'
import {voices} from './dist/diesel.js'
const wave=readFileSync(new URL('./dist/engines.wav',import.meta.url))
assert.equal(wave.length,44+voices.reduce((p,b)=>p+2*b.n,0))
assert.equal(wave.readUInt32LE(24),24000)
for(const side of [-1,1]){
 let blank=()=>({userData:{},color:{setHex(){}},emissive:{setHex(){}}})
 let t={...model(false),headGlass:blank(),fogGlass:blank(),tail:blank(),drl:blank(),glow:{},flash:{'-1':blank(),1:blank()},blinkGlow:{'-1':{},1:{}},headlights:true}
 changeSignal(t,side)
 syncLights(t,t.phase+45)
 assert.equal(t.flags,side===1?6:5)
 assert(t.blinkGlow[side].visible&&!t.blinkGlow[-side].visible)
 syncLights(t,t.phase+389);assert.equal(t.flags,4)
 t.steer=side;t.speed=0;selfCancel(t);assert(!t.turned)
 t.speed=2;selfCancel(t);assert(t.turned)
 t.steer=0;selfCancel(t);assert(!t.signal)
 changeSignal(t,2);syncLights(t,t.phase+100);assert.equal(t.flags,7)
 t.steer=side;selfCancel(t);t.steer=0;selfCancel(t);assert.equal(t.signal,2)
 changeSignal(t,2);t.headlights=false;syncLights(t,t.phase+100);assert.equal(t.flags,0)
}
console.log('PCM length, headlights, indicators, auto-cancel and hazards passed')
{
 const a={...model(false),x:0,z:0,yaw:.35},b={...model(true),x:3.6,z:0,yaw:0}
 assert.equal(overlaps(a,b),false,'Angled trucks with clear side gap must not overlap')
 const c={...model(true),x:1.0,z:0,yaw:0}
 assert.equal(overlaps(a,c),true,'Overlapping trucks must collide')
 console.log('SAT overlaps() regression passed')
}
