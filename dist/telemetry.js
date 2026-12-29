import {initBrakes} from './brakes.js'
import {initElectrical,updateElectrical,chargeBatteriesState,coolStarterState,serviceElectricalState,setBatteryTimeScale} from './electrical.js'
import {getSpec,computeLiftAxleState} from './specs.js'
import {initFailures,isFailureActive,getFailureSeverity,getActiveFailures,repairAllFailures,updateFailureScheduling} from './failures.js'
import {resetComponentRisk} from './failure-risk.js'
import {initFluidState,resetFluidSystems} from './fluids.js'

// Gameplay estimates, not tyre inflation guidance. Rows run front to back.
// Looking forward, a dual row reads left outer, left inner, right inner, right outer.
export const AMBIENT_TEMP=32
const ambient=AMBIENT_TEMP
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
export function instruments(v){
 const spec=getSpec(v)
 const tyres=Array.from({length:v?4:5},(_,axle)=>{
  const cold=axle<2?(v?8.4:8.2):(v?7.9:7.7)
  return Array.from({length:axle<2?2:4},()=>({cold,bar:cold,temp:ambient,punctured:false}))
 })
 return {fuel:30,fuelCap:v?315:350,kmpl:v?2.75:4,idleBurn:(v?3.5:2.5)/3600,
  // Cooling system (gameplay-estimated capacities & thermostat/fan curves)
  coolant:spec.coolantCap,coolantCap:spec.coolantCap,coolantLow:false,
  temp:ambient,engineTemp:ambient,thermostatOpen:0,coolingFan:0,overheating:false,criticalOverheat:false,thermalDerate:1,
  worldTimeMin:14*60+35,
  ...initBrakes(v),tyres,sensorTime:0,
  // Dual 12 V Exide batteries in series (24 V system), alternator & starter motor
  ...initElectrical(v),
  // Lubrication system (gameplay-estimated capacity, viscosity, temp & pressure)
  oil:spec.oilCap,oilCap:spec.oilCap,oilTemp:ambient,oilQuality:100,
  oilBar:0,oilViscosity:1.36,coldOilDrag:0,oilLow:false,oilLevelLow:false,lubeDerate:1,engineRunTime:0,
  // Extensible mechanical failure configurations & active fault states (dist/failures.js)
  ...initFailures(v),
  // Fluid leakage visuals, contamination & bounded dynamic coolant reservoir state (dist/fluids.js)
  ...initFluidState(v),
  // Tyre wear, usage tracking & maintenance status
  tyreWear:100,operatingHours:0,odometerKm:0,kmSinceService:0,hoursSinceService:0,
  kmSinceOilService:0,hoursSinceOilService:0,maintenanceStatus:'OK'}
}

// Litres per second. The cruise baseline already includes engine overhead.
// Idle is a floor, not an extra distance charge. Engine braking cuts injection.
export function fuelRate(t,speed,acceleration){
 if(t.ignition!=='running'||t.fuel<=0)return 0
 const rev=Math.max(0,t.rpm/(t.v?2100:2250))
 const idle=t.idleBurn*(1+Math.max(0,rev-.32)*1.65)
 if(!t.gear||t.shift>0||(t.clutchEngagement??1)<.05)return idle
 if(t.pedal<.015&&rev>.48&&speed>2&&!t.auto&&!t.ride?.auto)return 0
 const load=t.mass/(t.v?23800:30200)
 const drag=.78+.22*(speed/16.67)**2
 const effort=Math.max(0,acceleration*t.dir)+9.81*t.grade*t.dir
 const factor=drag*(.63+.37*load)+load*effort*.74+Math.max(0,rev-.77)*.8
 let rate=speed/(1000*t.kmpl)*Math.max(.25,factor)
 // Integrate actual grounded lift-axle rolling power relative to 5-axle baseline (no double-counting)
 if(!t.v&&Math.abs(speed)>.05){
  const spec=getSpec(false)
  const ls=computeLiftAxleState(t)
  const deltaPowerKw=((ls.rollingForce-ls.refRollingForce)*Math.abs(speed))/1000
  rate=Math.max(0,rate+deltaPowerKw*((spec.liftFuelLPerKwh??.27)/3600))
 }
 return Math.max(idle,rate)
}

export function updateInstruments(t,dt,speed,ax,opts={}){
 const spec=getSpec(t.v)
 const running=t.ignition==='running'&&t.fuel>0
 const burn=fuelRate(t,speed,ax)*dt
 t.fuel=clamp(t.fuel-burn,0,t.fuelCap)
 // Operating hours & distance since maintenance
 const absSpeed=Math.abs(speed||0)
 if(running){
  const dHours=dt/3600
  t.operatingHours=(t.operatingHours||0)+dHours
  t.hoursSinceService=(t.hoursSinceService||0)+dHours
  t.hoursSinceOilService=(t.hoursSinceOilService||0)+dHours
  t.engineRunTime=(t.engineRunTime||0)+dt
 }else{
  t.engineRunTime=0
 }
 if(absSpeed>1e-4){
  const dKm=(absSpeed*dt)/1000
  t.odometerKm=(t.odometerKm||0)+dKm
  t.kmSinceService=(t.kmSinceService||0)+dKm
  t.kmSinceOilService=(t.kmSinceOilService||0)+dKm
 }
 const load=t.mass/(t.v?23800:30200)
 const engLoad=clamp(t.engineLoad??t.pedal??0,0,1)
 const rpmFrac=running?clamp((t.rpm||0)/spec.redlineRpm,0,1.15):0
 const coolCap=t.coolantCap||spec.coolantCap
 const oilCap=t.oilCap||spec.oilCap
 // Time-based fluid leakage (strictly proportional to dt, never frame count)
 const coolLeakSev=getFailureSeverity(t,'coolantLeak')
 let actualCoolLeakLps=0
 if(coolLeakSev>0&&dt>0){
  const prevCool=t.coolant??coolCap
  if(prevCool>0){
   const coolPress=running?(1+clamp(((t.temp??ambient)-ambient)/70,0,1)*.65):.35
   const leakLps=(spec.coolantLeakMaxLps??.18)*coolLeakSev*coolPress
   t.coolant=Math.max(0,prevCool-leakLps*dt)
   actualCoolLeakLps=leakLps
  }
 }
 t.coolantLeakRateLps=actualCoolLeakLps
 const fuelLeakSev=getFailureSeverity(t,'fuelLeak')
 let actualFuelLeakLps=0
 if(fuelLeakSev>0&&dt>0&&t.fuel>0){
  // Gravity-driven tank leak, independent of engine oil pressure or ignition.
  const rate=(spec.fuelLeakMaxLps??.18)*fuelLeakSev*(.65+.35*Math.sqrt(clamp(t.fuel/t.fuelCap,0,1)))
  const lost=Math.min(t.fuel,rate*dt)
  t.fuel=Math.max(0,t.fuel-lost)
  actualFuelLeakLps=lost/dt
 }
 t.fuelLeakRateLps=actualFuelLeakLps
 const coolantFrac=clamp((t.coolant??coolCap)/coolCap,0,1)
 const oilFrac=clamp((t.oil??oilCap)/oilCap,0,1)
 // Dual-circuit brake air pressure is managed by dist/brakes.js.
 // 1. Lubrication system: cold-start viscosity, RPM-dependent pressure, level/temp drop & wear
 const ot=t.oilTemp??ambient
 const visc=ot<88?1+((88-ot)/56)*.36:Math.max(.58,1-Math.max(0,ot-95)*.0115)
 const qualFactor=.85+.15*clamp((t.oilQuality??100)/100,0,1)
 t.oilViscosity=visc
 t.coldOilDrag=running?Math.max(0,(visc-1)*.04):0
 const pickup=oilFrac>=.60?1:clamp((oilFrac-.14)/.46,.04,1)
 const wearDrop=Math.max(.65,1-(t.engineWear||0)*.35)
 const oilTargetBar=running?Math.min(spec.oilReliefBar,Math.max(0,(1.95+rpmFrac*3.35)*visc*qualFactor*pickup*wearDrop)):0
 t.oilBar+=(oilTargetBar-(t.oilBar||0))*Math.min(1,dt*4.5)
 t.oilLevelLow=oilFrac<spec.oilLowFrac
 const primed=(t.engineRunTime||0)>=.6
 t.oilLow=running&&(oilTargetBar<spec.oilLowBar||(primed&&t.oilBar<spec.oilLowBar))
 const pressDeficit=running&&(primed||oilTargetBar<spec.oilLowBar)?clamp((spec.oilLowBar-t.oilBar)/spec.oilLowBar,0,1):0
 const levelDeficit=running?clamp((.35-oilFrac)/.35,0,1):0
 const lubeDeficit=Math.max(pressDeficit,levelDeficit)
 t.lubeDerate=lubeDeficit>.05?Math.max(.62,1-lubeDeficit*.38):1
 // 2. Cooling system: heat generation, thermostat, airflow/fan radiator rejection & overheat protection
 const tempNow=t.temp??ambient
 const thermo=clamp((tempNow-spec.thermostatOpenTemp)/Math.max(1,spec.thermostatFullTemp-spec.thermostatOpenTemp),0,1)
 t.thermostatOpen=thermo
 const fanFailSev=getFailureSeverity(t,'radiatorFanFailure')
 const fanEff=fanFailSev>=.95?0:clamp(1-fanFailSev,0,1)
 const fanCmd=running?clamp((tempNow-spec.fanOnTemp)/Math.max(1,spec.fanFullTemp-spec.fanOnTemp),0,1)*fanEff:0
 t.coolingFan=fanEff===0?0:(t.coolingFan||0)+(fanCmd-(t.coolingFan||0))*Math.min(1,dt*2.5)
 const thermalMass=.30+.70*coolantFrac
 const heatIn=running?(1.55+engLoad*(2.65+1.55*rpmFrac)+Math.max(0,load-1)*.85*(.3+.7*engLoad)+(t.lugging||0)*1.45+(t.engineWear||0)*1.2+lubeDeficit*2.4):0
 const blockCool=(tempNow-ambient)*(.0085+.0004*absSpeed)
 const circEff=clamp((coolantFrac-.22)/.50,.03,1)
 const ramAir=Math.min(1.35,absSpeed/14)
 const radFlow=.42+ramAir*.65+t.coolingFan*1.25*.85
 const radCool=(tempNow-ambient)*thermo*circEff*radFlow*.058
 t.temp=clamp(tempNow+((heatIn-blockCool-radCool)/thermalMass)*dt,ambient,spec.maxCoolantTemp)
 // Independent engine-block thermal state coupled to coolant jacket & airflow (no duplicate thermal wear penalties)
 const engNow=typeof t.engineTemp==='number'&&Number.isFinite(t.engineTemp)?t.engineTemp:tempNow
 const blockHeatIn=running?(1.35+engLoad*(2.35+1.15*rpmFrac)+Math.max(0,load-1)*.80*(.3+.7*engLoad)+(t.lugging||0)*1.15+(t.engineWear||0)*.95+lubeDeficit*2.1):0
 const jacketK=.055+.165*circEff*(running?.55+.45*rpmFrac:.25)
 const toCoolant=(engNow-t.temp)*jacketK
 const toAmbient=(engNow-ambient)*(.0075+.00045*absSpeed)
 t.engineTemp=clamp(engNow+((blockHeatIn-toCoolant-toAmbient)/1.55)*dt,ambient,142)
 // Simulated game-world clock (default 1x = 1 game min per 10 real sec; supports optional t.timeScale)
 if(!opts?.paused&&!t.paused&&dt>0){
  const ts=typeof t.timeScale==='number'&&Number.isFinite(t.timeScale)?Math.max(0,t.timeScale):1
  t.worldTimeMin=((typeof t.worldTimeMin==='number'&&Number.isFinite(t.worldTimeMin)?t.worldTimeMin:14*60+35)+dt*.1*ts)%1440
 }
 t.coolantLow=coolantFrac<spec.coolantLowFrac
 t.overheating=t.temp>=spec.overheatTemp
 t.criticalOverheat=t.temp>=spec.criticalOverheatTemp
 if(t.temp>spec.criticalOverheatTemp+2){
  t.coolant=Math.max(0,(t.coolant??coolCap)-(t.temp-(spec.criticalOverheatTemp+2))*.0025*dt)
 }
 if(t.temp>spec.overheatTemp){
  const hotFrac=clamp((t.temp-spec.overheatTemp)/Math.max(1,spec.maxCoolantTemp-spec.overheatTemp),0,1)
  t.thermalDerate=Math.max(.42,1-.58*hotFrac)
 }else{
  t.thermalDerate=1
 }
 // Oil temperature thermal inertia & gradual oil quality degradation
 const oilMass=.35+.65*oilFrac
 if(running){
  const oilTarget=t.temp+4+engLoad*11+rpmFrac*5+lubeDeficit*24+(1-oilFrac)*18
  t.oilTemp=clamp(ot+(oilTarget-ot)*Math.min(1,(.011/oilMass)*dt),ambient,spec.oilMaxTemp)
  const hotOilMult=1+Math.max(0,ot-spec.oilHighTemp)*.25
  t.oilQuality=Math.max(0,(t.oilQuality??100)-(dt/3600)*(100/spec.oilIntervalHours)*(.6+.8*engLoad)*hotOilMult)
 }else{
  t.oilTemp=clamp(ot+(ambient-ot)*Math.min(1,.006*dt),ambient,spec.oilMaxTemp)
 }
 // Progressive engine wear under critical overheating or insufficient lubrication
 if(running&&t.temp>=spec.criticalOverheatTemp){
  const exc=(t.temp-spec.criticalOverheatTemp)/12
  t.engineWear=Math.min(1,(t.engineWear||0)+(.0014+exc*.0036)*dt)
 }
 if(running&&lubeDeficit>.05){
  t.engineWear=Math.min(1,(t.engineWear||0)+lubeDeficit*.0055*dt)
 }
 // Dual 12 V Exide battery bank (24 V series), alternator & starter motor (dist/electrical.js)
 updateElectrical(t,dt)
 // Phase 5A: frame-rate-independent automatic mechanical failure scheduling
 if(!opts?.skipFailureSchedule){
  const autoTriggered=updateFailureScheduling(t,dt,{speed:absSpeed,paused:!!opts?.paused})
  if(autoTriggered.length){
   if(!Array.isArray(t._autoFailureEvents))t._autoFailureEvents=[]
   t._autoFailureEvents.push(...autoTriggered)
  }
 }
 t.maintenanceStatus=getMaintenanceStatus(t).status
 // Gradual tyre wear (% life remaining; brake pad wear is handled in dist/brakes.js)
 if(speed>.2){
  const slip=Math.abs(t.frontSlip||0)+Math.abs(t.rearSlip||0)
  t.tyreWear=Math.max(0,(t.tyreWear??100)-speed*dt*(.00018*(.6+.4*load)+slip*.004))
 }
 // Thermal response is slow. Update individual tyres at 4 Hz rather than 120.
 t.sensorTime+=dt
 if(t.sensorTime<.25)return
 const step=t.sensorTime;t.sensorTime=0
 for(const [i,row] of t.tyres.entries()){
  const contact=i===2&&!t.v&&t.lift>.02?0:1
  for(const [j,tyre] of row.entries()){
   if(tyre.punctured){
    // Raised axle is unloaded off the road: only a slow static leak, no rapid road-contact blowout drain.
    tyre.bar=Math.max(0,tyre.bar-step*(contact?1.4:.08))
    continue
   }
   const side=j<row.length/2?-1:1
   const inner=row.length===4&&(j===1||j===2)
   const roll=Math.min(1.5,speed/15)*(16+10*load+(inner?3:0))
   const scrub=Math.min(9,Math.abs(i<2?t.frontSlip:t.rearSlip)*20)
   const heat=(roll+scrub+Math.min(1,speed/5)*t.brake*26)*contact*Math.max(.6,1-side*t.ay*.04)
   tyre.temp+=(ambient+heat-tyre.temp)*step/(heat?95:210)
   // Constant volume ideal gas approximation, converting gauge to absolute bar.
   tyre.bar=(tyre.cold+1.013)*(273.15+tyre.temp)/(273.15+ambient)-1.013
  }
 }
}

export function punctureTyre(t,axle,idx){
 const row=t.tyres?.[axle]
 if(!row||!row[idx])return false
 row[idx].punctured=true
 return true
}
export function repairTyres(t){
 for(const row of t.tyres||[])for(const ty of row){
  ty.punctured=false;ty.temp=ambient;ty.bar=ty.cold
 }
 if(t.failures?.tyrePuncture){
  t.failures.tyrePuncture.active=false;t.failures.tyrePuncture.severity=0
  t.failures.tyrePuncture.diagnostic=false;t.failures.tyrePuncture.targets=[]
  t.failures.tyrePuncture.exposure=0;t.failures.tyrePuncture.hazard=0;t.failures.tyrePuncture.scheduleRoll=null
 }
 resetComponentRisk(t,'tyrePuncture')
 t.maintenanceStatus=getMaintenanceStatus(t).status
}
export function refuelTruck(t,liters){
 t.fuel=Math.max(0,Math.min(t.fuelCap,(t.fuel||0)+liters))
 if(t.ignition==='empty'&&t.fuel>0)t.ignition='off'
}
export function chargeBatteries(t){
 chargeBatteriesState(t)
 t.maintenanceStatus=getMaintenanceStatus(t).status
}
export function coolStarter(t){
 coolStarterState(t)
 t.maintenanceStatus=getMaintenanceStatus(t).status
}
// Individual coolant refill: tops coolant to capacity & blends fresh ambient coolant without repairing unrelated systems.
export function refillCoolant(t){
 const spec=getSpec(t.v)
 const cap=t.coolantCap||spec.coolantCap
 const prev=clamp(t.coolant??cap,0,cap)
 const added=Math.max(0,cap-prev)
 t.coolant=cap
 if(added>0&&cap>0){
  t.temp=clamp(((t.temp??ambient)*prev+ambient*added)/cap,ambient,spec.maxCoolantTemp)
 }
 t.coolantLow=false
 t.overheating=(t.temp??ambient)>=spec.overheatTemp
 t.criticalOverheat=(t.temp??ambient)>=spec.criticalOverheatTemp
 if(t.temp>spec.overheatTemp){
  const hotFrac=clamp((t.temp-spec.overheatTemp)/Math.max(1,spec.maxCoolantTemp-spec.overheatTemp),0,1)
  t.thermalDerate=Math.max(.42,1-.58*hotFrac)
 }else{
  t.thermalDerate=1
 }
 t.maintenanceStatus=getMaintenanceStatus(t).status
}
// Individual engine oil replacement: refills fresh oil & resets oil interval without repairing unrelated systems.
export function replaceEngineOil(t){
 const spec=getSpec(t.v)
 const cap=t.oilCap||spec.oilCap
 t.oil=cap
 t.oilQuality=100
 t.oilTemp=ambient
 t.oilViscosity=1.36
 t.oilLevelLow=false
 t.lubeDerate=1
 t.kmSinceOilService=0
 t.hoursSinceOilService=0
 t.maintenanceStatus=getMaintenanceStatus(t).status
}
export function getMaintenanceStatus(t){
 const spec=getSpec(t.v)
 const coolCap=t.coolantCap||spec.coolantCap
 const oilCap=t.oilCap||spec.oilCap
 const coolPct=Math.round(clamp((t.coolant??coolCap)/coolCap,0,1)*100)
 const oilPct=Math.round(clamp((t.oil??oilCap)/oilCap,0,1)*100)
 const oilQual=Math.round(clamp(t.oilQuality??100,0,100))
 const enginePct=Math.round(clamp(1-(t.engineWear||0),0,1)*100)
 const clutchPct=Math.round(clamp(1-(t.clutchWear||0),0,1)*100)
 const gearboxPct=Math.round(clamp(1-(t.gearboxWear||0),0,1)*100)
 const brakePct=Math.round(clamp(t.brakeWear??100,0,100))
 const tyrePct=Math.round(clamp(t.tyreWear??100,0,100))
 const batPct=Math.round(clamp(t.batCharge??100,0,100))
 const hasPuncture=(t.tyres||[]).some(row=>row.some(ty=>ty.punctured))
 const warnings=[]
 if(t.overheating||t.criticalOverheat)warnings.push('Overheating')
 if(t.coolantLow||coolPct<spec.coolantLowFrac*100)warnings.push('Low coolant')
 if(t.oilLow)warnings.push('Low oil pressure')
 if(t.oilLevelLow||oilPct<spec.oilLowFrac*100)warnings.push('Low oil level')
 if(oilQual<25)warnings.push('Degraded oil')
 if(t.batDead||t.batLow)warnings.push('Low battery')
 if(isFailureActive(t,'batteryDeterioration'))warnings.push('Battery deterioration')
 if(t.altFault||isFailureActive(t,'alternatorFailure'))warnings.push('Alternator fault')
 if(isFailureActive(t,'starterFailure'))warnings.push('Starter motor failure')
 if(isFailureActive(t,'coolantLeak'))warnings.push('Coolant leak')
 if(isFailureActive(t,'fuelLeak'))warnings.push('Fuel leak')
 if(isFailureActive(t,'radiatorFanFailure'))warnings.push('Radiator fan failure')
 if(isFailureActive(t,'engineDeterioration'))warnings.push('Engine deterioration')
 if(t.engineSeized)warnings.push('Engine seized')
 else if(isFailureActive(t,'engineBreakdown'))warnings.push('Engine breakdown')
 if(isFailureActive(t,'turboFailure'))warnings.push('Turbo failure')
 if(isFailureActive(t,'clutchSlip'))warnings.push('Clutch slip')
 if(isFailureActive(t,'gearboxFailure'))warnings.push('Gearbox failure')
 if(isFailureActive(t,'airCompressorFailure'))warnings.push('Air compressor failure')
 if(isFailureActive(t,'primaryBrakeLeak'))warnings.push('Primary brake leak')
 if(isFailureActive(t,'secondaryBrakeLeak'))warnings.push('Secondary brake leak')
 if(isFailureActive(t,'brakeDeterioration'))warnings.push('Brake deterioration')
 if(isFailureActive(t,'shockAbsorberFailure'))warnings.push('Shock absorber failure')
 if(isFailureActive(t,'springFailure'))warnings.push('Spring failure')
 if(isFailureActive(t,'liftAxleAirLeak'))warnings.push('Lift-axle air leak')
 if(!t.v&&(t.liftAirLow||(t.liftAir??8.5)<2.5))warnings.push('Low suspension air pressure')
 if(!t.v&&(t.lift||0)<=.02&&(t.liftAir??8.5)<(spec.liftAirSupportZeroBar??1.5))warnings.push('Lift axle unsupported')
 if(hasPuncture||isFailureActive(t,'tyrePuncture')||tyrePct<25)warnings.push('Tyre service')
 if(brakePct<25||(t.airLeak||0)>0)warnings.push('Brake service')
 if(enginePct<65)warnings.push('Engine wear')
 const kmSrv=t.kmSinceService||0,hrSrv=t.hoursSinceService||0
 const kmOil=t.kmSinceOilService||0,hrOil=t.hoursSinceOilService||0
 const overdue=kmSrv>=spec.serviceIntervalKm||hrSrv>=spec.serviceIntervalHours||kmOil>=spec.oilIntervalKm||hrOil>=spec.oilIntervalHours
 const due=!overdue&&(kmSrv>=spec.serviceIntervalKm*.85||hrSrv>=spec.serviceIntervalHours*.85||kmOil>=spec.oilIntervalKm*.85||hrOil>=spec.oilIntervalHours*.85)
 const status=warnings.length?'WARN':overdue?'OVERDUE':due?'DUE':'OK'
 return {
  status,warnings,activeFailures:getActiveFailures(t),
  components:{engine:enginePct,oil:Math.min(oilPct,oilQual),coolant:coolPct,battery:batPct,brakes:brakePct,tyres:hasPuncture?0:tyrePct,clutch:clutchPct,gearbox:gearboxPct},
  operatingHours:t.operatingHours||0,odometerKm:t.odometerKm||0,
  kmSinceService:kmSrv,hoursSinceService:hrSrv,
  kmSinceOilService:kmOil,hoursSinceOilService:hrOil
 }
}
export {setBatteryTimeScale}
export function serviceTruck(t){
 t.tyreWear=100;t.brakeWear=100;t.brakeTemp=ambient;t.brakeFade=1;t.brakeFailure=false
 t.clutchWear=0;t.clutchTemp=ambient;t.gearboxWear=0;t.engineWear=0;t.airLeak=0
 t.engineSeized=false;t.overRevDownshiftTimer=0;t.downshiftJerk=0;t.downshiftJerkStrength=0
 t.airPrimary=t.airSecondary=t.air=t.v?8.4:8.2;t.airLow=t.lowAirWarning=false
 t.airPrimaryLow=t.airSecondaryLow=t.emergencySpringBrake=false
 if(!t.v){t.liftAir=8.5;t.liftAirLow=false;t.liftDropActive=false;t.liftPassiveLowering=false;t.liftAutoRaiseBlocked=false}
 refillCoolant(t)
 t.temp=Math.min(t.temp,86);t.engineTemp=Math.min(t.engineTemp??ambient,92);t.overheating=false;t.criticalOverheat=false;t.thermalDerate=1
 replaceEngineOil(t)
 t.kmSinceService=0;t.hoursSinceService=0
 repairAllFailures(t)
 if(Array.isArray(t._autoFailureEvents))t._autoFailureEvents.length=0
 repairTyres(t)
 serviceElectricalState(t)
 resetFluidSystems(t)
 t.dirt=0
 t.maintenanceStatus=getMaintenanceStatus(t).status
}

export const fuelText=t=>t.fuel===0?'0':t.fuel<.005?'<0.01':String(+t.fuel.toFixed(2))
export const temperature=t=>Math.round(t.temp)+' °C'
export const engineTemperature=t=>Math.round(typeof t?.engineTemp==='number'&&Number.isFinite(t.engineTemp)?t.engineTemp:(t?.temp??ambient))+' °C'
export function formatWorldTime(minutes){
 const m=((Math.floor(typeof minutes==='number'&&Number.isFinite(minutes)?minutes:14*60+35))%1440+1440)%1440
 const hh=String(Math.floor(m/60)).padStart(2,'0')
 const mm=String(m%60).padStart(2,'0')
 return hh+':'+mm
}
