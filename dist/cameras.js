// Stage 1: Scalable Camera Architecture
// Preserves original indices (0: Orbit, 1: Chase, 2: Cockpit) and controls,
// while providing Chase close (3), Hood (4), Bumper (5), and Cinematic (6)
// with smooth transitions and mode-appropriate near-plane clipping.
import {T,V,pi} from './parts.js'
import {holdCamera} from './garage.js'
import {cockpitFrame} from './minimap.js'
import {EICHER_COCKPIT_DZ,clamp} from './physics.js'

const {max,min,abs,sin,cos,atan,tan}=Math

export const CAMERA_MODES=Object.freeze([
 Object.freeze({id:0,key:'orbit',label:'Orbit',exterior:true,interior:false,near:.15,far:520,allowZoom:true,allowOrbit:true,garageClamp:true}),
 Object.freeze({id:1,key:'chase',label:'Chase',exterior:true,interior:false,near:.15,far:520,allowZoom:true,allowOrbit:true,garageClamp:true}),
 Object.freeze({id:2,key:'cockpit',label:'Cockpit',exterior:false,interior:true,near:.025,far:500,allowZoom:false,allowOrbit:false,garageClamp:false}),
 Object.freeze({id:3,key:'chaseClose',label:'Chase close',exterior:true,interior:false,near:.15,far:520,allowZoom:true,allowOrbit:true,garageClamp:true}),
 Object.freeze({id:4,key:'hood',label:'Hood',exterior:true,interior:false,near:.08,far:520,allowZoom:false,allowOrbit:false,garageClamp:false}),
 Object.freeze({id:5,key:'bumper',label:'Bumper',exterior:true,interior:false,near:.08,far:520,allowZoom:false,allowOrbit:false,garageClamp:false}),
 Object.freeze({id:6,key:'cinematic',label:'Cinematic',exterior:true,interior:false,near:.15,far:520,allowZoom:true,allowOrbit:true,garageClamp:true}),
 Object.freeze({id:7,key:'hover',label:'Hover',exterior:true,interior:false,freeFly:true,near:.35,far:2400,allowZoom:true,allowOrbit:false,garageClamp:false})
])

export const CAMERA_COUNT=CAMERA_MODES.length
export const getCameraMode=id=>CAMERA_MODES[((id|0)%CAMERA_COUNT+CAMERA_COUNT)%CAMERA_COUNT]
export const getCameraLabel=id=>getCameraMode(id).label
export const isInteriorCamera=id=>!!getCameraMode(id).interior
export const isHoverCamera=id=>!!getCameraMode(id).freeFly

export function createCameraRig(){
 const tmpCam=new T.PerspectiveCamera(34,1,.025,2400)
 const fromPos=new T.Vector3(),fromQuat=new T.Quaternion()
 const tgtPos=new T.Vector3(),tgtQuat=new T.Quaternion()
 let fromFov=42,transTime=1,transDur=.32,hasPrev=false,cineTime=0

 function orientTmp(point,distance,az,el,fov,aspect){
  tmpCam.aspect=aspect;tmpCam.fov=fov;tmpCam.updateProjectionMatrix()
  tmpCam.position.copy(point).add(V(sin(az)*cos(el),sin(el),cos(az)*cos(el)).multiplyScalar(distance))
  tmpCam.lookAt(point);tmpCam.updateMatrixWorld()
  tgtPos.copy(tmpCam.position);tgtQuat.copy(tmpCam.quaternion)
  return fov
 }

 return {
  beginTransition(camera,nextMode,prevMode,instant=false){
   if(instant||!hasPrev||!camera){transTime=1;transDur=.001;return}
   fromPos.copy(camera.position)
   fromQuat.copy(camera.quaternion)
   fromFov=camera.fov
   // Cut cleanly when crossing exterior <-> interior so camera never flies through the cargo bed or seat
   if(isInteriorCamera(nextMode)!==isInteriorCamera(prevMode)){transTime=1;transDur=.001;return}
   transDur=.32
   transTime=0
  },
  isTransitioning(){return transTime<1},
  resetCinematic(){cineTime=0},
  apply(camera,ctx){
   const {t,trucks,mode,camMode,aspect,pan,alt,zoom,wide,head,tilt,hover,dt,center,fit,innerHeight}=ctx
   const spec=getCameraMode(camMode)
   if(camMode===6)cineTime+=(dt||0)

   // Update near/far clipping plane per mode (tight 0.025m inside cab, 0.15m exterior for 6x sharper depth buffer)
   if(camera.near!==spec.near||camera.far!==spec.far){
    camera.near=spec.near;camera.far=spec.far
   }

   let targetFov=42
   const point=center(t)
   const speedMs=abs(t.speed||0),speedFov=mode==='town'?min(7,speedMs*.25):0

   if(camMode===2){
    // Driver cockpit (exact calibrated ergonomics & head-look preserved)
    const framing=cockpitFrame(aspect,mode==='town')
    targetFov=framing.fov
    t.inside.updateWorldMatrix(true,false)
    tmpCam.position.set(
     .598,
     2.704+(t.seatY||0)+t.heave*.2+(t.ride?t.ride.eye-t.ride.cab:0),
     1.809+(t.v?0:EICHER_COCKPIT_DZ)+(t.seatZ||0)+t.neck*.71
    ).applyMatrix4(t.inside.matrixWorld)
    tmpCam.quaternion.setFromRotationMatrix(t.inside.matrixWorld)
    tmpCam.rotateY(head+framing.yaw);tmpCam.rotateX(-.358+tilt+t.neck*.55)
    tgtPos.copy(tmpCam.position);tgtQuat.copy(tmpCam.quaternion)
   }else if(camMode===3){
    // Closer exterior chase camera — cleanly behind rear tailgate (zero cargo-canopy clipping)
    const aim=center(t,2.22,t.L*.62)
    const dist=(t.L*.40+(aspect<.8?5.6:4.2))*zoom
    targetFov=orientTmp(aim,dist,t.yaw+pan,alt,(aspect<.8?66:56)+speedFov,aspect)
   }else if(camMode===4){
    // Hood / Cowl camera — mounted cleanly ahead of windshield base with unobstructed road view
    targetFov=(aspect<.8?68:56)+speedFov
    t.inside.updateWorldMatrix(true,false)
    tmpCam.position.set(0,t.v?2.18:2.12,t.v?-.08:-.06).applyMatrix4(t.inside.matrixWorld)
    tmpCam.quaternion.setFromRotationMatrix(t.inside.matrixWorld)
    tmpCam.rotateY(clamp(head,-.9,.9));tmpCam.rotateX(-.065+clamp(tilt,-.22,.22))
    tgtPos.copy(tmpCam.position);tgtQuat.copy(tmpCam.quaternion)
   }else if(camMode===5){
    // Bumper camera — cleanly ahead of front bumper & plate for tight clearances & speed feel
    targetFov=(aspect<.8?70:60)+speedFov
    t.root.updateMatrixWorld(true)
    const noseZ=-t.rear-(t.v?.26:.20)
    tmpCam.position.set(0,t.v?.94:.86,noseZ).applyMatrix4(t.root.matrixWorld)
    tmpCam.quaternion.setFromRotationMatrix(t.root.matrixWorld)
    tmpCam.rotateY(clamp(head,-.65,.65));tmpCam.rotateX(-.03+clamp(tilt,-.16,.16))
    tgtPos.copy(tmpCam.position);tgtQuat.copy(tmpCam.quaternion)
   }else if(camMode===6){
    // Cinematic camera — smooth drifting hero orbit that tracks speed and gentle height variation
    const speed=abs(t.speed||0)
    const driftAz=sin(cineTime*.24)*.55+pan
    const driftEl=clamp(alt+.05*sin(cineTime*.37),.08,.62)
    const aim=center(t,1.92,t.L*.46)
    const dist=(t.L*.68+(aspect<.8?6.2:4.6)+min(2.6,speed*.12))*zoom
    targetFov=orientTmp(aim,dist,t.yaw+pi+driftAz,driftEl,aspect<.8?54:40,aspect)
    tgtPos.y=max(tgtPos.y,.45)
   }else if(camMode===7){
    // Hover camera — free-flying aerial inspection camera decoupled from the truck
    const hx=hover?.x??(t.x||0)
    const hy=max(2.2,hover?.y??max(36,(t.roadY||0)+36))
    const hz=hover?.z??((t.z||0)+42)
    const hyaw=hover?.yaw??(t.yaw||0)
    const hpitch=clamp(hover?.pitch??-.62,-1.52,.45)
    targetFov=aspect<.8?66:58
    tmpCam.aspect=aspect;tmpCam.fov=targetFov;tmpCam.updateProjectionMatrix()
    tmpCam.position.set(hx,hy,hz)
    tmpCam.rotation.set(hpitch,hyaw,0,'YXZ')
    tmpCam.updateMatrixWorld()
    tgtPos.copy(tmpCam.position);tgtQuat.copy(tmpCam.quaternion)
   }else if(camMode===0&&t.ignition!=='running'&&aspect<.9){
    targetFov=orientTmp(center(t,2.4,t.rear-7),20*zoom,t.yaw+pan-.26,alt,66,aspect)
   }else if(camMode===0&&t.ignition!=='running'){
    const aim=center(t,3.01,t.rear-8.5)
    targetFov=orientTmp(aim,max(15.4,18.5/aspect)*zoom,t.yaw+pan,alt,42,aspect)
   }else if(camMode===1&&mode!=='flat'){
    const aim=center(t,2.06,t.L*.56)
    const dist=(t.L*.49+(aspect<.8?8.6:6.8))*zoom
    targetFov=orientTmp(aim,dist,t.yaw+pan,alt,(aspect<.8?67:57)+speedFov,aspect)
   }else if(camMode===1){
    const a=t.yaw+pan,look=center(t,2.134,t.L-1.04)
    const dist=clamp(6.15/aspect,6.4,11.2)*zoom
    targetFov=orientTmp(look,dist,a,alt,aspect>1?61:66,aspect)
   }else{
    const portrait=aspect<.86,stack=portrait&&wide,a=pan+t.yaw-(stack?1.34:0),elevation=alt+(stack?.253:0)
    const {point:p,dist}=fit(wide?trucks:[t],aspect,a,elevation,wide?27:32,wide?.897:mode==='flat'?.791:.647,portrait?.506:innerHeight<540?.62:.579)
    let d=max(dist*zoom,(.23-p.y)/(sin(alt)||.01))
    if(alt<0)d=dist*zoom
    if(mode!=='flat'){
     if(!portrait)p.add(V(-cos(a),0,sin(a)).multiplyScalar(.095*d*tan(16*pi/180)*aspect))
    }else p.y-=(portrait?.155:innerHeight<540?.035:.047)*d*tan((wide?27:32)*pi/360)
    const orbitFov=(wide?27:32)+(mode==='town'&&!wide?min(12,speedMs*.65):0)
    targetFov=orientTmp(p,d,a,elevation,orbitFov,aspect)
    tgtPos.y=max(tgtPos.y,.21)
   }

   // Garage wall/fascia collision clamp for exterior orbit/chase/cinematic cameras
   if(mode==='town'&&spec.garageClamp){
    const dist=tgtPos.distanceTo(point)
    const raw=holdCamera(point,tgtPos)
    if(raw<1){
     const k=max(raw,min(1,2.6/max(dist,.01)))
     tgtPos.lerpVectors(point,tgtPos.clone(),k)
     targetFov=min(68,2*atan(tan(targetFov*pi/360)*min(1.65,1/max(k,.2)))*180/pi)
     tmpCam.position.copy(tgtPos);tmpCam.lookAt(point);tgtQuat.copy(tmpCam.quaternion)
    }
   }

   // Smooth camera transition interpolation
   if(transTime<1){
    transTime=min(1,transTime+max(.008,dt||1/60)/max(.001,transDur))
    const e=transTime*transTime*(3-2*transTime)
    camera.position.lerpVectors(fromPos,tgtPos,e)
    camera.quaternion.slerpQuaternions(fromQuat,tgtQuat,e)
    camera.fov=fromFov+(targetFov-fromFov)*e
   }else{
    camera.position.copy(tgtPos)
    camera.quaternion.copy(tgtQuat)
    camera.fov=targetFov
   }
   camera.aspect=aspect
   camera.updateProjectionMatrix()
   camera.updateMatrixWorld()
   hasPrev=true
   return spec
  }
 }
}
