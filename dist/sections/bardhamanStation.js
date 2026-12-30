// Section 2: Barddhaman Junction Railway Station (Eastern Railway)
// Shifted directly alongside the Cable-Stayed ROB (lat = 92) matching real satellite geometry:
//   - Textured heritage yellow/terracotta Eastern Railway station building & tiled forecourt plaza
//   - Live wind-animated 28 m Indian National Flag (Tiranga) & live in-game digital LED clock (worldTimeMin)
//   - 10 parallel Indian Broad-Gauge (1.676 m) rail tracks passing directly UNDER the bridge (8 main span + 2 back span)
//   - 5 covered railway platforms (PF 1, PF 2/3, PF 4/5 extending right through under the bridge + PF 6/7 & PF 8)
//   - 2 overhead steel Foot-Overbridges (FOBs), OHE catenary portals & night-glow station floodlights
import {T,group,mesh,box,cyl,line,mat,canvas,decal,pi,both} from '../parts.js'

const {sin,cos,abs,min,max,floor,hypot}=Math

// Bridge ENE unit vector (+X along bridge = d, +Z perpendicular SE along tracks = lat)
const UX=cos(pi/6),UZ=-sin(pi/6)
export const stPt=(d,lat=0)=>{
 const x0=-80+d*UX,z0=46.3+d*UZ
 return {x:+(x0+lat*(-UZ)).toFixed(2),z:+(z0+lat*UX).toFixed(2)}
}

export const STATION_SPEC=Object.freeze({
 originX:-80,originZ:46.3,yaw:pi/6,
 trackLatMin:-240,trackLatMax:380,
 // 8 Main-Span tracks (between CP1 d=0 & P1 d=124.16) + 2 Back-Span yard tracks (between P1 & CP2 d=188.43)
 tracksD:Object.freeze([44.5,50.5,66.5,72.5,88.5,94.5,110.5,116.0,136.5,143.0]),
 // 5 platforms (PF 1, 2/3, 4/5 pass directly UNDER the Cable-Stayed Bridge!)
 platforms:Object.freeze([
  {id:'pf1',  label:'PF 1',   d:36.0,  w:7.5,lat0:-70,lat1:265,underBridge:true},
  {id:'pf23', label:'PF 2/3', d:58.5,  w:8.0,lat0:-60,lat1:275,underBridge:true},
  {id:'pf45', label:'PF 4/5', d:80.5,  w:8.0,lat0:-50,lat1:285,underBridge:true},
  {id:'pf67', label:'PF 6/7', d:102.5, w:8.0,lat0:22, lat1:280,underBridge:false},
  {id:'pf8',  label:'PF 8',   d:150.0, w:6.0,lat0:38, lat1:220,underBridge:false}
 ]),
 // Shifted close to the Cable-Stayed Bridge (lat = 92 instead of 152!) filling the real station parcel cleanly
 mainBuilding:Object.freeze({d:24.5,lat:92,w:13.0,l:80.0}),
 forecourt:Object.freeze({d:6.0,lat:92,w:26.0,l:84.0}),
 flagMast:Object.freeze({d:10.5,lat:92,h:28.0}),
 fobsLat:Object.freeze([82,175])
})

export function isOnStationForecourt(x,z,pad=0){
 const dx=x-STATION_SPEC.originX,dz=z-STATION_SPEC.originZ
 const d=dx*UX+dz*UZ,lat=dx*(-UZ)+dz*UX
 const fc=STATION_SPEC.forecourt
 return abs(d-fc.d)<=fc.w*.5+pad&&abs(lat-fc.lat)<=fc.l*.5+pad
}

function makeSign(g,text,x,y,z,w,h,rotY,bg,ink,border=ink,fontPx=58){
 const m=canvas(512,128,c=>{
  c.fillStyle=bg;c.fillRect(0,0,512,128)
  if(border){c.lineWidth=6;c.strokeStyle=border;c.strokeRect(6,6,500,116)}
  c.fillStyle=ink;c.font=`bold ${fontPx}px Arial`;c.textAlign='center';c.textBaseline='middle'
  c.fillText(text,256,66,472)
 })
 m.transparent=false;m.depthWrite=true
 return decal(g,m,x,y,z,w,h,rotY)
}

function makeRailBedMat(){
 const m=canvas(256,256,(c,W,H)=>{
  c.fillStyle='#5c5750';c.fillRect(0,0,W,H)
  let s=4201
  const rnd=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
  for(let k=0;k<900;k++){
   const g=68+floor(rnd()*46)
   c.fillStyle=`rgb(${g},${g-2},${g-5})`
   c.fillRect(rnd()*W,rnd()*H,3,3)
  }
  c.fillStyle='#3d352d'
  for(let y=0;y<H;y+=16)c.fillRect(26,y,W-52,6)
  c.fillStyle='#bfc6cc'
  c.fillRect(58,0,8,H);c.fillRect(W-66,0,8,H)
 })
 m.transparent=false;m.depthWrite=true
 m.map.wrapS=T.RepeatWrapping;m.map.wrapT=T.RepeatWrapping
 m.map.anisotropy=8;m.map.needsUpdate=true
 return mat(0xffffff,.88,.14,{map:m.map})
}

function makeTirangaMat(){
 const m=canvas(512,340,(c,W,H)=>{
  const band=H/3
  c.fillStyle='#ff9933';c.fillRect(0,0,W,band)
  c.fillStyle='#ffffff';c.fillRect(0,band,W,band)
  c.fillStyle='#138808';c.fillRect(0,band*2,W,band+1)
  // Subtle woven cotton-fabric grain
  c.fillStyle='rgba(0,0,0,0.035)'
  for(let y=0;y<H;y+=4)c.fillRect(0,y,W,1)
  const cx=W*.5,cy=H*.5,r=band*.42
  c.strokeStyle='#000080';c.lineWidth=6
  if(c.beginPath){
   c.beginPath();c.arc(cx,cy,r,0,pi*2);c.stroke()
   c.fillStyle='#000080';c.beginPath();c.arc(cx,cy,r*.16,0,pi*2);c.fill()
   c.lineWidth=2.5
   for(let k=0;k<24;k++){
    const a=k*pi/12
    c.beginPath();c.moveTo(cx,cy);c.lineTo(cx+r*cos(a),cy+r*sin(a));c.stroke()
   }
  }
 })
 m.transparent=false;m.depthWrite=true;m.side=T.DoubleSide
 return mat(0xffffff,.74,.02,{map:m.map,side:T.DoubleSide})
}

// Rich heritage yellow-ochre plaster + Eastern Railway veranda windows, shutters & Bengal folk-art upper frieze!
function makeStationFacadeMat(){
 const m=canvas(512,512,(c,W,H)=>{
  let s=8821
  const rnd=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
  // Base warm ochre-yellow plaster with weathered tonal mottling
  c.fillStyle='#ecc448';c.fillRect(0,0,W,H)
  for(let k=0;k<1200;k++){
   const d=(rnd()-.5)*22
   c.fillStyle=`rgb(${232+d},${192+d},${70+d*.6})`
   c.fillRect(rnd()*W,rnd()*H,5+rnd()*10,3+rnd()*6)
  }
  // Subtle masonry plaster course lines
  c.fillStyle='rgba(128,84,22,0.14)'
  for(let y=0;y<H;y+=24)c.fillRect(0,y,W,2)
  // Terracotta cornice & mid-floor moulding bands
  c.fillStyle='#ad3d30';c.fillRect(0,0,W,22);c.fillRect(0,248,W,24);c.fillRect(0,478,W,34)
  c.fillStyle='#f6edd6';c.fillRect(0,22,W,8);c.fillRect(0,242,W,6);c.fillRect(0,272,W,6)
  // Upper-floor heritage Bengal folk-art frieze mural strip (matches real Barddhaman Jn facade!)
  c.fillStyle='#f4e6c4';c.fillRect(0,32,W,34)
  for(let x=8;x<W;x+=42){
   c.fillStyle=(x/42|0)%2?'#c85234':'#2b6c88'
   c.fillRect(x,38,28,22)
   c.fillStyle='#f5c342';c.fillRect(x+7,44,14,10)
  }
  // 4 architectural veranda bays across each tile (upper arched windows + lower arched entry doors/ticket shutters)
  for(let i=0;i<4;i++){
   const bx=i*128+14,bw=100
   // Upper story veranda recess + twin warm-lit arched window frames
   c.fillStyle='#4a3a2d';c.fillRect(bx,74,bw,158)
   c.fillStyle='#d9c298';c.fillRect(bx+6,82,bw-12,144)
   // Twin paned windows (warm daylight/interior glass)
   for(const wx of [bx+12,bx+54]){
    c.fillStyle='#3d5160';c.fillRect(wx,92,34,94)
    c.fillStyle='#89a7b8';c.fillRect(wx+4,96,26,38);c.fillRect(wx+4,140,26,40)
    c.fillStyle='#f2e6cf';c.fillRect(wx+16,94,3,88)
   }
   // Decorative upper balcony balustrade
   c.fillStyle='#e8c454';c.fillRect(bx,196,bw,36)
   c.fillStyle='#a84232'
   for(let rx=bx+8;rx<bx+bw-6;rx+=14)c.fillRect(rx,202,6,24)

   // Ground story veranda recess + warm ticket-hall shutters & doorways
   c.fillStyle='#3c2c22';c.fillRect(bx,282,bw,192)
   c.fillStyle='#6e4a32';c.fillRect(bx+10,294,bw-20,178)
   // Rolling steel/wood shutter ribs + transom fanlight
   c.fillStyle='#c4a878';c.fillRect(bx+14,298,bw-28,26)
   c.fillStyle='#553826'
   for(let ry=334;ry<468;ry+=12)c.fillRect(bx+14,ry,bw-28,5)
   // Vertical cream veranda pilaster strips
   c.fillStyle='#efe6d2';c.fillRect(i*128,70,12,408);c.fillRect(i*128+116,70,12,408)
  }
 })
 m.transparent=false;m.depthWrite=true
 m.map.wrapS=T.RepeatWrapping;m.map.wrapT=T.ClampToEdgeWrapping
 m.map.repeat.set(4,1);m.map.anisotropy=8;m.map.needsUpdate=true
 return mat(0xffffff,.80,.04,{map:m.map})
}

function makeBrickTrimMat(){
 const m=canvas(256,256,(c,W,H)=>{
  c.fillStyle='#9f3c30';c.fillRect(0,0,W,H)
  let s=5513
  const rnd=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
  for(let row=0;row<16;row++){
   const y=row*16,off=(row%2)*16
   for(let col=-1;col<9;col++){
    const x=col*32+off,v=(rnd()-.5)*22
    c.fillStyle=`rgb(${164+v},${62+v*.5},${48+v*.4})`
    c.fillRect(x+1,y+1,30,14)
   }
  }
  c.fillStyle='rgba(235,220,200,0.22)'
  for(let y=0;y<H;y+=16)c.fillRect(0,y,W,1.5)
 })
 m.transparent=false;m.depthWrite=true
 m.map.wrapS=T.RepeatWrapping;m.map.wrapT=T.RepeatWrapping
 m.map.repeat.set(8,1);m.map.anisotropy=8;m.map.needsUpdate=true
 return mat(0xffffff,.86,.03,{map:m.map})
}

function makeForecourtMat(){
 const m=canvas(512,512,(c,W,H)=>{
  c.fillStyle='#8c9094';c.fillRect(0,0,W,H)
  let s=9103
  const rnd=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
  for(let k=0;k<2200;k++){
   const g=122+floor(rnd()*34)
   c.fillStyle=`rgb(${g},${g+1},${g+2})`
   c.fillRect(rnd()*W,rnd()*H,3,3)
  }
  // Concrete paving slab joints
  c.fillStyle='rgba(55,60,64,0.24)'
  for(let p=0;p<W;p+=32){c.fillRect(p,0,1.5,H);c.fillRect(0,p,W,1.5)}
  // Pedestrian crosswalk stripes toward station entrance + yellow drop-off curb bands
  c.fillStyle='#eaece4'
  for(let y=214;y<=298;y+=18)c.fillRect(18,y,74,9)
  c.fillStyle='#eab338'
  c.fillRect(12,12,W-24,8);c.fillRect(12,H-20,W-24,8)
 })
 m.transparent=false;m.depthWrite=true
 m.map.wrapS=T.ClampToEdgeWrapping;m.map.wrapT=T.ClampToEdgeWrapping
 m.map.anisotropy=8;m.map.needsUpdate=true
 return mat(0xffffff,.86,.03,{map:m.map})
}

export function buildBardhamanStationSection(root,{solids,streamer,b,tube,batch}){
 const stG=group(root,STATION_SPEC.originX,0,STATION_SPEC.originZ)
 stG.rotation.y=STATION_SPEC.yaw
 stG.name='Barddhaman Junction Railway Station'

 const lampBulbs=[]
 const trackLen=STATION_SPEC.trackLatMax-STATION_SPEC.trackLatMin
 const trackMid=(STATION_SPEC.trackLatMin+STATION_SPEC.trackLatMax)*.5

 const ballastMat=mat(0x635d55,.94,.02)
 const railBedMat=makeRailBedMat()
 railBedMat.map.repeat.set(1,Math.round(trackLen/10))
 const steelRailMat=mat(0x8c969e,.35,.72)
 const roofBlueMat=mat(0x4b6478,.56,.32)
 const facadeMat=makeStationFacadeMat()
 const brickMat=makeBrickTrimMat()
 const forecourtMat=makeForecourtMat()
 const steelDark=0x38434e
 const platDeckCol=0xb8bec2
 const yellowSafe=0xf2c938
 const facadeYellow=0xeec84c
 const facadeRed=0xb64538
 const creamPillar=0xf2ead6

 // 1. 10 PARALLEL BROAD-GAUGE RAIL LINES RUNNING STRAIGHT UNDER THE BRIDGE
 const railG=group(stG)
 railG.name='Barddhaman 10-Track Rail Corridor'
 const mainBed=mesh(railG,new T.BoxGeometry(82,.04,trackLen),ballastMat,80,.01,trackMid)
 mainBed.receiveShadow=true;mainBed.userData.deck=true
 const yardBed=mesh(railG,new T.BoxGeometry(16,.04,trackLen),ballastMat,140,.01,trackMid)
 yardBed.receiveShadow=true;yardBed.userData.deck=true

 for(const dT of STATION_SPEC.tracksD){
  const strip=mesh(railG,new T.PlaneGeometry(3.2,trackLen),railBedMat,dT,.042,trackMid)
  strip.rotation.x=-pi/2;strip.receiveShadow=true;strip.userData.deck=true
  for(const sx of [-.84,.84]){
   const rMesh=mesh(railG,new T.BoxGeometry(.09,.12,trackLen),steelRailMat,dT+sx,.08,trackMid)
   rMesh.userData.deck=true
  }
 }

 const oheG=group(railG)
 for(let lat=-200;lat<=340;lat+=60){
  if(abs(lat)<26)continue
  for(const [d0,d1] of [[41,120],[133,148]]){
   const mastH=6.1
   const m0=b(oheG,steelDark,d0,mastH*.5,lat,.26,mastH,.26);m0.userData.deck=true
   const m1=b(oheG,steelDark,d1,mastH*.5,lat,.26,mastH,.26);m1.userData.deck=true
   const beam=b(oheG,steelDark,(d0+d1)*.5,mastH-.2,lat,d1-d0+.4,.28,.22);beam.userData.deck=true
  }
 }
 batch(oheG)
 streamer.registerLandmark(stPt(82,60).x,stPt(82,60).z,railG,340)

 // 2. 5 MULTI-PLATFORM STATION SHEDS (PF 1, PF 2/3, PF 4/5 PASSING UNDER BRIDGE + PF 6/7 & PF 8) + 2 FOBs
 const pfG=group(stG)
 pfG.name='Barddhaman Junction Platforms 1-8'
 for(const pf of STATION_SPEC.platforms){
  const len=pf.lat1-pf.lat0,mid=(pf.lat0+pf.lat1)*.5
  b(pfG,platDeckCol,pf.d,.525,mid,pf.w,1.05,len)
  for(const side of both){
   const edge=b(pfG,yellowSafe,pf.d+side*(pf.w*.5-.26),1.065,mid,.28,.03,len)
   edge.userData.deck=true
  }

  const shedSpans=pf.underBridge
   ?[[pf.lat0+10,-22],[22,pf.lat1-14]]
   :[[pf.lat0+12,pf.lat1-12]]
  for(const [zA,zB] of shedSpans){
   const sLen=zB-zA
   if(sLen<16)continue
   const sMid=(zA+zB)*.5
   const halfW=pf.w*.48
   for(const side of both){
    const rf=mesh(pfG,new T.BoxGeometry(halfW+.35,.14,sLen),roofBlueMat,pf.d+side*(halfW*.5),5.10,sMid)
    rf.rotation.z=-side*.22;rf.castShadow=true;rf.receiveShadow=true;rf.userData.deck=true
   }
   for(let z=zA+6;z<=zB-6;z+=18){
    const col=b(pfG,steelDark,pf.d,2.9,z,.28,3.7,.28);col.userData.deck=true
    const lMat=mat(0xfff5dc,.2,.05,{emissive:0xffe4a8,emissiveIntensity:.14})
    const lamp=mesh(pfG,new T.BoxGeometry(1.6,.10,.32),lMat,pf.d,4.68,z)
    lamp.userData.dynamic=true
    lampBulbs.push(lMat)
   }
  }

  for(const zSign of [pf.lat0+26,pf.lat1-32]){
   if(abs(zSign)<24)continue
   const bg=group(pfG,pf.d,3.75,zSign)
   makeSign(bg,`BARDDHAMAN JN · ${pf.label}`,0,0,0,3.8,.85,0,'#f6c92c','#181818','#181818',42)
   makeSign(bg,`BARDDHAMAN JN · ${pf.label}`,0,0,-.06,3.8,.85,pi,'#f6c92c','#181818','#181818',42)
  }

  const wP=stPt(pf.d,mid)
  solids.addBox(wP.x,wP.z,STATION_SPEC.yaw,pf.w*.5,len*.5,0,1.6,false)
 }

 for(const latFob of STATION_SPEC.fobsLat){
  const d0=32,d1=107,span=d1-d0,dMid=(d0+d1)*.5
  b(pfG,0x8c959c,dMid,5.9,latFob,span,.32,4.6)
  b(pfG,0x4b6478,dMid,8.6,latFob,span+.6,.24,5.0)
  for(const side of both){
   b(pfG,steelDark,dMid,6.65,latFob+side*2.2,span,1.25,.14)
  }
  for(const dPier of [36,58.5,80.5,102.5]){
   b(pfG,steelDark,dPier,3.5,latFob-1.9,.32,5.0,.32)
   b(pfG,steelDark,dPier,3.5,latFob+1.9,.32,5.0,.32)
   const stRamp=b(pfG,0x9aa2a8,dPier,3.4,latFob+9.5,2.2,.28,15.5)
   stRamp.rotation.x=-.32;stRamp.userData.deck=true
  }
 }
 batch(pfG)
 streamer.registerLandmark(stPt(75,110).x,stPt(75,110).z,pfG,260)

 // 3. TEXTURED HERITAGE BARDDHAMAN JUNCTION MAIN STATION BUILDING, WIND-ANIMATED TIRANGA & LIVE IN-GAME CLOCK
 const mbG=group(stG)
 mbG.name='Barddhaman Junction Main Building & Forecourt'
 const mb=STATION_SPEC.mainBuilding
 const fc=STATION_SPEC.forecourt

 // Textured concrete forecourt plaza with zebra crosswalk & drop-off zone
 const plaza=mesh(mbG,new T.BoxGeometry(fc.w,.03,fc.l),forecourtMat,fc.d,.015,fc.lat)
 plaza.receiveShadow=true;plaza.userData.deck=true

 const bx=mb.d,bz=mb.lat,bw=mb.w,bl=mb.l
 // Textured yellow-ochre Eastern Railway heritage building shell (windows, arches, shutters & folk-art frieze!)
 const mainBody=mesh(mbG,new T.BoxGeometry(bw-1.0,10.8,bl),facadeMat,bx,5.4,bz)
 mainBody.castShadow=true;mainBody.receiveShadow=true;mainBody.userData.dynamic=true
 // Textured terracotta brick cornice, mid-floor belt & plinth
 for(const [cy,ch,cw,cl] of [[10.95,.58,bw+.5,bl+1.0],[11.48,.46,bw-.1,bl+.4],[5.35,.38,bw+.35,bl+.6],[.45,.90,bw+.3,bl+.6]]){
  const tr=mesh(mbG,new T.BoxGeometry(cw,ch,cl),brickMat,bx,cy,bz)
  tr.castShadow=true;tr.receiveShadow=true;tr.userData.dynamic=true
 }
 const faceX=bx-bw*.5
 // Heritage cream colonnade pillars framing the textured veranda bays
 for(let z=bz-bl*.5+2.5;z<=bz+bl*.5-2.5;z+=5.6){
  b(mbG,creamPillar,faceX-.22,2.7,z,.70,4.8,.70)
  b(mbG,facadeRed,faceX-.22,.65,z,.88,.75,.88)
  b(mbG,creamPillar,faceX-.22,7.9,z,.62,4.2,.62)
  b(mbG,facadeRed,faceX-.22,5.85,z,.76,.48,.76)
 }
 // Central projecting heritage entrance portico with textured facade & terracotta cornice
 const portico=mesh(mbG,new T.BoxGeometry(3.2,5.6,18.0),facadeMat,faceX-1.6,3.1,bz)
 portico.castShadow=true;portico.receiveShadow=true;portico.userData.dynamic=true
 const portRoof=mesh(mbG,new T.BoxGeometry(3.7,.52,18.8),brickMat,faceX-1.7,5.96,bz)
 portRoof.castShadow=true;portRoof.userData.dynamic=true

 makeSign(mbG,'EASTERN RAILWAY',faceX-3.42,5.15,bz,13.0,1.45,-pi/2,'#f7f3e8','#9e2a22','#b64538',64)
 makeSign(mbG,'বর্ধমান জং · वर्द्धमान · BARDDHAMAN JN',faceX-.35,12.55,bz-6,26.0,2.35,-pi/2,'#f8f7f2','#9e2a22','#b64538',52)

 // LIVE IN-GAME DIGITAL LED CLOCK (displays live `t.worldTimeMin` HH:MM with blinking colon!)
 const clkCanvas=document.createElement('canvas')
 clkCanvas.width=256;clkCanvas.height=128
 const clkCtx=clkCanvas.getContext('2d')
 const clkTex=new T.CanvasTexture(clkCanvas)
 clkTex.colorSpace=T.SRGBColorSpace;clkTex.anisotropy=4
 const clkMat=new T.MeshBasicMaterial({map:clkTex,transparent:false,depthWrite:true})
 const clkMesh=decal(mbG,clkMat,faceX-.35,12.55,bz+14,5.4,2.35,-pi/2)
 clkMesh.userData.dynamic=true
 let lastClockSig=''
 function drawLiveClock(worldTimeMin=540,colonOn=true){
  const tot=((floor(worldTimeMin||0)%1440)+1440)%1440
  const hh=String(floor(tot/60)).padStart(2,'0')
  const mm=String(tot%60).padStart(2,'0')
  const sig=`${hh}${colonOn?':':' '}${mm}`
  if(sig===lastClockSig)return
  lastClockSig=sig
  clkCtx.fillStyle='#0c1410';clkCtx.fillRect(0,0,256,128)
  clkCtx.strokeStyle='#3a4440';clkCtx.lineWidth=8;clkCtx.strokeRect(4,4,248,120)
  clkCtx.fillStyle='#24ff66';clkCtx.font='bold 80px monospace';clkCtx.textAlign='center';clkCtx.textBaseline='middle'
  clkCtx.fillText(sig,128,66)
  clkTex.needsUpdate=true
 }
 drawLiveClock(540,true)

 // Tall 28 m White Monumental Indian National Flag (Tiranga) Mast + WIND-ANIMATED Cloth Mesh!
 const fl=STATION_SPEC.flagMast
 b(mbG,0xdce1e5,fl.d,.55,fl.lat,4.2,1.1,4.2)
 b(mbG,facadeRed,fl.d,1.25,fl.lat,3.0,.35,3.0)
 tube(mbG,0xf2f5f7,fl.d,1.4+fl.h*.5,fl.lat,.22,fl.h,'y',12)
 const finial=mesh(mbG,new T.SphereGeometry(.38,10,8),mat(0xf4c430,.3,.7),fl.d,1.6+fl.h,fl.lat)
 finial.userData.deck=true
 // Pivot at exact hoist attachment on the mast so local x = 0 stays locked to the pole while x = 0..9.6 billows freely in the wind!
 const flagPivot=group(mbG,fl.d,fl.h-2.1,fl.lat+.22)
 flagPivot.userData.dynamic=true
 const flagW=9.6,flagH=6.4,segX=20,segY=6
 const flagGeo=new T.PlaneGeometry(flagW,flagH,segX,segY)
 flagGeo.translate(flagW*.5,0,0) // hoist edge at x = 0, fly tip at x = +9.6!
 const baseFlagPos=new Float32Array(flagGeo.attributes.position.array)
 const flagMesh=mesh(flagPivot,flagGeo,makeTirangaMat(),0,0,0)
 flagMesh.rotation.y=-pi*.5 // extends along +Z (SE) in wind!
 flagMesh.castShadow=true;flagMesh.userData.dynamic=true

 // Blue Entry Welcome Gantry ("BARDDHAMAN JN · WELCOMES YOU") aligned centered on `station_road`!
 const gateX=fc.d-fc.w*.5+1.8
 for(const gz of [bz-14,bz+14])tube(mbG,0x1d4e89,gateX,3.2,gz,.24,6.4,'y',8)
 b(mbG,0x14539a,gateX,6.1,bz,.75,2.2,29.0)
 makeSign(mbG,'BARDDHAMAN JN · WELCOMES YOU',gateX-.42,6.1,bz,27.0,1.95,-pi/2,'#14539a','#ffffff','#60a5fa',52)
 makeSign(mbG,'BARDDHAMAN JN · WELCOMES YOU',gateX+.42,6.1,bz,27.0,1.95,pi*.5,'#14539a','#ffffff','#60a5fa',52)

 // Station forecourt high-mast floodlight tower
 const mastZ=bz-14,mastX=fl.d+2.2
 tube(mbG,steelDark,mastX,9.5,mastZ,.20,19.0,'y',10)
 b(mbG,steelDark,mastX,19.0,mastZ,2.4,.32,2.4)
 const stFloodMat=mat(0xfff5dc,.2,.05,{emissive:0xffe4a8,emissiveIntensity:.16})
 for(const [dx,dz] of [[1.1,0],[-1.1,0],[0,1.1],[0,-1.1]]){
  const flHead=mesh(mbG,new T.BoxGeometry(.65,.24,.45),stFloodMat,mastX+dx,18.75,mastZ+dz)
  flHead.userData.dynamic=true
 }
 lampBulbs.push(stFloodMat)

 const wMB=stPt(bx,bz)
 solids.addBox(wMB.x,wMB.z,STATION_SPEC.yaw,bw*.5+1.2,bl*.5,0,12.0,false)
 const wFL=stPt(fl.d,fl.lat)
 solids.addBox(wFL.x,wFL.z,STATION_SPEC.yaw,2.2,2.2,0,4.0,false)

 batch(mbG)
 streamer.registerLandmark(wMB.x,wMB.z,mbG,120)

 let windClock=0
 return {
  setNightGlow(sunAlpha=1){
   const glow=max(.10,min(2.8,(1-sunAlpha)*2.5))
   for(const m of lampBulbs)m.emissiveIntensity=glow
  },
  update(dt=0,t=null){
   windClock+=min(.08,max(0,dt||0))
   // 1. Live in-game digital station clock synced to `t.worldTimeMin`
   if(t&&Number.isFinite(t.worldTimeMin)){
    drawLiveClock(t.worldTimeMin,(floor(windClock*2)&1)===0)
   }
   // 2. Realistic traveling wind-wave cloth animation on the Tiranga flag (zero displacement at hoist x=0, full billowing ripples at fly tip!)
   const pos=flagGeo.attributes.position
   const gust=.72+.34*sin(windClock*.73)+.18*sin(windClock*1.91)
   flagPivot.rotation.y=.12*sin(windClock*.48)+.06*sin(windClock*1.17)
   for(let i=0;i<pos.count;i++){
    const bx0=baseFlagPos[i*3],by0=baseFlagPos[i*3+1]
    const u=bx0/flagW // 0 at mast -> 1 at fly tip
    const env=u*Math.sqrt(max(0,u))
    const wave1=sin(bx0*.92-windClock*5.8+by0*.24)*.58
    const wave2=sin(bx0*1.85-windClock*9.4-by0*.42)*.22
    const zDisp=(wave1+wave2)*env*gust
    const yDroop=-.34*u*u*(1.25-gust*.45)+.12*sin(bx0*.7-windClock*4.2)*env
    const xPull=-.14*u*u*abs(zDisp)
    pos.setXYZ(i,bx0+xPull,by0+yDroop,zDisp)
   }
   pos.needsUpdate=true
   flagGeo.computeVertexNormals()
  }
 }
}
