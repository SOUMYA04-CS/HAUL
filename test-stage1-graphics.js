import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// Minimal headless DOM/canvas stub for Node verification
const ctx={
 fillRect(){},strokeRect(){},clearRect(){},save(){},restore(){},translate(){},scale(){},rotate(){},
 beginPath(){},arc(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},rect(){},clip(){},ellipse(){},
 createRadialGradient:()=>({addColorStop(){}}),
 createLinearGradient:()=>({addColorStop(){}}),
 fillText(){},strokeText(){},measureText:()=>({width:80}),drawImage(){},putImageData(){},setTransform(){},
 createImageData:(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
}
globalThis.document={createElement:()=>({width:128,height:256,getContext:()=>ctx})}
globalThis.Path2D=class{}

const {T,group,chrome,steel,rim,rubber,plastic}=await import('./dist/parts.js')
const {
 GRAPHICS_PRESETS,DEFAULT_GRAPHICS,LIGHTING_PROFILES,SHADOW_CONFIG,REFLECTION_CONFIG,AA_CONFIG,
 normalizeGraphicsSettings,applyGraphicsPreset,detectGraphicsPreset,
 createTruckPaintMaterial,createTruckGlassMaterial,createSkyEnvironment,
 attachContactAO,syncTruckContactAO,applySceneAnisotropy,createPerfMonitor,evaluateDayNightCycle,
 detectHardwareProfile,selectAutoGraphicsPreset
}=await import('./dist/graphics.js')
const {evaluateSunOcclusion}=await import('./dist/render.js')
const {buildEicherInterior,updateEicherInterior}=await import('./dist/eicherInterior.js')
const {lamps,syncLights,setHeadlightMode,HEADLIGHT_LOW}=await import('./dist/lights.js')
const {getCrankElectricalState,getGaugeCalibrationState,getTabletBootState,advanceStartupAnimations,triggerStartupAnimations}=await import('./dist/electrical.js')
const {navigatorMap}=await import('./dist/minimap.js')
const {interior,computeEicherClusterState}=await import('./dist/interior.js')
const {CAMERA_MODES,CAMERA_COUNT,getCameraMode,getCameraLabel,isInteriorCamera,isHoverCamera,createCameraRig}=await import('./dist/cameras.js')
const {paving,setRoadWetness}=await import('./dist/land.js')
const {model}=await import('./dist/physics.js')

// 1. Graphics quality presets & normalization
assert.equal(DEFAULT_GRAPHICS.preset,'medium')
assert.deepEqual(applyGraphicsPreset('low'),GRAPHICS_PRESETS.low)
assert.deepEqual(applyGraphicsPreset('high'),GRAPHICS_PRESETS.high)
const custom=normalizeGraphicsSettings({shadows:'high',ao:'contact',reflections:'low',aa:'medium'})
assert.equal(custom.preset,'custom')
assert.equal(detectGraphicsPreset(GRAPHICS_PRESETS.high),'high')
const fallback=normalizeGraphicsSettings({shadows:'bogus',ao:'invalid'})
assert.equal(fallback.shadows,'medium');assert.equal(fallback.ao,'contact')
assert.ok(SHADOW_CONFIG.low.mapSize<SHADOW_CONFIG.medium.mapSize&&SHADOW_CONFIG.medium.mapSize<SHADOW_CONFIG.high.mapSize)
assert.ok(REFLECTION_CONFIG.high.useProbe&&!REFLECTION_CONFIG.medium.useProbe&&!REFLECTION_CONFIG.low.useProbe)
assert.ok(AA_CONFIG.low.maxDpr<AA_CONFIG.medium.maxDpr&&AA_CONFIG.medium.maxDpr<AA_CONFIG.high.maxDpr)
console.log('1. Graphics quality presets (Low/Medium/High), custom detection & hardware tiers passed')

// 2. Day/night-ready lighting profiles & sky environment generator
for(const key of ['day','golden','overcast','dusk','night']){
 const p=LIGHTING_PROFILES[key]
 assert.ok(p&&p.exposure>0.8&&p.exposure<1.2,`Profile ${key} exposure must be physically bounded`)
 assert.ok(p.sunDir.length===3&&p.sunIntensity>0&&p.hemiIntensity>0)
}
assert.ok(LIGHTING_PROFILES.day.sunIntensity>LIGHTING_PROFILES.night.sunIntensity*4,'Night profile must be meaningfully darker than day')
const env=createSkyEnvironment(null,LIGHTING_PROFILES.day)
assert.ok(env.texture&&env.texture.isDataTexture,'Headless sky environment must produce valid equirectangular DataTexture')
env.dispose()
console.log('2. Day/night lighting profiles & sky environment builder passed')

// 3. Hero PBR materials (paint, glass, chrome, steel, rubber, plastic, road wetness)
const paintMat=createTruckPaintMaterial(0xe52628)
assert.ok(paintMat.isMeshPhysicalMaterial&&paintMat.clearcoat>=0.85&&paintMat.clearcoatRoughness<=0.12,'Truck paint must use clearcoat MeshPhysicalMaterial')
const glassMat=createTruckGlassMaterial(0x12212b,.76,true)
assert.ok(glassMat.isMeshPhysicalMaterial&&glassMat.ior===1.5&&glassMat.transparent&&glassMat.userData.glass,'Truck glass must use physical IOR clearcoat glass')
assert.ok(chrome.metalness>=0.9&&chrome.roughness<=0.12,'Chrome must be crisp metallic PBR')
assert.ok(rubber.roughness>=0.9&&rubber.metalness<=0.05,'Rubber must stay matte non-metallic')
assert.ok(steel.metalness>0.6&&rim.metalness>0.6&&plastic.metalness<0.1,'Metal vs plastic PBR separation must be distinct')
const roadMat=paving(64,64,()=>{})
assert.equal(roadMat.userData.street,true)
const dryRough=roadMat.roughness
setRoadWetness(0.85)
assert.ok(roadMat.roughness<dryRough-0.4&&roadMat.envMapIntensity>1.0,'Road wetness hook must lower roughness & increase reflections')
setRoadWetness(0)
assert.equal(roadMat.roughness,dryRough)
console.log('3. Hero PBR materials & road wetness reflection hook passed')

// 4. Grounded Contact AO & texture anisotropy
const trucks=[model(false),model(true)]
const sc=new T.Scene()
for(const t of trucks){
 t.root=group(sc);t.inside=group(t.root,0,0,-t.rear)
 attachContactAO(t,t.inside)
 assert.ok(t.contactAO&&t.contactAO.userData.floor&&t.contactAO.userData.contactAO)
}
syncTruckContactAO(trucks,'off')
assert.ok(trucks.every(t=>!t.contactAO.visible),'AO=off must hide contact AO planes')
syncTruckContactAO(trucks,'contact')
assert.ok(trucks.every(t=>t.contactAO.visible&&t.contactAO.material.opacity>0.35),'AO=contact must show contact AO planes')
syncTruckContactAO(trucks,'ssao')
assert.ok(trucks.every(t=>t.contactAO.visible&&t.contactAO.material.opacity<0.40),'AO=ssao must soften contact AO to prevent double-darkening')
assert.ok(applySceneAnisotropy(sc,8)>=1,'Anisotropy helper must update scene textures')
console.log('4. Grounded Contact AO & texture anisotropy helper passed')

// 5. Scalable 7-mode Camera Architecture (Dashboard removed), smooth transitions & clipping planes
assert.equal(CAMERA_COUNT,8)
assert.deepEqual(CAMERA_MODES.map(m=>m.key),['orbit','chase','cockpit','chaseClose','hood','bumper','cinematic','hover'])
assert.equal(getCameraLabel(0),'Orbit')
assert.equal(getCameraLabel(1),'Chase')
assert.equal(getCameraLabel(2),'Cockpit')
assert.equal(getCameraLabel(3),'Chase close')
assert.equal(getCameraLabel(4),'Hood')
assert.equal(getCameraLabel(5),'Bumper')
assert.equal(getCameraLabel(6),'Cinematic')
assert.equal(getCameraLabel(7),'Hover')
assert.equal(isInteriorCamera(2),true);assert.equal(isInteriorCamera(3),false)
assert.equal(isHoverCamera(7),true);assert.equal(isHoverCamera(0),false)
assert.ok(getCameraMode(2).near<=0.03&&getCameraMode(0).near>=0.12,'Cockpit near clip must stay tight while exterior near clip maximizes depth precision')

const rig=createCameraRig(),cam=new T.PerspectiveCamera(34,16/9,.025,500)
const t0=trucks[0];t0.x=0;t0.z=-50;t0.yaw=0;t0.speed=8;t0.ignition='running'
t0.root.position.set(0,0,-50);t0.root.updateMatrixWorld(true)
const center=(t,y=1.62,z=t.L*.5)=>new T.Vector3(0,y,z-t.rear).applyMatrix4(t.root.matrix)
const fit=()=>({point:center(t0),dist:14})
for(let modeId=0;modeId<CAMERA_COUNT;modeId++){
 rig.beginTransition(cam,modeId,Math.max(0,modeId-1),modeId===0)
 const spec=rig.apply(cam,{t:t0,trucks,mode:'town',camMode:modeId,aspect:16/9,pan:0.2,alt:0.25,zoom:1,wide:false,head:0,tilt:0,dt:1/60,center,fit,innerHeight:900})
 assert.equal(spec.id,modeId)
 assert.ok([cam.position.x,cam.position.y,cam.position.z,cam.fov].every(Number.isFinite),`Camera mode ${spec.key} produced non-finite transform`)
 assert.equal(cam.near,spec.near)
}
// Chase close must sit cleanly behind Vajra's 11.79m tailgate (zero cargo canopy clipping)
rig.beginTransition(cam,3,1,true)
rig.apply(cam,{t:t0,trucks,mode:'town',camMode:3,aspect:16/9,pan:.16,alt:.245,zoom:1,wide:false,head:0,tilt:0,dt:1/60,center,fit,innerHeight:900})
const rearTailZ=t0.z+(t0.L-t0.rear)
assert.ok(cam.position.z-rearTailZ>3.0&&cam.position.y>3.9,`Chase close must clear rear tailgate & canopy (behind=${(cam.position.z-rearTailZ).toFixed(2)}m, y=${cam.position.y.toFixed(2)}m)`)
// Exterior <-> Cockpit must snap cleanly without flying through the cargo bed
rig.beginTransition(cam,2,1,false)
assert.equal(rig.isTransitioning(),false,'Exterior-to-Cockpit switch must snap cleanly without clipping through the cargo canopy')
// Exterior <-> Exterior must retain smooth damped transitions
rig.beginTransition(cam,1,0,false)
assert.equal(rig.isTransitioning(),true)
for(let i=0;i<30;i++)rig.apply(cam,{t:t0,trucks,mode:'town',camMode:1,aspect:16/9,pan:0.2,alt:0.3,zoom:1,wide:false,head:0,tilt:0,dt:1/60,center,fit,innerHeight:900})
assert.equal(rig.isTransitioning(),false,'Camera transition must converge cleanly within 0.5 s')
rig.beginTransition(cam,7,0,true)
rig.apply(cam,{t:t0,trucks,mode:'town',camMode:7,aspect:16/9,pan:0,alt:.3,zoom:1,wide:false,head:0,tilt:0,hover:{x:-92,y:58,z:53,yaw:.4,pitch:-.8},dt:1/60,center,fit,innerHeight:900})
assert.ok(Math.abs(cam.position.x+92)<.01&&Math.abs(cam.position.y-58)<.01&&Math.abs(cam.position.z-53)<.01&&cam.far>=2000,'Hover camera must fly freely to exact world pose with extended far plane')
console.log('5. 8-mode camera rig (Orbit/Chase/Cockpit/Chase close/Hood/Bumper/Cinematic/Hover), transitions & clipping passed')

// 6. Perf monitor & DOM / renderer source integration checks
const pm=createPerfMonitor(10)
for(let i=0;i<10;i++)pm.sample(16.6667)
const st=pm.getStats()
assert.ok(Math.abs(st.fps-60)<0.2&&Math.abs(st.frameMs-16.67)<0.1)

const html=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
const mainSrc=readFileSync(new URL('./dist/main.js',import.meta.url),'utf8')
const renderSrc=readFileSync(new URL('./dist/render.js',import.meta.url),'utf8')
for(const id of ['gfxSec','gfxPerf','gfxShadows','gfxAo','gfxRefl','gfxAa'])assert.ok(html.includes(`id="${id}"`),`Missing graphics UI control #${id}`)
assert.ok(renderSrc.includes('ACESFilmicToneMapping')&&renderSrc.includes('SRGBColorSpace'),'Renderer must configure ACESFilmicToneMapping & SRGBColorSpace')
assert.ok(renderSrc.includes('snappedTarget')&&renderSrc.includes('DepthTexture')&&renderSrc.includes('resolveDepthBuffer:true')&&renderSrc.includes('inCockpit'),'Renderer must include texel-snapped shadows, MSAA WebGL2 DepthTexture SSAO, and sharp cockpit FXAA bypass')
assert.ok(mainSrc.includes('graphics:graphicsCfg')&&mainSrc.includes('KeyC:()=>setMode((camMode+1)%CAMERA_COUNT)'),'Settings persistence & 6-mode KeyC cycling must be wired')
console.log('6. Perf monitor, DOM settings integration & renderer source verification passed')
// 7. Continuous 24h Day -> Evening -> Night -> Dawn celestial cycle & 3D Driver Sun Visor blocking test
{
 const dawn=evaluateDayNightCycle(6*60+15)
 const day=evaluateDayNightCycle(14*60+35)
 const eve=evaluateDayNightCycle(17*60+10)
 const dusk=evaluateDayNightCycle(18*60+45)
 const night=evaluateDayNightCycle(3*60)
 assert.equal(dawn.phase,'Dawn')
 assert.equal(day.phase,'Day')
 assert.equal(eve.phase,'Evening')
 assert.equal(dusk.phase,'Dusk')
 assert.equal(night.phase,'Night')
 assert.ok(day.sunElevationDeg>40&&day.sunAlpha>0.95,'Midday sun must be high and bright')
 assert.ok(eve.sunElevationDeg>15&&eve.sunElevationDeg<23,'Evening (17:00) sun must sit right in Vajra sun visor elevation band (15-23 deg)')
 assert.ok(night.sunElevationDeg<-20&&night.sunAlpha===0,'Night must have sun below horizon')
 assert.ok(night.moonElevationDeg>15&&night.moonAlpha>0.8&&night.starAlpha>0.9,'Night (03:00) must show bright Moon and stars in the sky')
 assert.ok(day.sunIntensity>night.sunIntensity*4,'Daylight intensity must greatly exceed moonlight')

 // Real 3D Raycast test against Vajra's hinged driver sun visor at 17:00 Evening!
 const vt=model(false);lamps(vt)
 const vScene=new T.Scene()
 vt.root=group(vScene);vt.inside=group(vt.root,0,0,-vt.rear)
 buildEicherInterior(vt,vt.inside)
 vt.inside.updateMatrixWorld(true)
 const vCam=new T.PerspectiveCamera(44,16/9,.025,500)
 vCam.position.set(.598,2.704+(vt.seatY||0),1.809-.18+(vt.seatZ||0)).applyMatrix4(vt.inside.matrixWorld)
 vCam.lookAt(vCam.position.x,vCam.position.y+.1,vCam.position.z-20)
 vCam.updateMatrixWorld(true)
 // Visor UP (stowed) -> sun ray passes cleanly through windshield (unblocked!)
 vt.sunVisorGoal=0;vt.sunVisorAnim=0;updateEicherInterior(vt,1)
 const occUp=evaluateSunOcclusion(vCam,eve,vt,vScene,true)
 assert.equal(occUp.visible,true,'Evening sun at 17:00 must be visible through Vajra windshield')
 assert.equal(occUp.visorBlocked,false,'Stowed UP visor must NOT block evening sunlight')
 assert.equal(occUp.transmittance,1,'Unshaded evening sunlight must reach full glare transmittance')
 // Visor DOWN (deployed) -> 3D visor intercepts sun ray and blocks ~90% of sunlight glare!
 vt.sunVisorGoal=1;vt.sunVisorAnim=1;updateEicherInterior(vt,1)
 const occDown=evaluateSunOcclusion(vCam,eve,vt,vScene,true)
 assert.equal(occDown.visible,true)
 assert.equal(occDown.visorBlocked,true,'Deployed DOWN driver sun visor MUST physically intercept and block the 17:00 evening sun ray')
 assert.ok(occDown.transmittance<=0.15,`Deployed visor must cut sun glare transmittance strongly (got ${occDown.transmittance})`)
 for(const id of ['sunGlare','skySec','skyPhase','skyTimeSlider','skySpeed'])assert.ok(html.includes(`id="${id}"`),`Missing Sky & Time element #${id}`)
 console.log('7. 24h Sun/Moon/Star day-night cycle & 3D driver sun visor light-blocking raycast passed')
}
// 8. Hardware detection, automatic quality selection, sun config API & PMREM reuse check
{
 const hwLow=detectHardwareProfile({gpuName:'SwiftShader Software',cores:4,memoryGb:4,maxTextureSize:4096,isMobile:false})
 const hwMobile=detectHardwareProfile({gpuName:'Adreno 619',cores:8,memoryGb:6,maxTextureSize:4096,isMobile:true})
 const hwRtx3050=detectHardwareProfile({gpuName:'ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU Direct3D11)',cores:12,memoryGb:16,maxTextureSize:16384,maxSamples:4,isMobile:false})
 const hwHigh=detectHardwareProfile({gpuName:'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)',cores:16,memoryGb:16,maxTextureSize:16384,maxSamples:4,isMobile:false})
 assert.equal(selectAutoGraphicsPreset(hwLow).preset,'low','Software/low-RAM hardware must auto-select Low')
 assert.equal(selectAutoGraphicsPreset(hwMobile).preset,'low','Mobile touch device must auto-select Low')
 assert.equal(selectAutoGraphicsPreset(hwRtx3050).preset,'medium','RTX 3050 4GB + Ryzen 5 6600H + 16GB RAM must auto-select balanced Medium')
 assert.equal(selectAutoGraphicsPreset(hwHigh).preset,'high','High-end discrete GPU must auto-select High')
 assert.ok(renderSrc.includes('setSunConfig')&&renderSrc.includes('clearSunConfig'),'Renderer must expose direct sunlight direction & intensity config API')
 assert.ok(renderSrc.includes('const skyPmrem=new T.PMREMGenerator(r)'),'Renderer must reuse a single persistent PMREMGenerator to prevent shader/memory churn')
 assert.ok(renderSrc.includes('function renderMirror(')&&renderSrc.includes('function raycastFirstVisible(')&&renderSrc.includes('mirrorBgScene')&&renderSrc.includes('vec2 kOff[8]'),'Renderer must use GPU-native mirror render targets with horizon backdrop, visibility-pruned raycasting, and precomputed Vogel-disk SSAO')
 assert.ok(mainSrc.includes('matrixWorldAutoUpdate=vis')&&mainSrc.includes('rpmTick!==lastRpmTick'),'Main loop must skip hidden truck matrix traversal and avoid redundant per-frame SVG tick mutations')
 console.log('8. Hardware detection, auto quality selection, sun config API & PMREM leak prevention passed')
}
// 9. Ignition-gated dashboard tablet + cranking dimming (high-power/lights) & blinking (low-power electronics)
{
 const et=model(false);lamps(et)
 const cab=group()
 interior(et,cab)
 const drawn=[]
 const tabCanvas={width:512,height:512,getContext:()=>({...ctx,fillText(s){drawn.push(String(s))},strokeText(s){drawn.push(String(s))}})}
 const nav=navigatorMap({setAttribute(){},classList:{toggle(){}}},tabCanvas)
 nav.mount(et,cab)

 // 9a. Initial engine OFF (ignition='off', acc=false) -> dashboard tablet & FM radio are OFF
 et.ignition='off';et.acc=false;et.crank=0;et.domeLight=true;et.auxLight=true
 setHeadlightMode(et,HEADLIGHT_LOW)
 updateEicherInterior(et,.05,0);syncLights(et,0)
 const offSt=getCrankElectricalState(et)
 assert.equal(offSt.tabPowered,false,'Tablet must be OFF before ignition starts')
 assert.equal(et.radioDisplay.visible,false,'FM radio must be OFF before ignition starts')
 const fullHeadEm=et.headGlass.emissiveIntensity,fullDome=et.domePointLight.intensity,fullAux=et.auxPointLight.intensity
 assert.ok(fullHeadEm>0&&fullDome>1.0&&fullAux>0.5,'Headlights, dome & aux LED must illuminate normally at rest')
 drawn.length=0
 nav.update(et,'town',{cars:[],signals:[]},null,true,100)
 assert.equal(drawn.length,0,'Turned-off dashboard tablet must NOT render navigation UI text before ignition')

 // 9b. Start ignition & crank -> high-power lights DIM smoothly, low-power electronics BLINK!
 et.acc=true;et.ignition='starting'
 // Blink-OFF dip beat (p = 0.24)
 et.crank=.24
 const dipSt=getCrankElectricalState(et)
 assert.equal(dipSt.cranking,true);assert.equal(dipSt.tabPowered,true)
 assert.ok(dipSt.highPowerMult>0.2&&dipSt.highPowerMult<0.7,'High-power electronics/lights must dim (not black out) during cranking')
 assert.equal(dipSt.lowPowerOn,false,'Low-power electronics must blink OFF during starter voltage-dip window')
 updateEicherInterior(et,.05,200);syncLights(et,200)
 assert.ok(et.headGlass.emissiveIntensity>0&&et.headGlass.emissiveIntensity<fullHeadEm,'Headlights must dim during cranking')
 assert.ok(et.domePointLight.intensity>0.2&&et.domePointLight.intensity<fullDome,'Cabin dome light must dim during cranking')
 assert.equal(et.auxPointLight.intensity,0,'Low-power aux LED must blink OFF during cranking dip')
 assert.equal(et.radioDisplay.visible,false,'Low-power FM radio must blink OFF during cranking dip')
 drawn.length=0
 nav.update(et,'town',{cars:[],signals:[]},null,true,200)
 assert.equal(drawn.length,0,'Dashboard tablet must blink dark during cranking brownout dip')

 // Blink-ON recovery beat (p = 0.40) -> tablet & low-power electronics flicker ON noticeably DIMMED
 et.crank=.40
 const onBeat=getCrankElectricalState(et)
 assert.equal(onBeat.lowPowerOn,true,'Low-power electronics must blink back ON between crank dips')
 assert.ok(onBeat.lowPowerMult>0.15&&onBeat.lowPowerMult<0.55,`Low-power electronics must visibly dim even on blink-ON beats (got ${onBeat.lowPowerMult.toFixed(2)})`)
 updateEicherInterior(et,.05,300);syncLights(et,300)
 assert.ok(et.radioDisplay.visible&&et.radioDisplay.material.color.r<0.55,'FM radio display must visibly dim during cranking')
 assert.ok(et.auxPointLight.intensity>0&&et.auxPointLight.intensity<fullAux*0.55,'Low-power aux LED must visibly dim on blink-ON beats')
 drawn.length=0
 nav.update(et,'town',{cars:[],signals:[]},null,true,300)
 assert.ok(drawn.includes('HAUL Navigation'),'Dashboard tablet must wake up and display UI when ignition is active')

 // 9c. Engine running -> everything snaps back to full steady brightness
 et.ignition='running';et.crank=1;et.busPower=1
 updateEicherInterior(et,.05,500);syncLights(et,500)
 assert.equal(et.headGlass.emissiveIntensity,fullHeadEm,'Headlights must restore full brightness once running')
 assert.equal(et.domePointLight.intensity,fullDome,'Dome light must restore full brightness once running')
 assert.equal(et.auxPointLight.intensity,fullAux,'Aux LED must restore full brightness once running')
 assert.ok(et.radioDisplay.visible&&et.radioDisplay.material.color.r>0.98,'FM radio must restore full brightness once running')
 console.log('9. Ignition-gated dashboard tablet, cranking light dimming & low-power electronics blinking passed')
}
// 10. Startup gauge needle calibration sweep (LOW -> MAX -> LOW -> live) & tablet boot loading screen
{
 const stT=model(false);lamps(stT)
 const cab=group()
 interior(stT,cab)
 const bootDrawn=[]
 const tabCanvas={width:512,height:512,getContext:()=>({...ctx,fillText(s){bootDrawn.push(String(s))},strokeText(s){bootDrawn.push(String(s))}})}
 const nav=navigatorMap({setAttribute(){},classList:{toggle(){}}},tabCanvas)
 nav.mount(stT,cab)

 // 10a. Unstarted OFF truck: calibration inactive, tablet OFF
 stT.ignition='off';stT.acc=false;stT.rpm=0;stT.speed=0;stT.fuel=175;stT.temp=80;stT.gaugeCalib=-1;stT.tabBoot=-1
 assert.equal(getGaugeCalibrationState(stT).active,false)
 assert.equal(getTabletBootState(stT).powered,false)

 // 10b. Trigger startup (ignition ON) -> begins needle sweep & tablet boot loading screen
 stT.acc=true;stT.ignition='running';stT.rpm=695
 triggerStartupAnimations(stT,{sweep:true,boot:true,forceBoot:true})
 // Peak of sweep (~0.56 s): ALL needles hit MAX (1.0), tablet displays loading screen
 advanceStartupAnimations(stT,.56)
 const peakCal=getGaugeCalibrationState(stT)
 assert.equal(peakCal.active,true);assert.equal(peakCal.phase,'peak');assert.equal(peakCal.frac,1,'Needles must reach full MAX during calibration peak')
 const peakCluster=computeEicherClusterState(stT)
 assert.equal(peakCluster.speedFrac,1,'Speedometer needle must sweep to MAX')
 assert.equal(peakCluster.rpmFrac,1,'Tachometer needle must sweep to MAX')
 assert.equal(peakCluster.fuelFrac,1,'Fuel needle must sweep to MAX')
 assert.equal(peakCluster.coolantFrac,1,'Coolant temp needle must sweep to MAX')
 const midBoot=getTabletBootState(stT)
 assert.equal(midBoot.booting,true);assert.equal(midBoot.ready,false);assert.ok(midBoot.progress>0.3&&midBoot.progress<0.5)
 bootDrawn.length=0
 nav.update(stT,'town',{cars:[],signals:[]},null,true,100)
 assert.ok(bootDrawn.some(s=>/Calibrating|Initializing|Loading/i.test(s))&&bootDrawn.some(s=>/%/.test(s)),'Tablet must render boot loading screen with progress percentage')
 assert.ok(!bootDrawn.includes('GEAR'),'Live navigation telemetry must wait until tablet finishes loading')

 // 10c. Return to LOW (~1.15 s total): needles swing all the way back to 0 (LOW)
 advanceStartupAnimations(stT,.59)
 const lowCal=getGaugeCalibrationState(stT)
 assert.equal(lowCal.active,true);assert.ok(lowCal.frac<0.05,`Needles must return back down to LOW (got ${lowCal.frac.toFixed(3)})`)

 // 10d. Completion (~1.50 s total): needles settle onto live readings & tablet transitions to live map
 advanceStartupAnimations(stT,.35)
 assert.equal(getGaugeCalibrationState(stT).active,false,'Gauge calibration must complete cleanly')
 const liveCluster=computeEicherClusterState(stT)
 assert.ok(liveCluster.speedFrac===0&&Math.abs(liveCluster.fuelFrac-0.5)<0.01,'Needles must settle back to actual live sensor readings after sweep')
 assert.equal(getTabletBootState(stT).ready,true,'Tablet must finish loading screen cleanly')
 bootDrawn.length=0
 nav.update(stT,'town',{cars:[],signals:[]},null,true,400)
 assert.ok(bootDrawn.includes('HAUL Navigation')&&bootDrawn.includes('GEAR'),'Tablet must show live navigation map once boot loading completes')
 console.log('10. Startup gauge needle calibration sweep (MAX -> LOW) & tablet loading screen passed')
}
console.log('All Stage 1: Graphics Foundation tests passed!')
