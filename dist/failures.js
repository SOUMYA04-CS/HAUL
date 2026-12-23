// Lightweight, extensible mechanical failure manager (Phase 4, Checkpoints A & B).
// Probability settings are configuration-only in Phase 4 (random scheduling starts in Phase 5).
import {extractVehicleCondition,applyVehicleCondition} from './storage.js'
import {clearFluidParticles,snapCoolantReservoir} from './fluids.js'

const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const finite=(v,fallback)=>typeof v==='number'&&Number.isFinite(v)?v:fallback
const AMBIENT=32

export const FAILURE_DEFS={
 // Phase 4A: Electrical, cooling & lubrication
 batteryDeterioration:{
  id:'batteryDeterioration',
  label:'Battery deterioration',
  description:'Lowers 24 V pack voltage and usable capacity, slowing or preventing engine cranking.',
  system:'electrical',
  defaultSeverity:0.7,
  supportsSeverity:true
 },
 alternatorFailure:{
  id:'alternatorFailure',
  label:'Alternator failure',
  description:'Reduces or stops battery recharging while the engine remains running.',
  system:'electrical',
  defaultSeverity:1.0,
  supportsSeverity:true
 },
 starterFailure:{
  id:'starterFailure',
  label:'Starter motor failure',
  description:'Prevents engine cranking on restart without stopping an already running engine.',
  system:'electrical',
  defaultSeverity:1.0,
  supportsSeverity:false
 },
 coolantLeak:{
  id:'coolantLeak',
  label:'Coolant leakage',
  description:'Gradually drains coolant over time, causing overheating, power derating and engine wear.',
  system:'cooling',
  defaultSeverity:0.6,
  supportsSeverity:true
 },
 fuelLeak:{
  id:'fuelLeak',
  label:'Diesel fuel tank leakage',
  description:'Gradually drains diesel from the fuel tank, even with the engine off. An empty tank stops the engine.',
  system:'fuel',
  defaultSeverity:0.6,
  supportsSeverity:true
 },
 radiatorFanFailure:{
  id:'radiatorFanFailure',
  label:'Radiator fan failure',
  description:'Reduces or disables radiator fan cooling at low speed while preserving natural airflow.',
  system:'cooling',
  defaultSeverity:1.0,
  supportsSeverity:true
 },
 // Phase 4B: Engine, drivetrain, pneumatic brakes, tyres & suspension
 engineDeterioration:{
  id:'engineDeterioration',
  label:'Engine deterioration',
  description:'Progressively reduces available engine torque and full-throttle acceleration.',
  system:'engine',
  defaultSeverity:0.6,
  supportsSeverity:true
 },
 engineBreakdown:{
  id:'engineBreakdown',
  label:'Engine breakdown',
  description:'Halts combustion and blocks restart until repaired while preserving coasting momentum.',
  system:'engine',
  defaultSeverity:1.0,
  supportsSeverity:false
 },
 turboFailure:{
  id:'turboFailure',
  label:'Turbocharger failure',
  description:'Reduces or eliminates turbo boost pressure and load response.',
  system:'engine',
  defaultSeverity:1.0,
  supportsSeverity:true
 },
 clutchSlip:{
  id:'clutchSlip',
  label:'Clutch slip',
  description:'Lowers clutch clamping capacity, causing RPM flare, clutch heat and weaker drive.',
  system:'drivetrain',
  defaultSeverity:0.65,
  supportsSeverity:true
 },
 gearboxFailure:{
  id:'gearboxFailure',
  label:'Gearbox failure',
  description:'Adds shift delays and can reject upper or all gear engagements while preserving Neutral.',
  system:'drivetrain',
  defaultSeverity:0.65,
  supportsSeverity:true
 },
 airCompressorFailure:{
  id:'airCompressorFailure',
  label:'Air compressor failure',
  description:'Slows or stops pneumatic brake air reservoir recovery while driving.',
  system:'brakes',
  defaultSeverity:1.0,
  supportsSeverity:true
 },
 primaryBrakeLeak:{
  id:'primaryBrakeLeak',
  label:'Primary brake circuit leak',
  description:'Bleeds air pressure from the primary (front) brake reservoir only.',
  system:'brakes',
  defaultSeverity:0.7,
  supportsSeverity:true
 },
 secondaryBrakeLeak:{
  id:'secondaryBrakeLeak',
  label:'Secondary brake circuit leak',
  description:'Bleeds air pressure from the secondary (rear) brake reservoir only.',
  system:'brakes',
  defaultSeverity:0.7,
  supportsSeverity:true
 },
 brakeDeterioration:{
  id:'brakeDeterioration',
  label:'Brake deterioration',
  description:'Progressively reduces service and parking brake stopping force.',
  system:'brakes',
  defaultSeverity:0.6,
  supportsSeverity:true
 },
 tyrePuncture:{
  id:'tyrePuncture',
  label:'Tyre puncture',
  description:'Deflates the affected tyre, adding rolling drag and steering pull when grounded.',
  system:'tyres',
  defaultSeverity:1.0,
  supportsSeverity:false,
  supportsTarget:true
 },
 shockAbsorberFailure:{
  id:'shockAbsorberFailure',
  label:'Shock absorber failure',
  description:'Reduces suspension damping on the affected wheel or axle over bumps.',
  system:'suspension',
  defaultSeverity:0.85,
  supportsSeverity:true,
  supportsTarget:true
 },
 springFailure:{
  id:'springFailure',
  label:'Suspension spring failure',
  description:'Weakens spring stiffness and lowers ride height on the affected wheel or axle.',
  system:'suspension',
  defaultSeverity:0.65,
  supportsSeverity:true,
  supportsTarget:true
 },
 liftAxleAirLeak:{
  id:'liftAxleAirLeak',
  label:'Lift-axle air leak',
  description:'Drains Eicher\'s dedicated lift-axle air tank without affecting brake reservoirs.',
  system:'suspension',
  defaultSeverity:0.7,
  supportsSeverity:true,
  eicherOnly:true
 }
}

export const FAILURE_IDS=Object.keys(FAILURE_DEFS)
export const PHASE4A_FAILURE_IDS=['batteryDeterioration','alternatorFailure','starterFailure','coolantLeak','fuelLeak','radiatorFanFailure']

export function isFailureSupportedForTruck(v,id){
 const def=FAILURE_DEFS[id]
 if(!def)return false
 if(def.eicherOnly&&!!v)return false
 return true
}

export function isFailureSupported(t,id){
 if(!t)return false
 return isFailureSupportedForTruck(!!t.v,id)
}

export function getSupportedFailureIds(v=false){
 return FAILURE_IDS.filter(id=>isFailureSupportedForTruck(v,id))
}

function defaultEntry(id){
 const def=FAILURE_DEFS[id]
 const base={enabled:true,probability:0,active:false,severity:0,diagnostic:false}
 if(def?.supportsTarget)base.targets=[]
 return base
}

export function createFailureMap(v=false){
 const map={}
 for(const id of getSupportedFailureIds(v))map[id]=defaultEntry(id)
 return map
}

export function initFailures(v=false){
 return {failures:createFailureMap(v)}
}

export function ensureFailures(t){
 const supported=getSupportedFailureIds(!!t?.v)
 if(!t.failures||typeof t.failures!=='object')t.failures=createFailureMap(!!t?.v)
 for(const id of supported){
  if(!t.failures[id]||typeof t.failures[id]!=='object'){
   t.failures[id]=defaultEntry(id)
  }else if(FAILURE_DEFS[id].supportsTarget&&!Array.isArray(t.failures[id].targets)){
   t.failures[id].targets=[]
  }
 }
 delete t.failures.oilLeak
 for(const id of FAILURE_IDS){
  if(!isFailureSupported(t,id)&&id in t.failures)delete t.failures[id]
 }
 return t.failures
}

export function getFailure(t,id){
 if(!t||!isFailureSupported(t,id))return null
 return ensureFailures(t)[id]
}

export function isFailureActive(t,id){
 if(!isFailureSupported(t,id))return false
 return !!(t?.failures?.[id]?.active)
}

export function getFailureSeverity(t,id){
 if(!isFailureSupported(t,id))return 0
 const f=t?.failures?.[id]
 if(!f||!f.active)return 0
 return clamp(finite(f.severity,FAILURE_DEFS[id]?.defaultSeverity??1),0,1)
}

export function getFailureTargets(t,id){
 if(!isFailureSupported(t,id))return []
 const f=t?.failures?.[id]
 if(!f||!Array.isArray(f.targets))return []
 return f.targets.map(x=>({...x}))
}

export function getSuspensionFailureSeverity(t,id,axle,side=0){
 if(!isFailureSupported(t,id))return 0
 const f=t?.failures?.[id]
 if(!f||!f.active)return 0
 if(Array.isArray(f.targets)&&f.targets.length){
  let best=0
  for(const tg of f.targets){
   const axleMatch=tg.axle===-1||tg.axle===axle
   const sideMatch=tg.side===0||side===0||tg.side===side
   if(axleMatch&&sideMatch){
    best=Math.max(best,clamp(finite(tg.severity,f.severity||FAILURE_DEFS[id].defaultSeverity),0,1))
   }
  }
  return best
 }
 return clamp(finite(f.severity,FAILURE_DEFS[id]?.defaultSeverity??1),0,1)
}

export function getActiveFailures(t){
 if(!t?.failures)return []
 return getSupportedFailureIds(!!t.v).filter(id=>!!t.failures[id]?.active)
}

export function hasDiagnosticFailure(t){
 if(!t?.failures)return false
 return getSupportedFailureIds(!!t.v).some(id=>{
  const f=t.failures[id]
  if(!f)return false
  if(f.active&&f.diagnostic)return true
  if(Array.isArray(f.targets)&&f.targets.some(x=>!!x.diagnostic))return true
  return false
 })
}

const RUNTIME_SNAPSHOT_KEYS=[
 'temp','thermostatOpen','coolingFan','overheating','criticalOverheat','thermalDerate',
 'oilTemp','oilBar','oilViscosity','coldOilDrag','oilLow','lubeDerate','engineRunTime',
 'starterTemp','starterOverheated','starterState','starterClickTimer','starterCrankTime','starterFailed','startBlocked',
 'boost','engineProtect','clutchSlip','clutchTemp','brakeTemp','brakeFade','brakeFailure','compCharging',
 'coolantLeakRateLps','fuelLeakRateLps','dirt',
 'lift','liftGoal','liftRequested','liftAirLow','liftDropActive','liftPassiveLowering','liftAutoRaiseBlocked','liftGrounded','liftContactL','liftContactR','liftSupportFrac','liftSupportedLoadKg','liftContactLoadKg','liftRollingForce','liftRefRollingForce','liftBellowsInflation','airPrimary','airSecondary','air',
 'airPrimaryLow','airSecondaryLow','airLow','lowAirWarning','emergencySpringBrake','springBrake','parkAirReleased'
]

export function captureDiagnosticSnapshot(t){
 if(!t||t._preDiagnosticCondition)return false
 t._preDiagnosticCondition=extractVehicleCondition(t)
 const rt={}
 for(const k of RUNTIME_SNAPSHOT_KEYS){
  if(k in t)rt[k]=t[k]
 }
 t._preDiagnosticRuntime=rt
 return true
}

export function restoreDiagnosticSnapshot(t,{restoreRuntime=true,clearMode=true}={}){
 if(!t)return false
 const cond=t._preDiagnosticCondition
 const rt=t._preDiagnosticRuntime
 t._preDiagnosticCondition=null
 t._preDiagnosticRuntime=null
 if(clearMode)t.diagnosticMode=false
 if(!cond)return false
 if(restoreRuntime&&rt){
  for(const k of RUNTIME_SNAPSHOT_KEYS){
   if(k in rt)t[k]=rt[k]
  }
 }
 clearFluidParticles(t)
 applyVehicleCondition(t,cond)
 snapCoolantReservoir(t)
 return true
}

export function isDiagnosticActive(t){
 return !!(t&&(t.diagnosticMode||t._preDiagnosticCondition||hasDiagnosticFailure(t)))
}

export function setFailureEnabled(t,id,enabled){
 const f=getFailure(t,id)
 if(!f)return false
 f.enabled=!!enabled
 return true
}

export function setFailureProbability(t,id,probability){
 const f=getFailure(t,id)
 if(!f)return false
 if(typeof probability!=='number'||!Number.isFinite(probability))return false
 f.probability=clamp(probability,0,100)
 return true
}

export function configureFailure(t,id,cfg={}){
 const f=getFailure(t,id)
 if(!f||!cfg||typeof cfg!=='object')return false
 if('enabled' in cfg)f.enabled=!!cfg.enabled
 if('probability' in cfg&&typeof cfg.probability==='number'&&Number.isFinite(cfg.probability)){
  f.probability=clamp(cfg.probability,0,100)
 }
 return true
}

function parseSide(raw){
 if(raw==null||raw===0||raw==='both'||raw==='all')return 0
 if(raw===-1||raw==='left'||raw==='L'||raw==='l')return -1
 if(raw===1||raw==='right'||raw==='R'||raw==='r')return 1
 return null
}

function normalizeTarget(t,id,raw,allowDefault=true){
 const o=raw&&typeof raw==='object'?raw:{}
 if(id==='tyrePuncture'){
  const rows=t.tyres||[]
  const hasAxle='axle' in o&&o.axle!=null
  const hasWheel=('wheel' in o&&o.wheel!=null)||('idx' in o&&o.idx!=null)
  if(!hasAxle&&!hasWheel){
   if(!allowDefault||!rows[0]?.[0])return null
   return {axle:0,wheel:0}
  }
  const axle=hasAxle?o.axle:0
  const wheel='wheel' in o&&o.wheel!=null?o.wheel:('idx' in o&&o.idx!=null?o.idx:0)
  if(!Number.isInteger(axle)||!Number.isInteger(wheel))return null
  if(!rows[axle]||!rows[axle][wheel])return null
  return {axle,wheel}
 }
 if(id==='shockAbsorberFailure'||id==='springFailure'){
  const axleCount=t.axes?.length||(t.v?4:5)
  const hasAxle='axle' in o&&o.axle!=null
  const hasSide='side' in o&&o.side!=null
  const hasWheel='wheel' in o&&o.wheel!=null
  if(!hasAxle&&!hasSide&&!hasWheel){
   if(!allowDefault)return null
   return {axle:0,side:0}
  }
  const axle=hasAxle?o.axle:0
  if(!Number.isInteger(axle)||(axle!==-1&&(axle<0||axle>=axleCount)))return null
  let side=0
  if(hasSide){
   side=parseSide(o.side)
   if(side===null)return null
  }else if(hasWheel){
   if(o.wheel===0)side=-1
   else if(o.wheel===1)side=1
   else return null
  }
  return {axle,side}
 }
 return null
}

function recomputeTargetedSummary(id,f){
 const list=Array.isArray(f.targets)?f.targets:[]
 f.active=list.length>0
 f.severity=list.length?Math.max(...list.map(x=>clamp(finite(x.severity,FAILURE_DEFS[id].defaultSeverity),.05,1))):0
 f.diagnostic=list.length>0&&list.every(x=>!!x.diagnostic)
}

// Sync immediate component flags when a failure activates or restores (without touching unrelated components).
function syncFailureSideEffects(t,id,f){
 if(id==='alternatorFailure'){
  if(f.active&&f.severity>=.95){
   if(!t.altFault)t._altFaultByFailure=true
   t.altFault=true
  }else if(f.active){
   if(t._altFaultByFailure){t.altFault=false;t._altFaultByFailure=false}
  }else if(t._altFaultByFailure){
   t.altFault=false;t._altFaultByFailure=false
  }
 }else if(id==='starterFailure'){
  if(f.active&&t.ignition==='off')t.starterState='failed'
  else if(!f.active&&t.starterState==='failed'){
   t.starterState=t.starterOverheated?'overheated':'idle'
  }
 }else if(id==='radiatorFanFailure'){
  if(f.active&&f.severity>=.95)t.coolingFan=0
 }else if(id==='engineBreakdown'){
  if(f.active&&(t.ignition==='running'||t.ignition==='starting')){
   t.ignition='off';t.crank=0;t.pedal=0;t.auto=0;t.guided=false;t.run=null
   if(t.ride)t.ride.auto=0
  }
 }else if(id==='tyrePuncture'){
  if(f.active&&Array.isArray(f.targets)){
   for(const tg of f.targets){
    if(t.tyres?.[tg.axle]?.[tg.wheel])t.tyres[tg.axle][tg.wheel].punctured=true
   }
  }
 }
}

// Activate a mechanical failure (respects enabled config unless diagnostic/force is set).
export function activateFailure(t,id,opts={}){
 const def=FAILURE_DEFS[id]
 const f=getFailure(t,id)
 if(!def||!f)return false
 const o=typeof opts==='number'?{severity:opts}:(opts||{})
 const diagnostic=!!o.diagnostic
 const force=!!o.force
 if(!f.enabled&&!diagnostic&&!force)return false
 if(def.supportsTarget){
  const target=normalizeTarget(t,id,o,true)
  if(!target)return false
  if(diagnostic)captureDiagnosticSnapshot(t)
  const sev=def.supportsSeverity?clamp(finite(o.severity,def.defaultSeverity),.05,1):1
  if(!Array.isArray(f.targets))f.targets=[]
  const idx=f.targets.findIndex(x=>id==='tyrePuncture'?(x.axle===target.axle&&x.wheel===target.wheel):(x.axle===target.axle&&x.side===target.side))
  const entry={...target,severity:sev,diagnostic}
  if(idx>=0)f.targets[idx]=entry
  else f.targets.push(entry)
  recomputeTargetedSummary(id,f)
  syncFailureSideEffects(t,id,f)
  return true
 }
 if(diagnostic)captureDiagnosticSnapshot(t)
 const sev=def.supportsSeverity
  ?clamp(finite(o.severity,def.defaultSeverity),.05,1)
  :1
 f.active=true
 f.severity=sev
 f.diagnostic=diagnostic
 syncFailureSideEffects(t,id,f)
 return true
}

// Manual diagnostic fault activation: works independently of enabled config and is isolated from saved conditions.
export function activateDiagnosticFailure(t,id,optsOrSeverity){
 const o=optsOrSeverity&&typeof optsOrSeverity==='object'
  ?{...optsOrSeverity,diagnostic:true}
  :{severity:optsOrSeverity,diagnostic:true}
 return activateFailure(t,id,o)
}

// Independent component-specific repair: repairs only the requested failure/target and preserves user configuration.
export function repairFailure(t,id,target=null){
 const def=FAILURE_DEFS[id]
 const f=getFailure(t,id)
 if(!def||!f)return false

 // Targeted individual component repair (single tyre, single wheel/axle damper or spring)
 if(def.supportsTarget&&target&&typeof target==='object'){
  const nt=normalizeTarget(t,id,target,false)
  if(!nt)return false
  if(!Array.isArray(f.targets))f.targets=[]
  let removedDiagnostic=false
  if(id==='tyrePuncture'){
   const ty=t.tyres?.[nt.axle]?.[nt.wheel]
   if(ty){ty.punctured=false;ty.temp=AMBIENT;ty.bar=ty.cold}
   const next=[]
   for(const x of f.targets){
    if(x.axle===nt.axle&&x.wheel===nt.wheel){
     if(x.diagnostic)removedDiagnostic=true
    }else next.push(x)
   }
   f.targets=next
  }else{
   const axleCount=t.axes?.length||(t.v?4:5)
   const next=[]
   const pushMerged=entry=>{
    const dup=next.find(e=>e.axle===entry.axle&&e.side===entry.side)
    if(dup){
     if(entry.severity>dup.severity)dup.severity=entry.severity
     dup.diagnostic=!!(dup.diagnostic||entry.diagnostic)
    }else{
     next.push({...entry})
    }
   }
   for(const x of f.targets){
    const axleHit=x.axle===-1||nt.axle===-1||x.axle===nt.axle
    const sideHit=x.side===0||nt.side===0||x.side===nt.side
    if(!axleHit||!sideHit){pushMerged(x);continue}
    if(x.diagnostic)removedDiagnostic=true
    if(x.axle===-1&&nt.axle>=0){
     // Expand all-axles fault to preserve unaffected axles & opposite side on the repaired axle
     for(let a=0;a<axleCount;a++){
      if(a===nt.axle){
       if(x.side===0&&nt.side!==0)pushMerged({...x,axle:a,side:-nt.side})
      }else{
       pushMerged({...x,axle:a})
      }
     }
    }else if(x.axle===-1&&nt.axle===-1){
     if(x.side===0&&nt.side!==0)pushMerged({...x,side:-nt.side})
    }else if(x.side===0&&nt.side!==0){
     pushMerged({...x,side:-nt.side})
    }
   }
   f.targets=next
  }
  recomputeTargetedSummary(id,f)
  if(removedDiagnostic&&!t.diagnosticMode&&t._preDiagnosticCondition&&!hasDiagnosticFailure(t)){
   restoreDiagnosticSnapshot(t,{restoreRuntime:true,clearMode:false})
  }
  return true
 }

 const wasDiagnostic=!!f.diagnostic||(Array.isArray(f.targets)&&f.targets.some(x=>!!x.diagnostic))
 if(id==='tyrePuncture'){
  const list=Array.isArray(f.targets)?f.targets:[]
  if(list.length){
   for(const tg of list){
    const ty=t.tyres?.[tg.axle]?.[tg.wheel]
    if(ty){ty.punctured=false;ty.temp=AMBIENT;ty.bar=ty.cold}
   }
  }else{
   for(const row of t.tyres||[])for(const ty of row){
    ty.punctured=false;ty.temp=AMBIENT;ty.bar=ty.cold
   }
  }
  f.targets=[]
 }else if(def.supportsTarget){
  f.targets=[]
 }
 f.active=false
 f.severity=0
 f.diagnostic=false
 if(id==='batteryDeterioration'){
  t.batHealth=100
  if(typeof t.batCapacityAh==='number'&&Number.isFinite(t.batCapacityAh)){
   const soc=clamp(finite(t.batCharge,100),0,100)
   t.batAh=t.batCapacityAh*(soc/100)
  }
 }else if(id==='alternatorFailure'){
  t.altFault=false
  t._altFaultByFailure=false
  t.altHealth=1
 }else if(id==='starterFailure'){
  if(t.starterState==='failed')t.starterState=t.starterOverheated?'overheated':'idle'
  if(typeof t.starterFailed==='string'&&/failed/i.test(t.starterFailed))t.starterFailed=''
 }else if(id==='engineBreakdown'){
  if(typeof t.startBlocked==='string'&&/breakdown/i.test(t.startBlocked))t.startBlocked=''
 }
 if(wasDiagnostic&&!t.diagnosticMode&&t._preDiagnosticCondition&&!hasDiagnosticFailure(t)){
  restoreDiagnosticSnapshot(t,{restoreRuntime:true,clearMode:false})
 }
 return true
}

export function repairAllFailures(t){
 ensureFailures(t)
 for(const id of getSupportedFailureIds(!!t.v))repairFailure(t,id)
}

// Restore captured pre-diagnostic condition (optionally staying in diagnostic mode for the next isolated test).
export function restoreOriginalCondition(t,{keepDiagnosticMode=true}={}){
 if(!t)return false
 if(t._preDiagnosticCondition){
  const ok=restoreDiagnosticSnapshot(t,{restoreRuntime:true,clearMode:!keepDiagnosticMode})
  if(keepDiagnosticMode){
   captureDiagnosticSnapshot(t)
   t.diagnosticMode=true
  }
  return ok
 }
 if(!keepDiagnosticMode)t.diagnosticMode=false
 return clearDiagnosticFailures(t)
}

// Exit diagnostic testing cleanly, restoring the captured pre-diagnostic condition and ordinary faults.
export function exitDiagnosticMode(t){
 if(!t)return false
 if(t._preDiagnosticCondition){
  return restoreDiagnosticSnapshot(t,{restoreRuntime:true,clearMode:true})
 }
 t.diagnosticMode=false
 if(t.failures){
  for(const id of getSupportedFailureIds(!!t.v)){
   const f=t.failures[id]
   if(f?.diagnostic||(Array.isArray(f?.targets)&&f.targets.some(x=>x.diagnostic)))repairFailure(t,id)
  }
 }
 return false
}

export function clearDiagnosticFailures(t){
 if(!t)return false
 if(t._preDiagnosticCondition){
  return restoreDiagnosticSnapshot(t,{restoreRuntime:true,clearMode:true})
 }
 if(!t.failures)return false
 let cleared=false
 for(const id of getSupportedFailureIds(!!t.v)){
  const f=t.failures[id]
  if(f?.diagnostic){repairFailure(t,id);cleared=true}
  else if(Array.isArray(f?.targets)&&f.targets.some(x=>x.diagnostic)){
   f.targets=f.targets.filter(x=>!x.diagnostic)
   recomputeTargetedSummary(id,f)
   cleared=true
  }
 }
 return cleared
}

// Extract serializable failure configurations and non-diagnostic active faults (including targets).
export function extractFailureState(t){
 const map=ensureFailures(t)
 const out={}
 for(const id of getSupportedFailureIds(!!t.v)){
  const def=FAILURE_DEFS[id]
  const f=map[id]
  if(def.supportsTarget){
   const kept=(Array.isArray(f.targets)?f.targets:[]).filter(x=>!x.diagnostic).map(x=>
    id==='tyrePuncture'
     ?{axle:x.axle,wheel:x.wheel}
     :{axle:x.axle,side:x.side,severity:clamp(finite(x.severity,def.defaultSeverity),.05,1)}
   )
   const persistActive=kept.length>0
   out[id]={
    enabled:!!f.enabled,
    probability:clamp(finite(f.probability,0),0,100),
    active:persistActive,
    severity:persistActive?Math.max(...kept.map(x=>x.severity??1)):0,
    targets:kept
   }
  }else{
   const persistActive=!!(f.active&&!f.diagnostic)
   out[id]={
    enabled:!!f.enabled,
    probability:clamp(finite(f.probability,0),0,100),
    active:persistActive,
    severity:persistActive?clamp(finite(f.severity,def.defaultSeverity),0,1):0
   }
  }
 }
 return out
}

// Restore failure configurations & active faults cleanly (compatible with Phase 3B v1, Phase 4A v2 & Phase 4B v3).
export function applyFailureState(t,raw){
 const map=ensureFailures(t)
 if(t._altFaultByFailure){t.altFault=false;t._altFaultByFailure=false}
 const supported=getSupportedFailureIds(!!t.v)
 for(const id of supported){
  map[id]=defaultEntry(id)
 }
 if(!raw||typeof raw!=='object'||Array.isArray(raw)){
  if(t.starterState==='failed')t.starterState=t.starterOverheated?'overheated':'idle'
  return false
 }
 for(const id of supported){
  // Preserve old user probability settings, but never turn an old oil fault into an active fuel leak.
  const src=raw[id]??(id==='fuelLeak'&&raw.oilLeak?{enabled:raw.oilLeak.enabled,probability:raw.oilLeak.probability,active:false}:null)
  if(!src||typeof src!=='object'||Array.isArray(src))continue
  const def=FAILURE_DEFS[id]
  const f=map[id]
  if(typeof src.enabled==='boolean')f.enabled=src.enabled
  if(typeof src.probability==='number'&&Number.isFinite(src.probability)){
   f.probability=clamp(src.probability,0,100)
  }
  if(def.supportsTarget){
   const validTargets=[]
   if(Array.isArray(src.targets)){
    for(const item of src.targets){
     const nt=normalizeTarget(t,id,item,false)
     if(!nt)continue
     const sev=def.supportsSeverity?clamp(finite(item.severity,finite(src.severity,def.defaultSeverity)),.05,1):1
     const dup=validTargets.some(x=>id==='tyrePuncture'?(x.axle===nt.axle&&x.wheel===nt.wheel):(x.axle===nt.axle&&x.side===nt.side))
     if(!dup)validTargets.push({...nt,severity:sev,diagnostic:false})
    }
   }else if(src.active){
    const nt=normalizeTarget(t,id,{},true)
    if(nt){
     const sev=def.supportsSeverity?clamp(finite(src.severity,def.defaultSeverity),.05,1):1
     validTargets.push({...nt,severity:sev,diagnostic:false})
    }
   }
   f.targets=validTargets
   recomputeTargetedSummary(id,f)
   syncFailureSideEffects(t,id,f)
  }else{
   const active=!!src.active
   f.active=active
   f.severity=active
    ?(def.supportsSeverity?clamp(finite(src.severity,def.defaultSeverity),.05,1):1)
    :0
   f.diagnostic=false
   syncFailureSideEffects(t,id,f)
  }
 }
 return true
}
