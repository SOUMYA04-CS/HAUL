import assert from 'node:assert/strict'

// Initialize the headless DOM/canvas stub (same setup as test-city.js) BEFORE dynamically
// importing browser-dependent ES modules such as dist/chassis.js (static imports are hoisted).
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
const {model,advance,setLoad}=await import('./dist/physics.js')
const {place}=await import('./dist/drive.js')
const {linkRide,suspend}=await import('./dist/course.js')
const {punctureTyre,repairTyres,serviceTruck}=await import('./dist/telemetry.js')
const {activateFailure,repairFailure}=await import('./dist/failures.js')
const {tyreIndexForSlot,computeWheelTyreState,RIM_BEAD_RADIUS}=await import('./dist/tyres.js')

const DT=1/120
const idle={gas:0,brake:0,steer:0}

// Mirror construct() in dist/main.js & test-city.js so lighting, paint, brake light and scene hierarchy exist before chassis().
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
 place(t)
 return t
}

// Compute world-space Y bounds & local-width bounds of a tyre slot's meshes (detailed or simplified)
function measureSlot(t,w,slotObj,useLow=false){
 t.root.updateMatrixWorld(true)
 const list=useLow?slotObj.lowMeshes:slotObj.meshes
 const vec=new T.Vector3()
 let minWorldY=Infinity,maxWorldY=-Infinity,minLocalX=Infinity,maxLocalX=-Infinity,maxBeadErr=0,maxDelta=0
 for(const entry of list){
  const arr=entry.geo.attributes.position.array
  const base=entry.basePos
  const mw=entry.mesh.matrixWorld
  for(let k=0;k<arr.length;k+=3){
   const x=arr[k],y=arr[k+1],z=arr[k+2]
   const dx=x-base[k],dy=y-base[k+1],dz=z-base[k+2]
   const d=Math.hypot(dx,dy,dz)
   if(d>maxDelta)maxDelta=d
   if(x<minLocalX)minLocalX=x
   if(x>maxLocalX)maxLocalX=x
   const r0=Math.hypot(base[k+1],base[k+2])
   if(r0<=RIM_BEAD_RADIUS+1e-5){
    if(d>maxBeadErr)maxBeadErr=d
   }
   vec.set(x,y,z).applyMatrix4(mw)
   if(vec.y<minWorldY)minWorldY=vec.y
   if(vec.y>maxWorldY)maxWorldY=vec.y
  }
 }
 // Contact patch length in world Z/X plane (vertices within 5 mm of minWorldY)
 let minP=Infinity,maxP=-Infinity
 const fwd=new T.Vector3(-Math.sin(w.heading||0),0,-Math.cos(w.heading||0))
 for(const entry of list){
  const arr=entry.geo.attributes.position.array
  const mw=entry.mesh.matrixWorld
  for(let k=0;k<arr.length;k+=3){
   vec.set(arr[k],arr[k+1],arr[k+2]).applyMatrix4(mw)
   if(vec.y<=minWorldY+0.005){
    const along=vec.x*fwd.x+vec.z*fwd.z
    if(along<minP)minP=along
    if(along>maxP)maxP=along
   }
  }
 }
 return {minWorldY,maxWorldY,width:maxLocalX-minLocalX,patchLen:maxP>minP?maxP-minP:0,maxBeadErr,maxDelta}
}

function snapshotGroupPos(grp){
 const snaps=[]
 grp.traverse(o=>{
  if(o.isMesh&&o.geometry?.attributes?.position){
   snaps.push({mesh:o,arr:new Float32Array(o.geometry.attributes.position.array)})
  }
 })
 return snaps
}

// 1. Progressive pressure- & load-dependent deformation on both Eicher and Volvo (detailed + simplified modes)
{
 for(const v of [false,true]){
  const t=buildTruck(v)
  const w0=t.wheels[0] // Front-left steer wheel (axle 0, s = -1)
  const slot0=w0.tyreSlots[0]
  assert.equal(slot0.tyreIdx,0)
  const restWh=measureSlot(t,w0,slot0,false)
  const restLow=measureSlot(t,w0,slot0,true)
  assert.ok(Math.abs(restWh.minWorldY)<0.006,`Healthy tyre bottom must sit on road (got ${restWh.minWorldY.toFixed(4)})`)
  assert.equal(restWh.maxDelta,0,'Healthy tyre must start at exact rest shape')

  // Capture geometry object references to verify zero per-frame cloning/rebuilding
  const whGeoRef=slot0.meshes[0].geo
  const lowGeoRef=slot0.lowMeshes[0].geo

  // Progressive deflation: 8 bar -> 5 bar -> 2 bar -> 0 bar
  const ty=t.tyres[0][0]
  ty.punctured=true
  const drops=[],widths=[]
  for(const bar of [5.0,2.0,0.0]){
   ty.bar=bar
   place(t)
   const mWh=measureSlot(t,w0,slot0,false)
   const mLow=measureSlot(t,w0,slot0,true)
   drops.push(w0.tyreDrop)
   widths.push(mWh.width)
   assert.ok(Math.abs(mWh.minWorldY)<0.005,`${v?'Volvo':'Eicher'} at ${bar} bar must sit flush on road without floating/penetrating (y=${mWh.minWorldY.toFixed(4)})`)
   assert.ok(Math.abs(mLow.minWorldY)<0.008,`Simplified wheel at ${bar} bar must sit flush on road (y=${mLow.minWorldY.toFixed(4)})`)
   assert.equal(mWh.maxBeadErr,0,'Rubber bead seat must stay locked to metal rim')
  }
  assert.ok(drops[0]>0.01&&drops[1]>drops[0]+0.02&&drops[2]>drops[1]+0.02,`Deflection must grow progressively as pressure drops: ${drops.map(d=>d.toFixed(3)).join(' < ')}`)
  assert.ok(widths[2]>restWh.width+0.05,`0 bar tyre must exhibit clear sidewall bulging (${widths[2].toFixed(3)} vs rest ${restWh.width.toFixed(3)} m)`)
  const flatWh=measureSlot(t,w0,slot0,false)
  const flatLow=measureSlot(t,w0,slot0,true)
  assert.ok(flatWh.patchLen>0.45,`0 bar detailed tyre must have wide flat contact patch (${flatWh.patchLen.toFixed(3)} m)`)
  assert.ok(flatLow.patchLen>0.35&&flatLow.maxDelta>0.05,'0 bar simplified wheel mode must also visibly flatten')
  assert.ok(w0.pivot.position.y<t.R-0.08,`Hub height must lower consistently (${w0.pivot.position.y.toFixed(3)} vs ${t.R})`)
  assert.equal(slot0.meshes[0].geo,whGeoRef,'Deformation must mutate BufferGeometry in-place without cloning/rebuilding')
  assert.equal(slot0.lowMeshes[0].geo,lowGeoRef,'Simplified wheel deformation must mutate in-place without cloning/rebuilding')

  // Heavy load increases deflection compared to empty truck
  if(!v){
   const emptyDrop=w0.tyreDrop
   setLoad(t,24000)
   place(t)
   assert.ok(w0.tyreDrop>emptyDrop+0.01,`24 t cargo must deepen 0 bar tyre deflection (${w0.tyreDrop.toFixed(3)} vs ${emptyDrop.toFixed(3)} m)`)
  }
 }
 console.log('1. Progressive pressure- & load-dependent deformation (detailed + simplified, Eicher + Volvo) passed')
}

// 2. Rigid metal rims, hubs, lug nuts & axle geometry preservation + Eicher dirtable material preservation
{
 for(const v of [false,true]){
  const t=buildTruck(v)
  const w0=t.wheels[0]
  const rimBefore=snapshotGroupPos(w0.rimGroup)
  const lowRimBefore=snapshotGroupPos(w0.lowRimGroup)
  assert.ok(rimBefore.length>0,'Detailed wheel must preserve rigid metal rim meshes')
  assert.ok(lowRimBefore.length>0,'Simplified wheel must preserve rigid rim disc mesh')

  t.tyres[0][0].punctured=true;t.tyres[0][0].bar=0
  w0.phase=1.35;w0.spin.rotation.x=w0.phase
  place(t)

  // Every single vertex of metal rim, hub, lug nuts & simplified rim disc must be bit-for-bit untouched
  for(const snap of [...rimBefore,...lowRimBefore]){
   const cur=snap.mesh.geometry.attributes.position.array
   assert.equal(cur.length,snap.arr.length)
   for(let k=0;k<cur.length;k++){
    assert.equal(cur[k],snap.arr[k],'Metal rim/hub/lug vertex must remain strictly rigid')
   }
  }
  if(!v){
   let dirtableCount=0
   w0.wh.traverse(o=>{if(o.isMesh&&o.userData.dirtable)dirtableCount++})
   assert.ok(dirtableCount>=2,'Eicher tyre rubber meshes must preserve dirtable material tagging')
  }
 }
 console.log('2. Rigid metal rim/hub/lug preservation & Eicher dirtable tagging passed')
}

// 3. Road-aligned contact patch stays fixed to the road while rotating and steering (left & right wheels)
{
 const t=buildTruck(false)
 for(const wi of [0,1]){ // Left (s=-1) and Right (s=+1) front steer wheels
  const w=t.wheels[wi],slot=w.tyreSlots[0]
  const ty=t.tyres[w.i][slot.tyreIdx]
  ty.punctured=true;ty.bar=0
  for(const heading of [0,0.42,-0.38]){
   w.heading=heading;w.pivot.rotation.y=heading
   for(const phase of [0,0.72,1.57,2.88,5.12]){
    w.phase=phase;w.spin.rotation.x=phase
    place(t)
    const m=measureSlot(t,w,slot,false)
    assert.ok(Math.abs(m.minWorldY)<0.006,`Contact patch must stay flush with road at heading=${heading}, phase=${phase} (minY=${m.minWorldY.toFixed(4)})`)
    assert.ok(m.patchLen>0.45,`Flattened contact patch must not rotate away from road (patch=${m.patchLen.toFixed(3)} m)`)
    // Top of tyre must stay round near 2*R - hubDrop
    const expectedTop=t.R-w.tyreDrop+t.R
    assert.ok(Math.abs(m.maxWorldY-expectedTop)<0.012,`Top of tyre must stay round at y=${expectedTop.toFixed(3)}, got ${m.maxWorldY.toFixed(3)}`)
   }
  }
 }
 console.log('3. Non-rotating road-aligned contact patch across spin & steering angles passed')
}

// 4. Individual dual-tyre mapping: puncturing one dual tyre must NOT flatten its healthy neighbour
{
 // Verify mapping table directly
 assert.equal(tyreIndexForSlot(false,-1,0),0)
 assert.equal(tyreIndexForSlot(false,1,0),1)
 assert.equal(tyreIndexForSlot(true,-1,0),0) // Left outer
 assert.equal(tyreIndexForSlot(true,-1,1),1) // Left inner
 assert.equal(tyreIndexForSlot(true,1,1),2)  // Right inner
 assert.equal(tyreIndexForSlot(true,1,0),3)  // Right outer

 for(const v of [false,true]){
  const t=buildTruck(v)
  const rearAxle=v?3:3
  const leftW=t.wheels.find(w=>w.i===rearAxle&&w.s===-1)
  const rightW=t.wheels.find(w=>w.i===rearAxle&&w.s===1)
  assert.equal(leftW.tyreSlots.length,2)
  assert.equal(rightW.tyreSlots.length,2)

  // 4a. Puncture ONLY Left outer (tyres[3][0] -> 0 bar); Left inner (tyres[3][1]) stays healthy!
  t.tyres[rearAxle][0].punctured=true;t.tyres[rearAxle][0].bar=0
  place(t)
  const lOuter=measureSlot(t,leftW,leftW.tyreSlots[0],false)
  const lInner=measureSlot(t,leftW,leftW.tyreSlots[1],false)
  const rOuter=measureSlot(t,rightW,rightW.tyreSlots[0],false)
  const rInner=measureSlot(t,rightW,rightW.tyreSlots[1],false)
  assert.ok(lOuter.maxDelta>0.03&&lOuter.width>0.35,'Punctured Left outer dual tyre must visibly deform & bulge')
  assert.ok(Math.abs(lOuter.minWorldY)<0.008,'Punctured Left outer dual tyre must stay grounded on road')
  assert.equal(lInner.maxDelta,0,'Healthy Left inner neighbour must NOT flatten when outer is punctured')
  assert.equal(rOuter.maxDelta,0,'Healthy Right outer tyre must NOT deform')
  assert.equal(rInner.maxDelta,0,'Healthy Right inner tyre must NOT deform')

  // 4b. Repair Left outer, puncture ONLY Right inner (tyres[3][2] -> 0 bar); Right outer (tyres[3][3]) stays healthy!
  repairTyres(t)
  t.tyres[rearAxle][2].punctured=true;t.tyres[rearAxle][2].bar=0
  place(t)
  const rOuter2=measureSlot(t,rightW,rightW.tyreSlots[0],false)
  const rInner2=measureSlot(t,rightW,rightW.tyreSlots[1],false)
  assert.ok(rInner2.maxDelta>0.03&&rInner2.width>0.35,'Punctured Right inner dual tyre must visibly deform & bulge')
  assert.equal(rOuter2.maxDelta,0,'Healthy Right outer neighbour must NOT flatten when inner is punctured')

  // 4c. Puncture BOTH Right dual tyres (tyres[3][2] & tyres[3][3] -> 0 bar) -> hub drops & both flatten onto road
  t.tyres[rearAxle][3].punctured=true;t.tyres[rearAxle][3].bar=0
  place(t)
  const rOuterBoth=measureSlot(t,rightW,rightW.tyreSlots[0],false)
  const rInnerBoth=measureSlot(t,rightW,rightW.tyreSlots[1],false)
  assert.ok(rightW.tyreDrop>0.09,'Dual wheel with both tyres at 0 bar must drop wheel hub')
  assert.ok(Math.abs(rOuterBoth.minWorldY)<0.006&&Math.abs(rInnerBoth.minWorldY)<0.006,'Both flat dual tyres must rest flush on road')
  assert.ok(rOuterBoth.patchLen>0.45&&rInnerBoth.patchLen>0.45,'Both flat dual tyres must flatten cleanly')
 }
 console.log('4. Individual inner/outer dual-tyre mapping & neighbour isolation passed (Eicher + Volvo)')
}

// 5. Raised Eicher lift-axle isolation: airborne 0 bar tyre must NOT show grounded contact deformation
{
 const t=buildTruck(false)
 const liftW=t.wheels.find(w=>w.i===2&&w.s===-1)
 t.lift=1;t.liftGoal=1
 t.tyres[2][0].punctured=true;t.tyres[2][0].bar=0
 t.tyres[2][1].punctured=true;t.tyres[2][1].bar=0
 place(t)
 const raisedOuter=measureSlot(t,liftW,liftW.tyreSlots[0],false)
 const raisedInner=measureSlot(t,liftW,liftW.tyreSlots[1],false)
 assert.equal(liftW.tyreDrop,0,'Raised lift-axle hub must not drop for punctured tyres')
 assert.equal(raisedOuter.maxDelta,0,'Raised airborne Eicher outer tyre must NOT show grounded contact deformation')
 assert.equal(raisedInner.maxDelta,0,'Raised airborne Eicher inner tyre must NOT show grounded contact deformation')

 // Lower axle back to ground -> both 0 bar tyres now flatten against the road
 t.lift=0;t.liftGoal=0
 place(t)
 const downOuter=measureSlot(t,liftW,liftW.tyreSlots[0],false)
 const downInner=measureSlot(t,liftW,liftW.tyreSlots[1],false)
 assert.ok(liftW.tyreDrop>0.09,'Lowered lift-axle hub must drop once 0 bar tyres touch road')
 assert.ok(downOuter.maxDelta>0.08&&downInner.maxDelta>0.08,'Lowered 0 bar pusher tyres must visibly flatten')
 assert.ok(Math.abs(downOuter.minWorldY)<0.006,'Lowered flat pusher tyre must rest flush on road')
 console.log('5. Raised Eicher lift-axle airborne isolation & lowering deformation passed')
}

// 6. Uneven terrain (potholes & speed breakers) + suspension response to reduced loaded tyre radius
{
 const flatRoad=buildTruck(false),bumpRoad=buildTruck(false)
 linkRide(flatRoad,()=>0)
 linkRide(bumpRoad,(x,z)=>0.10) // elevated speed breaker under wheels
 flatRoad.tyres[0][0].punctured=true;flatRoad.tyres[0][0].bar=0
 bumpRoad.tyres[0][0].punctured=true;bumpRoad.tyres[0][0].bar=0

 for(let i=0;i<180;i++){
  advance(flatRoad,idle,DT)
  advance(bumpRoad,idle,DT)
 }
 place(flatRoad);place(bumpRoad)
 const wFlat=flatRoad.wheels[0],wBump=bumpRoad.wheels[0]
 const mFlat=measureSlot(flatRoad,wFlat,wFlat.tyreSlots[0],false)
 const mBump=measureSlot(bumpRoad,wBump,wBump.tyreSlots[0],false)
 assert.ok(flatRoad.ride.w[0].y<-0.08,`Suspension wheel hub y must settle lower for 0 bar front tyre (got ${flatRoad.ride.w[0].y.toFixed(3)} m)`)
 assert.ok(Math.abs(mFlat.minWorldY)<0.012,`Flat tyre on ride surface must stay flush on road (y=${mFlat.minWorldY.toFixed(4)})`)
 assert.ok(Math.abs(mBump.minWorldY-0.10)<0.015,`Flat tyre on +0.10 m speed breaker must sit flush on breaker surface (y=${mBump.minWorldY.toFixed(4)})`)

 // Pothole / unloading check: negative normalForce reduces loadFactor smoothly
 const pot=buildTruck(false)
 linkRide(pot,()=>0)
 pot.tyres[0][0].punctured=true;pot.tyres[0][0].bar=0
 const normalSt=computeWheelTyreState(pot,pot.wheels[0],{normalForce:0})
 const bumpSt=computeWheelTyreState(pot,pot.wheels[0],{normalForce:6.5})
 const holeSt=computeWheelTyreState(pot,pot.wheels[0],{normalForce:-6.5})
 assert.ok(bumpSt.slots[0].deflection>normalSt.slots[0].deflection,'Bump impact normal load must increase tyre deflection')
 assert.ok(holeSt.slots[0].deflection<normalSt.slots[0].deflection,'Pothole unloading must reduce tyre deflection')
 console.log('6. Potholes, speed breakers & suspension loaded-radius response passed')
}

// 7. Repair (targeted failure repair, repairTyres & full serviceTruck) restores exact normal tyre shape
{
 for(const v of [false,true]){
  const t=buildTruck(v)
  const w0=t.wheels[0],slot0=w0.tyreSlots[0]
  assert.equal(activateFailure(t,'tyrePuncture',{axle:0,wheel:0}),true)
  t.tyres[0][0].bar=0
  w0.phase=2.1;w0.spin.rotation.x=w0.phase
  place(t)
  assert.ok(measureSlot(t,w0,slot0,false).maxDelta>0.08)
  assert.ok(measureSlot(t,w0,slot0,true).maxDelta>0.05)

  // Targeted tyrePuncture repair restores exact bit-for-bit rest shape on both detailed & simplified modes
  assert.equal(repairFailure(t,'tyrePuncture',{axle:0,wheel:0}),true)
  place(t)
  assert.equal(w0.tyreDrop,0)
  assert.equal(w0.pivot.position.y,t.R,'Repaired wheel hub must return to nominal radius R')
  assert.equal(measureSlot(t,w0,slot0,false).maxDelta,0,'Detailed tyre vertices must restore bit-for-bit on repair')
  assert.equal(measureSlot(t,w0,slot0,true).maxDelta,0,'Simplified tyre vertices must restore bit-for-bit on repair')

  // Full serviceTruck also restores flat tyre completely
  punctureTyre(t,0,0);t.tyres[0][0].bar=0
  place(t)
  assert.ok(measureSlot(t,w0,slot0,false).maxDelta>0.08)
  serviceTruck(t)
  place(t)
  assert.equal(measureSlot(t,w0,slot0,false).maxDelta,0,'serviceTruck() must restore tyre shape completely')
  assert.equal(measureSlot(t,w0,slot0,true).maxDelta,0)
 }
 console.log('7. Targeted tyre repair & full service exact shape restoration passed (Eicher + Volvo)')
}

for(const v of [false,true]){
 const t=buildTruck(v),w=t.wheels[0],slot=w.tyreSlots[0]
 t.tyres[0][0].punctured=true
 t.tyres[0][0].bar=0
 for(const angle of [0,1.3,Math.PI]){
  w.phase=w.spin.rotation.x=angle
  place(t)
  t.root.updateMatrixWorld(true)
  const hub=w.pivot.getWorldPosition(new T.Vector3()),point=new T.Vector3()
  for(const list of [slot.meshes,slot.lowMeshes]){
   let bottom=0,top=0
   for(const entry of list){
    const pos=entry.geo.attributes.position.array
    for(let k=0;k<pos.length;k+=3){
     point.fromArray(pos,k).applyMatrix4(entry.mesh.matrixWorld)
     const dx=pos[k]-entry.basePos[k]
     if(point.y<0.20 && point.y>0.005)bottom=Math.max(bottom,dx)
     if(point.y>hub.y+0.05)top=Math.max(top,Math.abs(dx))
    }
   }
   assert.ok(bottom>0.03,`Expected outward bulge above road, got ${bottom} m`)
   assert.ok(top<1e-6,`Upper sidewall bulged by ${top} m`)
  }
 }
}
console.log('8. Lower sidewall bulges outward while upper profile stays stable through rotation (both trucks and detail levels) passed')
console.log('All punctured tyre visual deformation tests passed!')
