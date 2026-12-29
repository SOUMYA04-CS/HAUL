import {fuelText,temperature,engineTemperature} from './telemetry.js'
import {isFailureActive,getActiveFailures} from './failures.js'
import {displayGear} from './drivetrain.js'
import {buildLever} from './lever.js'
import {buildEicherInterior,buildEicherSeat,buildWaterBottle} from './eicherInterior.js'
import {EICHER_COCKPIT_DZ} from './physics.js'
import {getCrankElectricalState,getGaugeCalibrationState} from './electrical.js'
import {T,pi,tau,both,V,mat,group,mesh,box,cyl,tor,line,path,panel,side,label,decal,bake,canvas,black,rubber,iron,plastic,deep,rim,chrome,steel,orange,white,lens,red,diskLogo} from './parts.js'
const cloth=mat(0x343338,.96,0),vinyl=mat(0x27292b,.81,.02),pearl=mat(0xb6b1a9,.86,.01),blue=mat(0x567689,.72,0),leather=mat(0x181b1f,.71,.01)
function pressureDisplay(t){
 const m=canvas(960,440),c=m.map.image.getContext('2d')
 m.transparent=false;m.depthWrite=true;m.toneMapped=false
 let last=''
 function text(value,x,y,size,col='#f3fcff'){
  c.font='bold '+size+'px Arial';c.fillStyle=col;c.textAlign='center';c.textBaseline='middle';c.fillText(value,x,y)
 }
 const accent=t.v?'#7fddff':'#ffc564'
 t.pressureMap=m.map
 t.pressureUpdate=()=>{
  const lifted=!t.v&&t.lift>0
  const key=t.tyres.map(row=>row.map(r=>r.bar.toFixed(1)).join()).join('/')+lifted
  if(last===key)return
  last=key
  c.fillStyle='#06121c';c.fillRect(0,0,960,440)
  c.fillStyle='#142d3e';c.fillRect(0,0,960,64)
  text('LEFT',216,34,34,accent);text('TYRES  /  bar',480,34,33);text('RIGHT',744,34,34,accent)
  const h=368/t.tyres.length
  t.tyres.forEach((row,i)=>{
   const y=68+(i+.5)*h,up=i===2&&lifted
   c.fillStyle=i%2?'#112333':'#0c1c29';c.fillRect(8,y-h/2+2,944,h-4)
   text(up?'3 ↑':i+1,480,y,40,up?accent:'#9cb4c6')
   row.forEach(({bar,cold},j)=>{
    const x=(row.length===2?[215,745]:[110,323,637,850])[j]
    const color=bar<cold*.8||bar>cold*1.25?'#ff755b':up?'#bed1da':'#66edcc'
    c.fillStyle=color;c.fillRect(x-68,y-18,7,36)
    text(bar.toFixed(1),x+10,y,49,color)
   })
  })
  m.map.needsUpdate=true
 }
 t.pressureUpdate()
 return m
}
export const EICHER_LCD_PAGES=4
export function handleEicherLcdButton(t,btn){
 if(!t||t.v)return 0
 const cur=Number.isInteger(t.lcdPage)?t.lcdPage:0
 if(btn==='esc'){t.lcdPage=0}
 else if(btn==='prev'){t.lcdPage=(cur+EICHER_LCD_PAGES-1)%EICHER_LCD_PAGES}
 else if(btn==='next'){t.lcdPage=(cur+1)%EICHER_LCD_PAGES}
 else if(btn==='ent'){
  if(cur===3){t.trip=0;t.lcdResetAck=2.0}
  else{t.lcdPage=(cur+1)%EICHER_LCD_PAGES}
 }
 return t.lcdPage
}
export function computeEicherClusterState(t,speedOverride,rpmOverride,gearOverride){
 const powered=!t.batDead&&(t.ignition!=='off'||!!t.acc)
 const cal=getGaugeCalibrationState(t)
 const sweep=(live)=>cal.active?(live*(1-cal.blend)+cal.frac*cal.blend):live
 const bulbCheck=t.ignition==='starting'||cal.active
 const spd=powered?Math.max(0,Math.min(120,speedOverride??Math.abs(t.speed||0)*3.6)):0
 const rpm=powered?Math.max(0,Math.min(3000,rpmOverride??(t.rpm||0))):0
 const liveFuel=powered?Math.max(0,Math.min(1,(t.fuel||0)/Math.max(1,t.fuelCap||350))):0
 const coolantC=typeof t.temp==='number'&&Number.isFinite(t.temp)?t.temp:32
 const liveCoolant=powered?Math.max(0,Math.min(1,(coolantC-40)/80)):0
 const speedFrac=powered?sweep(spd/120):0
 const rpmFrac=powered?sweep(rpm/3000):0
 const fuelFrac=powered?sweep(liveFuel):0
 const coolantFrac=powered?sweep(liveCoolant):0
 const airP=Math.max(0,Math.min(12,t.airPrimary??t.air??0))
 const airS=Math.max(0,Math.min(12,t.airSecondary??t.air??0))
 const altFail=isFailureActive(t,'alternatorFailure')
 const beam=powered?(t.beamMode||(t.headlights?1:0)):0
 const odoKm=14826+Math.floor((t.trip||0)/1000)
 const tripKm=((t.trip||0)/1000).toFixed(1)
 const lowRpm=t.ignition!=='running'||rpm<300
 const warnings={
  battery:powered&&(bulbCheck||!!t.batLow||!!t.altFault||altFail||((!t.alternator||!!t.batDischarging)&&t.ignition==='running')||(t.battery??25.2)<23.2),
  park:powered&&(bulbCheck||!!t.handbrake||!!t.springBrake),
  oil:powered&&(bulbCheck||lowRpm||!!t.oilLow||!!t.oilLevelLow),
  engine:powered&&(bulbCheck||!!t.overheating||!!t.criticalOverheat||coolantC>103||(t.lugging||0)>.35||(t.engineWear||0)>.4),
  air:powered&&(bulbCheck||!!t.lowAirWarning||!!t.airLow||airP<5.5||airS<5.5),
  fuelLow:powered&&(bulbCheck||(t.fuel??30)<20),
  coolantHot:powered&&(bulbCheck||!!t.overheating||!!t.coolantLow||coolantC>100),
  brakeHot:powered&&(bulbCheck||(t.brakeTemp||32)>255||(t.brakeWear??100)<25),
  clutchHot:powered&&(bulbCheck||(t.clutchTemp||32)>220),
  exhaust:powered&&(bulbCheck||!!t.exhaustBrake),
  diff:powered&&(bulbCheck||!!t.diffLock),
  liftAxle:powered&&(bulbCheck||(t.lift||0)>.5)
 }
 const rpmZone=rpm>=2400?'red':rpm>=2100?'yellow':rpm>=1100&&rpm<=1800?'green':'normal'
 return {
  powered,bulbCheck,beam,calibrating:cal.active,
  speedKmh:spd,speedFrac,
  rpm,rpmFrac,rpmZone,
  fuelLiters:t.fuel||0,fuelCap:t.fuelCap||350,fuelFrac,
  coolantC,coolantFrac,
  airPrimary:airP,airSecondary:airS,
  gear:gearOverride??displayGear(t),
  odoKm,tripKm,
  lcdPage:Number.isInteger(t.lcdPage)?t.lcdPage:0,
  warnings
 }
}
function display(t){
 const m=canvas(1024,350),c=m.map.image.getContext('2d'),v=t.v
 m.transparent=false;m.depthWrite=true;m.toneMapped=false
 function text(value,x,y,size,col='#eff8ff'){
  c.font='bold '+size+'px Arial';c.fillStyle=col;c.textAlign='center';c.textBaseline='middle';c.fillText(value,x,y)
 }
 const accent=v?'#81d8ff':'#ffc261'
 function dial(x,value,limit,tag,total){
  c.save();c.translate(x,184);c.rotate(-2.27)
  for(let i=0;i<=50;i++){
   c.fillStyle=i>42?'#e95643':i%5?'#56849c':'#cae8ff'
   c.fillRect(-2,-147,i%5?3:5,i%5?9:16)
   if(i%5===0){
    c.save();c.translate(0,-110);c.rotate(2.27-i*4.54/50)
    text(i*total/50,0,0,22);c.restore()
   }
   c.rotate(4.54/50)
  }
  c.restore()
  c.save();c.translate(x,184);c.rotate(-2.27+4.54*Math.min(1,value/limit))
  c.fillStyle='#ff6549';c.fillRect(-3,-128,6,132);c.restore()
  c.beginPath();c.arc(x,184,12,0,tau);c.fillStyle='#d8ebf3';c.fill()
  text(tag,x,257,22)
 }
 let old=''
 t.instrument=(speed,rpm,gear,brake)=>{
  t.pressureUpdate?.();t.statusUpdate?.()
  const elec=getCrankElectricalState(t)
  if(t.tyreScreen?.material?.color){
   const tScale=!elec.tabPowered?.04:(elec.cranking?(elec.lowPowerOn?elec.lowPowerMult:.08):elec.lowPowerMult)
   t.tyreScreen.material.color.setScalar(tScale)
  }
  const fuel=fuelText(t),temp=temperature(t)
  const powered=elec.tabPowered
  const bulbCheck=!v&&t.ignition==='starting'
  const altFail=isFailureActive(t,'alternatorFailure')
  const beam=t.beamMode||(t.headlights?1:0)
  const exactSpeed=Math.abs(t.speed||0)*3.6
  const cal=getGaugeCalibrationState(t)
  const calSig=cal.active?('K'+Math.round(cal.frac*60)+':'+Math.round(cal.blend*20)):''
  const crankSig=elec.cranking?('C'+elec.blinkPhase+':'+Math.round(elec.lowPowerMult*20)):('N'+Math.round(elec.lowPowerMult*10))
  const key=[v?speed:Math.round(exactSpeed*4),Math.round(rpm/(v?25:6)),gear,brake>.1,t.flags,beam,fuel,temp,Math.round(t.temp||32),t.ignition,!!t.acc,crankSig,calSig,!!t.handbrake,!!t.springBrake,!!t.exhaustBrake,!!t.diffLock,!!t.lowAirWarning,!!t.batDead,!!t.batLow,!!t.altFault,altFail,!!t.starterOverheated,!!t.coolantLow,!!t.oilLow,!!t.oilLevelLow,!!t.criticalOverheat,Math.round((t.battery??25.2)*2),(t.lugging||0)>.3,(t.brakeTemp||32)>255,(t.clutchTemp||32)>220,t.wiperMode||0,t.washer>0,(t.lift||0)>.5,Math.floor((t.trip||0)/100),Math.round((t.airPrimary??t.air??8.2)*10),Math.round((t.airSecondary??t.air??8.2)*10),Math.round((t.boost||0)*10),t.lcdPage||0,Math.round(t.oilBar??0),getActiveFailures(t).length].join()
  if(old===key)return
  old=key
  if(!v){
   // Authentic Eicher BS4/Pro analogue + amber-LCD instrument cluster
   const st=computeEicherClusterState(t,exactSpeed,rpm,gear)
   const bus=elec.highPowerMult
   const lowOn=st.powered&&(!elec.cranking||elec.lowPowerOn)
   c.fillStyle='#13161a';c.fillRect(0,0,1024,350)
   const drawMainDial=(cx,cy,r,frac,majorMax,majorStep,minorPerMajor,subLabel,zones)=>{
    c.save()
    // Recessed dark bezel ring
    c.fillStyle='#0c0e11';c.beginPath();c.arc(cx,cy,r+10,0,tau);c.fill()
    c.strokeStyle='#2c333b';c.lineWidth=4;c.beginPath();c.arc(cx,cy,r+9,0,tau);c.stroke()
    c.fillStyle='#171a1f';c.beginPath();c.arc(cx,cy,r,0,tau);c.fill()
    // Sweep from bottom-left (~160 deg) clockwise around top to lower-right (~25 deg): span = 225 deg (3.927 rad)
    const a0=2.76,span=3.86
    if(zones){
     for(const [z0,z1,col] of zones){
      c.strokeStyle=col;c.lineWidth=8;c.lineCap='butt'
      c.beginPath();c.arc(cx,cy,r-10,a0+span*z0,a0+span*z1);c.stroke()
     }
    }
    const totalMajors=majorMax/majorStep,totalTicks=totalMajors*minorPerMajor
    for(let i=0;i<=totalTicks;i++){
     const f=i/totalTicks,ang=a0+span*f,isMaj=i%minorPerMajor===0,isHalf=minorPerMajor===4&&i%2===0
     const rOut=r-6,rIn=isMaj?r-24:isHalf?r-18:r-14
     const tickCol=zones&&f>=24/30?'#ef4444':zones&&f>=21/30?'#facc15':'#f1f5f9'
     c.strokeStyle=st.powered?tickCol:'#646d75'
     c.lineWidth=isMaj?4.2:isHalf?2.8:1.8
     c.beginPath();c.moveTo(cx+Math.cos(ang)*rIn,cy+Math.sin(ang)*rIn);c.lineTo(cx+Math.cos(ang)*rOut,cy+Math.sin(ang)*rOut);c.stroke()
     if(isMaj){
      const nr=r-44
      text(String(Math.round(i/minorPerMajor*majorStep)),cx+Math.cos(ang)*nr,cy+Math.sin(ang)*nr,22,st.powered?'#f8fafc':'#78828a')
     }
    }
    text(subLabel,cx,cy-28,16,st.powered?'#d8e2ea':'#687178')
    // Inner decorative ring & animated red needle
    c.strokeStyle='#343b42';c.lineWidth=2;c.beginPath();c.arc(cx,cy,32,0,tau);c.stroke()
    const na=a0+span*Math.max(0,Math.min(1,frac))
    c.save();c.translate(cx,cy);c.rotate(na)
    c.fillStyle='#ef291f'
    c.beginPath();c.moveTo(-18,-3.5);c.lineTo(r-16,-1.6);c.lineTo(r-16,1.6);c.lineTo(-18,3.5);c.closePath();c.fill()
    c.restore()
    c.fillStyle='#23282e';c.beginPath();c.arc(cx,cy,14,0,tau);c.fill()
    c.strokeStyle='#4a535c';c.lineWidth=2;c.stroke()
    c.restore()
   }
   const drawSubDial=(cx,cy,r,frac,loLbl,hiLbl,isRightArc,redLow,iconKind)=>{
    c.save()
    c.fillStyle='#0d1014';c.beginPath();c.arc(cx,cy,r+6,0,tau);c.fill()
    c.strokeStyle='#2b3138';c.lineWidth=2.5;c.stroke()
    // Fuel (left sub-dial): arc on right-top side E(bottom) -> F(top); Temp (right sub-dial): arc on left-top side C(bottom) -> H(top)
    const aStart=isRightArc?0.42:2.72,aEnd=isRightArc?-1.38:4.52
    // Red zone arc
    c.strokeStyle='#e53935';c.lineWidth=5
    if(redLow){
     c.beginPath();c.arc(cx,cy,r-5,aStart,aStart+(aEnd-aStart)*.20,aEnd<aStart);c.stroke()
    }else{
     c.beginPath();c.arc(cx,cy,r-5,aStart+(aEnd-aStart)*.78,aEnd,aEnd<aStart);c.stroke()
    }
    for(let i=0;i<=8;i++){
     const f=i/8,ang=aStart+(aEnd-aStart)*f,big=i%4===0
     c.strokeStyle=(redLow?i<=1:i>=7)?'#ff4d42':(st.powered?'#eef4f8':'#687078')
     c.lineWidth=big?3:1.8
     c.beginPath();c.moveTo(cx+Math.cos(ang)*(r-(big?14:10)),cy+Math.sin(ang)*(r-(big?14:10)));c.lineTo(cx+Math.cos(ang)*(r-2),cy+Math.sin(ang)*(r-2));c.stroke()
    }
    const lx0=cx+Math.cos(aStart)*(r-24),ly0=cy+Math.sin(aStart)*(r-24)
    const lx1=cx+Math.cos(aEnd)*(r-24),ly1=cy+Math.sin(aEnd)*(r-24)
    text(loLbl,lx0,ly0,14,redLow?'#ff5247':'#eef4f8')
    text(hiLbl,lx1,ly1,14,redLow?'#eef4f8':'#ff5247')
    text(iconKind==='fuel'?'⛽':'🌡',cx+(isRightArc?-8:8),cy-12,15,st.powered?'#dfe8ef':'#666e75')
    const na=aStart+(aEnd-aStart)*Math.max(0,Math.min(1,frac))
    c.save();c.translate(cx,cy);c.rotate(na)
    c.fillStyle='#ef291f';c.fillRect(-6,-2,r-6,4)
    c.restore()
    c.fillStyle='#242930';c.beginPath();c.arc(cx,cy,9,0,tau);c.fill()
    c.restore()
   }
   // Left: 0-120 km/h Speedometer + lower Fuel gauge + red Battery lamp + Low/High beam lamp
   drawMainDial(186,148,112,st.speedFrac,120,20,4,'km/h',null)
   drawSubDial(244,284,46,st.fuelFrac,'E','F',true,true,'fuel')
   // Red Battery warning icon to left of Fuel gauge
   {
    const bx=126,by=278,on=st.warnings.battery
    c.strokeStyle=on?'#ff3b30':'#282e34';c.fillStyle=on?'#ff3b30':'#282e34';c.lineWidth=2.6
    c.strokeRect(bx-16,by-10,32,20);c.fillRect(bx-11,by-14,6,4);c.fillRect(bx+5,by-14,6,4)
    text('−  +',bx,by+1,13,on?'#ff3b30':'#282e34')
   }
   // Green LOW / Blue HIGH headlight beam indicator beside lower-right of Speedometer
   {
    const hx=316,hy=262,isHigh=st.beam===2,isOn=st.beam>0
    c.strokeStyle=isOn?(isHigh?'#38bdf8':'#22c55e'):'#262d33';c.lineWidth=3
    c.beginPath();c.arc(hx+4,hy,11,-pi*.5,pi*.5);c.closePath();c.stroke()
    for(let q=-1;q<=1;q++){c.beginPath();c.moveTo(hx-2,hy+q*7);c.lineTo(hx-15,(isHigh?hy:hy+4)+q*7);c.stroke()}
   }
   // Right: 0-30 x100 RPM Tachometer (Green/Yellow/Red zones) + lower Coolant Temp gauge
   drawMainDial(838,148,112,st.rpmFrac,30,5,5,'×100 r/min',[[11/30,18/30,'#22c55e'],[21/30,24/30,'#facc15'],[24/30,1,'#ef4444']])
   drawSubDial(780,284,46,st.coolantFrac,'C','H',false,false,'temp')
   // Top central warning strip: Turn indicators + centered red (P) + status lamps
   for(const s of both){
    c.save();c.translate(512+s*148,28);c.scale(s,1)
    c.fillStyle=t.flags&(s<0?1:2)?'#4ade80':'#262e34'
    c.fill(new Path2D('M-18 -6 L0 -6 L0 -13 L18 0 L0 13 L0 6 L-18 6 Z'));c.restore()
   }
   text('(P)',512,28,24,(lowOn&&st.warnings.park)?'#ff3b30':'#2a2f35')
   const lampRow=[
    [392,'OIL',st.warnings.oil,'#ff3b30'],[436,'ENG',st.warnings.engine,'#f59e0b'],
    [474,'AIR',st.warnings.air,'#ff3b30'],[550,'BRK',st.warnings.brakeHot,'#f59e0b'],
    [590,'EXH',st.warnings.exhaust,'#facc15'],[632,'DIFF',st.warnings.diff,'#facc15']
   ]
   for(const [lx,lbl,on,col] of lampRow)text(lbl,lx,50,12,(lowOn&&on)?col:'#252b31')
   // Central Amber Backlit Monochrome LCD (352, 66, 320x186)
   const lx=352,ly=66,lw=320,lh=186
   c.fillStyle='#0a0c0e';c.fillRect(lx-4,ly-4,lw+8,lh+8)
   if(lowOn){
    const g=c.createLinearGradient(lx,ly,lx,ly+lh)
    const bScale=elec.cranking?(.16+.84*elec.lowPowerMult):(.32+.68*elec.lowPowerMult)
    g.addColorStop(0,`rgb(${Math.round(244*bScale)},${Math.round(156*bScale)},${Math.round(36*bScale)})`)
    g.addColorStop(1,`rgb(${Math.round(216*bScale)},${Math.round(126*bScale)},${Math.round(22*bScale)})`)
    c.fillStyle=g;c.fillRect(lx,ly,lw,lh)
    c.strokeStyle='#7a4408';c.lineWidth=2;c.strokeRect(lx+2,ly+2,lw-4,lh-4)
    const ink='#211304',muted='#6e410d'
    const ltxt=(val,x,y,sz,align='left',col=ink)=>{c.font='bold '+sz+'px Arial';c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';c.fillText(val,x,y)}
    // Header bar inside amber LCD
    const pgNames=['MAIN','AIR & FLUIDS','ELEC & FAULTS','TRIP RESET']
    ltxt('VAJRA · '+pgNames[st.lcdPage],lx+10,ly+16,12,'left',muted)
    ltxt((st.lcdPage+1)+'/'+EICHER_LCD_PAGES,lx+lw-10,ly+16,12,'right',muted)
    c.fillStyle=muted;c.fillRect(lx+8,ly+26,lw-16,1.5)
    if(st.lcdPage===0){
     // Page 0: Classic Gear + Fuel + Dual Primary/Secondary Brake Air Bar Graphs + ODO/TRIP
     ltxt('GEAR',lx+12,ly+44,12,'left',muted)
     ltxt(st.gear,lx+16,ly+76,40,'left',ink)
     ltxt('FUEL',lx+84,ly+44,12,'left',muted)
     ltxt(fuel+' L',lx+84,ly+66,20,'left',ink)
     // Horizontal fuel bar
     c.strokeStyle=ink;c.lineWidth=1.5;c.strokeRect(lx+84,ly+84,112,12)
     c.fillStyle=ink;c.fillRect(lx+86,ly+86,108*st.fuelFrac,8)
     // Dual Vertical Primary (1) & Secondary (2) Brake Air Bar Graphs (0-12 bar)
     for(const [bi,barVal,tag] of [[0,st.airPrimary,'1'],[1,st.airSecondary,'2']]){
      const bx=lx+216+bi*48,by=ly+36,bw=34,bh=88
      ltxt('P'+tag,bx+bw/2,by+6,11,'center',muted)
      c.strokeStyle=ink;c.lineWidth=1.5;c.strokeRect(bx,by+14,bw,bh-24)
      const segs=8,filled=Math.round((barVal/12)*segs)
      for(let k=0;k<segs;k++){
       const sy=by+bh-13-(k+1)*7.5
       c.fillStyle=k<filled?ink:'rgba(33,19,4,0.16)'
       c.fillRect(bx+3,sy,bw-6,5.5)
      }
      ltxt(barVal.toFixed(1),bx+bw/2,by+bh-1,12,'center',ink)
     }
     // Active warnings line
     const activeW=[]
     if(st.warnings.park)activeW.push('PARK')
     if(st.warnings.air)activeW.push('LOW AIR')
     if(st.warnings.oil)activeW.push('LOW OIL')
     if(st.warnings.coolantHot)activeW.push('HOT COOL')
     if(st.warnings.battery)activeW.push('BAT/ALT')
     if(st.warnings.liftAxle)activeW.push('AXLE UP')
     if(st.warnings.fuelLow)activeW.push('LOW FUEL')
     c.fillStyle=muted;c.fillRect(lx+8,ly+134,lw-16,1.2)
     ltxt(st.calibrating?'CALIBRATING GAUGES…':(activeW.length?'WARN: '+activeW.slice(0,3).join(' · '):'STATUS: SYSTEMS OK'),lx+12,ly+148,13,'left',ink)
     ltxt('ODO '+String(st.odoKm).padStart(6,'0')+' km',lx+12,ly+170,15,'left',ink)
     ltxt('TRIP '+st.tripKm+' km',lx+lw-12,ly+170,15,'right',ink)
    }else if(st.lcdPage===1){
     ltxt('PRI AIR:  '+st.airPrimary.toFixed(1)+' bar',lx+14,ly+50,16)
     ltxt('SEC AIR:  '+st.airSecondary.toFixed(1)+' bar',lx+14,ly+76,16)
     ltxt('LIFT AIR: '+(t.liftAir??8.5).toFixed(1)+' bar',lx+14,ly+102,16)
     ltxt('OIL: '+(t.oilBar??0).toFixed(1)+' bar · '+Math.round(t.oilTemp??32)+'°C',lx+14,ly+130,15)
     ltxt('COOLANT: '+Math.round(st.coolantC)+'°C · '+Math.round(((t.coolant??34)/(t.coolantCap||34))*100)+'%',lx+14,ly+158,15)
    }else if(st.lcdPage===2){
     ltxt('24V BUS: '+(t.battery??25.2).toFixed(1)+' V  ('+Math.round(t.batCharge??100)+'%)',lx+14,ly+50,15)
     ltxt('ALT OUT: '+Math.round(t.altAmps??0)+' A / '+Math.round(t.altMaxAvail??80)+' A',lx+14,ly+76,15)
     const faults=getActiveFailures(t)
     ltxt('FAULTS ('+faults.length+'):',lx+14,ly+108,14,'left',muted)
     ltxt(faults.length?faults.slice(0,2).join(', '):'NO ACTIVE FAULTS',lx+14,ly+134,14)
     ltxt('GEAR: '+st.gear+'   FUEL: '+fuel+' L',lx+14,ly+164,15)
    }else{
     ltxt('ODOMETER: '+String(st.odoKm).padStart(6,'0')+' km',lx+14,ly+58,16)
     ltxt('TRIP DIST: '+st.tripKm+' km',lx+14,ly+88,18)
     ltxt('PRESS [ENT] TO RESET TRIP',lx+14,ly+126,14,'left',muted)
     ltxt('PRESS [ESC] FOR MAIN PAGE',lx+14,ly+154,14,'left',muted)
    }
   }else if(st.powered&&elec.cranking){
    // Brief cranking brownout blink on the amber LCD
    c.fillStyle='#2a1d0c';c.fillRect(lx,ly,lw,lh)
   }else{
    c.fillStyle='#1f1a13';c.fillRect(lx,ly,lw,lh)
    text('OFF',lx+lw/2,ly+lh/2,28,'#4a4134')
   }
   // Four physical LCD bezel buttons printed cleanly under the LCD (ESC, −, +, ENT)
   const btnLabels=['ESC','−','+','ENT']
   for(let bi=0;bi<4;bi++){
    const bx=402+bi*73,by=292
    text(btnLabels[bi],bx,by-18,15,'#d9e1e8')
    c.fillStyle='#090b0d';c.beginPath();c.arc(bx,by+12,17,0,tau);c.fill()
    c.fillStyle='#2a3036';c.beginPath();c.arc(bx,by+12,12,0,tau);c.fill()
    c.strokeStyle='#4c5660';c.lineWidth=2;c.stroke()
   }
   if(st.powered&&(elec.cranking||elec.lowPowerMult<.96)){
    const dimA=Math.min(.72,(1-elec.lowPowerMult)*(elec.cranking?.68:.52))
    c.fillStyle=`rgba(6,8,10,${dimA.toFixed(2)})`
    c.fillRect(0,0,1024,350)
   }
   m.map.needsUpdate=true
   return
  }
  c.fillStyle='#041420';c.fillRect(0,0,1024,350)
  if(v){
   text('VOLVO',155,38,33,accent);text('FMX   /   D11',870,38,30,accent)
   const vRpmDisp=cal.active?(rpm*(1-cal.blend)+cal.frac*2520*cal.blend):rpm
   text(Math.round(vRpmDisp),157,132,58);text('r/min',157,181,29,accent)
   for(let i=0;i<28;i++){
    c.fillStyle=i>=24?'#e85640':i<vRpmDisp/90?accent:'#355263'
    c.fillRect(48+i*8,247,6,i%4?-20:-32)
   }
   text('MANUAL',868,179,27,accent)
   text('AIR '+(t.air??8.4).toFixed(1)+' bar',165,296,22,(t.lowAirWarning||t.airLow)?'#ff5748':'#87d5fb')
   text('BOOST '+(t.boost||0).toFixed(1)+' bar',858,296,22,'#84edc8')
  }else{
   dial(165,powered?rpm:0,3000,'×100 RPM',30);dial(859,powered?speed:0,140,'km/h',140)
  }
  text(v?'FMX':'VAJRA',512,25,27,powered?accent:'#434c54')
  if(powered){
   text(t.ignition==='stalled'?'STALL':speed,468,78,t.ignition==='stalled'?44:80,t.ignition==='stalled'?'#ff5748':'#eff8ff')
   if(t.ignition!=='stalled')text('km/h',581,90,23,accent)
   text(gear,v?866:667,v?115:76,v?70:42,'#84edc8')
   const fuelCol=t.fuel<10?'#ff7355':accent
   const liveFuelV=Math.max(0,Math.min(1,t.fuel/(t.fuelCap||1)))
   const fuelFrac=cal.active?(liveFuelV*(1-cal.blend)+cal.frac*cal.blend):liveFuelV
   // Analog semi-circular fuel dial gauge (replacing flat fuel bar)
   const gx=438,gy=162,gr=36
   c.save()
   c.strokeStyle='#2a3a45';c.lineWidth=6.5;c.lineCap='round'
   c.beginPath();c.arc(gx,gy,gr,pi,tau);c.stroke()
   // Red reserve arc (E to ~16%)
   c.strokeStyle='#e95643';c.lineWidth=6.5
   c.beginPath();c.arc(gx,gy,gr,pi,pi+pi*.16);c.stroke()
   // Tick marks (E, 1/4, 1/2, 3/4, F)
   for(let i=0;i<=8;i++){
    const a=pi+pi*i/8,big=i%2===0
    c.strokeStyle=i<=1?'#ff7355':i%4===0?'#e6f4ff':'#6f91a6'
    c.lineWidth=big?2.4:1.4
    c.beginPath()
    c.moveTo(gx+Math.cos(a)*(gr-(big?10:7)),gy+Math.sin(a)*(gr-(big?10:7)))
    c.lineTo(gx+Math.cos(a)*(gr+2),gy+Math.sin(a)*(gr+2))
    c.stroke()
   }
   text('E',gx-gr-11,gy-2,13,'#ff7355')
   text('½',gx,gy-gr-9,11,'#b7d2e2')
   text('F',gx+gr+11,gy-2,13,'#cbe7f5')
   // Fuel needle
   const na=pi+pi*fuelFrac
   c.strokeStyle=fuelCol;c.lineWidth=3;c.lineCap='round'
   c.beginPath();c.moveTo(gx,gy);c.lineTo(gx+Math.cos(na)*(gr-8),gy+Math.sin(na)*(gr-8));c.stroke()
   c.beginPath();c.arc(gx,gy,5,0,tau);c.fillStyle='#e6f4ff';c.fill()
   text('FUEL',gx,gy-14,10,'#9cb8c9')
   c.restore()
   text(fuel+' / '+t.fuelCap+' L',582,130,fuel.length>5?21:24,fuelCol)
   text(temp,582,158,24,t.temp>103?'#ff7355':'#b3eaff')
  }else{
   text('OFF',512,115,38,'#4f5963')
  }
  if(powered){
   const warn=(wx,wy,lbl,on,col='#ff5748')=>{
    c.fillStyle=on?col:'#202830'
    c.font='bold 14px Arial';c.textAlign='center';c.textBaseline='middle'
    c.fillText(lbl,wx,wy)
   }
   if(!v){
    const odoKm=14826+Math.floor((t.trip||0)/1000)
    const tripKm=((t.trip||0)/1000).toFixed(1)
    text('ODO '+String(odoKm).padStart(6,'0')+' km   ·   TRIP '+tripKm+' km',512,184,18,'#ffd78c')
    const lowRpm=t.ignition!=='running'||rpm<300
    warn(348,210,'BAT',bulbCheck||!!t.batLow||!!t.altFault||altFail||((!t.alternator||!!t.batDischarging)&&t.ignition==='running')||(t.battery??25.2)<23.2)
    warn(402,210,'OIL',bulbCheck||lowRpm||!!t.oilLow||!!t.oilLevelLow)
    warn(456,210,'ENG',bulbCheck||!!t.overheating||!!t.criticalOverheat||(t.temp??32)>103||(t.lugging||0)>.35||(t.engineWear||0)>.4,'#ff9f1c')
    warn(512,210,'EXH',bulbCheck||!!t.exhaustBrake,'#fbbf24')
    warn(568,210,'DIFF',bulbCheck||!!t.diffLock,'#fbbf24')
    warn(624,210,'(P)',bulbCheck||!!t.handbrake||!!t.springBrake)
    warn(676,210,'WIP',bulbCheck||(t.wiperMode||0)>0||t.washer>0,'#38bdf8')
    warn(356,234,'FUEL',bulbCheck||(t.fuel??30)<20,'#ff9f1c')
    warn(416,234,'TEMP',bulbCheck||!!t.overheating||!!t.coolantLow||(t.temp??32)>100)
    warn(476,234,'AIR!',bulbCheck||!!t.lowAirWarning||!!t.airLow)
    warn(536,234,'BRK!',bulbCheck||(t.brakeTemp||32)>255||(t.brakeWear??100)<25,'#ff9f1c')
    warn(598,234,'AXLE↑',bulbCheck||(t.lift||0)>.5,'#fbbf24')
    warn(662,234,'CLT!',bulbCheck||(t.clutchTemp||32)>220,'#ff9f1c')
   }else{
    warn(310,224,'BAT',!!t.batLow||!!t.altFault||altFail||((!t.alternator||!!t.batDischarging)&&t.ignition==='running')||(t.battery??25.2)<23.2)
    warn(370,224,'(P)',!!t.handbrake||!!t.springBrake)
    warn(438,224,'EXH',!!t.exhaustBrake,'#fbbf24')
    warn(512,224,'DIFF',!!t.diffLock,'#fbbf24')
    warn(586,224,'AIR!',!!t.lowAirWarning||!!t.airLow)
    warn(654,224,'BRK!',(t.brakeTemp||32)>300||(t.brakeWear??100)<25,'#ff9f1c')
   }
  }
  for(const s of both){
   c.save();c.translate(512+s*132,26);c.scale(s,1)
   c.fillStyle=t.flags&(s<0?1:2)?'#72ff92':'#425761'
   c.fill(new Path2D('M-24 -8 L0 -8 L0 -18 L24 0 L0 18 L0 8 L-24 8 Z'));c.restore()
  }
  if(beam>0&&powered){
   const isHigh=beam===2
   c.strokeStyle=isHigh?'#38bdf8':'#34d399';c.lineWidth=4;c.beginPath();c.arc(354,89,15,-pi*.5,pi*.5);c.closePath();c.stroke()
   for(let q=-1;q<=1;q++){c.beginPath();c.moveTo(348,89+q*9);c.lineTo(330,(isHigh?89:95)+q*9);c.stroke()}
  }
  if(brake>.1&&powered)text('(!)',v?675:596,v?86:59,28,'#ff7355')
  if(!t.fuel&&powered)text('EMPTY',512,315,38,'#ff7355')
  if(powered&&(elec.cranking||elec.lowPowerMult<.96)){
   const dimA=elec.cranking?(elec.lowPowerOn?Math.min(.82,(1-elec.lowPowerMult)*1.02):.92):Math.min(.70,(1-elec.lowPowerMult)*.85)
   c.fillStyle=`rgba(3,8,14,${dimA.toFixed(2)})`
   c.fillRect(0,0,1024,350)
  }
  m.map.needsUpdate=true
 }
 t.instrument(0,t.rpm,displayGear(t),0);return m
}
function vent(g,x,y,z,w=.089,h=.135){
box(g,plastic,x,y,z,w+.024,h+.02,.029,.01)
box(g,deep,x,y,z+.016,w,h,.012,.005)
for(let i=-3;i<4;i++)box(g,iron,x,y+i*h/8,z+.025,w,.006,.009)
box(g,steel,x,y,z+.032,.034,.007,.01)}
export const EICHER_BINNACLE_SPEC=Object.freeze({
 cx:.599,cy:2.35,faceZ:.905+EICHER_COCKPIT_DZ,faceW:.604,faceH:.212,
 face:{halfW:.3015,yBot:-.1055,yCrown:.1058,rTop:.036,rBot:.014,slant:.007,crownRise:.008},
 bezelHole:{halfW:.304,yBot:-.1055,yCrown:.1145,rTop:.042,rBot:.016,slant:.008,crownRise:.010},
 bezelOut:{halfW:.320,yBot:-.123,yCrown:.132,rTop:.068,rBot:.022,slant:.013,crownRise:.015},
 hoodIn:{halfW:.331,yBot:-.123,yCrown:.145,rTop:.080,rBot:.022,slant:.015,crownRise:.017},
 hoodOut:{halfW:.353,yBot:-.123,yCrown:.165,rTop:.104,rBot:.024,slant:.018,crownRise:.021},
 dome:{halfW:.349,yBot:-.120,yCrown:.160,rTop:.100,rBot:.024,slant:.018,crownRise:.020},
 visorCutY:-.004
})
export function eicherArchPoints({halfW,yBot,yCrown,rTop,rBot,slant,crownRise},nArc=18,nCrown=22){
 const alpha=Math.atan2(slant,Math.max(1e-4,yCrown-yBot-rTop-rBot))
 const xEst=halfW-slant-rTop
 const Rc=(xEst*xEst+crownRise*crownRise)/(2*crownRise)
 const cxS=halfW-slant-rTop*Math.cos(alpha)
 const dyC=Math.sqrt(Math.max(1e-9,(Rc-rTop)*(Rc-rTop)-cxS*cxS))
 const cyS=(yCrown-Rc)+dyC
 const angCrown=Math.atan2(cyS-(yCrown-Rc),cxS)
 const txS=cxS+rTop*Math.cos(alpha),tyS=cyS+rTop*Math.sin(alpha)
 const cyB=yBot+rBot,cxB=txS+(-rBot-(cyB-tyS)*Math.sin(alpha))/Math.cos(alpha)
 const pts=[],nB=Math.max(6,Math.floor(nArc/2))
 const push=(x,y)=>{
  const prev=pts[pts.length-1]
  if(!prev||Math.hypot(x-prev[0],y-prev[1])>1e-5)pts.push([x,y])
 }
 for(let i=0;i<=nB;i++){const a=-pi/2+(alpha+pi/2)*(i/nB);push(cxB+rBot*Math.cos(a),cyB+rBot*Math.sin(a))}
 for(let i=0;i<=nArc;i++){const a=alpha+(angCrown-alpha)*(i/nArc);push(cxS+rTop*Math.cos(a),cyS+rTop*Math.sin(a))}
 for(let i=1;i<nCrown;i++){const a=angCrown+(pi-2*angCrown)*(i/nCrown);push(Rc*Math.cos(a),(yCrown-Rc)+Rc*Math.sin(a))}
 for(let i=0;i<=nArc;i++){const a=(pi-angCrown)+(angCrown-alpha)*(i/nArc);push(-cxS+rTop*Math.cos(a),cyS+rTop*Math.sin(a))}
 for(let i=0;i<=nB;i++){const a=(pi-alpha)+(pi/2+alpha)*(i/nB);push(-cxB+rBot*Math.cos(a),cyB+rBot*Math.sin(a))}
 return pts
}
function clipArchBand(outerPts,innerPts,yCut){
 const clipTop=pts=>{
  const res=[],n=pts.length
  for(let i=0;i<n;i++){
   const p1=pts[i],p2=pts[(i+1)%n]
   if(p1[1]<yCut&&p2[1]>=yCut){const f=(yCut-p1[1])/(p2[1]-p1[1]);res.push([p1[0]+f*(p2[0]-p1[0]),yCut])}
   if(p2[1]>=yCut)res.push(p2)
   else if(p1[1]>=yCut&&p2[1]<yCut){const f=(yCut-p1[1])/(p2[1]-p1[1]);res.push([p1[0]+f*(p2[0]-p1[0]),yCut])}
  }
  return res
 }
 return [...clipTop(outerPts),...clipTop(innerPts).reverse()]
}
function buildEicherCurvedBinnacle(g,cab,t){
 const S=EICHER_BINNACLE_SPEC,{cx,cy,faceZ,faceW,faceH}=S,dz=EICHER_COCKPIT_DZ
 const bezelMat=mat(0x47505b,.62,.06)
 const toShape=pts=>new T.Shape(pts.map(([x,y])=>new T.Vector2(x,y)))
 const addExtrude=(shape,m,z0,depth,bevel=0,bevelZ=bevel,bevelSegs=3)=>{
  const geom=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelSegments:bevelSegs,bevelSize:bevel,bevelThickness:bevelZ,curveSegments:1})
  return mesh(g,geom,m,cx,cy,z0)
 }
 // 1. Shortened, lowered blue-grey dash support shoulder so square corners never poke out behind the curved hood
 box(g,blue,.59,2.212,.450,.835,.212,.420,.065)
 // 2. Solid sculpted dark vinyl curved binnacle dome extending back toward the windshield
 addExtrude(toShape(eicherArchPoints(S.dome)),vinyl,.665+dz,.220,.008,.010,3)
 // 3. Recessed dark backing plate matching cluster face background (#13161a) behind the curved dial opening
 addExtrude(toShape(eicherArchPoints(S.bezelOut)),mat(0x13161a,.92,0),.884+dz,.019,0,0,1)
 // 4. Curved slate-grey inner bezel ring framing the dial opening & lower LCD button sill
 const bezelShape=toShape(eicherArchPoints(S.bezelOut))
 bezelShape.holes.push(new T.Path(eicherArchPoints(S.bezelHole).reverse().map(([x,y])=>new T.Vector2(x,y))))
 addExtrude(bezelShape,bezelMat,.888+dz,.022,.003,.003,3)
 // 5. Thick overhanging curved dark vinyl sun-visor brow sweeping over the top and down to the side vents
 const visorPts=clipArchBand(eicherArchPoints(S.hoodOut),eicherArchPoints(S.hoodIn),S.visorCutY)
 addExtrude(toShape(visorPts),vinyl,.868+dz,.056,.008,.009,4)
 // 6. Curved instrument cluster face mesh in unit [-0.5,+0.5] local coordinates scaled by (faceW, faceH, 1) like decal()
 const unitFacePts=eicherArchPoints(S.face).map(([x,y])=>[x/faceW,y/faceH])
 const faceGeom=new T.ShapeGeometry(toShape(unitFacePts))
 const pos=faceGeom.attributes.position,uv=faceGeom.attributes.uv
 for(let i=0;i<pos.count;i++){
  uv.setXY(i,pos.getX(i)+.5,pos.getY(i)+.5)
 }
 uv.needsUpdate=true
 t.cluster=mesh(cab,faceGeom,display(t),cx,cy,faceZ)
 t.cluster.scale.set(faceW,faceH,1)
 // 7. Flanking TRIP & SET buttons seated neatly between the curved lower bezel and the side air vents
 for(let s of both){
  const x=cx+s*.333
  box(g,leather,x,2.264,.911+dz,.026,.032,.012,.005)
  label(g,s===1?'SET':'TRIP',x,2.264,.919+dz,.021,.010,0,'#cad1d3')
 }
}
export function interior(t,cab){
let g=group(cab),{v}=t,main=v?vinyl:blue,seat=v?cloth:blue,W=v?1.237:1.16,dz=v?0:EICHER_COCKPIT_DZ
box(g,leather,0,1.833,1.324,2.21,.029,2.22)
box(g,vinyl,.516,2.162,.868+dz,1.108,.092,.138,.03)
box(g,main,-.08,2.01,.797+dz,.469,.142,.154,.024)
box(g,leather,0,1.852,1.486,2.13,.018,.944)
box(g,leather,.603,2.025,.804+dz,.814,.256,.14,.036)
box(g,vinyl,-.714,2.02,.718+dz,.732,.219,.124,.021)
if(v){
 for(let s of both){
 box(g,main,s*1.057,2.013,1.336,.153,.279,1.47,.028)
 box(g,vinyl,s*.929,2.082,1.307,.112,.091,.572,.035)
 box(g,leather,s*.926,2.136,1.224,.07,.038,.197,.019)
 for(let i=0;i<3;i++)box(g,plastic,s*.926,2.16,1.166+.052*i,.052,.016,.04,.006)
 }
}
for(let z of [1.135,1.27,1.402]){box(g,black,.6,1.879,z+dz,.482,.029,.093,.011)}
if(v){
 for(let x of [.51,.729]){
 box(g,rubber,x,1.924,.998,.092,.159,.043,.008).rotation.x=-.39
 for(let y=0;y<4;y++)box(g,iron,x,1.897+y*.027,1.032-y*.009,.082,.006,.01)}
}

const rearTrim=v?vinyl:mat(0xc9c2b4,.84,.02)
if(v){
 box(g,rearTrim,0,2.616,2.175,2.226,1.22,.067)
}else{
 // Eicher cream interior rear cab trim with matching rounded rear sliding window cutout (x=-0.56..+0.56, y=2.46..2.94)
 const rRect=(x0,y0,x1,y1,r)=>{
  const s=new T.Shape()
  s.moveTo(x0+r,y0);s.lineTo(x1-r,y0);s.quadraticCurveTo(x1,y0,x1,y0+r)
  s.lineTo(x1,y1-r);s.quadraticCurveTo(x1,y1,x1-r,y1)
  s.lineTo(x0+r,y1);s.quadraticCurveTo(x0,y1,x0,y1-r)
  s.lineTo(x0,y0+r);s.quadraticCurveTo(x0,y0,x0+r,y0)
  return s
 }
 const rwIn=rRect(-1.113,2.006,1.113,3.130,.04)
 rwIn.holes.push(rRect(-.56,2.46,.56,2.94,.04))
 const rwInGeo=new T.ExtrudeGeometry(rwIn,{depth:.064,bevelEnabled:false,curveSegments:5})
 rwInGeo.translate(0,0,-.032)
 mesh(g,rwInGeo,rearTrim,0,0,2.297)
 // Molded horizontal trim ribs cleanly above & below the rear sliding window
 for(const ry of [2.18,2.26,3.01])box(g,mat(0xb8b0a1,.86,.02),0,ry,2.256,2.14,.022,.022,.005)
 // Sleeper bunk bed behind the Eicher seats (contoured slate-blue bolster & stitched mattress matching Eicher Pro)
 const bunkY=2.03,bunkZ=2.10
 box(g,blue,0,bunkY-.08,bunkZ,2.14,.14,.36,.028)
 box(g,iron,0,bunkY-.17,bunkZ,2.08,.04,.30,.01)
 box(g,mat(0x4a697c,.82,.02),0,bunkY+.032,bunkZ,2.14,.092,.35,.038)
 box(g,mat(0x7c2930,.92,0),.38,bunkY+.084,bunkZ,.86,.034,.30,.014)
 box(g,mat(0xe6e0d2,.94,0),-.70,bunkY+.108,bunkZ,.44,.075,.24,.032)
}
// Extended headliner sealing cleanly all the way forward to the windshield rubber gasket (eliminates exterior red sliver!)
box(g,pearl,0,3.118,v?1.307:1.298,2.272,.084,v?1.937:1.964,v?0:.032)
if(!v){
 // Slim contoured cream windshield header valence sealing flush behind the top windshield seal
 box(g,pearl,0,3.082,.352,2.14,.044,.115,.014)
}
if(v){
 box(g,main,0,3.02,.569,2.223,.156,.464,.052)
 box(g,vinyl,0,2.975,.51,.472,.07,.193,.021)
}
for(let s of both){
let x=s>0?.598:-.616,back=(s>0?2.002:1.748)+dz
// Keep the right-hand cushion clear of the entire wheel at full rotation.
if(s<0){
 if(!v){
  buildEicherSeat(g,x,1.439+dz,back,false)
 }else{
  box(g,seat,x,2.046,1.439+dz,.529,.173,.541,.065)
  let o=box(g,seat,x,2.413,back,.526,.733,.161,.063);o.rotation.x=.122
  box(g,seat,x,2.82,back+.059,.36,.236,.165,.055)
  for(let i of both){box(g,seat,x+i*.227,2.431,back-.051,.088,.575,.132,.04).rotation.x=.12}
 }
}else if(v){
 const seatGrp=t.driverSeat=group(cab)
 box(seatGrp,black,x,1.936,1.711,.4,.16,.423,.03)
 box(seatGrp,seat,x,2.004,1.706,.529,.154,.51,.057)
 let o=box(seatGrp,seat,x,2.413,back,.526,.733,.161,.063);o.rotation.x=.122
 box(seatGrp,seat,x,2.82,back+.059,.36,.236,.165,.055)
 for(let i of both){box(seatGrp,seat,x+i*.227,2.431,back-.051,.088,.575,.132,.04).rotation.x=.12}
 bake(seatGrp)
}
// B-pillar seatbelt retractor column, upper shoulder D-ring & hanging webbing strap
box(g,black,x+s*.36,2.51,back+.073,.062,.864,.064,.019)
if(!v){
 cyl(g,steel,x+s*.33,2.89,back+.055,.022,.024,'x',12)
 box(g,vinyl,x+s*.32,2.47,back+.055,.008,.82,.042)
}
if(v){
 box(g,main,s*(W-.125),2.034,1.21,.164,.274,1.298,.045)
 box(g,vinyl,s*(W-.145),2.142,1.193,.152,.105,1.32,.022)
 box(g,black,s*(W-.149),2.184,1.033,.11,.048,.234,.012)
}
if(!t.fmx)line(g,v?plastic:blue,[s*(W-.137),2.139,.174],[s*(W-.154),3.09,.401],.058)
if(!v){
 // Eicher A-pillar grab handle tucked cleanly forward on the inner A-pillar (z<=0.39, clear of front curtains at z=0.448!)
 path(g,vinyl,[[s*1.042,2.33,.255],[s*1.006,2.37,.305],[s*1.016,2.68,.378],[s*1.052,2.715,.342]],.017)
}else{
 path(g,vinyl,[[s*1.055,2.331,.301],[s*1.017,2.371,.36],[s*1.027,2.68,.432],[s*1.063,2.714,.397]],.018)
}
}
if(v){
 box(g,main,0,2.135,.495,2.23,.338,.546,.054)
 box(g,plastic,0,2.242,.481,2.205,.184,.585,.065)
 box(g,vinyl,-.582,2.338,.52,.676,.012,.258,.006)
 for(let i=0;i<7;i++)box(g,iron,-.582,2.346,.435+i*.029,.604,.004,.004)
 for(let i=-10;i<=10;i++)box(g,vinyl,.577+i*.04,2.342,.328,.021,.013,.081)
}else{
 // Shortened Eicher dashboard: front stays sealed at windshield cowl while rear shifts 180 mm forward for better road visibility
 box(g,main,0,2.135,.405,2.23,.338,.366,.054)
 box(g,blue,0,2.242,.391,2.205,.184,.405,.065)
 box(g,vinyl,-.582,2.338,.400,.676,.012,.220,.006)
 for(let i=0;i<7;i++)box(g,iron,-.582,2.346,.328+i*.024,.604,.004,.004)
 for(let i=-10;i<=10;i++)box(g,vinyl,.577+i*.04,2.342,.290,.021,.013,.068)
 // Passenger glovebox lid panel seam & chrome lock cylinder (matching Eicher Pro 6048 XP dash)
 box(g,mat(0x456275,.72,.04),-.64,2.14,.588,.54,.17,.014,.006)
 cyl(g,chrome,-.64,2.195,.598,.015,.010,'z',16)
 box(g,black,-.64,2.195,.604,.012,.004,.004)
}
for(let s of both){
line(g,black,[s*.541,2.314,.234],[s*.533-.15,2.352,.213],.009)
line(g,black,[s*.541-.427,2.336,.216],[s*.543+.41,2.361,.212],.011)
}

for(let x of [-.929,-.419,-.281])vent(g,x,2.198,.778+dz,.11,.071)
if(!v){
 buildEicherCurvedBinnacle(g,cab,t)
}else{
 box(g,main,.59,2.269,.584,.835,.296,.51,.085)
 box(g,black,.599,2.347,.767,.677,.249,.243,.052)
 box(g,plastic,.599,2.35,.876,.662,.237,.055,.02)
 t.cluster=decal(cab,display(t),.599,2.35,.906,.604,.212)
 box(g,vinyl,.599,2.482,.786,.69,.022,.263,.01)
 box(g,iron,.599,2.472,.916,.675,.009,.007,.003)
 box(g,steel,.599,2.232,.905,.606,.004,.006)
 for(let s of both){
  let x=.599+s*.319
  box(g,leather,x,2.264,.911,.034,.034,.012,.006)
  label(g,s===1?'SET':'TRIP',x,2.264,.919,.024,.011,0,'#cad1d3')
 }
}
for(let x of [.225,.975])vent(g,x,2.278,.863+dz,.063,.149)
let center=group(g,-.033,2.184,.81+dz);center.rotation.y=.245
box(center,plastic,0,0,0,.442,.353,.149,.029)
box(center,leather,0,-.097,.073,.411,.135,.04,.014)
for(let s of both)for(let i=0;i<3;i++)box(center,steel,s*.075,-.087-i*.021,.099,.045,.007,.009)
if(v){
box(center,vinyl,0,.112,.065,.455,.207,.062,.015)
box(g,vinyl,-.366,2.105,.87,.222,.137,.119,.021)
for(let i=0;i<3;i++)for(let j=0;j<2;j++)box(g,plastic,-.431+i*.067,2.073+j*.057,.938,.055,.044,.035,.009)
}
// Both trucks use this live image in the instruments panel. Only the
// Volvo has a physical pressure monitor above the passenger vent.
const pressure=pressureDisplay(t)
if(v){
 const monitor=group(cab,-.615,2.476,.712)
 monitor.rotation.set(-.17,.82,-.13,'YXZ')
 box(g,black,-.615,2.349,.68,.164,.043,.12,.019)
 line(g,iron,[-.615,2.35,.679],[-.635,2.46,.688],.023)
 monitor.scale.setScalar(.945)
 box(monitor,black,0,0,0,.445,.218,.036,.016)
 box(monitor,iron,0,0,.016,.431,.204,.017,.008)
 t.tyreScreen=decal(monitor,pressure,0,0,.026,.415,.19)
}
box(center,black,0,.095,.081,.399,.15,.035,.012)
if(v){
 const m=canvas(640,220),c=m.map.image.getContext('2d')
 m.transparent=false;m.depthWrite=true;m.toneMapped=false
 let previous
 t.statusUpdate=()=>{
  const elec=getCrankElectricalState(t)
  const pSig=elec.tabPowered?(elec.cranking?'C'+elec.blinkPhase+':'+Math.round(elec.lowPowerMult*20):'ON:'+Math.round(elec.lowPowerMult*10)):'OFF'
  const key=[temperature(t),fuelText(t),t.air.toFixed(1),pSig].join()
  if(key===previous)return
  previous=key
  if(!elec.tabPowered||(elec.cranking&&!elec.lowPowerOn)){
   c.fillStyle='#060a0e';c.fillRect(0,0,640,220)
   m.map.needsUpdate=true
   return
  }
  c.fillStyle='#081b28';c.fillRect(0,0,640,220)
  c.font='bold 32px Arial';c.textBaseline='middle'
  for(const [i,[label,value]] of [['Diesel',fuelText(t)+' / '+t.fuelCap+' L'],['Coolant',temperature(t)],['Brake air',t.air.toFixed(1)+' bar']].entries()){
   c.textAlign='left';c.fillStyle='#87d5fb';c.fillText(label,25,42+i*68)
   c.textAlign='right';c.fillStyle='#fff';c.fillText(value,615,42+i*68)
  }
  if(elec.lowPowerMult<.96){
   const dimA=Math.min(.78,(1-elec.lowPowerMult)*1.05)
   c.fillStyle=`rgba(4,8,12,${dimA.toFixed(2)})`;c.fillRect(0,0,640,220)
  }
  m.map.needsUpdate=true
 }
 t.statusUpdate()
 decal(center,m,0,.101,.102,.383,.135)
}
else{
 box(center,deep,0,.113,.098,.243,.068,.016,.007)
 const radioMount=group(cab,-.033,2.184,.81+dz);radioMount.rotation.y=.245
 t.radioDisplay=label(radioMount,'FM 1    98.3    MHz',0,.119,.112,.202,.037,0,'#f7ac54')
 for(let s of both){
  cyl(center,steel,s*.156,.1,.109,.029,.024,'z')
  cyl(center,black,s*.156,.1,.124,.024,.012,'z')
  box(center,white,s*.156,.115,.131,.003,.009,.003)
  label(center,s<0?'VOL':'TUNE',s*.156,.145,.113,.038,.014,0,'#c7d4df')
 }
 for(let i=0;i<6;i++){
  let x=(i-2.5)*.038
  box(center,iron,x,.055,.108,.034,.024,.014,.003)
  label(center,''+(i+1),x,.055,.117,.008,.013,0,'#e3e7ea')
 }
}
for(let i=0;i<7;i++){
let x=(i-3)*.056
box(center,deep,x,-.021,.089,.051,.054,.034,.006)
label(center,['A/C','OFF','+','▲','−','ABS','☼'][i],x,-.021,.108,.029,.021,0,i===3?'#ff502a':'#ccc')}
for(let x of [-.146,0,.146]){
 tor(center,iron,x,-.104,.135,.044,.004,'z')
 for(let i=-5;i<=5;i++){
  let a=i*.391
  let ink=x===-.146?(i<0?blue:red):rim
  box(center,ink,x+Math.sin(a)*.049,-.104+Math.cos(a)*.049,.14,.0028,.006,.004).rotation.z=-a
 }
 cyl(center,steel,x,-.104,.109,.041,.059,'z',26);cyl(center,black,x,-.104,.14,.037,.013,'z');box(center,white,x,-.079,.148,.004,.013,.003)}
if(!v){
 // Realistic dark charcoal engine-tunnel floor mat & molded oval inspection recess between dash and console
 box(g,vinyl,-.04,1.872,1.18+dz,.72,.075,.86,.032)
 box(g,leather,-.16,1.912,1.12+dz,.24,.012,.34,.008)
 // Sculpted slate-blue Eicher Pro center console pod between driver & passenger seats
 const conZ=1.42+dz
 box(g,blue,.01,2.015,conZ,.44,.26,.54,.048)
 // Contoured forward cupholder tower housing
 cyl(g,blue,-.09,2.04,conZ-.14,.118,.27,'y',24)
 // Front deep hollow bottle holder well + upright realistic 3D water bottle!
 cyl(g,leather,-.09,2.15,conZ-.14,.058,.065,'y',20)
 tor(g,mat(0x456275,.62,.05),-.09,2.176,conZ-.14,.062,.009,'y',22)
 buildWaterBottle(g,-.09,2.215,conZ-.14,1.02,0)
 // Second molded cupholder with matte-black hinged ashtray/coin cup lid
 cyl(g,leather,.08,2.15,conZ-.12,.052,.055,'y',20)
 cyl(g,black,.08,2.175,conZ-.12,.048,.014,'y',20)
 // Recessed rear storage bin tray with dark liner
 box(g,mat(0x3a5465,.72,.04),.01,2.132,conZ+.10,.34,.044,.22,.012)
 box(g,leather,.01,2.138,conZ+.10,.30,.032,.18,.008)
 // Compact slide-out cupholder lip beneath center HVAC controls
 box(center,black,0,-.188,.115,.22,.024,.095,.006)
 for(const cx of [-.055,.055])tor(center,iron,cx,-.185,.138,.034,.005,'y',16)
}else{
 box(g,main,0,1.979,1.374,.429,.189,.668,.04)
 for(let x of [-.147,.147]){cyl(g,black,x,2.095,1.532,.059,.048);tor(g,steel,x,2.12,1.532,.058,.006,'y')}
}
bake(g)
t.lever=buildLever(t,cab)
if(!v){buildEicherInterior(t,cab);return}
const colBase=t.steeringColumn=group(cab,.598,2.031,1.056)
cyl(colBase,black,0,-.016,-.058,.072,.225,'z')
const colSlide=t.steeringSlide=group(colBase)
line(colSlide,black,[0,0,0],[0,.226,.150],.064)
for(let sx of [-.302,.200]){
 line(colSlide,black,[0,.100,-.110],[sx,.184,-.110],.015)
 box(colSlide,plastic,sx,.181,-.110,.1,.036,.048,.01)
 label(colSlide,sx<0?'INT   1   2':'◀   ⇅   ▶',sx,.182,-.085,.067,.014,0,'#d6d9da')
 for(let off of [-.039,.039])box(colSlide,iron,sx+off,.181,-.110,.004,.038,.049,.002)
}
let pivot=group(colSlide,0,.226,.150);pivot.rotation.x=-.986
let w=t.steering=group(pivot)
w.scale.setScalar(.89)
tor(w,leather,0,0,0,.237,.019,'z',64)
tor(w,plastic,0,0,0,.234,.014,'z',64)
// Short contrasting stitches around the inner seam of the steering rim.
for(let i=0;i<136;i++){
 let a=i*tau/136
 box(w,v?steel:blue,.225*Math.cos(a),.225*Math.sin(a),.0158,.0063,.00135,.0018).rotation.z=a+1.43
}
for(let s of both){
 for(let i of [-1,1]){
  let grip=box(w,leather,.211*s,.075*i,.001,.035,.057,.031,.013)
  grip.rotation.z=i*s*.41
 }
}
for(let s of both){
let xy=[[.062,.046],[.226,.032],[.214,-.04],[.129,-.063],[.065,-.06]].map(([x,y])=>[s*x,y])
panel(w,plastic,xy,0,.027,false,.006)
line(w,steel,[s*.083,.042,.023],[s*.213,.031,.024],.003)
line(w,plastic,[s*.052,-.073,0],[s*(v?.114:.057),-.207,0],.023)
for(let i=0;i<2;i++){box(w,black,s*.158,.011-i*.031,.021,.088,.027,.012,.004)
label(w,s>0?i?'◀   ▸':'+    −':i?'OK    >':'SET   +',s*.158,.011-i*.031,.029,.061,.014)}
}
box(w,vinyl,0,-.019,.015,.211,.163,.073,.034)
diskLogo(w,v,0,.012,.062,v?.031:.047,true)
label(w,v?'AIRBAG':'VAJRA',0,-.055,.057,.064,.011,0,'#93999e')
bake(w)
}

