// Gameplay estimates, not tyre inflation guidance. Rows run front to back.
// Looking forward, a dual row reads left outer, left inner, right inner, right outer.
const ambient=32
export function instruments(v){
 const tyres=Array.from({length:v?4:5},(_,axle)=>{
  const cold=axle<2?(v?8.4:8.2):(v?7.9:7.7)
  return Array.from({length:axle<2?2:4},()=>({cold,bar:cold,temp:ambient}))
 })
 return {fuel:30,fuelCap:v?315:350,kmpl:v?2.75:4,idleBurn:(v?3.5:2.5)/3600,
  temp:ambient,air:v?8.4:8.2,tyres,sensorTime:0}
}

// Litres per second. The cruise baseline already includes engine overhead.
// Idle is a floor, not an extra distance charge. Engine braking cuts injection.
export function fuelRate(t,speed,acceleration){
 if(t.ignition!=='running'||t.fuel<=0)return 0
 const rev=Math.max(0,t.rpm/(t.v?2100:2250))
 const idle=t.idleBurn*(1+Math.max(0,rev-.32)*1.65)
 if(!t.gear||t.shift>0)return idle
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
 const target=running?88+16*t.pedal+(t.v?0:2)-Math.min(6,speed*.25):ambient
 t.temp+=(target-t.temp)*dt*(running?(t.temp<80?.018:.012):.008)
 const charge=running?(.24+.28*t.rev)*Math.max(0,9.4-t.air)/3:-.003
 t.air=Math.max(0,Math.min(10,t.air+(charge-t.brake*.95)*dt))
 // Thermal response is slow. Update individual tyres at 4 Hz rather than 120.
 t.sensorTime+=dt
 if(t.sensorTime<.25)return
 const step=t.sensorTime;t.sensorTime=0
 for(const [i,row] of t.tyres.entries()){
  const contact=i===2&&!t.v&&t.lift>0?0:1
  const load=t.mass/(t.v?23800:30200)
  for(const [j,tyre] of row.entries()){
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

export const fuelText=t=>t.fuel===0?'0':t.fuel<.005?'<0.01':String(+t.fuel.toFixed(2))
export const temperature=t=>Math.round(t.temp)+' °C'
