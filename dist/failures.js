// Lightweight, extensible mechanical failure manager (Phase 4, Checkpoint A).
// Probability settings are configuration-only in Checkpoint 4A (random scheduling starts in Phase 5).
import {extractVehicleCondition,applyVehicleCondition} from './storage.js'

const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const finite=(v,fallback)=>typeof v==='number'&&Number.isFinite(v)?v:fallback

export const FAILURE_DEFS={
 batteryDeterioration:{
  id:'batteryDeterioration',
  label:'Battery deterioration',
  system:'electrical',
  defaultSeverity:0.7,
  supportsSeverity:true
 },
 alternatorFailure:{
  id:'alternatorFailure',
  label:'Alternator failure',
  system:'electrical',
  defaultSeverity:1.0,
  supportsSeverity:true
 },
 starterFailure:{
  id:'starterFailure',
  label:'Starter motor failure',
  system:'electrical',
  defaultSeverity:1.0,
  supportsSeverity:false
 },
 coolantLeak:{
  id:'coolantLeak',
  label:'Coolant leakage',
  system:'cooling',
  defaultSeverity:0.6,
  supportsSeverity:true
 },
 oilLeak:{
  id:'oilLeak',
  label:'Engine oil leakage',
  system:'lubrication',
  defaultSeverity:0.6,
  supportsSeverity:true
 },
 radiatorFanFailure:{
  id:'radiatorFanFailure',
  label:'Radiator fan failure',
  system:'cooling',
  defaultSeverity:1.0,
  supportsSeverity:true
 }
}

export const FAILURE_IDS=Object.keys(FAILURE_DEFS)

function defaultEntry(){
 return {enabled:true,probability:0,active:false,severity:0,diagnostic:false}
}

export function createFailureMap(){
 const map={}
 for(const id of FAILURE_IDS)map[id]=defaultEntry()
 return map
}

export function initFailures(){
 return {failures:createFailureMap()}
}

export function ensureFailures(t){
 if(!t.failures||typeof t.failures!=='object')t.failures=createFailureMap()
 for(const id of FAILURE_IDS){
  if(!t.failures[id]||typeof t.failures[id]!=='object'){
   t.failures[id]=defaultEntry()
  }
 }
 return t.failures
}

export function getFailure(t,id){
 if(!t||!FAILURE_DEFS[id])return null
 return ensureFailures(t)[id]
}

export function isFailureActive(t,id){
 return !!(t?.failures?.[id]?.active)
}

export function getFailureSeverity(t,id){
 const f=t?.failures?.[id]
 if(!f||!f.active)return 0
 return clamp(finite(f.severity,FAILURE_DEFS[id]?.defaultSeverity??1),0,1)
}

export function getActiveFailures(t){
 if(!t?.failures)return []
 return FAILURE_IDS.filter(id=>!!t.failures[id]?.active)
}

export function hasDiagnosticFailure(t){
 if(!t?.failures)return false
 return FAILURE_IDS.some(id=>!!(t.failures[id]?.active&&t.failures[id]?.diagnostic))
}

const RUNTIME_SNAPSHOT_KEYS=[
 'temp','thermostatOpen','coolingFan','overheating','criticalOverheat','thermalDerate',
 'oilTemp','oilBar','oilViscosity','coldOilDrag','oilLow','lubeDerate','engineRunTime',
 'starterTemp','starterOverheated','starterState','starterClickTimer','starterCrankTime','starterFailed',
 'brakeTemp','clutchTemp'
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
 applyVehicleCondition(t,cond)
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
export function activateDiagnosticFailure(t,id,severity){
 return activateFailure(t,id,{severity,diagnostic:true})
}

// Independent component-specific repair: repairs only the requested failure and preserves user configuration.
export function repairFailure(t,id){
 const f=getFailure(t,id)
 if(!f)return false
 const wasDiagnostic=!!f.diagnostic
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
 }
 if(wasDiagnostic&&!t.diagnosticMode&&t._preDiagnosticCondition&&!hasDiagnosticFailure(t)){
  restoreDiagnosticSnapshot(t,{restoreRuntime:true,clearMode:false})
 }
 return true
}

export function repairAllFailures(t){
 ensureFailures(t)
 for(const id of FAILURE_IDS)repairFailure(t,id)
}

// Exit diagnostic testing cleanly, restoring the captured pre-diagnostic condition and ordinary faults.
export function exitDiagnosticMode(t){
 if(!t)return false
 if(t._preDiagnosticCondition){
  return restoreDiagnosticSnapshot(t,{restoreRuntime:true,clearMode:true})
 }
 t.diagnosticMode=false
 if(t.failures){
  for(const id of FAILURE_IDS){
   if(t.failures[id]?.diagnostic)repairFailure(t,id)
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
 for(const id of FAILURE_IDS){
  if(t.failures[id]?.diagnostic){repairFailure(t,id);cleared=true}
 }
 return cleared
}

// Extract serializable failure configurations and non-diagnostic active faults.
export function extractFailureState(t){
 const map=ensureFailures(t)
 const out={}
 for(const id of FAILURE_IDS){
  const f=map[id]
  const persistActive=!!(f.active&&!f.diagnostic)
  out[id]={
   enabled:!!f.enabled,
   probability:clamp(finite(f.probability,0),0,100),
   active:persistActive,
   severity:persistActive?clamp(finite(f.severity,FAILURE_DEFS[id].defaultSeverity),0,1):0
  }
 }
 return out
}

// Restore failure configurations & active faults cleanly (missing fields default to healthy Phase 3B baseline).
export function applyFailureState(t,raw){
 const map=ensureFailures(t)
 if(t._altFaultByFailure){t.altFault=false;t._altFaultByFailure=false}
 for(const id of FAILURE_IDS){
  map[id]=defaultEntry()
 }
 if(!raw||typeof raw!=='object'||Array.isArray(raw)){
  if(t.starterState==='failed')t.starterState=t.starterOverheated?'overheated':'idle'
  return false
 }
 for(const id of FAILURE_IDS){
  const src=raw[id]
  if(!src||typeof src!=='object'||Array.isArray(src))continue
  const def=FAILURE_DEFS[id]
  const f=map[id]
  if(typeof src.enabled==='boolean')f.enabled=src.enabled
  if(typeof src.probability==='number'&&Number.isFinite(src.probability)){
   f.probability=clamp(src.probability,0,100)
  }
  const active=!!src.active
  f.active=active
  f.severity=active
   ?(def.supportsSeverity?clamp(finite(src.severity,def.defaultSeverity),.05,1):1)
   :0
  f.diagnostic=false
  syncFailureSideEffects(t,id,f)
 }
 return true
}
