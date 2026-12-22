// Eicher Pro 6048 XP exterior mechanical & animated systems:
// - Detailed inline-6 diesel engine & gearbox beneath the tiltable cab
// - Rotating driveshaft with universal joints & detailed differential yokes
// - Animated leaf springs & telescopic shock absorbers
// - Flexible rear mudflaps reacting to speed, braking/accel & cornering
// - Chassis air/brake/ABS wiring harness
// - Dynamic dust/mud spray particles & tyre dirt accumulation
import {T,pi,tau,both,V,mat,group,mesh,box,cyl,tor,line,path,bake,canvas,black,rubber,iron,plastic,deep,rim,chrome,steel,orange,red} from './parts.js'

const {abs,sin,cos,min,max,clamp= (x,a,b)=>min(b,max(a,x))}=Math
const engBlock=mat(0x2d3339,.62,.42)
const engAlu=mat(0x9ca6b0,.34,.68)
const engCover=mat(0x1f252c,.45,.25)
const engOrange=mat(0xd96b14,.42,.25)
const brass=mat(0xc9963b,.36,.62)
const airBlue=mat(0x1d70a2,.48,.08)
const airRed=mat(0xb82025,.48,.08)
const airYellow=mat(0xd9a718,.48,.08)
const coolantMat=mat(0x252b31,.65,.1)
const exhaustMat=mat(0x52453c,.72,.35)
const mudColor=new T.Color(0x6e5438)
const dustMatBase=mat(0x9c8264,.95,0,{transparent:true,opacity:0,depthWrite:false})

// 1. Detailed inline-6 diesel engine, turbocharger, radiator & gearbox under tiltable cab
export function buildEicherEngine(t,body){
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
 // Intake manifold & charge-air pipe (left side -X)
 cyl(blk,engAlu,-.27,.26,0,.048,.86,'z',16)
 path(blk,airBlue,[[-.27,.26,-.42],[-.31,.24,-.60],[-.24,.12,-.74]],.038)
 path(blk,engAlu,[[.37,.22,.12],[.31,.38,-.18],[.12,.40,-.48],[-.22,.34,-.56]],.034)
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
  labelOnFlap(piv,v?'V O L V O':'E I C H E R',s*.023,-.462,.025)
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

// 6. Dynamic dust/mud spray particle pool & tyre dirt overlay
export function buildDustAndDirt(t,scene){
 t.dirt=t.dirt||0
 const pool=[]
 const geo=new T.IcosahedronGeometry(.14,0)
 for(let i=0;i<28;i++){
  const m=dustMatBase.clone()
  const p=mesh(scene,geo,m,0,-10,0)
  p.visible=false
  pool.push({mesh:p,mat:m,life:0,maxLife:1,vx:0,vy:0,vz:0,scale:.5})
 }
 t.dustPool=pool
 t.dustCursor=0
 // Track dirtable materials on Eicher tyres & lower skirt
 t.dirtMats=[]
}

export function applyTyreDirt(t){
 // Lazy-collect tire/lower-body materials to tint smoothly with dust/mud
 if(!t.dirtMats.length){
  t.root.traverse(o=>{
   if(!o.isMesh||!o.material||o.material.transparent||o.material.isMeshBasicMaterial)return
   const c=o.material.color
   if(!c)return
   // Only tint rubber/tread/mudflap-like dark materials once cloned per truck
   if(o.userData?.dirtable){
    t.dirtMats.push({mat:o.material,base:c.clone()})
   }
  })
 }
 const d=max(0,min(1,t.dirt||0))
 for(const item of t.dirtMats){
  item.mat.color.copy(item.base).lerp(mudColor,d*.52)
 }
}

// Shared animation update called from simulate() / pose()
const _tmpA=new T.Vector3(),_tmpB=new T.Vector3(),_up=new T.Vector3(0,1,0)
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
   const dir=_tmpB.clone().normalize()
   const q=new T.Quaternion().setFromUnitVectors(_up,dir)
   sl.barrel.quaternion.copy(q)
   sl.barrel.scale.y=len*.56
   sl.barrel.position.copy(dir).multiplyScalar(len*.28)
   sl.piston.quaternion.copy(q)
   sl.piston.scale.y=len*.58
   sl.piston.position.copy(dir).multiplyScalar(len*.71)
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
   t.doorPivots[key].rotation.y=s<0?-t['door'+key]*1.08:t['door'+key]*1.08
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

 // 7. Dynamic dust particles & tyre dirt accumulation
 const dirtySurface=mode!=='flat'
 const spdAbs=abs(t.speed||0)
 if(dirtySurface&&spdAbs>.5){
  const dirtRate=mode==='lane'?.00035:.00014
  t.dirt=min(1,(t.dirt||0)+spdAbs*dt*dirtRate)
  // Spawn dust puffs behind rear dual tyres
  if(t.dustPool&&Math.random()<min(.85,spdAbs*.06)){
   const p=t.dustPool[t.dustCursor++%t.dustPool.length]
   const side=Math.random()<.5?-1:1
   const wp=V(side*.96,.24,t.axes[t.axes.length-1]-t.rear+.55).applyMatrix4(t.root.matrix)
   p.mesh.position.copy(wp)
   p.mesh.visible=true
   p.life=0;p.maxLife=.7+Math.random()*.55
   p.vx=(Math.random()-.5)*.9
   p.vy=.55+Math.random()*.85
   p.vz=(Math.random()-.5)*.9
   p.scale=.7+Math.random()*.7+min(1.4,spdAbs*.06)
  }
 }
 if(t.dustPool){
  for(const p of t.dustPool){
   if(!p.mesh.visible)continue
   p.life+=dt
   if(p.life>=p.maxLife){p.mesh.visible=false;continue}
   const f=p.life/p.maxLife
   p.mesh.position.x+=p.vx*dt
   p.mesh.position.y+=p.vy*dt
   p.mesh.position.z+=p.vz*dt
   p.mesh.scale.setScalar(p.scale*(.6+f*1.8))
   p.mat.opacity=(1-f)*.36*min(1,max(.25,spdAbs/10))
  }
 }
 if(t.dirtMats?.length)applyTyreDirt(t)
}
