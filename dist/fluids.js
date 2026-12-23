// Fluid leakage visuals, localized surface contamination, and bounded volume-preserving
// dynamic coolant reservoir sloshing for Eicher Pro 6048 XP and Volvo FMX D11.
// Reads existing mechanical failure & fluid states without duplicating fluid consumption.

import {T,pi,mat,group,canvas} from './parts.js'
import {getSpec} from './specs.js'
import {isFailureActive,getFailureSeverity} from './failures.js'

const {abs,min,max,sin,cos,tan,atan,hypot,exp,sqrt}=Math
const clamp=(x,lo,hi)=>min(hi,max(lo,x))
const AMBIENT=32

export const COOLANT_COLOR=0xdc727d
export const OIL_COLOR=0x1a130e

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

// Actual component mounting coordinates in truck body-local space (+X right, +Y up, -Z forward, +Z rear)
export const LEAK_ORIGINS={
 eicher:{
  reservoir:[-1.037,1.861,2.59],
  coolant:[-1.215,1.805,2.554],
  oil:[0.12,0.425,1.66]
 },
 volvo:{
  reservoir:[-0.92,1.64,2.49],
  coolant:[-1.095,1.585,2.454],
  oil:[0.06,0.46,1.62]
 }
}

export const CONTAMINATION_ZONES=[
 'reservoirHousing',
 'leftFrameRail',
 'oilSump',
 'underbodyChassis',
 'frontSuspension',
 'mudguardLeft',
 'mudguardRear'
]

export function getLeakOrigins(v){
 return v?LEAK_ORIGINS.volvo:LEAK_ORIGINS.eicher
}

// Map total cooling-system volume (34 L / 40 L) to visible expansion reservoir volume (5.5 L / 6.5 L).
export function computeReservoirLevel(t){
 const spec=getSpec(!!t.v)
 const systemCapacityL=t.coolantCap||spec.coolantCap||34
 const reservoirCapacityL=spec.coolantReservoirCap||(t.v?6.5:5.5)
 const maxFill=spec.coolantReservoirMaxFrac??0.557
 const minFill=spec.coolantReservoirMinFrac??0.212
 const emptySys=spec.coolantReservoirEmptySystemFrac??0.55
 const sysFrac=clamp((t.coolant??systemCapacityL)/max(1,systemCapacityL),0,1)
 let targetFill=0
 if(sysFrac>emptySys){
  const norm=(sysFrac-emptySys)/max(.05,1-emptySys)
  const hotFrac=clamp(((t.temp??AMBIENT)-(spec.thermostatOpenTemp??82))/35,0,1)
  const thermalExpansion=hotFrac*0.065*norm
  targetFill=clamp(norm*maxFill+thermalExpansion,0,0.88)
 }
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
 for(const name of CONTAMINATION_ZONES)z[name]={coolant:0,oil:0}
 return z
}

export function initFluidState(v){
 const spec=getSpec(!!v)
 const maxFill=spec.coolantReservoirMaxFrac??0.557
 const minFill=spec.coolantReservoirMinFrac??0.212
 const resCap=spec.coolantReservoirCap||(v?6.5:5.5)
 const sysCap=spec.coolantCap||(v?40:34)
 const y0=-RESERVOIR_HALF_Y+2*RESERVOIR_HALF_Y*maxFill
 return {
  coolantLeakRateLps:0,
  oilLeakRateLps:0,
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
   puddle:{coolant:0,oil:0,coolantRadius:0,oilRadius:0},
   coolantEmitAccum:0,
   oilEmitAccum:0,
   coolantEmitted:0,
   oilEmitted:0,
   tyreSplashCount:0,
   blockedCount:0,
   sprayDistanceM:0,
   sprayDirZ:1,
   activeDropCount:0,
   activeVisuals:false,
   _rng:1234567
  }
 }
}

function ensureFluidState(t){
 if(!t.coolantReservoir||!t.fluidState){
  const init=initFluidState(!!t.v)
  if(!t.coolantReservoir)t.coolantReservoir=init.coolantReservoir
  if(!t.fluidState)t.fluidState=init.fluidState
 }
}

function nextRand(fs){
 fs._rng=(fs._rng*1664525+1013904223)>>>0
 return fs._rng/4294967296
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
 cr.maxVertexY=cr.displayFill>0.004?clamp(cr.surfaceY0,-RESERVOIR_HALF_Y,RESERVOIR_HALF_Y):-RESERVOIR_HALF_Y
 cr.outOfBounds=false
 if(t._coolantLiquid)syncLiquidGeometry(t)
}

export function clearFluidParticles(t){
 if(!t)return
 ensureFluidState(t)
 t.fluidState.activeDropCount=0
 t.fluidState.puddle.coolant=0
 t.fluidState.puddle.oil=0
 t.fluidState.puddle.coolantRadius=0
 t.fluidState.puddle.oilRadius=0
 const vis=t._fluidVisuals
 if(!vis)return
 for(const p of vis.pool){p.active=false;p.mesh.visible=false}
 if(vis.coolantPuddle)vis.coolantPuddle.visible=false
 if(vis.oilPuddle)vis.oilPuddle.visible=false
}

export function cleanFluidContamination(t){
 if(!t)return
 ensureFluidState(t)
 for(const name of CONTAMINATION_ZONES){
  t.fluidState.zones[name].coolant=0
  t.fluidState.zones[name].oil=0
 }
 clearFluidParticles(t)
 if(t._fluidVisuals)syncStainMeshes(t)
}

export function extractFluidContamination(t){
 if(!t?.fluidState?.zones)return null
 const out={}
 for(const name of CONTAMINATION_ZONES){
  const z=t.fluidState.zones[name]
  if(z&&(z.coolant>.001||z.oil>.001)){
   out[name]={coolant:+z.coolant.toFixed(4),oil:+z.oil.toFixed(4)}
  }
 }
 return out
}

export function applyFluidContamination(t,raw){
 if(!t)return
 ensureFluidState(t)
 for(const name of CONTAMINATION_ZONES){
  const src=raw&&typeof raw==='object'?raw[name]:null
  t.fluidState.zones[name].coolant=clamp(Number(src?.coolant)||0,0,1)
  t.fluidState.zones[name].oil=clamp(Number(src?.oil)||0,0,1)
 }
 if(t._fluidVisuals)syncStainMeshes(t)
}

// Frame-rate-independent simulation of coolant reservoir level, damped sloshing,
// and localized surface contamination (runs inside advance(), works headlessly in Node).
export function updateFluidSimulation(t,dt){
 if(!t||!(dt>0))return
 ensureFluidState(t)
 const spec=getSpec(!!t.v)
 const cr=t.coolantReservoir
 const fs=t.fluidState

 // 1. Coolant reservoir level (smoothly tracks simulated coolant quantity, distinct from total system volume)
 const lv=computeReservoirLevel(t)
 cr.systemCapacityL=lv.systemCapacityL
 cr.reservoirCapacityL=lv.reservoirCapacityL
 cr.minFill=lv.minFill
 cr.maxFill=lv.maxFill
 cr.targetFill=lv.targetFill
 const fillRate=lv.targetFill>cr.displayFill?3.2:5.0
 cr.displayFill+=(lv.targetFill-cr.displayFill)*(1-exp(-fillRate*dt))
 if(abs(lv.targetFill-cr.displayFill)<.0005)cr.displayFill=lv.targetFill
 cr.fillFrac=cr.displayFill
 cr.reservoirLiters=cr.displayFill*cr.reservoirCapacityL

 // 2. Damped two-axis sloshing in reservoir local coordinates (sub-stepped <= 1/120 s for exact frame-rate independence)
 const maxSub=1/120
 const q=t.ride
 const totalPitch=(t.pitch||0)+(q?.p||0)+atan(t.grade||0)
 const totalRoll=(t.roll||0)*.72+(q?.r||0)
 const running=t.ignition==='running'&&t.fuel>0
 const rpmFrac=running?clamp((t.rpm||600)/(t.v?2100:2250),0,1.2):0
 const wx=9.8,wz=14.5,zeta=0.24
 let rem=dt
 while(rem>1e-9){
  const h=min(rem,maxSub)
  rem-=h
  let vertAcc=0
  if(q){
   vertAcc=clamp(((q.vy||0)-(cr._prevRideVy||0))/max(h,1e-4),-6,6)
   cr._prevRideVy=q.vy||0
  }else{
   cr._prevRideVy=0
  }
  const gEff=clamp(9.81+vertAcc,3.2,18.0)

  // Effective gravity + vehicle acceleration in reservoir local frame:
  // - Forward accel (t.acc > 0 along -Z) -> liquid moves REAR (+Z) -> eqZ > 0
  // - Braking (t.acc < 0) -> liquid moves FRONT (-Z) -> eqZ < 0
  // - Left turn (t.ay < 0 along -X) -> liquid moves RIGHT (+X) -> eqX > 0
  // - Right turn (t.ay > 0 along +X) -> liquid moves LEFT (-X) -> eqX < 0
  // - Uphill / nose-up pitch (totalPitch > 0) -> liquid moves REAR (+Z) -> eqZ > 0
  // - Roll leaning left (totalRoll > 0) -> liquid moves LEFT (-X) -> eqX < 0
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

  if(cr.displayFill<=0.004){
   cr.slopeX=0;cr.slopeZ=0;cr.velX=0;cr.velZ=0
  }else{
   const accX=wx*wx*(eqX-cr.slopeX)-2*zeta*wx*cr.velX+impX
   const accZ=wz*wz*(eqZ-cr.slopeZ)-2*zeta*wz*cr.velZ+impZ
   cr.velX=clamp(cr.velX+accX*h,-12,12)
   cr.velZ=clamp(cr.velZ+accZ*h,-14,14)
   cr.slopeX=clamp(cr.slopeX+cr.velX*h,-1.15,1.15)
   cr.slopeZ=clamp(cr.slopeZ+cr.velZ*h,-1.15,1.15)
  }
 }
 cr.surfaceY0=solveLiquidPlaneY0(cr.displayFill,cr.slopeX,cr.slopeZ)
 cr.volumeFrac=measureLiquidVolumeFrac(cr.surfaceY0,cr.slopeX,cr.slopeZ)

 // 3. Active leakage rates (from existing telemetry/failure state; zero duplicate fluid drain)
 const coolActive=isFailureActive(t,'coolantLeak')&&(t.coolant??0)>0
 const oilActive=isFailureActive(t,'oilLeak')&&(t.oil??0)>0
 let coolRate=0,oilRate=0
 if(coolActive){
  if((t.coolantLeakRateLps||0)>0)coolRate=t.coolantLeakRateLps
  else{
   const sev=getFailureSeverity(t,'coolantLeak')
   const press=running?(1+clamp(((t.temp??AMBIENT)-AMBIENT)/70,0,1)*.65):.35
   coolRate=(spec.coolantLeakMaxLps??.18)*sev*press
  }
 }
 if(oilActive){
  if((t.oilLeakRateLps||0)>0)oilRate=t.oilLeakRateLps
  else{
   const sev=getFailureSeverity(t,'oilLeak')
   const press=running?(.75+clamp((t.oilBar||0)/(spec.oilReliefBar||5.8),0,1)*.85):.25
   oilRate=(spec.oilLeakMaxLps??.14)*sev*press
  }
 }
 t.coolantLeakRateLps=coolRate
 t.oilLeakRateLps=oilRate

 // 4. Speed-dependent airflow spray metrics & localized surface contamination accumulation
 const speed=t.speed||0
 const absSpeed=abs(speed)
 const moveFrac=clamp((absSpeed-.25)/18,0,1)
 const highSpeedFrac=clamp((absSpeed-4)/18,0,1)
 fs.sprayDirZ=speed>=-.05?1:-1
 fs.sprayDistanceM=absSpeed<.25?0:(.35+absSpeed*.22)

 const z=fs.zones
 const coolIntensity=coolRate>0?clamp(coolRate/max(.05,spec.coolantLeakMaxLps??.18),0.1,1.6):0
 const oilIntensity=oilRate>0?clamp(oilRate/max(.05,spec.oilLeakMaxLps??.14),0.1,1.6):0

 if(coolIntensity>0){
  z.reservoirHousing.coolant=min(1,z.reservoirHousing.coolant+dt*coolIntensity*.11)
  z.leftFrameRail.coolant=min(1,z.leftFrameRail.coolant+dt*coolIntensity*(.055+.085*moveFrac))
  if(absSpeed>=.3){
   z.frontSuspension.coolant=min(1,z.frontSuspension.coolant+dt*coolIntensity*.05*moveFrac)
   z.mudguardLeft.coolant=min(1,z.mudguardLeft.coolant+dt*coolIntensity*(.04+.09*moveFrac))
   if(highSpeedFrac>0&&fs.sprayDirZ>0){
    z.mudguardRear.coolant=min(1,z.mudguardRear.coolant+dt*coolIntensity*.065*highSpeedFrac)
   }
  }
  if(absSpeed<.35){
   fs.puddle.coolant=min(1,fs.puddle.coolant+dt*coolIntensity*.09)
   fs.puddle.coolantRadius=.08+.30*sqrt(fs.puddle.coolant)
  }
 }else{
  const dryRate=.012+.0035*absSpeed
  for(const name of CONTAMINATION_ZONES){
   if(z[name].coolant>0)z[name].coolant=max(0,z[name].coolant-dryRate*dt)
  }
  if(fs.puddle.coolant>0){
   fs.puddle.coolant=max(0,fs.puddle.coolant-.008*dt)
   fs.puddle.coolantRadius=fs.puddle.coolant>0?.08+.30*sqrt(fs.puddle.coolant):0
  }
 }

 if(oilIntensity>0){
  z.oilSump.oil=min(1,z.oilSump.oil+dt*oilIntensity*.095)
  z.underbodyChassis.oil=min(1,z.underbodyChassis.oil+dt*oilIntensity*(.035+.09*moveFrac))
  if(absSpeed>=.3){
   z.frontSuspension.oil=min(1,z.frontSuspension.oil+dt*oilIntensity*.06*moveFrac)
   if(fs.sprayDirZ>0){
    z.mudguardLeft.oil=min(1,z.mudguardLeft.oil+dt*oilIntensity*.035*moveFrac)
    z.mudguardRear.oil=min(1,z.mudguardRear.oil+dt*oilIntensity*.075*highSpeedFrac)
   }
  }
  if(absSpeed<.35){
   fs.puddle.oil=min(1,fs.puddle.oil+dt*oilIntensity*.075)
   fs.puddle.oilRadius=.07+.28*sqrt(fs.puddle.oil)
  }
 }

 if(absSpeed>=.6){
  if(fs.puddle.coolant>0){
   fs.puddle.coolant=max(0,fs.puddle.coolant-dt*.45)
   fs.puddle.coolantRadius=fs.puddle.coolant>0?.08+.30*sqrt(fs.puddle.coolant):0
  }
  if(fs.puddle.oil>0){
   fs.puddle.oil=max(0,fs.puddle.oil-dt*.35)
   fs.puddle.oilRadius=fs.puddle.oil>0?.07+.28*sqrt(fs.puddle.oil):0
  }
 }

 const sloshing=abs(cr.velX)+abs(cr.velZ)>.015||abs(cr.targetFill-cr.displayFill)>.002
 fs.activeVisuals=coolRate>0||oilRate>0||fs.activeDropCount>0||sloshing
}

// 3D VISUALS: Bounded Sloshing Liquid Mesh, Reusable Droplet Pool, Stains & Puddles
let sharedDropGeo=null,sharedPuddleGeo=null,sharedStainGeo=null
let sharedCoolDropMat=null,sharedOilDropMat=null
let sharedCoolStainTex=null,sharedOilStainTex=null

function getSharedAssets(){
 if(!sharedDropGeo){
  sharedDropGeo=new T.SphereGeometry(1,6,5)
  sharedPuddleGeo=new T.CircleGeometry(1,16)
  sharedPuddleGeo.rotateX(-pi/2)
  sharedStainGeo=new T.PlaneGeometry(1,1)
  sharedCoolDropMat=mat(COOLANT_COLOR,.16,.05,{transparent:true,opacity:.74,depthWrite:false})
  sharedOilDropMat=mat(OIL_COLOR,.11,.22,{transparent:true,opacity:.94})
  sharedCoolStainTex=canvas(96,96,(c,w,h)=>{
   const g=c.createRadialGradient(w*.5,h*.5,2,w*.5,h*.5,w*.48)
   g.addColorStop(0,'rgba(220,114,125,0.82)')
   g.addColorStop(.55,'rgba(205,96,110,0.48)')
   g.addColorStop(1,'rgba(205,96,110,0)')
   c.fillStyle=g;c.fillRect(0,0,w,h)
  })
  sharedOilStainTex=canvas(96,96,(c,w,h)=>{
   const g=c.createRadialGradient(w*.5,h*.5,2,w*.5,h*.5,w*.48)
   g.addColorStop(0,'rgba(20,14,10,0.94)')
   g.addColorStop(.55,'rgba(28,20,14,0.68)')
   g.addColorStop(1,'rgba(28,20,14,0)')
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
 const liqMat=mat(COOLANT_COLOR,.18,.04,{transparent:true,opacity:.84})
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
 if(fill<=0.004){
  cl.mesh.visible=false
  cr.minVertexY=-RESERVOIR_HALF_Y
  cr.maxVertexY=-RESERVOIR_HALF_Y
  cr.outOfBounds=false
  cl.lastKey='empty'
  return
 }
 cl.mesh.visible=true
 const sx=cr.slopeX,sz=cr.slopeZ,y0=cr.surfaceY0
 const key=`${Math.round(fill*2000)}:${Math.round(sx*500)}:${Math.round(sz*500)}`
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

export function buildFluidVisuals(t,body,scene){
 ensureFluidState(t)
 getSharedAssets()
 if(!t._coolantLiquid)buildCoolantLiquid(t,body)

 const v=!!t.v
 const origins=getLeakOrigins(v)
 const pool=[]
 const countPerFluid=20
 for(let i=0;i<countPerFluid*2;i++){
  const type=i<countPerFluid?'coolant':'oil'
  const m=new T.Mesh(sharedDropGeo,type==='coolant'?sharedCoolDropMat:sharedOilDropMat)
  m.visible=false
  m.renderOrder=2
  scene.add(m)
  pool.push({
   type,mesh:m,active:false,
   x:0,y:0,z:0,vx:0,vy:0,vz:0,
   life:0,maxLife:1,radius:.014,isSplash:false
  })
 }

 const coolPudMat=new T.MeshStandardMaterial({
  map:sharedCoolStainTex.map,color:0xffffff,roughness:.12,metalness:.06,
  transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
 })
 const oilPudMat=new T.MeshStandardMaterial({
  map:sharedOilStainTex.map,color:0xffffff,roughness:.08,metalness:.24,
  transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
 })
 const coolantPuddle=new T.Mesh(sharedPuddleGeo,coolPudMat)
 coolantPuddle.visible=false;coolantPuddle.renderOrder=0
 scene.add(coolantPuddle)
 const oilPuddle=new T.Mesh(sharedPuddleGeo,oilPudMat)
 oilPuddle.visible=false;oilPuddle.renderOrder=0
 scene.add(oilPuddle)

 const stainGrp=group(body)
 stainGrp.name='Fluid contamination'
 const res=origins.reservoir,sump=origins.oil
 const zoneLayout={
  reservoirHousing:{pos:[res[0]-.02,res[1]-.20,res[2]],rot:[-pi/2,0,0],size:[.34,.22]},
  leftFrameRail:{pos:[-1.18,v?.88:.96,v?2.85:2.95],rot:[0,-pi/2,0],size:[.92,.36]},
  oilSump:{pos:[sump[0],sump[1]+.02,sump[2]+.10],rot:[pi/2,0,0],size:[.46,.72]},
  underbodyChassis:{pos:[0,.60,v?2.85:3.15],rot:[pi/2,0,0],size:[.78,1.65]},
  frontSuspension:{pos:[-.62,.58,t.axes[1]],rot:[0,-pi/2,0],size:[.65,.32]},
  mudguardLeft:{pos:[-1.16,.76,t.axes[1]+.55],rot:[0,-pi/2,0],size:[.55,.46]},
  mudguardRear:{pos:[-.96,.62,t.axes[t.axes.length-1]+.56],rot:[0,0,0],size:[.54,.52]}
 }
 const stains={}
 for(const name of CONTAMINATION_ZONES){
  const cfg=zoneLayout[name]
  const cMat=new T.MeshStandardMaterial({
   map:sharedCoolStainTex.map,color:0xffffff,roughness:.14,metalness:.06,
   transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,
   polygonOffset:true,polygonOffsetFactor:-2
  })
  const oMat=new T.MeshStandardMaterial({
   map:sharedOilStainTex.map,color:0xffffff,roughness:.09,metalness:.24,
   transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,
   polygonOffset:true,polygonOffsetFactor:-3
  })
  const cMesh=new T.Mesh(sharedStainGeo,cMat)
  cMesh.position.set(cfg.pos[0],cfg.pos[1],cfg.pos[2])
  cMesh.rotation.set(cfg.rot[0],cfg.rot[1],cfg.rot[2])
  cMesh.scale.set(cfg.size[0],cfg.size[1],1)
  cMesh.visible=false;cMesh.renderOrder=1
  stainGrp.add(cMesh)

  const oMesh=new T.Mesh(sharedStainGeo,oMat)
  oMesh.position.set(cfg.pos[0],cfg.pos[1]+.004,cfg.pos[2])
  oMesh.rotation.set(cfg.rot[0],cfg.rot[1],cfg.rot[2])
  oMesh.scale.set(cfg.size[0],cfg.size[1],1)
  oMesh.visible=false;oMesh.renderOrder=1
  stainGrp.add(oMesh)

  stains[name]={cMesh,oMesh,cMat,oMat,baseW:cfg.size[0],baseH:cfg.size[1]}
 }

 t._fluidVisuals={
  body,scene,pool,coolantPuddle,oilPuddle,coolPudMat,oilPudMat,stains,
  coolCursor:0,oilCursor:countPerFluid,countPerFluid
 }
 syncStainMeshes(t)
 return t._fluidVisuals
}

function syncStainMeshes(t){
 const vis=t._fluidVisuals
 if(!vis)return
 const zones=t.fluidState.zones
 for(const name of CONTAMINATION_ZONES){
  const z=zones[name],s=vis.stains[name]
  if(!z||!s)continue
  const cVal=z.coolant||0,oVal=z.oil||0
  if(cVal>.01){
   s.cMesh.visible=true
   s.cMat.opacity=min(.64,cVal*.64)
   const sc=.65+.35*sqrt(cVal)
   s.cMesh.scale.set(s.baseW*sc,s.baseH*sc,1)
  }else{
   s.cMesh.visible=false;s.cMat.opacity=0
  }
  if(oVal>.01){
   s.oMesh.visible=true
   s.oMat.opacity=min(.88,oVal*.88)
   const sc=.60+.45*sqrt(oVal)
   s.oMesh.scale.set(s.baseW*sc,s.baseH*sc,1)
  }else{
   s.oMesh.visible=false;s.oMat.opacity=0
  }
 }
}

const _originW=new T.Vector3()

function clampAgainstSolidPanels(lx,ly,lz,v){
 if(ly>1.24&&lz<2.38&&abs(lx)<1.20){
  const dx=1.20-abs(lx),dy=ly-1.24,dz=2.38-lz
  if(dy<=dx&&dy<=dz)return {hit:true,x:lx,y:1.23,z:lz}
  if(dz<=dx)return {hit:true,x:lx,y:ly,z:2.39}
  return {hit:true,x:(lx<0?-1.21:1.21),y:ly,z:lz}
 }
 const bedStart=v?2.68:2.73
 if(ly>1.30&&lz>bedStart&&abs(lx)<1.22){
  const dx=1.22-abs(lx),dy=ly-1.30
  if(dy<=dx)return {hit:true,x:lx,y:1.29,z:lz}
  return {hit:true,x:(lx<0?-1.23:1.23),y:ly,z:lz}
 }
 return {hit:false,x:lx,y:ly,z:lz}
}

function spawnDroplet(t,vis,type,worldOrigin,speed,yaw,ay,acc,isSplash=false){
 const fs=t.fluidState
 const start=type==='coolant'?0:vis.countPerFluid
 const cursorKey=type==='coolant'?'coolCursor':'oilCursor'
 const idx=start+(vis[cursorKey]%vis.countPerFluid)
 vis[cursorKey]=(vis[cursorKey]+1)%vis.countPerFluid
 const p=vis.pool[idx]

 const fwdX=-sin(yaw),fwdZ=-cos(yaw)
 const rightX=cos(yaw),rightZ=-sin(yaw)
 const absSpeed=abs(speed)
 const dirSign=speed>=0?1:-1
 const airScale=type==='coolant'?.56:.36
 const airV=absSpeed<.3?0:absSpeed*airScale*(.75+.5*nextRand(fs))
 const latThrow=clamp(-(ay||0)*.14,-1.4,1.4)+(nextRand(fs)-.5)*(type==='coolant'?.14:.08)
 const longAccelKick=clamp((acc||0)*.08,-.6,.6)

 p.active=true
 p.isSplash=isSplash
 p.x=worldOrigin.x+(nextRand(fs)-.5)*.03
 p.y=worldOrigin.y+(nextRand(fs)-.5)*.015
 p.z=worldOrigin.z+(nextRand(fs)-.5)*.03

 const relBack=isSplash?(absSpeed*.38*(.7+.5*nextRand(fs))):(airV+longAccelKick)
 p.vx=fwdX*(speed-dirSign*relBack)+rightX*latThrow
 p.vz=fwdZ*(speed-dirSign*relBack)+rightZ*latThrow
 p.vy=isSplash?(1.1+min(2.2,absSpeed*.12)*(.6+.5*nextRand(fs))):-(type==='coolant'?.18:.08)
 p.life=0
 p.maxLife=isSplash?(.28+.22*nextRand(fs)):(type==='coolant'?(.55+.45*nextRand(fs)):(.65+.55*nextRand(fs)))
 p.radius=isSplash?(type==='coolant'?.010:.013):(type==='coolant'?(.011+.005*nextRand(fs)):(.015+.007*nextRand(fs)))

 p.mesh.position.set(p.x,p.y,p.z)
 p.mesh.scale.setScalar(p.radius)
 p.mesh.visible=true
}

export function updateFluidVisuals(t,dt,mode='town'){
 if(!t)return
 ensureFluidState(t)
 syncLiquidGeometry(t)
 const vis=t._fluidVisuals
 if(!vis)return

 const fs=t.fluidState
 const origins=getLeakOrigins(!!t.v)
 const speed=t.speed||0,absSpeed=abs(speed),yaw=t.yaw||0
 const groundY=t.root?.position?.y||0
 vis.body.updateWorldMatrix(true,false)

 if(dt>0){
  const coolRate=t.coolantLeakRateLps||0
  const oilRate=t.oilLeakRateLps||0
  if(coolRate>0&&(t.coolant??0)>0){
   const hz=(2.2+coolRate*26)*(1+min(1.4,absSpeed/12))
   fs.coolantEmitAccum+=hz*dt
   let cap=3
   while(fs.coolantEmitAccum>=1&&cap-->0){
    fs.coolantEmitAccum-=1
    _originW.set(origins.coolant[0],origins.coolant[1],origins.coolant[2]).applyMatrix4(vis.body.matrixWorld)
    spawnDroplet(t,vis,'coolant',_originW,speed,yaw,t.ay,t.acc,false)
    fs.coolantEmitted++
   }
   if(fs.coolantEmitAccum>3)fs.coolantEmitAccum=3
  }else{
   fs.coolantEmitAccum=0
  }

  if(oilRate>0&&(t.oil??0)>0){
   const hz=(1.3+oilRate*20)*(1+min(1.1,absSpeed/14))
   fs.oilEmitAccum+=hz*dt
   let cap=3
   while(fs.oilEmitAccum>=1&&cap-->0){
    fs.oilEmitAccum-=1
    _originW.set(origins.oil[0],origins.oil[1],origins.oil[2]).applyMatrix4(vis.body.matrixWorld)
    spawnDroplet(t,vis,'oil',_originW,speed,yaw,t.ay,t.acc,false)
    fs.oilEmitted++
   }
   if(fs.oilEmitAccum>3)fs.oilEmitAccum=3
  }else{
   fs.oilEmitAccum=0
  }

  if(absSpeed>1.5&&(coolRate>0||oilRate>0)){
   const splashType=coolRate>0?'coolant':'oil'
   const wetLevel=splashType==='coolant'?fs.zones.leftFrameRail.coolant:fs.zones.underbodyChassis.oil
   if(wetLevel>.08&&nextRand(fs)<min(.55,absSpeed*.035)*dt*12){
    const wx=splashType==='coolant'?-1.06:-0.98
    const wz=t.axes[1]+(speed>=0?.22:-.22)
    _originW.set(wx,(t.R||.52)*.65,wz).applyMatrix4(vis.body.matrixWorld)
    spawnDroplet(t,vis,splashType,_originW,speed,yaw,t.ay,t.acc,true)
    fs.tyreSplashCount++
   }
  }
 }

 let activeCount=0
 const invBody=vis.body.matrixWorld
 const cosY=cos(yaw),sinY=sin(yaw)
 for(let i=0;i<vis.pool.length;i++){
  const p=vis.pool[i]
  if(!p.active)continue
  if(dt>0){
   p.life+=dt
   if(p.life>=p.maxLife){p.active=false;p.mesh.visible=false;continue}
   const drag=p.type==='coolant'?1.45:0.75
   p.vx*=exp(-drag*dt)
   p.vz*=exp(-drag*dt)
   p.vy-=9.81*dt
   p.x+=p.vx*dt
   p.y+=p.vy*dt
   p.z+=p.vz*dt

   const dxW=p.x-(t.x||0),dzW=p.z-(t.z||0)
   const lx=dxW*cosY-dzW*sinY
   const lz=dxW*sinY+dzW*cosY+(t.rear||0)
   const ly=p.y-groundY
   const blk=clampAgainstSolidPanels(lx,ly,lz,!!t.v)
   if(blk.hit){
    fs.blockedCount++
    const dzR=blk.z-(t.rear||0)
    p.x=(t.x||0)+blk.x*cosY+dzR*sinY
    p.z=(t.z||0)-blk.x*sinY+dzR*cosY
    p.y=groundY+blk.y
    p.vx*=.25;p.vz*=.25;p.vy=min(p.vy,-.2)
   }

   if(p.y<=groundY+.015){
    p.active=false
    p.mesh.visible=false
    continue
   }
  }
  activeCount++
  const fade=1-p.life/p.maxLife
  const sc=p.radius*(.45+.55*fade)
  const spd=hypot(p.vx,p.vy,p.vz)
  const stretch=1+min(2.6,spd*.16)
  p.mesh.position.set(p.x,p.y,p.z)
  p.mesh.scale.set(sc,sc*stretch,sc)
  p.mesh.visible=true
 }
 fs.activeDropCount=activeCount

 if(fs.puddle.coolant>.01&&fs.puddle.coolantRadius>0){
  _originW.set(origins.coolant[0],origins.coolant[1],origins.coolant[2]).applyMatrix4(invBody)
  vis.coolantPuddle.position.set(_originW.x,groundY+.014,_originW.z)
  vis.coolantPuddle.scale.setScalar(fs.puddle.coolantRadius)
  vis.coolPudMat.opacity=min(.48,fs.puddle.coolant*.48)
  vis.coolantPuddle.visible=true
 }else{
  vis.coolantPuddle.visible=false
 }
 if(fs.puddle.oil>.01&&fs.puddle.oilRadius>0){
  _originW.set(origins.oil[0],origins.oil[1],origins.oil[2]).applyMatrix4(invBody)
  vis.oilPuddle.position.set(_originW.x,groundY+.015,_originW.z)
  vis.oilPuddle.scale.setScalar(fs.puddle.oilRadius)
  vis.oilPudMat.opacity=min(.78,fs.puddle.oil*.78)
  vis.oilPuddle.visible=true
 }else{
  vis.oilPuddle.visible=false
 }

 syncStainMeshes(t)
 fs.activeVisuals=activeCount>0||(t.coolantLeakRateLps||0)>0||(t.oilLeakRateLps||0)>0||abs(t.coolantReservoir.velX)+abs(t.coolantReservoir.velZ)>.015||abs(t.coolantReservoir.targetFill-t.coolantReservoir.displayFill)>.002
}
