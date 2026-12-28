import {gateRake,gateLength,resetTipper} from './tipper.js'
import {tyreIndexForSlot,RIM_BEAD_RADIUS} from './tyres.js'
import {buildCoolantLiquid,getLeakOrigins,COOLANT_OUTLET_OFFSET} from './fluids.js'
import {buildEicherEngine,buildDriveshaft,buildSuspensionLinks,buildFlexibleMudflaps,buildChassisWiring} from './eicherExterior.js'
import {T,pi,tau,both,V,mat,group,mesh,box,cyl,tor,line,path,panel,side,label,decal,bake,canvas,black,rubber,iron,plastic,deep,rim,chrome,steel,orange,white,lens,red} from './parts.js'
const tread=mat(0x191c1f,.88,0),wall=mat(0x292b2e,.76,0),hub=mat(0x525960,.38,.5)
const sets={}
// Clone a baked rubber template once per wheel slot so vertices deform independently per tyre with zero per-frame allocations.
function cloneDeformableSlot(tpl,centerX,isSimple=false){
 const root=group()
 const entries=[]
 for(const src of tpl.children){
  if(!src.isMesh)continue
  const geo=src.geometry.clone()
  geo.computeBoundingSphere()
  if(geo.boundingSphere)geo.boundingSphere.radius+=.08
  const m=new T.Mesh(geo,src.material)
  m.castShadow=src.castShadow;m.receiveShadow=src.receiveShadow;m.renderOrder=src.renderOrder
  m.userData.deformableRubber=true
  root.add(m)
  entries.push({
   mesh:m,
   geo,
   basePos:new Float32Array(geo.attributes.position.array),
   baseNorm:geo.attributes.normal?new Float32Array(geo.attributes.normal.array):null,
   centerX,
   isSimple,
   deformed:false
  })
 }
 return {root,entries}
}
function wheel(v,dual){
const key=v+'-'+dual
let tpl=sets[key]
if(!tpl){
 const R=v?.553:.52
 const rimGrp=group(),rubberTpls=[]
 for(let j=0;j<=(dual?1:0);j++){
  const offX=-j*.316
  const rub=group(),b=group(rub,offX)
  const profile=[[.27,-.129],[.301,-.136],[.33,-.144],[.35,-.148],[.39,-.152],[R-.075,-.154],[R-.026,-.146],[R,-.123],[R,.123],[R-.026,.146],[R-.075,.154],[.39,.152],[.36,.15],[.33,.144],[.30,.136],[.27,.13],[.27,-.129]]
  const g=new T.LatheGeometry(profile.map(i=>new T.Vector2(...i)),48);g.rotateZ(-pi/2);mesh(b,g,rubber,0,0,0)
  for(let k of [-.082,0,.082])tor(b,deep,k,0,0,R-.002,.007,'x',48)
  for(let a=0;a<56;a++){let t=tau*a/56;let o=box(b,tread,0,R*Math.cos(t),R*Math.sin(t),.265,.006,.010);o.rotation.x=t}
  if(!j){
   for(let k of [.32,.338,R-.045,R-.061])tor(b,wall,.147,0,0,k,.005)
  }
  rubberTpls.push({tpl:bake(rub),centerX:offX})
  const rb=group(rimGrp,offX)
  if(j){cyl(rb,iron,0,0,0,.272,.26,'x',32);cyl(rb,deep,0,0,0,.252,.266,'x',32);continue}
  if(dual){
   // Rear dual drive wheel: deep inward-concave steel rim barrel + recessed dark planetary axle hub.
   const dish=[[.286,.126],[.281,.132],[.259,.116],[.244,-.045],[.232,-.084],[.155,-.089],[.106,-.082],[.106,-.115],[.286,-.115],[.286,.126]]
   const dg=new T.LatheGeometry(dish.map(([r,x])=>new T.Vector2(r,x)),40);dg.rotateZ(-pi/2)
   mesh(rb,dg,rim,0,0,0)
   tor(rb,chrome,.127,0,0,.282,.011,'x',40)
   tor(rb,steel,.102,0,0,.256,.012,'x',40)
   tor(rb,deep,-.052,0,0,.240,.011,'x',40)
   for(let i=0;i<10;i++){
    let a=i*tau/10,c=Math.cos(a),s=Math.sin(a)
    cyl(rb,deep,-.076,c*.194,s*.194,.029,.014,'x',10)
    // Lug nut washer collar + stepped stud + hex nut
    cyl(rb,rim,-.078,s*.128,c*.128,.023,.008,'x',12)
    cyl(rb,steel,-.074,s*.128,c*.128,.017,.026,'x',6)
    cyl(rb,iron,-.059,s*.128,c*.128,.012,.016,'x',6)
    cyl(rb,chrome,-.050,s*.128,c*.128,.007,.01,'x',8)
   }
   // Recessed dark reduction hub deep inside the barrel (stays well behind the +0.126 rim lip).
   cyl(rb,iron,-.026,0,0,.103,.116,'x',32)
   tor(rb,steel,.022,0,0,.098,.006,'x',28)
   cyl(rb,black,.032,0,0,.083,.024,'x',24)
   cyl(rb,hub,.045,0,0,.066,.012,'x',24)
   cyl(rb,chrome,.051,0,0,.028,.008,'x',16)
   for(let i=0;i<8;i++){
    let a=i*tau/8
    cyl(rb,steel,.042,Math.cos(a)*.069,Math.sin(a)*.069,.008,.016,'x',6)
   }
   // Brass valve stem + wheel balance weight
   cyl(rb,steel,.12,.265,0,.007,.048,'y',8)
   cyl(rb,black,.12,.286,0,.009,.014,'y',8)
   box(rb,iron,.128,-.274,.0,.018,.016,.056,.003)
  }else{
   // Front steer wheel: outward-domed silver rim dish + prominent black hub cap + 10 bright chrome lug nuts.
   const dish=[[.286,.122],[.281,.132],[.263,.126],[.232,.148],[.175,.157],[.106,.149],[.106,-.04],[.286,-.04],[.286,.122]]
   const dg=new T.LatheGeometry(dish.map(([r,x])=>new T.Vector2(r,x)),40);dg.rotateZ(-pi/2)
   mesh(rb,dg,rim,0,0,0)
   tor(rb,chrome,.127,0,0,.28,.012,'x',40)
   tor(rb,steel,.146,0,0,.242,.009,'x',40)
   for(let i=0;i<10;i++){
    let a=i*tau/10,c=Math.cos(a),s=Math.sin(a)
    cyl(rb,deep,.147,c*.206,s*.206,.024,.012,'x',10)
    // Lug nut washer collar + chrome nut cover + recessed stud
    cyl(rb,rim,.150,s*.132,c*.132,.026,.008,'x',12)
    cyl(rb,iron,.158,s*.132,c*.132,.02,.024,'x',8)
    cyl(rb,chrome,.174,s*.132,c*.132,.015,.026,'x',6)
    cyl(rb,black,.186,s*.132,c*.132,.006,.008,'x',6)
   }
   cyl(rb,black,.166,0,0,.097,.052,'x',28)
   tor(rb,steel,.190,0,0,.091,.006,'x',28)
   cyl(rb,iron,.195,0,0,.083,.014,'x',24)
   cyl(rb,black,.205,0,0,.056,.014,'x',20)
   cyl(rb,chrome,.211,0,0,.026,.008,'x',16)
   for(let i=0;i<6;i++){
    let a=i*tau/6
    cyl(rb,chrome,.202,Math.cos(a)*.069,Math.sin(a)*.069,.007,.014,'x',6)
   }
   // Valve stem + rim balance weight
   cyl(rb,steel,.129,.265,0,.007,.048,'y',8)
   cyl(rb,black,.129,.286,0,.009,.014,'y',8)
   box(rb,iron,.131,-.274,0,.018,.016,.056,.003)
  }
 }
 tpl=sets[key]={rim:bake(rimGrp),rubber:rubberTpls}
}
const root=group()
const rimObj=tpl.rim.clone()
rimObj.userData.rigidRim=true
rimObj.traverse(o=>{if(o.isMesh)o.userData.rigidRim=true})
root.add(rimObj)
const slots=tpl.rubber.map(rt=>{
 const cl=cloneDeformableSlot(rt.tpl,rt.centerX,false)
 root.add(cl.root)
 return {centerX:rt.centerX,entries:cl.entries}
})
return {root,rimObj,slots}
}
// Motion LOD for software graphics, with distinct convex steer vs deep-dish dual wheel faces.
function simple(v,dual){
const key='motion'+v+dual
let tpl=sets[key]
if(!tpl){
 const R=v?.553:.52
 const face=canvas(160,160,(c,w,h)=>{
  c.translate(80,80)
  function circle(x,y,r,m){c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=m;c.fill()}
  circle(0,0,80,'#24272b');circle(0,0,74,'#15191c');circle(0,0,72,'#212328')
  if(dual){
   const g=c.createRadialGradient(0,0,10,0,0,47)
   g.addColorStop(0,'#1e2329');g.addColorStop(.52,'#343c44');g.addColorStop(.78,'#6a747e');g.addColorStop(1,'#cfd5dc')
   circle(0,0,47,g);circle(0,0,44,'#4e565e');circle(0,0,40,g)
   for(let i=0;i<10;i++){c.rotate(tau/10);circle(29,0,4.5,'#0e1216');circle(19,0,2.3,'#5c656f')}
   circle(0,0,16,'#22272e');circle(0,0,12,'#353c45');circle(0,0,6,'#181c22')
  }else{
   const g=c.createRadialGradient(0,0,8,0,0,47)
   g.addColorStop(0,'#dce2e8');g.addColorStop(.68,'#bac2ca');g.addColorStop(1,'#879099')
   circle(0,0,47,'#dfe5ec');circle(0,0,44,g)
   for(let i=0;i<10;i++){c.rotate(tau/10);circle(32,0,4,'#13171c');circle(21,0,3.2,'#2b323a');circle(21,0,2.1,'#e8edf2')}
   circle(0,0,16,'#181c22');circle(0,0,12,'#2e353d');circle(0,0,6,'#11151a')
  }
 })
 // Rigid rim disc stays fixed while outer rubber sidewall ring & tyre cylinders deform.
 const rimGrp=group()
 const rimDiscGeo=new T.CircleGeometry(.286,24)
 const dPos=rimDiscGeo.attributes.position,dUv=rimDiscGeo.attributes.uv
 for(let k=0;k<dPos.count;k++)dUv.setXY(k,.5+dPos.getX(k)/(2*R),.5+dPos.getY(k)/(2*R))
 rimDiscGeo.rotateY(pi/2)
 mesh(rimGrp,rimDiscGeo,face,.148,0,0)
 const rubberTpls=[]
 for(let j=0;j<=(dual?1:0);j++){
  const offX=-j*.316,rub=group()
  cyl(rub,tread,offX,0,0,R,.289,'x',24)
  if(!j){
   const ringGeo=new T.RingGeometry(RIM_BEAD_RADIUS,R,24,6)
   const rPos=ringGeo.attributes.position,rUv=ringGeo.attributes.uv
   for(let k=0;k<rPos.count;k++)rUv.setXY(k,.5+rPos.getX(k)/(2*R),.5+rPos.getY(k)/(2*R))
   ringGeo.rotateY(pi/2)
   mesh(rub,ringGeo,face,.148,0,0)
  }
  rubberTpls.push({tpl:bake(rub),centerX:offX})
 }
 tpl=sets[key]={rim:bake(rimGrp),rubber:rubberTpls}
}
const root=group()
const rimObj=tpl.rim.clone()
rimObj.userData.rigidRim=true
rimObj.traverse(o=>{if(o.isMesh)o.userData.rigidRim=true})
root.add(rimObj)
const slots=tpl.rubber.map(rt=>{
 const cl=cloneDeformableSlot(rt.tpl,rt.centerX,true)
 root.add(cl.root)
 return {centerX:rt.centerX,entries:cl.entries}
})
return {root,rimObj,slots}
}
function shadow(w,h,dark){
let m=canvas(128,128,(c,W,H)=>{let l=c.createRadialGradient(64,64,1,64,64,64);l.addColorStop(0,'rgba(15,20,32,'+dark+')');l.addColorStop(.52,'rgba(22,29,38,'+dark*.66+')');l.addColorStop(1,'rgba(24,26,31,0)');c.fillStyle=l;c.fillRect(0,0,W,H)})
return m}
let tireSh=shadow(1,1,.84),shadowBody=shadow(1,1,.64),softer=shadow(1,1,.26)
function shade(g,m,x,z,w,h){let o=decal(g,m,x,.009,z,w,h);o.rotation.x=-pi/2;o.renderOrder=-1;o.userData.floor=true;return o}
// Side equipment between the two steering axles: right side houses the authentic
// white/silver-white perforated BS6 EATS/DPF exhaust heat shield with Eicher logo;
// left side carries the Exide twin-battery tray and side guard rails.
function sideEquipment(p,s){
 const rack=group(p,0,0,2.565)
 if(s>0){
  // Inner structural mounting frame & cylindrical stainless-steel EATS/DPF aftertreatment canister
  const shieldWhite=mat(0xe6eaee,.34,.18),shieldInner=mat(0x282d33,.72,.35),canisterMat=mat(0x9ca4ad,.36,.68)
  for(const j of both){
   const z=j*.235
   box(rack,iron,.84,1.12,z,.58,.048,.042,.008)
   line(rack,iron,[.56,.80,z],[1.13,.54,z],.038,.032)
  }
  cyl(rack,canisterMat,.86,.83,0,.215,.49,'z',24)
  for(const j of both)tor(rack,steel,.86,.83,j*.16,.219,.010,'z',24)
  // Braided exhaust flex pipe curving into the front of the EATS canister behind the wheel mudflap
  path(rack,steel,[[.62,1.02,-.35],[.76,.96,-.30],[.86,.88,-.24]],.042)
  // Dark recessed inner backing behind perforation face for realistic vent shadow depth
  box(rack,shieldInner,1.178,.825,0,.026,.54,.51,.010)
  // Solid 3D bent matte-white / pearl-silver sheet-metal wrap-around EATS heat shield (top cover + rounded shoulder + chamfered outer plate)
  const shieldGrp=group(rack)
  shieldGrp.name='Eicher EATS shield'
  box(shieldGrp,shieldWhite,.885,1.142,0,.605,.020,.568,.006)
  cyl(shieldGrp,shieldWhite,1.186,1.126,0,.022,.568,'z',16)
  // Chamfered outer vertical shield plate (angled lower-front & lower-rear corners matching Eicher Pro 6048 XP)
  const outerPts=[[-.284,1.128],[.284,1.128],[.284,.585],[.226,.512],[-.226,.512],[-.284,.585]]
  side(shieldGrp,shieldWhite,outerPts,1.204,.018,.004)
  // Perimeter mounting fasteners on top flange & lower corners
  for(const dz of [-.22,0,.22])cyl(shieldGrp,steel,1.18,1.154,dz,.008,.008,'y',8)
  for(const [dy,dz] of [[1.09,-.24],[1.09,.24],[.56,-.21],[.56,.21]])cyl(shieldGrp,steel,1.221,dy,dz,.009,.010,'x',8)
  // High-resolution procedural perforated vent slot pattern, embossed central Eicher horse logo & front-top Hot Surface warning sticker
  const faceMat=canvas(512,512,(c,W,H)=>{
   // Subtle brushed metallic white sheet shading
   const bg=c.createLinearGradient(0,0,0,H)
   bg.addColorStop(0,'#eef1f4');bg.addColorStop(.5,'#e3e7ec');bg.addColorStop(1,'#d4dae1')
   c.fillStyle=bg;c.fillRect(0,0,W,H)
   // Perimeter stamped flange border seam
   c.strokeStyle='rgba(120,130,142,0.45)';c.lineWidth=4;c.strokeRect(10,10,W-20,H-20)
   // Helper for realistic recessed oblong ventilation perforation slots
   const drawSlot=(x,y,w,h)=>{
    c.fillStyle='#2a3037';c.fillRect(x,y,w,h)
    c.fillStyle='rgba(255,255,255,0.55)';c.fillRect(x,y+h,w,1.5)
   }
   // Upper ventilation perforation bank (6 rows, leaving upper-right front corner open for Hot Surface warning sticker)
   for(let r=0;r<6;r++){
    const y=38+r*22
    const maxCols=r<4?11:15
    for(let col=0;col<maxCols;col++)drawSlot(34+col*29,y,14,6)
   }
   // Mid flanking perforation banks left & right of central Eicher emblem
   for(let r=0;r<6;r++){
    const y=178+r*24
    for(let col=0;col<4;col++){
     drawSlot(34+col*29,y,14,6)
     drawSlot(372+col*29,y,14,6)
    }
   }
   // Lower ventilation perforation bank (5 full rows across bottom)
   for(let r=0;r<5;r++){
    const y=336+r*26
    const inset=r===4?2:0
    for(let col=inset;col<15-inset;col++)drawSlot(34+col*29,y,14,6)
   }
   // Upper-front corner (canvas top-right = front of right side) Hot Surface caution sticker
   c.fillStyle='#2b3036';c.fillRect(382,30,94,86)
   c.fillStyle='#f3f5f7';c.fillRect(387,35,84,76)
   // Caution triangle icon
   c.strokeStyle='#1d2228';c.lineWidth=4
   c.beginPath();c.moveTo(429,43);c.lineTo(454,84);c.lineTo(404,84);c.closePath();c.stroke()
   c.fillStyle='#1d2228';c.fillRect(426,56,6,15);c.fillRect(426,74,6,5)
   // Warning text stripe below triangle
   c.fillStyle='#1d2228';c.fillRect(396,92,66,5);c.fillRect(404,101,50,4)
   // Embossed central VAJRA oval crest + winged-V mark & lettering
   c.save();c.translate(256,246)
   const em=c.createLinearGradient(0,-54,0,54)
   em.addColorStop(0,'#f7f9fb');em.addColorStop(.5,'#cfd6de');em.addColorStop(1,'#8d98a4')
   c.fillStyle=em;c.strokeStyle='#4d5762';c.lineWidth=4
   c.beginPath();c.ellipse(0,-10,74,44,0,0,tau);c.fill();c.stroke()
   // Stylized VAJRA winged-V thunderbolt crest inside oval
   c.fillStyle='#242b33'
   c.beginPath()
   c.moveTo(-48,-28);c.lineTo(-18,-28);c.lineTo(0,6);c.lineTo(18,-28);c.lineTo(48,-28)
   c.lineTo(36,-16);c.lineTo(22,-16);c.lineTo(0,22);c.lineTo(-22,-16);c.lineTo(-36,-16);c.closePath();c.fill()
   c.fillStyle='#c44419'
   c.beginPath();c.moveTo(0,-38);c.lineTo(11,-18);c.lineTo(0,-4);c.lineTo(-11,-18);c.closePath();c.fill()
   // Crisp embossed VAJRA wordmark below oval
   c.font='bold 34px Arial';c.textAlign='center';c.textBaseline='middle'
   c.fillStyle='#ffffff';c.fillText('V A J R A',1,58)
   c.fillStyle='#36404a';c.fillText('V A J R A',0,56)
   c.restore()
  })
  // Mount perforated & Eicher-logo face plate cleanly OUTSIDE the beveled sheet outer face (1.204 + 0.013 = 1.217)
  const faceStd=new T.MeshStandardMaterial({map:faceMat.map,roughness:.34,metalness:.18})
  const sideDecal=decal(shieldGrp,faceStd,1.2195,.825,0,.528,.556,pi/2)
  sideDecal.name='Eicher EATS face'
  // Matching top-surface ventilation perforation slots (outside top plate surface 1.152)
  const topMat=canvas(256,256,(c,W,H)=>{
   c.fillStyle='#e6eaee';c.fillRect(0,0,W,H)
   c.fillStyle='#2a3037'
   for(let r=0;r<6;r++)for(let col=0;col<7;col++)c.fillRect(28+col*30,30+r*34,14,7)
  })
  const topStd=new T.MeshStandardMaterial({map:topMat.map,roughness:.34,metalness:.18})
  const topDecal=decal(shieldGrp,topStd,.89,1.154,0,.54,.52)
  topDecal.rotation.x=-pi/2
  return
 }
 for(const j of both){
  const z=j*.266
  box(rack,iron,s*.87,1.151,z,.64,.058,.043,.009)
  box(rack,black,s*1.184,.819,z,.063,.713,.047,.009)
  box(rack,iron,s*1.184,1.14,z,.067,.081,.052,.01)
  cyl(rack,steel,s*1.221,1.14,z,.013,.018,'x',6)
  line(rack,iron,[s*.56,.82,z],[s*1.16,.5,z],.048,.04)
 }
 for(const y of [.514,.778]){
  box(rack,iron,s*1.217,y,0,.045,.081,.565,.009)
  box(rack,steel,s*1.24,y,0,.008,.051,.541,.003)
  for(const d of both){
   box(rack,rim,s*1.241,y+d*.033,0,.011,.008,.55,.003)
   cyl(rack,black,s*1.248,y,d*.249,.016,.009,'x',12)
   cyl(rack,rim,s*1.255,y,d*.249,.011,.011,'x',6)
  }
 }
 const ivory=mat(0xd5d6cf,.53),terminal=mat(0xb51d1f,.47)
 box(rack,black,-.873,.766,0,.58,.044,.497,.009)
 box(rack,black,-.873,1.142,0,.583,.048,.508,.014)
 label(rack,'VAJRA',-1.167,1.142,0,.204,.038,-pi/2,'#14171d','#d5d6cf')
 // Recessed wiring cover under the battery tray.
 box(rack,black,-.945,.638,0,.296,.22,.436,.024)
 cyl(rack,iron,-1.103,.646,0,.09,.045,'x',24)
 cyl(rack,rubber,-1.133,.646,0,.071,.026,'x',24)
 for(const j of both)cyl(rack,rim,-1.098,.644,j*.182,.013,.021,'x',6)
 // Reuse the printed end label on both batteries.
 const badge=canvas(384,152,c=>{
  c.fillStyle='#b80d1e';c.fillRect(0,0,384,102)
  c.fillStyle='#fff';c.font='italic bold 95px Arial';c.textAlign='center'
  c.fillText('VOLTEX',192,87,355)
  c.fillStyle='#182332';c.fillRect(0,102,384,50)
  c.fillStyle='#fff';c.font='bold 32px Arial';c.fillText('12 V    HEAVY DUTY',192,139,355)
 })
 for(const j of both){
  const z=j*.121
  box(rack,ivory,-.88,.903,z,.503,.236,.228,.012).name='Exide case'
  for(let k=-4;k<=4;k++)box(rack,ivory,-1.134,.919,z+k*.022,.009,.165,.006,.002)
  box(rack,black,-.88,1.027,z,.519,.031,.238,.008)
  box(rack,terminal,-.88,1.046,z,.505,.009,.226,.004)
  decal(rack,badge,-1.141,.929,z,.191,.084,-pi/2)
  for(let k=0;k<6;k++)cyl(rack,black,-.689-k*.068,1.057,z,.016,.014,'y',12)
  for(const end of both){
   const u=z+end*.078
   cyl(rack,steel,-1.077,1.069,u,.017,.04)
   cyl(rack,end<0?terminal:black,-1.077,1.08,u,.024,.021,'y',12)
   cyl(rack,rim,-1.077,1.094,u,.01,.01,'y',6)
  }
  box(rack,iron,-.885,.727,z,.51,.038,.032)
  line(rack,iron,[-.622,.709,z],[-.622,1.141,z],.038,.03)
 }
 path(rack,black,[[-1.077,1.08,-.043],[-1.123,1.093,-.032],[-1.123,1.093,.032],[-1.077,1.08,.043]],.012)
 for(const j of both)path(rack,j<0?terminal:black,[[-1.077,1.08,j*.199],[-1.148,1.08,j*.199],[-1.154,.94,j*.227],[-1.15,.744,j*.223],[-1.114,.668,j*.141],[-1.08,.653,j*.14]],.01)
}

// The narrow gap behind the cab leaves the translucent end of the
// expansion bottle, its fill neck and the overflow hose visible.
function coolantBottle(p,v=false){
 const [rx,ry,rz]=getLeakOrigins(v).reservoir
 const bottle=group(p,rx,ry,rz)
 const shell=mat(0xf8f4df,.38,0,{transparent:true,opacity:.52,depthWrite:false})
 shell.userData.glass=true
 // Pale inboard liner blocks the red cargo wall from falsely tinting an empty tank.
 // Outer and end walls remain translucent.
 box(bottle,mat(0xe2e0d3,.6,0),.160,0,0,.008,.313,.108,.003)
 const nylon=mat(0xd9d5c6,.5)
 box(bottle,iron,.196,-.094,0,.046,.563,.103,.012)
 box(bottle,iron,.325,-.348,0,.272,.054,.096,.009)
 box(bottle,black,.045,-.183,0,.349,.023,.114,.009)
 box(bottle,shell,0,0,0,.339,.351,.133,.041).name='Coolant reservoir'
 box(bottle,nylon,0,.058,0,.345,.011,.14,.005)
 for(const y of [-.091,.018]){
  box(bottle,nylon,-.17,y,-.018,.005,.005,.051)
  label(bottle,y<0?'MIN':'MAX',-.174,y+.013,-.009,.037,.022,-pi/2,'#454043')
 }
 cyl(bottle,nylon,-.105,.187,.016,.036,.052)
 cyl(bottle,iron,-.105,.216,.016,.043,.012)
 cyl(bottle,steel,-.105,.233,.016,.046,.025,'y',24)
 for(let k=0;k<16;k++)cyl(bottle,iron,-.105+.046*Math.sin(tau*k/16),.233,.016+.046*Math.cos(tau*k/16),.003,.019,'y',6)
 // Main coolant feed exits at the lower edge. Keep the upper overflow line separate.
 const [outX,outY,outZ]=COOLANT_OUTLET_OFFSET
 cyl(bottle,black,outX+.020,outY,outZ,.019,.038,'x')
 cyl(bottle,steel,outX+.003,outY,outZ,.016,.009,'x')
 path(bottle,rubber,[[outX,outY,outZ],[outX-.018,outY-.038,outZ],[-.210,-.235,-.034],[-.151,-.300,0],[.09,-.465,0],[.44,-.651,0],[.548,-.813,0]],.011)
 path(bottle,black,[[-.119,.205,.044],[-.175,.193,.064],[-.187,.136,.062],[-.192,.02,.053],[-.2,-.117,.013],[-.172,-.235,-.004],[.126,-.448,0],[.474,-.658,0],[.578,-.813,0]],.006)
}

// Physical 50 L BS6 DEF / AdBlue tank mounted on the left frame rail directly
// behind the 350 L diesel tank (z = 6.055), with ISO-blue filler cap, sight gauge,
// steel retaining straps and insulated dosing supply line routed to the right EATS box.
function defTank(p,z){
 const defGrp=group(p,0,0,z)
 defGrp.name='Vajra DEF tank'
 const hdpe=mat(0x1e2329,.68,.06),defBlue=mat(0x0b66d6,.34,.12),defFluid=mat(0x6ec3f0,.22,.08,{transparent:true,opacity:.78})
 const sightGlass=mat(0xdce8f2,.26,.04,{transparent:true,opacity:.58,depthWrite:false})
 sightGlass.userData.glass=true
 const brass=mat(0xd29541,.37,.54),hoseBlue=mat(0x1b4c8c,.58,.08)
 // Main molded 50 L HDPE tank body (0.44m x 0.48m x 0.29m, 40mm clear behind diesel tank & 41mm ahead of rear guard post)
 box(defGrp,hdpe,-.89,.77,0,.44,.48,.29,.042)
 // Recessed upper shoulder & top sender unit flange
 box(defGrp,black,-.85,1.015,0,.22,.024,.18,.008)
 cyl(defGrp,steel,-.85,1.032,0,.056,.016,'y',16)
 for(const dz of [-.022,.022])cyl(defGrp,brass,-.85,1.046,dz,.010,.020,'y',6)
 // Twin steel chassis mounting brackets & stainless retaining straps
 for(const s of both){
  const sz=s*.095
  box(defGrp,iron,-.61,.77,sz,.14,.42,.042,.008)
  box(defGrp,steel,-.89,.77,sz,.456,.496,.032,.012)
  cyl(defGrp,chrome,-.61,.92,sz,.010,.032,'z',6)
  cyl(defGrp,chrome,-.61,.62,sz,.010,.032,'z',6)
 }
 // Recessed translucent level sight-gauge strip on outboard face showing blue DEF fluid
 box(defGrp,black,-1.106,.79,.075,.014,.24,.044,.004)
 box(defGrp,defFluid,-1.111,.76,.075,.008,.16,.028,.003)
 box(defGrp,sightGlass,-1.115,.79,.075,.005,.22,.034,.002)
 // Iconic bright ISO-blue angled DEF filler neck & fluted locking cap rising above upper side guard rail
 const neck=group(defGrp,-1.055,.975,-.055)
 neck.rotation.z=.46
 cyl(neck,hdpe,0,0,0,.034,.085,'y',18)
 cyl(neck,defBlue,0,.052,0,.044,.036,'y',20)
 for(let k=0;k<12;k++){
  const a=k*tau/12
  box(neck,defBlue,Math.cos(a)*.044,.052,Math.sin(a)*.044,.005,.030,.005)
 }
 // Crisp ISO-blue "AdBlue / DEF 50 L" plate on outboard face (cleanly visible between the two silver guard rails)
 const defSign=canvas(256,128,(c,W,H)=>{
  c.fillStyle='#0a5ec7';c.fillRect(0,0,W,H)
  c.strokeStyle='#eef6ff';c.lineWidth=6;c.strokeRect(6,6,W-12,H-12)
  c.fillStyle='#ffffff';c.textAlign='center';c.textBaseline='middle'
  c.font='bold 42px Arial';c.fillText('AdBlue',W/2,44)
  c.fillStyle='#cbe4ff';c.font='bold 24px Arial';c.fillText('DEF · 50 L',W/2,92)
 })
 const defSignMat=new T.MeshStandardMaterial({map:defSign.map,roughness:.42,metalness:.08})
 decal(defGrp,defSignMat,-1.114,.645,-.022,.165,.092,-pi/2)
 // Insulated DEF dosing supply line routing cleanly from top sender across chassis forward to right-side EATS/DPF unit (z=2.66)
 path(p,hoseBlue,[
  [-.85,1.052,z],
  [-.52,1.052,z],
  [.44,1.02,z-.12],
  [.44,1.00,4.45],
  [.44,.98,2.85],
  [.72,.94,2.66]
 ],.010)
}

// Suspension reservoir on the right frame rail, with retaining straps,
// rounded end caps, drain, supply line and a cross-feed to the far bag.
function airTank(p,z){
 const tank=group(p,.93,.796,z),alloy=mat(0x778595,.36,.55)
 const hose=mat(0x227aa2,.54),brass=mat(0xd29541,.37,.54)
 cyl(tank,alloy,0,0,0,.169,.58,'z',32)
 for(const s of both){
  mesh(tank,new T.SphereGeometry(1,24,12),alloy,0,0,s*.29).scale.set(.169,.169,.088)
  tor(tank,steel,0,0,s*.284,.169,.005,'z')
  cyl(tank,black,0,0,s*.193,.177,.055,'z',32)
  cyl(tank,rim,0,0,s*.193,.18,.031,'z',32)
  box(tank,iron,-.224,0,s*.193,.18,.11,.064)
  cyl(tank,brass,0,0,s*.38,.026,.046,'z',6)
 }
 cyl(tank,brass,0,-.182,0,.019,.039,'y',6)
 tor(tank,steel,0,-.22,0,.024,.004)
 label(tank,'AIR',.17,-.042,0,.19,.068,pi/2,'#edf4f9','#293a48')
 const axleZ=z+1.49
 path(p,hose,[[.93,.796,z+.4],[.93,.796,z+.46],[.84,.731,z+.55],[.32,.731,z+.55],[.31,.952,z+.67],[-.31,.952,z+.67]],.012)
 for(const s of both){
  const x=s*.31
  path(p,hose,[[x,.952,z+.67],[x,.952,axleZ-.05],[x,.918,axleZ]],.011)
  cyl(p,brass,x,.903,axleZ,.018,.043,'y',6)
 }
}
// The top plate travels with the chassis, the bottom plate with the
// axle beam. Work in the top mount's coordinates to account for roll.
function airSpring(p,s,z,beam){
 const x=s*.31,top=.81,seat=group(p.parent,x,top,z)
 box(p,iron,s*.388,top+.041,z,.22,.036,.205,.008)
 cyl(p,steel,x,top+.012,z,.105,.024,'y',24)
 for(const j of both)cyl(p,rim,s*.285,top+.066,z+j*.073,.011,.015,'y',6)
 box(beam,iron,x,.071,0,.163,.048,.152,.009)
 cyl(beam,steel,x,.105,0,.105,.02,'y',24)
 const profile=[[.103,-1],[.127,-.96],[.143,-.84],[.147,-.74],[.143,-.63],[.13,-.56],[.113,-.51],[.113,-.49],[.13,-.44],[.143,-.37],[.147,-.26],[.143,-.16],[.127,-.04],[.103,0]]
 const bag=group(seat)
 bag.name='Pusher bellows '+(s<0?'left':'right')
 mesh(bag,new T.LatheGeometry(profile.map(a=>new T.Vector2(...a)),32),wall,0,0,0)
 cyl(bag,steel,0,-.5,0,.12,.055,'y',24)
 bake(bag)
 // Trailing link between the rail pivot and the axle collar.
 const pivot=group(p.parent,s*.49,.702,z-.64)
 box(p,iron,s*.49,.75,z-.64,.108,.176,.137,.012)
 cyl(p,steel,s*.49,.702,z-.64,.038,.139,'x',16)
 cyl(beam,iron,s*.49,0,0,.095,.115,'x',24)
 const arm=box(pivot,iron,0,0,0,.074,1,.079)
 const end=V(),down=V(0,-1,0),up=V(0,1,0)
 return {update(t){
  seat.worldToLocal(beam.localToWorld(end.set(x,.115,0)))
  const length=end.length(),compression=(top-t.R-.115-length)/t.liftMax
  const pressureFrac=Math.max(0,Math.min(1,((t.liftAir??8.5)-.3)/4.7))
  const inflation=pressureFrac*(1-Math.max(0,Math.min(1,t.lift||0)))
  const width=.40+.28*inflation+.055*inflation*Math.max(-1,Math.min(1,compression))
  bag.scale.set(width,length,width)
  bag.userData.inflation=inflation
  bag.quaternion.setFromUnitVectors(down,end.normalize())
  pivot.worldToLocal(beam.localToWorld(end.set(s*.49,0,0)))
  arm.position.copy(end).multiplyScalar(.5)
  arm.scale.y=end.length()
  arm.quaternion.setFromUnitVectors(up,end.normalize())
 }}
}
export function chassis(t,p){
const {v,L,axes,R,origin:root,paint}=t
const body=p.parent||p
t.wheels=[]
const liftParts=!v?{rig:group(root),shadows:[],bellows:[]}:null
// Per-truck dirtable rubber clones so Eicher and Volvo tyres pick up dust/mud independently.
const dirtRubber=new Map()
for(const src of [rubber,wall,tread])dirtRubber.set(src,src.clone())
const tagDirt=obj=>{
 obj.traverse(o=>{if(o.isMesh&&dirtRubber.has(o.material)){o.material=dirtRubber.get(o.material);o.userData.dirtable=true}})
}
shade(root,softer,-.47,L*.54,5.3,L*1.46)
for(let i=1.25;i<L;i+=2.4)shade(root,shadowBody,0,i,3.55,5.25)
for(let [i,z] of axes.entries()){
let dual=i>=2,isLift=!v&&i===2
const mount=isLift?liftParts.rig:root
let beam=group(mount,0,R,z);cyl(beam,black,0,0,0,.078,2.13,'x')
if(dual){cyl(beam,iron,0,0,0,.19,.38,'x');cyl(beam,black,0,0,0,.151,.49,'z')}
for(let s of both){
let pivot=group(mount,s*1.062,R,z),spin=group(pivot)
const builtWh=wheel(v,dual),wh=builtWh.root;wh.rotation.y=s<0?pi:0;tagDirt(wh);spin.add(wh)
const builtLow=simple(v,dual),low=builtLow.root;low.rotation.y=wh.rotation.y;low.visible=false;tagDirt(low);spin.add(low)
const tyreSlots=builtWh.slots.map((sl,slot)=>({
 slot,
 tyreIdx:tyreIndexForSlot(dual,s,slot),
 centerX:sl.centerX,
 freeSideSign:dual?(slot===0?1:-1):0,
 meshes:sl.entries,
 lowMeshes:builtLow.slots[slot]?.entries||[],
 key:'',
 deformed:false
}))
let guard=group(mount,s*.963,0,z)
t.wheels.push({pivot,spin,i,z,s,low,wh,rimGroup:builtWh.rimObj,lowRimGroup:builtLow.rimObj,tyreSlots,tyreDrop:0,tyreState:null,guard,beam:s<0?beam:null})
const sh=shade(root,tireSh,s*(dual?.907:1.06),z,dual?1.18:.66,1.22)
if(isLift)liftParts.shadows.push(sh)
if(isLift){
 liftParts.bellows.push(airSpring(p,s,z,beam))
}else if(v){
 for(let j=0;j<4;j++)box(beam,iron,s*.598,.665-R+j*.028,0,.135,.022,.88-j*.135)
 line(p,steel,[s*.65,.58,z],[s*.65,1,z+.26],.043)
}
if(i>0){
if(!t.fmx){
let m=dual?rubber:iron
box(guard,m,0,1.181,0,.606,.08,.94,.026)
for(let a of both)line(guard,m,[0,1.181,a*.43],[0,.85,a*.658],.59,.075)
}
if((!t.fmx||i===axes.length-1)&&!(i===axes.length-1&&!v))box(guard,rubber,s*.023,.542,.665,.55,.58,.041)
if(i===axes.length-1&&v)label(guard,'V O L V O',s*.023,.37,.691,.411,.10)
bake(guard)
}
}bake(beam)}
coolantBottle(p,v)
buildCoolantLiquid(t,body)
if(liftParts){
 airTank(p,axes[2]-1.49)
 defTank(p,axes[2]-.965)
 buildEicherEngine(t,body)
 buildDriveshaft(t,body)
 buildSuspensionLinks(t,body,root)
 buildFlexibleMudflaps(t,body)
 buildChassisWiring(t,p)
 for(const sh of liftParts.shadows)sh.material=sh.material.clone()
 // The body and wheel origin share rest coordinates. In the raised
 // position the entire rig inherits frame pitch, roll and heave.
 t.updateLiftAxle=()=>{
  const l=t.lift,sc=1-l*.22
  const parent=l>.02?body:root
  if(liftParts.rig.parent!==parent)parent.add(liftParts.rig)
  for(const sh of liftParts.shadows){sh.scale.set(1.18*sc,1.22*sc,1);sh.material.opacity=Math.max(.28,1-l*.62)}
  for(const spring of liftParts.bellows)spring.update(t)
 }
 t.updateLiftAxle()
}
for(let s of both){
if(!t.fmx){
box(p,iron,s*.49,.923,L/2,.13,.294,L-.46)
box(p,deep,s*.56,.932,L/2,.06,.162,L-.5)
box(p,steel,s*.58,1.112,L/2,.07,.051,L-.62)
}
let mid=(axes[1]+axes[2])*.5,w=axes[2]-axes[1]-1.38
const railMid=mid,railLength=w+.18
if(!v){
 const space=s>0?1.22:.46
 mid-=space/2;w-=space
}
box(p,s===1?iron:steel,s*.881,.78,mid,.578,.633,w,.095)
for(let k of [-.32,.32])box(p,black,s*.891,.786,mid+w*k,.591,.65,.077,.02)
cyl(p,black,s*1.147,.934,mid-w*.23,.067,.079,'x')
for(let z of [mid-.32*w,mid+.32*w]){
box(p,steel,s*1.187,.705,z,.059,.79,.088)
for(let y of [.45,.83])cyl(p,black,s*1.234,y,z,.016,.04,'x',6)}
box(p,rim,s*1.214,.839,railMid,.051,.083,railLength,.012)
box(p,rim,s*1.214,.451,railMid,.051,.083,railLength,.012)
if(!v){
 const end=axes[2]-.74
 box(p,black,s*1.176,.803,end,.067,.802,.078,.012)
 box(p,iron,s*.866,1.14,end,.633,.087,.066,.008)
 for(const y of [.451,.839,1.14])cyl(p,steel,s*(y>1?1.211:1.246),y,end,.015,.022,'x',6)
}
if(!v)sideEquipment(p,s)
else if(!t.fmx){
box(p,black,s*.89,.882,2.52,.59,.546,.468,.04)
for(let y of [.79,.875,.96])box(p,iron,s*1.19,y,2.52,.012,.022,.39)
}
box(p,iron,s*.553,.751,L-.393,.09,.794,.153)
box(p,black,s*.9,.92,L-.15,.499,.206,.194,.02)
for(let j=-1;j<2;j++)box(p,j===0?t.light:j===1?t.flash[s]:t.tail,s*(.89+j*.146),.923,L-.049,.136,.14,.045,.01)
for(let j=-1;j<=1;j++){
let x=s*(.89+j*.146)
for(let k of [-.047,-.025,0,.025,.047])box(p,iron,x+k,.923,L-.024,.0025,.13,.004)
}
box(p,red,s*.876,.405,L-.15,.297,.067,.037)
}
if(!t.fmx)for(let z=1;z<L;z+=1.6)box(p,black,0,.94,z,1.4,.2,.143)
if(v)cyl(p,iron,0,.627,L/2,.08,L-2,'z')
box(p,steel,0,.41,L-.23,2.35,.158,.121,.012)
// Stowed spare on the rear overhang, slung between the frame rails.
cyl(p,tread,0,.702,L-.977,R,.289,'y',32)
for(let y of [.633,.781])tor(p,rubber,0,y,L-.977,R-.003,.009,'y')
cyl(p,steel,0,.549,L-.977,.267,.039,'y')
box(p,iron,0,.526,L-.977,.184,.05,.693)
box(p,iron,0,.942,L-.154,1.36,.25,.19)
label(p,v?'WB 25  F  0411':'WB 23  K  6480',0,.94,L-.045,.546,.147,0,'#171d1e','#ffca18')
if(!v){
 // Miniature waterproof rear reverse camera tucked slightly inside under the center cargo bed sill (above WB 23 K 6048)
 const rCam=group(p,0,1.196,L-.088)
 rCam.name='Eicher reverse camera'
 box(rCam,iron,0,.016,-.016,.090,.016,.064,.004)
 const camPod=group(rCam,0,-.004,0);camPod.rotation.x=.22
 box(camPod,black,0,0,0,.058,.036,.048,.008)
 tor(camPod,steel,0,0,.023,.013,.003,'z',14)
 cyl(camPod,mat(0x0c141c,.08,.32),0,0,.022,.011,.006,'z',14)
 const irLed=mat(0x3a0f14,.25,.1,{emissive:0x661018,emissiveIntensity:.6})
 for(const sx of [-.019,.019])cyl(camPod,irLed,sx,0,.023,.0032,.004,'z',8)
 // Optical POV placed just clear of the lower sill lip (y=1.209, z=L) so the bed never clips the upper camera frame
 t.reverseCam={eye:V(0,1.178,L-.018),target:V(0,0,L+5.8),fov:64}
}
}
export function cargo(t,p,rig=p){
let {L,v}=t
if(!v){
const red=mat(0xb6161c,.4,.23),rib=mat(0xde2326,.32,.28),groove=mat(0x7d1516),inner=mat(0x842127),a=2.745,w=L-a,c=a+w/2
const galv=mat(0xb4bcc5,.32,.72),ropeMat=mat(0xb7996b,.88,.02),tarpHem=mat(0xe8e2d5,.74,.04)
const tarpMat=mat(0xeef5fc,.20,.08,{transparent:true,opacity:.34,side:T.DoubleSide,depthWrite:false})
tarpMat.userData.glass=true
// Bold golden-yellow black-outlined Indian truck rear lettering (uses multi-offset fillText for Node/browser parity)
const boldRearSign=(parent,txt,x,y,z,sw,sh)=>{
 const m=canvas(512,160,(ctx,W,H)=>{
  ctx.font='900 108px Georgia,serif';ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.save();ctx.translate(W/2,H/2+4)
  const mw=ctx.measureText(txt).width||220
  ctx.scale(W*.88/mw,1)
  ctx.fillStyle='#101214'
  for(let k=0;k<16;k++){
   const ang=k*tau/16
   ctx.fillText(txt,Math.cos(ang)*8,Math.sin(ang)*8)
  }
  const grad=ctx.createLinearGradient(0,-52,0,52)
  grad.addColorStop(0,'#ffe34d');grad.addColorStop(.55,'#ffb812');grad.addColorStop(1,'#e68a00')
  ctx.fillStyle=grad;ctx.fillText(txt,0,0)
  ctx.restore()
 })
 return decal(parent,m,x,y,z,sw,sh)
}
// Fixed bed floor, corrugated steel deck ribs & underbody crossmembers (baked with chassis)
box(p,groove,0,1.315,c,2.487,.212,w,.028)
box(p,inner,0,1.423,c,2.43,.042,w-.08)
for(let k=-7;k<=7;k++){
 box(p,k%2===0?red:inner,k*.152,1.452,c,.074,.022,w-.12,.005)
}
// Trimmed half-height structural corner posts & top side capping rails (upper slatted side frame removed)
for(let s of both){
 for(let j=0;j<=10;j++){
  let z=a+.044+j*(w-.088)/10
  if(j===0||j===10)box(p,rib,s*1.248,2.045,z,.074,1.34,.070,.01)
  box(p,iron,s*1.246,1.343,z,.07,.088,.118)
  if(j%2===0)box(p,orange,s*1.287,1.31,z,.03,.047,.114)
 }
 box(p,rib,s*1.22,2.685,c,.079,.054,w,.009)
}
// Trimmed half-height front cargo bulkhead matching side walls & rear doors (clear sightline through cab rear window)
{
 const z=a
 const frontBulk=group(p);frontBulk.name='Eicher front bulkhead'
 box(frontBulk,red,0,2.035,z,2.44,1.31,.084)
 box(frontBulk,rib,0,2.685,z,2.49,.054,.132,.008)
 for(let y=1.42;y<=2.62;y+=.139)box(frontBulk,rib,0,y,z,2.49,.044,.130)
 for(let x of [-1.19,-.58,0,.58,1.19])box(frontBulk,rib,x,2.035,z,.073,1.34,.168)
}
// 3D Tubular Galvanized Steel Canopy Bows, Longitudinal Purlins, Draped Clear PVC Tarp & Zig-Zag Lashing Ropes
{
 const z0=a+.05,z1=L-.07,bowCount=10,bowSpan=(z1-z0)/(bowCount-1)
 // Smooth 19-point arch cross-section (vertical legs y=2.69..3.06, rounded R=0.28 shoulders, crowned roof y=3.42)
 const archPts=(inset=0)=>{
  const pts=[],W=1.21+inset,yBase=2.685,ySh=3.06,R=.28+inset,yTop=3.34+inset,crown=.08
  pts.push([-W,yBase],[-W,ySh])
  for(let i=1;i<=5;i++){
   const ang=pi-i*(pi/2)/5
   pts.push([-W+R+Math.cos(ang)*R,ySh+Math.sin(ang)*R])
  }
  for(let i=1;i<=5;i++){
   const f=i/6,x=(-W+R)*(1-2*f)
   const y=yTop+crown*(1-(2*f-1)*(2*f-1))
   pts.push([x,y])
  }
  for(let i=0;i<=5;i++){
   const ang=pi/2-i*(pi/2)/5
   pts.push([W-R+Math.cos(ang)*R,ySh+Math.sin(ang)*R])
  }
  pts.push([W,yBase])
  return pts
 }
 const bowProfile=archPts(0)
 for(let k=0;k<bowCount;k++){
  const z=z0+k*bowSpan
  path(p,galv,bowProfile.map(([x,y])=>[x,y,z]),.016)
  // Mounting socket collars on top side rails
  for(const s of both)cyl(p,iron,s*1.21,2.71,z,.024,.065,'y',10)
 }
 // Continuous longitudinal steel purlin tubes joining all 10 bows (ridge + upper shoulders + eave rails)
 for(const [px,py] of [[0,3.42],[-.93,3.34],[.93,3.34],[-1.21,3.06],[1.21,3.06]]){
  cyl(p,galv,px,py,(z0+z1)/2,.014,z1-z0+.06,'z',12)
 }
 // Custom smooth 3D draped translucent PVC tarpaulin with natural inter-bow fabric sag
 const tarpProfile=archPts(.016),cols=tarpProfile.length-1,rows=54
 const pos=[],uvs=[],idx=[]
 const ring=cols+1
 for(let r=0;r<=rows;r++){
  const v=r/rows,z=z0+v*(z1-z0)
  const localSpan=(z-z0)/bowSpan,frac=localSpan-Math.floor(localSpan)
  const sag=4*frac*(1-frac)
  for(let c=0;c<=cols;c++){
   const [bx,by]=tarpProfile[c],u=c/cols
   const roofMask=Math.max(0,(by-3.06)/.38)
   const sideMask=1-roofMask
   const x=bx-Math.sign(bx)*sideMask*.009*sag
   const y=by-roofMask*.017*sag
   pos.push(x,y,z)
   uvs.push(u,v*5)
  }
 }
 for(let r=0;r<rows;r++){
  for(let c=0;c<cols;c++){
   const p0=r*ring+c,p1=p0+1,p2=p0+ring,p3=p2+1
   idx.push(p0,p2,p1,p1,p2,p3)
  }
 }
 const tarpGeo=new T.BufferGeometry()
 tarpGeo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 tarpGeo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
 tarpGeo.setIndex(idx)
 tarpGeo.computeVertexNormals()
 const tarpMesh=mesh(p,tarpGeo,tarpMat,0,0,0)
 tarpMesh.name='Eicher canopy tarp'
 // White reinforced hem binding around front arch, rear arch & lower side borders
 for(const zHem of [z0,z1])path(p,tarpHem,tarpProfile.map(([x,y])=>[x,y,zHem]),.012)
 for(const s of both)cyl(p,tarpHem,s*1.228,2.688,(z0+z1)/2,.011,z1-z0,'z',10)
 // 3D Zig-Zag Braided Lashing Ropes & Iron Tie-Down Cleats along both sides
 for(const s of both){
  const ropePts=[]
  for(let k=0;k<bowCount-1;k++){
   const za=z0+k*bowSpan,zb=za+bowSpan,zm=(za+zb)/2
   ropePts.push([s*1.236,2.682,za+.04],[s*1.262,2.47,zm],[s*1.236,2.682,zb-.04])
   box(p,iron,s*1.258,2.47,zm,.028,.026,.042,.005)
   cyl(p,galv,s*1.238,2.685,za+.04,.012,.014,'x',8)
  }
  path(p,ropeMat,ropePts,.007)
  // Rear corner tension lacing cord
  path(p,ropeMat,[[s*1.236,2.685,z1],[s*1.245,2.50,z1],[s*1.245,2.30,z1]],.007)
 }
}
// Hinged drop-side cargo panels (pivot along bottom edge y=1.38, x=±1.195; inner stiffening ribs prevent flat look)
t.cargoSidePivots={}
for(let s of both){
 const key=s<0?'L':'R'
 const piv=t.cargoSidePivots[key]=group(rig,s*1.195,1.38,c)
 const local=group(piv,-s*1.195,-1.38,-c)
 box(local,red,s*1.195,2.035,c,.065,1.31,w-.16)
 // Interior horizontal & vertical steel stiffening channels for solid 3D interior walls
 for(const y of [1.62,1.94,2.26,2.58])box(local,rib,s*1.156,y,c,.024,.044,w-.18,.004)
 for(let i=1;i<77;i++){
  let z=a+(i+.5)*w/78
  box(local,groove,s*1.231,2.025,z,.012,1.32,.065)
  box(local,rib,s*1.236,2.025,z+.036,.022,1.32,.019)
 }
 for(let j=1;j<10;j++){
  let z=a+.044+j*(w-.088)/10
  box(local,rib,s*1.248,2.035,z,.073,1.32,.069,.01)
  box(local,rib,s*1.158,2.035,z,.026,1.28,.054,.006)
  for(let y of [1.53,2.51]){box(local,groove,s*1.278,y,z,.027,.08,.109);cyl(local,steel,s*1.294,y,z,.015,.024,'x',6)}
 }
 box(local,rib,s*1.22,1.382,c,.079,.058,w-.12,.009)
 box(local,orange,s*1.27,1.448,c,.01,.034,w-.12)
 // Hinge barrels along bottom rail
 for(let j=1;j<10;j+=2){
  let z=a+.044+j*(w-.088)/10
  cyl(local,steel,s*1.22,1.38,z,.022,.09,'z',10)
 }
 bake(local)
}
// Functional half-height rear double cargo doors (hinged at outer rear corner posts x=±1.21, z=L-.048, y=1.38..2.69)
t.cargoRearPivots={}
for(let s of both){
 const key=s<0?'L':'R'
 const piv=t.cargoRearPivots[key]=group(rig,s*1.21,2.035,L-.048)
 const local=group(piv,-s*1.21,-2.035,-(L-.048))
 const z=L-.048
 // Half-height door leaf (1.18m wide × 1.31m tall) + solid top cap channel
 box(local,red,s*.60,2.035,z,1.18,1.31,.078)
 box(local,rib,s*.60,2.685,z,1.19,.054,.128,.008)
 for(let y=1.42;y<=2.62;y+=.139)box(local,rib,s*.60,y,z,1.19,.044,.124)
 for(let x of [s*.04,s*.58,s*1.16])box(local,rib,x,2.035,z,.068,1.32,.156)
 // Half-height vertical locking cam bar, keepers & latch handle
 cyl(local,steel,s*.24,2.02,z+.095,.018,1.24,'y',10)
 for(const ky of [1.54,2.52])box(local,iron,s*.24,ky,z+.082,.042,.038,.038,.005)
 box(local,iron,s*.24,1.92,z+.125,.08,.04,.045,.006)
 // Heavy outer hinge barrels (lower & upper half-door stations)
 for(const y of [1.62,2.48])cyl(local,steel,s*1.22,y,z+.045,.026,.095,'y',10)
 // Bold golden-yellow black-outlined BLOW / HORN lettering directly above the yellow reflective stripe
 boldRearSign(local,s<0?'BLOW':'HORN',s*.60,1.76,L+.064,1.02,.28)
 box(local,orange,s*.60,1.539,L+.05,1.19,.076,.02)
 bake(local)
}
}else{
 // Solid subframe & rear hinge pins mounted to the rigid chassis (baked with base).
 const sub=group(p)
 for(const s of both){
  box(sub,iron,s*.47,1.193,5.61,.14,.282,5.23)
  box(sub,steel,s*.47,1.302,5.61,.18,.043,5.23)
  cyl(sub,iron,s*.59,1.207,8.035,.134,.32,'x')
  cyl(sub,steel,s*.59,1.207,8.035,.082,.35,'x')
 }
 for(const z of [3.1,4.72,6.68,8.04])box(sub,iron,0,1.21,z,1.19,.211,.14)
 // Lower hoist trunnion bracket bolted behind the cab.
 const baseX=0,baseY=1.08,baseZ=2.76
 box(sub,iron,baseX,baseY+.02,baseZ,.42,.22,.28)
 cyl(sub,steel,baseX,baseY,baseZ,.078,.46,'x')
 // Hinged tipper bed group pivoted at rear hinge (0, 1.207, 8.035) on the unbaked rig group.
 const pivotY=1.207,pivotZ=8.035
 const tipPivot=t.tipPivot=group(rig,0,pivotY,pivotZ)
 const bed=group(tipPivot,0,-pivotY,-pivotZ)
 let m=mat(0x454f5a,.43,.52),edge=mat(0x616b76,.33,.46),inner=mat(0x333941,.64,.26)
 const a=2.63,profile=[[a,3.12],[a+.38,1.42],[L-.86,1.42],[L-.04,3.12]]
 box(bed,inner,0,1.406,5.56,2.42,.161,5.17)
 for(let s of both){
  side(bed,m,profile,s*1.17,.096,.012)
  box(bed,edge,s*1.192,3.121,5.76,.143,.194,6.276,.02)
  box(bed,edge,s*1.228,1.51,5.542,.1,.17,5.193)
  for(let i=0;i<6;i++){
   let z=2.702+i*1.215,b=3.09+i*1.002
   side(bed,edge,[[z-.05,3.09],[z+.086,3.09],[b+.076,1.462],[b-.068,1.462]],s*1.258,.129,.009)
   if(i<5)box(bed,orange,s*1.245,1.65,b+.492,.027,.055,.897)
  }
  label(bed,'V O L V O',s*1.27,3.115,3.452,1.16,.189,s*pi/2)
  for(let z of [3.37,3.817])box(bed,black,s*1.342,2.39,z,.046,1.72,.044)
  for(let y=1.71;y<3.19;y+=.29)cyl(bed,iron,s*1.342,y,3.599,.023,.47,'z')
 }
 // Fixed angled front bulkhead.
 {
  let g=group(bed,0,2.262,2.82);g.rotation.x=-.22
  box(g,m,0,0,0,2.43,1.89,.122)
  for(let x of [-1.11,-.56,0,.56,1.11])box(g,edge,x,0,0,.105,1.89,.199)
  for(let y of [-.81,.81])box(g,edge,0,y,0,2.54,.198,.237)
 }
 // Upper hoist bracket on front bulkhead.
 const pinLocalY=2.92-pivotY,pinLocalZ=2.66-pivotZ
 box(bed,iron,0,2.92,2.68,.32,.22,.22)
 cyl(bed,steel,0,2.92,2.66,.066,.38,'x')
 // Cab shield & visor attached to tipping bed.
 box(bed,m,0,3.351,2.633,2.52,.527,.114)
 box(bed,m,0,3.623,1.774,2.594,.117,1.89,.017)
 for(let s of both){
  side(bed,edge,[[.83,3.688],[2.724,3.688],[3.18,3.08],[2.61,3.08],[2.132,3.53],[.83,3.53]],s*1.242,.095)
  box(bed,orange,s*1.298,3.627,1.54,.017,.042,1.224)
 }
 // Both pin centres sit on the same axis as the rotating top rail.
 const gateY=3.12,gateZ=L+.017
 box(bed,inner,0,1.47,8.074,2.36,.105,.147,.008)
 for(const s of both){
  box(bed,iron,s*1.236,gateY,gateZ-.079,.092,.184,.266,.022)
  cyl(bed,steel,s*1.245,gateY,gateZ,.073,.163,'x',24)
  cyl(bed,iron,s*1.33,gateY,gateZ,.04,.018,'x',12)
 }
 bake(bed)
 const gatePivot=t.gatePivot=group(tipPivot,0,gateY-pivotY,gateZ-pivotZ)
 const leaf=group(gatePivot)
 leaf.rotation.x=gateRake
 const gate=group(leaf,0,-gateLength/2,0)
 box(gate,m,0,0,0,2.43,gateLength,.122)
 for(let x of [-1.11,-.56,0,.56,1.11])box(gate,edge,x,0,0,.105,gateLength,.199)
 for(let y of [-.79,.79])box(gate,edge,0,y,0,2.54,.198,.237)
 box(gate,orange,0,-.79,.124,2.37,.053,.013);label(gate,'V O L V O',0,.79,.13,1.089,.19)
 cyl(gatePivot,iron,0,0,0,.071,2.45,'x',20)
 bake(gatePivot)
 // 4-stage telescopic hydraulic cylinder (outer dark barrel + 3 chrome rams) anchored at chassis trunnion.
 const hoist=t.hoist=group(rig,baseX,baseY,baseZ)
 const stages=[[iron,.108],[chrome,.086],[chrome,.068],[chrome,.052]].map(([mt,rad])=>{
  const c=cyl(hoist,mt,0,0,0,rad,1,'y',16)
  c.castShadow=c.receiveShadow=true
  return c
 })
 const up=V(0,1,0),dir=V(),p0=V(baseX,baseY,baseZ),p1=V()
 resetTipper(t)
 t.updateTipper=()=>{
  const ang=t.tip||0
  tipPivot.rotation.x=ang
  gatePivot.rotation.x=-t.gateOpen||0
  const cy=Math.cos(ang),sy=Math.sin(ang)
  p1.set(0,pivotY+pinLocalY*cy-pinLocalZ*sy,pivotZ+pinLocalY*sy+pinLocalZ*cy)
  dir.subVectors(p1,p0)
  const len=Math.max(.1,dir.length())
  hoist.quaternion.setFromUnitVectors(up,dir.normalize())
  // Nested telescopic stage lengths: barrel stays ~1.72 m, inner chrome rams share the extension.
  const baseLen=Math.min(1.72,len*.85),ext=Math.max(0,len-baseLen)
  const st1=Math.min(1.62,ext*.42+.35),st2=Math.min(1.62,ext*.35+.25)
  const sLens=[baseLen,st1,st2,Math.max(.4,len-baseLen-st1-st2+.45)]
  let cursor=0
  for(let i=0;i<stages.length;i++){
   const st=stages[i],sl=sLens[i]
   const pos=i===0?baseLen*.5:i===stages.length-1?len-sl*.5:cursor+sl*.45
   st.scale.y=sl
   st.position.y=pos
   cursor+=i===0?baseLen*.86:sl*.76
  }
 }
 t.updateTipper()
 }}

