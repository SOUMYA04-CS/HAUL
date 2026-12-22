// Radians, metres and seconds. The gate is a top-hung plate, inclined
// towards the nose when latched against the sloping ends of the bed.
export const gateRake=.446,gateLength=1.79,maxTip=.82
const {abs,min,max,sin,cos,atan}=Math

export function resetTipper(t){
 t.tip=t.tipGoal=t.gateOpen=t.gateSpeed=0
 t.gateAngle=gateRake
 t.gateMoving=false
}

export function advanceTipper(t,dt){
 const running=t.ignition==='running'
 if(running){
  const delta=t.tipGoal-t.tip
  const step=Math.sign(delta)*min(abs(delta),.24*dt)
  t.tip=abs(delta)<=.24*dt?t.tipGoal:t.tip+step
  t.pitchVel+=step*1.4
 }

 // Integrate in world space. Positive angles put the bottom edge forward.
 // Opening is measured relative to the bed, including its closed rake.
 const pitch=t.pitch+(t.ride?.p||0)+atan(t.grade||0)
 const closed=pitch+t.tip+gateRake
 // The latch linkage takes up the slack over the last part of the descent.
 const clearance=max(0,t.tip-.012)
 const limit=min(1.62,3.8*clearance*(1-Math.exp(-clearance/.017)))
 if(!limit){
  t.gateOpen=t.gateSpeed=0
  t.gateAngle=closed
  t.gateMoving=false
  return
 }
 const a=t.ignition==='running'?t.acc:0
 const angle=t.gateAngle
 // Uniform plate about its top edge, I=m*L²/3. Include longitudinal
 // acceleration and viscous hinge drag. Run only on the fixed physics clock.
 const torque=9.81*sin(angle)+a*cos(angle)
 t.gateSpeed+=dt*(-1.5*torque/gateLength-3.1*t.gateSpeed)
 t.gateAngle+=dt*t.gateSpeed
 const opening=closed-t.gateAngle
 t.gateOpen=min(limit,max(0,opening))
 if(t.gateOpen!==opening){
  t.gateAngle=closed-t.gateOpen
  t.gateSpeed=0
 }
 // Keep rendering until the free gate has settled, even with the ram stopped.
 t.gateMoving=t.gateOpen===opening&&(abs(t.gateSpeed)>.0005||abs(torque)>.005)
}
