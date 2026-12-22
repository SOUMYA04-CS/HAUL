import assert from 'node:assert/strict'
import {model,advance} from './dist/physics.js'
import {ignite} from './dist/drive.js'
import {chargeBatteries,serviceTruck} from './dist/telemetry.js'
import {getSpec} from './dist/specs.js'
import {syncLights} from './dist/lights.js'

const DT=1/120
function step(t,input,seconds){
 const n=Math.round(seconds/DT)
 for(let i=0;i<n;i++)advance(t,input,DT)
}
const idleInput={gas:0,brake:0,steer:0}

function blankMat(power=2){
 return {
  color:{hex:0,setHex(v){this.hex=v}},
  emissive:{hex:0,setHex(v){this.hex=v}},
  emissiveIntensity:0,
  userData:{off:0x111111,on:0xffffff,lit:0xffeeaa,power}
 }
}

// 1. Dual 12 V series pack voltage & capacity difference (Eicher 130 Ah vs Volvo 170 Ah)
{
 const e=model(false),v=model(true)
 e.ignition='off';v.ignition='off'
 e.headlights=true;v.headlights=true
 assert.ok(Math.abs(e.battery-(e.bat1+e.bat2))<1e-6,'Pack voltage must equal bat1 + bat2')
 assert.ok(e.battery>25.0&&e.battery<25.6,'Healthy resting 24 V pack should sit near 25.3 V')
 step(e,idleInput,40)
 step(v,idleInput,40)
 assert.ok(e.batCharge<100&&v.batCharge<100,'Headlights while parked must drain both packs')
 assert.ok(e.batCharge<v.batCharge,'130 Ah Eicher pack must drain faster than 170 Ah Volvo pack under equal load')
 console.log(`1. Dual 12 V series pack & Ah capacity passed (Eicher=${e.batCharge.toFixed(1)}%, Volvo=${v.batCharge.toFixed(1)}%)`)
}

// 2. Accessory load voltage sag & open-circuit recovery when loads switch off
{
 const t=model(false)
 t.ignition='off';t.acc=true
 t.headlights=true;t.domeLight=true;t.signal=2;t.fanSpeed=3;t.wiperMode=3
 step(t,idleInput,0.2)
 const loadedV=t.battery
 const loadedAmps=t.loadAmps
 assert.ok(loadedAmps>25,'Combined heavy accessory load should exceed 25 A')
 assert.ok(loadedV<t.batOpenVolt-0.2,'Loaded terminal voltage must sag below open-circuit voltage')
 t.headlights=false;t.domeLight=false;t.signal=0;t.fanSpeed=0;t.wiperMode=0;t.acc=false
 step(t,idleInput,0.2)
 assert.ok(t.battery>loadedV+0.15,'Terminal voltage must recover toward open-circuit voltage once loads are removed')
 console.log(`2. Accessory load sag & OCV recovery passed (load=${loadedAmps.toFixed(1)} A, sagged=${loadedV.toFixed(2)} V, recovered=${t.battery.toFixed(2)} V)`)
}

// 3. Alternator cut-in, RPM-dependent output, voltage regulation & fault handling
{
 const spec=getSpec(false)
 const lowRpm=model(false),highRpm=model(false),faulted=model(false)
 for(const u of [lowRpm,highRpm,faulted]){
  u.ignition='running';u.gear=0;u.batCharge=55;u.headlights=true
 }
 lowRpm.rpm=spec.idleRpm
 highRpm.rpm=1850
 faulted.rpm=1500;faulted.altFault=true

 step(lowRpm,idleInput,5)
 step(highRpm,{gas:0.6,brake:0,steer:0},5)
 step(faulted,idleInput,5)

 assert.equal(lowRpm.alternator,true,'Healthy running engine must excite alternator')
 assert.ok(lowRpm.battery>26.5&&lowRpm.battery<=spec.altRegVoltage+0.05,'Alternator must regulate bus voltage up to spec limit')
 assert.ok(highRpm.altMaxAvail>lowRpm.altMaxAvail,'Higher RPM must increase available alternator output')
 assert.ok(highRpm.batCharge>lowRpm.batCharge,'Higher RPM alternator output must recharge a 55% pack faster')
 assert.equal(faulted.alternator,false,'Faulted alternator must not report charging')
 assert.equal(faulted.altAmps,0,'Faulted alternator must output 0 A')
 assert.ok(faulted.batCharge<55,'Faulted alternator with headlights on must discharge battery')
 console.log(`3. Alternator RPM output, regulation & fault passed (idleAvail=${lowRpm.altMaxAvail.toFixed(1)} A, revAvail=${highRpm.altMaxAvail.toFixed(1)} A, regV=${lowRpm.battery.toFixed(2)} V)`)
}

// 4. Healthy starter motor cranking, voltage sag, busPower dimming & 0.82 s baseline
{
 for(const isVolvo of [false,true]){
  const t=model(isVolvo)
  t.ignition='off';t.rpm=0;t.crank=0;t.headlights=true
  assert.equal(ignite(t),true,'Healthy 24 V pack must allow starter engagement')
  assert.equal(t.ignition,'starting')
  step(t,idleInput,0.2)
  assert.equal(t.ignition,'starting','Engine should still be cranking at 0.2 s')
  assert.ok(t.starterAmps>180,'Starter must draw realistic cranking current')
  assert.ok(t.battery<23.2&&t.battery>18.5,'Cranking must sag terminal voltage below resting voltage')
  assert.ok(t.busPower<0.9&&t.busPower>0.3,'Cranking sag must visibly dim busPower')
  step(t,idleInput,0.65)
  assert.equal(t.ignition,'running','Healthy crank must complete near the 0.82 s baseline')
  assert.equal(t.starterAmps,0,'Starter current must drop to 0 A once running')
 }
 console.log('4. Healthy starter cranking, sag, dimming & 0.82 s baseline passed (Eicher + Volvo)')
}

// 5. Weak battery sluggish cranking vs depleted no-start & mid-crank voltage collapse
{
 // 5a. Weak battery (30% SoC) still starts, but cranks noticeably slower than healthy 0.82 s
 const weak=model(false)
 weak.ignition='off';weak.rpm=0;weak.crank=0;weak.batCharge=30
 step(weak,idleInput,0.05)
 assert.equal(ignite(weak),true,'30% SoC pack should still engage starter')
 step(weak,idleInput,0.85)
 assert.equal(weak.ignition,'starting','Weak 30% SoC pack must crank slower than healthy 0.82 s')
 step(weak,idleInput,1.6)
 assert.equal(weak.ignition,'running','Weak 30% SoC pack should eventually catch and start')

 // 5b. Severely depleted battery (15% SoC) engages solenoid then collapses mid-crank
 const collapse=model(false)
 collapse.ignition='off';collapse.rpm=0;collapse.crank=0;collapse.batCharge=15
 step(collapse,idleInput,0.05)
 assert.equal(ignite(collapse),true,'15% SoC open-circuit voltage engages solenoid initially')
 step(collapse,idleInput,0.15)
 assert.equal(collapse.ignition,'off','Voltage collapse under starter load must abort cranking')
 assert.equal(collapse.starterState,'click','Collapsed crank must leave starter in solenoid click state')
 assert.match(collapse.starterFailed,/voltage|crank/i)

 // 5c. Dead battery (5% SoC) is blocked immediately with solenoid click
 const dead=model(false)
 dead.ignition='off';dead.rpm=0;dead.crank=0;dead.batCharge=5
 step(dead,idleInput,0.05)
 assert.equal(ignite(dead),false,'5% SoC pack must refuse to crank')
 assert.equal(dead.starterState,'click','Dead battery start attempt must trigger solenoid click')
 assert.match(dead.startBlocked,/battery|weak|charge/i)

 // Charging batteries restores normal start
 chargeBatteries(dead)
 assert.equal(ignite(dead),true,'Charging 24 V pack must restore starter engagement')
 console.log('5. Weak slow-crank, mid-crank voltage collapse & dead solenoid click passed')
}

// 6. Starter motor thermal buildup, overheat lockout & cooldown recovery
{
 const spec=getSpec(false)
 const t=model(false)
 t.ignition='off';t.rpm=0;t.crank=0
 t.starterTemp=spec.starterOverheatTemp-4
 assert.equal(ignite(t),true)
 step(t,idleInput,0.4)
 assert.equal(t.starterOverheated,true,'Exceeding thermal limit during cranking must trip starter overheat')
 assert.equal(t.ignition,'off','Starter overheat must abort active cranking')
 assert.equal(t.starterState,'overheated')
 assert.equal(ignite(t),false,'Overheated starter must block immediate restart')
 assert.match(t.startBlocked,/overheat|cool/i)

 // Cool starter down past hysteresis threshold (overheatTemp - 25 C)
 step(t,idleInput,15)
 assert.equal(t.starterOverheated,false,'Starter overheat lockout must clear after cooling')
 assert.equal(ignite(t),true,'Cooled starter must allow restart')
 console.log('6. Starter thermal buildup, overheat lockout & cooldown passed')
}

// 7. Voltage-sensitive lighting dimming & dead-bus cutoff in syncLights()
{
 const t={
  ...model(false),
  headGlass:blankMat(2.0),fogGlass:blankMat(1.1),drl:blankMat(1.6),tail:blankMat(0.5),
  glow:{visible:false,opacity:1},
  flash:{'-1':blankMat(1.4),1:blankMat(1.4)},
  blinkGlow:{'-1':{visible:false},1:{visible:false}}
 }
 t.headlights=true;t.signal=2;t.phase=0

 // Healthy full brightness
 t.batDead=false;t.busPower=1
 assert.equal(syncLights(t,100),true)
 assert.equal(t.flags,7,'Healthy truck must report headlights + hazards flags = 7')
 assert.equal(t.headGlass.emissiveIntensity,2.0)

 // Voltage sag dims headlights proportionally without changing logical flags
 t.busPower=0.5
 assert.equal(syncLights(t,100),true,'Voltage dim change must trigger syncLights update')
 assert.equal(t.flags,7)
 assert.ok(Math.abs(t.headGlass.emissiveIntensity-1.0)<1e-6,'50% busPower must halve lamp emissive intensity')
 assert.ok(Math.abs(t.glow.opacity-0.5)<1e-6,'50% busPower must dim headlight halo opacity')

 // Depleted battery cuts lamps completely
 t.batDead=true;t.busPower=0
 assert.equal(syncLights(t,100),true)
 assert.equal(t.flags,0,'Dead battery must extinguish headlights and hazards')
 assert.equal(t.headGlass.emissiveIntensity,0)
 assert.equal(t.glow.visible,false)
 console.log('7. Voltage-sensitive lighting dimming & dead-bus cutoff passed')
}

// 8. Service & recharge restoration
{
 const t=model(true)
 t.ignition='off';t.batCharge=4;t.starterTemp=130;t.starterOverheated=true;t.batDead=true
 serviceTruck(t)
 assert.equal(t.batCharge,100)
 assert.equal(t.batDead,false)
 assert.equal(t.batLow,false)
 assert.equal(t.starterOverheated,false)
 assert.equal(t.starterTemp,32)
 assert.ok(t.battery>25.0)
 console.log('8. Service & battery charge restoration passed')
}

console.log('All Phase 3 Checkpoint A electrical tests passed!')
