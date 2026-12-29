import {fuelText,temperature,engineTemperature,formatWorldTime,refuelTruck,chargeBatteries,refillCoolant,replaceEngineOil,getMaintenanceStatus,serviceTruck,punctureTyre,repairTyres} from './telemetry.js'
import {loadVehicleCondition,createConditionSaver} from './storage.js'
import {mountFailureSettings,createFailureNotifier,mountAcceleratedFailureTester} from './failure-settings.js'
import {FAILURE_DEFS,getActiveFailures,getFailureSeverity,activateFailure,repairFailure,isFailureActive,exitDiagnosticMode,isDiagnosticActive,getFailureAccelScale,getDeteriorationTestScale,isAcceleratedTestingActive,exitAcceleratedTesting} from './failures.js'
import {buildFluidVisuals,updateFluidVisuals,startTruckWash,clearFluidParticles,suppressSeizureSmoke} from './fluids.js'
import {advanceTipper,resetTipper,maxTip} from './tipper.js'
import {createMirrorRenderer,createReverseCamRenderer} from './mirrors.js'
import {createSkids} from './skid.js'
import {holdCamera,inDepot,exitPose} from './garage.js'
import {missionPanel,missionMarker} from './missions.js'
import {createTracks} from './tracks.js'
import {displayGear,shiftGear,selectNeutral,gears} from './drivetrain.js'
import {cockpitFrame,navigatorMap,createBigMap} from './minimap.js'
import {settleGrip} from './grip.js'
import {choose,mode,city,lane,spawn,ignite,demoExit,before,move,place,readings,checkHandbrakeAccelerate} from './drive.js'
import {createEngine,prepareAudio} from './diesel.js'
import {HEADLIGHT_OFF,HEADLIGHT_LOW,HEADLIGHT_HIGH,LED_WHITE_HEX,HEADLIGHT_BEAM_SPECS,getEffectiveHeadlightMode,setHeadlightMode,cycleHeadlightMode,setHighBeamFlash,lamps,changeSignal,selfCancel,syncLights} from './lights.js'
import {getCrankElectricalState,getGaugeCalibrationState,getTabletBootState,triggerStartupAnimations,clearStartupAnimations} from './electrical.js'
import {T,mat,group,bake,V,pi,tau} from './parts.js'
import {loadFMX,attachFMX} from './fmx.js'
import {bumper,exterior} from './cab.js'
import {chassis,cargo} from './chassis.js'
import {interior,handleEicherLcdButton} from './interior.js'
import {updateEicherInterior,applyEicherMirrors,applyCockpitErgonomics} from './eicherInterior.js'
import {updateEicherExterior} from './eicherExterior.js'
import {buildDustAndDirt,updateDustAndDirt,clearDustParticles,applyTyreDirt} from './dust.js'
import {model,reset,resetVehicle,defaultSeatingFor,SEAT_LIMITS,EICHER_COCKPIT_DZ,advance,clamp,overlaps,wheelPose,setLoad,toggleLiftAxle,axleOverloaded} from './physics.js'
import {ground,stage,createSunGlareRenderer} from './render.js'
import {
 DEFAULT_GRAPHICS,SHADOW_TIERS,AO_MODES,REFLECTION_TIERS,AA_TIERS,
 normalizeGraphicsSettings,applyGraphicsPreset,createTruckPaintMaterial,
 TIME_SCALES,attachContactAO,syncTruckContactAO,createPerfMonitor
} from './graphics.js'
import {CAMERA_COUNT,getCameraMode,getCameraLabel,isInteriorCamera,isHoverCamera,createCameraRig} from './cameras.js'
import {describeLocation,BENCHMARK_ZONES,DESTINATIONS,ROAD_BY_ID,WORLD_BOUNDS} from './course.js'
const $=id=>document.getElementById(id),canvas=$('road'),pad=$('floor'),glareCanvas=$('sunGlare'),scene=new T.Scene()
const marker=missionMarker(scene),tyreTracks=createTracks(scene),skids=createSkids(scene)
const navigation=navigatorMap($('mini'),$('atlas'))
const bigMap=createBigMap($('bigMap'),$('bigMapCanvas'),{closeBtn:$('bigMapClose'),zoomIn:$('bigMapIn'),zoomOut:$('bigMapOut'),fitBtn:$('bigMapFit'),centerBtn:$('bigMapCenter'),locEl:$('bigMapLoc')})
function toggleBigMap(){if(mode!=='town'){notice('Full map is available in Burdwan town mode');return}bigMap.toggle(truck);dirty=true}
const renderer=stage(canvas,scene),camera=new T.PerspectiveCamera(34,1,.025,500)
const {max,min,abs,sin,cos,atan,round,tan}=Math
const headlights=[]
if(renderer.gpu)for(let side of [-1,1]){
 let lamp=new T.SpotLight(LED_WHITE_HEX,0,44,.58,.78,1.65)
 scene.add(lamp,lamp.target);headlights.push({lamp,side})
}
const fmx=loadFMX()
function construct(v,parts=null){
let t=model(v);t.fmx=parts;lamps(t);syncLights(t,0)
t.paint=createTruckPaintMaterial(v?0xffb718:0xe52628)
t.light=mat(0xc21b23,.25,.28,{emissive:0xff0e00,emissiveIntensity:0})
t.root=group(scene)
let origin=t.origin=group(t.root,0,0,-t.rear)
let frame=t.frame=group(origin,0,1.1,t.L*.512)
let body=group(frame,0,-1.1,-t.L*.512)
let base=t.base=group(body)
chassis(t,base);cargo(t,base,body);if(!t.fmx)bumper(t,base);bake(base)
attachContactAO(t,body)
let joint=t.cab=group(body,0,1.38,1.24)
let cab=t.inside
if(!v){
 const tiltPivot=t.cabTiltPivot=group(joint,0,-.12,-.86)
 cab=t.inside=group(tiltPivot,0,-1.26,-.38)
}else{
 cab=t.inside=group(joint,0,-1.38,-1.24)
}
buildDustAndDirt(t,scene)
let skin=t.skin=group(cab)
if(t.fmx)attachFMX(t,base,skin)
else {exterior(t,skin);bake(skin)}
buildFluidVisuals(t,body,scene)
interior(t,cab)
navigation.mount(t,cab)
return t}
let trucks=[construct(false),construct(true,await fmx)],idx=0,truck=trucks[0]
const conditionSaver=createConditionSaver(5)
trucks.forEach(t=>loadVehicleCondition(t))
let camMode=0,pan=-pi+.52,alt=.221,zoom=1,wide=true,head=0,tilt=0,preHoverMode=0
const hoverCam={x:-40,y:60,z:30,yaw:0,pitch:-.64}
function focusHoverAt(x,z,yBase=0,yaw=0,altH=46){
 hoverCam.yaw=yaw;hoverCam.pitch=-.62
 hoverCam.y=clamp(yBase+altH,10,420)
 hoverCam.x=clamp(x+sin(yaw)*altH*.65,WORLD_BOUNDS.minX,WORLD_BOUNDS.maxX)
 hoverCam.z=clamp(z+cos(yaw)*altH*.65,WORLD_BOUNDS.minZ,WORLD_BOUNDS.maxZ)
 dirty=true
}
function focusHoverDestination(loc){
 if(loc==='garage'){const p=exitPose(0);focusHoverAt(p.x,p.z,0,p.yaw,38);return}
 const d=DESTINATIONS[loc]
 if(d&&ROAD_BY_ID[d.road]){const p=ROAD_BY_ID[d.road].sample(d.s,0);focusHoverAt(p.x,p.z,p.y,p.yaw,48);return}
 focusHoverAt(truck.x||0,truck.z||0,truck.roadY||0,truck.yaw||0,42)
}
function toggleHoverCamera(){
 if(isHoverCamera(camMode))setMode(isHoverCamera(preHoverMode)?0:preHoverMode)
 else{preHoverMode=camMode;setMode(7)}
}
const cameraRig=createCameraRig(),perfMon=createPerfMonitor(180)
let dirty=true,flashTimer,time=performance.now(),accum=0,frames=0,visible=true
let steerKeys={},manual={},gameConnected=false,prevButtons=[],padInput={gas:0,brake:0,steer:0,clutch:0}
const center=(t,y=1.62,z=t.L*.5)=>V(0,y,z-t.rear).applyMatrix4(t.root.matrix)
function pose(t){
let {root,frame,cab}=t
const rollTilt=t.rolled?t.roll:0
root.position.set(t.x,rollTilt?Math.sin(abs(rollTilt))*0.62:0,t.z);root.rotation.set(0,t.yaw,rollTilt*.82);root.updateMatrix()
frame.rotation.x=t.pitch;frame.rotation.z=(t.rolled?0:t.roll*.72)+(t.flex||0)*.5
cab.rotation.x=t.dip+(t.vibP||0);cab.rotation.z=t.sway-(t.flex||0)+(t.vibR||0);cab.position.y=1.38+t.heave+(t.vibY||0)
t.light.emissiveIntensity=t.brake>.05?getCrankElectricalState(t).highPowerMult:0
t.steering.rotation.z=-t.angle*12.8
for(let w of t.wheels){
w.pivot.rotation.y=w.heading||0
w.spin.rotation.x=w.phase||0}
t.updateTipper?.()
place(t)
t.instrument(round(abs(t.speed)*3.6),t.rpm,displayGear(t),t.brake)
}
trucks.forEach(pose)
function orient(point,distance,az,el,fov,aspect=innerWidth/innerHeight){
camera.aspect=aspect;camera.fov=fov;camera.updateProjectionMatrix()
camera.position.copy(point).add(V(sin(az)*cos(el),sin(el),cos(az)*cos(el)).multiplyScalar(distance))
camera.lookAt(point);camera.updateMatrixWorld()
}
function fit(list,aspect,az,el,fov,marginX,marginY){
let point=V(),p=V(),q=V()
for(let t of list)point.add(center(t,1.76))
point.divideScalar(list.length);orient(point,1,az,el,fov,aspect)
let rot=camera.quaternion.clone().invert(),points=[]
for(let t of list)for(let x of [-1.32,1.32])for(let y of [0,t.v?3.66:3.49])for(let z of [0,t.L]){
points.push(V(x,y,z-t.rear).applyMatrix4(t.root.matrix).sub(point).applyQuaternion(rot))}
let f=tan(fov*pi/360),dist=0
for(let a of points)for(let b of points){
dist=max(dist,(a.z+b.z)/2+(a.x-b.x)/(2*f*aspect*marginX),(a.z+b.z)/2+(a.y-b.y)/(2*f*marginY))}
for(let [k,d] of [['x',f*aspect*marginX],['y',f*marginY]]){
let v=(max(...points.map(p=>p[k]+p.z*d))+min(...points.map(p=>p[k]-p.z*d)))*.5
q[k]=v}
point.add(q.applyQuaternion(camera.quaternion))
return {point,dist}}
function thumb(t){
let w=242,h=155
renderer.resize(w,h);trucks[+!t.v].root.visible=false
let az=-pi+.77,{point,dist}=fit([t],w/h,az,.231,21,.998,.972)
orient(point,dist*.958,az,.231,21,w/h);renderer.draw(scene,camera,point,true)
$('p'+Number(t.v)).src=canvas.toDataURL()
trucks[+!t.v].root.visible=true}
trucks.forEach(thumb)
let aspect=1,quick=false,settle
function resize(){
aspect=innerWidth/innerHeight
let mult=renderer.getResolutionScale?renderer.getResolutionScale(innerWidth,innerHeight,devicePixelRatio):(renderer.gpu?min(devicePixelRatio,1.8,2150/innerWidth):min(1.6,2140/innerWidth,1480/innerHeight))
if(quick)mult=Math.min(1,860/innerWidth,620/innerHeight)
let w=round(innerWidth*mult),h=round(innerHeight*mult)
renderer.resize(w,h);const padScale=min(1,1280/max(1,w));pad.width=max(1,round(w*padScale));pad.height=max(1,round(h*padScale));if(glareCanvas){const gScale=min(1,960/max(1,w));glareCanvas.width=max(1,round(w*gScale));glareCanvas.height=max(1,round(h*gScale))}dirty=true}
resize();addEventListener('resize',resize)
const mirrors=createMirrorRenderer(renderer,scene,canvas)
const sunGlare=createSunGlareRenderer(glareCanvas)
const reverseCam=createReverseCamRenderer(renderer,scene,canvas)
function render(){
let t=truck,point=center(t)
scene.userData.truck=t
const hlEff=getEffectiveHeadlightMode(t)
const hlSpec=HEADLIGHT_BEAM_SPECS[hlEff]
const elecBus=getCrankElectricalState(t).highPowerMult
for(let {lamp,side} of headlights){
 const bus=elecBus
 lamp.intensity=mode!=='flat'&&hlEff>0?hlSpec.intensity*.36*bus:0
 lamp.distance=hlSpec.distance
 lamp.angle=hlSpec.angle
 lamp.penumbra=min(.88,hlSpec.penumbra+.18)
 lamp.color.setHex(LED_WHITE_HEX)
 lamp.position.copy(V(side,1.12,-t.rear-.36).applyMatrix4(t.root.matrix))
 lamp.target.position.copy(V(side*(hlEff===HEADLIGHT_HIGH?1.05:1.85),hlSpec.targetY,-t.rear-hlSpec.targetZ).applyMatrix4(t.root.matrix))
}
if(mode==='lane')lane.update(t)
const skyProfPre=renderer.setWorldTime?renderer.setWorldTime(t.worldTimeMin):renderer.getLighting?.()
const target=mode==='town'?job.activeTarget():null,now=performance.now()
marker.update(target,now)
const revCamOn=mode==='town'&&!t.v&&!!t.reverseCam&&displayGear(t)==='R'
const inCabCam=isInteriorCamera(camMode)
if(revCamOn){
 navigation.syncReverse(t,mode,inCabCam)
 reverseCam(t,$('atlas'),point,mode,inCabCam,now)
}else{
 if(t.reverseProximity&&t.reverseProximity.level!=='clear')t.reverseProximity={level:'clear',distance:Infinity,side:'center'}
 navigation.update(t,mode,city,target,inCabCam,now)
 if(bigMap.isOpen())bigMap.update(t,city,target,now)
}
for(let u of trucks){
 let hide=inCabCam&&u===t
 u.glass.visible=!hide
 const vis=u===t||mode==='flat'&&Math.hypot(t.x-u.x,t.z-u.z)<155
 u.root.visible=vis;u.root.matrixWorldAutoUpdate=vis
 if(!hide){for(let m of u.mirrors)m.tex.visible=false;if(u.interiorMirror)u.interiorMirror.tex.visible=false}
 if(!renderer.gpu){
  for(let w of u.wheels){w.low.visible=quick;w.wh.visible=!quick}
  u.base.visible=!hide
  for(let w of u.wheels)w.pivot.visible=!hide
 }
}
const inHoverCam=isHoverCamera(camMode)
cameraRig.apply(camera,{t,trucks,mode,camMode,aspect,pan,alt,zoom,wide,head,tilt,hover:hoverCam,dt:lastFrameDt,center,fit,innerHeight})
if(inCabCam){
 if(!renderer.gpu){t.base.visible=true;for(let w of t.wheels)w.pivot.visible=true}
 mirrors(t,camera,point,mode)
 if(!renderer.gpu){t.base.visible=false;for(let w of t.wheels)w.pivot.visible=false}
}
if(!renderer.gpu){
let u=trucks[1-idx]
let frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
u.root.visible=u.root.visible&&frustum.intersectsSphere(new T.Sphere(center(u),u.L*.55))
}
const skyProf=skyProfPre||(renderer.getLighting?.())
if(mode==='town'){
 if(scene.fog){scene.fog.near=inHoverCam?750:140;scene.fog.far=inHoverCam?2400:480}
 city.refresh(inHoverCam?{x:hoverCam.x,z:hoverCam.z}:t,camera,skyProf?.sunAlpha??1)
}
const shadowFocus=inHoverCam?V(hoverCam.x,0,hoverCam.z):point
ground(pad,camera,trucks,skyProf);renderer.draw(scene,camera,shadowFocus,false)
sunGlare.draw(camera,skyProf,t,scene,inCabCam,lastFrameDt);dirty=false}
function notice(str,warn=false){const el=$('message');el.textContent=str;el.classList.toggle('warn',!!warn);clearTimeout(flashTimer);flashTimer=setTimeout(()=>{el.textContent='';el.classList.remove('warn')},warn?2600:2100)}
function setMode(n,instant=false){
const prev=camMode
camMode=((n|0)%CAMERA_COUNT+CAMERA_COUNT)%CAMERA_COUNT
wide=false;head=tilt=0;zoom=1
if(camMode===0){pan=-pi+(mode==='lane'?.81:.69);alt=mode==='lane'?.362:.235}
if(camMode===0&&truck.ignition!=='running'){pan=-pi+.26;alt=.115}
if(camMode===1||camMode===3){pan=camMode===3?.16:(mode==='town'?.191:mode==='lane'?.46:.156);alt=camMode===3?.245:(mode==='town'?.302:.485)}
if(camMode===6){pan=-.32;alt=.24;cameraRig.resetCinematic()}
if(camMode===7&&prev!==7){
 preHoverMode=isHoverCamera(prev)?0:prev
 if(mode==='town'&&inDepot(truck)&&truck.ignition==='off')focusHoverAt(-42,20,7.5,.35,68)
 else focusHoverAt(truck.x||0,truck.z||0,truck.roadY||0,truck.yaw||0,42)
 notice('Hover · WASD fly · E/Space up · Q down · Shift fast · Drag look · Scroll alt')
}
cameraRig.beginTransition(camera,camMode,prev,instant||prev===camMode)
$('view').textContent=getCameraLabel(camMode);document.body.classList.toggle('cab',isInteriorCamera(camMode))
if($('hoverCam'))$('hoverCam').setAttribute('aria-pressed',String(isHoverCamera(camMode)))
dirty=true
}
function resetPose(t,keepSetup=false,resetMode='ordinary'){
 const savedErg={seatY:t.seatY,seatZ:t.seatZ,colTilt:t.colTilt,colReach:t.colReach,mirrorAdj:JSON.parse(JSON.stringify(t.mirrorAdj||{lr:[0,0],lw:[0,0],rr:[0,0],rw:[0,0]}))}
 const setup=keepSetup?{payload:t.payload,lift:t.lift,liftGoal:t.liftGoal,liftAir:t.liftAir,...savedErg}:{...savedErg}
 if(resetMode==='ordinary'&&t.diagnosticMode&&!t._preDiagnosticCondition){
  loadVehicleCondition(t)
 }
 if(resetMode==='ordinary')setup.refuelOnEmpty=t.ignition==='empty'
 resetVehicle(t,resetMode,setup)
 t.result=null;t.auto=0;t.stop=false;t.mud=0;t.trackDist=0;t._autoFailureEvents=[];t.timeScale=timeScale
 if(t.updateTipper)resetTipper(t)
 t.lever.reset();for(let m of t.mirrors)m.tex.visible=false;if(t.interiorMirror)t.interiorMirror.tex.visible=false
 t.mirrorAdj=savedErg.mirrorAdj;applyEicherMirrors(t);applyCockpitErgonomics(t);updateEicherInterior(t,1,performance.now())
 updateEicherExterior(t,1,mode);clearDustParticles(t);applyTyreDirt(t)
 clearFluidParticles(t);updateFluidVisuals(t,0,mode)
 for(let w of t.wheels){w.phase=0;w.heading=0}
 pose(t)
}
const job=missionPanel()
function trip(auto=false,keep=false){
 job.cancel('Job cancelled: truck moved')
 tyreTracks.clear();skids.clear()
 trucks.forEach(t=>resetPose(t,auto&&t===truck));spawn(truck,auto);truck.lever.reset()
 if(truck.ignition==='off'&&(!keep||!isInteriorCamera(camMode)))setMode(0,true)
 else if(!keep||wide)setMode(mode==='town'?1:0,true)
 wide=false;dirty=true;pose(truck);hud()
}
function surface(n){
 tyreTracks.clear();skids.clear();choose(n,scene,renderer.gpu);renderer.applyAnisotropy?.();resetBoth();hud()
}
function startEngine(){
 if(!ignite(truck)){
  if(truck.startBlocked)notice(truck.startBlocked)
  return
 }
 if(camMode!==2)setMode(1)
 dirty=true;hud()
}
function toggleEngineIgnition(){
 if(truck.ignition==='running'){
  if(abs(truck.speed)<.15){
   truck.ignition='off';truck.acc=false;truck.rpm=0;truck.speed=0;truck.auto=0;truck.guided=false;truck.run=null;clearStartupAnimations(truck)
   if(truck.ride)truck.ride.auto=0
   conditionSaver.flush(truck)
   dirty=true;hud()
  }else{
   notice('Stop before turning off engine')
  }
  return
 }
 if(truck.ignition==='starting')return
 if(truck.ignition==='empty'){notice('Out of fuel · Press R to reset or refuel');return}
 startEngine()
}
function toggleAuto(){
 if(truck.ignition==='empty'){resetBoth();return}
 if(truck.ignition!=='running'){startEngine();return}
 if(mode==='flat'||axleOverloaded(truck))return
 if(truck.auto||truck.ride?.auto){
  if(truck.ride){truck.ride.auto=0;truck.ride.stop=true}
  else{truck.auto=0;truck.guided=false;truck.stop=true}
  dirty=true
 }else if(mode==='town'&&demoExit(truck)){
  dirty=true
 }else{
  if(mode==='town'&&$('destination').value==='garage')$('destination').value='bridge'
  trip(true,true)
 }
}
$('destination').onchange=()=>{$('destination').blur();if(isHoverCamera(camMode))focusHoverDestination($('destination').value);else trip()}
$('tour').onclick=toggleAuto
function resetBoth(){
skids.clear()
if(mode==='town')$('destination').value='garage'
for(let t of trucks){changeSignal(t,0);syncLights(t,performance.now())}
if(mode!=='flat'){trip();trucks.forEach(t=>suppressSeizureSmoke(t));return}
trucks.forEach(t=>{resetPose(t);suppressSeizureSmoke(t)})
setMode(0);wide=true;pan=-pi+.52;alt=.221;dirty=true
}
const settingsKey='haul-settings'
let prefs={}
try{prefs=JSON.parse(localStorage.getItem(settingsKey))||{}}catch{}
let soundEnabled=prefs.sound!==undefined?!!prefs.sound:true
const autoGraphicsCfg=renderer.getAutoGraphics?renderer.getAutoGraphics():DEFAULT_GRAPHICS
let graphicsCfg=normalizeGraphicsSettings(prefs.graphics||autoGraphicsCfg)
let timeScale=TIME_SCALES.includes(prefs.timeScale)?prefs.timeScale:1
function syncTimeScale(ts,persist=true){
 timeScale=TIME_SCALES.includes(ts)?ts:1
 for(const u of trucks)u.timeScale=timeScale
 if(persist)saveSettings()
 dirty=true;hud()
}
function setWorldClock(minVal){
 const m=((Number(minVal)||0)%1440+1440)%1440
 for(const u of trucks)u.worldTimeMin=m
 dirty=true;hud()
}
function applyGraphicsSettings(next,persist=true){
 graphicsCfg=renderer.setGraphics?renderer.setGraphics(next):normalizeGraphicsSettings(next)
 syncTruckContactAO(trucks,graphicsCfg.ao)
 resize()
 if(persist)saveSettings()
 dirty=true;hud()
}
function packErgonomics(u){
 return {seatY:u.seatY,seatZ:u.seatZ,colTilt:u.colTilt,colReach:u.colReach,mirrorAdj:u.mirrorAdj}
}
const ERGONOMICS_VERSION=2
function applySavedErgonomics(u,saved,ver=0){
 const def=defaultSeatingFor(!!u.v)
 const lim=SEAT_LIMITS[u.v?'volvo':'eicher']
 const useSavedSeat=saved&&(u.v||ver>=ERGONOMICS_VERSION)
 u.seatY=useSavedSeat&&typeof saved.seatY==='number'&&Number.isFinite(saved.seatY)?clamp(saved.seatY,lim.seatY[0],lim.seatY[1]):def.seatY
 u.seatZ=useSavedSeat&&typeof saved.seatZ==='number'&&Number.isFinite(saved.seatZ)?clamp(saved.seatZ,lim.seatZ[0],lim.seatZ[1]):def.seatZ
 u.colTilt=useSavedSeat&&typeof saved.colTilt==='number'&&Number.isFinite(saved.colTilt)?clamp(saved.colTilt,lim.colTilt[0],lim.colTilt[1]):def.colTilt
 u.colReach=useSavedSeat&&typeof saved.colReach==='number'&&Number.isFinite(saved.colReach)?clamp(saved.colReach,lim.colReach[0],lim.colReach[1]):def.colReach
 const m=saved?.mirrorAdj
 u.mirrorAdj={lr:[0,0],lw:[0,0],rr:[0,0],rw:[0,0]}
 if(m&&typeof m==='object')for(const k of ['lr','lw','rr','rw']){
  if(Array.isArray(m[k])&&m[k].length>=2){
   u.mirrorAdj[k]=[clamp(Number(m[k][0])||0,-.2,.2),clamp(Number(m[k][1])||0,-.25,.25)]
  }
 }
 applyCockpitErgonomics(u);applyEicherMirrors(u)
}
function saveSettings(){
 try{
  localStorage.setItem(settingsKey,JSON.stringify({
   idx,
   minimal:document.body.classList.contains('minimal'),
   sound:soundEnabled,
   ergonomicsVersion:ERGONOMICS_VERSION,
   ergonomics:{eicher:packErgonomics(trucks[0]),volvo:packErgonomics(trucks[1])},
   graphics:graphicsCfg,
   timeScale
  }))
 }catch{}
}
applySavedErgonomics(trucks[0],prefs.ergonomics?.eicher,prefs.ergonomicsVersion||0)
applySavedErgonomics(trucks[1],prefs.ergonomics?.volvo,prefs.ergonomicsVersion||0)
function select(i){
if(idx!==i){
conditionSaver.flush(truck)
Object.assign(truck,{speed:0,run:null,record:null,brake:0,applied:0,pedal:0})
idx=i;truck=trucks[i];head=tilt=0
if(mode==='town')$('destination').value='garage'
if(mode!=='flat')trip(false,true)
}
if(camMode===0&&mode==='flat')setMode(0)
$('eicher').classList.toggle('selected',!i);$('volvo').classList.toggle('selected',!!i)
saveSettings();dirty=true;hud()
}
function lighting(signal){
 if(signal===0){
  cycleHeadlightMode(truck)
  dirty=true;hud();return
 }
 changeSignal(truck,signal)
 dirty=true
}
function toggleHUD(){
 showTelemetry(false)

 const hide=document.body.classList.toggle('minimal')
 const label=hide?'Show interface':'Hide interface'
 $('hideUI').title=label+' (H)'
 $('hideUI').setAttribute('aria-label',label);$('hideUI').setAttribute('aria-pressed',hide)
 saveSettings();dirty=true
}
function shift(delta){
 const wasSeized=!!truck.engineSeized
 let msg=shiftGear(truck,delta)
 if(msg){notice(msg);return}
 truck.auto=0;truck.guided=false;truck.stop=false;truck.run=null
 if(truck.ride){truck.ride.auto=0;truck.ride.stop=false}
 if(!wasSeized&&truck.engineSeized){
  conditionSaver.flush(truck)
  failureSettings.sync()
  if(autoFailPanel.isOpen())autoFailPanel.sync()
 }
 dirty=true;hud()
}
function selectNeutralAction(){
 let msg=selectNeutral(truck)
 if(msg){notice(msg);return}
 truck.auto=0;truck.guided=false;truck.stop=false;truck.run=null
 if(truck.ride){truck.ride.auto=0;truck.ride.stop=false}
 dirty=true;hud()
}
function toggleTipper(){
 if(!truck.v){
  const msg=toggleLiftAxle(truck)
  if(msg){notice(msg);return}
  dirty=true;hud()
  return
 }
 if(truck.ignition!=='running'){notice('Start the engine first');return}
 const raising=(truck.tipGoal||0)<.4
 if(raising&&mode==='town'&&inDepot(truck)){notice('Exit the garage to raise the tipper');return}
 if(raising&&abs(truck.speed)*3.6>12){notice('Slow down to raise the tipper');return}
 truck.tipGoal=raising?maxTip:0
 dirty=true;hud()
}
function showTelemetry(open=$('telemetry').hidden){
 const host=open?$('cargoPanel'):document.body
 host.append($('overload'))
 $('telemetry').hidden=!open
 $('telemetryBtn').setAttribute('aria-expanded',open)
 dirty=true
}
$('releaseAxle').onclick=()=>{if(!truck.v&&truck.liftGoal)toggleTipper()}
$('cargo').oninput=()=>{
 if(truck.v||truck.speed)return
 setLoad(truck,Number($('cargo').value))
 dirty=true;hud()
}
$('closeTelemetry').onclick=()=>showTelemetry(false)
$('telemetryBtn').onclick=()=>showTelemetry()
if($('refuelBtn'))$('refuelBtn').onclick=()=>{
 if(abs(truck.speed)>.1){notice('Stop before refuelling');return}
 refuelTruck(truck,50);conditionSaver.flush(truck);dirty=true;hud()
}
if($('refuelFullBtn'))$('refuelFullBtn').onclick=()=>{
 if(abs(truck.speed)>.1){notice('Stop before refuelling');return}
 refuelTruck(truck,truck.fuelCap);conditionSaver.flush(truck);dirty=true;hud()
}
if($('chargeBatBtn'))$('chargeBatBtn').onclick=()=>{
 chargeBatteries(truck);conditionSaver.flush(truck);dirty=true;hud()
}
if($('refillCoolBtn'))$('refillCoolBtn').onclick=()=>{
 if(abs(truck.speed)>.1){notice('Stop before refilling coolant');return}
 refillCoolant(truck);conditionSaver.flush(truck);dirty=true;hud()
}
if($('changeOilBtn'))$('changeOilBtn').onclick=()=>{
 if(abs(truck.speed)>.1){notice('Stop before replacing oil');return}
 replaceEngineOil(truck);conditionSaver.flush(truck);dirty=true;hud()
}
if($('serviceBtn'))$('serviceBtn').onclick=()=>{
 if(abs(truck.speed)>.1){notice('Stop before servicing');return}
 serviceTruck(truck)
 failureNotifier.clear(truck)
 applyTyreDirt(truck)
 updateFluidVisuals(truck,0,mode,camera?Math.hypot(camera.position.x-(truck.x||0),camera.position.z-(truck.z||0)):0)
 conditionSaver.flush(truck)
 failureSettings.sync();autoFailPanel.sync()
 dirty=true;hud()
}
function toggleExhaustBrake(t){t.exhaustBrake=!t.exhaustBrake}
function toggleDiffLock(t){t.diffLock=!t.diffLock}
function toggleManualClutch(t){t.manualClutch=!t.manualClutch}
if($('exhBrakeBtn'))$('exhBrakeBtn').onclick=()=>{toggleExhaustBrake(truck);dirty=true;hud()}
if($('diffLockBtn'))$('diffLockBtn').onclick=()=>{toggleDiffLock(truck);dirty=true;hud()}
if($('manClutchBtn'))$('manClutchBtn').onclick=()=>{toggleManualClutch(truck);dirty=true;hud()}
if($('punctureBtn'))$('punctureBtn').onclick=()=>{
 const ax=Math.floor(Math.random()*truck.tyres.length)
 const row=truck.tyres[ax],ti=Math.floor(Math.random()*row.length)
 punctureTyre(truck,ax,ti)
 conditionSaver.flush(truck)
 dirty=true;hud()
}
if($('airLeakBtn'))$('airLeakBtn').onclick=()=>{
 truck.airLeak=truck.airLeak>0?0:1.8
 conditionSaver.flush(truck)
 dirty=true;hud()
}
if($('suspLeakBtn'))$('suspLeakBtn').onclick=()=>{
 if(truck.v)return
 if(isFailureActive(truck,'liftAxleAirLeak')){
  repairFailure(truck,'liftAxleAirLeak')
  conditionSaver.flush(truck)
 }else{
  activateFailure(truck,'liftAxleAirLeak',{force:true})
  conditionSaver.flush(truck)
 }
 dirty=true;hud()
}
if($('coolLeakBtn'))$('coolLeakBtn').onclick=()=>{
 if(isFailureActive(truck,'coolantLeak')){
  repairFailure(truck,'coolantLeak')
  conditionSaver.flush(truck)
 }else{
  activateFailure(truck,'coolantLeak',{force:true})
  conditionSaver.flush(truck)
 }
 dirty=true;hud()
}
if($('fuelLeakBtn'))$('fuelLeakBtn').onclick=()=>{
 if(isFailureActive(truck,'fuelLeak')){
  repairFailure(truck,'fuelLeak')
  conditionSaver.flush(truck)
 }else{
  activateFailure(truck,'fuelLeak',{force:true})
  conditionSaver.flush(truck)
 }
 dirty=true;hud()
}
function toggleIgnitionKey(t){
 if(t.ignition==='off'&&!t.acc){t.acc=true;triggerStartupAnimations(t,{sweep:true,boot:true,forceBoot:true})}
 else if((t.ignition==='off'&&t.acc)||t.ignition==='stalled'){
  if(!ignite(t)&&t.startBlocked)notice(t.startBlocked)
 }
 else if(t.ignition==='running'){
  if(abs(t.speed)<.05){t.ignition='off';t.acc=false;t.rpm=0;t.speed=0;clearStartupAnimations(t);conditionSaver.flush(t)}
  else notice('Stop before turning off ignition')
 }
}
function toggleHandbrake(t){t.handbrake=!t.handbrake;if(!t.handbrake){t.handbrakeWarn=0;t.hbPrompted=false;t.hbNoticeCd=0}}
function cycleWipers(t){t.wiperMode=((t.wiperMode||0)+1)%4}
function triggerWasher(t){t.washer=2.8}
function cycleFan(t){t.fanSpeed=((t.fanSpeed||0)+1)%4}
function toggleDome(t){t.domeLight=!t.domeLight}
function toggleVisor(t){t.sunVisorGoal=t.sunVisorGoal?0:1}
function toggleCurtains(t){t.curtainsGoal=t.curtainsGoal?0:1}
function toggleAuxLight(t){t.auxLight=!t.auxLight}
function toggleRearWin(t){t.rearWinGoal=t.rearWinGoal?0:1}
function runCabAction(action){
 if(truck.v)return
 if(action==='ignition')toggleIgnitionKey(truck)
 else if(action==='handbrake')toggleHandbrake(truck)
 else if(action==='wiper')cycleWipers(truck)
 else if(action==='washer')triggerWasher(truck)
 else if(action==='signal')changeSignal(truck,truck.signal===1?-1:truck.signal===-1?0:1)
 else if(action==='lights')lighting(0)
 else if(action==='hazard')lighting(2)
 else if(action==='fan')cycleFan(truck)
 else if(action==='dome')toggleDome(truck)
 else if(action==='visor')toggleVisor(truck)
 else if(action==='curtains')toggleCurtains(truck)
 else if(action==='aux')toggleAuxLight(truck)
 else if(action==='rearWin')toggleRearWin(truck)
 else if(action==='exhaust')toggleExhaustBrake(truck)
 else if(action==='diff')toggleDiffLock(truck)
 else if(action==='axle')toggleTipper()
 else if(action==='seat'||action==='column'){$('vehPanel').hidden=false}
 else if(action==='lcd_esc'){handleEicherLcdButton(truck,'esc')}
 else if(action==='lcd_prev'){handleEicherLcdButton(truck,'prev')}
 else if(action==='lcd_next'){handleEicherLcdButton(truck,'next')}
 else if(action==='lcd_ent'){handleEicherLcdButton(truck,'ent')}
 dirty=true;hud()
}
const actions={KeyI:()=>showTelemetry(),KeyH:toggleHUD,KeyG:()=>{if(mode==='town')navigation.toggle()},Backquote:()=>toggleEngineIgnition(),KeyQ:()=>shift(-1),KeyE:()=>shift(1),KeyN:selectNeutralAction,KeyU:toggleTipper,KeyP:toggleAuto,KeyL:()=>lighting(0),KeyZ:()=>lighting(-1),KeyX:()=>lighting(2),KeyV:()=>lighting(1),KeyC:()=>setMode((camMode+1)%CAMERA_COUNT),Digit0:()=>toggleHoverCamera(),KeyR:resetBoth,Digit1:()=>select(0),Digit2:()=>select(1),KeyM:()=>toggleBigMap(),KeyK:()=>audio(),Slash:()=>help(),F8:()=>toggleDiagnosticPanel(),F9:()=>toggleAutoFailPanel(),BracketRight:()=>{if(!truck.v){toggleIgnitionKey(truck);dirty=true;hud()}},KeyY:()=>{toggleHandbrake(truck);dirty=true;hud()},KeyO:()=>{if(!truck.v){toggleDome(truck);dirty=true;hud()}},Comma:()=>{if(!truck.v){cycleWipers(truck);dirty=true;hud()}},Period:()=>{if(!truck.v){triggerWasher(truck);dirty=true;hud()}},BracketLeft:()=>{if(!truck.v){cycleFan(truck);dirty=true;hud()}},Backslash:()=>{toggleExhaustBrake(truck);dirty=true;hud()},Semicolon:()=>{toggleDiffLock(truck);dirty=true;hud()},Quote:()=>{toggleManualClutch(truck);dirty=true;hud()}}
const failureNotifier=createFailureNotifier({root:$('failAlerts'),durationMs:6500,maxVisible:4})
function refreshDiagnosticVisuals(t,action){
 if(!t)return
 if(action==='restore'||action==='exit'){
  clearDustParticles(t)
  failureNotifier.clear(t)
 }else{
  failureNotifier.syncRepaired(t)
 }
 applyTyreDirt(t)
 updateFluidVisuals(t,0,mode,camera?Math.hypot(camera.position.x-(t.x||0),camera.position.z-(t.z||0)):0)
 place(t);pose(t);dirty=true;hud()
}
const autoFailPanel=mountAcceleratedFailureTester({
 root:$('autoFailPanel'),
 trucks,
 getActiveIndex:()=>idx,
 onAccelChange:(t,scale,action)=>{
  if(action==='exit')refreshDiagnosticVisuals(t,'exit')
  else if(action==='repair')refreshDiagnosticVisuals(t,'repair')
  else if(action==='prob'&&!isAcceleratedTestingActive(t))conditionSaver.flush(t)
  failureSettings.sync();dirty=true;hud()
 },
 onService:t=>{
  if(abs(t.speed)>.1){notice('Stop before servicing');return}
  serviceTruck(t);failureNotifier.clear(t);applyTyreDirt(t)
  updateFluidVisuals(t,0,mode,camera?Math.hypot(camera.position.x-(t.x||0),camera.position.z-(t.z||0)):0)
  conditionSaver.flush(t);failureSettings.sync();dirty=true;hud()
 },
 onNotice:notice,
 onClose:()=>{dirty=true;hud()}
})
function toggleAutoFailPanel(){
 if($('guide').open)$('guide').close()
 autoFailPanel.setOpen(!autoFailPanel.isOpen())
 dirty=true;hud()
}
const failureSettings=mountFailureSettings({
 root:$('guideFailures'),
 trucks,
 getActiveIndex:()=>idx,
 onSave:t=>conditionSaver.flush(t),
 onNotice:notice,
 onDiagnosticChange:refreshDiagnosticVisuals,
 onClose:()=>{if($('guide').open)$('guide').close()},
 onOpenAccel:()=>{if($('guide').open)$('guide').close();autoFailPanel.setOpen(true);dirty=true;hud()}
})
let guideTab='controls'
function setGuideTab(tab,subTab){
 guideTab=tab==='failures'?'failures':'controls'
 const isFail=guideTab==='failures'
 $('guide').classList.toggle('failuresOpen',isFail)
 if($('guideControls'))$('guideControls').hidden=isFail
 if($('guideFailures'))$('guideFailures').hidden=!isFail
 if($('tabControls')){$('tabControls').classList.toggle('active',!isFail);$('tabControls').setAttribute('aria-selected',String(!isFail))}
 if($('tabFailures')){$('tabFailures').classList.toggle('active',isFail);$('tabFailures').setAttribute('aria-selected',String(isFail))}
 if(isFail)failureSettings.open(idx,subTab)
}
if($('tabControls'))$('tabControls').onclick=()=>setGuideTab('controls')
if($('tabFailures'))$('tabFailures').onclick=()=>setGuideTab('failures')
function help(tab='controls',subTab){
 if(!$('guide').open){clear();setGuideTab(tab,subTab);$('guide').showModal()}
 else setGuideTab(tab,subTab)
}
function toggleDiagnosticPanel(){
 if($('guide').open&&guideTab==='failures'&&failureSettings.getSubTab()==='test'){$('guide').close();return}
 help('failures','test')
}
if($('diagMenuBtn'))$('diagMenuBtn').onclick=()=>toggleDiagnosticPanel()
if($('teleDiagBtn'))$('teleDiagBtn').onclick=()=>help('failures','test')
if($('diagOpenBtn'))$('diagOpenBtn').onclick=()=>{
 if(isAcceleratedTestingActive(truck)&&!isDiagnosticActive(truck)){autoFailPanel.setOpen(true);dirty=true;hud()}
 else help('failures','test')
}
if($('diagExitBtn'))$('diagExitBtn').onclick=()=>{
 if(isDiagnosticActive(truck)){
  exitDiagnosticMode(truck)
  refreshDiagnosticVisuals(truck,'exit')
  failureSettings.sync();autoFailPanel.sync()
 }else if(isAcceleratedTestingActive(truck)){
  exitAcceleratedTesting(truck,{restore:true})
  refreshDiagnosticVisuals(truck,'exit')
  failureSettings.sync();autoFailPanel.sync()
 }
}
$('info').onclick=()=>help('controls')
$('guide').querySelector('.close').onclick=()=>$('guide').close()
$('guide').onclick=e=>{
 if(e.target!==$('guide'))return
 const r=$('guide').getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('guide').close()
}
$('guide').addEventListener('close',()=>{
 failureSettings.flushPending()
 clear()
 time=performance.now()
 dirty=true
})
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notice('Fullscreen unavailable in this browser')}}
if(!document.fullscreenEnabled)$('full').hidden=true
for(let [id,key] of Object.entries({hideUI:'KeyH',gearDown:'KeyQ',gearNeutral:'KeyN',gearUp:'KeyE',touchIgn:'Backquote',tipBtn:'KeyU',axleBtn:'KeyU',lamps:'KeyL',left:'KeyZ',right:'KeyV',hazard:'KeyX',camera:'KeyC',hoverCam:'Digit0',restart:'KeyR',sound:'KeyK',eicher:'Digit1',volvo:'Digit2'}))if($(id))$(id).onclick=actions[key]
if($('flashBtn')){
 const fb=$('flashBtn')
 const setFlash=on=>{setHighBeamFlash(truck,on);fb.classList.toggle('lit',!!on);dirty=true;hud()}
 fb.onpointerdown=e=>{e.preventDefault();fb.setPointerCapture(e.pointerId);setFlash(true)}
 fb.onlostpointercapture=fb.onpointerup=fb.onpointercancel=()=>setFlash(false)
}
document.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>b.blur()))
let analogSteer=0,steerPtr=null
const steerPad=$('steerPad'),steerThumb=$('steerThumb')
function setAnalogSteer(v){
 analogSteer=clamp(v,-1,1)
 const maxShift=steerPad?(steerPad.clientWidth-steerThumb.offsetWidth)*.5-5:42
 if(steerThumb)steerThumb.style.transform=`translateX(${(analogSteer*maxShift).toFixed(1)}px)`
 if(steerPad){steerPad.setAttribute('aria-valuenow',Math.round(analogSteer*100));steerPad.classList.toggle('active',steerPtr!==null)}
}
if(steerPad){
 const steerAt=e=>{const r=steerPad.getBoundingClientRect();return clamp((e.clientX-(r.left+r.width*.5))/max(1,r.width*.42),-1,1)}
 steerPad.onpointerdown=e=>{e.preventDefault();steerPad.setPointerCapture(e.pointerId);steerPtr=e.pointerId;setAnalogSteer(steerAt(e));dirty=true}
 steerPad.onpointermove=e=>{if(e.pointerId!==steerPtr)return;setAnalogSteer(steerAt(e));dirty=true}
 steerPad.onlostpointercapture=steerPad.onpointerup=steerPad.onpointercancel=e=>{if(e.pointerId!==steerPtr&&steerPtr!==null)return;steerPtr=null;setAnalogSteer(0);dirty=true}
}
let analogClutch=0,sliderClutch=0,clutchPtr=null
const clutchPad=$('clutchPad'),clutchThumb=$('clutchThumb'),clutchSlider=$('clutchSlider')
function setAnalogClutch(v){
 analogClutch=clamp(v,0,1)
 if(clutchThumb)clutchThumb.style.height=(analogClutch*100).toFixed(1)+'%'
 if(clutchPad){clutchPad.setAttribute('aria-valuenow',Math.round(analogClutch*100));clutchPad.classList.toggle('active',clutchPtr!==null||analogClutch>.02)}
}
if(clutchPad){
 const clutchAt=e=>{const r=clutchPad.getBoundingClientRect();return clamp((r.bottom-e.clientY)/max(1,r.height),0,1)}
 clutchPad.onpointerdown=e=>{e.preventDefault();clutchPad.setPointerCapture(e.pointerId);clutchPtr=e.pointerId;setAnalogClutch(max(.15,clutchAt(e)));dirty=true}
 clutchPad.onpointermove=e=>{if(e.pointerId!==clutchPtr)return;setAnalogClutch(clutchAt(e));dirty=true}
 clutchPad.onlostpointercapture=clutchPad.onpointerup=clutchPad.onpointercancel=e=>{if(e.pointerId!==clutchPtr&&clutchPtr!==null)return;clutchPtr=null;setAnalogClutch(0);dirty=true}
}
if(clutchSlider){
 clutchSlider.oninput=e=>{sliderClutch=clamp(+e.target.value,0,1);dirty=true}
}
function clear(){
 steerKeys={};manual={};steerPtr=null;clutchPtr=null;setAnalogSteer(0);setAnalogClutch(0)
 for(const u of trucks)setHighBeamFlash(u,false)
 if($('flashBtn'))$('flashBtn').classList.remove('lit')
 document.querySelectorAll('.down').forEach(x=>x.classList.remove('down'))
 dirty=true
}
addEventListener('blur',clear)
document.addEventListener('visibilitychange',()=>{clear();time=performance.now();visible=!document.hidden;dirty=true})
addEventListener('keydown',e=>{
 ensureAudioUnlocked()
 if($('guide').open)return
 // Right CTRL only -> momentary high-beam flash (handled before ctrlKey guard; Left CTRL ignored)
 if(e.code==='ControlRight'){
  if(!e.repeat){setHighBeamFlash(truck,true);if($('flashBtn'))$('flashBtn').classList.add('lit');dirty=true;hud()}
  return
 }
 if(e.ctrlKey||e.metaKey||e.altKey)return
 if(e.code==='Escape'){bigMap.close();showTelemetry(false);if($('vehPanel'))$('vehPanel').hidden=true}
 if(e.target===$('cargo')&&e.key.startsWith('Arrow'))return
 if(e.code==='Space'||e.key.startsWith('Arrow'))e.preventDefault()
 steerKeys[e.code]=1
 if(isHoverCamera(camMode)&&(e.code==='KeyQ'||e.code==='KeyE'))return
 if(!e.repeat)actions[e.code]?.()
})
addEventListener('keyup',e=>{
 delete steerKeys[e.code]
 if(e.code==='ControlRight'){
  setHighBeamFlash(truck,false)
  if($('flashBtn'))$('flashBtn').classList.remove('lit')
  dirty=true;hud()
 }
})
for(let b of document.querySelectorAll('[data-code]')){
b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);manual[b.dataset.code]=1;b.classList.add('down')}
b.onlostpointercapture=b.onpointerup=b.onpointercancel=()=>{delete manual[b.dataset.code];b.classList.remove('down')}}
let pointers=new Map(),moved=0
function pinch(){let [a,b]=pointers.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);moved=0}
canvas.onpointermove=e=>{
let old=pointers.get(e.pointerId);if(!old)return
if(pointers.size===2){
let d=pinch();pointers.set(e.pointerId,e);zoom=clamp(zoom*d/max(1,pinch()),.24,2.1);moved=100;dirty=true;return}
let dx=e.clientX-old.clientX,dy=e.clientY-old.clientY
moved+=abs(dx)+abs(dy);pointers.set(e.pointerId,e)
if(isHoverCamera(camMode)){hoverCam.yaw-=dx*.0045;hoverCam.pitch=clamp(hoverCam.pitch-dy*.0045,-1.50,.40)}
else if(!getCameraMode(camMode).allowOrbit){head=clamp(head+dx*.004,-1.86,1.86);tilt=clamp(tilt+dy*.004,-.91,.82)}
else{pan-=dx*.006;alt=clamp(alt+dy*.005,(camMode===1||camMode===3)?.12:.012,1.45)}
dirty=true}
canvas.onpointerup=e=>{
pointers.delete(e.pointerId)
if(moved<5&&isInteriorCamera(camMode)&&!pointers.size){
 const pointer=new T.Vector2(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight)
 let handled=false
 if(!truck.v&&truck.eicherInteractives?.length){
  const ray=new T.Raycaster();ray.setFromCamera(pointer,camera)
  const hit=ray.intersectObjects(truck.eicherInteractives,true).find(h=>h.object.userData?.eicherAction)
  if(hit){runCabAction(hit.object.userData.eicherAction);handled=true}
 }
 if(!handled){
  const inRevCam=!truck.v&&!!truck.reverseCam&&displayGear(truck)==='R'
  if(mode==='town'&&!inRevCam&&navigation.tap(truck,camera,pointer)){dirty=true;return}
  const ray=new T.Raycaster()
  ray.setFromCamera(pointer,camera)
  if((truck.cluster&&ray.intersectObject(truck.cluster).length)||
     (truck.tyreScreen&&ray.intersectObject(truck.tyreScreen).length))showTelemetry()
 }
}
if(moved<5&&camMode===0&&mode==='flat'){
let ray=new T.Raycaster;ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera)
let hit=ray.intersectObjects(trucks.map(t=>t.root)).find(h=>!h.object.userData.floor)
if(hit){let o=hit.object;while(o.parent!==scene)o=o.parent;select(o===trucks[0].root?0:1)}
}}
canvas.onpointercancel=e=>pointers.delete(e.pointerId)
canvas.addEventListener('wheel',e=>{e.preventDefault();if(isHoverCamera(camMode)){hoverCam.y=clamp(hoverCam.y*Math.exp(e.deltaY*.0014),2.2,420);dirty=true}else if(getCameraMode(camMode).allowZoom){zoom=clamp(zoom*Math.exp(e.deltaY*.001),(camMode===1||camMode===3)?.75:.245,2.2);dirty=true}},{passive:false})
canvas.ondblclick=()=>{if(isHoverCamera(camMode))focusHoverAt(truck.x||0,truck.z||0,truck.roadY||0,truck.yaw||0,42);else setMode(camMode)}
let audioKit
function syncSoundIcon(){
 if(!$('sound'))return
 const active=soundEnabled&&(!audioKit||audioKit.on)
 $('sound').querySelector('use').setAttribute('href',active?'#speaker':'#mute')
 $('sound').setAttribute('aria-pressed',String(active))
}
function ensureAudioUnlocked(){
 if(!soundEnabled||!window.AudioContext)return
 if(!audioKit){audioKit=createEngine();audioKit.on=true}
 else audioKit.on=true
 if(audioKit.ac.state==='suspended')audioKit.ac.resume().catch(()=>{})
 syncSoundIcon()
}
for(const ev of ['pointerdown','touchstart','click']){
 addEventListener(ev,()=>ensureAudioUnlocked(),{passive:true})
}
function audio(){
 if(!window.AudioContext){notice('Audio unavailable in this browser');return}
 soundEnabled=!soundEnabled
 if(!audioKit)audioKit=createEngine()
 audioKit.on=soundEnabled
 if(soundEnabled)audioKit.ac.resume().catch(()=>notice('Allow audio in your browser'))
 else audioKit.gain.gain.setTargetAtTime(0,audioKit.ac.currentTime,.035)
 syncSoundIcon();saveSettings()
}
function sound(){
 if(audioKit?.on)audioKit.update(truck,isInteriorCamera(camMode),visible&&!$('guide').open)
}
syncSoundIcon()
function gamepad(){
let g;try{g=Array.from(navigator.getGamepads?.()||[]).find(x=>x?.connected)}catch{}
let get=i=>g?.buttons[i]?.value||0
let x=g?.axes[0]||0
const clAxis=max(0,g?.axes?.[3]||0)
const clStick=max(0,(clAxis-.08)/.92)
padInput={gas:get(7),brake:get(6),steer:Math.sign(x)*max(0,(abs(x)-.053)/.947),clutch:max(clStick,get(10))}
let btn=[get(3),get(1),get(8),get(9),get(4),get(5),get(12),get(13),get(15),get(2),get(0),get(14)]
for(let [i,k] of ['KeyC','KeyN',idx?'Digit1':'Digit2','KeyR','KeyZ','KeyV','KeyL','KeyX','Backquote','KeyQ','KeyE','KeyH'].entries())if(btn[i]&&!prevButtons[i]&&!$('guide').open)actions[k]()
prevButtons=btn
if(!!g!==gameConnected)gameConnected=!!g}
function input(){
let get=(k,k2)=>steerKeys[k]||steerKeys[k2]||manual[k]||0
return {gas:max(get('KeyW','ArrowUp'),padInput.gas),brake:max(get('KeyS','ArrowDown'),get('Space'),padInput.brake),steer:(get('KeyD','ArrowRight')-get('KeyA','ArrowLeft'))||analogSteer||padInput.steer,clutch:max(get('ShiftLeft','ShiftRight'),analogClutch,sliderClutch,padInput.clutch)}}
let ticks=[]
let pol=(a,r)=>[109+Math.sin(a)*r,109-Math.cos(a)*r]
for(let i=0;i<61;i++){
let a=-2.12+4.24*i/60
let big=i%10===0
let p=document.createElementNS('http://www.w3.org/2000/svg','path')
p.setAttribute('d','M'+pol(a,big?85:91)+' L'+pol(a,99));p.setAttribute('stroke-width',big?3.4:2.1)
$('ticks').append(p);ticks.push(p)}
const vehBtn=$('vehSettingsBtn'),vehPanel=$('vehPanel')
const gfxPresetBtns=vehPanel?Array.from(vehPanel.querySelectorAll('[data-gfx-preset]')):[]
let activeMir='lr',lastVehHudMs=-1e9,lastRpmTick=-1
const forceVehHud=()=>{lastVehHudMs=-1e9}
if(vehBtn&&vehPanel){
 vehBtn.onclick=()=>{vehPanel.hidden=!vehPanel.hidden;vehBtn.setAttribute('aria-pressed',String(!vehPanel.hidden));forceVehHud();dirty=true;hud()}
 vehPanel.querySelector('.close').onclick=()=>{vehPanel.hidden=true;vehBtn.setAttribute('aria-pressed','false');dirty=true}
 $('cabIgn').onclick=()=>runCabAction('ignition')
 $('cabBrake').onclick=()=>runCabAction('handbrake')
 $('cabWiper').onclick=()=>runCabAction('wiper')
 $('cabWash').onclick=()=>runCabAction('washer')
 $('cabFan').onclick=()=>runCabAction('fan')
 $('cabDome').onclick=()=>runCabAction('dome')
 if($('cabVisor'))$('cabVisor').onclick=()=>runCabAction('visor')
 if($('cabCurtains'))$('cabCurtains').onclick=()=>runCabAction('curtains')
 if($('cabRearWin'))$('cabRearWin').onclick=()=>runCabAction('rearWin')
 if($('cabAux'))$('cabAux').onclick=()=>runCabAction('aux')
 for(const [id,prop] of [['seatY','seatY'],['seatZ','seatZ'],['colTilt','colTilt'],['colReach','colReach']]){
  $(id).oninput=e=>{truck[prop]=+e.target.value;applyCockpitErgonomics(truck);saveSettings();dirty=true;hud()}
 }
 $('seatReset').onclick=()=>{
  Object.assign(truck,defaultSeatingFor(!!truck.v))
  applyCockpitErgonomics(truck);saveSettings();dirty=true;hud()
 }
 for(const btn of vehPanel.querySelectorAll('[data-mir]')){
  btn.onclick=()=>{
   activeMir=btn.dataset.mir
   for(const b of vehPanel.querySelectorAll('[data-mir]'))b.classList.toggle('active',b===btn)
   const [p,y]=truck.mirrorAdj?.[activeMir]||[0,0]
   $('mirPitch').value=p;$('mirYaw').value=y
  }
 }
 $('mirYaw').oninput=e=>{truck.mirrorAdj[activeMir][1]=+e.target.value;applyEicherMirrors(truck);saveSettings();dirty=true}
 $('mirPitch').oninput=e=>{truck.mirrorAdj[activeMir][0]=+e.target.value;applyEicherMirrors(truck);saveSettings();dirty=true}
 $('mirReset').onclick=()=>{
  for(const k of ['lr','lw','rr','rw'])truck.mirrorAdj[k]=[0,0]
  $('mirPitch').value=0;$('mirYaw').value=0;applyEicherMirrors(truck);saveSettings();dirty=true
 }
 $('extTilt').onclick=()=>{
  if(truck.v)return
  if(abs(truck.speed)*3.6>4){notice('Stop before tilting cab');return}
  truck.cabTiltGoal=truck.cabTiltGoal>0?0:.72
  if(truck.cabTiltGoal>0){truck.doorGoalL=0;truck.doorGoalR=0}
  dirty=true;hud()
 }
 $('extDoorL').onclick=()=>{
  if(truck.v)return
  if(abs(truck.speed)*3.6>6){notice('Stop to open door');return}
  if((truck.cabTiltGoal||0)>0||(truck.cabTilt||0)>.02){notice('Lower cab before opening door');return}
  truck.doorGoalL=truck.doorGoalL>0?0:1;dirty=true;hud()
 }
 $('extDoorR').onclick=()=>{
  if(truck.v)return
  if(abs(truck.speed)*3.6>6){notice('Stop to open door');return}
  if((truck.cabTiltGoal||0)>0||(truck.cabTilt||0)>.02){notice('Lower cab before opening door');return}
  truck.doorGoalR=truck.doorGoalR>0?0:1;dirty=true;hud()
 }
 $('extRear').onclick=()=>{if(!truck.v){truck.cargoRearGoal=truck.cargoRearGoal>0?0:1;dirty=true;hud()}}
 $('extWash').onclick=()=>{startTruckWash(truck,2.0);dirty=true;hud()}
 $('extWinL').oninput=e=>{if(!truck.v){truck.winGoalL=+e.target.value;dirty=true}}
 $('extWinR').oninput=e=>{if(!truck.v){truck.winGoalR=+e.target.value;dirty=true}}
 vehPanel.addEventListener('click',forceVehHud);vehPanel.addEventListener('input',forceVehHud)
 for(const btn of gfxPresetBtns){
  btn.onclick=()=>applyGraphicsSettings(btn.dataset.gfxPreset==='auto'?(renderer.getAutoGraphics?renderer.getAutoGraphics():applyGraphicsPreset('medium')):applyGraphicsPreset(btn.dataset.gfxPreset),true)
 }
 const cycleOpt=(list,val)=>list[(list.indexOf(val)+1)%list.length]
 if($('gfxShadows'))$('gfxShadows').onclick=()=>applyGraphicsSettings({...graphicsCfg,preset:'custom',shadows:cycleOpt(SHADOW_TIERS,graphicsCfg.shadows)},true)
 if($('gfxAo'))$('gfxAo').onclick=()=>applyGraphicsSettings({...graphicsCfg,preset:'custom',ao:cycleOpt(AO_MODES,graphicsCfg.ao)},true)
 if($('gfxRefl'))$('gfxRefl').onclick=()=>applyGraphicsSettings({...graphicsCfg,preset:'custom',reflections:cycleOpt(REFLECTION_TIERS,graphicsCfg.reflections)},true)
 if($('gfxAa'))$('gfxAa').onclick=()=>applyGraphicsSettings({...graphicsCfg,preset:'custom',aa:cycleOpt(AA_TIERS,graphicsCfg.aa)},true)
 for(const btn of vehPanel.querySelectorAll('[data-time-min]')){
  btn.onclick=()=>setWorldClock(Number(btn.dataset.timeMin))
 }
 if($('skyTimeSlider'))$('skyTimeSlider').oninput=e=>setWorldClock(Number(e.target.value))
 if($('skySpeed'))$('skySpeed').onclick=()=>syncTimeScale(cycleOpt(TIME_SCALES,timeScale),true)
}
function hud(){
let t=truck;readings(t);job.draw(t,mode)
if(vehBtn&&vehPanel){
 vehBtn.setAttribute('aria-pressed',String(!vehPanel.hidden))
 const nowHud=performance.now()
 if(!vehPanel.hidden&&nowHud-lastVehHudMs>=95){
  lastVehHudMs=nowHud
  $('vehPanelTitle').textContent=(t.v?'Volvo':'Vajra')+' settings'
  const lim=SEAT_LIMITS[t.v?'volvo':'eicher']
  $('seatZ').min=String(lim.seatZ[0]);$('seatZ').max=String(lim.seatZ[1])
  $('seatY').value=t.seatY||0;$('seatZ').value=t.seatZ||0
  $('colTilt').value=t.colTilt||0;$('colReach').value=t.colReach||0
  $('seatYVal').textContent=Math.round((t.seatY||0)*1000)+' mm'
  $('seatZVal').textContent=Math.round((t.seatZ||0)*1000)+' mm'
  $('colTiltVal').textContent=((t.colTilt||0)*180/pi).toFixed(1)+'°'
  $('colReachVal').textContent=Math.round((t.colReach||0)*1000)+' mm'
  const [mp,my]=t.mirrorAdj?.[activeMir]||[0,0]
  $('mirPitch').value=mp;$('mirYaw').value=my
  $('eicherCabSec').hidden=!!t.v
  $('vehWinSec').hidden=!!t.v
  for(const id of ['extTilt','extDoorL','extDoorR','extRear'])$(id).hidden=!!t.v
  $('extWash').textContent='Wash: '+Math.round((t.dirt||0)*100)+'%'
  if(!t.v){
   $('cabIgn').textContent='Key: '+(t.ignition==='running'?'RUN':t.ignition==='starting'?'START':t.acc?'ACC':'OFF')
   $('cabIgn').classList.toggle('on',t.ignition!=='off'||t.acc)
   $('cabBrake').textContent='Park: '+(t.handbrake?'ON':'OFF')
   $('cabBrake').classList.toggle('on',!!t.handbrake)
   $('cabWiper').textContent='Wiper: '+['OFF','INT','LO','HI'][t.wiperMode||0]
   $('cabWiper').classList.toggle('on',(t.wiperMode||0)>0)
   $('cabFan').textContent='Fan: '+['OFF','1','2','3'][t.fanSpeed||0]
   $('cabFan').classList.toggle('on',(t.fanSpeed||0)>0)
   $('cabDome').textContent='Light: '+(t.domeLight?'ON':'OFF')
   $('cabDome').classList.toggle('on',!!t.domeLight)
   if($('cabVisor')){$('cabVisor').textContent='Visor: '+(t.sunVisorGoal?'DOWN':'UP');$('cabVisor').classList.toggle('on',!!t.sunVisorGoal)}
   if($('cabCurtains')){$('cabCurtains').textContent='Curtains: '+(t.curtainsGoal?'CLOSED':'OPEN');$('cabCurtains').classList.toggle('on',!!t.curtainsGoal)}
   if($('cabRearWin')){$('cabRearWin').textContent='Rear win: '+(t.rearWinGoal?'OPEN':'CLOSED');$('cabRearWin').classList.toggle('on',!!t.rearWinGoal)}
   if($('cabAux')){$('cabAux').textContent='Aux LED: '+(t.auxLight?'ON':'OFF');$('cabAux').classList.toggle('on',!!t.auxLight)}
   $('extTilt').textContent='Cab: '+((t.cabTiltGoal||0)>0?'TILTED':'CLOSED')
   $('extTilt').classList.toggle('on',(t.cabTiltGoal||0)>0)
   $('extDoorL').textContent='Door L: '+((t.doorGoalL||0)>0?'OPEN':'CLOSED')
   $('extDoorL').classList.toggle('on',(t.doorGoalL||0)>0)
   $('extDoorR').textContent='Door R: '+((t.doorGoalR||0)>0?'OPEN':'CLOSED')
   $('extDoorR').classList.toggle('on',(t.doorGoalR||0)>0)
   $('extRear').textContent='Rear doors: '+((t.cargoRearGoal||0)>0?'OPEN':'CLOSED')
   $('extRear').classList.toggle('on',(t.cargoRearGoal||0)>0)
   $('extWinL').value=t.winGoalL||0;$('extWinR').value=t.winGoalR||0
  }
  for(const btn of gfxPresetBtns){
   btn.classList.toggle('active',btn.dataset.gfxPreset===graphicsCfg.preset)
  }
  const cap=s=>s?s[0].toUpperCase()+s.slice(1):''
  if($('gfxShadows')){$('gfxShadows').textContent='Shadows: '+cap(graphicsCfg.shadows);$('gfxShadows').classList.toggle('on',graphicsCfg.shadows!=='off')}
  if($('gfxAo')){$('gfxAo').textContent='AO: '+(graphicsCfg.ao==='ssao'?'SSAO':cap(graphicsCfg.ao));$('gfxAo').classList.toggle('on',graphicsCfg.ao!=='off')}
  if($('gfxRefl')){$('gfxRefl').textContent='Reflections: '+cap(graphicsCfg.reflections);$('gfxRefl').classList.toggle('on',graphicsCfg.reflections!=='low')}
  if($('gfxAa')){$('gfxAa').textContent='AA: '+cap(graphicsCfg.aa);$('gfxAa').classList.toggle('on',graphicsCfg.aa!=='low')}
  if($('gfxPerf')){
   const st=perfMon.getStats()
   $('gfxPerf').textContent=st.fps>0?`${Math.round(st.fps)} FPS (1% ${Math.round(st.low1Fps)}) · ${st.frameMs.toFixed(1)} ms`:'—'
  }
  if($('gfxBench')){
   const z=describeLocation(t.x,t.z,t.roadY||0),ss=city?.getStreamStats?.(),ri=renderer.getRenderInfo?.()
   $('gfxBench').textContent=`${z.zone} · Chunks ${ss?.loadedChunks||0} (LOD0 ${ss?.detailChunks||0}) · ${ri?.calls||0} draws`
  }
  const lp=renderer.getLighting?.()
  if($('skyPhase'))$('skyPhase').textContent=formatWorldTime(t.worldTimeMin)+' · '+(lp?.phase||'Day')+(t.sunVisorBlocking?' · Visor ON':'')
  if($('skyTimeSlider'))$('skyTimeSlider').value=String(Math.floor(((t.worldTimeMin||0)%1440+1440)%1440))
  if($('skySpeed')){$('skySpeed').textContent='Cycle: '+(timeScale===0?'Paused':timeScale+'x');$('skySpeed').classList.toggle('on',timeScale>1)}
 }
}
 if($('diagBar')){
  const diagOn=isDiagnosticActive(t),accelOn=isAcceleratedTestingActive(t)
  $('diagBar').hidden=!(diagOn||accelOn)
  if($('diagBarText')){
   const dScale=getDeteriorationTestScale(t)
   $('diagBarText').textContent=diagOn?'Diagnostic mode · saves protected':`Dev failure test (Exp ${getFailureAccelScale(t)}x${dScale>1?' · Det '+dScale+'x':''}) · saves protected`
  }
  if($('diagOpenBtn'))$('diagOpenBtn').textContent=diagOn?'Test Failures':'Dev Panel (F9)'
  if($('diagExitBtn'))$('diagExitBtn').textContent=diagOn?'Exit Diagnostic':'Exit & Restore'
 }
 const canShift=t.ignition==='running'||t.ignition==='stalled'
 const inNeutral=canShift&&!t.gear
 $('gearDown').disabled=!canShift||(t.dir<0&&t.gear>0)
 $('gearUp').disabled=!canShift||(t.dir>0&&t.gear>=gears(t.v).length)
 $('gearUp').classList.toggle('upshift',t.rev>.88&&t.dir>0&&t.gear<gears(t.v).length)
 $('gearNeutral').disabled=!canShift
 $('gearNeutral').classList.toggle('active',inNeutral)
 $('gearNeutral').setAttribute('aria-pressed',String(inNeutral))
 $('touchIgn').classList.toggle('lit',t.ignition==='running')
 const tipEl=$('tipBtn'),axleEl=$('axleBtn')
 if(tipEl){
  tipEl.hidden=!t.v
  tipEl.disabled=t.ignition!=='running'
  if(t.v){
   const deg=round((t.tip||0)*180/pi),up=(t.tipGoal||0)>.4||deg>2
   tipEl.title=t.ignition==='running'?'Hydraulic tipper (U)':'Start engine to operate hydraulic tipper'
   tipEl.classList.toggle('active',up)
   tipEl.setAttribute('aria-pressed',up)
   tipEl.querySelector('span').textContent=deg>1?deg+'°':'Dump'
  }
 }
 axleEl.hidden=!!t.v
 $('overload').hidden=!axleOverloaded(t)
 if(!t.v){
  const enabled=!!t.liftGoal&&!t.liftAutoRaiseBlocked,changing=t.lift!==t.liftGoal||!!t.liftPassiveLowering
  axleEl.disabled=t.ignition!=='running'
  axleEl.title=enabled?'Lower axle (U)':'Lift axle when stopped (U)'
  axleEl.classList.toggle('active',enabled)
  axleEl.setAttribute('aria-pressed',enabled)
  axleEl.querySelector('span').textContent=t.liftPassiveLowering?'Lowering':changing?(enabled?'Raising':'Lowering'):(enabled?'Lift on':'Lift off')
  if(!$('overload').hidden){
   const release=$('releaseAxle'),label=$('overloadText'),hint=$('overload').querySelector('small')
   const lowAirLock=(!enabled||t.lift<=.02)&&(t.liftAir??8.5)<1.5
   const warning=lowAirLock?'Overload — restore suspension pressure or reduce cargo':'Overload · '+t.payload/1000+' t'
   if(hint)hint.textContent=lowAirLock?'Restore suspension pressure or reduce cargo':'Lower axle to drive'
   if(lowAirLock){
    release.disabled=true
    release.textContent='Low air'
   }else if(release.disabled===enabled||release.textContent==='Low air'){
    release.disabled=!enabled
    release.textContent=enabled?'Lower axle':'Lowering…'
   }
   if(label.textContent!==warning)label.textContent=warning
  }
 }
$('speed').textContent=round(abs(t.speed)*3.6);$('gear').textContent=displayGear(t)
 const fuel=fuelText(t)+' / '+t.fuelCap+' L',coolant=temperature(t),engTempStr=engineTemperature(t)
 const color=t.fuel<10?'#d93829':t.fuel<45?'#e69500':'#149f8a'
 const fill=t.fuel/t.fuelCap*100+'%'
 $('fuelBar').style.width=fill;$('fuelBar').style.background=color
 $('fuelVal').textContent=fuel;$('tempVal').textContent=engTempStr
 $('tyreVal').textContent=Math.min(...t.tyres.flat().map(r=>r.bar)).toFixed(1)+' bar'
 $('cabInstHint').textContent=getActiveFailures(t).length?getActiveFailures(t).length+' FAULT':'Open'
 if(!$('telemetry').hidden){
  $('cargoPanel').hidden=!!t.v
  if(!t.v){
   $('cargo').disabled=!!t.speed
   $('cargo').value=t.payload
   $('liftAir').textContent=t.liftAir.toFixed(1)+' bar'
   $('liftAir').style.color=t.liftAirLow?'#d93829':''
   $('cargoValue').textContent=t.payload/1000+' t'
   $('cargoHint').textContent=t.speed?'Stop to adjust cargo':'Lower axle at '+t.liftThreshold/1000+' t or more'
  }
  $('truckName').textContent=t.v?'Volvo FMX D11':'Vajra Pro 6480 XP'
  $('diesel').textContent=fuel
  $('engTempVal').textContent=engTempStr
  $('engTempVal').style.color=(t.engineTemp??t.temp??32)>=118?'#d93829':(t.engineTemp??t.temp??32)>=106?'#e69500':''
  $('coolant').textContent=coolant+(t.overheating?' !':t.coolantLow?' LOW':'')
  $('coolant').style.color=(t.overheating||t.coolantLow)?'#d93829':''
  $('clockVal').textContent=formatWorldTime(t.worldTimeMin)
  const hm=getEffectiveHeadlightMode(t)
  $('headlightVal').textContent=hm===HEADLIGHT_HIGH?(t.highBeamFlash?'FLASH':'HIGH'):hm===HEADLIGHT_LOW?'LOW':'OFF'
  $('headlightVal').style.color=hm===HEADLIGHT_HIGH?'#38bdf8':hm===HEADLIGHT_LOW?'#34d399':''
  const airP=t.airPrimary??t.air??0,airS=t.airSecondary??t.air??0
  $('brakeAir').textContent=`P ${airP.toFixed(1)} / S ${airS.toFixed(1)} bar`
  $('brakeAir').style.color=(t.airPrimaryLow||t.airSecondaryLow||t.airLow||t.emergencySpringBrake)?'#d93829':''
  $('fuelFill').style.width=fill;$('fuelFill').style.background=color
  if($('batVal')){
   const tag=t.batDead?' DEAD':t.batCharging?' CHG':t.batDischarging?' DIS':t.batLow?' LOW':''
   const bv=(t.battery??25.2).toFixed(1)+' V'+tag
   $('batVal').textContent=bv
   $('batVal').style.color=(t.batLow||t.batDead||(t.battery??25.2)<23.2)?'#d93829':t.batDischarging&&t.ignition==='running'?'#e69500':''
  }
  if($('socVal')){
   $('socVal').textContent=Math.round(t.batCharge??100)+'%'
   $('socVal').style.color=(t.batCharge??100)<25?'#d93829':''
  }
  if($('batCurVal')){
   const net=t.netAmps??0
   $('batCurVal').textContent=(net>0.05?'+':'')+net.toFixed(1)+' A'
   $('batCurVal').style.color=net<-.05?'#d93829':net>.05?'#149f8a':''
  }
  if($('altVal')){
   const gen=max(0,t.altAmps??0)
   const cond=t.altCondition||(t.altFault?'FAILED':'OFF')
   $('altVal').textContent=cond==='FAILED'?'0 A · FAIL':gen.toFixed(0)+' A'
   $('altVal').style.color=(cond==='FAILED'||(cond==='DEGRADED'&&t.ignition==='running'))?'#d93829':''
  }
  if($('altCapVal')){
   const avail=max(0,t.altMaxAvail??0)
   const cond=t.altCondition||'OFF'
   const sevPct=round((t.altSeverity??0)*100)
   $('altCapVal').textContent=cond==='FAILED'?'0 A · FAIL':cond==='DEGRADED'?`${avail.toFixed(0)} A · DEG ${sevPct}%`:`${avail.toFixed(0)} A · ${cond}`
   $('altCapVal').style.color=cond==='FAILED'?'#d93829':cond==='DEGRADED'?'#e69500':''
  }
  if($('elecLoadVal')){
   $('elecLoadVal').textContent=max(0,t.loadAmps??0).toFixed(1)+' A'
  }
  if($('starterVal')){
   const st=t.starterState==='failed'?'FAIL':t.starterOverheated?'HOT!':t.starterState==='cranking'?'CRANK':t.starterState==='click'?'CLICK':Math.round(t.starterTemp??32)+' °C'
   $('starterVal').textContent=st
   $('starterVal').style.color=(t.starterState==='failed'||t.starterOverheated||t.starterState==='click')?'#d93829':''
  }
  if($('oilVal')){
   $('oilVal').textContent=(t.oilBar??0).toFixed(1)+' bar'
   $('oilVal').style.color=t.oilLow?'#d93829':''
  }
  if($('coolLvlVal')){
   const cap=t.coolantCap||34,lvl=t.coolant??cap
   $('coolLvlVal').textContent=lvl.toFixed(1)+'/'+cap+' L'
   $('coolLvlVal').style.color=t.coolantLow?'#d93829':''
  }
  if($('oilLvlVal')){
   const cap=t.oilCap||24,lvl=t.oil??cap,ot=Math.round(t.oilTemp??32)
   $('oilLvlVal').textContent=lvl.toFixed(1)+' L · '+ot+'°'
   $('oilLvlVal').style.color=(t.oilLevelLow||ot>=118)?'#d93829':''
  }
  if($('maintVal')){
   const ms=getMaintenanceStatus(t)
   const actIds=getActiveFailures(t)
   $('maintVal').textContent=actIds.length?`${actIds.length} ACTIVE`:ms.status
   $('maintVal').title=ms.operatingHours.toFixed(1)+' h · '+ms.kmSinceService.toFixed(1)+' km since service'+(ms.warnings.length?' · '+ms.warnings.join(', '):'')
   $('maintVal').style.color=(actIds.length||ms.status==='WARN'||ms.status==='OVERDUE')?'#d93829':ms.status==='DUE'?'#e69500':''
  }
  if($('wearVal')){
   $('wearVal').textContent=Math.round(t.tyreWear??100)+'/'+Math.round(t.brakeWear??100)+'%'
   $('wearVal').style.color=Math.min(t.tyreWear??100,t.brakeWear??100)<25?'#d93829':''
  }
  if($('refuelBtn'))$('refuelBtn').disabled=abs(t.speed)>.1||t.fuel>=t.fuelCap
  if($('refuelFullBtn'))$('refuelFullBtn').disabled=abs(t.speed)>.1||t.fuel>=t.fuelCap
  if($('refillCoolBtn'))$('refillCoolBtn').disabled=abs(t.speed)>.1
  if($('changeOilBtn'))$('changeOilBtn').disabled=abs(t.speed)>.1
  if($('serviceBtn'))$('serviceBtn').disabled=abs(t.speed)>.1
  if($('exhBrakeBtn')){
   $('exhBrakeBtn').textContent='Exh Brk: '+(t.exhaustBrake?'ON':'OFF')
   $('exhBrakeBtn').classList.toggle('on',!!t.exhaustBrake)
  }
  if($('diffLockBtn')){
   $('diffLockBtn').textContent='Diff Lock: '+(t.diffLock?'ON':'OFF')
   $('diffLockBtn').classList.toggle('on',!!t.diffLock)
  }
  if($('manClutchBtn')){
   $('manClutchBtn').textContent='Clutch: '+(t.manualClutch?'MAN':'AUTO')
   $('manClutchBtn').classList.toggle('on',!!t.manualClutch)
  }
  if($('airLeakBtn')){
   $('airLeakBtn').textContent='Brake air leak: '+((t.airLeak||0)>0?'ON':'OFF')
   $('airLeakBtn').classList.toggle('on',(t.airLeak||0)>0)
   $('airLeakBtn').style.gridColumn=t.v?'span 2':''
  }
  if($('suspLeakBtn')){
   const sLeak=!t.v&&isFailureActive(t,'liftAxleAirLeak')
   $('suspLeakBtn').hidden=!!t.v
   $('suspLeakBtn').textContent='Suspension leak: '+(sLeak?'ON':'OFF')
   $('suspLeakBtn').classList.toggle('on',sLeak)
  }
  if($('coolLeakBtn')){
   const cLeak=isFailureActive(t,'coolantLeak')
   $('coolLeakBtn').textContent='Coolant leak: '+(cLeak?'ON':'OFF')
   $('coolLeakBtn').classList.toggle('on',cLeak)
  }
  if($('fuelLeakBtn')){
   const fLeak=isFailureActive(t,'fuelLeak')
   $('fuelLeakBtn').textContent='Fuel leak: '+(fLeak?'ON':'OFF')
   $('fuelLeakBtn').classList.toggle('on',fLeak)
  }
  if($('boostVal'))$('boostVal').textContent=(t.boost||0).toFixed(1)+' bar'
  if($('brkTempVal')){
   $('brkTempVal').textContent=Math.round(t.brakeTemp??32)+' °C'
   $('brkTempVal').style.color=(t.brakeTemp??32)>255?'#d93829':''
  }
  if($('cltTempVal')){
   $('cltTempVal').textContent=Math.round(t.clutchTemp??32)+' °C'
   $('cltTempVal').style.color=(t.clutchTemp??32)>220?'#d93829':''
  }
  if($('compVal')){
   const cSev=getFailureSeverity(t,'airCompressorFailure')
   const cTxt=cSev>=.95?'FAIL':cSev>0?`DEG ${round((1-cSev)*100)}%`:t.springBrake&&!t.handbrake?'SPR!':(t.lowAirWarning||t.airLow)?'LOW!':t.ignition!=='running'?'OFF':(t.compCharging!==false?'CHG':'CUT')
   $('compVal').textContent=cTxt
   $('compVal').style.color=(cSev>=.95||t.lowAirWarning||t.airLow||(t.springBrake&&!t.handbrake))?'#d93829':cSev>0?'#e69500':''
  }
  if($('rollVal')){
   const pct=Math.min(100,Math.round((t.rollRisk||0)*100))
   $('rollVal').textContent=t.rolled?'ROLLED':pct+'%'
   $('rollVal').style.color=(t.rolled||(t.rollRisk||0)>.78)?'#d93829':''
  }
  if($('clutchVal'))$('clutchVal').textContent=Math.round((t.clutch||0)*100)+'%'
  const canvas=$('pressures'),version=t.pressureMap.version
  if(canvas.dataset.version!==idx+'-'+version){
   canvas.getContext('2d').drawImage(t.pressureMap.image,0,0)
   canvas.dataset.version=idx+'-'+version
   canvas.setAttribute('aria-label',t.tyres.map((row,i)=>'Axle '+(i+1)+' left to right '+row.map(r=>r.bar.toFixed(1)).join(', ')+' bar').join('. '))
  }
 }
const calHud=getGaugeCalibrationState(t)
const liveTick=Math.ceil((t.rpm||0)/40)
const rpmTick=calHud.active?round(liveTick*(1-calHud.blend)+calHud.frac*ticks.length*calHud.blend):liveTick
if(rpmTick!==lastRpmTick){lastRpmTick=rpmTick;ticks.forEach((p,i)=>p.setAttribute('stroke',i<rpmTick?'#f25821':i>53?'#e9a58d':'#99a5af'))}
const hlEffHud=getEffectiveHeadlightMode(t)
for(let [id,on,lit] of [['left',t.signal===-1,t.flags&1],['right',t.signal===1,t.flags&2],['hazard',t.signal===2,t.signal===2&&(t.flags&1)],['lamps',hlEffHud>0,hlEffHud>0]]){
 let b=$(id);b.setAttribute('aria-pressed',!!on);b.classList.toggle('lit',!!lit)
}
$('lamps').classList.toggle('high',hlEffHud===HEADLIGHT_HIGH)
$('lamps').classList.toggle('low',hlEffHud===HEADLIGHT_LOW)
$('lampModeTag').textContent=hlEffHud===HEADLIGHT_HIGH?'HIGH':hlEffHud===HEADLIGHT_LOW?'LOW':'OFF'

}
function simulate(dt,control){
let t=truck,other=trucks[1-idx]
if(t.run&&(control.brake>.08||control.gas>.1||abs(control.steer)>.15))t.run=null
if((wide)&&(control.gas||t.speed))setMode(1)
if(t.ignition==='off'&&control.gas&&!t.prompted){if(!t.engineSeized||abs(t.speed)<.2)notice(t.engineSeized?'Engine seized · Service truck to repair':'Start the engine first');t.prompted=true}
if(!control.gas)t.prompted=false
const hbMsg=checkHandbrakeAccelerate(t,control.gas||0,dt)
if(hbMsg)notice(hbMsg,true)
let x=t.x,z=t.z,yaw=t.yaw
control=before(t,control)
const hadFuel=t.fuel>0,wasStalled=!!t.stalled,wasRolled=!!t.rolled,wasSpring=!!(t.springBrake&&!t.handbrake),wasBatDead=!!t.batDead,wasHot=!!t.overheating,wasOilLow=!!t.oilLow
const wasSuspLeak=!t.v&&isFailureActive(t,'liftAxleAirLeak'),wasPassiveLower=!!t.liftPassiveLowering
const wasUnsupported=!t.v&&(t.lift||0)<=.02&&(t.liftAir??8.5)<1.5
const wasLowAirLock=!t.v&&t.payload>=t.liftThreshold&&(t.liftAir??8.5)<1.5
const wasWashing=(t.fluidState?.washRemaining||0)>0
advance(t,control,dt)
if(t._autoFailureEvents?.length){
 const evs=t._autoFailureEvents.splice(0)
 conditionSaver.flush(t)
 for(const ev of evs)failureNotifier.push(t,ev)
 failureSettings.sync()
 if(autoFailPanel.isOpen())autoFailPanel.sync()
 dirty=true
}
if(wasWashing&&!(t.fluidState?.washRemaining>0)){
 applyTyreDirt(t)
 conditionSaver.flush(t)
 dirty=true
}
const isSuspLeak=!t.v&&isFailureActive(t,'liftAxleAirLeak')
const isUnsupported=!t.v&&(t.lift||0)<=.02&&(t.liftAir??8.5)<1.5
const isLowAirLock=!t.v&&t.payload>=t.liftThreshold&&(t.liftAir??8.5)<1.5
if(hadFuel&&!t.fuel)notice('Out of fuel · Reset for 30 L')
if(!wasStalled&&t.stalled)notice(t.stallReason==='lowRpmGear'?`Engine turned off (low RPM in gear ${t.gear}) · Shift to 1 or N, then ~ / \``:'Engine stalled! Press clutch or N, then ~ / `',true)
if(!wasRolled&&t.rolled)notice('ROLLOVER! Press R to reset')
if(!wasSpring&&t.springBrake&&!t.handbrake)notice('LOW AIR! Spring parking brake engaged')
if(t.gearPopped)notice('Gear popped out under lugging!')
if(t.starterFailed){notice(t.starterFailed);t.starterFailed=''}
if(!wasBatDead&&t.batDead)notice('24V battery depleted · Charge batteries')
if(!wasHot&&t.overheating)notice('Engine overheating! Check coolant level')
if(!wasOilLow&&t.oilLow)notice('Low oil pressure! Check engine oil')
if(!wasLowAirLock&&isLowAirLock)notice('Overload — restore suspension pressure or reduce cargo')
else if(!wasPassiveLower&&t.liftPassiveLowering)notice('Lift axle lowering — insufficient air pressure')
else if(!wasUnsupported&&isUnsupported)notice('Lift axle unsupported')
else if(!wasSuspLeak&&isSuspLeak)notice('Suspension air leak')
let warning=move(t,{x,z,yaw},dt)
if(warning){notice(warning);job.hit()}
tyreTracks.update(t,mode)
if(mode==='town')job.update(t,dt);else job.cancel('Job cancelled: left Burdwan')
if(mode==='town'&&$('destination').value==='garage'&&!t.guided&&!t.ride?.link&&t.s>25)$('destination').value='bridge'
if(mode==='flat')advance(other,{gas:0,brake:0,steer:0},dt,{skipFailureSchedule:true})
 for(let u of trucks){
  if(u!==t&&mode!=='flat')continue
  place(u)
  if(u.updateTipper){
   if(u===t&&u.tipGoal>.01&&abs(u.speed)*3.6>12)u.tipGoal=0
   advanceTipper(u,dt)
  }
  selfCancel(u)
 }
 if(mode==='flat'&&(x!==t.x||z!==t.z)&&overlaps(t,other)){
 settleGrip(t);Object.assign(t,{x,z,yaw,speed:0,travel:0,run:null,record:null,pedal:0});notice('Truck contact · N then Q for reverse, or R to reset')}
 skids.update(t,mode)
 }
let accelSyncAccum=0
function idleReadout(t){
 const tyreSig=t.tyres?t.tyres.flat().map(r=>(r.punctured?'P':'')+(r.bar??0).toFixed(1)).join():''
 const activeSig=getActiveFailures(t).join(',')
 return [fuelText(t),temperature(t),engineTemperature(t),formatWorldTime(t.worldTimeMin),getEffectiveHeadlightMode(t),t.lcdPage||0,(t.airPrimary??t.air).toFixed(1),(t.airSecondary??t.air).toFixed(1),t.liftAir.toFixed(1),(t.lift||0).toFixed(2),(t.liftSupportFrac??0).toFixed(2),t.pressureMap.version,tyreSig,(t.battery??25.2).toFixed(1),Math.round(t.batCharge??100),(t.altAmps??0).toFixed(0),(t.netAmps??0).toFixed(1),t.starterState||'idle',(t.oilBar??0).toFixed(1),Math.round((t.coolant??0)*10),Math.round((t.oil??0)*10),Math.round(t.oilTemp??32),t.maintenanceStatus||'OK',activeSig,Math.round(t.tyreWear??100),Math.round(t.brakeWear??100)].join()
}
let lastFrameDt=1/60,lastPerfNow=performance.now()
function loop(now){
 const rawMs=now-lastPerfNow;lastPerfNow=now
 if(visible&&!$('guide').open)perfMon.sample(rawMs)
 let delta=clamp((now-time)/1000,0,renderer.gpu?.12:.285);time=now;lastFrameDt=delta
 gamepad()
 let i=input(),t=truck,other=trucks[1-idx]
 if(visible&&!$('guide').open){
 if(isHoverCamera(camMode)){
  const fwd=(steerKeys.KeyW||steerKeys.ArrowUp?1:0)-(steerKeys.KeyS||steerKeys.ArrowDown?1:0)
  const str=(steerKeys.KeyD||steerKeys.ArrowRight?1:0)-(steerKeys.KeyA||steerKeys.ArrowLeft?1:0)
  const up=(steerKeys.KeyE||steerKeys.Space?1:0)-(steerKeys.KeyQ?1:0)
  if(fwd||str||up){
   const turbo=(steerKeys.ShiftLeft||steerKeys.ShiftRight)?2.6:1
   const spd=clamp(hoverCam.y*.95,18,125)*turbo
   const fx=-sin(hoverCam.yaw),fz=-cos(hoverCam.yaw),rx=cos(hoverCam.yaw),rz=-sin(hoverCam.yaw)
   const len=Math.hypot(fwd,str)||1
   hoverCam.x=clamp(hoverCam.x+((fwd*fx+str*rx)/len)*spd*delta,WORLD_BOUNDS.minX,WORLD_BOUNDS.maxX)
   hoverCam.z=clamp(hoverCam.z+((fwd*fz+str*rz)/len)*spd*delta,WORLD_BOUNDS.minZ,WORLD_BOUNDS.maxZ)
   hoverCam.y=clamp(hoverCam.y+up*max(14,hoverCam.y*.75)*turbo*delta,2.2,420)
   dirty=true
  }
  i={gas:0,brake:0,steer:0,clutch:0}
 }
 for(let u of trucks)if((u===t||mode==='flat')&&syncLights(u,now))dirty=true
 const tipping=trucks.some(u=>u.updateTipper&&(u.tipGoal!==u.tip||u.gateMoving))
 const lifting=trucks.some(u=>u.updateLiftAxle&&(abs((u.liftGoal||0)-(u.lift||0))>1e-4||!!u.liftPassiveLowering))
 const fluidAnim=trucks.some(u=>!!u.fluidState?.activeVisuals)
 const dustAnim=trucks.some(u=>(u.dustState?.activeCount||0)>0)
 const eicherExtAnim=!t.v&&(abs((t.cabTiltGoal||0)-(t.cabTilt||0))>.002||abs((t.doorGoalL||0)-(t.doorL||0))>.002||abs((t.doorGoalR||0)-(t.doorR||0))>.002||abs((t.winGoalL||0)-(t.winL||0))>.002||abs((t.winGoalR||0)-(t.winR||0))>.002||abs((t.cargoSideGoalL||0)-(t.cargoSideL||0))>.002||abs((t.cargoSideGoalR||0)-(t.cargoSideR||0))>.002||abs((t.cargoRearGoal||0)-(t.cargoRear||0))>.002||((t.cabTilt||0)>.05&&t.ignition==='running'))
 const eicherAnim=eicherExtAnim||!t.v&&(displayGear(t)==='R'||(t.wiperMode||0)>0&&(t.ignition!=='off'||t.acc)||t.washer>0||(t.wiperSweep||0)>.005||((t.fanSpeed||0)>0&&(t.ignition!=='off'||t.acc))||abs((t.handbrake?1:0)-(t.handbrakeAnim||0))>.002||abs((t.sunVisorGoal?1:0)-(t.sunVisorAnim||0))>.002||abs((t.curtainsGoal?1:0)-(t.curtainsAnim||0))>.002||abs((t.rearWinGoal?1:0)-(t.rearWinAnim||0))>.002||abs((t.ignition==='starting'?1.35:t.ignition==='running'?.9:t.acc?.45:0)-(t.keyAnim||0))>.002||t.ignition==='starting')
 if(mode==='town'||camMode===6||t.ignition==='starting'||getGaugeCalibrationState(t).active||getTabletBootState(t).booting||cameraRig.isTransitioning()||abs(t.grade||0)>.004||(t.stallShudder||0)>.01||(t.handbrakeWarn||0)>0||tipping||lifting||fluidAnim||dustAnim||eicherAnim||t.ride?.activity>.0001||t.speed||t.run||i.gas||i.brake||i.steer||i.clutch||abs(t.steer)>.001||abs(t.curve)>.00001||abs(t.angle)>.00001||t.shift>0||t.lever.moving||other.lever.moving||abs(t.dip)+abs(t.dipVel)+abs(t.roll)+abs(t.heaveVel)+abs(other.dipVel)>.0001||t.brake>.001||t.pedal>.001||abs(t.rpm-(t.v?585:695))>1)dirty=true
// Simulate idle on quiet pads without forcing continuous 3D redraws.
accum+=delta
const old=!dirty&&idleReadout(t)
while(accum>=1/120){simulate(1/120,i);accum-=1/120}
conditionSaver.tick(t,delta)
if(autoFailPanel.isOpen()){
 accelSyncAccum+=delta
 if(accelSyncAccum>=.1){accelSyncAccum=0;autoFailPanel.sync()}
}
if(!dirty){
 t.pressureUpdate()
 dirty=old!==idleReadout(t)
}
if(dirty){
if(!renderer.gpu&&(mode==='town'||t.speed||t.run||i.gas||i.brake||i.steer||pointers.size||abs(t.dipVel)>.001)){
if(!quick){quick=true;resize()}
clearTimeout(settle);settle=setTimeout(()=>{quick=false;resize()},290)}
for(let u of trucks){
 if(u!==truck&&mode!=='flat')continue
 u.lever.update(delta)
 updateEicherInterior(u,delta,now)
 if(!u.v)updateEicherExterior(u,delta,mode)
 if(abs(u.speed)>.04||(u.dustState?.activeCount||0)>0)updateDustAndDirt(u,delta,mode)
 updateFluidVisuals(u,delta,mode,camera?Math.hypot(camera.position.x-(u.x||0),camera.position.z-(u.z||0)):0,camera)
 for(let w of u.wheels)wheelPose(u,w,delta)
 syncLights(u,now);pose(u)
}
render();hud()}
}
sound();requestAnimationFrame(loop)
}
if(prefs.idx===1){idx=1;truck=trucks[1];$('eicher').classList.remove('selected');$('volvo').classList.add('selected')}
// Headlights always default to OFF on startup; sound enabled by default unless user explicitly muted
if(prefs.minimal)toggleHUD()
syncTimeScale(timeScale,false);applyGraphicsSettings(graphicsCfg,false);surface('town');$('loading').hidden=true;requestAnimationFrame(loop)
if(window.AudioContext)prepareAudio()
window.__haulBench=()=>({zone:describeLocation(truck.x,truck.z,truck.roadY||0).zone,place:describeLocation(truck.x,truck.z,truck.roadY||0).place,perf:perfMon.getStats(),stream:city?.getStreamStats?.(),render:renderer.getRenderInfo?.(),zones:BENCHMARK_ZONES})

canvas.addEventListener('webglcontextrestored',()=>{dirty=true;resize()})
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();clear();notice('Restoring graphics…')})
document.addEventListener('visibilitychange',()=>{if(!visible){trucks.forEach(t=>conditionSaver.flush(t));if(audioKit)audioKit.gain.gain.setTargetAtTime(0,audioKit.ac.currentTime,.05)}})
addEventListener('pagehide',()=>{trucks.forEach(t=>conditionSaver.flush(t));renderer.dispose?.()})
