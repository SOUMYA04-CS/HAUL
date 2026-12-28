// Individual Mechanical Failure Configuration & Manual Diagnostic Panel (Phase 4).
// Reuses dist/failures.js directly without duplicating the failure registry or enabling random scheduling.
import {
 FAILURE_DEFS,FAILURE_ACCEL_SCALES,getSupportedFailureIds,getFailure,isFailureActive,getFailureSeverity,
 getFailureTargets,getActiveFailures,
 setFailureEnabled,setFailureProbability,configureFailure,
 captureDiagnosticSnapshot,activateDiagnosticFailure,repairFailure,
 restoreOriginalCondition,exitDiagnosticMode,isDiagnosticActive,
 getFailureAccelScale,setFailureAccelScale,getDeteriorationTestScale,setDeteriorationTestScale,
 isAcceleratedTestingActive,exitAcceleratedTesting,getFailureScheduleTelemetry
} from './failures.js'
import {getSpec} from './specs.js'
import {gears,displayGear} from './drivetrain.js'

const {max,min,round}=Math
const clamp=(x,lo,hi)=>min(hi,max(lo,x))

export const FAILURE_CATEGORIES=[
 {id:'electrical',title:'Electrical',systems:['electrical']},
 {id:'coolingLube',title:'Cooling and fuel',systems:['cooling','fuel']},
 {id:'engineTrans',title:'Engine and transmission',systems:['engine','drivetrain']},
 {id:'brakes',title:'Brakes',systems:['brakes']},
 {id:'tyresSusp',title:'Tyres and suspension',systems:['tyres','suspension']}
]

export function getFailureCategoriesForTruck(v=false){
 const ids=getSupportedFailureIds(!!v)
 const groups=[]
 for(const cat of FAILURE_CATEGORIES){
  const items=[]
  for(const id of ids){
   const def=FAILURE_DEFS[id]
   if(def&&cat.systems.includes(def.system))items.push(def)
  }
  if(items.length)groups.push({id:cat.id,title:cat.title,items})
 }
 return groups
}

export function canEditFailureSettings(t){
 return !!(t&&!isDiagnosticActive(t))
}

function parseProbabilityInput(raw){
 if(typeof raw==='number'){
  if(!Number.isFinite(raw))return null
  return clamp(round(raw),0,100)
 }
 if(typeof raw==='string'){
  const trimmed=raw.trim()
  if(!trimmed)return null
  const num=Number(trimmed)
  if(!Number.isFinite(num))return null
  return clamp(round(num),0,100)
 }
 return null
}

export function setTruckFailureEnabled(t,id,enabled){
 if(!canEditFailureSettings(t))return false
 return setFailureEnabled(t,id,!!enabled)
}

export function setTruckFailureProbability(t,id,rawProb){
 if(!canEditFailureSettings(t))return false
 const pct=parseProbabilityInput(rawProb)
 if(pct===null)return false
 return setFailureProbability(t,id,pct)
}

export function updateTruckFailureConfig(t,id,cfg={}){
 if(!canEditFailureSettings(t)||!cfg||typeof cfg!=='object')return false
 const clean={}
 if('enabled' in cfg)clean.enabled=!!cfg.enabled
 if('probability' in cfg){
  const pct=parseProbabilityInput(cfg.probability)
  if(pct===null)return false
  clean.probability=pct
 }
 return configureFailure(t,id,clean)
}

export function enableAllFailures(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v))setFailureEnabled(t,id,true)
 return true
}

export function disableAllFailures(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v))setFailureEnabled(t,id,false)
 return true
}

export function zeroAllFailureProbabilities(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v))setFailureProbability(t,id,0)
 return true
}

// Resets only configuration (enabled=true, probability=0%); never clears active faults or vehicle damage.
export function resetFailureConfigDefaults(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v)){
  configureFailure(t,id,{enabled:true,probability:0})
 }
 return true
}

export function formatFaultStatus(def,entry){
 if(!entry||!entry.active)return {active:false,diagnostic:false,text:'OK'}
 if(entry.diagnostic)return {active:true,diagnostic:true,text:'Diagnostic'}
 if(Array.isArray(entry.targets)&&entry.targets.length){
  const n=entry.targets.length
  return {active:true,diagnostic:false,text:`Active (${n})`}
 }
 if(def?.supportsSeverity){
  return {active:true,diagnostic:false,text:`Active (${round((entry.severity||0)*100)}%)`}
 }
 return {active:true,diagnostic:false,text:'Active'}
}

// Detailed status label for the Test Failures tab (includes severity or targeted axle/wheel summary)
export function formatDiagnosticFaultStatus(def,entry){
 if(!entry||!entry.active)return {active:false,diagnostic:false,text:'OK'}
 const tag=entry.diagnostic?'Diagnostic':'Active'
 if(Array.isArray(entry.targets)&&entry.targets.length){
  const parts=entry.targets.slice(0,3).map(tg=>{
   const a=tg.axle===-1?'All':`A${tg.axle+1}`
   if(def?.id==='tyrePuncture')return `${a} W${(tg.wheel??0)+1}`
   const s=tg.side===-1?'L':tg.side===1?'R':'L+R'
   return `${a} ${s}`
  })
  const more=entry.targets.length>3?` +${entry.targets.length-3}`:''
  return {active:true,diagnostic:!!entry.diagnostic,text:`${tag} (${parts.join(', ')}${more})`}
 }
 if(def?.supportsSeverity){
  return {active:true,diagnostic:!!entry.diagnostic,text:`${tag} (${round((entry.severity||0)*100)}%)`}
 }
 return {active:true,diagnostic:!!entry.diagnostic,text:tag}
}

// Dynamic axle/wheel/side target options matching actual Eicher (5 axles) and Volvo (4 axles) geometry
export function getTargetOptionsForFailure(t,id){
 const v=!!t?.v
 const axleNames=v
  ?['Axle 1 (Steer)','Axle 2 (Steer)','Axle 3 (Drive)','Axle 4 (Drive)']
  :['Axle 1 (Steer)','Axle 2 (Steer)','Axle 3 (Lift)','Axle 4 (Drive)','Axle 5 (Drive)']
 if(id==='tyrePuncture'){
  const rows=t?.tyres||[]
  const axles=axleNames.map((label,index)=>({value:index,label,wheelCount:rows[index]?.length||(index>=2?4:2)}))
  const wheelsForAxle=axle=>{
   const count=rows[axle]?.length||(axle>=2?4:2)
   if(count===2)return [{value:0,label:'Left'},{value:1,label:'Right'}]
   return [
    {value:0,label:'Left outer'},
    {value:1,label:'Left inner'},
    {value:2,label:'Right inner'},
    {value:3,label:'Right outer'}
   ]
  }
  return {kind:'tyre',axles,wheelsForAxle}
 }
 if(id==='shockAbsorberFailure'||id==='springFailure'){
  const axles=[
   {value:-1,label:'All axles'},
   ...axleNames.map((label,index)=>({value:index,label}))
  ]
  const sides=[
   {value:0,label:'Both sides'},
   {value:-1,label:'Left'},
   {value:1,label:'Right'}
  ]
  return {kind:'suspension',axles,sides}
 }
 return null
}

// Manual diagnostic trigger helper: captures pre-diagnostic snapshot once, locks ordinary saves, and activates failure.
export function triggerManualDiagnosticFailure(t,id,opts={}){
 if(!t||!FAILURE_DEFS[id])return false
 captureDiagnosticSnapshot(t)
 t.diagnosticMode=true
 return activateDiagnosticFailure(t,id,opts)
}

// Compute live vehicle telemetry across all Phase 4 failure domains (radiator fan, coolant, engine power,
// turbo boost, clutch, gearbox, separate primary/secondary brake air, compressor, suspension, electrics, fuel & tyres).
export function computeDiagnosticTelemetry(t){
 const spec=getSpec(!!t?.v)
 const running=t?.ignition==='running'&&(t?.fuel??0)>0

 // Radiator fan speed & state
 const fanFailSev=getFailureSeverity(t,'radiatorFanFailure')
 const fanCapPct=fanFailSev>=.95?0:round(clamp(1-fanFailSev,0,1)*100)
 const fanSpeedPct=fanFailSev>=.95?0:round(clamp(t?.coolingFan??0,0,1)*100)
 const radiatorFanState=fanFailSev>=.95?'FAILED':fanFailSev>0?'DEGRADED':fanSpeedPct>2?'ON':'OFF'

 // Coolant & temperature
 const coolantCapL=t?.coolantCap??spec.coolantCap??34
 const coolantL=clamp(t?.coolant??coolantCapL,0,coolantCapL)
 const coolantTempC=round(t?.temp??32)
 const coolantLeakLps=t?.coolantLeakRateLps??0

 // Engine power reduction (reflects engineBreakdown, engineDeterioration, engineWear, thermalDerate, lubeDerate, coldOilDrag)
 const breakdown=isFailureActive(t,'engineBreakdown')
 const engDetSev=getFailureSeverity(t,'engineDeterioration')
 const dmgFactor=max(.55,1-(t?.engineWear||0)*.42)
 const engDetFactor=max(.40,1-engDetSev*.52)
 const thermalDerate=t?.thermalDerate??1
 const lubeDerate=t?.lubeDerate??1
 const coldLoss=1-min(.035,t?.coldOilDrag||0)
 const rawPowerFrac=breakdown?0:clamp(dmgFactor*engDetFactor*thermalDerate*lubeDerate*coldLoss,0,1)
 const enginePowerPct=round(rawPowerFrac*100)
 const enginePowerReductionPct=100-enginePowerPct

 // Turbo boost & cap
 const turboFailSev=getFailureSeverity(t,'turboFailure')
 const turboCapPct=turboFailSev>=.95?0:round(clamp(1-turboFailSev,0,1)*100)
 const turboBoostBar=turboFailSev>=.95?0:max(0,t?.boost??0)
 const turboState=turboFailSev>=.95?'FAILED':turboFailSev>0?'DEGRADED':'OK'

 // Clutch temperature, slip & capacity
 const clutchFailSev=getFailureSeverity(t,'clutchSlip')
 const clutchTempC=round(t?.clutchTemp??32)
 const clutchSlipPct=round(clamp(t?.clutchSlip??0,0,1)*100)
 const clutchWearPct=round(clamp(t?.clutchWear??0,0,1)*100)
 const clutchCapPct=round(max(.08,(1-clutchFailSev*.82)**2)*100)

 // Gearbox condition, max allowed gear & shift delay
 const gbSev=getFailureSeverity(t,'gearboxFailure')
 const limits=gears(!!t?.v)
 const gearboxWearPct=round(clamp(t?.gearboxWear??0,0,1)*100)
 const gearboxMaxGear=gbSev>=.85?0:(gbSev>=.55?max(2,round(limits.length*(1-gbSev*.75))):limits.length)
 const gearboxCondition=gbSev>=.85?'JAMMED':gbSev>0?'DEGRADED':gearboxWearPct>=65?'WORN':'OK'
 const shiftDelayPct=round((1+(t?.gearboxWear||0)*.65+gbSev*2.2)*100)

 // Separate primary & secondary brake air pressures + brake deterioration
 const airPrimaryBar=max(0,t?.airPrimary??t?.air??8.2)
 const airSecondaryBar=max(0,t?.airSecondary??t?.air??8.2)
 const brakeDetSev=getFailureSeverity(t,'brakeDeterioration')
 const brakeForceCapPct=round(max(.32,1-brakeDetSev*.62)*100)
 const brakeWearPct=round(clamp(t?.brakeWear??100,0,100))
 const brakeFadePct=round(clamp(t?.brakeFade??1,0,1)*100)

 // Air compressor state & efficiency
 const compFailSev=getFailureSeverity(t,'airCompressorFailure')
 const compressorEffPct=compFailSev>=.95?0:round(clamp(1-compFailSev,0,1)*100)
 const compressorState=compFailSev>=.95?'FAILED':compFailSev>0?'DEGRADED':!running?'OFF':(t?.compCharging?'CHARGING':'CUT-OUT')

 // Suspension condition (dampers, springs, static sag & Eicher lift axle)
 const shockTargets=getFailureTargets(t,'shockAbsorberFailure')
 const springTargets=getFailureTargets(t,'springFailure')
 const shockSev=getFailureSeverity(t,'shockAbsorberFailure')
 const springSev=getFailureSeverity(t,'springFailure')
 const liftLeakSev=!t?.v?getFailureSeverity(t,'liftAxleAirLeak'):0
 const suspWorst=max(shockSev,springSev,liftLeakSev)
 const suspensionCondition=suspWorst>=.75?'SEVERE':(shockTargets.length||springTargets.length||liftLeakSev>0)?'DEGRADED':'OK'
 const frontSagMm=round((t?.staticFrontSag??0)*1000)
 const rearSagMm=round((t?.staticRearSag??0)*1000)
 const liftAirBar=!t?.v?max(0,t?.liftAir??8.5):0
 const liftState=t?.v?'N/A':((t?.lift||0)>.02?'RAISED':(t?.liftAirLow?'LOW AIR':'GROUNDED'))

 // Electrical
 const batteryVolt=t?.battery??25.2
 const batterySocPct=round(clamp(t?.batCharge??100,0,100))
 const batDetSev=getFailureSeverity(t,'batteryDeterioration')
 const batteryHealthPct=round(clamp((t?.batHealth??100)*(1-.75*batDetSev),20,100))
 const altFailSev=getFailureSeverity(t,'alternatorFailure')
 const alternatorOutputAmps=max(0,t?.altAmps??0)
 const alternatorAvailAmps=max(0,t?.altMaxAvail??0)
 const alternatorRatedAmps=max(0,t?.altRatedCap??(spec.altMaxAmps*(t?.altFault?0:clamp((t?.altHealth??1)*(altFailSev>=.95?0:1-altFailSev),0,1))))
 const electricalDemandAmps=max(0,t?.loadAmps??0)
 const batteryCurrentAmps=t?.netAmps??0
 const batteryCharging=!!t?.batCharging
 const alternatorSeverityPct=round((t?.altSeverity??(t?.altFault?1:altFailSev))*100)
 const alternatorCondition=t?.altCondition||((t?.altFault||altFailSev>=.95)?'FAILED':altFailSev>0?'DEGRADED':(t?.alternator?'OK':'OFF'))
 const alternatorState=alternatorCondition==='OK'?(batteryCharging?'CHARGING':'ACTIVE'):alternatorCondition
 const alternatorAmps=alternatorOutputAmps
 const starterState=isFailureActive(t,'starterFailure')?'FAILED':String(t?.starterState||'idle').toUpperCase()
 const starterTempC=round(t?.starterTemp??32)

 // Diesel fuel tank
 const fuelCapL=t?.fuelCap??spec.fuelCap??350
 const fuelL=clamp(t?.fuel??0,0,fuelCapL)
 const fuelLeakLps=t?.fuelLeakRateLps??0

 // Tyres
 let flatCount=0,minTyreBar=Infinity
 for(const row of t?.tyres||[])for(const ty of row){
  if(ty.punctured)flatCount++
  if((ty.bar??0)<minTyreBar)minTyreBar=ty.bar??0
 }
 if(!Number.isFinite(minTyreBar))minTyreBar=0

 return {
  running,
  rpm:round(t?.rpm||0),
  gearLabel:t?displayGear(t):'P',
  radiatorFanPct:fanSpeedPct,
  radiatorFanState,
  fanCapPct,
  coolantTempC,
  coolantL,
  coolantCapL,
  coolantLeakLps,
  overheating:!!t?.overheating,
  criticalOverheat:!!t?.criticalOverheat,
  enginePowerPct,
  enginePowerReductionPct,
  engineWearPct:round(clamp(t?.engineWear??0,0,1)*100),
  turboBoostBar,
  turboCapPct,
  turboState,
  clutchTempC,
  clutchSlipPct,
  clutchWearPct,
  clutchCapPct,
  gearboxCondition,
  gearboxWearPct,
  gearboxMaxGear,
  shiftDelayPct,
  airPrimaryBar,
  airSecondaryBar,
  airPrimaryLow:!!t?.airPrimaryLow,
  airSecondaryLow:!!t?.airSecondaryLow,
  emergencySpringBrake:!!t?.emergencySpringBrake,
  brakeWearPct,
  brakeFadePct,
  brakeForceCapPct,
  compressorState,
  compressorEffPct,
  suspensionCondition,
  shockFaultCount:shockTargets.length,
  springFaultCount:springTargets.length,
  frontSagMm,
  rearSagMm,
  liftAirBar,
  liftState,
  batteryVolt,
  batterySocPct,
  batteryHealthPct,
  alternatorState,
  alternatorCondition,
  alternatorSeverityPct,
  alternatorAmps,
  alternatorOutputAmps,
  alternatorAvailAmps,
  alternatorRatedAmps,
  electricalDemandAmps,
  batteryCurrentAmps,
  batteryCharging,
  starterState,
  starterTempC,
  fuelL,
  fuelCapL,
  fuelLeakLps,
  flatCount,
  minTyreBar
 }
}

// Per-failure concise live telemetry string used for both "Before" snapshots and "Now" live readouts
export function formatFailureTelemetry(t,id,target=null){
 const m=computeDiagnosticTelemetry(t)
 switch(id){
  case 'batteryDeterioration':
   return `${m.batteryVolt.toFixed(1)} V · ${m.batterySocPct}% SoC · Health ${m.batteryHealthPct}%`
  case 'alternatorFailure':{
   const bSign=m.batteryCurrentAmps>0.05?'+':''
   const sevTag=m.alternatorSeverityPct>0?` ${m.alternatorSeverityPct}%`:''
   return `Alt ${m.alternatorOutputAmps.toFixed(0)}/${m.alternatorAvailAmps.toFixed(0)} A (${m.alternatorCondition}${sevTag}) · Demand ${m.electricalDemandAmps.toFixed(0)} A · Bat ${bSign}${m.batteryCurrentAmps.toFixed(1)} A · ${m.batteryVolt.toFixed(1)} V`
  }
  case 'starterFailure':
   return `Starter ${m.starterState} · ${m.starterTempC} °C`
  case 'coolantLeak':
   return `Coolant ${m.coolantL.toFixed(1)}/${m.coolantCapL} L · ${m.coolantTempC} °C · Leak ${m.coolantLeakLps.toFixed(2)} L/s`
  case 'fuelLeak':
   return `Diesel ${m.fuelL.toFixed(1)}/${m.fuelCapL} L · Leak ${m.fuelLeakLps.toFixed(2)} L/s`
  case 'radiatorFanFailure':
   return `Fan ${m.radiatorFanPct}% (${m.radiatorFanState}, cap ${m.fanCapPct}%) · Coolant ${m.coolantTempC} °C`
  case 'engineDeterioration':
   return `Power ${m.enginePowerPct}% (-${m.enginePowerReductionPct}%) · Wear ${m.engineWearPct}%`
  case 'engineBreakdown':
   return `${m.running?'RUNNING':'STOPPED'} · ${m.rpm} RPM · Power ${m.enginePowerPct}%`
  case 'turboFailure':
   return `Boost ${m.turboBoostBar.toFixed(2)} bar · Cap ${m.turboCapPct}% (${m.turboState})`
  case 'clutchSlip':
   return `Clutch ${m.clutchTempC} °C · Slip ${m.clutchSlipPct}% · Clamp ${m.clutchCapPct}%`
  case 'gearboxFailure':
   return `Gearbox ${m.gearboxCondition} · ${m.gearLabel} · Max ${m.gearboxMaxGear?`M${m.gearboxMaxGear}`:'N'} · Shift ${m.shiftDelayPct}%`
  case 'airCompressorFailure':
   return `Compressor ${m.compressorState} (${m.compressorEffPct}%) · P ${m.airPrimaryBar.toFixed(1)} / S ${m.airSecondaryBar.toFixed(1)} bar`
  case 'primaryBrakeLeak':
   return `Primary ${m.airPrimaryBar.toFixed(1)} bar${m.airPrimaryLow?' LOW':''} · Secondary ${m.airSecondaryBar.toFixed(1)} bar`
  case 'secondaryBrakeLeak':
   return `Primary ${m.airPrimaryBar.toFixed(1)} bar · Secondary ${m.airSecondaryBar.toFixed(1)} bar${m.airSecondaryLow?' LOW':''}`
  case 'brakeDeterioration':
   return `Force ${m.brakeForceCapPct}% · Fade ${m.brakeFadePct}% · Pads ${m.brakeWearPct}%`
  case 'tyrePuncture':{
   const ax=target?.axle??0,wh=target?.wheel??0
   const ty=t?.tyres?.[ax]?.[wh]
   const sel=ty?`A${ax+1} W${wh+1}: ${(ty.bar??0).toFixed(1)} bar${ty.punctured?' FLAT':''}`:`Min ${m.minTyreBar.toFixed(1)} bar`
   return `${sel} · Flats ${m.flatCount}`
  }
  case 'shockAbsorberFailure':
   return `Susp ${m.suspensionCondition} · Dampers ${m.shockFaultCount} fault · Sag ${m.frontSagMm}/${m.rearSagMm} mm`
  case 'springFailure':
   return `Susp ${m.suspensionCondition} · Springs ${m.springFaultCount} fault · Sag ${m.frontSagMm}/${m.rearSagMm} mm`
  case 'liftAxleAirLeak':
   return `Lift air ${m.liftAirBar.toFixed(1)} bar · ${m.liftState} · Brake P ${m.airPrimaryBar.toFixed(1)} bar`
  default:
   return `Power ${m.enginePowerPct}% · Coolant ${m.coolantTempC} °C`
 }
}

function el(doc,tag,cls,text){
 const node=doc.createElement(tag)
 if(cls)node.className=cls
 if(text!=null)node.textContent=text
 return node
}

export function mountFailureSettings({
 root,trucks,getActiveIndex=()=>0,
 onSave=()=>{},onNotice=()=>{},onDiagnosticChange=()=>{},onClose=()=>{},onOpenAccel=null
}={}){
 if(!root||!Array.isArray(trucks)||!trucks.length){
  return {
   open(){},sync(){},selectTruck(){},setSubTab(){},flushPending(){},
   getSelectedIndex:()=>0,getSubTab:()=>'settings',getBuildCount:()=>0,getDiagBuildCount:()=>0
  }
 }
 const doc=root.ownerDocument||document
 let selectedIdx=clamp(getActiveIndex()||0,0,trucks.length-1)
 let activeSubTab='settings'
 let builtForTruck=null
 let buildCount=0
 let builtDiagForTruck=null
 let diagBuildCount=0
 const pendingSave=new Set()
 const rowRefs=new Map()
 const diagRowRefs=new Map()
 const diagStateByTruck=trucks.map(()=>({
  severities:new Map(),
  targets:new Map(),
  beforeTelemetry:new Map()
 }))

 // Prevent keyboard/touch/wheel interactions inside settings/diagnostics from leaking to driving controls or 3D canvas
 for(const ev of ['pointerdown','touchstart','wheel']){
  root.addEventListener(ev,e=>e.stopPropagation())
 }
 root.addEventListener('keydown',e=>{
  if(e.code!=='Escape'&&e.key!=='Escape')e.stopPropagation()
 })
 root.addEventListener('keyup',e=>{
  if(e.code!=='Escape'&&e.key!=='Escape')e.stopPropagation()
 })

 const headerBar=el(doc,'div','failTop')

 // Truck selector (shared across Settings and Test Failures tabs)
 const truckTabs=el(doc,'div','modes failTruckTabs')
 truckTabs.setAttribute('role','tablist')
 truckTabs.setAttribute('aria-label','Select truck failure settings')
 const truckBtns=trucks.map((t,i)=>{
  const b=el(doc,'button','',t.v?'Volvo FMX D11':'Vajra Pro 6480 XP')
  b.type='button'
  b.dataset.truckIndex=String(i)
  b.setAttribute('role','tab')
  b.onclick=()=>{selectTruck(i);b.blur()}
  truckTabs.appendChild(b)
  return b
 })
 headerBar.appendChild(truckTabs)

 // Sub-tab switcher: Probability Settings vs Test Failures (manual diagnostic panel)
 const subTabs=el(doc,'div','modes failSubTabs')
 subTabs.setAttribute('role','tablist')
 subTabs.setAttribute('aria-label','Mechanical failures sections')
 const subTabDefs=[
  {id:'settings',label:'Probability Settings'},
  {id:'test',label:'Test Failures'}
 ]
 const subTabBtns=subTabDefs.map(sd=>{
  const b=el(doc,'button','',sd.label)
  b.type='button'
  b.dataset.subtab=sd.id
  b.setAttribute('role','tab')
  b.onclick=()=>{setSubTab(sd.id);b.blur()}
  subTabs.appendChild(b)
  return b
 })
 headerBar.appendChild(subTabs)

 // --- Pane 1: Probability Settings (Checkpoint 4C — preserved 100% intact) ---
 const settingsPane=el(doc,'div','failPane')
 settingsPane.dataset.pane='settings'

 const note=el(doc,'p','failNote','Cumulative activation probability (0–100%) per 1 hour of eligible operation under baseline conditions. 0% never activates automatically; 100% is guaranteed within 1 hour while enabled and eligible. Exposure pauses when paused or in diagnostic mode.')
 settingsPane.appendChild(note)

 const lockBanner=el(doc,'div','failLock','Failure settings are locked during diagnostic testing to protect your saved vehicle condition. Exit diagnostic mode to edit.')
 lockBanner.hidden=true
 settingsPane.appendChild(lockBanner)

 const bulkBar=el(doc,'div','failBulk')
 const bulkDefs=[
  {id:'enableAll',label:'Enable all',title:'Enable all supported failures for this truck',fn:enableAllFailures,msg:'Enabled all failures'},
  {id:'disableAll',label:'Disable all',title:'Disable all supported failures for this truck',fn:disableAllFailures,msg:'Disabled all failures'},
  {id:'zeroAll',label:'All 0%',title:'Set all failure probabilities to 0% for this truck',fn:zeroAllFailureProbabilities,msg:'Set all failure probabilities to 0%'},
  {id:'resetCfg',label:'Reset defaults',title:'Reset failure configuration to defaults without repairing active faults',fn:resetFailureConfigDefaults,msg:'Reset failure configuration to defaults'}
 ]
 const bulkBtns=bulkDefs.map(bd=>{
  const b=el(doc,'button','failBulkBtn',bd.label)
  b.type='button'
  b.dataset.bulk=bd.id
  b.title=bd.title
  b.onclick=()=>{
   const t=trucks[selectedIdx]
   if(!bd.fn(t)){
    onNotice('Exit diagnostic mode before editing failure settings')
    sync()
    return
   }
   pendingSave.delete(t)
   onSave(t)
   sync()
   onNotice((t.v?'Volvo: ':'Vajra: ')+bd.msg)
   b.blur()
  }
  bulkBar.appendChild(b)
  return b
 })
 settingsPane.appendChild(bulkBar)

 const listEl=el(doc,'div','failList')
 settingsPane.appendChild(listEl)

 // --- Pane 2: Manual Diagnostic Panel ("Test Failures" tab) ---
 const diagPane=el(doc,'div','diagPane')
 diagPane.dataset.pane='test'
 diagPane.hidden=true

 const diagTop=el(doc,'div','diagTop')
 const diagBanner=el(doc,'div','diagBanner','Trigger any mechanical failure manually for visual & driving verification. Diagnostic testing is isolated from ordinary vehicle saves.')
 diagTop.appendChild(diagBanner)

 const diagActionBar=el(doc,'div','diagActions')
 const driveBtn=el(doc,'button','diagActionBtn diagPrimary','Close & Drive')
 driveBtn.type='button'
 driveBtn.dataset.diagAction='drive'
 driveBtn.title='Close menu and manually drive with active diagnostic failures'
 driveBtn.onclick=()=>{onClose();driveBtn.blur()}

 const restoreBtn=el(doc,'button','diagActionBtn','Restore Original Condition')
 restoreBtn.type='button'
 restoreBtn.dataset.diagAction='restore'
 restoreBtn.title='Restore pre-diagnostic fluids, wear, pressures and stains while remaining in diagnostic mode'
 restoreBtn.onclick=()=>{
  const t=trucks[selectedIdx]
  if(!isDiagnosticActive(t))return
  restoreOriginalCondition(t,{keepDiagnosticMode:true})
  diagStateByTruck[selectedIdx].beforeTelemetry.clear()
  onDiagnosticChange(t,'restore')
  sync()
  onNotice((t.v?'Volvo: ':'Vajra: ')+'Restored original vehicle condition (still in diagnostic mode)')
  restoreBtn.blur()
 }

 const exitDiagBtn=el(doc,'button','diagActionBtn diagDanger','Exit Diagnostic Mode')
 exitDiagBtn.type='button'
 exitDiagBtn.dataset.diagAction='exit'
 exitDiagBtn.title='Restore original vehicle condition, unlock settings and resume normal saving'
 exitDiagBtn.onclick=()=>{
  const t=trucks[selectedIdx]
  if(!isDiagnosticActive(t))return
  exitDiagnosticMode(t)
  diagStateByTruck[selectedIdx].beforeTelemetry.clear()
  onDiagnosticChange(t,'exit')
  sync()
  onNotice((t.v?'Volvo: ':'Vajra: ')+'Exited diagnostic mode · Original condition restored')
  exitDiagBtn.blur()
 }

 diagActionBar.appendChild(driveBtn)
 diagActionBar.appendChild(restoreBtn)
 diagActionBar.appendChild(exitDiagBtn)
 if(typeof onOpenAccel==='function'){
  const accelOpenBtn=el(doc,'button','diagActionBtn diagDevBtn','Dev: Auto Test (F9)')
  accelOpenBtn.type='button'
  accelOpenBtn.dataset.diagAction='openAccel'
  accelOpenBtn.title='Open live developer accelerated automatic failure testing panel (F9)'
  accelOpenBtn.onclick=()=>{onOpenAccel();accelOpenBtn.blur()}
  diagActionBar.appendChild(accelOpenBtn)
 }
 diagTop.appendChild(diagActionBar)

 // Live telemetry overview grid (all required Phase 4 mechanical metrics)
 const telGrid=el(doc,'div','diagTelemetryGrid')
 const telFieldDefs=[
  {id:'radiatorFan',label:'Radiator fan'},
  {id:'coolantTemp',label:'Coolant temp'},
  {id:'enginePower',label:'Engine power'},
  {id:'turboBoost',label:'Turbo boost'},
  {id:'clutchTemp',label:'Clutch'},
  {id:'gearboxCond',label:'Gearbox'},
  {id:'brakeAir',label:'Brake air P / S'},
  {id:'compressor',label:'Compressor'},
  {id:'suspension',label:'Suspension'}
 ]
 const telCards=new Map()
 for(const tf of telFieldDefs){
  const card=el(doc,'div','diagTelCard')
  card.dataset.telemetry=tf.id
  const lbl=el(doc,'span','diagTelLabel',tf.label)
  const val=el(doc,'strong','diagTelVal','--')
  card.appendChild(lbl)
  card.appendChild(val)
  telGrid.appendChild(card)
  telCards.set(tf.id,{card,val})
 }
 diagTop.appendChild(telGrid)
 diagPane.appendChild(diagTop)

 const diagListEl=el(doc,'div','diagList')
 diagPane.appendChild(diagListEl)

 root.textContent=''
 root.appendChild(headerBar)
 root.appendChild(settingsPane)
 root.appendChild(diagPane)

 function flushPending(){
  if(!pendingSave.size)return 0
  let count=0
  for(const t of [...pendingSave]){
   pendingSave.delete(t)
   if(canEditFailureSettings(t)&&onSave(t))count++
  }
  return count
 }

 function buildSettingsList(t){
  rowRefs.clear()
  listEl.textContent=''
  const groups=getFailureCategoriesForTruck(!!t.v)
  const truckKey=t.v?'volvo':'eicher'
  for(const grp of groups){
   const sec=el(doc,'section','failCat')
   sec.dataset.category=grp.id
   const head=el(doc,'div','failCatHead')
   head.appendChild(el(doc,'h3','failCatTitle',grp.title))
   head.appendChild(el(doc,'span','failCatCount',String(grp.items.length)))
   sec.appendChild(head)

   for(const def of grp.items){
    const row=el(doc,'div','failRow')
    row.dataset.failure=def.id

    const top=el(doc,'div','failRowHead')
    const toggleWrap=el(doc,'label','failToggle')
    const chk=doc.createElement('input')
    chk.type='checkbox'
    chk.dataset.role='enabled'
    chk.setAttribute('aria-label',`Enable ${def.label}`)
    const nameSpan=el(doc,'span','failName',def.label)
    toggleWrap.appendChild(chk)
    toggleWrap.appendChild(nameSpan)

    const statusBadge=el(doc,'span','failStatus','OK')
    statusBadge.setAttribute('aria-label',`${def.label} fault status`)
    top.appendChild(toggleWrap)
    top.appendChild(statusBadge)

    const desc=el(doc,'div','failDesc',def.description||'')

    const ctrl=el(doc,'div','failCtrl')
    const slider=doc.createElement('input')
    slider.type='range'
    slider.min='0'
    slider.max='100'
    slider.step='1'
    slider.className='failSlider'
    slider.dataset.role='probability'
    slider.setAttribute('aria-label',`${def.label} probability percentage per hour of eligible operation`)
    slider.title='Cumulative probability over 1 hour of eligible operation'
    const pctVal=el(doc,'output','failPct','0%')
    ctrl.appendChild(slider)
    ctrl.appendChild(pctVal)

    chk.addEventListener('change',()=>{
     const cur=trucks[selectedIdx]
     if(!setTruckFailureEnabled(cur,def.id,chk.checked)){
      onNotice('Exit diagnostic mode before editing failure settings')
      sync()
      return
     }
     pendingSave.delete(cur)
     onSave(cur)
     syncSettingsRow(cur,def)
    })

    // Slider input updates in-memory config & numeric display smoothly without localStorage writes
    slider.addEventListener('input',()=>{
     const cur=trucks[selectedIdx]
     if(!setTruckFailureProbability(cur,def.id,slider.value)){
      syncSettingsRow(cur,def)
      return
     }
     pendingSave.add(cur)
     const entry=getFailure(cur,def.id)
     pctVal.textContent=`${entry.probability}%`
    })

    // Persist once when slider interaction commits
    slider.addEventListener('change',()=>{
     const cur=trucks[selectedIdx]
     if(!setTruckFailureProbability(cur,def.id,slider.value)){
      syncSettingsRow(cur,def)
      return
     }
     pendingSave.delete(cur)
     onSave(cur)
     syncSettingsRow(cur,def)
    })

    row.appendChild(top)
    row.appendChild(desc)
    row.appendChild(ctrl)
    sec.appendChild(row)
    rowRefs.set(def.id,{row,chk,slider,pctVal,statusBadge,def})
   }
   listEl.appendChild(sec)
  }
  builtForTruck=truckKey
  buildCount++
 }

 function fillSelectOptions(sel,opts,currentValue){
  sel.textContent=''
  for(const item of opts){
   const opt=doc.createElement('option')
   opt.value=String(item.value)
   opt.textContent=item.label
   sel.appendChild(opt)
  }
  const hasCur=opts.some(o=>String(o.value)===String(currentValue))
  sel.value=String(hasCur?currentValue:opts[0]?.value??'0')
 }

 function getSelectedTarget(truckIdx,def){
  const st=diagStateByTruck[truckIdx]
  if(!def.supportsTarget)return null
  let saved=st.targets.get(def.id)
  if(!saved){
   saved=def.id==='tyrePuncture'?{axle:0,wheel:0}:{axle:0,side:0}
   st.targets.set(def.id,saved)
  }
  return saved
 }

 function getSelectedSeverity(truckIdx,def){
  const st=diagStateByTruck[truckIdx]
  if(!def.supportsSeverity)return 1
  if(!st.severities.has(def.id))st.severities.set(def.id,clamp(round((def.defaultSeverity??.7)*100),5,100))
  return st.severities.get(def.id)/100
 }

 function buildDiagList(t){
  diagRowRefs.clear()
  diagListEl.textContent=''
  const groups=getFailureCategoriesForTruck(!!t.v)
  const truckKey=t.v?'volvo':'eicher'

  for(const grp of groups){
   const sec=el(doc,'section','diagCat')
   sec.dataset.diagCategory=grp.id
   const head=el(doc,'div','failCatHead')
   head.appendChild(el(doc,'h3','failCatTitle',grp.title))
   head.appendChild(el(doc,'span','failCatCount',String(grp.items.length)))
   sec.appendChild(head)

   for(const def of grp.items){
    const row=el(doc,'div','diagRow')
    row.dataset.diagFailure=def.id

    const top=el(doc,'div','failRowHead')
    top.appendChild(el(doc,'span','failName',def.label))
    const statusBadge=el(doc,'span','diagStatus','OK')
    statusBadge.setAttribute('aria-label',`${def.label} diagnostic status`)
    top.appendChild(statusBadge)

    const desc=el(doc,'div','diagDesc',def.description||'')

    // Optional target selectors (tyrePuncture: axle + wheel; shock/spring: axle + side)
    let targetWrap=null,axleSel=null,wheelSel=null,sideSel=null
    const targetOpts=def.supportsTarget?getTargetOptionsForFailure(t,def.id):null
    if(targetOpts){
     targetWrap=el(doc,'div','diagTargets')
     const saved=getSelectedTarget(selectedIdx,def)
     axleSel=doc.createElement('select')
     axleSel.className='diagSelect'
     axleSel.dataset.role='diagAxle'
     axleSel.setAttribute('aria-label',`${def.label} axle`)
     fillSelectOptions(axleSel,targetOpts.axles,saved.axle)
     targetWrap.appendChild(axleSel)

     if(targetOpts.kind==='tyre'){
      wheelSel=doc.createElement('select')
      wheelSel.className='diagSelect'
      wheelSel.dataset.role='diagWheel'
      wheelSel.setAttribute('aria-label',`${def.label} wheel`)
      fillSelectOptions(wheelSel,targetOpts.wheelsForAxle(saved.axle),saved.wheel)
      targetWrap.appendChild(wheelSel)

      axleSel.addEventListener('change',()=>{
       const cur=trucks[selectedIdx]
       const tg=getSelectedTarget(selectedIdx,def)
       tg.axle=Number(axleSel.value)
       const wOpts=getTargetOptionsForFailure(cur,def.id).wheelsForAxle(tg.axle)
       if(!wOpts.some(o=>o.value===tg.wheel))tg.wheel=wOpts[0].value
       fillSelectOptions(wheelSel,wOpts,tg.wheel)
       syncDiagRow(cur,def)
      })
      wheelSel.addEventListener('change',()=>{
       const cur=trucks[selectedIdx]
       const tg=getSelectedTarget(selectedIdx,def)
       tg.wheel=Number(wheelSel.value)
       syncDiagRow(cur,def)
      })
     }else{
      sideSel=doc.createElement('select')
      sideSel.className='diagSelect'
      sideSel.dataset.role='diagSide'
      sideSel.setAttribute('aria-label',`${def.label} side`)
      fillSelectOptions(sideSel,targetOpts.sides,saved.side)
      targetWrap.appendChild(sideSel)

      axleSel.addEventListener('change',()=>{
       const cur=trucks[selectedIdx]
       getSelectedTarget(selectedIdx,def).axle=Number(axleSel.value)
       syncDiagRow(cur,def)
      })
      sideSel.addEventListener('change',()=>{
       const cur=trucks[selectedIdx]
       getSelectedTarget(selectedIdx,def).side=Number(sideSel.value)
       syncDiagRow(cur,def)
      })
     }
    }

    // Controls bar: optional severity slider + Trigger Failure + Repair
    const ctrl=el(doc,'div','diagCtrl')
    let sevSlider=null,sevPct=null
    if(def.supportsSeverity){
     const initPct=round(getSelectedSeverity(selectedIdx,def)*100)
     sevSlider=doc.createElement('input')
     sevSlider.type='range'
     sevSlider.min='5'
     sevSlider.max='100'
     sevSlider.step='5'
     sevSlider.value=String(initPct)
     sevSlider.className='failSlider diagSlider'
     sevSlider.dataset.role='diagSeverity'
     sevSlider.setAttribute('aria-label',`${def.label} diagnostic severity percentage`)
     sevPct=el(doc,'output','failPct diagPct',`${initPct}%`)
     sevSlider.addEventListener('input',()=>{
      const pct=clamp(round(Number(sevSlider.value)||0),5,100)
      diagStateByTruck[selectedIdx].severities.set(def.id,pct)
      sevPct.textContent=`${pct}%`
     })
     sevSlider.addEventListener('change',()=>{
      const cur=trucks[selectedIdx]
      const pct=clamp(round(Number(sevSlider.value)||0),5,100)
      diagStateByTruck[selectedIdx].severities.set(def.id,pct)
      sevPct.textContent=`${pct}%`
      const entry=getFailure(cur,def.id)
      if(entry?.active&&entry.diagnostic){
       const tg=def.supportsTarget?getSelectedTarget(selectedIdx,def):null
       triggerManualDiagnosticFailure(cur,def.id,{...(tg||{}),severity:pct/100})
       onDiagnosticChange(cur,'trigger')
       sync()
      }
     })
     ctrl.appendChild(sevSlider)
     ctrl.appendChild(sevPct)
    }

    const btnWrap=el(doc,'div','diagBtns')
    const trigBtn=el(doc,'button','diagBtn diagTrigger','Trigger Failure')
    trigBtn.type='button'
    trigBtn.dataset.action='trigger'
    trigBtn.onclick=()=>{
     const cur=trucks[selectedIdx]
     const st=diagStateByTruck[selectedIdx]
     const tg=def.supportsTarget?getSelectedTarget(selectedIdx,def):null
     if(!st.beforeTelemetry.has(def.id)){
      st.beforeTelemetry.set(def.id,formatFailureTelemetry(cur,def.id,tg))
     }
     const opts={...(tg||{})}
     if(def.supportsSeverity)opts.severity=getSelectedSeverity(selectedIdx,def)
     if(triggerManualDiagnosticFailure(cur,def.id,opts)){
      onDiagnosticChange(cur,'trigger')
      sync()
      onNotice((cur.v?'Volvo: ':'Vajra: ')+`Diagnostic ${def.label} triggered`)
     }
     trigBtn.blur()
    }

    const repBtn=el(doc,'button','diagBtn diagRepair','Repair')
    repBtn.type='button'
    repBtn.dataset.action='repair'
    repBtn.onclick=()=>{
     const cur=trucks[selectedIdx]
     const entry=getFailure(cur,def.id)
     if(!entry?.active)return
     let repaired=false
     if(def.supportsTarget){
      const tg=getSelectedTarget(selectedIdx,def)
      const hasSelected=Array.isArray(entry.targets)&&entry.targets.some(x=>
       def.id==='tyrePuncture'?(x.axle===tg.axle&&x.wheel===tg.wheel):(x.axle===tg.axle&&x.side===tg.side)
      )
      repaired=hasSelected?repairFailure(cur,def.id,tg):repairFailure(cur,def.id)
     }else{
      repaired=repairFailure(cur,def.id)
     }
     if(repaired){
      const afterEntry=getFailure(cur,def.id)
      if(!afterEntry?.active)diagStateByTruck[selectedIdx].beforeTelemetry.delete(def.id)
      onDiagnosticChange(cur,'repair')
      sync()
      onNotice((cur.v?'Volvo: ':'Vajra: ')+`${def.label} repaired`)
     }
     repBtn.blur()
    }

    btnWrap.appendChild(trigBtn)
    btnWrap.appendChild(repBtn)
    ctrl.appendChild(btnWrap)

    const liveEl=el(doc,'div','diagLive','')
    liveEl.dataset.role='diagTelemetry'

    row.appendChild(top)
    row.appendChild(desc)
    if(targetWrap)row.appendChild(targetWrap)
    row.appendChild(ctrl)
    row.appendChild(liveEl)
    sec.appendChild(row)

    diagRowRefs.set(def.id,{row,statusBadge,sevSlider,sevPct,axleSel,wheelSel,sideSel,trigBtn,repBtn,liveEl,def})
   }
   diagListEl.appendChild(sec)
  }
  builtDiagForTruck=truckKey
  diagBuildCount++
 }

 function syncSettingsRow(t,def){
  const ref=rowRefs.get(def.id)
  if(!ref)return
  const entry=getFailure(t,def.id)
  if(!entry)return
  const editable=canEditFailureSettings(t)
  ref.chk.checked=!!entry.enabled
  ref.chk.disabled=!editable
  ref.slider.value=String(round(entry.probability||0))
  ref.slider.disabled=!editable
  ref.pctVal.textContent=`${round(entry.probability||0)}%`
  ref.row.classList.toggle('is-disabled',!entry.enabled)

  const st=formatFaultStatus(def,entry)
  ref.statusBadge.textContent=st.text
  ref.statusBadge.classList.toggle('is-active',st.active&&!st.diagnostic)
  ref.statusBadge.classList.toggle('is-diag',st.diagnostic)
 }

 function syncTelemetryOverview(t){
  const m=computeDiagnosticTelemetry(t)
  const setCard=(id,text,warn)=>{
   const c=telCards.get(id)
   if(!c)return
   c.val.textContent=text
   c.card.classList.toggle('is-warn',!!warn)
  }
  setCard('radiatorFan',`${m.radiatorFanPct}% · ${m.radiatorFanState}`,m.radiatorFanState==='FAILED'||m.radiatorFanState==='DEGRADED')
  setCard('coolantTemp',`${m.coolantTempC} °C · ${m.coolantL.toFixed(1)} L`,m.overheating||m.coolantLeakLps>0)
  setCard('enginePower',m.enginePowerReductionPct>0?`${m.enginePowerPct}% (-${m.enginePowerReductionPct}%)`:'100%',m.enginePowerReductionPct>0)
  setCard('turboBoost',`${m.turboBoostBar.toFixed(2)} bar · ${m.turboCapPct}%`,m.turboState!=='OK')
  setCard('clutchTemp',`${m.clutchTempC} °C · ${m.clutchSlipPct}% slip`,m.clutchTempC>140||m.clutchSlipPct>8||m.clutchCapPct<100)
  setCard('gearboxCond',`${m.gearboxCondition} · ${m.gearLabel} (${m.gearboxWearPct}% wear)`,m.gearboxCondition!=='OK')
  setCard('brakeAir',`P ${m.airPrimaryBar.toFixed(1)} / S ${m.airSecondaryBar.toFixed(1)} bar`,m.airPrimaryLow||m.airSecondaryLow||m.emergencySpringBrake)
  setCard('compressor',`${m.compressorState} (${m.compressorEffPct}%)`,m.compressorState==='FAILED'||m.compressorState==='DEGRADED')
  const suspText=t.v
   ?`${m.suspensionCondition} · Sag ${m.frontSagMm}/${m.rearSagMm} mm`
   :`${m.suspensionCondition} · Lift ${m.liftAirBar.toFixed(1)} bar`
  setCard('suspension',suspText,m.suspensionCondition!=='OK'||(!t.v&&m.liftState==='LOW AIR'))
 }

 function syncDiagRow(t,def){
  const ref=diagRowRefs.get(def.id)
  if(!ref)return
  const entry=getFailure(t,def.id)
  if(!entry)return
  const st=formatDiagnosticFaultStatus(def,entry)
  ref.statusBadge.textContent=st.text
  ref.statusBadge.classList.toggle('is-active',st.active&&!st.diagnostic)
  ref.statusBadge.classList.toggle('is-diag',st.diagnostic)
  ref.row.classList.toggle('is-active',st.active)
  ref.repBtn.disabled=!st.active

  if(ref.sevSlider&&ref.sevPct){
   const pct=round(getSelectedSeverity(selectedIdx,def)*100)
   ref.sevSlider.value=String(pct)
   ref.sevPct.textContent=`${pct}%`
  }

  const tg=def.supportsTarget?getSelectedTarget(selectedIdx,def):null
  const nowText=formatFailureTelemetry(t,def.id,tg)
  const beforeText=diagStateByTruck[selectedIdx].beforeTelemetry.get(def.id)
  ref.liveEl.textContent=beforeText?`Before: ${beforeText} → Now: ${nowText}`:`Live: ${nowText}`
 }

 function sync(){
  const t=trucks[selectedIdx]
  if(!t)return
  const truckKey=t.v?'volvo':'eicher'
  if(builtForTruck!==truckKey)buildSettingsList(t)
  if(activeSubTab==='test'&&builtDiagForTruck!==truckKey)buildDiagList(t)

  for(let i=0;i<truckBtns.length;i++){
   const active=i===selectedIdx
   truckBtns[i].classList.toggle('active',active)
   truckBtns[i].setAttribute('aria-selected',String(active))
  }
  for(let i=0;i<subTabBtns.length;i++){
   const active=subTabBtns[i].dataset.subtab===activeSubTab
   subTabBtns[i].classList.toggle('active',active)
   subTabBtns[i].setAttribute('aria-selected',String(active))
  }

  const isTest=activeSubTab==='test'
  settingsPane.hidden=isTest
  diagPane.hidden=!isTest

  const editable=canEditFailureSettings(t)
  lockBanner.hidden=editable
  for(const b of bulkBtns)b.disabled=!editable
  for(const ref of rowRefs.values())syncSettingsRow(t,ref.def)

  if(isTest){
   const diagOn=isDiagnosticActive(t)
   const activeCount=getActiveFailures(t).length
   diagBanner.classList.toggle('is-active',diagOn)
   diagBanner.textContent=diagOn
    ?`Diagnostic mode active (${activeCount} active fault${activeCount===1?'':'s'}) — ordinary vehicle saves are protected. Close menu to drive, or restore/exit below.`
    :'Trigger any mechanical failure manually for visual & driving verification. Diagnostic testing is isolated from ordinary vehicle saves.'
   restoreBtn.disabled=!diagOn
   exitDiagBtn.disabled=!diagOn
   syncTelemetryOverview(t)
   for(const ref of diagRowRefs.values())syncDiagRow(t,ref.def)
  }
 }

 function setSubTab(tab){
  const next=tab==='test'?'test':'settings'
  if(next!==activeSubTab)flushPending()
  activeSubTab=next
  sync()
 }

 function selectTruck(i){
  const next=clamp(i,0,trucks.length-1)
  if(next!==selectedIdx)flushPending()
  selectedIdx=next
  sync()
 }

 function open(activeIdx,subTab){
  if(typeof activeIdx==='number'&&Number.isFinite(activeIdx)){
   const next=clamp(activeIdx,0,trucks.length-1)
   if(next!==selectedIdx)flushPending()
   selectedIdx=next
  }
  if(subTab==='test'||subTab==='settings')activeSubTab=subTab
  sync()
 }

 return {
  open,
  sync,
  selectTruck,
  setSubTab,
  flushPending,
  getSelectedIndex:()=>selectedIdx,
  getSubTab:()=>activeSubTab,
  getBuildCount:()=>buildCount,
  getDiagBuildCount:()=>diagBuildCount
 }
}

// ============================================================================
// Phase 5A: Automatic Failure Notification Formatting & Deduplicated Alert Stack
// ============================================================================

export function formatFailureAlertText(ev){
 if(!ev)return ''
 const def=FAILURE_DEFS[ev.id]
 const label=ev.label||def?.label||ev.id||'Unknown failure'
 let targetStr=''
 if(ev.target&&typeof ev.target==='object'){
  const a=ev.target.axle===-1?'All axles':`Axle ${(ev.target.axle??0)+1}`
  if(ev.id==='tyrePuncture')targetStr=` (${a}, Wheel ${(ev.target.wheel??0)+1})`
  else{
   const side=ev.target.side===-1?'Left':ev.target.side===1?'Right':'Both sides'
   targetStr=` (${a}, ${side})`
  }
 }
 const showSev=(ev.supportsSeverity??def?.supportsSeverity)&&typeof ev.severity==='number'&&ev.severity>0
 const sevStr=showSev?` — ${round(clamp(ev.severity,0,1)*100)}% severity`:''
 return `Mechanical failure: ${label}${targetStr}${sevStr}`
}

export function createFailureNotifier({root=null,durationMs=6500,maxVisible=4}={}){
 const notifiedByTruck=new WeakMap()
 const items=[]
 let seq=1

 function getSet(t){
  let s=notifiedByTruck.get(t)
  if(!s){s=new Set();notifiedByTruck.set(t,s)}
  return s
 }

 function render(){
  if(!root)return
  const doc=root.ownerDocument||document
  root.textContent=''
  for(const item of items){
   const card=el(doc,'div','failAlertItem')
   card.dataset.failure=item.id
   card.dataset.alertId=String(item.uid)
   const badge=el(doc,'span','failAlertBadge','ACTIVE')
   const msg=el(doc,'span','failAlertText',item.text)
   const close=el(doc,'button','failAlertClose','×')
   close.type='button'
   close.setAttribute('aria-label','Dismiss failure notification')
   close.onclick=()=>dismiss(item.uid)
   card.appendChild(badge)
   card.appendChild(msg)
   card.appendChild(close)
   root.appendChild(card)
  }
 }

 function dismiss(uid){
  const i=items.findIndex(x=>x.uid===uid)
  if(i<0)return false
  const [removed]=items.splice(i,1)
  if(removed.timer)clearTimeout(removed.timer)
  render()
  return true
 }

 // Clear dedupe markers for failures that have been repaired so future activations notify cleanly.
 function syncRepaired(t){
  if(!t)return
  const set=getSet(t)
  for(const id of [...set]){
   if(!isFailureActive(t,id))set.delete(id)
  }
 }

 function push(t,ev){
  if(!t||!ev||!ev.id)return null
  syncRepaired(t)
  const set=getSet(t)
  if(set.has(ev.id))return null // Duplicate prevention while failure remains active
  set.add(ev.id)
  const text=formatFailureAlertText(ev)
  const uid=seq++
  const entry={uid,id:ev.id,severity:ev.severity,text,truck:t,timer:null}
  if(durationMs>0&&typeof setTimeout==='function'){
   entry.timer=setTimeout(()=>dismiss(uid),durationMs)
  }
  items.unshift(entry)
  while(items.length>maxVisible){
   const old=items.pop()
   if(old?.timer)clearTimeout(old.timer)
  }
  render()
  return entry
 }

 function clear(t=null){
  for(let i=items.length-1;i>=0;i--){
   if(!t||items[i].truck===t){
    if(items[i].timer)clearTimeout(items[i].timer)
    items.splice(i,1)
   }
  }
  if(t)getSet(t).clear()
  render()
 }

 return {
  push,
  dismiss,
  syncRepaired,
  clear,
  getItems:()=>items.map(x=>({uid:x.uid,id:x.id,severity:x.severity,text:x.text}))
 }
}

function formatDurationShort(sec){
 if(sec==null||!Number.isFinite(sec))return '—'
 if(sec<60)return `${sec.toFixed(1)}s`
 const m=Math.floor(sec/60)
 const s=Math.floor(sec%60)
 return `${m}m ${String(s).padStart(2,'0')}s`
}

function formatHazardRate(rate){
 if(rate===Infinity)return '100% cap'
 if(!(rate>0)||!Number.isFinite(rate))return '0/s'
 return `${(rate*1e4).toFixed(2)}e-4/s`
}

// ============================================================================
// Phase 5A: Developer-Only Live Accelerated Failure Testing Panel (1x/10x/60x/360x)
// Non-blocking dockable panel so driving continues live while watching exposure/hazard.
// ============================================================================

export function mountAcceleratedFailureTester({
 root,trucks,getActiveIndex=()=>0,
 onAccelChange=()=>{},onService=()=>{},onNotice=()=>{},onClose=()=>{}
}={}){
 if(!root||!Array.isArray(trucks)||!trucks.length){
  return {sync(){},setOpen(){},isOpen:()=>false,getBuildCount:()=>0}
 }
 const doc=root.ownerDocument||document
 let builtForTruck=null
 let buildCount=0
 let filterMode='all' // 'all' | 'prob' | 'active'
 const rowRefs=new Map()

 for(const ev of ['pointerdown','touchstart','wheel']){
  root.addEventListener(ev,e=>e.stopPropagation())
 }
 root.addEventListener('keydown',e=>{
  if(e.code!=='Escape'&&e.key!=='Escape')e.stopPropagation()
 })
 root.addEventListener('keyup',e=>{
  if(e.code!=='Escape'&&e.key!=='Escape')e.stopPropagation()
 })

 const head=el(doc,'div','heading accelHead')
 const titleEl=el(doc,'span','accelTitle','Dev · Auto Failure Testing')
 const closeBtn=el(doc,'button','close','×')
 closeBtn.type='button'
 closeBtn.setAttribute('aria-label','Close accelerated failure testing panel')
 closeBtn.onclick=()=>{setOpen(false);onClose();closeBtn.blur()}
 head.appendChild(titleEl)
 head.appendChild(closeBtn)

 const scaleBar=el(doc,'div','modes accelScales')
 scaleBar.setAttribute('role','group')
 scaleBar.setAttribute('aria-label','Failure exposure acceleration multiplier')
 const scaleMeta=[
  {s:1,label:'1x',hint:'Normal simulation'},
  {s:10,label:'10x',hint:'Accelerated testing'},
  {s:60,label:'60x',hint:'1 hr exposure in 1 min'},
  {s:360,label:'360x',hint:'1 hr exposure in 10 s'}
 ]
 const scaleBtns=scaleMeta.map(sm=>{
  const b=el(doc,'button','',sm.label)
  b.type='button'
  b.dataset.accelScale=String(sm.s)
  b.title=sm.hint
  b.onclick=()=>{
   const t=trucks[clamp(getActiveIndex()||0,0,trucks.length-1)]
   if(!t)return
   if(isDiagnosticActive(t)){
    onNotice('Exit manual diagnostic mode before changing exposure acceleration')
    sync()
    return
   }
   setFailureAccelScale(t,sm.s)
   onAccelChange(t,sm.s)
   sync()
   onNotice((t.v?'Volvo: ':'Vajra: ')+(sm.s===1?'Normal 1x exposure (still isolated until Exit & Restore if test was run)':`Exposure acceleration ${sm.s}x (${sm.hint}) · saves protected`))
   b.blur()
  }
  scaleBar.appendChild(b)
  return b
 })

 const detBar=el(doc,'div','accelDetBar')
 const detLbl=el(doc,'span','accelDetLbl','Dev deterioration rate (separate):')
 detBar.appendChild(detLbl)
 const detBtns=[1,10,30].map(ds=>{
  const b=el(doc,'button','accelMiniBtn',`${ds}x`)
  b.type='button'
  b.dataset.detScale=String(ds)
  b.title=ds===1?'Real-time component deterioration & progression (default)':'Developer-only accelerated wear & severity progression test (save-isolated)'
  b.onclick=()=>{
   const t=trucks[clamp(getActiveIndex()||0,0,trucks.length-1)]
   if(!t)return
   if(isDiagnosticActive(t)){
    onNotice('Exit manual diagnostic mode before changing deterioration test rate')
    sync()
    return
   }
   setDeteriorationTestScale(t,ds)
   onAccelChange(t,getFailureAccelScale(t),'det')
   sync()
   onNotice((t.v?'Volvo: ':'Vajra: ')+(ds===1?'Real-time 1x deterioration (still isolated until Exit & Restore if test was run)':`Dev deterioration test rate ${ds}x · saves protected`))
   b.blur()
  }
  detBar.appendChild(b)
  return b
 })

 const infoBanner=el(doc,'div','accelBanner','Developer-only tool: exposure acceleration (1x/10x/60x/360x) scales ONLY exposure & hazard — never physics, wear, or deterioration. Risk multiplier (1.0x–6.0x) is separate from configured probability %.')

 const actionRow=el(doc,'div','accelActions')
 const filterWrap=el(doc,'div','accelFilters')
 const filterBtns=[
  {id:'all',label:'All'},
  {id:'prob',label:'Prob > 0%'},
  {id:'active',label:'Active'}
 ].map(fm=>{
  const b=el(doc,'button','accelMiniBtn',fm.label)
  b.type='button'
  b.dataset.accelFilter=fm.id
  b.onclick=()=>{filterMode=fm.id;sync();b.blur()}
  filterWrap.appendChild(b)
  return b
 })

 const exitBtn=el(doc,'button','accelMiniBtn accelExitBtn','Exit & Restore')
 exitBtn.type='button'
 exitBtn.dataset.accelAction='exit'
 exitBtn.title='Exit accelerated testing, reset multiplier to 1x and restore original saved condition'
 exitBtn.onclick=()=>{
  const t=trucks[clamp(getActiveIndex()||0,0,trucks.length-1)]
  if(!t||!isAcceleratedTestingActive(t))return
  exitAcceleratedTesting(t,{restore:true})
  onAccelChange(t,1,'exit')
  sync()
  onNotice((t.v?'Volvo: ':'Vajra: ')+'Exited accelerated testing · Original condition restored')
  exitBtn.blur()
 }

 const svcBtn=el(doc,'button','accelMiniBtn','Service')
 svcBtn.type='button'
 svcBtn.dataset.accelAction='service'
 svcBtn.title='Run full workshop service on current truck (repairs active faults & resets exposure)'
 svcBtn.onclick=()=>{
  const t=trucks[clamp(getActiveIndex()||0,0,trucks.length-1)]
  if(!t)return
  onService(t)
  sync()
  svcBtn.blur()
 }

 actionRow.appendChild(filterWrap)
 actionRow.appendChild(svcBtn)
 actionRow.appendChild(exitBtn)

 const listEl=el(doc,'div','accelList')

 root.textContent=''
 root.appendChild(head)
 root.appendChild(scaleBar)
 root.appendChild(detBar)
 root.appendChild(infoBanner)
 root.appendChild(actionRow)
 root.appendChild(listEl)

 function buildRows(t){
  rowRefs.clear()
  listEl.textContent=''
  const truckKey=t.v?'volvo':'eicher'
  const ids=getSupportedFailureIds(!!t.v)
  for(const id of ids){
   const def=FAILURE_DEFS[id]
   const row=el(doc,'div','accelRow')
   row.dataset.accelFailure=id

   const top=el(doc,'div','accelRowHead')
   const nameEl=el(doc,'span','accelName',def.label)
   const badges=el(doc,'div','accelBadges')
   const eligBadge=el(doc,'span','accelElig','INELIGIBLE')
   const stateBadge=el(doc,'span','accelState','INACTIVE')
   badges.appendChild(eligBadge)
   badges.appendChild(stateBadge)
   top.appendChild(nameEl)
   top.appendChild(badges)

   const metrics=el(doc,'div','accelMetrics')
   const probEl=el(doc,'span','accelMet','Prob: 0%')
   const riskEl=el(doc,'span','accelMet','Risk: 1.00x')
   const rateEl=el(doc,'span','accelMet','Eff λ: 0/s')
   const expEl=el(doc,'span','accelMet','Exp: 0.0s')
   const threshEl=el(doc,'span','accelMet','Thresh: —')
   const hazEl=el(doc,'span','accelMet','Haz: 0.000')
   const condEl=el(doc,'span','accelMet','Cond: 100%')
   const stressEl=el(doc,'span','accelMet','Stress: 0%')
   const wearEl=el(doc,'span','accelMet','Wear: 0%')
   const sevEl=el(doc,'span','accelMet','Sev: —')
   metrics.appendChild(probEl)
   metrics.appendChild(riskEl)
   metrics.appendChild(rateEl)
   metrics.appendChild(expEl)
   metrics.appendChild(threshEl)
   metrics.appendChild(hazEl)
   metrics.appendChild(condEl)
   metrics.appendChild(stressEl)
   metrics.appendChild(wearEl)
   metrics.appendChild(sevEl)
   const factorEl=el(doc,'div','accelFactor','Stress factor: Baseline (1.0x)')

   const ctrl=el(doc,'div','accelRowCtrl')
   const probBtns=[0,25,50,100].map(pct=>{
    const b=el(doc,'button','accelProbBtn',`${pct}%`)
    b.type='button'
    b.dataset.setProb=String(pct)
    b.title=`Set ${def.label} probability to ${pct}%`
    b.onclick=()=>{
     const cur=trucks[clamp(getActiveIndex()||0,0,trucks.length-1)]
     if(!cur||isDiagnosticActive(cur))return
     setFailureEnabled(cur,id,true)
     setFailureProbability(cur,id,pct)
     onAccelChange(cur,getFailureAccelScale(cur),'prob')
     sync()
     b.blur()
    }
    ctrl.appendChild(b)
    return b
   })
   const repBtn=el(doc,'button','accelProbBtn accelRepBtn','Repair')
   repBtn.type='button'
   repBtn.dataset.accelRepair=id
   repBtn.onclick=()=>{
    const cur=trucks[clamp(getActiveIndex()||0,0,trucks.length-1)]
    if(!cur||!isFailureActive(cur,id))return
    repairFailure(cur,id)
    onAccelChange(cur,getFailureAccelScale(cur),'repair')
    sync()
    onNotice((cur.v?'Volvo: ':'Vajra: ')+`${def.label} repaired & schedule reset`)
    repBtn.blur()
   }
   ctrl.appendChild(repBtn)

   row.appendChild(top)
   row.appendChild(metrics)
   row.appendChild(factorEl)
   row.appendChild(ctrl)
   listEl.appendChild(row)
   rowRefs.set(id,{row,eligBadge,stateBadge,probEl,riskEl,rateEl,expEl,threshEl,hazEl,condEl,stressEl,wearEl,sevEl,factorEl,probBtns,repBtn,def})
  }
  builtForTruck=truckKey
  buildCount++
 }

 function sync(){
  const t=trucks[clamp(getActiveIndex()||0,0,trucks.length-1)]
  if(!t)return
  const truckKey=t.v?'volvo':'eicher'
  if(builtForTruck!==truckKey)buildRows(t)

  const scale=getFailureAccelScale(t)
  const detScale=getDeteriorationTestScale(t)
  const accelActive=isAcceleratedTestingActive(t)
  const diagActive=isDiagnosticActive(t)
  titleEl.textContent=`Dev · Failure Risk (${t.v?'Volvo':'Vajra'} · Exp ${scale}x${detScale>1?' · Det '+detScale+'x':''})`

  for(const b of scaleBtns){
   const s=Number(b.dataset.accelScale)
   b.classList.toggle('active',s===scale)
   b.disabled=diagActive
  }
  for(const b of detBtns){
   const ds=Number(b.dataset.detScale)
   b.classList.toggle('active',ds===detScale)
   b.disabled=diagActive
  }
  for(const b of filterBtns){
   b.classList.toggle('active',b.dataset.accelFilter===filterMode)
  }
  exitBtn.disabled=!accelActive
  infoBanner.classList.toggle('is-active',accelActive)
  infoBanner.textContent=diagActive
   ?'Manual Diagnostic Mode is active — automatic scheduling is paused. Exit diagnostic mode first.'
   :accelActive
    ?`Dev test active (Exposure ${scale}x${detScale>1?`, Deterioration ${detScale}x`:''}) — saves protected. Click Exit & Restore when done.`
    :'Developer risk & acceleration tool (1x default). Risk multiplier (1.0x–6.0x) scales hazard separately from configured probability %.'

  const speed=Math.abs(t.speed||0)
  for(const [id,ref] of rowRefs.entries()){
   const info=getFailureScheduleTelemetry(t,id,{speed})
   if(!info)continue
   const visible=filterMode==='all'||(filterMode==='prob'&&info.probability>0)||(filterMode==='active'&&info.active)
   ref.row.hidden=!visible
   ref.row.classList.toggle('is-active',info.active)
   ref.eligBadge.textContent=info.eligible?'ELIGIBLE':'INELIGIBLE'
   ref.eligBadge.classList.toggle('is-elig',info.eligible)
   ref.stateBadge.textContent=info.active?'ACTIVE':'INACTIVE'
   ref.stateBadge.classList.toggle('is-active',info.active)

   ref.probEl.textContent=`Prob: ${info.enabled?info.probability+'%':'OFF ('+info.probability+'%)'}`
   ref.riskEl.textContent=`Risk: ${info.riskMultiplier.toFixed(2)}x`
   ref.riskEl.classList.toggle('is-elevated',info.riskMultiplier>1.15)
   ref.rateEl.textContent=`Eff λ: ${formatHazardRate(info.effectiveHazardRate)}`
   ref.expEl.textContent=`Exp: ${formatDurationShort(info.exposure)}`
   ref.threshEl.textContent=info.thresholdSec!=null?`Thresh: ${formatDurationShort(info.thresholdSec)}`:'Thresh: —'
   ref.hazEl.textContent=info.hazardThreshold!=null?`Haz: ${info.hazard.toFixed(3)}/${info.hazardThreshold.toFixed(3)}`:`Haz: ${info.hazard.toFixed(3)}`
   ref.condEl.textContent=`Cond: ${info.conditionPct}%`
   ref.stressEl.textContent=`Stress: ${info.tempStressPct}%`
   ref.wearEl.textContent=`Wear: ${info.permanentWearPct}%`
   ref.sevEl.textContent=info.active?`Sev: ${round(info.severity*100)}%`:'Sev: —'
   ref.factorEl.textContent=`Stress factor: ${(info.factors||['Baseline (1.0x)']).join(' / ')}`
   ref.repBtn.disabled=!info.active
   for(const b of ref.probBtns){
    b.classList.toggle('active',info.enabled&&Number(b.dataset.setProb)===info.probability)
    b.disabled=diagActive
   }
  }
 }

 function setOpen(open){
  root.hidden=!open
  if(open)sync()
 }

 return {
  sync,
  setOpen,
  isOpen:()=>!root.hidden,
  getBuildCount:()=>buildCount
 }
}
