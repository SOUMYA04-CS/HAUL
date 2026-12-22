import {T,mat,canvas,decal,both,pi,box,group} from './parts.js'
function glow(color){
 let m=canvas(96,96,(c,w)=>{
  let a=c.createRadialGradient(48,48,0,48,48,48)
  for(let [d,k] of [[0,.95],[.12,.61],[.29,.27],[.54,.087],[1,0]])a.addColorStop(d,'rgba('+color+','+k+')')
  c.fillStyle=a;c.fillRect(0,0,w,w)
 })
 m.visible=false
 return m
}
function bulb(off,on,lit,power){
 let m=mat(off,.28,.38)
 m.userData={off,on,lit,power}
 return m
}
function power(m,active,scale=1){
 let a=m.userData
 m.color.setHex(active?a.on:a.off)
 m.emissive.setHex(active?a.lit:0)
 m.emissiveIntensity=active?a.power*scale:0
}
export function lamps(t){
 let warm=t.v?0xe5f6ff:0xffe6ad
 t.headlights=false;t.signal=0;t.phase=0;t.turned=false
 t.headGlass=bulb(0x8396a3,warm,warm,2.3)
 // Keep the cover clear while the lamps behind it light up.
 Object.assign(t.headGlass,{transparent:true,opacity:.24,depthWrite:false,roughness:.095,metalness:.08})
 if(!t.v){
  t.headGlass.userData.power=.08
  t.headReflector=bulb(0xd4dadf,0xffefd0,warm,1.35)
  t.headEmitter=bulb(0xfff6da,0xfff8e2,warm,3)
 }else if(t.fmx){
  t.headGlass.userData.power=.15
  t.headReflector=bulb(0xc0cbd1,warm,warm,2.5)
 }
 t.fogGlass=bulb(t.v?0x758695:0x20242a,0xffecbf,0xffe1a1,1.1)
 t.drl=bulb(0xb0bdc8,0xe9faff,0xe1f6ff,1.65)
 t.tail=bulb(0x87131a,0xf52816,0xc80905,.52)
 t.flash={};t.blinkGlow={};t.glow=glow(t.v?'201,233,255':'255,220,148')
 for(let s of both){
  t.flash[s]=bulb(0xb1550c,0xffa900,0xff7100,1.38)
  t.blinkGlow[s]=glow('255,149,24')
 }
}
export function halos(t,p,cab=p){
 for(let s of both){
  if(t.fmx){
   decal(cab,t.glow,s*1.034,.90,.057,.69,.58,pi-s*.50)
   decal(cab,t.blinkGlow[s],s*1.08,1.176,.094,.42,.34,pi-s*.50)
   decal(cab,t.blinkGlow[s],s*1.268,1.065,.557,.34,.27,s*pi/2)
  }else if(t.v){
   decal(p,t.glow,s*1.088,1.064,-.213,.822,.748,pi)
   decal(p,t.blinkGlow[s],s*1.097,1.192,-.21,.574,.478,pi)
   decal(p,t.blinkGlow[s],s*1.278,1.147,.273,.413,.363,s*pi/2)
  }else{
   decal(p,t.glow,s*1.006,.803,-.109,.822,.748,pi)
   decal(p,t.blinkGlow[s],s*1.151,.778,-.074,.342,.293,pi-s*.58)
  }
  decal(p,t.blinkGlow[s],s*1.036,.919,t.L-.007,.61,.54)
  // Side repeater on the underrun guard.
  let mid=(t.axes[1]+t.axes[2])/2
  box(p,t.flash[s],s*1.247,.836,mid,.022,.061,.165,.01)
  decal(p,t.blinkGlow[s],s*1.266,.836,mid,.426,.297,s*pi/2)
 }
}
export function changeSignal(t,n){
 t.signal=t.signal===n?0:n
 t.phase=performance.now()
 t.turned=false
}
export function selfCancel(t){
 if(Math.abs(t.signal)!==1)return
 if(t.steer*t.signal>.38&&Math.abs(t.speed)>.55)t.turned=true
 if(t.turned&&t.steer*t.signal<.07)changeSignal(t,t.signal)
}
export function syncLights(t,now){
 const bus=t.batDead?0:(t.busPower??1)
 const hl=!!t.headlights&&bus>0
 const blink=!!t.signal&&bus>0&&(now-t.phase)%760<380
 const bit=(hl?4:0)+(blink&&t.signal!==1?1:0)+(blink&&t.signal!==-1?2:0)
 const dimQ=Math.round(bus*20)
 if(t.flags===bit&&t._lightDim===dimQ)return false
 t.flags=bit;t._lightDim=dimQ
 for(let m of [t.headGlass,t.fogGlass,t.drl,t.tail])power(m,hl,bus)
 if(t.headEmitter)power(t.headEmitter,hl,bus)
 if(t.headReflector)power(t.headReflector,hl,bus)
 t.glow.visible=hl
 if('opacity' in t.glow)t.glow.opacity=bus
 for(let s of both){
  let state=!!(bit&(s<0?1:2))
  power(t.flash[s],state,bus);t.blinkGlow[s].visible=state
 }
 return true
}
// Optical footprint on the existing white surface, projected from each lens.
export function beams(ctx,trucks,at){
 if(!trucks?.some(t=>t.headlights&&!t.batDead))return
 let w=ctx.canvas.width,h=ctx.canvas.height
 ctx.save()
 let g=ctx.createLinearGradient(0,0,0,h)
 g.addColorStop(0,'rgba(105,129,159,.16)');g.addColorStop(1,'rgba(99,124,152,.29)')
 ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
 for(let t of trucks){
  const bus=t.batDead?0:(t.busPower??1)
  if(!t.headlights||bus<=0)continue
  let cs=Math.cos(t.yaw),sn=Math.sin(t.yaw)
  function project(u,d){
   return at(t.x+cs*u-sn*(t.rear+d),.014,t.z-sn*u-cs*(t.rear+d))
  }
  let reach=Math.min(31,1/Math.max(.03,1/29-(t.pitch+t.dip)*.65))
  for(let s of both)for(let j=1;j<=20;j++){
   let f=j/20,alpha=(1.2-f)*.105*bus,points=[]
   for(let i=0;i<=38;i++){
    let r=i*Math.PI*2/38,d=.69+reach*(.44+Math.cos(r)*f*.43)
    let pt=project(s*(1.012+d*.064)+Math.sin(r)*(.42+d*.33)*f,d)
    if(pt)points.push(pt)
   }
   if(points.length<3)continue
   ctx.fillStyle='rgba('+(t.v?'233,247,255,':'255,245,218,')+alpha+')'
   ctx.beginPath();ctx.moveTo(points[0][0],points[0][1])
   for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1])
   ctx.closePath();ctx.fill()
  }
 }
 ctx.restore()
}
