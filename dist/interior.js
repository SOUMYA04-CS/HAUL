import {fuelText,temperature} from './telemetry.js'
import {isFailureActive} from './failures.js'
import {displayGear} from './drivetrain.js'
import {buildLever} from './lever.js'
import {buildEicherInterior} from './eicherInterior.js'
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
  const fuel=fuelText(t),temp=temperature(t)
  const powered=!t.batDead&&(v||t.ignition!=='off'||!!t.acc)
  const bulbCheck=!v&&t.ignition==='starting'
  const altFail=isFailureActive(t,'alternatorFailure')
  const key=[speed,Math.round(rpm/25),gear,brake>.1,t.flags,fuel,temp,t.ignition,!!t.acc,!!t.handbrake,!!t.springBrake,!!t.exhaustBrake,!!t.diffLock,!!t.lowAirWarning,!!t.batDead,!!t.batLow,!!t.altFault,altFail,!!t.starterOverheated,!!t.coolantLow,!!t.oilLow,!!t.oilLevelLow,!!t.criticalOverheat,Math.round((t.battery??25.2)*2),(t.lugging||0)>.3,(t.brakeTemp||32)>255,(t.clutchTemp||32)>220,t.wiperMode||0,t.washer>0,(t.lift||0)>.5,Math.floor((t.trip||0)/100),Math.round((t.air??8.2)*10),Math.round((t.boost||0)*10)].join()
  if(old===key)return
  old=key
  c.fillStyle=v?'#041420':'#11161c';c.fillRect(0,0,1024,350)
  if(v){
   text('VOLVO',155,38,33,accent);text('FMX   /   D11',870,38,30,accent)
   text(Math.round(rpm),157,132,58);text('r/min',157,181,29,accent)
   for(let i=0;i<28;i++){
    c.fillStyle=i>=24?'#e85640':i<rpm/90?accent:'#355263'
    c.fillRect(48+i*8,247,6,i%4?-20:-32)
   }
   text('MANUAL',868,179,27,accent)
   text('AIR '+(t.air??8.4).toFixed(1)+' bar',165,296,22,(t.lowAirWarning||t.airLow)?'#ff5748':'#87d5fb')
   text('BOOST '+(t.boost||0).toFixed(1)+' bar',858,296,22,'#84edc8')
  }else{
   dial(165,powered?rpm:0,3000,'×100 RPM',30);dial(859,powered?speed:0,140,'km/h',140)
  }
  text(v?'FMX':'EICHER',512,25,27,powered?accent:'#434c54')
  if(powered){
   text(t.ignition==='stalled'?'STALL':speed,468,78,t.ignition==='stalled'?44:80,t.ignition==='stalled'?'#ff5748':'#eff8ff')
   if(t.ignition!=='stalled')text('km/h',581,90,23,accent)
   text(gear,v?866:667,v?115:76,v?70:42,'#84edc8')
   const fuelCol=t.fuel<10?'#ff7355':accent
   const fuelFrac=Math.max(0,Math.min(1,t.fuel/(t.fuelCap||1)))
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
  if(t.headlights&&powered){
   c.strokeStyle='#64deff';c.lineWidth=4;c.beginPath();c.arc(354,89,15,-pi*.5,pi*.5);c.closePath();c.stroke()
   for(let q=-1;q<=1;q++){c.beginPath();c.moveTo(348,89+q*9);c.lineTo(330,93+q*9);c.stroke()}
  }
  if(brake>.1&&powered)text('(!)',v?675:596,v?86:59,28,'#ff7355')
  if(!t.fuel&&powered)text('EMPTY',512,315,38,'#ff7355')
  m.map.needsUpdate=true
 }
 t.instrument(0,t.rpm,displayGear(t),0);return m
}
function vent(g,x,y,z,w=.089,h=.135){
box(g,plastic,x,y,z,w+.024,h+.02,.029,.01)
box(g,deep,x,y,z+.016,w,h,.012,.005)
for(let i=-3;i<4;i++)box(g,iron,x,y+i*h/8,z+.025,w,.006,.009)
box(g,steel,x,y,z+.032,.034,.007,.01)}
export function interior(t,cab){
let g=group(cab),{v}=t,main=v?vinyl:blue,seat=v?cloth:blue,W=v?1.237:1.16
box(g,leather,0,1.833,1.324,2.21,.029,2.22)
box(g,vinyl,.516,2.162,.868,1.108,.092,.138,.03)
box(g,main,-.08,2.01,.797,.469,.142,.154,.024)
box(g,leather,0,1.852,1.486,2.13,.018,.944)
box(g,leather,.603,2.025,.804,.814,.256,.14,.036)
box(g,vinyl,-.714,2.02,.718,.732,.219,.124,.021)
if(v){
 for(let s of both){
 box(g,main,s*1.057,2.013,1.336,.153,.279,1.47,.028)
 box(g,vinyl,s*.929,2.082,1.307,.112,.091,.572,.035)
 box(g,leather,s*.926,2.136,1.224,.07,.038,.197,.019)
 for(let i=0;i<3;i++)box(g,plastic,s*.926,2.16,1.166+.052*i,.052,.016,.04,.006)
 }
}
for(let z of [1.135,1.27,1.402]){box(g,black,.6,1.879,z,.482,.029,.093,.011)}
if(v){
 for(let x of [.51,.729]){
 box(g,rubber,x,1.924,.998,.092,.159,.043,.008).rotation.x=-.39
 for(let y=0;y<4;y++)box(g,iron,x,1.897+y*.027,1.032-y*.009,.082,.006,.01)}
}

box(g,v?vinyl:pearl,0,2.616,v?2.175:2.297,2.226,1.22,.067)
if(!v){
 // Sleeper bunk bed behind the Eicher seats (aligned under the rear berth windows)
 const bunkY=2.03,bunkZ=2.12
 box(g,vinyl,0,bunkY-.08,bunkZ,2.14,.14,.32,.025)
 box(g,iron,0,bunkY-.17,bunkZ,2.08,.04,.28,.01)
 // Mattress pad
 box(g,mat(0x32465a,.88,0),0,bunkY+.03,bunkZ,2.12,.09,.31,.035)
 // Folded blanket / quilt on passenger-center side
 box(g,mat(0x7c2930,.92,0),.38,bunkY+.082,bunkZ,.86,.032,.29,.014)
 // Cream pillow on left (head) side
 box(g,mat(0xe6e0d2,.94,0),-.70,bunkY+.105,bunkZ,.44,.075,.23,.032)
}
// Set the headliner inside the rolled front corners of the Eicher roof.
box(g,pearl,0,3.118,v?1.307:1.337,2.272,.084,v?1.937:1.877,v?0:.036)
box(g,main,0,3.02,.569,2.223,.156,.464,.052)
box(g,vinyl,0,2.975,.51,.472,.07,.193,.021)
for(let s of both){
let x=s>0?.598:-.616,back=s>0?2.002:1.748
// Keep the right-hand cushion clear of the entire wheel at full rotation.
if(v||s<0){
 if(s>0){
  box(g,black,x,1.936,1.711,.4,.16,.423,.03)
  box(g,seat,x,2.004,1.706,.529,.154,.51,.057)
 }else box(g,seat,x,2.046,1.439,.529,.173,.541,.065)
 let o=box(g,seat,x,2.413,back,.526,.733,.161,.063);o.rotation.x=.122
 box(g,seat,x,2.82,back+.059,.36,.236,.165,.055)
 for(let i of both){box(g,seat,x+i*.227,2.431,back-.051,.088,.575,.132,.04).rotation.x=.12}
}
box(g,black,x+s*.36,2.51,back+.073,.062,.864,.064,.019)
if(v){
 box(g,main,s*(W-.125),2.034,1.21,.164,.274,1.298,.045)
 box(g,vinyl,s*(W-.145),2.142,1.193,.152,.105,1.32,.022)
 box(g,black,s*(W-.149),2.184,1.033,.11,.048,.234,.012)
}
if(!t.fmx)line(g,v?plastic:blue,[s*(W-.137),2.139,.174],[s*(W-.154),3.09,.401],.058)
path(g,vinyl,[[s*1.055,2.331,.301],[s*1.017,2.371,.36],[s*1.027,2.68,.432],[s*1.063,2.714,.397]],.018)
}
box(g,main,0,2.135,.495,2.23,.338,.546,.054)
box(g,v?plastic:blue,0,2.242,.481,2.205,.184,.585,.065)
box(g,vinyl,-.582,2.338,.52,.676,.012,.258,.006)
for(let i=0;i<7;i++)box(g,iron,-.582,2.346,.435+i*.029,.604,.004,.004)
for(let i=-10;i<=10;i++)box(g,vinyl,.577+i*.04,2.342,.328,.021,.013,.081)
for(let s of both){
line(g,black,[s*.541,2.314,.234],[s*.533-.15,2.352,.213],.009)
line(g,black,[s*.541-.427,2.336,.216],[s*.543+.41,2.361,.212],.011)
}

for(let x of [-.929,-.419,-.281])vent(g,x,2.198,.778,.11,.071)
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
for(let x of [.225,.975])vent(g,x,2.278,.863,.063,.149)
let center=group(g,-.033,2.184,.81);center.rotation.y=.245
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
  const key=[temperature(t),fuelText(t),t.air.toFixed(1)].join()
  if(key===previous)return
  previous=key
  c.fillStyle='#081b28';c.fillRect(0,0,640,220)
  c.font='bold 32px Arial';c.textBaseline='middle'
  for(const [i,[label,value]] of [['Diesel',fuelText(t)+' / '+t.fuelCap+' L'],['Coolant',temperature(t)],['Brake air',t.air.toFixed(1)+' bar']].entries()){
   c.textAlign='left';c.fillStyle='#87d5fb';c.fillText(label,25,42+i*68)
   c.textAlign='right';c.fillStyle='#fff';c.fillText(value,615,42+i*68)
  }
  m.map.needsUpdate=true
 }
 t.statusUpdate()
 decal(center,m,0,.101,.102,.383,.135)
}
else{
 box(center,deep,0,.113,.098,.243,.068,.016,.007)
 label(center,'FM 1    98.3    MHz',0,.119,.112,.202,.037,0,'#f7ac54')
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
if(v){
 for(let x of [.296,.798]){let z=.946
 line(g,black,[.598,2.131,z],[x,2.215,z],.015)
 box(g,plastic,x,2.212,z,.1,.036,.048,.01)
  label(g,x<.5?'INT   1   2':'◀   ⇅   ▶',x,2.213,z+.025,.067,.014,0,'#d6d9da')
  for(let off of [-.039,.039])box(g,iron,x+off,2.212,z,.004,.038,.049,.002)
 }
 // The column rises into the hub along the wheel's rotation axis.
 cyl(g,black,.598,2.015,.998,.072,.225,'z')
 line(g,black,[.598,2.031,1.056],[.598,2.257,1.206],.064)
}
box(g,main,0,1.979,1.374,.429,.189,.668,.04)
for(let x of [-.147,.147]){cyl(g,black,x,2.095,1.532,.059,.048);tor(g,steel,x,2.12,1.532,.058,.006,'y')}
bake(g)
t.lever=buildLever(t,cab)
if(!v){buildEicherInterior(t,cab);return}
let pivot=group(cab,.598,2.257,1.206);pivot.rotation.x=-.986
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
label(w,v?'AIRBAG':'EICHER',0,-.055,.057,.064,.011,0,'#93999e')
bake(w)
}

