import assert from 'node:assert/strict'
import {model,advance,resetVehicle} from './dist/physics.js'
import {getSpec} from './dist/specs.js'
import {
 updateInstruments,chargeBatteries,coolStarter,refillCoolant,
 replaceEngineOil,repairTyres,punctureTyre,serviceTruck,getMaintenanceStatus,
 setBatteryTimeScale
} from './dist/telemetry.js'
import {updateElectrical} from './dist/electrical.js'
import {ignite} from './dist/drive.js'
import {
 CONDITION_SAVE_VERSION,storageKeyFor,extractVehicleCondition,
 saveVehicleCondition,loadVehicleCondition,createConditionSaver
} from './dist/storage.js'

const DT=1/120
const idleInput={gas:0,brake:0,steer:0}

function stepPhysics(t,input,seconds){
 const n=Math.round(seconds/DT)
 for(let i=0;i<n;i++)advance(t,input,DT)
}

function stepInstruments(t,seconds,speed,rpm,engineLoad,lugging=0){
 t.rpm=rpm;t.engineLoad=engineLoad;t.pedal=engineLoad;t.lugging=lugging
 const n=Math.round(seconds/DT)
 for(let i=0;i<n;i++)updateInstruments(t,DT,speed,0)
}

function makeMemoryStorage(){
 const map=new Map()
 return {
  writes:0,
  getItem(k){return map.has(k)?map.get(k):null},
  setItem(k,v){this.writes++;map.set(k,String(v))},
  removeItem(k){map.delete(k)},
  _raw:map
 }
}

// 1. Cold engine warm-up & thermostat operation (Eicher + Volvo)
{
 for(const isVolvo of [false,true]){
  const spec=getSpec(isVolvo)
  const t=model(isVolvo)
  assert.equal(t.temp,32,'Engine must start at ambient 32 C')
  assert.equal(t.coolant,spec.coolantCap,'Coolant must start at truck capacity')
  assert.equal(t.thermostatOpen,0,'Thermostat must start closed when cold')
  t.ignition='running';t.gear=0
  stepInstruments(t,25,0,spec.idleRpm,0.08)
  assert.ok(t.temp>55&&t.temp<spec.thermostatOpenTemp,'Cold engine should warm quickly while thermostat is closed')
  assert.equal(t.thermostatOpen,0,'Thermostat must remain closed below opening temperature')
  stepInstruments(t,95,0,spec.idleRpm,0.08)
  assert.ok(t.temp>=spec.thermostatOpenTemp&&t.temp<96,'Warmed idle engine must reach normal operating band')
  assert.ok(t.thermostatOpen>0.3,'Thermostat must open in operating temperature band')
  assert.equal(t.overheating,false)
  assert.equal(t.engineWear,0,'Normal warm-up must not cause engine wear')
 }
 console.log('1. Cold engine warm-up & thermostat operation passed (Eicher + Volvo)')
}

// 2. Stable normal operating temperature during cruise and high-speed full-throttle sprint
{
 for(const isVolvo of [false,true]){
  const spec=getSpec(isVolvo)
  const cruise=model(isVolvo)
  cruise.ignition='running'
  stepInstruments(cruise,300,60/3.6,1400,0.30)
  assert.ok(cruise.temp>=80&&cruise.temp<=95,`Steady cruise must stabilize in normal band (got ${cruise.temp.toFixed(1)} C)`)
  assert.equal(cruise.overheating,false)
  assert.equal(cruise.thermalDerate,1)
  assert.equal(cruise.engineWear,0)

  const sprint=model(isVolvo)
  sprint.ignition='running'
  stepInstruments(sprint,125,30,spec.redlineRpm*0.92,0.95)
  assert.ok(sprint.temp<spec.overheatTemp,`Healthy full-throttle highway sprint must not overheat (got ${sprint.temp.toFixed(1)} C)`)
  assert.equal(sprint.thermalDerate,1,'Healthy sprint must preserve full Phase 1 engine power')
  assert.equal(sprint.engineWear,0)
 }
 console.log('2. Stable normal operating temperature (cruise & sprint) passed (Eicher + Volvo)')
}

// 3. Load-dependent heating & radiator cooling fan activation
{
 const light=model(false),heavy=model(false)
 light.ignition='running';heavy.ignition='running'
 heavy.payload=24000;heavy.mass=heavy.tareMass+24000
 stepInstruments(light,150,15,1400,0.28,0)
 stepInstruments(heavy,150,4.5,1200,1.0,0.55)
 assert.ok(heavy.temp>light.temp+8,`Heavy low-speed lugging (${heavy.temp.toFixed(1)} C) must run hotter than light cruise (${light.temp.toFixed(1)} C)`)
 assert.ok(heavy.coolingFan>0.3,'Radiator fan must engage under heavy thermal load')
 assert.ok(heavy.oilTemp>light.oilTemp+6,'Oil temperature must rise higher under heavy load')
 console.log(`3. Load-dependent heating & fan operation passed (light=${light.temp.toFixed(1)} C, heavy=${heavy.temp.toFixed(1)} C, fan=${heavy.coolingFan.toFixed(2)})`)
}

// 4. Low-coolant overheating, progressive thermal power derating & engine wear
{
 for(const isVolvo of [false,true]){
  const spec=getSpec(isVolvo)
  const low=model(isVolvo)
  low.ignition='running'
  low.coolant=spec.coolantCap*0.30
  stepInstruments(low,95,12,1550,0.60)
  assert.equal(low.coolantLow,true,'30% coolant must trigger coolantLow warning')
  assert.equal(low.overheating,true,'Low coolant under load must trigger overheating')
  assert.equal(low.criticalOverheat,true,'Sustained low-coolant load must reach critical overheating')
  assert.ok(low.thermalDerate<0.8,'Critical overheating must progressively reduce thermalDerate')
  assert.ok(low.engineWear>0.02,'Critical overheating must accumulate progressive engineWear')
  assert.ok(low.coolant<spec.coolantCap*0.30,'Critical overheating must cause minor coolant boil-off')
 }
 console.log('4. Low-coolant overheating, thermal derate & wear passed (Eicher + Volvo)')
}

// 5. Lubrication: cold-start oil viscosity, RPM-dependent pressure, low-oil & high-temp pressure drop
{
 const spec=getSpec(false)
 const cold=model(false),warm=model(false),revved=model(false),hotOil=model(false),lowOil=model(false)
 for(const u of [cold,warm,revved,hotOil,lowOil])u.ignition='running'
 warm.oilTemp=92;warm.temp=88
 revved.oilTemp=92;revved.temp=88
 hotOil.oilTemp=132;hotOil.temp=108
 lowOil.oilTemp=92;lowOil.temp=88;lowOil.oil=spec.oilCap*0.20

 stepInstruments(cold,2,0,spec.idleRpm,0.05)
 stepInstruments(warm,2,0,spec.idleRpm,0.05)
 stepInstruments(revved,2,0,1900,0.5)
 stepInstruments(hotOil,2,0,spec.idleRpm,0.05)
 stepInstruments(lowOil,2,0,spec.idleRpm,0.05)

 assert.ok(cold.oilViscosity>warm.oilViscosity,'Cold oil must have higher viscosity than warm oil')
 assert.ok(cold.coldOilDrag>0&&warm.coldOilDrag===0,'Cold start must exhibit viscous drag that clears once warm')
 assert.ok(cold.oilBar>warm.oilBar,'Cold high-viscosity oil must yield higher idle oil pressure than warm oil')
 assert.ok(revved.oilBar>warm.oilBar+1.2&&revved.oilBar<=spec.oilReliefBar,'Higher RPM must raise oil pressure up to relief cap')
 assert.ok(hotOil.oilBar<warm.oilBar-0.25,'Excessive oil temperature must thin oil and reduce pressure')
 assert.equal(lowOil.oilLevelLow,true,'20% oil level must flag oilLevelLow')
 assert.equal(lowOil.oilLow,true,'Severely low oil must trigger low oil pressure warning')
 assert.ok(lowOil.oilBar<spec.oilLowBar,'Severely low oil must drop pressure below oilLowBar')
 console.log(`5. Oil viscosity, RPM pressure, hot-thinning & low-oil drop passed (cold=${cold.oilBar.toFixed(2)}, warm=${warm.oilBar.toFixed(2)}, rev=${revved.oilBar.toFixed(2)}, low=${lowOil.oilBar.toFixed(2)} bar)`)
}

// 6. Insufficient lubrication wear & powertrain protection (drivetrain drive-force derate)
{
 const healthy=model(false),starved=model(false),overheated=model(false)
 for(const u of [healthy,starved,overheated]){
  u.ignition='running';u.gear=4;u.speed=12;u.rpm=1450;u.temp=88;u.oilTemp=90
 }
 starved.oil=starved.oilCap*0.18
 stepInstruments(starved,30,12,1500,0.55)
 assert.ok(starved.engineWear>0.08,'Insufficient lubrication must accumulate progressive engineWear')
 assert.ok(starved.lubeDerate<0.95,'Insufficient lubrication must engage lubeDerate')

 // Compare actual acceleration under identical throttle: healthy vs overheated/worn
 healthy.speed=10;healthy.gear=5;healthy.rpm=1350;healthy.temp=88;healthy.oilTemp=90;healthy.thermalDerate=1;healthy.lubeDerate=1
 overheated.speed=10;overheated.gear=5;overheated.rpm=1350;overheated.coolant=overheated.coolantCap*0.25;overheated.temp=122;overheated.engineWear=0.35
 stepPhysics(healthy,{gas:1,brake:0,steer:0},2.5)
 stepPhysics(overheated,{gas:1,brake:0,steer:0},2.5)
 assert.ok(overheated.speed<healthy.speed-1.0,`Critical overheating & wear must noticeably reduce engine acceleration (${overheated.speed.toFixed(2)} vs ${healthy.speed.toFixed(2)} m/s)`)
 assert.ok(overheated.engineProtect<healthy.engineProtect)
 console.log(`6. Lubrication wear & powertrain protection passed (starvedWear=${starved.engineWear.toFixed(3)}, vHealthy=${healthy.speed.toFixed(2)} vs vHot=${overheated.speed.toFixed(2)} m/s)`)
}

// 7. Individual maintenance operations & usage/status tracking (strict isolation)
{
 const t=model(false)
 t.ignition='running'
 stepInstruments(t,60,15,1500,0.4)
 assert.ok(t.operatingHours>0.015,'Operating hours must accumulate while engine runs')
 assert.ok(t.odometerKm>0.85&&t.kmSinceService>0.85,'Odometer & distance since service must accumulate')

 // Induce distinct multi-system issues simultaneously
 t.batCharge=35;t.starterTemp=118;t.starterOverheated=true;t.starterState='overheated'
 t.coolant=t.coolantCap*0.35;t.coolantLow=true;t.temp=114;t.overheating=true
 t.oil=t.oilCap*0.30;t.oilQuality=40;t.oilLevelLow=true;t.oilTemp=120
 t.engineWear=0.25;t.brakeWear=60;t.tyreWear=55;t.airLeak=1.2
 punctureTyre(t,0,0)
 const preStatus=getMaintenanceStatus(t)
 assert.equal(preStatus.status,'WARN')
 assert.ok(preStatus.warnings.length>=4)

 // 7a. Recharge battery ONLY: must not touch coolant, oil, starter, tyres, brakes, or wear
 chargeBatteries(t)
 assert.equal(t.batCharge,100)
 assert.equal(t.starterOverheated,true,'chargeBatteries must not clear starter overheat')
 assert.ok(t.coolant<t.coolantCap*0.4,'chargeBatteries must not refill coolant')
 assert.ok(t.oil<t.oilCap*0.4,'chargeBatteries must not refill oil')
 assert.equal(t.tyres[0][0].punctured,true,'chargeBatteries must not repair tyres')
 assert.equal(t.engineWear,0.25,'chargeBatteries must not repair engineWear')

 // 7b. Refill coolant ONLY: must not touch oil, starter, tyres, brakes, or wear
 refillCoolant(t)
 assert.equal(t.coolant,t.coolantCap)
 assert.equal(t.coolantLow,false)
 assert.ok(t.temp<114,'Adding ambient coolant should blend temperature downward')
 assert.ok(t.oil<t.oilCap*0.4,'refillCoolant must not refill oil')
 assert.equal(t.oilQuality,40,'refillCoolant must not restore oilQuality')
 assert.equal(t.starterOverheated,true,'refillCoolant must not reset starter overheat')
 assert.equal(t.tyres[0][0].punctured,true,'refillCoolant must not repair tyres')
 assert.equal(t.engineWear,0.25,'refillCoolant must not repair engineWear')

 // 7c. Replace engine oil ONLY: must not touch starter, tyres, brakes, or engineWear
 replaceEngineOil(t)
 assert.equal(t.oil,t.oilCap)
 assert.equal(t.oilQuality,100)
 assert.equal(t.oilLevelLow,false)
 assert.equal(t.kmSinceOilService,0)
 assert.equal(t.hoursSinceOilService,0)
 assert.ok(t.kmSinceService>0.85,'Oil change alone must not clear full service distance counter')
 assert.equal(t.starterOverheated,true,'replaceEngineOil must not reset starter overheat')
 assert.equal(t.tyres[0][0].punctured,true,'replaceEngineOil must not repair tyres')
 assert.equal(t.engineWear,0.25,'replaceEngineOil must not erase existing mechanical engineWear')

 // 7d. Full workshop service restores everything & resets service counters
 serviceTruck(t)
 assert.equal(t.engineWear,0)
 assert.equal(t.brakeWear,100)
 assert.equal(t.tyreWear,100)
 assert.equal(t.airLeak,0)
 assert.equal(t.tyres[0][0].punctured,false)
 assert.equal(t.starterOverheated,false)
 assert.equal(t.kmSinceService,0)
 assert.equal(t.hoursSinceService,0)
 assert.equal(getMaintenanceStatus(t).status,'OK')
 console.log('7. Individual maintenance isolation, usage tracking & full service passed')
}

// 8. Independent Eicher & Volvo versioned persistence & reload restoration
{
 const store=makeMemoryStorage()
 const e1=model(false),v1=model(true)

 // Modify Eicher & Volvo differently
 e1.fuel=120;e1.coolant=22;e1.oil=16;e1.oilQuality=72;e1.batCharge=64;e1.engineWear=0.18;e1.brakeWear=78;e1.operatingHours=12.5;e1.odometerKm=420;e1.kmSinceService=420
 punctureTyre(e1,1,0);e1.tyres[1][0].bar=2.1

 v1.fuel=245;v1.coolant=38;v1.oil=29;v1.oilQuality=91;v1.batCharge=88;v1.engineWear=0.04;v1.brakeWear=94;v1.operatingHours=4.2;v1.odometerKm=150;v1.kmSinceService=150

 assert.equal(saveVehicleCondition(e1,store),true)
 assert.equal(saveVehicleCondition(v1,store),true)

 const savedE=JSON.parse(store.getItem(storageKeyFor(false)))
 const savedV=JSON.parse(store.getItem(storageKeyFor(true)))
 assert.equal(savedE.version,CONDITION_SAVE_VERSION)
 assert.equal(savedE.truck,'eicher')
 assert.equal(savedV.truck,'volvo')

 // Simulate page reload into brand-new vehicle objects
 const e2=model(false),v2=model(true)
 assert.deepEqual(loadVehicleCondition(e2,store),{ok:true,restored:true,reason:'ok'})
 assert.deepEqual(loadVehicleCondition(v2,store),{ok:true,restored:true,reason:'ok'})

 assert.equal(e2.fuel,120)
 assert.equal(e2.coolant,22)
 assert.equal(e2.oil,16)
 assert.equal(e2.oilQuality,72)
 assert.ok(Math.abs(e2.batCharge-64)<1e-6)
 assert.ok(Math.abs(e2.bat1Charge-64)<1e-6,'Restored Eicher bat1Charge must match batCharge')
 assert.ok(Math.abs(e2.bat2Charge-64)<1e-6,'Restored Eicher bat2Charge must match batCharge')
 assert.ok(Math.abs(e2._lastBatCharge-64)<1e-6,'Restored Eicher _lastBatCharge must stay synchronized')
 assert.ok(Math.abs(e2.batAh-e2.batCapacityAh*0.64)<1e-6,'Restored Eicher batAh must match restored SoC')
 assert.equal(e2.engineWear,0.18)
 assert.equal(e2.brakeWear,78)
 assert.equal(e2.operatingHours,12.5)
 assert.equal(e2.tyres[1][0].punctured,true)
 assert.ok(Math.abs(e2.tyres[1][0].bar-2.1)<1e-6)

 // Volvo must be completely independent of Eicher's damage
 assert.equal(v2.fuel,245)
 assert.equal(v2.coolant,38)
 assert.equal(v2.oil,29)
 assert.ok(Math.abs(v2.batCharge-88)<1e-6,'Volvo batCharge must restore independently of Eicher')
 assert.ok(Math.abs(v2.bat1Charge-88)<1e-6&&Math.abs(v2.bat2Charge-88)<1e-6)
 assert.ok(Math.abs(v2._lastBatCharge-88)<1e-6)
 assert.ok(Math.abs(v2.batAh-v2.batCapacityAh*0.88)<1e-6)
 assert.equal(v2.engineWear,0.04)
 assert.equal(v2.tyres[1][0].punctured,false)

 // Mismatched legacy save (stale bat1Charge/bat2Charge vs batCharge) restores batCharge cleanly
 const legacyStore=makeMemoryStorage()
 legacyStore.setItem(storageKeyFor(false),JSON.stringify({
  version:CONDITION_SAVE_VERSION,truck:'eicher',
  condition:{batCharge:64,bat1Charge:100,bat2Charge:100,batHealth:80}
 }))
 const eLegacy=model(false)
 assert.equal(loadVehicleCondition(eLegacy,legacyStore).restored,true)
 assert.ok(Math.abs(eLegacy.batCharge-64)<1e-6)
 assert.ok(Math.abs(eLegacy.bat1Charge-64)<1e-6&&Math.abs(eLegacy.bat2Charge-64)<1e-6)
 assert.ok(Math.abs(eLegacy._lastBatCharge-64)<1e-6)
 assert.ok(Math.abs(eLegacy.batAh-(eLegacy.batCapacityAh*0.80)*0.64)<1e-6)
 console.log('8. Independent Eicher & Volvo versioned persistence & reload passed')
}

// 9. Safe missing/corrupted save handling & throttled saver (no per-frame writes)
{
 const store=makeMemoryStorage()
 const e=model(false),v=model(true)

 // Missing save
 assert.deepEqual(loadVehicleCondition(e,store),{ok:true,restored:false,reason:'missing'})

 // Corrupted JSON on Eicher must not throw or affect Volvo
 store.setItem(storageKeyFor(false),'{broken-json!!!')
 const resCorrupt=loadVehicleCondition(e,store)
 assert.equal(resCorrupt.ok,false)
 assert.equal(resCorrupt.restored,false)
 assert.equal(e.coolant,e.coolantCap,'Corrupted save must leave defaults intact')

 // Wrong version / mismatched truck schema
 store.setItem(storageKeyFor(false),JSON.stringify({version:999,truck:'eicher',condition:{coolant:1}}))
 assert.equal(loadVehicleCondition(e,store).restored,false)
 store.setItem(storageKeyFor(false),JSON.stringify({version:CONDITION_SAVE_VERSION,truck:'volvo',condition:{coolant:1}}))
 assert.equal(loadVehicleCondition(e,store).restored,false)

 // Out-of-bounds / NaN fields are clamped safely on valid versioned save
 store.setItem(storageKeyFor(true),JSON.stringify({
  version:CONDITION_SAVE_VERSION,truck:'volvo',
  condition:{coolant:-50,oil:9999,engineWear:5,batCharge:'bad',fuel:100}
 }))
 assert.equal(loadVehicleCondition(v,store).restored,true)
 assert.equal(v.coolant,0)
 assert.equal(v.oil,v.oilCap)
 assert.equal(v.engineWear,1)
 assert.equal(v.batCharge,100)
 assert.equal(v.fuel,100)

 // Throttled saver must NOT write every frame
 const store2=makeMemoryStorage()
 const saver=createConditionSaver(5,store2)
 const t=model(false)
 t.engineWear=0.11
 for(let i=0;i<120;i++)saver.tick(t,1/60) // 2 s elapsed (< 5 s interval)
 assert.equal(store2.writes,0,'Saver must not write on every frame before throttle interval')
 for(let i=0;i<240;i++)saver.tick(t,1/60) // +4 s -> crosses 5 s once
 assert.equal(store2.writes,1,'Saver must write once per throttle interval when dirty')
 for(let i=0;i<400;i++)saver.tick(t,1/60) // unchanged condition -> skip redundant write
 assert.equal(store2.writes,1,'Saver must skip redundant writes when condition has not changed')
 console.log('9. Corrupted-save handling & throttled non-per-frame persistence passed')
}

// 10. Reset distinction: ordinary reset preserves damage vs diagnostic test reset vs maintenance
{
 const store=makeMemoryStorage()
 const saver=createConditionSaver(5,store)
 const t=model(false)
 t.x=45;t.z=-120;t.speed=18;t.rolled=true
 t.engineWear=0.22;t.coolant=18;t.oil=14;t.oilQuality=61;t.batCharge=52;t.brakeWear=70;t.operatingHours=8.5
 punctureTyre(t,0,1)
 saver.flush(t)
 const writesBeforeDiag=store.writes

 // Ordinary reset resets position/speed/rollover, but MUST preserve wear/fluids/battery/punctures!
 resetVehicle(t,'ordinary')
 assert.equal(t.rolled,false,'Ordinary reset must clear rollover state')
 assert.equal(t.speed,0,'Ordinary reset must stop truck')
 assert.equal(t.engineWear,0.22,'Ordinary reset must NOT repair persistent engineWear')
 assert.equal(t.coolant,18,'Ordinary reset must NOT refill coolant')
 assert.equal(t.oil,14,'Ordinary reset must NOT replace oil')
 assert.equal(t.oilQuality,61,'Ordinary reset must NOT restore oilQuality')
 assert.ok(Math.abs(t.batCharge-52)<1e-6,'Ordinary reset must NOT recharge battery')
 assert.equal(t.brakeWear,70,'Ordinary reset must NOT repair brakes')
 assert.equal(t.tyres[0][1].punctured,true,'Ordinary reset must NOT repair punctured tyres')
 assert.equal(t.operatingHours,8.5,'Ordinary reset must preserve operatingHours')

 // Diagnostic test reset provides clean reproducible state WITHOUT overwriting saved condition
 resetVehicle(t,'diagnostic')
 assert.equal(t.diagnosticMode,true)
 assert.equal(t.engineWear,0,'Diagnostic reset must provide clean baseline for repeatable tests')
 assert.equal(t.coolant,t.coolantCap)
 assert.equal(saver.flush(t),false,'Diagnostic mode must never overwrite saved condition')
 assert.equal(store.writes,writesBeforeDiag)

 // Restoring saved condition brings back real damage intact
 const restored=model(false)
 loadVehicleCondition(restored,store)
 assert.equal(restored.engineWear,0.22)
 assert.equal(restored.coolant,18)
 assert.equal(restored.oil,14)
 assert.equal(restored.tyres[0][1].punctured,true)
 console.log('10. Ordinary reset vs diagnostic reset vs saved condition isolation passed')
}

// 11. Preservation of Checkpoint A electrical system & Phase 1/2 fundamentals
{
 const t=model(false)
 t.ignition='running';t.gear=0;t.rpm=1600;t.batCharge=100;t.headlights=false
 updateElectrical(t,DT)
 assert.ok(t.netAmps>=0&&t.netAmps<=1.0,'Checkpoint A full-battery charge tapering must be preserved')
 setBatteryTimeScale(t,1)
 assert.equal(t.batTimeScale,1,'Checkpoint A configurable batTimeScale must be preserved')

 const hot=model(false)
 hot.ignition='off';hot.starterTemp=120;hot.starterOverheated=true;hot.starterState='overheated';hot.batCharge=40
 chargeBatteries(hot)
 assert.equal(hot.batCharge,100)
 assert.equal(hot.starterOverheated,true,'Checkpoint A starter thermal isolation must be preserved')
 assert.equal(ignite(hot),false)
 coolStarter(hot)
 assert.equal(ignite(hot),true)
 console.log('11. Checkpoint A electrical, tapering & starter protection preservation passed')
}

console.log('All Phase 3 Checkpoint B cooling, lubrication, maintenance & persistence tests passed!')
