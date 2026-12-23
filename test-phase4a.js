import assert from 'node:assert/strict'
import {model,advance,resetVehicle} from './dist/physics.js'
import {ignite} from './dist/drive.js'
import {getSpec} from './dist/specs.js'
import {updateInstruments,chargeBatteries,coolStarter,refillCoolant,replaceEngineOil,serviceTruck,getMaintenanceStatus} from './dist/telemetry.js'
import {updateElectrical} from './dist/electrical.js'
import {
 FAILURE_IDS,PHASE4A_FAILURE_IDS,getSupportedFailureIds,getFailure,isFailureActive,getFailureSeverity,getActiveFailures,
 setFailureEnabled,setFailureProbability,configureFailure,applyFailureState,
 activateFailure,activateDiagnosticFailure,repairFailure,clearDiagnosticFailures,exitDiagnosticMode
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
 assert.ok(FAILURE_IDS.length>=6,'Failure registry must include all 6 core Phase 4A failure types')
 for(const id of PHASE4A_FAILURE_IDS)assert.ok(FAILURE_IDS.includes(id),`Core Phase 4A failure ${id} must remain registered`)
 for(const isVolvo of [false,true]){
  const t=model(isVolvo)
  const supported=getSupportedFailureIds(isVolvo)
  assert.deepEqual(getActiveFailures(t),[],'Fresh truck must have no active failures')
  for(const id of supported){
   const f=getFailure(t,id)
   assert.equal(f.enabled,true)
   assert.equal(f.probability,0,'Default probability must be 0%')
   assert.equal(f.active,false)
   assert.equal(f.severity,0)
  }
  // Zero probability (and disabled failures at 100%) must never randomly trigger failures
  t.ignition='running';t.gear=0
  stepInstruments(t,120,16,1450,0.32)
  assert.deepEqual(getActiveFailures(t),[],'0% probability must never randomly trigger failures')
  for(const id of supported){setFailureEnabled(t,id,false);setFailureProbability(t,id,100)}
  stepInstruments(t,60,16,1450,0.32)
  assert.deepEqual(getActiveFailures(t),[],'Disabled failures must never trigger even at 100% probability')
  for(const id of supported){setFailureEnabled(t,id,true);setFailureProbability(t,id,0)}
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

// 5. Failure 4 & 5: Coolant leakage & diesel leakage trigger existing warnings, derating & wear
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

  // 5b. Diesel leak drains fuel with engine off; engine oil remains isolated.
  const oTruck=model(isVolvo)
  oTruck.ignition='off';oTruck.fuel=10
  const initialOil=oTruck.oil
  activateFailure(oTruck,'fuelLeak',{severity:1})
  stepInstruments(oTruck,20,0,0,0)
  assert.ok(oTruck.fuel<8,'Fuel leak must drain tank with engine off')
  assert.equal(oTruck.oil,initialOil,'Fuel leakage must not drain engine oil')
  assert.ok(getMaintenanceStatus(oTruck).warnings.includes('Fuel leak'))
  stepPhysics(oTruck,idleInput,100)
  assert.equal(oTruck.fuel,0)
  assert.equal(oTruck.fuelLeakRateLps,0)
  assert.equal(oTruck.oil,initialOil)

 }
 console.log('5. Coolant leakage & diesel leakage physics passed (Eicher + Volvo)')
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

// 7. Frame-rate-independent coolant & fuel leakage (120 Hz vs 30 Hz vs 10 Hz over identical sim time)
{
 const t120=model(false),t30=model(false),t10=model(false)
 for(const u of [t120,t30,t10]){
  u.ignition='running'
  activateFailure(u,'coolantLeak',{severity:0.7})
  activateFailure(u,'fuelLeak',{severity:0.7})
 }
 stepInstruments(t120,60,12,1500,0.5,0,1/120)
 stepInstruments(t30,60,12,1500,0.5,0,1/30)
 stepInstruments(t10,60,12,1500,0.5,0,1/10)

 assert.ok(Math.abs(t120.coolant-t30.coolant)<0.05,`Coolant leak must be dt-based (120Hz=${t120.coolant.toFixed(3)} vs 30Hz=${t30.coolant.toFixed(3)})`)
 assert.ok(Math.abs(t120.coolant-t10.coolant)<0.12,`Coolant leak must stay consistent at 10Hz (${t10.coolant.toFixed(3)})`)
 assert.ok(Math.abs(t120.fuel-t30.fuel)<0.05,`Fuel leak must be dt-based (120Hz=${t120.fuel.toFixed(3)} vs 30Hz=${t30.fuel.toFixed(3)})`)
 assert.ok(Math.abs(t120.fuel-t10.fuel)<0.12,`Fuel leak must stay consistent at 10Hz (${t10.fuel.toFixed(3)})`)
 console.log(`7. Frame-rate-independent leakage passed (coolant: ${t120.coolant.toFixed(3)} vs ${t30.coolant.toFixed(3)} L; fuel: ${t120.fuel.toFixed(3)} vs ${t30.fuel.toFixed(3)} L)`)
}

// 8. Combined failures & strict component-specific repair isolation
{
 const t=model(false)
 t.ignition='running';t.gear=0;t.rpm=1500;t.headlights=true
 activateFailure(t,'batteryDeterioration',{severity:0.6})
 activateFailure(t,'alternatorFailure',{severity:1.0})
 activateFailure(t,'starterFailure')
 activateFailure(t,'coolantLeak',{severity:0.7})
 activateFailure(t,'fuelLeak',{severity:0.7})
 activateFailure(t,'radiatorFanFailure')
 configureFailure(t,'alternatorFailure',{probability:35})
 assert.equal(getActiveFailures(t).length,6)

 stepInstruments(t,45,6,1500,0.6)
 assert.ok(t.batCharge<100,'Combined battery+alternator fault must discharge pack')
 assert.ok(t.coolant<t.coolantCap,'Combined coolant leak must lower coolant')
 assert.ok(t.fuel<29,'Combined fuel leak must lower fuel')
 assert.equal(t.oil,t.oilCap)
 assert.equal(t.coolingFan,0,'Combined fan failure must keep fan off')

 // Repair ONLY alternatorFailure -> charging resumes, all other 5 failures stay active, probability config preserved!
 repairFailure(t,'alternatorFailure')
 assert.equal(isFailureActive(t,'alternatorFailure'),false)
 assert.equal(getFailure(t,'alternatorFailure').probability,35,'Repair must preserve configured probability')
 assert.equal(getActiveFailures(t).length,5,'Repairing alternator must not clear other 5 active faults')
 updateElectrical(t,DT)
 assert.equal(t.alternator,true,'Repaired alternator must resume charging')
 assert.equal(isFailureActive(t,'batteryDeterioration'),true)

 // Repair ONLY coolantLeak -> coolant stops leaking while fuelLeak keeps leaking
 const coolAfterFix=t.coolant,fuelBeforeStep=t.fuel
 repairFailure(t,'coolantLeak')
 assert.equal(isFailureActive(t,'coolantLeak'),false)
 assert.equal(isFailureActive(t,'fuelLeak'),true)
 stepInstruments(t,15,6,1500,0.5)
 assert.ok(Math.abs(t.coolant-coolAfterFix)<0.05,'Repaired coolant leak must stop losing coolant')
 assert.ok(t.fuel<fuelBeforeStep-0.5,'Unrepaired fuel leak must continue leaking')

 // Refill coolant / replace oil must not repair unrelated leaks or starter failure
 refillCoolant(t);replaceEngineOil(t);chargeBatteries(t)
 assert.equal(isFailureActive(t,'fuelLeak'),true,'replaceEngineOil() must not silently repair fuelLeak')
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
 configureFailure(t,'fuelLeak',{enabled:true,probability:20})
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
 activateFailure(t,'fuelLeak',{severity:1.0})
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
 assert.equal(getFailure(cleanReload,'fuelLeak').probability,20)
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
 for(const id of getSupportedFailureIds(false)){
  assert.equal(getFailure(e,id).probability,0)
  assert.equal(getFailure(e,id).enabled,true)
 }
 console.log('11. Backward compatibility with Phase 3B (v1) saves passed')
}


// 12. Diagnostic condition isolation: snapshot, pre-existing ordinary faults & clean save after exit (Eicher + Volvo)
{
 for(const isVolvo of [false,true]){
  const store=makeMemoryStorage()
  const saver=createConditionSaver(5,store)
  const t=model(isVolvo)

  // Establish rich persistent condition + pre-existing ordinary coolantLeak + config
  t.ignition='running';t.gear=0;t.rpm=1400;t.temp=88;t.oilTemp=91
  t.fuel=135;t.coolant=27;t.oil=18.5;t.oilQuality=78;t.batCharge=71;t.batHealth=92
  t.engineWear=0.09;t.clutchWear=0.04;t.gearboxWear=0.02;t.brakeWear=83;t.tyreWear=86
  t.operatingHours=7.4;t.odometerKm=215;t.kmSinceService=215;t.hoursSinceService=7.4
  t.kmSinceOilService=85;t.hoursSinceOilService=2.8
  configureFailure(t,'starterFailure',{enabled:false,probability:18})
  assert.equal(activateFailure(t,'coolantLeak',{severity:0.35}),true)
  updateElectrical(t,0)
  const expectedBatAh=t.batAh

  // 12a. Activate diagnostic fault of the SAME type (coolantLeak) + additional diagnostic faults, run simulation
  assert.equal(activateDiagnosticFailure(t,'coolantLeak',0.95),true)
  assert.equal(activateDiagnosticFailure(t,'fuelLeak',0.85),true)
  assert.equal(activateDiagnosticFailure(t,'alternatorFailure',1.0),true)
  assert.equal(getFailureSeverity(t,'coolantLeak'),0.95)
  stepInstruments(t,45,15,1600,0.7)
  assert.ok(t.coolant<20,'Diagnostic coolantLeak must drain coolant during testing')
  assert.equal(t.oil,18.5,'Diagnostic fuelLeak must not drain engine oil')
  assert.ok(t.fuel<135,'Diagnostic run burns fuel temporarily')
  assert.ok(t.operatingHours>7.4&&t.odometerKm>215,'Diagnostic run increments runtime counters temporarily')
  assert.equal(saveVehicleCondition(t,store),false,'Saving must remain blocked during diagnostic fault testing')
  assert.equal(saver.flush(t),false)

  // Clearing diagnostic faults must restore exact persistent condition AND pre-existing ordinary coolantLeak
  assert.equal(clearDiagnosticFailures(t),true)
  assert.equal(t.fuel,135,'clearDiagnosticFailures must restore original fuel')
  assert.equal(t.coolant,27,'clearDiagnosticFailures must restore original coolant')
  assert.equal(t.oil,18.5,'clearDiagnosticFailures must restore original oil')
  assert.equal(t.oilQuality,78)
  assert.ok(Math.abs(t.batCharge-71)<1e-6,'clearDiagnosticFailures must restore original battery SoC')
  assert.ok(Math.abs(t.batAh-expectedBatAh)<1e-6)
  assert.equal(t.batHealth,92)
  assert.equal(t.engineWear,0.09,'clearDiagnosticFailures must undo diagnostic engine wear')
  assert.equal(t.clutchWear,0.04)
  assert.equal(t.gearboxWear,0.02)
  assert.equal(t.brakeWear,83)
  assert.equal(t.tyreWear,86)
  assert.equal(t.operatingHours,7.4,'clearDiagnosticFailures must restore original operatingHours')
  assert.equal(t.odometerKm,215,'clearDiagnosticFailures must restore original odometerKm')
  assert.equal(t.kmSinceService,215)
  assert.equal(t.hoursSinceService,7.4)
  assert.equal(t.kmSinceOilService,85)
  assert.equal(t.hoursSinceOilService,2.8)
  assert.equal(t.temp,88,'clearDiagnosticFailures must restore pre-diagnostic runtime coolant temperature')
  assert.equal(isFailureActive(t,'coolantLeak'),true,'Pre-existing ordinary coolantLeak must NOT be destroyed')
  assert.equal(getFailure(t,'coolantLeak').diagnostic,false)
  assert.equal(getFailureSeverity(t,'coolantLeak'),0.35,'Pre-existing ordinary coolantLeak severity must be restored')
  assert.equal(isFailureActive(t,'fuelLeak'),false)
  assert.equal(isFailureActive(t,'alternatorFailure'),false)
  assert.equal(t.altFault,false)
  assert.equal(getFailure(t,'starterFailure').enabled,false)
  assert.equal(getFailure(t,'starterFailure').probability,18)

  // Subsequent save after exiting diagnostic testing succeeds and contains ZERO diagnostic damage
  assert.equal(saveVehicleCondition(t,store),true,'Saving must succeed after clearing diagnostic faults')
  const afterClear=model(isVolvo)
  assert.equal(loadVehicleCondition(afterClear,store).restored,true)
  assert.equal(afterClear.fuel,135)
  assert.equal(afterClear.coolant,27)
  assert.equal(afterClear.oil,18.5)
  assert.ok(Math.abs(afterClear.batCharge-71)<1e-6)
  assert.equal(afterClear.engineWear,0.09)
  assert.equal(afterClear.operatingHours,7.4)
  assert.equal(afterClear.odometerKm,215)
  assert.deepEqual(getActiveFailures(afterClear),['coolantLeak'])
  assert.equal(getFailureSeverity(afterClear,'coolantLeak'),0.35)

  // 12b. Ordinary reset while diagnostic faults are active also restores pre-diagnostic condition & ordinary faults
  assert.equal(activateDiagnosticFailure(t,'coolantLeak',0.95),true)
  assert.equal(activateDiagnosticFailure(t,'batteryDeterioration',0.8),true)
  stepInstruments(t,35,15,1600,0.7)
  assert.ok(t.coolant<22)
  resetVehicle(t,'ordinary')
  assert.equal(t.fuel,135)
  assert.equal(t.coolant,27,'Ordinary reset after diagnostic fault must restore original coolant')
  assert.equal(t.oil,18.5)
  assert.ok(Math.abs(t.batCharge-71)<1e-6)
  assert.equal(t.engineWear,0.09)
  assert.equal(t.operatingHours,7.4)
  assert.equal(t.odometerKm,215)
  assert.deepEqual(getActiveFailures(t),['coolantLeak'])
  assert.equal(getFailureSeverity(t,'coolantLeak'),0.35)
  assert.equal(isFailureActive(t,'batteryDeterioration'),false)

  // 12c. Diagnostic reset -> mutate -> exitDiagnosticMode() restores pre-diagnostic condition & allows clean save
  resetVehicle(t,'diagnostic')
  assert.equal(t.diagnosticMode,true)
  activateFailure(t,'fuelLeak',{severity:1.0})
  stepInstruments(t,30,15,1600,0.7)
  assert.equal(saveVehicleCondition(t,store),false)
  assert.equal(exitDiagnosticMode(t),true)
  assert.equal(t.diagnosticMode,false)
  assert.equal(t.coolant,27)
  assert.equal(t.oil,18.5)
  assert.equal(t.engineWear,0.09)
  assert.deepEqual(getActiveFailures(t),['coolantLeak'])
  assert.equal(getFailureSeverity(t,'coolantLeak'),0.35)
  assert.equal(saver.flush(t),true,'Throttled saver must save cleanly after exitDiagnosticMode()')
  const afterExit=model(isVolvo)
  assert.equal(loadVehicleCondition(afterExit,store).restored,true)
  assert.equal(afterExit.coolant,27)
  assert.equal(afterExit.oil,18.5)
  assert.equal(afterExit.engineWear,0.09)
  assert.equal(afterExit.operatingHours,7.4)
  assert.equal(afterExit.odometerKm,215)
  assert.deepEqual(getActiveFailures(afterExit),['coolantLeak'])
  assert.equal(getFailureSeverity(afterExit,'coolantLeak'),0.35)
 }
 console.log('12. Diagnostic condition isolation, ordinary-fault preservation & clean post-exit saves passed (Eicher + Volvo)')
}

// 13. Alternator severity transitions (full -> partial -> full -> partial -> repair) & legacy altFault preservation
{
 for(const isVolvo of [false,true]){
  const ref=model(isVolvo),t=model(isVolvo)
  for(const u of [ref,t]){
   u.ignition='running';u.gear=0;u.rpm=1600;u.batCharge=55;u.headlights=true
  }
  updateElectrical(ref,DT)
  const healthyMax=ref.altMaxAvail
  assert.ok(healthyMax>50)

  // Full failure sets altFault=true and stops charging
  assert.equal(activateFailure(t,'alternatorFailure',{severity:1.0}),true)
  assert.equal(t.altFault,true)
  updateElectrical(t,DT)
  assert.equal(t.altMaxAvail,0)
  assert.equal(t.altAmps,0)
  assert.equal(t.alternator,false)

  // Transition active alternatorFailure from full (1.0) to partial (0.5): must clear stale altFault & resume reduced charging
  assert.equal(activateFailure(t,'alternatorFailure',{severity:0.5}),true)
  assert.equal(t.altFault,false,'Transitioning alternatorFailure from full to partial must clear stale altFault')
  updateElectrical(t,DT)
  assert.equal(t.alternator,true,'Partial alternator failure must resume charging')
  assert.ok(Math.abs(t.altMaxAvail-healthyMax*0.5)<0.5,`Partial (0.5) altMaxAvail (${t.altMaxAvail.toFixed(1)}) must be ~50% of healthy (${healthyMax.toFixed(1)})`)
  assert.ok(t.altAmps>t.accessoryAmps,'Partial (0.5) alternator must carry headlights and recharge 55% pack')
  const socBefore=t.batCharge
  stepInstruments(t,4,0,1600,0.1)
  assert.ok(t.batCharge>socBefore,'Reduced charging under partial alternator failure must replenish battery SoC')

  // Transition back to full (0.98) then to partial (0.3)
  assert.equal(activateFailure(t,'alternatorFailure',{severity:0.98}),true)
  assert.equal(t.altFault,true)
  updateElectrical(t,DT)
  assert.equal(t.altAmps,0)
  assert.equal(activateFailure(t,'alternatorFailure',{severity:0.3}),true)
  assert.equal(t.altFault,false)
  updateElectrical(t,DT)
  assert.ok(Math.abs(t.altMaxAvail-healthyMax*0.7)<0.5,'Partial (0.3) failure must deliver ~70% alternator capacity')

  // Save/reload at full failure -> transition to partial must also clear altFault cleanly
  const store=makeMemoryStorage()
  assert.equal(activateFailure(t,'alternatorFailure',{severity:1.0}),true)
  assert.equal(saveVehicleCondition(t,store),true)
  const reloaded=model(isVolvo)
  assert.equal(loadVehicleCondition(reloaded,store).restored,true)
  reloaded.ignition='running';reloaded.gear=0;reloaded.rpm=1600;reloaded.batCharge=55;reloaded.headlights=true
  updateElectrical(reloaded,DT)
  assert.equal(reloaded.altFault,true)
  assert.equal(reloaded.altAmps,0)
  assert.equal(activateFailure(reloaded,'alternatorFailure',{severity:0.5}),true)
  assert.equal(reloaded.altFault,false,'Reloaded full alternatorFailure transitioning to partial must clear altFault')
  updateElectrical(reloaded,DT)
  assert.equal(reloaded.alternator,true)
  assert.ok(Math.abs(reloaded.altMaxAvail-healthyMax*0.5)<0.5)

  // Independent repair restores 100% output without touching unrelated failures
  activateFailure(reloaded,'coolantLeak',{severity:0.5})
  repairFailure(reloaded,'alternatorFailure')
  assert.equal(reloaded.altFault,false)
  assert.equal(reloaded.altHealth,1)
  assert.equal(isFailureActive(reloaded,'coolantLeak'),true,'Repairing alternator must not clear unrelated coolantLeak')
  updateElectrical(reloaded,DT)
  assert.ok(Math.abs(reloaded.altMaxAvail-healthyMax)<0.5)

  // Legacy direct t.altFault=true preservation & independent repair
  const legacy=model(isVolvo)
  legacy.ignition='running';legacy.gear=0;legacy.rpm=1600;legacy.batCharge=55;legacy.headlights=true
  legacy.altFault=true
  updateElectrical(legacy,DT)
  assert.equal(legacy.altAmps,0,'Legacy altFault=true must stop charging')
  assert.equal(legacy.alternator,false)
  activateFailure(legacy,'coolantLeak',{severity:0.5})
  repairFailure(legacy,'coolantLeak')
  assert.equal(legacy.altFault,true,'Repairing unrelated failure must preserve legacy altFault')
  const legStore=makeMemoryStorage()
  assert.equal(saveVehicleCondition(legacy,legStore),true)
  const legReload=model(isVolvo)
  assert.equal(loadVehicleCondition(legReload,legStore).restored,true)
  assert.equal(legReload.altFault,true,'Saving and reloading must preserve legacy altFault')
  repairFailure(legReload,'alternatorFailure')
  assert.equal(legReload.altFault,false,'Independent alternator repair must clear legacy altFault')
  legReload.ignition='running';legReload.gear=0;legReload.rpm=1600;legReload.batCharge=55
  updateElectrical(legReload,DT)
  assert.equal(legReload.alternator,true)
 }
 console.log('13. Alternator severity transitions & legacy altFault preservation passed (Eicher + Volvo)')
}

console.log('All Phase 4 Checkpoint A mechanical failure tests passed!')

// 14. Legacy oil leak configuration migrates without activating a different fault.
for(const v of [false,true]){
 const t=model(v)
 applyFailureState(t,{oilLeak:{enabled:true,probability:37,active:true,severity:1}})
 assert.equal(getFailure(t,'fuelLeak').probability,37)
 assert.equal(isFailureActive(t,'fuelLeak'),false)
 assert.equal(getFailure(t,'oilLeak'),null)
 const oil=t.oil
 t.fuel=.02;t.ignition='running';activateFailure(t,'fuelLeak',{severity:1})
 stepPhysics(t,idleInput,2)
 assert.equal(t.fuel,0)
 assert.equal(t.ignition,'empty')
 assert.equal(t.oil,oil)
}
console.log('14. Legacy oil fault migration and dry diesel tank shutdown passed')
