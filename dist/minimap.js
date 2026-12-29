import {T,group,box,cyl,line,decal,black,steel,deep,iron,bake} from './parts.js'
import {total,highwayStart,pathAt,places,signals,signalPhase} from './course.js'
import {exitLength,exitPose} from './garage.js'
import {displayGear} from './drivetrain.js'
import {fuelText,engineTemperature,formatWorldTime} from './telemetry.js'
import {EICHER_COCKPIT_DZ} from './physics.js'
import {getCrankElectricalState,getTabletBootState} from './electrical.js'
export const COCKPIT_GPS_SPEC=Object.freeze({shellW:.244,shellH:.134,shellD:.026,screenW:.224,screenH:.116,posX:.078,posY:2.442,posZ:.942})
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
 let overview=false,last=-Infinity,active=null,lastHb=false,lastHbWarn=false,lastTabKey=''
 function mount(t,cab){
  const unit=group(cab)
  unit.name='Navigation tablet'
  unit.visible=false
  const body=group(unit)
  const sp=COCKPIT_GPS_SPEC,dz=t.v?0:EICHER_COCKPIT_DZ
  box(body,black,.064,2.355,.835+dz,.104,.024,.092,.009)
  line(body,iron,[.064,2.358,.845+dz],[.072,2.416,.924+dz],.016)
  cyl(body,steel,.072,2.416,.924+dz,.022,.058,'x',18)
  const shell=group(body,sp.posX,sp.posY,sp.posZ+dz)
  shell.rotation.set(-.18,.46,-.085,'YXZ')
  box(shell,black,0,0,0,sp.shellW,sp.shellH,sp.shellD,.011)
  box(shell,t.v?steel:iron,0,0,.010,sp.shellW-.006,sp.shellH-.006,.011,.006)
  box(shell,deep,0,0,.014,sp.shellW-.012,sp.shellH-.012,.006,.004)
  const screen=decal(unit,live,0,0,0,sp.screenW,sp.screenH)
  screen.visible=false
  screen.quaternion.copy(shell.quaternion)
  screen.position.copy(shell.position)
  screen.translateZ(.018)
  bake(body)
  t.navigation={unit,screen,spec:sp}
 }
 function tap(t,camera,pointer){
  const {screen,unit}=t.navigation
  if(!unit.visible||!screen.visible||!getTabletBootState(t).ready)return false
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
 function syncReverse(t,mode,cockpit){
  const next=mode==='town'?t.navigation:null
  if(active!==next){
   if(active)active.unit.visible=active.screen.visible=false
   active=next
   if(active)active.unit.visible=true
  }
  if(active)active.screen.visible=!!cockpit
  last=-Infinity
  atlas.needsUpdate=true
 }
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
  const elec=getCrankElectricalState(t)
  const boot=getTabletBootState(t)
  const bootKey=boot.booting?('B'+Math.round(boot.progress*32)):'R'
  const tabKey=cockpit?(elec.tabPowered?(bootKey+':'+(elec.cranking?'C'+elec.blinkPhase+':'+Math.round(elec.lowPowerMult*20):'ON:'+Math.round(elec.lowPowerMult*10))):'OFF'):'HUD'
  if(tabKey!==lastTabKey){lastTabKey=tabKey;last=-Infinity}
  const hbOn=!!t.handbrake,hbWarn=hbOn&&(t.handbrakeWarn||0)>0
  if(hbOn!==lastHb||hbWarn!==lastHbWarn){lastHb=hbOn;lastHbWarn=hbWarn;last=-Infinity}
  if(now-last<((elec.cranking||boot.booting)&&cockpit?22:80))return
  last=now
  const W=cockpit?520:200,H=cockpit?270:200
  const mapX=cockpit?12:0,mapY=cockpit?46:0,mapW=cockpit?284:200,mapH=cockpit?212:200
  const scale=overview?(cockpit?.195:.132):(cockpit?.96:.72)
  ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0)
  ctx.textBaseline='alphabetic'
  // Keep dashboard tablet powered OFF until ignition/ACC starts; blink dark on cranking brownout dips
  if(cockpit&&(!elec.tabPowered||(elec.cranking&&!elec.lowPowerOn))){
   ctx.fillStyle=elec.tabPowered?'#080d12':'#05070a'
   ctx.fillRect(0,0,W,H)
   if(!elec.tabPowered&&ctx.createLinearGradient){
    const g=ctx.createLinearGradient(0,0,W,H)
    g.addColorStop(0,'rgba(255,255,255,0.035)')
    g.addColorStop(.45,'rgba(255,255,255,0)')
    g.addColorStop(1,'rgba(120,160,190,0.025)')
    ctx.fillStyle=g;ctx.fillRect(0,0,W,H)
   }
   atlas.needsUpdate=true
   return
  }
  // Infotainment boot / loading screen when truck first powers on (dims/blinks realistically during crank!)
  if(cockpit&&boot.booting){
   const p=boot.progress
   if(ctx.createLinearGradient){
    const bg=ctx.createLinearGradient(0,0,0,H)
    bg.addColorStop(0,'#060e16');bg.addColorStop(1,'#0d1d2b')
    ctx.fillStyle=bg
   }else ctx.fillStyle='#08131d'
   ctx.fillRect(0,0,W,H)
   // Stylized HAUL orange 3-stripe emblem
   ctx.fillStyle='#f25821'
   for(let s=0;s<3;s++){
    const sx=174+s*15
    ctx.beginPath()
    ctx.moveTo(sx,106);ctx.lineTo(sx+11,76);ctx.lineTo(sx+20,76);ctx.lineTo(sx+9,106);ctx.closePath();ctx.fill()
   }
   ctx.textAlign='left'
   ctx.fillStyle='#f4faff';ctx.font='bold 34px Arial';ctx.fillText('HAUL',230,104)
   ctx.textAlign='center'
   ctx.fillStyle='#7fb2cf';ctx.font='bold 13px Arial'
   ctx.fillText(t.v?'VOLVO FMX D11 · TELEMATICS':'VAJRA PRO 6480 XP · TELEMATICS',W*.5,132)
   ctx.fillStyle='#d8ecf8';ctx.font='bold 14px Arial'
   ctx.fillText('HAUL Navigation',W*.5,156)
   // Progress bar track & glowing fill
   const bx=116,by=176,bw=288,bh=12
   ctx.fillStyle='#162b3b';ctx.fillRect(bx,by,bw,bh)
   ctx.strokeStyle='#2c4e66';ctx.lineWidth=1.5;ctx.strokeRect(bx,by,bw,bh)
   if(ctx.createLinearGradient){
    const pg=ctx.createLinearGradient(bx,by,bx+bw,by)
    pg.addColorStop(0,'#f25821');pg.addColorStop(1,'#fbbf24')
    ctx.fillStyle=pg
   }else ctx.fillStyle='#f25821'
   ctx.fillRect(bx+1.5,by+1.5,Math.max(4,(bw-3)*p),bh-3)
   const status=p<.35?'Initializing ECU & telemetry…':p<.72?'Calibrating instruments & GPS…':'Loading Burdwan navigation map…'
   ctx.fillStyle='#9cc3da';ctx.font='bold 13px Arial'
   ctx.fillText(status+'  '+Math.round(p*100)+'%',W*.5,216)
   if(elec.lowPowerMult<.96){
    const dimAlpha=Math.min(.78,(1-elec.lowPowerMult)*1.08)
    ctx.fillStyle=`rgba(4,8,12,${dimAlpha.toFixed(2)})`
    ctx.fillRect(0,0,W,H)
   }
   atlas.needsUpdate=true
   return
  }
  ctx.fillStyle='#09141c';ctx.fillRect(0,0,W,H)
  if(cockpit){
   ctx.fillStyle='#10222f';ctx.fillRect(0,0,W,40)
   ctx.fillStyle='#2d4a5d';ctx.fillRect(0,39,W,1.5)
   ctx.fillStyle='#f4faff';ctx.textAlign='left';ctx.font='bold 18px Arial';ctx.fillText('HAUL Navigation',14,26)
   if(hbOn){
    ctx.fillStyle=hbWarn?'#ef4444':'#b91c1c'
    ctx.fillRect(334,8,92,24)
    ctx.strokeStyle='#fca5a5';ctx.lineWidth=1.5;ctx.strokeRect(334,8,92,24)
    ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.font='bold 13px Arial';ctx.fillText('(P) PARK',380,25)
   }
   ctx.fillStyle='#ffffff';ctx.textAlign='right';ctx.font='bold 20px Arial';ctx.fillText(formatWorldTime(t.worldTimeMin),W-14,26)
   const rx=306,rw=W-rx-12
   ctx.fillStyle='#10212d';ctx.fillRect(rx-6,46,rw+10,212)
   ctx.strokeStyle='#2a4557';ctx.lineWidth=1.5;ctx.strokeRect(rx-6,46,rw+10,212)
   const gearStr=displayGear(t)
   const engC=Math.round(typeof t.engineTemp==='number'&&Number.isFinite(t.engineTemp)?t.engineTemp:(t.temp??32))
   const engCol=engC>=118?'#ff5b45':engC>=106?'#fbbf24':'#4ef2c9'
   const fVal=fuelText(t)+' / '+(t.fuelCap||350)+' L'
   const fFrac=Math.max(0,Math.min(1,(t.fuel||0)/Math.max(1,t.fuelCap||350)))
   const fCol=(t.fuel||0)<10?'#ff5b45':(t.fuel||0)<45?'#f59e0b':'#34d399'
   ctx.textAlign='left'
   ctx.fillStyle='#a7c6da';ctx.font='bold 13px Arial';ctx.fillText('GEAR',rx+4,63)
   ctx.fillStyle='#ffffff';ctx.font='bold 38px Arial';ctx.fillText(gearStr,rx+4,99)
   ctx.fillStyle='#284254';ctx.fillRect(rx+2,113,rw-4,1.5)
   ctx.fillStyle='#a7c6da';ctx.font='bold 13px Arial';ctx.fillText('ENGINE TEMP',rx+4,132)
   ctx.fillStyle=engCol;ctx.font='bold 32px Arial';ctx.fillText(engineTemperature(t),rx+4,166)
   ctx.fillStyle='#284254';ctx.fillRect(rx+2,181,rw-4,1.5)
   ctx.fillStyle='#a7c6da';ctx.font='bold 13px Arial';ctx.fillText('DIESEL',rx+4,199)
   ctx.fillStyle='#ffffff';ctx.font='bold 22px Arial';ctx.fillText(fVal,rx+4,226)
   ctx.fillStyle='#243b4a';ctx.fillRect(rx+4,239,rw-8,9)
   ctx.fillStyle=fCol;ctx.fillRect(rx+4,239,(rw-8)*fFrac,9)
  }
  // Strictly clip all map geometry, roads and markers inside the map viewport
  ctx.save()
  if(ctx.rect&&ctx.clip){ctx.beginPath();ctx.rect(mapX,mapY,mapW,mapH);ctx.clip()}
  const cx=overview?(cockpit?575:585):t.x,cz=overview?(cockpit?-268:-280):t.z
  const midX=mapX+mapW*.5,midY=mapY+mapH*.5
  const X=x=>midX+scale*(x-cx),Z=z=>midY+scale*(z-cz)
  ctx.fillStyle='#142731';ctx.fillRect(mapX,mapY,mapW,mapH)
  // Subtle world-aligned navigation grid
  if(cockpit){
   const gStep=overview?200:50
   ctx.strokeStyle='#1d3542';ctx.lineWidth=1
   const gx0=Math.floor((cx-mapW/(2*scale))/gStep)*gStep,gx1=cx+mapW/(2*scale)
   for(let gx=gx0;gx<=gx1;gx+=gStep){const sx=X(gx);ctx.beginPath();ctx.moveTo(sx,mapY);ctx.lineTo(sx,mapY+mapH);ctx.stroke()}
   const gz0=Math.floor((cz-mapH/(2*scale))/gStep)*gStep,gz1=cz+mapH/(2*scale)
   for(let gz=gz0;gz<=gz1;gz+=gStep){const sz=Z(gz);ctx.beginPath();ctx.moveTo(mapX,sz);ctx.lineTo(mapX+mapW,sz);ctx.stroke()}
  }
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
   if(px<mapX+6||px>mapX+mapW-6||pz<mapY+10||pz>mapY+mapH-10)continue
   if(!signals.some(sig=>{const p=pathAt(sig.s);return Math.hypot(p.x-loc.x,p.z-loc.z)<1})){
    ctx.fillStyle='#f8e1a1';ctx.beginPath();ctx.arc(px,pz,overview?2.4:3,0,Math.PI*2);ctx.fill()
   }
   ctx.font=cockpit?(overview?'bold 10px Arial':'bold 15px Arial'):(overview?'bold 9.5px Arial':'bold 11.5px Arial')
   ctx.textAlign=loc.align
   const rightEdge=overview&&px<mapX+72&&loc.align==='right'
   if(rightEdge)ctx.textAlign='left'
   const tx=px+(rightEdge?10:loc.dx),ty=pz+loc.dy
   ctx.lineWidth=3;ctx.strokeStyle='#13252f';ctx.strokeText(loc.label,tx,ty);ctx.fillStyle='#fff';ctx.fillText(loc.label,tx,ty)
  }
  // Draw the signals after the labels so a shared landmark cannot hide their colour.
  const clock=now*.001
  for(const [i,sig] of signals.entries()){
   const sp=pathAt(sig.s),sx=X(sp.x),sz=Z(sp.z)
   if(sx<mapX+2||sx>mapX+mapW-2||sz<mapY+2||sz>mapY+mapH-2)continue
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
   if(px<mapX||px>mapX+mapW||pz<mapY||pz>mapY+mapH)continue
   ctx.fillStyle='#99dee5';ctx.beginPath();ctx.arc(px,pz,cockpit?3.1:2.2,0,Math.PI*2);ctx.fill()
  }
  // Active mission pickup/drop marker or edge pointer
  if(target){
   const tp=pathAt(target.s,-2.38),tx=X(tp.x),tz=Z(tp.z)
   const col=target.hold>0?'#22c55e':target.stage==='pickup'?'#ffb020':'#38bdf8'
   const pulse=6.5+2.5*Math.sin(now*.008)
   const onMap=tx>=mapX+10&&tx<=mapX+mapW-10&&tz>=mapY+10&&tz<=mapY+mapH-10
   if(onMap){
    ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(tx,tz,pulse,0,Math.PI*2);ctx.stroke()
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(tx,tz,4,0,Math.PI*2);ctx.fill()
   }else{
    const ang=Math.atan2(tz-midY,tx-midX),rad=Math.min(mapW,mapH)*.42,ex=midX+Math.cos(ang)*rad,ey=midY+Math.sin(ang)*rad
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
  // Compass badge & scale bar with subtle dark backdrop so roads never obscure labels
  ctx.fillStyle='#0c1821dd';ctx.beginPath();ctx.arc(mapX+20,mapY+20,13,0,Math.PI*2);ctx.fill()
  ctx.strokeStyle='#2f4d5e';ctx.lineWidth=1.2;ctx.stroke()
  ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 12px Arial';ctx.fillText('N',mapX+20,mapY+24)
  const barLen=Math.min(82,scale*(overview?400:50))
  const bx=mapX+mapW-barLen-12,by=mapY+mapH-11
  ctx.fillStyle='#0c1821cc';ctx.fillRect(bx-6,by-19,barLen+12,24)
  ctx.fillStyle='#fff';ctx.fillRect(bx,by,barLen,2.5)
  ctx.font='bold 11px Arial';ctx.fillText(overview?'400 m':'50 m',bx+barLen*.5,by-5)
  ctx.restore()
  // Crisp map viewport border drawn outside clip so roads never bleed over frame
  if(cockpit){ctx.strokeStyle='#2a4557';ctx.lineWidth=1.5;ctx.strokeRect(mapX,mapY,mapW,mapH)}
  // Prominent pulsing handbrake warning overlay on the tablet display when accelerating with handbrake engaged
  if(hbWarn){
   const blink=Math.sin(now*.014)>=0
   const rimCol=blink?'#ff3b30':'#fbbf24'
   ctx.save()
   ctx.strokeStyle=rimCol;ctx.lineWidth=cockpit?4:3;ctx.strokeRect(2,2,W-4,H-4)
   if(cockpit){
    const bx=36,by=80,bw=448,bh=110
    ctx.fillStyle='rgba(44,8,10,0.94)';ctx.fillRect(bx,by,bw,bh)
    ctx.strokeStyle=rimCol;ctx.lineWidth=3.5;ctx.strokeRect(bx,by,bw,bh)
    // Glowing red (P) parking brake circle icon
    const cx=bx+50,cy=by+bh*.5
    ctx.fillStyle=blink?'#ef4444':'#991b1b';ctx.beginPath();ctx.arc(cx,cy,26,0,Math.PI*2);ctx.fill()
    ctx.strokeStyle='#fde047';ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(cx,cy,30,0,Math.PI*2);ctx.stroke()
    ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font='bold 24px Arial';ctx.fillText('P',cx,cy+1)
    // Clear action prompt to disable handbrake
    ctx.textAlign='left'
    ctx.fillStyle='#ffffff';ctx.font='bold 24px Arial';ctx.fillText('DISABLE HANDBRAKE',bx+94,by+42)
    ctx.fillStyle='#fde047';ctx.font='bold 15px Arial';ctx.fillText('Handbrake is engaged · Press Y or Park lever',bx+94,by+76)
   }else{
    const bx=8,by=58,bw=184,bh=84
    ctx.fillStyle='rgba(44,8,10,0.94)';ctx.fillRect(bx,by,bw,bh)
    ctx.strokeStyle=rimCol;ctx.lineWidth=2.5;ctx.strokeRect(bx,by,bw,bh)
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillStyle='#ffffff';ctx.font='bold 15px Arial';ctx.fillText('(P) HANDBRAKE ON',W*.5,by+28)
    ctx.fillStyle='#fde047';ctx.font='bold 13px Arial';ctx.fillText('DISABLE: PRESS Y',W*.5,by+58)
   }
   ctx.restore()
  }
  if(cockpit&&elec.lowPowerMult<.96){
   const dimAlpha=Math.min(.78,(1-elec.lowPowerMult)*1.08)
   ctx.fillStyle=`rgba(4,8,12,${dimAlpha.toFixed(2)})`
   ctx.fillRect(0,0,W,H)
  }
  if(cockpit)atlas.needsUpdate=true
 }
 return {mount,update,tap,toggle,syncReverse}
}
