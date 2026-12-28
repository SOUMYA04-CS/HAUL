import assert from 'node:assert/strict'

// Headless DOM/canvas stub initialized before importing browser-dependent ES modules.
const ctx={
 fillRect(){},strokeRect(){},clearRect(){},fillText(){},drawImage(){},putImageData(){},
 createImageData(w,h){return {data:new Uint8ClampedArray(4*w*h)}},
 measureText:()=>({width:140}),
 createLinearGradient:()=>({addColorStop(){}}),
 createRadialGradient:()=>({addColorStop(){}})
}
for(const op of ['beginPath','arc','moveTo','closePath','ellipse','lineTo','stroke','fill','rotate','save','restore','translate','scale'])ctx[op]=()=>{}
const nodes={},node=id=>nodes[id]??={id,hidden:false,disabled:false,value:'garage',textContent:'',title:'',dataset:{},style:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},querySelector:()=>({textContent:''})}
globalThis.document={createElement:()=>({width:160,height:160,dataset:{},getContext:()=>ctx}),getElementById:node,body:node('body')}
globalThis.Path2D=class{}

const {model,advance,resetVehicle,setLoad,toggleLiftAxle}=await import('./dist/physics.js')
const {serviceTruck,repairTyres}=await import('./dist/telemetry.js')
const {shiftGear,selectDirection}=await import('./dist/drivetrain.js')
const {ignite}=await import('./dist/drive.js')
const {updateElectrical}=await import('./dist/electrical.js')
const {
 FAILURE_DEFS,FAILURE_EXPOSURE_WINDOW_SEC,FAILURE_ACCEL_SCALES,FAILURE_DETERIORATION_SCALES,
 getSupportedFailureIds,getFailure,isFailureActive,getFailureSeverity,getFailureTargets,getActiveFailures,
 setFailureEnabled,setFailureProbability,activateFailure,repairFailure,
 activateDiagnosticFailure,exitDiagnosticMode,isDiagnosticActive,
 getFailureAccelScale,setFailureAccelScale,getDeteriorationTestScale,setDeteriorationTestScale,
 isAcceleratedTestingActive,exitAcceleratedTesting,
 getFailureScheduleTelemetry,setFailureScheduleSeed,computeFailureHazardRate,
 updateFailureScheduling,updateProgressiveFailureSeverity,selectRandomFailureTarget
}=await import('./dist/failures.js')
const {
 COMPONENT_RISK_CONFIG,ensureComponentRisk,updateComponentStressAndDeterioration,
 getComponentRiskEvaluation,getTyreRiskState,getSuspensionCornerRiskState,
 readExistingPhysicalWear,getEffectivePermanentWear,
 recordGearboxAbuse,recordStarterAttempt,recordVehicleImpact,recordLiftAxleCycle,
 resetComponentRisk
}=await import('./dist/failure-risk.js')
const {
 CONDITION_SAVE_VERSION,storageKeyFor,saveVehicleCondition,loadVehicleCondition,createConditionSaver
}=await import('./dist/storage.js')
const {mountAcceleratedFailureTester}=await import('./dist/failure-settings.js')

const HOUR=FAILURE_EXPOSURE_WINDOW_SEC

function makeMemoryStorage(){
 const map=new Map()
 return {
  writes:0,
  getItem(k){return map.has(k)?map.get(k):null},
  setItem(k,v){this.writes++;map.set(k,String(v))},
  removeItem(k){map.delete(k)}
 }
}

function makeHealthyTruck(v,seed=50001){
 const t=model(v)
 setFailureScheduleSeed(t,seed)
 t.ignition='running';t.gear=5;t.speed=14;t.rpm=1400;t.pedal=0.45;t.engineLoad=0.45
 t.temp=86;t.oilTemp=92;t.oilBar=4.2;t.engineRunTime=10
 t.fuel=t.fuelCap;t.coolant=t.coolantCap;t.oil=t.oilCap;t.oilQuality=100
 t.airPrimary=8.2;t.airSecondary=8.2;t.air=8.2;t.compCharging=false
 t.brake=0;t.brakeChamber=0;t.brakeTemp=40;t.clutchTemp=40;t.clutchSlip=0;t.clutchPedal=0
 t.boost=0.9;t.coolingFan=0.2;t.batCharge=95;t.bat1Charge=95;t.bat2Charge=95
 if(!v)t.liftAir=8.5
 return t
}

// 1. Healthy baseline for both trucks (19 Eicher / 18 Volvo, 1.0x risk, 100% condition, finite values)
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,101)
  const ids=getSupportedFailureIds(v)
  assert.equal(ids.length,v?18:19)
  updateComponentStressAndDeterioration(t,10,{speed:14})
  for(const id of ids){
   const ev=getComponentRiskEvaluation(t,id)
   assert.equal(ev.riskMultiplier,1,'Healthy reference condition must have riskMultiplier === 1.0 for '+id)
   assert.equal(ev.conditionPct,100)
   assert.equal(ev.tempStressPct,0)
   assert.equal(ev.permanentWearPct,0)
   assert.ok(Number.isFinite(ev.riskMultiplier))
  }
 }
 console.log('1. Healthy baseline for Eicher (19) & Volvo (18) at exact 1.0x reference passed')
}

// 2. Probability 0% prevents automatic activation even under severe stress & elevated risk multipliers
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,202)
  t.temp=122;t.oilBar=0.3;t.oilLow=true;t.clutchTemp=310;t.clutchSlip=0.8;t.brakeTemp=520
  for(const id of getSupportedFailureIds(v)){
   setFailureEnabled(t,id,true)
   setFailureProbability(t,id,0)
  }
  for(let s=0;s<3600;s++)updateFailureScheduling(t,1.0,{speed:14})
  assert.deepEqual(getActiveFailures(t),[],`${v?'Volvo':'Eicher'} 0% probability must NEVER activate even under severe stress`)
  assert.ok(getComponentRiskEvaluation(t,'engineDeterioration').riskMultiplier>2.5,'Severe stress must still elevate risk telemetry while 0% blocks activation')
 }
 console.log('2. Probability 0% isolation under severe stress passed (Eicher + Volvo)')
}

// 3. Existing 100% exposure guarantee within 1 hour (never postponed by protective conditions; <= 10s at 360x)
{
 for(const v of [false,true]){
  for(const id of getSupportedFailureIds(v)){
   const t=makeHealthyTruck(v,303+id.length*31)
   t.brake=0.05 // ensure brakeDeterioration is eligible too
   setFailureProbability(t,id,100)
   let triggeredAt=null
   for(let sec=1;sec<=HOUR;sec++){
    if(updateFailureScheduling(t,1.0,{speed:14}).some(e=>e.id===id)){triggeredAt=sec;break}
   }
   assert.ok(triggeredAt!==null&&triggeredAt<=HOUR,`${v?'Volvo':'Eicher'} ${id} at 100% MUST trigger within 1 hour`)
  }
  // 360x acceleration guarantees activation <= 10 real seconds
  const fast=makeHealthyTruck(v,399)
  setFailureProbability(fast,'turboFailure',100)
  setFailureAccelScale(fast,360)
  let ok=false
  for(let i=1;i<=1200;i++){
   if(updateFailureScheduling(fast,1/120,{speed:14}).some(e=>e.id==='turboFailure')){ok=true;break}
  }
  assert.equal(ok,true,'100% at 360x must activate within 10 real seconds')
 }
 console.log('3. Existing 100% 1-hour exposure guarantee & 360x <= 10s check passed (Eicher + Volvo)')
}

// 4. Neutral-risk equivalence with Phase 5A model (statistical calibration with reported measured vs expected rates)
{
 const trials=1000
 const report=[]
 for(const pct of [1,25,50,75,99]){
  let hits=0
  for(let n=0;n<trials;n++){
   const t=makeHealthyTruck(false,40000+pct*1000+n*1664525)
   setFailureProbability(t,'turboFailure',pct)
   if(updateFailureScheduling(t,HOUR,{speed:14}).some(e=>e.id==='turboFailure'))hits++
  }
  const rate=(hits/trials)*100
  const tol=(pct===1||pct===99)?1.8:4.2
  assert.ok(Math.abs(rate-pct)<=tol,`Neutral-risk 1-hr activation at ${pct}% was ${rate.toFixed(1)}% (expected ${pct}%)`)
  report.push(`${pct}%->${rate.toFixed(1)}%`)
 }
 console.log(`4. Neutral-risk Phase 5A equivalence passed (N=${trials}: ${report.join(', ')})`)
}

// 5. Increased risk during sustained overheating (engineDeterioration, engineBreakdown, coolantLeak)
{
 for(const v of [false,true]){
  const cool=makeHealthyTruck(v,501),hot=makeHealthyTruck(v,501)
  hot.temp=118;hot.overheating=true;hot.criticalOverheat=true
  for(let s=0;s<90;s++){
   updateComponentStressAndDeterioration(cool,1.0,{speed:12})
   updateComponentStressAndDeterioration(hot,1.0,{speed:12})
  }
  for(const id of ['engineDeterioration','engineBreakdown','coolantLeak']){
   const rCool=getComponentRiskEvaluation(cool,id).riskMultiplier
   const rHot=getComponentRiskEvaluation(hot,id).riskMultiplier
   assert.equal(rCool,1)
   assert.ok(rHot>2.2,`${v?'Volvo':'Eicher'} overheating must markedly elevate ${id} risk (got ${rHot}x)`)
  }
 }
 console.log('5. Increased risk during sustained overheating passed (Eicher + Volvo)')
}

// 6. Increased risk under insufficient lubrication / low oil pressure
{
 for(const v of [false,true]){
  const ok=makeHealthyTruck(v,601),dry=makeHealthyTruck(v,601)
  dry.oil=dry.oilCap*0.20;dry.oilBar=0.35;dry.oilLow=true;dry.oilQuality=15
  for(let s=0;s<90;s++){
   updateComponentStressAndDeterioration(ok,1.0,{speed:12})
   updateComponentStressAndDeterioration(dry,1.0,{speed:12})
  }
  for(const id of ['engineDeterioration','engineBreakdown','turboFailure']){
   const rDry=getComponentRiskEvaluation(dry,id)
   assert.ok(rDry.riskMultiplier>2.5,`Low lubrication must elevate ${id} risk (got ${rDry.riskMultiplier}x)`)
   assert.ok(rDry.factors.some(f=>/oil|lubrication/i.test(f)),`${id} must report lubrication stress factor`)
  }
 }
 console.log('6. Increased risk under insufficient lubrication / low oil pressure passed (Eicher + Volvo)')
}

// 7. Sustained high-boost turbo stress
{
 for(const v of [false,true]){
  const calm=makeHealthyTruck(v,701),hard=makeHealthyTruck(v,701)
  hard.boost=v?2.10:1.80;hard.engineLoad=0.98;hard.pedal=1.0;hard.temp=110;hard.oilTemp=132
  for(let s=0;s<90;s++){
   updateComponentStressAndDeterioration(calm,1.0,{speed:14})
   updateComponentStressAndDeterioration(hard,1.0,{speed:14})
  }
  const ev=getComponentRiskEvaluation(hard,'turboFailure')
  assert.equal(getComponentRiskEvaluation(calm,'turboFailure').riskMultiplier,1)
  assert.ok(ev.riskMultiplier>2.2,`High boost + thermal stress must raise turboFailure risk (got ${ev.riskMultiplier}x)`)
  assert.ok(ev.factors.some(f=>/boost/i.test(f)))
 }
 console.log('7. Sustained high-boost turbo stress passed (Eicher + Volvo)')
}

// 8. Clutch slipping, riding pedal & thermal stress
{
 for(const v of [false,true]){
  const ok=makeHealthyTruck(v,801),abuse=makeHealthyTruck(v,801)
  abuse.gear=2;abuse.speed=2.0;abuse.clutchSlip=0.75;abuse.clutchTemp=280;abuse.clutchPedal=0.45;abuse.pedal=0.85
  for(let s=0;s<60;s++){
   updateComponentStressAndDeterioration(ok,1.0,{speed:14})
   updateComponentStressAndDeterioration(abuse,1.0,{speed:2})
  }
  const ev=getComponentRiskEvaluation(abuse,'clutchSlip')
  assert.equal(getComponentRiskEvaluation(ok,'clutchSlip').riskMultiplier,1)
  assert.ok(ev.riskMultiplier>2.8,`Clutch slip/heat must elevate clutchSlip risk (got ${ev.riskMultiplier}x)`)
  assert.ok(ev.factors.some(f=>/slipping|temperature/i.test(f)))
 }
 console.log('8. Clutch slipping, riding pedal & thermal stress passed (Eicher + Volvo)')
}

// 9. Gearbox stress from inappropriate shifting; normal gear changes & normal engine braking NOT penalized
{
 for(const v of [false,true]){
  const normal=makeHealthyTruck(v,901)
  // Normal upshifts & normal moderate engine braking
  normal.gear=2;normal.speed=4.5;assert.equal(shiftGear(normal,1),'')
  normal.gear=3;normal.speed=7.5;assert.equal(shiftGear(normal,1),'')
  // Normal downshift engine braking slightly over target gear limit (<= 1.22x)
  normal.gear=4;normal.speed=(v?29:36)/3.6;normal.manualClutch=false
  shiftGear(normal,-1)
  updateComponentStressAndDeterioration(normal,2.0,{speed:10})
  assert.equal(getComponentRiskEvaluation(normal,'gearboxFailure').riskMultiplier,1,'Normal shifts & normal engine braking must NOT penalize gearbox')

  // Repeated forceful grinding shifts without clutch / reverse while moving
  const abused=makeHealthyTruck(v,902)
  abused.manualClutch=true;abused.clutchPedal=0;abused.gear=3;abused.speed=12;abused.rpm=1900
  for(let k=0;k<6;k++){
   selectDirection(abused,-1) // reverse while moving -> grind!
   shiftGear(abused,1)        // clutchless un-rev-matched shift -> grind!
  }
  updateComponentStressAndDeterioration(abused,1.0,{speed:12})
  const ev=getComponentRiskEvaluation(abused,'gearboxFailure')
  assert.ok(ev.riskMultiplier>1.8,`Forceful grinding shifts must elevate gearboxFailure risk (got ${ev.riskMultiplier}x)`)
  assert.ok(ev.factors.some(f=>/shift/i.test(f)))
 }
 console.log('9. Gearbox forceful-shift stress & zero penalty for normal shifting/engine braking passed (Eicher + Volvo)')
}

// 10. Battery deep-discharge cycles & prolonged low SoC effects
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1001)
  // Simulate 3 deep discharge cycles below 15% and back to 60%
  for(let c=0;c<3;c++){
   t.batCharge=12;t.bat1Charge=12;t.bat2Charge=12
   updateComponentStressAndDeterioration(t,30,{speed:10})
   t.batCharge=60;t.bat1Charge=60;t.bat2Charge=60
   updateComponentStressAndDeterioration(t,5,{speed:10})
  }
  t.batCharge=18;t.bat1Charge=18;t.bat2Charge=18
  updateComponentStressAndDeterioration(t,40,{speed:10})
  const ev=getComponentRiskEvaluation(t,'batteryDeterioration')
  assert.ok(ev.riskMultiplier>2.0,`Deep discharge + low SoC must elevate batteryDeterioration risk (got ${ev.riskMultiplier}x)`)
  assert.ok(ev.permanentWearPct>10,'Repeated deep discharges must cause permanent battery wear')
 }
 console.log('10. Battery deep-discharge cycles & low SoC stress passed (Eicher + Volvo)')
}

// 11. Alternator sustained electrical overload vs normal rated charging
{
 for(const v of [false,true]){
  // Normal charging at healthy cruise must stay at 1.0x (no rapid unrealistic wear)
  const norm=makeHealthyTruck(v,1101)
  norm.rpm=1600;norm.batCharge=85;norm.headlights=true
  updateElectrical(norm,1/120)
  for(let s=0;s<180;s++)updateComponentStressAndDeterioration(norm,1.0,{speed:14})
  assert.equal(getComponentRiskEvaluation(norm,'alternatorFailure').riskMultiplier,1,'Normal charging must NOT inflate alternator failure risk')

  // Sustained electrical overload at low RPM + hot engine bay
  const stressed=makeHealthyTruck(v,1102)
  stressed.rpm=580;stressed.headlights=true;stressed.fanSpeed=3;stressed.wiperMode=3;stressed.signal=2;stressed.brake=1;stressed.temp=114
  activateFailure(stressed,'alternatorFailure',{severity:0.65})
  updateElectrical(stressed,1/120)
  // Also test stress elevation on an inactive alternator under heavy overload & heat
  const preFail=makeHealthyTruck(v,1103)
  preFail.altHealth=0.45;preFail.rpm=580;preFail.headlights=true;preFail.fanSpeed=3;preFail.wiperMode=3;preFail.signal=2;preFail.brake=1;preFail.temp=114
  updateElectrical(preFail,1/120)
  for(let s=0;s<90;s++)updateComponentStressAndDeterioration(preFail,1.0,{speed:6})
  const ev=getComponentRiskEvaluation(preFail,'alternatorFailure')
  assert.ok(ev.riskMultiplier>2.0,`Sustained alternator overload/heat must raise alternatorFailure risk (got ${ev.riskMultiplier}x)`)
 }
 console.log('11. Alternator sustained overload stress vs normal charging passed (Eicher + Volvo)')
}

// 12. Starter repeated-cranking & elevated temperature stress
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1201)
  t.ignition='off';t.speed=0;t.starterTemp=96
  for(let k=0;k<5;k++){
   t.ignition='off'
   ignite(t)
   t.starterCrankTime=2.5
   updateComponentStressAndDeterioration(t,3.0,{speed:0})
  }
  const ev=getComponentRiskEvaluation(t,'starterFailure')
  assert.ok(ev.riskMultiplier>2.4,`Repeated hot cranking must elevate starterFailure risk (got ${ev.riskMultiplier}x)`)
  assert.ok(ev.permanentWearPct>0,'Repeated hot cranking must accumulate starter permanent wear')
 }
 console.log('12. Starter repeated-cranking & thermal stress passed (Eicher + Volvo)')
}

// 13. Cooling-system thermal stress & prolonged demanding radiator fan operation
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1301)
  t.temp=115;t.coolingFan=0.98
  for(let s=0;s<90;s++)updateComponentStressAndDeterioration(t,1.0,{speed:3})
  const coolEv=getComponentRiskEvaluation(t,'coolantLeak')
  const fanEv=getComponentRiskEvaluation(t,'radiatorFanFailure')
  assert.ok(coolEv.riskMultiplier>2.2,`Thermal stress must elevate coolantLeak risk (got ${coolEv.riskMultiplier}x)`)
  assert.ok(fanEv.riskMultiplier>2.0,`Prolonged high fan duty must elevate radiatorFanFailure risk (got ${fanEv.riskMultiplier}x)`)
 }
 console.log('13. Cooling-system & radiator fan stress passed (Eicher + Volvo)')
}

// 14. Fuel tank impact-related deterioration & strict independence from engine lubrication
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1401)
  const oilBefore=t.oil,oilQualBefore=t.oilQuality
  // Repeated physical impacts
  for(let k=0;k<4;k++){
   recordVehicleImpact(t,0.85,{fuelOnly:true})
   updateComponentStressAndDeterioration(t,10,{speed:10})
  }
  const ev=getComponentRiskEvaluation(t,'fuelLeak')
  assert.ok(ev.riskMultiplier>2.0,`Physical impacts must elevate fuelLeak risk (got ${ev.riskMultiplier}x)`)
  assert.ok(ev.permanentWearPct>5,'Severe impacts must cause permanent fuel tank wear')
  assert.equal(t.oil,oilBefore,'Fuel tank deterioration must NOT touch engine oil level')
  assert.equal(t.oilQuality,oilQualBefore,'Fuel tank deterioration must NOT touch engine oil quality')
  assert.equal(getComponentRiskEvaluation(t,'engineDeterioration').riskMultiplier,1,'Fuel-only impact must NOT inflate unrelated engine risk')
 }
 console.log('14. Fuel tank impact deterioration & oil-system independence passed (Eicher + Volvo)')
}

// 15. Brake temperature & high-energy braking deterioration
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1501)
  t.brake=0.95;t.brakeTemp=440;t.serviceBrakeForce=120000
  for(let s=0;s<90;s++)updateComponentStressAndDeterioration(t,1.0,{speed:18})
  const ev=getComponentRiskEvaluation(t,'brakeDeterioration')
  assert.ok(ev.riskMultiplier>2.5,`Excessive brake heat + energy must elevate brakeDeterioration risk (got ${ev.riskMultiplier}x)`)
 }
 console.log('15. Brake temperature & heavy-braking deterioration passed (Eicher + Volvo)')
}

// 16. Air compressor sustained high duty-cycle & recharge demand stress
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1601)
  t.compCharging=true;t.air=4.4;t.airPrimary=4.4;t.airSecondary=4.4
  for(let s=0;s<120;s++)updateComponentStressAndDeterioration(t,1.0,{speed:10})
  const ev=getComponentRiskEvaluation(t,'airCompressorFailure')
  assert.ok(ev.riskMultiplier>2.0,`High compressor duty + low tank demand must elevate airCompressorFailure risk (got ${ev.riskMultiplier}x)`)
 }
 console.log('16. Air compressor duty-cycle & demand stress passed (Eicher + Volvo)')
}

// 17. Independent primary & secondary brake circuit condition (no artificial cross-reservoir leakage)
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1701)
  // Drop ONLY primary circuit pressure; secondary stays healthy at 8.4 bar
  t.airPrimary=3.0;t.airSecondary=8.4;t.brakeTemp=60
  for(let s=0;s<60;s++)updateComponentStressAndDeterioration(t,1.0,{speed:10})
  const pEv=getComponentRiskEvaluation(t,'primaryBrakeLeak')
  const sEv=getComponentRiskEvaluation(t,'secondaryBrakeLeak')
  assert.ok(pEv.riskMultiplier>sEv.riskMultiplier,'Low primary circuit must elevate primaryBrakeLeak independently of secondary')
  assert.equal(sEv.riskMultiplier,1,'Healthy secondary circuit must stay at 1.0x when only primary is stressed')
  // Verify activating primaryBrakeLeak never leaks secondary reservoir
  activateFailure(t,'primaryBrakeLeak',{severity:0.8})
  const secBefore=t.airSecondary
  for(let i=0;i<120;i++)advance(t,{gas:0,brake:0,steer:0},1/120)
  assert.ok(t.airSecondary>=secBefore-1e-6,'Primary brake leak must NOT artificially bleed secondary reservoir')
 }
 console.log('17. Independent primary/secondary brake circuit risk & zero cross-leakage passed (Eicher + Volvo)')
}

// 18 & 19. Individual tyre underinflation, wheel overload & inner/outer dual-tyre isolation
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,1801)
  const rearAx=v?3:4 // Dual-tyre drive axle: [LO=0, LI=1, RI=2, RO=3]
  // Deflate ONLY left-outer tyre (ax=rearAx, wh=0); keep left-inner (wh=1) & right side & front axles healthy
  t.tyres[rearAx][0].bar=3.2
  if(!v){t.speed=0;setLoad(t,24000)} // Heavy load so dual mate absorbs extra load when outer is soft
  else{t.payload=18000;t.mass=t.tareMass+18000}
  t.speed=14
  for(let s=0;s<60;s++)updateComponentStressAndDeterioration(t,1.0,{speed:14})

  const lo=getTyreRiskState(t,rearAx,0)
  const li=getTyreRiskState(t,rearAx,1)
  const ro=getTyreRiskState(t,rearAx,3)
  const front=getTyreRiskState(t,0,0)

  assert.ok(lo.riskMultiplier>2.5,`Underinflated outer dual must have high puncture risk (got ${lo.riskMultiplier.toFixed(2)}x)`)
  assert.ok(li.riskMultiplier>ro.riskMultiplier,`Dual mate carrying redistributed load (${li.riskMultiplier.toFixed(2)}x) must exceed unaffected opposite outer (${ro.riskMultiplier.toFixed(2)}x)`)
  assert.equal(front.riskMultiplier,1,'Unaffected front tyre must stay isolated at 1.0x')

  // Verify risk-weighted target selection strongly favors the stressed tyre over 300 draws
  let hitStressed=0
  for(let n=0;n<300;n++){
   const pick=selectRandomFailureTarget(t,'tyrePuncture')
   if(pick&&pick.axle===rearAx&&(pick.wheel===0||pick.wheel===1))hitStressed++
  }
  assert.ok(hitStressed>140,`Risk-weighted tyre selection must favor stressed dual tyres (got ${hitStressed}/300)`)
 }
 console.log('18 & 19. Individual tyre underinflation/overload & inner/outer dual isolation passed (Eicher + Volvo)')
}

// 20 & 21. Suspension impact-dependent damage & Eicher raised lift-axle airborne road-impact isolation
{
 const e=makeHealthyTruck(false,2001)
 e.lift=1.0;e.liftGoal=1 // Axle 2 (index 2) is airborne raised lift axle!
 e.payload=12000;e.mass=e.tareMass+12000
 // Mock harsh rough-road suspension impacts across all wheels including wheel slots for axle 2
 e.ride={
  activity:1.1,
  w:Array.from({length:10},()=>({rel:1.8,bumpForce:65,gap:0.11,roadRawOuter:0.18,roadRawInner:0.18}))
 }
 for(let s=0;s<60;s++)updateComponentStressAndDeterioration(e,1.0,{speed:12})

 const frontSh=getSuspensionCornerRiskState(e,'shockAbsorberFailure',0,-1)
 const frontSp=getSuspensionCornerRiskState(e,'springFailure',0,-1)
 const liftSh=getSuspensionCornerRiskState(e,'shockAbsorberFailure',2,-1)
 const liftSp=getSuspensionCornerRiskState(e,'springFailure',2,-1)
 const liftTyre=getTyreRiskState(e,2,0)

 assert.ok(frontSh.riskMultiplier>2.2,`Severe pothole impacts must elevate grounded shock risk (got ${frontSh.riskMultiplier.toFixed(2)}x)`)
 assert.ok(frontSp.riskMultiplier>2.0,`Severe impacts must elevate grounded spring risk (got ${frontSp.riskMultiplier.toFixed(2)}x)`)
 assert.equal(liftSh.riskMultiplier,1,'Airborne raised Eicher lift-axle shock must remain isolated at 1.0x')
 assert.equal(liftSp.riskMultiplier,1,'Airborne raised Eicher lift-axle spring must remain isolated at 1.0x')
 assert.equal(liftTyre.riskMultiplier,1,'Airborne raised Eicher lift-axle tyre must remain isolated at 1.0x')
 assert.equal(liftSh.wear,0,'Airborne raised lift axle must accumulate 0 road-impact wear')
 console.log('20 & 21. Suspension impact damage & raised Eicher lift-axle isolation passed')
}

// 22. Eicher-only lift-axle failure preservation (cycling & load stress on Eicher, omitted on Volvo)
{
 const e=makeHealthyTruck(false,2201),v=makeHealthyTruck(true,2202)
 e.speed=0;e.liftAir=8.5
 for(let k=0;k<6;k++)toggleLiftAxle(e)
 e.payload=22000;e.mass=e.tareMass+22000;e.lift=0;e.liftGoal=0
 for(let s=0;s<40;s++)updateComponentStressAndDeterioration(e,1.0,{speed:10})
 const eEv=getComponentRiskEvaluation(e,'liftAxleAirLeak')
 assert.ok(eEv.riskMultiplier>1.5,`Repeated lift-axle cycling + heavy load must elevate Eicher liftAxleAirLeak risk (got ${eEv.riskMultiplier}x)`)
 assert.equal(ensureComponentRisk(v).items.liftAxleAirLeak,undefined,'Volvo must NEVER create liftAxleAirLeak risk state')
 console.log('22. Eicher-only liftAxleAirLeak risk preservation passed')
}

// 23 & 24. Gradual failure severity progression under stress vs idle stability & sudden failures
{
 for(const v of [false,true]){
  // 23a. Active moderate progressive failure does NOT escalate merely from idle time passing with zero stress
  const idleT=makeHealthyTruck(v,2301)
  activateFailure(idleT,'clutchSlip',{severity:0.40})
  for(let s=0;s<300;s++)updateFailureScheduling(idleT,1.0,{speed:12})
  assert.equal(getFailureSeverity(idleT,'clutchSlip'),0.40,'Unstressed moderate failure must NOT escalate merely because time passes')

  // 23b. Under sustained stress, progressive failure smoothly escalates from minor -> moderate -> severe
  const stressed=makeHealthyTruck(v,2302)
  activateFailure(stressed,'clutchSlip',{severity:0.35})
  stressed.clutchSlip=0.80;stressed.clutchTemp=290
  for(let s=0;s<90;s++)updateFailureScheduling(stressed,1.0,{speed:6})
  const afterSev=getFailureSeverity(stressed,'clutchSlip')
  assert.ok(afterSev>0.55&&afterSev<=0.95,`Stressed clutchSlip must progress smoothly (0.35 -> ${afterSev.toFixed(2)})`)

  // 23c. Exposure acceleration (360x) must NOT accelerate progressive severity escalation!
  const a1=makeHealthyTruck(v,2303),a360=makeHealthyTruck(v,2303)
  activateFailure(a1,'turboFailure',{severity:0.40});activateFailure(a360,'turboFailure',{severity:0.40})
  a1.boost=v?2.1:1.8;a1.engineLoad=1;a1.temp=112
  a360.boost=v?2.1:1.8;a360.engineLoad=1;a360.temp=112
  setFailureAccelScale(a360,360)
  for(let s=0;s<20;s++){
   updateFailureScheduling(a1,1.0,{speed:12})
   updateFailureScheduling(a360,1.0,{speed:12})
  }
  assert.ok(Math.abs(getFailureSeverity(a1,'turboFailure')-getFailureSeverity(a360,'turboFailure'))<1e-9,'360x exposure acceleration must NOT accelerate physical severity progression')

  // 24. Sudden discrete failures (tyrePuncture, engineBreakdown, starterFailure) activate abruptly at severity 1.0
  const sud=makeHealthyTruck(v,2401)
  setFailureProbability(sud,'tyrePuncture',100)
  setFailureAccelScale(sud,360)
  let ev=null
  for(let i=0;i<1200;i++){
   const res=updateFailureScheduling(sud,1/120,{speed:14})
   const hit=res.find(e=>e.id==='tyrePuncture')
   if(hit){ev=hit;break}
  }
  assert.ok(ev&&ev.severity===1,'Sudden tyrePuncture must activate abruptly at full discrete severity')
 }
 console.log('23 & 24. Gradual stress-driven progression, idle stability & sudden failures passed (Eicher + Volvo)')
}

// 25. Temporary operating stress recovery after cooling/stopping WITHOUT resetting permanent wear
{
 const t=makeHealthyTruck(false,2501)
 t.temp=122;t.overheating=true;t.criticalOverheat=true
 for(let s=0;s<120;s++)updateComponentStressAndDeterioration(t,1.0,{speed:6})
 const peakStress=getComponentRiskEvaluation(t,'engineDeterioration').stress
 const peakWear=getComponentRiskEvaluation(t,'engineDeterioration').permanentWear
 assert.ok(peakStress>0.75&&peakWear>0.05,'Sustained overheating must raise both temporary stress and permanent wear')

 // Cool down & shut off engine -> temporary stress recovers smoothly, permanent wear stays!
 t.ignition='off';t.speed=0;t.temp=35;t.overheating=false;t.criticalOverheat=false
 for(let s=0;s<240;s++)updateComponentStressAndDeterioration(t,1.0,{speed:0})
 const afterEv=getComponentRiskEvaluation(t,'engineDeterioration')
 assert.ok(afterEv.stress<0.05,`Temporary stress must recover after cooling (got ${afterEv.stress.toFixed(3)})`)
 assert.ok(Math.abs(afterEv.permanentWear-peakWear)<1e-6,'Permanent wear must NOT disappear when vehicle stops or cools down')
 console.log('25. Temporary stress recovery without permanent wear reset passed')
}

// 26 & 27. Individual component repair isolation & Full Service restoration
{
 const t=makeHealthyTruck(false,2601)
 // Build permanent damage on clutch & brakes & turbo
 t.clutchSlip=0.8;t.clutchTemp=290;t.brakeTemp=480;t.brake=0.9;t.boost=1.82;t.engineLoad=1;t.temp=114
 for(let s=0;s<100;s++)updateComponentStressAndDeterioration(t,1.0,{speed:15})
 activateFailure(t,'clutchSlip',{severity:0.7})
 activateFailure(t,'brakeDeterioration',{severity:0.65})
 activateFailure(t,'turboFailure',{severity:0.6})
 setFailureProbability(t,'clutchSlip',50)

 const brkWearBefore=getComponentRiskEvaluation(t,'brakeDeterioration').permanentWear
 const turboWearBefore=getComponentRiskEvaluation(t,'turboFailure').permanentWear
 assert.ok(brkWearBefore>0&&turboWearBefore>0)

 // Repair ONLY clutchSlip -> clutch condition=100%, stress=0, wear=0, risk=1.0; brake & turbo untouched!
 repairFailure(t,'clutchSlip')
 assert.equal(isFailureActive(t,'clutchSlip'),false)
 assert.equal(getComponentRiskEvaluation(t,'clutchSlip').conditionPct,100)
 assert.equal(getComponentRiskEvaluation(t,'clutchSlip').riskMultiplier,1)
 assert.equal(getFailure(t,'clutchSlip').probability,50)
 assert.equal(isFailureActive(t,'brakeDeterioration'),true)
 assert.ok(Math.abs(getComponentRiskEvaluation(t,'brakeDeterioration').permanentWear-brkWearBefore)<1e-6,'Repairing clutch must NOT alter brake deterioration')
 assert.ok(Math.abs(getComponentRiskEvaluation(t,'turboFailure').permanentWear-turboWearBefore)<1e-6,'Repairing clutch must NOT alter turbo deterioration')

 // Full Service restores all mechanical components, wear, risk state & resets schedules
 serviceTruck(t)
 assert.deepEqual(getActiveFailures(t),[])
 for(const id of getSupportedFailureIds(false)){
  const ev=getComponentRiskEvaluation(t,id)
  assert.equal(ev.conditionPct,100,`Full Service must restore 100% condition on ${id}`)
  assert.equal(ev.riskMultiplier,1,`Full Service must reset risk to 1.0x on ${id}`)
  assert.equal(getFailure(t,id).exposure,0)
  assert.equal(getFailure(t,id).scheduleRoll,null)
 }
 assert.equal(getFailure(t,'clutchSlip').probability,50,'Full Service must preserve probability settings')
 console.log('26 & 27. Individual component repair isolation & Full Service restoration passed')
}

// 28. Persistence v5 save/reload, Eicher/Volvo independence, v1-v4 backward compatibility & corrupt field safety
{
 const store=makeMemoryStorage()
 const e1=makeHealthyTruck(false,2801),v1=makeHealthyTruck(true,2802)
 e1.temp=118;e1.overheating=true;e1.tyres[4][0].bar=3.0
 for(let s=0;s<90;s++)updateComponentStressAndDeterioration(e1,1.0,{speed:14})
 setFailureProbability(e1,'engineDeterioration',40)
 updateFailureScheduling(e1,120,{speed:14})
 const eEngBefore=getComponentRiskEvaluation(e1,'engineDeterioration')
 const eTyreBefore=getTyreRiskState(e1,4,0)

 assert.equal(saveVehicleCondition(e1,store),true)
 assert.equal(saveVehicleCondition(v1,store),true)
 assert.equal(JSON.parse(store.getItem(storageKeyFor(false))).version,CONDITION_SAVE_VERSION)

 const e2=model(false),v2=model(true)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(loadVehicleCondition(v2,store).restored,true)
 const eEngAfter=getComponentRiskEvaluation(e2,'engineDeterioration')
 const eTyreAfter=getTyreRiskState(e2,4,0)
 assert.ok(Math.abs(eEngAfter.permanentWear-eEngBefore.permanentWear)<0.002,'Permanent deterioration must persist across reload')
 assert.ok(Math.abs(eEngAfter.stress-eEngBefore.stress)<0.002,'Stress history must persist across reload')
 assert.ok(Math.abs(eTyreAfter.wear-eTyreBefore.wear)<0.002,'Individual tyre wear must persist across reload')
 assert.equal(getComponentRiskEvaluation(v2,'engineDeterioration').riskMultiplier,1,'Volvo save must stay completely independent of Eicher')

 // Backward compatibility with Phase 4 v3 & Phase 5A v4 saves + corrupted componentRisk fields
 for(const oldVer of [1,2,3,4]){
  store.setItem(storageKeyFor(false),JSON.stringify({
   version:oldVer,truck:'eicher',
   condition:{fuel:175,failures:{coolantLeak:{enabled:true,probability:33,active:false,severity:0}},componentRisk:oldVer===4?{items:{coolantLeak:{stress:NaN,wear:-5}},tyres:'bad'}:undefined}
  }))
  const compat=model(false)
  assert.equal(loadVehicleCondition(compat,store).restored,true,`Legacy save v${oldVer} must load safely`)
  const ev=getComponentRiskEvaluation(compat,'coolantLeak')
  assert.ok(Number.isFinite(ev.riskMultiplier)&&ev.riskMultiplier>=1,'Corrupt/missing risk fields must sanitize cleanly')
 }
 console.log('28. Persistence v5, Eicher/Volvo independence, v1-v4 backward compatibility & corrupt field safety passed')
}

// 29. Diagnostic & accelerated-testing (exposure & deterioration test scale) save isolation
{
 const store=makeMemoryStorage()
 const t=makeHealthyTruck(false,2901)
 setFailureProbability(t,'coolantLeak',25)
 assert.equal(saveVehicleCondition(t,store),true)
 const snap=store.getItem(storageKeyFor(false))
 const writes0=store.writes

 // Deterioration test scale (30x) must block saves & restore cleanly on exit
 assert.equal(setDeteriorationTestScale(t,30),true)
 assert.equal(isAcceleratedTestingActive(t),true)
 assert.equal(saveVehicleCondition(t,store),false,'Deterioration test scale must block ordinary saves')
 t.temp=120
 for(let s=0;s<30;s++)updateFailureScheduling(t,1.0,{speed:10})
 assert.ok(getComponentRiskEvaluation(t,'engineDeterioration').permanentWear>0.05)
 assert.equal(store.writes,writes0)
 assert.equal(exitAcceleratedTesting(t,{restore:true}),true)
 assert.equal(getDeteriorationTestScale(t),1)
 assert.equal(getComponentRiskEvaluation(t,'engineDeterioration').permanentWear,0,'Exit & Restore must undo accelerated deterioration wear')
 assert.equal(store.getItem(storageKeyFor(false)),snap)

 // Diagnostic mode must also isolate componentRisk
 assert.equal(activateDiagnosticFailure(t,'turboFailure',0.8),true)
 assert.equal(saveVehicleCondition(t,store),false)
 t.temp=122
 for(let s=0;s<30;s++)updateFailureScheduling(t,1.0,{speed:10})
 assert.equal(exitDiagnosticMode(t),true)
 assert.equal(getComponentRiskEvaluation(t,'engineDeterioration').permanentWear,0)
 assert.equal(store.getItem(storageKeyFor(false)),snap)
 console.log('29. Diagnostic & accelerated-testing (exposure + deterioration) save isolation passed')
}

// 30. Frame-rate independence at 30, 60 and 120 FPS (stress, wear, risk multiplier, progression & hazard)
{
 const out={}
 for(const hz of [30,60,120]){
  const dt=1/hz
  const t=makeHealthyTruck(false,30303)
  t.temp=116;t.overheating=true
  setFailureProbability(t,'coolantLeak',25)
  activateFailure(t,'engineDeterioration',{severity:0.35})
  for(let i=0;i<60*hz;i++){
   updateFailureScheduling(t,dt,{speed:12})
  }
  out[hz]={
   stress:getComponentRiskEvaluation(t,'coolantLeak').stress,
   wear:getComponentRiskEvaluation(t,'coolantLeak').permanentWear,
   risk:getComponentRiskEvaluation(t,'coolantLeak').riskMultiplier,
   haz:getFailure(t,'coolantLeak').hazard,
   sev:getFailureSeverity(t,'engineDeterioration')
  }
 }
 assert.ok(Math.abs(out[30].stress-out[120].stress)<0.002,`Stress must be FPS-independent (${out[30].stress.toFixed(4)} vs ${out[120].stress.toFixed(4)})`)
 assert.ok(Math.abs(out[30].wear-out[120].wear)<0.002,`Permanent wear must be FPS-independent (${out[30].wear.toFixed(4)} vs ${out[120].wear.toFixed(4)})`)
 assert.ok(Math.abs(out[30].risk-out[120].risk)<0.005,`Risk multiplier must be FPS-independent (${out[30].risk} vs ${out[120].risk})`)
 assert.ok(Math.abs(out[30].haz-out[120].haz)<0.001,`Hazard integration must be FPS-independent (${out[30].haz.toFixed(5)} vs ${out[120].haz.toFixed(5)})`)
 assert.ok(Math.abs(out[30].sev-out[120].sev)<0.002,`Severity progression must be FPS-independent (${out[30].sev.toFixed(4)} vs ${out[120].sev.toFixed(4)})`)
 console.log('30. Frame-rate independence at 30, 60 & 120 FPS passed')
}

// 31. No double-counting existing physical wear (effectiveWear = max(existing, component), zero duplicate physics penalties)
{
 const t=makeHealthyTruck(false,3101)
 t.engineWear=0.40
 ensureComponentRisk(t).items.engineDeterioration.wear=0.30
 assert.equal(readExistingPhysicalWear(t,'engineDeterioration'),0.40)
 assert.equal(getEffectivePermanentWear(t,'engineDeterioration'),0.40,'Effective wear must use max(), NOT sum (0.40 + 0.30 = 0.70)')
 // Updating component risk must NOT mutate t.engineWear, t.brakeWear, t.clutchWear, t.gearboxWear or t.tyreWear
 const beforeW={e:t.engineWear,b:t.brakeWear,c:t.clutchWear,g:t.gearboxWear,ty:t.tyreWear}
 updateComponentStressAndDeterioration(t,60,{speed:14})
 assert.equal(t.engineWear,beforeW.e,'failure-risk must NOT mutate existing engineWear')
 assert.equal(t.brakeWear,beforeW.b,'failure-risk must NOT mutate existing brakeWear')
 assert.equal(t.clutchWear,beforeW.c,'failure-risk must NOT mutate existing clutchWear')
 assert.equal(t.gearboxWear,beforeW.g,'failure-risk must NOT mutate existing gearboxWear')
 assert.equal(t.tyreWear,beforeW.ty,'failure-risk must NOT mutate existing tyreWear')
 console.log('31. No double-counting existing physical wear passed')
}

// 32. Long-duration healthy full-load driving (1 full hour) without excessive risk or runaway wear
{
 for(const v of [false,true]){
  const t=makeHealthyTruck(v,3201)
  if(!v){t.speed=0;setLoad(t,24000);t.speed=14;t.lift=0;t.liftGoal=0;t.liftAir=8.5} // Full 24t legal payload on all 5 grounded axles
  else{t.payload=14000;t.mass=t.tareMass+14000}
  for(let s=0;s<3600;s+=5)updateComponentStressAndDeterioration(t,5.0,{speed:14})
  for(const id of getSupportedFailureIds(v)){
   const ev=getComponentRiskEvaluation(t,id)
   assert.ok(ev.riskMultiplier<=1.35,`${v?'Volvo':'Eicher'} ordinary full-load 1-hr cruise must keep ${id} risk low (got ${ev.riskMultiplier}x)`)
   assert.ok(ev.conditionPct>=90,`${v?'Volvo':'Eicher'} ordinary full-load 1-hr cruise must preserve ${id} condition (got ${ev.conditionPct}%)`)
  }
 }
 console.log('32. Long-duration healthy full-load driving (1 hr) without excessive risk passed (Eicher + Volvo)')
}

// 33. Long-duration severe vs healthy statistical activation rate comparison (N=600 at 25% base probability)
{
 const trials=600,basePct=25
 let healthyHits=0,severeHits=0
 for(let n=0;n<trials;n++){
  const seed=330000+n*2654435
  const h=makeHealthyTruck(false,seed)
  setFailureProbability(h,'engineDeterioration',basePct)
  for(let s=0;s<HOUR;s+=30){
   if(updateFailureScheduling(h,30,{speed:14}).some(e=>e.id==='engineDeterioration')){healthyHits++;break}
  }

  const sv=makeHealthyTruck(false,seed)
  sv.temp=118;sv.overheating=true;sv.oilBar=0.4;sv.oilLow=true
  setFailureProbability(sv,'engineDeterioration',basePct)
  for(let s=0;s<HOUR;s+=30){
   if(updateFailureScheduling(sv,30,{speed:14}).some(e=>e.id==='engineDeterioration')){severeHits++;break}
  }
 }
 const hRate=(healthyHits/trials)*100
 const sRate=(severeHits/trials)*100
 assert.ok(Math.abs(hRate-basePct)<5.0,`Healthy 1-hr rate at 25% should be ~25% (got ${hRate.toFixed(1)}%)`)
 assert.ok(sRate>hRate+35,`Severe overheating/low-oil 1-hr rate (${sRate.toFixed(1)}%) must vastly exceed healthy (${hRate.toFixed(1)}%)`)
 console.log(`33. Long-duration statistical comparison (N=${trials}, base=25%): healthy=${hRate.toFixed(1)}% vs severe=${sRate.toFixed(1)}% passed`)
}

// 34. Multiple simultaneous failures & F9 Developer Risk Panel UI telemetry verification
{
 class MockEl{
  constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attributes={};this.listeners={};this.className='';this._text='';this.hidden=false;this.disabled=false;this.title='';this.onclick=null;this.classList={set:new Set(),toggle(k,f){const on=f==null?!this.set.has(k):!!f;if(on)this.set.add(k);else this.set.delete(k)},contains(k){return this.set.has(k)}}}
  get textContent(){return this._text}
  set textContent(v){this._text=String(v??'');if(this._text==='')this.children=[]}
  appendChild(c){this.children.push(c);return c}
  setAttribute(k,v){this.attributes[k]=v}
  addEventListener(e,f){(this.listeners[e]||=[]).push(f)}
  blur(){}
  findAll(p,o=[]){for(const c of this.children){if(p(c))o.push(c);c.findAll(p,o)}return o}
  find(p){return this.findAll(p)[0]||null}
 }
 const doc={createElement:tag=>new MockEl(tag,doc)}
 const panelRoot=new MockEl('aside',doc)
 const trucks=[makeHealthyTruck(false,3401),makeHealthyTruck(true,3402)]
 const t=trucks[0]
 t.clutchSlip=0.75;t.clutchTemp=285;t.temp=116;t.overheating=true
 setFailureProbability(t,'clutchSlip',25)
 setFailureProbability(t,'coolantLeak',100)
 setFailureProbability(t,'turboFailure',100)
 for(let s=0;s<40;s++)updateComponentStressAndDeterioration(t,1.0,{speed:10})
 setFailureAccelScale(t,360)
 for(let i=0;i<1200;i++){
  updateFailureScheduling(t,1/120,{speed:10})
  if(isFailureActive(t,'coolantLeak')&&isFailureActive(t,'turboFailure'))break
 }
 assert.ok(isFailureActive(t,'coolantLeak')&&isFailureActive(t,'turboFailure'),'Multiple simultaneous automatic failures must activate cleanly')

 const panel=mountAcceleratedFailureTester({root:panelRoot,trucks,getActiveIndex:()=>0})
 panel.setOpen(true)
 const clutchRow=panelRoot.find(n=>n.dataset.accelFailure==='clutchSlip')
 const mets=clutchRow.findAll(n=>n.className==='accelMet').map(m=>m.textContent).join(' | ')
 const factorTxt=clutchRow.find(n=>n.className==='accelFactor').textContent
 assert.ok(mets.includes('Prob: 25%')&&mets.includes('Risk:')&&mets.includes('x')&&mets.includes('Eff λ:')&&mets.includes('Exp:')&&mets.includes('Thresh:')&&mets.includes('Haz:')&&mets.includes('Cond:')&&mets.includes('Stress:')&&mets.includes('Wear:')&&mets.includes('Sev:'),`F9 row must display all required risk telemetry fields: ${mets}`)
 assert.ok(/Excessive slipping|High clutch temperature/i.test(factorTxt),`F9 row must show primary stress factor: ${factorTxt}`)
 assert.ok(panelRoot.find(n=>n.dataset.detScale==='10'),'F9 panel must include separate deterioration test rate selector')
 panel.sync()
 assert.equal(panel.getBuildCount(),1,'F9 panel sync must not rebuild DOM')
 console.log('34. Multiple simultaneous failures & F9 developer risk panel telemetry passed')
}

// 35. Phase 5A separated alternator telemetry & failure registry counts preserved
{
 for(const [v,rated,half] of [[false,80,40],[true,110,55]]){
  assert.equal(getSupportedFailureIds(v).length,v?18:19)
  const t=makeHealthyTruck(v,3501)
  t.rpm=1650;t.batCharge=50;t.headlights=true
  updateElectrical(t,1/120)
  assert.ok(Math.abs(t.altMaxAvail-rated)<0.5&&t.altAmps>=0&&t.batCharging===true)
  activateFailure(t,'alternatorFailure',{severity:0.5})
  updateElectrical(t,1/120)
  assert.ok(Math.abs(t.altMaxAvail-half)<0.5&&t.altAmps>=0)
 }
 console.log('35. Phase 5A electrical telemetry & registry preservation passed (Eicher + Volvo)')
}

console.log('All 35 Phase 5 Checkpoint B driving-dependent failure risk & progressive deterioration tests passed!')
