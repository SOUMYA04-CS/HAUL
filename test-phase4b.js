import assert from 'node:assert/strict'
import {model,advance,resetVehicle,axleOverloaded,setLoad} from './dist/physics.js'
import {shiftGear,neutralGear,selectDirection,gearFor} from './dist/drivetrain.js'
import {ignite} from './dist/drive.js'
import {getSpec} from './dist/specs.js'
import {linkRide,suspend} from './dist/course.js'
import {updateElectrical} from './dist/electrical.js'
import {updateInstruments,serviceTruck,getMaintenanceStatus} from './dist/telemetry.js'
import {
 FAILURE_IDS,PHASE4A_FAILURE_IDS,getSupportedFailureIds,isFailureSupported,
 getFailure,isFailureActive,getFailureSeverity,getFailureTargets,
 getSuspensionFailureSeverity,getActiveFailures,
 setFailureEnabled,setFailureProbability,configureFailure,
 activateFailure,activateDiagnosticFailure,repairFailure,
 clearDiagnosticFailures,exitDiagnosticMode
} from './dist/failures.js'
import {
 CONDITION_SAVE_VERSION,storageKeyFor,
 saveVehicleCondition,loadVehicleCondition,createConditionSaver
} from './dist/storage.js'

const DT=1/120
const idleInput={gas:0,brake:0,steer:0}

function stepPhysics(t,input,seconds,dt=DT){
 const n=Math.round(seconds/dt)
 for(let i=0;i<n;i++)advance(t,input,dt)
}

function makeMemoryStorage(){
 const map=new Map()
 return {
  writes:0,
  getItem(k){return map.has(k)?map.get(k):null},
  setItem(k,v){this.writes++;map.set(k,String(v))},
  removeItem(k){map.delete(k)}
 }
}

const PHASE4B_IDS=[
 'engineDeterioration','engineBreakdown','turboFailure','clutchSlip','gearboxFailure',
 'airCompressorFailure','primaryBrakeLeak','secondaryBrakeLeak','brakeDeterioration',
 'tyrePuncture','shockAbsorberFailure','springFailure','liftAxleAirLeak'
]

// 1. Healthy baseline & registry coverage for both Eicher and Volvo (liftAxleAirLeak Eicher-only)
{
 assert.equal(FAILURE_IDS.length,19,'Registry must contain 6 Phase 4A + 13 Phase 4B failures')
 for(const id of [...PHASE4A_FAILURE_IDS,...PHASE4B_IDS]){
  assert.ok(FAILURE_IDS.includes(id),`Missing registered failure ${id}`)
 }
 const eIds=getSupportedFailureIds(false),vIds=getSupportedFailureIds(true)
 assert.equal(eIds.length,19,'Eicher must support all 19 failures')
 assert.equal(vIds.length,18,'Volvo must support 18 failures (excluding Eicher-only liftAxleAirLeak)')
 assert.equal(eIds.includes('liftAxleAirLeak'),true)
 assert.equal(vIds.includes('liftAxleAirLeak'),false)

 for(const isVolvo of [false,true]){
  const t=model(isVolvo)
  const supported=getSupportedFailureIds(isVolvo)
  assert.deepEqual(getActiveFailures(t),[])
  for(const id of supported){
   const f=getFailure(t,id)
   assert.equal(f.enabled,true)
   assert.equal(f.probability,0,'Default probability must be 0%')
   assert.equal(f.active,false)
   setFailureEnabled(t,id,false)
   setFailureProbability(t,id,100)
  }
  // Disabled failures must never randomly trigger even at 100% probability
  t.ignition='running';t.gear=4;t.speed=12;t.rpm=1400
  stepPhysics(t,{gas:0.4,brake:0,steer:0},3)
  assert.deepEqual(getActiveFailures(t),[],'Disabled failures must not randomly trigger at 100% probability')
  assert.equal(getMaintenanceStatus(t).status,'OK')
 }
 // Volvo rejects liftAxleAirLeak cleanly
 const volvo=model(true)
 assert.equal(isFailureSupported(volvo,'liftAxleAirLeak'),false)
 assert.equal(getFailure(volvo,'liftAxleAirLeak'),null)
 assert.equal(activateFailure(volvo,'liftAxleAirLeak',{severity:0.8}),false)
 assert.equal(activateDiagnosticFailure(volvo,'liftAxleAirLeak',0.8),false)
 console.log('1. Healthy baseline, 19-failure registry & Eicher-only liftAxleAirLeak guard passed')
}

// 2. Engine deterioration: progressive torque reduction across severities (Eicher + Volvo)
{
 for(const isVolvo of [false,true]){
  const healthy=model(isVolvo),mid=model(isVolvo),severe=model(isVolvo)
  for(const u of [healthy,mid,severe]){
   u.ignition='running';u.gear=isVolvo?7:5;u.speed=10;u.rpm=1350;u.temp=88;u.oilTemp=90
  }
  assert.equal(activateFailure(mid,'engineDeterioration',{severity:0.45}),true)
  assert.equal(activateFailure(severe,'engineDeterioration',{severity:0.90}),true)
  stepPhysics(healthy,{gas:1,brake:0,steer:0},2.5)
  stepPhysics(mid,{gas:1,brake:0,steer:0},2.5)
  stepPhysics(severe,{gas:1,brake:0,steer:0},2.5)
  assert.ok(healthy.speed>mid.speed+0.3,`Mid engineDeterioration must reduce acceleration (${mid.speed.toFixed(2)} vs ${healthy.speed.toFixed(2)} m/s)`)
  assert.ok(mid.speed>severe.speed+0.3,`Severe engineDeterioration must reduce acceleration further (${severe.speed.toFixed(2)} vs ${mid.speed.toFixed(2)} m/s)`)
  assert.ok(severe.engineProtect<mid.engineProtect&&mid.engineProtect<healthy.engineProtect)
 }
 console.log('2. Engine deterioration progressive torque reduction passed (Eicher + Volvo)')
}

// 3. Engine breakdown: stops combustion, preserves momentum & blocks restart until repaired
{
 for(const isVolvo of [false,true]){
  const t=model(isVolvo)
  t.ignition='running';t.gear=5;t.speed=18;t.rpm=1700
  const speedBefore=t.speed
  assert.equal(activateFailure(t,'engineBreakdown'),true)
  assert.equal(t.ignition,'off','Engine breakdown must stop combustion immediately')
  assert.equal(t.speed,speedBefore,'Engine breakdown must NOT instantaneously stop the truck')

  // Coasting preserves momentum (gradual drag decay, not instant halt)
  stepPhysics(t,{gas:1,brake:0,steer:0},1.0)
  assert.equal(t.ignition,'off')
  assert.ok(t.speed>14&&t.speed<speedBefore,'Vehicle must coast smoothly preserving momentum after breakdown')
  assert.ok(t.rpm<500,'Engine RPM must drop without combustion')

  // Restart is blocked while breakdown is active
  assert.equal(ignite(t),false,'Engine breakdown must prevent restart until repaired')
  assert.match(t.startBlocked||'',/breakdown|repair/i)

  // Repair restores normal startup without erasing unrelated wear
  t.engineWear=0.12
  assert.equal(repairFailure(t,'engineBreakdown'),true)
  assert.equal(t.engineWear,0.12,'Repairing engineBreakdown must preserve existing normal engineWear')
  t.speed=0;t.rpm=0
  assert.equal(ignite(t),true,'Repaired engine must restart normally')
  stepPhysics(t,idleInput,0.9)
  assert.equal(t.ignition,'running')
 }
 console.log('3. Engine breakdown momentum preservation & restart lockout passed (Eicher + Volvo)')
}

// 4. Turbo failure: reduces boost through existing spool model (partial vs full)
{
 for(const isVolvo of [false,true]){
  const ok=model(isVolvo),partial=model(isVolvo),full=model(isVolvo)
  for(const u of [ok,partial,full]){
   u.ignition='running';u.gear=isVolvo?8:6;u.speed=12;u.rpm=1500;u.boost=1.2;u.temp=88;u.oilTemp=90
  }
  assert.equal(activateFailure(partial,'turboFailure',{severity:0.5}),true)
  assert.equal(activateFailure(full,'turboFailure',{severity:1.0}),true)
  stepPhysics(ok,{gas:1,brake:0,steer:0},2.5)
  stepPhysics(partial,{gas:1,brake:0,steer:0},2.5)
  stepPhysics(full,{gas:1,brake:0,steer:0},2.5)
  assert.ok(ok.boost>1.2,'Healthy turbo must build boost under throttle')
  assert.ok(partial.boost<ok.boost*0.65&&partial.boost>0.2,'Partial turboFailure must cap boost proportionally')
  assert.ok(full.boost<0.05,'Full turboFailure must spool boost down toward 0')
  assert.ok(full.speed<ok.speed,'Loss of turbo boost must reduce full-throttle acceleration')
 }
 console.log('4. Turbo failure spool-model boost reduction passed (Eicher + Volvo)')
}

// 5. Clutch slip: reduces torque transfer, causes physical RPM flare & heat; preserves manual clutch/neutral/reverse
{
 for(const isVolvo of [false,true]){
  const ok=model(isVolvo),slipMid=model(isVolvo),slipHigh=model(isVolvo)
  for(const u of [ok,slipMid,slipHigh]){
   u.ignition='running';u.gear=isVolvo?6:5;u.speed=8;u.rpm=1250;u.temp=88;u.oilTemp=90
  }
  assert.equal(activateFailure(slipMid,'clutchSlip',{severity:0.65}),true)
  assert.equal(activateFailure(slipHigh,'clutchSlip',{severity:0.90}),true)
  stepPhysics(ok,{gas:1,brake:0,steer:0},2.5)
  stepPhysics(slipMid,{gas:1,brake:0,steer:0},2.5)
  stepPhysics(slipHigh,{gas:1,brake:0,steer:0},2.5)

  assert.ok(slipMid.clutchSlip>0.15,'Clutch slip failure must produce measurable clutchSlip under load')
  assert.ok(slipHigh.clutchSlip>=slipMid.clutchSlip,'Higher clutchSlip severity must slip more')
  assert.ok(slipMid.clutchTemp>ok.clutchTemp+8,'Slipping clutch must physically generate heat')
  assert.ok(slipHigh.clutchTemp>slipMid.clutchTemp,'Higher clutchSlip severity must heat clutch faster')
  assert.ok(slipHigh.speed<slipMid.speed&&slipMid.speed<ok.speed,'Clutch slip must progressively reduce acceleration')

  // Verify manual clutch, neutral & reverse still function normally
  const m=model(isVolvo)
  m.ignition='running';m.manualClutch=true;m.speed=0;m.gear=0;m.clutchPedal=1;m.clutch=1
  activateFailure(m,'clutchSlip',{severity:0.5})
  assert.equal(selectDirection(m,-1),'','Reverse selection with clutch pressed must remain preserved')
  assert.equal(m.dir,-1)
  assert.equal(neutralGear(m),'','Neutral selection must remain preserved')
  assert.equal(m.gear,0)
 }
 console.log('5. Clutch slip RPM flare, heat buildup & drivetrain preservation passed (Eicher + Volvo)')
}

// 6. Gearbox failure: severity-based shift delays & engagement restrictions while preserving Neutral
{
 for(const isVolvo of [false,true]){
  const healthy=model(isVolvo),mod=model(isVolvo),high=model(isVolvo),crit=model(isVolvo)
  for(const u of [healthy,mod,high,crit]){u.ignition='running';u.speed=0;u.gear=1;u.dir=1}
  activateFailure(mod,'gearboxFailure',{severity:0.40})
  activateFailure(high,'gearboxFailure',{severity:0.65})
  activateFailure(crit,'gearboxFailure',{severity:0.90})

  // Moderate severity allows shifting but increases shift delay noticeably
  assert.equal(shiftGear(healthy,1),'')
  assert.equal(shiftGear(mod,1),'')
  assert.ok(mod.shift>healthy.shift*1.6,`Moderate gearboxFailure must extend shift delay (${mod.shift.toFixed(3)} vs ${healthy.shift.toFixed(3)} s)`)

  // High severity allows lower gears, rejects upper gears with grind
  high.gear=1
  assert.equal(shiftGear(high,1),'','Lower gear M2 should still engage at moderate-high gearbox severity')
  high.gear=isVolvo?7:6;high.speed=15
  const rejectHigh=shiftGear(high,1)
  assert.match(rejectHigh,/gearbox failure|rejected/i,'High gearboxFailure must reject upper gear engagement')
  assert.ok(high.grind>0)

  // Critical severity rejects gear & reverse engagement, but Neutral stays selectable
  crit.gear=2
  assert.equal(neutralGear(crit),'','Neutral disengagement must remain allowed under critical gearboxFailure')
  assert.equal(crit.gear,0)
  assert.match(shiftGear(crit,1),/gearbox failure|cannot engage/i,'Critical gearboxFailure must reject forward gear engagement')
  assert.match(selectDirection(crit,-1),/gearbox failure|cannot engage/i,'Critical gearboxFailure must reject reverse engagement')
 }
 console.log('6. Gearbox failure severity shift delays & gear rejection passed (Eicher + Volvo)')
}

// 7. Air compressor failure: partial reduces recharge, full stops recharge
{
 for(const isVolvo of [false,true]){
  const ok=model(isVolvo),partial=model(isVolvo),full=model(isVolvo)
  for(const u of [ok,partial,full]){
   u.ignition='running';u.gear=0;u.rpm=1500;u.airPrimary=5.8;u.airSecondary=5.8;u.air=5.8;u.compCharging=true
  }
  activateFailure(partial,'airCompressorFailure',{severity:0.55})
  activateFailure(full,'airCompressorFailure',{severity:1.0})
  stepPhysics(ok,idleInput,4)
  stepPhysics(partial,idleInput,4)
  stepPhysics(full,idleInput,4)
  assert.ok(ok.airPrimary>6.8,'Healthy compressor must recharge reservoir')
  assert.ok(partial.airPrimary>5.8&&partial.airPrimary<ok.airPrimary-0.3,'Partial airCompressorFailure must slow recharge')
  assert.ok(Math.abs(full.airPrimary-5.8)<0.05,'Full airCompressorFailure must halt reservoir recharge')
  assert.ok(Math.abs(full.airSecondary-5.8)<0.05)
 }
 console.log('7. Air compressor failure (partial & full recharge loss) passed (Eicher + Volvo)')
}

// 8. Independent & simultaneous primary/secondary brake circuit leaks + manual airLeak preservation
{
 for(const isVolvo of [false,true]){
  // 8a. Primary circuit leak ONLY
  const pOnly=model(isVolvo)
  pOnly.ignition='off';pOnly.rpm=0;pOnly.airPrimary=8.0;pOnly.airSecondary=8.0;pOnly.air=8.0
  activateFailure(pOnly,'primaryBrakeLeak',{severity:0.8})
  stepPhysics(pOnly,idleInput,8)
  assert.ok(pOnly.airPrimary<5.0,'Primary brake leak must drain airPrimary')
  assert.equal(pOnly.airSecondary,8.0,'Primary brake leak must NOT drain airSecondary')
  assert.equal(pOnly.airPrimaryLow,true)
  assert.equal(pOnly.airSecondaryLow,false)

  // 8b. Secondary circuit leak ONLY
  const sOnly=model(isVolvo)
  sOnly.ignition='off';sOnly.rpm=0;sOnly.airPrimary=8.0;sOnly.airSecondary=8.0;sOnly.air=8.0
  activateFailure(sOnly,'secondaryBrakeLeak',{severity:0.8})
  stepPhysics(sOnly,idleInput,8)
  assert.equal(sOnly.airPrimary,8.0,'Secondary brake leak must NOT drain airPrimary')
  assert.ok(sOnly.airSecondary<5.0,'Secondary brake leak must drain airSecondary')
  assert.equal(sOnly.airPrimaryLow,false)
  assert.equal(sOnly.airSecondaryLow,true)

  // 8c. Simultaneous primary + secondary leaks trip emergencySpringBrake cleanly
  const both=model(isVolvo)
  both.ignition='running';both.gear=4;both.speed=14;both.rpm=1400;both.airPrimary=7.2;both.airSecondary=7.2;both.air=7.2
  activateFailure(both,'primaryBrakeLeak',{severity:0.9})
  activateFailure(both,'secondaryBrakeLeak',{severity:0.9})
  stepPhysics(both,{gas:0,brake:0.3,steer:0},10)
  assert.ok(both.airPrimary<4.2&&both.airSecondary<4.2,'Simultaneous leaks must drain both circuits')
  assert.equal(both.emergencySpringBrake,true,'Low pressure from leaks must engage emergency spring brake')
  assert.equal(both.springBrake,true)

  // 8d. Existing manual airLeak control still works independently
  const manual=model(isVolvo)
  manual.ignition='off';manual.airPrimary=8.0;manual.airSecondary=8.0;manual.airLeak=1.8
  stepPhysics(manual,idleInput,4)
  assert.ok(manual.airPrimary<6.5&&manual.airSecondary<7.0,'Manual airLeak must remain functional')
 }
 console.log('8. Independent & simultaneous primary/secondary brake leaks passed (Eicher + Volvo)')
}

// 9. Brake deterioration: reduces braking effectiveness without instant speed change or altering brakeWear
{
 for(const isVolvo of [false,true]){
  const ok=model(isVolvo),mid=model(isVolvo),severe=model(isVolvo)
  for(const u of [ok,mid,severe]){
   u.ignition='running';u.gear=4;u.speed=16;u.rpm=1500;u.brakeWear=90
  }
  activateFailure(mid,'brakeDeterioration',{severity:0.5})
  activateFailure(severe,'brakeDeterioration',{severity:1.0})
  assert.equal(severe.speed,16,'Activating brakeDeterioration must not instantaneously change speed')
  assert.equal(severe.brakeWear,90,'Activating brakeDeterioration must not mutate brakeWear')

  stepPhysics(ok,{gas:0,brake:1,steer:0},0.8)
  stepPhysics(mid,{gas:0,brake:1,steer:0},0.8)
  stepPhysics(severe,{gas:0,brake:1,steer:0},0.8)
  assert.ok(ok.serviceBrakeForce>mid.serviceBrakeForce&&mid.serviceBrakeForce>severe.serviceBrakeForce,'Brake deterioration must progressively reduce service brake force')
  assert.ok(severe.speed>mid.speed&&mid.speed>ok.speed,'Reduced braking force must lengthen stopping deceleration')
 }
 console.log('9. Brake deterioration progressive force reduction passed (Eicher + Volvo)')
}

// 10. Targeted tyrePuncture, Eicher raised-axle isolation & single-tyre repair isolation
{
 // 10a. Eicher raised pusher axle (axle 2) vs grounded axle (axle 0)
 const raised=model(false),grounded=model(false)
 raised.lift=1;raised.liftGoal=1;raised.ignition='running';raised.speed=14;raised.gear=5
 grounded.lift=0;grounded.liftGoal=0;grounded.ignition='running';grounded.speed=14;grounded.gear=5

 assert.equal(activateFailure(raised,'tyrePuncture',{axle:2,wheel:0}),true)
 assert.equal(activateFailure(grounded,'tyrePuncture',{axle:0,wheel:0}),true)
 // Out-of-range target rejected cleanly
 assert.equal(activateFailure(grounded,'tyrePuncture',{axle:9,wheel:0}),false)

 const rX0=raised.x,gX0=grounded.x
 const rBar0=raised.tyres[2][0].bar,gBar0=grounded.tyres[0][0].bar
 stepPhysics(raised,idleInput,1.5)
 stepPhysics(grounded,idleInput,1.5)
 const raisedDx=raised.x-rX0,groundedDx=grounded.x-gX0
 assert.equal(raised.raisedFlatCount,1)
 assert.equal(raised.groundedFlatCount,0,'Raised punctured tyre must remain isolated from grounded flat resistance')
 assert.equal(grounded.groundedFlatCount,1)
 assert.ok((rBar0-raised.tyres[2][0].bar)<0.25,'Raised punctured tyre must only have slow static leak')
 assert.ok((gBar0-grounded.tyres[0][0].bar)>1.2,'Grounded punctured tyre must deflate rapidly')
 assert.ok(raised.speed>grounded.speed,'Grounded puncture must produce more rolling drag than raised puncture')
 assert.ok(Math.abs(raisedDx)<1e-6&&raised.yaw===0&&raised.yawRate===0,'Raised punctured tyre must produce zero lateral pull or yaw')
 assert.ok(groundedDx<-0.04,`Grounded front-left puncture must pull left (-X), got dx=${groundedDx.toFixed(4)} m`)
 assert.ok(grounded.yawRate<-0.005&&grounded.yaw>0.005,'Grounded front-left puncture must induce leftward yaw response')
 assert.ok(grounded.ay<-0.05,'Grounded front-left puncture must induce leftward lateral acceleration')
 assert.ok(Math.abs(groundedDx)>Math.abs(raisedDx)+0.04,'Grounded front-left puncture must pull laterally while raised does not')

 // Symmetric front-right puncture pulls right (+X) and yaws right, intensifying when further deflated
 const rightFlat=model(false),deflatedLeft=model(false)
 rightFlat.ignition='running';rightFlat.speed=14;rightFlat.gear=5
 deflatedLeft.ignition='running';deflatedLeft.speed=14;deflatedLeft.gear=5
 assert.equal(activateFailure(rightFlat,'tyrePuncture',{axle:0,wheel:1}),true)
 assert.equal(activateFailure(deflatedLeft,'tyrePuncture',{axle:0,wheel:0}),true)
 deflatedLeft.tyres[0][0].bar=0.5
 const frX0=rightFlat.x,dlX0=deflatedLeft.x
 stepPhysics(rightFlat,idleInput,1.5)
 stepPhysics(deflatedLeft,idleInput,1.5)
 assert.ok((rightFlat.x-frX0)>0.04,'Grounded front-right puncture must pull right (+X)')
 assert.ok(rightFlat.yawRate>0.005&&rightFlat.yaw<-0.005,'Grounded front-right puncture must induce rightward yaw response')
 assert.ok((deflatedLeft.x-dlX0)<groundedDx-0.05,'Lower tyre pressure must intensify lateral pull on grounded front-left puncture')

 // 10b. Multiple targeted punctures & repairing ONLY one selected tyre
 const multi=model(false)
 assert.equal(activateFailure(multi,'tyrePuncture',{axle:0,wheel:0}),true)
 assert.equal(activateFailure(multi,'tyrePuncture',{axle:3,wheel:2}),true)
 assert.equal(getFailureTargets(multi,'tyrePuncture').length,2)
 assert.equal(multi.tyres[0][0].punctured,true)
 assert.equal(multi.tyres[3][2].punctured,true)
 assert.equal(multi.tyres[0][1].punctured,false)

 // Repair ONLY axle 0 wheel 0 -> axle 3 wheel 2 must remain punctured!
 assert.equal(repairFailure(multi,'tyrePuncture',{axle:0,wheel:0}),true)
 assert.equal(multi.tyres[0][0].punctured,false,'Selected repaired tyre must be fixed')
 assert.equal(multi.tyres[3][2].punctured,true,'Unrelated punctured tyre must NOT be repaired')
 assert.equal(isFailureActive(multi,'tyrePuncture'),true,'tyrePuncture must stay active while another tyre remains punctured')
 assert.equal(getFailureTargets(multi,'tyrePuncture').length,1)
 console.log('10. Targeted tyrePuncture, raised-axle isolation & single-tyre repair passed')
}

// 11. Suspension shockAbsorberFailure & springFailure (targeted wheel/axle effects & isolation)
{
 for(const isVolvo of [false,true]){
  // 11a. Damper failure on axle 0 left (-1) ONLY
  const okD=model(isVolvo),failD=model(isVolvo)
  const bump=(x,z)=>(Math.abs(z+2)<0.7?0.11:0)
  for(const u of [okD,failD]){
   u.ignition='running';u.speed=10;u.gear=3
   linkRide(u,bump)
  }
  assert.equal(activateFailure(failD,'shockAbsorberFailure',{axle:0,side:-1,severity:0.9}),true)
  assert.equal(getSuspensionFailureSeverity(failD,'shockAbsorberFailure',0,-1),0.9)
  assert.equal(getSuspensionFailureSeverity(failD,'shockAbsorberFailure',0,1),0,'Opposite side damper must be unaffected')
  assert.equal(getSuspensionFailureSeverity(failD,'shockAbsorberFailure',1,-1),0,'Other axles must be unaffected')

  let maxDampOkL=0,maxDampFailL=0,maxDampOkR=0,maxDampFailR=0
  for(let i=0;i<180;i++){
   okD.z-=10*DT;failD.z-=10*DT
   suspend(okD,DT);suspend(failD,DT)
   maxDampOkL=Math.max(maxDampOkL,Math.abs(okD.ride.w[0].damperForce))
   maxDampFailL=Math.max(maxDampFailL,Math.abs(failD.ride.w[0].damperForce))
   maxDampOkR=Math.max(maxDampOkR,Math.abs(okD.ride.w[1].damperForce))
   maxDampFailR=Math.max(maxDampFailR,Math.abs(failD.ride.w[1].damperForce))
  }
  assert.ok(maxDampFailL<maxDampOkL*0.45,`Failed damper on axle 0L must sharply reduce damperForce (${maxDampFailL.toFixed(2)} vs ${maxDampOkL.toFixed(2)})`)
  assert.ok(maxDampFailR>maxDampOkR*0.75,'Unaffected axle 0R damper must retain normal damping')

  // 11b. Spring failure on rear axle reduces stiffness & lowers static + dynamic ride height without modifying front static sag
  const okS=model(isVolvo),failS=model(isVolvo)
  const rearAxle=isVolvo?3:4
  for(const u of [okS,failS]){
   u.ignition='running';u.speed=0
   linkRide(u,()=>0)
  }
  assert.equal(activateFailure(failS,'springFailure',{axle:rearAxle,side:0,severity:0.8}),true)
  stepPhysics(okS,idleInput,1.5)
  stepPhysics(failS,idleInput,1.5)
  assert.equal(failS.staticFrontSag,okS.staticFrontSag,'Rear spring failure must NOT alter front static sag')
  assert.ok(failS.staticRearSag>okS.staticRearSag+0.005,'Rear spring failure must increase static rear sag')
  assert.ok(failS.staticSag>okS.staticSag,'Spring failure must lower static chassis ride height')
  assert.ok(failS.ride.y<okS.ride.y-0.001,'Spring failure must sag dynamic equilibrium ride height')
  assert.ok(failS.susp.rearCompression>okS.susp.rearCompression+0.005,'Rear suspension compression must reflect sagged spring')

  // Whole-axle spring failure with corner repair splits cleanly to leave opposite corner active
  assert.equal(repairFailure(failS,'springFailure',{axle:rearAxle,side:-1}),true)
  assert.equal(getSuspensionFailureSeverity(failS,'springFailure',rearAxle,-1),0)
  assert.equal(getSuspensionFailureSeverity(failS,'springFailure',rearAxle,1),0.8)
 }
 console.log('11. Suspension shockAbsorberFailure & springFailure targeted effects passed (Eicher + Volvo)')
}

// 12. Eicher liftAxleAirLeak: affects dedicated liftAir only, NOT brake tanks; enforces overload lock
{
 const t=model(false)
 t.ignition='running';t.gear=1;t.speed=0;t.airPrimary=8.2;t.airSecondary=8.2;t.liftAir=8.5
 setLoad(t,16000)
 assert.equal(axleOverloaded(t),false,'Healthy lowered pusher axle under 16 t must allow driving')
 assert.equal(activateFailure(t,'liftAxleAirLeak',{severity:0.85}),true)

 stepPhysics(t,{gas:0,brake:0,steer:0},30)
 assert.ok(t.liftAir<1.5,`liftAxleAirLeak must drain dedicated liftAir below support threshold (got ${t.liftAir.toFixed(2)} bar)`)
 assert.ok(t.airPrimary>=8.0&&t.airSecondary>=8.0,'liftAxleAirLeak must NOT drain primary or secondary brake reservoirs')
 assert.equal(axleOverloaded(t),true,'Deflated lift-axle bellows under >=10 t payload must enforce overload movement lock')

 // Attempting to accelerate while overloaded must remain blocked
 stepPhysics(t,{gas:1,brake:0,steer:0},1.0)
 assert.equal(t.speed,0,'Overload movement lock must hold truck stationary until lift axle support is restored')

 // Repairing liftAxleAirLeak allows compressor to refill liftAir and unlock movement
 assert.equal(repairFailure(t,'liftAxleAirLeak'),true)
 stepPhysics(t,{gas:0,brake:0,steer:0},20)
 assert.ok(t.liftAir>=1.5,'Dedicated liftAir reservoir must refill after repair')
 assert.equal(axleOverloaded(t),false,'Restored lift-axle pressure must release overload lock')
 console.log('12. Eicher liftAxleAirLeak reservoir isolation & overload lock passed')
}

// 13. Combined failures, independent repair isolation & normal wear preservation
{
 const t=model(false)
 t.engineWear=0.15;t.clutchWear=0.18;t.gearboxWear=0.12;t.brakeWear=82;t.tyreWear=79
 activateFailure(t,'engineDeterioration',{severity:0.5})
 activateFailure(t,'turboFailure',{severity:0.8})
 activateFailure(t,'clutchSlip',{severity:0.6})
 activateFailure(t,'primaryBrakeLeak',{severity:0.7})
 activateFailure(t,'secondaryBrakeLeak',{severity:0.5})
 activateFailure(t,'brakeDeterioration',{severity:0.6})
 activateFailure(t,'shockAbsorberFailure',{axle:0,side:-1,severity:0.85})
 activateFailure(t,'liftAxleAirLeak',{severity:0.7})
 configureFailure(t,'turboFailure',{probability:25})
 assert.equal(getActiveFailures(t).length,8)

 // Repair primaryBrakeLeak ONLY -> secondaryBrakeLeak & all other 7 failures remain active; normal wear untouched
 repairFailure(t,'primaryBrakeLeak')
 assert.equal(isFailureActive(t,'primaryBrakeLeak'),false)
 assert.equal(isFailureActive(t,'secondaryBrakeLeak'),true)
 assert.equal(getActiveFailures(t).length,7)
 assert.equal(t.brakeWear,82,'Individual brake leak repair must preserve normal brakeWear')

 // Repair turboFailure ONLY -> probability preserved, engineWear & other failures untouched
 repairFailure(t,'turboFailure')
 assert.equal(isFailureActive(t,'turboFailure'),false)
 assert.equal(getFailure(t,'turboFailure').probability,25)
 assert.equal(t.engineWear,0.15)
 assert.equal(t.clutchWear,0.18)
 assert.equal(t.gearboxWear,0.12)
 assert.equal(getActiveFailures(t).length,6)

 // Full serviceTruck repairs all failures and restores pressures while preserving probability config
 serviceTruck(t)
 assert.deepEqual(getActiveFailures(t),[])
 assert.equal(getFailure(t,'turboFailure').probability,25)
 assert.equal(t.liftAir,8.5)
 console.log('13. Combined Phase 4B failures & independent repair isolation passed')
}

// 14. Persistence across ordinary resets & reloads, v1/v2 backward compatibility & diagnostic isolation
{
 const store=makeMemoryStorage()
 const saver=createConditionSaver(5,store)
 const e1=model(false),v1=model(true)

 configureFailure(e1,'liftAxleAirLeak',{enabled:true,probability:33})
 activateFailure(e1,'liftAxleAirLeak',{severity:0.6})
 activateFailure(e1,'tyrePuncture',{axle:3,wheel:1})
 activateFailure(e1,'springFailure',{axle:4,side:-1,severity:0.75})
 e1.liftAir=3.4;e1.airPrimary=6.1;e1.engineWear=0.11

 configureFailure(v1,'gearboxFailure',{enabled:false,probability:45})
 activateFailure(v1,'turboFailure',{severity:0.8})
 activateFailure(v1,'shockAbsorberFailure',{axle:1,side:1,severity:0.9})
 v1.airSecondary=5.9

 // Ordinary reset must preserve all targeted failures, configs & reservoir pressures
 resetVehicle(e1,'ordinary')
 assert.equal(isFailureActive(e1,'liftAxleAirLeak'),true)
 assert.equal(getFailureTargets(e1,'tyrePuncture').length,1)
 assert.equal(e1.tyres[3][1].punctured,true)
 assert.equal(getSuspensionFailureSeverity(e1,'springFailure',4,-1),0.75)
 assert.ok(Math.abs(e1.liftAir-3.4)<1e-6)
 assert.ok(Math.abs(e1.airPrimary-6.1)<1e-6)

 assert.equal(saver.flush(e1),true)
 assert.equal(saveVehicleCondition(v1,store),true)
 assert.equal(JSON.parse(store.getItem(storageKeyFor(false))).version,CONDITION_SAVE_VERSION)

 // Reload into fresh trucks
 const e2=model(false),v2=model(true)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(loadVehicleCondition(v2,store).restored,true)
 assert.equal(isFailureActive(e2,'liftAxleAirLeak'),true)
 assert.equal(getFailure(e2,'liftAxleAirLeak').probability,33)
 assert.equal(e2.tyres[3][1].punctured,true)
 assert.equal(getSuspensionFailureSeverity(e2,'springFailure',4,-1),0.75)
 assert.equal(getSuspensionFailureSeverity(e2,'springFailure',4,1),0)
 assert.ok(Math.abs(e2.liftAir-3.4)<1e-6)
 assert.ok(Math.abs(e2.airPrimary-6.1)<1e-6)

 assert.equal(isFailureActive(v2,'turboFailure'),true)
 assert.equal(getFailure(v2,'gearboxFailure').enabled,false)
 assert.equal(getFailure(v2,'gearboxFailure').probability,45)
 assert.equal(getSuspensionFailureSeverity(v2,'shockAbsorberFailure',1,1),0.9)
 assert.ok(Math.abs(v2.airSecondary-5.9)<1e-6)
 assert.equal(isFailureActive(v2,'tyrePuncture'),false,'Eicher punctures must not leak into Volvo')

 // Diagnostic fault overlay on top of pre-existing ordinary targeted fault: must not contaminate save or destroy ordinary fault
 const beforeDiagWrites=store.writes
 assert.equal(activateDiagnosticFailure(e2,'tyrePuncture',{axle:0,wheel:0}),true)
 assert.equal(activateDiagnosticFailure(e2,'primaryBrakeLeak',{severity:1.0}),true)
 assert.equal(e2.tyres[0][0].punctured,true)
 stepPhysics(e2,idleInput,3)
 assert.ok(e2.airPrimary<5.0)
 assert.equal(saveVehicleCondition(e2,store),false,'Diagnostic Phase 4B fault must block saving')
 assert.equal(store.writes,beforeDiagWrites)

 assert.equal(exitDiagnosticMode(e2),true)
 assert.equal(e2.tyres[0][0].punctured,false,'Exiting diagnostic mode must undo diagnostic tyre puncture')
 assert.equal(e2.tyres[3][1].punctured,true,'Exiting diagnostic mode must preserve pre-existing ordinary tyre puncture')
 assert.equal(isFailureActive(e2,'primaryBrakeLeak'),false)
 assert.ok(Math.abs(e2.airPrimary-6.1)<1e-6,'Exiting diagnostic mode must restore original airPrimary')
 assert.ok(Math.abs(e2.liftAir-3.4)<1e-6,'Exiting diagnostic mode must restore original liftAir')
 assert.equal(saveVehicleCondition(e2,store),true,'Clean save must work after exiting diagnostic mode')

 // Backward compatibility with Phase 4A (v2) save (only 6 failures, no Phase 4B fields)
 const compatStore=makeMemoryStorage()
 compatStore.setItem(storageKeyFor(false),JSON.stringify({
  version:2,
  truck:'eicher',
  condition:{
   fuel:110,coolant:28,oil:20,batCharge:77,engineWear:0.06,
   failures:{
    coolantLeak:{enabled:true,probability:22,active:true,severity:0.5}
   }
  }
 }))
 const eCompat=model(false)
 assert.equal(loadVehicleCondition(eCompat,compatStore).restored,true)
 assert.equal(eCompat.fuel,110)
 assert.equal(isFailureActive(eCompat,'coolantLeak'),true)
 assert.equal(getFailure(eCompat,'coolantLeak').probability,22)
 assert.equal(isFailureActive(eCompat,'turboFailure'),false)
 assert.equal(getFailure(eCompat,'turboFailure').probability,0)
 assert.equal(eCompat.liftAir,8.5)
 console.log('14. Persistence, v2 backward compatibility & diagnostic isolation passed')
}

// 15. Frame-rate-independent brake & lift-axle leakage (120 Hz vs 30 Hz) + Phase 4A preservation
{
 const t120=model(false),t30=model(false)
 for(const u of [t120,t30]){
  u.ignition='off';u.airPrimary=8.2;u.airSecondary=8.2;u.liftAir=8.5
  activateFailure(u,'primaryBrakeLeak',{severity:0.7})
  activateFailure(u,'secondaryBrakeLeak',{severity:0.5})
  activateFailure(u,'liftAxleAirLeak',{severity:0.7})
 }
 stepPhysics(t120,idleInput,8,1/120)
 stepPhysics(t30,idleInput,8,1/30)
 assert.ok(Math.abs(t120.airPrimary-t30.airPrimary)<0.02,`primaryBrakeLeak must be dt-based (${t120.airPrimary.toFixed(3)} vs ${t30.airPrimary.toFixed(3)})`)
 assert.ok(Math.abs(t120.airSecondary-t30.airSecondary)<0.02,`secondaryBrakeLeak must be dt-based (${t120.airSecondary.toFixed(3)} vs ${t30.airSecondary.toFixed(3)})`)
 assert.ok(Math.abs(t120.liftAir-t30.liftAir)<0.02,`liftAxleAirLeak must be dt-based (${t120.liftAir.toFixed(3)} vs ${t30.liftAir.toFixed(3)})`)

 // Phase 4A preservation spot-check: alternator full -> partial transition still works
 const alt=model(false)
 alt.ignition='running';alt.gear=0;alt.rpm=1600;alt.batCharge=55;alt.headlights=true
 activateFailure(alt,'alternatorFailure',{severity:1.0})
 updateElectrical(alt,DT)
 assert.equal(alt.altFault,true)
 assert.equal(alt.altAmps,0)
 activateFailure(alt,'alternatorFailure',{severity:0.5})
 updateElectrical(alt,DT)
 assert.equal(alt.altFault,false)
 assert.equal(alt.alternator,true)
 console.log('15. Frame-rate-independent leakage & Phase 4A preservation passed')
}

// 16. Eicher lift-axle pressure loss while moving: progressive deceleration, auto cancel, low-air warning & stationary lock
{
 const t=model(false)
 t.ignition='running';t.gear=5;t.dir=1;t.rpm=1500;t.airPrimary=8.2;t.airSecondary=8.2
 setLoad(t,16000)
 t.speed=15;t.liftAir=1.65;t.auto=54;t.guided=true
 assert.equal(axleOverloaded(t),false)
 assert.equal(activateFailure(t,'liftAxleAirLeak',{severity:0.85}),true)

 // Step tick-by-tick until liftAir crosses below 1.5 bar while moving
 let crossed=false,prevSpeed=t.speed,speedAtCross=0,maxDrop=0
 for(let i=0;i<600;i++){
  prevSpeed=t.speed
  advance(t,{gas:1,brake:0,steer:0},DT)
  const drop=prevSpeed-t.speed
  if(axleOverloaded(t)){
   if(!crossed){
    crossed=true
    speedAtCross=t.speed
    assert.ok(speedAtCross>10,`Crossing low suspension-air threshold while moving must NOT snap speed to 0 (got ${speedAtCross.toFixed(2)} m/s)`)
    assert.equal(t.auto,0,'Low-air overload while moving must cancel automatic driving')
    assert.equal(t.guided,false,'Low-air overload while moving must cancel guided mode')
    assert.equal(t.pedal,0,'Low-air overload while moving must cut propulsion pedal')
    assert.equal(t.liftAirLow,true,'Low suspension air pressure flag must be active')
    assert.ok(getMaintenanceStatus(t).warnings.includes('Low suspension air pressure'),'Maintenance status must warn of low suspension air pressure')
   }
   maxDrop=Math.max(maxDrop,drop)
  }
  if(crossed&&t.speed===0)break
 }
 assert.equal(crossed,true,'liftAxleAirLeak must drain liftAir across overload threshold during drive')
 assert.ok(maxDrop<0.1,`Deceleration must be smooth per physics step, not instantaneous (maxDrop=${maxDrop.toFixed(4)} m/s)`)

 // Continue stepping until fully stopped (if still decelerating)
 if(t.speed>0)stepPhysics(t,{gas:1,brake:0,steer:0},12)
 assert.equal(t.speed,0,'Truck must progressively decelerate to a complete stop under low suspension-air overload')

 // Once stationary, full throttle must NOT move truck until lift-axle pressure recovers
 const xStopped=t.x,zStopped=t.z
 stepPhysics(t,{gas:1,brake:0,steer:0},2)
 assert.equal(t.speed,0,'Once stationary under low suspension air, propulsion must remain locked')
 assert.equal(t.x,xStopped);assert.equal(t.z,zStopped)
 assert.ok(t.airPrimary>=8.0&&t.airSecondary>=8.0,'Brake reservoirs must remain unaffected by lift-axle leak')

 // Repair leak and let suspension reservoir recharge -> movement unlocked cleanly
 assert.equal(repairFailure(t,'liftAxleAirLeak'),true)
 stepPhysics(t,{gas:0,brake:0,steer:0},22)
 assert.ok(t.liftAir>=1.5&&axleOverloaded(t)===false)
 t.gear=1
 stepPhysics(t,{gas:1,brake:0,steer:0},1.5)
 assert.ok(t.speed>1.0,'Truck must resume driving once adequate lift-axle air support is restored')
 console.log(`16. Moving lift-axle pressure failure progressive deceleration & stationary lock passed (crossV=${speedAtCross.toFixed(2)} m/s, maxStepDrop=${maxDrop.toFixed(4)} m/s)`)
}

// 17. Individual suspension repair with all-axles (axle:-1) and overlapping whole-axle/corner targets + persistence & diagnostic isolation
{
 for(const isVolvo of [false,true]){
  const axleCount=isVolvo?4:5
  for(const failId of ['springFailure','shockAbsorberFailure']){
   // 17a. All-axles fault (axle:-1, side:0) -> repair single corner (0, -1) -> only (0, -1) cleared
   const t=model(isVolvo)
   assert.equal(activateFailure(t,failId,{axle:-1,side:0,severity:0.6}),true)
   assert.equal(repairFailure(t,failId,{axle:0,side:-1}),true)
   assert.equal(getSuspensionFailureSeverity(t,failId,0,-1),0,'Repaired corner (0,-1) must have 0 severity')
   assert.equal(getSuspensionFailureSeverity(t,failId,0,1),0.6,'Opposite corner (0,+1) must keep 0.6 severity')
   for(let a=1;a<axleCount;a++){
    assert.equal(getSuspensionFailureSeverity(t,failId,a,-1),0.6,`Unaffected axle ${a}L must keep 0.6 severity`)
    assert.equal(getSuspensionFailureSeverity(t,failId,a,1),0.6,`Unaffected axle ${a}R must keep 0.6 severity`)
   }

   // Repair entire axle 1 -> axle 1 both sides cleared, axles 0R & 2..end preserved
   assert.equal(repairFailure(t,failId,{axle:1,side:0}),true)
   assert.equal(getSuspensionFailureSeverity(t,failId,1,-1),0)
   assert.equal(getSuspensionFailureSeverity(t,failId,1,1),0)
   assert.equal(getSuspensionFailureSeverity(t,failId,0,1),0.6)
   for(let a=2;a<axleCount;a++){
    assert.equal(getSuspensionFailureSeverity(t,failId,a,-1),0.6)
    assert.equal(getSuspensionFailureSeverity(t,failId,a,1),0.6)
   }

   // 17b. Overlapping all-axles (0.4) + whole axle 2 (0.7) + corner (2, +1, 0.95)
   const ov=model(isVolvo)
   assert.equal(activateFailure(ov,failId,{axle:-1,side:0,severity:0.4}),true)
   assert.equal(activateFailure(ov,failId,{axle:2,side:0,severity:0.7}),true)
   assert.equal(activateFailure(ov,failId,{axle:2,side:1,severity:0.95}),true)

   // Repair corner (2, -1) -> (2,-1) becomes 0, (2,+1) keeps max 0.95, all other axles keep 0.4
   assert.equal(repairFailure(ov,failId,{axle:2,side:-1}),true)
   assert.equal(getSuspensionFailureSeverity(ov,failId,2,-1),0,'Repaired overlapped corner (2,-1) must be 0')
   assert.equal(getSuspensionFailureSeverity(ov,failId,2,1),0.95,'Overlapped opposite corner (2,+1) must preserve higher 0.95 severity')
   for(let a=0;a<axleCount;a++){
    if(a===2)continue
    assert.equal(getSuspensionFailureSeverity(ov,failId,a,-1),0.4)
    assert.equal(getSuspensionFailureSeverity(ov,failId,a,1),0.4)
   }

   // Repair overlapped corner (2, +1) -> must clear BOTH the 0.95 corner and underlying 0.7/0.4 contributions
   assert.equal(repairFailure(ov,failId,{axle:2,side:1}),true)
   assert.equal(getSuspensionFailureSeverity(ov,failId,2,1),0,'Repairing overlapped corner (2,+1) must clear all overlapping contributions')
   assert.equal(getSuspensionFailureSeverity(ov,failId,0,-1),0.4,'Other axles must remain intact')

   // Persistence round-trip preserves exact split targets after ordinary reset & save/reload
   const store=makeMemoryStorage()
   resetVehicle(ov,'ordinary')
   assert.equal(getSuspensionFailureSeverity(ov,failId,2,-1),0)
   assert.equal(getSuspensionFailureSeverity(ov,failId,2,1),0)
   assert.equal(getSuspensionFailureSeverity(ov,failId,0,-1),0.4)
   assert.equal(saveVehicleCondition(ov,store),true)
   const reloaded=model(isVolvo)
   assert.equal(loadVehicleCondition(reloaded,store).restored,true)
   assert.equal(getSuspensionFailureSeverity(reloaded,failId,2,-1),0)
   assert.equal(getSuspensionFailureSeverity(reloaded,failId,2,1),0)
   assert.equal(getSuspensionFailureSeverity(reloaded,failId,0,-1),0.4)

   // Diagnostic all-axles overlay + single-corner repair + exitDiagnosticMode preserves original persistent state
   assert.equal(activateDiagnosticFailure(reloaded,failId,{axle:-1,side:0,severity:0.9}),true)
   assert.equal(getSuspensionFailureSeverity(reloaded,failId,2,1),0.9)
   assert.equal(repairFailure(reloaded,failId,{axle:2,side:1}),true)
   assert.equal(getSuspensionFailureSeverity(reloaded,failId,2,1),0)
   assert.equal(saveVehicleCondition(reloaded,store),false,'Remaining diagnostic targets must keep saving blocked')
   assert.equal(exitDiagnosticMode(reloaded),true)
   assert.equal(getSuspensionFailureSeverity(reloaded,failId,2,1),0)
   assert.equal(getSuspensionFailureSeverity(reloaded,failId,0,-1),0.4,'Exiting diagnostic mode must restore exact pre-diagnostic split targets')
   assert.equal(saveVehicleCondition(reloaded,store),true)
  }
 }
 console.log('17. Individual suspension repair (all-axles axle:-1, overlaps, persistence & diagnostic isolation) passed (Eicher + Volvo)')
}

console.log('All Phase 4 Checkpoint B mechanical component failure tests passed!')
