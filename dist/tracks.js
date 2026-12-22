import {T,pi} from './parts.js'
import {bridge,locate} from './course.js'
import {linkHeight,onLinkRoad} from './garage.js'

// Pure mud pickup/wearing helper (testable in Node without a browser).
export function updateMud(t,travel,onDirt,inPuddle=false){
 const d=Math.abs(travel||0)
 if(!d)return t.mud||0
 if(onDirt){
  t.mud=Math.min(1,(t.mud||0)+d*(inPuddle?.22:.08))
 }else if(t.mud>0){
  t.mud=Math.max(0,t.mud-d*.022)
 }
 return t.mud
}

export function isOnOffroadDirt(x,z){
 return onLinkRoad(x,z)&&z<158&&Math.hypot(x-78,z)>=87.4
}

export function createTracks(scene,maxMarks=240){
 const c=document.createElement('canvas')
 c.width=64;c.height=64
 const ctx=c.getContext('2d')
 // Dual-tyre earthy mud/dust tread stripe with narrow center gap between twin tyres.
 ctx.clearRect(0,0,64,64)
 for(const [x0,x1] of [[4,27],[37,60]]){
  const g=ctx.createLinearGradient(x0,0,x1,0)
  g.addColorStop(0,'rgba(122,92,58,0)')
  g.addColorStop(.18,'rgba(116,86,52,.92)')
  g.addColorStop(.5,'rgba(98,70,40,1)')
  g.addColorStop(.82,'rgba(116,86,52,.92)')
  g.addColorStop(1,'rgba(122,92,58,0)')
  ctx.fillStyle=g
  ctx.fillRect(x0,0,x1-x0,64)
  // Subtle lug/tread bars so the marks read as real tyre tracks up close.
  ctx.fillStyle='rgba(70,48,26,.45)'
  for(let y=2;y<64;y+=10)ctx.fillRect(x0+2,y,x1-x0-4,4)
 }
 const map=new T.CanvasTexture(c)
 map.colorSpace=T.SRGBColorSpace
 map.anisotropy=4
 // Pre-built opacity levels avoid per-frame material allocation and batch cleanly on GPU & software renderer.
 const levels=[.09,.17,.26,.36,.46,.56].map(opacity=>
  new T.MeshBasicMaterial({map,transparent:true,opacity,depthWrite:false,side:T.DoubleSide})
 )
 const geo=new T.PlaneGeometry(1,1)
 geo.rotateX(-pi/2)
 const group=new T.Group()
 scene.add(group)
 const pool=[]
 for(let i=0;i<maxMarks;i++){
  const m=new T.Mesh(geo,levels[0])
  m.visible=false
  m.renderOrder=2
  m.userData.floor=true
  group.add(m)
  pool.push(m)
 }
 let cursor=0
 function stamp(x,z,y,yaw,width,length,mud){
  const m=pool[cursor]
  cursor=(cursor+1)%maxMarks
  const lvl=Math.min(levels.length-1,Math.max(0,Math.floor(mud*levels.length)))
  m.material=levels[lvl]
  m.position.set(x,y+.014,z)
  m.rotation.set(0,yaw,0)
  m.scale.set(width,1,length)
  m.visible=true
 }
 return {
  update(t,mode){
   group.visible=mode==='town'
   if(mode!=='town'||!t.travel)return
   const onDirt=isOnOffroadDirt(t.x,t.z)
   const inPuddle=onDirt&&Math.min(linkHeight(t.x,t.z),linkHeight(t.x+.9,t.z),linkHeight(t.x-.9,t.z))<-.025
   const prevMud=t.mud||0
   updateMud(t,t.travel,onDirt,inPuddle)
   if(onDirt||prevMud<.045)return
   t.trackDist=(t.trackDist||0)+Math.abs(t.travel)
   if(t.trackDist<.85)return
   const len=Math.min(1.35,t.trackDist+.18)
   t.trackDist=0
   const cs=Math.cos(t.yaw),sn=Math.sin(t.yaw)
   const y=Math.abs(locate(t.x,t.z).offset)<10?bridge(-t.z,t.x):0
   for(const side of [-1,1]){
    const wx=t.x+side*.907*cs
    const wz=t.z-side*.907*sn
    // Don't float muddy marks onto the concrete garage apron curb or dirt offroad.
    if(isOnOffroadDirt(wx,wz))continue
    stamp(wx,wz,y,t.yaw,.62,len,prevMud)
   }
  },
  clear(){
   for(const m of pool)m.visible=false
   cursor=0
  }
 }
}
