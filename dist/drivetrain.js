// Redline road speeds (km/h) in each forward gear. Gameplay tuning.
export const gears=v=>v?volvo:eicher
const eicher=[14,22,33,46,61,77,94,110,124],volvo=[13,19,26,34,43,53,64,76,89,103,118,134]
export const gearFor=(v,km)=>gears(v).findIndex(limit=>km<=limit*.94)+1||gears(v).length
export const displayGear=t=>t.ignition!=='running'?'P':!t.gear?'N':t.dir<0?'R':'M'+t.gear
export function shiftGear(t,delta){
 if(t.ignition!=='running')return 'Start the engine first'
 if(t.dir<0)return 'Select forward first'
 const km=Math.abs(t.speed)*3.6,limits=gears(t.v)
 // Re-engaging upward from neutral while moving picks a matching gear automatically.
 if(!t.gear&&delta>0&&km>1){
  t.gear=gearFor(t.v,km);t.shift=t.v?.19:.24
  return ''
 }
 let next=t.gear+delta
 if(next<0)return 'Stop and select reverse'
 if(next>limits.length)return 'Top gear'
 if(next&&km>limits[next-1]*1.035){
  if(delta<0){
   t.engineBrake=1.8
   t.engineBrakeGear=next
   return 'Too fast for M'+next+' · Engine braking'
  }
  return 'Too fast for M'+next
 }
 t.engineBrake=0
 t.gear=next;t.shift=t.v?.19:.24
 return ''
}
export function neutralGear(t){
 if(t.ignition!=='running')return 'Start the engine first'
 const km=Math.abs(t.speed)*3.6
 if(!t.gear){
  if(t.dir<0){
   if(km>.07)return 'Stop before selecting reverse'
   t.gear=1
  }else{
   t.gear=km>1?gearFor(t.v,km):1
  }
  t.shift=t.v?.19:.24
  return ''
 }
 t.gear=0;t.shift=t.v?.14:.18
 return ''
}
export function powertrain(t,km,dt){
 const idle=t.v?585:695,red=t.v?2100:2250
 const limit=!t.gear?0:t.dir<0?14:gears(t.v)[t.gear-1]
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
