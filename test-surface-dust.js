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

const {T,mat,group,bake}=await import('./dist/parts.js')
const {lamps,syncLights}=await import('./dist/lights.js')
const {chassis}=await import('./dist/chassis.js')
const {model}=await import('./dist/physics.js')
const {serviceTruck}=await import('./dist/telemetry.js')
const {createSkids,skidStrength}=await import('./dist/skid.js')
const {
 MAX_DUST_PARTICLES,SURFACE_PROPS,classifySurface,
 buildDustAndDirt,updateDustAndDirt,clearDustParticles,getTyreContact,applyTyreDirt
}=await import('./dist/dust.js')
const {pathAt,ROAD_BY_ID,CARGO_PAD}=await import('./dist/course.js')
const {exitPose,localToWorld}=await import('./dist/garage.js')

const DT=1/120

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
 buildDustAndDirt(t,scene)
 return {t,scene}
}

function driveStraight(t,speedMps,seconds,mode='town',dt=DT){
 t.speed=speedMps
 t.dir=speedMps<0?-1:1
 t.travel=speedMps*dt
 const steps=Math.round(seconds/dt)
 for(let i=0;i<steps;i++){
  t.x+=-Math.sin(t.yaw||0)*speedMps*dt
  t.z+=-Math.cos(t.yaw||0)*speedMps*dt
  t.root.position.set(t.x,0,t.z)
  t.root.rotation.set(0,t.yaw||0,0)
  t.root.updateMatrix()
  updateDustAndDirt(t,dt,mode)
 }
}

// 1. Zero dust on clean asphalt at 10, 30, 60 and 80 km/h (both Eicher and Volvo)
{
 for(const v of [false,true]){
  for(const kmh of [10,30,60,80]){
   const {t}=buildTruck(v)
   const bp=pathAt(520,-5.0)
   t.x=bp.x;t.z=bp.z;t.yaw=bp.yaw;t.roadY=bp.y
   assert.equal(classifySurface(t.x,t.z,'town',t.roadY),'cleanAsphalt')
   driveStraight(t,kmh/3.6,1.5,'town')
   assert.equal(t.dustState.dustEmitted,0,`${v?'Volvo':'Eicher'} must emit ZERO dust on clean asphalt at ${kmh} km/h`)
   assert.equal(t.dustState.activeDustCount,0)
   assert.equal(t.dirt,0,'Clean asphalt must not accumulate dirt')
  }
  const epA=localToWorld(82,140)
  assert.equal(classifySurface(epA.x,epA.z,'town'),'cleanGarage','Garage apron exit must remain cleanGarage')
 }
 console.log('1. Zero dust on clean asphalt at 10, 30, 60 & 80 km/h passed (Eicher + Volvo)')
}

// 2. Zero dust on clean concrete and garage floors (both trucks)
{
 for(const v of [false,true]){
  const {t:g}=buildTruck(v)
  // Start inside clean garage apron (local z=165 -> 159 keeps every tyre strictly on Bay 01 concrete)
  const ep0=exitPose(0);g.x=ep0.x;g.z=ep0.z;g.yaw=ep0.yaw
  assert.equal(classifySurface(g.x,g.z,'town'),'cleanGarage')
  driveStraight(g,4.0,1.5,'town')
  assert.equal(g.dustState.dustEmitted,0,'Clean garage concrete floor must emit zero dust')
  assert.equal(g.dustState.activeDustCount,0)

  const {t:p}=buildTruck(v)
  p.x=0;p.z=0;p.yaw=0
  assert.equal(classifySurface(p.x,p.z,'flat'),'cleanConcrete')
  driveStraight(p,16.0,1.5,'flat')
  assert.equal(p.dustState.dustEmitted,0,'Clean concrete pad must emit zero dust')
  assert.equal(classifySurface(CARGO_PAD.x,CARGO_PAD.z,'town'),'cleanConcrete','50 x 50 m Cargo Pad must classify as cleanConcrete')
 }
 console.log('2. Zero dust on clean concrete and garage floors passed (Eicher + Volvo)')
}

// 3. Appropriate dust intensity hierarchy on dusty, dirt, gravel, off-road and grass surfaces (both trucks)
{
 assert.equal(SURFACE_PROPS.cleanAsphalt.dustFactor,0)
 assert.equal(SURFACE_PROPS.cleanConcrete.dustFactor,0)
 assert.equal(SURFACE_PROPS.cleanGarage.dustFactor,0)
 assert.ok(SURFACE_PROPS.grass.dustFactor>0&&SURFACE_PROPS.grass.dustFactor<SURFACE_PROPS.dustyAsphalt.dustFactor)
 assert.ok(SURFACE_PROPS.dustyAsphalt.dustFactor<SURFACE_PROPS.gravelRoad.dustFactor)
 assert.ok(SURFACE_PROPS.dirtRoad.dustFactor<SURFACE_PROPS.dryOffroad.dustFactor)

 for(const v of [false,true]){
  const {t:dirt}=buildTruck(v)
  const epD=exitPose(95);dirt.x=epD.x;dirt.z=epD.z;dirt.yaw=epD.yaw
  assert.equal(classifySurface(dirt.x,dirt.z,'town'),'dirtRoad')
  driveStraight(dirt,10.0,2.0,'town')
  assert.ok(dirt.dustState.dustEmitted>0,`${v?'Volvo':'Eicher'} must emit moderate dust on dirt road`)

  const {t:off}=buildTruck(v)
  off.x=6.0;off.z=-20;off.yaw=0
  assert.equal(classifySurface(off.x,off.z,'lane'),'dryOffroad')
  driveStraight(off,10.0,2.0,'lane')
  assert.ok(off.dustState.dustEmitted>dirt.dustState.dustEmitted,'Dry off-road must emit heavier dust than dirt road')

  const {t:gravel}=buildTruck(v)
  gravel.x=0;gravel.z=-20;gravel.yaw=0
  assert.equal(classifySurface(gravel.x,gravel.z,'lane'),'gravelRoad')
  driveStraight(gravel,10.0,2.0,'lane')
  assert.ok(gravel.dustState.dustEmitted>0,'Gravel road must emit moderate dust')

  const {t:dusty}=buildTruck(v)
  dusty._surfaceOverride=()=>'dustyAsphalt'
  driveStraight(dusty,10.0,2.0,'town')
  assert.ok(dusty.dustState.dustEmitted>0&&dusty.dustState.dustEmitted<dirt.dustState.dustEmitted,'Dusty asphalt must emit light dust')

  const {t:grass}=buildTruck(v)
  grass.x=-1280;grass.z=-140;grass.yaw=0
  assert.equal(classifySurface(grass.x,grass.z,'town'),'grass')
  driveStraight(grass,10.0,2.0,'town')
  assert.ok(grass.dustState.dustEmitted>0&&grass.dustState.dustEmitted<dusty.dustState.dustEmitted,'Grass must emit minimal dust')
 }
 console.log('3. Surface-dependent dust intensity hierarchy passed (Eicher + Volvo)')
}

// 4. Independent left and right tyre surface detection (one side off-road grass, one side on clean concrete Cargo Pad)
{
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  // Straddle Cargo Pad left edge so left tyres sit on grass and right tyres stay on cleanConcrete for the full 24 m run
  const c=Math.cos(CARGO_PAD.yaw),s=Math.sin(CARGO_PAD.yaw)
  t.x=CARGO_PAD.x-CARGO_PAD.halfW*c+18*s;t.z=CARGO_PAD.z+CARGO_PAD.halfW*s+18*c;t.yaw=CARGO_PAD.yaw
  driveStraight(t,12.0,2.0,'town')
  assert.ok(t.dustState.leftDustEmitted>0,'Left tyres on grass outside Cargo Pad must emit dust')
  assert.equal(t.dustState.rightDustEmitted,0,'Right tyres on clean concrete Cargo Pad must emit ZERO dust')
  const active=t.dustPool.filter(p=>p.active&&p.kind==='dust')
  assert.ok(active.length>0)
  for(const p of active)assert.equal(p.side,-1,'Every active dust puff must come only from the off-pad side')
 }
 console.log('4. Independent left/right tyre surface detection passed (Eicher + Volvo)')
}

// 5. Smooth transitions between clean and dusty surfaces (immediate cutoff & natural airborne dispersal)
{
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  t.x=6.0;t.z=-20;t.yaw=0
  driveStraight(t,14.0,1.5,'lane')
  assert.ok(t.dustState.activeDustCount>0,'Must have airborne dust while off-road')
  const emittedBefore=t.dustState.dustEmitted

  const c5=Math.cos(CARGO_PAD.yaw),s5=Math.sin(CARGO_PAD.yaw)
  t.x=CARGO_PAD.x+18*s5;t.z=CARGO_PAD.z+18*c5;t.yaw=CARGO_PAD.yaw // return onto clean concrete Cargo Pad
  driveStraight(t,14.0,0.2,'town')
  assert.equal(t.dustState.dustEmitted,emittedBefore,'New dust emission must stop immediately on clean concrete')
  assert.ok(t.dustState.activeDustCount>0,'Existing airborne dust must remain briefly while dispersing')
  driveStraight(t,14.0,2.0,'town')
  assert.equal(t.dustState.dustEmitted,emittedBefore,'Zero new dust while staying on clean concrete')
  assert.equal(t.dustState.activeDustCount,0,'Airborne dust must disperse completely')
 }
 console.log('5. Smooth clean/dusty transitions & natural airborne dispersal passed (Eicher + Volvo)')
}

// 6. Raised Eicher lift-axle dust isolation
{
 const {t:raised}=buildTruck(false)
 raised.lift=1.0;raised.x=6.0;raised.z=-20;raised.yaw=0
 assert.equal(getTyreContact(raised,2,-1,'lane').grounded,false)
 assert.equal(getTyreContact(raised,2, 1,'lane').grounded,false)
 driveStraight(raised,14.0,2.0,'lane')
 assert.equal(raised.dustState.liftAxleDustEmitted,0,'Raised Eicher lift axle must generate ZERO dust')
 assert.ok(raised.dustState.dustEmitted>0,'Grounded axles must continue emitting dust')

 const {t:lowered}=buildTruck(false)
 lowered.lift=0.0;lowered.x=6.0;lowered.z=-20;lowered.yaw=0
 assert.equal(getTyreContact(lowered,2,-1,'lane').grounded,true)
 driveStraight(lowered,14.0,2.0,'lane')
 assert.ok(lowered.dustState.liftAxleDustEmitted>0,'Grounded lift axle must emit dust on dusty terrain')
 console.log('6. Raised Eicher lift-axle isolation passed')
}

// 7. Forward and reverse movement (both trucks)
{
 for(const v of [false,true]){
  const {t:revClean}=buildTruck(v)
  const c7=Math.cos(CARGO_PAD.yaw),s7=Math.sin(CARGO_PAD.yaw)
  revClean.x=CARGO_PAD.x-6*s7;revClean.z=CARGO_PAD.z-6*c7;revClean.yaw=CARGO_PAD.yaw
  driveStraight(revClean,-7.0,1.5,'town')
  assert.equal(revClean.dustState.dustEmitted,0,'Reversing on clean concrete must emit zero dust')

  const {t:fwd}=buildTruck(v),{t:rev}=buildTruck(v)
  fwd.x=6.0;fwd.z=-20;fwd.yaw=0
  rev.x=6.0;rev.z=-20;rev.yaw=0
  driveStraight(fwd,10.0,1.5,'lane')
  driveStraight(rev,-7.0,1.5,'lane')
  assert.ok(fwd.dustState.dustEmitted>0&&rev.dustState.dustEmitted>0)
  const fwdVz=fwd.dustPool.filter(p=>p.active).reduce((s,p)=>s+p.vz,0)/Math.max(1,fwd.dustState.activeDustCount)
  const revVz=rev.dustPool.filter(p=>p.active).reduce((s,p)=>s+p.vz,0)/Math.max(1,rev.dustState.activeDustCount)
  assert.ok(fwdVz>revVz,'Forward and reverse dust plumes must trail in opposite travel directions')
 }
 console.log('7. Forward and reverse surface-dependent dust passed (Eicher + Volvo)')
}

// 8. Frame-rate independence at 30, 60 and 120 FPS
{
 const out=[]
 for(const hz of [30,60,120]){
  const dt=1/hz
  const {t}=buildTruck(false)
  t.x=6.0;t.z=-20;t.yaw=0
  driveStraight(t,12.0,2.0,'lane',dt)
  out.push({hz,emitted:t.dustState.dustEmitted,dirt:t.dirt,active:t.dustState.activeDustCount})
 }
 assert.ok(Math.abs(out[0].emitted-out[2].emitted)<=1,`Dust emission must be frame-rate independent (30Hz=${out[0].emitted}, 120Hz=${out[2].emitted})`)
 assert.ok(Math.abs(out[0].dirt-out[2].dirt)<0.001,'Dirt accumulation must be frame-rate independent')
 console.log('8. Frame-rate independence at 30, 60 and 120 FPS passed')
}

// 9. Skid smoke preservation during heavy braking on clean asphalt (both trucks)
{
 for(const v of [false,true]){
  const {t,scene}=buildTruck(v)
  const skids=createSkids(scene)
  t.x=0;t.z=0;t.yaw=0
  t._surfaceOverride=()=>'cleanAsphalt'
  t.brake=1.0;t.acc=-6.5;t.frontSlip=0.22;t.rearSlip=0.20;t.speed=18;t.travel=18*DT
  assert.ok(skidStrength(t,true)>0.3&&skidStrength(t,false)>0.3)
  for(let i=0;i<180;i++){
   t.z-=t.speed*DT
   t.root.position.set(t.x,0,t.z);t.root.updateMatrix()
   updateDustAndDirt(t,DT,'town')
   skids.update(t,'town')
  }
  assert.equal(t.dustState.dustEmitted,0,'Heavy braking on clean asphalt must NOT emit brown dirt dust')
  assert.ok(t.dustState.smokeEmitted>0,'Heavy braking on clean asphalt MUST emit tyre skid smoke')
  assert.ok(skids.count>0,'Tyre skid marks must remain preserved')
 }
 console.log('9. Skid smoke preservation on clean asphalt passed (Eicher + Volvo)')
}

// 10 & 11. Dirt accumulation, washing & independent dirtable tyre material registration on Eicher and Volvo
{
 const built=[]
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  assert.equal(t.dirtMats.length,3,'Each truck must register 3 unique dirtable tyre rubber materials (rubber, wall, tread)')
  // Verify simplified LOD wheel tyres are tagged dirtable while rigid rims are never tagged dirtable
  let lowDirtable=0,rimDirtable=0
  t.wheels[0].low.traverse(o=>{if(o.isMesh&&o.userData.dirtable)lowDirtable++})
  t.wheels[0].rimGroup.traverse(o=>{if(o.isMesh&&o.userData.dirtable)rimDirtable++})
  t.wheels[0].lowRimGroup.traverse(o=>{if(o.isMesh&&o.userData.dirtable)rimDirtable++})
  assert.ok(lowDirtable>=1,'Simplified wheel tyre cylinder must share dirtable tagging')
  assert.equal(rimDirtable,0,'Rigid metal rims must never be tagged dirtable')
  t.x=6.0;t.z=-20;t.yaw=0
  driveStraight(t,12.0,2.0,'lane')
  assert.ok(t.dirt>0,'Off-road driving must accumulate dirt on both Eicher and Volvo')
  assert.ok(t.dirtMats.length>0,'Both trucks must track dirtable tyre materials')
  assert.equal(t.dirtMats[0].mat.color.equals(t.dirtMats[0].base),false,'Dirty tyres must visibly tint away from clean base color')
  built.push(t)
 }
 // Independent per-truck material clones: servicing Eicher must not reset Volvo dirt
 assert.notEqual(built[0].dirtMats[0].mat,built[1].dirtMats[0].mat,'Eicher and Volvo must own independent tyre material clones')
 const volvoColorBefore=built[1].dirtMats[0].mat.color.clone()
 serviceTruck(built[0]);applyTyreDirt(built[0]);clearDustParticles(built[0])
 assert.equal(built[0].dirt,0,'Service/wash must clean Eicher tyre dirt')
 assert.equal(built[0].dirtMats[0].mat.color.equals(built[0].dirtMats[0].base),true,'Serviced tyres must restore clean base color')
 assert.equal(built[0].dustState.activeCount,0)
 assert.equal(built[1].dirtMats[0].mat.color.equals(volvoColorBefore),true,'Servicing Eicher must not alter Volvo tyre tint')
 serviceTruck(built[1]);applyTyreDirt(built[1]);clearDustParticles(built[1])
 assert.equal(built[1].dirt,0,'Service/wash must clean Volvo tyre dirt')
 assert.equal(built[1].dirtMats[0].mat.color.equals(built[1].dirtMats[0].base),true,'Serviced Volvo tyres must restore clean base color')
 console.log('10 & 11. Dirt accumulation, washing & Eicher + Volvo parity passed')
}

// 12. Particle pool limits and zero per-frame allocations
{
 for(const v of [false,true]){
  const {t}=buildTruck(v)
  const meshes=t.dustPool.map(p=>p.mesh)
  assert.equal(meshes.length,MAX_DUST_PARTICLES)
  t.x=6.0;t.z=-20;t.yaw=0
  driveStraight(t,12.0,5.0,'lane')
  assert.equal(t.dustPool.length,MAX_DUST_PARTICLES,'Pool must never grow past MAX_DUST_PARTICLES')
  assert.ok(t.dustState.activeCount<=MAX_DUST_PARTICLES)
  for(let i=0;i<MAX_DUST_PARTICLES;i++){
   assert.equal(t.dustPool[i].mesh,meshes[i],'Zero per-frame dust mesh allocations')
  }
 }
 console.log('12. Bounded particle pool limits & zero allocations passed (Eicher + Volvo)')
}

console.log('All 12 surface-dependent dust, skid smoke and dirt regression tests passed!')
