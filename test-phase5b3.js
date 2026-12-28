import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'

// Headless DOM/canvas stub initialized before importing browser-dependent ES modules.
const ctx={
 fillRect(){},strokeRect(){},clearRect(){},fillText(){},strokeText(){},drawImage(){},putImageData(){},
 createImageData(w,h){return {data:new Uint8ClampedArray(4*w*h)}},
 measureText:()=>({width:120}),
 createLinearGradient:()=>({addColorStop(){}}),
 createRadialGradient:()=>({addColorStop(){}}),
 setTransform(){},rect(){},clip(){}
}
for(const op of ['beginPath','arc','moveTo','closePath','ellipse','lineTo','stroke','fill','rotate','save','restore','translate','scale'])ctx[op]=()=>{}
const nodes={},node=id=>nodes[id]??={id,hidden:false,disabled:false,value:'garage',textContent:'',title:'',dataset:{},style:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},querySelector:()=>({textContent:'',setAttribute(){}})}
globalThis.document={createElement:()=>({width:1024,height:1024,dataset:{},getContext:()=>ctx}),getElementById:node,body:node('body')}
globalThis.Path2D=class{}

const {model,advance,resetVehicle,defaultSeatingFor,DEFAULT_SEATING,SEAT_LIMITS,EICHER_COCKPIT_DZ}=await import('./dist/physics.js')
const {shiftGear}=await import('./dist/drivetrain.js')
const {ignite,checkHandbrakeAccelerate}=await import('./dist/drive.js')
const {buildFluidVisuals,updateFluidVisuals,sampleSurfaceSlope,getSeizureSmokeDensity,suppressSeizureSmoke,SEIZE_SMOKE_HIGH_SEC,SEIZE_SMOKE_FADE_SEC}=await import('./dist/fluids.js')
const {getSpec}=await import('./dist/specs.js')
const {activateFailure,repairFailure}=await import('./dist/failures.js')
const {EICHER_AUDIO_ASSETS,computeEicherLayerMix,prepareAudio,createEngine}=await import('./dist/diesel.js')
const {interior,computeEicherClusterState,handleEicherLcdButton,EICHER_LCD_PAGES,EICHER_BINNACLE_SPEC,eicherArchPoints}=await import('./dist/interior.js')
const {applyCockpitErgonomics,updateEicherInterior}=await import('./dist/eicherInterior.js')
const {chassis,cargo}=await import('./dist/chassis.js')
const {exterior}=await import('./dist/cab.js')
const {updateEicherExterior}=await import('./dist/eicherExterior.js')
const {REVERSE_CAM_ZONES,evaluateReverseProximity,scanReverseObstacles,createReverseCamRenderer}=await import('./dist/mirrors.js')
const {lamps}=await import('./dist/lights.js')
const {COCKPIT_GPS_SPEC,navigatorMap,cockpitFrame}=await import('./dist/minimap.js')
const {engineTemperature,formatWorldTime}=await import('./dist/telemetry.js')
const {T,group,mat}=await import('./dist/parts.js')

const html=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
const mainSrc=readFileSync(new URL('./dist/main.js',import.meta.url),'utf8')
const dieselSrc=readFileSync(new URL('./dist/diesel.js',import.meta.url),'utf8')

// 1. Audio asset presence, integrity & WAV header verification (14 clean extracted WAVs; raw full-length WAVs & old MP3s removed)
{
 const keys=Object.keys(EICHER_AUDIO_ASSETS)
 assert.deepEqual(keys,['startBeep','crank','fire','stop','idle','low','steady','med','high','decel','brakeLoop','brakeRelease','brakeStop','reverseBeep'])
 const removedOld=['eicher-beep.mp3','eicher-crank.mp3','eicher-idle.mp3','mixkit-truck-start-engine-1623.wav','mixkit-truck-accelerating-1617.wav','complete_stop(Stop_Stady).wav']
 for(const oldName of removedOld){
  assert.equal(existsSync(new URL('./dist/audio/'+oldName,import.meta.url)),false,`Old/raw audio file ${oldName} must be removed`)
 }
 for(const [k,rel] of Object.entries(EICHER_AUDIO_ASSETS)){
  const url=new URL('./dist/'+rel.replace('./',''),import.meta.url)
  assert.ok(existsSync(url),`Missing Eicher WAV audio asset ${rel}`)
  const buf=readFileSync(url)
  assert.ok(buf.length>=10000,`Audio asset ${k} unexpectedly tiny (${buf.length} B)`)
  assert.equal(buf.toString('ascii',0,4),'RIFF',`Audio asset ${k} must be valid RIFF WAV data`)
  assert.equal(buf.toString('ascii',8,12),'WAVE',`Audio asset ${k} must contain WAVE chunk`)
 }
 console.log('1. All 14 clean extracted Eicher WAV audio assets present and valid (raw full-length WAVs removed)')
}

// 2-5. WebAudio Eicher start-beep/crank/fire/stop/brake playback, failed-start isolation & Volvo isolation
{
 const started=[]
 class Param{constructor(){this.value=0}setTargetAtTime(v){this.value=v}setValueAtTime(v){this.value=v}exponentialRampToValueAtTime(v){this.value=v}}
 class Node{
  constructor(){for(const p of ['gain','frequency','Q','threshold','ratio','playbackRate'])this[p]=new Param()}
  connect(n){return n}disconnect(){}stop(){}
  start(...args){started.push({tag:this.buffer?.tag||'raw',loop:!!this.loop,args})}
 }
 const urlByBuf=new WeakMap()
 globalThis.AudioContext=class{
  constructor(){this.currentTime=0;this.state='running';this.destination=new Node()}
  createGain(){return new Node()}createBiquadFilter(){return new Node()}
  createDynamicsCompressor(){return new Node()}createBufferSource(){return new Node()}
  createOscillator(){return new Node()}
  createBuffer(c,n,rate){return {duration:n/rate,tag:'pcm',copyToChannel(){}}}
  async decodeAudioData(ab){
   const tag=urlByBuf.get(ab)||'unknown'
   return {duration:tag==='startBeep'?.28:tag==='crank'?.62:tag==='fire'?.88:1.4,tag,getChannelData:()=>new Float32Array(240)}
  }
 }
 globalThis.fetch=async url=>{
  const s=String(url)
  const b=readFileSync(url)
  const ab=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
  const tag=s.includes('eicher-start-beep')?'startBeep':s.includes('eicher-crank')?'crank':s.includes('eicher-fire')?'fire':s.includes('eicher-stop')?'stop':s.includes('eicher-brake-release')?'brakeRelease':s.includes('eicher-brake-stop')?'brakeStop':s.includes('eicher-reverse-beep')?'reverseBeep':s.includes('ignition-beep')?'volvoBeep':'layer'
  const origSlice=ab.slice.bind(ab)
  ab.slice=(...a)=>{const cp=origSlice(...a);urlByBuf.set(cp,tag);return cp}
  urlByBuf.set(ab,tag)
  return {ok:true,arrayBuffer:async()=>ab}
 }
 await prepareAudio()
 const kit=createEngine();kit.on=true
 await new Promise(r=>setTimeout(r,30))
 assert.equal(kit.hasAuthenticEicherAudio(),true,'Eicher clean WAV audio engine must load cleanly')

 const e=model(false);e.ignition='off';e.rpm=0;e.gear=0
 assert.equal(ignite(e),true)
 // Crank phase -> Eicher plays short start beep once + schedules crank, NO fire yet, NO Volvo beep
 kit.update(e,true,true);kit.update(e,true,true)
 assert.equal(started.filter(x=>x.tag==='volvoBeep').length,0,'Eicher must NOT play Volvo ignition beep')
 assert.equal(started.filter(x=>x.tag==='startBeep').length,1,'Eicher 280ms start beep must play exactly once')
 assert.equal(started.filter(x=>x.tag==='crank').length,1,'Eicher starter crank must trigger cleanly once per start')
 assert.equal(started.filter(x=>x.tag==='fire').length,0,'Firing clip must NOT play before combustion completes')

 // Advance real physics to engine firing -> RPM surge + fire clip plays ONCE, truck stays stationary
 let firedAt=-1,peakRpm=0
 for(let i=0;i<120*3;i++){
  advance(e,{gas:0,brake:0,steer:0},1/120)
  if(e.ignition==='running'){
   if(firedAt<0)firedAt=(i+1)/120
   peakRpm=Math.max(peakRpm,e.rpm)
  }
  assert.ok(Math.abs(e.speed)<1e-3,'Startup sequence must never auto-accelerate truck')
  kit.ac.currentTime=(i+1)/120
  kit.update(e,true,true)
 }
 assert.ok(firedAt>0.7&&firedAt<0.95,`Eicher firing timing must match physics (${firedAt.toFixed(3)}s)`)
 assert.ok(peakRpm>1100&&peakRpm<1300,`Tachometer RPM must surge realistically on firing (peak ${Math.round(peakRpm)})`)
 assert.ok(Math.abs(e.rpm-getSpec(false).idleRpm)<4,'Eicher RPM must settle cleanly to normal idle')
 assert.equal(started.filter(x=>x.tag==='fire').length,1,'Eicher combustion fire transient must play once on real ignition')

 // Stationary long-press brake with engine running must NEVER trigger brakeRelease or brakeStop!
 e.speed=0;e.brake=1.0;e.brakeDemand=1.0
 for(let j=0;j<25;j++){kit.ac.currentTime+=.08;kit.update(e,true,true)}
 e.brake=0.0;e.brakeDemand=0.0;kit.ac.currentTime+=.08;kit.update(e,true,true)
 assert.equal(started.filter(x=>x.tag==='brakeRelease').length,0,'Stationary long-press brake must NOT trigger brakeRelease')
 assert.equal(started.filter(x=>x.tag==='brakeStop').length,0,'Stationary long-press brake must NOT trigger brakeStop')

 // Brief/small moving brake tap must NOT trigger pneumatic air release!
 e.speed=6;e.brake=0.65;e.brakeDemand=0.65
 for(let j=0;j<3;j++){kit.ac.currentTime+=.08;kit.update(e,true,true)}
 e.brake=0.0;e.brakeDemand=0.0;kit.ac.currentTime+=.08;kit.update(e,true,true)
 assert.equal(started.filter(x=>x.tag==='brakeRelease').length,0,'Small moving brake tap must NOT trigger pneumatic air release')

 // Long/sustained moving brake pedal release triggers crisp effort-scaled pneumatic release once
 e.speed=7;e.brake=0.70;e.brakeDemand=0.70
 for(let j=0;j<13;j++){kit.ac.currentTime+=.08;kit.update(e,true,true)}
 e.brake=0.0;e.brakeDemand=0.0;kit.ac.currentTime+=.08;kit.update(e,true,true)
 assert.equal(started.filter(x=>x.tag==='brakeRelease').length,1,'Long sustained moving braking release must trigger eicher-brake-release.wav')

 // Long moving braking to a complete stop triggers brake-stop once, AND holding/releasing while stationary must NOT re-trigger brakeRelease!
 e.speed=8;e.brake=0.75;e.brakeDemand=0.75;for(let j=0;j<11;j++){kit.ac.currentTime+=.08;kit.update(e,true,true)}
 e.speed=0.2;kit.ac.currentTime+=.08;kit.update(e,true,true)
 assert.equal(started.filter(x=>x.tag==='brakeStop').length,1,'Complete stop after sustained braking must trigger eicher-brake-stop.wav once')
 e.speed=0;for(let j=0;j<12;j++){kit.ac.currentTime+=.08;kit.update(e,true,true)}
 e.brake=0.0;e.brakeDemand=0.0;kit.ac.currentTime+=.08;kit.update(e,true,true)
 assert.equal(started.filter(x=>x.tag==='brakeRelease').length,1,'Holding brake after stopping and releasing while stationary must NOT fire a second brakeRelease')

 // Engine shutdown (running -> off) triggers clean diesel wind-down eicher-stop.wav once
 e.ignition='off';e.rpm=0;kit.ac.currentTime+=.1;kit.update(e,true,true);kit.update(e,true,true)
 assert.equal(started.filter(x=>x.tag==='stop').length,1,'Stopping Eicher engine must play eicher-stop.wav once')

 // Failed start (weak battery / engineBreakdown) must NEVER trigger fire audio
 const failT=model(false);failT.ignition='off';failT.rpm=0;failT.gear=0;failT.batCharge=15
 advance(failT,{gas:0,brake:0,steer:0},.05)
 assert.equal(ignite(failT),true)
 for(let i=0;i<120*3;i++){
  advance(failT,{gas:0,brake:0,steer:0},1/120)
  kit.ac.currentTime+=1/120
  kit.update(failT,true,true)
 }
 assert.equal(failT.ignition,'off','Weak battery start must fail back to off')
 assert.equal(started.filter(x=>x.tag==='fire').length,1,'Failed weak-battery start must NOT play firing audio')
 const broken=model(false);broken.ignition='off';broken.rpm=0;activateFailure(broken,'engineBreakdown')
 assert.equal(ignite(broken),false,'Engine breakdown must still block restart')

 // Volvo audio isolation: Volvo start plays Volvo beep (NOT Eicher startBeep/fire/stop)
 const eicherBeepsBeforeVolvo=started.filter(x=>x.tag==='startBeep').length
 const v=model(true);v.ignition='off';v.rpm=0;v.gear=0
 assert.equal(ignite(v),true)
 kit.update(v,true,true)
 assert.equal(started.filter(x=>x.tag==='volvoBeep').length,1,'Volvo must continue using its own ignition beep')
 assert.equal(started.filter(x=>x.tag==='startBeep').length,eicherBeepsBeforeVolvo,'Volvo start must not trigger Eicher start beep')
 console.log('2-5. Eicher start-beep/crank/fire/stop/brake playback, failed-start & Volvo isolation passed')
}

// 6-7. Natural RPM/load acceleration, deceleration/coasting, braking, steady cruise & reverse behavior + fallback check
{
 const t=model(false);t.ignition='running';t.dir=1;t.gear=0;t.speed=0;t.pedal=0;t.engineLoad=0;t.brake=0;t.rpm=695
 const st={}
 const mIdle=computeEicherLayerMix(t,st,1/60)
 assert.ok(mIdle.idle.gain>0.5&&mIdle.med.gain===0&&mIdle.high.gain===0&&mIdle.brakeLoop.gain===0,'Idle must prioritize idle layer with zero brake sound')

 // Low-gear acceleration -> low layer leads, dynamic tone filter opens up
 t.gear=2;t.speed=16/3.6;t.rpm=1060;t.pedal=0.8;t.engineLoad=0.8
 const mLow=computeEicherLayerMix(t,st,1/60)
 assert.ok(mLow.low.gain>mLow.idle.gain&&mLow.low.gain>mLow.high.gain,'Low-gear RPM must prioritize low layer')

 // Mid-gear & high-gear acceleration -> med then high layers take over smoothly
 t.gear=4;t.speed=48/3.6;t.rpm=1480;t.pedal=0.85;t.engineLoad=0.85
 const mMed=computeEicherLayerMix(t,st,1/60)
 assert.ok(mMed.med.gain>mMed.low.gain&&mMed.toneCutoff>mIdle.toneCutoff+1200,'Mid-RPM pull must drive med layer and open tone filter')

 t.gear=6;t.speed=78/3.6;t.rpm=1980;t.pedal=0.95;t.engineLoad=0.95
 const mHigh=computeEicherLayerMix(t,st,1/60)
 assert.ok(mHigh.high.gain>mHigh.med.gain,'High-RPM pull must peak high layer')

 // Lift off accelerator at speed (deceleration / coasting) -> decel layer rises & tone filter closes warmly!
 t.pedal=0;t.engineLoad=0;t.rpm=1650;t.speed=65/3.6
 const mDecel=computeEicherLayerMix(t,st,1/60)
 assert.ok(mDecel.decel.gain>0.4,'Lifting off throttle at speed must engage natural deceleration rumble')
 assert.ok(mDecel.toneCutoff<mHigh.toneCutoff-1000,'Lifting off throttle must close combustion tone filter naturally')

 // Steady cruising -> steady layer active
 t.rpm=1240;t.speed=50/3.6;t.pedal=0.25;t.engineLoad=0.22;st.prevRpm=1240;st.rpmVel=0
 const mSteady=computeEicherLayerMix(t,st,1/60)
 assert.ok(mSteady.steady.gain>0.35,'Steady highway driving must blend in steady cruise layer')

 // Progressive moving braking onset vs sustained braking vs stationary -> no abrupt high pitch on brief tap, full metallic bite on sustained slowing, 0 when stopped
 const brkSt={}
 t.pedal=0;t.engineLoad=0;t.brake=0.0;t.brakeDemand=1.0;t.speed=22/3.6
 const mBrkTap=computeEicherLayerMix(t,brkSt,1/60)
 assert.ok(mBrkTap.brakeLoop.gain>0&&mBrkTap.brakeLoop.gain<0.25&&mBrkTap.brakeCutoff<2400,'Initial brake press must NOT blast high-pitched squeal abruptly')
 t.brake=0.85;t.brakeDemand=0.85;t.speed=18/3.6
 let mBrkMove=mBrkTap
 for(let s=0;s<65;s++)mBrkMove=computeEicherLayerMix(t,brkSt,1/60)
 assert.ok(mBrkMove.brakeLoop.gain>0.55&&mBrkMove.brakeCutoff>4800,'Sustained moving braking must smoothly build metallic brake-shoe bite')
 t.speed=0;const mBrkStop=computeEicherLayerMix(t,brkSt,1/60)
 assert.equal(mBrkStop.brakeLoop.gain,0,'Brake friction loop must be completely silent when truck is stationary')

 // Reverse gear -> reverseBeep plays at exact 1.0x cadence AND real engine still responds to gas/RPM!
 t.dir=-1;t.gear=1;t.brake=0;t.brakeDemand=0;t.speed=0;t.rpm=695;t.pedal=0;t.engineLoad=0
 const mRevIdle=computeEicherLayerMix(t,{},1/60)
 t.speed=-5/3.6;t.rpm=1150;t.pedal=0.7;t.engineLoad=0.7
 const mRevGas=computeEicherLayerMix(t,{},1/60)
 assert.ok(mRevIdle.reverseBeep.gain>0.3&&mRevIdle.reverseBeep.rate===1.0,'Reverse gear must trigger backup alarm at 1.0x')
 assert.ok(mRevIdle.idle.gain>0.4,'Stopped in reverse must still idle naturally')
 assert.ok(mRevGas.low.gain>mRevIdle.low.gain&&mRevGas.reverseBeep.gain>mRevIdle.reverseBeep.gain,'Pressing gas in reverse must rev engine naturally while backup alarm plays')

 // Stationary long-press brakeDemand/brake=1 with engine running must keep brakeLoop strictly 0
 t.dir=1;t.gear=0;t.speed=0;t.rpm=695;t.pedal=0;t.engineLoad=0;t.brake=1.0;t.brakeDemand=1.0
 const mStatBrk=computeEicherLayerMix(t,{},1/60)
 assert.equal(mStatBrk.brakeLoop.gain,0,'Standing still with full brake pressed must have strictly zero brakeLoop gain')
 assert.equal(mStatBrk.brakingActive,false,'Standing still with brake pressed must report brakingActive=false')

 // Harmonic pitch synchronization check: across 695..2200 RPM, no active engine layer may hit a pitch clamp
 const pitchSt={}
 for(let r=695;r<=2200;r+=105){
  t.gear=4;t.speed=12;t.rpm=r;t.pedal=0.6;t.engineLoad=0.6;t.brake=0;t.brakeDemand=0
  const m=computeEicherLayerMix(t,pitchSt,1/60)
  if(m.idle.gain>0.01)assert.ok(Math.abs(m.idle.rate-r/695)<1e-3,`Idle layer must stay pitch-locked at ${r} RPM`)
  if(m.low.gain>0.01)assert.ok(Math.abs(m.low.rate-r/1070)<1e-3,`Low layer must stay pitch-locked at ${r} RPM`)
  if(m.med.gain>0.01)assert.ok(Math.abs(m.med.rate-r/1450)<1e-3,`Med layer must stay pitch-locked at ${r} RPM`)
  if(m.high.gain>0.01)assert.ok(Math.abs(m.high.rate-r/1765)<1e-3,`High layer must stay pitch-locked at ${r} RPM`)
  if(m.steady.gain>0.01)assert.ok(Math.abs(m.steady.rate-r/1245)<1e-3,`Steady layer must stay pitch-locked at ${r} RPM`)
 }

 // Graceful fallback check in source
 assert.ok(/!\(b\.v===0&&useEicherSamples\)/.test(dieselSrc),'Procedural Eicher banks must remain automatic fallback if WAVs fail to load')
 console.log('6-7. Natural RPM/load acceleration, deceleration, steady cruise, speed-scaled braking & reverse passed')
}

// 8-10. Authentic Eicher analogue + amber-LCD cluster accuracy, LCD buttons, independent coolant vs engineTemp & Volvo preservation
{
 const t=model(false);t.paint=mat(0xe52628);lamps(t)
 const cab=group()
 interior(t,cab)
 assert.ok(t.lcdButtons&&Object.keys(t.lcdButtons).length===4,'Eicher must have 4 physical 3D LCD bezel buttons (ESC, −, +, ENT)')

 t.ignition='running';t.speed=60/3.6;t.rpm=1500;t.gear=5;t.dir=1
 t.fuel=175;t.temp=88;t.engineTemp=104;t.airPrimary=8.4;t.airSecondary=8.1
 t.headlightMode=1;t.headlights=true;t.beamMode=1;t.handbrake=true;t.batLow=true
 const st=computeEicherClusterState(t)
 assert.ok(Math.abs(st.speedFrac-0.5)<1e-6,'60 km/h on 0-120 km/h speedometer must be exact 50% sweep')
 assert.ok(Math.abs(st.rpmFrac-0.5)<1e-6,'1500 RPM on 0-30 x100 tachometer must be exact 50% sweep')
 assert.equal(st.rpmZone,'green','1500 RPM must fall in green economy zone')
 assert.ok(Math.abs(st.fuelFrac-0.5)<1e-6,'175/350 L fuel gauge must be exact 50%')
 assert.equal(st.coolantC,88,'Analogue coolant gauge must read real coolant temp (88 C), NOT independent engineTemp (104 C)')
 assert.equal(engineTemperature(t),'104 °C','Independent engineTemp must remain distinct for GPS display')
 assert.equal(st.beam,1,'Low beam must report mode 1 (green)')
 assert.equal(st.warnings.battery,true,'Battery lamp must illuminate when batLow is active')
 assert.equal(st.warnings.park,true,'(P) lamp must illuminate when handbrake is engaged')
 assert.equal(st.gear,'5')

 // Tachometer yellow & red zones
 t.rpm=2250;assert.equal(computeEicherClusterState(t).rpmZone,'yellow')
 t.rpm=2600;assert.equal(computeEicherClusterState(t).rpmZone,'red')

 // Functional LCD buttons: +, −, ESC, ENT (trip reset on page 3)
 t.trip=4200
 assert.equal(handleEicherLcdButton(t,'next'),1)
 assert.equal(handleEicherLcdButton(t,'next'),2)
 assert.equal(handleEicherLcdButton(t,'next'),3)
 handleEicherLcdButton(t,'ent')
 assert.equal(t.trip,0,'ENT on Trip Reset page must reset trip odometer')
 assert.equal(handleEicherLcdButton(t,'esc'),0,'ESC must return LCD to Main page')
 assert.equal(handleEicherLcdButton(t,'prev'),EICHER_LCD_PAGES-1,'Minus button must cycle backward cleanly')

 // Verify curved Eicher binnacle geometry (arched ShapeGeometry with in-range [0,1] UVs) & Volvo rectangular cluster preservation
 const facePts=eicherArchPoints(EICHER_BINNACLE_SPEC.face)
 assert.ok(facePts.length>=50,'Curved Eicher binnacle arch must use smooth multi-segment contour')
 const posAttr=t.cluster.geometry.attributes.position,uvAttr=t.cluster.geometry.attributes.uv
 assert.ok(posAttr.count>=50,'Eicher cluster face must use curved ShapeGeometry rather than 4-vertex flat PlaneGeometry')
 for(let i=0;i<uvAttr.count;i++){
  const u=uvAttr.getX(i),vv=uvAttr.getY(i)
  assert.ok(u>=0&&u<=1&&vv>=0&&vv<=1,`Curved cluster UV must stay within [0,1] (got u=${u}, v=${vv})`)
 }
 // Render both Eicher (curved analogue+amber) and Volvo (unchanged digital FMX) clusters without error
 t.instrument(60,1500,'5',0)
 const v=model(true);v.paint=mat(0xffb718);lamps(v)
 interior(v,group())
 assert.equal(v.cluster.geometry.attributes.position.count,4,'Volvo FMX rectangular digital cluster geometry must remain unchanged')
 v.instrument(55,1400,'6',0)
 console.log('8-10. Curved Eicher binnacle, analogue gauges, amber LCD pages/buttons, coolant vs engineTemp separation & Volvo cluster preservation passed')
}

// 11-12. Eicher seating range, closer default (-230 mm), wheel clearance, reset & persistence (no FOV reduction!)
{
 const eDef=defaultSeatingFor(false),vDef=defaultSeatingFor(true)
 assert.ok(eDef.seatZ<=-0.20&&eDef.seatZ>=-0.26,`New Eicher default seatZ must move 100-150mm further forward than -100mm (got ${(eDef.seatZ*1000).toFixed(0)}mm)`)
 assert.ok(SEAT_LIMITS.eicher.seatZ[0]<=-0.25,'Eicher forward seat travel limit must expand beyond -250mm')
 assert.equal(vDef.seatZ,-0.085,'Volvo default seating must remain independently calibrated')
 assert.ok(/id="seatZ"[^>]*min="-0\.28"/.test(html),'HTML seatZ slider must expose expanded forward travel')
 assert.ok(/ERGONOMICS_VERSION=2/.test(mainSrc)&&/localStorage\.setItem/.test(mainSrc),'Seating persistence must remain intact')
 // Confirm camera FOV was NOT artificially shrunk to fake closeness
 assert.ok(cockpitFrame(1.78,true).fov>=78,'Camera FOV must not be reduced to fake a forward seating position')
 // Confirm shortened Eicher dashboard shifts cluster, steering column & eye forward toward windshield while Volvo stays unchanged
 assert.ok(EICHER_COCKPIT_DZ<=-0.15&&EICHER_COCKPIT_DZ>=-0.22,'Eicher cockpit forward shift must shorten dash depth by ~180mm')
 {
  const eChk=model(false);eChk.paint=mat(0xe52628);lamps(eChk);interior(eChk,group())
  const vChk=model(true);vChk.paint=mat(0xffb718);lamps(vChk);interior(vChk,group())
  assert.ok(eChk.cluster.position.z<0.75&&eChk.steeringColumn.position.z<0.90,'Eicher cluster & steering column must sit forward toward windshield')
  assert.ok(vChk.cluster.position.z>0.90&&vChk.steeringColumn.position.z>1.05,'Volvo FMX cluster & steering column Z must remain unchanged')
 }
 // Confirm physical eye-to-steering-wheel-rim clearance >= 0.50 m and wheel rim stays below cluster sightline
 const eyeY=2.704+eDef.seatY,eyeZ=1.809+EICHER_COCKPIT_DZ+eDef.seatZ
 const hubY=2.031+Math.cos(eDef.colTilt)*(.226+eDef.colReach*.833)-Math.sin(eDef.colTilt)*(.150+eDef.colReach*.553)
 const hubZ=1.056+EICHER_COCKPIT_DZ+Math.sin(eDef.colTilt)*(.226+eDef.colReach*.833)+Math.cos(eDef.colTilt)*(.150+eDef.colReach*.553)
 const rimR=.237*.89,wAng=eDef.colTilt-.986
 const rimTopY=hubY+Math.cos(wAng)*rimR,rimTopZ=hubZ+Math.sin(wAng)*rimR
 const clearance=Math.hypot(eyeY-rimTopY,eyeZ-rimTopZ)
 assert.ok(clearance>0.50,`Eye-to-steering-rim clearance must remain comfortable (got ${clearance.toFixed(3)}m)`)
 const tRay=(rimTopZ-eyeZ)/(EICHER_BINNACLE_SPEC.faceZ-eyeZ),rayClusterY=eyeY+tRay*(2.350-eyeY)
 assert.ok(rayClusterY>rimTopY+0.02,`Steering wheel rim must not block instrument cluster sightline (rim=${rimTopY.toFixed(3)} vs ray=${rayClusterY.toFixed(3)})`)
 console.log(`11-12. Closer Eicher ergonomics (${Math.round(eDef.seatZ*1000)}mm), clearance (${clearance.toFixed(3)}m), rim sightline & no-FOV-hack passed`)
}

// 13. Navigation display readability, 1024px resolution, independent engineTemp & speed separation
{
 assert.ok(/<canvas width="1024" height="1024" id="atlas"/.test(html),'Navigation atlas resolution must be 1024x1024 for crisp readability')
 assert.ok(COCKPIT_GPS_SPEC.shellW<=0.25&&COCKPIT_GPS_SPEC.shellH<=0.14,'Physical GPS housing must remain compact')
 const drawn=[],fonts=[],ops=[]
 const mockCanvas={width:1024,height:1024,getContext:()=>({...ctx,set font(f){fonts.push(f)},clip(){ops.push('clip')},strokeRect(...a){ops.push(['strokeRect',...a])},fillText(txt){drawn.push(String(txt))},strokeText(txt){drawn.push(String(txt))}})}
 const nav=navigatorMap({setAttribute(){},classList:{toggle(){}}},mockCanvas)
 const t=model(false);t.ignition='running';t.gear=6;t.dir=1;t.speed=18;t.temp=86;t.engineTemp=99
 nav.mount(t,group())
 nav.update(t,'town',{cars:[],signals:[]},null,true,100)
 assert.ok(drawn.includes('HAUL Navigation')&&drawn.includes('6')&&drawn.includes('99 °C')&&drawn.includes(formatWorldTime(t.worldTimeMin)),'GPS must show header, gear, real engineTemp (99 C) & clock')
 assert.ok(!drawn.includes('86 °C'),'GPS must NOT confuse coolant temperature (86 C) with engineTemp (99 C)')
 assert.ok(!drawn.some(s=>/km\/h/i.test(s)),'Vehicle speed must remain exclusively in the speedometer')
 assert.ok(fonts.some(f=>/38px/.test(f))&&fonts.some(f=>/32px/.test(f)),'GPS right-panel typography must use enlarged readable fonts')
 assert.ok(ops.includes('clip'),'Cockpit GPS map must strictly clip roads inside the map viewport')
 assert.ok(ops.some(o=>Array.isArray(o)&&o[0]==='strokeRect'&&o[1]===12&&o[2]===46&&o[3]===284&&o[4]===212),'Cockpit GPS map must draw a crisp border frame around the clipped map viewport')
 console.log('13. Navigation tablet 1024px readability, contrast, independent engineTemp & speed separation passed')
}

// 14. Eicher overhead cubby & switch panel, animated driver sun visor & curtains, Interior switches & cargo canopy + half-height rear doors
{
 for(const id of ['cabVisor','cabCurtains','cabAux']){
  assert.ok(new RegExp(`id="${id}"`).test(html),`Interior settings panel must include #${id} switch`)
 }
 const t=model(false);t.paint=mat(0xe52628);lamps(t)
 const cab=group()
 interior(t,cab)
 assert.ok(t.driverVisorPivot,'Eicher must have hinged animated driver-side sun visor')
 assert.equal(t.curtainPanels?.length,4,'Eicher must have 4 animated pleated curtain panels (2 front + 2 side)')
 for(const k of ['rearWin','dome','visor','curtains','hazard','aux']){
  assert.ok(t.overheadSwitches?.[k],'Overhead switch panel must include '+k+' switch')
 }
 assert.ok(!t.overheadSwitches.fan,'Leftmost overhead toggle must be reassigned from fan to rearWin')
 const rearSwHits=[]
 t.overheadSwitches.rearWin.pivot.traverse(o=>{if(o.isMesh)rearSwHits.push(o.userData?.eicherAction)})
 assert.ok(rearSwHits.length>0&&rearSwHits.every(a=>a==='rearWin'),'Leftmost overhead blue toggle must trigger rearWin (not fan)')
 // Driver sun visor animates smoothly from UP (stowed ~ -1.46 rad) to DOWN (~ -0.22 rad)
 const upRot=t.driverVisorPivot.rotation.x
 assert.ok(upRot<-1.3,'Driver visor must start stowed UP')
 t.sunVisorGoal=1
 for(let i=0;i<60;i++)updateEicherInterior(t,1/30,i*33)
 assert.ok(t.driverVisorPivot.rotation.x>-0.35&&t.driverVisorPivot.rotation.x<0,'Driver visor must swing DOWN cleanly')
 // Curtains animate smoothly from gathered OPEN (<0.20) to full-width CLOSED (~1.0), meeting at center & clear of inward fan
 assert.ok(t.curtainPanels[0].width>=1.05&&t.curtainPanels[0].height>=0.72,'Front curtains must overlap at center with zero hourglass gap and reach dashboard')
 assert.ok(t.curtainPanels[2].width>=1.20&&t.curtainPanels[2].height>=0.85,'Side curtains must span the entire door window into the A-pillar corner and reach the sill')
 assert.ok(!/id="extCargoL"/.test(html)&&!/id="extCargoR"/.test(html),'Cargo Side L and Side R drop-wall controls must be removed from settings UI')
 assert.ok(t.cabinFanMount&&t.cabinFanMount.position.z>=0.56,'Cabin fan must sit inside behind front curtain plane to prevent clipping')
 assert.ok(t.cabinFanBracket,'Cabin fan must use outboard curved L-rod bracket clear of the passenger sun visor')
 const fanRodBox=new T.Box3().setFromObject(t.cabinFanBracket)
 assert.ok(fanRodBox.min.x<-0.90&&fanRodBox.min.z>0.50,'Fan L-rod must route outboard of passenger sun visor and behind front curtain')
 // Authentic Eicher left-bar front proximity mirror & C-loop side mirror mounts
 const extCab=group()
 exterior(t,extCab)
 const frontMir=t.mirrors.find(m=>m.kind==='front')
 assert.ok(frontMir&&frontMir.center.x<-0.90&&frontMir.center.z>-0.06&&frontMir.center.z<0,'Eicher front proximity mirror must tuck close to upper-left windshield corner')
 // Right-side white perforated EATS/DPF heat shield replaces plain black box
 const chBase=group();t.origin=group();chassis(t,chBase)
 assert.ok(chBase.getObjectByName('Eicher EATS shield'),'Eicher right side equipment must render white perforated EATS heat shield with logo')
 const eatsFace=chBase.getObjectByName('Eicher EATS face')
 assert.ok(eatsFace&&eatsFace.position.x>1.218,'White EATS perforated/logo face must sit cleanly outside the beveled outer shield surface (x=1.217)')
 assert.equal(t.mirrorMounts?.length,4,'Eicher must expose all 4 live adjustable C-loop side mirror mounts')
 assert.ok(t.mirrorMounts.every(m=>typeof m.zOff==='number'&&m.zOff>0.05&&m.zOff<0.08),'All-black C-loop mirror pods must sync calibrated glass zOff')
 assert.ok(t.curtainPanels[0].meshGrp.scale.x<0.2,'Curtains must start tightly gathered OPEN')
 t.curtainsGoal=1
 for(let i=0;i<60;i++)updateEicherInterior(t,1/30,i*33)
 assert.ok(t.curtainPanels[0].meshGrp.scale.x>0.95,'Curtains must animate smoothly to CLOSED')
 // Auxiliary overhead LED switch illuminates auxPointLight
 t.auxLight=true;updateEicherInterior(t,1/30,2000)
 assert.ok(t.auxPointLight.intensity>0.5,'Overhead AUX switch must illuminate cab aux LED')
 // Cargo canopy translucent PVC tarp & half-height rear double doors
 const base=group(),rig=group()
 cargo(t,base,rig)
 assert.ok(base.getObjectByName('Eicher canopy tarp'),'Eicher cargo bed must include translucent draped PVC canopy tarp')
 rig.updateWorldMatrix(true,true)
 const rearBox=new T.Box3().setFromObject(t.cargoRearPivots.L)
 assert.ok(rearBox.max.y<2.75&&rearBox.max.y>2.60,`Eicher rear doors must be cut cleanly to half-height (got max.y=${rearBox.max.y.toFixed(3)})`)
 // 14b. Trimmed half-height cargo front bulkhead, live interior back mirror, lowered seat back, rear sliding window & connected air intake
 assert.ok(/id="cabRearWin"/.test(html),'Interior switches must include #cabRearWin sliding window control')
 assert.ok(t.interiorMirror&&Math.abs(t.interiorMirror.center.x)<0.10&&t.interiorMirror.center.y>2.80&&t.interiorMirror.center.y<2.90&&t.interiorMirror.fov<=30,'Live interior rearview mirror must hang under the center overhead cubby with zoomed-in FOV (<=30 deg)')
 cab.updateWorldMatrix(true,true)
 const seatBox=new T.Box3().setFromObject(t.driverSeat)
 assert.ok(seatBox.max.y<2.83,`Lowered Eicher seat back must sit cleanly below 2.83m (got ${seatBox.max.y.toFixed(3)})`)
 assert.ok(t.rearWinPane,'Eicher must have an animated rear sliding window pane')
 const rwStartX=t.rearWinPane.position.x
 t.rearWinGoal=1
 for(let i=0;i<60;i++)updateEicherInterior(t,1/30,i*33)
 assert.ok(t.rearWinPane.position.x>rwStartX+0.40,'Rear sliding window pane must slide smoothly open along its track')
 base.updateWorldMatrix(true,true)
 const frontBulkBox=new T.Box3().setFromObject(base.getObjectByName('Eicher front bulkhead'))
 assert.ok(frontBulkBox.max.y<2.75&&frontBulkBox.max.y>2.65,`Cargo front wall upper portion must be removed to match side walls (got max.y=${frontBulkBox.max.y.toFixed(3)})`)
 assert.ok(extCab.getObjectByName('Eicher air intake snorkel'),'Eicher cab must include right-rear vertical air intake snorkel')
 assert.ok(extCab.getObjectByName('Eicher snorkel boot'),'Tilting cab snorkel must retain its short ribbed rubber sealing boot')
 assert.ok(!extCab.getObjectByName('Eicher cab air cleaner'),'Air cleaner mini tank must stay on the chassis rather than tilting with the cab')
 assert.ok(!t.intakeBellowsParts&&!t.cabIntakeOut,'Air intake link must cleanly separate (no stretching hose) when the cab tilts forward')
 assert.ok(t.eicherEngine.getObjectByName('Eicher engine air intake')||t.chassisIntakeIn,'Chassis must retain the cylindrical air cleaner drum and elbow')
 // Textured cab underside & PBR engine textures + importmap JSON check
 const undPanel=extCab.getObjectByName('Eicher cab underside panel')
 assert.ok(undPanel&&undPanel.material?.map,'Tilted cab underside must render textured oxide-red & acoustic tunnel panel')
 let texEngMeshes=0
 t.eicherEngine.traverse(o=>{if(o.isMesh&&o.material?.map)texEngMeshes++})
 assert.ok(texEngMeshes>=4,'Eicher inline-6 engine must use textured PBR materials across block, head, cover, exhaust & badge')
 const imJson=html.match(/<script type="importmap">(.*?)<\/script>/)
 assert.ok(imJson&&JSON.parse(imJson[1]).imports['./eicherExterior.js'],'dist/index.html importmap must be valid JSON including ./eicherExterior.js')
 // 14c. Rear mini reverse camera recessed under bed sill & dashboard tablet full-screen reverse takeover API
 assert.ok(chBase.getObjectByName('Eicher reverse camera'),'Eicher chassis must mount mini rear reverse camera under bed sill above license plate')
 assert.ok(t.reverseCam&&t.reverseCam.eye.y>1.15&&t.reverseCam.eye.y<1.21&&t.reverseCam.eye.z>t.L-.05,'Reverse camera optical eye must clear lower bed sill lip')
 const revNav=navigatorMap({setAttribute(){},classList:{toggle(){}}},{width:1024,height:1024,getContext:()=>ctx})
 assert.equal(typeof revNav.syncReverse,'function','Navigation tablet must expose syncReverse() for full-screen reverse camera POV takeover')
 assert.ok(/createReverseCamRenderer/.test(mainSrc)&&/displayGear\(t\)==='R'/.test(mainSrc),'main.js must automatically switch tablet to reverse camera POV when in gear R')
 // 14d. Original VAJRA Pro 6480 XP rebrand & proud exterior door badges (brand + model + 300 HP)
 assert.equal(getSpec(false).name,'Vajra Pro 6480 XP','Original fictional brand name must replace unlicensed OEM branding in specs')
 assert.ok(/<strong>Vajra<\/strong><span>Pro 6480 XP<\/span>/.test(html),'Fleet selector card must display Vajra Pro 6480 XP')
 for(const badgeName of ['Vajra door brand badge','Vajra door model badge','Vajra door power badge']){
  const b=extCab.getObjectByName(badgeName)
  assert.ok(b,`Door exterior must render ${badgeName}`)
 }
 const bDoor=extCab.getObjectByName('Vajra door brand badge')
 assert.ok(Math.abs(bDoor.position.x)>1.206,'Door brand badge must sit cleanly outside the raised door stamping outer surface (1.2045)')
 // 14e. Reverse camera obstacle warnings (Yellow line -> SLOW, Red line -> STOP, advisory only — never forces braking!)
 assert.ok(REVERSE_CAM_ZONES.red<REVERSE_CAM_ZONES.yellow&&REVERSE_CAM_ZONES.yellow<REVERSE_CAM_ZONES.green,'Reverse cam zones must satisfy red < yellow < green')
 assert.equal(evaluateReverseProximity(3.4).level,'clear','Obstacle beyond yellow line must stay clear')
 assert.equal(evaluateReverseProximity(2.3).level,'slow','Obstacle crossing yellow line must trigger SLOW warning')
 assert.equal(evaluateReverseProximity(1.4).level,'stop','Obstacle crossing red line must trigger STOP warning')
 // Live 3D obstacle scan behind truck rear bumper (ignoring floor planes & truck self-geometry)
 {
  const rScene=new T.Scene()
  const rTruck=model(false);rTruck.root=group(rScene);rTruck.base=group(rTruck.root)
  rTruck.reverseCam={eye:new T.Vector3(0,1.178,rTruck.L-.018),target:new T.Vector3(0,0,rTruck.L+5.8),fov:64}
  // Add a flat ground plane that must NEVER trigger false alarms
  const gMesh=new T.Mesh(new T.PlaneGeometry(40,40),mat(0x555555));gMesh.rotation.x=-Math.PI/2;gMesh.userData.floor=true;rScene.add(gMesh)
  // Add a real solid wall behind the truck
  const wall=new T.Mesh(new T.BoxGeometry(6,3,.4),mat(0x888888));rScene.add(wall)
  wall.position.set(0,1.5,rTruck.L+3.8);rScene.updateMatrixWorld(true)
  assert.equal(scanReverseObstacles(rTruck,rScene).level,'clear','Wall beyond yellow line must report clear')
  wall.position.set(0,1.5,rTruck.L+2.4+.2);rScene.updateMatrixWorld(true)
  const slowHit=scanReverseObstacles(rTruck,rScene)
  assert.equal(slowHit.level,'slow',`Wall crossing yellow line (~2.4m) must trigger SLOW warning (got ${slowHit.level}, d=${slowHit.distance})`)
  wall.position.set(0,1.5,rTruck.L+1.2+.2);rScene.updateMatrixWorld(true)
  const stopHit=scanReverseObstacles(rTruck,rScene)
  assert.equal(stopHit.level,'stop',`Wall crossing red line (~1.2m) must trigger STOP warning (got ${stopHit.level}, d=${stopHit.distance})`)
  // Render reverse cam tab HUD in both SLOW & STOP states and confirm advisory-only (zero auto-brake!)
  const hudDrawn=[],hudTransforms=[]
  const mockTab={width:1024,height:1024,getContext:()=>({...ctx,setTransform(...a){hudTransforms.push(a)},fillText(txt){hudDrawn.push(String(txt))}})}
  const mockOut={width:520,height:270}
  const mockRen={gpu:true,viewport(){},draw(){}}
  const revRender=createReverseCamRenderer(mockRen,rScene,mockOut)
  rTruck.brake=0;rTruck.handbrake=false
  wall.position.set(0,1.5,rTruck.L+2.3+.2);rScene.updateMatrixWorld(true)
  revRender(rTruck,mockTab,new T.Vector3(), 'town',true,100)
  assert.ok(hudDrawn.some(s=>s.startsWith('SLOW')),'Reverse cam tab must render SLOW warning banner on yellow line cross')
  hudDrawn.length=0
  wall.position.set(0,1.5,rTruck.L+1.1+.2);rScene.updateMatrixWorld(true)
  revRender(rTruck,mockTab,new T.Vector3(), 'town',true,300)
  assert.ok(hudDrawn.some(s=>s.startsWith('STOP')),'Reverse cam tab must render STOP warning banner on red line cross')
  assert.equal(rTruck.brake,0,'Reverse proximity warning must NEVER force automatic service braking')
  assert.equal(rTruck.handbrake,false,'Reverse proximity warning must NEVER force automatic parking brake')
  assert.ok(hudTransforms.some(tr=>Math.abs(tr[0]-1024/520)<0.01&&Math.abs(tr[3]-1024/270)<0.01),'Cockpit reverse cam HUD must apply 520x270 aspect-corrected transform on 1024x1024 atlas so warning box & circles never stretch')
 }
 // 14f. Final audit fixes: steering-wheel VAJRA crest, bounding-sphere reverse culling, town-mode reverse gate & failures.js rebrand
 {
  const eiSrc=readFileSync(new URL('./dist/eicherInterior.js',import.meta.url),'utf8')
  const flSrc=readFileSync(new URL('./dist/failures.js',import.meta.url),'utf8')
  assert.ok(/diskLogo\(w,false/.test(eiSrc),'Vajra steering wheel hub must render the VAJRA oval crest above the VAJRA wordmark')
  assert.ok(!/Drains Eicher/.test(flSrc)&&/Drains Vajra/.test(flSrc),'Lift-axle air leak description must display Vajra branding')
  assert.ok(/revCamOn=mode==='town'/.test(mainSrc)&&/!inRevCam&&navigation\.tap/.test(mainSrc),'Reverse cam must only run in town mode and block background minimap taps while in R')
  // Distant mesh (>50 m away) must be skipped by bounding-sphere culling
  const cullScene=new T.Scene(),ct=model(false);ct.root=group(cullScene);ct.base=group(ct.root)
  const farObj=new T.Mesh(new T.BoxGeometry(4,4,4),mat(0x888888));farObj.position.set(0,2,ct.L+80);cullScene.add(farObj);cullScene.updateMatrixWorld(true)
  assert.equal(scanReverseObstacles(ct,cullScene).level,'clear','Distant obstacles beyond scan sphere must be culled cleanly')
 }
 // 14g. Reduced heavy-truck torque (1,200 Nm / 345 kW / 54 kN, top speed unchanged) & 3D 50 L DEF / AdBlue tank
 {
  const vSpec=getSpec(false)
  assert.equal(vSpec.maxTorque,1200,'Vajra maxTorque must be calibrated to 1,200 Nm')
  assert.equal(vSpec.defCap,50,'Vajra specs must record 50 L DEF / AdBlue capacity')
  assert.ok(t.power===345000&&t.traction===68000,'Vajra power & traction must reflect reduced torque while preserving top speed and 10% reverse hill-start gradeability')
  const defObj=chBase.getObjectByName('Vajra DEF tank')
  assert.ok(defObj,'Vajra chassis must include physical 50 L DEF / AdBlue tank')
  chBase.updateWorldMatrix(true,true)
  const defBox=new T.Box3().setFromObject(defObj)
  assert.ok(defBox.max.x<-0.50&&defBox.min.z>5.87&&defBox.max.z<6.24,'DEF tank must sit cleanly on left rail behind 350 L diesel tank (z=5.87..6.24)')
 }
 // 14h. Initial engaged handbrake startup, popup warning & tablet display warning when accelerating
 {
  const ht=model(false)
  ht.ignition='off';ht.rpm=0;ht.handbrake=true;ht.springBrake=true;ht.parkAirReleased=false
  assert.equal(ignite(ht),true,'User must be able to start the truck with handbrake engaged')
  for(let i=0;i<120;i++)advance(ht,{gas:0,brake:0,steer:0},1/120)
  assert.equal(ht.ignition,'running','Engine must reach running idle while handbrake remains engaged')
  assert.equal(ht.handbrake,true,'Handbrake must stay engaged after starting engine')
  // Trying to accelerate triggers popup message + tab warning timer while holding truck stationary
  const popMsg=checkHandbrakeAccelerate(ht,1,1/60)
  assert.ok(/handbrake/i.test(popMsg)&&/disable|release|y/i.test(popMsg),`Accelerating with handbrake engaged must return popup warning (got ${popMsg})`)
  assert.ok(ht.handbrakeWarn>2.5,'Accelerating with handbrake engaged must activate tab warning timer')
  for(let i=0;i<60;i++)advance(ht,{gas:1,brake:0,steer:0},1/120)
  assert.ok(Math.abs(ht.speed)<.05,'Engaged handbrake must hold Vajra stationary under throttle')
  // Navigation tablet display renders DISABLE HANDBRAKE overlay when handbrakeWarn > 0
  const navDrawn=[]
  const navCanvas={width:1024,height:1024,getContext:()=>({...ctx,fillText(txt){navDrawn.push(String(txt))}})}
  const navTab=navigatorMap({setAttribute(){},classList:{toggle(){}}},navCanvas)
  navTab.mount(ht,group())
  navTab.update(ht,'town',{cars:[],signals:[]},null,true,500)
  assert.ok(navDrawn.some(s=>/DISABLE HANDBRAKE/i.test(s)),'Navigation tablet must display DISABLE HANDBRAKE warning when accelerating with handbrake ON')
  // Reverse camera tablet also renders DISABLE HANDBRAKE banner when accelerating in R with handbrake ON
  const revDrawn=[]
  const revScene=new T.Scene();ht.root=group(revScene);ht.base=group(ht.root)
  ht.reverseCam={eye:new T.Vector3(0,1.178,ht.L-.018),target:new T.Vector3(0,0,ht.L+5.8),fov:64}
  const revTab={width:1024,height:1024,getContext:()=>({...ctx,fillText(txt){revDrawn.push(String(txt))}})}
  const revR=createReverseCamRenderer({gpu:true,viewport(){},draw(){}},revScene,{width:520,height:270})
  revR(ht,revTab,new T.Vector3(),'town',true,600)
  assert.ok(revDrawn.some(s=>/DISABLE HANDBRAKE/i.test(s)),'Reverse camera tablet must display DISABLE HANDBRAKE warning when handbrake is engaged')
  // Disabling handbrake immediately clears warning state
  ht.handbrake=false
  assert.equal(checkHandbrakeAccelerate(ht,1,1/60),'','No handbrake popup once handbrake is disabled')
  assert.equal(ht.handbrakeWarn,0,'Tab handbrake warning must clear immediately when handbrake is released')
 }
 // 14i. High-gear low-RPM launch (cabin shudder -> engine turns off -> incline rollback) & seized smoke + slope oil flow
 {
  // Part A0: Trying to start driving in Gear 3 (or higher) on completely FLAT ground (empty, any location) must vibrate cabin & stall!
  for(const gStart of [3,4,9]){
   const flt=model(false)
   flt.ignition='running';flt.handbrake=false;flt.gear=gStart;flt.dir=1;flt.speed=0;flt.rpm=695;flt.grade=0
   let fShud=0
   for(let i=0;i<180;i++){
    advance(flt,{gas:flt.ignition==='running'?1:0,brake:0,steer:0},1/120)
    fShud=Math.max(fShud,flt.stallShudder||0)
   }
   assert.ok(fShud>0.7,`Starting in gear ${gStart} on flat ground must vibrate cabin before stalling (shudder=${fShud.toFixed(2)})`)
   assert.equal(flt.ignition,'stalled',`Starting in gear ${gStart} on flat ground must stall due to low RPM`)
  }
  // Gear 1 & Gear 2 must still launch smoothly on flat ground without stalling
  for(const gOk of [1,2]){
   const okT=model(false)
   okT.ignition='running';okT.handbrake=false;okT.gear=gOk;okT.dir=1;okT.speed=0;okT.rpm=695;okT.grade=0
   for(let i=0;i<180;i++)advance(okT,{gas:1,brake:0,steer:0},1/120)
   assert.equal(okT.ignition,'running',`Starting in gear ${gOk} on flat ground must NOT stall`)
   assert.ok(okT.speed>1.5,`Starting in gear ${gOk} must accelerate smoothly`)
  }
  // Part A: Trying to start moving in Gear 9 on an uphill incline vibrates cabin, stalls due to low RPM, then rolls back!
  const lg=model(false)
  lg.ignition='running';lg.handbrake=false;lg.gear=9;lg.dir=1;lg.speed=0;lg.rpm=695;lg.yaw=0;lg.x=0;lg.z=-420
  lg._surfaceMode='flat';lg.grade=.12
  let maxShudder=0,maxVibY=0,stalledAt=-1
  for(let i=0;i<180;i++){
   advance(lg,{gas:lg.ignition==='running'?1:0,brake:0,steer:0},1/120)
   maxShudder=Math.max(maxShudder,lg.stallShudder||0)
   maxVibY=Math.max(maxVibY,Math.abs(lg.vibY||0))
   if(stalledAt<0&&lg.ignition==='stalled')stalledAt=i/120
  }
  assert.ok(maxShudder>0.7&&maxVibY>0.010,`High-gear low-RPM launch must vibrate cabin strongly before stalling (shudder=${maxShudder.toFixed(2)}, vibY=${maxVibY.toFixed(4)})`)
  assert.equal(lg.ignition,'stalled','Engine must turn off (stall) due to low RPM when trying to launch in Gear 9')
  assert.equal(lg.stallReason,'lowRpmGear','High-gear launch stall must tag lowRpmGear reason')
  assert.ok(stalledAt>0.35&&stalledAt<1.3,`Engine must vibrate first then turn off cleanly (stalledAt=${stalledAt.toFixed(2)}s)`)
  // Continue without brakes on incline -> rolls backwards downhill!
  for(let i=0;i<180;i++)advance(lg,{gas:0,brake:0,steer:0},1/120)
  assert.ok(lg.speed<-0.8&&lg.z>-420+0.5,`Stalled truck on incline must roll backwards (speed=${lg.speed.toFixed(2)}, z=${lg.z.toFixed(2)})`)

  // Part B: Seized engine on incline rolls back, stops naturally on flat ground, emits heavy smoke & slope-flowing black oil
  const st=model(false)
  st.ignition='off';st.engineSeized=true;st.handbrake=false;st.speed=0;st.gear=4;st.dir=1;st.yaw=0;st.x=0;st.z=-420
  activateFailure(st,'engineBreakdown',{force:true,severity:1})
  const fScene=new T.Scene(),fBody=group(fScene);st.root=group(fScene)
  buildFluidVisuals(st,fBody,fScene)
  st._surfaceMode='flat';st.grade=.12
  const oilBefore=st.oil
  for(let i=0;i<180;i++){
   advance(st,{gas:0,brake:0,steer:0},1/120)
   updateFluidVisuals(st,1/120,'flat',10)
  }
  assert.ok(st.speed<-.8,`Seized truck on +12% incline without brakes must roll backwards (got speed=${st.speed.toFixed(3)})`)
  assert.ok(st.z>-420+0.5,`Rollback must move truck downhill (+Z), got z=${st.z.toFixed(2)}`)
  const fs=st.fluidState
  assert.ok(fs.seizeSmokeEmitted>=20&&fs.activeSeizeSmoke>=10,`Seized engine must billow heavy smoke (emitted=${fs.seizeSmokeEmitted}, active=${fs.activeSeizeSmoke})`)
  // Verify NO smoke puff clips inside the closed cabin interior volume (x in [-1.20,1.20], y in [1.34,3.12], z in [-0.02,2.46])!
  for(const sp of fs.seizeSmoke){
   if(!sp.active)continue
   const lz=(sp.z-st.z)+st.rear,lx=sp.x-st.x,ly=sp.y
   const insideCab=Math.abs(lx)<1.20&&ly>1.34&&ly<3.12&&lz>-0.02&&lz<2.46
   assert.equal(insideCab,false,`Engine smoke must stay outside closed cabin (found puff at local [${lx.toFixed(2)}, ${ly.toFixed(2)}, ${lz.toFixed(2)}])`)
  }
  assert.equal(fs.activeSeizeOilFlow,0,'Jagged fluid rollback slabs (seizeOilFlow) must be removed')
  assert.ok(fs.seizeOilEmitted>=4&&fs.activeSeizeOilTrail>=2,`Seized rolling truck must leave clean persistent road oil markings (emitted=${fs.seizeOilEmitted}, trail=${fs.activeSeizeOilTrail})`)
  assert.ok(st.oil<oilBefore,'Hard engine seizure oil blowout must visibly drain engine oil level')
  const sl=sampleSurfaceSlope(st,0,-420,'flat')
  assert.ok(sl.slopeMag>.11&&sl.downZ>.95&&sl.nz>.08,`Surface slope helper must report downhill +Z and tilted normal`)
  // Once reaching flat ground, rolling truck decelerates naturally to a stop
  st.grade=0
  for(let i=0;i<1800;i++)advance(st,{gas:0,brake:0,steer:0},1/120)
  assert.ok(Math.abs(st.speed)<.05,`Rolling truck must stop naturally on flat road (got speed=${st.speed.toFixed(3)})`)
  // Handbrake holds seized truck stationary on +12% incline
  st.grade=.12;st.speed=0;st.handbrake=true
  for(let i=0;i<120;i++)advance(st,{gas:0,brake:0,steer:0},1/120)
  assert.ok(Math.abs(st.speed)<.001,'Handbrake must hold seized truck stationary on incline')
  repairFailure(st,'engineBreakdown')
  assert.equal(st.engineSeized,false,'Repairing engineBreakdown must clear engineSeized')

  // Part C: Upshifting while driving at low speed (26 km/h -> Gear 9, even with gas=0) vibrates & stalls immediately as gear engages!
  const gs=model(false)
  gs.ignition='running';gs.handbrake=false;gs.gear=8;gs.dir=1;gs.speed=26/3.6;gs.rpm=750;gs.grade=0
  assert.equal(shiftGear(gs,1),'','Upshift into Gear 9 at 26 km/h must be permitted')
  assert.equal(gs.gear,9);assert.equal(gs.upshiftStall,true,'Low-RPM upshift must arm immediate engagement stall')
  let peakSh=0,stalledT=-1
  for(let i=0;i<150;i++){
   advance(gs,{gas:0,brake:0,steer:0},1/120)
   peakSh=Math.max(peakSh,gs.stallShudder||0)
   if(stalledT<0&&gs.ignition==='stalled')stalledT=i/120
  }
  assert.ok(peakSh>0.75,`Gear-change stall at 26 km/h -> Gear 9 must vibrate cabin (peakSh=${peakSh.toFixed(2)})`)
  assert.equal(gs.ignition,'stalled','Engine must stall immediately as Gear 9 engages at 26 km/h')
  assert.ok(stalledT>0.3&&stalledT<1.0,`Gear-change stall must happen promptly after engagement (stalledT=${stalledT.toFixed(2)}s)`)

  // Part D: After resetVehicle() (exact surface('town') startup path!), smoke & road oil trail meshes MUST stay bound & mark road from seizure spot!
  const rt=model(false)
  const rScene=new T.Scene();rt.root=group(rScene);const rBody=group(rt.root,0,0,-rt.rear)
  buildFluidVisuals(rt,rBody,rScene)
  resetVehicle(rt,'ordinary') // Replaces rt.fluidState just like surface('town') does!
  rt.ignition='off';rt.engineSeized=true;rt.handbrake=false;rt.speed=5;rt.gear=4;rt.dir=1;rt.yaw=0;rt.x=0;rt.z=-100;rt._surfaceMode='flat';rt.grade=0
  activateFailure(rt,'engineBreakdown',{force:true,severity:1})
  for(let i=0;i<120;i++){
   advance(rt,{gas:0,brake:0,steer:0},1/120)
   updateFluidVisuals(rt,1/120,'flat',12)
  }
  const visSm=rt.fluidState.seizeSmoke.filter(p=>p.active&&p.mesh&&p.mesh.visible)
  const visTr=rt.fluidState.seizeOilTrail.filter(tr=>tr.active&&tr.mesh&&tr.mesh.visible&&tr.core&&tr.core.visible)
  assert.ok(visSm.length>=12,`Seized smoke meshes MUST remain visibly bound after resetVehicle() (visible=${visSm.length})`)
  assert.ok(rt._fluidVisuals.seizeOriginPoolMesh.visible,'Initial seizure oil splat must mark the exact road spot where seizure began')
  assert.ok(visTr.length>=3,`Coasting seized truck must leave persistent road-marking engine oil trail (segments=${visTr.length})`)

  // Part E: Diesel fuel tank leak after resetVehicle() must render a crisp low-width road trail from the tank's position!
  const ft=model(false)
  const fSc=new T.Scene();ft.root=group(fSc);const fBd=group(ft.root,0,0,-ft.rear)
  buildFluidVisuals(ft,fBd,fSc)
  resetVehicle(ft,'ordinary')
  ft.ignition='running';ft.handbrake=false;ft.speed=6;ft.gear=3;ft.dir=1;ft.yaw=0;ft.x=0;ft.z=-100;ft._surfaceMode='flat';ft.grade=0
  activateFailure(ft,'fuelLeak',{force:true,severity:1})
  for(let i=0;i<120;i++){
   advance(ft,{gas:.2,brake:0,steer:0},1/120)
   updateFluidVisuals(ft,1/120,'flat',12)
  }
  const visDiesel=ft.fluidState.groundTrails.filter(tr=>tr.active&&tr.mesh&&tr.mesh.visible&&tr.core&&tr.core.visible)
  assert.ok(visDiesel.length>=3,`Fuel leak after resetVehicle() must paint visible diesel road marks (segments=${visDiesel.length})`)
  assert.ok(visDiesel.every(tr=>tr.width>0.10&&tr.width<0.165&&tr.core.scale.x>0.07&&tr.core.scale.x<0.105),'Diesel road marking must use low width (~0.14 m outer, ~0.08 m dark core)')
  assert.ok(visDiesel.every(tr=>tr.wx<-1.08&&tr.wx>-1.17),'Diesel road marking must originate directly beneath the left fuel tank footprint')
  assert.ok(ft._fluidVisuals.fuelPuddle.visible,'Initial diesel mark under tank must be visible immediately when leak begins')

  // Part F: Seizure smoke stays high-density for first 40-50s (45s), gradually fades to zero, and pressing R produces ZERO smoke!
  assert.ok(SEIZE_SMOKE_HIGH_SEC>=40&&SEIZE_SMOKE_HIGH_SEC<=50,'High-density seizure smoke plateau must last 40-50 seconds')
  assert.equal(getSeizureSmokeDensity(0),1,'Smoke density must start at full 1.0 at seizure')
  assert.equal(getSeizureSmokeDensity(SEIZE_SMOKE_HIGH_SEC),1,'Smoke density must stay at full 1.0 through the 45 s plateau')
  const midFade=getSeizureSmokeDensity(SEIZE_SMOKE_HIGH_SEC+SEIZE_SMOKE_FADE_SEC*.5)
  assert.ok(midFade>0.4&&midFade<0.6,`Smoke density must smoothly taper mid-fade (got ${midFade.toFixed(3)})`)
  assert.equal(getSeizureSmokeDensity(SEIZE_SMOKE_HIGH_SEC+SEIZE_SMOKE_FADE_SEC),0,'Smoke density must reach exact zero after fade window')
  const smT=model(false),smSc=new T.Scene();smT.root=group(smSc);const smBd=group(smT.root,0,0,-smT.rear)
  buildFluidVisuals(smT,smBd,smSc)
  smT.ignition='off';smT.engineSeized=true;smT.handbrake=true;smT.speed=0;smT._surfaceMode='flat';smT.grade=0
  activateFailure(smT,'engineBreakdown',{force:true,severity:1})
  // Fast-forward through 40 s of high-density smoke -> density still 1.0 & active puffs high
  for(let i=0;i<400;i++){advance(smT,{gas:0,brake:0,steer:0},.1);updateFluidVisuals(smT,.1,'flat',12)}
  assert.equal(smT.fluidState.seizeSmokeDensity,1,'Smoke density must remain at peak 1.0 at t=40s')
  assert.ok(smT.fluidState.activeSeizeSmoke>=15,'High-density smoke must still billow strongly at t=40s')
  // Advance past high + fade + dissipation window (another 36 s -> t=76 s) -> smoke reaches exact ZERO!
  for(let i=0;i<360;i++){advance(smT,{gas:0,brake:0,steer:0},.1);updateFluidVisuals(smT,.1,'flat',12)}
  assert.equal(smT.fluidState.seizeSmokeDensity,0,'Smoke density must reach 0 after gradual taper')
  assert.equal(smT.fluidState.activeSeizeSmoke,0,'All lingering smoke puffs must dissipate to 0')
  assert.ok(smT.fluidState.seizeSmoke.every(p=>!p.mesh||!p.mesh.visible),'Every smoke mesh must be hidden once smoke reaches zero')
  // Fresh seizure + pressing R (resetVehicle + suppressSeizureSmoke) -> ZERO smoke immediately & on subsequent ticks!
  repairFailure(smT,'engineBreakdown')
  smT.engineSeized=true;activateFailure(smT,'engineBreakdown',{force:true,severity:1})
  for(let i=0;i<20;i++){advance(smT,{gas:0,brake:0,steer:0},.1);updateFluidVisuals(smT,.1,'flat',12)}
  assert.ok(smT.fluidState.activeSeizeSmoke>=10,'Fresh seizure after repair must restart high-density smoke')
  resetVehicle(smT,'ordinary');suppressSeizureSmoke(smT);updateFluidVisuals(smT,0,'flat',12)
  assert.equal(smT.fluidState.activeSeizeSmoke,0,'Pressing R must clear all active smoke immediately')
  for(let i=0;i<30;i++){advance(smT,{gas:0,brake:0,steer:0},.1);updateFluidVisuals(smT,.1,'flat',12)}
  assert.equal(smT.fluidState.activeSeizeSmoke,0,'After pressing R, zero new smoke may be emitted')
  assert.ok(smT.fluidState.seizeSmoke.every(p=>!p.mesh||!p.mesh.visible),'After pressing R, every smoke mesh must stay hidden')
 }
 console.log('14. Vajra Pro 6480 XP gear-change stall, reset-safe seizure smoke & road-marking oil trail passed')
}

console.log('All Phase 5B.3 authentic Eicher audio, analogue+LCD cluster, ergonomics & GPS tests passed!')
