import {T,mat,canvas,decal,both,pi,box,group} from './parts.js'
import {getCrankElectricalState} from './electrical.js'
function glow(color){
 let m=canvas(96,96,(c,w)=>{
  let a=c.createRadialGradient(48,48,0,48,48,48)
  for(let [d,k] of [[0,.74],[.10,.42],[.24,.15],[.46,.035],[1,0]])a.addColorStop(d,'rgba('+color+','+k+')')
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
export const HEADLIGHT_OFF=0
export const HEADLIGHT_LOW=1
export const HEADLIGHT_HIGH=2
// Neutral-white LED headlight palette (~5600K: natural white, no yellow or excessive blue)
export const LED_WHITE_HEX=0xf6f9ff
export const LED_BEAM_RGB='245,249,255'
export const HEADLIGHT_BEAM_SPECS=Object.freeze({
 0:Object.freeze({mode:0,label:'OFF',intensity:0,distance:0,angle:.52,penumbra:.55,targetZ:12,targetY:-.2,emitterScale:0,glowScale:0,amps:0}),
 1:Object.freeze({mode:1,label:'LOW',intensity:285,distance:44,angle:.58,penumbra:.64,targetZ:14,targetY:-.35,emitterScale:1.0,glowScale:1.0,amps:12.5}),
 2:Object.freeze({mode:2,label:'HIGH',intensity:560,distance:108,angle:.34,penumbra:.36,targetZ:44,targetY:.35,emitterScale:1.45,glowScale:1.25,amps:19.5})
})

export function getEffectiveHeadlightMode(t){
 if(!t)return 0
 if(t.highBeamFlash)return HEADLIGHT_HIGH
 if(t.headlights===false)return HEADLIGHT_OFF
 const m=t.headlightMode
 if(m===HEADLIGHT_HIGH)return HEADLIGHT_HIGH
 if(m===HEADLIGHT_LOW)return HEADLIGHT_LOW
 return t.headlights?HEADLIGHT_LOW:HEADLIGHT_OFF
}

export function setHeadlightMode(t,mode){
 if(!t)return 0
 const m=mode===HEADLIGHT_HIGH?HEADLIGHT_HIGH:mode===HEADLIGHT_LOW?HEADLIGHT_LOW:HEADLIGHT_OFF
 t.headlightMode=m
 t.headlights=m>0||!!t.highBeamFlash
 return m
}

export function cycleHeadlightMode(t){
 if(!t)return 0
 const cur=t.headlightMode===HEADLIGHT_HIGH?2:t.headlightMode===HEADLIGHT_LOW?1:(t.headlights?1:0)
 return setHeadlightMode(t,(cur+1)%3)
}

export function setHighBeamFlash(t,active){
 if(!t)return 0
 t.highBeamFlash=!!active
 t.headlights=(t.headlightMode||0)>0||t.highBeamFlash
 return getEffectiveHeadlightMode(t)
}

export function lamps(t){
 const led=LED_WHITE_HEX
 t.headlights=false;t.headlightMode=HEADLIGHT_OFF;t.highBeamFlash=false;t.beamMode=HEADLIGHT_OFF
 t.signal=0;t.phase=0;t.turned=false
 t.headGlass=bulb(0x8396a3,led,led,2.3)
 Object.assign(t.headGlass,{transparent:true,opacity:.24,depthWrite:false,roughness:.095,metalness:.08})
 if(!t.v){
  t.headGlass.userData.power=.08
  t.headReflector=bulb(0xd4dadf,0xf8fbff,led,1.4)
  t.headEmitter=bulb(0xf2f6fb,0xffffff,led,3.1)
 }else if(t.fmx){
  t.headGlass.userData.power=.15
  t.headReflector=bulb(0xc0cbd1,led,led,2.5)
 }
 t.fogGlass=bulb(t.v?0x758695:0x20242a,0xf6f9ff,0xf2f6ff,1.1)
 t.drl=bulb(0xb0bdc8,0xf6faff,0xf0f6ff,1.65)
 t.tail=bulb(0x87131a,0xff2c1a,0xe61008,2.2)
 t.flash={};t.blinkGlow={};t.glow=glow(LED_BEAM_RGB)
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
 const bus=getCrankElectricalState(t).highPowerMult
 const effMode=bus>0?getEffectiveHeadlightMode(t):HEADLIGHT_OFF
 const hl=effMode>0
 const spec=HEADLIGHT_BEAM_SPECS[effMode]
 const blink=!!t.signal&&bus>0&&(now-t.phase)%760<380
 const bit=(hl?4:0)+(blink&&t.signal!==1?1:0)+(blink&&t.signal!==-1?2:0)
 const dimQ=Math.round(bus*40)
 if(t.flags===bit&&t._lightDim===dimQ&&t.beamMode===effMode)return false
 t.flags=bit;t._lightDim=dimQ;t.beamMode=effMode
 const headScale=bus*spec.emitterScale
 power(t.headGlass,hl,headScale)
 for(let m of [t.fogGlass,t.drl,t.tail])power(m,hl,bus)
 if(t.headEmitter)power(t.headEmitter,hl,headScale)
 if(t.headReflector)power(t.headReflector,hl,headScale)
 t.glow.visible=hl
 if('opacity' in t.glow)t.glow.opacity=Math.min(1,bus*spec.glowScale)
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
  const bus=getCrankElectricalState(t).highPowerMult
  if(!t.headlights||bus<=0)continue
  let cs=Math.cos(t.yaw),sn=Math.sin(t.yaw)
  function project(u,d){
   return at(t.x+cs*u-sn*(t.rear+d),.014,t.z-sn*u-cs*(t.rear+d))
  }
  const eff=getEffectiveHeadlightMode(t)
  const isHigh=eff===HEADLIGHT_HIGH
  let reach=Math.min(isHigh?56:29,1/Math.max(.02,(isHigh?1/52:1/26)-(t.pitch+t.dip)*.65))
  const spread=isHigh?.24:.38
  for(let s of both)for(let j=1;j<=20;j++){
   let f=j/20,alpha=(1.2-f)*(isHigh?.135:.10)*bus,points=[]
   for(let i=0;i<=38;i++){
    let r=i*Math.PI*2/38,d=.69+reach*(.44+Math.cos(r)*f*.43)
    let pt=project(s*(1.012+d*.064)+Math.sin(r)*(.42+d*spread)*f,d)
    if(pt)points.push(pt)
   }
   if(points.length<3)continue
   ctx.fillStyle='rgba('+LED_BEAM_RGB+','+alpha+')'
   ctx.beginPath();ctx.moveTo(points[0][0],points[0][1])
   for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1])
   ctx.closePath();ctx.fill()
  }
 }
 ctx.restore()
}
