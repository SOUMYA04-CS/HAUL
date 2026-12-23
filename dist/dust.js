// Surface-dependent tyre dust emission, asphalt skid smoke, and dirt accumulation
// for Eicher Pro 6048 XP and Volvo FMX D11.
// Reuses existing route, garage, off-road and skid-strength models with bounded pools
// and uniform fixed-substep integration for frame-rate independence.

import {T,mat,mesh} from './parts.js'
import {locate,bridge,total,height as roughHeight} from './course.js'
import {linkHeight,onLinkRoad} from './garage.js'
import {isOnOffroadDirt} from './tracks.js'
import {skidStrength} from './skid.js'

const {abs,min,max,sin,cos,exp,sqrt}=Math
const clamp=(x,lo,hi)=>min(hi,max(lo,x))

export const MAX_DUST_PARTICLES=36

export const SURFACE_PROPS=Object.freeze({
 cleanAsphalt: Object.freeze({id:'cleanAsphalt', dustFactor:0,   dirtFactor:0,   color:0x9c8264,maxOpacity:0}),
 cleanConcrete:Object.freeze({id:'cleanConcrete',dustFactor:0,   dirtFactor:0,   color:0x9c8264,maxOpacity:0}),
 cleanGarage:  Object.freeze({id:'cleanGarage',  dustFactor:0,   dirtFactor:0,   color:0x9c8264,maxOpacity:0}),
 dustyAsphalt: Object.freeze({id:'dustyAsphalt', dustFactor:.26, dirtFactor:.15, color:0xaa9375,maxOpacity:.16}),
 dirtRoad:     Object.freeze({id:'dirtRoad',     dustFactor:.64, dirtFactor:.55, color:0x9a7b58,maxOpacity:.28}),
 gravelRoad:   Object.freeze({id:'gravelRoad',   dustFactor:.58, dirtFactor:.46, color:0x9b9182,maxOpacity:.25}),
 dryOffroad:   Object.freeze({id:'dryOffroad',   dustFactor:1.0, dirtFactor:.85, color:0xa8845a,maxOpacity:.36}),
 grass:        Object.freeze({id:'grass',        dustFactor:.14, dirtFactor:.12, color:0x8e8264,maxOpacity:.12})
})

const SMOKE_COLOR=0xd4d9de
const MUD_COLOR=new T.Color(0x6e5438)
const GARAGE_X=-25.5,GARAGE_Z=190,LINK_LANE_X=-2.38,LINK_BLEND=110

function linkCentre(z){
 const u=clamp(z/LINK_BLEND,0,1)
 return LINK_LANE_X+(GARAGE_X-LINK_LANE_X)*u*u*(3-2*u)
}

function groundY(x,z,mode){
 if(mode==='flat')return 0
 if(mode==='lane')return roughHeight(x,-z)
 if(onLinkRoad(x,z))return linkHeight(x,z)
 const loc=locate(x,z)
 return abs(loc.offset)<9.6&&!(loc.s<=.5&&z>1)?bridge(-z,x):0
}

// Classify road/terrain surface directly beneath a world-space tyre contact point (x, z).
export function classifySurface(x,z,mode='town'){
 if(mode==='flat')return 'cleanConcrete'
 if(mode==='lane')return abs(x)<=3.45?'gravelRoad':'dryOffroad'

 // 1. Bay 01 garage concrete floor & apron (z = 158..202, x = -35.5..-15.5) -> strictly clean
 if(z>=158&&z<=202&&abs(x-GARAGE_X)<=10.2)return 'cleanGarage'

 // 2. Bardhaman Junction concrete approach plaza (z = -342..-270, x = 9..113) -> strictly clean
 if(z<=-270&&z>=-342&&x>8.85&&x<113)return 'cleanConcrete'

 // 3. Rural dirt link road (off-road track between garage apron and GT Road)
 if(isOnOffroadDirt(x,z)){
  const uOff=abs(x-linkCentre(z))
  if(uOff<=3.7)return 'dirtRoad'
  if(uOff<=4.8)return 'dryOffroad'
  return 'grass'
 }

 // 5. Main Burdwan GT Road & NH 19 paved corridor (starts at z <= 1)
 const loc=locate(x,z)
 if(!(loc.s<=.5&&z>1)){
  if(loc.s>=total-15&&abs(loc.offset)<=13)return 'cleanAsphalt'
  if(abs(loc.offset)<=8.85)return 'cleanAsphalt'
  if(bridge(-z,x)>.25&&abs(loc.offset)<=9.6)return 'cleanAsphalt'
  if(abs(loc.offset)<=12.2)return 'dryOffroad'
 }

 // 6. Open countryside grass & paddy fields
 return 'grass'
}

export function getSurfaceInfo(x,z,mode='town',overrideFn=null){
 const id=typeof overrideFn==='function'?overrideFn(x,z,mode):classifySurface(x,z,mode)
 const base=SURFACE_PROPS[id]||SURFACE_PROPS.cleanAsphalt
 let wetDamp=1
 if(mode==='town'&&id==='dirtRoad'){
  const lh=linkHeight(x,z)
  if(lh<-.045)wetDamp=.45
 }
 return {id:base.id,dustFactor:base.dustFactor,dirtFactor:base.dirtFactor,color:base.color,maxOpacity:base.maxOpacity,wetDamp}
}

function nextRand(st){
 st._rng=(Math.imul(st._rng,1664525)+1013904223)>>>0
 return st._rng/4294967296
}

function ensureDustState(t){
 const wheelCount=(t.axes?.length||4)*2
 if(!t.dustState||t.dustState.wheelAccum.length!==wheelCount){
  t.dustState={
   wheelAccum:new Float64Array(wheelCount),
   smokeAccum:new Float64Array(wheelCount),
   wheelSurfaces:new Array(wheelCount).fill('cleanAsphalt'),
   dustEmitted:0,
   smokeEmitted:0,
   leftDustEmitted:0,
   rightDustEmitted:0,
   liftAxleDustEmitted:0,
   activeCount:0,
   activeDustCount:0,
   activeSmokeCount:0,
   _rng:((t.v?918273:192837)>>>0)
  }
 }
 return t.dustState
}

let sharedDustGeo=null
function getDustGeo(){
 if(!sharedDustGeo)sharedDustGeo=new T.IcosahedronGeometry(.12,1)
 return sharedDustGeo
}

// Build bounded reusable dust/smoke particle pool & dirtable material list for both Eicher and Volvo.
export function buildDustAndDirt(t,scene){
 t.dirt=t.dirt||0
 ensureDustState(t)
 const geo=getDustGeo()
 const pool=[]
 for(let i=0;i<MAX_DUST_PARTICLES;i++){
  const m=mat(0x9c8264,.95,0,{transparent:true,opacity:0,depthWrite:false})
  const p=mesh(scene,geo,m,0,-10,0)
  p.visible=false
  p.renderOrder=2
  pool.push({
   mesh:p,mat:m,active:false,kind:'dust',surfaceId:'cleanAsphalt',
   axle:0,side:0,
   x:0,y:-10,z:0,vx:0,vy:0,vz:0,
   life:0,maxLife:1,scale:.5,maxOpacity:.24
  })
 }
 t.dustPool=pool
 t.dustCursor=0
 t.dirtMats=[]
 t._lastDirtApplied=-1
 collectDirtMats(t)
}

export function clearDustParticles(t){
 if(!t)return
 const st=ensureDustState(t)
 st.wheelAccum.fill(0)
 st.smokeAccum.fill(0)
 st.activeCount=0
 st.activeDustCount=0
 st.activeSmokeCount=0
 if(!t.dustPool)return
 for(const p of t.dustPool){
  p.active=false
  p.mesh.visible=false
  p.mat.opacity=0
 }
}

function collectDirtMats(t){
 if(!t?.root)return
 if(!t.dirtMats)t.dirtMats=[]
 if(t.dirtMats.length)return
 const seen=new Set()
 t.root.traverse(o=>{
  if(!o.isMesh||!o.material||o.userData?.rigidRim||o.material.transparent||o.material.isMeshBasicMaterial)return
  if(!o.userData?.dirtable||seen.has(o.material))return
  const c=o.material.color
  if(!c)return
  seen.add(o.material)
  t.dirtMats.push({mat:o.material,base:c.clone()})
 })
}

export function applyTyreDirt(t){
 if(!t?.root)return
 collectDirtMats(t)
 if(!t.dirtMats.length)return
 const d=clamp(t.dirt||0,0,1)
 if(t._lastDirtApplied===d)return
 t._lastDirtApplied=d
 for(const item of t.dirtMats){
  item.mat.color.copy(item.base).lerp(MUD_COLOR,d*.52)
 }
}

// Compute grounded status and world-space tyre contact point for axle i, side s (-1 left, +1 right).
export function getTyreContact(t,axleIdx,side,mode='town'){
 // 1. Raised Eicher lift axle is airborne -> zero ground contact
 if(!t.v&&axleIdx===2&&(t.lift||0)>.02)return {grounded:false,wx:0,wy:0,wz:0}
 // 2. Rollover / inner-wheel lift
 if(t.rolled)return {grounded:false,wx:0,wy:0,wz:0}
 if((t.innerLift||0)>.01&&((t.ay>0&&side>0)||(t.ay<0&&side<0)))return {grounded:false,wx:0,wy:0,wz:0}
 // 3. Rough-road suspension wheel unload check
 const rw=t.ride?.w?.[axleIdx*2+(side>0?1:0)]
 if(rw&&typeof rw.normalForce==='number'&&rw.normalForce<=-9.6)return {grounded:false,wx:0,wy:0,wz:0}

 const yaw=t.yaw||0,cosY=cos(yaw),sinY=sin(yaw)
 const latX=side*(axleIdx>=2?.96:1.062)
 const alongZ=(t.axes?.[axleIdx]??0)-(t.rear||0)
 const wx=(t.x||0)+latX*cosY+alongZ*sinY
 const wz=(t.z||0)-latX*sinY+alongZ*cosY
 const wy=groundY(wx,wz,mode)
 return {grounded:true,wx,wy,wz,latX,alongZ}
}

function spawnParticle(t,st,kind,surf,contact,axleIdx,side,speed,intensity){
 if(!t.dustPool?.length)return
 const p=t.dustPool[t.dustCursor%t.dustPool.length]
 t.dustCursor=(t.dustCursor+1)%t.dustPool.length

 const yaw=t.yaw||0,cosY=cos(yaw),sinY=sin(yaw)
 const fwdX=-sinY,fwdZ=-cosY
 const absSpeed=abs(speed)
 const dirSign=speed>=0?1:-1
 // Spawn right behind the tyre-to-ground contact patch along actual travel direction (forward or reverse)
 const trailOff=dirSign*((t.R||.52)*.48)
 const jitterLat=(nextRand(st)-.5)*.16
 const sx=contact.wx+trailOff*sinY+jitterLat*cosY
 const sz=contact.wz+trailOff*cosY-jitterLat*sinY
 const sy=contact.wy+(kind==='smoke'?.10:.12)+nextRand(st)*.05

 p.active=true
 p.kind=kind
 p.surfaceId=surf.id
 p.axle=axleIdx
 p.side=side
 p.x=sx;p.y=sy;p.z=sz
 const carry=-dirSign*(.45+min(1.8,absSpeed*.08))
 const outLat=side*(.22+nextRand(st)*.42)+(nextRand(st)-.5)*.35
 p.vx=fwdX*carry+cosY*outLat
 p.vz=fwdZ*carry-sinY*outLat
 p.vy=kind==='smoke'?(.45+nextRand(st)*.45):(.32+nextRand(st)*.55+min(.55,absSpeed*.028))
 p.life=0
 p.maxLife=kind==='smoke'?(.65+nextRand(st)*.45):(.55+nextRand(st)*.50+surf.dustFactor*.20)
 p.scale=(kind==='smoke'?.62:.55)+nextRand(st)*.42+min(.95,absSpeed*.038)*intensity
 p.maxOpacity=kind==='smoke'?min(.42,.18+intensity*.24):min(.40,surf.maxOpacity*(.45+.55*min(1,intensity)))

 p.mat.color.setHex(kind==='smoke'?SMOKE_COLOR:surf.color)
 p.mat.opacity=.02
 p.mesh.position.set(p.x,p.y,p.z)
 p.mesh.scale.setScalar(p.scale*.55)
 p.mesh.visible=true
}

// Frame-rate-independent update of surface-dependent dust, asphalt tyre skid smoke & dirt accumulation.
export function updateDustAndDirt(t,dt,mode='town'){
 if(!t||!(dt>0))return
 const st=ensureDustState(t)
 const axes=t.axes||[]
 const speed=t.speed||0,absSpeed=abs(speed)
 const maxSub=1/120
 const subSteps=max(1,Math.ceil(dt/maxSub-1e-6))
 const h=dt/subSteps
 const speedNorm=clamp((absSpeed-.5)/18,0,1.35)
 const frontSkid=skidStrength(t,true),rearSkid=skidStrength(t,false)
 const driveStart=t.v?2:3
 const wheelspin=(t.pedal||0)>.72&&absSpeed>.5&&((t.diffTraction?.total??1)<.65||abs(t.rearSlip||0)>.14)?clamp((t.pedal-.65)*1.8,0,1):0

 for(let step=0;step<subSteps;step++){
  let dirtSum=0,groundedCount=0

  for(let i=0;i<axes.length;i++){
   const isFront=i<2
   const axleSkid=isFront?frontSkid:rearSkid
   const slip=abs(isFront?(t.frontSlip||0):(t.rearSlip||0))
   const spinBoost=i>=driveStart?wheelspin:0
   const slipBoost=1+clamp(max(slip*2.4,axleSkid*1.4,spinBoost*1.2),0,1.5)
   const axleWeight=i>=2?1.0:.55

   for(let si=0;si<2;si++){
    const side=si===0?-1:1
    const wi=i*2+si
    const c=getTyreContact(t,i,side,mode)
    if(!c.grounded){
     st.wheelSurfaces[wi]='airborne'
     st.wheelAccum[wi]=0
     st.smokeAccum[wi]=0
     continue
    }
    groundedCount++
    const surf=getSurfaceInfo(c.wx,c.wz,mode,t._surfaceOverride)
    st.wheelSurfaces[wi]=surf.id
    dirtSum+=surf.dirtFactor

    // 1. Surface-dependent dust emission (strictly zero on clean asphalt, clean concrete & clean garage)
    if(surf.dustFactor>0&&absSpeed>.5){
     const rate=surf.dustFactor*surf.wetDamp*axleWeight*(1.1+5.6*speedNorm)*slipBoost
     st.wheelAccum[wi]+=rate*h
     let cap=2
     while(st.wheelAccum[wi]>=1&&cap-->0){
      st.wheelAccum[wi]-=1
      spawnParticle(t,st,'dust',surf,c,i,side,speed,surf.dustFactor*surf.wetDamp*(.5+.5*min(1,speedNorm)))
      st.dustEmitted++
      if(side<0)st.leftDustEmitted++
      else st.rightDustEmitted++
      if(!t.v&&i===2)st.liftAxleDustEmitted++
     }
     if(st.wheelAccum[wi]>2)st.wheelAccum[wi]=2
    }else{
     st.wheelAccum[wi]=0
    }

    // 2. Tyre skid smoke during heavy braking or wheelspin on paved asphalt/concrete surfaces
    const smokeTrigger=max(axleSkid,spinBoost*.65)
    const paved=surf.id==='cleanAsphalt'||surf.id==='cleanConcrete'||surf.id==='cleanGarage'||surf.id==='dustyAsphalt'
    if(paved&&smokeTrigger>.12&&absSpeed>1.0){
     const smokeRate=(2.4+smokeTrigger*11.5)*axleWeight
     st.smokeAccum[wi]+=smokeRate*h
     let cap=2
     while(st.smokeAccum[wi]>=1&&cap-->0){
      st.smokeAccum[wi]-=1
      spawnParticle(t,st,'smoke',surf,c,i,side,speed,smokeTrigger)
      st.smokeEmitted++
     }
     if(st.smokeAccum[wi]>2)st.smokeAccum[wi]=2
    }else{
     st.smokeAccum[wi]=0
    }
   }
  }

  // 3. Surface-dependent tyre/chassis dirt accumulation (clean asphalt/concrete adds zero dirt)
  if(groundedCount>0&&dirtSum>0&&absSpeed>.5){
   const avgDirt=dirtSum/groundedCount
   t.dirt=min(1,(t.dirt||0)+absSpeed*h*.00042*avgDirt)
  }

  // 4. Integrate & disperse existing airborne dust and skid smoke particles smoothly
  if(t.dustPool){
   const dragH=exp(-2.4*h),dragV=exp(-1.6*h)
   for(let k=0;k<t.dustPool.length;k++){
    const p=t.dustPool[k]
    if(!p.active)continue
    p.life+=h
    if(p.life>=p.maxLife){
     p.active=false
     p.mesh.visible=false
     p.mat.opacity=0
     continue
    }
    p.vx*=dragH;p.vz*=dragH;p.vy*=dragV
    p.x+=p.vx*h;p.y+=p.vy*h;p.z+=p.vz*h
   }
  }
 }

 // 5. Sync 3D transforms & opacity once per update
 let active=0,activeDust=0,activeSmoke=0
 if(t.dustPool){
  for(let k=0;k<t.dustPool.length;k++){
   const p=t.dustPool[k]
   if(!p.active)continue
   active++
   if(p.kind==='smoke')activeSmoke++
   else activeDust++
   const f=p.life/max(.05,p.maxLife)
   const fadeIn=min(1,f/.12)
   const fadeOut=1-f
   p.mesh.position.set(p.x,p.y,p.z)
   p.mesh.scale.setScalar(p.scale*(.55+f*1.95))
   p.mat.opacity=p.maxOpacity*fadeIn*fadeOut
   p.mesh.visible=true
  }
 }
 st.activeCount=active
 st.activeDustCount=activeDust
 st.activeSmokeCount=activeSmoke
 applyTyreDirt(t)
}
