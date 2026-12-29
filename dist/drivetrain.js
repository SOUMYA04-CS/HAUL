import {getSpec,sampleTorqueCurve} from './specs.js'
import {isFailureActive,getFailureSeverity,activateFailure} from './failures.js'
import {recordGearboxAbuse} from './failure-risk.js'

const {abs,min,max,exp}=Math

// Redline road speeds (km/h) in each forward gear. Gameplay tuning.
export const gears=v=>v?volvo:eicher
const eicher=[14,22,33,46,61,77,94,110,124],volvo=[13,19,26,34,43,53,64,76,89,103,118,134]
export const gearFor=(v,km)=>gears(v).findIndex(limit=>km<=limit*.94)+1||gears(v).length
export const displayGear=t=>(t.ignition==='off'||t.ignition==='starting'||t.ignition==='empty')?'P':!t.gear?'N':t.dir<0?'R':String(t.gear)

export function initDrivetrain(v){
 const spec=getSpec(v)
 return {
  manualClutch:false,
  clutchInput:0,
  clutchPedal:0,
  clutch:0,
  clutchEngagement:1,
  clutchSlip:0,
  clutchTemp:32,
  clutchWear:0,
  stalled:false,
  stallTimer:0,
  stallCount:0,
  stallShudder:0,
  stallReason:'',
  upshiftStall:false,
  grind:0,
  gearboxWear:0,
  gearPopped:false,
  boost:0,
  engineLoad:0,
  lugging:0,
  engineWear:0,
  engineBrake:0,
  engineBrakeGear:0,
  downshiftJerk:0,
  downshiftJerkStrength:0,
  overRevDownshiftTimer:0,
  engineSeized:false,
  exhaustBrake:false,
  diffLock:false,
  engineBrakeForce:0,
  rpm:spec.idleRpm
 }
}

// Smooth S-curve clutch biting point mapping: pedal=1 (pressed) -> 0 (disengaged), pedal=0 (released) -> 1 (coupled).
export function clutchBite(pedal,spec){
 if(pedal>=spec.clutchBiteStart)return 0
 if(pedal<=spec.clutchBiteEnd)return 1
 const u=(spec.clutchBiteStart-pedal)/(spec.clutchBiteStart-spec.clutchBiteEnd)
 return u*u*(3-2*u)
}

// Physical clutch disengagement check: pedal must be deep enough that bite engagement <= 18%
// (roughly >= 68% pedal on Eicher, >= 66% on Volvo; 45% pedal is ~72% engaged and must NOT shift cleanly).
export function isClutchDisengaged(t,spec=getSpec(t.v)){
 return clutchBite(t.clutchPedal??t.clutch??0,spec)<=.18
}

function shiftDelay(t,base){
 const gbSev=getFailureSeverity(t,'gearboxFailure')
 return base*(1+(t.gearboxWear||0)*.65+gbSev*2.2)
}

function canShiftCheck(t,targetGear,targetDir){
 const spec=getSpec(t.v),km=abs(t.speed)*3.6,limits=gears(t.v)
 const gbSev=getFailureSeverity(t,'gearboxFailure')
 if(targetGear>0&&gbSev>0){
  if(gbSev>=.85){
   t.grind=.45
   return targetDir<0?'Gearbox failure · Cannot engage reverse':'Gearbox failure · Cannot engage gear'
  }
  if(targetDir>0&&gbSev>=.55){
   const maxAllowed=Math.max(2,Math.round(limits.length*(1-gbSev*.75)))
   if(targetGear>maxAllowed){
    t.grind=.36
    return 'Gearbox failure · Gear '+targetGear+' rejected'
   }
  }
 }
 if(targetDir!==t.dir&&abs(t.speed)>spec.reverseEngageMaxMs){
  if(abs(t.speed)>1.4){
   t.grind=.38
   t.gearboxWear=min(1,(t.gearboxWear||0)+.014)
   recordGearboxAbuse(t,.55)
  }
  return 'Stop before selecting reverse'
 }
 if(t.manualClutch&&targetGear>0&&t.ignition==='running'){
  const disengaged=isClutchDisengaged(t,spec)
  if(km<=1.5){
   if(!disengaged){
    t.grind=.32
    t.gearboxWear=min(1,(t.gearboxWear||0)+.008)
    recordGearboxAbuse(t,.35)
    return targetDir<0?'Press clutch to select reverse':'Press clutch to engage gear'
   }
  }else{
   const limit=targetDir<0?spec.reverseMaxSpeed:limits[targetGear-1]
   const syncRpm=(km/limit)*spec.redlineRpm
   const rpmGap=abs((t.rpm||0)-syncRpm)
   if(!disengaged&&rpmGap>340){
    t.grind=.42
    t.gearboxWear=min(1,(t.gearboxWear||0)+.016)
    recordGearboxAbuse(t,.60)
    return 'Grind! Press clutch or rev-match'
   }
   if(!disengaged&&rpmGap>150){
    t.grind=.18
    t.gearboxWear=min(1,(t.gearboxWear||0)+.004)
    recordGearboxAbuse(t,.20)
   }
  }
 }
 return ''
}

export function selectDirection(t,targetDir){
 if(t.ignition!=='running'&&t.ignition!=='stalled')return 'Start the engine first'
 const nextDir=targetDir??-t.dir
 if(abs(t.speed)>getSpec(t.v).reverseEngageMaxMs){
  if(abs(t.speed)>1.4){t.grind=.38;t.gearboxWear=min(1,(t.gearboxWear||0)+.014);recordGearboxAbuse(t,.55)}
  return 'Stop before shifting'
 }
 const err=canShiftCheck(t,1,nextDir)
 if(err)return err
 t.upshiftStall=false;t.dir=nextDir;t.gear=1;t.shift=shiftDelay(t,t.v?.19:.24)
 return ''
}

export function shiftGear(t,delta){
 if(t.ignition!=='running'&&t.ignition!=='stalled')return 'Start the engine first'
 const spec=getSpec(t.v),km=abs(t.speed)*3.6,limits=gears(t.v)
 // Unified sequential shift map: R <-> N <-> 1 <-> 2 ... <-> max gear
 if(t.dir<0&&t.gear>0){
  if(delta>0){
   t.engineBrake=0;t.overRevDownshiftTimer=0;t.upshiftStall=false;t.gear=0;t.dir=1
   t.shift=(t.v?.14:.18)*(1+(t.gearboxWear||0)*.5+getFailureSeverity(t,'gearboxFailure')*.8)
   return ''
  }
  return 'Already in Reverse'
 }
 if(!t.gear){
  if(delta<0){
   if(abs(t.speed)>spec.reverseEngageMaxMs){
    if(abs(t.speed)>1.4){t.grind=.38;t.gearboxWear=min(1,(t.gearboxWear||0)+.014);recordGearboxAbuse(t,.55)}
    return 'Stop before selecting reverse'
   }
   const err=canShiftCheck(t,1,-1)
   if(err)return err
   t.engineBrake=0;t.dir=-1;t.gear=1;t.shift=shiftDelay(t,t.v?.19:.24)
   return ''
  }
  if(delta>0){
   if(t.speed<-spec.reverseEngageMaxMs){
    if(abs(t.speed)>1.4){t.grind=.38;t.gearboxWear=min(1,(t.gearboxWear||0)+.014);recordGearboxAbuse(t,.55)}
    return 'Stop before selecting forward'
   }
   const match=t.speed>.28&&km>1?gearFor(t.v,km):1
   const err=canShiftCheck(t,match,1)
   if(err)return err
   t.engineBrake=0;t.dir=1;t.gear=match;t.shift=shiftDelay(t,t.v?.19:.24)
   return ''
  }
  return ''
 }
 let next=t.gear+delta
 if(next===0){
  t.engineBrake=0;t.overRevDownshiftTimer=0;t.upshiftStall=false;t.gear=0;t.dir=1
  t.shift=(t.v?.14:.18)*(1+(t.gearboxWear||0)*.5+getFailureSeverity(t,'gearboxFailure')*.8)
  return ''
 }
 if(next>limits.length)return 'Top gear'
 const targetSyncRpm=next?(km/limits[next-1])*spec.redlineRpm:0
 const highRevDown=delta<0&&next>=1&&t.ignition==='running'&&(
  km>limits[next-1]*1.02||
  ((t.rpm||0)>=spec.redlineRpm*.85&&km>limits[next-1]*.94)||
  ((t.overRevDownshiftTimer||0)>0&&km>limits[next-1]*.88)
 )
 if(highRevDown){
  const gbSev=getFailureSeverity(t,'gearboxFailure')
  if(gbSev>=.85){
   t.grind=.45
   return 'Gearbox failure · Cannot engage gear'
  }
  if((t.overRevDownshiftTimer||0)>0){
   // Rapid second high-RPM downshift -> catastrophic over-rev seizes the engine (requires Service!)
   t.gear=next;t.dir=1;t.shift=0
   t.rpm=max(t.rpm||0,min(spec.overRevRpm*1.12,targetSyncRpm))
   t.engineSeized=true
   t.engineWear=1
   t.gearboxWear=min(1,(t.gearboxWear||0)+.12)
   recordGearboxAbuse(t,.75)
   t.downshiftJerk=.70
   t.downshiftJerkStrength=1.35
   t.engineBrake=0;t.engineBrakeGear=0;t.overRevDownshiftTimer=0
   t.grind=.65
   activateFailure(t,'engineBreakdown',{force:true,severity:1.0})
   return ''
  }
  // First high-RPM forced downshift -> NO popup; engage lower gear harshly so truck visibly jerks & over-revs
  const severeOver=km>limits[next-1]*1.22
  const overFrac=min(1.15,max(.35,(targetSyncRpm-spec.redlineRpm*.92)/(spec.redlineRpm*.45)))
  t.dir=1;t.gear=next;t.shift=shiftDelay(t,t.v?.07:.09)
  t.engineBrake=1.8
  t.engineBrakeGear=0
  t.downshiftJerk=.55
  t.downshiftJerkStrength=overFrac
  t.overRevDownshiftTimer=2.8
  t.rpm=max(t.rpm||0,min(spec.overRevRpm*1.06,max(spec.redlineRpm*1.02,targetSyncRpm)))
  if(severeOver){
   t.grind=.32
   t.engineWear=min(1,(t.engineWear||0)+.025)
   t.gearboxWear=min(1,(t.gearboxWear||0)+.014)
   recordGearboxAbuse(t,.30)
  }
  return ''
 }
 if(next&&km>limits[next-1]*1.035)return 'Too fast for gear '+next
 const err=canShiftCheck(t,next,1)
 if(err)return err
 t.engineBrake=0
 if(delta>0)t.overRevDownshiftTimer=0
 // Upshifting into a gear that is way too high for the current road speed (e.g. 26 km/h -> Gear 7/8/9)
 // triggers immediate cabin vibration and low-RPM stall as soon as the gear engages!
 t.upshiftStall=delta>0&&next>=3&&t.ignition==='running'&&km>=.5&&targetSyncRpm<spec.idleRpm*.90
 t.dir=1;t.gear=next;t.shift=shiftDelay(t,t.v?.19:.24)
 return ''
}

// Direct Neutral selection from any gear (e.g. gear 7 -> N or R -> N).
export function selectNeutral(t){
 if(t.ignition!=='running'&&t.ignition!=='stalled')return 'Start the engine first'
 if(!t.gear)return ''
 t.engineBrake=0;t.overRevDownshiftTimer=0;t.upshiftStall=false;t.gear=0;t.dir=1
 t.shift=(t.v?.14:.18)*(1+(t.gearboxWear||0)*.5+getFailureSeverity(t,'gearboxFailure')*.8)
 return ''
}

export function neutralGear(t){
 if(t.ignition!=='running'&&t.ignition!=='stalled')return 'Start the engine first'
 const km=abs(t.speed)*3.6
 if(!t.gear){
  if(t.dir<0){
   if(km>.07)return 'Stop before selecting reverse'
   const err=canShiftCheck(t,1,-1)
   if(err)return err
   t.gear=1
  }else{
   const match=km>1?gearFor(t.v,km):1
   const err=canShiftCheck(t,match,1)
   if(err)return err
   t.gear=match
  }
  t.shift=shiftDelay(t,t.v?.19:.24)
  return ''
 }
 t.upshiftStall=false;t.gear=0;t.shift=(t.v?.14:.18)*(1+(t.gearboxWear||0)*.5+getFailureSeverity(t,'gearboxFailure')*.8)
 return ''
}

export function powertrain(t,km,dt,manualClutchInput=0,rolling=false){
 const spec=getSpec(t.v),limits=gears(t.v)
 const idle=spec.idleRpm,red=spec.redlineRpm
 const limit=!t.gear?0:t.dir<0?spec.reverseMaxSpeed:limits[t.gear-1]
 t.shift=max(0,(t.shift||0)-dt)
 t.grind=max(0,(t.grind||0)-dt)
 t.gearPopped=false

 const frac=limit?km/limit:0
 t.rev=frac

 const rawSyncRpm=limit?frac*red:0
 // Cancel pending upshift-stall if truck accelerated enough or shifted down/neutral
 if(t.upshiftStall&&(t.gear<3||t.dir<=0||rawSyncRpm>=spec.idleRpm*.92))t.upshiftStall=false
 // 1. Starting from standstill/crawl in gear 3+ at ANY location; OR
 // 2. Upshifting while driving into a gear far too high for current speed (vibrates & stalls immediately as gear engages!)
 const highGearLaunch=t.ignition==='running'&&!rolling&&!t.auto&&!t.ride?.auto&&t.shift<=0&&t.dir>0&&t.pedal>.10&&t.gear>=3&&km<7.0&&rawSyncRpm<spec.stallRpm*1.05
 const gearShiftStall=t.ignition==='running'&&!rolling&&!t.auto&&!t.ride?.auto&&t.shift<=0&&t.dir>0&&t.gear>=3&&!!t.upshiftStall&&rawSyncRpm<spec.idleRpm*.92
 const lowRpmOverGear=highGearLaunch||gearShiftStall
 // Progressive clutch pedal position (manual input overrides auto-clutch assist)
 let pedalGoal=0
 if(manualClutchInput>.02){
  pedalGoal=min(1,max(0,manualClutchInput))
 }else if(t.manualClutch&&!rolling&&!t.auto&&!t.ride?.auto){
  pedalGoal=0
 }else if(gearShiftStall){
  // Gear engages immediately after shift delay, loading engine directly into stall shudder
  pedalGoal=0
 }else if(highGearLaunch){
  // Auto-clutch bites harder to attempt launch, loading the engine so RPM drops & shudders before stalling
  pedalGoal=.18
 }else{
  if(t.shift>0)pedalGoal=min(1,t.shift/.12)
  else if(t.gear&&km<4.2&&!rolling)pedalGoal=(1-km/4.2)*.46*(1-t.pedal*.65)
  else pedalGoal=0
 }
 t.clutchPedal=(t.clutchPedal??0)+(pedalGoal-(t.clutchPedal??0))*(1-exp(-dt*22))
 t.clutch=t.clutchPedal
 const engagement=clutchBite(t.clutchPedal,spec)
 t.clutchEngagement=engagement

 const coupled=t.gear>0&&t.shift<=0?engagement:0
 const syncRpm=limit?frac*red:0

 // Engine breakdown stops combustion immediately while preserving vehicle momentum
 if(isFailureActive(t,'engineBreakdown')&&t.ignition==='running'){
  t.ignition='off';t.pedal=0;t.auto=0;t.guided=false;t.run=null
  if(t.ride)t.ride.auto=0
 }
 // Stalled / empty / off while coasting: RPM drops toward 0, momentum kept, engine drag disconnects when clutch pressed
 if(t.ignition!=='running'){
  t.startupFlareAge=null
  t.upshiftStall=false
  t.boost=max(0,(t.boost||0)-spec.turboSpoolDown*dt)
  t.engineLoad=0
  t.lugging=0
  t.clutchSlip=0
  t.clutchTemp=max(32,(t.clutchTemp??32)-((t.clutchTemp??32)-32)*.032*dt)
  t.rpm=(t.rpm||0)*exp(-dt*(t.engineSeized?14:4.2))
  if(t.rpm<5)t.rpm=0
  t.stallShudder=max(0,(t.stallShudder||0)-dt*2.4)
  t.engineBrakeForce=coupled>0&&km>1?coupled*spec.engineBrakeCoeff*(t.engineSeized?14000:12000)*(1+(limits.length-t.gear)*.15)*min(1,km/12):0
  return 0
 }

 // Turbo boost, turbo lag & thermal/lubrication/mechanical engine protection
 const dmgFactor=max(.55,1-(t.engineWear||0)*.42)
 const engDetSev=getFailureSeverity(t,'engineDeterioration')
 const engDetFactor=max(.40,1-engDetSev*.52)
 const thermalDerate=t.thermalDerate??1
 const lubeDerate=t.lubeDerate??1
 const coldLoss=1-min(.035,t.coldOilDrag||0)
 const engineProtect=dmgFactor*engDetFactor*thermalDerate*lubeDerate*coldLoss
 t.engineProtect=engineProtect
 const turboFailSev=getFailureSeverity(t,'turboFailure')
 const turboMult=turboFailSev>=.95?0:max(0,1-turboFailSev)
 const rpmSpool=max(.08,min(1,((t.rpm||idle)-idle*.75)/(red*.68-idle*.75)))
 const loadSpoolMult=1+min(.28,((t.surfaceLoad||0)*.20+(t.obstacleLoad||0)*.34+max(0,(t.grade||0)*t.dir*2.2)))
 const boostTarget=min(spec.turboMaxBoost*1.15,t.pedal*spec.turboMaxBoost*rpmSpool*engineProtect*turboMult*loadSpoolMult)
 const boostRate=boostTarget>(t.boost||0)?spec.turboSpoolUp*(.35+.65*turboMult):spec.turboSpoolDown
 t.boost=(t.boost||0)+(boostTarget-(t.boost||0))*(1-exp(-dt*boostRate))
 const boostFrac=max(0,min(1,(t.boost||0)/spec.turboMaxBoost))

 // Soft rev limiter above redline
 const overLimit=max(0,((t.rpm||idle)-red)/(.06*red))
 const fuelCut=max(0,1-overLimit)
 const effectivePedal=t.pedal*fuelCut

 // Engine load calculation (cargo weight, gradient, surface rolling drag, terrain obstacles & wheel unloading)
 const weightRatio=t.mass/(t.v?23800:30200)
 const gradeLoad=max(0,(t.grade||0)*t.dir*4.2)
 const downhillEase=max(0,-(t.grade||0)*t.dir*2.4)
 const surfLoad=t.surfaceLoad||0
 const obsLoad=t.obstacleLoad||0
 const unloadFrac=t.wheelUnload||0
 const gearLoad=t.gear?(.35+.65*t.gear/limits.length):.1
 const terrainLoadBonus=(surfLoad*.32+obsLoad*.50-unloadFrac*.26-downhillEase*.22)*max(.18,effectivePedal)
 t.engineLoad=max(0,min(1,effectivePedal*(.40*weightRatio+.26*gearLoad+.28)+gradeLoad*effectivePedal+terrainLoadBonus))

 // Clutch capacity & torque margin (clutchSlip failure reduces clamping capacity, allowing physical RPM flare)
 const thermalGrip=max(.55,1-max(0,((t.clutchTemp??32)-230)/160)*.45)
 const clutchWearGrip=max(.55,1-(t.clutchWear||0)*.42)
 const clutchFailSev=getFailureSeverity(t,'clutchSlip')
 const clutchFailGrip=clutchFailSev>0?max(.08,(1-clutchFailSev*.82)**2):1
 const clutchCap=spec.clutchCapacity*coupled*thermalGrip*clutchWearGrip*clutchFailGrip
 const torqueDemand=effectivePedal*spec.maxTorque*sampleTorqueCurve(spec,t.rpm||idle)*(.74+.26*boostFrac)*engineProtect
 const torqueMargin=clutchFailSev>0&&torqueDemand>1?min(1,clutchCap/torqueDemand):1
 const effectiveCoupling=coupled*torqueMargin

 // Independent engine RPM when clutch disengaged or slipping vs coupled RPM when engaged
 const manualCoupled=t.manualClutch&&effectiveCoupling>.45&&!rolling
 const freeTarget=idle+effectivePedal*(red-idle)*(t.shift>0?.32:1)
 const autoLaunch=!t.manualClutch&&manualClutchInput<=.02&&t.gear>0&&t.shift<=0&&clutchFailSev<=0&&!rolling
 // During normal auto-clutch launch, cap slip RPM to heavy-diesel torque take-up band instead of redline flare
 const slipTarget=autoLaunch?max(syncRpm,idle+effectivePedal*(t.v?440:480)):freeTarget
 const lockedTarget=coupled>0?(gearShiftStall?min(syncRpm*.70,spec.stallRpm*.65):highGearLaunch?max(syncRpm,spec.stallRpm*.62):manualCoupled?max(syncRpm,effectivePedal*(idle*.9+260*effectiveCoupling)):max(syncRpm,idle*(effectivePedal>.04?.94:.65)+effectivePedal*185*effectiveCoupling)):freeTarget
 const slipBlend=effectiveCoupling*(.35+.65*effectiveCoupling)
 let targetRpm=slipTarget*(1-slipBlend)+lockedTarget*slipBlend
 // Variable surface & obstacle RPM response:
 // - Striking boulders/humps, climbing steep grades or pulling through mud/grass bogs RPM down under driveline load
 // - Dropping into potholes/crests (wheel unloading) or loose-surface wheel micro-slip flares RPM briefly upward
 if(coupled>.45&&!rolling&&!lowRpmOverGear&&t.startupFlareAge==null&&km>2.5){
  const loadBog=(obsLoad*190+surfLoad*55+gradeLoad*52)*min(1,.35+effectivePedal*.65)
  const unloadFlare=(unloadFrac*205+(t.surfaceSlipSens||0)*effectivePedal*effectivePedal*130)*min(1,km/12)
  const downhillSurge=downhillEase*65*(1-effectivePedal*.5)
  const rpmDelta=unloadFlare+downhillSurge-loadBog
  targetRpm=max(spec.stallRpm*1.15,min(red*1.02,targetRpm+rpmDelta))
 }
 // Post-fire idle governor flare. This changes real engine RPM, not accelerator
 // demand, so the truck cannot move merely because it has just started.
 if(t.startupFlareAge!=null){
  if(km>.54||t.pedal>.025||rolling||(manualCoupled&&t.gear>0)){
   t.startupFlareAge=null
  }else{
   const age=t.startupFlareAge+=dt
   const peak=t.v?1080:1240
   const rise=.34,settle=1.65
   const shape=age<rise?Math.sin(Math.PI*.5*age/rise):Math.pow(max(0,1-(age-rise)/(settle-rise)),1.6)
   targetRpm=targetRpm+(peak-targetRpm)*shape
   if(age>=settle)t.startupFlareAge=null
  }
 }
 // Heavy diesel flywheel inertia + load-dependent RPM climb rate + idle-governor trim near idle
 const inertiaScale=2.6/(spec.engineInertia||2.6)
 const loadRateScale=1-min(.36,surfLoad*.32+obsLoad*.28+gradeLoad*.14)
 const rising=targetRpm>(t.rpm||idle)
 const nearIdleGov=effectivePedal<=.01&&abs(targetRpm-idle)<1&&abs((t.rpm||idle)-idle)<85
 const rpmRate=t.startupFlareAge!=null?9.5
  :gearShiftStall?10.5
  :highGearLaunch?5.2
  :(manualCoupled&&syncRpm<spec.stallRpm*1.1)?11.0
  :clutchFailSev>0?(rising?7.2:3.5)*inertiaScale
  :effectiveCoupling>.7?(rising?4.6*loadRateScale:5.4)*inertiaScale
  :nearIdleGov?5.2*inertiaScale
  :(rising?2.4:2.0)*inertiaScale
 const maxTargetRpm=(t.downshiftJerk||0)>0?spec.overRevRpm*1.08:spec.overRevRpm*1.05
 t.rpm+=(min(maxTargetRpm,targetRpm)-(t.rpm||idle))*(1-exp(-dt*rpmRate))

 // Over-rev mechanical wear & heat
 if(t.rpm>spec.overRevRpm){
  const excess=(t.rpm-spec.overRevRpm)/300
  t.engineWear=min(1,(t.engineWear||0)+excess*.008*dt)
  t.temp=min(125,(t.temp||32)+excess*3.5*dt)
 }

 // Engine lugging in unsuitable high gear
 const gbFailSev=getFailureSeverity(t,'gearboxFailure')
 const canLug=t.gear>1&&t.shift<=0&&coupled>.65&&t.pedal>.42&&t.rpm<spec.luggingRpm&&!rolling
 const baseLug=canLug?max(0,min(1,(spec.luggingRpm-t.rpm)/(spec.luggingRpm-spec.stallRpm)))*t.pedal:0
 t.lugging=lowRpmOverGear?max(baseLug,.72+max(0,min(.28,(idle-t.rpm)/300))):baseLug
 if(t.lugging>.88&&((t.gearboxWear||0)>.75||gbFailSev>=.55)){
  t.gear=0;t.gearPopped=true
 }

 // Pre-stall cabin shudder & low-RPM engine stalling (does NOT zero vehicle speed — allows coasting & incline rollback!)
 const manualActive=t.manualClutch||manualClutchInput>.02
 const manualStallCond=!rolling&&manualActive&&t.gear>0&&t.shift<=0&&coupled>.45&&t.rpm<spec.stallRpm
 const shiftStallCond=gearShiftStall&&coupled>.45
 const launchStallCond=highGearLaunch&&coupled>.45&&t.rpm<spec.stallRpm*1.06
 if(lowRpmOverGear||(manualActive&&t.gear>0&&t.shift<=0&&coupled>.45&&t.rpm<spec.stallRpm*1.32)){
  const dropFrac=max(0,min(1,(idle-(t.rpm||0))/max(120,idle-spec.stallRpm*.75)))
  t.stallShudder=min(1,max(t.stallShudder||0,(gearShiftStall?.72:.35)+.65*dropFrac))
 }else{
  t.stallShudder=max(0,(t.stallShudder||0)-dt*4.0)
 }
 if(manualStallCond||shiftStallCond||launchStallCond){
  t.stallTimer=(t.stallTimer||0)+dt
  const shouldStall=manualStallCond
   ?(t.rpm<spec.stallRpm*.74||t.stallTimer>.22)
   :shiftStallCond
    ?(t.stallTimer>=.38)
    :(t.stallTimer>=.48)
  if(shouldStall){
   t.ignition='stalled'
   t.stalled=true
   t.stallReason=lowRpmOverGear?'lowRpmGear':'lowRpm'
   t.upshiftStall=false
   t.stallCount=(t.stallCount||0)+1
   t.stallTimer=0
   t.stallShudder=1.0
   t.pedal=0
   t.auto=0
   t.engineBrakeForce=0
   return 0
  }
 }else{
  t.stallTimer=0
 }

 // Clutch slipping, thermal buildup & wear
 const slipRpm=coupled>0?abs((t.rpm||0)-syncRpm):0
 const slipFrac=coupled>0&&effectiveCoupling<.99?min(1,slipRpm/650*(1.1-effectiveCoupling*.5)):0
 t.clutchSlip=slipFrac
 const slipHeat=coupled>0?slipRpm*coupled*(.004+.012*effectivePedal)*(1+clutchFailSev*.8):0
 t.clutchTemp=max(32,min(420,(t.clutchTemp??32)+slipHeat*dt-((t.clutchTemp??32)-32)*.032*dt))
 if(slipRpm>120&&coupled>.05&&effectivePedal>.1){
  const hotMult=t.clutchTemp>240?3.2:1
  t.clutchWear=min(1,(t.clutchWear||0)+slipRpm*effectivePedal*coupled*1.1e-7*hotMult*dt)
 }

 if(coupled<=.01){
  t.engineBrakeForce=0
  return 0
 }

 // RPM-dependent torque curve + turbo boost + lugging penalty + gearbox efficiency
 const curveTorque=sampleTorqueCurve(spec,t.rpm)
 const boostMult=.74+.26*boostFrac
 const lugPenalty=1-.38*t.lugging
 const gearEff=max(.62,1-(t.gearboxWear||0)*.18-gbFailSev*.20)
 const clutchTransfer=min(1,clutchCap/max(400,spec.maxTorque*.68))

 const pull=min(t.traction,t.power*.9/max(1,limit/3.6*.66,km/3.6))
 const torqueShape=lowRpmOverGear?min(.14,curveTorque):t.gear<3||t.dir<0?max(.62,curveTorque):curveTorque
 const launchPace=(!t.auto&&!rolling&&t.dir>0)?(t.gear===1?.78:t.gear===2?.86:1):1
 // Dynamic engine power modulation across surfaces & terrain objects:
 // - Governor boosts torque delivery under high load (climbs/obstacles) while loose surfaces & wheel unloading reduce usable ground traction
 const surfGrip=t.surfaceGrip??1
 const govBoost=1+min(.16,(gradeLoad*.10+obsLoad*.12+surfLoad*.06)*boostFrac)
 const obsPowerDip=1-min(.04,obsLoad*.03+unloadFrac*.02)
 const powerScale=max(.66,min(1.14,surfGrip*govBoost*obsPowerDip))
 t.enginePowerScale=powerScale
 const drive=effectivePedal*pull*torqueShape*boostMult*engineProtect*lugPenalty*gearEff*clutchTransfer*launchPace*powerScale*max(0,min(1,(limit-km)/1.45))

 // Realistic engine braking & exhaust braking (disconnected when clutch pressed)
 let eb=0
 if(t.pedal<.04&&km>1&&!rolling){
  const revFrac=max(0,min(1.1,(t.rpm-idle*.7)/(red-idle*.7)))
  const ratioMult=1+(limits.length-t.gear)*.16
  eb=coupled*spec.engineBrakeCoeff*15500*revFrac*ratioMult
  if(t.exhaustBrake&&t.rpm>idle*1.1){
   eb+=coupled*spec.exhaustBrakeForce*revFrac*(1+(limits.length-t.gear)*.10)
  }
 }
 t.engineBrakeForce=eb
 return drive
}
