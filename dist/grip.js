// Nonlinear single-track model. Positive lateral velocity and yaw rate
// point right. The truck's position is at the rear bogie, forces act at CG.
const {abs,atan2,sin,cos,tanh,max,min,sqrt}=Math
function tyre(slip,load,mu,stiffness,longitudinal){
 const capacity=mu*load
 const lateral=sqrt(max(0,capacity**2-longitudinal**2))
 return lateral*tanh(slip*stiffness)*(1-.17*min(1,max(0,abs(slip)-.2)*1.65))
}

// Compute driven-wheel traction and turning resistance for open vs locked differentials
// using individual driven-wheel unloading, tyre pressure/punctures, and mud/roughness.
export function diffBehaviour(t,drive){
 const a=abs(t.speed),steerRatio=min(1,abs(t.angle)/.56)
 const drivenStart=t.v?2:3,axleCount=t.axes?t.axes.length:(t.v?4:5)
 const mudBase=max(0,min(1,t.mud||0))
 const roughFactor=((t.ride?.activity||0)>.2)?.16:0
 const lateralTransfer=min(.42,abs(t.ay||0)/14)
 const latDir=Math.sign(t.ay||0)
 const latL=1+latDir*lateralTransfer
 const latR=1-latDir*lateralTransfer

 let leftSum=0,rightSum=0,count=0
 for(let i=drivenStart;i<axleCount;i++){
  if(!t.v&&i===2&&(t.lift||0)>.02)continue
  const wL=t.ride?.w?.[i*2],wR=t.ride?.w?.[i*2+1]
  const hDiff=((wL?.y||0)-(wR?.y||0))*3.4
  const loadL=max(.15,min(1.45,latL+hDiff))
  const loadR=max(.15,min(1.45,latR-hDiff))

  const row=t.tyres?.[i]
  const pairGrip=indices=>{
   if(!row||!row.length)return 1
   let s=0,n=0
   for(const j of indices){
    const ty=row[j];if(!ty)continue
    const pRatio=max(.2,min(1.08,(ty.bar??ty.cold??8)/(ty.cold||8)))
    s+=ty.punctured?.42*pRatio:max(.55,min(1,pRatio))
    n++
   }
   return n?s/n:1
  }
  const tyreL=pairGrip([0,1])
  const tyreR=pairGrip([2,3])

  const mudL=wL?.mud??mudBase
  const mudR=wR?.mud??mudBase
  const surfL=max(.28,1-mudL*.52-roughFactor)
  const surfR=max(.28,1-mudR*.52-roughFactor)

  leftSum+=loadL*tyreL*surfL
  rightSum+=loadR*tyreR*surfR
  count++
 }
 const n=max(1,count)
 const leftGrip=min(1.45,leftSum/n)
 const rightGrip=min(1.45,rightSum/n)

 if(t.diffLock){
  // Locked differential delivers combined traction from both sides, but creates steering scrub
  const lockFrac=max(.25,min(1,(leftGrip+rightGrip)*.5))
  t.diffTraction={left:leftGrip,right:rightGrip,total:lockFrac}
  const scrubLoss=steerRatio*t.mass*(a>.4?.28:.16)
  return {effectiveDrive:drive*lockFrac,turningDrag:scrubLoss,yawOppose:steerRatio*(a>2?1:a/2),leftGrip,rightGrip,tractionFrac:lockFrac}
 }
 // Open differential is limited by the weakest side (spinning wheel caps torque to both sides)
 const openFrac=max(.20,min(1,min(leftGrip,rightGrip)))
 t.diffTraction={left:leftGrip,right:rightGrip,total:openFrac}
 return {effectiveDrive:drive*openFrac,turningDrag:0,yawOppose:0,leftGrip,rightGrip,tractionFrac:openFrac}
}

export function grip(t,drive,brake,dt){
 const u=t.speed,a=abs(u),L=t.wheelbase,b=L*t.load,f=L-b
 const w=max(0,min(1,(u-2.5)/3.5))
 const flatSteerBias=t.rolled?0:max(-2.5,min(2.5,t.flatSteerBias||0))
 const flatYawTorque=a>.2&&flatSteerBias?(u>=0?1:-1)*flatSteerBias*min(1,a/10)*.09:0
 const rate=u*Math.tan(t.angle)/L
 let r=rate+(1-w)*flatYawTorque*.35,side=b*r,ay=u*r,loss=0,frontSlip=0,rearSlip=0
 const diff=diffBehaviour(t,drive)
 if(w>0){
  const axleF=min(.72,max(.21,t.load-(diff.effectiveDrive-brake)*t.cg/(t.mass*9.81*L)))
  const axleR=1-axleF
  const liftContact=t.rolled?0:max(0.82,1-min(0.18,(t.innerLift||0)*0.65))
  const mu=(t.ride?.65:.76)*liftContact
  const oldR=t.yawRate,oldV=t.sideSpeed
  frontSlip=t.angle-atan2(oldV+f*oldR,a)
  rearSlip=-atan2(oldV-b*oldR,a)
  const brakeBias=t.load+.055
  const hasSplit=t.frontBrakeForce!=null&&t.rearBrakeForce!=null&&(t.frontBrakeForce+t.rearBrakeForce)>0
  const frontBrake=hasSplit?t.frontBrakeForce:brake*brakeBias
  const rearBrake=hasSplit?t.rearBrakeForce:brake*(1-brakeBias)
  const front=tyre(frontSlip,9.81*axleF,mu*.96,t.v?9.2:8.6,frontBrake/t.mass)
  const rear=tyre(rearSlip,9.81*axleR,mu,11.4,(diff.effectiveDrive-rearBrake)/t.mass)
  const lateral=front*cos(t.angle)+rear
  const inertia=L*L*.33
  const lockYawResist=t.diffLock?-Math.sign(u*t.angle)*diff.yawOppose*(.68+.32*min(1,a/12)):0
  const yawAccel=(f*front*cos(t.angle)-b*rear)/inertia-.26*oldR+lockYawResist+flatYawTorque
  r+=(oldR+yawAccel*dt-r)*w
  const lateralAccel=lateral-u*oldR-.18*oldV
  side+=(oldV+dt*lateralAccel-side)*w
  ay+=(lateral-ay)*w
  loss=w*(max(0,front*sin(t.angle))+.1*abs(oldV)+max(0,-oldV*oldR))
 }else if(t.diffLock&&a>.05&&abs(t.angle)>.02){
  r*=.82
  side=b*r
 }
 t.yawRate=r;t.sideSpeed=side;t.ay=ay
 t.frontSlip=frontSlip;t.rearSlip=rearSlip
 t.slip=w>.7&&abs(rearSlip)>.11&&abs(rearSlip)>abs(frontSlip)*.84?'Oversteer':
  w>.7&&abs(frontSlip)>.13&&abs(frontSlip)>abs(rearSlip)*1.1?'Understeer':''
 t.curve=a>.01?r/u:Math.tan(t.angle)/L
 t.radius=abs(t.curve)>.00001?1/abs(t.curve):Infinity
 return {drift:side-b*r,loss,effectiveDrive:diff.effectiveDrive,turningDrag:diff.turningDrag}
}
export function settleGrip(t){
 t.yawRate=t.sideSpeed=t.frontSlip=t.rearSlip=t.ay=t.curve=t.rotation=0
 t.radius=Infinity;t.slip=''
}
