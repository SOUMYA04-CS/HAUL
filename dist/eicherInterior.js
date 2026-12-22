import {T,pi,tau,both,mat,group,box,cyl,tor,line,panel,label,bake,black,rubber,iron,plastic,deep,chrome,steel,red} from './parts.js'

const vinyl=mat(0x27292b,.81,.02),cabBlue=mat(0x567689,.72,0),leather=mat(0x181b1f,.71,.01)
const keyGold=mat(0xd7b368,.28,.75)

function tag(obj,action){
 obj.traverse(o=>{if(o.isMesh)o.userData.eicherAction=action})
 return obj
}

export function applyEicherMirrors(t){
 if(!t.mirrorMounts)return
 for(const item of t.mirrorMounts){
  const [pitch,yaw]=t.mirrorAdj?.[item.key]||[0,0]
  item.mount.rotation.set(item.baseRx+pitch,item.baseRy+yaw,0,'YXZ')
  const m=item.mirror
  const dir=item.baseTarget.clone().sub(m.eye)
  const q=new T.Quaternion().setFromEuler(new T.Euler(pitch*1.8,yaw*1.8,0,'YXZ'))
  dir.applyQuaternion(q)
  m.target.copy(m.eye).add(dir)
  item.mount.updateMatrix()
  m.center.set(0,0,m.kind==='rear'?.091:.086).applyMatrix4(item.mount.matrix)
  m.fresh=-Infinity
 }
}

export function buildEicherInterior(t,cab){
 t.eicherInteractives=[]
 const reg=(obj,action)=>{tag(obj,action);t.eicherInteractives.push(obj);return obj}

 // 1. Adjustable driver seat (s = +1, x = 0.598)
 const seatGrp=t.driverSeat=group(cab)
 const x=.598,back=2.002
 // Floor slide rails & suspension base
 for(const dx of [-.14,.14])box(seatGrp,iron,x+dx,1.855,1.71,.036,.024,.46,.006)
 box(seatGrp,black,x,1.936,1.711,.4,.16,.423,.03)
 box(seatGrp,cabBlue,x,2.004,1.706,.529,.154,.51,.057)
 const bRest=box(seatGrp,cabBlue,x,2.413,back,.526,.733,.161,.063);bRest.rotation.x=.122
 box(seatGrp,cabBlue,x,2.82,back+.059,.36,.236,.165,.055)
 for(const i of both){box(seatGrp,cabBlue,x+i*.227,2.431,back-.051,.088,.575,.132,.04).rotation.x=.12}
 // Seat adjustment levers (fore/aft bar & height paddle)
 const slideBar=group(seatGrp,x,1.93,1.45)
 line(slideBar,steel,[-.14,0,0],[.14,0,0],.008)
 box(slideBar,plastic,0,0,-.02,.12,.018,.032,.005)
 reg(slideBar,'seat')
 const heightLever=group(seatGrp,x+.26,1.96,1.66)
 box(heightLever,plastic,0,0,0,.025,.022,.11,.006)
 reg(heightLever,'seat')
 bake(seatGrp)

 // 2. Working Clutch, Brake & Accelerator pedals
 const pedalSpecs=[
  {key:'clutch',x:.435,w:.086,h:.11,z:.995,y:1.925,pad:rubber},
  {key:'brake',x:.58,w:.098,h:.115,z:.998,y:1.924,pad:rubber},
  {key:'pedal',x:.725,w:.074,h:.155,z:1.005,y:1.915,pad:plastic}
 ]
 t.eicherPedals={}
 for(const p of pedalSpecs){
  const piv=group(cab,p.x,2.085,.93)
  const arm=group(piv)
  line(arm,iron,[0,0,0],[0,p.y-2.085,p.z-.93],.011)
  const pad=box(arm,p.pad,0,p.y-2.085,p.z-.93,p.w,p.h,.026,.007)
  pad.rotation.x=-.39
  for(let r=-1;r<=1;r++)box(arm,iron,0,p.y-2.085+r*.024,p.z-.916-r*.008,p.w*.85,.006,.008)
  t.eicherPedals[p.key]=piv
 }

 // 3. Animated Handbrake lever (centre-right floor console)
 const hbBase=group(cab,.255,2.005,1.37)
 box(hbBase,black,0,.01,0,.082,.045,.21,.015)
 box(hbBase,iron,0,.035,-.02,.024,.05,.12,.005)
 const hbPivot=t.handbrakePivot=group(hbBase,0,.03,.04)
 const hbArm=group(hbPivot)
 line(hbArm,steel,[0,0,0],[0,.035,-.23],.012)
 box(hbArm,rubber,0,.038,-.21,.038,.042,.125,.014)
 cyl(hbArm,chrome,0,.042,-.28,.011,.022,'z',12)
 reg(hbPivot,'handbrake')

 // 4. Adjustable Steering Column, Ignition Key, Column Stalks & Steering Wheel
 const colBase=t.steeringColumn=group(cab,.598,2.031,1.056)
 cyl(colBase,black,0,-.016,-.058,.072,.225,'z')
 const colSlide=t.steeringSlide=group(colBase)
 line(colSlide,black,[0,0,0],[0,.226,.150],.064)
 // Steering column tilt/reach lock lever
 const colLock=group(colSlide,-.068,.11,.05)
 line(colLock,steel,[0,0,0],[-.045,-.02,.02],.007)
 box(colLock,plastic,-.048,-.022,.022,.038,.018,.024,.005)
 reg(colLock,'column')

 // Functional Ignition Key (right upper side of steering column, clearly visible from driver seat)
 const ignHousing=group(colSlide,.092,.198,.128)
 ignHousing.rotation.set(-.32,.28,0,'YXZ')
 cyl(ignHousing,chrome,0,0,0,.025,.032,'x',20)
 cyl(ignHousing,black,.014,0,0,.019,.01,'x',18)
 const ignKey=t.ignitionKey=group(ignHousing,.018,0,0)
 box(ignKey,keyGold,.014,0,0,.028,.011,.004)
 box(ignKey,plastic,.036,0,0,.034,.042,.014,.006)
 box(ignKey,chrome,.048,0,0,.008,.024,.008,.002)
 tor(ignKey,chrome,.058,-.014,0,.012,.0025,'z',16)
 reg(ignHousing,'ignition')

 // Left stalk: Windshield Wipers (INT / 1 / 2)
 const wiperStalk=t.wiperStalk=group(colSlide,-.055,.165,.095)
 line(wiperStalk,black,[0,0,0],[-.21,.065,-.035],.012)
 box(wiperStalk,plastic,-.215,.068,-.035,.092,.032,.042,.009)
 label(wiperStalk,'INT  1  2',-.215,.069,-.012,.064,.013,0,'#e1e5e8')
 reg(wiperStalk,'wiper')

 // Right stalk: Indicators & Lights
 const sigStalk=t.signalStalk=group(colSlide,.055,.165,.095)
 line(sigStalk,black,[0,0,0],[.195,.065,-.035],.012)
 box(sigStalk,plastic,.20,.068,-.035,.092,.032,.042,.009)
 label(sigStalk,'◀  ⇅  ▶',.20,.069,-.012,.064,.013,0,'#e1e5e8')
 reg(sigStalk,'signal')

 // Steering wheel pivot at top of column
 const pivot=group(colSlide,0,.226,.150);pivot.rotation.x=-.986
 const w=t.steering=group(pivot)
 w.scale.setScalar(.89)
 tor(w,leather,0,0,0,.237,.019,'z',64)
 tor(w,plastic,0,0,0,.234,.014,'z',64)
 for(let i=0;i<136;i++){
  const a=i*tau/136
  box(w,cabBlue,.225*Math.cos(a),.225*Math.sin(a),.0158,.0063,.00135,.0018).rotation.z=a+1.43
 }
 for(const s of both){
  for(const i of [-1,1]){
   const grip=box(w,leather,.211*s,.075*i,.001,.035,.057,.031,.013)
   grip.rotation.z=i*s*.41
  }
  const xy=[[.062,.046],[.226,.032],[.214,-.04],[.129,-.063],[.065,-.06]].map(([px,py])=>[s*px,py])
  panel(w,plastic,xy,0,.027,false,.006)
  line(w,steel,[s*.083,.042,.023],[s*.213,.031,.024],.003)
  line(w,plastic,[s*.052,-.073,0],[s*.057,-.207,0],.023)
  for(let i=0;i<2;i++){
   box(w,black,s*.158,.011-i*.031,.021,.088,.027,.012,.004)
   label(w,s>0?i?'◀   ▸':'+    −':i?'OK    >':'SET   +',s*.158,.011-i*.031,.029,.061,.014)
  }
 }
 box(w,vinyl,0,-.019,.015,.211,.163,.073,.034)
 label(w,'EICHER',0,-.055,.057,.064,.011,0,'#93999e')
 bake(w)

 // 5. Working Dashboard Switches (center console & right dash)
 const swMat=(hex)=>mat(hex,.35,.15,{emissive:0,emissiveIntensity:0})
 t.dashSwitches={}
 const consoleCenter=group(cab,-.033,2.184,.81);consoleCenter.rotation.y=.245
 const switchDefs=[
  {key:'fan',x:-.168,label:'FAN',col:0x38bdf8,action:'fan'},
  {key:'exh',x:-.112,label:'EXH',col:0xfbbf24,action:'exhaust'},
  {key:'diff',x:-.056,label:'DIFF',col:0xf97316,action:'diff'},
  {key:'hazard',x:0,label:'▲',col:0xff3b2f,action:'hazard'},
  {key:'axle',x:.112,label:'AXLE',col:0xf59e0b,action:'axle'},
  {key:'dome',x:.168,label:'☼',col:0xfde68a,action:'dome'}
 ]
 for(const sw of switchDefs){
  const m=swMat(sw.col)
  const btn=box(consoleCenter,m,sw.x,-.021,.108,.042,.042,.012,.004)
  t.dashSwitches[sw.key]={mesh:btn,mat:m,lit:sw.col}
  reg(btn,sw.action)
 }
 // Fan rotary knob on center console (middle dial of the 3 HVAC knobs)
 const fanDial=t.fanDial=group(consoleCenter,0,-.104,.142)
 cyl(fanDial,black,0,0,0,.035,.014,'z',20)
 box(fanDial,mat(0xffffff),.0,0.018,.009,.005,.016,.004)
 reg(fanDial,'fan')

 // Headlight rotary switch on right side of dash
 const hlMat=swMat(0x38bdf8)
 const hlSwitch=group(cab,.955,2.19,.915)
 cyl(hlSwitch,black,0,0,0,.028,.024,'z',18)
 const hlKnob=t.headlightKnob=box(hlSwitch,hlMat,0,0,.014,.014,.036,.014,.004)
 t.dashSwitches.lights={mesh:hlKnob,mat:hlMat,lit:0x38bdf8}
 reg(hlSwitch,'lights')

 // 6. Cabin Fan (mounted on driver-side upper header, aimed at driver, clear of front mirror sightline)
 const fanMount=group(cab,.26,2.89,.62)
 fanMount.rotation.set(.26,.42,0,'YXZ')
 box(fanMount,black,0,.115,-.03,.042,.11,.036,.01)
 cyl(fanMount,iron,0,0,0,.032,.048,'z',16)
 tor(fanMount,chrome,0,0,.032,.112,.006,'z',28)
 tor(fanMount,black,0,0,.01,.112,.005,'z',28)
 for(let i=0;i<4;i++){
  const a=i*pi/2
  line(fanMount,chrome,[0,0,.038],[.108*Math.cos(a),.108*Math.sin(a),.032],.0025)
 }
 const blades=t.cabinFanBlades=group(fanMount,0,0,.022)
 cyl(blades,plastic,0,0,0,.024,.022,'z',14)
 for(let i=0;i<4;i++){
  const b=group(blades);b.rotation.z=i*pi/2
  const fin=box(b,cabBlue,.054,0,0,.076,.028,.004,.002)
  fin.rotation.x=.38
 }
 reg(fanMount,'fan')

 // 7. Interior Dome Light (headliner)
 const dome=group(cab,0,3.074,1.06)
 box(dome,plastic,0,0,0,.22,.024,.11,.01)
 const domeMat=t.domeLensMat=mat(0xe8ecf0,.22,.05,{emissive:0xffdfa8,emissiveIntensity:0})
 const lens=box(dome,domeMat,0,-.01,0,.16,.014,.075,.005)
 box(dome,black,.09,-.012,0,.022,.01,.026,.003)
 reg(dome,'dome')
 const domeLight=t.domePointLight=new T.PointLight(0xffe6bd,0,3.4,1.35)
 domeLight.position.set(0,2.98,1.12)
 cab.add(domeLight)

 t.handbrakeAnim=t.handbrake?1:0
 t.keyAnim=t.ignition==='running'?.9:t.acc?.45:0
 t.wiperPhase=0
 t.wiperSweep=0
}

export function updateEicherInterior(t,dt,now){
 if(t.v||!t.eicherPedals)return
 // Driver seat position
 if(t.driverSeat){
  t.driverSeat.position.set(0,t.seatY||0,t.seatZ||0)
 }
 // Steering column tilt & reach
 if(t.steeringColumn){
  t.steeringColumn.rotation.x=t.colTilt||0
  const r=t.colReach||0
  t.steeringSlide.position.set(0,r*.833,r*.553)
 }
 // Pedals (clutch, brake, accelerator)
 t.eicherPedals.clutch.rotation.x=(t.clutchPedal??t.clutch??0)*.28
 t.eicherPedals.brake.rotation.x=(t.brakeDemand??t.brake??0)*.26
 t.eicherPedals.pedal.rotation.x=(t.pedal||0)*.28

 // Handbrake lever animation (manual park or emergency spring brake)
 const hbGoal=t.handbrake||t.springBrake?1:0
 t.handbrakeAnim+=(hbGoal-(t.handbrakeAnim||0))*Math.min(1,dt*14)
 if(t.handbrakePivot)t.handbrakePivot.rotation.x=t.handbrakeAnim*.56

 // Ignition key animation
 const keyGoal=t.ignition==='starting'?1.35:t.ignition==='running'?.9:t.ignition==='stalled'||t.acc?.45:0
 t.keyAnim+=(keyGoal-(t.keyAnim||0))*Math.min(1,dt*16)
 if(t.ignitionKey)t.ignitionKey.rotation.x=t.keyAnim

 // Column stalks
 if(t.wiperStalk)t.wiperStalk.rotation.z=(t.wiperMode||0)*.09
 if(t.signalStalk)t.signalStalk.rotation.z=(t.signal===2?0:(t.signal||0))*.14

 // Dashboard switches & indicator lights
 const powered=!t.batDead&&(t.ignition==='running'||t.ignition==='stalled'||t.acc)
 const bus=t.batDead?0:(t.busPower??1)
 if(t.dashSwitches){
  const setLit=(key,on,intensity=1.2)=>{
   const sw=t.dashSwitches[key];if(!sw)return
   sw.mat.emissive.setHex(on?sw.lit:0)
   sw.mat.emissiveIntensity=on?intensity*bus:0
  }
  setLit('fan',powered&&(t.fanSpeed||0)>0)
  setLit('exh',powered&&!!t.exhaustBrake)
  setLit('diff',powered&&!!t.diffLock)
  setLit('hazard',t.signal===2&&(t.flags&1),1.5)
  setLit('dome',!t.batDead&&!!t.domeLight,1.3)
  setLit('axle',powered&&(t.lift||0)>.5)
  setLit('lights',powered&&!!t.headlights)
 }
 if(t.fanDial)t.fanDial.rotation.z=-(t.fanSpeed||0)*.48
 if(t.headlightKnob)t.headlightKnob.rotation.z=t.headlights?-.55:0

 // Cabin fan blades
 if(t.cabinFanBlades){
  const speed=powered?[0,12,22,34][t.fanSpeed||0]*bus:0
  t.cabinFanBlades.rotation.z+=speed*dt
 }

 // Interior dome light
 const domeOn=!!t.domeLight&&!t.batDead&&(powered||t.ignition==='off')
 if(t.domeLensMat)t.domeLensMat.emissiveIntensity=domeOn?1.6*bus:0
 if(t.domePointLight)t.domePointLight.intensity=domeOn?1.45*bus:0

 // Windshield wipers & washer
 if(t.washer>0){
  t.washer=Math.max(0,t.washer-dt)
 }
 if(t.washerJets){
  const spray=t.washer>1.7&&powered
  for(const jet of t.washerJets)jet.visible=spray
  if(t.washerJetMat)t.washerJetMat.opacity=spray?.35+.15*Math.sin(now*.04):0
 }
 if(t.washerFilm){
  const wf=t.washerFilm,active=t.washer>0&&powered
  wf.mesh.visible=active&&wf.drops.length>0
  if(active){
   const ctx=wf.mat.map.image.getContext('2d'),W=512,H=256
   if(t.washer>1.7&&wf.drops.length<90){
    for(const cx of [100,256,412]){
     for(let k=0;k<2;k++)wf.drops.push({x:cx+(Math.random()-.5)*75,y:125+(Math.random()-.5)*45,vy:18+Math.random()*28,r:2+Math.random()*3.5,a:.55+Math.random()*.35})
    }
   }
   ctx.clearRect(0,0,W,H)
   const sw=t.wiperSweep||0
   for(let i=wf.drops.length-1;i>=0;i--){
    const d=wf.drops[i]
    d.y+=d.vy*dt;d.a-=dt*.18
    // Clear droplets swept by the 3 wiper arcs
    const dy=H-d.y
    for(const px of [12,175,342]){
     const dx=d.x-px,ang=Math.atan2(dy,dx)
     if(dx>0&&dy>0&&Math.hypot(dx,dy)<185&&ang<sw*1.15+.12&&ang>sw*1.15-.25)d.a=0
    }
    if(d.a<=.02||d.y>H){wf.drops.splice(i,1);continue}
    ctx.fillStyle=`rgba(225,244,255,${d.a.toFixed(2)})`
    ctx.beginPath();ctx.ellipse(d.x,d.y,d.r,d.r*2.4,0,0,Math.PI*2);ctx.fill()
   }
   wf.mat.opacity=1;wf.mat.map.needsUpdate=true;wf.mesh.visible=wf.drops.length>0
  }else if(wf.drops.length){
   wf.drops.length=0;wf.mesh.visible=false
  }
 }
 const activeWiper=powered&&((t.wiperMode||0)>0||t.washer>0)
 if(t.eicherWipers?.length){
  let angle=0
  if(activeWiper){
   const m=t.washer>0?2:(t.wiperMode||0)
   if(m===1){
    const cycle=(now/1000)%3.5
    if(cycle<1.1)angle=Math.sin(cycle/1.1*Math.PI)
   }else{
    const hz=(m===3?1.55:1.0)*(.55+.45*bus)
    t.wiperPhase=(t.wiperPhase||0)+dt*hz*Math.PI*2
    angle=.5-.5*Math.cos(t.wiperPhase)
   }
   t.wiperSweep=angle
  }else if((t.wiperSweep||0)>.005){
   t.wiperSweep=Math.max(0,t.wiperSweep-dt*2.2)
   angle=t.wiperSweep
  }else{
   t.wiperSweep=0
   t.wiperPhase=0
  }
  for(const w of t.eicherWipers){
   w.pivot.quaternion.setFromAxisAngle(w.normal,angle*1.50)
  }
 }
}
