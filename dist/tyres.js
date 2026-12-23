// Pressure- and load-dependent visual & physical tyre deformation.
// Keeps metal rims rigid, aligns contact patches to the road while spinning/steering,
// maps each inner/outer dual tyre independently, and avoids per-frame geometry allocations.

const {abs,cos,sin,min,max,sqrt,hypot,round}=Math
const clamp=(x,lo,hi)=>min(hi,max(lo,x))
const smoothstep=(e0,e1,x)=>{
 const u=clamp((x-e0)/max(1e-6,e1-e0),0,1)
 return u*u*(3-2*u)
}

export const RIM_BEAD_RADIUS=0.272
export const MIN_LOADED_RADIUS=0.345

// Looking forward: single axle [L, R]; dual axle [L outer, L inner, R inner, R outer].
// Wheel slot 0 is outer (local x = 0), slot 1 is inner (local x = -0.316).
export function tyreIndexForSlot(dual,s,slot=0){
 return dual?(s<0?slot:3-slot):(s<0?0:1)
}

// Compute effective vertical load factor for a wheel end, accounting for payload,
// Eicher raised-axle load transfer, cornering lateral load transfer and rough-terrain dynamics.
export function wheelLoadFactor(t,axle,side,raised=false,rideW=null){
 if(raised||t.rolled)return 0
 const isInner=(t.ay>0&&side>0)||(t.ay<0&&side<0)
 if(isInner&&(t.innerLift||0)>.01)return 0
 const loadFrac=clamp((t.payload||0)/24000,0,1)
 const supportFrac=!t.v?(raised?0:(t.liftSupportFrac??clamp(((t.liftAir??8.5)-1.5)/3.5,0,1))):1
 let baseLoad
 if(axle<2){
  baseLoad=.72+.36*loadFrac
 }else if(!t.v&&axle===2){
  // Unsupported grounded lift axle carries only its unsprung assembly weight, not cargo
  baseLoad=.16+(.56+.68*loadFrac)*supportFrac
 }else{
  const liftBonus=!t.v?1+.25*(raised?1:1-supportFrac):1
  baseLoad=(.72+.68*loadFrac)*liftBonus
 }
 const latShift=clamp((t.ay||0)/12,-.55,.55)
 const latFactor=clamp(1-side*latShift,.15,1.55)
 let dynFactor=1
 if(rideW&&typeof rideW.normalForce==='number'){
  dynFactor=clamp((9.81+rideW.normalForce)/9.81,0,1.85)
 }
 return baseLoad*latFactor*dynFactor
}

// Compute progressive vertical deflection, lateral sidewall bulge and loaded radius for one tyre.
export function computeTyreDeflection(tyre,R,loadFactor=1,airborne=false){
 const cold=tyre?.cold||8
 const bar=clamp(tyre?.bar??cold,0,cold*1.5)
 const pressureRatio=clamp(bar/cold,0,1)
 if(airborne||loadFactor<=.02||(!tyre?.punctured&&pressureRatio>=.94)){
  return {deflection:0,bulge:0,pressureRatio,loadedRadius:R}
 }
 const loss=clamp((.95-pressureRatio)/.95,0,1)
 if(loss<=1e-4){
  return {deflection:0,bulge:0,pressureRatio,loadedRadius:R}
 }
 const softness=.25*loss+.75*loss*loss
 const sidewallH=max(.12,R-RIM_BEAD_RADIUS)
 const loadScale=clamp(.68+.34*loadFactor,.55,1.28)
 const maxDefl=max(.08,R-MIN_LOADED_RADIUS)
 const deflection=clamp(sidewallH*.55*softness*loadScale,0,maxDefl)
 const bulge=deflection*.42
 return {deflection,bulge,pressureRatio,loadedRadius:R-deflection}
}

// Resolve per-slot tyre deformation and shared wheel-hub radius reduction for wheel assembly w ({i, s}).
export function computeWheelTyreState(t,w,rideW=null){
 const R=t.R||(t.v?.553:.52)
 const dual=w.i>=2
 const raised=!t.v&&w.i===2&&(t.lift||0)>.02
 const isInner=(t.ay>0&&w.s>0)||(t.ay<0&&w.s<0)
 const lifted=!t.rolled&&isInner&&(t.innerLift||0)>.01
 const airborne=raised||lifted||!!t.rolled
 const loadFactor=wheelLoadFactor(t,w.i,w.s,raised,rideW)
 const row=t.tyres?.[w.i]
 const count=dual?2:1
 const slots=[]

 // If one dual tyre is deflated while its twin is inflated, the twin carries extra share
 // but stays unflattened at nominal pressure; the punctured tyre deforms based on its own pressure.
 for(let slot=0;slot<count;slot++){
  const tyreIdx=tyreIndexForSlot(dual,w.s,slot)
  const tyre=row?.[tyreIdx]||null
  const d=computeTyreDeflection(tyre,R,loadFactor,airborne)
  slots.push({
   slot,
   tyreIdx,
   deflection:d.deflection,
   bulge:d.bulge,
   pressureRatio:d.pressureRatio,
   loadedRadius:d.loadedRadius,
   flatCut:0,
   excess:0
  })
 }

 const hubDrop=airborne?0:(dual?min(slots[0].deflection,slots[1].deflection):slots[0].deflection)
 for(const sl of slots){
  if(airborne||sl.deflection<=1e-5){
   sl.flatCut=0
   sl.excess=0
  }else{
   sl.flatCut=hubDrop
   sl.excess=max(0,sl.deflection-hubDrop)
  }
 }
 return {airborne,raised,loadFactor,hubDrop,slots}
}

// Deform a single pre-cloned rubber BufferGeometry in-place (zero allocations per frame).
// Road contact patch & sidewall bulge are computed in non-spinning pivot coordinates (u, v)
// so they remain aligned with the road regardless of wheel rotation or steering angle.
export function deformRubberMesh(entry,R,alpha,flatCut,excess,bulge,freeSideSign=0,isDual=false,sideSignWheel=1,rotZ=0,roadYRel=null){
 const {geo,basePos,baseNorm,centerX,isSimple}=entry
 const posAttr=geo.attributes.position
 const normAttr=geo.attributes.normal
 const pos=posAttr.array
 const norm=normAttr?normAttr.array:null
 const total=flatCut+excess+bulge

 if(total<=1e-5){
  if(!entry.deformed)return false
  pos.set(basePos)
  if(norm&&baseNorm)norm.set(baseNorm)
  posAttr.needsUpdate=true
  if(normAttr)normAttr.needsUpdate=true
  entry.deformed=false
  return true
 }

 const c=cos(alpha),sn=sin(alpha)
 const sinC=sin(rotZ),cosC=max(.2,cos(rotZ))
 const baseRoadYRel=roadYRel==null?-(R-flatCut):roadYRel
 const totalDefl=flatCut+excess
 const patchHalf=excess>1e-5?sqrt(max(0,R*R-(R-min(R*.35,totalDefl))**2))*.92:0
 const excessScale=clamp(excess/.14,0,1)
 const rSpan=max(.05,R-RIM_BEAD_RADIUS)
 const n=basePos.length

 for(let k=0;k<n;k+=3){
  const x0=basePos[k],y0=basePos[k+1],z0=basePos[k+2]
  const r=hypot(y0,z0)
  if(r<=RIM_BEAD_RADIUS+1e-5){
   pos[k]=x0;pos[k+1]=y0;pos[k+2]=z0
   if(norm&&baseNorm){norm[k]=baseNorm[k];norm[k+1]=baseNorm[k+1];norm[k+2]=baseNorm[k+2]}
   continue
  }

  const radW=smoothstep(RIM_BEAD_RADIUS,RIM_BEAD_RADIUS+.045,r)
  const u=y0*c-z0*sn
  const v=y0*sn+z0*c

  // 1. Lateral sidewall bulging in the lower sidewall zone (computed first so road plane matches bulged width under camber)
  const xRel=x0-centerX
  let xNew=x0,bulgeStrength=0
  if(bulge>1e-5&&abs(xRel)>.01){
   // The sidewall folds outward below the hub. Weight by direction so
   // the bulge stays above the contact patch as the tyre rotates.
   const height=clamp((r-RIM_BEAD_RADIUS)/rSpan,0,1)
   const lowW=smoothstep(.59,.99,-u/r)
   const swRadW=smoothstep(0,.38,height)*(1-.96*smoothstep(.43,1,height))
   const sideSign=xRel>0?1:-1
   const facingTwin=isDual&&sideSign!==freeSideSign
   const widthGain=bulge*1.32*lowW*(isSimple?max(swRadW,.12):swRadW)
   // The twin centres are 316 mm apart. Keep their facing walls separate.
   const gain=facingTwin?min(widthGain,max(0,.157-abs(xRel))):widthGain
   bulgeStrength=gain/bulge
   xNew=x0+sideSign*bulge*bulgeStrength
  }

  // Exact road plane in wheel pivot coordinates accounting for axle camber tilt (rotZ) and terrain height
  const uRoad=min(-RIM_BEAD_RADIUS-.015,(baseRoadYRel-(sideSignWheel*xNew)*sinC)/cosC)
  const effFlat=max(0,R+uRoad)
  const trans=effFlat*.55+.035
  let uNew=u,vNew=v,flatWeight=0

  // 2. Primary road-plane flattening when wheel hub lowers relative to road
  if(effFlat>1e-5&&u<uRoad+trans){
   const pen=uRoad-u
   if(pen>0){
    const uTarget=uRoad
    const vSpread=1+clamp(pen/rSpan,0,1)*.14*radW
    vNew=v*vSpread
    uNew=u+(uTarget-u)*radW
    flatWeight=radW
   }else{
    const tBlend=1-(u-uRoad)/trans
    const uTarget=u+(uRoad-u)*(tBlend*tBlend*.18)
    uNew=u+(uTarget-u)*radW
    flatWeight=tBlend*tBlend*.25*radW
   }
   if(uNew<uRoad&&radW>.85)uNew=uRoad
  }

  // 3. Unpressurized carcass flattening when a healthy dual twin keeps hub elevated
  if(excess>1e-5){
   if(uNew<-RIM_BEAD_RADIUS*.30&&patchHalf>1e-4){
    const vW=1-smoothstep(patchHalf*.38,patchHalf*1.28,abs(vNew))
    const uW=smoothstep(RIM_BEAD_RADIUS*.30,R*.68,-uNew)
    const pullFactor=vW*uW*excessScale*.85*radW
    uNew=max(uRoad,uNew+(uRoad-uNew)*pullFactor)
    flatWeight=max(flatWeight,pullFactor*.8)
   }
   if(uNew>0){
    const topW=smoothstep(0,R*.85,uNew)
    uNew-=excess*.24*topW*radW
   }
  }

  // Inverse rotate back into wheel-local coordinates
  pos[k]=xNew
  pos[k+1]=uNew*c+vNew*sn
  pos[k+2]=-uNew*sn+vNew*c

  // Smooth analytical normal adjustment (avoids per-triangle faceting and zero allocation)
  if(norm&&baseNorm){
   const nx0=baseNorm[k],ny0=baseNorm[k+1],nz0=baseNorm[k+2]
   let nu=ny0*c-nz0*sn
   let nv=ny0*sn+nz0*c
   let nx=nx0
   if(flatWeight>.02){
    const fw=clamp(flatWeight,0,1)
    nx*=(1-fw*.85)
    nu=nu*(1-fw)-fw
    nv*=(1-fw*.85)
   }
   if(bulgeStrength>.05&&bulge>.005){
    // Tilt the lighting normal across the curved fold.
    const slope=clamp((r-RIM_BEAD_RADIUS)/rSpan-.4,-.35,.35)
    nu+=bulgeStrength*slope*3.5*u/r
    nv+=bulgeStrength*slope*3.5*v/r
   }
   const ny=nu*c+nv*sn
   const nz=-nu*sn+nv*c
   const invLen=1/max(1e-6,hypot(nx,ny,nz))
   norm[k]=nx*invLen
   norm[k+1]=ny*invLen
   norm[k+2]=nz*invLen
  }
 }

 posAttr.needsUpdate=true
 if(normAttr)normAttr.needsUpdate=true
 entry.deformed=true
 return true
}

// Compute hub drops for all wheels on truck t (safe on partial/mock wheel arrays in unit tests).
export function computeTruckTyreStates(t){
 const q=t.ride
 for(let idx=0;idx<(t.wheels?.length||0);idx++){
  const w=t.wheels[idx]
  if(!w)continue
  const rideW=q?.w?.[idx]||null
  const st=computeWheelTyreState(t,w,rideW)
  w.tyreState=st
  w.tyreDrop=st.hubDrop
 }
}

// Apply road-aligned rubber deformation to detailed & simplified wheel meshes (cached when unchanged).
export function applyTruckTyreDeformation(t){
 const R=t.R||(t.v?.553:.52)
 for(let idx=0;idx<(t.wheels?.length||0);idx++){
  const w=t.wheels[idx]
  if(!w?.tyreSlots?.length)continue
  const st=w.tyreState||computeWheelTyreState(t,w,t.ride?.w?.[idx]||null)
  const dual=w.i>=2
  const rideW=t.ride?.w?.[idx]||null
  const phase=w.phase||0
  const alpha=w.s<0?-phase:phase
  const phaseQ=round(alpha*120)
  const sideSignWheel=w.s<0?-1:1
  const rotZ=w.pivot?.rotation?.z||0
  const pivotY=w.pivot?.position?.y??(R-st.hubDrop)
  const rotQ=round(rotZ*500)

  for(const slotObj of w.tyreSlots){
   const sl=st.slots[slotObj.slot]
   if(!sl)continue
   const yRoad=rideW?(slotObj.slot===1&&rideW.roadRawInner!=null?rideW.roadRawInner:(rideW.roadRawOuter??0)):0
   const roadYRel=yRoad-pivotY
   const actualCut=sl.deflection>1e-5?max(0,R+roadYRel):0
   const useFlatCut=rideW?actualCut:sl.flatCut
   const useExcess=rideW?max(0,sl.deflection-actualCut):sl.excess
   const total=sl.deflection+sl.bulge
   const key=total<=1e-5
    ?'rest'
    :`${round(useFlatCut*2000)}:${round(useExcess*2000)}:${round(sl.bulge*2000)}:${phaseQ}:${rotQ}:${round(roadYRel*2000)}`
   if(slotObj.key===key)continue
   slotObj.key=key

   let anyDeformed=false
   for(const entry of slotObj.meshes){
    deformRubberMesh(entry,R,alpha,useFlatCut,useExcess,sl.bulge,slotObj.freeSideSign,dual,sideSignWheel,rotZ,roadYRel)
    if(entry.deformed)anyDeformed=true
   }
   for(const entry of slotObj.lowMeshes){
    deformRubberMesh(entry,R,alpha,useFlatCut,useExcess,sl.bulge,slotObj.freeSideSign,dual,sideSignWheel,rotZ,roadYRel)
    if(entry.deformed)anyDeformed=true
   }
   slotObj.deformed=anyDeformed
  }
 }
}

export function updateTyreDeformation(t){
 computeTruckTyreStates(t)
 applyTruckTyreDeformation(t)
}
