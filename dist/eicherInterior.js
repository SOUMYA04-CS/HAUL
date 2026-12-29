import {T,pi,tau,both,mat,group,mesh,box,cyl,tor,line,path,panel,side,label,decal,bake,canvas,black,rubber,iron,plastic,deep,chrome,steel,white,red,diskLogo} from './parts.js'
import {EICHER_COCKPIT_DZ} from './physics.js'
import {getCrankElectricalState} from './electrical.js'
import {addInteriorMirror} from './mirrors.js'

const vinyl=mat(0x27292b,.81,.02),cabBlue=mat(0x527387,.64,.05),cabBlueDark=mat(0x3f5b6d,.68,.04),leather=mat(0x181b1f,.71,.01)
const keyGold=mat(0xd7b368,.28,.75),cubbyGrey=mat(0x4b6a7d,.58,.06),goldTrim=mat(0xd2a43d,.54,.28)
const visorSmoke=mat(0x243440,.22,.16,{transparent:true,opacity:.74,side:T.DoubleSide,depthWrite:false})
const bottleGlass=mat(0xc9e8f8,.14,.10,{transparent:true,opacity:.68,side:T.DoubleSide})
const waterFillMat=mat(0x7cc9eb,.10,.08,{transparent:true,opacity:.55})
const bottleCapBlue=mat(0x1762b8,.36,.08),bottleCapRed=mat(0xc42126,.36,.08),bottleLabelBlue=mat(0x1c79c7,.42,.04),bottleLabelGreen=mat(0x1f8a52,.42,.04)
const bookNavy=mat(0x24364a,.74,.05),pageCream=mat(0xe7dfc8,.9,0),curtainGoldMat=mat(0xc99636,.68,.22)

let _seatFabricMat
function seatFabricMat(){
 if(_seatFabricMat)return _seatFabricMat
 const m=canvas(256,256,(c,W,H)=>{
  c.fillStyle='#7292a5';c.fillRect(0,0,W,H)
  // Authentic Eicher Pro woven diamond-jacquard upholstery pattern
  c.strokeStyle='rgba(44,68,84,0.36)';c.lineWidth=2
  for(let y=0;y<H;y+=24){
   for(let x=0;x<W;x+=24){
    const ox=(y/24)%2?12:0
    c.beginPath();c.moveTo(x+ox,y-10);c.lineTo(x+ox+10,y);c.lineTo(x+ox,y+10);c.lineTo(x+ox-10,y);c.closePath();c.stroke()
    c.fillStyle='rgba(205,224,235,0.22)';c.fillRect(x+ox-2,y-2,4,4)
   }
  }
 })
 m.transparent=false;m.depthWrite=true
 _seatFabricMat=new T.MeshStandardMaterial({map:m.map,roughness:.90,metalness:.02})
 return _seatFabricMat
}

// Realistic 3D molded PET water bottle (ribbed body, translucent water fill, wrap label, tapered shoulder & screw cap)
export function buildWaterBottle(parent,x,y,z,scale=1,variant=0){
 const g=group(parent,x,y,z)
 g.scale.setScalar(scale)
 // Molded lower base + ribbed translucent PET cylinder body
 cyl(g,bottleGlass,0,-.068,0,.031,.028,'y',18,.027)
 cyl(g,bottleGlass,0,0,0,.032,.118,'y',18)
 for(const ry of [-.042,-.018,.026,.048])tor(g,bottleGlass,0,ry,0,.0325,.0022,'y',18)
 // Visible water level inside bottle
 cyl(g,waterFillMat,0,-.016,0,.027,.098,'y',16)
 // Printed wrap-around mineral water label
 cyl(g,variant?bottleLabelGreen:bottleLabelBlue,0,.004,0,.0332,.042,'y',18)
 cyl(g,white,0,.004,0,.0336,.014,'y',18)
 // Tapered upper shoulder, collar ring & fluted screw cap
 cyl(g,bottleGlass,0,.074,0,.014,.032,'y',16,.032)
 cyl(g,white,0,.091,0,.015,.006,'y',14)
 cyl(g,variant?bottleCapRed:bottleCapBlue,0,.101,0,.0155,.017,'y',16)
 return g
}

// Sculpted high-back Eicher Pro ergonomic truck seat with diamond-jacquard inserts, vinyl bolsters & integrated headrest
export function buildEicherSeat(parent,x,seatZ,backZ,isDriver=false){
 const fab=seatFabricMat()
 // Lower steel slide rails & accordion suspension base
 for(const dx of [-.14,.14])box(parent,iron,x+dx,1.855,seatZ,.034,.024,.46,.006)
 box(parent,black,x,1.926,seatZ,.41,.14,.42,.028)
 // Molded slate-blue vinyl cushion base + recessed woven jacquard center pad + thigh bolsters
 box(parent,cabBlue,x,1.998,seatZ,.525,.138,.515,.052)
 box(parent,fab,x,2.046,seatZ-.005,.382,.064,.455,.024)
 for(const i of both){
  const tb=box(parent,cabBlue,x+i*.218,2.054,seatZ-.010,.102,.082,.485,.036)
  tb.rotation.z=-i*.14
 }
 // Contoured reclining backrest + lower-profile monolithic headrest (reduced ~170mm for realistic proportions & clear rear view)
 const backGrp=group(parent,x,2.10,backZ-.045)
 backGrp.rotation.x=.13
 // Lower & mid lumbar back shell (slate-blue vinyl) + woven jacquard center pad
 box(backGrp,cabBlue,0,.24,0,.515,.46,.136,.052)
 box(backGrp,fab,0,.235,-.048,.356,.40,.066,.024)
 // Sculpted side torso bolsters curving inward to cradle driver
 for(const i of both){
  const bl=box(backGrp,cabBlue,i*.222,.235,-.038,.092,.43,.118,.036)
  bl.rotation.y=i*.22
 }
 // Compact tapered monolithic headrest (tops out at world y≈2.78m cleanly clear of rear window)
 const headShape=new T.Shape([
  new T.Vector2(-.22,.43),new T.Vector2(.22,.43),
  new T.Vector2(.165,.625),new T.Vector2(.125,.665),
  new T.Vector2(-.125,.665),new T.Vector2(-.165,.625)
 ])
 const headGeo=new T.ExtrudeGeometry(headShape,{depth:.112,bevelEnabled:true,bevelSegments:3,bevelSize:.020,bevelThickness:.020,curveSegments:2})
 headGeo.translate(0,0,-.056)
 mesh(backGrp,headGeo,cabBlue,0,0,0)
 box(backGrp,fab,0,.545,-.045,.255,.175,.046,.020)
 // Rear molded shell backing
 box(backGrp,cabBlueDark,0,.27,.058,.46,.46,.038,.018)
 // Seatbelt buckle stalk on inboard side
 const inSign=isDriver?-1:1
 line(parent,black,[x+inSign*.28,1.94,seatZ+.10],[x+inSign*.27,2.14,seatZ+.04],.014)
 box(parent,black,x+inSign*.27,2.16,seatZ+.035,.036,.065,.026,.006)
 box(parent,red,x+inSign*.27,2.192,seatZ+.035,.028,.012,.020,.002)
 return backGrp
}

let _curtainFabricMat
function curtainFabricMat(){
 if(_curtainFabricMat)return _curtainFabricMat
 const m=canvas(512,512,(c,W,H)=>{
  // Rich deep Indian velvet-maroon cloth with subtle vertical pleat shading
  const bg=c.createLinearGradient(0,0,W,0)
  for(let i=0;i<=8;i++){
   bg.addColorStop(i/8,i%2===0?'#520e17':'#7f1c28')
  }
  c.fillStyle=bg;c.fillRect(0,0,W,H)
  // Fine vertical woven brocade threads & repeating golden diamond medallions
  c.fillStyle='rgba(226,184,84,0.18)'
  for(let x=16;x<W;x+=32)c.fillRect(x,26,2,H-82)
  c.strokeStyle='rgba(232,190,88,0.52)';c.lineWidth=2.5
  for(let y=66;y<H-82;y+=56){
   for(let x=32;x<W;x+=64){
    c.beginPath();c.moveTo(x,y-18);c.lineTo(x+14,y);c.lineTo(x,y+18);c.lineTo(x-14,y);c.closePath();c.stroke()
    c.fillStyle='rgba(235,196,98,0.38)';c.beginPath();c.arc(x,y,3.5,0,tau);c.fill()
   }
  }
  // Woven upper header ribbon + richly detailed lower gold brocade border & hanging fringe tassels
  c.fillStyle='#c99732';c.fillRect(0,0,W,18);c.fillRect(0,H-64,W,14)
  c.fillStyle='#3d0910';c.fillRect(0,18,W,8);c.fillRect(0,H-50,W,10)
  c.fillStyle='#e5ba56'
  for(let x=0;x<W;x+=12){
   c.fillRect(x+3,H-40,5,34)
   c.beginPath();c.arc(x+5.5,H-7,4.2,0,tau);c.fill()
  }
 })
 m.map.wrapS=T.RepeatWrapping;m.map.wrapT=T.ClampToEdgeWrapping
 m.transparent=false;m.depthWrite=true;m.side=T.DoubleSide
 const std=new T.MeshStandardMaterial({map:m.map,roughness:.88,metalness:.04,side:T.DoubleSide})
 _curtainFabricMat=std
 return std
}

// Realistic smoothly pleated 3D fabric curtain with organic gravity drape (zero boxy overhang)
function buildPleatedCurtainGeo(width,height,folds=9,depth=.015,dir=1){
 const cols=folds*6,rows=18
 const pos=[],uvs=[],idx=[]
 const ring=cols+1
 for(let r=0;r<=rows;r++){
  const v=r/rows,y=-v*height
  // Straight full-width edge so closed curtains meet seamlessly with zero hourglass gap
  for(let c=0;c<=cols;c++){
   const u=c/cols
   const x=dir*u*width
   const wave=Math.sin(u*folds*tau)*depth*(.35+.65*Math.pow(v,.7))
   pos.push(x,y,wave)
   uvs.push(u*2.5,1-v)
  }
 }
 for(let r=0;r<rows;r++){
  for(let c=0;c<cols;c++){
   const a=r*ring+c,b=a+1,d=a+ring,e=d+1
   idx.push(a,d,b,b,d,e)
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
 g.setIndex(idx)
 g.computeVertexNormals()
 return g
}

// Chamfered beveled acrylic sun visor blade geometry (solid 3D plate with beveled rim)
function buildSunVisorGeo(w,h,thick=.008){
 const hw=w/2,c=.022
 const sh=new T.Shape()
 sh.moveTo(-hw+c,0);sh.lineTo(hw-c,0);sh.lineTo(hw,-c)
 sh.lineTo(hw,-h+c);sh.lineTo(hw-c,-h);sh.lineTo(-hw+c,-h)
 sh.lineTo(-hw,-h+c);sh.lineTo(-hw,-c);sh.closePath()
 const g=new T.ExtrudeGeometry(sh,{depth:thick,bevelEnabled:true,bevelSegments:2,bevelSize:.003,bevelThickness:.003,curveSegments:1})
 g.translate(0,0,-thick/2)
 return g
}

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
  m.center.set(0,0,item.zOff??(m.kind==='rear'?.091:.086)).applyMatrix4(item.mount.matrix)
  m.fresh=-Infinity
 }
}

export function buildEicherInterior(t,cab){
 t.eicherInteractives=[]
 const reg=(obj,action)=>{tag(obj,action);t.eicherInteractives.push(obj);return obj}
 const dz=EICHER_COCKPIT_DZ

 // 1. Adjustable ergonomic driver seat (s = +1, x = 0.598, shifted forward with shortened dash)
 const seatGrp=t.driverSeat=group(cab)
 const x=.598,back=2.002+dz
 buildEicherSeat(seatGrp,x,1.706+dz,back,true)
 // Seat adjustment levers (fore/aft bar & height paddle)
 const slideBar=group(seatGrp,x,1.93,1.45+dz)
 line(slideBar,steel,[-.14,0,0],[.14,0,0],.008)
 box(slideBar,plastic,0,0,-.02,.12,.018,.032,.005)
 reg(slideBar,'seat')
 const heightLever=group(seatGrp,x+.26,1.96,1.66+dz)
 box(heightLever,plastic,0,0,0,.025,.022,.11,.006)
 reg(heightLever,'seat')
 bake(seatGrp)

 // 2. Working Clutch, Brake & Accelerator pedals
 const pedalSpecs=[
  {key:'clutch',x:.435,w:.086,h:.11,z:.995+dz,y:1.925,pad:rubber},
  {key:'brake',x:.58,w:.098,h:.115,z:.998+dz,y:1.924,pad:rubber},
  {key:'pedal',x:.725,w:.074,h:.155,z:1.005+dz,y:1.915,pad:plastic}
 ]
 t.eicherPedals={}
 for(const p of pedalSpecs){
  const pivZ=.93+dz
  const piv=group(cab,p.x,2.085,pivZ)
  const arm=group(piv)
  line(arm,iron,[0,0,0],[0,p.y-2.085,p.z-pivZ],.011)
  const pad=box(arm,p.pad,0,p.y-2.085,p.z-pivZ,p.w,p.h,.026,.007)
  pad.rotation.x=-.39
  for(let r=-1;r<=1;r++)box(arm,iron,0,p.y-2.085+r*.024,p.z-(.916+dz)-r*.008,p.w*.85,.006,.008)
  t.eicherPedals[p.key]=piv
 }

 // 3. Animated Pneumatic Parking Brake Valve Lever (driver-facing side of sculpted center console, matching Eicher Pro)
 const hbBase=group(cab,.225,2.045,1.38+dz)
 box(hbBase,black,0,0,0,.052,.075,.115,.014)
 // Yellow/black graduated park-valve quadrant bezel
 cyl(hbBase,mat(0xe0b220,.45,.1),.024,.006,0,.032,.010,'x',18)
 cyl(hbBase,black,.027,.006,0,.024,.008,'x',18)
 const hbPivot=t.handbrakePivot=group(hbBase,.028,.006,0)
 const hbArm=group(hbPivot)
 line(hbArm,steel,[0,0,0],[.015,.025,-.145],.010)
 cyl(hbArm,rubber,.018,.029,-.155,.022,.058,'z',16)
 cyl(hbArm,black,.018,.032,-.188,.025,.018,'z',16)
 reg(hbPivot,'handbrake')

 // 4. Adjustable Steering Column, Ignition Key, Column Stalks & Steering Wheel
 const colBase=t.steeringColumn=group(cab,.598,2.031,1.056+dz)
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
 diskLogo(w,false,0,.012,.048,.040,true)
 label(w,'VAJRA',0,-.055,.057,.064,.011,0,'#93999e')
 bake(w)

 // 4b. Four physical 3D LCD cluster bezel buttons (ESC, −, +, ENT) below cluster face
 const lcdBtnSpecs=[['lcd_esc',-.072],['lcd_prev',-.024],['lcd_next',.024],['lcd_ent',.072]]
 t.lcdButtons={}
 for(const [act,dx] of lcdBtnSpecs){
  const bg=group(cab,.599+dx,2.236,.916+dz)
  cyl(bg,black,0,0,0,.011,.008,'z',14)
  cyl(bg,plastic,0,0,.005,.0085,.006,'z',14)
  reg(bg,act)
  t.lcdButtons[act]=bg
 }

 // 5. Working Dashboard Switches (center console & right dash)
 const swMat=(hex)=>mat(hex,.35,.15,{emissive:0,emissiveIntensity:0})
 t.dashSwitches={}
 const consoleCenter=group(cab,-.033,2.184,.81+dz);consoleCenter.rotation.y=.245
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
 const hlSwitch=group(cab,.955,2.19,.915+dz)
 cyl(hlSwitch,black,0,0,0,.028,.024,'z',18)
 const hlKnob=t.headlightKnob=box(hlSwitch,hlMat,0,0,.014,.014,.036,.014,.004)
 t.dashSwitches.lights={mesh:hlKnob,mat:hlMat,lit:0x38bdf8}
 reg(hlSwitch,'lights')

 // 6. Upgraded 3D Wire-Cage Cabin Fan (mounted INSIDE at z=0.59; L-rod exits outboard past passenger visor to headliner!)
 const fanMount=t.cabinFanMount=group(cab,-.62,2.75,.59)
 fanMount.rotation.set(.18,.54,0,'YXZ')
 // Curved L-arm mounting bracket on cab: exits back of fan motor, runs outboard clear of passenger sun visor (x=-0.94), mounts flush to headliner
 const fanBracket=t.cabinFanBracket=group(cab)
 box(fanBracket,iron,-.955,3.068,.560,.056,.018,.056,.006)
 for(const dzS of [-.016,.016])cyl(fanBracket,chrome,-.955,3.058,.560+dzS,.004,.006,'y',8)
 path(fanBracket,steel,[[-.955,3.062,.560],[-.940,2.820,.560],[-.780,2.775,.555],[-.648,2.759,.543]],.010)
 cyl(fanBracket,iron,-.648,2.759,.543,.017,.022,'z',12)
 reg(fanBracket,'fan')
 cyl(fanMount,plastic,0,0,-.024,.038,.056,'z',18)
 cyl(fanMount,iron,0,0,-.054,.030,.016,'z',16)
 // Multi-ring 3D wire guard cage (3 concentric rings + 8 radial curved wire struts)
 for(const [rad,zOff,thick] of [[.114,.012,.0042],[.110,.036,.0034],[.070,.042,.0028],[.032,.045,.0024]]){
  tor(fanMount,chrome,0,0,zOff,rad,thick,'z',28)
 }
 tor(fanMount,steel,0,0,-.006,.112,.0042,'z',28)
 for(let i=0;i<8;i++){
  const a=i*tau/8,ca=Math.cos(a),sa=Math.sin(a)
  path(fanMount,chrome,[[0,0,.046],[.070*ca,.070*sa,.043],[.110*ca,.110*sa,.036],[.114*ca,.114*sa,.012],[.112*ca,.112*sa,-.006],[.034*ca,.034*sa,-.018]],.0020)
 }
 const blades=t.cabinFanBlades=group(fanMount,0,0,.016)
 cyl(blades,plastic,0,0,0,.025,.024,'z',16)
 for(let i=0;i<4;i++){
  const b=group(blades);b.rotation.z=i*pi/2
  const fin=box(b,steel,.054,0,0,.078,.032,.005,.002)
  fin.rotation.x=.40
 }
 reg(fanMount,'fan')

 // 7. Sculpted Slate-Blue Eicher Overhead Storage Console with Clearly Visible 3D Water Bottles & Logbook
 {
  const cubby=group(cab,-.02,2.995,.555)
  // Rounded beveled slate-blue shelf bottom, back wall & slim retention lip (low lip keeps bottles clearly visible!)
  box(cubby,cubbyGrey,0,-.062,0,.44,.022,.20,.010)
  box(cubby,cabBlueDark,0,-.005,-.094,.44,.128,.016,.006)
  box(cubby,cubbyGrey,0,-.046,.094,.44,.024,.014,.005)
  // Sculpted sloped solid slate-blue side cheeks joining flush up to headliner (y=3.076)
  const cheekPts=[[-.10,-.070],[.102,-.070],[.102,-.028],[.064,.082],[-.10,.082]]
  for(const s of both)side(cubby,cubbyGrey,cheekPts,s*.216,.020,.006)
  // Two clearly visible 3D PET water bottles resting in the overhead cubby (necks & caps angled toward cab)
  const b1=buildWaterBottle(cubby,-.115,-.006,.022,.96,0)
  b1.rotation.set(1.22,.24,.18,'YXZ')
  const b2=buildWaterBottle(cubby,-.035,-.010,.018,.92,1)
  b2.rotation.set(1.26,-.14,-.22,'YXZ')
  // Stacked hardcover logbook & challan notebook on right side of cubby
  const bk=group(cubby,.102,-.034,.004);bk.rotation.y=-.16
  box(bk,bookNavy,0,0,0,.135,.026,.115,.005)
  box(bk,pageCream,.002,0,.002,.128,.019,.108,.002)
  box(bk,bookNavy,0,.013,0,.136,.004,.116,.002)
  box(bk,goldTrim,-.048,0,0,.012,.029,.118,.002)
  bake(cubby)
 }

 // 7b. Live Interior Back/Rearview Mirror hanging on ball-joint stalk directly beneath the center overhead cubby
 {
  const mirBase=group(cab,-.02,2.922,.56)
  box(mirBase,black,0,0,0,.042,.014,.042,.004)
  path(mirBase,black,[[0,-.004,0],[0,-.044,.008],[0,-.074,.018]],.0065)
  cyl(mirBase,iron,0,-.076,.018,.011,.014,'z',12)
  const intMir=group(cab,-.02,2.845,.582)
  intMir.rotation.set(-.04,.24,0,'YXZ')
  box(intMir,black,0,0,0,.224,.072,.026,.012)
  box(intMir,iron,0,0,-.010,.198,.052,.012,.006)
  addInteriorMirror(t,intMir,.206,.056,.015)
 }

 // 7c. Animated Back Sliding Window Pane (slides smoothly rightward along rear cab window tracks)
 {
  const pane=t.rearWinPane=group(cab,-.272,2.700,2.364)
  const pGlass=t.glass||mat(0x354654,.13,.34,{transparent:true,opacity:.64,side:T.DoubleSide,depthWrite:false})
  box(pane,pGlass,0,0,0,.545,.440,.008)
  // Slim matte-black sliding sash border & interior finger latch handle on left-center edge
  box(pane,black,.266,0,0,.016,.442,.018,.003)
  box(pane,black,-.266,0,0,.016,.442,.018,.003)
  box(pane,black,0,.216,0,.545,.014,.018,.003)
  box(pane,black,0,-.216,0,.545,.014,.018,.003)
  box(pane,iron,.238,0,-.016,.024,.068,.018,.004)
  reg(pane,'rearWin')
 }

 // 8. Realistic 3D Overhead Rocker/Toggle Switch Panel (beside dome light, angled toward driver)
 {
  const ovPanel=group(cab,-.02,3.066,.775)
  ovPanel.rotation.x=.16
  // Solid beveled graphite housing, recessed switch face & 4 corner mounting screws (deepened slightly so labels read cleanly!)
  box(ovPanel,plastic,0,0,0,.40,.024,.152,.008)
  box(ovPanel,deep,0,-.010,0,.365,.008,.122,.004)
  for(const sx of [-.178,.178])for(const sz of [-.056,.056])cyl(ovPanel,chrome,sx,-.013,sz,.0045,.005,'y',8)
  const ovDefs=[
   {key:'rearWin',x:-.142,txt:'REAR',col:0x38bdf8,action:'rearWin',toggle:true},
   {key:'dome',x:-.086,txt:'LIGHT',col:0xfde047,action:'dome',toggle:false},
   {key:'visor',x:-.030,txt:'VISOR',col:0x2dd4bf,action:'visor',toggle:false},
   {key:'curtains',x:.026,txt:'CURT',col:0xfb923c,action:'curtains',toggle:false},
   {key:'hazard',x:.082,txt:'HAZ',col:0xff3b2f,action:'hazard',toggle:false},
   {key:'aux',x:.138,txt:'AUX',col:0x60a5fa,action:'aux',toggle:true}
  ]
  t.overheadSwitches={}
  for(const sw of ovDefs){
   const slot=group(ovPanel,sw.x,-.014,-.004)
   // Place labels cleanly on the driver-facing upper strip (unobstructed by hanging toggles/rockers)
   const lbl=label(ovPanel,sw.txt,sw.x,-.015,.035,.048,.016,0,'#e8eef5')
   lbl.rotation.x=pi/2
   box(slot,iron,0,0,0,.038,.008,.046,.003)
   const piv=group(slot,0,-.004,0)
   piv.rotation.x=-.28
   if(sw.toggle){
    cyl(piv,chrome,0,-.009,0,.0038,.018,'y',10)
    cyl(piv,mat(sw.col,.35,.15),0,-.018,0,.006,.009,'y',10)
   }else{
    box(piv,mat(sw.col,.42,.12),0,-.006,0,.024,.012,.034,.003)
   }
   const ledMat=swMat(sw.col)
   const led=cyl(ovPanel,ledMat,sw.x,-.015,.052,.0048,.006,'y',12)
   reg(slot,sw.action)
   t.overheadSwitches[sw.key]={pivot:piv,mat:ledMat,lit:sw.col,led}
  }
  const auxLight=t.auxPointLight=new T.PointLight(0x5da9ff,0,2.6,1.6)
  auxLight.position.set(0,3.02,.77)
  cab.add(auxLight)
 }

 // 9. Smoked Translucent 3D Sun Visors (seated at z=0.505 behind front curtain rail; Driver hinged & animated, Passenger fixed)
 {
  const visorGeoDrv=buildSunVisorGeo(.56,.162,.008)
  const visorGeoPas=buildSunVisorGeo(.54,.158,.008)
  // Driver-side (right, x = +0.57) animated hinged sun visor with pull handle
  const drvAnchor=group(cab,.57,3.066,.505)
  for(const sx of [-.20,.20]){
   box(drvAnchor,black,sx,.004,0,.036,.022,.034,.005)
   cyl(drvAnchor,chrome,sx,-.006,0,.0055,.046,'x',10)
  }
  const drvPiv=t.driverVisorPivot=group(drvAnchor,0,-.006,0)
  drvPiv.rotation.x=-1.46
  mesh(drvPiv,visorGeoDrv,visorSmoke,0,0,0)
  box(drvPiv,black,0,-.004,0,.52,.010,.014,.003)
  path(drvPiv,black,[[-.044,-.162,0],[-.044,-.182,.004],[.044,-.182,.004],[.044,-.162,0]],.0055)
  reg(drvPiv,'visor')

  // Passenger-side (left, x = -0.57) fixed smoked sun visor
  const pasAnchor=group(cab,-.57,3.066,.505)
  for(const sx of [-.19,.19]){
   box(pasAnchor,black,sx,.004,0,.036,.022,.034,.005)
   cyl(pasAnchor,chrome,sx,-.006,0,.0055,.046,'x',10)
  }
  const pasPiv=group(pasAnchor,0,-.006,0)
  pasPiv.rotation.x=-1.34
  mesh(pasPiv,visorGeoPas,visorSmoke,0,0,0)
  box(pasPiv,black,0,-.004,0,.50,.010,.014,.003)
  bake(pasAnchor)
 }

 // 10. 3D Curtain Rails & Full-Length Full-Closing Animated Pleated Maroon-and-Gold Indian Truck Curtains
 // Front curtain plane (z=0.448) sits cleanly between the A-pillar grab handles (z<=0.39) and the inward-mounted fan (z>=0.525)
 {
  const railY=3.062
  cyl(cab,steel,0,railY,.445,.0065,2.09,'x',12)
  for(const s of both){
   cyl(cab,steel,s*1.06,railY,1.045,.0065,1.21,'z',12)
   box(cab,black,s*1.055,railY+.005,.445,.026,.022,.026,.005)
   box(cab,black,s*1.06,railY+.005,1.65,.026,.022,.026,.005)
  }
  const cMat=curtainFabricMat()
  t.curtainPanels=[]
  const makeCurtain=(parent,width,height,folds,dir,openScale)=>{
   const grp=group(parent)
   const meshGrp=group(grp)
   meshGrp.scale.set(openScale,1,1.35)
   // Smoothly pleated full-drop 3D fabric drape
   mesh(meshGrp,buildPleatedCurtainGeo(width,height,folds,.015,dir),cMat,0,0,0)
   // Metallic curtain glider rings seated cleanly along the tubular steel rod
   for(let k=0;k<7;k++){
    const u=(k+.5)/7
    tor(meshGrp,curtainGoldMat,dir*u*width,.005,0,.010,.0024,'x',12)
   }
   // Golden braided tie-back cord & tassel (cinches neatly around gathered open curtain, never touches grab handle)
   const tie=group(grp,dir*width*openScale*.52,-height*.58,.018)
   tor(tie,curtainGoldMat,0,0,0,.028,.006,'y',16)
   cyl(tie,curtainGoldMat,0,-.034,.020,.007,.048,'y',10,.012)
   reg(grp,'curtains')
   t.curtainPanels.push({meshGrp,tie,dir,width,height,openScale})
   return grp
  }
  // Front windshield curtains: 1.06m wide each (50mm overlap at center x=0 when closed), 0.735m tall (hem kisses dashboard top)
  const cfR=group(cab,1.035,railY-.004,.448)
  makeCurtain(cfR,1.06,.735,10,-1,.11)
  const cfL=group(cab,-1.035,railY-.004,.448)
  makeCurtain(cfL,1.06,.735,10,1,.11)
  // Full-window side curtains: 1.21m wide (reach z=0.425 into A-pillar corner when closed), 0.875m tall (reach down to door sill)
  const csR=group(cab,1.055,railY-.004,1.635);csR.rotation.y=pi/2
  makeCurtain(csR,1.21,.875,11,1,.105)
  const csL=group(cab,-1.055,railY-.004,1.635);csL.rotation.y=-pi/2
  makeCurtain(csL,1.21,.875,11,-1,.105)
 }

 // 11. Interior Dome Light (headliner)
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
 t.sunVisorAnim=t.sunVisorGoal||0
 t.curtainsAnim=t.curtainsGoal||0
 t.rearWinAnim=t.rearWinGoal||0
 t.wiperPhase=0
 t.wiperSweep=0
}

export function applyCockpitErgonomics(t){
 if(!t)return
 if(t.driverSeat){
  t.driverSeat.position.set(0,t.seatY||0,t.seatZ||0)
 }
 if(t.steeringColumn&&t.steeringSlide){
  t.steeringColumn.rotation.x=t.colTilt||0
  const r=t.colReach||0
  t.steeringSlide.position.set(0,r*.833,r*.553)
 }
}

export function updateEicherInterior(t,dt,now){
 applyCockpitErgonomics(t)
 if(t.v||!t.eicherPedals)return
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

 // Dashboard switches, FM radio, cabin fan & interior lighting with cranking sag/blink
 const elec=getCrankElectricalState(t)
 const powered=elec.tabPowered
 const highBus=elec.highPowerMult
 const lowBus=elec.cranking?(elec.lowPowerOn?elec.lowPowerMult:0):highBus
 if(t.radioDisplay){
  const radioLit=powered&&(!elec.cranking||elec.lowPowerOn)
  t.radioDisplay.visible=radioLit
  if(t.radioDisplay.material){
   t.radioDisplay.material.opacity=radioLit?Math.max(.24,elec.lowPowerMult):0
   if(t.radioDisplay.material.color)t.radioDisplay.material.color.setScalar(radioLit?elec.lowPowerMult:0)
  }
 }
 if(t.dashSwitches){
  const setLit=(key,on,intensity=1.2)=>{
   const sw=t.dashSwitches[key];if(!sw)return
   const lit=on&&(!elec.cranking||elec.lowPowerOn)
   sw.mat.emissive.setHex(lit?sw.lit:0)
   sw.mat.emissiveIntensity=lit?intensity*lowBus:0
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

 // Cabin fan blades (high-power motor: slows/dims smoothly during starter cranking)
 if(t.cabinFanBlades){
  const speed=powered?[0,12,22,34][t.fanSpeed||0]*highBus:0
  t.cabinFanBlades.rotation.z+=speed*dt
 }

 // Interior dome light (high-power lamp -> DIMS during cranking) & aux LED (low-power -> BLINKS during cranking)
 const domeOn=!!t.domeLight&&!t.batDead&&(powered||t.ignition==='off')
 if(t.domeLensMat)t.domeLensMat.emissiveIntensity=domeOn?1.6*highBus:0
 if(t.domePointLight)t.domePointLight.intensity=domeOn?1.45*highBus:0
 const auxOn=!!t.auxLight&&!t.batDead&&(powered||t.ignition==='off')
 const auxLit=auxOn&&(!elec.cranking||elec.lowPowerOn)
 if(t.auxPointLight)t.auxPointLight.intensity=auxLit?.85*lowBus:0

 // Animated driver-side sun visor (smooth hinge from -1.46 rad stowed UP to -0.22 rad deployed DOWN)
 const vGoal=t.sunVisorGoal?1:0
 t.sunVisorAnim=(t.sunVisorAnim??vGoal)+(vGoal-(t.sunVisorAnim??vGoal))*Math.min(1,dt*8)
 if(Math.abs(t.sunVisorAnim-vGoal)<.002)t.sunVisorAnim=vGoal
 if(t.driverVisorPivot)t.driverVisorPivot.rotation.x=-1.46+t.sunVisorAnim*1.24

 // Animated pleated Indian truck curtains (smooth slide from tightly gathered OPEN to full-coverage CLOSED)
 const cGoal=t.curtainsGoal?1:0
 t.curtainsAnim=(t.curtainsAnim??cGoal)+(cGoal-(t.curtainsAnim??cGoal))*Math.min(1,dt*5.5)
 if(Math.abs(t.curtainsAnim-cGoal)<.002)t.curtainsAnim=cGoal
 if(t.curtainPanels?.length){
  const u=t.curtainsAnim,sz=1.35-.45*u
  for(const cp of t.curtainPanels){
   const os=cp.openScale??.12
   cp.meshGrp.scale.set(os+(1-os)*u,1,sz)
   if(cp.tie){
    cp.tie.scale.set(1-u*.75,1-u*.55,1-u*.75)
    cp.tie.visible=u<.75
   }
  }
 }

 // Animated rear sliding window pane (slides open +0.46m along track)
 const rwGoal=t.rearWinGoal?1:0
 t.rearWinAnim=(t.rearWinAnim??rwGoal)+(rwGoal-(t.rearWinAnim??rwGoal))*Math.min(1,dt*6)
 if(Math.abs(t.rearWinAnim-rwGoal)<.002)t.rearWinAnim=rwGoal
 if(t.rearWinPane)t.rearWinPane.position.x=-.272+t.rearWinAnim*.46

 // Overhead switch panel physical rocker/toggle tilt & live glowing indicator LEDs
 if(t.overheadSwitches){
  const states={
   rearWin:!!t.rearWinGoal,
   dome:domeOn,
   visor:!!t.sunVisorGoal,
   curtains:!!t.curtainsGoal,
   hazard:t.signal===2&&(t.flags&1),
   aux:auxOn
  }
  for(const [k,sw] of Object.entries(t.overheadSwitches)){
   const on=!!states[k]
   sw.pivot.rotation.x=on?.28:-.28
   const lit=on&&(!elec.cranking||elec.lowPowerOn)
   sw.mat.emissive.setHex(lit?sw.lit:0)
   sw.mat.emissiveIntensity=lit?(k==='hazard'?1.6:1.25)*lowBus:0
  }
 }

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
