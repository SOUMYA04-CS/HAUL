import {getSpec} from './specs.js'
import {isFailureActive,getFailureSeverity} from './failures.js'

const {min,max}=Math
const clamp=(x,lo,hi)=>min(hi,max(lo,x))
const AMBIENT=32
export const PHYSICAL_BAT_TIME_SCALE=1
export const GAMEPLAY_BAT_TIME_SCALE=84

// Lead-acid 12 V open-circuit voltage curve vs state of charge (0..100%).
function cellOpenVolt(soc){
 const s=clamp(soc,0,100)
 if(s>=50)return 12.05+((s-50)/50)*.65
 if(s>=20)return 11.55+((s-20)/30)*.50
 return 10.20+(s/20)*1.35
}

export function initElectrical(v,opts={}){
 const spec=getSpec(v)
 const ocv1=cellOpenVolt(100),ocv2=ocv1-.05
 const pack=ocv1+ocv2
 const batTimeScale=Number.isFinite(opts.batTimeScale)&&opts.batTimeScale>0
  ?opts.batTimeScale
  :(spec.batTimeScale??GAMEPLAY_BAT_TIME_SCALE)
 return {
  bat1:ocv1,
  bat2:ocv2,
  bat1Charge:100,
  bat2Charge:100,
  battery:pack,
  batOpenVolt:pack,
  batCharge:100,
  _lastBatCharge:100,
  batAh:spec.batCapacityAh,
  batHealth:100,
  batLow:false,
  batDead:false,
  batTimeScale,
  chargeAcceptance:0,
  altAmps:0,
  altMaxAvail:0,
  altRatedCap:spec.altMaxAmps,
  altRatedMax:spec.altMaxAmps,
  altVoltage:0,
  altHealth:1,
  altFault:false,
  altSeverity:0,
  altCondition:'OFF',
  alternator:false,
  loadAmps:0,
  accessoryAmps:0,
  starterAmps:0,
  netAmps:0,
  batAmps:0,
  batCharging:false,
  batDischarging:false,
  busPower:1,
  starterTemp:AMBIENT,
  starterOverheated:false,
  starterState:'idle',
  starterClickTimer:0,
  starterCrankTime:0,
  starterFailed:'',
  batCapacityAh:spec.batCapacityAh
 }
}

export function resetElectrical(t,opts={}){
 Object.assign(t,initElectrical(t.v,opts))
}

export function setBatteryTimeScale(t,scale){
 if(!Number.isFinite(scale)||scale<=0)return t.batTimeScale
 t.batTimeScale=scale
 return t.batTimeScale
}

// Effective battery health & OCV degradation from physical batHealth + active batteryDeterioration failure.
function effectiveBatteryCondition(t){
 const baseHealth=clamp(t.batHealth??100,20,100)
 const detSev=getFailureSeverity(t,'batteryDeterioration')
 const effHealth=detSev>0?clamp(baseHealth*(1-.75*detSev),20,100):baseHealth
 const ocvPenalty=detSev*1.6
 return {baseHealth,detSev,effHealth,ocvPenalty}
}

// Recharges only the 24 V battery pack; leaves starter thermal/fault state and hardware health intact.
export function chargeBatteriesState(t){
 const spec=getSpec(t.v)
 const {effHealth,ocvPenalty}=effectiveBatteryCondition(t)
 const ocv1=max(0,cellOpenVolt(100)-ocvPenalty*.5),ocv2=max(0,cellOpenVolt(100)-.05-ocvPenalty*.5)
 const pack=ocv1+ocv2
 t.bat1Charge=100;t.bat2Charge=100;t.batCharge=100;t._lastBatCharge=100
 t.batAh=max(1,spec.batCapacityAh*(effHealth/100))
 t.bat1=ocv1;t.bat2=ocv2;t.batOpenVolt=pack;t.battery=pack
 t.batLow=pack<23.2;t.batDead=false;t.busPower=clamp((pack-18.5)/(23.8-18.5),.22,1)
}

// Independent starter motor cooling / thermal reset (separate from battery charging & starter failure repair).
export function coolStarterState(t){
 t.starterTemp=AMBIENT;t.starterOverheated=false
 t.starterState=isFailureActive(t,'starterFailure')?'failed':'idle'
 t.starterClickTimer=0;t.starterCrankTime=0;t.starterFailed=''
}

// Full workshop electrical maintenance (restores battery health, alternator, charge & starter).
export function serviceElectricalState(t){
 t.batHealth=100;t.altHealth=1;t.altFault=false;t._altFaultByFailure=false
 chargeBatteriesState(t)
 coolStarterState(t)
}

// Resolve synchronized 24 V series pack state without mutating t.
export function resolveBatteryPackState(t){
 const spec=getSpec(t.v)
 const {baseHealth:health,effHealth}=effectiveBatteryCondition(t)
 const effCap=max(1,spec.batCapacityAh*(effHealth/100))
 const cur=clamp(t.batCharge??100,0,100)
 const hasS1=typeof t.bat1Charge==='number'&&Number.isFinite(t.bat1Charge)
 const hasS2=typeof t.bat2Charge==='number'&&Number.isFinite(t.bat2Charge)
 const rawS1=hasS1?clamp(t.bat1Charge,0,100):cur
 const rawS2=hasS2?clamp(t.bat2Charge,0,100):cur
 const batChargeChanged=t._lastBatCharge==null||Math.abs(cur-t._lastBatCharge)>1e-9
 let bat1Charge,bat2Charge,batCharge
 if(batChargeChanged){
  if(hasS1&&hasS2&&Math.abs((rawS1+rawS2)*.5-cur)<=1e-6){
   bat1Charge=rawS1;bat2Charge=rawS2;batCharge=cur
  }else{
   bat1Charge=cur;bat2Charge=cur;batCharge=cur
  }
 }else{
  bat1Charge=rawS1;bat2Charge=rawS2;batCharge=(rawS1+rawS2)*.5
 }
 const batAh=effCap*(batCharge/100)
 return {bat1Charge,bat2Charge,batCharge,batAh,batHealth:health,effCap}
}

// Sync external direct mutations to t.batCharge into both series batteries & batAh.
function syncPackSoc(t){
 const pack=resolveBatteryPackState(t)
 t.bat1Charge=pack.bat1Charge
 t.bat2Charge=pack.bat2Charge
 t.batCharge=pack.batCharge
 t._lastBatCharge=pack.batCharge
 t.batAh=pack.batAh
}

// Gate starter solenoid engagement before entering 'starting'.
export function canCrankStarter(t){
 const spec=getSpec(t.v)
 syncPackSoc(t)
 if(isFailureActive(t,'starterFailure')){
  t.starterState='failed'
  return {ok:false,state:'failed',reason:'Starter motor failed · Repair starter'}
 }
 const temp=t.starterTemp??AMBIENT
 if(t.starterOverheated||temp>=spec.starterOverheatTemp){
  t.starterOverheated=true
  t.starterState='overheated'
  return {ok:false,state:'overheated',reason:'Starter motor overheated · Let it cool'}
 }
 const soc1=clamp(t.bat1Charge??100,0,100)
 const soc2=clamp(t.bat2Charge??100,0,100)
 const {ocvPenalty}=effectiveBatteryCondition(t)
 const openVolt=max(0,cellOpenVolt(soc1)+max(0,cellOpenVolt(soc2)-.05)-ocvPenalty)
 const minSoc=min(soc1,soc2)
 if(openVolt<spec.starterClickVolt||minSoc<=6){
  t.starterState='click'
  t.starterClickTimer=.35
  return {ok:false,state:'click',reason:'Battery too weak to crank · Charge 24V pack'}
 }
 return {ok:true,state:'cranking',reason:''}
}

// Normalized cranking speed (1.0 = healthy crisp start; slower as loaded bus voltage sags or battery deteriorates).
export function crankRate(t){
 const spec=getSpec(t.v)
 const detSev=getFailureSeverity(t,'batteryDeterioration')
 const bus=t.battery??25.2
 const soc=clamp(t.batCharge??100,0,100)
 if(soc>=85&&bus>=21.0&&detSev<=0)return 1
 const voltFrac=clamp((bus-spec.starterMinVolt)/(21.2-spec.starterMinVolt),0,1)
 const socFrac=clamp((soc-15)/70,0,1)
 const healthFrac=clamp(1-detSev*.65,.35,1)
 return clamp(.42+.58*min(voltFrac,socFrac,healthFrac),.42,1)
}

// 24 V dual-battery series pack, RPM-dependent regulated alternator & starter motor physics.
export function updateElectrical(t,dt){
 const spec=getSpec(t.v)
 syncPackSoc(t)
 const running=t.ignition==='running'&&(t.fuel??1)>0
 const cranking=t.ignition==='starting'
 const keyOn=t.ignition!=='off'||!!t.acc
 const soc1=clamp(t.bat1Charge??100,0,100)
 const soc2=clamp(t.bat2Charge??100,0,100)
 const soc=(soc1+soc2)*.5
 const {effHealth,ocvPenalty}=effectiveBatteryCondition(t)

 // 1. Series pack open-circuit voltage & internal resistance (rises at low SoC & deteriorated health)
 const ocv1=max(0,cellOpenVolt(soc1)-ocvPenalty*.5),ocv2=max(0,cellOpenVolt(soc2)-.05-ocvPenalty*.5)
 const openVolt=ocv1+ocv2
 const d=1-soc/100
 const packOhm=spec.batInternalOhm*(100/effHealth)*(1+1.15*d*d)

 // 2. Consumer loads (24 V commercial truck amps) & starter inrush
 const busAlive=running||(!t.batDead&&soc>1)
 let accessoryAmps=0
 if(busAlive){
  const sigAmps=t.signal===2?4.4:(t.signal?2.2:0)
  const fanAmps=keyOn?(t.fanSpeed||0)*2.6:0
  const wiperAmps=keyOn&&((t.wiperMode||0)>0)?(2.4+(t.wiperMode||0)*.8):0
  const washerAmps=keyOn&&(t.washer||0)>0?3.0:0
  const brakeAmps=(t.brake||0)>.05?2.2:0
  const ignAmps=running?4.2:cranking?3.5:keyOn?1.6:.08
  const hlMode=t.highBeamFlash?2:(t.headlights===false?0:(t.headlightMode===2?2:(t.headlightMode===1||t.headlights)?1:0))
  const hlAmps=hlMode===2?19.5:hlMode===1?12.5:0
  accessoryAmps=hlAmps+(t.domeLight?1.8:0)+sigAmps+fanAmps+wiperAmps+washerAmps+brakeAmps+ignAmps
 }
 const starterAmps=cranking?spec.starterAmps*(1.15-.25*clamp(t.crank||0,0,1)):0
 const loadAmps=accessoryAmps+starterAmps

 // 3. Alternator RPM-dependent output & voltage regulator
 const altFailSev=getFailureSeverity(t,'alternatorFailure')
 if(altFailSev>=.95){
  if(!t.altFault)t._altFaultByFailure=true
  t.altFault=true
 }else if(t._altFaultByFailure){
  t.altFault=false
  t._altFaultByFailure=false
 }
 const altFailMult=altFailSev>=.95?0:clamp(1-altFailSev,0,1)
 const altHealth=t.altFault?0:clamp((t.altHealth??1)*altFailMult,0,1)
 const rpm=t.rpm||0
 const altActive=running&&rpm>=spec.altCutInRpm&&altHealth>.05
 const rpmFactor=altActive?clamp((rpm-spec.altCutInRpm*.85)/(1550-spec.altCutInRpm*.85),0,1):0
 const altMaxAvail=altActive?spec.altMaxAmps*altHealth*(.35+.65*rpmFactor):0
 const regV=spec.altRegVoltage
 const taperStart=spec.batChargeTaperSoc??80
 const taperFrac=soc<=taperStart?1:clamp((100-soc)/max(1,100-taperStart),0,1)
 const chargeAcceptance=taperFrac*taperFrac
 const bulkDemand=altActive?max(0,(regV-openVolt)/max(.06,packOhm*2.4)):0
 const floatAmps=altActive?(spec.batFloatAmps??.35):0
 const rechargeDemand=altActive?(soc>=99.95?floatAmps:floatAmps+bulkDemand*chargeAcceptance):0
 const altRatedCap=spec.altMaxAmps*altHealth
 const altAmps=altActive?max(0,min(altMaxAvail,accessoryAmps+rechargeDemand)):0
 const netAmps=altAmps-loadAmps

 // 4. Loaded bus voltage & individual series battery terminal voltages
 let busVolt
 if(altActive&&altMaxAvail>=accessoryAmps){
  const regBlend=clamp(altMaxAvail/max(1,accessoryAmps+12),0,1)
  busVolt=min(regV,openVolt+(regV-openVolt)*(.35+.65*regBlend))
 }else{
  busVolt=openVolt-max(0,-netAmps)*packOhm
 }
 if(!altActive&&soc<=1)busVolt=min(busVolt,16.5)
 busVolt=clamp(busVolt,0,29.5)

 // 5. State-of-charge integration (physically consistent Ah integration at batTimeScale = 1)
 const effCap=max(1,spec.batCapacityAh*(effHealth/100))
 const timeScale=Number.isFinite(t.batTimeScale)&&t.batTimeScale>0?t.batTimeScale:(spec.batTimeScale??GAMEPLAY_BAT_TIME_SCALE)
 const chargeEff=spec.batChargeEff??.9
 const peukert=starterAmps>0?1.35:1
 const effAmps=netAmps>=0?netAmps*chargeEff:netAmps*peukert
 const deltaAh=(effAmps*dt*timeScale)/3600
 const effDelta=(deltaAh/effCap)*100
 const next1=clamp(soc1+effDelta,0,100)
 const next2=clamp(soc2+effDelta,0,100)
 const nextSoc=(next1+next2)*.5

 // 6. Starter thermal model, mechanical failure guard, overheat lockout & mid-crank voltage collapse
 t.starterClickTimer=max(0,(t.starterClickTimer||0)-dt)
 const starterBroken=isFailureActive(t,'starterFailure')
 if(cranking){
  if(starterBroken){
   t.starterState='failed'
   t.ignition='off';t.crank=0;t.rpm=0
   t.starterFailed='Starter motor failed · Repair starter'
  }else{
   t.starterState='cranking'
   t.starterCrankTime=(t.starterCrankTime||0)+dt
   const heatRate=11.5+(starterAmps/spec.starterAmps)*6.5
   t.starterTemp=min(165,(t.starterTemp??AMBIENT)+heatRate*dt)
   if(t.starterTemp>=spec.starterOverheatTemp){
    t.starterOverheated=true;t.starterState='overheated'
    t.ignition='off';t.crank=0;t.rpm=0
    t.starterFailed='Starter motor overheated · Let it cool'
   }else if(busVolt<spec.starterMinVolt||nextSoc<=2){
    t.starterState='click';t.starterClickTimer=.35
    t.ignition='off';t.crank=0;t.rpm=0
    t.starterFailed='Battery voltage collapsed while cranking'
   }
  }
 }else{
  const tempNow=t.starterTemp??AMBIENT
  t.starterTemp=max(AMBIENT,tempNow-(tempNow-AMBIENT)*spec.starterCoolRate*dt)
  if(t.starterOverheated&&t.starterTemp<=spec.starterOverheatTemp-25)t.starterOverheated=false
  t.starterState=starterBroken?'failed':t.starterOverheated?'overheated':t.starterClickTimer>0?'click':'idle'
 }

 // 7. Publish telemetry & voltage-sensitive bus power factor
 t.bat1Charge=next1;t.bat2Charge=next2;t.batCharge=nextSoc;t._lastBatCharge=nextSoc
 t.batAh=effCap*(nextSoc/100)
 t.chargeAcceptance=chargeAcceptance
 t.batOpenVolt=openVolt
 t.bat1=busVolt*.502;t.bat2=busVolt*.498;t.battery=t.bat1+t.bat2
 t.accessoryAmps=accessoryAmps;t.starterAmps=starterAmps;t.loadAmps=loadAmps
 t.altMaxAvail=altMaxAvail;t.altRatedCap=altRatedCap;t.altRatedMax=spec.altMaxAmps
 t.altAmps=altAmps;t.altVoltage=altActive?busVolt:0
 t.altSeverity=t.altFault?1:altFailSev
 t.altCondition=(t.altFault||altFailSev>=.95)?'FAILED':altFailSev>0?'DEGRADED':altActive?'OK':'OFF'
 t.alternator=altActive&&altAmps>.5
 t.netAmps=netAmps;t.batAmps=netAmps
 t.batCharging=netAmps>.05
 t.batDischarging=netAmps<-.05
 t.batDead=!altActive&&(busVolt<18.0||nextSoc<=1)
 t.batLow=t.batDead||busVolt<23.2||nextSoc<25
 t.busPower=t.batDead?0:clamp((busVolt-18.5)/(23.8-18.5),.22,1)
}

// Realistic starter-cranking voltage behavior for vehicle electronics:
// - Dashboard tablet & ignition-switched low-power electronics stay OFF until ignition/ACC starts.
// - High-power loads & lights (headlights, beams, fog/tail/brake, cabin dome, fan) DIM with
//   diesel compression-stroke ripple while cranking.
// - Low-power digital electronics (tablet, amber LCD, FM radio, switch LEDs, aux LED, monitors)
//   BLINK briefly through starter solenoid / voltage-dip pulses while cranking, then stabilize.
export function getCrankElectricalState(t){
 if(!t||t.batDead){
  return {cranking:false,tabPowered:false,highPowerMult:0,lowPowerOn:false,lowPowerMult:0,blinkPhase:0}
 }
 const bus=clamp(t.busPower??1,0,1)
 const tabPowered=t.ignition!=='off'||!!t.acc
 if(t.ignition!=='starting'){
  return {cranking:false,tabPowered,highPowerMult:bus,lowPowerOn:tabPowered,lowPowerMult:tabPowered?bus:0,blinkPhase:0}
 }
 const p=clamp(t.crank??0,0,1)
 // 6-cylinder diesel compression-stroke ripple across the cranking cycle
 const stroke=.5+.5*Math.sin(p*Math.PI*7.5)
 const highPowerMult=clamp(bus*(.34+.26*p+.10*stroke),.20,.72)
 // Low-power digital electronics BOTH dim noticeably with starter compression-stroke sag
 // AND blink through 3 brief automotive brownout dips before stabilizing once the engine fires.
 let lowPowerOn=true,lowScale=.42+.06*stroke,blinkPhase=1
 if(p>=.14&&p<.32){lowPowerOn=false;lowScale=.06;blinkPhase=2}
 else if(p>=.32&&p<.48){lowPowerOn=true;lowScale=.34+.08*stroke;blinkPhase=3}
 else if(p>=.48&&p<.64){lowPowerOn=false;lowScale=.07;blinkPhase=4}
 else if(p>=.64&&p<.76){lowPowerOn=true;lowScale=.40+.08*stroke;blinkPhase=5}
 else if(p>=.76&&p<.86){lowPowerOn=false;lowScale=.09;blinkPhase=6}
 else if(p>=.86){lowPowerOn=true;lowScale=.50+.08*stroke;blinkPhase=7}
 return {cranking:true,tabPowered,highPowerMult,lowPowerOn,lowPowerMult:clamp(bus*lowScale,0,.62),blinkPhase}
}

export const GAUGE_CALIB_DURATION=1.30
export const TAB_BOOT_DURATION=1.40

// Trigger instrument-cluster needle self-test sweep & dashboard tablet boot loading screen
// when transitioning from unstarted OFF into ignition/ACC.
export function triggerStartupAnimations(t,opts={}){
 if(!t)return
 if(opts.sweep!==false)t.gaugeCalib=0
 if(opts.boot!==false&&(opts.forceBoot||!(t.tabBoot>=TAB_BOOT_DURATION)))t.tabBoot=0
}

export function clearStartupAnimations(t){
 if(!t)return
 t.gaugeCalib=-1
 t.tabBoot=-1
}

export function advanceStartupAnimations(t,dt){
 if(!t||!(dt>=0))return
 const powered=!t.batDead&&(t.ignition!=='off'||!!t.acc)
 if(!powered){
  t.gaugeCalib=-1
  t.tabBoot=-1
  return
 }
 if(typeof t.gaugeCalib==='number'&&t.gaugeCalib>=0){
  t.gaugeCalib+=dt
  if(t.gaugeCalib>=GAUGE_CALIB_DURATION)t.gaugeCalib=-1
 }
 if(typeof t.tabBoot==='number'&&t.tabBoot>=0&&t.tabBoot<TAB_BOOT_DURATION){
  t.tabBoot=min(TAB_BOOT_DURATION,t.tabBoot+dt)
 }
}

// Smooth startup needle calibration envelope:
//   0.00..0.38 -> swing smoothly 0 -> 1.0 (MAX)
//   0.38..0.51 -> brief hold at 1.0 (MAX)
//   0.51..0.88 -> swing smoothly 1.0 -> 0.0 (LOW)
//   0.88..1.00 -> settle smoothly from 0.0 into live sensor readings
export function getGaugeCalibrationState(t){
 const powered=!!(t&&!t.batDead&&(t.ignition!=='off'||t.acc))
 if(!powered||!(typeof t.gaugeCalib==='number'&&t.gaugeCalib>=0&&t.gaugeCalib<GAUGE_CALIB_DURATION)){
  return {active:false,frac:0,blend:0,phase:'idle'}
 }
 const u=clamp(t.gaugeCalib/GAUGE_CALIB_DURATION,0,1)
 const ease=s=>s*s*(3-2*s)
 if(u<.38){
  return {active:true,frac:ease(u/.38),blend:1,phase:'up'}
 }
 if(u<.51){
  return {active:true,frac:1,blend:1,phase:'peak'}
 }
 if(u<.88){
  return {active:true,frac:1-ease((u-.51)/.37),blend:1,phase:'down'}
 }
 return {active:true,frac:0,blend:1-ease((u-.88)/.12),phase:'settle'}
}

// Dashboard tablet boot/loading screen state (OFF before ignition, loading 0..100% on start, then live map).
export function getTabletBootState(t){
 const powered=!!(t&&!t.batDead&&(t.ignition!=='off'||t.acc))
 if(!powered)return {powered:false,booting:false,ready:false,progress:0}
 if(typeof t.tabBoot==='number'&&t.tabBoot>=0&&t.tabBoot<TAB_BOOT_DURATION){
  return {powered:true,booting:true,ready:false,progress:clamp(t.tabBoot/TAB_BOOT_DURATION,0,1)}
 }
 return {powered:true,booting:false,ready:true,progress:1}
}
