// Phase 5, Checkpoint B: Driving-Dependent Failure Risk, Component Stress & Progressive Deterioration.
// Consumes existing physics telemetry (temperature, wear, pressure, RPM, torque, load, suspension)
// without double-counting mechanical wear or duplicating conflicting physics models.
import {getSpec,computeLiftAxleState} from './specs.js'

const {abs,min,max,exp}=Math
const clamp=(x,lo,hi)=>min(hi,max(lo,x))
const finite=(v,fallback)=>typeof v==='number'&&Number.isFinite(v)?v:fallback
const round=(x)=>Math.round(x)

// Bounded risk multiplier calibration per registered failure ID (19 Eicher / 18 Volvo).
// At reference healthy operating conditions (stress=0, wear=0), riskMultiplier === 1.0 exactly.
// Minimum multiplier is 1.0 so protective conditions never postpone the 100% 1-hour guarantee.
export const COMPONENT_RISK_CONFIG={
 engineDeterioration: {minMult:1.0,maxMult:5.0,wStress:2.2,wWear:1.8,tauUp:16,tauDown:28,wearThresh:0.35,wearRate:0.0014,progRate:0.0045,maxSev:0.95},
 engineBreakdown:     {minMult:1.0,maxMult:6.0,wStress:3.0,wWear:2.0,tauUp:14,tauDown:26,wearThresh:0.45,wearRate:0.0012,progRate:0,     maxSev:1.0},
 turboFailure:        {minMult:1.0,maxMult:4.5,wStress:2.1,wWear:1.4,tauUp:14,tauDown:24,wearThresh:0.32,wearRate:0.0013,progRate:0.0055,maxSev:1.0},
 clutchSlip:          {minMult:1.0,maxMult:5.0,wStress:2.4,wWear:1.6,tauUp:10,tauDown:26,wearThresh:0.30,wearRate:0.0016,progRate:0.0060,maxSev:0.95},
 gearboxFailure:      {minMult:1.0,maxMult:4.5,wStress:2.1,wWear:1.4,tauUp:12,tauDown:24,wearThresh:0.32,wearRate:0.0012,progRate:0.0048,maxSev:0.95},
 batteryDeterioration:{minMult:1.0,maxMult:4.5,wStress:1.9,wWear:1.6,tauUp:20,tauDown:34,wearThresh:0.35,wearRate:0.0011,progRate:0.0038,maxSev:0.95},
 alternatorFailure:   {minMult:1.0,maxMult:4.0,wStress:1.8,wWear:1.2,tauUp:22,tauDown:30,wearThresh:0.38,wearRate:0.0010,progRate:0.0042,maxSev:1.0},
 starterFailure:      {minMult:1.0,maxMult:5.0,wStress:2.6,wWear:1.4,tauUp:6, tauDown:36,wearThresh:0.35,wearRate:0.0022,progRate:0,     maxSev:1.0},
 coolantLeak:         {minMult:1.0,maxMult:4.5,wStress:2.1,wWear:1.4,tauUp:18,tauDown:28,wearThresh:0.35,wearRate:0.0012,progRate:0.0045,maxSev:0.95},
 radiatorFanFailure:  {minMult:1.0,maxMult:4.0,wStress:1.8,wWear:1.2,tauUp:20,tauDown:26,wearThresh:0.38,wearRate:0.0010,progRate:0.0042,maxSev:1.0},
 fuelLeak:            {minMult:1.0,maxMult:4.5,wStress:2.0,wWear:1.5,tauUp:10,tauDown:22,wearThresh:0.30,wearRate:0.0014,progRate:0.0040,maxSev:0.90},
 brakeDeterioration:  {minMult:1.0,maxMult:5.0,wStress:2.3,wWear:1.7,tauUp:12,tauDown:30,wearThresh:0.32,wearRate:0.0015,progRate:0.0052,maxSev:0.95},
 airCompressorFailure:{minMult:1.0,maxMult:4.0,wStress:1.8,wWear:1.2,tauUp:22,tauDown:28,wearThresh:0.40,wearRate:0.0010,progRate:0.0042,maxSev:1.0},
 primaryBrakeLeak:    {minMult:1.0,maxMult:4.0,wStress:1.8,wWear:1.2,tauUp:14,tauDown:24,wearThresh:0.35,wearRate:0.0011,progRate:0.0045,maxSev:0.95},
 secondaryBrakeLeak:  {minMult:1.0,maxMult:4.0,wStress:1.8,wWear:1.2,tauUp:14,tauDown:24,wearThresh:0.35,wearRate:0.0011,progRate:0.0045,maxSev:0.95},
 tyrePuncture:        {minMult:1.0,maxMult:5.5,wStress:2.8,wWear:1.7,tauUp:10,tauDown:22,wearThresh:0.30,wearRate:0.0013,progRate:0,     maxSev:1.0},
 shockAbsorberFailure:{minMult:1.0,maxMult:5.0,wStress:2.4,wWear:1.6,tauUp:10,tauDown:22,wearThresh:0.30,wearRate:0.0015,progRate:0.0050,maxSev:0.95},
 springFailure:       {minMult:1.0,maxMult:5.0,wStress:2.3,wWear:1.7,tauUp:14,tauDown:24,wearThresh:0.30,wearRate:0.0014,progRate:0.0045,maxSev:0.95},
 liftAxleAirLeak:     {minMult:1.0,maxMult:4.5,wStress:2.1,wWear:1.4,tauUp:14,tauDown:24,wearThresh:0.32,wearRate:0.0013,progRate:0.0046,maxSev:0.95}
}

export const COMPONENT_RISK_IDS=Object.keys(COMPONENT_RISK_CONFIG)

function makeItem(){
 return {stress:0,wear:0,risk:1,factors:[]}
}

function makeCorner(){
 return {stress:0,wear:0,risk:1}
}

export function createComponentRiskState(v=false){
 const isVolvo=!!v
 const axleCount=isVolvo?4:5
 const items={}
 for(const id of COMPONENT_RISK_IDS){
  if(id==='liftAxleAirLeak'&&isVolvo)continue
  items[id]=makeItem()
 }
 const tyres=Array.from({length:axleCount},(_,ax)=>
  Array.from({length:ax<2?2:4},()=>makeCorner())
 )
 const shocks=Array.from({length:axleCount},()=>[makeCorner(),makeCorner()])
 const springs=Array.from({length:axleCount},()=>[makeCorner(),makeCorner()])
 return {
  items,
  tyres,
  shocks,
  springs,
  history:{
   starterAttempts:0,
   gearAbuseImpulse:0,
   impactImpulse:0,
   liftCycles:0,
   compDutyEma:0,
   deepDischargeCycles:0,
   wasBelowSoc30:false,
   wasBelowSoc15:false,
   prevBrakeChamber:0,
   prevParkReleased:true,
   primaryCycleImpulse:0,
   secondaryCycleImpulse:0
  }
 }
}

export function initComponentRisk(v=false){
 return {componentRisk:createComponentRiskState(v)}
}

export function ensureComponentRisk(t){
 const isVolvo=!!t?.v
 const axleCount=isVolvo?4:5
 if(!t.componentRisk||typeof t.componentRisk!=='object'){
  t.componentRisk=createComponentRiskState(isVolvo)
  return t.componentRisk
 }
 const cr=t.componentRisk
 if(!cr.items||typeof cr.items!=='object')cr.items={}
 for(const id of COMPONENT_RISK_IDS){
  if(id==='liftAxleAirLeak'&&isVolvo){delete cr.items[id];continue}
  const it=cr.items[id]
  if(!it||typeof it!=='object'){
   cr.items[id]=makeItem()
  }else{
   it.stress=clamp(finite(it.stress,0),0,1)
   it.wear=clamp(finite(it.wear,0),0,1)
   const cfg=COMPONENT_RISK_CONFIG[id]
   it.risk=clamp(finite(it.risk,1),cfg.minMult,cfg.maxMult)
   if(!Array.isArray(it.factors))it.factors=[]
  }
 }
 if(!Array.isArray(cr.tyres)||cr.tyres.length!==axleCount){
  cr.tyres=Array.from({length:axleCount},(_,ax)=>Array.from({length:ax<2?2:4},()=>makeCorner()))
 }else{
  for(let ax=0;ax<axleCount;ax++){
   const len=ax<2?2:4
   if(!Array.isArray(cr.tyres[ax])||cr.tyres[ax].length!==len){
    cr.tyres[ax]=Array.from({length:len},()=>makeCorner())
   }else{
    for(let wh=0;wh<len;wh++){
     const c=cr.tyres[ax][wh]
     if(!c||typeof c!=='object')cr.tyres[ax][wh]=makeCorner()
     else{
      c.stress=clamp(finite(c.stress,0),0,1)
      c.wear=clamp(finite(c.wear,0),0,1)
      c.risk=clamp(finite(c.risk,1),1,COMPONENT_RISK_CONFIG.tyrePuncture.maxMult)
     }
    }
   }
  }
 }
 for(const key of ['shocks','springs']){
  const maxM=key==='shocks'?COMPONENT_RISK_CONFIG.shockAbsorberFailure.maxMult:COMPONENT_RISK_CONFIG.springFailure.maxMult
  if(!Array.isArray(cr[key])||cr[key].length!==axleCount){
   cr[key]=Array.from({length:axleCount},()=>[makeCorner(),makeCorner()])
  }else{
   for(let ax=0;ax<axleCount;ax++){
    if(!Array.isArray(cr[key][ax])||cr[key][ax].length!==2){
     cr[key][ax]=[makeCorner(),makeCorner()]
    }else{
     for(let si=0;si<2;si++){
      const c=cr[key][ax][si]
      if(!c||typeof c!=='object')cr[key][ax][si]=makeCorner()
      else{
       c.stress=clamp(finite(c.stress,0),0,1)
       c.wear=clamp(finite(c.wear,0),0,1)
       c.risk=clamp(finite(c.risk,1),1,maxM)
      }
     }
    }
   }
  }
 }
 if(!cr.history||typeof cr.history!=='object'){
  cr.history=createComponentRiskState(isVolvo).history
 }else{
  const h=cr.history
  h.starterAttempts=clamp(finite(h.starterAttempts,0),0,12)
  h.gearAbuseImpulse=clamp(finite(h.gearAbuseImpulse,0),0,1.5)
  h.impactImpulse=clamp(finite(h.impactImpulse,0),0,1.5)
  h.liftCycles=clamp(finite(h.liftCycles,0),0,12)
  h.compDutyEma=clamp(finite(h.compDutyEma,0),0,1)
  h.deepDischargeCycles=clamp(finite(h.deepDischargeCycles,0),0,50)
  h.wasBelowSoc30=!!h.wasBelowSoc30
  h.wasBelowSoc15=!!h.wasBelowSoc15
  h.prevBrakeChamber=clamp(finite(h.prevBrakeChamber,0),0,1)
  h.prevParkReleased=h.prevParkReleased!==false
  h.primaryCycleImpulse=clamp(finite(h.primaryCycleImpulse,0),0,1.5)
  h.secondaryCycleImpulse=clamp(finite(h.secondaryCycleImpulse,0),0,1.5)
 }
 return cr
}

// --- Event hooks invoked by drivetrain, drive & lift-axle systems ---
export function recordGearboxAbuse(t,intensity=0.35){
 if(!t)return
 const cr=ensureComponentRisk(t)
 const inc=clamp(finite(intensity,0.35),0.05,1.0)
 cr.history.gearAbuseImpulse=clamp(cr.history.gearAbuseImpulse+inc,0,1.5)
 const it=cr.items.gearboxFailure
 if(it){
  it.stress=clamp(it.stress+inc*0.45,0,1)
  if(inc>=0.25)it.wear=clamp(it.wear+inc*0.012,0,1)
 }
}

export function recordStarterAttempt(t,intensity=1.0){
 if(!t)return
 const cr=ensureComponentRisk(t)
 const inc=clamp(finite(intensity,1.0),0.2,2.0)
 cr.history.starterAttempts=clamp(cr.history.starterAttempts+inc,0,12)
 const it=cr.items.starterFailure
 if(it){
  const hot=clamp(((t.starterTemp??32)-55)/60,0,1)
  const repeatFrac=clamp((cr.history.starterAttempts-2)/4,0,1)
  if(repeatFrac>0||hot>0.1){
   it.stress=clamp(it.stress+0.18*repeatFrac+0.22*hot,0,1)
   it.wear=clamp(it.wear+(0.008*repeatFrac+0.014*hot),0,1)
  }
 }
}

export function recordVehicleImpact(t,intensity=0.5,opts={}){
 if(!t)return
 const cr=ensureComponentRisk(t)
 const inc=clamp(finite(intensity,0.5),0.05,1.0)
 cr.history.impactImpulse=clamp(cr.history.impactImpulse+inc,0,1.5)
 const fuelIt=cr.items.fuelLeak
 if(fuelIt){
  fuelIt.stress=clamp(fuelIt.stress+inc*0.55,0,1)
  if(inc>=0.25)fuelIt.wear=clamp(fuelIt.wear+inc*0.032,0,1)
 }
 if(!opts.fuelOnly&&inc>=0.35){
  const liftRaised=!t.v&&(t.lift||0)>0.02
  const axle=typeof opts.axle==='number'?opts.axle:0
  if(!(liftRaised&&axle===2)){
   const shRow=cr.shocks[axle],spRow=cr.springs[axle]
   if(shRow){
    for(const c of shRow){c.stress=clamp(c.stress+inc*0.35,0,1);c.wear=clamp(c.wear+inc*0.018,0,1)}
   }
   if(spRow){
    for(const c of spRow){c.stress=clamp(c.stress+inc*0.28,0,1);c.wear=clamp(c.wear+inc*0.014,0,1)}
   }
  }
 }
}

export function recordLiftAxleCycle(t){
 if(!t||t.v)return
 const cr=ensureComponentRisk(t)
 cr.history.liftCycles=clamp(cr.history.liftCycles+1,0,12)
 const it=cr.items.liftAxleAirLeak
 if(it&&cr.history.liftCycles>3){
  const duty=clamp((cr.history.liftCycles-3)/5,0,1)
  it.stress=clamp(it.stress+duty*0.22,0,1)
  it.wear=clamp(it.wear+duty*0.010,0,1)
 }
}

// Frame-rate-independent exact exponential filter for temporary operating stress
function smoothStress(current,target,dt,tauUp,tauDown){
 const tgt=clamp(finite(target,0),0,1)
 const cur=clamp(finite(current,0),0,1)
 if(!(dt>0))return cur
 const tau=tgt>=cur?max(0.5,tauUp):max(0.5,tauDown)
 const alpha=1-exp(-dt/tau)
 return clamp(cur+(tgt-cur)*alpha,0,1)
}

// Read existing physical wear (0..1) without modifying or double-counting existing physics wear
export function readExistingPhysicalWear(t,id){
 switch(id){
  case 'engineDeterioration':
  case 'engineBreakdown':
   return clamp(finite(t?.engineWear,0),0,1)
  case 'clutchSlip':
   return clamp(finite(t?.clutchWear,0),0,1)
  case 'gearboxFailure':
   return clamp(finite(t?.gearboxWear,0),0,1)
  case 'brakeDeterioration':
   return clamp((100-finite(t?.brakeWear,100))/100,0,1)
  case 'batteryDeterioration':
   return clamp((100-finite(t?.batHealth,100))/80,0,1)
  case 'alternatorFailure':
   return clamp(1-finite(t?.altHealth,1),0,1)
  case 'tyrePuncture':
   return clamp((100-finite(t?.tyreWear,100))/100,0,1)
  default:
   return 0
 }
}

// Effective permanent wear uses max(existingPhysicalWear, componentWear) — never summed/double-counted.
export function getEffectivePermanentWear(t,id){
 const cr=ensureComponentRisk(t)
 const it=cr.items[id]
 const compWear=clamp(finite(it?.wear,0),0,1)
 const existing=readExistingPhysicalWear(t,id)
 return max(existing,compWear)
}

function calcRiskMultiplier(cfg,stress,wear,extra=0){
 const raw=1+cfg.wStress*clamp(stress,0,1)+cfg.wWear*clamp(wear,0,1)+max(0,finite(extra,0))
 return clamp(raw,cfg.minMult,cfg.maxMult)
}

// Rated axle capacities (kg) so ordinary full-load driving stays near baseline 1.0x
function ratedAxleLoadKg(v,axle){
 if(v)return axle<2?7600:10000
 if(axle<2)return 7800
 if(axle===2)return 8600
 return 9000
}

function evaluateFactors(t,spec,cr,ctx){
 const running=t.ignition==='running'&&(t.fuel??0)>0
 const starting=t.ignition==='starting'||t.starterState==='cranking'
 const speed=abs(ctx.speed??t.speed??0)
 const moving=speed>0.2
 const rpm=t.rpm||0
 const engLoad=clamp(t.engineLoad??t.pedal??0,0,1)
 const temp=finite(t.temp,32)
 const oilTemp=finite(t.oilTemp,32)
 const coolCap=t.coolantCap||spec.coolantCap
 const oilCap=t.oilCap||spec.oilCap
 const oilFrac=clamp((t.oil??oilCap)/max(1,oilCap),0,1)
 const oilQual=clamp(finite(t.oilQuality,100),0,100)
 const primed=(t.engineRunTime||0)>=0.6
 const lowOilPress=running&&(!!t.oilLow||(primed&&(t.oilBar??spec.oilLowBar)<spec.oilLowBar))
 const pressDeficit=lowOilPress?clamp((spec.oilLowBar-(t.oilBar??0))/max(0.1,spec.oilLowBar),0.2,1):0
 const levelDeficit=running?clamp((spec.oilLowFrac-oilFrac)/max(0.1,spec.oilLowFrac),0,1):0
 const qualDeficit=running?clamp((40-oilQual)/40,0,1):0
 const lubeDeficit=clamp(max(pressDeficit,levelDeficit,qualDeficit*0.65)+0.20*min(pressDeficit,max(levelDeficit,qualDeficit)),0,1)
 const overheatFrac=clamp((temp-98)/max(1,spec.maxCoolantTemp-98),0,1)
 const critOverheat=clamp((temp-spec.overheatTemp)/max(1,spec.maxCoolantTemp-spec.overheatTemp),0,1)
 const overRevFrac=running?clamp((rpm-spec.redlineRpm*0.94)/(spec.overRevRpm-spec.redlineRpm*0.94),0,1):0
 const lugFrac=running?clamp((t.lugging||0)-0.25,0,0.75)/0.75:0
 const extremeLoad=running&&engLoad>0.88&&lugFrac>0?clamp((engLoad-0.88)/0.12,0,1)*lugFrac:0
 const h=cr.history

 // 1. engineDeterioration
 const engFactors=[]
 if(overheatFrac>0.12)engFactors.push('Sustained overheating')
 if(lubeDeficit>0.10)engFactors.push(lowOilPress?'Low oil pressure':'Insufficient lubrication')
 if(overRevFrac>0.15)engFactors.push('Excessive RPM')
 if(extremeLoad>0.15)engFactors.push('Prolonged extreme load')
 const engTarget=running?clamp(overheatFrac*0.90+lubeDeficit*0.95+overRevFrac*0.65+extremeLoad*0.50,0,1):0

 // 2. engineBreakdown
 const brkEngFactors=[]
 if(critOverheat>0.15)brkEngFactors.push('Critical overheating')
 if(lubeDeficit>0.20)brkEngFactors.push('Oil starvation / low pressure')
 if(overRevFrac>0.35)brkEngFactors.push('Severe over-revving')
 const activeEngDet=t.failures?.engineDeterioration?.active?clamp(finite(t.failures.engineDeterioration.severity,0),0,1):0
 if(activeEngDet>0.4)brkEngFactors.push('Advanced engine deterioration')
 const engBrkTarget=running?clamp(critOverheat*0.95+lubeDeficit*1.0+max(0,overRevFrac-0.25)*0.85+activeEngDet*0.35,0,1):0

 // 3. turboFailure
 const boostFrac=running?clamp((t.boost||0)/max(0.5,spec.turboMaxBoost),0,1.2):0
 const highBoost=running&&boostFrac>0.78&&engLoad>0.72?clamp((boostFrac-0.78)/0.22,0,1)*clamp((engLoad-0.72)/0.28,0,1):0
 const turboThermal=running?max(clamp((temp-100)/20,0,1),clamp((oilTemp-spec.oilHighTemp)/20,0,1)):0
 const turboFactors=[]
 if(highBoost>0.15)turboFactors.push('Sustained high boost')
 if(turboThermal>0.15)turboFactors.push('Excessive thermal stress')
 if(lubeDeficit>0.10)turboFactors.push('Insufficient lubrication')
 const turboLube=lubeDeficit*(1.05+0.35*clamp(boostFrac,0,1))
 const turboTarget=running?clamp(highBoost*0.75+turboThermal*0.75+turboLube,0,1):0

 // 4. clutchSlip
 const cSlip=running?clamp((t.clutchSlip||0)-0.12,0,0.88)/0.88:0
 const cTemp=finite(t.clutchTemp,32)
 const cTempFrac=clamp((cTemp-130)/max(40,spec.clutchThermalCap-130),0,1)
 const ridingPedal=running&&(t.gear||0)>0&&(t.clutchPedal||0)>0.10&&(t.clutchPedal||0)<0.75&&(t.pedal||0)>0.25?clamp((t.pedal||0)*0.85,0,1):0
 const massRatio=(t.mass||14200)/(t.v?23800:30200)
 const heavyStart=running&&speed<3.5&&massRatio>0.75&&cSlip>0.10?clamp(cSlip*massRatio,0,1):0
 const clutchFactors=[]
 if(cSlip>0.15)clutchFactors.push('Excessive slipping')
 if(cTempFrac>0.15)clutchFactors.push('High clutch temperature')
 if(ridingPedal>0.15)clutchFactors.push('Riding clutch pedal')
 if(heavyStart>0.15)clutchFactors.push('Heavy-load start stress')
 const clutchTarget=clamp(cSlip*0.85+cTempFrac*0.90+ridingPedal*0.55+heavyStart*0.45,0,1)

 // 5. gearboxFailure (do NOT penalize normal shifts or normal engine braking!)
 const gbAbuse=clamp(h.gearAbuseImpulse,0,1)
 const gbTorque=running&&(t.gear||0)>0&&lugFrac>0.35&&engLoad>0.85?clamp(lugFrac*engLoad,0,1):0
 const gbGrind=(t.grind||0)>0.05?clamp(t.grind/0.4,0,1):0
 const gbFactors=[]
 if(gbAbuse>0.10||gbGrind>0.10)gbFactors.push('Inappropriate / forceful shifts')
 if(gbTorque>0.15)gbFactors.push('Excessive drivetrain torque')
 if((t.gearboxWear||0)>0.20)gbFactors.push('Accumulated transmission wear')
 const gbTarget=clamp(max(gbAbuse,gbGrind)*0.95+gbTorque*0.55,0,1)

 // 6. batteryDeterioration
 const soc=clamp(finite(t.batCharge,100),0,100)
 const lowSocFrac=soc<40?clamp((40-soc)/35,0,1):0
 const heavyCrank=(t.starterAmps||0)>100?clamp((t.starterAmps||0)/max(100,spec.starterAmps),0,1)*0.55:0
 const deepCycFrac=clamp((h.deepDischargeCycles||0)/6,0,0.65)
 const batFactors=[]
 if(lowSocFrac>0.12)batFactors.push('Prolonged low state of charge')
 if(h.deepDischargeCycles>0)batFactors.push('Deep discharge cycles')
 if(heavyCrank>0.15)batFactors.push('Heavy starter load')
 const batTarget=clamp(lowSocFrac*0.85+heavyCrank*0.50+deepCycFrac*0.45,0,1)

 // 7. alternatorFailure (normal charging at/below rated capacity must NOT cause rapid failure)
 const avail=max(0,finite(t.altMaxAvail,0))
 const altOut=max(0,finite(t.altAmps,0))
 const ratedMax=spec.altMaxAmps
 const loadA=max(0,finite(t.loadAmps,0))
 const overloadFrac=running&&avail>0&&loadA>avail?clamp((loadA-avail)/max(10,ratedMax*0.4),0,1):0
 const nearMaxFrac=running&&avail>0&&altOut/avail>0.88&&altOut>ratedMax*0.80?clamp((altOut/avail-0.88)/0.12,0,1)*0.55:0
 const altThermal=running?clamp((temp-102)/20,0,1)*0.65:0
 const altFactors=[]
 if(overloadFrac>0.10)altFactors.push('Electrical overload')
 if(nearMaxFrac>0.15)altFactors.push('Sustained peak capacity')
 if(altThermal>0.15)altFactors.push('High under-hood temperature')
 const altTarget=running?clamp(overloadFrac*0.90+nearMaxFrac*0.65+altThermal,0,1):0

 // 8. starterFailure
 const stTemp=finite(t.starterTemp,32)
 const stTempFrac=clamp((stTemp-55)/max(25,spec.starterOverheatTemp-55),0,1)
 const extCrank=starting?clamp(((t.starterCrankTime||0)-1.2)/2.5,0,1):0
 const repStart=clamp((h.starterAttempts-2)/4,0,1)
 const stFactors=[]
 if(stTempFrac>0.12)stFactors.push('Elevated starter temperature')
 if(repStart>0.12)stFactors.push('Repeated starting attempts')
 if(extCrank>0.12)stFactors.push('Extended cranking')
 const stTarget=clamp(stTempFrac*0.90+repStart*0.75+extCrank*0.75,0,1)

 // 9. coolantLeak
 const coolFactors=[]
 if(overheatFrac>0.12)coolFactors.push('Sustained thermal pressure')
 if((t.coolant??coolCap)/max(1,coolCap)<spec.coolantLowFrac)coolFactors.push('Low coolant thermal cycling')
 const coolTarget=clamp(overheatFrac*0.95+(critOverheat>0?critOverheat*0.35:0),0,1)

 // 10. radiatorFanFailure
 const fanDuty=running?clamp(finite(t.coolingFan,0),0,1):0
 const fanDemand=running&&fanDuty>0.70?clamp((fanDuty-0.70)/0.30,0,1):0
 const fanFactors=[]
 if(fanDemand>0.15)fanFactors.push('Prolonged high fan duty')
 if(overheatFrac>0.15)fanFactors.push('High radiator heat load')
 const fanTarget=running?clamp(fanDemand*0.80+overheatFrac*0.45,0,1):0

 // 11. fuelLeak (impacts & rough-road underbody stress only; strictly independent of engine oil!)
 const rideAct=t.ride?clamp(finite(t.ride.activity,0),0,2):0
 const roughUnderbody=moving&&rideAct>0.35?clamp((rideAct-0.35)/0.85,0,1)*0.70:0
 const impactStr=clamp(h.impactImpulse,0,1)
 const fuelFactors=[]
 if(impactStr>0.10)fuelFactors.push('Physical impact shock')
 if(roughUnderbody>0.15)fuelFactors.push('Severe rough-road jolts')
 const fuelTarget=clamp(impactStr*0.95+roughUnderbody,0,1)

 // 12. brakeDeterioration
 const brkTemp=finite(t.brakeTemp,32)
 const brkTempFrac=clamp((brkTemp-180)/max(60,spec.brakeMaxTemp-180),0,1)
 const brkPowerKw=(t.serviceBrakeForce||0)*speed/1000
 const heavyBrk=moving&&(t.brake||0)>0.65&&speed>8?clamp((brkPowerKw-350)/650,0,1):0
 const brkFactors=[]
 if(brkTempFrac>0.12)brkFactors.push('Excessive braking temperature')
 if(heavyBrk>0.15)brkFactors.push('High-energy heavy braking')
 if((t.brakeWear??100)<40)brkFactors.push('Worn brake linings')
 const brkTarget=clamp(brkTempFrac*0.95+heavyBrk*0.65,0,1)

 // 13. airCompressorFailure
 const lowAirDemand=running&&(t.air??8.2)<6.5?clamp((6.5-(t.air??8.2))/4.0,0,1):0
 const highDuty=clamp((h.compDutyEma-0.55)/0.45,0,1)
 const compFactors=[]
 if(highDuty>0.15)compFactors.push('Sustained high duty cycle')
 if(lowAirDemand>0.15)compFactors.push('Excessive recharge demand')
 const compTarget=running?clamp(highDuty*0.85+lowAirDemand*0.65,0,1):0

 // 14. primaryBrakeLeak (independent front/primary circuit)
 const pLow=clamp((5.5-(t.airPrimary??8.2))/4.0,0,1)*0.40
 const pThermal=clamp((brkTemp-210)/260,0,1)*0.60
 const pCyc=clamp(h.primaryCycleImpulse,0,1)
 const pFactors=[]
 if(pCyc>0.15)pFactors.push('Heavy primary brake cycling')
 if(pThermal>0.15)pFactors.push('Front brake thermal stress')
 if(pLow>0.15)pFactors.push('Primary circuit pressure drop')
 const pTarget=clamp(pCyc*0.75+pThermal+pLow,0,1)

 // 15. secondaryBrakeLeak (independent rear/secondary circuit)
 const sLow=clamp((5.5-(t.airSecondary??8.2))/4.0,0,1)*0.40
 const sThermal=clamp((brkTemp-210)/260,0,1)*0.55
 const sCyc=clamp(h.secondaryCycleImpulse,0,1)
 const sFactors=[]
 if(sCyc>0.15)sFactors.push('Heavy secondary / park cycling')
 if(sThermal>0.15)sFactors.push('Rear brake thermal stress')
 if(sLow>0.15)sFactors.push('Secondary circuit pressure drop')
 const sTarget=clamp(sCyc*0.75+sThermal+sLow,0,1)

 // 19. liftAxleAirLeak (Eicher-only)
 const liftFactors=[]
 let liftTarget=0
 if(!t.v){
  const liftMoving=abs((t.lift||0)-(t.liftGoal||0))>0.01?0.45:0
  const cycleDuty=clamp((h.liftCycles-2)/5,0,1)
  const bellowsLoad=(t.lift||0)<=0.02&&(t.payload||0)>20000?clamp(((t.payload||0)-20000)/8000,0,1)*0.14:0
  const roughBellows=(t.lift||0)<=0.02&&moving&&rideAct>0.30?clamp((rideAct-0.30)/0.8,0,1)*0.45:0
  if(cycleDuty>0.15||liftMoving>0)liftFactors.push('High lift-axle cycling duty')
  if(bellowsLoad>0.12)liftFactors.push('Heavy lift-bellows load')
  if(roughBellows>0.15)liftFactors.push('Rough-road bellows flexing')
  liftTarget=clamp(cycleDuty*0.70+liftMoving*0.50+bellowsLoad+roughBellows,0,1)
 }

 return {
  running,moving,speed,rideAct,
  targets:{
   engineDeterioration:{target:engTarget,factors:engFactors},
   engineBreakdown:{target:engBrkTarget,factors:brkEngFactors,extraRisk:activeEngDet*0.60},
   turboFailure:{target:turboTarget,factors:turboFactors},
   clutchSlip:{target:clutchTarget,factors:clutchFactors},
   gearboxFailure:{target:gbTarget,factors:gbFactors},
   batteryDeterioration:{target:batTarget,factors:batFactors},
   alternatorFailure:{target:altTarget,factors:altFactors},
   starterFailure:{target:stTarget,factors:stFactors},
   coolantLeak:{target:coolTarget,factors:coolFactors},
   radiatorFanFailure:{target:fanTarget,factors:fanFactors},
   fuelLeak:{target:fuelTarget,factors:fuelFactors},
   brakeDeterioration:{target:brkTarget,factors:brkFactors},
   airCompressorFailure:{target:compTarget,factors:compFactors},
   primaryBrakeLeak:{target:pTarget,factors:pFactors},
   secondaryBrakeLeak:{target:sTarget,factors:sFactors},
   liftAxleAirLeak:{target:liftTarget,factors:liftFactors}
  }
 }
}

// Update individual tyres (including inner/outer duals) & individual suspension corners (respecting raised Eicher lift axle)
function updateTyresAndSuspensionRisk(t,cr,dt,speed,rideAct,wearScale){
 const isVolvo=!!t.v
 const axleCount=isVolvo?4:5
 const moving=speed>0.2
 const liftRaised=!isVolvo&&(t.lift||0)>0.02
 const ls=computeLiftAxleState(t)
 const axleLoads=ls.axleLoads
 const latShift=clamp((t.ay||0)*0.025,-0.25,0.25)
 const leftShare=0.5-latShift
 const rightShare=0.5+latShift

 // Individual tyres (dual row = [LO=0, LI=1, RI=2, RO=3])
 let maxTyreStress=0,maxTyreWear=0,maxTyreRisk=1
 const tyreFactors=new Set()
 const globalTyreWear=clamp((100-finite(t.tyreWear,100))/100,0,1)
 const tCfg=COMPONENT_RISK_CONFIG.tyrePuncture

 for(let ax=0;ax<axleCount;ax++){
  const row=t.tyres?.[ax]
  const riskRow=cr.tyres[ax]
  if(!Array.isArray(row)||!Array.isArray(riskRow))continue
  const axleLoad=axleLoads[ax]||0
  const ratedAxle=ratedAxleLoadKg(isVolvo,ax)
  const wheelsOnAxle=row.length
  const ratedWheel=ratedAxle/wheelsOnAxle
  const airborne=liftRaised&&ax===2

  for(let wh=0;wh<wheelsOnAxle;wh++){
   const ty=row[wh]
   const c=riskRow[wh]
   if(!ty||!c)continue
   if(airborne){
    // Airborne raised Eicher lift axle is strictly isolated from road contact & ground impacts
    c.stress=smoothStress(c.stress,0,dt,tCfg.tauUp,tCfg.tauDown)
    c.risk=1.0
    continue
   }
   const isLeft=wh<wheelsOnAxle/2
   const sideLoad=axleLoad*(isLeft?leftShare:rightShare)
   let wheelLoad=wheelsOnAxle===2?sideLoad:sideLoad*0.5
   if(wheelsOnAxle===4){
    // Realistic dual-tyre load sharing: when one dual tyre loses pressure, its paired mate absorbs more load
    const mateIdx=wh===0?1:wh===1?0:wh===2?3:2
    const mate=row[mateIdx]
    const pSelf=clamp(finite(ty.bar,ty.cold)/max(1,ty.cold),0.05,1.25)
    const pMate=clamp(finite(mate?.bar,ty.cold)/max(1,mate?.cold||ty.cold),0.05,1.25)
    wheelLoad=sideLoad*(pSelf/(pSelf+pMate))
   }
   const cold=max(1,finite(ty.cold,8.0))
   const bar=max(0,finite(ty.bar,cold))
   const underFrac=bar<cold*0.85?clamp((cold*0.85-bar)/(cold*0.60),0,1):0
   const overloadFrac=wheelLoad>ratedWheel*1.05?clamp((wheelLoad-ratedWheel*1.05)/(ratedWheel*0.45),0,1):0
   const tempFrac=clamp((finite(ty.temp,32)-75)/45,0,1)

   let bumpFrac=0
   if(moving&&t.ride?.w){
    const wIdx=2*ax+(isLeft?0:1)
    const rw=t.ride.w[wIdx]
    if(rw){
     const isInner=wheelsOnAxle===4&&(wh===1||wh===2)
     const rSurf=isInner?abs(finite(rw.roadRawInner,0)):abs(finite(rw.roadRawOuter,0))
     const bHit=abs(finite(rw.bumpForce,0))/65
     const travelHit=max(0,abs(finite(rw.gap,0))-0.045)/0.08
     bumpFrac=clamp(max(bHit,travelHit,rSurf*1.8)*min(1,speed/6),0,1)
    }
   }else if(moving&&rideAct>0.30){
    bumpFrac=clamp((rideAct-0.30)/0.80,0,1)*0.65
   }

   const target=moving?clamp(underFrac*0.95+overloadFrac*0.85+bumpFrac*0.80+tempFrac*0.45,0,1):0
   c.stress=smoothStress(c.stress,target,dt,tCfg.tauUp,tCfg.tauDown)
   if(moving&&target>tCfg.wearThresh&&c.stress>tCfg.wearThresh){
    const excess=(c.stress-tCfg.wearThresh)/(1-tCfg.wearThresh)
    c.wear=clamp(c.wear+tCfg.wearRate*excess*wearScale*dt,0,1)
   }
   const effWear=max(globalTyreWear,c.wear)
   c.risk=calcRiskMultiplier(tCfg,c.stress,effWear)

   if(!ty.punctured){
    if(c.stress>maxTyreStress)maxTyreStress=c.stress
    if(effWear>maxTyreWear)maxTyreWear=effWear
    if(c.risk>maxTyreRisk)maxTyreRisk=c.risk
    if(underFrac>0.12)tyreFactors.add('Underinflated tyre')
    if(overloadFrac>0.12)tyreFactors.add('Excessive wheel load')
    if(bumpFrac>0.15)tyreFactors.add('Pothole / rough-road impacts')
    if(tempFrac>0.20)tyreFactors.add('Elevated tyre heat')
   }
  }
 }
 cr.items.tyrePuncture.stress=maxTyreStress
 cr.items.tyrePuncture.wear=maxTyreWear
 cr.items.tyrePuncture.risk=clamp(maxTyreRisk,tCfg.minMult,tCfg.maxMult)
 cr.items.tyrePuncture.factors=[...tyreFactors]

 // Individual suspension corners (shocks & springs per axle & side)
 const shCfg=COMPONENT_RISK_CONFIG.shockAbsorberFailure
 const spCfg=COMPONENT_RISK_CONFIG.springFailure
 let maxShStress=0,maxShWear=0,maxShRisk=1
 let maxSpStress=0,maxSpWear=0,maxSpRisk=1
 const shFactors=new Set(),spFactors=new Set()

 for(let ax=0;ax<axleCount;ax++){
  const airborne=liftRaised&&ax===2
  const axleLoad=axleLoads[ax]||0
  const ratedAxle=ratedAxleLoadKg(isVolvo,ax)
  const axOverload=axleLoad>ratedAxle*1.04?clamp((axleLoad-ratedAxle*1.04)/(ratedAxle*0.42),0,1):0

  for(let si=0;si<2;si++){
   const sh=cr.shocks[ax][si],sp=cr.springs[ax][si]
   if(airborne){
    sh.stress=smoothStress(sh.stress,0,dt,shCfg.tauUp,shCfg.tauDown)
    sh.risk=1.0
    sp.stress=smoothStress(sp.stress,0,dt,spCfg.tauUp,spCfg.tauDown)
    sp.risk=1.0
    continue
   }
   let velFrac=0,bumpFrac=0,travFrac=0
   if(t.ride?.w){
    const rw=t.ride.w[2*ax+si]
    if(rw){
     velFrac=clamp((abs(finite(rw.rel,0))-0.35)/1.4,0,1)
     bumpFrac=clamp(abs(finite(rw.bumpForce,0))/55,0,1)
     travFrac=clamp((abs(finite(rw.gap,0))-0.048)/0.07,0,1)
    }
   }else if(moving&&rideAct>0.30){
    velFrac=clamp((rideAct-0.30)/0.85,0,1)*0.75
    travFrac=velFrac*0.6
   }

   const shTarget=moving?clamp(velFrac*0.85+bumpFrac*0.95+travFrac*0.75+axOverload*0.45,0,1):0
   sh.stress=smoothStress(sh.stress,shTarget,dt,shCfg.tauUp,shCfg.tauDown)
   if(moving&&shTarget>shCfg.wearThresh&&sh.stress>shCfg.wearThresh){
    const ex=(sh.stress-shCfg.wearThresh)/(1-shCfg.wearThresh)
    sh.wear=clamp(sh.wear+shCfg.wearRate*ex*wearScale*dt,0,1)
   }
   sh.risk=calcRiskMultiplier(shCfg,sh.stress,sh.wear)

   const spTarget=moving?clamp(axOverload*0.90+bumpFrac*0.85+travFrac*0.70,0,1):(axOverload>0.25?axOverload*0.50:0)
   sp.stress=smoothStress(sp.stress,spTarget,dt,spCfg.tauUp,spCfg.tauDown)
   if((moving||axOverload>0.25)&&spTarget>spCfg.wearThresh&&sp.stress>spCfg.wearThresh){
    const ex=(sp.stress-spCfg.wearThresh)/(1-spCfg.wearThresh)
    sp.wear=clamp(sp.wear+spCfg.wearRate*ex*wearScale*dt,0,1)
   }
   sp.risk=calcRiskMultiplier(spCfg,sp.stress,sp.wear)

   if(sh.stress>maxShStress)maxShStress=sh.stress
   if(sh.wear>maxShWear)maxShWear=sh.wear
   if(sh.risk>maxShRisk)maxShRisk=sh.risk
   if(sp.stress>maxSpStress)maxSpStress=sp.stress
   if(sp.wear>maxSpWear)maxSpWear=sp.wear
   if(sp.risk>maxSpRisk)maxSpRisk=sp.risk

   if(velFrac>0.15)shFactors.add('High-energy suspension motion')
   if(bumpFrac>0.15){shFactors.add('Severe pothole impacts');spFactors.add('Severe suspension impacts')}
   if(travFrac>0.15)shFactors.add('Excessive suspension travel')
   if(axOverload>0.12){shFactors.add('Axle overloading');spFactors.add('Sustained excessive axle load')}
  }
 }
 cr.items.shockAbsorberFailure.stress=maxShStress
 cr.items.shockAbsorberFailure.wear=maxShWear
 cr.items.shockAbsorberFailure.risk=clamp(maxShRisk,shCfg.minMult,shCfg.maxMult)
 cr.items.shockAbsorberFailure.factors=[...shFactors]

 cr.items.springFailure.stress=maxSpStress
 cr.items.springFailure.wear=maxSpWear
 cr.items.springFailure.risk=clamp(maxSpRisk,spCfg.minMult,spCfg.maxMult)
 cr.items.springFailure.factors=[...spFactors]
}

// Main real-time stress & permanent deterioration update (NEVER accelerated by exposure failureAccelScale!)
export function updateComponentStressAndDeterioration(t,dt,ctx={}){
 if(!t||!(dt>0)||ctx.paused||t.paused)return
 const cr=ensureComponentRisk(t)
 const spec=getSpec(!!t.v)
 const h=cr.history
 const wearScale=ctx.deteriorationScale>0?ctx.deteriorationScale:1

 // 1. Decay impulsive history counters smoothly (frame-rate independent)
 h.starterAttempts=h.starterAttempts*exp(-dt/75)
 if(h.starterAttempts<0.005)h.starterAttempts=0
 h.gearAbuseImpulse=h.gearAbuseImpulse*exp(-dt/18)
 if(h.gearAbuseImpulse<0.002)h.gearAbuseImpulse=0
 h.impactImpulse=h.impactImpulse*exp(-dt/22)
 if(h.impactImpulse<0.002)h.impactImpulse=0
 h.liftCycles=h.liftCycles*exp(-dt/90)
 if(h.liftCycles<0.005)h.liftCycles=0
 h.primaryCycleImpulse=h.primaryCycleImpulse*exp(-dt/20)
 if(h.primaryCycleImpulse<0.002)h.primaryCycleImpulse=0
 h.secondaryCycleImpulse=h.secondaryCycleImpulse*exp(-dt/20)
 if(h.secondaryCycleImpulse<0.002)h.secondaryCycleImpulse=0

 // Track compressor charging duty EMA (running only)
 const running=t.ignition==='running'&&(t.fuel??0)>0
 const compActive=running&&t.compCharging!==false?1:0
 h.compDutyEma=clamp(h.compDutyEma+(compActive-h.compDutyEma)*(1-exp(-dt/28)),0,1)

 // Track independent primary & secondary brake chamber/park application cycles
 const chamber=clamp(finite(t.brakeChamber,t.brake??0),0,1)
 const dChamber=chamber-h.prevBrakeChamber
 h.prevBrakeChamber=chamber
 if(dChamber>0.04){
  h.primaryCycleImpulse=clamp(h.primaryCycleImpulse+dChamber*0.32,0,1.5)
  h.secondaryCycleImpulse=clamp(h.secondaryCycleImpulse+dChamber*0.26,0,1.5)
 }
 const parkRel=t.parkAirReleased!==false
 if(parkRel&&!h.prevParkReleased){
  h.secondaryCycleImpulse=clamp(h.secondaryCycleImpulse+0.20,0,1.5)
 }
 h.prevParkReleased=parkRel

 // Track battery deep-discharge cycle crossings (30% & 15% SoC)
 const soc=clamp(finite(t.batCharge,100),0,100)
 if(soc<30&&!h.wasBelowSoc30){
  h.wasBelowSoc30=true
  h.deepDischargeCycles=clamp(h.deepDischargeCycles+1,0,50)
  cr.items.batteryDeterioration.wear=clamp(cr.items.batteryDeterioration.wear+0.025*wearScale,0,1)
 }else if(soc>=38){
  h.wasBelowSoc30=false
 }
 if(soc<15&&!h.wasBelowSoc15){
  h.wasBelowSoc15=true
  h.deepDischargeCycles=clamp(h.deepDischargeCycles+1.5,0,50)
  cr.items.batteryDeterioration.wear=clamp(cr.items.batteryDeterioration.wear+0.045*wearScale,0,1)
 }else if(soc>=24){
  h.wasBelowSoc15=false
 }

 // 2. Evaluate scalar components
 const ev=evaluateFactors(t,spec,cr,ctx)
 for(const [id,info] of Object.entries(ev.targets)){
  if(id==='liftAxleAirLeak'&&t.v)continue
  const cfg=COMPONENT_RISK_CONFIG[id]
  const it=cr.items[id]
  if(!cfg||!it)continue
  it.stress=smoothStress(it.stress,info.target,dt,cfg.tauUp,cfg.tauDown)
  if(info.target>cfg.wearThresh&&it.stress>cfg.wearThresh){
   const excess=(it.stress-cfg.wearThresh)/(1-cfg.wearThresh)
   it.wear=clamp(it.wear+cfg.wearRate*excess*wearScale*dt,0,1)
  }
  const effWear=getEffectivePermanentWear(t,id)
  it.risk=calcRiskMultiplier(cfg,it.stress,effWear,info.extraRisk||0)
  it.factors=info.factors
 }

 // 3. Evaluate per-tyre & per-corner suspension components
 updateTyresAndSuspensionRisk(t,cr,dt,ev.speed,ev.rideAct,wearScale)
}

export function getComponentRiskEvaluation(t,id){
 if(!t)return {riskMultiplier:1,conditionPct:100,tempStressPct:0,permanentWearPct:0,stress:0,permanentWear:0,factors:['Baseline (1.0x)']}
 const cr=ensureComponentRisk(t)
 const cfg=COMPONENT_RISK_CONFIG[id]
 const it=cr.items[id]
 if(!cfg||!it)return {riskMultiplier:1,conditionPct:100,tempStressPct:0,permanentWearPct:0,stress:0,permanentWear:0,factors:['Baseline (1.0x)']}

 const effWear=getEffectivePermanentWear(t,id)
 const activeEngDet=id==='engineBreakdown'&&t.failures?.engineDeterioration?.active
  ?clamp(finite(t.failures.engineDeterioration.severity,0),0,1):0
 let risk=calcRiskMultiplier(cfg,it.stress,effWear,activeEngDet*0.60)
 if(id==='tyrePuncture'||id==='shockAbsorberFailure'||id==='springFailure'){
  risk=clamp(max(risk,finite(it.risk,1)),cfg.minMult,cfg.maxMult)
 }
 const factors=Array.isArray(it.factors)&&it.factors.length?it.factors.slice(0,3):[]
 if(!factors.length&&effWear>0.12)factors.push('Accumulated permanent wear')
 const conditionPct=round(clamp((1-effWear)*100,0,100))
 return {
  riskMultiplier:+risk.toFixed(3),
  conditionPct,
  tempStressPct:round(clamp(it.stress*100,0,100)),
  permanentWearPct:round(clamp(effWear*100,0,100)),
  stress:clamp(it.stress,0,1),
  permanentWear:effWear,
  factors:factors.length?factors:['Baseline (1.0x)']
 }
}

export function getTyreRiskState(t,axle,wheel){
 const cr=ensureComponentRisk(t)
 const c=cr.tyres?.[axle]?.[wheel]
 if(!c)return {stress:0,wear:0,conditionPct:100,riskMultiplier:1}
 const effWear=max(clamp((100-finite(t?.tyreWear,100))/100,0,1),c.wear)
 return {
  stress:c.stress,
  wear:effWear,
  conditionPct:round(clamp((1-effWear)*100,0,100)),
  riskMultiplier:clamp(finite(c.risk,1),1,COMPONENT_RISK_CONFIG.tyrePuncture.maxMult)
 }
}

export function getSuspensionCornerRiskState(t,id,axle,side){
 const cr=ensureComponentRisk(t)
 const arr=id==='shockAbsorberFailure'?cr.shocks:cr.springs
 const si=side>0?1:0
 const c=arr?.[axle]?.[si]
 const maxM=(COMPONENT_RISK_CONFIG[id]?.maxMult)||5.0
 if(!c)return {stress:0,wear:0,conditionPct:100,riskMultiplier:1}
 return {
  stress:c.stress,
  wear:c.wear,
  conditionPct:round(clamp((1-c.wear)*100,0,100)),
  riskMultiplier:clamp(finite(c.risk,1),1,maxM)
 }
}

export function getTargetRiskWeight(t,id,target){
 if(!t||!target)return 1
 if(id==='tyrePuncture'){
  const r=getTyreRiskState(t,target.axle,target.wheel).riskMultiplier
  return max(0.25,r*r*r)
 }
 if(id==='shockAbsorberFailure'||id==='springFailure'){
  const r=getSuspensionCornerRiskState(t,id,target.axle,target.side).riskMultiplier
  return max(0.25,r*r*r)
 }
 return 1
}

// Reset risk/stress/wear for ONE repaired component (or ONE targeted tyre/corner) without touching unrelated components
export function resetComponentRisk(t,id,target=null){
 if(!t)return
 const cr=ensureComponentRisk(t)
 const h=cr.history
 if(id==='tyrePuncture'){
  if(target&&typeof target.axle==='number'&&typeof target.wheel==='number'){
   const c=cr.tyres?.[target.axle]?.[target.wheel]
   if(c){c.stress=0;c.wear=0;c.risk=1}
  }else{
   for(const row of cr.tyres)for(const c of row){c.stress=0;c.wear=0;c.risk=1}
  }
  let mS=0,mW=0,mR=1
  for(const row of cr.tyres)for(const c of row){
   if(c.stress>mS)mS=c.stress;if(c.wear>mW)mW=c.wear;if(c.risk>mR)mR=c.risk
  }
  cr.items.tyrePuncture={stress:mS,wear:mW,risk:mR,factors:[]}
  return
 }
 if(id==='shockAbsorberFailure'||id==='springFailure'){
  const arr=id==='shockAbsorberFailure'?cr.shocks:cr.springs
  if(target&&typeof target.axle==='number'){
   const axles=target.axle===-1?arr.map((_,i)=>i):[target.axle]
   const sides=target.side===0?[0,1]:[target.side>0?1:0]
   for(const a of axles)for(const si of sides){
    const c=arr?.[a]?.[si]
    if(c){c.stress=0;c.wear=0;c.risk=1}
   }
  }else{
   for(const row of arr)for(const c of row){c.stress=0;c.wear=0;c.risk=1}
  }
  let mS=0,mW=0,mR=1
  for(const row of arr)for(const c of row){
   if(c.stress>mS)mS=c.stress;if(c.wear>mW)mW=c.wear;if(c.risk>mR)mR=c.risk
  }
  cr.items[id]={stress:mS,wear:mW,risk:mR,factors:[]}
  return
 }
 if(cr.items[id])cr.items[id]=makeItem()
 if(id==='starterFailure')h.starterAttempts=0
 else if(id==='gearboxFailure')h.gearAbuseImpulse=0
 else if(id==='fuelLeak')h.impactImpulse=0
 else if(id==='liftAxleAirLeak')h.liftCycles=0
 else if(id==='airCompressorFailure')h.compDutyEma=0
 else if(id==='batteryDeterioration'){h.deepDischargeCycles=0;h.wasBelowSoc30=false;h.wasBelowSoc15=false}
 else if(id==='primaryBrakeLeak')h.primaryCycleImpulse=0
 else if(id==='secondaryBrakeLeak')h.secondaryCycleImpulse=0
}

export function resetAllComponentRisk(t){
 if(!t)return
 t.componentRisk=createComponentRiskState(!!t.v)
}

export function extractComponentRiskState(t){
 const cr=ensureComponentRisk(t)
 const items={}
 for(const [id,it] of Object.entries(cr.items)){
  items[id]={
   stress:+clamp(finite(it.stress,0),0,1).toFixed(4),
   wear:+clamp(finite(it.wear,0),0,1).toFixed(4)
  }
 }
 const packGrid=grid=>grid.map(row=>row.map(c=>({
  stress:+clamp(finite(c.stress,0),0,1).toFixed(4),
  wear:+clamp(finite(c.wear,0),0,1).toFixed(4)
 })))
 const h=cr.history
 return {
  items,
  tyres:packGrid(cr.tyres),
  shocks:packGrid(cr.shocks),
  springs:packGrid(cr.springs),
  history:{
   starterAttempts:+clamp(finite(h.starterAttempts,0),0,12).toFixed(3),
   gearAbuseImpulse:+clamp(finite(h.gearAbuseImpulse,0),0,1.5).toFixed(4),
   impactImpulse:+clamp(finite(h.impactImpulse,0),0,1.5).toFixed(4),
   liftCycles:+clamp(finite(h.liftCycles,0),0,12).toFixed(3),
   compDutyEma:+clamp(finite(h.compDutyEma,0),0,1).toFixed(4),
   deepDischargeCycles:+clamp(finite(h.deepDischargeCycles,0),0,50).toFixed(3)
  }
 }
}

export function applyComponentRiskState(t,raw){
 const fresh=createComponentRiskState(!!t?.v)
 t.componentRisk=fresh
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false
 if(raw.items&&typeof raw.items==='object'&&!Array.isArray(raw.items)){
  for(const [id,dst] of Object.entries(fresh.items)){
   const src=raw.items[id]
   if(!src||typeof src!=='object')continue
   dst.stress=clamp(finite(src.stress,0),0,1)
   dst.wear=clamp(finite(src.wear,0),0,1)
   const cfg=COMPONENT_RISK_CONFIG[id]
   dst.risk=calcRiskMultiplier(cfg,dst.stress,getEffectivePermanentWear(t,id))
  }
 }
 const restoreGrid=(dstGrid,srcGrid,cfg)=>{
  if(!Array.isArray(srcGrid))return
  for(let i=0;i<min(dstGrid.length,srcGrid.length);i++){
   if(!Array.isArray(srcGrid[i]))continue
   for(let j=0;j<min(dstGrid[i].length,srcGrid[i].length);j++){
    const s=srcGrid[i][j]
    if(!s||typeof s!=='object')continue
    dstGrid[i][j].stress=clamp(finite(s.stress,0),0,1)
    dstGrid[i][j].wear=clamp(finite(s.wear,0),0,1)
    dstGrid[i][j].risk=calcRiskMultiplier(cfg,dstGrid[i][j].stress,dstGrid[i][j].wear)
   }
  }
 }
 restoreGrid(fresh.tyres,raw.tyres,COMPONENT_RISK_CONFIG.tyrePuncture)
 restoreGrid(fresh.shocks,raw.shocks,COMPONENT_RISK_CONFIG.shockAbsorberFailure)
 restoreGrid(fresh.springs,raw.springs,COMPONENT_RISK_CONFIG.springFailure)
 if(raw.history&&typeof raw.history==='object'&&!Array.isArray(raw.history)){
  const h=fresh.history,s=raw.history
  h.starterAttempts=clamp(finite(s.starterAttempts,0),0,12)
  h.gearAbuseImpulse=clamp(finite(s.gearAbuseImpulse,0),0,1.5)
  h.impactImpulse=clamp(finite(s.impactImpulse,0),0,1.5)
  h.liftCycles=clamp(finite(s.liftCycles,0),0,12)
  h.compDutyEma=clamp(finite(s.compDutyEma,0),0,1)
  h.deepDischargeCycles=clamp(finite(s.deepDischargeCycles,0),0,50)
 }
 return true
}
