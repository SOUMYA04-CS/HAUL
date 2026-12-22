import {initBrakes} from './brakes.js'

// Gameplay estimates, not tyre inflation guidance. Rows run front to back.
// Looking forward, a dual row reads left outer, left inner, right inner, right outer.
const ambient=32
export function instruments(v){
 const tyres=Array.from({length:v?4:5},(_,axle)=>{
  const cold=axle<2?(v?8.4:8.2):(v?7.9:7.7)
  return Array.from({length:axle<2?2:4},()=>({cold,bar:cold,temp:ambient,punctured:false}))
 })
 return {fuel:30,fuelCap:v?315:350,kmpl:v?2.75:4,idleBurn:(v?3.5:2.5)/3600,
  temp:ambient,overheating:false,...initBrakes(v),tyres,sensorTime:0,
  // Dual 12 V Exide batteries in series (24 V system) + alternator
  bat1:12.6,bat2:12.6,battery:25.2,batCharge:100,altAmps:0,loadAmps:0,alternator:false,
  // Engine oil pressure (bar) & tyre life remaining (%)
  oilBar:0,oilLow:false,tyreWear:100}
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
 return Math.max(idle,speed/(1000*t.kmpl)*Math.max(.25,factor))
}

export function updateInstruments(t,dt,speed,ax){
 const running=t.ignition==='running'&&t.fuel>0
 const burn=fuelRate(t,speed,ax)*dt
 t.fuel=Math.max(0,Math.min(t.fuelCap,t.fuel-burn))
 const load=t.mass/(t.v?23800:30200)
 const lugHeat=(t.lugging||0)*12+(t.engineWear||0)*18
 const target=running?88+16*(t.engineLoad??t.pedal)+(t.v?0:2)+Math.max(0,load-1)*8+lugHeat-Math.min(6,speed*.25):ambient
 t.temp+=(target-t.temp)*dt*(running?(t.temp<80?.018:.012):.008)
 t.overheating=t.temp>=104
 // Dual-circuit brake air pressure is managed by dist/brakes.js.
 // Engine oil pressure (0 bar off, ~1.9–2.4 bar idle, ~5.2 bar high RPM, thins when hot)
 const rpmFrac=Math.max(0,Math.min(1,(t.rpm||0)/(t.v?2100:2250)))
 const heatThin=t.temp>98?Math.max(.72,1-(t.temp-98)*.025):1
 const oilTarget=running?(1.95+rpmFrac*3.25)*heatThin:0
 t.oilBar+=(oilTarget-(t.oilBar||0))*Math.min(1,dt*4.5)
 t.oilLow=running&&t.oilBar<1.2
 // Electrical load (amps) & dual Exide 12 V battery bank (24 V series) + alternator
 const loadAmps=(t.headlights?14:0)+(t.domeLight?2.5:0)+((t.signal||0)?3.2:0)+((t.fanSpeed||0)*2.2)+((t.wiperMode||0)?3.5:0)+(t.ignition!=='off'?.8:0)
 t.loadAmps=loadAmps
 t.alternator=running
 const altOut=running?(18+rpmFrac*52)*Math.max(.15,Math.min(1,(100-(t.batCharge??100))*.08+.3)):0
 t.altAmps=running?Math.max(loadAmps,altOut):0
 const netAmps=t.altAmps-loadAmps
 // Scaled for responsive sim feedback (leaving headlights on while parked visibly drains SoC)
 t.batCharge=Math.max(0,Math.min(100,(t.batCharge??100)+netAmps*dt*.018))
 const restCell=11.4+(t.batCharge/100)*1.3
 const chargeBoost=running?1.4:-(loadAmps*.028)
 const cell=Math.max(9.8,Math.min(14.2,restCell+chargeBoost))
 t.bat1=cell;t.bat2=Math.max(9.8,cell-.05);t.battery=t.bat1+t.bat2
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
  const contact=i===2&&!t.v&&t.lift>0?0:1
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
}
export function refuelTruck(t,liters){
 t.fuel=Math.max(0,Math.min(t.fuelCap,(t.fuel||0)+liters))
 if(t.ignition==='empty'&&t.fuel>0)t.ignition='off'
}
export function chargeBatteries(t){
 t.batCharge=100;t.bat1=12.7;t.bat2=12.65;t.battery=t.bat1+t.bat2
}
export function serviceTruck(t){
 t.tyreWear=100;t.brakeWear=100;t.brakeTemp=ambient;t.brakeFade=1;t.brakeFailure=false
 t.clutchWear=0;t.clutchTemp=ambient;t.gearboxWear=0;t.engineWear=0;t.airLeak=0
 t.airPrimary=t.airSecondary=t.air=t.v?8.4:8.2;t.airLow=t.lowAirWarning=false
 t.temp=Math.min(t.temp,86);t.overheating=false
 repairTyres(t)
 chargeBatteries(t)
}

export const fuelText=t=>t.fuel===0?'0':t.fuel<.005?'<0.01':String(+t.fuel.toFixed(2))
export const temperature=t=>Math.round(t.temp)+' °C'
