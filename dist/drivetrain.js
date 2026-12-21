// Redline road speeds (km/h) in each forward gear. Gameplay tuning.
export const gears=v=>v?volvo:eicher
const eicher=[14,22,33,46,61,77,94,110,124],volvo=[13,19,26,34,43,53,64,76,89,103,118,134]
export const gearFor=(v,km)=>gears(v).findIndex(limit=>km<=limit*.94)+1||gears(v).length
export const displayGear=t=>t.ignition!=='running'?'P':t.dir<0?'R':!t.gear?'N':'M'+t.gear
export function shiftGear(t,delta){
 if(t.ignition!=='running')return 'Start the engine first'
 if(t.dir<0)return 'Select forward first'
 let next=t.gear+delta,limits=gears(t.v)
 if(next<0)return 'Stop and select reverse'
 if(next>limits.length)return 'Top gear'
 if(next&&Math.abs(t.speed)*3.6>limits[next-1]*1.035)return 'Too fast for M'+next
 t.gear=next;t.shift=t.v?.19:.24
 return ''
}
export function powertrain(t,km,dt){
 const idle=t.v?585:695,red=t.v?2100:2250
 const limit=t.dir<0?14:gears(t.v)[t.gear-1]
 t.shift=Math.max(0,t.shift-dt)
 const frac=limit?km/limit:0
 t.rev=frac
 const connected=limit&&t.shift===0
 const target=connected?Math.max(idle+t.pedal*300,frac*red):idle+t.pedal*(red-idle)*(t.shift?.28:1)
 t.rpm+=(Math.min(red*1.04,target)-t.rpm)*(1-Math.exp(-dt*9))
 if(!connected)return 0
 const torque=Math.min(1,.32+frac*1.65)
 const launch=t.gear<3||t.dir<0?1:torque
 const pull=Math.min(t.traction,t.power*.9/Math.max(1,limit/3.6*.66,km/3.6))
 return t.pedal*pull*launch*Math.max(0,Math.min(1,(limit-km)/1.45))
}

