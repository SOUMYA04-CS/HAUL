// Eicher Pro 6048 XP exterior mechanical & animated systems:
// - Detailed inline-6 diesel engine & gearbox beneath the tiltable cab
// - Rotating driveshaft with universal joints & detailed differential yokes
// - Animated leaf springs & telescopic shock absorbers
// - Flexible rear mudflaps reacting to speed, braking/accel & cornering
// - Chassis air/brake/ABS wiring harness
// - Dynamic dust/mud spray particles & tyre dirt accumulation
import {T,pi,tau,both,V,mat,group,mesh,box,cyl,tor,line,path,bake,canvas,black,rubber,iron,plastic,deep,rim,chrome,steel,orange,red} from './parts.js'
import {buildDustAndDirt,applyTyreDirt} from './dust.js'

const {abs,sin,cos,min,max,clamp= (x,a,b)=>min(b,max(a,x))}=Math
const _engRnd=(s0)=>{let s=s0>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
// Procedural PBR engine textures (headless-safe canvas ops only — zero strokeText/roundRect/clearRect)
const makeCastIronMat=()=>{
 const t=canvas(256,256,(c,W,H)=>{
  const r=_engRnd(4109)
  c.fillStyle='#32383f';c.fillRect(0,0,W,H)
  for(let i=0;i<1200;i++){
   const x=r()*W,y=r()*H,sz=1.5+r()*3.5
   c.fillStyle=r()>.5?'rgba(84,92,102,0.22)':'rgba(18,22,26,0.34)'
   c.fillRect(x,y,sz,sz)
  }
  // Subtle oil-grime banding & horizontal casting seams
  for(let y=32;y<H;y+=48){
   c.fillStyle='rgba(16,18,21,0.38)';c.fillRect(0,y,W,5)
   c.fillStyle='rgba(110,118,128,0.18)';c.fillRect(0,y+5,W,2)
  }
  for(let x=24;x<W;x+=64){
   c.fillStyle='rgba(14,17,20,0.24)';c.fillRect(x,0,4,H)
   c.fillStyle='rgba(160,170,180,0.32)';c.beginPath();c.arc(x+2,20,4,0,tau);c.fill()
   c.beginPath();c.arc(x+2,H-20,4,0,tau);c.fill()
  }
 })
 return new T.MeshStandardMaterial({map:t.map,roughness:.64,metalness:.46})
}
const makeCastAluMat=()=>{
 const t=canvas(256,256,(c,W,H)=>{
  const r=_engRnd(7723)
  c.fillStyle='#a2abb4';c.fillRect(0,0,W,H)
  for(let y=0;y<H;y+=2){
   c.fillStyle=r()>.5?'rgba(232,238,244,0.16)':'rgba(82,90,98,0.14)'
   c.fillRect(0,y,W,1.5)
  }
  for(let i=0;i<600;i++){
   c.fillStyle=r()>.5?'rgba(62,56,48,0.12)':'rgba(240,244,248,0.14)'
   c.fillRect(r()*W,r()*H,3+r()*5,2+r()*4)
  }
  c.strokeStyle='rgba(66,74,82,0.28)';c.lineWidth=2;c.strokeRect(6,6,W-12,H-12)
 })
 return new T.MeshStandardMaterial({map:t.map,roughness:.36,metalness:.68})
}
const makeValveCoverMat=()=>{
 const t=canvas(256,256,(c,W,H)=>{
  const r=_engRnd(9001)
  c.fillStyle='#21262c';c.fillRect(0,0,W,H)
  for(let i=0;i<900;i++){
   c.fillStyle=r()>.5?'rgba(60,68,76,0.22)':'rgba(8,10,12,0.34)'
   c.fillRect(r()*W,r()*H,2.2,2.2)
  }
  // Ribbed composite reinforcement channels & silver flange bolts
  for(let y=28;y<H-20;y+=34){
   c.fillStyle='rgba(12,14,17,0.55)';c.fillRect(10,y,W-20,6)
   c.fillStyle='rgba(92,102,114,0.28)';c.fillRect(10,y+6,W-20,2)
  }
  for(let x=20;x<W;x+=44){
   c.fillStyle='#b8c1ca';c.beginPath();c.arc(x,12,3.5,0,tau);c.fill()
   c.beginPath();c.arc(x,H-12,3.5,0,tau);c.fill()
  }
 })
 return new T.MeshStandardMaterial({map:t.map,roughness:.52,metalness:.26})
}
const makeExhaustMat=()=>{
 const t=canvas(256,256,(c,W,H)=>{
  const r=_engRnd(2347)
  c.fillStyle='#5c4637';c.fillRect(0,0,W,H)
  for(let i=0;i<850;i++){
   const pick=r()
   c.fillStyle=pick<.35?'rgba(128,74,42,0.28)':pick<.7?'rgba(42,30,24,0.32)':'rgba(156,120,82,0.18)'
   c.fillRect(r()*W,r()*H,3+r()*6,3+r()*6)
  }
 })
 return new T.MeshStandardMaterial({map:t.map,roughness:.76,metalness:.36})
}
const makeAirCapMat=()=>{
 const t=canvas(256,256,(c,W,H)=>{
  c.fillStyle='#1d2227';c.fillRect(0,0,W,H)
  c.save();c.translate(W/2,H/2)
  c.fillStyle='#2a3037';c.beginPath();c.arc(0,0,118,0,tau);c.fill()
  c.strokeStyle='#111519';c.lineWidth=6;c.beginPath();c.arc(0,0,94,0,tau);c.stroke()
  // Molded radial louvers & strengthening ribs matching real Eicher air cleaner drum cap
  for(let i=0;i<16;i++){
   const a=i*tau/16
   c.strokeStyle='#14181c';c.lineWidth=5
   c.beginPath();c.moveTo(cos(a)*28,sin(a)*28);c.lineTo(cos(a)*92,sin(a)*92);c.stroke()
   c.strokeStyle='#3d454e';c.lineWidth=2
   c.beginPath();c.moveTo(cos(a+.06)*30,sin(a+.06)*30);c.lineTo(cos(a+.06)*88,sin(a+.06)*88);c.stroke()
  }
  c.fillStyle='#191e23';c.beginPath();c.arc(0,0,26,0,tau);c.fill()
  c.fillStyle='#6c7680';c.beginPath();c.arc(0,0,8,0,tau);c.fill()
  c.restore()
 })
 return new T.MeshStandardMaterial({map:t.map,roughness:.64,metalness:.14})
}
let engBlock,engAlu,engCover,exhaustMat,airCapMat
// Lazy initialization avoids calling document.createElement('canvas') at module import time in headless Node tests (e.g. test-phase2.js).
const ensureEngineMats=()=>{
 if(engBlock)return
 if(typeof document==='undefined'){
  engBlock=mat(0x32383f,.64,.46)
  engAlu=mat(0xa2abb4,.36,.68)
  engCover=mat(0x21262c,.52,.26)
  exhaustMat=mat(0x5c4637,.76,.36)
  airCapMat=mat(0x2a3037,.64,.14)
  return
 }
 engBlock=makeCastIronMat()
 engAlu=makeCastAluMat()
 engCover=makeValveCoverMat()
 exhaustMat=makeExhaustMat()
 airCapMat=makeAirCapMat()
}
const engOrange=mat(0xd96b14,.42,.25)
const siliconeOrange=mat(0xe05a26,.38,.08)
const brass=mat(0xc9963b,.36,.62)
const airBlue=mat(0x1d70a2,.48,.08)
const airRed=mat(0xb82025,.48,.08)
const airYellow=mat(0xd9a718,.48,.08)
const coolantMat=mat(0x252b31,.65,.1)

// 1. Detailed inline-6 diesel engine, turbocharger, radiator & gearbox under tiltable cab
export function buildEicherEngine(t,body){
 ensureEngineMats()
 const eng=t.eicherEngine=group(body,0,0,0)
 // Engine block (mounted between front frame rails x = ±0.49, z = 0.72..2.22, clear beneath cab floor)
 const blk=group(eng,0,.86,1.38)
 // Oil pan sump
 box(blk,engCover,0,-.30,.02,.46,.22,.98,.03)
 box(blk,iron,0,-.41,.06,.34,.05,.62,.015)
 cyl(blk,brass,.12,-.43,.28,.018,.03,'y',6)
 // Main cast cylinder block with ribs
 box(blk,engBlock,0,.04,0,.48,.48,1.02,.03)
 for(let i=0;i<6;i++){
  const z=-.38+i*.152
  box(blk,iron,0,.04,z,.51,.36,.04,.008)
 }
 // Cylinder head & ribbed rocker cover
 box(blk,engAlu,0,.34,0,.42,.16,1.02,.025)
 box(blk,engCover,0,.46,0,.36,.12,.96,.035)
 for(let i=-2;i<=2;i++)box(blk,engAlu,0,.525,i*.17,.28,.012,.04,.004)
 cyl(blk,engOrange,-.08,.55,-.24,.042,.05,'y',16)
 // Common-rail fuel rail & 6 injectors
 cyl(blk,chrome,.14,.42,0,.018,.84,'z',12)
 for(let i=0;i<6;i++){
  const z=-.38+i*.152
  cyl(blk,steel,.12,.49,z,.016,.07,'y',8)
  line(blk,chrome,[.14,.42,z],[.12,.51,z],.005)
 }
 // Exhaust manifold & turbocharger (right side +X)
 for(let i=0;i<6;i++){
  const z=-.38+i*.152
  path(blk,exhaustMat,[[.24,.28,z],[.32,.24,z],[.34,.18,z]],.032)
 }
 cyl(blk,exhaustMat,.34,.18,0,.052,.92,'z',16)
 // Turbo snail housing
 const turbo=group(blk,.37,.16,.18)
 cyl(turbo,exhaustMat,0,0,0,.095,.09,'x',18)
 cyl(turbo,engAlu,-.09,0,0,.092,.085,'x',18)
 tor(turbo,chrome,-.045,0,0,.04,.012,'x',16)
 // Exhaust downpipe heading aft
 path(blk,exhaustMat,[[.42,.16,.18],[.42,.02,.46],[.36,-.18,.88],[.34,-.28,1.25]],.042)
 // Crisp metallic EUTECH 6 engine nameplate on top of the textured valve cover
 {
  const plateTex=canvas(256,64,(c,W,H)=>{
   c.fillStyle='#1b2026';c.fillRect(0,0,W,H)
   c.strokeStyle='#9ea8b4';c.lineWidth=4;c.strokeRect(4,4,W-8,H-8)
   c.font='bold 30px Arial';c.textAlign='center';c.textBaseline='middle'
   c.fillStyle='#e8edf2';c.fillText('V-TECH 6',W/2,H/2+1)
  })
  const plate=mesh(blk,new T.PlaneGeometry(.24,.06),new T.MeshStandardMaterial({map:plateTex.map,roughness:.36,metalness:.55}),.02,.528,.02)
  plate.rotation.x=-pi/2
  plate.name='Eicher valve badge'
 }
 // Corrugated engine wiring harness loom & yellow tie-down clips running along the top of the head
 path(blk,black,[[-.15,.44,-.38],[-.17,.45,.04],[-.15,.43,.40]],.016)
 for(const tz of [-.24,0,.24])cyl(blk,airYellow,-.16,.445,tz,.019,.012,'z',8)
 // Intake manifold, cast-aluminum crossover pipe & prominent orange silicone turbo elbow hose (matching real Eicher engine bay!)
 cyl(blk,engAlu,-.27,.26,0,.048,.86,'z',16)
 path(blk,airBlue,[[-.27,.26,-.42],[-.31,.24,-.60],[-.24,.12,-.74]],.038)
 path(blk,engAlu,[[.37,.22,.12],[.31,.38,-.18],[.12,.40,-.48],[-.22,.34,-.56]],.034)
 const oHose=group(blk);oHose.name='Eicher turbo orange hose'
 path(oHose,siliconeOrange,[[.32,.26,-.16],[.38,.24,-.30],[.37,.16,-.44]],.052)
 for(const [hx,hy,hz] of [[.33,.25,-.19],[.37,.17,-.41]])tor(oHose,chrome,hx,hy,hz,.057,.007,'z',16)
 // Spin-on oil & fuel filter canisters (left side)
 for(const [z,col] of [[-.18,engOrange],[.08,steel],[.24,mat(0xf2f4f7,.4,.2)]]){
  cyl(blk,col,-.28,-.06,z,.052,.17,'y',16)
  cyl(blk,iron,-.28,.03,z,.056,.03,'y',14)
 }
 // Alternator & serpentine belt pulleys (front of block)
 cyl(blk,engAlu,-.24,.16,-.55,.07,.11,'z',18)
 cyl(blk,engCover,0,-.12,-.55,.11,.05,'z',20)
 cyl(blk,steel,0,.18,-.55,.065,.04,'z',16)
 cyl(blk,steel,.22,-.04,-.55,.045,.04,'z',14)
 // Belt loop
 path(blk,rubber,[[0,-.22,-.56],[.25,-.07,-.56],[.22,.02,-.56],[0,.24,-.56],[-.28,.20,-.56],[-.28,.11,-.56],[0,-.22,-.56]],.011)
 // Engine mounts to chassis rails
 for(const s of both){
  box(blk,iron,s*.37,-.12,-.16,.24,.09,.12,.015)
  box(blk,rubber,s*.39,-.06,-.16,.11,.06,.11,.015)
  box(blk,iron,s*.38,-.12,.38,.22,.09,.12,.015)
 }
 // Bellhousing & 9-speed manual gearbox
 const gbx=group(blk,0,-.06,.76)
 cyl(gbx,engAlu,0,.02,-.18,.26,.34,'z',24,.21)
 box(gbx,engBlock,0,-.02,.24,.34,.36,.52,.04)
 for(let i=-2;i<=2;i++)box(gbx,engAlu,0,.17,.24+i*.09,.28,.025,.02,.005)
 cyl(gbx,iron,0,-.04,.56,.11,.16,'z',16)
 // Radiator & intercooler pack at front
 const rad=group(eng,0,.86,.59)
 box(rad,black,0,0,0,.92,.72,.085,.02)
 box(rad,engAlu,0,0,-.05,.82,.64,.04,.01)
 for(let y=-.28;y<=.28;y+=.06)box(rad,iron,0,y,.045,.86,.012,.015)
 path(rad,coolantMat,[[-.32,.26,.04],[-.32,.32,.18],[-.12,.36,.28]],.026)
 path(rad,coolantMat,[[.32,-.24,.04],[.34,-.20,.16],[.18,-.08,.24]],.026)
 // Cooling fan shroud + animated fan blades
 const fanShroud=group(eng,0,.84,.72)
 tor(fanShroud,black,0,0,0,.28,.025,'z',28)
 const fanBlades=t.engineFan=group(eng,0,.84,.74)
 cyl(fanBlades,engCover,0,0,0,.065,.05,'z',16)
 for(let i=0;i<7;i++){
  const b=group(fanBlades);b.rotation.z=i*tau/7
  const blade=box(b,engOrange,.165,0,0,.185,.052,.008,.003)
  blade.rotation.x=.42
 }
 bake(blk)
 bake(rad)

 // Chassis-mounted BS6 Air Cleaner Canister ("mini tank") & engine turbocharger intake ducting (stays on chassis when cab tilts!)
 const airSys=group(eng);airSys.name='Eicher engine air intake'
 // Heavy cylindrical black air filter housing mounted above right chassis rail (clear above white EATS box y=1.154)
 cyl(airSys,engCover,.78,1.42,2.46,.145,.42,'x',24)
 cyl(airSys,black,.56,1.42,2.46,.150,.05,'x',24)
 cyl(airSys,black,.98,1.42,2.46,.150,.06,'x',24)
 // Textured radial-ribbed circular outward end cap & latch clips matching real Eicher Pro 6048 XP drum
 const capDisc=mesh(airSys,new T.CircleGeometry(.142,24),airCapMat,1.013,1.42,2.46)
 capDisc.rotation.y=pi/2
 for(const a of [0,pi/2,pi,pi*1.5]){
  box(airSys,steel,.99,1.42+sin(a)*.148,2.46+cos(a)*.148,.055,.018,.018,.004)
 }
 // Steel mounting straps & dust-unloader rubber valve
 for(const sx of [.68,.88]){
  tor(airSys,steel,sx,1.42,2.46,.149,.011,'x',24)
  line(airSys,iron,[sx,1.28,2.46],[.54,1.04,2.44],.024)
 }
 cyl(airSys,rubber,.78,1.25,2.46,.024,.065,'y',10,.014)
 // Molded 90-degree vertical inlet elbow with flared stainless collar receiving the cab snorkel rubber boot when cab is closed
 path(airSys,black,[[.94,1.42,2.46],[.94,1.54,2.52],[.94,1.66,2.52]],.082)
 tor(airSys,chrome,.94,1.65,2.52,.088,.007,'y',20)
 // Thick black engine intake pipe + orange silicone coupler running from air cleaner outlet straight to the right-side turbocharger!
 path(airSys,black,[[.62,1.42,2.38],[.62,1.24,2.08],[.54,1.08,1.80],[.35,1.02,1.58]],.056)
 cyl(airSys,siliconeOrange,.45,1.05,1.70,.060,.085,'z',16)
 for(const [cx,cy,cz] of [[.62,1.38,2.32],[.58,1.16,1.94],[.42,1.04,1.66]]){
  cyl(airSys,chrome,cx,cy,cz,.061,.020,'z',14)
 }
 bake(airSys)
 t.chassisIntakeIn=group(eng,.94,1.66,2.52)
 t.intakeBellowsParts=null
}

// 2. Rotating driveshaft with universal joint yokes & detailed differential pinions
export function buildDriveshaft(t,body){
 const {axes,R}=t
 const dsGrp=t.driveshaftGroup=group(body)
 t.driveshafts=[]
 const makeShaft=(z0,y0,z1,y1,radius=.062)=>{
  const len=Math.hypot(z1-z0,y1-y0)
  const midZ=(z0+z1)/2,midY=(y0+y1)/2
  const pitch=Math.atan2(y1-y0,z1-z0)
  const piv=group(dsGrp,0,midY,midZ)
  piv.rotation.x=-pitch
  const spin=group(piv)
  cyl(spin,iron,0,0,0,radius,len-.18,'z',18)
  cyl(spin,steel,0,0,0,radius+.011,.14,'z',18)
  // Front & rear universal joint yokes + cross pins
  for(const end of [-1,1]){
   const uz=end*(len/2-.045)
   cyl(spin,black,0,0,uz,radius+.03,.055,'z',16)
   box(spin,steel,0,0,uz-.04*end,radius*1.9,.032,.07,.008)
   box(spin,steel,0,0,uz+.03*end,.032,radius*1.9,.07,.008)
   cyl(spin,chrome,0,0,uz,.016,radius*2.1,'x',10)
   cyl(spin,chrome,0,0,uz,.016,radius*2.1,'y',10)
   for(let k=0;k<4;k++){
    const a=k*pi/2+pi/4
    cyl(spin,chrome,cos(a)*(radius+.015),sin(a)*(radius+.015),uz,.008,.032,'z',6)
   }
  }
  bake(spin)
  t.driveshafts.push(spin)
 }
 // Gearbox output to center bearing, then to first drive axle (axes[3]), then inter-axle shaft (axes[4])
 const gearEnd=2.66
 const d1=axes[axes.length-2],d2=axes[axes.length-1]
 const midZ=(gearEnd+d1)*.52
 // Center carrier bearing bracket attached to frame
 box(dsGrp,iron,0,.79,midZ,.48,.055,.14,.01)
 cyl(dsGrp,rubber,0,.69,midZ,.125,.085,'z',18)
 cyl(dsGrp,steel,0,.69,midZ,.09,.095,'z',16)
 makeShaft(gearEnd,.90,midZ,.69,.058)
 makeShaft(midZ,.69,d1-.26,R+.02,.062)
 makeShaft(d1+.26,R+.04,d2-.26,R+.04,.054)

 // Finned differential banjo details on both live rear drive axles
 for(const z of [d1,d2]){
  const dg=group(dsGrp,0,R,z)
  tor(dg,steel,0,0,-.10,.175,.014,'z',24)
  for(let k=0;k<10;k++){
   const a=k*tau/10
   cyl(dg,chrome,cos(a)*.175,sin(a)*.175,-.115,.009,.025,'z',6)
  }
  cyl(dg,iron,0,0,-.22,.092,.14,'z',18)
  cyl(dg,brass,0,.175,-.02,.014,.035,'y',6)
  // Diff yoke bolts spinning with shaft
  const pin=group(dg,0,0,-.29)
  cyl(pin,steel,0,0,0,.072,.024,'z',16)
  for(let k=0;k<6;k++){
   const a=k*tau/6
   cyl(pin,chrome,cos(a)*.052,sin(a)*.052,-.014,.008,.018,'z',6)
  }
  t.driveshafts.push(pin)
 }
}

// 3. Animated leaf springs & telescopic shock absorbers (attaches to live axles)
export function buildSuspensionLinks(t,body,root){
 const {axes,R}=t
 t.suspLinks=[]
 for(const [i,z] of axes.entries()){
  const isLift=!t.v&&i===2
  if(isLift)continue // lift axle already has animated airSpring bellows
  for(const s of both){
   // Upper frame anchor bracket (moves with chassis body)
   const topY=.86,axX=s*.598,shkX=s*.65
   const frameTop=group(body,axX,topY,z)
   box(body,iron,axX,topY-.02,z-.46,.09,.12,.09,.01)
   box(body,iron,axX,topY-.02,z+.46,.09,.12,.09,.01)
   cyl(body,steel,axX,topY-.06,z-.46,.024,.11,'x',10)
   cyl(body,steel,axX,topY-.06,z+.46,.024,.11,'x',10)
   // Lower leaf spring pack pivot (anchored to root axle height at x,R,z)
   const axleRef=group(root,axX,R,z)
   const pack=group(body,axX,R+.145,z)
   const leaves=[]
   for(let j=0;j<5;j++){
    const len=.94-j*.135
    const lf=box(pack,j===0?steel:iron,0,j*.024,0,.118,.018,len,.004)
    leaves.push({mesh:lf,baseY:j*.024,len})
   }
   // U-bolts clamping pack
   for(const dz of [-.065,.065]){
    box(pack,black,0,.045,dz,.136,.125,.018,.004)
    cyl(pack,chrome,0,.115,dz,.01,.025,'y',6)
   }
   // Articulated shackle link at rear end
   const shackle=box(body,steel,axX,topY-.09,z+.46,.042,.13,.042,.008)

   // Telescopic shock absorber (two overlapping tubes aiming between real mounts)
   const sTop=group(body,shkX,1.02,z+.24)
   const sBot=group(root,shkX,R+.04,z)
   const barrel=cyl(sTop,black,0,0,0,.034,1,'y',14)
   const piston=cyl(sTop,chrome,0,0,0,.021,1,'y',12)
   box(body,iron,shkX,1.02,z+.24,.09,.055,.07,.01)
   box(root,iron,shkX,R+.04,z,.09,.055,.07,.01)

   t.suspLinks.push({frameTop,axleRef,pack,leaves,shackle,sTop,sBot,barrel,piston,z,axX,shkX,R,axleIdx:i,side:s})
  }
 }
}

// 4. Flexible rubber mudflaps behind rear wheels
export function buildFlexibleMudflaps(t,body){
 const {axes,v}=t
 t.mudflaps=[]
 const flapZ=axes[axes.length-1]+.665
 for(const s of both){
  const piv=group(body,s*.963,.832,flapZ)
  box(piv,rubber,s*.023,-.29,0,.55,.58,.038,.008)
  // Mounting clamp bar + bolts
  box(piv,iron,s*.023,-.015,0,.56,.045,.048,.006)
  for(const dx of [-.18,0,.18])cyl(piv,chrome,s*.023+dx,-.015,.026,.009,.018,'z',6)
  // Bottom anti-spray edge strip
  box(piv,black,s*.023,-.575,0,.55,.024,.044,.005)
  labelOnFlap(piv,v?'V O L V O':'V A J R A',s*.023,-.462,.025)
  t.mudflaps.push({pivot:piv,angle:0,vel:0,s})
 }
}
function labelOnFlap(piv,txt,x,y,z){
 const m=canvas(256,64,(c,W,H)=>{
  c.font='bold 42px Arial';c.textAlign='center';c.textBaseline='middle'
  c.fillStyle='#f6f7f8';c.fillText(txt,W/2,H/2+2)
 })
 const o=mesh(piv,new T.PlaneGeometry(.41,.10),m,x,y,z)
 return o
}

// 5. Chassis air/brake/ABS wiring harness & coiled suzie hoses behind cab
export function buildChassisWiring(t,p){
 ensureEngineMats()
 const {L,axes}=t
 // Frame rail harnesses (red emergency, yellow service, blue lift/aux, black ABS)
 const rails=[
  {s:-1,x:-.42,y:.96,m:airRed},
  {s:-1,x:-.42,y:.92,m:airYellow},
  {s:-1,x:-.42,y:.88,m:black},
  {s:1,x:.42,y:.96,m:airBlue},
  {s:1,x:.42,y:.92,m:black}
 ]
 for(const r of rails){
  const pts=[[r.x,r.y,1.85],[r.x,r.y,axes[1]+.2],[r.x,r.y-.04,axes[2]-.4],[r.x,r.y,axes[3]],[r.x,r.y,L-.6]]
  path(p,r.m,pts,.011)
  // P-clamp clips along rail
  for(const z of [2.4,4.2,6.0,7.8,9.4,10.6]){
   if(z<L-.5)box(p,iron,r.x,r.y,z,.028,.075,.022,.004)
  }
 }
 // Junction air manifold block on left rail behind cab
 box(p,engAlu,-.45,.92,2.82,.09,.12,.18,.012)
 for(const dz of [-.05,0,.05])cyl(p,brass,-.49,.92,2.82+dz,.013,.025,'x',6)
 // Rear bulkhead junction bracket (bolted to front face of cargo bulkhead at z=2.70)
 box(p,iron,0,1.46,2.70,.78,.085,.06,.01)
 // Engine-rear distribution manifold bracket (bolted to gearbox/engine rear crossmember at z=2.22)
 box(p,engAlu,0,1.06,2.22,.74,.09,.08,.012)
 // Coiled suzie air/electrical hoses connecting engine manifold cleanly to bulkhead junction
 for(const [dx,m] of [[-.24,airRed],[0,airYellow],[.24,black]]){
  cyl(p,brass,dx,1.46,2.66,.018,.045,'z',6)
  cyl(p,brass,dx,1.06,2.27,.018,.045,'z',6)
  // Short rigid lead pipes entering the rear of the engine/gearbox
  path(p,m,[[dx,1.06,2.22],[dx,1.04,2.06]],.009)
  const pts=[[dx,1.46,2.65]]
  for(let i=0;i<=28;i++){
   const f=i/28,ang=f*tau*4.5
   pts.push([dx+cos(ang)*.042,1.44-f*.38+sin(ang)*.042,2.64-f*.37])
  }
  pts.push([dx,1.06,2.28])
  path(p,m,pts,.009)
 }
}

// 6. Re-export shared surface-dependent dust & tyre dirt helpers for backwards compatibility
export {buildDustAndDirt,applyTyreDirt}

// Shared animation update called from simulate() / pose()
const _tmpA=new T.Vector3(),_tmpB=new T.Vector3(),_up=new T.Vector3(0,1,0),_tmpQ=new T.Quaternion()
export function updateEicherExterior(t,dt,mode='town'){
 if(t.v)return

 // 1. Cab tilt animation (safety: only allow tilt when nearly stopped)
 if(abs(t.speed)*3.6>4&&(t.cabTiltGoal||0)>0)t.cabTiltGoal=0
 const tiltGoal=t.cabTiltGoal||0
 t.cabTilt=(t.cabTilt||0)+(tiltGoal-(t.cabTilt||0))*min(1,dt*4.5)
 if(abs(t.cabTilt-tiltGoal)<.001)t.cabTilt=tiltGoal
 if(t.cabTiltPivot)t.cabTiltPivot.rotation.x=-t.cabTilt

// Engine cooling fan spins with RPM
 if(t.engineFan){
  const rpm=t.ignition==='running'||t.ignition==='starting'?(t.rpm||695):0
  t.engineFan.rotation.z+=rpm*.018*dt
 }

 // 2. Rotating driveshafts & differential yokes (~3.9x wheel rotation)
 if(t.driveshafts?.length){
  const rot=(t.wheel||0)*3.9
  for(const s of t.driveshafts)s.rotation.z=rot
 }

 // 3. Animated leaf springs & telescopic shock absorbers (follow live animated wheel pivots)
 if(t.suspLinks?.length){
  for(const sl of t.suspLinks){
   const wp=sl.wheelPivot||(sl.wheelPivot=t.wheels?.find(w=>w.i===sl.axleIdx&&w.s===sl.side)?.pivot)
   if(wp){
    sl.axleRef.position.y=wp.position.y
    sl.sBot.position.y=wp.position.y+.04
   }
   sl.pack.worldToLocal(sl.axleRef.getWorldPosition(_tmpA))
   const dy=_tmpA.y
   const comp=max(-.14,min(.14,dy))
   for(const lf of sl.leaves){
    lf.mesh.position.y=lf.baseY+comp*.38
    lf.mesh.scale.y=max(.78,min(1.18,1-comp*1.4))
   }
   sl.shackle.position.y=.77+comp*.25

   // Shock absorber telescoping between sTop (body) and sBot (live axle height)
   sl.sTop.worldToLocal(sl.sBot.getWorldPosition(_tmpB))
   const len=max(.12,_tmpB.length())
   _tmpB.normalize()
   _tmpQ.setFromUnitVectors(_up,_tmpB)
   sl.barrel.quaternion.copy(_tmpQ)
   sl.barrel.scale.y=len*.56
   sl.barrel.position.copy(_tmpB).multiplyScalar(len*.28)
   sl.piston.quaternion.copy(_tmpQ)
   sl.piston.scale.y=len*.58
   sl.piston.position.copy(_tmpB).multiplyScalar(len*.71)
  }
 }

 // 4. Flexible rubber mudflaps (pendulum reacting to airflow, accel, braking & cornering)
 if(t.mudflaps?.length){
  const spd=t.speed||0
  const accel=t.acc||0
  const target=max(-.32,min(.48,spd*spd*.0012-accel*.06+(t.brake||0)*.24))
  const flutter=abs(spd)>1?sin(performance.now()*.018+t.z)*.025*min(1,abs(spd)/12):0
  for(const mf of t.mudflaps){
   const g=target+flutter*mf.s
   mf.vel+=((g-mf.angle)*42-mf.vel*7.5)*dt
   mf.angle=max(-.4,min(.58,mf.angle+mf.vel*dt))
   mf.pivot.rotation.x=-mf.angle
   mf.pivot.rotation.z=(t.ay||0)*.025
  }
 }

 // 5. Working doors & side windows
 if(t.doorPivots){
  for(const s of both){
   const key=s<0?'L':'R'
   if((abs(t.speed)*3.6>6||(t.cabTiltGoal||0)>0||(t.cabTilt||0)>.02)&&(t['doorGoal'+key]||0)>0)t['doorGoal'+key]=0
   const dg=t['doorGoal'+key]||0
   const da=(t['door'+key]||0)+(dg-(t['door'+key]||0))*min(1,dt*6)
   t['door'+key]=abs(da-dg)<.002?dg:da
   // Left door hinges outward (+Y), right door hinges outward (-Y)
   t.doorPivots[key].rotation.y=s<0?-t['door'+key]*.86:t['door'+key]*.86
  }
 }
 if(t.doorWindows){
  for(const key of ['L','R']){
   const wg=t['winGoal'+key]||0
   const wa=(t['win'+key]||0)+(wg-(t['win'+key]||0))*min(1,dt*5)
   t['win'+key]=abs(wa-wg)<.002?wg:wa
   // Roll glass cleanly into the beltline pocket (y=2.18) so it never pokes out under the slanted door bottom.
   const winObj=t.doorWindows[key]
   const sy=max(.001,1-t['win'+key])
   winObj.scale.y=sy
   winObj.position.y=2.18*(1-sy)
   winObj.visible=t['win'+key]<.99
  }
 }

 // 6. Functional cargo side panels & rear double doors
 if(t.cargoSidePivots){
  for(const key of ['L','R']){
   const sg=t['cargoSideGoal'+key]||0
   const sa=(t['cargoSide'+key]||0)+(sg-(t['cargoSide'+key]||0))*min(1,dt*5)
   t['cargoSide'+key]=abs(sa-sg)<.002?sg:sa
   // Swing bottom-hinged side panels outward & down (~92°)
   const sign=key==='L'?-1:1
   t.cargoSidePivots[key].rotation.z=-sign*t['cargoSide'+key]*1.58
  }
 }
 if(t.cargoRearPivots){
  const rg=t.cargoRearGoal||0
  const ra=(t.cargoRear||0)+(rg-(t.cargoRear||0))*min(1,dt*5)
  t.cargoRear=abs(ra-rg)<.002?rg:ra
  t.cargoRearPivots.L.rotation.y=-t.cargoRear*2.15
  t.cargoRearPivots.R.rotation.y=t.cargoRear*2.15
 }

}
