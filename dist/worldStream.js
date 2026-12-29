// Stage 2: World Streaming, Hysteresis LOD, GPU Instancing & Real Performance Benchmark Monitor
// Works identically across ALL 7 camera modes (anchors detail LOD to active camera and preload/safety to player truck).
import {T,group,mat} from './parts.js'

const {floor,hypot,min,max,sin,cos}=Math

export const STREAM_CONFIG=Object.freeze({
 chunkSize:200,
 detailLoadDist:180,     // High-detail LOD0 within 180 m of active camera
 detailUnloadDist:215,   // 35 m hysteresis prevents pop-in while turning/switching cameras
 preloadDist:285,        // Preload nearby chunks within 285 m of player or camera
 unloadDist:355,         // Safe unload & GPU disposal beyond 355 m (70 m hysteresis)
 roadVisibleDist:430,    // Road surface strips stay visible well ahead of truck & camera
 farLandmarkDist:520,    // Tall Bardhaman skyline landmarks stay visible out to fog edge
 maxBuildsPerFrame:3     // Amortize chunk construction to prevent frame spikes
})

function disposeGroup(g){
 if(!g)return
 g.traverse(o=>{
  if(o.isMesh&&o.geometry&&!o.userData?.sharedGeo){
   o.geometry.dispose()
  }
 })
}

export function createWorldStreamer(root,gpu=true){
 const chunks=new Map()      // key -> {cx,cz,x,z,specs[],loaded,detail,lod0,lod1,far}
 const roadChunks=[]         // {x,z,span,obj} — permanent road/bridge strips (never disposed!)
 const farLandmarks=[]       // {x,z,obj} — tall skyline landmarks visible out to farLandmarkDist
 const frustum=new T.Frustum(),projScreen=new T.Matrix4(),sphere=new T.Sphere()
 const scale=gpu?1:.72
 const detailIn=STREAM_CONFIG.detailLoadDist*scale
 const detailOut=STREAM_CONFIG.detailUnloadDist*scale
 const preDist=STREAM_CONFIG.preloadDist*scale
 const unlDist=STREAM_CONFIG.unloadDist*scale
 const roadDist=STREAM_CONFIG.roadVisibleDist*scale
 const farDist=STREAM_CONFIG.farLandmarkDist*scale

 function getChunk(x,z){
  const cs=STREAM_CONFIG.chunkSize
  const cx=floor(x/cs),cz=floor(z/cs)
  const key=cx+65536*cz
  let ch=chunks.get(key)
  if(!ch){
   ch={key,cx,cz,x:(cx+.5)*cs,z:(cz+.5)*cs,specs:[],loaded:false,detail:false,lod0:null,lod1:null}
   chunks.set(key,ch)
  }
  return ch
 }

 function registerChunkItem(x,z,buildLod0,buildLod1=null){
  const ch=getChunk(x,z)
  ch.specs.push({buildLod0,buildLod1})
 }

 function registerRoadStrip(x,z,span,obj){
  roadChunks.push({x,z,span:span||60,obj})
 }

 function registerLandmark(x,z,obj,radius=60){
  farLandmarks.push({x,z,radius,obj})
 }

 function buildChunk(ch){
  if(ch.loaded)return
  ch.lod0=group(root)
  ch.lod0.name=`chunk_${ch.cx}_${ch.cz}_lod0`
  ch.lod1=group(root)
  ch.lod1.name=`chunk_${ch.cx}_${ch.cz}_lod1`
  for(const sp of ch.specs){
   if(sp.buildLod0)sp.buildLod0(ch.lod0)
   if(sp.buildLod1)sp.buildLod1(ch.lod1)
  }
  ch.loaded=true
 }

 function unloadChunk(ch){
  if(!ch.loaded)return
  if(ch.lod0){root.remove(ch.lod0);disposeGroup(ch.lod0);ch.lod0=null}
  if(ch.lod1){root.remove(ch.lod1);disposeGroup(ch.lod1);ch.lod1=null}
  ch.loaded=false;ch.detail=false
 }

 let lastStats={totalChunks:0,loadedChunks:0,detailChunks:0,visibleRoads:0,visibleLandmarks:0}

 function update(truckPos,cam=null,immediate=false){
  const tx=truckPos?.x||0,tz=truckPos?.z||0
  const cx=cam?.position?.x??tx,cz=cam?.position?.z??tz
  const hasFrustum=!!(cam&&cam.projectionMatrix&&cam.matrixWorldInverse)
  if(hasFrustum){
   projScreen.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
   frustum.setFromProjectionMatrix(projScreen)
  }

  let builtThisFrame=0,loadedCount=0,detailCount=0,visRoads=0,visLand=0
  const maxBuild=immediate?999:STREAM_CONFIG.maxBuildsPerFrame

  const isAerial=!!(cam&&cam.far>1000)
  const effRoadDist=isAerial?max(roadDist,1600):roadDist
  const effFarDist=isAerial?max(farDist,1800):farDist

  // 1. Road strips: ALWAYS keep current road & nearby driving/aerial hover envelope visible
  for(const rc of roadChunks){
   const dt=hypot(tx-rc.x,tz-rc.z),dc=hypot(cx-rc.x,cz-rc.z)
   const near=min(dt,dc)<effRoadDist+rc.span
   let vis=near
   if(vis&&hasFrustum&&min(dt,dc)>95){
    sphere.center.set(rc.x,2,rc.z);sphere.radius=rc.span+28
    vis=frustum.intersectsSphere(sphere)
   }
   rc.obj.visible=vis
   if(vis)visRoads++
  }

  // 2. Tall skyline landmarks: visible out to farLandmarkDist with frustum culling
  for(const lm of farLandmarks){
   const dt=hypot(tx-lm.x,tz-lm.z),dc=hypot(cx-lm.x,cz-lm.z)
   let vis=min(dt,dc)<effFarDist+lm.radius
   if(vis&&hasFrustum&&min(dt,dc)>75){
    sphere.center.set(lm.x,8,lm.z);sphere.radius=lm.radius+35
    vis=frustum.intersectsSphere(sphere)
   }
   lm.obj.visible=vis
   if(vis)visLand++
  }

  // 3. Dynamic 200 m x 200 m streaming chunks with hysteresis & LOD0/LOD1 switching
  for(const ch of chunks.values()){
   const dt=hypot(tx-ch.x,tz-ch.z),dc=hypot(cx-ch.x,cz-ch.z)
   const dMin=min(dt,dc)
   if(!ch.loaded){
    if(dMin<=preDist&&builtThisFrame<maxBuild){
     buildChunk(ch)
     builtThisFrame++
    }else continue
   }else if(dt>unlDist&&dc>unlDist){
    unloadChunk(ch)
    continue
   }
   loadedCount++
   // Hysteresis detail switch anchored to ACTIVE CAMERA (works across Orbit/Chase/Cockpit/Hood/Bumper/Cinematic!)
   if(!ch.detail&&dc<=detailIn)ch.detail=true
   else if(ch.detail&&dc>=detailOut)ch.detail=false

   let inView=true
   if(hasFrustum&&dMin>150){
    sphere.center.set(ch.x,8,ch.z);sphere.radius=155
    inView=frustum.intersectsSphere(sphere)
   }
   if(ch.lod0)ch.lod0.visible=inView&&ch.detail
   if(ch.lod1)ch.lod1.visible=inView&&!ch.detail
   if(inView&&ch.detail)detailCount++
  }

  lastStats={
   totalChunks:chunks.size,
   loadedChunks:loadedCount,
   detailChunks:detailCount,
   visibleRoads:visRoads,
   visibleLandmarks:visLand
  }
  return lastStats
 }

 return {
  registerChunkItem,
  registerRoadStrip,
  registerLandmark,
  update,
  getStats:()=>({...lastStats}),
  dispose:()=>{for(const ch of chunks.values())unloadChunk(ch)}
 }
}

// GPU-Instanced repeated asset pools (trees, streetlights, highway barriers & rail masts)
// Renders thousands of roadside props across the 5.2 km x 3.7 km map in just 6 total draw calls!
export function createInstancedProps(root){
 const trees=[],lamps=[],posts=[]
 const dummy=new T.Object3D()
 let built=false,lampHeadMat=null
 const meshes=[]

 function addTree(x,z,h=6,y=0,tint=0){trees.push({x,y,z,h,tint})}
 function addLamp(x,z,yaw=0,y=0){lamps.push({x,y,z,yaw})}
 function addPost(x,z,yaw=0,y=0,kind=0){posts.push({x,y,z,yaw,kind})}

 function build(){
  if(built)return meshes
  built=true

  // 1. Instanced Trees (2 draw calls total: trunk + canopy)
  if(trees.length){
   const trunkGeo=new T.CylinderGeometry(.14,.24,1,6)
   trunkGeo.translate(0,.5,0)
   const trunkMat=mat(0x69503b,.88,.02)
   const crownGeo=new T.DodecahedronGeometry(1,0)
   const crownMat=mat(0xffffff,.84,.02)
   const trunkInst=new T.InstancedMesh(trunkGeo,trunkMat,trees.length)
   const crownInst=new T.InstancedMesh(crownGeo,crownMat,trees.length)
   trunkInst.name='Instanced tree trunks';crownInst.name='Instanced tree crowns'
   trunkInst.castShadow=trunkInst.receiveShadow=false
   crownInst.castShadow=true;crownInst.receiveShadow=true
   trunkInst.frustumCulled=false;crownInst.frustumCulled=false
   const col=new T.Color(),pal=[0x446a34,0x587f38,0x3a612d,0x67883b]
   for(let i=0;i<trees.length;i++){
    const t=trees[i]
    dummy.position.set(t.x,t.y,t.z)
    dummy.rotation.set(0,(i*1.7)%6.28,0)
    dummy.scale.set(1,t.h*.66,1)
    dummy.updateMatrix()
    trunkInst.setMatrixAt(i,dummy.matrix)

    dummy.position.set(t.x,t.y+t.h*.74,t.z)
    dummy.scale.set(t.h*.34,t.h*.36,t.h*.34)
    dummy.updateMatrix()
    crownInst.setMatrixAt(i,dummy.matrix)
    col.setHex(pal[Math.abs(t.tint|i)%pal.length])
    crownInst.setColorAt(i,col)
   }
   trunkInst.instanceMatrix.needsUpdate=true
   crownInst.instanceMatrix.needsUpdate=true
   if(crownInst.instanceColor)crownInst.instanceColor.needsUpdate=true
   root.add(trunkInst,crownInst)
   meshes.push(trunkInst,crownInst)
  }

  // 2. Instanced Streetlights (2 draw calls total: pole + night-glowing LED head)
  if(lamps.length){
   const poleGeo=new T.CylinderGeometry(.09,.13,1,6)
   poleGeo.translate(0,.5,0)
   const poleMat=mat(0x4b5864,.55,.45)
   const headGeo=new T.BoxGeometry(.95,.18,.34)
   lampHeadMat=mat(0xeef5ff,.25,.1,{emissive:0xffdfa6,emissiveIntensity:0})
   const poleInst=new T.InstancedMesh(poleGeo,poleMat,lamps.length)
   const headInst=new T.InstancedMesh(headGeo,lampHeadMat,lamps.length)
   poleInst.name='Instanced streetlight poles';headInst.name='Instanced streetlight heads'
   poleInst.frustumCulled=false;headInst.frustumCulled=false
   for(let i=0;i<lamps.length;i++){
    const l=lamps[i]
    dummy.position.set(l.x,l.y,l.z)
    dummy.rotation.set(0,l.yaw,0)
    dummy.scale.set(1,7.4,1)
    dummy.updateMatrix()
    poleInst.setMatrixAt(i,dummy.matrix)

    dummy.position.set(l.x+cos(l.yaw)*.45,l.y+7.35,l.z-sin(l.yaw)*.45)
    dummy.rotation.set(0,l.yaw,0)
    dummy.scale.set(1,1,1)
    dummy.updateMatrix()
    headInst.setMatrixAt(i,dummy.matrix)
   }
   poleInst.instanceMatrix.needsUpdate=true
   headInst.instanceMatrix.needsUpdate=true
   root.add(poleInst,headInst)
   meshes.push(poleInst,headInst)
  }

  // 3. Instanced Highway Guardrail / Railway Catenary Posts (1 draw call total)
  if(posts.length){
   const postGeo=new T.BoxGeometry(.18,1,.22)
   postGeo.translate(0,.5,0)
   const postMat=mat(0xffffff,.62,.32)
   const postInst=new T.InstancedMesh(postGeo,postMat,posts.length)
   postInst.name='Instanced roadside posts'
   postInst.frustumCulled=false
   const col=new T.Color()
   for(let i=0;i<posts.length;i++){
    const p=posts[i]
    dummy.position.set(p.x,p.y,p.z)
    dummy.rotation.set(0,p.yaw,0)
    if(p.kind===1){
     // Tall steel railway OHE catenary mast
     dummy.scale.set(1.4,6.4,1.2);col.setHex(0x556470)
    }else{
     // White/yellow highway roadside bollard / barrier post
     dummy.scale.set(1,.95,1);col.setHex(i%2?0xf2eee2:0xffbd30)
    }
    dummy.updateMatrix()
    postInst.setMatrixAt(i,dummy.matrix)
    postInst.setColorAt(i,col)
   }
   postInst.instanceMatrix.needsUpdate=true
   if(postInst.instanceColor)postInst.instanceColor.needsUpdate=true
   root.add(postInst)
   meshes.push(postInst)
  }
  return meshes
 }

 // Automatically illuminate instanced streetlights during Evening/Dusk/Night!
 function setNightGlow(sunAlpha=1){
  if(!lampHeadMat)return
  const night=max(0,min(1,1-sunAlpha*1.15))
  lampHeadMat.emissiveIntensity=night*2.2
 }

 return {
  addTree,addLamp,addPost,build,setNightGlow,
  getCounts:()=>({trees:trees.length,lamps:lamps.length,posts:posts.length,drawCalls:meshes.length})
 }
}
