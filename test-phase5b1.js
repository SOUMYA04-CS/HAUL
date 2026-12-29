import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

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
globalThis.document={createElement:()=>({width:512,height:512,dataset:{},getContext:()=>ctx}),getElementById:node,body:node('body')}
globalThis.Path2D=class{}

const {model,advance,defaultSeatingFor,DEFAULT_SEATING}=await import('./dist/physics.js')
const {gears,displayGear,shiftGear,selectNeutral,neutralGear,selectDirection}=await import('./dist/drivetrain.js')
const {
 HEADLIGHT_OFF,HEADLIGHT_LOW,HEADLIGHT_HIGH,LED_WHITE_HEX,LED_BEAM_RGB,HEADLIGHT_BEAM_SPECS,
 getEffectiveHeadlightMode,setHeadlightMode,cycleHeadlightMode,setHighBeamFlash,lamps,syncLights
}=await import('./dist/lights.js')
const {updateElectrical}=await import('./dist/electrical.js')
const {updateInstruments,temperature,engineTemperature,formatWorldTime,serviceTruck}=await import('./dist/telemetry.js')
const {ignite}=await import('./dist/drive.js')
const {COCKPIT_GPS_SPEC,navigatorMap}=await import('./dist/minimap.js')
const {activateFailure,repairFailure,activateDiagnosticFailure,exitDiagnosticMode,setFailureAccelScale,exitAcceleratedTesting}=await import('./dist/failures.js')
const {saveVehicleCondition,loadVehicleCondition,storageKeyFor}=await import('./dist/storage.js')
const {applyCockpitErgonomics,applyEicherMirrors}=await import('./dist/eicherInterior.js')
const {T,group,mat}=await import('./dist/parts.js')
const {interior}=await import('./dist/interior.js')
const {exterior}=await import('./dist/cab.js')

const html=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
const mainSrc=readFileSync(new URL('./dist/main.js',import.meta.url),'utf8')
const cssSrc=readFileSync(new URL('./dist/pad.css',import.meta.url),'utf8')
const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))

function makeMemoryStorage(){
 const map=new Map()
 return {getItem:k=>map.has(k)?map.get(k):null,setItem(k,v){map.set(k,String(v))},removeItem(k){map.delete(k)}}
}

// 1-3. Sound enabled by default, explicit preference persistence & autoplay-safe initialization
{
 assert.ok(/let soundEnabled=prefs\.sound!==undefined\?!!prefs\.sound:true/.test(mainSrc),'Sound must default to enabled for new players while respecting explicit preference')
 assert.ok(/sound:soundEnabled/.test(mainSrc),'Sound preference must persist in haul-settings')
 assert.ok(/ensureAudioUnlocked/.test(mainSrc)&&/pointerdown/.test(mainSrc)&&/keydown/.test(mainSrc),'Audio must unlock safely on first user interaction')
 assert.ok(/id="sound"[^>]*aria-pressed="true"[^>]*><svg><use href="#speaker"/.test(html),'Sound button must start synchronized with speaker icon')
 console.log('1-3. Default sound enabled, preference persistence & autoplay unlock passed')
}

// 4-7. Backquote/tilde ignition, E/Q/N gear controls & removal of legacy conflicting bindings
{
 assert.ok(/Backquote:\(\)\s*=>\s*toggleEngineIgnition\(\)/.test(mainSrc),'Backquote must be bound to engine ignition/start/stop')
 assert.ok(/KeyE:\(\)\s*=>\s*shift\(1\)/.test(mainSrc),'E must be bound to upshift')
 assert.ok(/KeyQ:\(\)\s*=>\s*shift\(-1\)/.test(mainSrc),'Q must be bound to downshift')
 assert.ok(/KeyN:selectNeutralAction/.test(mainSrc),'N must be bound to direct neutral selection')
 assert.ok(!/\bKeyJ\s*:/.test(mainSrc)&&!/\bKeyK\s*:\s*\(\)\s*=>\s*shift\b/.test(mainSrc),'Legacy J/K shift bindings must be removed')
 assert.ok(!/KeyE:\s*startEngine/.test(mainSrc)&&!/KeyQ:\s*toggleDirection/.test(mainSrc),'Legacy E ignition & Q reverse bindings must be removed')
 assert.ok(/if\(!e\.repeat\)actions\[e\.code\]\?\.\(\)/.test(mainSrc),'Auto-repeat guard must protect gear and ignition keys')
 // Preserve existing starter & ignition physics (cranking, battery sag, breakdown block)
 for(const v of [false,true]){
  const t=model(v)
  t.ignition='off';t.rpm=0
  assert.equal(ignite(t),true,'Healthy truck must start via ignite()')
  assert.equal(t.ignition,'starting')
  t.ignition='off';activateFailure(t,'engineBreakdown')
  assert.equal(ignite(t),false,'Engine breakdown must still block restart')
 }
 console.log('4-7. Backquote ignition, E/Q/N bindings, legacy removal & starter physics passed (Eicher + Volvo)')
}

// 8-14. Full R <-> N <-> 1..max gear sequence, direct Neutral, safe opposite-direction guard, gearbox failure & clutch preservation
{
 for(const v of [false,true]){
  const maxG=gears(v).length
  assert.equal(maxG,v?12:9)
  const t=model(v)
  t.ignition='running';t.speed=0;t.gear=7;t.dir=1
  assert.equal(displayGear(t),'7','Gear label must omit M prefix')

  // 8. Direct Neutral from gear 7 without downshifting through all gears
  assert.equal(selectNeutral(t),'')
  assert.equal(displayGear(t),'N')

  // 9. From Neutral, press Q (downshift) -> Reverse
  assert.equal(shiftGear(t,-1),'')
  assert.equal(displayGear(t),'R')
  assert.equal(t.dir,-1)
  assert.ok(shiftGear(t,-1).includes('Reverse'),'Downshifting again in Reverse must stay in Reverse')

  // 10. From Reverse, press E -> Neutral, press E again -> 1
  assert.equal(shiftGear(t,1),'')
  assert.equal(displayGear(t),'N')
  assert.equal(shiftGear(t,1),'')
  assert.equal(displayGear(t),'1')

  // 11. Upshift through all forward gears up to max (9 Eicher / 12 Volvo)
  for(let g=2;g<=maxG;g++){
   assert.equal(shiftGear(t,1),'',`Upshift to ${g} must succeed`)
   assert.equal(displayGear(t),String(g))
  }
  assert.equal(shiftGear(t,1),'Top gear')

  // 11b. Reversing at full speed (with full load) and pressing E (R->N) must coast smoothly backwards without flipping velocity or tilting cab!
  {
   const rev=model(v)
   rev.ignition='running';rev.payload=v?18000:20000;rev.mass=(rev.tareMass||(v?13800:14200))+rev.payload
   rev.dir=-1;rev.gear=1;rev.speed=-14/3.6;rev.rpm=2100
   assert.equal(shiftGear(rev,1),'','Pressing E from Reverse must shift cleanly to Neutral')
   assert.equal(displayGear(rev),'N')
   let maxDip=0,maxAcc=0
   for(let s=0;s<30;s++){
    advance(rev,{gas:0,brake:0,steer:0},1/60)
    assert.ok(rev.speed<0,`Coasting in Neutral from Reverse must remain moving backwards (got ${rev.speed.toFixed(3)} m/s)`)
    maxDip=Math.max(maxDip,Math.abs(rev.dip))
    maxAcc=Math.max(maxAcc,Math.abs(rev.acc))
   }
   assert.ok(maxAcc<3,`R->N while reversing must not produce an acceleration spike (got ${maxAcc.toFixed(2)} m/s^2)`)
   assert.ok(maxDip<0.05,`R->N while reversing must not violently tilt cab (got dip=${maxDip.toFixed(4)})`)
   assert.match(shiftGear(rev,1),/stop/i,'Pressing E a second time while still rolling backwards fast must block forward engagement')
  }

    // 12. Prevent opposite-direction engagement above safe speed threshold
  t.gear=0;t.dir=1;t.speed=4.0
  assert.match(shiftGear(t,-1),/stop/i,'Must block Neutral->Reverse while moving forward fast')
  t.gear=0;t.dir=1;t.speed=-4.0
  assert.match(shiftGear(t,1),/stop/i,'Must block Neutral->Forward while moving backward fast')

  // 13 & 14. Manual clutch & gearboxFailure restrictions preserved
  const m=model(v)
  m.ignition='running';m.manualClutch=true;m.clutchPedal=0;m.gear=0;m.speed=0
  assert.match(shiftGear(m,1),/clutch/i,'Manual clutch without pedal must reject engagement')
  m.clutchPedal=0.95
  assert.equal(shiftGear(m,1),'','Manual clutch pressed must allow engagement')
  activateFailure(m,'gearboxFailure',{severity:0.95})
  assert.equal(selectNeutral(m),'','Direct Neutral must remain allowed under critical gearbox failure')
  assert.match(shiftGear(m,1),/gearbox failure/i,'Critical gearbox failure must still reject forward engagement')
  assert.match(shiftGear(m,-1),/gearbox failure/i,'Critical gearbox failure must still reject reverse engagement')
 }
 console.log('8-14. Unified R<->N<->1..max sequence, direct N, speed guard, clutch & gearbox failure passed (Eicher + Volvo)')
}

// 15-17. Old bottom shifter bar removed, speedometer buttons integrated & clean gear labels (no M prefix; P only when parked)
{
 for(const removed of ['shifter','lower','higher','manualGear','velocity','revs','direction']){
  assert.ok(!ids.has(removed),`Old bottom shifter element #${removed} must be removed`)
 }
 for(const added of ['gearDown','gearUp','gearNeutral','speed','gear','ticks']){
  assert.ok(ids.has(added),`Speedometer element #${added} must exist`)
 }
 const t=model(false)
 t.ignition='off';assert.equal(displayGear(t),'P','Parked engine-off state must show P')
 t.ignition='running';t.gear=0;assert.equal(displayGear(t),'N')
 t.gear=1;t.dir=1;assert.equal(displayGear(t),'1')
 t.gear=9;t.dir=1;assert.equal(displayGear(t),'9')
 t.gear=1;t.dir=-1;assert.equal(displayGear(t),'R')
 console.log('15-17. Bottom bar removal, integrated speedometer controls & M-free gear labels passed')
}

// 18-25. White LED headlights, OFF/LOW/HIGH modes, distinct optics, Right CTRL flash, Left CTRL isolation & electrical load
{
 // 20. Neutral-white LED color (balanced R/G/B near pure white, neither yellow nor overly blue)
 const r=(LED_WHITE_HEX>>16)&255,g=(LED_WHITE_HEX>>8)&255,b=LED_WHITE_HEX&255
 assert.ok(r>=240&&g>=244&&b>=250&&Math.abs(b-r)<=14,`LED_WHITE_HEX must be neutral white (got rgb(${r},${g},${b}))`)

 // 19. Physically distinct LOW vs HIGH beam specs
 const lowS=HEADLIGHT_BEAM_SPECS[HEADLIGHT_LOW],highS=HEADLIGHT_BEAM_SPECS[HEADLIGHT_HIGH]
 assert.ok(highS.distance>lowS.distance*2,'HIGH beam must illuminate significantly farther than LOW beam')
 assert.ok(highS.intensity>lowS.intensity*1.5,'HIGH beam must be brighter than LOW beam')
 assert.ok(highS.angle<lowS.angle,'HIGH beam must be narrower/concentrated while LOW beam is wider')
 assert.ok(lowS.targetY<0&&highS.targetY>lowS.targetY,'LOW beam must aim downward while HIGH beam aims farther ahead')

 for(const v of [false,true]){
  const t=model(v);lamps(t)
  // 18. Default OFF; cycle OFF -> LOW -> HIGH -> OFF
  assert.equal(getEffectiveHeadlightMode(t),HEADLIGHT_OFF)
  assert.equal(cycleHeadlightMode(t),HEADLIGHT_LOW)
  assert.equal(cycleHeadlightMode(t),HEADLIGHT_HIGH)
  assert.equal(cycleHeadlightMode(t),HEADLIGHT_OFF)

  // 21-22. Momentary high-beam flash restores OFF or LOW on release
  setHeadlightMode(t,HEADLIGHT_OFF)
  assert.equal(setHighBeamFlash(t,true),HEADLIGHT_HIGH)
  assert.equal(setHighBeamFlash(t,false),HEADLIGHT_OFF,'Flash from OFF must return to OFF on release')

  setHeadlightMode(t,HEADLIGHT_LOW)
  assert.equal(setHighBeamFlash(t,true),HEADLIGHT_HIGH)
  assert.equal(setHighBeamFlash(t,false),HEADLIGHT_LOW,'Flash from LOW must return to LOW on release')

  setHeadlightMode(t,HEADLIGHT_HIGH)
  assert.equal(setHighBeamFlash(t,true),HEADLIGHT_HIGH)
  assert.equal(setHighBeamFlash(t,false),HEADLIGHT_HIGH,'Flash from HIGH must remain HIGH on release')

  // 24. Electrical consumer load increases OFF < LOW < HIGH
  t.ignition='running';t.rpm=1500;t.batCharge=95
  setHeadlightMode(t,HEADLIGHT_OFF);updateElectrical(t,1/120);const aOff=t.accessoryAmps
  setHeadlightMode(t,HEADLIGHT_LOW);updateElectrical(t,1/120);const aLow=t.accessoryAmps
  setHeadlightMode(t,HEADLIGHT_HIGH);updateElectrical(t,1/120);const aHigh=t.accessoryAmps
  assert.ok(aLow>aOff+10&&aHigh>aLow+5,`Headlight amps must scale OFF(${aOff.toFixed(1)}) < LOW(${aLow.toFixed(1)}) < HIGH(${aHigh.toFixed(1)})`)

  // 25. Voltage-dependent brightness & dead-bus cutoff preserved
  t.busPower=1.0;t.batDead=false;syncLights(t,0);const fullGlow=t.glow.opacity,fullEm=t.headGlass.emissiveIntensity
  t.busPower=0.5;syncLights(t,0);assert.ok(t.headGlass.emissiveIntensity<fullEm&&t.glow.opacity<=fullGlow)
  t.batDead=true;t.busPower=0;syncLights(t,0);assert.equal(t.glow.visible,false);assert.equal(t.headGlass.emissiveIntensity,0)
 }
 // 23. Right CTRL handled explicitly before ctrlKey guard; Left CTRL ignored; clear() cancels stuck flash
 assert.ok(/e\.code==='ControlRight'/.test(mainSrc)&&!/ControlLeft/.test(mainSrc),'Only ControlRight may trigger momentary flash')
 assert.ok(/for\(const u of trucks\)setHighBeamFlash\(u,false\)/.test(mainSrc),'clear() must release stuck flash on blur/pause')
 console.log('18-25. White LEDs, 3-mode cycling, distinct optics, Right CTRL flash & electrical load passed (Eicher + Volvo)')
}

// 26-30. Vehicle settings gear icon, cockpit-safe seat & mirror adjustments, calibrated defaults & persistence
{
 assert.ok(ids.has('vehSettingsBtn')&&ids.has('vehPanel')&&ids.has('seatReset'),'Top-bar gear icon & unified vehicle settings panel must exist')
 assert.ok(!ids.has('cabBtn')&&!ids.has('extBtn')&&!ids.has('extPanel'),'Duplicate floating cab/ext buttons must be removed')
 for(const id of ['seatY','seatZ','colTilt','colReach','mirYaw','mirPitch','mirReset','extTilt','extDoorL','extDoorR','extRear','extWash','extWinL','extWinR']){
  assert.ok(ids.has(id),`Vehicle settings control #${id} must be preserved`)
 }
 // Verify clicking gear icon does not switch camera mode
 assert.ok(!/vehBtn\.onclick=[^\n]*setMode/.test(mainSrc),'Opening vehicle settings must NOT switch camera out of cockpit')

 // 27-29. Default seating positions & live 3D seat/column/mirror updates on BOTH Eicher and Volvo
 for(const v of [false,true]){
  const def=defaultSeatingFor(v)
  assert.ok(def.seatY<-0.02&&def.seatZ<-0.07&&def.colTilt<-0.07&&def.colReach<0,'Default seating must reproduce calibrated lower/forward/tilted position')
  const t=model(v);t.paint=mat(v?0xffb718:0xe52628);lamps(t)
  assert.equal(t.seatY,def.seatY);assert.equal(t.seatZ,def.seatZ)
  assert.equal(t.colTilt,def.colTilt);assert.equal(t.colReach,def.colReach)
  const cab=group()
  const skin=group(cab)
  if(v)exterior(t,skin)
  interior(t,cab)
  assert.ok(t.driverSeat&&t.steeringColumn&&t.steeringSlide,`${v?'Volvo':'Eicher'} must have live adjustable seat and steering column`)
  t.seatY=0.02;t.seatZ=0.04;t.colTilt=0.05;t.colReach=0.02
  applyCockpitErgonomics(t)
  assert.equal(t.driverSeat.position.y,0.02)
  assert.equal(t.driverSeat.position.z,0.04)
  assert.equal(t.steeringColumn.rotation.x,0.05)
  if(v){
   assert.ok(t.mirrorMounts?.length===4,'Volvo must support live adjustable mirror mounts')
   t.mirrorAdj.lr=[0.1,0.12]
   applyEicherMirrors(t)
   assert.ok(Math.abs(t.mirrorMounts[0].mount.rotation.x-0.1)<1e-6)
  }
 }
 // 30. Ergonomics persistence in main.js settings
 assert.ok(/ergonomics:\{eicher:packErgonomics/.test(mainSrc)&&/applySavedErgonomics/.test(mainSrc),'Seating & mirror settings must persist across reloads per truck')
 console.log('26-30. Vehicle settings gear icon, cockpit-safe seat/column/mirror updates & defaults passed (Eicher + Volvo)')
}

// 31-38. Compact cockpit GPS dimensions, independent engineTemp, warm-up/cooldown, thermal wear preservation, clock & speedometer separation
{
 // 31. Compact horizontal GPS dimensions (much smaller height & wider than tall)
 assert.ok(COCKPIT_GPS_SPEC.shellH<0.15&&COCKPIT_GPS_SPEC.shellW>COCKPIT_GPS_SPEC.shellH*1.6,'Cockpit GPS must be compact and horizontal')
 assert.ok(COCKPIT_GPS_SPEC.screenH<0.13&&COCKPIT_GPS_SPEC.posY<2.48,'Compact GPS must sit low on dash without obstructing windshield')

 // 32-37. Independent engine temperature, warm-up/cooldown, coolant preservation, clock & GPS drawing
 for(const v of [false,true]){
  const t=model(v)
  assert.equal(t.engineTemp,32)
  assert.equal(formatWorldTime(t.worldTimeMin),'14:35')
  // Warm-up under load -> engineTemp rises higher than coolant temp (distinct physical state!)
  t.ignition='running';t.gear=5;t.rpm=1650;t.pedal=0.7;t.engineLoad=0.7
  for(let i=0;i<1800;i++)updateInstruments(t,1/10,14,0) // 180 s
  assert.ok(t.engineTemp>t.temp+3,`Independent engineTemp (${t.engineTemp.toFixed(1)}) must exceed coolant (${t.temp.toFixed(1)}) under load`)
  assert.ok(t.worldTimeMin>14*60+35,'Simulated game-world clock must advance smoothly')
  const hotEng=t.engineTemp,hotCool=t.temp

  // Cooldown after shutdown -> both engineTemp and coolant cool down smoothly
  t.ignition='off';t.rpm=0;t.pedal=0;t.engineLoad=0
  for(let i=0;i<1200;i++)updateInstruments(t,1/10,0,0) // 120 s
  assert.ok(t.engineTemp<hotEng-10,'Engine temperature must cool after engine shutdown')
  assert.ok(t.temp<hotCool-8,'Coolant temperature must cool after engine shutdown')

  // Thermal protection & engineWear still governed cleanly by existing coolant overheat without duplicate wear
  const ov=model(v);ov.ignition='running';ov.rpm=1800;ov.engineLoad=0.9;ov.temp=118;ov.engineTemp=132
  updateInstruments(ov,1.0,5,0)
  assert.equal(ov.overheating,true);assert.equal(ov.criticalOverheat,true)
  assert.ok(ov.thermalDerate<1&&ov.engineWear>0,'Existing coolant thermal derate & wear must remain intact')

  // Verify cockpit GPS renders GEAR, ENGINE TEMP, DIESEL, clock, and does NOT render speed km/h
  const drawn=[]
  const mockCanvas={
   width:512,height:512,
   getContext:()=>({...ctx,fillText(txt){drawn.push(String(txt))},strokeText(txt){drawn.push(String(txt))}})
  }
  const miniBtn={setAttribute(){},classList:{toggle(){}}}
  const nav=navigatorMap(miniBtn,mockCanvas)
  const cab=group()
  nav.mount(t,cab)
  t.ignition='running';t.gear=4;t.dir=1;t.speed=20
  nav.update(t,'town',{cars:[],signals:[]},null,true,100)
  assert.ok(drawn.includes('HAUL Navigation')&&drawn.includes('GEAR')&&drawn.includes('4'),'GPS must show header & numeric gear')
  assert.ok(drawn.includes('ENGINE TEMP')&&drawn.includes(engineTemperature(t)),'GPS must show real engine temperature')
  assert.ok(drawn.includes('DIESEL')&&drawn.some(s=>s.includes('/ '+(t.fuelCap)+' L')),'GPS must show remaining diesel fuel')
  assert.ok(drawn.includes(formatWorldTime(t.worldTimeMin)),'GPS must show game-world clock')
  assert.ok(!drawn.some(s=>/km\/h/i.test(s)),'Vehicle speed must remain in speedometer, NOT in GPS panel')
 }
 console.log('31-38. Compact cockpit GPS, independent engineTemp, coolant preservation, clock & speedometer separation passed (Eicher + Volvo)')
}

// 39-40. Desktop & mobile controls + Save & diagnostic/accelerated isolation
{
 assert.ok(ids.has('touchIgn')&&ids.has('flashBtn')&&ids.has('gearDown')&&ids.has('gearUp')&&ids.has('gearNeutral'),'Desktop & mobile ignition, gear & flash controls must exist')
 const store=makeMemoryStorage()
 const t=model(false)
 t.engineTemp=104.5;t.worldTimeMin=915
 assert.equal(saveVehicleCondition(t,store),true)
 const reloaded=model(false)
 assert.equal(loadVehicleCondition(reloaded,store).restored,true)
 assert.ok(Math.abs(reloaded.engineTemp-104.5)<0.05,'engineTemp must persist cleanly')
 assert.ok(Math.abs(reloaded.worldTimeMin-915)<0.05,'worldTimeMin must persist cleanly')

 // Diagnostic & accelerated testing save isolation preserved
 const rawBefore=store.getItem(storageKeyFor(false))
 activateDiagnosticFailure(reloaded,'turboFailure',0.8)
 assert.equal(saveVehicleCondition(reloaded,store),false,'Diagnostic mode must continue blocking saves')
 exitDiagnosticMode(reloaded)
 setFailureAccelScale(reloaded,360)
 assert.equal(saveVehicleCondition(reloaded,store),false,'Accelerated testing must continue blocking saves')
 exitAcceleratedTesting(reloaded,{restore:true})
 assert.equal(store.getItem(storageKeyFor(false)),rawBefore)
 console.log('39-40. Desktop/mobile controls & save/diagnostic isolation passed')
}

console.log('All Phase 5B.1 driving controls, LED lighting, cockpit settings & compact GPS tests passed!')
