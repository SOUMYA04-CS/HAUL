// Realistic coolant & diesel leakage, surface-following runoff, directional splashing,
// independent drying, ground leak trails, and bounded volume-preserving dynamic coolant
// reservoir sloshing for Eicher Pro 6048 XP and Volvo FMX D11.
// Reads existing mechanical failure & fluid states without duplicating fluid consumption.

import {T,pi,mat,group,canvas} from './parts.js'
import {getSpec} from './specs.js'
import {isFailureActive,getFailureSeverity} from './failures.js'
import {bridge,locate} from './course.js'

const {abs,min,max,sin,cos,tan,atan,hypot,exp,sqrt}=Math
const clamp=(x,lo,hi)=>min(hi,max(lo,x))
const AMBIENT=32

// Actual rendered fluid colours: rose-pink wet coolant -> pale pinkish-white mineral deposit,
// and dark translucent oily diesel (never opaque yellow or artificial sticker bars).
export const COOLANT_COLOR=0xdc727d
export const COOLANT_DRIED_COLOR=0xf3d8df
export const FUEL_COLOR=0x2a231b
export const OIL_COLOR=0x100d0a

// Bounded pre-allocated pools (zero per-frame mesh/geometry allocations)
export const MAX_PARTICLES_PER_FLUID=48
export const MAX_PARTICLES=MAX_PARTICLES_PER_FLUID*2
export const MAX_DECALS=84
export const MAX_GROUND_TRAILS=192
export const MAX_SEIZE_SMOKE=56
export const MAX_SEIZE_OIL_DROPS=28
export const MAX_SEIZE_OIL_FLOW=110
export const MAX_SEIZE_OIL_TRAIL=160
// Seizure smoke envelope: 45 s high-density billowing smoke, then 25 s smooth taper down to zero (0..70 s).
export const SEIZE_SMOKE_HIGH_SEC=45
export const SEIZE_SMOKE_FADE_SEC=25
const FLOW_SEGMENTS=12, FLOW_STREAMS=3

// Inner cavity half-extents of the transparent coolant expansion bottle (strictly inside shell walls)
export const RESERVOIR_HALF_X=0.154
export const RESERVOIR_HALF_Y=0.158
export const RESERVOIR_HALF_Z=0.056
const GRID_X=6,GRID_Z=4

// Precomputed quadrature cell centers for exact numerical volume preservation during sloshing
const VOL_CELLS=[]
for(let i=0;i<GRID_X;i++){
 const cx=-RESERVOIR_HALF_X+(i+.5)*(2*RESERVOIR_HALF_X/GRID_X)
 for(let j=0;j<GRID_Z;j++){
  const cz=-RESERVOIR_HALF_Z+(j+.5)*(2*RESERVOIR_HALF_Z/GRID_Z)
  VOL_CELLS.push([cx,cz])
 }
}

// Outlet hose coupling: near the bottom of the bottle, shared with chassis geometry.
export const COOLANT_OUTLET_OFFSET=Object.freeze([-.198,-.142,-.036])
const eicherReservoir=[-1.037,1.861,2.59],volvoReservoir=[-.92,1.64,2.49]
const outletAt=res=>res.map((n,i)=>n+COOLANT_OUTLET_OFFSET[i])

// Actual component mounting coordinates in truck body-local space (+X right, +Y up, -Z forward, +Z rear)
export const LEAK_ORIGINS={
 eicher:{
  reservoir:eicherReservoir,
  coolant:outletAt(eicherReservoir),
  fuel:[-1.173,.52,(3.56+7.02)/2-.23+.22]
 },
 volvo:{
  reservoir:volvoReservoir,
  coolant:outletAt(volvoReservoir),
  fuel:[-1.173,.52,(3.49+6.04)/2+.18]
 }
}

// Rounded side diesel tank & protective rail dimensions matching dist/chassis.js
export const TANK_OUTER_X=-1.170
export const TANK_FILLET_R=0.095
export const TANK_FILLET_XC=-1.075
export const TANK_FILLET_YC=0.5585
export const TANK_DETACH_PHI=1.38
export const RAIL_OUTER_X=-1.240
export const RAIL_UPPER_Y=0.839
export const RAIL_LOWER_Y=0.451
export const RAIL_HALF_H=0.0415

export const CONTAMINATION_ZONES=[
 'reservoirHousing',
 'batteryTray',
 'cabRear',
 'frontMudguard',
 'secondAxleMudguard',
 'leftFrameRail',
 'fuelTank',
 'underbodyChassis',
 'frontSuspension',
 'mudguardLeft',
 'mudguardRear',
 'bulkhead',
 'cargoFront',
 'cargoRear',
 'tankGuard',
 'tankGuardLower'
]

export function getLeakOrigins(v){
 return v?LEAK_ORIGINS.volvo:LEAK_ORIGINS.eicher
}

function getTankZSpan(t){
 const v=!!t.v
 const axes=t.axes||(v?[1.48,3.49,6.04,7.48]:[1.48,3.56,7.02,8.46,9.90])
 let mid=(axes[1]+axes[2])*.5,w=axes[2]-axes[1]-1.38
 const railMid=mid,railLen=w+.18
 if(!v){mid-=.23;w-=.46}
 return {
  tankMin:mid-w*.5+.04,
  tankMax:mid+w*.5-.04,
  tankMid:mid,
  tankW:w,
  guardMin:railMid-railLen*.5+.05,
  guardMax:railMid+railLen*.5-.05,
  railMid,
  railLen
 }
}

// Map total cooling-system volume (34 L / 40 L) to visible expansion reservoir volume (5.5 L / 6.5 L).
export function computeReservoirLevel(t){
 const spec=getSpec(!!t.v)
 const systemCapacityL=t.coolantCap||spec.coolantCap||34
 const reservoirCapacityL=spec.coolantReservoirCap||(t.v?6.5:5.5)
 const maxFill=spec.coolantReservoirMaxFrac??0.557
 const minFill=spec.coolantReservoirMinFrac??0.212
 const sysFrac=clamp((t.coolant??systemCapacityL)/max(1,systemCapacityL),0,1)
 const targetFill=sysFrac*maxFill
 return {
  systemCapacityL,
  reservoirCapacityL,
  reservoirLiters:targetFill*reservoirCapacityL,
  targetFill,
  minFill,
  maxFill
 }
}

// Measure volume fraction of clipped plane y(x,z) = clamp(y0 + sx*x + sz*z, -HY, +HY) over the cavity.
export function measureLiquidVolumeFrac(y0,sx,sz){
 let sum=0
 const fullH=2*RESERVOIR_HALF_Y
 for(let k=0;k<VOL_CELLS.length;k++){
  const c=VOL_CELLS[k]
  sum+=clamp(y0+sx*c[0]+sz*c[1],-RESERVOIR_HALF_Y,RESERVOIR_HALF_Y)+RESERVOIR_HALF_Y
 }
 return sum/(VOL_CELLS.length*fullH)
}

// Solve plane intercept y0 so clipped liquid volume matches fillFrac exactly (zero allocations).
export function solveLiquidPlaneY0(fillFrac,sx,sz){
 if(fillFrac<=0)return -RESERVOIR_HALF_Y
 if(fillFrac>=1)return RESERVOIR_HALF_Y
 const yMean=-RESERVOIR_HALF_Y+2*RESERVOIR_HALF_Y*fillFrac
 const maxTilt=abs(sx)*RESERVOIR_HALF_X+abs(sz)*RESERVOIR_HALF_Z
 if(yMean-maxTilt>=-RESERVOIR_HALF_Y&&yMean+maxTilt<=RESERVOIR_HALF_Y)return yMean
 let lo=-RESERVOIR_HALF_Y-maxTilt
 let hi=RESERVOIR_HALF_Y+maxTilt
 for(let it=0;it<10;it++){
  const mid=.5*(lo+hi)
  if(measureLiquidVolumeFrac(mid,sx,sz)<fillFrac)lo=mid
  else hi=mid
 }
 return .5*(lo+hi)
}

function emptyZones(){
 const z={}
 for(const name of CONTAMINATION_ZONES){
  z[name]={coolant:0,coolantResidue:0,coolantDryWait:0,fuel:0,fuelDirt:0}
 }
 return z
}

function createParticlePoolData(){
 const list=[]
 for(let i=0;i<MAX_PARTICLES;i++){
  list.push({
   type:i<MAX_PARTICLES_PER_FLUID?'coolant':'fuel',
   active:false,
   mode:'airborne', // 'surface' | 'airborne'
   surfaceId:'',
   isSplash:false,
   lx:0,ly:0,lz:0,
   lvx:0,lvy:0,lvz:0,
   x:0,y:0,z:0,
   vx:0,vy:0,vz:0,
   phi:0,
   railY:0,
   surfSpeed:0,
   trailDist:0,
   streamIdx:0,
   life:0,
   maxLife:1,
   radius:0.011,
   mesh:null
  })
 }
 return list
}

function createDecalPoolData(){
 const list=[]
 for(let i=0;i<MAX_DECALS;i++){
  list.push({
   id:i,
   active:false,
   type:'coolant',
   surfaceId:'',
   lx:0,ly:0,lz:0,
   rx:0,ry:0,rz:0,
   roll:0,
   wetness:0,
   residue:0,
   dirt:0,
   dryWait:0, // seconds since this individual stain last received fresh coolant
   radiusW:0.06,
   radiusH:0.10,
   variant:0,
   isStreak:false,
   mergeCount:0,
   age:0,
   mesh:null,
   mat:null
  })
 }
 return list
}

export function getSeizureSmokeDensity(ageSec){
 if(!(ageSec>=0))return 0
 if(ageSec<=SEIZE_SMOKE_HIGH_SEC)return 1
 const u=(ageSec-SEIZE_SMOKE_HIGH_SEC)/SEIZE_SMOKE_FADE_SEC
 if(u>=1)return 0
 return 1-u*u*(3-2*u)
}

function createSeizeSmokePoolData(){
 return Array.from({length:MAX_SEIZE_SMOKE},()=>({
  active:false,x:0,y:-20,z:0,vx:0,vy:0,vz:0,
  life:0,maxLife:2.4,baseScale:.16,maxScale:.92,shade:.18,phase:0,density:1,
  mesh:null,mat:null
 }))
}

function createSeizeOilDropPoolData(){
 return Array.from({length:MAX_SEIZE_OIL_DROPS},()=>({
  active:false,x:0,y:-20,z:0,vx:0,vy:0,vz:0,
  life:0,maxLife:1.2,radius:.024,mesh:null
 }))
}

function createSeizeOilFlowPoolData(){
 return Array.from({length:MAX_SEIZE_OIL_FLOW},()=>({
  active:false,x:0,y:-20,z:0,vx:0,vz:0,
  width:.26,len:.32,yaw:0,nx:0,ny:1,nz:0,
  age:0,maxAge:55,flowing:false,opacity:0,
  mesh:null,mat:null,core:null
 }))
}

function createSeizeOilTrailPoolData(){
 const list=[]
 for(let i=0;i<MAX_SEIZE_OIL_TRAIL;i++){
  list.push({
   id:i,active:false,serial:0,
   wx:0,wy:-20,wz:0,dx:0,dz:1,
   pitch:0,yaw:0,width:.34,length:.30,
   opacity:0,age:0,
   mesh:null,mat:null,core:null
  })
 }
 return list
}

// Compute exact 3D ground height, slope gradient (dhdx, dhdz), downhill flow unit vector
// and unit surface normal at world (wx, wz) so spilled engine oil flows & tilts strictly
// according to the angle of the road / ramp surface.
export function sampleSurfaceSlope(t,wx,wz,mode){
 const m=mode||t?._surfaceMode||'town'
 const yaw=t?.yaw||0,tx=t?.x||0,tz=t?.z||0,baseY=t?.root?.position?.y||0
 let y=0,dhdx=0,dhdz=0
 const eps=.35
 const roadH=(x,z)=>{
  if(t?.ride?.link&&t.ride.heightAt)return t.ride.heightAt(x,z)
  if(m==='town'&&abs(locate(x,z).offset)<10)return bridge(-z,x)
  return 0
 }
 const h0=roadH(wx,wz)
 const hxP=roadH(wx+eps,wz),hxM=roadH(wx-eps,wz)
 const hzP=roadH(wx,wz+eps),hzM=roadH(wx,wz-eps)
 const gdx=(hxP-hxM)/(2*eps),gdz=(hzP-hzM)/(2*eps)
 if(hypot(gdx,gdz)>.002||h0>.001){
  y=h0;dhdx=gdx;dhdz=gdz
 }else if(abs(t?.grade||0)>.001){
  const gr=t.grade
  dhdx=-sin(yaw)*gr
  dhdz=-cos(yaw)*gr
  y=baseY+(-(wx-tx)*sin(yaw)-(wz-tz)*cos(yaw))*gr
 }else{
  y=t?.ride?.heightAt?t.ride.heightAt(wx,wz):baseY
 }
 const slopeMag=hypot(dhdx,dhdz)
 const downX=slopeMag>1e-5?-dhdx/slopeMag:0
 const downZ=slopeMag>1e-5?-dhdz/slopeMag:0
 const invN=1/sqrt(dhdx*dhdx+1+dhdz*dhdz)
 return {y,dhdx,dhdz,slopeMag,downX,downZ,nx:-dhdx*invN,ny:invN,nz:-dhdz*invN}
}

function createGroundTrailPoolData(){
 const list=[]
 for(let i=0;i<MAX_GROUND_TRAILS;i++){
  list.push({
   id:i,
   active:false,
   type:'fuel',
   wx:0,wy:0.014,wz:0,
   yaw:0,pitch:0,
   length:0.32,
   width:0.12,
   opacity:0,
   age:0,
   mesh:null,
   mat:null
  })
 }
 return list
}

let globalEventSeq=1

export function initFluidState(v){
 const spec=getSpec(!!v)
 const maxFill=spec.coolantReservoirMaxFrac??0.557
 const minFill=spec.coolantReservoirMinFrac??0.212
 const resCap=spec.coolantReservoirCap||(v?6.5:5.5)
 const sysCap=spec.coolantCap||(v?40:34)
 const y0=-RESERVOIR_HALF_Y+2*RESERVOIR_HALF_Y*maxFill
 return {
  coolantLeakRateLps:0,
  fuelLeakRateLps:0,
  coolantReservoir:{
   systemCapacityL:sysCap,
   reservoirCapacityL:resCap,
   reservoirLiters:maxFill*resCap,
   targetFill:maxFill,
   displayFill:maxFill,
   fillFrac:maxFill,
   minFill,
   maxFill,
   slopeX:0,
   slopeZ:0,
   velX:0,
   velZ:0,
   surfaceY0:y0,
   volumeFrac:maxFill,
   minVertexY:-RESERVOIR_HALF_Y,
   maxVertexY:y0,
   outOfBounds:false,
   _prevRideVy:0,
   _vibPhase:0
  },
  fluidState:{
   zones:emptyZones(),
   particles:createParticlePoolData(),
   decals:createDecalPoolData(),
   groundTrails:createGroundTrailPoolData(),
   seizeSmoke:createSeizeSmokePoolData(),
   seizeOilDrops:createSeizeOilDropPoolData(),
   seizeOilFlow:createSeizeOilFlowPoolData(),
   seizeOilTrail:createSeizeOilTrailPoolData(),
   seizeOilPool:{amount:0,radius:0,wx:0,wy:0,wz:0,nx:0,ny:1,nz:0,flowYaw:0,stretch:1,active:false},
   seizeOriginPool:{amount:0,radius:0,wx:0,wy:0,wz:0,nx:0,ny:1,nz:0,flowYaw:0,stretch:1,active:false},
   lastTrailOil:{x:1e9,z:1e9,open:null,serial:0},
   seizeSmokeAccum:0,
   seizeOilDropAccum:0,
   seizeOilFlowAccum:0,
   seizeSmokeCursor:0,
   seizeOilDropCursor:0,
   seizeOilFlowCursor:0,
   seizeOilTrailCursor:0,
   seizeSmokeAge:0,
   seizeSmokeDensity:0,
   seizeSmokeMuted:false,
   seizeSmokeEmitted:0,
   seizeOilEmitted:0,
   activeSeizeSmoke:0,
   activeSeizeOilDrops:0,
   activeSeizeOilFlow:0,
   activeSeizeOilTrail:0,
   puddle:{coolant:0,fuel:0,coolantRadius:0,fuelRadius:0,coolantX:0,coolantZ:0,fuelX:0,fuelZ:0,coolantWorld:null,fuelWorld:null},
   coolantEmitAccum:0,
   coolantSplashAccum:0,
   fuelSplashAccum:0,
   fuelRearSplashCount:0,
   fuelEmitAccum:0,
   coolantEmitted:0,
   fuelEmitted:0,
   coolantSurfaceSteps:0,
   fuelSurfaceSteps:0,
   railRunoffSteps:0,
   coolantDetachedCount:0,
   fuelDetachedCount:0,
   collisionHits:0,
   mergedDecalCount:0,
   tyreSplashCount:0,
   blockedCount:0,
   sprayDistanceM:0,
   sprayDirZ:1,
   activeDropCount:0,
   activeSurfaceCount:0,
   activeDecalCount:0,
   activeTrailCount:0,
   activeVisuals:false,
   camDist:0,
   flowTime:0,
   washRemaining:0,
   washTotal:0,
   coolCursor:0,
   fuelCursor:0,
   trailCursor:0,
   lastTrailFuel:{x:1e9,z:1e9},
   wasCoolActive:false,
   wasFuelActive:false,
   coolEvent:null,
   fuelEvent:null,
   _deterministicSeed:null,
   _rng:(Math.imul(globalEventSeq++,2654435761)>>>0)||1234567
  }
 }
}

// Re-attach pre-allocated Three.js scene meshes after resetVehicle() replaces t.fluidState.
// Without this, Object.assign(t, reset(...)) leaves .mesh/.mat null on all pool arrays!
function rebindFluidVisuals(t){
 const vis=t?._fluidVisuals,fs=t?.fluidState
 if(!vis||!fs)return
 if(vis.particleMeshes&&fs.particles&&fs.particles[0]?.mesh!==vis.particleMeshes[0]){
  for(let i=0;i<MAX_PARTICLES;i++){
   const p=fs.particles[i],m=vis.particleMeshes[i]
   if(p&&m){p.mesh=m;if(!p.active)m.visible=false}
  }
  vis.pool=fs.particles
 }
 if(vis.decalMeshes&&fs.decals&&fs.decals[0]?.mesh!==vis.decalMeshes[0]?.mesh){
  for(let i=0;i<MAX_DECALS;i++){
   const d=fs.decals[i],h=vis.decalMeshes[i]
   if(d&&h){d.mesh=h.mesh;d.mat=h.mat;if(!d.active)h.mesh.visible=false}
  }
  vis.decals=fs.decals
 }
 if(vis.groundTrailMeshes&&fs.groundTrails&&fs.groundTrails[0]?.mesh!==vis.groundTrailMeshes[0]?.mesh){
  for(let i=0;i<MAX_GROUND_TRAILS;i++){
   const tr=fs.groundTrails[i],h=vis.groundTrailMeshes[i]
   if(tr&&h){tr.mesh=h.mesh;tr.mat=h.mat;tr.core=h.core;if(!tr.active){h.mesh.visible=false;h.core.visible=false}}
  }
  vis.groundTrails=fs.groundTrails
 }
 if(vis.seizeSmokeMeshes&&fs.seizeSmoke&&fs.seizeSmoke[0]?.mesh!==vis.seizeSmokeMeshes[0]?.mesh){
  for(let i=0;i<MAX_SEIZE_SMOKE;i++){
   const p=fs.seizeSmoke[i],h=vis.seizeSmokeMeshes[i]
   if(p&&h){p.mesh=h.mesh;p.mat=h.mat;if(!p.active)h.mesh.visible=false}
  }
  vis.seizeSmoke=fs.seizeSmoke
 }
 if(vis.seizeOilDropMeshes&&fs.seizeOilDrops&&fs.seizeOilDrops[0]?.mesh!==vis.seizeOilDropMeshes[0]){
  for(let i=0;i<MAX_SEIZE_OIL_DROPS;i++){
   const d=fs.seizeOilDrops[i],m=vis.seizeOilDropMeshes[i]
   if(d&&m){d.mesh=m;if(!d.active)m.visible=false}
  }
  vis.seizeOilDrops=fs.seizeOilDrops
 }
 if(vis.seizeOilFlowMeshes&&fs.seizeOilFlow&&fs.seizeOilFlow[0]?.mesh!==vis.seizeOilFlowMeshes[0]?.mesh){
  for(let i=0;i<MAX_SEIZE_OIL_FLOW;i++){
   const o=fs.seizeOilFlow[i],h=vis.seizeOilFlowMeshes[i]
   if(o&&h){o.mesh=h.mesh;o.mat=h.mat;o.core=h.core;if(!o.active){h.mesh.visible=false;h.core.visible=false}}
  }
  vis.seizeOilFlow=fs.seizeOilFlow
 }
 if(vis.seizeOilTrailMeshes&&fs.seizeOilTrail&&fs.seizeOilTrail[0]?.mesh!==vis.seizeOilTrailMeshes[0]?.mesh){
  for(let i=0;i<MAX_SEIZE_OIL_TRAIL;i++){
   const tr=fs.seizeOilTrail[i],h=vis.seizeOilTrailMeshes[i]
   if(tr&&h){tr.mesh=h.mesh;tr.mat=h.mat;tr.core=h.core;if(!tr.active){h.mesh.visible=false;h.core.visible=false}}
  }
  vis.seizeOilTrail=fs.seizeOilTrail
 }
}

function ensureFluidState(t){
 if(!t.coolantReservoir||!t.fluidState){
  const init=initFluidState(!!t.v)
  if(!t.coolantReservoir)t.coolantReservoir=init.coolantReservoir
  if(!t.fluidState)t.fluidState=init.fluidState
 }
 const fs=t.fluidState
 if(!Array.isArray(fs.particles))fs.particles=createParticlePoolData()
 if(!Array.isArray(fs.decals))fs.decals=createDecalPoolData()
 if(!Array.isArray(fs.groundTrails))fs.groundTrails=createGroundTrailPoolData()
 if(!fs.lastTrailFuel)fs.lastTrailFuel={x:1e9,z:1e9}
 if(!Array.isArray(fs.seizeSmoke))fs.seizeSmoke=createSeizeSmokePoolData()
 if(!Array.isArray(fs.seizeOilDrops))fs.seizeOilDrops=createSeizeOilDropPoolData()
 if(!Array.isArray(fs.seizeOilFlow))fs.seizeOilFlow=createSeizeOilFlowPoolData()
 if(!Array.isArray(fs.seizeOilTrail))fs.seizeOilTrail=createSeizeOilTrailPoolData()
 if(!fs.seizeOilPool)fs.seizeOilPool={amount:0,radius:0,wx:0,wy:0,wz:0,nx:0,ny:1,nz:0,flowYaw:0,stretch:1,active:false}
 if(!fs.seizeOriginPool)fs.seizeOriginPool={amount:0,radius:0,wx:0,wy:0,wz:0,nx:0,ny:1,nz:0,flowYaw:0,stretch:1,active:false}
 if(!fs.lastTrailOil)fs.lastTrailOil={x:1e9,z:1e9,open:null,serial:0}
 rebindFluidVisuals(t)
 for(const name of CONTAMINATION_ZONES){
  if(!fs.zones[name]){
   fs.zones[name]={coolant:0,coolantResidue:0,coolantDryWait:0,fuel:0,fuelDirt:0}
  }else{
   if(typeof fs.zones[name].coolantResidue!=='number')fs.zones[name].coolantResidue=0
   if(typeof fs.zones[name].coolantDryWait!=='number')fs.zones[name].coolantDryWait=0
   if(typeof fs.zones[name].fuelDirt!=='number')fs.zones[name].fuelDirt=0
  }
 }
}

function nextRand(fs){
 fs._rng=(Math.imul(fs._rng,1664525)+1013904223)>>>0
 return fs._rng/4294967296
}

// Create a fresh randomized per-event leakage profile so each independent leak produces unique
// leak origins, runoff paths, splash distributions and stain variants within real component bounds.
function startLeakEvent(t,type){
 const fs=t.fluidState
 const fixed=fs._deterministicSeed
 const seq=fixed!=null?fixed:globalEventSeq++
 const mix=fixed!=null?(fixed^(type==='coolant'?0x51a3:0x9e37)):(seq^((fs._rng>>>3)||1))
 const seed=(Math.imul(mix,2654435761)+1013904223)>>>0
 let s=seed||987654321
 const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
 const origins=getLeakOrigins(!!t.v)
 const streams=[]
 if(type==='coolant'){
  const res=origins.reservoir,out=origins.coolant
  // Stream 0: anchored near the corrected lower coolant outlet & hose elbow
  streams.push({
   surfaceId:'coolantHose',
   lx:out[0]+(rnd()-.5)*.010,
   ly:out[1]+(rnd()-.5)*.008,
   lz:out[2]+(rnd()-.5)*.012,
   driftZ:(rnd()-.5)*.018,
   scale:.85+rnd()*.35,
   variant:Math.floor(rnd()*4)
  })
  // Streams 1-2: randomized pink streaks flowing down the translucent outer reservoir wall
  for(let k=0;k<2;k++){
   streams.push({
    surfaceId:'reservoirWall',
    lx:res[0]-.171,
    ly:res[1]-.01-rnd()*.08,
    lz:res[2]+(rnd()-.5)*.085,
    driftZ:(rnd()-.5)*.014,
    scale:.8+rnd()*.4,
    variant:Math.floor(rnd()*4)
   })
  }
  fs.coolEvent={id:seq,seed,streams,sprayBias:(rnd()-.5)*.32,rotBase:(rnd()-.5)*.45}
 }else{
  const span=getTankZSpan(t)
  // Randomized physically valid diesel leakage point on the curved tank wall, with 2 secondary weep trails
  const baseZ=span.tankMin+.14+rnd()*max(.1,span.tankMax-span.tankMin-.28)
  const baseY=.64+rnd()*.20
  for(let k=0;k<3;k++){
   const zOff=k===0?0:(k===1?(.08+rnd()*.16):-(.08+rnd()*.16))
   const lz=clamp(baseZ+zOff,span.tankMin+.06,span.tankMax-.06)
   const ly=clamp(baseY+(k===0?0:(rnd()-.5)*.08),.58,.86)
   streams.push({
    surfaceId:'fuelTankWall',
    lx:TANK_OUTER_X,
    ly,
    lz,
    driftZ:(rnd()-.5)*.016,
    scale:.82+rnd()*.42,
    variant:Math.floor(rnd()*4)
   })
  }
  fs.fuelEvent={id:seq,seed,streams,sprayBias:(rnd()-.5)*.30,rotBase:(rnd()-.5)*.40}
 }
}

export function snapCoolantReservoir(t){
 if(!t)return
 ensureFluidState(t)
 const lv=computeReservoirLevel(t)
 const cr=t.coolantReservoir
 cr.systemCapacityL=lv.systemCapacityL
 cr.reservoirCapacityL=lv.reservoirCapacityL
 cr.reservoirLiters=lv.reservoirLiters
 cr.targetFill=lv.targetFill
 cr.displayFill=lv.targetFill
 cr.fillFrac=lv.targetFill
 cr.minFill=lv.minFill
 cr.maxFill=lv.maxFill
 cr.slopeX=0;cr.slopeZ=0;cr.velX=0;cr.velZ=0
 cr.surfaceY0=solveLiquidPlaneY0(cr.displayFill,0,0)
 cr.volumeFrac=measureLiquidVolumeFrac(cr.surfaceY0,0,0)
 cr.minVertexY=-RESERVOIR_HALF_Y
 cr.maxVertexY=cr.displayFill>0?clamp(cr.surfaceY0,-RESERVOIR_HALF_Y,RESERVOIR_HALF_Y):-RESERVOIR_HALF_Y
 cr.outOfBounds=false
 if(t._coolantLiquid)syncLiquidGeometry(t)
}

export function clearFluidParticles(t){
 if(!t)return
 ensureFluidState(t)
 const fs=t.fluidState
 fs.flowTime=0
 fs.activeDropCount=0
 fs.activeSurfaceCount=0
 fs.activeTrailCount=0
 fs.wasCoolActive=false
 fs.wasFuelActive=false
 fs.coolantEmitAccum=0
 fs.fuelEmitAccum=0
 fs.coolantSplashAccum=0
 fs.fuelSplashAccum=0
 fs.puddle.coolant=0
 fs.puddle.fuel=0
 fs.puddle.coolantRadius=0
 fs.puddle.fuelRadius=0
 fs.puddle.coolantX=0;fs.puddle.coolantZ=0
 fs.puddle.fuelX=0;fs.puddle.fuelZ=0
 fs.puddle.coolantWorld=fs.puddle.fuelWorld=null
 fs.lastTrailFuel.x=1e9;fs.lastTrailFuel.z=1e9
 for(const p of fs.particles){
  p.active=false
  if(p.mesh)p.mesh.visible=false
 }
 for(const tr of fs.groundTrails){
  tr.active=false;tr.opacity=0
  if(tr.mesh)tr.mesh.visible=false
  if(tr.core)tr.core.visible=false
 }
 fs.seizeSmokeAccum=0;fs.seizeOilDropAccum=0;fs.seizeOilFlowAccum=0
 fs.activeSeizeSmoke=0;fs.activeSeizeOilDrops=0;fs.activeSeizeOilFlow=0;fs.activeSeizeOilTrail=0
 if(fs.seizeOilPool){fs.seizeOilPool.amount=0;fs.seizeOilPool.radius=0;fs.seizeOilPool.active=false}
 if(fs.seizeOriginPool){fs.seizeOriginPool.amount=0;fs.seizeOriginPool.radius=0;fs.seizeOriginPool.active=false}
 if(fs.lastTrailOil){fs.lastTrailOil.x=1e9;fs.lastTrailOil.z=1e9;fs.lastTrailOil.open=null}
 if(fs.seizeSmoke)for(const p of fs.seizeSmoke){p.active=false;if(p.mesh)p.mesh.visible=false}
 if(fs.seizeOilDrops)for(const d of fs.seizeOilDrops){d.active=false;if(d.mesh)d.mesh.visible=false}
 if(fs.seizeOilFlow)for(const o of fs.seizeOilFlow){o.active=false;o.opacity=0;o.flowing=false;if(o.mesh)o.mesh.visible=false;if(o.core)o.core.visible=false}
 if(fs.seizeOilTrail)for(const tr of fs.seizeOilTrail){tr.active=false;tr.opacity=0;if(tr.mesh)tr.mesh.visible=false;if(tr.core)tr.core.visible=false}
 const vis=t._fluidVisuals
 if(!vis)return
 if(vis.coolantPuddle)vis.coolantPuddle.visible=false
 if(vis.fuelPuddle)vis.fuelPuddle.visible=false
 if(vis.seizeOilPoolMesh)vis.seizeOilPoolMesh.visible=false
 if(vis.seizeOriginPoolMesh)vis.seizeOriginPoolMesh.visible=false
 if(vis.coolLeakSpot)vis.coolLeakSpot.visible=false
 if(vis.fuelLeakSpot)vis.fuelLeakSpot.visible=false
 if(vis.flows)for(const paths of Object.values(vis.flows)){
  for(const path of paths)for(const m of path)m.visible=false
  for(const m of paths.drops)m.visible=false
 }
}

// Suppress active engine-seizure smoke immediately (called when pressing R / resetting a seized truck)
// so no smoke renders after reset until a fresh seizure occurs after repair/service.
export function suppressSeizureSmoke(t){
 if(!t)return
 ensureFluidState(t)
 const fs=t.fluidState
 fs.seizeSmokeMuted=true
 fs.seizeSmokeDensity=0
 fs.seizeSmokeAccum=0
 fs.activeSeizeSmoke=0
 if(fs.seizeSmoke)for(const p of fs.seizeSmoke){p.active=false;if(p.mesh)p.mesh.visible=false}
}

// Start gradual wash cycle (removes wet stains, dried coolant deposits, diesel grime & road dirt smoothly).
export function startTruckWash(t,duration=2.0){
 if(!t)return
 ensureFluidState(t)
 const d=max(.25,Number(duration)||2.0)
 t.fluidState.washRemaining=d
 t.fluidState.washTotal=d
 t.fluidState.activeVisuals=true
}

// Progressive wash step (strength in (0,1]) removes wet stains, dried coolant residue & diesel grime gradually;
// strength >= 1 cleans completely. Never repairs active mechanical leaks.
export function washFluidContamination(t,strength=1,syncMeshes=true){
 if(!t)return
 ensureFluidState(t)
 const amt=clamp(Number(strength)||0,0,1)
 if(amt<=0)return
 const keep=1-amt
 const fs=t.fluidState
 for(const name of CONTAMINATION_ZONES){
  const z=fs.zones[name]
  z.coolant=keep<=.001?0:z.coolant*keep
  z.coolantResidue=keep<=.001?0:z.coolantResidue*max(0,1-amt*.85)
  z.fuel=keep<=.001?0:z.fuel*max(0,1-amt*.90)
  z.fuelDirt=keep<=.001?0:z.fuelDirt*keep
  if(z.coolant<.005)z.coolant=0
  if(z.coolantResidue<.005)z.coolantResidue=0
  if(z.fuel<.005)z.fuel=0
  if(z.fuelDirt<.005)z.fuelDirt=0
  if(z.coolant===0)z.coolantDryWait=0
 }
 let activeDecals=0
 for(const d of fs.decals){
  if(!d.active)continue
  d.wetness=keep<=.001?0:d.wetness*keep
  d.residue=keep<=.001?0:d.residue*max(0,1-amt*.85)
  d.dirt=keep<=.001?0:d.dirt*keep
  if(d.wetness<.01&&d.residue<.01){
   d.active=false;d.wetness=0;d.residue=0;d.dirt=0;d.dryWait=0
   if(d.mesh)d.mesh.visible=false
  }else{
   activeDecals++
  }
 }
 fs.activeDecalCount=activeDecals
 if(typeof t.dirt==='number'&&t.dirt>0){
  t.dirt=keep<=.001?0:max(0,t.dirt*keep)
  if(t.dirt<.005)t.dirt=0
 }
 if(amt>=.99){
  fs.washRemaining=0
  fs.washTotal=0
  clearFluidParticles(t)
 }
 if(syncMeshes&&t._fluidVisuals){syncStainMeshes(t);syncDecalMeshes(t);syncGroundTrailMeshes(t)}
}

// Full fluid-system reset used by Service button: clears all stains, dried deposits,
// diesel contamination, droplets, runoff streams, puddles, ground trails, leak openings,
// particle pools, emission accumulators and event states for ONLY this truck.
export function resetFluidSystems(t){
 if(!t)return
 ensureFluidState(t)
 t.coolantLeakRateLps=0
 t.fuelLeakRateLps=0
 const fs=t.fluidState
 fs.coolEvent=null
 fs.fuelEvent=null
 fs.wasCoolActive=false
 fs.wasFuelActive=false
 fs.coolantEmitAccum=0
 fs.fuelEmitAccum=0
 fs.coolantSplashAccum=0
 fs.fuelSplashAccum=0
 fs.coolCursor=0
 fs.fuelCursor=0
 fs.trailCursor=0
 fs.seizeSmokeCursor=0;fs.seizeOilDropCursor=0;fs.seizeOilFlowCursor=0;fs.seizeOilTrailCursor=0
 fs.seizeSmokeAge=0;fs.seizeSmokeDensity=0;fs.seizeSmokeMuted=false
 fs.seizeSmokeEmitted=0;fs.seizeOilEmitted=0
 clearFluidParticles(t)
 fs.washRemaining=0
 fs.washTotal=0
 fs.sprayDistanceM=0
 fs.activeVisuals=false
 washFluidContamination(t,1)
 snapCoolantReservoir(t)
}

export function cleanFluidContamination(t){
 resetFluidSystems(t)
}

export function extractFluidContamination(t){
 if(!t?.fluidState?.zones)return null
 const out={}
 for(const name of CONTAMINATION_ZONES){
  const z=t.fluidState.zones[name]
  if(z&&(z.coolant>.001||z.coolantResidue>.001||z.fuel>.001||z.fuelDirt>.001)){
   const rec={coolant:+z.coolant.toFixed(4),fuel:+z.fuel.toFixed(4)}
   if(z.coolantResidue>.001)rec.coolantResidue=+z.coolantResidue.toFixed(4)
   if(z.fuelDirt>.001)rec.fuelDirt=+z.fuelDirt.toFixed(4)
   out[name]=rec
  }
 }
 const decals=[]
 for(const d of t.fluidState.decals||[]){
  if(!d.active)continue
  decals.push({
   t:d.type==='fuel'?'f':'c',
   s:d.surfaceId,
   p:[+d.lx.toFixed(3),+d.ly.toFixed(3),+d.lz.toFixed(3)],
   r:[+d.rx.toFixed(3),+d.ry.toFixed(3),+d.rz.toFixed(3),+d.roll.toFixed(3)],
   w:+d.wetness.toFixed(3),
   q:+d.residue.toFixed(3),
   g:+d.dirt.toFixed(3),
   sz:[+d.radiusW.toFixed(3),+d.radiusH.toFixed(3)],
   v:d.variant|0,
   k:d.isStreak?1:0
  })
 }
 if(decals.length)out._decals=decals
 return out
}

export function applyFluidContamination(t,raw){
 if(!t)return
 ensureFluidState(t)
 const fs=t.fluidState
 for(const name of CONTAMINATION_ZONES){
  const src=raw&&typeof raw==='object'?raw[name]:null
  fs.zones[name].coolant=clamp(Number(src?.coolant)||0,0,1)
  fs.zones[name].coolantResidue=clamp(Number(src?.coolantResidue)||0,0,1)
  fs.zones[name].coolantDryWait=0
  fs.zones[name].fuel=clamp(Number(src?.fuel)||0,0,1)
  fs.zones[name].fuelDirt=clamp(Number(src?.fuelDirt)||0,0,1)
 }
 for(const d of fs.decals){
  d.active=false;d.wetness=0;d.residue=0;d.dirt=0;d.dryWait=0
  if(d.mesh)d.mesh.visible=false
 }
 let count=0
 if(raw&&Array.isArray(raw._decals)){
  const lim=min(raw._decals.length,MAX_DECALS)
  for(let i=0;i<lim;i++){
   const src=raw._decals[i]
   if(!src||typeof src!=='object'||!Array.isArray(src.p)||src.p.length<3)continue
   const d=fs.decals[i]
   d.active=true
   d.type=src.t==='f'?'fuel':'coolant'
   d.surfaceId=CONTAMINATION_ZONES.includes(src.s)?src.s:(d.type==='fuel'?'fuelTank':'reservoirHousing')
   d.lx=Number(src.p[0])||0;d.ly=Number(src.p[1])||0;d.lz=Number(src.p[2])||0
   d.rx=Number(src.r?.[0])||0;d.ry=Number(src.r?.[1])||-pi/2;d.rz=Number(src.r?.[2])||0;d.roll=Number(src.r?.[3])||0
   d.wetness=clamp(Number(src.w)||0,0,1)
   d.residue=clamp(Number(src.q)||0,0,1)
   d.dirt=clamp(Number(src.g)||0,0,1)
   d.dryWait=0
   d.radiusW=clamp(Number(src.sz?.[0])||.06,.015,.55)
   d.radiusH=clamp(Number(src.sz?.[1])||.10,.015,.65)
   d.variant=(Number(src.v)||0)&3
   d.isStreak=!!src.k
   d.mergeCount=0
   count++
  }
 }
 fs.activeDecalCount=count
 const coolNow=isFailureActive(t,'coolantLeak')&&(t.coolant??0)>0
 const fuelNow=isFailureActive(t,'fuelLeak')&&(t.fuel??0)>0
 fs.wasCoolActive=coolNow
 fs.wasFuelActive=fuelNow
 if(!coolNow)fs.coolEvent=null
 else if(!fs.coolEvent)startLeakEvent(t,'coolant')
 if(!fuelNow)fs.fuelEvent=null
 else if(!fs.fuelEvent)startLeakEvent(t,'fuel')
 if(t._fluidVisuals){syncStainMeshes(t);syncDecalMeshes(t)}
}

// ============================================================================
// DYNAMIC DECAL DEPOSITION, MERGING, GROUND TRAILS, SURFACE RUNOFF & COLLISIONS
// ============================================================================

function getSurfaceOrientation(surfaceId,phi=0){
 if(surfaceId==='bulkhead')return [0,pi,0]
 if(surfaceId==='mudguardRear')return [0,0,0]
 if(surfaceId==='fuelTank'&&phi>0.02)return [0,-pi/2,phi]
 return [0,-pi/2,0]
}

// Deposit a stain at an actual runoff or impact point; merges into nearby patches on the same
// surface without moving existing stain positions. Resets dryWait on fresh coolant hits.
function depositDecal(t,type,surfaceId,lx,ly,lz,phi,wetAdd,baseW,baseH,isStreak,variantPref){
 const fs=t.fluidState
 const decals=fs.decals
 const mergeDist=isStreak?.11:.20
 const mergeDist2=mergeDist*mergeDist
 const maxW=isStreak?.15:.34
 const maxH=(surfaceId==='tankGuard'||surfaceId==='tankGuardLower')?.075:(isStreak?.26:.40)

 let best=null,bestD2=mergeDist2
 for(let i=0;i<MAX_DECALS;i++){
  const d=decals[i]
  if(!d.active||d.type!==type||d.surfaceId!==surfaceId)continue
  const dx=d.lx-lx,dy=d.ly-ly,dz=d.lz-lz
  const d2=dx*dx+dy*dy+dz*dz
  if(d2<bestD2){bestD2=d2;best=d}
 }
 if(best){
  best.wetness=min(1,best.wetness+wetAdd)
  if(type==='coolant')best.dryWait=0
  best.radiusW=min(maxW,best.radiusW+baseW*.12)
  best.radiusH=min(maxH,best.radiusH+baseH*.14)
  best.mergeCount++
  fs.mergedDecalCount++
  return best
 }

 let slot=null
 for(let i=0;i<MAX_DECALS;i++){
  if(!decals[i].active){slot=decals[i];break}
 }
 if(!slot){
  let minScore=Infinity
  for(let i=0;i<MAX_DECALS;i++){
   const d=decals[i]
   const score=(d.wetness+d.residue*.6)-(d.age*.002)
   if(score<minScore){minScore=score;slot=d}
  }
 }
 const [rx,ry,rz]=getSurfaceOrientation(surfaceId,phi)
 const ev=type==='coolant'?fs.coolEvent:fs.fuelEvent
 const jitterRoll=isStreak?(nextRand(fs)-.5)*.16:(nextRand(fs)-.5)*.95+(ev?.rotBase||0)*.25
 slot.active=true
 slot.type=type
 slot.surfaceId=surfaceId
 slot.lx=lx;slot.ly=ly;slot.lz=lz
 slot.rx=rx;slot.ry=ry;slot.rz=rz
 slot.roll=jitterRoll
 slot.wetness=clamp(wetAdd,.10,1)
 slot.residue=0
 slot.dirt=0
 slot.dryWait=0
 slot.radiusW=min(maxW,baseW*(.82+nextRand(fs)*.36))
 slot.radiusH=min(maxH,baseH*(.82+nextRand(fs)*.36))
 slot.variant=variantPref!=null?(variantPref&3):Math.floor(nextRand(fs)*4)
 slot.isStreak=!!isStreak
 slot.mergeCount=0
 slot.age=0
 let cnt=0
 for(let i=0;i<MAX_DECALS;i++)if(decals[i].active)cnt++
 fs.activeDecalCount=cnt
 return slot
}

// Sample the actual path of the outlet in world coordinates, not a chain of
// vehicle-relative spots. Camera LOD must never interrupt the road trace.
function trackDieselTrail(t,rate){
 const fs=t.fluidState
 rebindFluidVisuals(t)
 const ev=fs.fuelEvent,last=fs.lastTrailFuel
 if(rate<=0||!ev?.streams?.[0]){
  last.x=last.z=1e9;last.open=null
  return
 }
 const mode=t._surfaceMode||'town'
 const st=ev.streams[0],yaw=t.yaw||0
 // Anchor diesel road marking directly beneath the leaking fuel tank's outer bottom edge (x ≈ -1.125)
 const lx=st.lx+.045,lz=st.lz-(t.rear||0)
 const wx=(t.x||0)+lx*cos(yaw)+lz*sin(yaw)
 const wz=(t.z||0)-lx*sin(yaw)+lz*cos(yaw)
 // Ensure an immediate low-width initial road mark right under the fuel tank as soon as diesel leaks (parked or moving!)
 if(!fs.puddle.fuelWorld){
  const s0=sampleSurfaceSlope(t,wx,wz,mode)
  fs.puddle.fuel=max(fs.puddle.fuel,.42)
  fs.puddle.fuelRadius=max(fs.puddle.fuelRadius,.16)
  fs.puddle.fuelWorld={x:wx,y:s0.y+.024,z:wz,yaw,nx:s0.nx,ny:s0.ny,nz:s0.nz}
 }
 const dx=wx-last.x,dz=wz-last.z,dist=hypot(dx,dz)
 // Teleport/reset or start of a new run: never draw a line across the map.
 if(dist>6){last.x=wx;last.z=wz;last.open=null;return}
 // Extend only the unfinished tip. Seal it at each turn or reversal, even
 // at crawling speed. Older marks never follow the truck.
 let tip=fs.groundTrails[last.open]
 if(tip&&tip.active&&tip.type==='fuel'&&tip.serial===last.serial){
  const ax=wx-last.endX,az=wz-last.endZ
  if(ax*tip.dx+az*tip.dz<0||abs(ax*tip.dz-az*tip.dx)>.016){
   last.x=last.endX;last.z=last.endZ;last.open=null
   return trackDieselTrail(t,rate)
  }
 }else tip=null
 if(dist<.001)return
 const cx=(wx+last.x)*.5,cz=(wz+last.z)*.5
 if(!tip){
  tip=fs.groundTrails[fs.trailCursor]
  fs.trailCursor=(fs.trailCursor+1)%MAX_GROUND_TRAILS
  if(!tip.active)fs.activeTrailCount++
  tip.serial=(tip.serial||0)+1
  last.open=tip.id;last.serial=tip.serial
 }
 const tr=tip,idx=tr.id
 tr.dx=dx/dist;tr.dz=dz/dist
 last.endX=wx;last.endZ=wz
 tr.active=true;tr.type='fuel'
 tr.wx=cx;tr.wz=cz
 const y0=t.rolled?0:sampleSurfaceSlope(t,last.x,last.z,mode).y
 const y1=t.rolled?0:sampleSurfaceSlope(t,wx,wz,mode).y
 tr.wy=(y0+y1)*.5+.026
 tr.pitch=-Math.atan2(y1-y0,dist)
 tr.yaw=Math.atan2(dx,dz)
 tr.length=hypot(dist,y1-y0)+.016
 // Sleek, low-width dark diesel trail (nearly half the width of the seized engine-oil trail, crisp on any road)
 tr.width=.138*(1+.045*sin(idx*2.37))
 tr.opacity=.96
 tr.age=0
 if(dist>=.45){last.x=wx;last.z=wz;last.open=null}
}

function allocParticle(fs,type){
 const start=type==='coolant'?0:MAX_PARTICLES_PER_FLUID
 const key=type==='coolant'?'coolCursor':'fuelCursor'
 const idx=start+(fs[key]%MAX_PARTICLES_PER_FLUID)
 fs[key]=(fs[key]+1)%MAX_PARTICLES_PER_FLUID
 return fs.particles[idx]
}

// Spawn a surface-attached runoff particle on the leaking reservoir/hose or curved diesel tank
function spawnSurfaceRunoff(t,type){
 const fs=t.fluidState
 const ev=type==='coolant'?fs.coolEvent:fs.fuelEvent
 if(!ev||!ev.streams.length)return null
 const sIdx=Math.floor(nextRand(fs)*ev.streams.length)
 const st=ev.streams[sIdx]
 const p=allocParticle(fs,type)
 p.active=true
 p.type=type
 p.mode='surface'
 p.surfaceId=st.surfaceId
 p.isSplash=false
 p.streamIdx=sIdx
 p.lx=st.lx+(nextRand(fs)-.5)*.006
 p.ly=st.ly+(nextRand(fs)-.5)*.010
 p.lz=st.lz+(nextRand(fs)-.5)*.016
 p.lvx=0
 p.lvy=type==='coolant'?-.10:-.045
 p.lvz=st.driftZ
 p.vy=p.lvy
 p.phi=0
 p.railY=0
 p.surfSpeed=type==='coolant'?(.18+nextRand(fs)*.09):(.12+nextRand(fs)*.065)
 p.trailDist=0
 p.life=0
 p.maxLife=type==='coolant'?(2.8+nextRand(fs)*1.2):(4.2+nextRand(fs)*1.8)
 p.radius=type==='coolant'?(.008+nextRand(fs)*.0045):(.0095+nextRand(fs)*.005)
 return p
}

// Spawn an airborne droplet or rotating wheel splash in body-local space
function spawnAirborneParticle(t,type,lx,ly,lz,speed,ay,acc,isSplash=false,streamBias=0){
 const fs=t.fluidState
 const p=allocParticle(fs,type)
 const absSpeed=abs(speed)
 const dirSign=speed>=-.05?1:-1
 const airScale=type==='coolant'?.48:.34
 const airVz=absSpeed<.25?0:dirSign*absSpeed*airScale*(.75+.5*nextRand(fs))
 const inertiaZ=clamp((acc||0)*.07,-.6,.6)
 let latX=clamp(-(ay||0)*.10,-1.1,1.1)+(nextRand(fs)-.5)*(type==='coolant'?.14:.09)+streamBias*.12
 if(isSplash)latX+=(nextRand(fs)<.5?-1:1)*(.28+nextRand(fs)*.55)

 p.active=true
 p.type=type
 p.mode='airborne'
 p.surfaceId=''
 p.isSplash=isSplash
 p.lx=lx+(nextRand(fs)-.5)*.024
 p.ly=ly+(nextRand(fs)-.5)*.012
 p.lz=lz+(nextRand(fs)-.5)*.024
 p.lvx=latX
 p.lvy=isSplash?(.95+min(2.1,absSpeed*.11)*(.65+.5*nextRand(fs))):-(type==='coolant'?.16:.09)
 p.lvz=isSplash?(dirSign*absSpeed*.42*(.7+.5*nextRand(fs))):airVz+inertiaZ
 p.vy=p.lvy
 p.life=0
 p.maxLife=isSplash?(.32+.24*nextRand(fs)):(type==='coolant'?(.65+.45*nextRand(fs)):(.75+.55*nextRand(fs)))
 p.radius=isSplash?(type==='coolant'?.0095:.0115):(type==='coolant'?(.0085+nextRand(fs)*.0045):(.010+nextRand(fs)*.0055))
 return p
}

// Simplified truck collision geometry in body-local coordinates:
// blocks solid cab/cargo penetration, routes diesel onto protective side rails for
// rail-following runoff, and deposits stains at actual impact positions on Eicher & Volvo.
export function resolveLocalCollision(t,p,allowDeposit=true){
 const v=!!t.v
 const axes=t.axes||(v?[1.48,3.49,6.04,7.48]:[1.48,3.56,7.02,8.46,9.90])
 const L=t.L||(v?8.91:11.79)
 const R=t.R||(v?.553:.52)
 const span=getTankZSpan(t)
 const cargoX=v?-1.224:-1.250
 const bedStart=v?2.66:2.72
 const fs=t.fluidState
 const ev=p.type==='coolant'?fs.coolEvent:fs.fuelEvent
 const varPref=ev?.streams?.[0]?.variant

 // 1. Battery tray / side equipment box directly beneath coolant reservoir (stationary & reverse coolant)
 const trayZ=v?2.52:2.565
 const trayOuterX=v?-1.202:-1.174
 if(p.type==='coolant'&&p.lz>=trayZ-.28&&p.lz<=trayZ+.28&&p.ly>=.52&&p.ly<=1.19&&p.lx>trayOuterX-.008&&p.lx<-.60){
  if(allowDeposit){
   fs.collisionHits++
   depositDecal(t,'coolant','batteryTray',trayOuterX,clamp(p.ly,.58,1.16),clamp(p.lz,trayZ-.24,trayZ+.24),0,.15,.11,.13,false,varPref)
  }
  // Shed cleanly outside the battery rack outer edge so droplet falls freely to ground
  p.lx=trayOuterX-.018;p.lvx*=.18;p.lvz*=.25;p.lvy=min(p.lvy,-.25)
  return 'batteryTray'
 }

 // 2. Rear portion of cab (reverse coolant splashes on left cab rear wall) & solid cab shell blocking
 const cabOuterX=v?-1.243:-1.194
 if(p.ly>1.24&&p.lz<2.42&&abs(p.lx)<abs(cabOuterX)+.01){
  fs.blockedCount++
  if(p.type==='coolant'&&p.lx<-.95&&p.lz>=1.82&&p.lz<=2.42&&p.ly<=2.25&&allowDeposit){
   fs.collisionHits++
   depositDecal(t,'coolant','cabRear',cabOuterX,clamp(p.ly,1.35,2.10),clamp(p.lz,1.92,2.38),0,.14,.11,.14,false,varPref)
  }
  const dx=abs(cabOuterX)-abs(p.lx),dy=p.ly-1.24,dz=2.42-p.lz
  if(dy<=dx&&dy<=dz)p.ly=1.23
  else if(dz<=dx)p.lz=2.43
  else p.lx=p.lx<0?cabOuterX-.014:-cabOuterX+.014
  p.lvx*=.2;p.lvz*=.2;p.lvy=min(p.lvy,-.2)
  return 'cab'
 }

 // 3. Red front mudguard / wheel arch behind front axle (reverse coolant splashes, flush outside fender)
 const frontMgX=v?-1.276:-1.264
 if(p.type==='coolant'&&p.lz>=axes[0]+.25&&p.lz<=axes[0]+.76&&p.ly>=.82&&p.ly<=1.32&&p.lx>frontMgX-.008&&p.lx<-.88){
  if(allowDeposit){
   fs.collisionHits++
   depositDecal(t,'coolant','frontMudguard',frontMgX,clamp(p.ly,.90,1.24),clamp(p.lz,axes[0]+R+.04,axes[0]+.74),0,.14,.10,.12,false,varPref)
  }
  p.lx=frontMgX-.016;p.lvx*=.15;p.lvz*=.20;p.lvy=min(p.lvy,-.26)
  return 'frontMudguard'
 }

 // 4. Second-axle mudguard / wheel arch (forward coolant splashes, flush outside mudguard)
 const secondMgX=-1.272
 if(p.type==='coolant'&&p.lz>=axes[1]-.48&&p.lz<=axes[1]+.48&&p.ly>=1.10&&p.ly<=1.30&&p.lx>secondMgX-.008&&p.lx<-.82){
  if(allowDeposit){
   fs.collisionHits++
   depositDecal(t,'coolant','secondAxleMudguard',secondMgX,1.185,clamp(p.lz,axes[1]-.40,axes[1]+.36),0,.13,.13,.09,false,varPref)
  }
  p.lx=secondMgX-.016;p.lvx*=.18;p.lvz*=.30;p.lvy=min(p.lvy,-.24)
  return 'secondAxleMudguard'
 }

 // 5. Front cargo bulkhead immediately behind coolant reservoir
 if(p.ly>1.36&&p.ly<2.35&&p.lz>=bedStart-.12&&p.lz<=bedStart+.14&&p.lx>-1.24&&p.lx<-.55){
  if(allowDeposit){
   fs.collisionHits++
   depositDecal(t,p.type,'bulkhead',clamp(p.lx,-1.18,-.60),clamp(p.ly,1.45,2.20),v?2.65:2.655,0,.14,.08,.14,false,varPref)
  }
  p.lz=bedStart-.13
  p.lvz=-abs(p.lvz)*.12;p.lvy=min(p.lvy,-.15)
  return 'bulkhead'
 }

 // 6. Solid cargo bed / left cargo side panel (cargoFront & cargoRear)
 if(p.ly>1.30&&p.lz>bedStart&&abs(p.lx)<abs(cargoX)+.06){
  fs.blockedCount++
  if(p.lx<-.95&&p.ly>1.40&&p.ly<2.35&&allowDeposit){
   fs.collisionHits++
   const frontLimit=v?4.95:5.60
   const surf=p.lz<frontLimit?'cargoFront':'cargoRear'
   depositDecal(t,p.type,surf,cargoX,clamp(p.ly,1.46,2.24),clamp(p.lz,2.85,L-.65),0,.12,.11,.15,false,varPref)
  }
  const dx=abs(cargoX)-abs(p.lx),dy=p.ly-1.30
  if(dy<=dx)p.ly=1.29
  else p.lx=p.lx<0?cargoX-.01:-cargoX+.01
  p.lvx*=.2;p.lvz*=.25;p.lvy=min(p.lvy,-.2)
  return 'cargo'
 }

 // 7. Protective side tank guard rails (upper y=0.839, lower y=0.451):
 // Diesel attaches and flows along the rail before dripping from its lower edge!
 if(p.lz>=span.guardMin&&p.lz<=span.guardMax&&abs(p.lx+1.225)<.085&&(abs(p.ly-RAIL_UPPER_Y)<.045||abs(p.ly-RAIL_LOWER_Y)<.045)){
  const isUpper=abs(p.ly-RAIL_UPPER_Y)<abs(p.ly-RAIL_LOWER_Y)
  const yRail=isUpper?RAIL_UPPER_Y:RAIL_LOWER_Y
  const mgMin=axes[1]+R+.10,mgMax=axes[2]-R-.10
  const railSurf=p.type==='coolant'&&isUpper&&p.lz>=mgMin&&p.lz<=mgMax?'mudguardLeft':(isUpper?'tankGuard':'tankGuardLower')
  if(allowDeposit){
   fs.collisionHits++
   depositDecal(t,p.type,railSurf,RAIL_OUTER_X-.003,yRail,clamp(p.lz,mgMin,mgMax),0,.13,.09,.055,false,varPref)
  }
  if(p.type==='fuel'){
   // Transition to rail-following surface flow so diesel runs along the rail before dripping off its bottom edge
   p.mode='surface'
   p.surfaceId='tankGuardRail'
   p.railY=yRail
   p.lx=RAIL_OUTER_X-.003
   p.ly=yRail+RAIL_HALF_H*.65
   p.surfSpeed=.055+nextRand(fs)*.04
   p.trailDist=0
   p.lvx=0
   p.lvy=-p.surfSpeed
  }else{
   p.lx=RAIL_OUTER_X-.006;p.lvx*=.15;p.lvz*=.35;p.lvy=min(p.lvy,-.22)
  }
  return railSurf
 }

 // 8. Left chassis frame rail / front suspension
 if(p.lx>-0.72&&p.lx<-0.48&&p.ly>.82&&p.ly<1.04&&p.lz>2.4&&p.lz<L-.5){
  if(allowDeposit){
   fs.collisionHits++
   const nearFront=abs(p.lz-axes[1])<.45
   const surf=nearFront?'frontSuspension':(p.type==='fuel'?'underbodyChassis':'leftFrameRail')
   depositDecal(t,p.type,surf,-.593,.932,clamp(p.lz,2.6,L-.6),0,.12,.14,.11,false,varPref)
  }
  p.lvy=min(p.lvy,-.18);p.lvz*=.35
  return 'frame'
 }

 // 9. Rear mudguard / light bracket behind rearmost axle
 if(p.lz>=L-.22&&p.lz<=L+.08&&p.lx>-1.18&&p.lx<-.62&&p.ly>.48&&p.ly<1.05){
  if(allowDeposit){
   fs.collisionHits++
   depositDecal(t,p.type,'mudguardRear',clamp(p.lx,-1.10,-.70),clamp(p.ly,.58,.96),L-.050,0,.14,.12,.10,false,varPref)
  }
  p.active=false
  if(p.mesh)p.mesh.visible=false
  return 'mudguardRear'
 }

 return null
}

// Step all active surface-attached and airborne fluid particles by substep h (<= 1/120 s)
function stepParticles(t,h,coolRate,fuelRate,camDist){
 const fs=t.fluidState
 const origins=getLeakOrigins(!!t.v)
 const res=origins.reservoir
 const span=getTankZSpan(t)
 const speed=t.speed||0,absSpeed=abs(speed)
 const dirSign=speed>=-.05?1:-1
 const acc=t.acc||0,ay=t.ay||0
 const lodScale=camDist>65?0:(camDist>28?.45:1)

 // 1. Emit new surface-attached runoff particles when leaks are active and fluid > 0
 if(coolRate>0&&(t.coolant??0)>0&&lodScale>0){
  const hz=(6.5+coolRate*36)*(1+min(1.2,absSpeed/12))*lodScale
  fs.coolantEmitAccum+=hz*h
  let cap=2
  while(fs.coolantEmitAccum>=1&&cap-->0){
   fs.coolantEmitAccum-=1
   spawnSurfaceRunoff(t,'coolant')
   fs.coolantEmitted++
  }
  if(fs.coolantEmitAccum>3)fs.coolantEmitAccum=3
 }else if(coolRate<=0){
  fs.coolantEmitAccum=0
 }

 if(fuelRate>0&&(t.fuel??0)>0&&lodScale>0){
  const hz=(4.5+fuelRate*32)*(1+min(1.1,absSpeed/12))*lodScale
  fs.fuelEmitAccum+=hz*h
  let cap=2
  while(fs.fuelEmitAccum>=1&&cap-->0){
   fs.fuelEmitAccum-=1
   spawnSurfaceRunoff(t,'fuel')
   fs.fuelEmitted++
  }
  if(fs.fuelEmitAccum>3)fs.fuelEmitAccum=3
 }else if(fuelRate<=0){
  fs.fuelEmitAccum=0
 }

 // 2. Rotating wheel secondary fluid spray (follows actual forward/reverse wheel rotation)
 if(absSpeed>1.5&&lodScale>0){
  for(const type of ['coolant','fuel']){
   const rate=type==='coolant'?coolRate:fuelRate
   const key=type==='coolant'?'coolantSplashAccum':'fuelSplashAccum'
   const wet=type==='coolant'?fs.zones.leftFrameRail.coolant:fs.zones.underbodyChassis.fuel
   if(rate<=0||wet<=.03){fs[key]=0;continue}
   fs[key]=(fs[key]||0)+min(10,absSpeed*(type==='fuel'?.58:.32))*lodScale*h
   let budget=2
   while(fs[key]>=1&&budget-->0){
    fs[key]-=1
    const rear=speed>0&&nextRand(fs)<(type==='fuel'?.72:.45)
    const axle=rear?t.axes.length-1:(speed<0?0:1)
    const wx=-1.26
    const wz=t.axes[axle]+dirSign*.28
    const wy=(t.R||.52)*.78
    spawnAirborneParticle(t,type,wx,wy,wz,speed,ay,acc,true,0)
    fs.tyreSplashCount++
    if(rear&&type==='fuel')fs.fuelRearSplashCount=(fs.fuelRearSplashCount||0)+1
   }
  }
 }else{
  fs.coolantSplashAccum=0
  fs.fuelSplashAccum=0
 }

 // 3. Integrate every active particle (Mode A: surface runoff; Mode B: airborne ballistic + collision)
 let activeDrops=0,activeSurf=0
 const parts=fs.particles
 for(let i=0;i<MAX_PARTICLES;i++){
  const p=parts[i]
  if(!p.active)continue
  p.life+=h
  if(p.life>=p.maxLife){
   p.active=false
   if(p.mesh)p.mesh.visible=false
   continue
  }

  const canDeposit=p.type==='coolant'?coolRate>0:fuelRate>0
  const ev=p.type==='coolant'?fs.coolEvent:fs.fuelEvent
  const stream=ev?.streams?.[p.streamIdx]||ev?.streams?.[0]

  if(p.mode==='surface'){
   activeSurf++
   const inertiaZ=clamp(acc*.010,-.06,.06)
   const airSurfZ=absSpeed<.25?0:dirSign*min(.24,absSpeed*(p.type==='coolant'?.018:.012))

   if(p.surfaceId==='fuelTankWall'){
    fs.fuelSurfaceSteps++
    const slopeG=cos(p.phi)
    const vTerm=p.surfSpeed*slopeG+.028
    const stepD=vTerm*h
    p.lz=clamp(p.lz+(p.lvz+airSurfZ+inertiaZ)*h,span.tankMin,span.tankMax)
    if(p.ly>TANK_FILLET_YC){
     p.ly-=stepD
     p.lx=TANK_OUTER_X
     p.lvy=-vTerm
     if(p.ly<=TANK_FILLET_YC){
      const over=TANK_FILLET_YC-p.ly
      p.phi=over/TANK_FILLET_R
      p.lx=TANK_FILLET_XC-TANK_FILLET_R*cos(p.phi)
      p.ly=TANK_FILLET_YC-TANK_FILLET_R*sin(p.phi)
     }
    }else{
     p.phi+=stepD/TANK_FILLET_R
     p.lx=TANK_FILLET_XC-TANK_FILLET_R*cos(p.phi)
     p.ly=TANK_FILLET_YC-TANK_FILLET_R*sin(p.phi)
     p.lvy=-vTerm*cos(p.phi)
    }
    p.trailDist+=stepD
    if(p.trailDist>=.052&&canDeposit){
     p.trailDist=0
     depositDecal(t,'fuel','fuelTank',p.lx-.003,p.ly,p.lz,p.phi,.14,.052,.095,true,stream?.variant)
    }
    // Check if tank runoff contacts the lower protective rail on its way down (frame-rate-independent rate)
    if(p.ly<=RAIL_LOWER_Y+RAIL_HALF_H&&p.ly>=RAIL_LOWER_Y-RAIL_HALF_H&&p.phi>.85&&nextRand(fs)<(1-exp(-24*h))){
     p.surfaceId='tankGuardRail'
     p.railY=RAIL_LOWER_Y
     p.lx=RAIL_OUTER_X-.003
     p.ly=RAIL_LOWER_Y+RAIL_HALF_H*.4
     p.trailDist=0
     if(canDeposit)depositDecal(t,'fuel','tankGuardLower',p.lx,RAIL_LOWER_Y,p.lz,0,.14,.08,.055,false,stream?.variant)
    }else if(p.phi>=TANK_DETACH_PHI){
     // Detach cleanly at lower curved edge of fuel tank
     p.mode='airborne'
     p.surfaceId=''
     fs.fuelDetachedCount++
     p.lvx=clamp(-ay*.08,-.8,.8)+(nextRand(fs)-.5)*.06
     p.lvy=min(-.08,p.lvy)
     p.lvz=absSpeed<.25?0:dirSign*absSpeed*.38*(.75+.5*nextRand(fs))+clamp(acc*.06,-.5,.5)
     p.life=0
     p.maxLife=.55+nextRand(fs)*.45
    }
   }else if(p.surfaceId==='tankGuardRail'){
    // Diesel flows along the protective side rail before dripping from its lower edge
    fs.fuelSurfaceSteps++
    fs.railRunoffSteps++
    const stepD=p.surfSpeed*h
    p.lx=RAIL_OUTER_X-.003
    p.ly-=stepD*.72
    p.lz=clamp(p.lz+(p.lvz*1.4+airSurfZ*1.3+inertiaZ)*h,span.guardMin,span.guardMax)
    p.lvy=-p.surfSpeed*.72
    p.trailDist+=stepD
    const railZone=p.railY>0.65?'tankGuard':'tankGuardLower'
    if(p.trailDist>=.035&&canDeposit){
     p.trailDist=0
     depositDecal(t,'fuel',railZone,p.lx,clamp(p.ly,p.railY-RAIL_HALF_H+.01,p.railY+RAIL_HALF_H-.01),p.lz,0,.12,.085,.052,false,stream?.variant)
    }
    if(p.ly<=p.railY-RAIL_HALF_H){
     p.mode='airborne'
     p.surfaceId=''
     p.ly=p.railY-RAIL_HALF_H-.016
     fs.fuelDetachedCount++
     p.lvx=clamp(-ay*.08,-.8,.8)+(nextRand(fs)-.5)*.05
     p.lvy=min(-.10,p.lvy)
     p.lvz=absSpeed<.25?0:dirSign*absSpeed*.40*(.75+.5*nextRand(fs))+clamp(acc*.06,-.5,.5)
     p.life=0
     p.maxLife=.55+nextRand(fs)*.45
    }
   }else if(p.surfaceId==='reservoirWall'){
    fs.coolantSurfaceSteps++
    const stepD=p.surfSpeed*h
    p.ly-=stepD
    p.lx=res[0]-.171
    p.lz=clamp(p.lz+(p.lvz+airSurfZ*.5+inertiaZ)*h,res[2]-.062,res[2]+.062)
    p.lvy=-p.surfSpeed
    p.trailDist+=stepD
    if(p.trailDist>=.045&&canDeposit){
     p.trailDist=0
     depositDecal(t,'coolant','reservoirHousing',p.lx-.003,p.ly,p.lz,0,.15,.038,.080,true,stream?.variant)
    }
    if(p.ly<=res[1]-.172){
     p.mode='airborne'
     p.surfaceId=''
     fs.coolantDetachedCount++
     p.lvx=clamp(-ay*.10,-1.0,1.0)+(nextRand(fs)-.5)*.08
     p.lvy=min(-.14,p.lvy)
     p.lvz=absSpeed<.25?((nextRand(fs)-.5)*.05):dirSign*absSpeed*.52*(.75+.5*nextRand(fs))+clamp(acc*.08,-.6,.6)
     p.life=0
     p.maxLife=.68+nextRand(fs)*.45
    }
   }else{
    // 'coolantHose': flows down lower outlet fitting & hose bend before detaching onto battery tray / airflow
    fs.coolantSurfaceSteps++
    const stepD=p.surfSpeed*1.15*h
    p.ly-=stepD
    p.lx-=stepD*.10
    p.lz+=airSurfZ*.3*h
    p.lvy=-p.surfSpeed*1.15
    p.trailDist+=stepD
    if(p.trailDist>=.045&&canDeposit){
     p.trailDist=0
     depositDecal(t,'coolant','reservoirHousing',res[0]-.175,clamp(p.ly,res[1]-.17,res[1]-.05),clamp(p.lz,res[2]-.055,res[2]+.055),0,.14,.04,.075,true,stream?.variant)
    }
    if(p.ly<=res[1]-.235){
     p.mode='airborne'
     p.surfaceId=''
     fs.coolantDetachedCount++
     p.lvx=clamp(-ay*.10,-1.0,1.0)+(nextRand(fs)-.5)*.08
     p.lvy=min(-.16,p.lvy)
     p.lvz=absSpeed<.25?((nextRand(fs)-.5)*.06):dirSign*absSpeed*.55*(.75+.5*nextRand(fs))+clamp(acc*.08,-.6,.6)
     p.life=0
     p.maxLife=.68+nextRand(fs)*.45
    }
   }
  }else{
   // Mode B: Airborne droplet in truck-local space with gravity, relative airflow & component collisions
   const drag=p.type==='coolant'?1.55:.85
   const airTargetZ=absSpeed<.25?0:dirSign*absSpeed*(p.type==='coolant'?.64:.46)
   p.lvz+=(airTargetZ-p.lvz)*(1-exp(-drag*h))+clamp(acc*.18,-1.5,1.5)*h
   p.lvx+=(-p.lvx*(drag*.65)-clamp(ay*.22,-2.2,2.2))*h
   p.lvy-=9.81*h

   p.lx+=p.lvx*h
   p.ly+=p.lvy*h
   p.lz+=p.lvz*h

   resolveLocalCollision(t,p,canDeposit)

   if(p.ly<=.015){
    if(canDeposit){
     if(absSpeed<.35){
      if(p.type==='coolant'){
       fs.puddle.coolantX=p.lx;fs.puddle.coolantZ=p.lz
      }else{
       fs.puddle.fuelX=p.lx;fs.puddle.fuelZ=p.lz
      }
     }
    }
    p.active=false
    if(p.mesh)p.mesh.visible=false
    continue
   }
  }

  p.vy=p.lvy
  activeDrops++
 }
 fs.activeDropCount=activeDrops
 fs.activeSurfaceCount=activeSurf
}

// Fixed-substep contamination, independent drying, diesel grime, puddles & gradual wash integration.
function stepContamination(t,h,spec,coolRate,fuelRate){
 const fs=t.fluidState
 const speed=t.speed||0
 const absSpeed=abs(speed)
 const moveFrac=clamp((absSpeed-.25)/18,0,1)
 const highSpeedFrac=clamp((absSpeed-4)/18,0,1)
 fs.sprayDirZ=speed>=-.05?1:-1
 fs.sprayDistanceM=absSpeed<.25?0:(.35+absSpeed*.22)

 const z=fs.zones
 const coolIntensity=coolRate>0?clamp(coolRate/max(.05,spec.coolantLeakMaxLps??.18),0.1,1.6):0
 const fuelIntensity=fuelRate>0?clamp(fuelRate/max(.05,spec.fuelLeakMaxLps??.18),0.1,1.6):0
 const hitCoolZone=(name,amount)=>{
  if(amount<=0)return
  z[name].coolant=min(1,z[name].coolant+amount)
  z[name].coolantDryWait=0
 }

 for(const name of CONTAMINATION_ZONES){
  if(z[name].coolant>0)z[name].coolantDryWait+=h
 }

 if(coolIntensity>0){
  hitCoolZone('reservoirHousing',h*coolIntensity*.24)
  hitCoolZone('bulkhead',h*coolIntensity*.30)
  hitCoolZone('leftFrameRail',h*coolIntensity*(.055+.085*moveFrac))
  if(absSpeed<.35){
   hitCoolZone('batteryTray',h*coolIntensity*.28)
   if(fs.puddle.coolant<=.01)fs.puddle.coolantWorld=null
   fs.puddle.coolant=min(1,fs.puddle.coolant+h*coolIntensity*.09)
   fs.puddle.coolantRadius=.08+.30*sqrt(fs.puddle.coolant)
  }else if(speed>.3){
   hitCoolZone('cargoFront',h*coolIntensity*(.15+.42*moveFrac))
   hitCoolZone('secondAxleMudguard',h*coolIntensity*(.10+.28*moveFrac))
   hitCoolZone('frontSuspension',h*coolIntensity*.05*moveFrac)
   hitCoolZone('mudguardLeft',h*coolIntensity*(.04+.09*moveFrac))
   if(highSpeedFrac>0){
    hitCoolZone('cargoRear',h*coolIntensity*.30*highSpeedFrac)
    hitCoolZone('mudguardRear',h*coolIntensity*.065*highSpeedFrac)
   }
  }else if(speed<-.3){
   const revFrac=clamp((absSpeed-.25)/10,0,1)
   hitCoolZone('cabRear',h*coolIntensity*(.16+.34*revFrac))
   hitCoolZone('frontMudguard',h*coolIntensity*(.12+.28*revFrac))
   hitCoolZone('batteryTray',h*coolIntensity*(.14+.16*revFrac))
  }
 }else if(fs.puddle.coolant>0){
  fs.puddle.coolant=max(0,fs.puddle.coolant-.008*h)
  fs.puddle.coolantRadius=fs.puddle.coolant>0?.08+.30*sqrt(fs.puddle.coolant):0
 }

 const dryRate=.022+.006*absSpeed
 let anyDrying=false
 for(const name of CONTAMINATION_ZONES){
  const zn=z[name]
  if(zn.coolant>0&&(coolIntensity<=0||zn.coolantDryWait>1.5)){
   const prev=zn.coolant
   zn.coolant=max(0,prev-dryRate*h)
   zn.coolantResidue=min(.85,zn.coolantResidue+(prev-zn.coolant)*.72)
   anyDrying=true
  }
 }

 if(fuelIntensity>0){
  z.fuelTank.fuel=min(1,z.fuelTank.fuel+h*fuelIntensity*.34)
  z.tankGuard.fuel=min(1,z.tankGuard.fuel+h*fuelIntensity*.24)
  z.tankGuardLower.fuel=min(1,z.tankGuardLower.fuel+h*fuelIntensity*.20)
  z.underbodyChassis.fuel=min(1,z.underbodyChassis.fuel+h*fuelIntensity*(.04+.09*moveFrac))
  if(speed>.3){
   z.cargoFront.fuel=min(1,z.cargoFront.fuel+h*fuelIntensity*.18*moveFrac)
   z.cargoRear.fuel=min(1,z.cargoRear.fuel+h*fuelIntensity*(.21*moveFrac+.26*highSpeedFrac))
   z.frontSuspension.fuel=min(1,z.frontSuspension.fuel+h*fuelIntensity*.06*moveFrac)
   z.mudguardLeft.fuel=min(1,z.mudguardLeft.fuel+h*fuelIntensity*.035*moveFrac)
   z.mudguardRear.fuel=min(1,z.mudguardRear.fuel+h*fuelIntensity*.20*max(moveFrac,highSpeedFrac))
  }else if(speed<-.3){
   const revFrac=clamp((absSpeed-.25)/10,0,1)
   z.frontSuspension.fuel=min(1,z.frontSuspension.fuel+h*fuelIntensity*.10*revFrac)
   z.secondAxleMudguard.fuel=min(1,z.secondAxleMudguard.fuel+h*fuelIntensity*.16*revFrac)
  }
  if(absSpeed<.35){
   if(fs.puddle.fuel<=.01)fs.puddle.fuelWorld=null
   fs.puddle.fuel=min(1,fs.puddle.fuel+h*fuelIntensity*.075)
   fs.puddle.fuelRadius=.07+.28*sqrt(fs.puddle.fuel)
  }
 }

 const dirtRate=(.0025+.014*moveFrac)*(.35+.65*(t.dirt||.25))
 for(const name of CONTAMINATION_ZONES){
  if(z[name].fuel>.02){
   z[name].fuelDirt=min(z[name].fuel,z[name].fuelDirt+h*dirtRate)
  }
 }

 for(let i=0;i<MAX_DECALS;i++){
  const d=fs.decals[i]
  if(!d.active)continue
  d.age+=h
  if(d.type==='coolant'){
   d.dryWait+=h
   if(d.wetness>0&&(coolRate<=0||d.dryWait>1.5)){
    const prev=d.wetness
    d.wetness=max(0,prev-dryRate*h)
    d.residue=min(.82,d.residue+(prev-d.wetness)*.75)
    anyDrying=true
   }
  }else if(d.wetness>.02){
   d.dirt=min(d.wetness,d.dirt+h*dirtRate)
  }
 }

 if(fs.washRemaining>0){
  fs.washRemaining=max(0,fs.washRemaining-h)
  const kWash=3.2/max(.25,fs.washTotal||2.0)
  const stepAmt=fs.washRemaining<=1e-4?1:(1-exp(-kWash*h))
  washFluidContamination(t,stepAmt,false)
 }

 if(absSpeed>=.6){
  if(fs.puddle.coolant>0){
   fs.puddle.coolant=max(0,fs.puddle.coolant-h*.45)
   fs.puddle.coolantRadius=fs.puddle.coolant>0?.08+.30*sqrt(fs.puddle.coolant):0
  }
  if(fs.puddle.fuel>0){
   fs.puddle.fuel=max(0,fs.puddle.fuel-h*.35)
   fs.puddle.fuelRadius=fs.puddle.fuel>0?.07+.28*sqrt(fs.puddle.fuel):0
  }
 }
 return anyDrying
}

// Frame-rate-independent simulation of coolant reservoir level, damped sloshing,
// surface runoff, airborne droplets, directional splashes, and independent drying.
const _seizePt=new T.Vector3()
function isDescendantOf(obj,root){
 for(let cur=obj;cur;cur=cur.parent)if(cur===root)return true
 return false
}
function bodyToWorld(t,lx,ly,lz,out){
 const vis=t._fluidVisuals
 if(vis?.body&&t.root&&isDescendantOf(vis.body,t.root)){
  t.root.position.x=t.x||0;t.root.position.z=t.z||0
  t.root.rotation.y=t.yaw||0
  t.root.updateMatrix()
  vis.body.updateWorldMatrix(true,false)
  return out.set(lx,ly,lz).applyMatrix4(vis.body.matrixWorld)
 }
 const yaw=t.yaw||0,c=cos(yaw),s=sin(yaw),rz=lz-(t.rear||8.46)
 return out.set((t.x||0)+lx*c+rz*s,(t.root?.position?.y||0)+ly,(t.z||0)-lx*s+rz*c)
}

function spawnOilFlowNode(t,fs,wx,wz,mode){
 const surf=sampleSurfaceSlope(t,wx,wz,mode)
 const o=fs.seizeOilFlow[fs.seizeOilFlowCursor++%MAX_SEIZE_OIL_FLOW]
 o.active=true
 o.x=wx;o.y=surf.y+.020;o.z=wz
 const spd=surf.slopeMag>=.008?min(2.4,.28+6.8*surf.slopeMag):0
 o.vx=surf.downX*spd+(nextRand(fs)-.5)*.08
 o.vz=surf.downZ*spd+(nextRand(fs)-.5)*.08
 o.width=.20+nextRand(fs)*.10
 o.len=surf.slopeMag>=.008?.36+nextRand(fs)*.16:.24+nextRand(fs)*.08
 o.yaw=surf.slopeMag>=.008?Math.atan2(surf.downX,surf.downZ):nextRand(fs)*pi*2
 o.nx=surf.nx;o.ny=surf.ny;o.nz=surf.nz
 o.age=0;o.maxAge=55
 o.flowing=surf.slopeMag>=.008
 o.opacity=.88
 fs.seizeOilEmitted++
 return o
}

// Continuously mark the road with glossy black engine oil starting from the EXACT position
// where the engine seized and tracing the truck's path as it coasts or rolls back!
function trackSeizeOilTrail(t){
 const fs=t.fluidState
 const seized=!!(t.engineSeized||isFailureActive(t,'engineBreakdown'))
 const hasOil=(t.oil??24)>.05
 const last=fs.lastTrailOil
 if(!seized||!hasOil){
  if(last){last.x=last.z=1e9;last.open=null}
  return
 }
 const mode=t._surfaceMode||'town'
 // Sample engine oil sump position directly from live world pose (identical to trackDieselTrail)
 const yaw=t.yaw||0,rz=1.38-(t.rear||8.46)
 const wx=(t.x||0)+rz*sin(yaw),wz=(t.z||0)+rz*cos(yaw)
 // Stamp a permanent initial oil splat right at the exact world position where the engine seized!
 const orig=fs.seizeOriginPool
 if(!orig.active){
  const s0=sampleSurfaceSlope(t,wx,wz,mode)
  orig.active=true;orig.amount=1;orig.radius=.46
  orig.wx=wx;orig.wy=s0.y+.024;orig.wz=wz
  orig.nx=s0.nx;orig.ny=s0.ny;orig.nz=s0.nz
  orig.flowYaw=t.yaw||0
  orig.stretch=1.08
 }
 const dx=wx-last.x,dz=wz-last.z,dist=hypot(dx,dz)
 if(dist>8){last.x=wx;last.z=wz;last.open=null;return}
 let tip=last.open!=null?fs.seizeOilTrail[last.open]:null
 if(tip&&tip.active&&tip.serial===last.serial){
  const ax=wx-last.endX,az=wz-last.endZ
  if(ax*tip.dx+az*tip.dz<0||abs(ax*tip.dz-az*tip.dx)>.016){
   last.x=last.endX;last.z=last.endZ;last.open=null
   return trackSeizeOilTrail(t)
  }
 }else tip=null
 if(dist<.008)return
 const cx=(wx+last.x)*.5,cz=(wz+last.z)*.5
 if(!tip){
  tip=fs.seizeOilTrail[fs.seizeOilTrailCursor]
  fs.seizeOilTrailCursor=(fs.seizeOilTrailCursor+1)%MAX_SEIZE_OIL_TRAIL
  if(!tip.active)fs.activeSeizeOilTrail++
  tip.serial=(tip.serial||0)+1
  last.open=tip.id;last.serial=tip.serial
 }
 const tr=tip,idx=tr.id
 tr.dx=dx/dist;tr.dz=dz/dist
 last.endX=wx;last.endZ=wz
 tr.active=true
 tr.wx=cx;tr.wz=cz
 const s0=sampleSurfaceSlope(t,last.x,last.z,mode)
 const s1=sampleSurfaceSlope(t,wx,wz,mode)
 tr.wy=(s0.y+s1.y)*.5+.025
 tr.pitch=-Math.atan2(s1.y-s0.y,dist)
 tr.yaw=Math.atan2(dx,dz)
 tr.length=hypot(dist,s1.y-s0.y)+.020
 tr.width=.28*(1+.06*sin(idx*2.17))
 tr.opacity=.96
 tr.age=0
 if(dist>=.32){last.x=wx;last.z=wz;last.open=null}
}

// Push any smoke puff cleanly outside the closed cabin interior volume so smoke ONLY vents from the
// engine bay (front grille, wheel arches & rear cab gap) and NEVER clips through the steering wheel or cockpit!
function keepSmokeOutsideCab(t,p,pad){
 if((t.cabTilt||0)>=.12)return
 const yaw=t.yaw||0,cY=cos(yaw),sY=sin(yaw),rear=t.rear||8.46,baseY=t.root?.position?.y||0
 const dx=p.x-(t.x||0),dz=p.z-(t.z||0)
 let lx=dx*cY-dz*sY
 let lz=dx*sY+dz*cY+rear
 let ly=p.y-baseY
 const xLim=1.24+pad,yBot=1.30-pad*.4,yTop=3.18+pad*.5,zFront=-.06-pad,zBack=2.50+pad
 if(abs(lx)<xLim&&ly>yBot&&ly<yTop&&lz>zFront&&lz<zBack){
  // Push out across whichever exterior cab face is closest
  const dFront=lz-zFront,dBack=zBack-lz,dLeft=lx+xLim,dRight=xLim-lx,dTop=yTop-ly
  const m=min(dFront,dBack,dLeft,dRight,dTop)
  let lvX=p.vx*cY-p.vz*sY,lvZ=p.vx*sY+p.vz*cY
  if(m===dFront){lz=zFront;if(lvZ>-.25)lvZ=-.55}
  else if(m===dBack){lz=zBack;if(lvZ<.25)lvZ=.55}
  else if(m===dLeft){lx=-xLim;if(lvX>-.25)lvX=-.55}
  else if(m===dRight){lx=xLim;if(lvX<.25)lvX=.55}
  else{ly=yTop;if(p.vy<.4)p.vy=.75}
  const rz=lz-rear
  p.x=(t.x||0)+lx*cY+rz*sY
  p.z=(t.z||0)-lx*sY+rz*cY
  p.y=baseY+ly
  p.vx=lvX*cY+lvZ*sY
  p.vz=-lvX*sY+lvZ*cY
 }
}

function stepSeizureEffects(t,h){
 const fs=t.fluidState
 rebindFluidVisuals(t)
 const seized=!!(t.engineSeized||isFailureActive(t,'engineBreakdown'))
 const mode=t._surfaceMode||'town'
 const yaw=t.yaw||0,cY=cos(yaw),sY=sin(yaw),vxTruck=-sY*(t.speed||0),vzTruck=-cY*(t.speed||0)
 const cabOpen=(t.cabTilt||0)>=.12

 let smokeDensity=0
 if(!seized){
  fs.seizeSmokeAge=0
  fs.seizeSmokeDensity=0
  fs.seizeSmokeMuted=false
  fs.seizeSmokeAccum=0
 }else{
  // 1. Engine-only smoke vents with 45 s high-density plateau -> 25 s smooth taper to zero (silent when muted by R reset)
  if(!fs.seizeSmokeMuted){
   fs.seizeSmokeAge=(fs.seizeSmokeAge||0)+h
   smokeDensity=getSeizureSmokeDensity(fs.seizeSmokeAge)
  }
  fs.seizeSmokeDensity=smokeDensity
  if(smokeDensity>.005){
   const smokeRate=(cabOpen?44:36)*smokeDensity
   fs.seizeSmokeAccum+=smokeRate*h
   const scScale=.55+.45*smokeDensity
   const vents=cabOpen
    ?[[0,1.28,1.20,0,1.25,-.10],[.28,1.18,1.45,.25,1.20,.05],[-.22,1.22,1.35,-.20,1.15,.05],[0,1.32,1.62,0,1.30,.15]]
    :(t.v
     ?[[0,1.36,-.16,0,.42,-1.55],[-.38,1.38,-.15,-.28,.44,-1.45],[.38,1.38,-.15,.28,.44,-1.45],[-.22,1.16,-.18,-.15,.32,-1.65],[.22,1.16,-.18,.15,.32,-1.65],[-1.28,.84,1.18,-1.55,.48,-.12],[1.28,.84,1.18,1.55,.48,-.12],[-.32,1.02,2.52,-.25,1.00,.72],[.32,1.02,2.52,.25,1.00,.72]]
     :[[0,1.38,-.16,0,.42,-1.55],[-.36,1.40,-.15,-.28,.44,-1.45],[.36,1.40,-.15,.28,.44,-1.45],[-.22,1.18,-.18,-.15,.32,-1.65],[.22,1.18,-.18,.15,.32,-1.65],[-1.26,.84,1.18,-1.55,.48,-.12],[1.26,.84,1.18,1.55,.48,-.12],[-.34,1.02,2.58,-.25,1.00,.72],[.34,1.02,2.58,.25,1.00,.72]])
   while(fs.seizeSmokeAccum>=1){
    fs.seizeSmokeAccum-=1
    const vt=vents[Math.floor(nextRand(fs)*vents.length)]
    const p=fs.seizeSmoke[fs.seizeSmokeCursor++%MAX_SEIZE_SMOKE]
    bodyToWorld(t,vt[0]+(nextRand(fs)-.5)*.14,vt[1]+(nextRand(fs)-.5)*.10,vt[2]+(nextRand(fs)-.5)*.10,_seizePt)
    const ox=vt[3]*cY+vt[5]*sY,oz=-vt[3]*sY+vt[5]*cY
    p.active=true
    p.x=_seizePt.x;p.y=_seizePt.y;p.z=_seizePt.z
    p.vx=vxTruck*.20+ox*(.60+nextRand(fs)*.45)+(nextRand(fs)-.5)*.18
    p.vy=.85+vt[4]+nextRand(fs)*.65
    p.vz=vzTruck*.20+oz*(.60+nextRand(fs)*.45)+(nextRand(fs)-.5)*.18
    p.life=0;p.maxLife=1.8+nextRand(fs)*1.3
    p.baseScale=(.26+nextRand(fs)*.12)*scScale
    p.maxScale=(.96+nextRand(fs)*.44)*scScale
    p.shade=.08+nextRand(fs)*.16
    p.phase=nextRand(fs)*pi*2
    p.density=smokeDensity
    keepSmokeOutsideCab(t,p,p.baseScale*.38)
    fs.seizeSmokeEmitted++
   }
  }else{
   fs.seizeSmokeAccum=0
  }

  // 2. Cracked-sump black engine oil: persistent road markings from seizure spot + stationary under-engine pool & droplets
  // (fluid rollback slabs removed so road markings stay crisp and clean!)
  const hasOil=(t.oil??24)>.05
  if(hasOil){
   if(t.engineSeized&&typeof t.oil==='number')t.oil=max(0,t.oil-.18*h)
   trackSeizeOilTrail(t)
   fs.seizeOilDropAccum+=16*h
   while(fs.seizeOilDropAccum>=1){
    fs.seizeOilDropAccum-=1
    const d=fs.seizeOilDrops[fs.seizeOilDropCursor++%MAX_SEIZE_OIL_DROPS]
    bodyToWorld(t,(nextRand(fs)-.5)*.24,.45+nextRand(fs)*.05,1.38+(nextRand(fs)-.5)*.26,_seizePt)
    d.active=true
    d.x=_seizePt.x;d.y=_seizePt.y;d.z=_seizePt.z
    d.vx=vxTruck*.45+(nextRand(fs)-.5)*.14
    d.vy=-.55-nextRand(fs)*.50
    d.vz=vzTruck*.45+(nextRand(fs)-.5)*.14
    d.life=0;d.maxLife=1.0
    d.radius=.022+nextRand(fs)*.010
    fs.seizeOilEmitted++
   }
   const rzSump=1.38-(t.rear||8.46)
   const sx=(t.x||0)+rzSump*sY,sz=(t.z||0)+rzSump*cY
   const s2=sampleSurfaceSlope(t,sx,sz,mode)
   const pl=fs.seizeOilPool
   pl.active=true
   pl.amount=min(1,pl.amount+.24*h)
   pl.radius=min(.64,.22+pl.amount*.42)
   pl.wx=sx;pl.wz=sz
   pl.wy=s2.y+.022;pl.nx=s2.nx;pl.ny=s2.ny;pl.nz=s2.nz
   pl.flowYaw=yaw
   pl.stretch=1.08
  }
 }

 let smokeCnt=0
 for(let i=0;i<MAX_SEIZE_SMOKE;i++){
  const p=fs.seizeSmoke[i]
  if(!p.active)continue
  p.life+=h
  if(p.life>=p.maxLife){p.active=false;continue}
  const f=p.life/p.maxLife
  p.vy+=.30*h*(1-f*.5)
  const curl=sin(p.life*3.2+p.phase)*.18
  p.vx+=(curl-p.vx*.72)*h
  p.vz+=(cos(p.life*2.7+p.phase)*.18-p.vz*.72)*h
  p.x+=p.vx*h;p.y+=p.vy*h;p.z+=p.vz*h
  const curSc=p.baseScale+(p.maxScale-p.baseScale)*Math.pow(f,.62)
  keepSmokeOutsideCab(t,p,curSc*.38)
  smokeCnt++
 }
 fs.activeSeizeSmoke=smokeCnt

 let dropCnt=0
 for(let i=0;i<MAX_SEIZE_OIL_DROPS;i++){
  const d=fs.seizeOilDrops[i]
  if(!d.active)continue
  d.life+=h
  d.vy-=9.81*h
  d.x+=d.vx*h;d.y+=d.vy*h;d.z+=d.vz*h
  const surf=sampleSurfaceSlope(t,d.x,d.z,mode)
  if(d.y<=surf.y+.02||d.life>=d.maxLife){
   d.active=false
   continue
  }
  dropCnt++
 }
 fs.activeSeizeOilDrops=dropCnt

 // Clear any legacy fluid rollback flow segments so no jagged flaps appear along the oil trail
 if(fs.seizeOilFlow){
  for(let i=0;i<MAX_SEIZE_OIL_FLOW;i++){
   const o=fs.seizeOilFlow[i]
   if(o.active){o.active=false;o.opacity=0;o.flowing=false}
  }
 }
 fs.activeSeizeOilFlow=0
 return (seized&&(smokeDensity>.005||(t.oil??24)>.05))||smokeCnt>0||dropCnt>0
}

export function updateFluidSimulation(t,dt,camDistArg){
 if(!t||!(dt>0))return
 ensureFluidState(t)
 const spec=getSpec(!!t.v)
 const cr=t.coolantReservoir
 const fs=t.fluidState
 const camDist=typeof camDistArg==='number'?camDistArg:(fs.camDist||0)

 // 1. Coolant reservoir level (smoothly tracks simulated coolant quantity, distinct from total system volume)
 const lv=computeReservoirLevel(t)
 cr.systemCapacityL=lv.systemCapacityL
 cr.reservoirCapacityL=lv.reservoirCapacityL
 cr.minFill=lv.minFill
 cr.maxFill=lv.maxFill
 cr.targetFill=lv.targetFill
 if(lv.targetFill<=cr.displayFill)cr.displayFill=lv.targetFill
 else cr.displayFill+=(lv.targetFill-cr.displayFill)*(1-exp(-3.2*dt))
 if(abs(lv.targetFill-cr.displayFill)<.000001)cr.displayFill=lv.targetFill
 cr.fillFrac=cr.displayFill
 cr.reservoirLiters=cr.displayFill*cr.reservoirCapacityL

 // 2. Active leakage rates & per-event randomization trigger
 const coolActive=isFailureActive(t,'coolantLeak')&&(t.coolant??0)>0
 const fuelActive=isFailureActive(t,'fuelLeak')&&(t.fuel??0)>0
 const running=t.ignition==='running'&&t.fuel>0

 if(coolActive&&(!fs.wasCoolActive||!fs.coolEvent))startLeakEvent(t,'coolant')
 if(fuelActive&&(!fs.wasFuelActive||!fs.fuelEvent))startLeakEvent(t,'fuel')
 fs.wasCoolActive=coolActive
 fs.wasFuelActive=fuelActive

 let coolRate=0,fuelRate=0
 if(coolActive){
  if((t.coolantLeakRateLps||0)>0)coolRate=t.coolantLeakRateLps
  else{
   const sev=getFailureSeverity(t,'coolantLeak')
   const press=running?(1+clamp(((t.temp??AMBIENT)-AMBIENT)/70,0,1)*.65):.35
   coolRate=(spec.coolantLeakMaxLps??.18)*sev*press
  }
 }
 if(fuelActive){
  if((t.fuelLeakRateLps||0)>0)fuelRate=t.fuelLeakRateLps
  else{
   const sev=getFailureSeverity(t,'fuelLeak')
   const head=.65+.35*sqrt(clamp(t.fuel/max(1,t.fuelCap),0,1))
   fuelRate=(spec.fuelLeakMaxLps??.18)*sev*head
  }
 }
 t.coolantLeakRateLps=coolRate
 t.fuelLeakRateLps=fuelRate
 if(coolRate>0||fuelRate>0)fs.flowTime=((fs.flowTime||0)+dt)%1000
 trackDieselTrail(t,fuelRate)

 // 3. Exact uniform sub-stepping (<= 1/120 s) so 30, 60 and 120 Hz execute identical integration steps
 const maxSub=1/120
 const subSteps=max(1,Math.ceil(dt/maxSub-1e-6))
 const h=dt/subSteps
 const q=t.ride
 const totalPitch=(t.pitch||0)+(q?.p||0)+atan(t.grade||0)
 const totalRoll=(t.roll||0)*.72+(q?.r||0)
 const rpmFrac=running?clamp((t.rpm||600)/(t.v?2100:2250),0,1.2):0
 const wx=9.8,wz=14.5,zeta=0.24
 const needsParticles=coolRate>0||fuelRate>0||fs.activeDropCount>0
 const wasWashing=fs.washRemaining>0
 let anyDrying=false

 for(let step=0;step<subSteps;step++){
  let vertAcc=0
  if(q){
   vertAcc=clamp(((q.vy||0)-(cr._prevRideVy||0))/max(h,1e-4),-6,6)
   cr._prevRideVy=q.vy||0
  }else{
   cr._prevRideVy=0
  }
  const gEff=clamp(9.81+vertAcc,3.2,18.0)
  const axLong=clamp(t.acc||0,-12,12)
  const ayLat=clamp(t.ay||0,-12,12)
  const eqX=clamp(-ayLat/gEff-tan(clamp(totalRoll,-.75,.75)),-1.05,1.05)
  const eqZ=clamp(axLong/gEff+tan(clamp(totalPitch,-.75,.75)),-1.05,1.05)

  let impX=0,impZ=0
  if(q&&(q.activity||0)>.001){
   impX-=clamp((q.vr||0)*45,-12,12)
   impZ+=clamp((q.vp||0)*70,-12,12)
  }
  if(abs(t.vibR||0)>1e-5||abs(t.vibP||0)>1e-5){
   impX-=(t.vibR||0)*14
   impZ+=(t.vibP||0)*14
  }
  if(running&&cr.displayFill>0.01){
   cr._vibPhase=(cr._vibPhase+(22+rpmFrac*34)*h)%(2*pi)
   const vAmp=.012+.018*rpmFrac
   impX+=sin(cr._vibPhase)*vAmp*wx*wx
   impZ+=cos(cr._vibPhase*1.37)*vAmp*wz*wz*.6
  }
  if(cr.displayFill<=0){
   cr.slopeX=0;cr.slopeZ=0;cr.velX=0;cr.velZ=0
  }else{
   const accX=wx*wx*(eqX-cr.slopeX)-2*zeta*wx*cr.velX+impX
   const accZ=wz*wz*(eqZ-cr.slopeZ)-2*zeta*wz*cr.velZ+impZ
   cr.velX=clamp(cr.velX+accX*h,-12,12)
   cr.velZ=clamp(cr.velZ+accZ*h,-14,14)
   cr.slopeX=clamp(cr.slopeX+cr.velX*h,-1.15,1.15)
   cr.slopeZ=clamp(cr.slopeZ+cr.velZ*h,-1.15,1.15)
  }

  if(needsParticles)stepParticles(t,h,coolRate,fuelRate,camDist)
  if(stepContamination(t,h,spec,coolRate,fuelRate))anyDrying=true
 }
 const seizeActive=stepSeizureEffects(t,dt)
 cr.surfaceY0=solveLiquidPlaneY0(cr.displayFill,cr.slopeX,cr.slopeZ)
 cr.volumeFrac=measureLiquidVolumeFrac(cr.surfaceY0,cr.slopeX,cr.slopeZ)
 if(wasWashing&&t._fluidVisuals){syncStainMeshes(t);syncDecalMeshes(t);syncGroundTrailMeshes(t)}

 const sloshing=abs(cr.velX)+abs(cr.velZ)>.015||abs(cr.targetFill-cr.displayFill)>.002
 fs.activeVisuals=coolRate>0||fuelRate>0||fs.activeDropCount>0||anyDrying||fs.washRemaining>0||sloshing||seizeActive
}

// ============================================================================
// 3D VISUALS: Organic Irregular Feathered Textures (NO Straight Vertical Bars)
// ============================================================================

let sharedFlowGeo=null,sharedCoolFlowMat=null,sharedFuelFlowMat=null
let sharedDropGeo=null,sharedPuddleGeo=null,sharedStainGeo=null,sharedTrailGeo=null
let sharedCoolDropMat=null,sharedFuelDropMat=null,sharedSmokeGeo=null,sharedOilDropMat=null
let coolWetTexs=null,coolDryTexs=null,fuelWetTexs=null,fuelDirtyTexs=null
let coolPuddleTex=null,fuelPuddleTex=null,fuelTrailTex=null,oilSlickTex=null,smokeCloudTex=null

// Fine streaks with a broken, feathered edge. Stains follow gravity instead of
// looking like a cloud of circular paint splats. Keep the same seed for a stain's
// wet/dry versions so its outline does not jump when the coolant evaporates.
function makeOrganicTexture(seed,kind){
 let s=seed>>>0
 const r=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
 return canvas(96,128,(c,w,h)=>{
  const dry=kind==='coolDry',fuel=kind.startsWith('fuel')
  const rgb=fuel?(kind==='fuelDirty'?'32,25,19':'24,20,16'):(dry?'244,224,228':'244,123,162')
  const draw=(x,y,rx,ry,a)=>{
   const R=max(rx,ry)
   c.save();c.translate(x,y);c.scale(rx/R,ry/R)
   const g=c.createRadialGradient(0,0,0,0,0,R)
   g.addColorStop(0,'rgba('+rgb+','+a+')')
   g.addColorStop(.55,'rgba('+rgb+','+(a*.62)+')')
   g.addColorStop(1,'rgba('+rgb+',0)')
   c.fillStyle=g;c.beginPath();c.arc(0,0,R,0,2*pi);c.fill();c.restore()
  }
  // A thin diffuse wet film beneath branching gravity runs. Asymmetric
  // elongated patches darken the material without hiding it under a sticker.
  for(let i=0;i<3;i++)draw(w*(.28+r()*.43),h*(.31+r()*.24),w*(.055+r()*.075),h*(.11+r()*.13),fuel?.25:dry?.26:.17)
  // A narrow, irregular wetted film at the impact, with branching downward runs.
  for(let i=0;i<5;i++){
   const x=w*(.24+r()*.52),top=h*(.12+r()*.21)
   const len=h*(.24+r()*.52),width=w*(.025+r()*.057)
   const bend=(r()-.5)*w*.17,alpha=(fuel?.62:dry?.76:.78)*(.72+r()*.28)
   for(let k=0;k<8;k++){
    const u=k/7
    draw(x+bend*u+sin(u*5+i)*w*.022,top+len*u,width*(1-.56*u),len*.12,alpha*(1-.45*u))
   }
  }
  // A few tiny impact marks rather than large round lobes.
  for(let i=0;i<9;i++)draw(w*(.12+r()*.76),h*(.12+r()*.72),w*(.009+r()*.018),h*(.016+r()*.025),.34)
 })
}

// Continuous longitudinal texture: opacity varies across the leak trace, not
// to zero at each segment end (which made the line appear as disconnected dots).
function makeTrailTexture(){
 return canvas(64,64,(c,w,h)=>{
  const rgb='20,16,12'
  const g=c.createLinearGradient(0,0,w,0)
  g.addColorStop(0,'rgba('+rgb+',0)')
  g.addColorStop(.22,'rgba('+rgb+',0.19)')
  g.addColorStop(.38,'rgba('+rgb+',0.94)')
  g.addColorStop(.65,'rgba('+rgb+',0.88)')
  g.addColorStop(.81,'rgba('+rgb+',0.18)')
  g.addColorStop(1,'rgba('+rgb+',0)')
  c.fillStyle=g;c.fillRect(0,0,w,h)
 })
}

function getSharedAssets(){
 if(!sharedDropGeo){
  sharedDropGeo=new T.SphereGeometry(1,6,5)
  sharedFlowGeo=new T.CylinderGeometry(.84,1,1,6)
  sharedCoolFlowMat=new T.MeshBasicMaterial({color:0xe57b9b,transparent:true,opacity:.83,depthWrite:false})
  sharedFuelFlowMat=new T.MeshBasicMaterial({color:0x34291f,transparent:true,opacity:.86,depthWrite:false})
  sharedPuddleGeo=new T.CircleGeometry(1,16)
  sharedPuddleGeo.rotateX(-pi/2)
  sharedStainGeo=new T.PlaneGeometry(1,1)
  sharedTrailGeo=new T.PlaneGeometry(1,1)
  sharedTrailGeo.rotateX(-pi/2)
  sharedCoolDropMat=mat(COOLANT_COLOR,.14,.04,{transparent:true,opacity:.74,depthWrite:false})
  sharedFuelDropMat=mat(FUEL_COLOR,.08,.18,{transparent:true,opacity:.72,depthWrite:false})
  coolWetTexs=[101,203,307,409].map(s=>makeOrganicTexture(s,'coolWet'))
  coolDryTexs=[101,203,307,409].map(s=>makeOrganicTexture(s,'coolDry'))
  fuelWetTexs=[113,227,337,449].map(s=>makeOrganicTexture(s,'fuelWet'))
  fuelDirtyTexs=[113,227,337,449].map(s=>makeOrganicTexture(s,'fuelDirty'))
  coolPuddleTex=canvas(96,96,(c,w,h)=>{
   const g=c.createRadialGradient(w*.5,h*.5,2,w*.5,h*.5,w*.48)
   g.addColorStop(0,'rgba(220,114,125,0.68)')
   g.addColorStop(.55,'rgba(212,96,114,0.38)')
   g.addColorStop(1,'rgba(212,96,114,0)')
   c.fillStyle=g;c.fillRect(0,0,w,h)
  })
  fuelPuddleTex=canvas(96,96,(c,w,h)=>{
   const g=c.createRadialGradient(w*.5,h*.5,2,w*.5,h*.5,w*.48)
   g.addColorStop(0,'rgba(18,15,12,0.78)')
   g.addColorStop(.55,'rgba(32,26,18,0.44)')
   g.addColorStop(1,'rgba(32,26,18,0)')
   c.fillStyle=g;c.fillRect(0,0,w,h)
  })
  fuelTrailTex=makeTrailTexture()
  sharedSmokeGeo=new T.PlaneGeometry(1,1)
  smokeCloudTex=canvas(128,128,(c,w,h)=>{
   // Soft multi-lobe organic engine smoke puff (feathered alpha — zero hard polygon edges!)
   const lobes=[[.50,.50,.44,.82],[.36,.46,.30,.58],[.64,.48,.29,.56],[.48,.35,.28,.54],[.54,.63,.27,.50]]
   for(const [lx,ly,lr,la] of lobes){
    const cx=w*lx,cy=h*ly,r=w*lr
    const g=c.createRadialGradient(cx,cy,r*.08,cx,cy,r)
    g.addColorStop(0,'rgba(255,255,255,'+la+')')
    g.addColorStop(.52,'rgba(235,238,242,'+(la*.52)+')')
    g.addColorStop(1,'rgba(220,224,230,0)')
    c.fillStyle=g;c.beginPath();c.arc(cx,cy,r,0,2*pi);c.fill()
   }
  })
  sharedOilDropMat=mat(OIL_COLOR,.06,.24,{transparent:true,opacity:.92,depthWrite:false})
  oilSlickTex=canvas(96,96,(c,w,h)=>{
   const g=c.createRadialGradient(w*.5,h*.5,3,w*.5,h*.5,w*.48)
   g.addColorStop(0,'rgba(12,10,8,0.96)')
   g.addColorStop(.52,'rgba(18,15,12,0.88)')
   g.addColorStop(.82,'rgba(26,22,18,0.42)')
   g.addColorStop(1,'rgba(26,22,18,0)')
   c.fillStyle=g;c.fillRect(0,0,w,h)
  })
 }
}

function createLiquidPrismGeometry(){
 const topCount=(GRID_X+1)*(GRID_Z+1)
 const totalVerts=topCount+4+4*(GRID_X+1)+4*(GRID_Z+1)
 const pos=new Float32Array(totalVerts*3)
 const norm=new Float32Array(totalVerts*3)
 const idx=[]
 let vi=0
 const setV=(x,y,z,nx,ny,nz)=>{
  const k=vi*3
  pos[k]=x;pos[k+1]=y;pos[k+2]=z
  norm[k]=nx;norm[k+1]=ny;norm[k+2]=nz
  return vi++
 }
 const topBase=vi
 for(let j=0;j<=GRID_Z;j++){
  const z=-RESERVOIR_HALF_Z+j*(2*RESERVOIR_HALF_Z/GRID_Z)
  for(let i=0;i<=GRID_X;i++){
   const x=-RESERVOIR_HALF_X+i*(2*RESERVOIR_HALF_X/GRID_X)
   setV(x,0,z,0,1,0)
  }
 }
 for(let j=0;j<GRID_Z;j++){
  for(let i=0;i<GRID_X;i++){
   const v00=topBase+j*(GRID_X+1)+i,v10=v00+1,v01=v00+(GRID_X+1),v11=v01+1
   idx.push(v00,v01,v11,v00,v11,v10)
  }
 }
 const b00=setV(-RESERVOIR_HALF_X,-RESERVOIR_HALF_Y,-RESERVOIR_HALF_Z,0,-1,0)
 const b10=setV( RESERVOIR_HALF_X,-RESERVOIR_HALF_Y,-RESERVOIR_HALF_Z,0,-1,0)
 const b01=setV(-RESERVOIR_HALF_X,-RESERVOIR_HALF_Y, RESERVOIR_HALF_Z,0,-1,0)
 const b11=setV( RESERVOIR_HALF_X,-RESERVOIR_HALF_Y, RESERVOIR_HALF_Z,0,-1,0)
 idx.push(b00,b10,b11,b00,b11,b01)
 const frontBase=vi
 for(let i=0;i<=GRID_X;i++){
  const x=-RESERVOIR_HALF_X+i*(2*RESERVOIR_HALF_X/GRID_X)
  setV(x,-RESERVOIR_HALF_Y,-RESERVOIR_HALF_Z,0,0,-1)
  setV(x,0,-RESERVOIR_HALF_Z,0,0,-1)
 }
 for(let i=0;i<GRID_X;i++){
  const b0=frontBase+2*i,t0=b0+1,b1=b0+2,t1=b0+3
  idx.push(b0,t0,t1,b0,t1,b1)
 }
 const backBase=vi
 for(let i=0;i<=GRID_X;i++){
  const x=-RESERVOIR_HALF_X+i*(2*RESERVOIR_HALF_X/GRID_X)
  setV(x,-RESERVOIR_HALF_Y,RESERVOIR_HALF_Z,0,0,1)
  setV(x,0,RESERVOIR_HALF_Z,0,0,1)
 }
 for(let i=0;i<GRID_X;i++){
  const b0=backBase+2*i,t0=b0+1,b1=b0+2,t1=b0+3
  idx.push(b0,b1,t1,b0,t1,t0)
 }
 const leftBase=vi
 for(let j=0;j<=GRID_Z;j++){
  const z=-RESERVOIR_HALF_Z+j*(2*RESERVOIR_HALF_Z/GRID_Z)
  setV(-RESERVOIR_HALF_X,-RESERVOIR_HALF_Y,z,-1,0,0)
  setV(-RESERVOIR_HALF_X,0,z,-1,0,0)
 }
 for(let j=0;j<GRID_Z;j++){
  const b0=leftBase+2*j,t0=b0+1,b1=b0+2,t1=b0+3
  idx.push(b0,b1,t1,b0,t1,t0)
 }
 const rightBase=vi
 for(let j=0;j<=GRID_Z;j++){
  const z=-RESERVOIR_HALF_Z+j*(2*RESERVOIR_HALF_Z/GRID_Z)
  setV(RESERVOIR_HALF_X,-RESERVOIR_HALF_Y,z,1,0,0)
  setV(RESERVOIR_HALF_X,0,z,1,0,0)
 }
 for(let j=0;j<GRID_Z;j++){
  const b0=rightBase+2*j,t0=b0+1,b1=b0+2,t1=b0+3
  idx.push(b0,t0,t1,b0,t1,b1)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.BufferAttribute(pos,3))
 geo.setAttribute('normal',new T.BufferAttribute(norm,3))
 geo.setIndex(idx)
 geo.boundingSphere=new T.Sphere(new T.Vector3(0,0,0),hypot(RESERVOIR_HALF_X,RESERVOIR_HALF_Y,RESERVOIR_HALF_Z)+.04)
 return {geo,topBase,frontBase,backBase,leftBase,rightBase}
}

export function buildCoolantLiquid(t,body){
 ensureFluidState(t)
 const [rx,ry,rz]=getLeakOrigins(!!t.v).reservoir
 const liq=createLiquidPrismGeometry()
 const liqMat=mat(0xb92b51,.24,.02,{transparent:true,opacity:.95})
 const mesh=new T.Mesh(liq.geo,liqMat)
 mesh.name='Coolant liquid'
 mesh.position.set(rx,ry,rz)
 mesh.renderOrder=1
 body.add(mesh)
 t.coolantLiquidMesh=mesh
 t._coolantLiquid={...liq,mesh,lastKey:''}
 syncLiquidGeometry(t)
 return mesh
}

function syncLiquidGeometry(t){
 const cl=t._coolantLiquid
 if(!cl)return
 const cr=t.coolantReservoir
 const fill=cr.displayFill
 if(fill<=0){
  cl.mesh.visible=false
  cr.minVertexY=-RESERVOIR_HALF_Y
  cr.maxVertexY=-RESERVOIR_HALF_Y
  cr.outOfBounds=false
  cl.lastKey='empty'
  return
 }
 cl.mesh.visible=true
 const sx=cr.slopeX,sz=cr.slopeZ,y0=cr.surfaceY0
 const key=`${Math.round(fill*100000)}:${Math.round(sx*500)}:${Math.round(sz*500)}`
 if(cl.lastKey===key)return
 cl.lastKey=key

 const posAttr=cl.geo.attributes.position
 const normAttr=cl.geo.attributes.normal
 const pos=posAttr.array
 const norm=normAttr.array
 const nLen=hypot(-sx,1,-sz)||1
 const tnx=-sx/nLen,tny=1/nLen,tnz=-sz/nLen

 let minY=Infinity,maxY=-Infinity,oob=false
 const evalY=(x,z)=>{
  const y=clamp(y0+sx*x+sz*z,-RESERVOIR_HALF_Y,RESERVOIR_HALF_Y)
  if(y<minY)minY=y
  if(y>maxY)maxY=y
  if(abs(x)>RESERVOIR_HALF_X+1e-5||abs(y)>RESERVOIR_HALF_Y+1e-5||abs(z)>RESERVOIR_HALF_Z+1e-5)oob=true
  return y
 }
 for(let j=0;j<=GRID_Z;j++){
  const z=-RESERVOIR_HALF_Z+j*(2*RESERVOIR_HALF_Z/GRID_Z)
  for(let i=0;i<=GRID_X;i++){
   const x=-RESERVOIR_HALF_X+i*(2*RESERVOIR_HALF_X/GRID_X)
   const k=(cl.topBase+j*(GRID_X+1)+i)*3
   pos[k+1]=evalY(x,z)
   norm[k]=tnx;norm[k+1]=tny;norm[k+2]=tnz
  }
 }
 for(let i=0;i<=GRID_X;i++){
  const x=-RESERVOIR_HALF_X+i*(2*RESERVOIR_HALF_X/GRID_X)
  pos[(cl.frontBase+2*i+1)*3+1]=evalY(x,-RESERVOIR_HALF_Z)
  pos[(cl.backBase+2*i+1)*3+1]=evalY(x,RESERVOIR_HALF_Z)
 }
 for(let j=0;j<=GRID_Z;j++){
  const z=-RESERVOIR_HALF_Z+j*(2*RESERVOIR_HALF_Z/GRID_Z)
  pos[(cl.leftBase+2*j+1)*3+1]=evalY(-RESERVOIR_HALF_X,z)
  pos[(cl.rightBase+2*j+1)*3+1]=evalY(RESERVOIR_HALF_X,z)
 }
 posAttr.needsUpdate=true
 normAttr.needsUpdate=true
 cr.minVertexY=minY
 cr.maxVertexY=maxY
 cr.outOfBounds=oob
}

function getZoneParent(t,vis,surfaceId){
 if(surfaceId==='cargoFront'||surfaceId==='cargoRear'){
  return (t.v?t.tipPivot?.children[0]:t.cargoSidePivots?.L?.children[0])??vis.stainGrp
 }
 if(surfaceId==='cabRear'){
  return t.inside??vis.stainGrp
 }
 return vis.stainGrp
}

// A small reusable set of real 3D rivulets. The attached portion follows the
// component. Separated beads fall under gravity and bend with relative airflow.
// Airborne particle meshes handle the subsequent individual drops and splashes.
function buildFlowMeshes(body){
 const out={coolant:[],fuel:[]}
 for(const type of ['coolant','fuel']){
  // Free drops break away individually. Reuse a small independent pool so
  // dense wheel spray cannot starve the visible leak at road speed.
  const drops=out[type].drops=[]
  for(let k=0;k<5;k++){
   const bead=new T.Mesh(sharedDropGeo,type==='coolant'?sharedCoolFlowMat:sharedFuelFlowMat)
   bead.renderOrder=3;bead.visible=false;body.add(bead);drops.push(bead)
  }
  for(let i=0;i<FLOW_STREAMS;i++){
   const segments=[]
   for(let j=0;j<FLOW_SEGMENTS;j++){
    const m=new T.Mesh(sharedFlowGeo,type==='coolant'?sharedCoolFlowMat:sharedFuelFlowMat)
    m.visible=false;m.renderOrder=2;body.add(m);segments.push(m)
   }
   out[type].push(segments)
  }
 }
 return out
}
const flowPrev=new T.Vector3(),flowNext=new T.Vector3(),flowDelta=new T.Vector3(),flowUp=new T.Vector3(0,1,0)
function syncFlows(t,camDist){
 const vis=t._fluidVisuals,fs=t.fluidState
 if(!vis?.flows)return
 const speed=t.speed||0,air=clamp(speed*.035,-.42,.42),res=getLeakOrigins(!!t.v).reservoir
 const span=getTankZSpan(t)
 for(const type of ['coolant','fuel']){
  const rate=type==='coolant'?t.coolantLeakRateLps:t.fuelLeakRateLps
  const active=rate>0&&isFailureActive(t,type==='coolant'?'coolantLeak':'fuelLeak')&&(type==='coolant'?t.coolant:t.fuel)>0&&camDist<65
  const event=type==='coolant'?fs.coolEvent:fs.fuelEvent
  for(let i=0;i<FLOW_STREAMS;i++){
   const st=event?.streams?.[i],segments=vis.flows[type][i]
   if(!active||!st){for(const m of segments)m.visible=false;if(i===0)for(const m of vis.flows[type].drops)m.visible=false;continue}
   const radius=(type==='coolant'?.007:.008)*(i===0?1:.47)*clamp(sqrt(rate/.08),.6,1.25)
   const point=(u,out)=>{
    // Continuous film is confined to the solid surface.
    const q=u
    let x,y,z
    if(type==='fuel'){
     const wall=max(0,st.ly-TANK_FILLET_YC),arc=TANK_FILLET_R*TANK_DETACH_PHI
     const d=(wall+arc)*q,phi=max(0,(d-wall)/TANK_FILLET_R)
     x=TANK_FILLET_XC-(TANK_FILLET_R+radius*.65)*cos(phi)
     y=d<wall?st.ly-d:TANK_FILLET_YC-(TANK_FILLET_R+radius*.65)*sin(phi)
     z=clamp(st.lz+air*.15*q+sin(q*6+i)*.012,span.tankMin,span.tankMax)
    }else if(st.surfaceId==='coolantHose'){
     x=st.lx-.018*min(1,q*2.5)-radius*.65
     y=st.ly-.093*q
     z=st.lz+.002*q
    }else{
     x=st.lx-radius*.75
     y=st.ly+(res[1]-.175-st.ly)*q
     z=clamp(st.lz+air*.12*q+sin(q*5+i)*.005,res[2]-.058,res[2]+.058)
    }
    out.set(x,y,z)
   }
   point(0,flowPrev)
   for(let j=0;j<FLOW_SEGMENTS;j++){
    const m=segments[j],u=(j+1)/FLOW_SEGMENTS
    point(u,flowNext);flowDelta.subVectors(flowNext,flowPrev)
    const len=flowDelta.length()
    m.position.copy(flowPrev).lerp(flowNext,.5)
    m.quaternion.setFromUnitVectors(flowUp,flowDelta.normalize())
    const r=radius*(1-.59*u)*(1+.09*sin((fs.flowTime||0)*10-j*.74))
    m.scale.set(r,len+.004,r);m.visible=true
    flowPrev.copy(flowNext)
   }
   if(i===0){
    const drops=vis.flows[type].drops
    const height=max(.01,flowPrev.y-.028),flight=sqrt(2*height/9.81)
    for(let k=0;k<drops.length;k++){
     const m=drops[k],seed=st.variant+k*2.31
     const u=((fs.flowTime||0)/flight+k/drops.length+.035*sin(seed))%1
     const age=u*flight,drift=air*(type==='fuel'?1.2:1.9)
     // Gravity increases the gaps as beads fall. Wind bends their paths
     // and aligns each stretched drop with its instantaneous velocity.
     m.position.set(flowPrev.x-.018*u+.018*sin(seed)*u,
      flowPrev.y-height*u*u,flowPrev.z+drift*u*u+.033*cos(seed)*u)
     flowDelta.set((-.018+.018*sin(seed))/flight,-9.81*age,(2*drift*u+.033*cos(seed))/flight)
     m.quaternion.setFromUnitVectors(flowUp,flowDelta.normalize())
     const size=radius*(1.35+.32*sin(seed+u*2))
     m.scale.set(size,size*(1.1+u*1.15),size)
     m.visible=true
    }
   }
  }
 }
}

export function buildFluidVisuals(t,body,scene){
 ensureFluidState(t)
 getSharedAssets()
 if(!t._coolantLiquid)buildCoolantLiquid(t,body)

 const v=!!t.v
 const fs=t.fluidState
 const origins=getLeakOrigins(v)
 const span=getTankZSpan(t)

 // 1. Attach pre-allocated droplet meshes to the bounded particle pool (keep immutable handles for rebinding after reset)
 const particleMeshes=[]
 for(let i=0;i<MAX_PARTICLES;i++){
  const p=fs.particles[i]
  const m=new T.Mesh(sharedDropGeo,p.type==='coolant'?sharedCoolDropMat:sharedFuelDropMat)
  m.visible=false
  m.renderOrder=2
  scene.add(m)
  p.mesh=m
  particleMeshes.push(m)
 }

 // 2. Ground puddles beneath stationary leak origins
 const coolPudMat=new T.MeshStandardMaterial({
  map:coolPuddleTex.map,color:0xffffff,roughness:.12,metalness:.05,
  transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
 })
 const fuelPudMat=new T.MeshStandardMaterial({
  map:fuelPuddleTex.map,color:0xffffff,roughness:.08,metalness:.20,
  transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
 })
 const coolantPuddle=new T.Mesh(sharedPuddleGeo,coolPudMat)
 coolantPuddle.visible=false;coolantPuddle.renderOrder=0
 scene.add(coolantPuddle)
 const fuelPuddle=new T.Mesh(sharedPuddleGeo,fuelPudMat)
 fuelPuddle.visible=false;fuelPuddle.renderOrder=0
 scene.add(fuelPuddle)

 // A dark, untextured centre remains legible at grazing angles even when
 // the soft edge texture is reduced to a few pixels by the GPU.
 const coreMat=new T.MeshBasicMaterial({color:0x1b1510,side:T.DoubleSide,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
 // Keep a dark contact mark inside the parked puddle even on bright concrete.
 // Its parent supplies the world anchor, size, wash fade and Service visibility.
 const contact=new T.Mesh(sharedPuddleGeo,coreMat)
 contact.name='Diesel road contact'
 contact.position.y=.001
 contact.scale.set(.46,1,.65)
 fuelPuddle.add(contact)
 const coreGeo=new T.PlaneGeometry(1,1)
 coreGeo.rotateX(-pi/2)
 // 3. Bounded world-space ground trail pool for moving leaked-fluid line (Initial -> Current)
 const groundTrailMeshes=[]
 for(let i=0;i<MAX_GROUND_TRAILS;i++){
  const tr=fs.groundTrails[i]
  const tMat=new T.MeshBasicMaterial({
   map:fuelTrailTex.map,color:0xffffff,
   transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  })
  const m=new T.Mesh(sharedTrailGeo,tMat)
  m.visible=false;m.renderOrder=4;m.userData.floor=true
  scene.add(m)
  tr.mesh=m;tr.mat=tMat
  const core=tr.core=new T.Mesh(coreGeo,coreMat)
  core.visible=false;core.userData.floor=true;core.name='Diesel ground line'
  scene.add(core)
  groundTrailMeshes.push({mesh:m,mat:tMat,core})
 }

 // 4. Subtle organic surface contamination zones anchored strictly to real components (no floating rail bars)
 const stainGrp=group(body)
 stainGrp.name='Fluid contamination'
 const res=origins.reservoir,fuel=origins.fuel
 const zoneLayout={
  reservoirHousing:{pos:[res[0]-.175,res[1]-.09,res[2]],rot:[0,-pi/2,0],size:[.12,.19]},
  batteryTray:{pos:[v?-1.202:-1.174,v?.92:1.01,v?2.52:2.565],rot:[0,-pi/2,0],size:[.46,.42]},
  cabRear:{pos:[v?-1.243:-1.194,1.68,v?2.14:2.24],rot:[0,-pi/2,0],size:[.40,.49]},
  frontMudguard:{pos:[v?-1.276:-1.264,1.06,v?t.axes[0]+.62:2.08],rot:[0,-pi/2,0],size:[.32,.28]},
  secondAxleMudguard:{pos:[-1.272,1.012,t.axes[1]-.547],rot:[0,-pi/2,-.59],size:[.086,.36]},
  leftFrameRail:{pos:[-.593,.932,2.95],rot:[0,-pi/2,0],size:[.75,.15]},
  fuelTank:{pos:[TANK_OUTER_X-.003,.68,span.tankMid],rot:[0,-pi/2,0],size:[.54,.36]},
  underbodyChassis:{pos:[-.593,.932,(t.axes[1]+t.axes[2])*.5],rot:[0,-pi/2,0],size:[1.25,.15]},
  frontSuspension:{pos:[-.593,.932,t.axes[1]],rot:[0,-pi/2,0],size:[.35,.15]},
  mudguardLeft:{pos:[-1.242,.839,(t.axes[1]+t.axes[2])*.5],rot:[0,-pi/2,0],size:[1.0,.065]},
  mudguardRear:{pos:[-.90,.92,t.L-.050],rot:[0,0,0],size:[.46,.18]},
  bulkhead:{pos:v?[-.91,1.86,2.65]:[-.89,1.83,2.655],rot:[0,pi,0],size:[.42,.60]},
  cargoFront:{pos:[v?-1.224:-1.252,v?1.67:1.565,v?3.12:2.962],rot:[0,-pi/2,0],size:[.30,.29]},
  cargoRear:{pos:[v?-1.224:-1.250,1.86,t.L-(v?1.52:1.36)],rot:[0,-pi/2,0],size:[.65,.55]},
  tankGuard:{pos:[RAIL_OUTER_X-.003,RAIL_UPPER_Y,span.tankMid],rot:[0,-pi/2,0],size:[.58,.068]},
  tankGuardLower:{pos:[RAIL_OUTER_X-.003,RAIL_LOWER_Y,span.tankMid],rot:[0,-pi/2,0],size:[.58,.068]}
 }
 const stains={}
 for(let zi=0;zi<CONTAMINATION_ZONES.length;zi++){
  const name=CONTAMINATION_ZONES[zi]
  const cfg=zoneLayout[name]
  const cargoZone=name==='cargoFront'||name==='cargoRear'
  const parent=cargoZone?(v?t.tipPivot?.children[0]:t.cargoSidePivots?.L?.children[0])??stainGrp:(name==='cabRear'?(t.inside??stainGrp):stainGrp)
  const cMat=new T.MeshStandardMaterial({
   map:coolWetTexs[zi&3].map,color:0xffffff,roughness:.16,metalness:.05,
   transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,
   polygonOffset:true,polygonOffsetFactor:-2
  })
  const oMat=new T.MeshStandardMaterial({
   map:fuelWetTexs[(zi+1)&3].map,color:0xffffff,roughness:.10,metalness:.18,
   transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,
   polygonOffset:true,polygonOffsetFactor:-3
  })
  const cMesh=new T.Mesh(sharedStainGeo,cMat)
  cMesh.position.set(cfg.pos[0],cfg.pos[1],cfg.pos[2])
  cMesh.rotation.set(cfg.rot[0],cfg.rot[1],cfg.rot[2])
  cMesh.scale.set(cfg.size[0],cfg.size[1],1)
  cMesh.visible=false;cMesh.renderOrder=1
  parent.add(cMesh)

  const oMesh=new T.Mesh(sharedStainGeo,oMat)
  oMesh.position.set(cfg.pos[0]-.002,cfg.pos[1]-(cargoZone?.05:0),cfg.pos[2]+(cargoZone?.10:.002))
  oMesh.rotation.set(cfg.rot[0],cfg.rot[1],cfg.rot[2])
  oMesh.scale.set(cfg.size[0],cfg.size[1],1)
  oMesh.visible=false;oMesh.renderOrder=1
  parent.add(oMesh)

  if(['cabRear','frontMudguard','secondAxleMudguard','cargoFront'].includes(name)){
   cMat.emissive.setHex(0x632939);cMat.emissiveIntensity=.55
  }
  stains[name]={cMesh,oMesh,cMat,oMat,baseW:cfg.size[0],baseH:cfg.size[1],texIdx:zi&3}
 }

 // 5. Temporary active leak-point weeping indicators (hidden immediately upon repair or Service)
 const coolLeakSpot=new T.Mesh(sharedDropGeo,sharedCoolDropMat)
 coolLeakSpot.visible=false;coolLeakSpot.renderOrder=2
 stainGrp.add(coolLeakSpot)
 const fuelLeakSpot=new T.Mesh(sharedDropGeo,sharedFuelDropMat)
 fuelLeakSpot.visible=false;fuelLeakSpot.renderOrder=2
 stainGrp.add(fuelLeakSpot)

 // 6. Bounded pre-allocated dynamic runoff & impact decal pool (84 reusable meshes)
 const decalMeshes=[]
 for(let i=0;i<MAX_DECALS;i++){
  const d=fs.decals[i]
  const mMat=new T.MeshStandardMaterial({
   map:coolWetTexs[i&3].map,color:0xffffff,roughness:.14,metalness:.08,
   transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,
   polygonOffset:true,polygonOffsetFactor:-4
  })
  const mesh=new T.Mesh(sharedStainGeo,mMat)
  mesh.visible=false
  mesh.renderOrder=1
  stainGrp.add(mesh)
  d.mesh=mesh
  d.mat=mMat
  decalMeshes.push({mesh,mat:mMat})
 }

 // 7. Engine seizure visual pools: heavy volumetric smoke, falling black oil drops, under-engine & origin pools,
 // persistent road-marking engine oil trail from seizure spot, and slope-flowing oil rivulets (all rebound across resets!)
 const seizeSmokeMeshes=[],seizeOilDropMeshes=[],seizeOilFlowMeshes=[],seizeOilTrailMeshes=[]
 const oilCoreMat=new T.MeshBasicMaterial({color:0x110e0b,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
 for(let i=0;i<MAX_SEIZE_SMOKE;i++){
  const sp=fs.seizeSmoke[i]
  const sm=new T.MeshBasicMaterial({map:smokeCloudTex.map,color:0x282d33,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide})
  const m=new T.Mesh(sharedSmokeGeo,sm)
  m.visible=false;m.renderOrder=6;m.userData.floor=true
  scene.add(m)
  sp.mesh=m;sp.mat=sm
  seizeSmokeMeshes.push({mesh:m,mat:sm})
 }
 for(let i=0;i<MAX_SEIZE_OIL_DROPS;i++){
  const dp=fs.seizeOilDrops[i]
  const m=new T.Mesh(sharedDropGeo,sharedOilDropMat)
  m.visible=false;m.renderOrder=3;m.userData.floor=true
  scene.add(m)
  dp.mesh=m
  seizeOilDropMeshes.push(m)
 }
 const seizeOilPoolMat=new T.MeshStandardMaterial({
  map:oilSlickTex.map,color:0xffffff,roughness:.06,metalness:.26,
  transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
 })
 const seizeOilPoolMesh=new T.Mesh(sharedPuddleGeo,seizeOilPoolMat)
 seizeOilPoolMesh.visible=false;seizeOilPoolMesh.renderOrder=4;seizeOilPoolMesh.userData.floor=true
 seizeOilPoolMesh.name='Seized engine oil pool'
 const poolCore=new T.Mesh(sharedPuddleGeo,oilCoreMat);poolCore.position.y=.001;poolCore.scale.set(.56,1,.68);poolCore.userData.floor=true
 seizeOilPoolMesh.add(poolCore)
 scene.add(seizeOilPoolMesh)
 const seizeOriginPoolMat=new T.MeshStandardMaterial({
  map:oilSlickTex.map,color:0xffffff,roughness:.06,metalness:.26,
  transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
 })
 const seizeOriginPoolMesh=new T.Mesh(sharedPuddleGeo,seizeOriginPoolMat)
 seizeOriginPoolMesh.visible=false;seizeOriginPoolMesh.renderOrder=4;seizeOriginPoolMesh.userData.floor=true
 seizeOriginPoolMesh.name='Seizure origin oil mark'
 const origCore=new T.Mesh(sharedPuddleGeo,oilCoreMat);origCore.position.y=.001;origCore.scale.set(.62,1,.74);origCore.userData.floor=true
 seizeOriginPoolMesh.add(origCore)
 scene.add(seizeOriginPoolMesh)
 for(let i=0;i<MAX_SEIZE_OIL_FLOW;i++){
  const o=fs.seizeOilFlow[i]
  const om=new T.MeshStandardMaterial({
   map:oilSlickTex.map,color:0xffffff,roughness:.06,metalness:.26,
   transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  })
  const m=new T.Mesh(sharedTrailGeo,om)
  m.visible=false;m.renderOrder=4;m.userData.floor=true
  scene.add(m)
  const oc=new T.Mesh(coreGeo,oilCoreMat)
  oc.visible=false;oc.renderOrder=4;oc.userData.floor=true
  scene.add(oc)
  o.mesh=m;o.mat=om;o.core=oc
  seizeOilFlowMeshes.push({mesh:m,mat:om,core:oc})
 }
 for(let i=0;i<MAX_SEIZE_OIL_TRAIL;i++){
  const tr=fs.seizeOilTrail[i]
  const tm=new T.MeshBasicMaterial({
   map:fuelTrailTex.map,color:0x1a1511,
   transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  })
  const m=new T.Mesh(sharedTrailGeo,tm)
  m.visible=false;m.renderOrder=4;m.userData.floor=true
  scene.add(m)
  const tc=new T.Mesh(coreGeo,oilCoreMat)
  tc.visible=false;tc.renderOrder=4;tc.userData.floor=true;tc.name='Engine oil road line'
  scene.add(tc)
  tr.mesh=m;tr.mat=tm;tr.core=tc
  seizeOilTrailMeshes.push({mesh:m,mat:tm,core:tc})
 }

 t._fluidVisuals={
  body,scene,stainGrp,flows:buildFlowMeshes(body),
  pool:fs.particles,
  decals:fs.decals,
  groundTrails:fs.groundTrails,
  particleMeshes,decalMeshes,groundTrailMeshes,
  seizeSmoke:fs.seizeSmoke,
  seizeOilDrops:fs.seizeOilDrops,
  seizeOilFlow:fs.seizeOilFlow,
  seizeOilTrail:fs.seizeOilTrail,
  seizeSmokeMeshes,seizeOilDropMeshes,seizeOilFlowMeshes,seizeOilTrailMeshes,
  seizeOilPoolMesh,seizeOilPoolMat,
  seizeOriginPoolMesh,seizeOriginPoolMat,
  coolantPuddle,fuelPuddle,coolPudMat,fuelPudMat,stains,
  coolLeakSpot,fuelLeakSpot,
  coolDropMat:sharedCoolDropMat,
  fuelDropMat:sharedFuelDropMat,
  countPerFluid:MAX_PARTICLES_PER_FLUID
 }
 syncStainMeshes(t)
 syncDecalMeshes(t)
 syncGroundTrailMeshes(t)
 return t._fluidVisuals
}

function syncStainMeshes(t){
 const vis=t._fluidVisuals
 if(!vis)return
 const zones=t.fluidState.zones
 for(const name of CONTAMINATION_ZONES){
  const z=zones[name],s=vis.stains[name]
  if(!z||!s)continue
  const cWet=z.coolant||0,cRes=z.coolantResidue||0
  const cVis=max(cWet,cRes*.88)
  if(cVis>.01){
   s.cMesh.visible=true
   const driedMode=cRes>cWet*1.15
   const targetMap=(driedMode?coolDryTexs[s.texIdx]:coolWetTexs[s.texIdx]).map
   if(s.cMat.map!==targetMap){s.cMat.map=targetMap;s.cMat.needsUpdate=true}
   s.cMat.roughness=driedMode?.80:.16
   const accent=name==='cabRear'||name==='frontMudguard'||name==='secondAxleMudguard'||name==='cargoFront'
   s.cMat.opacity=accent?min(.98,.46+cVis*.8):min(.67,.19+cVis*.52)
   const sc=.62+.38*sqrt(cVis)
   s.cMesh.scale.set(s.baseW*sc,s.baseH*sc,1)
  }else{
   s.cMesh.visible=false;s.cMat.opacity=0
  }

  const fWet=z.fuel||0,fDirt=z.fuelDirt||0
  if(fWet>.01){
   s.oMesh.visible=true
   const dirtyMode=fDirt>fWet*.45
   const targetMap=(dirtyMode?fuelDirtyTexs[s.texIdx]:fuelWetTexs[s.texIdx]).map
   if(s.oMat.map!==targetMap){s.oMat.map=targetMap;s.oMat.needsUpdate=true}
   s.oMat.roughness=.10+fDirt*.34
   s.oMat.opacity=min(.62,.16+fWet*.48)
   const sc=.58+.42*sqrt(fWet)
   s.oMesh.scale.set(s.baseW*sc,s.baseH*sc,1)
  }else{
   s.oMesh.visible=false;s.oMat.opacity=0
  }
 }
}

function syncDecalMeshes(t){
 const vis=t._fluidVisuals
 if(!vis)return
 const decals=t.fluidState.decals
 for(let i=0;i<MAX_DECALS;i++){
  const d=decals[i]
  if(!d.mesh||!d.mat)continue
  if(!d.active){
   if(d.mesh.visible)d.mesh.visible=false
   continue
  }
  const targetParent=getZoneParent(t,vis,d.surfaceId)
  if(d.mesh.parent!==targetParent)targetParent.add(d.mesh)

  if(d.type==='coolant'){
   const visAmt=max(d.wetness,d.residue*.90)
   if(visAmt<=.01){d.mesh.visible=false;continue}
   const isDry=d.residue>d.wetness*1.15
   const tex=(isDry?coolDryTexs[d.variant&3]:coolWetTexs[d.variant&3]).map
   if(d.mat.map!==tex){d.mat.map=tex;d.mat.needsUpdate=true}
   d.mat.roughness=isDry?.82:.15
   d.mat.metalness=isDry?.01:.05
   d.mat.opacity=min(.80,.16+visAmt*.66)
  }else{
   if(d.wetness<=.01){d.mesh.visible=false;continue}
   const isDirty=d.dirt>d.wetness*.45
   const tex=(isDirty?fuelDirtyTexs[d.variant&3]:fuelWetTexs[d.variant&3]).map
   if(d.mat.map!==tex){d.mat.map=tex;d.mat.needsUpdate=true}
   d.mat.roughness=.09+d.dirt*.36
   d.mat.metalness=max(.04,.18-d.dirt*.12)
   d.mat.opacity=min(.78,.15+d.wetness*.62)
  }

  d.mesh.position.set(d.lx,d.ly,d.lz)
  // Keep coolant on the lower front corner and leading sloped guard lip.
  // Also remap old saved decals without touching the save format.
  if(d.type==='coolant'&&d.surfaceId==='cargoFront'){
   d.mesh.position.y=clamp(d.ly,1.51,1.64)
   d.mesh.position.z=clamp(d.lz,2.90,t.v?3.15:3.02)
  }
  if(d.surfaceId==='fuelTank'&&d.rz>0.02)d.mesh.rotation.set(d.rx,d.ry,d.rz,'ZYX')
  else d.mesh.rotation.set(d.rx,d.ry,d.rz+d.roll,'XYZ')
  d.mesh.scale.set(d.radiusW,d.radiusH,1)
  if(d.surfaceId==='secondAxleMudguard'){
   d.mesh.position.set(-1.266,1.012,t.axes[1]-.547)
   d.mesh.rotation.set(0,-pi/2,-.59)
   d.mesh.scale.set(.078,.30,1)
  }
  d.mesh.visible=true
 }
}

function syncGroundTrailMeshes(t){
 rebindFluidVisuals(t)
 const vis=t._fluidVisuals
 if(!vis)return
 const trails=t.fluidState.groundTrails
 for(let i=0;i<MAX_GROUND_TRAILS;i++){
  const tr=trails[i]
  if(!tr.mesh||!tr.mat)continue
  if(!tr.active||tr.type!=='fuel'||tr.opacity<=.01){
   if(tr.mesh.visible)tr.mesh.visible=false
   if(tr.core)tr.core.visible=false
   continue
  }
  const tex=fuelTrailTex.map
  if(tr.mat.map!==tex){tr.mat.map=tex;tr.mat.needsUpdate=true}
  tr.mat.opacity=tr.opacity
  tr.mesh.position.set(tr.wx,tr.wy,tr.wz)
  tr.mesh.rotation.set(tr.pitch||0,tr.yaw,0,'YXZ')
  tr.mesh.scale.set(tr.width,1,tr.length)
  tr.mesh.visible=true
  const core=tr.core
  if(core){
   core.position.copy(tr.mesh.position)
   core.position.y-=.001
   core.quaternion.copy(tr.mesh.quaternion)
   core.scale.set(tr.width*.60,1,tr.length)
   core.visible=true
  }
 }
}

const _originW=new T.Vector3(),_dropDir=new T.Vector3()

const _surfUp=new T.Vector3(0,1,0),_surfNorm=new T.Vector3(),_surfQuat=new T.Quaternion(),_yawQuat=new T.Quaternion()
function alignToSurface(mesh,nx,ny,nz,yawAngle){
 _surfNorm.set(nx,ny,nz).normalize()
 _surfQuat.setFromUnitVectors(_surfUp,_surfNorm)
 _yawQuat.setFromAxisAngle(_surfUp,yawAngle)
 mesh.quaternion.copy(_surfQuat).multiply(_yawQuat)
}

const _smokeAxisZ=new T.Vector3(0,0,1),_smokeRollQ=new T.Quaternion()
function syncSeizureVisuals(t,cam=null){
 rebindFluidVisuals(t)
 const fs=t.fluidState,vis=t._fluidVisuals
 if(!fs||!vis)return
 // 1. Soft billowing dark engine smoke oriented cleanly toward the camera (zero polygon facets or cab clipping!)
 if(fs.seizeSmoke){
  for(let i=0;i<MAX_SEIZE_SMOKE;i++){
   const p=fs.seizeSmoke[i]
   if(!p.mesh)continue
   if(!p.active){if(p.mesh.visible)p.mesh.visible=false;continue}
   const f=clamp(p.life/max(.05,p.maxLife),0,1)
   const sc=p.baseScale+(p.maxScale-p.baseScale)*Math.pow(f,.62)
   const dMul=.16+.68*(p.density??1)
   const op=(f<.14?f/.14:Math.pow(1-(f-.14)/.86,1.18))*dMul
   p.mesh.position.set(p.x,p.y,p.z)
   p.mesh.scale.set(sc,sc,1)
   if(cam?.quaternion){
    _smokeRollQ.setFromAxisAngle(_smokeAxisZ,p.phase+f*1.2)
    p.mesh.quaternion.copy(cam.quaternion).multiply(_smokeRollQ)
   }else{
    p.mesh.rotation.set(0,t.yaw||0,p.phase+f*1.2)
   }
   const cVal=p.shade+f*.28
   p.mat.color.setRGB(cVal,cVal*1.02,cVal*1.05)
   p.mat.opacity=op
   p.mesh.visible=op>.02
  }
 }
 // 2. Falling black engine-oil droplets
 if(fs.seizeOilDrops){
  for(let i=0;i<MAX_SEIZE_OIL_DROPS;i++){
   const d=fs.seizeOilDrops[i]
   if(!d.mesh)continue
   if(!d.active){if(d.mesh.visible)d.mesh.visible=false;continue}
   d.mesh.position.set(d.x,d.y,d.z)
   d.mesh.scale.set(d.radius,d.radius*(1.4+min(2.6,abs(d.vy)*.32)),d.radius)
   d.mesh.visible=true
  }
 }
 // 3. Permanent oil mark stamped at the exact road spot where the engine seized
 const op0=fs.seizeOriginPool
 if(vis.seizeOriginPoolMesh){
  if(op0?.active&&op0.radius>0){
   vis.seizeOriginPoolMesh.position.set(op0.wx,op0.wy,op0.wz)
   vis.seizeOriginPoolMesh.scale.set(op0.radius,1,op0.radius*(op0.stretch||1))
   alignToSurface(vis.seizeOriginPoolMesh,op0.nx,op0.ny,op0.nz,op0.flowYaw||0)
   vis.seizeOriginPoolMat.opacity=.94
   vis.seizeOriginPoolMesh.visible=true
  }else{
   vis.seizeOriginPoolMesh.visible=false
  }
 }
 // 4. Current under-engine glossy oil pool
 const pl=fs.seizeOilPool
 if(vis.seizeOilPoolMesh){
  if(pl?.active&&pl.amount>.01&&pl.radius>0){
   vis.seizeOilPoolMesh.position.set(pl.wx,pl.wy,pl.wz)
   vis.seizeOilPoolMesh.scale.set(pl.radius,1,pl.radius*(pl.stretch||1))
   alignToSurface(vis.seizeOilPoolMesh,pl.nx,pl.ny,pl.nz,pl.flowYaw||0)
   vis.seizeOilPoolMat.opacity=min(.96,.56+pl.amount*.42)
   vis.seizeOilPoolMesh.visible=true
  }else{
   vis.seizeOilPoolMesh.visible=false
  }
 }
 // 5. Continuous road-marking engine oil trail from exact seizure spot along truck's path
 if(fs.seizeOilTrail){
  for(let i=0;i<MAX_SEIZE_OIL_TRAIL;i++){
   const tr=fs.seizeOilTrail[i]
   if(!tr.mesh||!tr.mat)continue
   if(!tr.active||tr.opacity<=.01){
    if(tr.mesh.visible)tr.mesh.visible=false
    if(tr.core&&tr.core.visible)tr.core.visible=false
    continue
   }
   tr.mat.opacity=tr.opacity
   tr.mesh.position.set(tr.wx,tr.wy,tr.wz)
   tr.mesh.rotation.set(tr.pitch||0,tr.yaw,0,'YXZ')
   tr.mesh.scale.set(tr.width,1,tr.length)
   tr.mesh.visible=true
   if(tr.core){
    tr.core.position.set(tr.wx,tr.wy-.001,tr.wz)
    tr.core.quaternion.copy(tr.mesh.quaternion)
    tr.core.scale.set(tr.width*.62,1,tr.length)
    tr.core.visible=true
   }
  }
 }
 // 6. Slope-flowing downhill engine-oil rivulets with crisp opaque dark inner core
 if(fs.seizeOilFlow){
  for(let i=0;i<MAX_SEIZE_OIL_FLOW;i++){
   const o=fs.seizeOilFlow[i]
   if(!o.mesh)continue
   if(!o.active||o.opacity<=.01){
    if(o.mesh.visible)o.mesh.visible=false
    if(o.core&&o.core.visible)o.core.visible=false
    continue
   }
   o.mesh.position.set(o.x,o.y,o.z)
   o.mesh.scale.set(o.width,1,o.len)
   alignToSurface(o.mesh,o.nx,o.ny,o.nz,o.yaw)
   o.mat.opacity=o.opacity
   o.mesh.visible=true
   if(o.core){
    o.core.position.set(o.x,o.y+.001,o.z)
    o.core.quaternion.copy(o.mesh.quaternion)
    o.core.scale.set(o.width*.52,1,o.len*.68)
    o.core.visible=true
   }
  }
 }
}

export function updateFluidVisuals(t,dt,mode='town',camDist=0,cam=null){
 if(!t)return
 t._surfaceMode=mode
 ensureFluidState(t)
 const fs=t.fluidState
 fs.camDist=camDist||0
 syncLiquidGeometry(t)
 const vis=t._fluidVisuals
 if(!vis)return

 const origins=getLeakOrigins(!!t.v)
 const groundY=t.root?.position?.y||0
 if(t.root){t.root.position.x=t.x||0;t.root.position.z=t.z||0;t.root.updateMatrix()}
 vis.body.updateWorldMatrix(true,false)

 // Sync temporary active leak weeping-point spots (always hidden when repaired or empty)
 const coolActive=isFailureActive(t,'coolantLeak')&&(t.coolant??0)>0
 const fuelActive=isFailureActive(t,'fuelLeak')&&(t.fuel??0)>0
 // Sample the final rendered pose too, after guided travel and collision correction.
 if(fuelActive&&dt>0)trackDieselTrail(t,t.fuelLeakRateLps)
 if((t.engineSeized||isFailureActive(t,'engineBreakdown'))&&dt>0)trackSeizeOilTrail(t)
 if(vis.coolLeakSpot){
  if(coolActive&&fs.coolEvent?.streams?.[0]){
   const st=fs.coolEvent.streams[0]
   vis.coolLeakSpot.position.set(st.lx,st.ly,st.lz)
   vis.coolLeakSpot.scale.set(.016,.022,.016)
   vis.coolLeakSpot.visible=true
  }else{
   vis.coolLeakSpot.visible=false
  }
 }
 if(vis.fuelLeakSpot){
  if(fuelActive&&fs.fuelEvent?.streams?.[0]){
   const st=fs.fuelEvent.streams[0]
   vis.fuelLeakSpot.position.set(st.lx-.008,st.ly,st.lz)
   vis.fuelLeakSpot.scale.set(.014,.024,.024)
   vis.fuelLeakSpot.visible=true
  }else{
   vis.fuelLeakSpot.visible=false
  }
 }

 syncFlows(t,camDist)

 // Sync pre-allocated 3D droplet meshes from simulated body-local particle positions
 const hideTiny=camDist>65
 const invBody=vis.body.matrixWorld
 const yaw=t.yaw||0,cosY=cos(yaw),sinY=sin(yaw)
 for(let i=0;i<MAX_PARTICLES;i++){
  const p=fs.particles[i]
  if(!p.mesh)continue
  if(!p.active||hideTiny){
   if(p.mesh.visible)p.mesh.visible=false
   continue
  }
  const outX=p.mode==='surface'?(p.surfaceId==='fuelTankWall'?p.radius*.85*cos(p.phi):p.radius*.75):0
  const outY=p.mode==='surface'&&p.surfaceId==='fuelTankWall'?p.radius*.85*sin(p.phi):0
  _originW.set(p.lx-outX,p.ly-outY,p.lz).applyMatrix4(invBody)
  p.x=_originW.x;p.y=_originW.y;p.z=_originW.z
  p.vx=p.lvx*cosY+p.lvz*sinY
  p.vy=p.lvy
  p.vz=-p.lvx*sinY+p.lvz*cosY

  const fade=1-p.life/max(.05,p.maxLife)
  const sc=p.radius*(p.mode==='surface'?1.55:1.75)*(.65+.35*fade)
  const spd=hypot(p.lvx,p.lvy,p.lvz)
  const stretch=p.mode==='surface'?1.25:(1.2+min(3.0,spd*.25))
  p.mesh.position.set(p.x,p.y,p.z)
  p.mesh.scale.set(sc,sc*stretch,sc)
  _dropDir.set(p.lvx,p.lvy,p.lvz).transformDirection(invBody)
  if(_dropDir.lengthSq()>.001)p.mesh.quaternion.setFromUnitVectors(flowUp,_dropDir)
  p.mesh.visible=true
 }

 if(fs.puddle.coolant>.01&&fs.puddle.coolantRadius>0){
  const px=fs.puddle.coolantX||origins.coolant[0]
  const pz=fs.puddle.coolantZ||origins.coolant[2]
  _originW.set(px,origins.coolant[1],pz).applyMatrix4(invBody)
  if(!fs.puddle.coolantWorld)fs.puddle.coolantWorld={x:_originW.x,y:groundY+.014,z:_originW.z}
  const pw=fs.puddle.coolantWorld
  vis.coolantPuddle.position.set(pw.x,pw.y,pw.z)
  vis.coolantPuddle.scale.setScalar(fs.puddle.coolantRadius)
  vis.coolPudMat.opacity=min(.46,fs.puddle.coolant*.46)
  vis.coolantPuddle.visible=true
 }else{
  vis.coolantPuddle.visible=false
 }
 if(fs.puddle.fuel>.01&&fs.puddle.fuelRadius>0){
  // Start the low-width diesel trail with a compact dark wet mark directly under the fuel tank leak.
  const outlet=fs.fuelEvent?.streams?.[0]
  const px=outlet?outlet.lx+.045:fs.puddle.fuelX||origins.fuel[0]
  const pz=outlet?.lz??(fs.puddle.fuelZ||origins.fuel[2])
  _originW.set(px,origins.fuel[1],pz).applyMatrix4(invBody)
  if(!fs.puddle.fuelWorld){
   const s0=sampleSurfaceSlope(t,_originW.x,_originW.z,mode)
   fs.puddle.fuelWorld={x:_originW.x,y:s0.y+.024,z:_originW.z,yaw:t.yaw||0,nx:s0.nx,ny:s0.ny,nz:s0.nz}
  }
  const pw=fs.puddle.fuelWorld
  vis.fuelPuddle.position.set(pw.x,pw.y,pw.z)
  alignToSurface(vis.fuelPuddle,pw.nx||0,pw.ny??1,pw.nz||0,pw.yaw||0)
  vis.fuelPuddle.scale.set(.075+fs.puddle.fuelRadius*.26,1,.13+fs.puddle.fuelRadius*.68)
  vis.fuelPudMat.opacity=min(.96,.72+fs.puddle.fuel*.36)
  vis.fuelPuddle.visible=true
 }else{
  vis.fuelPuddle.visible=false
 }

 syncStainMeshes(t)
 syncDecalMeshes(t)
 syncGroundTrailMeshes(t)
 syncSeizureVisuals(t,cam)
}
