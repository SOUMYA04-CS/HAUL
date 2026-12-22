// Mounts, optics and individual blind-spot views in suspended cab coordinates.
import {T,V,mat,mesh,group,box,line,black,both,canvas} from './parts.js'
import {ground,stage} from './render.js'

const silver=mat(0xbcd2df,.09,.76)
const optics={
 rear:{fov:57,size:288,target:s=>V(s*2.52,1.3,7.3)},
 wide:{fov:84,size:168,target:s=>V(s*2.89,.32,4.12)},
 kerb:{fov:54,size:224,target:s=>V(s*2.3,0,1.65)},
 front:{fov:76,size:256,target:()=>V(-1.15,0,-1.45)}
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
 if(kind==='front')eye.set(.72,eye.y,-.16)
 else eye.x=s*Math.max(1.51,Math.abs(eye.x))
 t.mirrors.push({kind,s,center,radius,tex,eye,target:target(s),fov,fresh:-Infinity})
}

export function auxiliaryMirrors(t,skin){
 for(const s of both){
  // Roof rail and short stalk put the kerb lens well above and aft of the main mirror stack.
  const isEicher=!t.v
  const z=isEicher?(s>0?1.15:1.22):(s>0?.961:1.035)
  const width=isEicher?(s>0?.19:.24):(s>0?.17:.328)
  const height=isEicher?.118:.16
  const rail=isEicher?3.145:2.989
  const outX=isEicher?1.37:1.496
  const dropY=isEicher?3.04:2.78
  const podY=isEicher?2.99:2.742
  box(skin,black,s*1.185,rail,z,.11,.085,.12,.024)
  line(skin,black,[s*1.20,rail+.003,z],[s*outX,rail-.012,z],.019)
  line(skin,black,[s*outX,rail-.006,z],[s*outX,dropY,z],.017)
  const mount=group(skin,s*(outX-.015),podY,z)
  mount.rotation.set(isEicher?.36:.22,-s*(s>0?.82:1.15),0,'YXZ')
  box(mount,black,0,0,0,width,height,.068,.026)
  addMirror(t,mount,s,'kerb',width-.024,height-.024,.037)
 }
 if(!t.v){
  // Keep the cross-view mirror clear of the Eicher’s right A-pillar.
  const front=group(skin,.71,2.814,.115)
  front.rotation.set(.18,-.15,0,'YXZ')
  box(front,black,0,0,0,.354,.171,.068,.026)
  for(const x of [.64,.78]){
   line(skin,black,[x,3.15,.34],[x,3.09,.091],.014)
   line(skin,black,[x,3.09,.091],[x,2.888,.104],.014)
  }
  addMirror(t,front,0,'front',.327,.144,.038)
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
 function capture(m,world,point,mode){
  const {tex,kind}=m,glass=tex.map.image,ctx=glass.getContext('2d')
  const scale=Math.min(1,output.width/glass.width,output.height/glass.height)
  const w=Math.max(1,Math.round(glass.width*scale)),h=Math.max(1,Math.round(glass.height*scale))
  const rear=kind==='rear'||kind==='wide'
  camera.aspect=w/h;camera.fov=m.fov;camera.updateProjectionMatrix()
  camera.position.copy(m.eye).applyMatrix4(world)
  // Keep the nose at the top in downward views and the horizon level in rear views.
  camera.up.set(0,rear?1:0,rear?0:-1).transformDirection(world)
  camera.lookAt(m.target.clone().applyMatrix4(world))
  camera.updateMatrixWorld()
  if(backdrop.width!==w||backdrop.height!==h){backdrop.width=w;backdrop.height=h}
  backdrop.dataset.city=mode==='town'?'1':''
  ground(backdrop,camera)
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
  const due=t.mirrors.filter(m=>{
   bounds.center.copy(m.center).applyMatrix4(world);bounds.radius=m.radius
   const visible=frustum.intersectsSphere(bounds)
   if(!visible){m.tex.visible=false;return false}
   return !m.tex.visible||now-m.fresh>=(renderer.gpu?85:165)
  }).sort((a,b)=>a.fresh-b.fresh)
  if(!due.length)return
  const visible=cab.visible
  cab.visible=false
  try{
   // Fill newly exposed glass immediately. Stagger subsequent refreshes.
   for(const [i,m] of due.entries()){
    if(i>=(renderer.gpu?2:1)&&m.tex.visible)continue
    capture(m,world,point,mode)
    m.fresh=now;m.tex.visible=true
   }
  }finally{
   cab.visible=visible
   if(renderer.gpu)renderer.viewport(output.width,output.height)
  }
 }
}
