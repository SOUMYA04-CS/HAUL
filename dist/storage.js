import {getSpec,computeLiftAxleState} from './specs.js'
import {updateElectrical,resolveBatteryPackState} from './electrical.js'
import {getMaintenanceStatus} from './telemetry.js'
import {extractFailureState,applyFailureState,isDiagnosticActive,isAcceleratedTestingActive,getFailureScheduleRng,setFailureScheduleSeed} from './failures.js'
import {extractComponentRiskState,applyComponentRiskState} from './failure-risk.js'
import {extractFluidContamination,applyFluidContamination,snapCoolantReservoir} from './fluids.js'

export const CONDITION_SAVE_VERSION=5
const SUPPORTED_SAVE_VERSIONS=new Set([1,2,3,4,5])
const KEY_PREFIX='haul-condition-v1-'
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const finite=(v,fallback)=>typeof v==='number'&&Number.isFinite(v)?v:fallback
const truckKey=v=>v?'volvo':'eicher'
export const storageKeyFor=v=>KEY_PREFIX+truckKey(v)

function defaultStorage(){
 try{return typeof localStorage!=='undefined'?localStorage:null}catch{return null}
}

export function extractVehicleCondition(t){
 const spec=getSpec(t.v)
 const pack=resolveBatteryPackState(t)
 return {
  fuel:clamp(finite(t.fuel,30),0,t.fuelCap||350),
  coolant:clamp(finite(t.coolant,spec.coolantCap),0,t.coolantCap||spec.coolantCap),
  engineTemp:clamp(finite(t.engineTemp,t.temp??32),32,142),
  worldTimeMin:((finite(t.worldTimeMin,14*60+35)%1440)+1440)%1440,
  oil:clamp(finite(t.oil,spec.oilCap),0,t.oilCap||spec.oilCap),
  oilQuality:clamp(finite(t.oilQuality,100),0,100),
  bat1Charge:pack.bat1Charge,
  bat2Charge:pack.bat2Charge,
  batCharge:pack.batCharge,
  batAh:pack.batAh,
  batHealth:pack.batHealth,
  altHealth:clamp(finite(t.altHealth,1),0,1),
  altFault:!!t.altFault,
  batTimeScale:finite(t.batTimeScale,spec.batTimeScale)>0?finite(t.batTimeScale,spec.batTimeScale):spec.batTimeScale,
  engineWear:clamp(finite(t.engineWear,0),0,1),
  engineSeized:!!t.engineSeized,
  clutchWear:clamp(finite(t.clutchWear,0),0,1),
  gearboxWear:clamp(finite(t.gearboxWear,0),0,1),
  brakeWear:clamp(finite(t.brakeWear,100),0,100),
  tyreWear:clamp(finite(t.tyreWear,100),0,100),
  airLeak:clamp(finite(t.airLeak,0),0,10),
  airPrimary:clamp(finite(t.airPrimary,t.v?8.4:8.2),0,10),
  airSecondary:clamp(finite(t.airSecondary,t.v?8.4:8.2),0,10),
  liftAir:t.v?0:clamp(finite(t.liftAir,8.5),0,8.5),
  lift:t.v?0:clamp(finite(t.lift,0),0,1),
  liftGoal:t.v?0:(t.liftGoal?1:0),
  liftRequested:t.v?0:(t.liftRequested?1:0),
  liftAutoRaiseBlocked:t.v?false:!!t.liftAutoRaiseBlocked,
  tyres:(t.tyres||[]).map(row=>row.map(ty=>({punctured:!!ty.punctured,bar:clamp(finite(ty.bar,ty.cold),0,12)}))),
  operatingHours:Math.max(0,finite(t.operatingHours,0)),
  odometerKm:Math.max(0,finite(t.odometerKm,0)),
  kmSinceService:Math.max(0,finite(t.kmSinceService,0)),
  hoursSinceService:Math.max(0,finite(t.hoursSinceService,0)),
  kmSinceOilService:Math.max(0,finite(t.kmSinceOilService,0)),
  hoursSinceOilService:Math.max(0,finite(t.hoursSinceOilService,0)),
  fluidStains:extractFluidContamination(t),
  failures:extractFailureState(t),
  failureScheduleRng:getFailureScheduleRng(t),
  componentRisk:extractComponentRiskState(t)
 }
}

export function applyVehicleCondition(t,raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false
 const spec=getSpec(t.v)
 const coolCap=t.coolantCap||spec.coolantCap
 const oilCap=t.oilCap||spec.oilCap
 if(typeof raw.fuel==='number'&&Number.isFinite(raw.fuel))t.fuel=clamp(raw.fuel,0,t.fuelCap||350)
 // Restore failure configs, scheduling state & active faults first so derived quantities stay consistent
 if(typeof raw.failureScheduleRng==='number'&&Number.isFinite(raw.failureScheduleRng)&&raw.failureScheduleRng>0){
  setFailureScheduleSeed(t,raw.failureScheduleRng)
 }
 applyFailureState(t,raw.failures)
 t.engineSeized=!!raw.engineSeized&&!!t.failures?.engineBreakdown?.active
 if(typeof raw.coolant==='number'&&Number.isFinite(raw.coolant))t.coolant=clamp(raw.coolant,0,coolCap)
 if(typeof raw.engineTemp==='number'&&Number.isFinite(raw.engineTemp))t.engineTemp=clamp(raw.engineTemp,32,142)
 if(typeof raw.worldTimeMin==='number'&&Number.isFinite(raw.worldTimeMin))t.worldTimeMin=((raw.worldTimeMin%1440)+1440)%1440
 if(typeof raw.oil==='number'&&Number.isFinite(raw.oil))t.oil=clamp(raw.oil,0,oilCap)
 if(typeof raw.oilQuality==='number'&&Number.isFinite(raw.oilQuality))t.oilQuality=clamp(raw.oilQuality,0,100)
 if(typeof raw.batHealth==='number'&&Number.isFinite(raw.batHealth))t.batHealth=clamp(raw.batHealth,20,100)
 const batHealth=clamp(t.batHealth??100,20,100)
 const batDet=t.failures?.batteryDeterioration?.active?clamp(finite(t.failures.batteryDeterioration.severity,.7),0,1):0
 const effHealth=batDet>0?clamp(batHealth*(1-.75*batDet),20,100):batHealth
 const effCap=Math.max(1,spec.batCapacityAh*(effHealth/100))
 const hasBat=typeof raw.batCharge==='number'&&Number.isFinite(raw.batCharge)
 const hasS1=typeof raw.bat1Charge==='number'&&Number.isFinite(raw.bat1Charge)
 const hasS2=typeof raw.bat2Charge==='number'&&Number.isFinite(raw.bat2Charge)
 const hasAh=typeof raw.batAh==='number'&&Number.isFinite(raw.batAh)
 if(hasBat){
  const sc=clamp(raw.batCharge,0,100)
  const s1=hasS1?clamp(raw.bat1Charge,0,100):sc
  const s2=hasS2?clamp(raw.bat2Charge,0,100):sc
  if(hasS1&&hasS2&&Math.abs((s1+s2)*.5-sc)<=1e-6){
   t.bat1Charge=s1;t.bat2Charge=s2
  }else{
   t.bat1Charge=sc;t.bat2Charge=sc
  }
  t.batCharge=sc;t._lastBatCharge=sc
  t.batAh=effCap*(sc/100)
 }else if(hasS1&&hasS2){
  const s1=clamp(raw.bat1Charge,0,100),s2=clamp(raw.bat2Charge,0,100)
  const sc=(s1+s2)*.5
  t.bat1Charge=s1;t.bat2Charge=s2;t.batCharge=sc;t._lastBatCharge=sc
  t.batAh=effCap*(sc/100)
 }else if(hasAh){
  const sc=clamp((raw.batAh/effCap)*100,0,100)
  t.bat1Charge=sc;t.bat2Charge=sc;t.batCharge=sc;t._lastBatCharge=sc
  t.batAh=effCap*(sc/100)
 }else{
  const pack=resolveBatteryPackState(t)
  t.bat1Charge=pack.bat1Charge;t.bat2Charge=pack.bat2Charge
  t.batCharge=pack.batCharge;t._lastBatCharge=pack.batCharge
  t.batAh=pack.batAh
 }
 if(typeof raw.altHealth==='number'&&Number.isFinite(raw.altHealth))t.altHealth=clamp(raw.altHealth,0,1)
 if(typeof raw.altFault==='boolean'&&!(t.failures?.alternatorFailure?.active&&t.failures.alternatorFailure.severity>=.95)){
  t.altFault=raw.altFault
  t._altFaultByFailure=false
 }
 if(typeof raw.batTimeScale==='number'&&Number.isFinite(raw.batTimeScale)&&raw.batTimeScale>0)t.batTimeScale=raw.batTimeScale
 if(typeof raw.engineWear==='number'&&Number.isFinite(raw.engineWear))t.engineWear=clamp(raw.engineWear,0,1)
 if(typeof raw.clutchWear==='number'&&Number.isFinite(raw.clutchWear))t.clutchWear=clamp(raw.clutchWear,0,1)
 if(typeof raw.gearboxWear==='number'&&Number.isFinite(raw.gearboxWear))t.gearboxWear=clamp(raw.gearboxWear,0,1)
 if(typeof raw.brakeWear==='number'&&Number.isFinite(raw.brakeWear))t.brakeWear=clamp(raw.brakeWear,0,100)
 if(typeof raw.tyreWear==='number'&&Number.isFinite(raw.tyreWear))t.tyreWear=clamp(raw.tyreWear,0,100)
 if(typeof raw.airLeak==='number'&&Number.isFinite(raw.airLeak))t.airLeak=clamp(raw.airLeak,0,10)
 if(typeof raw.airPrimary==='number'&&Number.isFinite(raw.airPrimary))t.airPrimary=clamp(raw.airPrimary,0,10)
 if(typeof raw.airSecondary==='number'&&Number.isFinite(raw.airSecondary))t.airSecondary=clamp(raw.airSecondary,0,10)
 if(!t.v&&typeof raw.liftAir==='number'&&Number.isFinite(raw.liftAir))t.liftAir=clamp(raw.liftAir,0,8.5)
 if(!t.v&&typeof raw.lift==='number'&&Number.isFinite(raw.lift))t.lift=clamp(raw.lift,0,1)
 if(!t.v&&typeof raw.liftGoal==='number'&&Number.isFinite(raw.liftGoal))t.liftGoal=raw.liftGoal?1:0
 if(!t.v&&typeof raw.liftRequested==='number'&&Number.isFinite(raw.liftRequested))t.liftRequested=raw.liftRequested?1:0
 if(!t.v&&typeof raw.liftAutoRaiseBlocked==='boolean')t.liftAutoRaiseBlocked=raw.liftAutoRaiseBlocked
 if(Array.isArray(raw.tyres)&&Array.isArray(t.tyres)){
  for(let i=0;i<Math.min(raw.tyres.length,t.tyres.length);i++){
   const srcRow=raw.tyres[i],dstRow=t.tyres[i]
   if(!Array.isArray(srcRow))continue
   for(let j=0;j<Math.min(srcRow.length,dstRow.length);j++){
    const st=srcRow[j]
    if(!st||typeof st!=='object')continue
    dstRow[j].punctured=!!st.punctured
    if(dstRow[j].punctured&&typeof st.bar==='number'&&Number.isFinite(st.bar)){
     dstRow[j].bar=clamp(st.bar,0,dstRow[j].cold)
    }else if(!dstRow[j].punctured){
     dstRow[j].bar=dstRow[j].cold
    }
   }
  }
 }
 if(typeof raw.operatingHours==='number'&&Number.isFinite(raw.operatingHours))t.operatingHours=Math.max(0,raw.operatingHours)
 if(typeof raw.odometerKm==='number'&&Number.isFinite(raw.odometerKm))t.odometerKm=Math.max(0,raw.odometerKm)
 if(typeof raw.kmSinceService==='number'&&Number.isFinite(raw.kmSinceService))t.kmSinceService=Math.max(0,raw.kmSinceService)
 if(typeof raw.hoursSinceService==='number'&&Number.isFinite(raw.hoursSinceService))t.hoursSinceService=Math.max(0,raw.hoursSinceService)
 if(typeof raw.kmSinceOilService==='number'&&Number.isFinite(raw.kmSinceOilService))t.kmSinceOilService=Math.max(0,raw.kmSinceOilService)
 if(typeof raw.hoursSinceOilService==='number'&&Number.isFinite(raw.hoursSinceOilService))t.hoursSinceOilService=Math.max(0,raw.hoursSinceOilService)
 // Re-ensure tracked tyrePuncture targets stay marked punctured even if raw.tyres was omitted
 if(t.failures?.tyrePuncture?.active&&Array.isArray(t.failures.tyrePuncture.targets)){
  for(const tg of t.failures.tyrePuncture.targets){
   if(t.tyres?.[tg.axle]?.[tg.wheel])t.tyres[tg.axle][tg.wheel].punctured=true
  }
 }
 // Refresh derived brake, cooling, lubrication & electrical flags immediately without mutating temperatures or SoC
 const ap=t.airPrimary??(t.v?8.4:8.2),as=t.airSecondary??(t.v?8.4:8.2)
 t.airPrimaryLow=ap<spec.lowAirBar;t.airSecondaryLow=as<spec.lowAirBar
 t.air=Math.min(ap,as);t.airLow=t.lowAirWarning=t.air<spec.lowAirBar
 t.emergencySpringBrake=t.air<spec.springEngageBar
 t.springBrake=!!t.handbrake||t.emergencySpringBrake
 t.liftAirLow=!t.v&&(t.liftAir??8.5)<(spec.liftAirLowBar??2.5)
 t.liftDropActive=!t.v&&(t.liftAir??8.5)<(spec.liftAirHoldDropBar??3.4)
 t.liftPassiveLowering=false
 const ls=computeLiftAxleState(t,t.axleLoads)
 t.axleLoads=ls.axleLoads;t.liftGrounded=ls.grounded;t.liftContactL=ls.contactL;t.liftContactR=ls.contactR
 t.liftSupportFrac=ls.supportFrac;t.liftSupportedLoadKg=ls.supportedLoadKg;t.liftContactLoadKg=ls.contactLoadKg
 t.liftRollingForce=ls.rollingForce;t.liftRefRollingForce=ls.refRollingForce;t.liftBellowsInflation=ls.bellowsInflation
 t.coolantLow=(t.coolant??coolCap)/coolCap<spec.coolantLowFrac
 t.oilLevelLow=(t.oil??oilCap)/oilCap<spec.oilLowFrac
 applyComponentRiskState(t,raw.componentRisk)
 applyFluidContamination(t,raw.fluidStains)
 snapCoolantReservoir(t)
 updateElectrical(t,0)
 t.maintenanceStatus=getMaintenanceStatus(t).status
 return true
}

export function saveVehicleCondition(t,storage=defaultStorage()){
 if(!storage||!t||isDiagnosticActive(t)||isAcceleratedTestingActive(t))return false
 const key=storageKeyFor(t.v)
 const payload={
  version:CONDITION_SAVE_VERSION,
  truck:truckKey(t.v),
  savedAt:Date.now(),
  condition:extractVehicleCondition(t)
 }
 try{
  storage.setItem(key,JSON.stringify(payload))
  return true
 }catch{
  return false
 }
}

export function loadVehicleCondition(t,storage=defaultStorage()){
 if(!storage||!t)return {ok:false,restored:false,reason:'storage-unavailable'}
 const key=storageKeyFor(t.v)
 let rawText
 try{rawText=storage.getItem(key)}catch{return {ok:false,restored:false,reason:'storage-error'}}
 if(rawText==null||rawText==='')return {ok:true,restored:false,reason:'missing'}
 let parsed
 try{parsed=JSON.parse(rawText)}catch{return {ok:false,restored:false,reason:'corrupt-json'}}
 if(!parsed||typeof parsed!=='object'||!SUPPORTED_SAVE_VERSIONS.has(parsed.version)||parsed.truck!==truckKey(t.v)||!parsed.condition||typeof parsed.condition!=='object'||Array.isArray(parsed.condition)){
  return {ok:false,restored:false,reason:'invalid-schema'}
 }
 t._preDiagnosticCondition=null;t._preDiagnosticRuntime=null;t.diagnosticMode=false
 t._preAccelCondition=null;t._preAccelRuntime=null;t.failureAccelScale=1;t.deteriorationTestScale=1
 applyVehicleCondition(t,parsed.condition)
 return {ok:true,restored:true,reason:'ok'}
}

export function clearVehicleCondition(v,storage=defaultStorage()){
 if(!storage)return false
 try{storage.removeItem(storageKeyFor(v));return true}catch{return false}
}

// Throttled condition saver: avoids per-frame writes; saves on interval or explicit maintenance/lifecycle events.
export function createConditionSaver(intervalSec=5,storage=defaultStorage()){
 const lastHash=new Map()
 let elapsed=0
 const saver={
  saveCount:0,
  flush(t){
   if(!t||isDiagnosticActive(t)||isAcceleratedTestingActive(t))return false
   const cond=extractVehicleCondition(t)
   const sig=JSON.stringify(cond)
   const key=storageKeyFor(t.v)
   if(lastHash.get(key)===sig)return false
   const ok=saveVehicleCondition(t,storage)
   if(ok){lastHash.set(key,sig);saver.saveCount++}
   return ok
  },
  tick(t,dt){
   if(!t||isDiagnosticActive(t)||isAcceleratedTestingActive(t))return false
   elapsed+=Math.max(0,dt||0)
   if(elapsed<intervalSec)return false
   elapsed=0
   return saver.flush(t)
  },
  resetTimer(){elapsed=0}
 }
 return saver
}
