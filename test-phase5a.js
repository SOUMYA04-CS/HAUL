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

const {model,advance}=await import('./dist/physics.js')
const {serviceTruck}=await import('./dist/telemetry.js')
const {
 FAILURE_DEFS,FAILURE_EXPOSURE_WINDOW_SEC,getSupportedFailureIds,getFailure,
 isFailureActive,getFailureTargets,getActiveFailures,
 setFailureEnabled,setFailureProbability,repairFailure,
 activateDiagnosticFailure,exitDiagnosticMode,isDiagnosticActive,
 setFailureScheduleSeed,computeFailureHazardRate,isFailureEligible,updateFailureScheduling
}=await import('./dist/failures.js')
const {
 CONDITION_SAVE_VERSION,storageKeyFor,saveVehicleCondition,loadVehicleCondition,createConditionSaver
}=await import('./dist/storage.js')
const {mountFailureSettings}=await import('./dist/failure-settings.js')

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

// 4. Intermediate probability statistical calibration over 1 hour (10%, 25%, 50%, 75%)
{
 assert.equal(computeFailureHazardRate(0),0)
 assert.ok(Math.abs(1-Math.exp(-computeFailureHazardRate(50)*HOUR)-0.50)<1e-12)
 assert.ok(Math.abs(1-Math.exp(-computeFailureHazardRate(25)*HOUR)-0.25)<1e-12)

 const trials=1200
 for(const pct of [10,25,50,75]){
  let hits=0
  for(let n=0;n<trials;n++){
   const t=makeRunningTruck(false,40000+pct*10000+n*2654435)
   setFailureProbability(t,'turboFailure',pct)
   const evs=updateFailureScheduling(t,HOUR,{speed:12})
   if(evs.some(e=>e.id==='turboFailure'))hits++
  }
  const rate=(hits/trials)*100
  assert.ok(Math.abs(rate-pct)<5.0,`Empirical 1-hour activation at ${pct}% was ${rate.toFixed(1)}% (expected ~${pct}%)`)
 }
 console.log('4. Intermediate probability statistical calibration (10%, 25%, 50%, 75%) passed')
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
  constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attributes={};this.listeners={};this.className='';this.textContent='';this.hidden=false;this.disabled=false;this.title='';this.classList={toggle(){},contains:()=>false}}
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

console.log('All 12 Phase 5 Checkpoint A automatic failure probability & scheduling tests passed!')
