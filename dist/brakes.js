import {getSpec} from './specs.js'
import {getFailureSeverity} from './failures.js'

const {abs,min,max,exp}=Math

export function initBrakes(v){
 const startAir=v?8.4:8.2
 return {
  airPrimary:startAir,
  airSecondary:startAir,
  air:startAir,
  airLow:false,
  lowAirWarning:false,
  compCharging:true,
  brakeChamber:0,
  parkAirReleased:true,
  springBrake:false,
  emergencySpringBrake:false,
  airPrimaryLow:false,
  airSecondaryLow:false,
  primaryBrakeForce:0,
  secondaryBrakeForce:0,
  airLeak:0,
  brakeTemp:32,
  brakeWear:100, // % pad life remaining (100 = new, 0 = worn out)
  brakeFade:1,
  brakeFailure:false,
  brakeDemand:0,
  parkBrakeForce:0,
  serviceBrakeForce:0,
  purgePop:false
 }
}

export function resetBrakes(t){
 Object.assign(t,initBrakes(t.v))
 t.handbrake=false
 t.brake=0
 t.applied=0
}

// Dual-circuit pneumatic & spring parking brakes.
// Holding a constant brake pedal or engaging the parking brake does NOT continuously drain air.
// Primary (front) and secondary (rear) circuits deliver braking force independently if one fails.
export function updatePneumaticBrakes(t,rawBrake,rolling,speed,dt){
 const spec=getSpec(t.v)
 const powered=t.ignition==='running'
 t.purgePop=false

 // 1. Air compressor & governor (recovery scales with engine RPM when running)
 if(t.airPrimary==null)t.airPrimary=t.air??8.2
 if(t.airSecondary==null)t.airSecondary=t.air??8.2
 if(t.air<=spec.governorCutIn)t.compCharging=true
 if(t.air>=spec.governorCutOut){
  if(t.compCharging)t.purgePop=true
  t.compCharging=false
 }
 const compFailSev=getFailureSeverity(t,'airCompressorFailure')
 const compEff=compFailSev>=.95?0:max(0,1-compFailSev)
 if(powered&&t.compCharging&&compEff>0){
  const rpmFrac=max(.22,min(1.15,(t.rpm||spec.idleRpm)/spec.redlineRpm))
  const pump=spec.compRate*(.45+.95*rpmFrac)*compEff*dt
  t.airPrimary=min(10,t.airPrimary+pump)
  t.airSecondary=min(10,t.airSecondary+pump*.97)
 }

 // 2. Air leakage simulation (manual airLeak + independent primary/secondary circuit failure leaks)
 if(t.airLeak>0){
  const leak=t.airLeak*(.28+t.brakeChamber*.22)*dt
  if(t.leakCircuit==='primary')t.airPrimary=max(0,t.airPrimary-leak*1.4)
  else if(t.leakCircuit==='secondary')t.airSecondary=max(0,t.airSecondary-leak*1.4)
  else{
   t.airPrimary=max(0,t.airPrimary-leak)
   t.airSecondary=max(0,t.airSecondary-leak*.75)
  }
 }
 const pLeakSev=getFailureSeverity(t,'primaryBrakeLeak')
 if(pLeakSev>0&&dt>0){
  const pLeak=(spec.brakeLeakMaxBarPerSec??.95)*pLeakSev*(.65+t.brakeChamber*.55)*dt
  t.airPrimary=max(0,t.airPrimary-pLeak)
 }
 const sLeakSev=getFailureSeverity(t,'secondaryBrakeLeak')
 if(sLeakSev>0&&dt>0){
  const sLeak=(spec.brakeLeakMaxBarPerSec??.95)*sLeakSev*(.65+t.brakeChamber*.55)*dt
  t.airSecondary=max(0,t.airSecondary-sLeak)
 }

 // 3. Service brake chamber stroke & air consumption (only on application/release, NOT steady hold)
 const serviceCmd=rolling?0:max(0,min(1,rawBrake))
 t.brakeDemand=serviceCmd
 t.applied=serviceCmd>.01?(t.applied||0)+dt:0
 const chamberTarget=t.applied>t.delay?serviceCmd:0
 const prevChamber=t.brakeChamber||0
 const nextChamber=prevChamber+(chamberTarget-prevChamber)*(1-exp(-dt/t.response))
 const deltaChamber=nextChamber-prevChamber
 if(deltaChamber>1e-5){
  const draw=deltaChamber*spec.applyAirCost
  t.airPrimary=max(0,t.airPrimary-draw*.55)
  t.airSecondary=max(0,t.airSecondary-draw*.45)
 }else if(deltaChamber<-1e-5&&prevChamber>.08){
  const puff=-deltaChamber*spec.releaseAirCost
  t.airPrimary=max(0,t.airPrimary-puff*.5)
  t.airSecondary=max(0,t.airSecondary-puff*.5)
 }
 t.brakeChamber=nextChamber
 t.brake=nextChamber

 // 4. Spring parking brakes (manual park + emergency low-air spring brake)
 const minParkAir=min(t.airPrimary,t.airSecondary)
 if(t.emergencySpringBrake){
  if(minParkAir>=spec.springReleaseBar)t.emergencySpringBrake=false
 }else if(minParkAir<spec.springEngageBar){
  t.emergencySpringBrake=true
 }
 const wantsRelease=!t.handbrake
 if(!wantsRelease){
  t.parkAirReleased=false
  t.springBrake=true
 }else if(t.emergencySpringBrake){
  t.parkAirReleased=false
  t.springBrake=true
 }else{
  if(!t.parkAirReleased){
   t.airSecondary=max(0,t.airSecondary-spec.parkReleaseCost)
   t.parkAirReleased=true
  }
  t.springBrake=false
 }

 t.airPrimaryLow=t.airPrimary<spec.lowAirBar
 t.airSecondaryLow=t.airSecondary<spec.lowAirBar
 t.air=min(t.airPrimary,t.airSecondary)
 t.airLow=t.lowAirWarning=t.air<spec.lowAirBar

 // 5. Independent primary (front) & secondary (rear) service brake force, thermal fade & pad wear
 const availPrimary=max(0,min(1,(t.airPrimary-1.5)/4.5))
 const availSecondary=max(0,min(1,(t.airSecondary-1.5)/4.5))
 const primaryBias=t.load+.055
 const secondaryBias=1-primaryBias
 const hot=max(0,((t.brakeTemp||32)-spec.brakeFadeTemp)/(spec.brakeMaxTemp-spec.brakeFadeTemp))
 const fade=max(.42,1-.58*min(1,hot*hot*(3-2*hot)))
 const padLife=max(0,min(1,(t.brakeWear??100)/100))
 const wearFactor=.58+.42*min(1,padLife/.30)
 const brkDetSev=getFailureSeverity(t,'brakeDeterioration')
 const brkDetFactor=max(.35,1-brkDetSev*.60)
 t.brakeFade=fade

 const maxService=t.v?t.brakeForce:min(t.brakeForce,t.mass*9.81*(t.ride?.61:.68))
 const primaryForce=nextChamber*maxService*primaryBias*availPrimary*fade*wearFactor*brkDetFactor
 const secondaryForce=nextChamber*maxService*secondaryBias*availSecondary*fade*wearFactor*brkDetFactor
 const serviceForce=primaryForce+secondaryForce

 // Emergency low-air spring brakes can NEVER be bypassed by auto, demo, or rolling modes!
 const manualParkActive=t.handbrake&&!rolling&&!t.auto&&!t.ride?.auto
 const parkActive=t.emergencySpringBrake||manualParkActive
 const parkForce=parkActive?maxService*.75*fade*wearFactor*brkDetFactor:0

 // Primary circuit serves the front axle; secondary service + mechanical spring park act on the rear axle.
 const frontBrakeForce=primaryForce
 const rearBrakeForce=max(secondaryForce,parkForce)
 const totalBrakeForce=min(maxService,frontBrakeForce+rearBrakeForce)

 t.primaryBrakeForce=primaryForce
 t.secondaryBrakeForce=secondaryForce
 t.frontBrakeForce=frontBrakeForce
 t.rearBrakeForce=rearBrakeForce
 t.serviceBrakeForce=serviceForce
 t.parkBrakeForce=parkForce

 // Thermal dissipation & convective cooling
 const powerKw=totalBrakeForce*abs(speed)/1000
 const heatGain=powerKw*.024*dt
 const cooling=((t.brakeTemp||32)-32)*(spec.brakeCoolRate+.0022*abs(speed))*dt
 t.brakeTemp=max(32,min(spec.brakeMaxTemp+80,(t.brakeTemp||32)+heatGain-cooling))

 // Pad wear (% remaining drops faster when overheated)
 if(totalBrakeForce>1000&&abs(speed)>.1){
  const heatMult=t.brakeTemp>spec.brakeFadeTemp?2.6:1
  t.brakeWear=max(0,(t.brakeWear??100)-(totalBrakeForce/t.brakeForce)*abs(speed)*.0012*heatMult*dt)
 }

 t.brakeFailure=availPrimary<.65||availSecondary<.65||fade<.75||(t.brakeWear??100)<25||brkDetSev>.35
 return totalBrakeForce
}
