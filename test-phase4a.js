import assert from 'node:assert/strict'
import {model,advance,resetVehicle} from './dist/physics.js'
import {ignite} from './dist/drive.js'
import {getSpec} from './dist/specs.js'
import {updateInstruments,chargeBatteries,coolStarter,refillCoolant,replaceEngineOil,serviceTruck,getMaintenanceStatus} from './dist/telemetry.js'
import {updateElectrical} from './dist/electrical.js'
import {
 FAILURE_IDS,getFailure,isFailureActive,getFailureSeverity,getActiveFailures,
 setFailureEnabled,setFailureProbability,configureFailure,
 activateFailure,activateDiagnosticFailure,repairFailure,clearDiagnosticFailures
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

function stepInstruments(t,seconds,speed,rpm,engineLoad,lugging=0,dt=DT){
 t.rpm=rpm;t.engineLoad=engineLoad;t.pedal=engineLoad;t.lugging=lugging
 const n=Math.round(seconds/dt)
 for(let i=0;i<n;i++)updateInstruments(t,dt,speed,0)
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

// 1. Healthy baseline behaviour & default failure configuration (Eicher + Volvo)
{
 assert.equal(FAILURE_IDS.length,6,'Checkpoint 4A must register exactly the 6 core failure types')
 for(const isVolvo of [false,true]){
  const t=model(isVolvo)
  assert.deepEqual(getActiveFailures(t),[],'Fresh truck must have no active failures')
  for(const id of FAILURE_IDS){
   const f=getFailure(t,id)
   assert.equal(f.enabled,true)
   assert.equal(f.probability,0,'Default probability must be 0%')
   assert.equal(f.active,false)
   assert.equal(f.severity,0)
  }
  // Setting high probability (100%) must remain configuration-only in Phase 4A (no random triggers)
  for(const id of FAILURE_IDS)setFailureProbability(t,id,100)
  t.ignition='running';t.gear=0
  stepInstruments(t,120,16,1450,0.32)
  assert.deepEqual(getActiveFailures(t),[],'Phase 4A must not randomly trigger failures even at 100% probability')
  assert.equal(t.overheating,false)
  assert.equal(t.coolant,t.coolantCap)
  assert.equal(t.oil,t.oilCap)
  assert.equal(t.engineWear,0)
  assert.equal(getMaintenanceStatus(t).status,'OK')

  // Probability clamping & independent enable/disable guard
  setFailureProbability(t,'coolantLeak',145)
  assert.equal(getFailure(t,'coolantLeak').probability,100)
  setFailureProbability(t,'coolantLeak',-20)
  assert.equal(getFailure(t,'coolantLeak').probability,0)
  setFailureEnabled(t,'coolantLeak',false)
  assert.equal(activateFailure(t,'coolantLeak',{severity:0.6}),false,'Disabled failure must reject ordinary activation')
  assert.equal(isFailureActive(t,'coolantLeak'),false)
  assert.equal(activateDiagnosticFailure(t,'coolantLeak',0.6),true,'Manual diagnostic activation must still work when disabled')
  assert.equal(isFailureActive(t,'coolantLeak'),true)
  clearDiagnosticFailures(t)
  assert.equal(isFailureActive(t,'coolantLeak'),false)
 }
 console.log('1. Healthy baseline, configuration-only probability & enable/disable passed (Eicher + Volvo)')
}

// 2. Failure 1: Battery deterioration affects voltage, capacity & cranking
{
 for(const isVolvo of [false,true]){
  const healthy=model(isVolvo),weak=model(isVolvo),severe=model(isVolvo)
  for(const u of [healthy,weak,severe]){u.ignition='off';u.rpm=0;u.crank=0}
  activateFailure(weak,'batteryDeterioration',{severity:0.55})
  activateFailure(severe,'batteryDeterioration',{severity:0.85})
  updateElectrical(healthy,0);updateElectrical(weak,0);updateElectrical(severe,0)

  assert.ok(weak.battery<healthy.battery-0.5,'Deteriorated battery must lower open-circuit terminal voltage')
  assert.ok(severe.battery<weak.battery,'Higher deterioration severity must reduce voltage further')
  assert.ok(weak.batAh<healthy.batAh,'Battery deterioration must reduce effective usable Ah capacity')

  // Moderate deterioration cranks slower than healthy 0.82 s baseline
  assert.equal(ignite(healthy),true)
  assert.equal(ignite(weak),true)
  stepPhysics(healthy,idleInput,0.85)
  stepPhysics(weak,idleInput,0.85)
  assert.equal(healthy.ignition,'running','Healthy truck must finish cranking near 0.82 s')
  assert.equal(weak.ignition,'starting','Moderately deteriorated battery must crank noticeably slower')
  stepPhysics(weak,idleInput,1.5)
  assert.equal(weak.ignition,'running','Moderately deteriorated battery should eventually catch')

  // Severe deterioration collapses voltage under starter load
  assert.equal(ignite(severe),true)
  stepPhysics(severe,idleInput,0.2)
  assert.equal(severe.ignition,'off','Severely deteriorated battery must collapse under cranking load')
  assert.match(severe.starterFailed,/voltage|crank/i)
 }
 console.log('2. Battery deterioration (voltage, capacity, slow crank & collapse) passed (Eicher + Volvo)')
}

// 3. Failure 2: Alternator failure reduces or stops charging without stopping running engine
{
 for(const isVolvo of [false,true]){
  const partial=model(isVolvo),full=model(isVolvo)
  for(const u of [partial,full]){
   u.ignition='running';u.gear=0;u.rpm=1500;u.batCharge=60;u.headlights=true;u.fanSpeed=3
  }
  const ref=model(isVolvo)
  ref.ignition='running';ref.gear=0;ref.rpm=1500;ref.batCharge=60;ref.headlights=true;ref.fanSpeed=3
  updateElectrical(ref,DT)

  activateFailure(partial,'alternatorFailure',{severity:0.7})
  activateFailure(full,'alternatorFailure',{severity:1.0})
  stepInstruments(partial,10,0,1500,0.15)
  stepInstruments(full,10,0,1500,0.15)

  assert.equal(partial.ignition,'running','Partial alternator failure must not stop running engine')
  assert.equal(full.ignition,'running','Full alternator failure must not instantly stop running engine')
  assert.ok(partial.altMaxAvail<ref.altMaxAvail*0.4,'Partial alternator failure must reduce available output by severity')
  assert.equal(full.altAmps,0,'Full alternator failure must stop charging output')
  assert.equal(full.alternator,false)
  assert.ok(full.batCharge<60,'Running with failed alternator and loads must discharge battery')
  assert.ok(getMaintenanceStatus(full).warnings.includes('Alternator fault'))
 }
 console.log('3. Alternator failure (partial & full, engine keeps running) passed (Eicher + Volvo)')
}

// 4. Failure 3: Starter motor failure prevents cranking without stopping an already running engine
{
 for(const isVolvo of [false,true]){
  const running=model(isVolvo)
  running.ignition='running';running.gear=0;running.rpm=1200
  activateFailure(running,'starterFailure')
  stepPhysics(running,idleInput,1.0)
  assert.equal(running.ignition,'running','Starter failure must NOT stop an already running engine')
  assert.ok(running.rpm>400)

  // Shut engine off, then attempt restart -> must block cranking
  running.ignition='off';running.rpm=0
  assert.equal(ignite(running),false,'Starter motor failure must prevent cranking')
  assert.equal(running.ignition,'off')
  assert.equal(running.starterState,'failed')
  assert.match(running.startBlocked||'',/starter|failed/i)

  // Cooling starter alone must not repair mechanical starter failure
  coolStarter(running)
  assert.equal(ignite(running),false,'coolStarter() must not bypass mechanical starter failure')

  // Mid-crank starter failure aborts cranking cleanly
  const mid=model(isVolvo)
  mid.ignition='off';mid.rpm=0;mid.crank=0
  assert.equal(ignite(mid),true)
  stepPhysics(mid,idleInput,0.15)
  assert.equal(mid.ignition,'starting')
  activateFailure(mid,'starterFailure')
  stepPhysics(mid,idleInput,0.05)
  assert.equal(mid.ignition,'off','Starter failure triggered mid-crank must abort cranking')
  assert.equal(mid.starterState,'failed')
 }
 console.log('4. Starter motor failure (blocks cranking, leaves running engine intact) passed (Eicher + Volvo)')
}

// 5. Failure 4 & 5: Coolant leakage & Oil leakage trigger existing warnings, derating & wear
{
 for(const isVolvo of [false,true]){
  // 5a. Coolant leak -> low coolant -> overheating -> derate + wear
  const cTruck=model(isVolvo)
  cTruck.ignition='running'
  activateFailure(cTruck,'coolantLeak',{severity:0.85})
  stepInstruments(cTruck,160,12,1550,0.60)
  assert.ok(cTruck.coolant<cTruck.coolantCap*0.40,'Coolant leak must visibly drain coolant level')
  assert.equal(cTruck.coolantLow,true,'Drained coolant must trigger existing coolantLow warning')
  assert.equal(cTruck.overheating,true,'Coolant leak under load must trigger existing overheating')
  assert.ok(cTruck.thermalDerate<0.9,'Overheating from coolant leak must trigger existing thermalDerate')
  assert.ok(cTruck.engineWear>0,'Critical overheating from coolant leak must accumulate engineWear')

  // 5b. Oil leak -> low oil level -> low oil pressure -> lubeDerate + wear
  const oTruck=model(isVolvo)
  oTruck.ignition='running'
  activateFailure(oTruck,'oilLeak',{severity:0.85})
  stepInstruments(oTruck,150,12,1550,0.55)
  assert.ok(oTruck.oil<oTruck.oilCap*0.35,'Oil leak must visibly drain engine oil')
  assert.equal(oTruck.oilLevelLow,true,'Drained oil must trigger existing oilLevelLow warning')
  assert.equal(oTruck.oilLow,true,'Severely drained oil must trigger existing oilLow pressure warning')
  assert.ok(oTruck.oilBar<getSpec(isVolvo).oilLowBar)
  assert.ok(oTruck.lubeDerate<1,'Low oil pressure must engage existing lubeDerate')
  assert.ok(oTruck.engineWear>0.02,'Insufficient lubrication from oil leak must accumulate engineWear')
 }
 console.log('5. Coolant leakage & engine oil leakage physics passed (Eicher + Volvo)')
}

// 6. Failure 6: Radiator fan failure disables fan cooling while preserving natural airflow
{
 for(const isVolvo of [false,true]){
  const healthySlow=model(isVolvo),failedSlow=model(isVolvo),failedFast=model(isVolvo)
  for(const u of [healthySlow,failedSlow,failedFast]){
   u.ignition='running'
   u.payload=24000;u.mass=u.tareMass+24000
  }
  activateFailure(failedSlow,'radiatorFanFailure')
  activateFailure(failedFast,'radiatorFanFailure')

  stepInstruments(healthySlow,180,3.0,1300,1.0,0.5)
  stepInstruments(failedSlow,180,3.0,1300,1.0,0.5)
  stepInstruments(failedFast,180,22.0,1700,0.85,0.0)

  assert.ok(healthySlow.coolingFan>0.5,'Healthy low-speed heavy climb must engage radiator fan')
  assert.equal(failedSlow.coolingFan,0,'Radiator fan failure must disable fan cooling')
  assert.equal(failedFast.coolingFan,0,'Radiator fan failure must keep fan disabled at highway speed too')
  assert.ok(failedSlow.temp>healthySlow.temp+12,'Missing fan at low speed must cause significantly higher temperature')
  assert.equal(failedSlow.overheating,true,'Sustained heavy low-speed climb without fan must overheat')
  assert.ok(failedFast.temp<failedSlow.temp-15,'Natural highway ram airflow must still cool engine without fan')
  assert.equal(failedFast.overheating,false,'Highway airflow must preserve normal cooling when fan fails')
 }
 console.log('6. Radiator fan failure (disables fan, preserves natural airflow) passed (Eicher + Volvo)')
}

// 7. Frame-rate-independent coolant & oil leakage (120 Hz vs 30 Hz vs 10 Hz over identical sim time)
{
 const t120=model(false),t30=model(false),t10=model(false)
 for(const u of [t120,t30,t10]){
  u.ignition='running'
  activateFailure(u,'coolantLeak',{severity:0.7})
  activateFailure(u,'oilLeak',{severity:0.7})
 }
 stepInstruments(t120,60,12,1500,0.5,0,1/120)
 stepInstruments(t30,60,12,1500,0.5,0,1/30)
 stepInstruments(t10,60,12,1500,0.5,0,1/10)

 assert.ok(Math.abs(t120.coolant-t30.coolant)<0.05,`Coolant leak must be dt-based (120Hz=${t120.coolant.toFixed(3)} vs 30Hz=${t30.coolant.toFixed(3)})`)
 assert.ok(Math.abs(t120.coolant-t10.coolant)<0.12,`Coolant leak must stay consistent at 10Hz (${t10.coolant.toFixed(3)})`)
 assert.ok(Math.abs(t120.oil-t30.oil)<0.05,`Oil leak must be dt-based (120Hz=${t120.oil.toFixed(3)} vs 30Hz=${t30.oil.toFixed(3)})`)
 assert.ok(Math.abs(t120.oil-t10.oil)<0.12,`Oil leak must stay consistent at 10Hz (${t10.oil.toFixed(3)})`)
 console.log(`7. Frame-rate-independent leakage passed (coolant: ${t120.coolant.toFixed(3)} vs ${t30.coolant.toFixed(3)} L; oil: ${t120.oil.toFixed(3)} vs ${t30.oil.toFixed(3)} L)`)
}

// 8. Combined failures & strict component-specific repair isolation
{
 const t=model(false)
 t.ignition='running';t.gear=0;t.rpm=1500;t.headlights=true
 activateFailure(t,'batteryDeterioration',{severity:0.6})
 activateFailure(t,'alternatorFailure',{severity:1.0})
 activateFailure(t,'starterFailure')
 activateFailure(t,'coolantLeak',{severity:0.7})
 activateFailure(t,'oilLeak',{severity:0.7})
 activateFailure(t,'radiatorFanFailure')
 configureFailure(t,'alternatorFailure',{probability:35})
 assert.equal(getActiveFailures(t).length,6)

 stepInstruments(t,45,6,1500,0.6)
 assert.ok(t.batCharge<100,'Combined battery+alternator fault must discharge pack')
 assert.ok(t.coolant<t.coolantCap,'Combined coolant leak must lower coolant')
 assert.ok(t.oil<t.oilCap,'Combined oil leak must lower oil')
 assert.equal(t.coolingFan,0,'Combined fan failure must keep fan off')

 // Repair ONLY alternatorFailure -> charging resumes, all other 5 failures stay active, probability config preserved!
 repairFailure(t,'alternatorFailure')
 assert.equal(isFailureActive(t,'alternatorFailure'),false)
 assert.equal(getFailure(t,'alternatorFailure').probability,35,'Repair must preserve configured probability')
 assert.equal(getActiveFailures(t).length,5,'Repairing alternator must not clear other 5 active faults')
 updateElectrical(t,DT)
 assert.equal(t.alternator,true,'Repaired alternator must resume charging')
 assert.equal(isFailureActive(t,'batteryDeterioration'),true)

 // Repair ONLY coolantLeak -> coolant stops leaking while oilLeak keeps leaking
 const coolAfterFix=t.coolant,oilBeforeStep=t.oil
 repairFailure(t,'coolantLeak')
 assert.equal(isFailureActive(t,'coolantLeak'),false)
 assert.equal(isFailureActive(t,'oilLeak'),true)
 stepInstruments(t,15,6,1500,0.5)
 assert.ok(Math.abs(t.coolant-coolAfterFix)<0.05,'Repaired coolant leak must stop losing coolant')
 assert.ok(t.oil<oilBeforeStep-0.5,'Unrepaired oil leak must continue leaking')

 // Refill coolant / replace oil must not repair unrelated leaks or starter failure
 refillCoolant(t);replaceEngineOil(t);chargeBatteries(t)
 assert.equal(isFailureActive(t,'oilLeak'),true,'replaceEngineOil() must not silently repair oilLeak')
 assert.equal(isFailureActive(t,'starterFailure'),true,'chargeBatteries() must not silently repair starterFailure')
 assert.equal(isFailureActive(t,'batteryDeterioration'),true,'chargeBatteries() must not silently repair batteryDeterioration')

 // Repair starterFailure alone -> engine can crank once turned off, radiatorFanFailure still active
 repairFailure(t,'starterFailure')
 assert.equal(isFailureActive(t,'starterFailure'),false)
 assert.equal(isFailureActive(t,'radiatorFanFailure'),true)

 // Full workshop service repairs all remaining failures while keeping probability configuration
 serviceTruck(t)
 assert.deepEqual(getActiveFailures(t),[],'Full serviceTruck() must repair all active failures')
 assert.equal(getFailure(t,'alternatorFailure').probability,35,'serviceTruck() must preserve user failure probability settings')
 console.log('8. Combined failures & component-specific repair isolation passed')
}

// 9. Independent Eicher & Volvo configuration/state persistence across ordinary resets & reloads
{
 const store=makeMemoryStorage()
 const e1=model(false),v1=model(true)

 configureFailure(e1,'coolantLeak',{enabled:true,probability:42})
 configureFailure(e1,'starterFailure',{enabled:false,probability:15})
 activateFailure(e1,'coolantLeak',{severity:0.65})
 activateFailure(e1,'radiatorFanFailure',{severity:1.0})
 e1.coolant=24

 configureFailure(v1,'alternatorFailure',{enabled:true,probability:75})
 activateFailure(v1,'alternatorFailure',{severity:0.5})
 activateFailure(v1,'batteryDeterioration',{severity:0.45})
 v1.batCharge=74

 // Ordinary reset must preserve both failure configs AND active non-diagnostic faults!
 resetVehicle(e1,'ordinary')
 assert.equal(isFailureActive(e1,'coolantLeak'),true,'Ordinary reset must preserve active coolantLeak')
 assert.equal(getFailureSeverity(e1,'coolantLeak'),0.65)
 assert.equal(isFailureActive(e1,'radiatorFanFailure'),true)
 assert.equal(getFailure(e1,'coolantLeak').probability,42)
 assert.equal(getFailure(e1,'starterFailure').enabled,false)
 assert.equal(e1.coolant,24)

 assert.equal(saveVehicleCondition(e1,store),true)
 assert.equal(saveVehicleCondition(v1,store),true)

 const savedE=JSON.parse(store.getItem(storageKeyFor(false)))
 assert.equal(savedE.version,CONDITION_SAVE_VERSION)

 // Reload into fresh trucks
 const e2=model(false),v2=model(true)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(loadVehicleCondition(v2,store).restored,true)

 assert.deepEqual(getActiveFailures(e2),['coolantLeak','radiatorFanFailure'])
 assert.equal(getFailure(e2,'coolantLeak').probability,42)
 assert.equal(getFailure(e2,'starterFailure').enabled,false)
 assert.equal(getFailure(e2,'starterFailure').probability,15)
 assert.equal(e2.coolant,24)

 assert.deepEqual(getActiveFailures(v2),['batteryDeterioration','alternatorFailure'])
 assert.equal(getFailure(v2,'alternatorFailure').probability,75)
 assert.equal(getFailureSeverity(v2,'alternatorFailure'),0.5)
 assert.equal(getFailureSeverity(v2,'batteryDeterioration'),0.45)
 assert.ok(Math.abs(v2.batCharge-74)<1e-6)
 assert.equal(isFailureActive(v2,'coolantLeak'),false,'Eicher faults must not leak into Volvo save')
 console.log('9. Independent Eicher & Volvo failure config/state persistence passed')
}

// 10. Diagnostic fault testing & diagnostic reset isolation (zero save contamination)
{
 const store=makeMemoryStorage()
 const saver=createConditionSaver(5,store)
 const t=model(false)
 configureFailure(t,'oilLeak',{enabled:true,probability:20})
 t.coolant=30;t.oil=22;t.engineWear=0.05
 assert.equal(saver.flush(t),true)
 const baselineWrites=store.writes

 // 10a. Manual diagnostic fault activation on live truck must block saving contaminated state
 assert.equal(activateDiagnosticFailure(t,'coolantLeak',0.9),true)
 stepInstruments(t,40,12,1500,0.6)
 assert.ok(t.coolant<26,'Diagnostic coolant leak must act physically during test')
 assert.equal(saveVehicleCondition(t,store),false,'saveVehicleCondition must refuse while diagnostic fault is active')
 assert.equal(saver.flush(t),false,'Throttled saver must refuse while diagnostic fault is active')
 assert.equal(store.writes,baselineWrites,'Saved condition must remain uncontaminated')

 // Ordinary reset clears diagnostic-only faults
 resetVehicle(t,'ordinary')
 assert.equal(isFailureActive(t,'coolantLeak'),false,'Diagnostic fault must not become persistent across ordinary reset')

 // 10b. Diagnostic test reset clears active faults and blocks saving
 resetVehicle(t,'diagnostic')
 assert.equal(t.diagnosticMode,true)
 activateFailure(t,'oilLeak',{severity:1.0})
 stepInstruments(t,30,12,1500,0.6)
 assert.equal(saveVehicleCondition(t,store),false,'Diagnostic mode must never overwrite ordinary saved condition')
 assert.equal(store.writes,baselineWrites)

 // Reloading original save yields exact untouched baseline
 const cleanReload=model(false)
 assert.equal(loadVehicleCondition(cleanReload,store).restored,true)
 assert.equal(cleanReload.coolant,30)
 assert.equal(cleanReload.oil,22)
 assert.equal(cleanReload.engineWear,0.05)
 assert.deepEqual(getActiveFailures(cleanReload),[])
 assert.equal(getFailure(cleanReload,'oilLeak').probability,20)
 console.log('10. Diagnostic fault & reset isolation (zero save contamination) passed')
}

// 11. Backward compatibility with Phase 3B (version 1) saves
{
 const store=makeMemoryStorage()
 store.setItem(storageKeyFor(false),JSON.stringify({
  version:1,
  truck:'eicher',
  savedAt:1700000000000,
  condition:{
   fuel:140,coolant:26,oil:19,oilQuality:81,
   bat1Charge:72,bat2Charge:72,batCharge:72,batAh:93.6,batHealth:100,
   altHealth:1,altFault:false,batTimeScale:84,
   engineWear:0.09,clutchWear:0.04,gearboxWear:0.02,brakeWear:86,tyreWear:88,airLeak:0,
   operatingHours:9.5,odometerKm:310,kmSinceService:310,hoursSinceService:9.5,
   kmSinceOilService:310,hoursSinceOilService:9.5
  }
 }))
 const e=model(false)
 activateFailure(e,'coolantLeak',{severity:0.8}) // pre-existing in-memory fault must be cleared by clean v1 load
 const res=loadVehicleCondition(e,store)
 assert.deepEqual(res,{ok:true,restored:true,reason:'ok'})
 assert.equal(e.fuel,140)
 assert.equal(e.coolant,26)
 assert.equal(e.oil,19)
 assert.ok(Math.abs(e.batCharge-72)<1e-6)
 assert.equal(e.engineWear,0.09)
 assert.deepEqual(getActiveFailures(e),[],'Phase 3B v1 save without failures block must initialize cleanly to no active faults')
 for(const id of FAILURE_IDS){
  assert.equal(getFailure(e,id).probability,0)
  assert.equal(getFailure(e,id).enabled,true)
 }
 console.log('11. Backward compatibility with Phase 3B (v1) saves passed')
}

console.log('All Phase 4 Checkpoint A mechanical failure tests passed!')
