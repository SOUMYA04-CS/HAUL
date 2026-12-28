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

const {model,advance,resetVehicle}=await import('./dist/physics.js')
const {serviceTruck,repairTyres}=await import('./dist/telemetry.js')
const {updateElectrical,canCrankStarter}=await import('./dist/electrical.js')
const {
 FAILURE_DEFS,FAILURE_EXPOSURE_WINDOW_SEC,FAILURE_ACCEL_SCALES,getSupportedFailureIds,getFailure,
 isFailureActive,getFailureSeverity,getFailureTargets,getActiveFailures,
 setFailureEnabled,setFailureProbability,activateFailure,repairFailure,
 activateDiagnosticFailure,exitDiagnosticMode,isDiagnosticActive,
 getFailureAccelScale,setFailureAccelScale,isAcceleratedTestingActive,exitAcceleratedTesting,
 getFailureScheduleTelemetry,setFailureScheduleSeed,computeFailureHazardRate,isFailureEligible,updateFailureScheduling
}=await import('./dist/failures.js')
const {
 CONDITION_SAVE_VERSION,storageKeyFor,saveVehicleCondition,loadVehicleCondition,createConditionSaver
}=await import('./dist/storage.js')
const {
 computeDiagnosticTelemetry,formatFailureTelemetry,formatFailureAlertText,
 createFailureNotifier,mountFailureSettings,mountAcceleratedFailureTester
}=await import('./dist/failure-settings.js')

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

function makeRunningTruck(v,seed=12345){
 const t=model(v)
 setFailureScheduleSeed(t,seed)
 t.ignition='running';t.gear=4;t.speed=12;t.rpm=1450;t.brake=0.2;t.pedal=0.4
 t.fuel=t.fuelCap;t.coolant=t.coolantCap
 t.airPrimary=8.2;t.airSecondary=8.2;t.air=8.2
 if(!v)t.liftAir=8.5
 return t
}

// 1. Zero probability isolation (0% never activates automatically across extended exposure on Eicher + Volvo)
{
 for(const v of [false,true]){
  const t=makeRunningTruck(v,1001)
  for(const id of getSupportedFailureIds(v)){
   setFailureEnabled(t,id,true)
   setFailureProbability(t,id,0)
  }
  for(let i=0;i<3600;i++)updateFailureScheduling(t,2.0,{speed:14}) // 2 full hours of eligible exposure
  assert.deepEqual(getActiveFailures(t),[],`${v?'Volvo':'Eicher'} must NEVER activate any failure at 0% probability`)
  for(const id of getSupportedFailureIds(v)){
   assert.equal(getFailure(t,id).exposure,0,'0% probability must not accumulate exposure')
  }
 }
 console.log('1. Zero probability isolation passed (Eicher + Volvo)')
}

// 2. Disabled failure isolation (disabled failures NEVER activate even at 100% probability over 2 hours)
{
 for(const v of [false,true]){
  const t=makeRunningTruck(v,2002)
  for(const id of getSupportedFailureIds(v)){
   setFailureEnabled(t,id,false)
   setFailureProbability(t,id,100)
  }
  for(let i=0;i<3600;i++)updateFailureScheduling(t,2.0,{speed:14})
  assert.deepEqual(getActiveFailures(t),[],`${v?'Volvo':'Eicher'} disabled failures must NEVER activate even at 100%`)
 }
 console.log('2. Disabled failure isolation at 100% passed (Eicher + Volvo)')
}

// 3. 100% guaranteed activation within 1 hour of eligible exposure for ALL 19 Eicher & 18 Volvo failures
{
 for(const v of [false,true]){
  const ids=getSupportedFailureIds(v)
  assert.equal(ids.length,v?18:19)
  for(let k=0;k<ids.length;k++){
   const id=ids[k]
   const t=makeRunningTruck(v,3000+k*7919)
   setFailureEnabled(t,id,true)
   setFailureProbability(t,id,100)
   assert.equal(isFailureEligible(t,id,{speed:12}),true,`Failure ${id} must be eligible under active driving`)
   let triggeredAt=null
   for(let sec=1;sec<=HOUR;sec++){
    const evs=updateFailureScheduling(t,1.0,{speed:12})
    if(evs.length){triggeredAt=sec;break}
   }
   assert.ok(triggeredAt!==null&&triggeredAt<=HOUR,`${v?'Volvo':'Eicher'} ${id} at 100% MUST activate within 1 hour (got ${triggeredAt})`)
   assert.equal(isFailureActive(t,id),true)
  }
 }
 console.log('3. 100% guaranteed activation within 1 hour passed for all 19 Eicher & 18 Volvo failures')
}

// 4. Intermediate probability statistical calibration over 1 hour (0%, 1%, 25%, 50%, 75%, 99%, 100%)
{
 assert.equal(computeFailureHazardRate(0),0)
 for(const pct of [1,25,50,75,99]){
  const expected=pct/100
  assert.ok(Math.abs(1-Math.exp(-computeFailureHazardRate(pct)*HOUR)-expected)<1e-12,`Exact hazard formula mismatch at ${pct}%`)
 }

 const trials=2000
 for(const pct of [0,1,25,50,75,99,100]){
  let hits=0
  for(let n=0;n<trials;n++){
   const t=makeRunningTruck(false,40000+pct*10000+n*2654435)
   setFailureProbability(t,'turboFailure',pct)
   const evs=updateFailureScheduling(t,HOUR,{speed:12})
   if(evs.some(e=>e.id==='turboFailure'))hits++
  }
  const rate=(hits/trials)*100
  const tol=(pct===0||pct===100)?0:(pct===1||pct===99)?1.5:4.0
  assert.ok(Math.abs(rate-pct)<=tol,`Empirical 1-hour activation at ${pct}% was ${rate.toFixed(2)}% (expected ~${pct}%)`)
 }
 console.log('4. Probability statistical calibration (0%, 1%, 25%, 50%, 75%, 99%, 100%) passed')
}

// 5. Frame-rate independence at 30, 60 and 120 FPS (identical activation timing & exposure)
{
 for(const [pct,seed] of [[50,55123],[100,99451]]){
  const times={}
  for(const hz of [30,60,120]){
   const dt=1/hz
   const t=makeRunningTruck(false,seed)
   setFailureProbability(t,'coolantLeak',pct)
   let tAct=null
   const maxSteps=Math.round(HOUR*2*hz)
   for(let i=1;i<=maxSteps;i++){
    const evs=updateFailureScheduling(t,dt,{speed:12})
    if(evs.length){tAct=i*dt;break}
   }
   assert.ok(tAct!==null,`Deterministic seed ${seed} at ${pct}% must activate`)
   times[hz]=tAct
  }
  const diff=Math.abs(times[30]-times[120])
  assert.ok(diff<=1/30+1e-6,`Activation time must be frame-rate independent (30Hz=${times[30].toFixed(4)}s vs 120Hz=${times[120].toFixed(4)}s)`)
 }
 console.log('5. Frame-rate independence at 30, 60 & 120 FPS passed')
}

// 6. Operating eligibility rules (engine-off leakage vs running-only / motion-only faults)
{
 const t=model(false)
 setFailureScheduleSeed(t,6006)
 t.ignition='off';t.acc=false;t.speed=0;t.gear=0;t.brake=0;t.loadAmps=0
 t.fuel=100;t.coolant=34;t.airPrimary=8.2;t.airSecondary=8.2;t.liftAir=8.5

 // Engine-off leakage & air-tank leaks ARE eligible while parked engine-off
 for(const id of ['fuelLeak','coolantLeak','primaryBrakeLeak','secondaryBrakeLeak','liftAxleAirLeak']){
  assert.equal(isFailureEligible(t,id,{speed:0}),true,`${id} must be eligible with engine off`)
 }
 // Engine-running & motion-only faults MUST NOT be eligible while parked engine-off
 for(const id of ['alternatorFailure','starterFailure','radiatorFanFailure','engineDeterioration','engineBreakdown','turboFailure','clutchSlip','gearboxFailure','airCompressorFailure','brakeDeterioration','tyrePuncture','shockAbsorberFailure','springFailure','batteryDeterioration']){
  assert.equal(isFailureEligible(t,id,{speed:0}),false,`${id} must NOT be eligible while parked engine-off`)
  setFailureProbability(t,id,100)
 }
 setFailureProbability(t,'fuelLeak',100)
 for(let sec=0;sec<HOUR;sec++)updateFailureScheduling(t,1.0,{speed:0})
 assert.equal(isFailureActive(t,'fuelLeak'),true,'Engine-off fuelLeak at 100% must activate within 1 hour')
 assert.deepEqual(getActiveFailures(t),['fuelLeak'],'Only eligible engine-off failures may activate while parked engine-off')

 // Empty fuel tank makes fuelLeak ineligible
 const dry=model(false)
 dry.ignition='off';dry.fuel=0
 assert.equal(isFailureEligible(dry,'fuelLeak',{speed:0}),false)
 console.log('6. Operating eligibility (engine-off leakage vs running/motion-only faults) passed')
}

// 7. Pause isolation (paused simulation accumulates zero exposure and triggers zero faults)
{
 const t=makeRunningTruck(false,7007)
 for(const id of getSupportedFailureIds(false))setFailureProbability(t,id,100)
 for(let sec=0;sec<HOUR;sec++){
  const evs=updateFailureScheduling(t,1.0,{speed:12,paused:true})
  assert.equal(evs.length,0)
 }
 assert.deepEqual(getActiveFailures(t),[],'Paused simulation must never activate failures')
 for(const id of getSupportedFailureIds(false)){
  assert.equal(getFailure(t,id).exposure,0,'Paused simulation must accumulate zero exposure')
 }
 console.log('7. Pause isolation passed')
}

// 8. Valid random target selection for tyre & suspension failures (respects raised Eicher lift axle)
{
 const eRaised=makeRunningTruck(false,8008)
 eRaised.lift=1.0 // Axle 3 (index 2) is airborne!
 setFailureProbability(eRaised,'tyrePuncture',100)
 setFailureProbability(eRaised,'shockAbsorberFailure',100)
 setFailureProbability(eRaised,'springFailure',100)

 // Run 40 full cycles of trigger -> validate target -> repair -> repeat to ensure raised lift axle is NEVER targeted
 for(let run=0;run<40;run++){
  for(let sec=0;sec<HOUR;sec++){
   updateFailureScheduling(eRaised,1.0,{speed:12})
   if(isFailureActive(eRaised,'tyrePuncture')&&isFailureActive(eRaised,'shockAbsorberFailure')&&isFailureActive(eRaised,'springFailure'))break
  }
  const tp=getFailureTargets(eRaised,'tyrePuncture')
  const sh=getFailureTargets(eRaised,'shockAbsorberFailure')
  const sp=getFailureTargets(eRaised,'springFailure')
  assert.equal(tp.length,1);assert.notEqual(tp[0].axle,2,'Airborne raised Eicher lift axle must NOT be randomly punctured')
  assert.ok(eRaised.tyres[tp[0].axle]?.[tp[0].wheel]?.punctured,'Selected random tyre target must be marked punctured')
  assert.equal(sh.length,1);assert.notEqual(sh[0].axle,2,'Airborne raised Eicher lift axle must NOT get random shock failure')
  assert.ok(sh[0].side===-1||sh[0].side===1)
  assert.equal(sp.length,1);assert.notEqual(sp[0].axle,2,'Airborne raised Eicher lift axle must NOT get random spring failure')
  repairFailure(eRaised,'tyrePuncture')
  repairFailure(eRaised,'shockAbsorberFailure')
  repairFailure(eRaised,'springFailure')
 }
 console.log('8. Valid random tyre & suspension target selection (raised lift-axle exclusion) passed')
}

// 9. Prevent repeated activation of active fault + schedule reset upon repair
{
 const t=makeRunningTruck(false,9009)
 setFailureProbability(t,'turboFailure',100)
 let triggers=0
 for(let sec=0;sec<HOUR;sec++){
  triggers+=updateFailureScheduling(t,1.0,{speed:12}).length
 }
 assert.equal(triggers,1,'Active failure must NOT repeatedly activate')
 assert.equal(getFailure(t,'turboFailure').exposure,0)

 // Further 2 hours while already active -> still zero duplicate triggers
 for(let sec=0;sec<HOUR*2;sec++){
  assert.equal(updateFailureScheduling(t,1.0,{speed:12}).length,0)
 }

 // Repair resets scheduling cleanly so a new 100% cycle activates again within 1 hour
 repairFailure(t,'turboFailure')
 assert.equal(isFailureActive(t,'turboFailure'),false)
 assert.equal(getFailure(t,'turboFailure').exposure,0)
 assert.equal(getFailure(t,'turboFailure').scheduleRoll,null)
 let reactivated=false
 for(let sec=0;sec<HOUR;sec++){
  if(updateFailureScheduling(t,1.0,{speed:12}).some(e=>e.id==='turboFailure')){reactivated=true;break}
 }
 assert.equal(reactivated,true,'Repaired failure at 100% must resume fresh scheduling and activate within 1 hour')
 console.log('9. No repeated activation & clean post-repair schedule reset passed')
}

// 10. Diagnostic mode isolation & preservation of ordinary probabilities & exposure
{
 const t=makeRunningTruck(false,1010)
 setFailureProbability(t,'coolantLeak',65)
 setFailureProbability(t,'turboFailure',100)
 // Accumulate 300s of exposure before entering diagnostic mode
 updateFailureScheduling(t,300,{speed:12})
 const expBefore=getFailure(t,'coolantLeak').exposure
 const hazBefore=getFailure(t,'coolantLeak').hazard
 const rollBefore=getFailure(t,'coolantLeak').scheduleRoll
 assert.equal(expBefore,300)
 assert.ok(rollBefore>0&&rollBefore<1)

 // Enter diagnostic mode -> automatic scheduling MUST pause completely
 assert.equal(activateDiagnosticFailure(t,'brakeDeterioration',0.7),true)
 assert.equal(isDiagnosticActive(t),true)
 for(let sec=0;sec<HOUR*2;sec++){
  assert.equal(updateFailureScheduling(t,1.0,{speed:12}).length,0,'Diagnostic mode must block automatic scheduling')
 }
 assert.equal(isFailureActive(t,'turboFailure'),false)
 assert.equal(getFailure(t,'coolantLeak').exposure,expBefore)

 // Exit diagnostic mode -> restores exact pre-diagnostic probabilities, exposure, hazard & scheduleRoll
 assert.equal(exitDiagnosticMode(t),true)
 assert.equal(getFailure(t,'coolantLeak').probability,65)
 assert.equal(getFailure(t,'turboFailure').probability,100)
 assert.equal(getFailure(t,'coolantLeak').exposure,expBefore)
 assert.ok(Math.abs(getFailure(t,'coolantLeak').hazard-hazBefore)<1e-5)
 assert.ok(Math.abs(getFailure(t,'coolantLeak').scheduleRoll-rollBefore)<1e-5)
 console.log('10. Diagnostic mode scheduling lockout & exposure/probability preservation passed')
}

// 11. Persistence v4, anti-refresh/truck-switch exploit protection, old Phase 4 save compatibility & zero per-frame writes
{
 const store=makeMemoryStorage()
 const saver=createConditionSaver(5,store)
 const e1=makeRunningTruck(false,11111)
 const v1=makeRunningTruck(true,22222)
 setFailureProbability(e1,'engineDeterioration',50)
 setFailureProbability(v1,'fuelLeak',75)

 // Simulate 200 frames (1.67 s) with throttled saver -> ZERO per-frame writes!
 for(let i=0;i<200;i++){
  advance(e1,{gas:0.3,brake:0,steer:0},1/120)
  saver.tick(e1,1/120)
 }
 assert.equal(store.writes,0,'Throttled saver must NOT write to localStorage on every frame')

 // Advance exposure to 1200s on Eicher, 400s on Volvo, save both independently
 updateFailureScheduling(e1,1200,{speed:12})
 updateFailureScheduling(v1,400,{speed:12})
 const eSnap={...getFailure(e1,'engineDeterioration')}
 const vSnap={...getFailure(v1,'fuelLeak')}
 assert.equal(saveVehicleCondition(e1,store),true)
 assert.equal(saveVehicleCondition(v1,store),true)
 assert.equal(JSON.parse(store.getItem(storageKeyFor(false))).version,CONDITION_SAVE_VERSION)

 // Reload into fresh instances -> exact exposure, hazard & scheduleRoll preserved (refresh cannot reset or duplicate!)
 const e2=makeRunningTruck(false,99999)
 const v2=makeRunningTruck(true,88888)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(loadVehicleCondition(v2,store).restored,true)
 assert.ok(Math.abs(getFailure(e2,'engineDeterioration').exposure-eSnap.exposure)<0.001)
 assert.ok(Math.abs(getFailure(e2,'engineDeterioration').hazard-eSnap.hazard)<1e-5)
 assert.ok(Math.abs(getFailure(e2,'engineDeterioration').scheduleRoll-eSnap.scheduleRoll)<1e-5)
 assert.ok(Math.abs(getFailure(v2,'fuelLeak').exposure-vSnap.exposure)<0.001)
 assert.equal(getFailure(e2,'fuelLeak').exposure,0,'Volvo exposure must not leak into Eicher')

 // Backward compatibility with old Phase 4 (v3) saves lacking exposure/hazard/scheduleRoll
 const legacyV3={
  version:3,
  truck:'eicher',
  condition:{
   fuel:180,
   failures:{
    coolantLeak:{enabled:true,probability:45,active:false,severity:0},
    turboFailure:{enabled:false,probability:80,active:false,severity:0}
   }
  }
 }
 store.setItem(storageKeyFor(false),JSON.stringify(legacyV3))
 const compat=model(false)
 assert.equal(loadVehicleCondition(compat,store).restored,true,'Old Phase 4 v3 save must still load cleanly')
 assert.equal(compat.fuel,180)
 assert.equal(getFailure(compat,'coolantLeak').probability,45)
 assert.equal(getFailure(compat,'coolantLeak').exposure,0)
 assert.equal(getFailure(compat,'turboFailure').enabled,false)
 assert.equal(getFailure(compat,'turboFailure').probability,80)
 console.log('11. Persistence v4, anti-refresh protection, v3 compatibility & zero per-frame writes passed')
}

// 12. Probability UI clearly explains the 1-hour eligible exposure time basis & preserves workshop service
{
 class MockEl{
  constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attributes={};this.listeners={};this.className='';this._text='';this.hidden=false;this.disabled=false;this.title='';this.classList={toggle(){},contains:()=>false}}
  get textContent(){return this._text}
  set textContent(v){this._text=String(v??'');if(this._text==='')this.children=[]}
  appendChild(c){this.children.push(c);return c}
  setAttribute(k,v){this.attributes[k]=v}
  addEventListener(e,f){(this.listeners[e]||=[]).push(f)}
  findAll(p,o=[]){for(const c of this.children){if(p(c))o.push(c);c.findAll(p,o)}return o}
 }
 const doc={createElement:tag=>new MockEl(tag,doc)}
 const root=new MockEl('div',doc)
 const trucks=[model(false),model(true)]
 const ui=mountFailureSettings({root,trucks,getActiveIndex:()=>0})
 ui.open(0)
 const note=root.findAll(n=>n.className==='failNote')[0]
 assert.ok(note&&/1 hour/i.test(note.textContent)&&/eligible/i.test(note.textContent),'Probability UI note must clearly explain the 1-hour eligible exposure time basis')

 // Workshop service repairs active automatic faults and resets scheduling while preserving configured probabilities
 const t=makeRunningTruck(false,12121)
 setFailureProbability(t,'coolantLeak',100)
 for(let sec=0;sec<HOUR;sec++){if(updateFailureScheduling(t,1.0,{speed:12}).length)break}
 assert.equal(isFailureActive(t,'coolantLeak'),true)
 serviceTruck(t)
 assert.equal(isFailureActive(t,'coolantLeak'),false)
 assert.equal(getFailure(t,'coolantLeak').probability,100,'Workshop service must preserve probability settings')
 assert.equal(getFailure(t,'coolantLeak').exposure,0,'Workshop service must reset scheduling exposure')
 console.log('12. Probability UI time-basis explanation & workshop service preservation passed')
}


// 13. Mid-exposure probability changes & probability-severity independence (100% prob != 100% severity)
{
 // Mid-exposure probability change preserves accumulated hazard & exposure
 const t=makeRunningTruck(false,13131)
 setFailureProbability(t,'engineDeterioration',25)
 updateFailureScheduling(t,600,{speed:12})
 const expMid=getFailure(t,'engineDeterioration').exposure
 const hazMid=getFailure(t,'engineDeterioration').hazard
 const rollMid=getFailure(t,'engineDeterioration').scheduleRoll
 assert.equal(expMid,600)
 assert.ok(hazMid>0&&rollMid>0&&rollMid<1)
 setFailureProbability(t,'engineDeterioration',75)
 updateFailureScheduling(t,600,{speed:12})
 const fAfter=getFailure(t,'engineDeterioration')
 if(!fAfter.active){
  assert.equal(fAfter.exposure,1200,'Changing probability mid-exposure must preserve accumulated exposure')
  assert.equal(fAfter.scheduleRoll,rollMid,'Changing probability mid-exposure must preserve random roll')
  const expectedHaz=hazMid+computeFailureHazardRate(75)*600
  assert.ok(Math.abs(fAfter.hazard-expectedHaz)<1e-6,'Hazard must integrate continuously across probability changes')
 }

 // 100% probability must NOT automatically force 100% severity on severity-supporting failures
 const sevs=[]
 for(let n=0;n<25;n++){
  const u=makeRunningTruck(false,77000+n*1013)
  setFailureProbability(u,'alternatorFailure',100)
  let ev=null
  for(let sec=0;sec<HOUR;sec++){
   const res=updateFailureScheduling(u,1.0,{speed:12})
   if(res.length){ev=res[0];break}
  }
  assert.ok(ev,'100% probability must activate within 1 hour')
  assert.ok(ev.severity>0&&ev.severity<1.0,`100% probability must not force 100% severity (got ${ev.severity})`)
  sevs.push(ev.severity)
 }
 assert.ok(new Set(sevs).size>1,'Automatic failure severity must vary independently of probability')
 console.log('13. Mid-exposure probability changes & probability-severity independence passed')
}

// 14. Exposure acceleration multipliers (1x, 10x, 60x, 360x), <= 10s activation at 360x & physics isolation
{
 assert.deepEqual([...FAILURE_ACCEL_SCALES],[1,10,60,360])
 for(const v of [false,true]){
  // Disabled by default (1x)
  const fresh=makeRunningTruck(v,14001)
  assert.equal(getFailureAccelScale(fresh),1)
  assert.equal(isAcceleratedTestingActive(fresh),false)
  assert.equal(setFailureAccelScale(fresh,999),false,'Invalid multiplier must be rejected')

  // Verify 10x, 60x, 360x scale ONLY exposure/hazard, NOT physics (speed, fuel, battery, temp, suspension)
  const base=makeRunningTruck(v,14141),fast=makeRunningTruck(v,14141)
  base.headlights=true;fast.headlights=true
  setFailureProbability(base,'turboFailure',50)
  setFailureProbability(fast,'turboFailure',50)
  assert.equal(setFailureAccelScale(fast,60),true)
  assert.equal(isAcceleratedTestingActive(fast),true)

  for(let i=0;i<120;i++){ // 1.0 real second at 120 Hz
   advance(base,{gas:0.45,brake:0,steer:0},1/120)
   advance(fast,{gas:0.45,brake:0,steer:0},1/120)
  }
  assert.ok(Math.abs(fast.speed-base.speed)<1e-9,'Acceleration must NOT alter vehicle speed')
  assert.ok(Math.abs(fast.fuel-base.fuel)<1e-9,'Acceleration must NOT alter fuel consumption')
  assert.ok(Math.abs(fast.batCharge-base.batCharge)<1e-9,'Acceleration must NOT alter battery discharge')
  assert.ok(Math.abs(fast.temp-base.temp)<1e-9,'Acceleration must NOT alter engine temperature')
  assert.ok(Math.abs(fast.staticFrontSag-base.staticFrontSag)<1e-9,'Acceleration must NOT alter suspension')
  if(!isFailureActive(fast,'turboFailure')&&!isFailureActive(base,'turboFailure')){
   assert.ok(Math.abs(getFailure(fast,'turboFailure').exposure-getFailure(base,'turboFailure').exposure*60)<0.05,'60x acceleration must scale exposure by exactly 60x')
  }

  // At 100% probability and 360x acceleration, EVERY eligible failure must activate within 10 real seconds
  for(const id of getSupportedFailureIds(v)){
   const u=makeRunningTruck(v,14500+id.length*97)
   setFailureProbability(u,id,100)
   assert.equal(setFailureAccelScale(u,360),true)
   let realSec=0,activated=false
   for(let i=1;i<=1200;i++){ // 10.0 real seconds at 120 Hz
    const evs=updateFailureScheduling(u,1/120,{speed:12})
    if(evs.some(e=>e.id===id)){realSec=i/120;activated=true;break}
   }
   assert.equal(activated,true,`${v?'Volvo':'Eicher'} ${id} at 100% & 360x MUST activate within 10 seconds`)
   assert.ok(realSec<=10.0+1e-6,`Activated in ${realSec.toFixed(2)}s (> 10s limit)`)
  }
 }
 console.log('14. Exposure acceleration (1x/10x/60x/360x), <= 10s activation & physics isolation passed (Eicher + Volvo)')
}

// 15. Simultaneous automatic failures, notification delivery, severity formatting & duplicate prevention
{
 class MockEl{
  constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attributes={};this.listeners={};this.className='';this._text='';this.hidden=false;this.disabled=false;this.title='';this.classList={toggle(){},contains:()=>false}}
  get textContent(){return this._text}
  set textContent(v){this._text=String(v??'');if(this._text==='')this.children=[]}
  appendChild(c){this.children.push(c);return c}
  setAttribute(k,v){this.attributes[k]=v}
  addEventListener(e,f){(this.listeners[e]||=[]).push(f)}
  findAll(p,o=[]){for(const c of this.children){if(p(c))o.push(c);c.findAll(p,o)}return o}
 }
 const doc={createElement:tag=>new MockEl(tag,doc)}
 const alertRoot=new MockEl('div',doc)
 const notifier=createFailureNotifier({root:alertRoot,durationMs:0,maxVisible:4})

 const t=makeRunningTruck(false,15151)
 setFailureAccelScale(t,360)
 setFailureProbability(t,'coolantLeak',100)
 setFailureProbability(t,'turboFailure',100)
 setFailureProbability(t,'primaryBrakeLeak',100)

 const fired=[]
 for(let i=0;i<1200;i++){
  const evs=updateFailureScheduling(t,1/120,{speed:12})
  for(const ev of evs){
   const n=notifier.push(t,ev)
   if(n)fired.push(n)
  }
 }
 assert.equal(fired.length,3,'All 3 simultaneous 100% failures must fire distinct notifications')
 for(const item of fired){
  assert.ok(item.text.includes('Mechanical failure:')&&item.text.includes('% severity'),`Notification must include component and severity: ${item.text}`)
 }
 // Re-pushing an already-active failure must be suppressed (zero duplicate per-frame alerts)
 assert.equal(notifier.push(t,{id:'coolantLeak',label:'Coolant leakage',severity:0.6,supportsSeverity:true}),null,'Duplicate notification for active failure must be prevented')
 assert.equal(alertRoot.children.length,3)

 // After individual repair, a fresh activation of the same failure notifies again cleanly
 repairFailure(t,'coolantLeak')
 notifier.syncRepaired(t)
 const re=notifier.push(t,{id:'coolantLeak',label:'Coolant leakage',severity:0.55,supportsSeverity:true})
 assert.ok(re&&re.text.includes('55% severity'),'Repaired failure must be able to notify again on future activation')
 console.log('15. Simultaneous automatic failures, notification formatting & duplicate prevention passed')
}

// 16. Developer Accelerated Failure Panel UI sync (ACTIVE/INACTIVE, ELIGIBLE/INELIGIBLE, exposure/hazard/threshold/severity) & save isolation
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
 const store=makeMemoryStorage()
 const trucks=[makeRunningTruck(false,16161),makeRunningTruck(true,16262)]
 trucks[0].fuel=240
 setFailureProbability(trucks[0],'fuelLeak',15)
 assert.equal(saveVehicleCondition(trucks[0],store),true)
 const savedBefore=store.getItem(storageKeyFor(false))
 const writesBefore=store.writes

 const panel=mountAcceleratedFailureTester({root:panelRoot,trucks,getActiveIndex:()=>0})
 panel.setOpen(true)
 assert.equal(panel.getBuildCount(),1)
 assert.equal(panelRoot.findAll(n=>n.className==='accelRow').length,19,'Dev panel must list all 19 Eicher failures')

 // Click 360x acceleration & set turboFailure to 100%
 panelRoot.find(n=>n.dataset.accelScale==='360').onclick()
 assert.equal(getFailureAccelScale(trucks[0]),360)
 assert.equal(saveVehicleCondition(trucks[0],store),false,'Accelerated testing must block ordinary saves')
 assert.equal(store.writes,writesBefore,'Zero localStorage writes allowed during accelerated testing')

 const turboRow=panelRoot.find(n=>n.dataset.accelFailure==='turboFailure')
 turboRow.find(n=>n.dataset.setProb==='100').onclick()
 assert.equal(turboRow.find(n=>n.className==='accelElig').textContent,'ELIGIBLE')
 assert.equal(turboRow.find(n=>n.className==='accelState').textContent,'INACTIVE')

 for(let i=0;i<1200;i++){
  updateFailureScheduling(trucks[0],1/120,{speed:12})
  if(isFailureActive(trucks[0],'turboFailure'))break
 }
 panel.sync()
 assert.equal(panel.getBuildCount(),1,'Live sync must update in place without rebuilding DOM')
 assert.equal(turboRow.find(n=>n.className==='accelState').textContent,'ACTIVE','Panel status must visibly update to ACTIVE')
 assert.ok(turboRow.findAll(n=>n.className==='accelMet').some(m=>m.textContent.includes('Sev:')&&!m.textContent.includes('—')),'Active failure row must show severity')

 // Exit & Restore restores pre-accelerated baseline and leaves ordinary save untouched
 panelRoot.find(n=>n.dataset.accelAction==='exit').onclick()
 assert.equal(getFailureAccelScale(trucks[0]),1)
 assert.equal(isAcceleratedTestingActive(trucks[0]),false)
 assert.equal(isFailureActive(trucks[0],'turboFailure'),false)
 assert.equal(getFailure(trucks[0],'fuelLeak').probability,15)
 assert.equal(trucks[0].fuel,240)
 assert.equal(store.getItem(storageKeyFor(false)),savedBefore,'Ordinary save must remain untouched after accelerated testing')
 console.log('16. Developer accelerated panel UI sync & save isolation passed')
}

// 17. Separated alternator & battery telemetry (80A Eicher / 110A Volvo, 40A/55A at 50% severity, never negative altAmps, negative battery current & true charging indicator)
{
 for(const [v,rated,halfRated] of [[false,80,40],[true,110,55]]){
  // 17a. Healthy rated availability at sufficient RPM (>= 1550 RPM)
  const t=model(v)
  t.ignition='running';t.rpm=1650;t.batCharge=50;t.headlights=true;t.brake=1.0
  updateElectrical(t,1/120)
  assert.ok(Math.abs(t.altMaxAvail-rated)<0.5,`${v?'Volvo':'Eicher'} healthy altMaxAvail must be ${rated} A (got ${t.altMaxAvail.toFixed(1)})`)
  assert.ok(t.altAmps>=0,'Alternator generated output must never be negative')
  assert.ok(t.loadAmps>18,'Headlights + ignition + brake lamps must create electrical demand')
  assert.ok(t.netAmps>0&&t.batCharging===true,'Healthy alternator at 50% SoC must charge battery')
  assert.equal(t.altCondition,'OK')

  // 17b. 50% alternator failure severity -> exact 40 A (Eicher) / 55 A (Volvo) available capacity at sufficient RPM
  assert.equal(activateFailure(t,'alternatorFailure',{severity:0.5}),true)
  updateElectrical(t,1/120)
  assert.ok(Math.abs(t.altMaxAvail-halfRated)<0.5,`${v?'Volvo':'Eicher'} at 50% severity must reduce available capacity to ${halfRated} A (got ${t.altMaxAvail.toFixed(1)})`)
  assert.ok(Math.abs(t.altRatedCap-halfRated)<0.5)
  assert.equal(t.altCondition,'DEGRADED')
  assert.equal(t.altSeverity,0.5)

  // 17c. Electrical overload under partial failure at low RPM + braking -> altAmps stays >= 0, battery current becomes NEGATIVE, batCharging becomes FALSE!
  const ov=model(v)
  ov.ignition='running';ov.rpm=600;ov.batCharge=95;ov.headlights=true;ov.fanSpeed=3;ov.wiperMode=3;ov.signal=2;ov.brake=1.0
  assert.equal(activateFailure(ov,'alternatorFailure',{severity:0.75}),true)
  updateElectrical(ov,1/120)
  assert.ok(ov.altAmps>=0,'Alternator output must NEVER be negative during braking/overload')
  assert.ok(ov.loadAmps>ov.altMaxAvail,'Consumers must exceed degraded low-RPM alternator capacity')
  assert.ok(ov.netAmps<0,'Battery current must be negative when demand exceeds alternator output')
  assert.equal(ov.batCharging,false,'Charging indicator must be FALSE when battery is actually discharging')
  assert.equal(ov.batDischarging,true)

  // Braking while engine off -> altAmps MUST be 0 (never negative!), netAmps negative
  ov.ignition='off';ov.rpm=0;ov.brake=1.0
  updateElectrical(ov,1/120)
  assert.equal(ov.altAmps,0,'Engine-off braking must show 0 A alternator output, never negative')
  assert.ok(ov.netAmps<0,'Engine-off loads must appear as negative battery current')
  assert.equal(ov.batCharging,false)

  // 17d. Complete alternator failure (100%): 0 A output, running engine stays on, battery discharges, busPower dims, restart blocked when depleted
  const full=model(v)
  full.ignition='running';full.rpm=1600;full.batCharge=30;full.headlights=true
  assert.equal(activateFailure(full,'alternatorFailure',{severity:1.0}),true)
  updateElectrical(full,1/120)
  assert.equal(full.altAmps,0,'Complete alternator failure must generate 0 A')
  assert.equal(full.altMaxAvail,0)
  assert.equal(full.altCondition,'FAILED')
  assert.equal(full.ignition,'running','Complete alternator failure must NOT stop running engine')
  assert.equal(full.batCharging,false)
  assert.ok(full.netAmps<0,'Battery must supply all consumers during complete alternator failure')
  const soc0=full.batCharge,bus0=full.busPower
  for(let i=0;i<3600;i++)updateElectrical(full,1/10) // 360 s with loads on
  assert.ok(full.batCharge<soc0,'Battery SoC must discharge under complete alternator failure')
  assert.ok(full.busPower<bus0,'Lighting busPower must decline as battery voltage falls')
  // Deplete pack to critical level -> restart blocked
  full.ignition='off';full.rpm=0;full.batCharge=5
  updateElectrical(full,1/120)
  assert.equal(canCrankStarter(full).ok,false,'Depleted battery must block engine restart')

  // Verify computeDiagnosticTelemetry & formatFailureTelemetry separate all electrical metrics cleanly
  const tel=computeDiagnosticTelemetry(t)
  assert.ok(tel.alternatorOutputAmps>=0&&tel.alternatorAvailAmps>0&&tel.electricalDemandAmps>0)
  const fmt=formatFailureTelemetry(t,'alternatorFailure')
  assert.ok(fmt.includes('Demand')&&fmt.includes('Bat'),'Alternator diagnostic readout must separate output, capacity, demand & battery current')
 }
 console.log('17. Separated alternator & battery telemetry (80A/110A, 40A/55A @ 50%, never-negative alt, true charging indicator) passed (Eicher + Volvo)')
}

// 18. Full Service resets near-threshold exposure so failures do NOT immediately reactivate
{
 for(const v of [false,true]){
  const t=makeRunningTruck(v,18181)
  setFailureProbability(t,'coolantLeak',100)
  // Push exposure just below threshold
  updateFailureScheduling(t,50,{speed:12})
  const f=getFailure(t,'coolantLeak')
  if(!f.active&&f.scheduleRoll!=null){
   f.exposure=Math.max(0,f.scheduleRoll*HOUR-0.5)
  }
  serviceTruck(t)
  assert.equal(isFailureActive(t,'coolantLeak'),false)
  assert.equal(getFailure(t,'coolantLeak').exposure,0,'Full Service must reset failure exposure to 0')
  assert.equal(getFailure(t,'coolantLeak').hazard,0,'Full Service must reset failure hazard to 0')
  assert.equal(getFailure(t,'coolantLeak').scheduleRoll,null,'Full Service must clear old random threshold roll')
  assert.equal(getFailure(t,'coolantLeak').probability,100,'Full Service must preserve configured probability')
 }
 console.log('18. Full Service threshold & exposure reset (no immediate reactivation) passed (Eicher + Volvo)')
}


// 19. All-failures recheck: one-sided springFailure flat-road lean, repairTyres schedule reset & ordinary reset during accelerated testing
{
 for(const v of [false,true]){
  // 19a. One-sided springFailure produces visible uneven roll lean on flat roads (left vs right opposite signs)
  const leftSpr=model(v),rightSpr=model(v)
  activateFailure(leftSpr,'springFailure',{axle:0,side:-1,severity:0.9})
  activateFailure(rightSpr,'springFailure',{axle:0,side:1,severity:0.9})
  for(let i=0;i<120;i++){
   advance(leftSpr,{gas:0,brake:0,steer:0},1/120)
   advance(rightSpr,{gas:0,brake:0,steer:0},1/120)
  }
  assert.ok(leftSpr.tyreRoll>0.002&&leftSpr.roll>0.001,`${v?'Volvo':'Eicher'} left springFailure must lean chassis left on flat road`)
  assert.ok(rightSpr.tyreRoll<-0.002&&rightSpr.roll<-0.001,`${v?'Volvo':'Eicher'} right springFailure must lean chassis right on flat road`)

  // 19b. repairTyres() resets tyrePuncture Phase 5A scheduling state cleanly
  const tp=makeRunningTruck(v,19191)
  setFailureProbability(tp,'tyrePuncture',50)
  updateFailureScheduling(tp,400,{speed:12})
  assert.ok(getFailure(tp,'tyrePuncture').exposure>0||isFailureActive(tp,'tyrePuncture'))
  repairTyres(tp)
  assert.equal(isFailureActive(tp,'tyrePuncture'),false)
  assert.equal(getFailure(tp,'tyrePuncture').exposure,0,'repairTyres must reset tyrePuncture exposure')
  assert.equal(getFailure(tp,'tyrePuncture').hazard,0,'repairTyres must reset tyrePuncture hazard')
  assert.equal(getFailure(tp,'tyrePuncture').scheduleRoll,null,'repairTyres must clear tyrePuncture roll')

  // 19c. Ordinary vehicle reset (R) during accelerated testing restores pre-accelerated baseline & resets 1x
  const ac=makeRunningTruck(v,19292)
  ac.fuel=195
  setFailureAccelScale(ac,360)
  setFailureProbability(ac,'fuelLeak',100)
  for(let i=0;i<1200;i++){
   advance(ac,{gas:0.3,brake:0,steer:0},1/120)
   if(isFailureActive(ac,'fuelLeak'))break
  }
  assert.equal(isFailureActive(ac,'fuelLeak'),true)
  resetVehicle(ac,'ordinary')
  assert.equal(getFailureAccelScale(ac),1,'Ordinary reset during accelerated testing must return to 1x')
  assert.equal(isAcceleratedTestingActive(ac),false)
  assert.equal(isFailureActive(ac,'fuelLeak'),false,'Ordinary reset must discard accelerated-test fault')
  assert.equal(ac.fuel,195,'Ordinary reset must restore pre-accelerated fuel level')
 }
 console.log('19. All-failures recheck (flat-road spring lean, repairTyres schedule reset & accel reset isolation) passed (Eicher + Volvo)')
}

console.log('All 19 Phase 5 Checkpoint A automatic failure, acceleration, notification & alternator telemetry tests passed!')
