// Individual Mechanical Failure Configuration & Manual Diagnostic Panel (Phase 4).
// Reuses dist/failures.js directly without duplicating the failure registry or enabling random scheduling.
import {
 FAILURE_DEFS,getSupportedFailureIds,getFailure,isFailureActive,getFailureSeverity,
 getFailureTargets,getActiveFailures,
 setFailureEnabled,setFailureProbability,configureFailure,
 captureDiagnosticSnapshot,activateDiagnosticFailure,repairFailure,
 restoreOriginalCondition,exitDiagnosticMode,isDiagnosticActive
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
 const alternatorState=(t?.altFault||altFailSev>=.95)?'FAILED':altFailSev>0?'DEGRADED':(t?.alternator?'CHARGING':'OFF')
 const alternatorAmps=t?.altAmps??0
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
  alternatorAmps,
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
  case 'alternatorFailure':
   return `Alt ${m.alternatorState} · ${m.alternatorAmps.toFixed(1)} A · ${m.batteryVolt.toFixed(1)} V`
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
 onSave=()=>{},onNotice=()=>{},onDiagnosticChange=()=>{},onClose=()=>{}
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
  const b=el(doc,'button','',t.v?'Volvo FMX D11':'Eicher Pro 6048 XP')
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
   onNotice((t.v?'Volvo: ':'Eicher: ')+bd.msg)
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
  onNotice((t.v?'Volvo: ':'Eicher: ')+'Restored original vehicle condition (still in diagnostic mode)')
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
  onNotice((t.v?'Volvo: ':'Eicher: ')+'Exited diagnostic mode · Original condition restored')
  exitDiagBtn.blur()
 }

 diagActionBar.appendChild(driveBtn)
 diagActionBar.appendChild(restoreBtn)
 diagActionBar.appendChild(exitDiagBtn)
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
      onNotice((cur.v?'Volvo: ':'Eicher: ')+`Diagnostic ${def.label} triggered`)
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
      onNotice((cur.v?'Volvo: ':'Eicher: ')+`${def.label} repaired`)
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
