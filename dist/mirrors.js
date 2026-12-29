// Mounts, optics and individual blind-spot views in suspended cab coordinates.
import {T,V,mat,mesh,group,box,cyl,line,path,black,iron,both,canvas} from './parts.js'
import {ground,stage} from './render.js'

const silver=mat(0xbcd2df,.09,.76)
const optics={
 rear:{fov:57,size:288,target:s=>V(s*2.52,1.3,7.3)},
 wide:{fov:84,size:168,target:s=>V(s*2.89,.32,4.12)},
 kerb:{fov:54,size:224,target:s=>V(s*2.3,0,1.65)},
 front:{fov:76,size:256,target:()=>V(-1.15,0,-1.45)},
 interior:{fov:26,size:384,target:()=>V(0,2.42,22.0)}
}

function lens(width,height){
 const x=width/2,y=height/2,r=Math.min(.024,x*.27,y*.32)
 const path=new T.Shape()
 path.moveTo(-x+r,-y)
 path.lineTo(x-r,-y);path.quadraticCurveTo(x,-y,x,-y+r)
 path.lineTo(x,y-r);path.quadraticCurveTo(x,y,x-r,y)
 path.lineTo(-x+r,y);path.quadraticCurveTo(-x,y,-x,y-r)
 path.lineTo(-x,-y+r);path.quadraticCurveTo(-x,-y,-x+r,-y)
 const geo=new T.ShapeGeometry(path,5),{position,uv}=geo.attributes
 for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/width+.5,position.getY(i)/height+.5)
 return geo
}

export function addMirror(t,mount,s,kind,width,height,z){
 const {target,fov,size}=optics[kind],aspect=width*mount.scale.x/(height*mount.scale.y)
 const tex=canvas(Math.round(size*Math.min(1,aspect)),Math.round(size/Math.max(1,aspect)))
 tex.transparent=false;tex.depthWrite=true;tex.visible=false
 const face=lens(width,height)
 mesh(mount,face,silver,0,0,z-.002)
 mesh(mount,face,tex,0,0,z)
 // The procedural cab is baked into batches, so keep the local centre independently.
 mount.updateMatrix()
 const center=V(0,0,z).applyMatrix4(mount.matrix)
 const radius=Math.hypot(width*mount.scale.x,height*mount.scale.y)/2
 const eye=center.clone()
 if(kind==='front')eye.set(t.v?.72:-.96,eye.y,t.v?-.16:-.14)
 else eye.x=s*Math.max(1.51,Math.abs(eye.x))
 const aim=kind==='front'&&!t.v?V(.45,0,-1.35):target(s)
 t.mirrors.push({kind,s,center,radius,tex,eye,target:aim,fov,fresh:-Infinity})
}

export function addInteriorMirror(t,mount,width,height,z){
 const {target,fov,size}=optics.interior,aspect=width/(height||1)
 const tex=canvas(Math.round(size*Math.min(1,aspect)),Math.round(size/Math.max(1,aspect)))
 tex.transparent=false;tex.depthWrite=true;tex.visible=false
 const face=lens(width,height)
 mesh(mount,face,silver,0,0,z-.002)
 mesh(mount,face,tex,0,0,z)
 mount.updateMatrix()
 const center=V(0,0,z).applyMatrix4(mount.matrix)
 const radius=Math.hypot(width,height)/2
 const eye=V(0,2.86,2.56)
 t.interiorMirror={kind:'interior',s:0,center,radius,tex,eye,target:target(0),fov,fresh:-Infinity}
 return t.interiorMirror
}

export function auxiliaryMirrors(t,skin){
 if(t.v)for(const s of both){
  // Roof rail and short stalk put the kerb lens behind the main mirror stack.
  const z=s>0?.961:1.035
  const width=s>0?.17:.328,rail=2.989
  box(skin,black,s*1.19,rail,z,.127,.123,.142,.027)
  line(skin,black,[s*1.21,rail+.003,z],[s*1.496,rail-.019,z],.023)
  line(skin,black,[s*1.496,rail-.009,z],[s*1.496,2.78,z],.021)
  const mount=group(skin,s*1.48,2.742,z)
  mount.rotation.set(.22,-s*(s>0?.82:1.15),0,'YXZ')
  box(mount,black,0,0,0,width,.16,.079,.028)
  addMirror(t,mount,s,'kerb',width-.027,.132,.043)
 }
 if(!t.v){
  // Authentic Eicher Pro 6048 XP front proximity/cross-view mirror mounted on the upper-left red A-pillar bar.
  // Curved matte-black tubular arm sweeps forward & upward clear of the windshield glass into a rounded-oval convex pod.
  const plate=group(skin,-1.138,2.86,.31);plate.rotation.y=.35
  box(plate,black,0,0,0,.052,.072,.086,.012)
  for(const dy of [-.018,.018])cyl(plate,iron,-.027,dy,0,.007,.010,'x',8)
  path(skin,black,[
   [-1.138,2.86,.31],
   [-1.115,2.955,.13],
   [-1.075,3.045,0],
   [-1.01,3.065,-.062],
   [-.96,3.045,-.065],
   [-.96,3.01,-.062]
  ],.011)
  cyl(skin,black,-.96,3.025,-.062,.020,.032,'y',14)
  const front=group(skin,-.96,2.98,-.05)
  front.rotation.set(.28,.54,0,'YXZ')
  // Compact rounded-oval matte-black convex proximity pod tucked close to upper-left windshield corner
  box(front,black,0,0,0,.286,.174,.056,.034)
  const dome=mesh(front,new T.SphereGeometry(1,20,12),black,0,.008,-.018)
  dome.scale.set(.130,.074,.030)
  addMirror(t,front,0,'front',.260,.150,.032)
  return
 }
 const front=group(skin,.831,2.778,.126)
 // Angled downward & across toward the front-left bumper/ground blind spot.
 front.rotation.set(.26,-.28,0,'YXZ')
 if(t.fmx){
  // Reorient the existing housing around its centre. Keep the stalk cleanly behind it.
  const x=V(.871,-.475,-.125).normalize(),y=V(-.446,-.871,.207).cross(x).normalize()
  const source=new T.Matrix4().makeBasis(x,y,V().crossVectors(x,y)).setPosition(.76155,2.75972,.03651)
  const housing=mesh(front,t.fmx.frontMirror,black)
  housing.applyMatrix4(source.invert())
  front.scale.set(1.28,1.32,1)
  line(skin,black,[.81,2.87,.185],[.82,2.79,.16],.017)
  box(front,black,0,0,.025,.317,.15,.028,.014)
  addMirror(t,front,0,'front',.286,.12,.042)
 }else{
  for(const x of [.90,.76])line(skin,black,[x,3.145,.337],[x,2.80,.16],.017)
  box(front,black,0,0,0,.4,.19,.07,.032)
  addMirror(t,front,0,'front',.366,.158,.039)
 }
}

// Capture the scene without the cab to prevent recursive reflections. The
// chassis, wheels, load, traffic and road remain visible to the mirror cameras.
export function createMirrorRenderer(renderer,scene,output){
 const camera=new T.PerspectiveCamera(60,1,.04,136)
 const backdrop=document.createElement('canvas')
 const buffer=renderer.gpu?output:document.createElement('canvas')
 const engine=renderer.gpu?renderer:stage(buffer,scene)
 const frustum=new T.Frustum(),projection=new T.Matrix4(),bounds=new T.Sphere()
 const _targetWorld=new T.Vector3()
 function capture(m,world,point,mode){
  const {tex,kind}=m
  const rear=kind==='rear'||kind==='wide'||kind==='interior'
  const origImg=m._origMap?.image||tex.map?.image
  const gw=origImg?.width||192,gh=origImg?.height||192
  camera.aspect=gw/Math.max(1,gh);camera.fov=m.fov;camera.updateProjectionMatrix()
  camera.position.copy(m.eye).applyMatrix4(world)
  // Keep the nose at the top in downward views and the horizon level in rear views.
  camera.up.set(0,rear?1:0,rear?0:-1).transformDirection(world)
  camera.lookAt(_targetWorld.copy(m.target).applyMatrix4(world))
  camera.updateMatrixWorld()
  if(renderer.gpu&&typeof renderer.renderMirror==='function'){
   renderer.renderMirror(m,scene,camera,point,mode)
   return
  }
  const glass=origImg,ctx=glass.getContext('2d')
  const scale=Math.min(1,output.width/glass.width,output.height/glass.height)
  const w=Math.max(1,Math.round(glass.width*scale)),h=Math.max(1,Math.round(glass.height*scale))
  if(backdrop.width!==w||backdrop.height!==h){backdrop.width=w;backdrop.height=h}
  backdrop.dataset.city=mode==='town'?'1':''
  ground(backdrop,camera,null,renderer.getLighting?.())
  if(renderer.gpu)engine.viewport(w,h)
  else if(buffer.width!==w||buffer.height!==h)engine.resize(w,h)
  engine.draw(scene,camera,point,true)
  ctx.setTransform(rear?-1:1,0,0,1,rear?glass.width:0,0)
  ctx.drawImage(backdrop,0,0,glass.width,glass.height)
  ctx.drawImage(buffer,0,buffer.height-h,w,h,0,0,glass.width,glass.height)
  ctx.fillStyle='#52739218';ctx.fillRect(0,0,glass.width,glass.height)
  tex.map.needsUpdate=true
 }
 return (t,driver,point,mode,now=performance.now())=>{
  frustum.setFromProjectionMatrix(projection.multiplyMatrices(driver.projectionMatrix,driver.matrixWorldInverse))
  const cab=t.inside,world=cab.matrixWorld
  const list=t.interiorMirror?[...t.mirrors,t.interiorMirror]:t.mirrors
  const due=list.filter(m=>{
   bounds.center.copy(m.center).applyMatrix4(world);bounds.radius=m.radius
   const visible=frustum.intersectsSphere(bounds)
   if(!visible){m.tex.visible=false;return false}
   const policy=renderer.getMirrorPolicy?.()
   const interval=renderer.gpu?(policy?.mirrorIntervalMs??85):165
   return !m.tex.visible||now-m.fresh>=interval
  }).sort((a,b)=>a.fresh-b.fresh)
  if(!due.length)return
  const visible=cab.visible
  cab.visible=false
  try{
   // Fill newly exposed glass immediately. Stagger subsequent refreshes.
   for(const [i,m] of due.entries()){
    const maxPer=renderer.gpu?(renderer.getMirrorPolicy?.()?.mirrorMaxPerFrame??2):1
    if(i>=maxPer&&m.tex.visible)continue
    capture(m,world,point,mode)
    m.fresh=now;m.tex.visible=true
   }
  }finally{
   cab.visible=visible
   if(renderer.gpu&&typeof renderer.renderMirror!=='function')renderer.viewport(output.width,output.height)
  }
 }
}

// Ground-plane distance thresholds (metres behind rear bumper z=L) matched to the exact
// perspective projection of the reverse camera's green (fy=0.53), yellow (fy=0.66) & red (fy=0.80) guide lines.
export const REVERSE_CAM_ZONES=Object.freeze({green:4.85,yellow:2.80,red:1.87})

// Pure advisory proximity classifier (never enforces automatic braking; driver stops wherever suitable).
export function evaluateReverseProximity(distance){
 if(!(distance>=0)||!Number.isFinite(distance)||distance>REVERSE_CAM_ZONES.yellow){
  return {level:'clear',distance:Number.isFinite(distance)?distance:Infinity}
 }
 if(distance<=REVERSE_CAM_ZONES.red)return {level:'stop',distance}
 return {level:'slow',distance}
}

const _revRay=new T.Raycaster(),_revOrig=V(),_revDir=V(),_revInv=new T.Matrix4(),_revLocalHit=V(),_revZone=new T.Sphere(),_revBox=new T.Sphere()
const _revLanes=[-1.16,-.58,0,.58,1.16],_revHeights=[.45,.95,1.65]

// Scan visible solid 3D obstacles directly behind the rear bumper along the steered reverse path.
// Skips the reversing truck itself, floors/roads, and transparent non-depthWrite decals/particles/markers.
export function scanReverseObstacles(t,scene){
 if(!t?.base||!scene)return {level:'clear',distance:Infinity,side:'center'}
 t.base.updateWorldMatrix(true,false)
 const world=t.base.matrixWorld
 _revInv.copy(world).invert()
 const L=t.L||11.79,inset=.05
 // World-space bounding sphere covering the 4.85 m reverse fan behind the rear bumper for fast spatial culling
 _revZone.center.set(0,1.4,L+2.5).applyMatrix4(world)
 _revZone.radius=4.6
 const targets=[]
 const collect=obj=>{
  if(!obj||!obj.visible||obj===t.root)return
  if(obj.isMesh){
   const ud=obj.userData,m=obj.material
   if(ud?.floor||ud?.roughLink||m?.userData?.street)return
   if(m&&!Array.isArray(m)&&m.transparent&&m.depthWrite===false)return
   const g=obj.geometry
   if(g){
    if(!g.boundingSphere)g.computeBoundingSphere()
    if(g.boundingSphere){
     _revBox.copy(g.boundingSphere).applyMatrix4(obj.matrixWorld)
     if(!_revZone.intersectsSphere(_revBox))return
    }
   }
   targets.push(obj)
   return
  }
  const ch=obj.children
  for(let i=0;i<ch.length;i++)collect(ch[i])
 }
 collect(scene)
 if(!targets.length)return {level:'clear',distance:Infinity,side:'center'}
 const steerDx=Math.max(-1,Math.min(1,t.steer||0))*.22
 _revRay.near=.02
 _revRay.far=REVERSE_CAM_ZONES.green+inset+.15
 let minDist=Infinity,closestX=0
 for(let li=0;li<_revLanes.length;li++){
  const lx=_revLanes[li]
  for(let hi=0;hi<_revHeights.length;hi++){
   const ly=_revHeights[hi]
   _revOrig.set(lx,ly,L-inset).applyMatrix4(world)
   _revDir.set(steerDx,0,1).normalize().transformDirection(world)
   _revRay.set(_revOrig,_revDir)
   const hits=_revRay.intersectObjects(targets,false)
   for(let k=0;k<hits.length;k++){
    const h=hits[k]
    _revLocalHit.copy(h.point).applyMatrix4(_revInv)
    if(_revLocalHit.y<.22||_revLocalHit.y>3.55)continue
    const dist=Math.max(0,h.distance-inset)
    if(dist<minDist){minDist=dist;closestX=lx}
    break
   }
  }
 }
 const res=evaluateReverseProximity(minDist)
 const side=closestX<-.35?'left':closestX>.35?'right':'center'
 return {level:res.level,distance:res.distance,side}
}

// Render Vajra's rear mini reverse camera directly onto the shared navigation tablet / HUD canvas.
// Replaces the entire minimap and telemetry side panel with full-frame rear POV, steering-curved guides & advisory SLOW/STOP signals.
export function createReverseCamRenderer(renderer,scene,output){
 const camera=new T.PerspectiveCamera(64,1,.04,136)
 const backdrop=document.createElement('canvas')
 const buffer=renderer.gpu?output:document.createElement('canvas')
 const engine=renderer.gpu?renderer:stage(buffer,scene)
 let last=-Infinity,lastHbWarn=false
 return (t,targetCanvas,point,mode,cockpit,now=performance.now())=>{
  if(!t?.reverseCam||!t.base||!targetCanvas)return false
  const hbWarnNow=!!(t.handbrake&&(t.handbrakeWarn||0)>0)
  if(hbWarnNow!==lastHbWarn){lastHbWarn=hbWarnNow;last=-Infinity}
  const interval=renderer.gpu?50:120
  if(now-last<interval)return true
  last=now
  const rc=t.reverseCam,ctx=targetCanvas.getContext('2d')
  const CW=targetCanvas.width||520,CH=targetCanvas.height||270
  // Match minimap.js aspect-corrected virtual coordinate space (520x270 on cockpit tablet, 256x256 on square #mini)
  // so text, signal lamps & warning boxes render at true 1:1 proportions on the wide 3D tablet screen!
  const W=cockpit?520:256,H=cockpit?270:256
  const aspect=W/H
  const scale=Math.min(1,output.width/W,output.height/H)
  const w=Math.max(1,Math.round(W*scale)),h=Math.max(1,Math.round(H*scale))
  t.base.updateWorldMatrix(true,false)
  const world=t.base.matrixWorld
  camera.aspect=aspect;camera.fov=rc.fov;camera.updateProjectionMatrix()
  camera.position.copy(rc.eye).applyMatrix4(world)
  camera.up.set(0,1,0).transformDirection(world)
  camera.lookAt(rc.target.clone().applyMatrix4(world))
  camera.updateMatrixWorld()
  if(backdrop.width!==w||backdrop.height!==h){backdrop.width=w;backdrop.height=h}
  backdrop.dataset.city=mode==='town'?'1':''
  ground(backdrop,camera)
  const prevBase=t.base.visible,prevCab=t.inside?.visible,prevWheels=t.wheels?.map(wh=>wh.pivot.visible)
  t.base.visible=true
  if(t.inside)t.inside.visible=true
  if(t.wheels)for(const wh of t.wheels)wh.pivot.visible=true
  try{
   if(renderer.gpu)engine.viewport(w,h)
   else if(buffer.width!==w||buffer.height!==h)engine.resize(w,h)
   engine.draw(scene,camera,point,true)
  }finally{
   t.base.visible=prevBase
   if(t.inside)t.inside.visible=prevCab
   if(t.wheels&&prevWheels)t.wheels.forEach((wh,i)=>{wh.pivot.visible=prevWheels[i]})
   if(renderer.gpu)renderer.viewport(output.width,output.height)
  }
  // Scan real 3D scene obstacles behind rear bumper (advisory only — never alters truck brakes or throttle)
  const prox=scanReverseObstacles(t,scene)
  t.reverseProximity=prox
  const isSlow=prox.level==='slow',isStop=prox.level==='stop'
  const blink=Math.sin(now*(isStop?.018:.009))>=0
  // Draw horizontally mirrored backup camera view across the ENTIRE tablet surface
  ctx.save()
  ctx.setTransform(-1,0,0,1,CW,0)
  ctx.drawImage(backdrop,0,0,CW,CH)
  ctx.drawImage(buffer,0,buffer.height-h,w,h,0,0,CW,CH)
  ctx.restore()
  // Aspect-corrected un-mirrored camera HUD overlay (circles stay round & warning text fits cleanly inside box!)
  ctx.save()
  ctx.setTransform(CW/W,0,0,CH/H,0,0)
  const sCurve=Math.max(-1,Math.min(1,t.steer||0))*W*.14
  const laneX=(y)=>W*.5+sCurve*Math.pow((H-y)/(H*.48),2)
  const fillZone=(y0,y1,w0,w1,fillCol)=>{
   const cx0=laneX(y0),cx1=laneX(y1)
   ctx.fillStyle=fillCol
   ctx.beginPath()
   ctx.moveTo(cx0-w0,y0);ctx.lineTo(cx1-w1,y1);ctx.lineTo(cx1+w1,y1);ctx.lineTo(cx0+w0,y0)
   ctx.closePath();ctx.fill()
  }
  // Translucent active zone tint when an obstacle enters the yellow or red line
  if(isSlow)fillZone(H*.80,H*.66,W*.31,W*.23,blink?'rgba(251,191,36,0.26)':'rgba(251,191,36,0.12)')
  if(isStop)fillZone(H*.96,H*.80,W*.40,W*.31,blink?'rgba(239,68,68,0.34)':'rgba(239,68,68,0.16)')
  const guide=(y0,y1,w0,w1,col,lw)=>{
   const cx0=laneX(y0),cx1=laneX(y1)
   ctx.strokeStyle=col;ctx.lineWidth=lw
   for(const s of [-1,1]){
    ctx.beginPath();ctx.moveTo(cx0+s*w0,y0);ctx.lineTo(cx1+s*w1,y1);ctx.stroke()
   }
  }
  const lw=cockpit?3.2:2.4
  // Dynamic green (far <=4.85m), yellow (SLOW <=2.80m) and red (STOP <=1.87m) trajectory lanes curving with steering
  guide(H*.66,H*.53,W*.23,W*.16,'#22c55e',lw)
  guide(H*.80,H*.66,W*.31,W*.23,isSlow&&blink?'#fde047':'#fbbf24',isSlow?lw*1.65:lw*1.15)
  guide(H*.96,H*.80,W*.40,W*.31,isStop&&blink?'#ff453a':'#ef4444',isStop?lw*1.85:lw*1.3)
  // Horizontal distance bar ticks
  for(const [fy,wFrac,col,mult] of [[.53,.16,'#22c55e',.9],[.66,.23,isSlow&&blink?'#fde047':'#fbbf24',isSlow?1.55:.9],[.80,.31,isStop&&blink?'#ff453a':'#ef4444',isStop?1.75:.9]]){
   const y=H*fy,cx=laneX(y)
   ctx.strokeStyle=col;ctx.lineWidth=lw*mult
   ctx.beginPath();ctx.moveTo(cx-W*wFrac,y);ctx.lineTo(cx+W*wFrac,y);ctx.stroke()
  }
  // Minimal dark top status strip with round signal indicator lamp (no minimap or telemetry side panel!)
  const barH=cockpit?34:30
  ctx.fillStyle='rgba(8,16,22,0.82)';ctx.fillRect(0,0,W,barH)
  const lampCol=isStop?(blink?'#ff3b30':'#7f1d1d'):isSlow?(blink?'#fde047':'#92400e'):'#22c55e'
  ctx.fillStyle=lampCol;ctx.beginPath();ctx.arc(18,barH*.5,6.5,0,Math.PI*2);ctx.fill()
  ctx.fillStyle='#f8fbff';ctx.textBaseline='middle';ctx.textAlign='left'
  ctx.font=`bold ${cockpit?16:12}px Arial`
  ctx.fillText('REVERSE CAM',32,barH*.52)
  const rBoxW=cockpit?36:28,rBoxH=barH-10,rBoxX=W-rBoxW-8
  if(Number.isFinite(prox.distance)&&prox.distance<=REVERSE_CAM_ZONES.green){
   ctx.fillStyle=isStop?'#fca5a5':isSlow?'#fde047':'#86efac'
   ctx.textAlign='right'
   ctx.font=`bold ${cockpit?16:12}px Arial`
   ctx.fillText(prox.distance.toFixed(1)+' m',rBoxX-10,barH*.52)
  }
  ctx.fillStyle=isStop?'#ef4444':isSlow?'#f59e0b':'#ef4444'
  ctx.fillRect(rBoxX,5,rBoxW,rBoxH)
  ctx.fillStyle='#ffffff';ctx.textAlign='center'
  ctx.font=`bold ${cockpit?17:13}px Arial`
  ctx.fillText('R',rBoxX+rBoxW*.5,barH*.52)
  // Auto-sized advisory warning box with clean padding between text and twin round signal lamps
  if(isSlow||isStop){
   const bH=cockpit?42:32
   const fontPx=cockpit?18:13
   const sideTag=prox.side==='left'?' ◄':prox.side==='right'?' ►':''
   const labelTxt=(isStop?'STOP':'SLOW')+' · '+prox.distance.toFixed(1)+' m'+sideTag
   ctx.font=`bold ${fontPx}px Arial`
   const measW=(ctx.measureText?ctx.measureText(labelTxt).width:labelTxt.length*fontPx*.62)||140
   const rLamp=bH*.20,lampMargin=bH*.48,innerPad=rLamp+(cockpit?12:9)
   const bW=Math.round(Math.min(W*.90,Math.max(cockpit?252:190,measW+(lampMargin+innerPad)*2)))
   const bX=Math.round((W-bW)*.5),bY=barH+10
   const mainCol=isStop?'#ef4444':'#fbbf24'
   const glowCol=isStop?'#ff453a':'#fde047'
   const darkBg=isStop?'rgba(72,10,10,0.90)':'rgba(66,44,4,0.90)'
   ctx.fillStyle=darkBg;ctx.fillRect(bX,bY,bW,bH)
   ctx.strokeStyle=blink?glowCol:mainCol;ctx.lineWidth=cockpit?2.5:2;ctx.strokeRect(bX,bY,bW,bH)
   // Twin round flashing signal lamps cleanly flanking the text (zero overlap!)
   for(const lx of [bX+lampMargin,bX+bW-lampMargin]){
    ctx.fillStyle=blink?glowCol:'rgba(255,255,255,0.18)'
    ctx.beginPath();ctx.arc(lx,bY+bH*.5,rLamp,0,Math.PI*2);ctx.fill()
    ctx.strokeStyle=mainCol;ctx.lineWidth=1.8
    ctx.beginPath();ctx.arc(lx,bY+bH*.5,rLamp+2.5,0,Math.PI*2);ctx.stroke()
   }
   ctx.fillStyle=isStop?'#ffffff':'#fef08a'
   ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.fillText(labelTxt,W*.5,bY+bH*.52,bW-(lampMargin+rLamp+8)*2)
  }
  // Handbrake engaged acceleration warning (cleanly positioned near lower-center below obstacle banner)
  if(hbWarnNow){
   const hbBlink=Math.sin(now*.014)>=0
   const hbH=cockpit?40:34,hbW=cockpit?366:228
   const hbX=Math.round((W-hbW)*.5),hbY=H-hbH-10
   ctx.fillStyle='rgba(58,8,10,0.92)';ctx.fillRect(hbX,hbY,hbW,hbH)
   ctx.strokeStyle=hbBlink?'#ff3b30':'#fbbf24';ctx.lineWidth=cockpit?2.5:2;ctx.strokeRect(hbX,hbY,hbW,hbH)
   const cr=hbH*.28,cx=hbX+hbH*.52,cy=hbY+hbH*.5
   ctx.fillStyle=hbBlink?'#ef4444':'#991b1b';ctx.beginPath();ctx.arc(cx,cy,cr,0,Math.PI*2);ctx.fill()
   ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.font=`bold ${cockpit?14:11}px Arial`;ctx.fillText('P',cx,cy+1)
   ctx.fillStyle='#fef08a';ctx.textAlign='left'
   ctx.font=`bold ${cockpit?16:12}px Arial`
   ctx.fillText(cockpit?'DISABLE HANDBRAKE · PRESS Y':'DISABLE HANDBRAKE (Y)',hbX+hbH*.96,cy+1,hbW-hbH*1.12)
  }
  const frameCol=(isStop||hbWarnNow)?(blink?'#ff3b30':'#b91c1c'):isSlow?(blink?'#fde047':'#d97706'):'#2a4557'
  ctx.strokeStyle=frameCol;ctx.lineWidth=(isStop||isSlow||hbWarnNow)?4:2;ctx.strokeRect(1,1,W-2,H-2)
  ctx.restore()
  return true
 }
}
