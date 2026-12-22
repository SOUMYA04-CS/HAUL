import {T,group,box,cyl,line,decal,black,steel,deep,iron,bake} from './parts.js'
import {total,highwayStart,pathAt,places,signals,signalPhase} from './course.js'
import {exitLength,exitPose} from './garage.js'
const points=(d,fn)=>Array.from({length:Math.ceil(d/8)+1},(_,i)=>fn(i*d/Math.ceil(d/8)))
const route=points(total,s=>pathAt(s)),link=points(exitLength,exitPose)
const branch=[{x:0,z:-292},{x:41,z:-292},{x:41,z:-328}]
const saktP=pathAt(places.saktigarh),tollP=pathAt(places.toll),palP=pathAt(places.palsit),endP=pathAt(total)
// Explicit alignment & offset prevent label overlap in both zoomed and overview modes.
const locations=[
 {x:-25.5,z:190,label:'Garage',align:'left',dx:9,dy:4},
 {x:0,z:-65,label:'GT Market',align:'left',dx:10,dy:4},
 {x:0,z:-205,label:'Curzon Gate',align:'right',dx:-10,dy:4},
 {x:41,z:-328,label:'Station',align:'left',dx:9,dy:4},
 {x:0,z:-490,label:'Flyover',align:'right',dx:-10,dy:4},
 {x:saktP.x,z:saktP.z,label:'Saktigarh',align:'center',dx:0,dy:-12},
 {x:tollP.x,z:tollP.z,label:'Toll Plaza',align:'center',dx:0,dy:18},
 {x:palP.x,z:palP.z,label:'Palsit',align:'center',dx:0,dy:-12}
]
// Precompute paddy field patches & ponds for fast canvas redraws.
const paddies=[]
for(const [s0,s1] of [[780,960],[1210,1430],[1550,1850]]){
 for(let s=s0;s<s1;s+=65)for(const side of [-1,1]){
  if(Math.abs(s-places.palsit)<85&&side>0)continue
  const fp=pathAt(s,side*42)
  paddies.push({x:fp.x-22,z:fp.z-24,w:44,h:48})
 }
}
const ponds=[
 pathAt(places.saktigarh-35,-36),
 pathAt(places.palsit+35,36)
]
// Frame the centre console and instruments together in portrait mode.
export function cockpitFrame(aspect,city){
 const fov=aspect<1?94:Math.max(78,Math.min(87,93-8*aspect))
 if(!city||aspect>=.87)return {fov,yaw:0}
 return {fov:Math.max(fov,2*Math.atan(.60/aspect)*180/Math.PI),yaw:Math.min(.235,(.87-aspect)*.64)}
}
export function navigatorMap(button,canvas){
 // The HUD and both dashboard tablets share one drawing surface and zoom state.
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 const atlas=new T.CanvasTexture(canvas)
 atlas.colorSpace=T.SRGBColorSpace
 atlas.anisotropy=4
 const live=new T.MeshBasicMaterial({map:atlas,toneMapped:false})
 let overview=false,last=-Infinity,active=null
 function mount(t,cab){
  const unit=group(cab)
  unit.name='Navigation tablet'
  unit.visible=false
  const body=group(unit)
  box(body,black,.061,2.37,.817,.132,.033,.111,.012)
  line(body,iron,[.061,2.369,.825],[.051,2.467,.913],.021)
  cyl(body,steel,.051,2.467,.913,.032,.078,'x',20)
  const shell=group(body,.075,2.518,.939)
  shell.rotation.set(-.195,.48,-.095,'YXZ')
  box(shell,black,0,0,0,.292,.293,.042,.017)
  box(shell,t.v?steel:iron,0,0,.017,.286,.287,.017,.008)
  box(shell,deep,0,0,.024,.28,.281,.011,.005)
  box(shell,steel,0,-.133,.03,.044,.002,.001)
  for(const y of [.064,.021])box(shell,iron,-.147,y,0,.004,.029,.012,.002)
  const screen=decal(unit,live,0,0,0,.255,.255)
  screen.visible=false
  screen.quaternion.copy(shell.quaternion)
  screen.position.copy(shell.position)
  screen.translateZ(.031)
  bake(body)
  t.navigation={unit,screen}
 }
 function tap(t,camera,pointer){
  const {screen,unit}=t.navigation
  if(!unit.visible||!screen.visible)return false
  const ray=new T.Raycaster()
  ray.setFromCamera(pointer,camera)
  if(!ray.intersectObject(screen).length)return false
  toggle()
  return true
 }
 function toggle(){
  overview=!overview;last=-Infinity
  button.setAttribute('aria-pressed',overview)
  button.classList.toggle('overview',overview)
 }
 button.onclick=toggle
 function update(t,mode,city,target,cockpit,now=performance.now()){
  const next=mode==='town'?t.navigation:null
  if(active!==next){
   if(active)active.unit.visible=active.screen.visible=false
   active=next
   if(active)active.unit.visible=true
   last=-Infinity
  }
  if(!active)return
  if(active.screen.visible!==cockpit){
   active.screen.visible=cockpit
   last=-Infinity
  }
  if(now-last<80)return
  last=now
  const size=200,scale=overview?.132:.72
  ctx.setTransform(canvas.width/size,0,0,canvas.height/size,0,0)
  const cx=overview?585:t.x,cz=overview?-280:t.z
  const X=x=>100+scale*(x-cx),Z=z=>100+scale*(z-cz)
  ctx.fillStyle='#142731';ctx.fillRect(0,0,200,200)
  ctx.lineJoin=ctx.lineCap='round'
  function path(pts,width,color){
   ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath()
   for(let p of pts)ctx.lineTo(X(p.x),Z(p.z))
   ctx.stroke()
  }
  const rect=(x,z,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(X(x),Z(z),w*scale,h*scale)}
  // Paddy fields along NH 19
  for(const f of paddies)rect(f.x,f.z,f.w,f.h,'#1e3a2f')
  // Rural village ground tints for Saktigarh & Palsit
  for(const vp of [saktP,palP])rect(vp.x-72,vp.z-42,144,84,'#25473e')
  // Village ponds (pukur)
  for(const pd of ponds)rect(pd.x-10,pd.z-8,20,16,'#245e78')
  // Burdwan city building strips & station plaza
  for(let i=0;i<18;i++){
   const bz=-i*19.5-18
   if(bz>-360&&bz<-92)rect(-34,bz,21,14,'#2f4550')
   if(bz>-275)rect(13,bz,19,14,'#2f4550')
  }
  rect(-36,162,21,34,'#49625e') // Garage bay
  rect(13,-345,75,65,'#304752') // Bardhaman Jn plaza
  // Howrah-Bardhaman Main Line railway tracks
  for(let z of [-494,-485])path([{x:-120,z},{x:285,z}],1.5,'#80939b')
  // Road network: offroad link (amber edge), city GT Road, divided NH 19 highway
  const w=overview?4.2:13
  path(link,w*.68+2,'#a6804b')
  path(link,w*.68,'#6c5840')
  path(route,w+2,'#9daeb4')
  path(route,w,'#50646e')
  path(branch,w*.68,'#50646e')
  // Center divider highlight (gold on NH 19, crisp dashed feel in city)
  const hwyPts=route.filter((_,i)=>i*8>=highwayStart-16)
  path(route,1.1,'#e6e8df')
  path(hwyPts,1.6,'#f1c777')
  // Turnaround apron at NH 19 east end
  rect(endP.x-12,endP.z-14,24,28,'#50646e')
  // Palsit Toll Plaza gantry bar across NH 19
  {
   const px=X(tollP.x),pz=Z(tollP.z)
   ctx.save();ctx.translate(px,pz);ctx.rotate(-tollP.yaw)
   ctx.fillStyle='#1d4d7a';ctx.strokeStyle='#ffbd30';ctx.lineWidth=1
   ctx.fillRect(-w*.95,-2.5,w*1.9,5);ctx.strokeRect(-w*.95,-2.5,w*1.9,5)
   ctx.restore()
  }
  // Landmark dots & non-overlapping labels
  for(const loc of locations){
   const px=X(loc.x),pz=Z(loc.z)
   if(px<6||px>194||pz<10||pz>188)continue
   if(!signals.some(sig=>{const p=pathAt(sig.s);return Math.hypot(p.x-loc.x,p.z-loc.z)<1})){
    ctx.fillStyle='#f8e1a1';ctx.beginPath();ctx.arc(px,pz,overview?2.4:3,0,Math.PI*2);ctx.fill()
   }
   ctx.font=cockpit?(overview?'bold 10px Arial':'bold 15px Arial'):(overview?'bold 9.5px Arial':'bold 11.5px Arial')
   ctx.textAlign=loc.align
   const rightEdge=overview&&px<72&&loc.align==='right'
   if(rightEdge)ctx.textAlign='left'
   const tx=px+(rightEdge?10:loc.dx),ty=pz+loc.dy
   ctx.lineWidth=3;ctx.strokeStyle='#13252f';ctx.strokeText(loc.label,tx,ty);ctx.fillStyle='#fff';ctx.fillText(loc.label,tx,ty)
  }
  // Draw the signals after the labels so a shared landmark cannot hide their colour.
  const clock=now*.001
  for(const [i,sig] of signals.entries()){
   const sp=pathAt(sig.s),sx=X(sp.x),sz=Z(sp.z)
   if(sx<2||sx>198||sz<2||sz>198)continue
   const ph=city?.signals?.[i]?.phase||signalPhase(sig,clock)
   const dotCol=ph==='red'?'#ff3b30':ph==='green'?'#22c55e':ph==='amber'?'#ffb020':'#526068'
   ctx.fillStyle='#0c1821';ctx.beginPath();ctx.arc(sx,sz,overview?2.6:3.6,0,Math.PI*2);ctx.fill()
   ctx.fillStyle=dotCol;ctx.beginPath();ctx.arc(sx,sz,overview?1.7:2.4,0,Math.PI*2);ctx.fill()
  }
  // NH 19 route shield in overview mode
  if(overview){
   const sh=pathAt(880),sx=X(sh.x),sy=Z(sh.z)+16
   ctx.fillStyle='#155b38';ctx.strokeStyle='#fff';ctx.lineWidth=1
   ctx.fillRect(sx-14,sy-6,28,12);ctx.strokeRect(sx-14,sy-6,28,12)
   ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 8px Arial';ctx.fillText('NH 19',sx,sy+3)
  }
  // Live traffic vehicles (zoomed-in mode)
  if(!overview)for(let car of city.cars){
   const p=car.g.position
   const px=X(p.x),pz=Z(p.z)
   if(px<0||px>200||pz<0||pz>200)continue
   ctx.fillStyle='#99dee5';ctx.beginPath();ctx.arc(px,pz,cockpit?3.1:2.2,0,Math.PI*2);ctx.fill()
  }
  // Active mission pickup/drop marker or edge pointer
  if(target){
   const tp=pathAt(target.s,-2.38),tx=X(tp.x),tz=Z(tp.z)
   const col=target.hold>0?'#22c55e':target.stage==='pickup'?'#ffb020':'#38bdf8'
   const pulse=6.5+2.5*Math.sin(now*.008)
   const onMap=tx>=10&&tx<=190&&tz>=10&&tz<=190
   if(onMap){
    ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(tx,tz,pulse,0,Math.PI*2);ctx.stroke()
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(tx,tz,4,0,Math.PI*2);ctx.fill()
   }else{
    const ang=Math.atan2(tz-100,tx-100),ex=100+Math.cos(ang)*84,ey=100+Math.sin(ang)*84
    ctx.save();ctx.translate(ex,ey);ctx.rotate(ang)
    ctx.fillStyle=col;ctx.strokeStyle='#0c1821';ctx.lineWidth=2
    ctx.beginPath();ctx.moveTo(9,0);ctx.lineTo(-6,-6);ctx.lineTo(-3,0);ctx.lineTo(-6,6);ctx.closePath();ctx.fill();ctx.stroke()
    ctx.restore()
   }
  }
  // Player truck arrow
  ctx.save()
  ctx.translate(X(t.x),Z(t.z));ctx.rotate(-t.yaw)
  if(overview)ctx.scale(.65,.65)
  else if(cockpit)ctx.scale(1.1,1.1)
  ctx.fillStyle='#ff561e';ctx.strokeStyle='#fff';ctx.lineWidth=2.5
  ctx.beginPath();ctx.moveTo(0,-13);ctx.lineTo(9,10);ctx.lineTo(0,6);ctx.lineTo(-9,10);ctx.closePath();ctx.fill();ctx.stroke()
  ctx.restore()
  // Compass & scale bar
  ctx.fillStyle='#0c1821';ctx.beginPath();ctx.arc(18,18,13,0,Math.PI*2);ctx.fill()
  ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 13px Arial';ctx.fillText('N',18,23)
  ctx.fillStyle='#fff';ctx.fillRect(142,185,scale*(overview?400:50),2)
  ctx.font=cockpit?'bold 12px Arial':'bold 11px Arial';ctx.fillText(overview?'400 m':'50 m',165,180)
  if(cockpit)atlas.needsUpdate=true
 }
 return {mount,update,tap,toggle}
}
