import assert from 'node:assert/strict'

// Headless DOM/canvas stub initialized before dynamically importing browser-dependent ES modules.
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

const {T,mat,group,bake}=await import('./dist/parts.js')
const {lamps,syncLights}=await import('./dist/lights.js')
const {chassis}=await import('./dist/chassis.js')
const {model,advance,resetVehicle}=await import('./dist/physics.js')
const {place}=await import('./dist/drive.js')
const {linkRide}=await import('./dist/course.js')
const {refillCoolant,replaceEngineOil,serviceTruck}=await import('./dist/telemetry.js')
const {FAILURE_IDS,getSupportedFailureIds,activateFailure,activateDiagnosticFailure,repairFailure,isFailureActive,exitDiagnosticMode}=await import('./dist/failures.js')
const {saveVehicleCondition,loadVehicleCondition}=await import('./dist/storage.js')
const {
 RESERVOIR_HALF_X,RESERVOIR_HALF_Y,RESERVOIR_HALF_Z,
 getLeakOrigins,computeReservoirLevel,solveLiquidPlaneY0,measureLiquidVolumeFrac,
 buildFluidVisuals,updateFluidVisuals,updateFluidSimulation,snapCoolantReservoir,cleanFluidContamination
}=await import('./dist/fluids.js')

const DT=1/120
const idle={gas:0,brake:0,steer:0}

function buildTruck(v){
 const scene=new T.Scene()
 const t=model(v)
 t.fmx=null
 lamps(t)
 syncLights(t,0)
 t.paint=mat(v?0xffb718:0xe52628,.265,.245)
 t.light=mat(0xc21b23,.25,.28,{emissive:0xff0e00,emissiveIntensity:0})
 t.root=group(scene)
 t.origin=group(t.root,0,0,-t.rear)
 t.frame=group(t.origin,0,1.1,t.L*.512)
 const body=group(t.frame,0,-1.1,-t.L*.512)
 t.base=group(body)
 chassis(t,t.base)
 bake(t.base)
 t.cab=group(body,0,1.38,1.24)
 buildFluidVisuals(t,body,scene)
 place(t)
 return {t,scene,body}
}

function stepAll(t,input,seconds,dt=DT){
 const n=Math.round(seconds/dt)
 for(let i=0;i<n;i++){
  advance(t,input,dt)
  place(t)
  updateFluidVisuals(t,dt,'town')
 }
}

function makeMemoryStorage(){
 const map=new Map()
 return {
  getItem(k){return map.has(k)?map.get(k):null},
  setItem(k,v){map.set(k,String(v))},
  removeItem(k){map.delete(k)}
 }
}

// 1. Independent coolant and oil leak activation (both trucks, failure registry count preserved)
{
 assert.equal(FAILURE_IDS.length,19,'Failure registry count must remain 19')
 assert.equal(getSupportedFailureIds(false).length,19)
 assert.equal(getSupportedFailureIds(true).length,18)
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  assert.equal(activateFailure(t,'coolantLeak',{force:true}),true)
  assert.equal(isFailureActive(t,'coolantLeak'),true)
  assert.equal(isFailureActive(t,'oilLeak'),false,'Activating coolantLeak must not activate oilLeak')
  stepAll(t,idle,1.0)
  assert.ok(t.fluidState.coolantEmitted>0,'Active coolantLeak must emit coolant droplets')
  assert.equal(t.fluidState.oilEmitted,0,'Inactive oilLeak must emit zero oil droplets')
  assert.equal(repairFailure(t,'coolantLeak'),true)
  assert.equal(activateFailure(t,'oilLeak',{force:true}),true)
  stepAll(t,idle,1.0)
  assert.ok(t.fluidState.oilEmitted>0,'Active oilLeak must emit oil droplets')
 }
 console.log('1. Independent coolant & oil leak activation passed (Eicher + Volvo)')
}

// 2. Correct fluid leakage origins for both trucks & chassis-movement tracking
{
 for(const v of [false,true]){
  const {t,body}=buildTruck(v)
  const o=getLeakOrigins(v)
  assert.ok(o.coolant[0]<-0.9&&o.coolant[1]>1.4&&o.coolant[2]>2.3,'Coolant origin must align with left coolant reservoir outlet')
  assert.ok(Math.abs(o.oil[0])<0.25&&o.oil[1]>0.35&&o.oil[1]<0.55&&o.oil[2]>1.4&&o.oil[2]<1.8,'Oil origin must align with engine oil sump')
  assert.ok(t.coolantLiquidMesh,'Dynamic coolant liquid mesh must be attached')
  assert.equal(t.coolantLiquidMesh.parent,body,'Coolant liquid must follow unbaked chassis body')
  assert.ok(Math.abs(t.coolantLiquidMesh.position.x-o.reservoir[0])<1e-6)
  assert.ok(Math.abs(t.coolantLiquidMesh.position.y-o.reservoir[1])<1e-6)
  assert.ok(Math.abs(t.coolantLiquidMesh.position.z-o.reservoir[2])<1e-6)
 }
 console.log('2. Component-accurate leakage origins & chassis hierarchy passed (Eicher + Volvo)')
}

// 3. Stationary gravitational dripping & ground puddle formation
{
 const {t}=buildTruck(false)
 t.speed=0;t.ignition='running'
 activateFailure(t,'coolantLeak',{severity:0.75})
 activateFailure(t,'oilLeak',{severity:0.75})
 stepAll(t,idle,2.0)
 assert.equal(t.fluidState.sprayDistanceM,0,'Stationary truck must produce zero rearward spray distance')
 assert.ok(t.fluidState.puddle.coolant>0.05&&t.fluidState.puddle.coolantRadius>0.08,'Stationary coolant leak must form a ground puddle')
 assert.ok(t.fluidState.puddle.oil>0.05&&t.fluidState.puddle.oilRadius>0.07,'Stationary oil leak must form a ground puddle')
 assert.ok(t._fluidVisuals.coolantPuddle.visible&&t._fluidVisuals.oilPuddle.visible)
 // Verify airborne droplets descend downwards under gravity
 const activeDrops=t._fluidVisuals.pool.filter(p=>p.active)
 assert.ok(activeDrops.length>0)
 for(const d of activeDrops)assert.ok(d.vy<0,'Stationary droplets must fall downward under gravity')
 console.log('3. Stationary gravitational dripping & puddle formation passed')
}

// 4. Speed-dependent rearward spray
{
 const {t:slow}=buildTruck(false),{t:fast}=buildTruck(false)
 for(const u of [slow,fast]){
  u.ignition='running';u.gear=6;u.rpm=1400
  activateFailure(u,'coolantLeak',{severity:0.8})
 }
 slow.speed=5;fast.speed=20
 stepAll(slow,{gas:0.2,brake:0,steer:0},1.5)
 stepAll(fast,{gas:0.6,brake:0,steer:0},1.5)
 assert.ok(fast.fluidState.sprayDistanceM>slow.fluidState.sprayDistanceM*1.8,'Higher vehicle speed must extend rearward spray distance')
 assert.equal(fast.fluidState.sprayDirZ,1,'Forward travel must direct airflow rearward (+Z)')
 assert.ok(fast.fluidState.zones.mudguardRear.coolant>slow.fluidState.zones.mudguardRear.coolant,'High-speed airflow must carry fluid onto rear mudguard')
 console.log('4. Speed-dependent rearward spray passed')
}

// 5. Reversing and directional changes
{
 const {t}=buildTruck(false)
 t.ignition='running';t.dir=-1;t.gear=1;t.speed=-8
 activateFailure(t,'oilLeak',{severity:0.8})
 stepAll(t,{gas:0.2,brake:0,steer:0},0.8)
 assert.equal(t.fluidState.sprayDirZ,-1,'Reversing must reverse airflow direction toward front (-Z)')
 // Verify forward driving restores rearward airflow direction
 t.dir=1;t.gear=5;t.speed=12;t.ay=3.5
 stepAll(t,{gas:0.3,brake:0,steer:0.3},0.6)
 assert.equal(t.fluidState.sprayDirZ,1,'Forward driving must restore rearward airflow (+Z)')
 console.log('5. Reversing and directional airflow changes passed')
}

// 6. Localized surface contamination accumulation & differentiated coolant drying vs persistent oil
{
 const {t}=buildTruck(false)
 activateFailure(t,'coolantLeak',{severity:0.8})
 stepAll(t,idle,4.0)
 assert.ok(t.fluidState.zones.reservoirHousing.coolant>0.15,'Reservoir housing must become wet under coolant leak')
 assert.equal(t.fluidState.zones.oilSump.coolant,0,'Unrelated oil sump must NOT be stained by stationary coolant leak')
 assert.equal(t.fluidState.zones.mudguardRear.coolant,0,'Rear mudguard must NOT be stained uniformly while stationary')
 const coolWetPeak=t.fluidState.zones.reservoirHousing.coolant

 // Repair coolant leak and trigger oil leak -> coolant dries gradually while oil remains persistent
 repairFailure(t,'coolantLeak')
 activateFailure(t,'oilLeak',{severity:0.8})
 stepAll(t,idle,4.0)
 const oilStainPeak=t.fluidState.zones.oilSump.oil
 assert.ok(oilStainPeak>0.15,'Oil sump must accumulate dark oil stain')
 repairFailure(t,'oilLeak')
 stepAll(t,idle,6.0)
 assert.ok(t.fluidState.zones.reservoirHousing.coolant<coolWetPeak,'Coolant wet patch must dry over time after repair')
 assert.equal(t.fluidState.zones.oilSump.oil,oilStainPeak,'Oil stain must persist until service or cleaning')
 console.log('6. Localized surface contamination & coolant-vs-oil persistence passed')
}

// 7. Simultaneous coolant and oil leakage
{
 const {t}=buildTruck(true) // Volvo
 activateFailure(t,'coolantLeak',{severity:0.75})
 activateFailure(t,'oilLeak',{severity:0.75})
 t.speed=14;t.gear=6;t.rpm=1450
 stepAll(t,{gas:0.4,brake:0,steer:0},2.5)
 assert.ok(t.fluidState.coolantEmitted>0&&t.fluidState.oilEmitted>0,'Both fluid pools must emit simultaneously')
 assert.ok(t.fluidState.zones.reservoirHousing.coolant>0.05&&t.fluidState.zones.oilSump.oil>0.05)
 console.log('7. Simultaneous coolant and oil leakage passed (Volvo)')
}

// 8 & 9. Visible coolant level following simulated quantity (distinct from total capacity) & refill rise
{
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  const fullLv=computeReservoirLevel(t)
  assert.ok(fullLv.reservoirCapacityL<fullLv.systemCapacityL*0.25,'Expansion reservoir capacity must be distinct from total cooling-system volume')
  assert.ok(fullLv.reservoirLiters<fullLv.reservoirCapacityL,'Full cold level must sit near MAX below cap')
  const startFill=t.coolantReservoir.displayFill

  // Leak coolant down to ~70% -> visible reservoir drops smoothly
  t.coolant=t.coolantCap*0.70
  stepAll(t,idle,2.0)
  const midFill=t.coolantReservoir.displayFill
  assert.ok(midFill<startFill-0.15&&midFill>0.05,`Reservoir must drop partway at 70% total coolant (${midFill.toFixed(3)} vs ${startFill.toFixed(3)})`)

  // Deplete coolant -> reservoir becomes completely empty & liquid mesh hidden
  t.coolant=0
  stepAll(t,idle,2.0)
  assert.equal(t.coolantReservoir.displayFill,0,'Depleted coolant must empty the expansion reservoir')
  assert.equal(t.coolantLiquidMesh.visible,false,'Empty reservoir must hide coolant liquid mesh')

  // Refill coolant -> visible level increases smoothly back to MAX
  refillCoolant(t)
  stepAll(t,idle,0.15)
  const risingFill=t.coolantReservoir.displayFill
  assert.ok(risingFill>0.05&&risingFill<fullLv.targetFill,'Refill must raise visible reservoir level smoothly')
  stepAll(t,idle,2.0)
  assert.ok(Math.abs(t.coolantReservoir.displayFill-fullLv.targetFill)<0.01,'Refilled reservoir must reach MAX fill')
  assert.equal(t.coolantLiquidMesh.visible,true)
 }
 console.log('8 & 9. Visible coolant level vs total capacity & refill rise passed (Eicher + Volvo)')
}

// 10, 11 & 12. Fluid sloshing under acceleration, braking, and left/right cornering
{
 const {t}=buildTruck(false)
 const topVertY=(sideSign,endSign)=>{
  const arr=t.coolantLiquidMesh.geometry.attributes.position.array
  let best=-Infinity
  for(let k=0;k<arr.length;k+=3){
   const x=arr[k],y=arr[k+1],z=arr[k+2]
   if(sideSign!==0&&Math.sign(x)!==sideSign)continue
   if(endSign!==0&&Math.sign(z)!==endSign)continue
   if(y>best)best=y
  }
  return best
 }

 // 10. Acceleration (t.acc > 0) -> liquid moves toward REAR (+Z) -> slopeZ > 0
 snapCoolantReservoir(t)
 t.ignition='off';t.acc=4.0;t.ay=0;t.pitch=0;t.roll=0;t.grade=0
 for(let i=0;i<30;i++){updateFluidSimulation(t,DT);updateFluidVisuals(t,DT)}
 assert.ok(t.coolantReservoir.slopeZ>0.25,`Acceleration must tilt liquid rearward (+Z), got slopeZ=${t.coolantReservoir.slopeZ.toFixed(3)}`)
 assert.ok(topVertY(0,1)>topVertY(0,-1)+0.02,'Rear vertices must be higher than front vertices under acceleration')

 // 11. Braking (t.acc < 0) -> liquid moves toward FRONT (-Z) -> slopeZ < 0
 snapCoolantReservoir(t)
 t.acc=-5.5;t.ay=0
 for(let i=0;i<30;i++){updateFluidSimulation(t,DT);updateFluidVisuals(t,DT)}
 assert.ok(t.coolantReservoir.slopeZ<-0.30,`Braking must tilt liquid forward (-Z), got slopeZ=${t.coolantReservoir.slopeZ.toFixed(3)}`)
 assert.ok(topVertY(0,-1)>topVertY(0,1)+0.02,'Front vertices must be higher than rear vertices under braking')

 // 12a. Left turn (t.ay < 0) -> liquid moves toward RIGHT (+X) -> slopeX > 0
 snapCoolantReservoir(t)
 t.acc=0;t.ay=-4.2
 for(let i=0;i<35;i++){updateFluidSimulation(t,DT);updateFluidVisuals(t,DT)}
 assert.ok(t.coolantReservoir.slopeX>0.25,`Left turn must push liquid right (+X), got slopeX=${t.coolantReservoir.slopeX.toFixed(3)}`)
 assert.ok(topVertY(1,0)>topVertY(-1,0)+0.04,'Right side vertices must be higher than left under left turn')

 // 12b. Right turn (t.ay > 0) -> liquid moves toward LEFT (-X) -> slopeX < 0
 snapCoolantReservoir(t)
 t.acc=0;t.ay=4.2
 for(let i=0;i<35;i++){updateFluidSimulation(t,DT);updateFluidVisuals(t,DT)}
 assert.ok(t.coolantReservoir.slopeX<-0.25,`Right turn must push liquid left (-X), got slopeX=${t.coolantReservoir.slopeX.toFixed(3)}`)
 assert.ok(topVertY(-1,0)>topVertY(1,0)+0.04,'Left side vertices must be higher than right under right turn')
 console.log('10-12. Fluid sloshing under acceleration, braking & left/right cornering passed')
}

// 13 & 14. Response to chassis pitch, roll, uphill/downhill grade, rough roads & gradual stationary settling
{
 const {t}=buildTruck(false)
 t.ignition='off'
 // Uphill grade (+0.12) + nose-up pitch -> liquid pools toward rear (+Z)
 snapCoolantReservoir(t)
 t.grade=0.12;t.pitch=0.05;t.acc=0;t.ay=0;t.roll=0
 for(let i=0;i<120;i++)updateFluidSimulation(t,DT)
 assert.ok(t.coolantReservoir.slopeZ>0.12,'Uphill grade & nose-up pitch must shift coolant rearward')

 // Downhill grade (-0.12) -> liquid pools toward front (-Z)
 t.grade=-0.12;t.pitch=-0.04
 for(let i=0;i<180;i++)updateFluidSimulation(t,DT)
 assert.ok(t.coolantReservoir.slopeZ<-0.12,'Downhill grade must shift coolant forward')

 // Rough road excitation
 snapCoolantReservoir(t)
 t.grade=0;t.pitch=0;t.ignition='running';t.speed=10;t.gear=4
 linkRide(t,(x,z)=>0.09*Math.sin(z*1.7))
 let peakSlosh=0
 for(let i=0;i<180;i++){
  advance(t,{gas:0.2,brake:0,steer:0},DT)
  peakSlosh=Math.max(peakSlosh,Math.abs(t.coolantReservoir.slopeZ),Math.abs(t.coolantReservoir.slopeX))
 }
 assert.ok(peakSlosh>0.03,'Rough road bumps must excite damped coolant sloshing')

 // 14. Gradual stationary settling (brief oscillation then converges near 0)
 const s=model(false)
 s.ignition='off';s.grade=0;s.pitch=0;s.roll=0;s.acc=0;s.ay=0
 s.coolantReservoir.slopeX=0.6;s.coolantReservoir.slopeZ=-0.6
 let sawOvershoot=false
 for(let i=0;i<120;i++){
  updateFluidSimulation(s,DT)
  if(s.coolantReservoir.slopeX<-0.05)sawOvershoot=true
 }
 assert.equal(sawOvershoot,true,'Damped oscillator must exhibit brief inertia overshoot before settling')
 for(let i=0;i<480;i++)updateFluidSimulation(s,DT)
 assert.ok(Math.abs(s.coolantReservoir.slopeX)<0.01&&Math.abs(s.coolantReservoir.slopeZ)<0.01,'Liquid must gradually settle flat when stationary')
 console.log('13 & 14. Grade/pitch/roll/rough-road excitation & stationary settling passed')
}

// 15. Liquid volume preservation & strict reservoir wall containment
{
 const {t}=buildTruck(false)
 for(const fill of [0.12,0.35,0.557,0.82]){
  for(const [sx,sz] of [[0,0],[0.7,0],[0,-0.85],[0.95,0.95],[-1.0,1.0]]){
   const y0=solveLiquidPlaneY0(fill,sx,sz)
   const vol=measureLiquidVolumeFrac(y0,sx,sz)
   assert.ok(Math.abs(vol-fill)<0.005,`Volume must be preserved (target=${fill}, got=${vol.toFixed(4)} at sx=${sx}, sz=${sz})`)
   t.coolantReservoir.displayFill=fill
   t.coolantReservoir.slopeX=sx
   t.coolantReservoir.slopeZ=sz
   t.coolantReservoir.surfaceY0=y0
   updateFluidVisuals(t,0)
   assert.equal(t.coolantReservoir.outOfBounds,false,'Liquid mesh must never escape reservoir walls')
   const arr=t.coolantLiquidMesh.geometry.attributes.position.array
   for(let k=0;k<arr.length;k+=3){
    assert.ok(Math.abs(arr[k])<=RESERVOIR_HALF_X+1e-5,'Vertex X out of reservoir bounds')
    assert.ok(Math.abs(arr[k+1])<=RESERVOIR_HALF_Y+1e-5,'Vertex Y out of reservoir bounds')
    assert.ok(Math.abs(arr[k+2])<=RESERVOIR_HALF_Z+1e-5,'Vertex Z out of reservoir bounds')
   }
  }
 }
 console.log('15. Volume preservation & strict reservoir wall containment passed')
}

// 16. Empty-fluid emission cutoff
{
 const {t}=buildTruck(false)
 activateFailure(t,'coolantLeak',{severity:1.0})
 activateFailure(t,'oilLeak',{severity:1.0})
 t.coolant=0;t.oil=0
 stepAll(t,idle,2.0)
 assert.equal(t.coolantLeakRateLps,0,'Empty coolant tank must yield 0 leak rate')
 assert.equal(t.oilLeakRateLps,0,'Empty oil sump must yield 0 leak rate')
 assert.equal(t.fluidState.coolantEmitted,0,'Empty coolant tank must stop emitting new droplets')
 assert.equal(t.fluidState.oilEmitted,0,'Empty oil sump must stop emitting new droplets')
 console.log('16. Empty-fluid emission cutoff passed')
}

// 17 & 18. Component-specific repair isolation & refill without automatic leak repair
{
 const {t}=buildTruck(false)
 activateFailure(t,'coolantLeak',{severity:0.7})
 activateFailure(t,'oilLeak',{severity:0.7})
 stepAll(t,idle,3.0)
 const coolBeforeRefill=t.coolant,oilBeforeRefill=t.oil
 assert.ok(coolBeforeRefill<t.coolantCap&&oilBeforeRefill<t.oilCap)

 // 18. Refill coolant & replace oil must NOT repair active leaks
 refillCoolant(t)
 replaceEngineOil(t)
 assert.equal(t.coolant,t.coolantCap)
 assert.equal(t.oil,t.oilCap)
 assert.equal(isFailureActive(t,'coolantLeak'),true,'refillCoolant must NOT auto-repair active coolantLeak')
 assert.equal(isFailureActive(t,'oilLeak'),true,'replaceEngineOil must NOT auto-repair active oilLeak')

 // 17. Repair ONLY coolantLeak -> coolant emission stops, stains remain, oilLeak stays active
 const cEmit0=t.fluidState.coolantEmitted,oEmit0=t.fluidState.oilEmitted
 assert.equal(repairFailure(t,'coolantLeak'),true)
 stepAll(t,idle,1.5)
 assert.equal(t.fluidState.coolantEmitted,cEmit0,'Repaired coolantLeak must stop emitting droplets')
 assert.ok(t.fluidState.oilEmitted>oEmit0,'Unrelated oilLeak must continue emitting')
 assert.ok(t.fluidState.zones.oilSump.oil>0.1,'Repairing coolantLeak must preserve existing oil stains')
 console.log('17 & 18. Component-specific repair isolation & refill without auto-repair passed')
}

// 19. Full-service restoration (fluids refilled, leaks repaired, stains & puddles cleaned)
{
 const {t}=buildTruck(false)
 activateFailure(t,'coolantLeak',{severity:0.8})
 activateFailure(t,'oilLeak',{severity:0.8})
 stepAll(t,idle,3.0)
 assert.ok(t.fluidState.zones.oilSump.oil>0.1)
 serviceTruck(t)
 assert.equal(t.coolant,t.coolantCap)
 assert.equal(t.oil,t.oilCap)
 assert.equal(isFailureActive(t,'coolantLeak'),false)
 assert.equal(isFailureActive(t,'oilLeak'),false)
 assert.equal(t.fluidState.zones.oilSump.oil,0,'Full service must clean accumulated oil stains')
 assert.equal(t.fluidState.zones.reservoirHousing.coolant,0,'Full service must clean accumulated coolant wetness')
 assert.equal(t.fluidState.puddle.oil,0)
 assert.equal(t.fluidState.puddle.coolant,0)
 assert.ok(Math.abs(t.coolantReservoir.displayFill-t.coolantReservoir.maxFill)<0.02)
 console.log('19. Full-service restoration & stain cleaning passed')
}

// 20. Frame-rate independence at 30, 60 and 120 Hz
{
 const res=[]
 for(const hz of [30,60,120]){
  const dt=1/hz
  const t=model(false)
  t.ignition='off';t.acc=3.2;t.ay=-2.4
  activateFailure(t,'coolantLeak',{severity:0.7})
  activateFailure(t,'oilLeak',{severity:0.7})
  const steps=Math.round(1.0*hz)
  for(let i=0;i<steps;i++)advance(t,idle,dt)
  res.push({
   hz,
   coolant:t.coolant,
   oil:t.oil,
   sx:t.coolantReservoir.slopeX,
   sz:t.coolantReservoir.slopeZ,
   stain:t.fluidState.zones.oilSump.oil
  })
 }
 assert.ok(Math.abs(res[0].coolant-res[2].coolant)<0.01)
 assert.ok(Math.abs(res[0].oil-res[2].oil)<0.01)
 assert.ok(Math.abs(res[0].sx-res[2].sx)<0.015,`Slosh X must be frame-rate independent (30Hz=${res[0].sx.toFixed(4)} vs 120Hz=${res[2].sx.toFixed(4)})`)
 assert.ok(Math.abs(res[0].sz-res[2].sz)<0.015,`Slosh Z must be frame-rate independent (30Hz=${res[0].sz.toFixed(4)} vs 120Hz=${res[2].sz.toFixed(4)})`)
 assert.ok(Math.abs(res[0].stain-res[2].stain)<0.01)
 console.log('20. Frame-rate independence at 30, 60 and 120 Hz passed')
}

// 21. Persistence & diagnostic isolation (Phase 1-4C regression preservation)
{
 const store=makeMemoryStorage()
 const {t:e1}=buildTruck(false)
 activateFailure(e1,'oilLeak',{severity:0.65})
 stepAll(e1,idle,2.0)
 const savedStain=e1.fluidState.zones.oilSump.oil
 assert.equal(saveVehicleCondition(e1,store),true)

 const {t:e2}=buildTruck(false)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(isFailureActive(e2,'oilLeak'),true)
 assert.ok(Math.abs(e2.fluidState.zones.oilSump.oil-savedStain)<0.005,'Saved oil stain must persist across reload')

 // Diagnostic leak must not contaminate clean saved truck
 cleanFluidContamination(e2)
 repairFailure(e2,'oilLeak')
 assert.equal(saveVehicleCondition(e2,store),true)
 assert.equal(activateDiagnosticFailure(e2,'coolantLeak',0.9),true)
 stepAll(e2,idle,2.0)
 assert.ok(e2.fluidState.zones.reservoirHousing.coolant>0.05)
 assert.equal(saveVehicleCondition(e2,store),false)
 assert.equal(exitDiagnosticMode(e2),true)
 assert.equal(e2.fluidState.zones.reservoirHousing.coolant,0,'Exiting diagnostic mode must clear diagnostic fluid contamination')
 assert.equal(isFailureActive(e2,'coolantLeak'),false)
 console.log('21. Persistence & diagnostic isolation passed')
}

console.log('All 21 fluid leakage visual, contamination & dynamic coolant reservoir tests passed!')
