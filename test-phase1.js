// Dedicated Phase 1 regression tests for mechanical physics, drivetrain,
// dual-circuit pneumatic brakes, emergency spring brakes, differential lock,
// engine calibration, and manual-clutch interlocks.
import assert from 'node:assert/strict'
import {model,advance} from './dist/physics.js'
import {gears,gearFor,clutchBite,shiftGear,neutralGear,selectDirection} from './dist/drivetrain.js'
import {diffBehaviour} from './dist/grip.js'
import {getSpec,sampleTorqueCurve} from './dist/specs.js'
import {ignite} from './dist/drive.js'
import {isFailureActive} from './dist/failures.js'
import {serviceTruck} from './dist/telemetry.js'

const DT=1/120
function step(t,input,seconds){
 const n=Math.round(seconds/DT)
 for(let i=0;i<n;i++)advance(t,input,DT)
}

function accelRun(v,payload){
 const t=model(v)
 if(payload!=null){t.payload=payload;t.mass=t.tareMass+payload}
 t.ignition='running';t.handbrake=false;t.gear=1;t.dir=1
 const times={}
 let maxSpeed=0
 for(let i=0;i<120*90;i++){
  const km=Math.abs(t.speed)*3.6
  if(t.gear<gears(v).length&&km>=gears(v)[t.gear-1]*.93)shiftGear(t,1)
  advance(t,{gas:1,brake:0,steer:0,clutch:0},DT)
  const km2=Math.abs(t.speed)*3.6
  maxSpeed=Math.max(maxSpeed,km2)
  for(const target of [40,60,80]){
   if(times[target]==null&&km2>=target)times[target]=+(i*DT).toFixed(2)
  }
 }
 return {maxSpeed:+maxSpeed.toFixed(1),times,rpm:Math.round(t.rpm),boost:+(t.boost||0).toFixed(2)}
}

// 1. Independent primary & secondary air-brake circuits
{
 const healthy=model(false)
 healthy.speed=15;healthy.gear=4;healthy.airPrimary=8.2;healthy.airSecondary=8.2
 step(healthy,{gas:0,brake:1,steer:0},0.4)
 assert.ok(healthy.primaryBrakeForce>20000,'Healthy primary circuit should deliver brake force')
 assert.ok(healthy.secondaryBrakeForce>20000,'Healthy secondary circuit should deliver brake force')

 // Fail primary circuit only; keep secondary healthy (> springEngageBar so emergency spring doesn't mask service force)
 const pFail=model(false)
 pFail.speed=15;pFail.gear=4;pFail.airPrimary=0.5;pFail.airSecondary=8.2;pFail.leakCircuit='primary'
 pFail.emergencySpringBrake=false;pFail.airLeak=0
 step(pFail,{gas:0,brake:1,steer:0},0.4)
 assert.equal(pFail.primaryBrakeForce,0,'Failed primary circuit must produce 0 service force')
 assert.ok(pFail.secondaryBrakeForce>20000,'Healthy secondary circuit must still brake independently')
 assert.ok(pFail.serviceBrakeForce>20000,'Service brake force must remain non-zero when only primary fails')
 assert.equal(pFail.airPrimaryLow,true,'airPrimaryLow must flag failed primary circuit')
 assert.equal(pFail.airSecondaryLow,false,'airSecondaryLow must stay false for healthy secondary circuit')

 // Fail secondary circuit only
 const sFail=model(false)
 sFail.speed=15;sFail.gear=4;sFail.airPrimary=8.2;sFail.airSecondary=0.5;sFail.leakCircuit='secondary'
 step(sFail,{gas:0,brake:1,steer:0},0.4)
 assert.equal(sFail.secondaryBrakeForce,0,'Failed secondary circuit must produce 0 service force')
 assert.ok(sFail.primaryBrakeForce>20000,'Healthy primary circuit must still brake independently')
 assert.equal(sFail.airSecondaryLow,true,'airSecondaryLow must flag failed secondary circuit')
 assert.equal(sFail.airPrimaryLow,false,'airPrimaryLow must stay false for healthy primary circuit')

 // Targeted primary circuit leak drains only primary
 const leakP=model(false)
 leakP.ignition='off';leakP.airPrimary=8.0;leakP.airSecondary=8.0;leakP.airLeak=2.0;leakP.leakCircuit='primary'
 step(leakP,{gas:0,brake:0,steer:0},3)
 assert.ok(leakP.airPrimary<leakP.airSecondary-1.0,'Primary leak must drain primary circuit independently')
 assert.ok(leakP.airSecondary>7.8,'Secondary circuit must stay intact during primary-only leak')
 console.log('PASS 1: Independent primary & secondary brake circuits')
}

// 2. Emergency spring brakes cannot be bypassed by auto, demo, or rolling modes
{
 const t=model(false)
 t.speed=12;t.gear=3;t.auto=40;t.demoSpeed=12;t.guided=false
 t.ride={auto:1,stop:false,activity:0,w:[]}
 t.airPrimary=3.5;t.airSecondary=3.5 // below springEngageBar (4.2)
 step(t,{gas:1,brake:0,steer:0},2.5)
 assert.equal(t.emergencySpringBrake,true,'Emergency spring brake must engage below 4.2 bar')
 assert.equal(t.springBrake,true,'Spring brake flag must stay engaged')
 assert.equal(t.auto,0,'auto must be cleared by emergency spring brake')
 assert.equal(t.ride.auto,0,'ride.auto must be cleared by emergency spring brake')
 assert.ok(t.speed<0.5,'Emergency spring brake must decelerate and stop truck even with auto/demo/gas')

 // Hysteresis: must NOT release at 4.5 bar, must release at >= 4.8 bar
 t.airPrimary=4.5;t.airSecondary=4.5;t.ignition='running';t.handbrake=false
 step(t,{gas:0,brake:0,steer:0},0.2)
 assert.equal(t.emergencySpringBrake,true,'Emergency spring brake must hold in hysteresis band (4.5 bar)')
 t.airPrimary=5.0;t.airSecondary=5.0
 step(t,{gas:0,brake:0,steer:0},0.2)
 assert.equal(t.emergencySpringBrake,false,'Emergency spring brake must release at >= 4.8 bar')
 assert.equal(t.springBrake,false,'Spring brake must release once air recovers above 4.8 bar')
 console.log('PASS 2: Emergency spring brake cannot be bypassed & release hysteresis')
}

// 3. Analog clutch biting-point S-curve
{
 const spec=getSpec(false)
 assert.equal(clutchBite(1.0,spec),0,'Fully pressed clutch must disengage (0)')
 assert.equal(clutchBite(0.0,spec),1,'Fully released clutch must couple (1)')
 const mid=clutchBite((spec.clutchBiteStart+spec.clutchBiteEnd)/2,spec)
 assert.ok(mid>0.35&&mid<0.65,`Mid-stroke clutch should slip smoothly, got ${mid}`)
 assert.ok(clutchBite(0.4,spec)>clutchBite(0.6,spec),'Clutch engagement must increase monotonically as pedal releases')
 console.log('PASS 3: Analog clutch biting-point curve')
}

// 4. Stationary forward gear & reverse engagement in manual clutch mode
{
 const t=model(false)
 t.manualClutch=true;t.ignition='running';t.speed=0;t.gear=0;t.dir=1;t.clutchPedal=0
 const fwdErr=shiftGear(t,1)
 assert.match(fwdErr,/clutch/i,'Stationary shift into forward gear must require clutch in manual mode')
 assert.equal(t.gear,0,'Gear must remain Neutral when clutch is not pressed')
 assert.ok(t.grind>0,'Attempting shift without clutch should trigger grind')

 const revErr=selectDirection(t,-1)
 assert.match(revErr,/clutch/i,'Stationary reverse engagement must require clutch in manual mode')
 assert.equal(t.dir,1,'Direction must remain forward when clutch is not pressed')

 // Partial clutch at 0.45 (~72% engaged!) must still be rejected
 t.clutchPedal=0.45
 assert.match(shiftGear(t,1),/clutch/i,'Partial clutch (0.45) must NOT disengage enough to shift forward')
 assert.match(selectDirection(t,-1),/clutch/i,'Partial clutch (0.45) must NOT disengage enough to select reverse')

 // Press clutch deeply -> both succeed cleanly
 t.clutchPedal=0.85
 assert.equal(shiftGear(t,1),'','Forward engagement should succeed with clutch pressed')
 assert.equal(t.gear,1)
 assert.equal(selectDirection(t,-1),'','Reverse engagement should succeed with clutch pressed')
 assert.equal(t.dir,-1)
 assert.equal(t.gear,1)
 console.log('PASS 4: Stationary gear & reverse engagement require clutch in manual mode')
}

// 5. Engine stalling, coasting preservation, neutral selection while stalled & restart interlock
{
 const t=model(false)
 t.manualClutch=true;t.ignition='running';t.gear=6;t.speed=0.45;t.rpm=550;t.clutchPedal=0;t.clutchEngagement=1
 step(t,{gas:0,brake:0,steer:0,clutch:0},0.6)
 assert.equal(t.ignition,'stalled','Engine must stall in high gear at low speed with clutch released')
 assert.equal(t.stalled,true)
 assert.ok(t.speed>0.05,`Coasting momentum should be preserved after stall, got ${t.speed}`)

 // Restart blocked while stalled in gear without clutch
 const blocked=ignite(t)
 assert.equal(blocked,false,'Restart must be blocked in gear without clutch')
 assert.match(t.startBlocked||'',/clutch|neutral/i)

 // Neutral selectable while stalled (no clutch needed)
 assert.equal(neutralGear(t),'','Neutral must be selectable while stalled')
 assert.equal(t.gear,0,'Truck must now be in Neutral')

 // Restart succeeds in Neutral
 assert.equal(ignite(t),true,'Restart must succeed in Neutral after stall')
 assert.equal(t.ignition,'starting')
 console.log('PASS 5: Engine stall, neutral selection while stalled & restart interlock')
}

// 6. Per-wheel differential lock vs open differential traction
{
 const t=model(false)
 t.speed=6;t.angle=0;t.ay=0;t.mud=0
 // Unload right rear driven wheel (axle 3, index 7) on uneven terrain + puncture right twin pair
 t.ride={activity:0,w:Array.from({length:10},(_,idx)=>({y:idx===7?-0.18:idx===6?0.12:0,mud:idx===7?0.7:0}))}
 t.tyres[3][2].punctured=true;t.tyres[3][2].bar=1.2
 t.tyres[3][3].punctured=true;t.tyres[3][3].bar=1.2

 t.diffLock=false
 const open=diffBehaviour(t,10000)
 t.diffLock=true
 const locked=diffBehaviour(t,10000)
 assert.ok(open.rightGrip<open.leftGrip,'Right driven wheels must have lower grip than left')
 assert.ok(locked.effectiveDrive>open.effectiveDrive*1.4,`Diff lock must substantially outperform open diff (${Math.round(locked.effectiveDrive)} vs ${Math.round(open.effectiveDrive)})`)

 // Steering scrub when locked
 t.angle=0.45;t.ride=null;t.mud=0
 for(const row of t.tyres)for(const ty of row){ty.punctured=false;ty.bar=ty.cold}
 const lockedTurn=diffBehaviour(t,10000)
 assert.ok(lockedTurn.turningDrag>500,'Locked diff must add steering scrub drag in turns')
 console.log(`PASS 6: Per-wheel diff lock (open=${Math.round(open.effectiveDrive)}N vs locked=${Math.round(locked.effectiveDrive)}N, turnScrub=${Math.round(lockedTurn.turningDrag)}N)`)
}

// 7. Engine calibration & torque curve verification
{
 for(const v of [false,true]){
  const spec=getSpec(v)
  assert.ok(spec.stallRpm<spec.idleRpm&&spec.idleRpm<spec.luggingRpm&&spec.luggingRpm<spec.redlineRpm,'RPM bands must be strictly ordered')
  const peak=sampleTorqueCurve(spec,v?1400:1450)
  const red=sampleTorqueCurve(spec,spec.redlineRpm)
  assert.ok(peak>=0.99,`Peak torque curve should hit ~1.0, got ${peak}`)
  assert.ok(red<peak,'Torque must taper off before redline')
 }
 const eEmpty=accelRun(false,0)
 const eLoaded=accelRun(false,20000)
 const vStd=accelRun(true,10000)
 console.log('CAL Eicher (empty): ',eEmpty)
 console.log('CAL Eicher (20 t):  ',eLoaded)
 console.log('CAL Volvo (10 t):   ',vStd)
 assert.ok(eEmpty.maxSpeed>120,`Eicher top speed should exceed 120 km/h, got ${eEmpty.maxSpeed}`)
 assert.ok(vStd.maxSpeed>130,`Volvo top speed should exceed 130 km/h, got ${vStd.maxSpeed}`)
 assert.ok(eLoaded.times[60]>eEmpty.times[60],'20 t payload must slow Eicher 0-60 acceleration')
 assert.ok(eEmpty.boost>1.0&&vStd.boost>1.2,'Turbo boost should build under full throttle')
 console.log('PASS 7: Engine calibration & load-dependent performance')
}

// 8. Exhaust brake & forceful downshift engine braking
{
 const off=model(false),on=model(false)
 for(const u of [off,on]){u.ignition='running';u.speed=60/3.6;u.gear=gearFor(false,60);u.rpm=1800}
 on.exhaustBrake=true
 step(off,{gas:0,brake:0,steer:0},1.5)
 step(on,{gas:0,brake:0,steer:0},1.5)
 assert.ok(on.speed<off.speed-0.8,`Exhaust brake must decelerate faster (${(on.speed*3.6).toFixed(1)} vs ${(off.speed*3.6).toFixed(1)} km/h)`)

 // Forceful high-RPM downshift: silent jerk on 1st downshift (no popup), engine seizure on rapid 2nd downshift requiring Service
 const ds=model(false)
 ds.ignition='running';ds.speed=75/3.6;ds.gear=6;ds.rpm=2050
 const msg1=shiftGear(ds,-1)
 assert.equal(msg1,'','High-RPM downshift must NOT return a popup message')
 assert.equal(ds.gear,5,'First forced high-RPM downshift must drop gear and jerk the truck')
 assert.ok(ds.engineBrake>0&&ds.downshiftJerk>0&&ds.overRevDownshiftTimer>0,'First forced high-RPM downshift must set jerk & over-rev window')
 step(ds,{gas:0,brake:0,steer:0},0.18)
 assert.ok(Math.abs(ds.dip)>0.015,`Forced high-RPM downshift must physically jerk cab (dip=${ds.dip.toFixed(4)})`)
 assert.equal(ds.engineSeized,false,'Single high-RPM downshift must jerk without immediately seizing engine')

 // Rapid second high-RPM downshift seizes engine silently & blocks restart until serviced
 const msg2=shiftGear(ds,-1)
 assert.equal(msg2,'','Second rapid high-RPM downshift must seize silently without shift popup')
 assert.equal(ds.engineSeized,true,'Rapid double high-RPM downshift must seize the engine')
 assert.equal(ds.ignition,'off','Seized engine must shut down combustion immediately')
 assert.equal(isFailureActive(ds,'engineBreakdown'),true,'Seized engine must activate persistent engineBreakdown failure')
 assert.equal(ignite(ds),false,'Seized engine must block restart until serviced')
 assert.match(ds.startBlocked,/seized|service/i,'Blocked restart must instruct user to service truck')
 ds.speed=0;serviceTruck(ds)
 assert.equal(ds.engineSeized,false,'serviceTruck() must clear seized engine state')
 assert.equal(isFailureActive(ds,'engineBreakdown'),false,'serviceTruck() must repair engineBreakdown')
 assert.equal(ignite(ds),true,'Truck must restart cleanly after servicing')
 console.log('PASS 8: Exhaust brake, silent high-RPM downshift jerk & rapid double-downshift engine seizure + service recovery')
}

console.log('ALL PHASE 1 REGRESSION TESTS PASSED')
