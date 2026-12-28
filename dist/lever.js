import {T,group,box,cyl,tor,bake,decal,canvas,mat,steel,black,chrome,plastic} from './parts.js'
import {gears} from './drivetrain.js'
import {EICHER_COCKPIT_DZ} from './physics.js'

// Game H-pattern. The leftmost gate is reverse. Odd gears are forward.
// Each forward gear has a distinct slot, including the top gear on the Eicher.
export function gate(v,gear){
 const lanes=Math.ceil(gears(v).length/2)
 const column=gear<0?0:Math.ceil(gear/2)
 return {x:gear===0?0:.22*(column/lanes-.5),z:gear===0?0:gear%2?-.083:.083}
}
const selection=t=>t.ignition!=='running'||!t.gear?0:t.dir<0?-1:t.gear
const ease=u=>u<=0?0:u>=1?1:u*u*(3-2*u)

function pattern(v){
 const count=gears(v).length
 const m=canvas(384,256,(c,w,h)=>{
  c.fillStyle='#151b21';c.fillRect(0,0,w,h)
  c.lineWidth=7;c.strokeStyle='#bcc8ce';c.beginPath()
  c.moveTo(36,128);c.lineTo(w-36,128)
  c.font='bold 38px Arial';c.textAlign='center';c.textBaseline='middle'
  for(let n=-1;n<=count;n++){
   if(!n)continue
   const slot=gate(v,n),x=w/2+slot.x*(w-72)/.22,upper=slot.z<0
   c.moveTo(x,128);c.lineTo(x,upper?74:182)
   c.fillStyle=n<0?'#ff794b':'#f4f7fb'
   c.fillText(n<0?'R':String(n),x,upper?42:214)
  }
  c.stroke()
 })
 m.transparent=false;m.depthWrite=true
 return m
}

export function buildLever(t,cab){
 const base=group(cab,.045,2.083,1.235+(t.v?0:EICHER_COCKPIT_DZ))
 const length=t.v?.216:.246
 const boot=group(base)
 cyl(boot,black,0,0,0,.091,.023,'y',32)
 tor(boot,steel,0,.011,0,.084,.004,'y')
 bake(boot)
 const shaft=group(base)
 cyl(shaft,steel,0,length*.5,0,.016,length,'y',20)
 cyl(shaft,black,0,length-.047,0,.023,.056,'y',24)
 cyl(shaft,chrome,0,length-.061,0,.024,.008,'y',24)
 bake(shaft)
 // Independent folds let the gaiter flex while its lower edge stays seated (slate-blue ribbed boot on Eicher).
 const gaiterMat=t.v?black:mat(0x4b6a7d,.76,.03)
 const folds=Array.from({length:8},(_,i)=>cyl(base,gaiterMat,0,0,0,.078-i*.0068,.015,'y',24,.086-i*.0068))
 const handle=group(base)
 box(handle,black,0,0,0,.102,.084,.102,.03)
 box(handle,steel,0,.029,0,.098,.026,.088,.012)
 box(handle,plastic,0,.037,0,.091,.015,.08,.007)
 decal(handle,pattern(t.v),0,.045,0,.079,.06).rotation.x=-Math.PI/2
 bake(handle)
 handle.rotation.x=.24
 const up=new T.Vector3(0,1,0),axis=new T.Vector3()
 let key,x,z,fromX,fromZ,to,time,duration
 function place(){
  const y=Math.sqrt(length*length-x*x-z*z)
  handle.position.set(x,y,z)
  shaft.quaternion.setFromUnitVectors(up,axis.set(x,y,z).normalize())
  for(let i=0;i<folds.length;i++){
   const h=.015+i*.0125
   folds[i].position.set(x*h/y,h,z*h/y)
  }
 }
 function reset(){
  key=selection(t);to=gate(t.v,key);x=to.x;z=to.z
  time=duration=0;place()
 }
 function update(dt){
  if(!(dt>0))return
  const next=selection(t)
  if(next!==key){
   fromX=x;fromZ=z;key=next;to=gate(t.v,key)
   time=0;duration=t.shift>0?Math.max(.14,t.shift+dt):(t.v?.19:.24)
  }
  if(time>=duration)return
  time=Math.min(duration,time+dt)
  const u=time/duration
  // Leave the previous slot, cross the neutral channel, then engage.
  // Put a complete physics sample at each bend so the knob cannot
  // cut across the corner of the gate, even on the faster Volvo shift.
  const bend=fraction=>duration<6*dt?fraction:Math.round(duration*fraction/dt)*dt/duration
  const out=fromZ===0?0:bend(to.z===0?.5:.31)
  const enter=to.z===0?1:bend(fromZ===0?.5:.65)
  x=fromX+(to.x-fromX)*ease((u-out)/(enter-out))
  if(fromX===to.x)z=fromZ+(to.z-fromZ)*ease(u)
  else if(u<out)z=fromZ*(1-ease(u/out))
  else z=to.z===0?0:to.z*ease((u-enter)/(1-enter))
  if(time===duration){x=to.x;z=to.z}
  place()
 }
 reset()
 return {handle,shaft,reset,update,get moving(){return time<duration||key!==selection(t)}}
}
