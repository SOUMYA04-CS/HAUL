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
const {chassis,cargo}=await import('./dist/chassis.js')
const {model,advance,resetVehicle}=await import('./dist/physics.js')
const {place}=await import('./dist/drive.js')
const {linkRide}=await import('./dist/course.js')
const {refillCoolant,refuelTruck,serviceTruck}=await import('./dist/telemetry.js')
const {FAILURE_IDS,getSupportedFailureIds,activateFailure,activateDiagnosticFailure,repairFailure,isFailureActive,exitDiagnosticMode}=await import('./dist/failures.js')
const {saveVehicleCondition,loadVehicleCondition}=await import('./dist/storage.js')
const {
 COOLANT_COLOR,COOLANT_DRIED_COLOR,FUEL_COLOR,
 MAX_PARTICLES,MAX_PARTICLES_PER_FLUID,MAX_DECALS,MAX_GROUND_TRAILS,
 TANK_OUTER_X,TANK_FILLET_R,TANK_FILLET_XC,TANK_FILLET_YC,TANK_DETACH_PHI,
 RAIL_OUTER_X,RAIL_UPPER_Y,RAIL_LOWER_Y,RAIL_HALF_H,
 RESERVOIR_HALF_X,RESERVOIR_HALF_Y,RESERVOIR_HALF_Z,COOLANT_OUTLET_OFFSET,
 getLeakOrigins,computeReservoirLevel,solveLiquidPlaneY0,measureLiquidVolumeFrac,
 resolveLocalCollision,startTruckWash,washFluidContamination,resetFluidSystems,
 buildFluidVisuals,updateFluidVisuals,updateFluidSimulation,snapCoolantReservoir,cleanFluidContamination
}=await import('./dist/fluids.js')

const DT=1/120
const idle={gas:0,brake:0,steer:0}

function buildTruck(v,withCargo=false){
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
 if(withCargo)cargo(t,t.base,body)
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

// 1. Independent coolant and fuel leak activation (both trucks, failure registry count preserved)
{
 assert.equal(FAILURE_IDS.length,19,'Failure registry count must remain 19')
 assert.equal(getSupportedFailureIds(false).length,19)
 assert.equal(getSupportedFailureIds(true).length,18)
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  assert.equal(activateFailure(t,'coolantLeak',{force:true}),true)
  assert.equal(isFailureActive(t,'coolantLeak'),true)
  assert.equal(isFailureActive(t,'fuelLeak'),false,'Activating coolantLeak must not activate fuelLeak')
  stepAll(t,idle,1.0)
  assert.ok(t.fluidState.coolantEmitted>0,'Active coolantLeak must emit coolant droplets')
  assert.equal(t.fluidState.fuelEmitted,0,'Inactive fuelLeak must emit zero fuel droplets')
  assert.equal(repairFailure(t,'coolantLeak'),true)
  assert.equal(activateFailure(t,'fuelLeak',{force:true}),true)
  stepAll(t,idle,1.0)
  assert.ok(t.fluidState.fuelEmitted>0,'Active fuelLeak must emit fuel droplets')
 }
 console.log('1. Independent coolant & fuel leak activation passed (Eicher + Volvo)')
}

// 2. Correct fluid leakage origins for both trucks & chassis-movement tracking
{
 for(const v of [false,true]){
  const {t,body}=buildTruck(v)
  const o=getLeakOrigins(v)
  assert.ok(o.coolant[0]<-0.9&&o.coolant[1]>1.4&&o.coolant[2]>2.3,'Coolant origin must align with left coolant reservoir outlet')
  for(let i=0;i<3;i++)assert.ok(Math.abs(o.coolant[i]-o.reservoir[i]-COOLANT_OUTLET_OFFSET[i])<1e-9)
  assert.ok(o.coolant[1]-o.reservoir[1]<-RESERVOIR_HALF_Y*.85,'Coolant outlet must sit near the bottom of the bottle')
  assert.ok(o.fuel[0]<-1.15&&o.fuel[1]>.45&&o.fuel[1]<.6&&o.fuel[2]>t.axes[1]+t.R&&o.fuel[2]<t.axes[2]-t.R,'Fuel origin must align with side diesel tank')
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
 activateFailure(t,'fuelLeak',{severity:0.75})
 stepAll(t,idle,2.0)
 assert.equal(t.fluidState.sprayDistanceM,0,'Stationary truck must produce zero rearward spray distance')
 assert.ok(t.fluidState.puddle.coolant>0.05&&t.fluidState.puddle.coolantRadius>0.08,'Stationary coolant leak must form a ground puddle')
 assert.ok(t.fluidState.puddle.fuel>0.05&&t.fluidState.puddle.fuelRadius>0.07,'Stationary fuel leak must form a ground puddle')
 assert.ok(t._fluidVisuals.coolantPuddle.visible&&t._fluidVisuals.fuelPuddle.visible)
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
 activateFailure(t,'fuelLeak',{severity:0.8})
 stepAll(t,{gas:0.2,brake:0,steer:0},0.8)
 assert.equal(t.fluidState.sprayDirZ,-1,'Reversing must reverse airflow direction toward front (-Z)')
 // Verify forward driving restores rearward airflow direction
 t.dir=1;t.gear=5;t.speed=12;t.ay=3.5
 stepAll(t,{gas:0.3,brake:0,steer:0.3},0.6)
 assert.equal(t.fluidState.sprayDirZ,1,'Forward driving must restore rearward airflow (+Z)')
 console.log('5. Reversing and directional airflow changes passed')
}

// 6. Localized surface contamination accumulation & differentiated coolant drying vs persistent fuel
{
 const {t}=buildTruck(false)
 activateFailure(t,'coolantLeak',{severity:0.8})
 stepAll(t,idle,4.0)
 assert.ok(t.fluidState.zones.reservoirHousing.coolant>0.15,'Reservoir housing must become wet under coolant leak')
 assert.equal(t.fluidState.zones.fuelTank.coolant,0,'Unrelated fuel tank must NOT be stained by stationary coolant leak')
 assert.equal(t.fluidState.zones.mudguardRear.coolant,0,'Rear mudguard must NOT be stained uniformly while stationary')
 const coolWetPeak=t.fluidState.zones.reservoirHousing.coolant

 // Repair coolant leak and trigger fuel leak -> coolant dries gradually while fuel remains persistent
 repairFailure(t,'coolantLeak')
 activateFailure(t,'fuelLeak',{severity:0.8})
 stepAll(t,idle,4.0)
 const fuelStainPeak=t.fluidState.zones.fuelTank.fuel
 assert.ok(fuelStainPeak>0.15,'Fuel tank must accumulate dark fuel stain')
 repairFailure(t,'fuelLeak')
 stepAll(t,idle,6.0)
 assert.ok(t.fluidState.zones.reservoirHousing.coolant<coolWetPeak,'Coolant wet patch must dry over time after repair')
 assert.equal(t.fluidState.zones.fuelTank.fuel,fuelStainPeak,'Fuel stain must persist until service or cleaning')
 console.log('6. Localized surface contamination & coolant-vs-fuel persistence passed')
}

// 7. Simultaneous coolant and fuel leakage
{
 const {t}=buildTruck(true) // Volvo
 activateFailure(t,'coolantLeak',{severity:0.75})
 activateFailure(t,'fuelLeak',{severity:0.75})
 t.speed=14;t.gear=6;t.rpm=1450
 stepAll(t,{gas:0.4,brake:0,steer:0},2.5)
 assert.ok(t.fluidState.coolantEmitted>0&&t.fluidState.fuelEmitted>0,'Both fluid pools must emit simultaneously')
 assert.ok(t.fluidState.zones.reservoirHousing.coolant>0.05&&t.fluidState.zones.fuelTank.fuel>0.05)
 console.log('7. Simultaneous coolant and fuel leakage passed (Volvo)')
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
  assert.ok(Math.abs(midFill-startFill*.70)<1e-6,'Reservoir must show 70% of its MAX level at 70% telemetry quantity')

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
 activateFailure(t,'fuelLeak',{severity:1.0})
 t.coolant=0;t.fuel=0
 stepAll(t,idle,2.0)
 assert.equal(t.coolantLeakRateLps,0,'Empty coolant tank must yield 0 leak rate')
 assert.equal(t.fuelLeakRateLps,0,'Empty fuel tank must yield 0 leak rate')
 assert.equal(t.fluidState.coolantEmitted,0,'Empty coolant tank must stop emitting new droplets')
 assert.equal(t.fluidState.fuelEmitted,0,'Empty fuel tank must stop emitting new droplets')
 console.log('16. Empty-fluid emission cutoff passed')
}

// 17 & 18. Component-specific repair isolation & refill without automatic leak repair
{
 const {t}=buildTruck(false)
 activateFailure(t,'coolantLeak',{severity:0.7})
 activateFailure(t,'fuelLeak',{severity:0.7})
 stepAll(t,idle,3.0)
 const coolBeforeRefill=t.coolant,fuelBeforeRefill=t.fuel
 assert.ok(coolBeforeRefill<t.coolantCap&&fuelBeforeRefill<t.fuelCap)

 // 18. Refill coolant & replace fuel must NOT repair active leaks
 refillCoolant(t)
 refuelTruck(t,t.fuelCap)
 assert.equal(t.coolant,t.coolantCap)
 assert.equal(t.fuel,t.fuelCap)
 assert.equal(isFailureActive(t,'coolantLeak'),true,'refillCoolant must NOT auto-repair active coolantLeak')
 assert.equal(isFailureActive(t,'fuelLeak'),true,'refuel must NOT auto-repair active fuelLeak')

 // 17. Repair ONLY coolantLeak -> coolant emission stops, stains remain, fuelLeak stays active
 const cEmit0=t.fluidState.coolantEmitted,oEmit0=t.fluidState.fuelEmitted
 assert.equal(repairFailure(t,'coolantLeak'),true)
 stepAll(t,idle,1.5)
 assert.equal(t.fluidState.coolantEmitted,cEmit0,'Repaired coolantLeak must stop emitting droplets')
 assert.ok(t.fluidState.fuelEmitted>oEmit0,'Unrelated fuelLeak must continue emitting')
 assert.ok(t.fluidState.zones.fuelTank.fuel>0.1,'Repairing coolantLeak must preserve existing fuel stains')
 console.log('17 & 18. Component-specific repair isolation & refill without auto-repair passed')
}

// 19. Full-service restoration (fluids refilled, leaks repaired, stains & puddles cleaned)
{
 const {t}=buildTruck(false)
 activateFailure(t,'coolantLeak',{severity:0.8})
 activateFailure(t,'fuelLeak',{severity:0.8})
 stepAll(t,idle,3.0)
 assert.ok(t.fluidState.zones.fuelTank.fuel>0.1)
 const fuelBeforeService=t.fuel
 serviceTruck(t)
 assert.equal(t.coolant,t.coolantCap)
 assert.equal(t.fuel,fuelBeforeService)
 assert.equal(isFailureActive(t,'coolantLeak'),false)
 assert.equal(isFailureActive(t,'fuelLeak'),false)
 assert.equal(t.fluidState.zones.fuelTank.fuel,0,'Full service must clean accumulated fuel stains')
 assert.equal(t.fluidState.zones.reservoirHousing.coolant,0,'Full service must clean accumulated coolant wetness')
 assert.equal(t.fluidState.puddle.fuel,0)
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
  activateFailure(t,'fuelLeak',{severity:0.7})
  const steps=Math.round(1.0*hz)
  for(let i=0;i<steps;i++)advance(t,idle,dt)
  res.push({
   hz,
   coolant:t.coolant,
   fuel:t.fuel,
   sx:t.coolantReservoir.slopeX,
   sz:t.coolantReservoir.slopeZ,
   stain:t.fluidState.zones.fuelTank.fuel
  })
 }
 assert.ok(Math.abs(res[0].coolant-res[2].coolant)<0.01)
 assert.ok(Math.abs(res[0].fuel-res[2].fuel)<0.01)
 assert.ok(Math.abs(res[0].sx-res[2].sx)<0.015,`Slosh X must be frame-rate independent (30Hz=${res[0].sx.toFixed(4)} vs 120Hz=${res[2].sx.toFixed(4)})`)
 assert.ok(Math.abs(res[0].sz-res[2].sz)<0.015,`Slosh Z must be frame-rate independent (30Hz=${res[0].sz.toFixed(4)} vs 120Hz=${res[2].sz.toFixed(4)})`)
 assert.ok(Math.abs(res[0].stain-res[2].stain)<0.01)
 console.log('20. Frame-rate independence at 30, 60 and 120 Hz passed')
}

// 21. Persistence & diagnostic isolation (Phase 1-4C regression preservation)
{
 const store=makeMemoryStorage()
 const {t:e1}=buildTruck(false)
 activateFailure(e1,'fuelLeak',{severity:0.65})
 stepAll(e1,idle,2.0)
 const savedStain=e1.fluidState.zones.fuelTank.fuel
 assert.equal(saveVehicleCondition(e1,store),true)

 const {t:e2}=buildTruck(false)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(isFailureActive(e2,'fuelLeak'),true)
 assert.ok(Math.abs(e2.fluidState.zones.fuelTank.fuel-savedStain)<0.005,'Saved fuel stain must persist across reload')

 // Diagnostic leak must not contaminate clean saved truck
 cleanFluidContamination(e2)
 repairFailure(e2,'fuelLeak')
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

// 22. Low coolant must remain visible at the same fraction as the telemetry.
for(const v of [false,true]){
 const {t}=buildTruck(v)
 const maxFill=computeReservoirLevel(t).maxFill
 t.ignition='off'
 for(const liters of [t.coolantCap,17,5.8,1,0.1,0]){
  t.coolant=liters
  stepAll(t,idle,0.1)
  assert.ok(Math.abs(t.coolantReservoir.displayFill-maxFill*liters/t.coolantCap)<1e-6)
  assert.equal(t.coolantLiquidMesh.visible,liters>0,'Only zero coolant may hide the liquid')
 }
}
console.log('22. Proportional coolant level down to 0.1 L and immediate empty cutoff passed')

// 23. Stains avoid tyre sidewalls, and the fluid system leaves healthy tyres unchanged.
for(const v of [false,true]){
 const {t}=buildTruck(v)
 t.ignition='off'
 const before=t.tyres.flat().map(ty=>({bar:ty.bar,punctured:ty.punctured}))
 t.coolant=t.coolantCap*.2
 stepAll(t,idle,.5)
 t.tyres.flat().forEach((ty,i)=>{assert.equal(ty.punctured,before[i].punctured);assert.ok(Math.abs(ty.bar-before[i].bar)<1e-6)})
 assert.equal(t._fluidVisuals.stains.mudguardLeft.cMesh.visible,false)
 activateFailure(t,'coolantLeak',{severity:1})
 t.speed=15;t.ignition='running';t.gear=6
 stepAll(t,{gas:.2,brake:0,steer:0},2)
 const stains=t._fluidVisuals.stains
 assert.ok(Math.abs(stains.leftFrameRail.cMesh.position.x)<.7)
 assert.ok(Math.abs(stains.frontSuspension.cMesh.position.x)<.7)
 const left=stains.mudguardLeft.cMesh
 assert.ok(left.position.z-left.scale.x/2>t.axes[1]+t.R)
 assert.ok(left.position.z+left.scale.x/2<t.axes[2]-t.R)
 assert.ok(stains.mudguardRear.oMesh.position.z>t.axes.at(-1)+t.R)
}
console.log('23. Coolant level isolation and stain placement clear of tyre sidewalls passed')

// 24. Coolant must not suppress rearward fuel spray when both leaks are active.
for(const v of [false,true]){
 const {t}=buildTruck(v)
 t.ignition='running';t.gear=6;t.speed=16
 activateFailure(t,'coolantLeak',{severity:1})
 activateFailure(t,'fuelLeak',{severity:1})
 stepAll(t,{gas:.4,brake:0,steer:0},3)
 assert.ok(t.fluidState.fuelRearSplashCount>0,'Fuel spray must reach rear rolling tyres even during coolant leakage')
 assert.ok(t.fluidState.zones.mudguardRear.fuel>.05,'Fuel must stain the rear')
 assert.ok(t._fluidVisuals.stains.mudguardRear.oMesh.visible)
 assert.ok(t._fluidVisuals.pool.some(p=>p.type==='fuel'&&p.active&&p.isSplash))
 assert.equal(t.root.position.z,t.z)
}
console.log('24. Independent visible rear fuel splashes, rear stains and current world pose passed')
// 25. Visible exterior splatter zones and independent fuel/engine oil, on real cargo geometry.
for(const v of [false,true]){
 const {t}=buildTruck(v,true)
 t.ignition='off';const oil=t.oil,fuel=t.fuel
 activateFailure(t,'coolantLeak',{severity:1})
 stepAll(t,idle,3)
 const bulk=t._fluidVisuals.stains.bulkhead
 assert.ok(bulk.cMesh.visible&&bulk.cMat.opacity>.25,'Coolant must visibly splatter front body')
 assert.equal(t.fuel,fuel)
 activateFailure(t,'fuelLeak',{severity:1})
 stepAll(t,idle,3)
 assert.ok(t.fuel<fuel&&t.oil===oil)
 const tank=t._fluidVisuals.stains.fuelTank
 assert.ok(tank.oMesh.visible&&tank.oMat.opacity>.25,'Fuel must visibly wet tank')
 t.ignition='running';t.speed=16;t.gear=6
 stepAll(t,{gas:.4,brake:0,steer:0},4)
 for(const zone of ['cargoFront','cargoRear']){
  const m=t._fluidVisuals.stains[zone]
  assert.ok(m.cMesh.visible&&m.cMat.opacity>.25,'Coolant body splatter '+zone)
  assert.ok(m.oMesh.visible&&m.oMat.opacity>.2,'Fuel body splatter '+zone)
  const expected=v?t.tipPivot.children[0]:t.cargoSidePivots.L.children[0]
  assert.equal(m.cMesh.parent,expected,'Coolant marks must follow animated cargo panel')
  assert.equal(m.oMesh.parent,expected,'Fuel marks must follow animated cargo panel')
 }
 assert.equal(t.oil,oil)
}
console.log('25. Visible front and rear body splatter & independent diesel loss passed')

// 26. Stationary coolant runoff, reservoir wall/pipe flow, battery tray contamination & ground puddle
{
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  activateFailure(t,'coolantLeak',{severity:0.9})
  let sawResWall=false,sawHose=false
  for(let i=0;i<420;i++){
   advance(t,idle,DT);place(t);updateFluidVisuals(t,DT,'town')
   for(const p of t.fluidState.particles){
    if(!p.active||p.mode!=='surface')continue
    if(p.surfaceId==='reservoirWall')sawResWall=true
    if(p.surfaceId==='coolantHose')sawHose=true
   }
  }
  assert.equal(sawResWall,true,'Coolant must flow down outer reservoir wall')
  assert.equal(sawHose,true,'Coolant must leak along lower outlet pipe')
  assert.ok(t.fluidState.zones.batteryTray.coolant>0.20,'Stationary coolant leak must contaminate battery tray/equipment rack beneath reservoir')
  assert.ok(t._fluidVisuals.stains.batteryTray.cMesh.visible,'Battery tray coolant stain must be visible')
  assert.equal(t.fluidState.zones.cabRear.coolant,0,'Stationary coolant leak must not spray cab rear')
  assert.equal(t.fluidState.zones.cargoRear.coolant,0,'Stationary coolant leak must not spray distant rear cargo')
  assert.ok(t.fluidState.puddle.coolant>0.05&&t._fluidVisuals.coolantPuddle.visible,'Stationary coolant leak must form a ground puddle')
  assert.equal(t._fluidVisuals.coolLeakSpot.visible,true,'Active leak spot must be visible during active leak')
 }
 console.log('26. Stationary coolant runoff, battery tray contamination & ground puddle passed (Eicher + Volvo)')
}

// 27. Forward coolant splashes (front cargo body, 2nd-axle mudguard, chassis & speed-dependent distance)
{
 const {t:slow}=buildTruck(false,true),{t:fast}=buildTruck(false,true)
 for(const u of [slow,fast]){activateFailure(u,'coolantLeak',{severity:0.9});u.ignition='running';u.dir=1}
 slow.gear=3;slow.speed=5;fast.gear=7;fast.speed=20
 stepAll(slow,{gas:0.2,brake:0,steer:0},2.5)
 stepAll(fast,{gas:0.6,brake:0,steer:0},2.5)
 assert.ok(fast.fluidState.zones.cargoFront.coolant>0.25,'Forward movement must splash front cargo body')
 assert.ok(fast.fluidState.zones.secondAxleMudguard.coolant>0.15,'Forward movement must splash 2nd-axle mudguard')
 assert.ok(fast._fluidVisuals.stains.secondAxleMudguard.cMesh.visible)
 assert.ok(fast.fluidState.sprayDistanceM>slow.fluidState.sprayDistanceM*1.8,'Higher forward speed must increase splash distance')
 assert.equal(fast.fluidState.zones.cabRear.coolant,0,'Forward airflow must NOT splash cab rear')
 console.log('27. Forward coolant splashes (cargoFront, 2nd-axle mudguard & speed scaling) passed')
}

// 28. Reverse coolant splashes (rear of cab, red front mudguard & battery rack)
{
 for(const v of [false,true]){
  const {t}=buildTruck(v,true)
  activateFailure(t,'coolantLeak',{severity:0.9})
  t.ignition='running';t.dir=-1;t.gear=1;t.speed=-9
  stepAll(t,{gas:0.25,brake:0,steer:0},3.0)
  assert.equal(t.fluidState.sprayDirZ,-1,'Reverse travel must direct airflow forward (-Z)')
  assert.ok(t.fluidState.zones.cabRear.coolant>0.20,'Reversing must contaminate rear portion of cab')
  assert.ok(t.fluidState.zones.frontMudguard.coolant>0.15,'Reversing must contaminate front mudguard')
  assert.ok(t.fluidState.zones.batteryTray.coolant>0.15,'Reversing must contaminate battery rack')
  assert.ok(t._fluidVisuals.stains.cabRear.cMesh.visible,'Cab rear reverse coolant stain must be visible')
  assert.ok(t._fluidVisuals.stains.frontMudguard.cMesh.visible,'Front mudguard reverse coolant stain must be visible')
  assert.equal(t.fluidState.zones.cargoFront.coolant,0,'Reversing must not splash rearward cargo body')
 }
 console.log('28. Reverse coolant splashes (cab rear, front mudguard & battery rack) passed (Eicher + Volvo)')
}

// 29. Fixed positions of existing stains after direction changes (forward -> reverse -> stationary)
{
 const {t}=buildTruck(false,true)
 activateFailure(t,'coolantLeak',{severity:0.9});activateFailure(t,'fuelLeak',{severity:0.9})
 t.ignition='running';t.dir=1;t.gear=6;t.speed=16
 stepAll(t,{gas:0.4,brake:0,steer:0},3.0)
 const fwdDecals=t.fluidState.decals.filter(d=>d.active).map(d=>({id:d.id,lx:d.lx,ly:d.ly,lz:d.lz,rx:d.rx,ry:d.ry,rz:d.rz,roll:d.roll}))
 const fwdRearCargoFuel=t.fluidState.zones.cargoRear.fuel
 assert.ok(fwdDecals.length>=2&&fwdRearCargoFuel>0.05)

 // Reverse direction -> existing decals stay at exact coordinates & prior rear stains stay intact
 t.dir=-1;t.gear=1;t.speed=-8
 stepAll(t,{gas:0.25,brake:0,steer:0},2.5)
 t.speed=0;t.dir=1
 stepAll(t,idle,1.5)
 for(const snap of fwdDecals){
  const cur=t.fluidState.decals[snap.id]
  assert.equal(cur.active,true,'Existing stain must remain active after direction changes')
  assert.equal(cur.lx,snap.lx,'Existing stain X must remain fixed')
  assert.equal(cur.ly,snap.ly,'Existing stain Y must remain fixed')
  assert.equal(cur.lz,snap.lz,'Existing stain Z must remain fixed')
  assert.equal(cur.roll,snap.roll,'Existing stain rotation must remain fixed')
 }
 assert.equal(t.fluidState.zones.cargoRear.fuel,fwdRearCargoFuel,'Prior rear diesel stains must remain unchanged while reversing')
 console.log('29. Fixed positions of existing stains across direction changes passed')
}

// 30. Independent coolant drying (one stain dries into pale pinkish-white deposit while another location is still actively leaking!)
{
 const {t}=buildTruck(false,true)
 activateFailure(t,'coolantLeak',{severity:1.0})
 // Phase A: drive forward so cargoFront & secondAxleMudguard get wet
 t.ignition='running';t.dir=1;t.gear=6;t.speed=16
 stepAll(t,{gas:0.4,brake:0,steer:0},3.0)
 const cargoWetStart=t.fluidState.zones.cargoFront.coolant
 assert.ok(cargoWetStart>0.3,'Forward driving must wet cargoFront')

 // Phase B: stop truck while KEEPING coolantLeak ACTIVE!
 // Battery tray & reservoir keep getting fresh coolant, while cargoFront stops receiving fresh coolant and MUST dry independently!
 t.speed=0;t.coolant=t.coolantCap
 stepAll(t,idle,25.0)
 assert.equal(isFailureActive(t,'coolantLeak'),true,'coolantLeak must remain active during independent drying test')
 assert.ok(t.fluidState.zones.batteryTray.coolant>0.25,'Actively wetted battery tray must stay wet')
 assert.ok(t.fluidState.zones.cargoFront.coolant<cargoWetStart*0.6,'Non-receiving cargoFront stain must dry independently while leak is still active elsewhere')
 assert.ok(t.fluidState.zones.cargoFront.coolantResidue>0.15,'Dried cargoFront stain must leave pale pinkish-white mineral deposit')
 const cR=(COOLANT_DRIED_COLOR>>16)&255,cG=(COOLANT_DRIED_COLOR>>8)&255,cB=COOLANT_DRIED_COLOR&255
 assert.ok(cR>230&&cB>cG&&cG>200,'Dried coolant deposit colour must be pale pinkish-white')
 console.log('30. Independent per-location coolant drying into pale pinkish-white deposits passed')
}

// 31. Curved diesel tank runoff, fillet tracking, detachment & dark translucent oily material (no rigid yellow/black bars)
{
 const fR=(FUEL_COLOR>>16)&255,fG=(FUEL_COLOR>>8)&255,fB=FUEL_COLOR&255
 assert.ok(fR<75&&fG<65&&fB<55,'Diesel colour must be dark translucent oily brown-charcoal, not bright yellow')
 const {t}=buildTruck(false)
 assert.ok(t._fluidVisuals.fuelDropMat.transparent&&t._fluidVisuals.fuelDropMat.opacity<0.75)
 assert.ok(t._fluidVisuals.fuelDropMat.roughness<=0.12)
 activateFailure(t,'fuelLeak',{severity:1.0})
 let sawVertical=false,sawCurved=false
 for(let i=0;i<540;i++){
  advance(t,idle,DT);place(t);updateFluidVisuals(t,DT,'town')
  for(const p of t.fluidState.particles){
   if(!p.active||p.mode!=='surface'||p.surfaceId!=='fuelTankWall')continue
   if(p.ly>TANK_FILLET_YC){
    sawVertical=true
    assert.ok(Math.abs(p.lx-TANK_OUTER_X)<1e-6)
   }else if(p.phi>0){
    sawCurved=true
    const rErr=Math.abs(Math.hypot(p.lx-TANK_FILLET_XC,p.ly-TANK_FILLET_YC)-TANK_FILLET_R)
    assert.ok(rErr<1e-5,`Curved tank runoff must follow fillet radius (err=${rErr})`)
   }
  }
 }
 assert.equal(sawVertical,true,'Diesel must run down vertical outer tank face')
 assert.equal(sawCurved,true,'Diesel must follow curved lower tank fillet before detaching')
 assert.ok(t.fluidState.fuelDetachedCount>0,'Diesel must detach cleanly at lower curved edge')
 console.log('31. Curved diesel tank runoff, detachment & dark oily material passed')
}

// 32. Diesel contamination & surface runoff along protective rails + moving ground leak line (Initial -> Current)
{
 const {t}=buildTruck(false)
 activateFailure(t,'fuelLeak',{severity:1.0})
 // Route a diesel droplet onto the upper protective rail -> must attach as rail-following runoff and drip from lower edge
 const pRail={type:'fuel',active:true,mode:'airborne',surfaceId:'',lx:RAIL_OUTER_X+.01,ly:RAIL_UPPER_Y,lz:5.0,lvx:-.05,lvy:-.2,lvz:.2,phi:0,railY:0,surfSpeed:0,trailDist:0,life:0,maxLife:2,radius:.01,mesh:null}
 assert.equal(resolveLocalCollision(t,pRail,true),'tankGuard','Diesel droplet hitting protective rail must register on tankGuard')
 assert.equal(pRail.mode,'surface','Diesel hitting protective rail must attach to flow along rail')
 assert.equal(pRail.surfaceId,'tankGuardRail')

 // Verify protective rail decal height stays strictly within rail thickness (no tall hanging bars across empty air!)
 for(const d of t.fluidState.decals){
  if(d.active&&(d.surfaceId==='tankGuard'||d.surfaceId==='tankGuardLower')){
   assert.ok(d.radiusH<=0.08,`Protective rail stain height must stay within rail thickness (got ${d.radiusH.toFixed(3)})`)
  }
 }

 // Moving forward & reverse must lay down a world-space leaked diesel line on the road (Initial -> Current)
 t.ignition='running';t.dir=1;t.gear=5;t.speed=12
 stepAll(t,{gas:0.35,brake:0,steer:0},4.0)
 assert.ok(t.fluidState.activeTrailCount>0,'Moving diesel leak must lay down a leaked fuel trail line on the road')
 assert.ok(t.fluidState.zones.tankGuard.fuel>0.1&&t.fluidState.zones.tankGuardLower.fuel>0.1,'Protective rails must accumulate diesel contamination')
 console.log('32. Diesel protective-rail runoff & moving ground leaked-fuel trail passed')
}

// 33. Randomized consecutive leakage events (distinct leak points, paths, stains & droplet patterns)
{
 const {t:t1}=buildTruck(false),{t:t2}=buildTruck(false)
 activateFailure(t1,'coolantLeak',{severity:0.85});activateFailure(t1,'fuelLeak',{severity:0.85})
 activateFailure(t2,'coolantLeak',{severity:0.85});activateFailure(t2,'fuelLeak',{severity:0.85})
 stepAll(t1,idle,3.0);stepAll(t2,idle,3.0)
 assert.notEqual(t1.fluidState.coolEvent.seed,t2.fluidState.coolEvent.seed)
 assert.notEqual(t1.fluidState.fuelEvent.seed,t2.fluidState.fuelEvent.seed)
 assert.notEqual(t1.fluidState.fuelEvent.streams[0].lz,t2.fluidState.fuelEvent.streams[0].lz,'Consecutive diesel leaks must randomize tank leak position')
 const sig=t=>t.fluidState.decals.filter(d=>d.active).map(d=>`${d.type}:${d.surfaceId}:${d.lz.toFixed(3)}:${d.roll.toFixed(3)}:${d.variant}`).join('|')
 assert.notEqual(sig(t1),sig(t2),'Consecutive leakage events must generate distinct stain patterns')
 console.log('33. Randomized consecutive leakage events passed')
}

// 34. Empty tank emission cutoff (engine-off diesel depletion to 0 L; engine oil untouched)
{
 const {t}=buildTruck(false)
 t.ignition='off';t.fuel=0.35;t.coolant=0.25
 const oil0=t.oil
 activateFailure(t,'fuelLeak',{severity:1.0});activateFailure(t,'coolantLeak',{severity:1.0})
 stepAll(t,idle,6.0)
 assert.equal(t.fuel,0,'Diesel must drain to 0 L even with engine off')
 assert.equal(t.coolant,0)
 assert.equal(t.oil,oil0,'Engine oil must remain completely independent of diesel leak')
 const c0=t.fluidState.coolantEmitted,f0=t.fluidState.fuelEmitted
 stepAll(t,idle,2.0)
 assert.equal(t.fluidState.coolantEmitted,c0,'Empty coolant tank must emit zero new particles')
 assert.equal(t.fluidState.fuelEmitted,f0,'Empty diesel tank must emit zero new particles')
 assert.equal(t._fluidVisuals.coolLeakSpot.visible,false)
 assert.equal(t._fluidVisuals.fuelLeakSpot.visible,false)
 console.log('34. Empty tank emission cutoff & oil independence passed')
}

// 35 & 36. Complete Service cleanup/repair + NO leakage or stain reappearance after Service and page reload
{
 const store=makeMemoryStorage()
 const {t:e1}=buildTruck(false,true)
 // Build full contamination: wet coolant, dried coolant deposit, diesel stains, diesel dirt, active droplets, puddles & road trails
 activateFailure(e1,'coolantLeak',{severity:1.0});activateFailure(e1,'fuelLeak',{severity:1.0})
 e1.ignition='running';e1.dir=1;e1.gear=5;e1.speed=12;e1.dirt=0.7
 stepAll(e1,{gas:0.35,brake:0,steer:0},4.0)
 e1.speed=0
 stepAll(e1,idle,10.0) // accumulate stationary puddles, batteryTray wet & independent drying on cargoFront
 assert.ok(e1.fluidState.zones.cargoFront.coolantResidue>0.05,'Pre-service dried coolant deposit must exist')
 assert.ok(e1.fluidState.zones.fuelTank.fuel>0.2&&e1.fluidState.zones.fuelTank.fuelDirt>0.01,'Pre-service diesel stain & dirt must exist')
 assert.ok(e1.fluidState.activeDecalCount>0&&e1.fluidState.activeTrailCount>0)

 // Execute Full Service + visual sync + save (mirrors #serviceBtn handler)
 serviceTruck(e1)
 updateFluidVisuals(e1,0,'town',0)
 assert.equal(saveVehicleCondition(e1,store),true,'Serviced condition must save cleanly')

 // Verify COMPLETE cleanup immediately after Service
 assert.equal(isFailureActive(e1,'coolantLeak'),false,'Service must repair coolantLeak')
 assert.equal(isFailureActive(e1,'fuelLeak'),false,'Service must repair fuelLeak')
 assert.equal(e1.coolant,e1.coolantCap,'Service must restore full coolant')
 assert.equal(e1.coolantLeakRateLps,0);assert.equal(e1.fuelLeakRateLps,0)
 assert.equal(e1.fluidState.activeDropCount,0,'Service must clear all active droplets/streams')
 assert.equal(e1.fluidState.activeDecalCount,0,'Service must clear all dynamic decals')
 assert.equal(e1.fluidState.activeTrailCount,0,'Service must clear all leaked ground trails')
 assert.equal(e1.fluidState.puddle.coolant,0);assert.equal(e1.fluidState.puddle.fuel,0)
 assert.equal(e1.fluidState.coolEvent,null);assert.equal(e1.fluidState.fuelEvent,null)
 assert.equal(e1.fluidState.coolantEmitAccum,0);assert.equal(e1.fluidState.fuelEmitAccum,0)
 assert.equal(e1._fluidVisuals.coolLeakSpot.visible,false,'Service must remove temporary coolant leak spot')
 assert.equal(e1._fluidVisuals.fuelLeakSpot.visible,false,'Service must remove temporary fuel leak spot')
 assert.equal(e1._fluidVisuals.coolantPuddle.visible,false);assert.equal(e1._fluidVisuals.fuelPuddle.visible,false)
 for(const zn of Object.values(e1.fluidState.zones)){
  assert.equal(zn.coolant,0);assert.equal(zn.coolantResidue,0);assert.equal(zn.fuel,0);assert.equal(zn.fuelDirt,0)
 }
 assert.equal(e1.maintenanceStatus,'OK','Maintenance status must update immediately after Service')

 // Simulate page refresh -> reload into brand-new truck instance & run physics -> ZERO reappearance!
 const {t:reloaded}=buildTruck(false,true)
 assert.equal(loadVehicleCondition(reloaded,store).restored,true)
 const coolBeforeRun=reloaded.coolant,fuelBeforeRun=reloaded.fuel
 reloaded.ignition='off'
 stepAll(reloaded,idle,5.0)
 assert.equal(isFailureActive(reloaded,'coolantLeak'),false,'Coolant leak must NOT reappear after reload')
 assert.equal(isFailureActive(reloaded,'fuelLeak'),false,'Fuel leak must NOT reappear after reload')
 assert.equal(reloaded.coolant,coolBeforeRun,'No coolant loss after Service + reload')
 assert.equal(reloaded.fuel,fuelBeforeRun,'No diesel loss after Service + reload')
 assert.equal(reloaded.fluidState.coolantEmitted,0);assert.equal(reloaded.fluidState.fuelEmitted,0)
 assert.equal(reloaded.fluidState.activeDecalCount,0)
 for(const zn of Object.values(reloaded.fluidState.zones)){
  assert.equal(zn.coolant,0);assert.equal(zn.coolantResidue,0);assert.equal(zn.fuel,0);assert.equal(zn.fuelDirt,0)
 }
 console.log('35 & 36. Complete Service reset, cleanup & zero reappearance after reload passed')
}

// 37. Independent Eicher and Volvo contamination & independent servicing
{
 const {t:eicher}=buildTruck(false,true),{t:volvo}=buildTruck(true,true)
 activateFailure(eicher,'coolantLeak',{severity:0.9});activateFailure(eicher,'fuelLeak',{severity:0.9})
 activateFailure(volvo,'coolantLeak',{severity:0.9});activateFailure(volvo,'fuelLeak',{severity:0.9})
 stepAll(eicher,idle,3.0);stepAll(volvo,idle,3.0)
 const volvoFuelBefore=volvo.fluidState.zones.fuelTank.fuel
 const volvoDecalsBefore=volvo.fluidState.activeDecalCount
 assert.ok(volvoFuelBefore>0.2&&volvoDecalsBefore>0)

 // Service ONLY Eicher -> Volvo leaks, decals, stains & puddles must remain completely untouched!
 serviceTruck(eicher)
 updateFluidVisuals(eicher,0,'town',0)
 assert.equal(eicher.fluidState.activeDecalCount,0)
 assert.equal(isFailureActive(volvo,'coolantLeak'),true,'Servicing Eicher must NOT repair Volvo coolantLeak')
 assert.equal(isFailureActive(volvo,'fuelLeak'),true,'Servicing Eicher must NOT repair Volvo fuelLeak')
 assert.equal(volvo.fluidState.zones.fuelTank.fuel,volvoFuelBefore,'Servicing Eicher must NOT clean Volvo stains')
 assert.equal(volvo.fluidState.activeDecalCount,volvoDecalsBefore,'Servicing Eicher must NOT remove Volvo decals')
 console.log('37. Independent Eicher and Volvo contamination & servicing passed')
}

// 38. Diagnostic isolation and persistence of decals, dried deposits & diesel grime
{
 const store=makeMemoryStorage()
 const {t:e1}=buildTruck(false,true)
 activateFailure(e1,'coolantLeak',{severity:0.9});activateFailure(e1,'fuelLeak',{severity:0.9})
 stepAll(e1,idle,3.0)
 repairFailure(e1,'coolantLeak')
 stepAll(e1,idle,8.0)
 const decals0=e1.fluidState.activeDecalCount
 const res0=e1.fluidState.zones.reservoirHousing.coolantResidue
 const fuel0=e1.fluidState.zones.fuelTank.fuel
 assert.ok(decals0>0&&res0>0.05&&fuel0>0.2)
 assert.equal(saveVehicleCondition(e1,store),true)

 assert.equal(activateDiagnosticFailure(e1,'coolantLeak',1.0),true)
 stepAll(e1,idle,3.0)
 assert.equal(saveVehicleCondition(e1,store),false,'Diagnostic leak must block saving')
 assert.equal(exitDiagnosticMode(e1),true)
 assert.equal(e1.fluidState.activeDecalCount,decals0,'Diagnostic exit must restore exact pre-diagnostic decals')
 assert.ok(Math.abs(e1.fluidState.zones.reservoirHousing.coolantResidue-res0)<0.005)
 assert.ok(Math.abs(e1.fluidState.zones.fuelTank.fuel-fuel0)<0.005)
 console.log('38. Diagnostic isolation & decal/residue persistence passed')
}

// 39. Frame-rate independence at 30, 60 and 120 Hz for runoff, detachment, drying & stains
{
 const out=[]
 for(const hz of [30,60,120]){
  const dt=1/hz
  const {t}=buildTruck(false)
  t.fluidState._deterministicSeed=424242
  t.fluidState._rng=424242
  t.ignition='off';t.acc=2.5;t.ay=-1.8
  activateFailure(t,'coolantLeak',{severity:0.8});activateFailure(t,'fuelLeak',{severity:0.8})
  stepAll(t,idle,3.0,dt)
  repairFailure(t,'coolantLeak')
  stepAll(t,idle,2.0,dt)
  const decalWetSum=t.fluidState.decals.filter(d=>d.active).reduce((s,d)=>s+d.wetness+d.residue,0)
  const merged=t.fluidState.mergedDecalCount
  repairFailure(t,'fuelLeak')
  startTruckWash(t,2.0)
  stepAll(t,idle,1.0,dt)
  out.push({
   hz,
   coolEmitted:t.fluidState.coolantEmitted,
   fuelEmitted:t.fluidState.fuelEmitted,
   coolDet:t.fluidState.coolantDetachedCount,
   fuelDet:t.fluidState.fuelDetachedCount,
   residue:t.fluidState.zones.reservoirHousing.coolantResidue,
   fuelStain:t.fluidState.zones.fuelTank.fuel,
   decalWetSum,
   merged,
   sx:t.coolantReservoir.slopeX,
   sz:t.coolantReservoir.slopeZ
  })
 }
 assert.ok(Math.abs(out[0].coolEmitted-out[2].coolEmitted)<=1)
 assert.ok(Math.abs(out[0].fuelEmitted-out[2].fuelEmitted)<=1)
 assert.ok(Math.abs(out[0].coolDet-out[2].coolDet)<=1)
 assert.ok(Math.abs(out[0].fuelDet-out[2].fuelDet)<=1)
 assert.ok(Math.abs(out[0].residue-out[2].residue)<0.01)
 assert.ok(Math.abs(out[0].fuelStain-out[2].fuelStain)<0.01)
 assert.ok(Math.abs(out[0].decalWetSum-out[2].decalWetSum)<0.05,`Dynamic decal wetness/residue must be frame-rate independent (${out[0].decalWetSum.toFixed(3)} vs ${out[2].decalWetSum.toFixed(3)})`)
 assert.ok(Math.abs(out[0].merged-out[2].merged)<=2)
 assert.ok(Math.abs(out[0].sx-out[2].sx)<0.01&&Math.abs(out[0].sz-out[2].sz)<0.01)
 console.log('39. Frame-rate independence at 30, 60 and 120 Hz passed')
}

// 40. Bounded particle, decal & ground trail pools, zero per-frame allocations, LOD & gradual wash
{
 const {t}=buildTruck(false,true)
 const partMeshes=t.fluidState.particles.map(p=>p.mesh)
 const decalMeshes=t.fluidState.decals.map(d=>d.mesh)
 const trailMeshes=t.fluidState.groundTrails.map(tr=>tr.mesh)
 assert.equal(partMeshes.length,MAX_PARTICLES)
 assert.equal(decalMeshes.length,MAX_DECALS)
 assert.equal(trailMeshes.length,MAX_GROUND_TRAILS)

 activateFailure(t,'coolantLeak',{severity:1.0});activateFailure(t,'fuelLeak',{severity:1.0})
 t.ignition='running';t.gear=6;t.speed=18
 stepAll(t,{gas:0.5,brake:0,steer:0},8.0)
 assert.equal(t.fluidState.particles.length,MAX_PARTICLES)
 assert.equal(t.fluidState.decals.length,MAX_DECALS)
 assert.equal(t.fluidState.groundTrails.length,MAX_GROUND_TRAILS)
 for(let i=0;i<MAX_PARTICLES;i++)assert.equal(t.fluidState.particles[i].mesh,partMeshes[i],'Zero per-frame particle mesh allocations')
 for(let i=0;i<MAX_DECALS;i++)assert.equal(t.fluidState.decals[i].mesh,decalMeshes[i],'Zero per-frame decal mesh allocations')
 for(let i=0;i<MAX_GROUND_TRAILS;i++)assert.equal(t.fluidState.groundTrails[i].mesh,trailMeshes[i],'Zero per-frame trail mesh allocations')

 // Distance LOD culls tiny droplets at > 65 m
 updateFluidVisuals(t,0,'town',80)
 assert.equal(t.fluidState.particles.some(p=>p.mesh.visible),false)

 // Gradual wash removes stains cleanly without repairing active leaks unless repaired
 repairFailure(t,'coolantLeak');repairFailure(t,'fuelLeak')
 startTruckWash(t,1.5)
 stepAll(t,idle,2.0)
 assert.equal(t.fluidState.activeDecalCount,0)
 assert.equal(t.fluidState.activeTrailCount,0)
 console.log('40. Bounded pools, zero allocations, distance LOD & gradual wash passed')
}


// 41. Non-occluded exterior stain clearance (Eicher + Volvo), clean reload event sync & gradual wash persistence
{
 for(const v of [false,true]){
  const {t}=buildTruck(v,true)
  const st=t._fluidVisuals.stains
  const minFrontMgX=v?1.272:1.259
  const minCabX=v?1.237:1.185
  const minTrayX=v?1.196:1.167
  assert.ok(Math.abs(st.frontMudguard.cMesh.position.x)>minFrontMgX,`frontMudguard stain must sit outside fender wall (${st.frontMudguard.cMesh.position.x})`)
  assert.ok(Math.abs(st.secondAxleMudguard.cMesh.position.x)>1.266,'secondAxleMudguard stain must sit outside mudguard wall')
  assert.ok(Math.abs(st.cabRear.cMesh.position.x)>minCabX,'cabRear stain must sit outside cab outer wall')
  assert.ok(Math.abs(st.batteryTray.cMesh.position.x)>minTrayX,'batteryTray stain must sit outside tray/box outer wall')
 }

 const store=makeMemoryStorage()
 const {t:w1}=buildTruck(false,true)
 activateFailure(w1,'coolantLeak',{severity:0.9});activateFailure(w1,'fuelLeak',{severity:0.9})
 stepAll(w1,idle,3.0)
 repairFailure(w1,'coolantLeak');repairFailure(w1,'fuelLeak')
 startTruckWash(w1,1.5)
 stepAll(w1,idle,2.0)
 assert.equal(w1.fluidState.washRemaining,0)
 assert.equal(saveVehicleCondition(w1,store),true)

 const {t:w2}=buildTruck(false,true)
 activateFailure(w2,'fuelLeak',{severity:0.9})
 stepAll(w2,idle,1.0)
 assert.ok(w2.fluidState.fuelEvent!==null)
 assert.equal(loadVehicleCondition(w2,store).restored,true)
 assert.equal(w2.fluidState.fuelEvent,null,'Loading a clean washed save must clear stale fuelEvent state')
 assert.equal(w2.fluidState.coolEvent,null,'Loading a clean washed save must clear stale coolEvent state')
 assert.equal(w2.fluidState.wasFuelActive,false)
 assert.equal(w2.fluidState.activeDecalCount,0)
 console.log('41. Non-occluded stain clearance (Eicher + Volvo), clean reload event sync & wash persistence passed')
}


// 42. Reloading an active leak must immediately initialize leak events and emit visible runoff/decals (no deadlock)
{
 const store=makeMemoryStorage()
 const {t:src}=buildTruck(false,true)
 activateFailure(src,'coolantLeak',{severity:0.9})
 activateFailure(src,'fuelLeak',{severity:0.9})
 stepAll(src,idle,1.5)
 assert.equal(saveVehicleCondition(src,store),true)

 const {t:loaded}=buildTruck(false,true)
 assert.equal(loadVehicleCondition(loaded,store).restored,true)
 assert.ok(loaded.fluidState.coolEvent&&loaded.fluidState.fuelEvent,'Restoring active leaks must initialize coolEvent & fuelEvent immediately')
 const c0=loaded.fluidState.coolantEmitted,f0=loaded.fluidState.fuelEmitted
 stepAll(loaded,idle,2.0)
 assert.ok(loaded.fluidState.coolantEmitted>c0,'Reloaded active coolantLeak must continue emitting droplets')
 assert.ok(loaded.fluidState.fuelEmitted>f0,'Reloaded active fuelLeak must continue emitting droplets')
 assert.equal(loaded._fluidVisuals.coolLeakSpot.visible,true,'Reloaded active coolantLeak spot must be visible')
 assert.equal(loaded._fluidVisuals.fuelLeakSpot.visible,true,'Reloaded active fuelLeak spot must be visible')

 // Curved diesel tank fillet decals must use ZYX Euler tilt with positive phi so normals track curved tank belly
 const filletDecals=loaded.fluidState.decals.filter(d=>d.active&&d.surfaceId==='fuelTank'&&d.rz>0.02)
 for(const d of filletDecals){
  assert.equal(d.mesh.rotation.order,'ZYX','Curved diesel tank fillet decals must use ZYX Euler order')
  assert.ok(d.mesh.rotation.z>0,'Curved fillet tilt angle must be positive')
 }
 console.log('42. Active-leak reload event recovery & curved tank fillet decal orientation passed')
}

// 43. Continuous attached rivulets are actual connected rendered geometry,
// separately from droplets, and bend in the direction of relative airflow.
for(const v of [false,true]){
 const {t,body}=buildTruck(v,true)
 for(const f of ['coolantLeak','fuelLeak'])activateFailure(t,f,{severity:1})
 updateFluidSimulation(t,DT)
 updateFluidVisuals(t,DT,'town',8)
 const flows=t._fluidVisuals.flows
 const axis=new T.Vector3(0,1,0)
 for(const type of ['coolant','fuel']){
  assert.equal(flows[type].length,3)
  for(const path of flows[type]){
   assert.ok(path.every(m=>m.visible&&m.parent===body&&m.scale.y>0))
   for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i]
    const end= a.position.clone().addScaledVector(axis.clone().applyQuaternion(a.quaternion),a.scale.y*.5)
    const start=b.position.clone().addScaledVector(axis.clone().applyQuaternion(b.quaternion),-b.scale.y*.5)
    assert.ok(end.distanceTo(start)<.009,'Flow must not have gaps between connected segments')
   }
   assert.ok(path.at(-1).position.y<path[0].position.y-.015,'Rivulet must descend from leak source')
  }
 }
 const first=flows.fuel[0][0],ref=first.position.clone()
 t.speed=10;updateFluidVisuals(t,DT,'town',8)
 const end=flows.fuel[0].at(-1)
 assert.ok(end.position.y>.44,'Continuous diesel film must stop at the tank edge')
 assert.ok(flows.coolant[0].at(-1).position.y>getLeakOrigins(v).coolant[1]-.10,'No hanging coolant rope')
 const drops=flows.fuel.drops
 assert.ok(drops.every(m=>m.visible&&m.geometry.type==='SphereGeometry'))
 const forward=drops.map(m=>m.position.z-end.position.z)
 t.speed=-10;updateFluidVisuals(t,DT,'town',8)
 const reverse=drops.map(m=>m.position.z-end.position.z)
 assert.ok(Math.max(...forward)>.15&&Math.min(...reverse)<-.15,'Separated falling drops follow airflow')
 const oldY=drops.map(m=>m.position.y)
 updateFluidSimulation(t,.02);updateFluidVisuals(t,.02,'town',8)
 assert.ok(drops.some((m,i)=>m.position.y<oldY[i]-.01),'Individual drops must fall')
 assert.ok(first.position.distanceTo(ref)<.015,'Source remains attached to the tank')
 t.coolant=0;updateFluidVisuals(t,DT,'town',8)
 assert.ok(flows.coolant.flat().every(m=>!m.visible)&&flows.fuel.flat().some(m=>m.visible),'Empty coolant must stop only coolant flow')
 updateFluidVisuals(t,DT,'town',70)
 assert.ok(flows.fuel.flat().every(m=>!m.visible),'Distance LOD hides small flow meshes')
 updateFluidVisuals(t,DT,'town',8)
 serviceTruck(t)
 assert.ok(drops.every(m=>!m.visible),'Service clears detached drops')
 assert.ok(Object.values(flows).flat(2).every(m=>!m.visible),'Service must instantly remove continuous flows')
}
console.log('43. Connected 3D runoff geometry, directional bending, independent cutoff & immediate service passed')

// 44. Real position samples form contiguous world-space marks, not floating
// truck-relative blobs; camera LOD, reversing and repairs cannot move old marks.
{
 const {t}=buildTruck(false)
 t.x=10;t.z=20;t.yaw=0;t.speed=8
 activateFailure(t,'fuelLeak',{severity:1})
 updateFluidSimulation(t,DT,100)
 const origin=t.fluidState.lastTrailFuel
 const initial={x:origin.x,z:origin.z}
 for(let i=0;i<12;i++){t.z-=.5;updateFluidSimulation(t,DT,100)}
 const traces=t.fluidState.groundTrails.filter(tr=>tr.active)
 assert.ok(traces.length>=10,'Road trail must exist even outside particle LOD')
 const endpoints=tr=>[
  [tr.wx-Math.sin(tr.yaw)*tr.length/2,tr.wz-Math.cos(tr.yaw)*tr.length/2],
  [tr.wx+Math.sin(tr.yaw)*tr.length/2,tr.wz+Math.cos(tr.yaw)*tr.length/2]]
 const start=endpoints(traces[0])[0],end=endpoints(traces.at(-1))[1]
 assert.ok(Math.hypot(start[0]-initial.x,start[1]-initial.z)<.04)
 assert.ok(Math.hypot(end[0]-origin.x,end[1]-origin.z)<.04)
 for(let i=1;i<traces.length;i++){
  const a=endpoints(traces[i-1])[1],b=endpoints(traces[i])[0]
  assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<.06,'Adjacent road segments must overlap, not leave gaps')
 }
 const saved=traces.map(tr=>[tr.wx,tr.wz,tr.yaw,tr.length])
 t.speed=-8
 for(let i=0;i<5;i++){t.z+=.5;updateFluidSimulation(t,DT,100)}
 assert.deepEqual(traces.map(tr=>[tr.wx,tr.wz,tr.yaw,tr.length]),saved)
 const oldCount=t.fluidState.activeTrailCount
 t.z+=100;updateFluidSimulation(t,DT,100)
 assert.equal(t.fluidState.activeTrailCount,oldCount,'Teleport must not connect two distant positions')
 repairFailure(t,'fuelLeak')
 t.z+=2;updateFluidSimulation(t,DT,100)
 assert.equal(t.fluidState.activeTrailCount,oldCount)
 serviceTruck(t)
 assert.equal(t.fluidState.activeTrailCount,0)
 assert.ok(t.fluidState.groundTrails.every(tr=>!tr.active&&!tr.mesh.visible))
}
console.log('44. Connected initial-to-current world-space trail, LOD, reverse, teleport & service passed')
// 45. Cover the last few centimetres even in reverse at parking speed.
for(const v of [false,true]){
 const {t}=buildTruck(v,true)
 activateFailure(t,'fuelLeak',{severity:1})
 t.speed=0;t.x=0;t.z=0;t.yaw=0
 updateFluidSimulation(t,DT)
 const z0=t.fluidState.lastTrailFuel.z
 t.speed=.15;t.z=-.08;updateFluidSimulation(t,DT)
 t.speed=-.15;t.z=-.03;updateFluidSimulation(t,DT)
 updateFluidVisuals(t,DT)
 const [a,b]=t.fluidState.groundTrails
 assert.ok(a.mesh.visible&&b.mesh.visible&&a.dz<0&&b.dz>0)
 assert.ok(Math.abs(a.wz-(z0-.04))<1e-5&&Math.abs(b.wz-(z0-.055))<1e-5)
 assert.ok(a.mesh.renderOrder>2&&a.mesh.material.isMeshBasicMaterial)
 assert.ok(t._fluidVisuals.stains.cargoFront.cMesh.position.z<3.2)
 assert.ok(t._fluidVisuals.stains.secondAxleMudguard.cMesh.position.z<t.axes[1]-.45)
}
console.log('45. Short forward/reverse ground trace and relocated splash zones passed')
// 46. Coolant still drips and stains the body but never paints a road line.
for(const v of [false,true]){
 const {t}=buildTruck(v,true)
 activateFailure(t,'coolantLeak',{severity:1})
 t.speed=0
 for(let i=0;i<240;i++)updateFluidSimulation(t,DT)
 updateFluidVisuals(t,DT)
 assert.ok(t._fluidVisuals.coolantPuddle.visible&&t._fluidVisuals.stains.batteryTray.cMesh.visible)
 for(const both of [false,true]){
  if(both)activateFailure(t,'fuelLeak',{severity:1})
  for(const speed of [6,-6]){
   t.speed=speed
   for(let i=0;i<120;i++){t.z-=speed*DT;updateFluidSimulation(t,DT)}
   updateFluidVisuals(t,DT)
   const marks=t.fluidState.groundTrails.filter(m=>m.active||m.mesh.visible)
   assert.equal(marks.length>0,both)
   assert.ok(marks.every(m=>m.type==='fuel'&&m.mesh.visible))
   assert.ok(t._fluidVisuals.flows.coolant.drops.some(m=>m.visible))
  }
 }
}
console.log('46. Diesel-only road marks with coolant droplets, body stains and parked puddles preserved passed')
// 47. Validate the solid line in the garage even when only the rendered pose changes.
for(const v of [false,true]){
 const {t,scene}=buildTruck(v,true)
 t.x=-25.5;t.z=190;t.yaw=0;t.speed=0
 activateFailure(t,'fuelLeak',{severity:1})
 for(let i=0;i<180;i++)updateFluidSimulation(t,DT)
 updateFluidVisuals(t,DT)
 const start=t._fluidVisuals.fuelPuddle.position.clone()
 assert.ok(t._fluidVisuals.fuelPuddle.visible)
 for(const dz of [-.6,-.6,.6]){
  t.z+=dz;updateFluidVisuals(t,DT)
 }
 const marks=t.fluidState.groundTrails.filter(tr=>tr.active)
 assert.equal(marks.length,3)
 assert.ok(marks[0].dz<0&&marks[2].dz>0)
 for(const tr of marks){
  assert.ok(tr.core.visible&&tr.core.parent===scene&&!tr.core.material.transparent)
  assert.ok(tr.core.scale.x>.07&&tr.core.position.y>0)
  assert.ok(Math.abs(tr.core.position.x-start.x)<.03)
 }
 serviceTruck(t)
 assert.ok(marks.every(tr=>!tr.core.visible&&!tr.mesh.visible))
}
console.log('47. Visible diesel centre line, garage departure, reverse and cleanup passed')
// 48. Raycast from above the parked spill and along both directions of travel.
for(const v of [false,true]){
 const {t,scene}=buildTruck(v,true)
 t.x=-25.5;t.z=190;t.yaw=0;t.speed=0
 activateFailure(t,'fuelLeak',{severity:1})
 for(let i=0;i<240;i++)updateFluidSimulation(t,DT)
 updateFluidVisuals(t,DT)
 const pool=t._fluidVisuals.fuelPuddle
 const spot=pool.getObjectByName('Diesel road contact')
 assert.ok(pool.visible&&spot&&spot.visible&&!spot.material.transparent)
 const anchor=pool.position.clone()
 const ray=new T.Raycaster(new T.Vector3(anchor.x,.15,anchor.z),new T.Vector3(0,-1,0))
 scene.updateMatrixWorld(true)
 assert.ok(ray.intersectObject(spot).length)
 for(const dz of [-2,4]){
  t.z+=dz
  updateFluidVisuals(t,DT)
  scene.updateMatrixWorld(true)
  const lines=t.fluidState.groundTrails.filter(m=>m.active&&m.core.visible).map(m=>m.core)
  ray.ray.origin.z=anchor.z+Math.sign(dz)
  assert.ok(ray.intersectObjects(lines).length)
 }
 serviceTruck(t)
 assert.ok(!pool.visible)
}
console.log('48. Diesel road contact, forward and reverse ground intersections and cleanup passed')
console.log('All 48 final fluid visual, runoff, directional splash & Service reset tests passed!')
