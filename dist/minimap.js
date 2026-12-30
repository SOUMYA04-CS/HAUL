import {T,group,box,cyl,line,decal,black,steel,deep,iron,bake} from './parts.js'
import {total,highwayStart,pathAt,signals,signalPhase,ROADS,ROAD_BY_ID,CARGO_PAD,BRIDGE_PONDS,STATION_SPEC,stPt,DAMODAR_RIVER_PTS,LANDMARKS,describeLocation} from './course.js'
import {exitLength,exitPose} from './garage.js'
import {displayGear} from './drivetrain.js'
import {fuelText,engineTemperature,formatWorldTime} from './telemetry.js'
import {EICHER_COCKPIT_DZ} from './physics.js'
import {getCrankElectricalState,getTabletBootState} from './electrical.js'
export const COCKPIT_GPS_SPEC=Object.freeze({shellW:.244,shellH:.134,shellD:.026,screenW:.224,screenH:.116,posX:.078,posY:2.442,posZ:.942})
const sampleRoadPts=(rd,step=24)=>{
 const pts=[]
 for(let s=0;s<=rd.length;s+=step)pts.push(rd.sample(s,0))
 pts.push(rd.sample(rd.length,0))
 return pts
}
const mapRoads=ROADS.map(r=>({id:r.id,kind:r.kind,elevated:r.elevated,pts:sampleRoadPts(r,r.length<600?12:24)}))
const link=ROADS.length?Array.from({length:18},(_,i)=>exitPose(i*exitLength/17)):[]
const locations=LANDMARKS.map(l=>({x:l.x,z:l.z,label:l.name,align:l.id==='garage'?'right':'left',dx:l.id==='garage'?-8:8,dy:l.id==='garage'?12:-8}))
// Frame the centre console and instruments together in portrait mode.
export function cockpitFrame(aspect,city){
 const fov=aspect<1?94:Math.max(78,Math.min(87,93-8*aspect))
 if(!city||aspect>=.87)return {fov,yaw:0}
 return {fov:Math.max(fov,2*Math.atan(.60/aspect)*180/Math.PI),yaw:Math.min(.235,(.87-aspect)*.64)}
}
function drawRotatedRect(ctx,X,Z,cx,cz,yaw,halfW,halfL,fill,stroke,lw=1.5){
 const c=Math.cos(yaw),s=Math.sin(yaw)
 const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sz])=>{
  const lx=sx*halfW,lz=sz*halfL
  return {x:cx+lx*c+lz*s,z:cz-lx*s+lz*c}
 })
 ctx.beginPath()
 for(let i=0;i<4;i++)ctx[i?'lineTo':'moveTo'](X(corners[i].x),Z(corners[i].z))
 ctx.closePath()
 if(fill){ctx.fillStyle=fill;ctx.fill()}
 if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke()}
}

function drawWorldLayers(ctx,X,Z,scale,mapX,mapY,mapW,mapH,overview,cockpit,city,now,bigMode=false){
 function path(pts,width,color,dash=[]){
  ctx.strokeStyle=color;ctx.lineWidth=width
  if(ctx.setLineDash)ctx.setLineDash(dash)
  ctx.beginPath()
  for(let i=0;i<pts.length;i++)ctx[i?'lineTo':'moveTo'](X(pts[i].x),Z(pts[i].z))
  ctx.stroke()
  if(ctx.setLineDash)ctx.setLineDash([])
 }
 // Damodar River along the SW outskirts for geographic orientation
 if(DAMODAR_RIVER_PTS?.length){
  path(DAMODAR_RIVER_PTS.map(([x,z])=>({x,z})),Math.max(12,135*scale),'#153f59')
 }
 // 2 reference ponds framing the Eastern Teardrop Loop & central triangle
 for(const pd of BRIDGE_PONDS){
  const px=X(pd.x),pz=Z(pd.z)
  ctx.fillStyle='#1b5c7d';ctx.beginPath();ctx.arc(px,pz,Math.max(3,pd.r*scale),0,Math.PI*2);ctx.fill()
  ctx.strokeStyle='#38bdf8';ctx.lineWidth=Math.max(1,1.5*scale);ctx.stroke()
 }
 // Barddhaman Junction Railway Station (10 parallel rail lines, 5 covered platforms & main heritage building!)
 if(STATION_SPEC){
  for(const dT of STATION_SPEC.tracksD){
   const p0=stPt(dT,STATION_SPEC.trackLatMin),p1=stPt(dT,STATION_SPEC.trackLatMax)
   path([p0,p1],Math.max(1.1,2.2*scale),'#6b7c87',[Math.max(2,4*scale),Math.max(1.5,3*scale)])
  }
  for(const pf of STATION_SPEC.platforms){
   const pm=stPt(pf.d,(pf.lat0+pf.lat1)*.5)
   drawRotatedRect(ctx,X,Z,pm.x,pm.z,STATION_SPEC.yaw,pf.w*.5,(pf.lat1-pf.lat0)*.5,'#35536b','#7dd3fc',Math.max(.8,1.2*scale))
  }
  const mb=STATION_SPEC.mainBuilding,mbP=stPt(mb.d,mb.lat)
  drawRotatedRect(ctx,X,Z,mbP.x,mbP.z,STATION_SPEC.yaw,mb.w*.5,mb.l*.5,'#d99b26','#fde047',Math.max(1.2,2.0*scale))
 }
 // 50 m x 50 m Cargo Section Pad
 if(CARGO_PAD)drawRotatedRect(ctx,X,Z,CARGO_PAD.x,CARGO_PAD.z,CARGO_PAD.yaw,CARGO_PAD.halfW,CARGO_PAD.halfL,'#1f4d43','#48d597',Math.max(1.4,2.6*scale))
 // Offroad Garage Link Road
 if(link.length)path(link,Math.max(2.6,9*scale),'#a6804b')
 // Ground-level roads: NH 19 open corridor (amber), Kalna Rd (yellow), NH 116A South (cyan), Route 13 / GT (teal-blue), local urban (slate-blue)
 for(const rd of mapRoads){
  if(rd.elevated)continue
  const isNH19=rd.id==='nh19_corridor'
  const isKalna=rd.id==='kalna_outer'||rd.id==='kalna_cargo'||rd.id==='kalna_link'||rd.id==='kalna_road_east'
  const is116A=rd.id==='nh116a_south'
  const isRT13=rd.id==='route13_gt_nw'||rd.id==='gt_road_central'||rd.id==='route13_sripally'
  const col=isNH19?'#f59e0b':isKalna?'#facc15':is116A?'#5ed4ff':isRT13?'#7dd3fc':'#9bc3d6'
  const wPx=Math.max(isNH19?3.8:isRT13||is116A?2.8:2.2,(isNH19?19:isRT13||is116A?13:9.5)*scale)
  path(rd.pts,wPx,col)
 }
 // Elevated ramps (GT Road NW, Bridge-to-Cargo Upper Loop UP->DN, and narrow 1-way Eastern Teardrop DN->UP)
 for(const rd of mapRoads){
  if(!rd.elevated||rd.id==='nh116a_bridge')continue
  const isOneWay=rd.id==='nh116a_teardrop'||rd.id==='nh116a_upper_loop'
  path(rd.pts,Math.max(3.2,(isOneWay?10:15)*scale),'#143330')
  path(rd.pts,Math.max(2.0,(isOneWay?7.5:12)*scale),isOneWay?'#48d597':'#9bc3d6')
 }
 // Widened 4-lane Bardhaman Cable-Stayed Bridge on top
 for(const rd of mapRoads){
  if(rd.id!=='nh116a_bridge')continue
  path(rd.pts,Math.max(5.5,24*scale),'#163244')
  path(rd.pts,Math.max(3.4,19*scale),'#5ed4ff')
 }
 // Landmark dots & non-overlapping labels
 for(const loc of locations){
  const px=X(loc.x),pz=Z(loc.z)
  if(px<mapX+6||px>mapX+mapW-6||pz<mapY+10||pz>mapY+mapH-10)continue
  if(!signals.some(sig=>{const srd=ROAD_BY_ID[sig.road]||ROAD_BY_ID.gt_main;const p=srd.sample(sig.s,0);return Math.hypot(p.x-loc.x,p.z-loc.z)<1})){
   ctx.fillStyle='#f8e1a1';ctx.beginPath();ctx.arc(px,pz,bigMode?4.2:overview?2.4:3,0,Math.PI*2);ctx.fill()
  }
  ctx.font=bigMode?'bold 13px Arial':cockpit?(overview?'bold 10px Arial':'bold 15px Arial'):(overview?'bold 9.5px Arial':'bold 11.5px Arial')
  ctx.textAlign=loc.align
  const rightEdge=(overview||bigMode)&&px<mapX+82&&loc.align==='right'
  if(rightEdge)ctx.textAlign='left'
  const tx=px+(rightEdge?10:loc.dx),ty=pz+loc.dy
  ctx.lineWidth=3;ctx.strokeStyle='#13252f';ctx.strokeText(loc.label,tx,ty);ctx.fillStyle='#fff';ctx.fillText(loc.label,tx,ty)
 }
 // Live traffic signal dots (5 GT Road + 4-way 116A Cargo Down Joint)
 const clock=now*.001
 for(const [i,sig] of signals.entries()){
  const srd=ROAD_BY_ID[sig.road]||ROAD_BY_ID.gt_main
  const sp=srd.sample(sig.s,0),sx=X(sp.x),sz=Z(sp.z)
  if(sx<mapX+2||sx>mapX+mapW-2||sz<mapY+2||sz>mapY+mapH-2)continue
  const ph=city?.signals?.[i]?.phase||signalPhase(sig,clock)
  const dotCol=ph==='red'?'#ff3b30':ph==='green'?'#22c55e':ph==='amber'?'#ffb020':'#526068'
  ctx.fillStyle='#0c1821';ctx.beginPath();ctx.arc(sx,sz,bigMode?5.2:overview?2.6:3.6,0,Math.PI*2);ctx.fill()
  ctx.fillStyle=dotCol;ctx.beginPath();ctx.arc(sx,sz,bigMode?3.6:overview?1.7:2.4,0,Math.PI*2);ctx.fill()
 }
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
  const scale=overview?(cockpit?.19:.14):(cockpit?.48:.34)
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
  const cx=overview?60:t.x,cz=overview?40:t.z
  const midX=mapX+mapW*.5,midY=mapY+mapH*.5
  const X=x=>midX+scale*(x-cx),Z=z=>midY+scale*(z-cz)
  ctx.fillStyle='#142731';ctx.fillRect(mapX,mapY,mapW,mapH)
  if(cockpit){
   const gStep=overview?500:100
   ctx.strokeStyle='#1d3542';ctx.lineWidth=1
   const gx0=Math.floor((cx-mapW/(2*scale))/gStep)*gStep,gx1=cx+mapW/(2*scale)
   for(let gx=gx0;gx<=gx1;gx+=gStep){const sx=X(gx);ctx.beginPath();ctx.moveTo(sx,mapY);ctx.lineTo(sx,mapY+mapH);ctx.stroke()}
   const gz0=Math.floor((cz-mapH/(2*scale))/gStep)*gStep,gz1=cz+mapH/(2*scale)
   for(let gz=gz0;gz<=gz1;gz+=gStep){const sz=Z(gz);ctx.beginPath();ctx.moveTo(mapX,sz);ctx.lineTo(mapX+mapW,sz);ctx.stroke()}
  }
  ctx.lineJoin=ctx.lineCap='round'
  function path(pts,width,color,dash=[]){
   ctx.strokeStyle=color;ctx.lineWidth=width
   if(ctx.setLineDash)ctx.setLineDash(dash)
   ctx.beginPath()
   for(let i=0;i<pts.length;i++)ctx[i?'lineTo':'moveTo'](X(pts[i].x),Z(pts[i].z))
   ctx.stroke()
   if(ctx.setLineDash)ctx.setLineDash([])
  }
  drawWorldLayers(ctx,X,Z,scale,mapX,mapY,mapW,mapH,overview,cockpit,city,now)
  // NH 19 route shield along southern highway bypass in overview mode
  if(overview){
   const sx=X(-80),sy=Z(1460)+12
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
   const px=target.x??pathAt(target.s,-2.38).x,pz=target.z??pathAt(target.s,-2.38).z,tx=X(px),tz=Z(pz)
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
  const barLen=Math.min(82,scale*(overview?1000:100))
  const bx=mapX+mapW-barLen-12,by=mapY+mapH-11
  ctx.fillStyle='#0c1821cc';ctx.fillRect(bx-6,by-19,barLen+12,24)
  ctx.fillStyle='#fff';ctx.fillRect(bx,by,barLen,2.5)
  ctx.font='bold 11px Arial';ctx.fillText(overview?'1 km':'100 m',bx+barLen*.5,by-5)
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


// Full-size interactive World Map overlay opened with the M key (pan, scroll/button zoom, live traffic & signals).
export function createBigMap(root,canvas,controls={}){
 if(!root||!canvas)return {toggle(){},close(){},isOpen:()=>false,update(){}}
 const ctx=canvas.getContext('2d')
 let open=false,cx=-50,cz=-90,scale=.24,dragging=false,dragX=0,dragY=0,lastDraw=-Infinity,followTruck=false

 function clampView(){
  scale=Math.max(.14,Math.min(2.4,scale))
  cx=Math.max(-2700,Math.min(2600,cx))
  cz=Math.max(-1900,Math.min(1850,cz))
 }
 function fitOverview(){
  cx=60;cz=40;scale=Math.min((canvas.width-80)/920,(canvas.height-80)/1180)
  followTruck=false;clampView();lastDraw=-Infinity
 }
 function centerOn(t){
  if(!t)return
  cx=t.x||0;cz=t.z||0;scale=Math.max(scale,.55);followTruck=true;clampView();lastDraw=-Infinity
 }
 function setOpen(next,t){
  open=!!next
  root.hidden=!open
  if(open){
   if(canvas.clientWidth>200&&canvas.clientHeight>150){
    canvas.width=Math.round(canvas.clientWidth*Math.min(window.devicePixelRatio||1,2))
    canvas.height=Math.round(canvas.clientHeight*Math.min(window.devicePixelRatio||1,2))
   }
   fitOverview()
   if(t)update(t,null,null,performance.now(),true)
  }
 }
 function toggle(t){setOpen(!open,t);return open}
 function close(){if(open)setOpen(false)}
 const isOpen=()=>open

 if(controls.closeBtn)controls.closeBtn.onclick=()=>close()
 if(controls.zoomIn)controls.zoomIn.onclick=()=>{scale*=1.35;clampView();lastDraw=-Infinity}
 if(controls.zoomOut)controls.zoomOut.onclick=()=>{scale/=1.35;clampView();lastDraw=-Infinity}
 if(controls.fitBtn)controls.fitBtn.onclick=()=>fitOverview()
 if(controls.centerBtn)controls.centerBtn.onclick=()=>{followTruck=true;lastDraw=-Infinity}

 canvas.addEventListener?.('pointerdown',e=>{
  if(!open)return
  dragging=true;followTruck=false;dragX=e.clientX;dragY=e.clientY
  canvas.setPointerCapture?.(e.pointerId)
 })
 canvas.addEventListener?.('pointermove',e=>{
  if(!dragging)return
  const ratio=canvas.width/Math.max(1,canvas.clientWidth)
  cx-=(e.clientX-dragX)*ratio/scale
  cz-=(e.clientY-dragY)*ratio/scale
  dragX=e.clientX;dragY=e.clientY
  clampView();lastDraw=-Infinity
 })
 const endDrag=()=>{dragging=false}
 canvas.addEventListener?.('pointerup',endDrag)
 canvas.addEventListener?.('pointercancel',endDrag)
 canvas.addEventListener?.('wheel',e=>{
  if(!open)return
  e.preventDefault()
  const factor=e.deltaY<0?1.18:1/1.18
  scale*=factor;clampView();lastDraw=-Infinity
 },{passive:false})

 function update(t,city,target,now=performance.now(),force=false){
  if(!open||!ctx)return
  if(!force&&now-lastDraw<50)return
  lastDraw=now
  if(followTruck&&t){cx=t.x||0;cz=t.z||0;clampView()}
  const W=canvas.width||1280,H=canvas.height||800
  const midX=W*.5,midY=H*.5
  const X=x=>midX+scale*(x-cx),Z=z=>midY+scale*(z-cz)
  ctx.setTransform(1,0,0,1,0,0)
  ctx.fillStyle='#10212c';ctx.fillRect(0,0,W,H)
  const gStep=scale<.26?500:scale<.65?200:100
  ctx.strokeStyle='#1a3342';ctx.lineWidth=1
  const gx0=Math.floor((cx-W/(2*scale))/gStep)*gStep,gx1=cx+W/(2*scale)
  for(let gx=gx0;gx<=gx1;gx+=gStep){const sx=X(gx);ctx.beginPath();ctx.moveTo(sx,0);ctx.lineTo(sx,H);ctx.stroke()}
  const gz0=Math.floor((cz-H/(2*scale))/gStep)*gStep,gz1=cz+H/(2*scale)
  for(let gz=gz0;gz<=gz1;gz+=gStep){const sz=Z(gz);ctx.beginPath();ctx.moveTo(0,sz);ctx.lineTo(W,sz);ctx.stroke()}
  ctx.lineJoin=ctx.lineCap='round'
  drawWorldLayers(ctx,X,Z,scale,0,0,W,H,false,false,city,now,true)
  const drawShield=(wx,wz,txt,bg='#155b38')=>{
   const sx=X(wx),sy=Z(wz)
   if(sx<20||sx>W-20||sy<20||sy>H-20)return
   ctx.fillStyle=bg;ctx.strokeStyle='#fff';ctx.lineWidth=1.4
   ctx.fillRect(sx-22,sy-9,44,18);ctx.strokeRect(sx-22,sy-9,44,18)
   ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 10px Arial';ctx.fillText(txt,sx,sy+3.5)
  }
  drawShield(-1520,-760,'NH 19','#b45309')
  drawShield(-1040,120,'NH 19','#b45309')
  drawShield(440,1255,'NH 19','#b45309')
  drawShield(-1205,-960,'SH 114','#854d0e')
  drawShield(-740,-330,'RT 13','#155b38')
  drawShield(520,970,'RT 13','#155b38')
  drawShield(-230,1040,'116A','#14585a')
  drawShield(1280,332,'KALNA','#854d0e')
  if(city?.cars)for(const car of city.cars){
   const p=car.g.position,px=X(p.x),pz=Z(p.z)
   if(px<0||px>W||pz<0||pz>H)continue
   ctx.fillStyle='#99dee5';ctx.beginPath();ctx.arc(px,pz,Math.max(2.6,3.2*Math.min(1.5,scale*2)),0,Math.PI*2);ctx.fill()
  }
  if(target){
   const px=target.x??pathAt(target.s,-2.38).x,pz=target.z??pathAt(target.s,-2.38).z,tx=X(px),tz=Z(pz)
   const col=target.hold>0?'#22c55e':target.stage==='pickup'?'#ffb020':'#38bdf8'
   const pulse=10+3.5*Math.sin(now*.008)
   ctx.strokeStyle=col;ctx.lineWidth=3;ctx.beginPath();ctx.arc(tx,tz,pulse,0,Math.PI*2);ctx.stroke()
   ctx.fillStyle=col;ctx.beginPath();ctx.arc(tx,tz,5.5,0,Math.PI*2);ctx.fill()
  }
  if(t){
   ctx.save();ctx.translate(X(t.x||0),Z(t.z||0));ctx.rotate(-(t.yaw||0))
   ctx.fillStyle='#ff561e';ctx.strokeStyle='#fff';ctx.lineWidth=2.5
   ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(10,11);ctx.lineTo(0,6.5);ctx.lineTo(-10,11);ctx.closePath();ctx.fill();ctx.stroke()
   ctx.restore()
   if(controls.locEl){
    const info=describeLocation(t.x||0,t.z||0,t.roadY||0)
    controls.locEl.textContent=`${info.place} · (${Math.round(t.x||0)} m, ${Math.round(t.z||0)} m)`
   }
  }
  ctx.fillStyle='#0c1821e6';ctx.beginPath();ctx.arc(34,34,18,0,Math.PI*2);ctx.fill()
  ctx.strokeStyle='#35586c';ctx.lineWidth=1.5;ctx.stroke()
  ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 15px Arial';ctx.fillText('N',34,39)
  const meters=scale<.26?1000:scale<.65?500:scale<1.3?200:100
  const barLen=meters*scale
  const bx=W-barLen-26,by=H-22
  ctx.fillStyle='#0c1821dd';ctx.fillRect(bx-10,by-24,barLen+20,32)
  ctx.fillStyle='#fff';ctx.fillRect(bx,by,barLen,3)
  ctx.font='bold 13px Arial';ctx.fillText(meters>=1000?'1 km':meters+' m',bx+barLen*.5,by-7)
 }
 return {toggle,close,isOpen,update,centerOn,fitOverview}
}
