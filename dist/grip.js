// Nonlinear single-track model. Positive lateral velocity and yaw rate
// point right. The truck's position is at the rear bogie, forces act at CG.
const {abs,atan2,sin,cos,tanh,max,min,sqrt}=Math
function tyre(slip,load,mu,stiffness,longitudinal){
 const capacity=mu*load
 const lateral=sqrt(max(0,capacity**2-longitudinal**2))
 return lateral*tanh(slip*stiffness)*(1-.17*min(1,max(0,abs(slip)-.2)*1.65))
}
export function grip(t,drive,brake,dt){
 const u=t.speed,a=abs(u),L=t.wheelbase,b=L*t.load,f=L-b
 const w=max(0,min(1,(u-2.5)/3.5))
 const rate=u*Math.tan(t.angle)/L
 let r=rate,side=b*r,ay=u*r,loss=0,frontSlip=0,rearSlip=0
 if(w>0){
  const axleF=min(.72,max(.21,t.load-(drive-brake)*t.cg/(t.mass*9.81*L)))
  const axleR=1-axleF,mu=t.ride?.65:.76
  const oldR=t.yawRate,oldV=t.sideSpeed
  frontSlip=t.angle-atan2(oldV+f*oldR,a)
  rearSlip=-atan2(oldV-b*oldR,a)
  const brakeBias=t.load+.055
  const front=tyre(frontSlip,9.81*axleF,mu*.96,t.v?9.2:8.6,brake*brakeBias/t.mass)
  const rear=tyre(rearSlip,9.81*axleR,mu,11.4,(drive-brake*(1-brakeBias))/t.mass)
  const lateral=front*cos(t.angle)+rear
  const inertia=L*L*.33
  const yawAccel=(f*front*cos(t.angle)-b*rear)/inertia-.26*oldR
  r+=(oldR+yawAccel*dt-r)*w
  const lateralAccel=lateral-u*oldR-.18*oldV
  side+=(oldV+dt*lateralAccel-side)*w
  ay+=(lateral-ay)*w
  loss=w*(max(0,front*sin(t.angle))+.1*abs(oldV)+max(0,-oldV*oldR))
 }
 t.yawRate=r;t.sideSpeed=side;t.ay=ay
 t.frontSlip=frontSlip;t.rearSlip=rearSlip
 t.slip=w>.7&&abs(rearSlip)>.11&&abs(rearSlip)>abs(frontSlip)*.84?'Oversteer':
  w>.7&&abs(frontSlip)>.13&&abs(frontSlip)>abs(rearSlip)*1.1?'Understeer':''
 t.curve=a>.01?r/u:Math.tan(t.angle)/L
 t.radius=abs(t.curve)>.00001?1/abs(t.curve):Infinity
 return {drift:side-b*r,loss}
}
export function settleGrip(t){
 t.yawRate=t.sideSpeed=t.frontSlip=t.rearSlip=t.ay=t.curve=t.rotation=0
 t.radius=Infinity;t.slip=''
}
