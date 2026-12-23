import assert from 'node:assert/strict'

// Headless DOM/canvas stub initialized before importing browser-dependent ES modules.
const ctx={
 fillRect(){},strokeRect(){},clearRect(){},fillText(){},drawImage(){},putImageData(){},
 createImageData(w,h){return {data:new Uint8ClampedArray(4*w*h)}},
 measureText:()=>({width:140}),
 createLinearGradient:()=>({addColorStop(){}}),
 createRadialGradient:()=>({addColorStop(){}})
}
for(const op of ['beginPath','arc','moveTo','closePath','ellipse','lineTo','stroke','fill','rotate','save','restore','translate','scale'])ctx[op]=()=>{}
const nodes={},node=id=>nodes[id]??={id,hidden:false,disabled:false,value:'garage',textContent:'',title:'',dataset:{},style:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},querySelector:()=>({textContent:''})}
globalThis.document={createElement:()=>({width:160,height:160,dataset:{},getContext:()=>ctx}),getElementById:node,body:node('body')}
globalThis.Path2D=class{}

const {model,advance}=await import('./dist/physics.js')
const {
 FAILURE_DEFS,FAILURE_IDS,PHASE4A_FAILURE_IDS,getSupportedFailureIds,getFailure,
 isFailureActive,getFailureSeverity,getFailureTargets,getActiveFailures,
 activateFailure,applyFailureState,restoreOriginalCondition,exitDiagnosticMode,isDiagnosticActive
}=await import('./dist/failures.js')
const {
 computeDiagnosticTelemetry,formatFailureTelemetry,getTargetOptionsForFailure,
 triggerManualDiagnosticFailure,setTruckFailureProbability,mountFailureSettings
}=await import('./dist/failure-settings.js')
const {storageKeyFor,saveVehicleCondition,loadVehicleCondition,createConditionSaver}=await import('./dist/storage.js')

const DT=1/120
const idleInput={gas:0,brake:0,steer:0}

function stepPhysics(t,input,seconds){
 const n=Math.round(seconds/DT)
 for(let i=0;i<n;i++)advance(t,input,DT)
}

function makeMemoryStorage(){
 const map=new Map()
 return {
  writes:0,
  getItem(k){return map.has(k)?map.get(k):null},
  setItem(k,v){this.writes++;map.set(k,String(v))},
  removeItem(k){map.delete(k)}
 }
}

function createMockDocument(){
 class MockClassList{
  constructor(el){this.el=el;this.set=new Set()}
  add(...names){for(const n of names)if(n)this.set.add(n);this._sync()}
  remove(...names){for(const n of names)this.set.delete(n);this._sync()}
  toggle(name,force){
   const on=force==null?!this.set.has(name):!!force
   if(on)this.set.add(name);else this.set.delete(name)
   this._sync();return on
  }
  contains(name){return this.set.has(name)}
  _sync(){this.el._className=[...this.set].join(' ')}
 }
 class MockElement{
  constructor(tag,ownerDocument){
   this.tagName=tag.toUpperCase()
   this.ownerDocument=ownerDocument
   this.children=[]
   this.parentNode=null
   this.dataset={}
   this.attributes={}
   this.listeners={}
   this.classList=new MockClassList(this)
   this._className=''
   this._text=''
   this.hidden=false
   this.disabled=false
   this.checked=false
   this.value=''
   this.type=''
   this.title=''
   this.min=''
   this.max=''
   this.step=''
   this.onclick=null
  }
  get className(){return this._className}
  set className(v){
   this._className=String(v||'')
   this.classList.set=new Set(this._className.split(/\s+/).filter(Boolean))
  }
  get textContent(){return this._text}
  set textContent(v){
   this._text=String(v??'')
   if(this._text==='')this.children=[]
  }
  appendChild(child){child.parentNode=this;this.children.push(child);return child}
  setAttribute(k,v){this.attributes[k]=String(v)}
  getAttribute(k){return k in this.attributes?this.attributes[k]:null}
  addEventListener(ev,fn){(this.listeners[ev]||=[]).push(fn)}
  dispatchEvent(ev){
   let node=this
   ev.target=this
   ev._stopped=false
   ev.stopPropagation=()=>{ev._stopped=true}
   while(node){
    if(ev.type==='click'&&typeof node.onclick==='function')node.onclick(ev)
    for(const fn of node.listeners[ev.type]||[])fn(ev)
    if(ev._stopped)break
    node=node.parentNode
   }
  }
  blur(){}
  findAll(pred,out=[]){
   for(const c of this.children){
    if(pred(c))out.push(c)
    c.findAll(pred,out)
   }
   return out
  }
  find(pred){return this.findAll(pred)[0]||null}
 }
 const doc={createElement(tag){return new MockElement(tag,doc)}}
 return doc
}

// 1. Audit fuelLeak vs oilLeak consistency across registry, diesel drainage, ground trails & legacy migration
{
 assert.ok(FAILURE_DEFS.fuelLeak,'fuelLeak must be registered in FAILURE_DEFS')
 assert.equal(FAILURE_DEFS.oilLeak,undefined,'oilLeak must NOT exist in FAILURE_DEFS')
 assert.ok(FAILURE_IDS.includes('fuelLeak')&&!FAILURE_IDS.includes('oilLeak'))
 assert.ok(PHASE4A_FAILURE_IDS.includes('fuelLeak')&&!PHASE4A_FAILURE_IDS.includes('oilLeak'))

 const t=model(false)
 const oilBefore=t.oil,fuelBefore=t.fuel
 // Legacy oilLeak save must migrate probability only without activating fuelLeak
 applyFailureState(t,{oilLeak:{enabled:true,probability:42,active:true,severity:1}})
 assert.equal(getFailure(t,'oilLeak'),null)
 assert.equal(getFailure(t,'fuelLeak').probability,42)
 assert.equal(isFailureActive(t,'fuelLeak'),false)

 // Activating fuelLeak drains diesel independently of engine oil and deposits ground fuel trails while driving
 assert.equal(triggerManualDiagnosticFailure(t,'fuelLeak',{severity:0.9}),true)
 t.ignition='running';t.gear=4;t.speed=12
 stepPhysics(t,{gas:0.3,brake:0,steer:0},4.0)
 assert.ok(t.fuel<fuelBefore,'Active fuelLeak must drain diesel tank')
 assert.equal(t.oil,oilBefore,'fuelLeak must never drain engine oil')
 assert.ok(t.fluidState.activeTrailCount>0,'Moving diesel leak must lay down a ground fuel trail')
 assert.equal(exitDiagnosticMode(t),true)
 assert.equal(t.fuel,fuelBefore,'Exiting diagnostic mode must restore exact original diesel level')
 assert.equal(t.fluidState.activeTrailCount,0,'Exiting diagnostic mode must clear diagnostic ground fuel trails')
 console.log('1. fuelLeak vs oilLeak consistency, diesel ground trail & clean restore passed')
}

// 2. Test Failures tab renders all applicable failures for Eicher (19) & Volvo (18) without breaking Settings tab
{
 const doc=createMockDocument()
 const root=doc.createElement('div')
 const trucks=[model(false),model(true)]
 const ui=mountFailureSettings({root,trucks,getActiveIndex:()=>0})

 // Opening defaults to Probability Settings tab
 ui.open(0)
 assert.equal(ui.getSubTab(),'settings')
 assert.equal(root.findAll(n=>n.classList.contains('failRow')).length,19)

 // Switch to Test Failures tab -> renders 19 diagnostic cards for Eicher, preserves Settings DOM
 ui.setSubTab('test')
 assert.equal(ui.getSubTab(),'test')
 assert.equal(ui.getDiagBuildCount(),1)
 const eDiagRows=root.findAll(n=>n.classList.contains('diagRow'))
 assert.equal(eDiagRows.length,19,'Test Failures tab must render all 19 Eicher failures')
 assert.ok(eDiagRows.some(r=>r.dataset.diagFailure==='liftAxleAirLeak'))
 assert.ok(eDiagRows.some(r=>r.dataset.diagFailure==='fuelLeak'))

 // Repeated sync() must update in place without rebuilding DOM
 ui.sync();ui.sync()
 assert.equal(ui.getDiagBuildCount(),1)

 // Switch to Volvo -> 18 diagnostic cards, no liftAxleAirLeak
 ui.selectTruck(1)
 assert.equal(ui.getDiagBuildCount(),2)
 const vDiagRows=root.findAll(n=>n.classList.contains('diagRow'))
 assert.equal(vDiagRows.length,18,'Test Failures tab must render all 18 Volvo failures')
 assert.equal(vDiagRows.some(r=>r.dataset.diagFailure==='liftAxleAirLeak'),false)
 console.log('2. Test Failures tab dynamic rendering (19 Eicher / 18 Volvo) passed')
}

// 3. Trigger, severity slider, targeted axle/wheel/side selectors & individual Repair via UI controls
{
 const doc=createMockDocument()
 const root=doc.createElement('div')
 const trucks=[model(false),model(true)]
 const changes=[],notices=[]
 let closed=false
 const ui=mountFailureSettings({
  root,trucks,getActiveIndex:()=>0,
  onDiagnosticChange:(t,act)=>changes.push(act),
  onNotice:m=>notices.push(m),
  onClose:()=>{closed=true}
 })
 ui.open(0,'test')
 const e=trucks[0]

 // 3a. Severity-supported failure: engineDeterioration at 80%
 const engRow=root.find(n=>n.dataset.diagFailure==='engineDeterioration')
 const engSlider=engRow.find(n=>n.dataset.role==='diagSeverity')
 const engTrig=engRow.find(n=>n.dataset.action==='trigger')
 const engRep=engRow.find(n=>n.dataset.action==='repair')
 assert.equal(engRep.disabled,true,'Repair button must be disabled while failure is inactive')
 engSlider.value='80';engSlider.dispatchEvent({type:'input'})
 engTrig.dispatchEvent({type:'click'})
 assert.equal(isFailureActive(e,'engineDeterioration'),true)
 assert.ok(Math.abs(getFailureSeverity(e,'engineDeterioration')-0.80)<1e-6)
 assert.equal(engRep.disabled,false)
 assert.ok(engRow.find(n=>n.dataset.role==='diagTelemetry').textContent.includes('Before:'),'Per-failure telemetry must show Before -> Now comparison')

 // 3b. Targeted tyrePuncture: Axle 4 (index 3), Right outer (wheel 3)
 const tpRow=root.find(n=>n.dataset.diagFailure==='tyrePuncture')
 const tpAxle=tpRow.find(n=>n.dataset.role==='diagAxle')
 const tpWheel=tpRow.find(n=>n.dataset.role==='diagWheel')
 const tpTrig=tpRow.find(n=>n.dataset.action==='trigger')
 const tpRep=tpRow.find(n=>n.dataset.action==='repair')
 tpAxle.value='3';tpAxle.dispatchEvent({type:'change'})
 assert.equal(tpWheel.children.length,4,'Dual drive axle must present 4 wheel choices')
 tpWheel.value='3';tpWheel.dispatchEvent({type:'change'})
 tpTrig.dispatchEvent({type:'click'})
 assert.deepEqual(getFailureTargets(e,'tyrePuncture').map(x=>({axle:x.axle,wheel:x.wheel})),[{axle:3,wheel:3}])
 assert.equal(e.tyres[3][3].punctured,true)

 // 3c. Targeted shockAbsorberFailure: Axle 2 (index 1), Left side (-1) at 90%
 const shRow=root.find(n=>n.dataset.diagFailure==='shockAbsorberFailure')
 const shAxle=shRow.find(n=>n.dataset.role==='diagAxle')
 const shSide=shRow.find(n=>n.dataset.role==='diagSide')
 const shSlider=shRow.find(n=>n.dataset.role==='diagSeverity')
 shAxle.value='1';shAxle.dispatchEvent({type:'change'})
 shSide.value='-1';shSide.dispatchEvent({type:'change'})
 shSlider.value='90';shSlider.dispatchEvent({type:'input'})
 shRow.find(n=>n.dataset.action==='trigger').dispatchEvent({type:'click'})
 const shTargets=getFailureTargets(e,'shockAbsorberFailure')
 assert.equal(shTargets.length,1)
 assert.equal(shTargets[0].axle,1);assert.equal(shTargets[0].side,-1)
 assert.ok(Math.abs(shTargets[0].severity-0.90)<1e-6)

 // 3d. Individual repair repairs ONLY the selected failure without clearing other active diagnostic failures
 engRep.dispatchEvent({type:'click'})
 assert.equal(isFailureActive(e,'engineDeterioration'),false,'Individual repair must clear engineDeterioration')
 assert.equal(isFailureActive(e,'tyrePuncture'),true,'Repairing engineDeterioration must preserve active tyrePuncture')
 assert.equal(isFailureActive(e,'shockAbsorberFailure'),true,'Repairing engineDeterioration must preserve active shockAbsorberFailure')
 tpRep.dispatchEvent({type:'click'})
 assert.equal(isFailureActive(e,'tyrePuncture'),false)
 assert.equal(e.tyres[3][3].punctured,false)

 // Close & Drive button closes the modal while keeping active diagnostic failures running
 root.find(n=>n.dataset.diagAction==='drive').dispatchEvent({type:'click'})
 assert.equal(closed,true,'Close & Drive must invoke onClose callback')
 assert.equal(isDiagnosticActive(e),true,'Closing menu must keep diagnostic mode active for manual driving')
 assert.equal(isFailureActive(e,'shockAbsorberFailure'),true)
 console.log('3. UI trigger, severity slider, axle/wheel/side targeting, individual repair & Close & Drive passed')
}

// 4. Live diagnostic telemetry before & after activation across all required subsystems + manual driving
{
 const ref=model(false),t=model(false)
 for(const u of [ref,t]){
  u.ignition='running';u.gear=4;u.speed=12;u.temp=96;u.coolingFan=0.65;u.boost=1.2
 }
 const before=computeDiagnosticTelemetry(t)
 assert.equal(before.radiatorFanState,'ON')
 assert.equal(before.radiatorFanPct,65)
 assert.equal(before.enginePowerReductionPct,0)
 assert.equal(before.turboState,'OK')
 assert.equal(before.gearboxCondition,'OK')
 assert.equal(before.compressorState,'CHARGING')
 assert.equal(before.suspensionCondition,'OK')
 assert.ok(before.airPrimaryBar>=8&&before.airSecondaryBar>=8)

 // Trigger key failures and drive manually alongside identical healthy reference
 assert.equal(triggerManualDiagnosticFailure(t,'radiatorFanFailure',{severity:1.0}),true)
 assert.equal(triggerManualDiagnosticFailure(t,'engineDeterioration',{severity:0.8}),true)
 assert.equal(triggerManualDiagnosticFailure(t,'turboFailure',{severity:1.0}),true)
 assert.equal(triggerManualDiagnosticFailure(t,'clutchSlip',{severity:0.85}),true)
 assert.equal(triggerManualDiagnosticFailure(t,'gearboxFailure',{severity:0.75}),true)
 assert.equal(triggerManualDiagnosticFailure(t,'airCompressorFailure',{severity:1.0}),true)
 assert.equal(triggerManualDiagnosticFailure(t,'primaryBrakeLeak',{severity:0.9}),true)
 assert.equal(triggerManualDiagnosticFailure(t,'springFailure',{axle:0,side:-1,severity:0.8}),true)

 stepPhysics(ref,{gas:0.75,brake:0,steer:0},4.0)
 stepPhysics(t,{gas:0.75,brake:0,steer:0},4.0)
 const healthyAfter=computeDiagnosticTelemetry(ref)
 const after=computeDiagnosticTelemetry(t)
 assert.equal(after.radiatorFanState,'FAILED')
 assert.equal(after.radiatorFanPct,0)
 // At cruising speed (43 km/h) natural ram airflow still cools slightly, but failed fan runs significantly hotter than healthy fan
 assert.ok(t.temp>ref.temp+1.0&&after.coolantTempC>healthyAfter.coolantTempC,`Failed fan (${after.coolantTempC} °C) must run hotter than healthy fan (${healthyAfter.coolantTempC} °C)`)
 assert.ok(after.enginePowerReductionPct>=35,'engineDeterioration must expose engine power reduction %')
 assert.equal(after.turboState,'FAILED')
 assert.equal(after.turboBoostBar,0,'Failed turbo must drop boost to 0 bar')
 assert.ok(after.clutchTempC>before.clutchTempC,'Clutch slip under load must heat clutch')
 assert.equal(after.gearboxCondition,'DEGRADED')
 assert.ok(after.airPrimaryBar<after.airSecondaryBar-1.0,'Primary brake leak must separate primary & secondary pressures')
 assert.equal(after.compressorState,'FAILED')
 assert.equal(after.suspensionCondition,'SEVERE')
 assert.ok(formatFailureTelemetry(t,'primaryBrakeLeak').includes('Primary'))
 assert.ok(formatFailureTelemetry(t,'radiatorFanFailure').includes('FAILED'))

 // At low speed under heavy load (minimal ram airflow), failed radiator fan must actively raise coolant temperature
 const lowSpd=model(false)
 lowSpd.ignition='running';lowSpd.gear=1;lowSpd.speed=1.5;lowSpd.temp=94;lowSpd.coolingFan=0.75;lowSpd.payload=16000;lowSpd.mass=30200;lowSpd.grade=0.05
 assert.equal(triggerManualDiagnosticFailure(lowSpd,'radiatorFanFailure',{severity:1.0}),true)
 stepPhysics(lowSpd,{gas:0.85,brake:0,steer:0},6.0)
 const afterLow=computeDiagnosticTelemetry(lowSpd)
 assert.ok(afterLow.coolantTempC>94,`Failed fan at low speed under load must raise coolant temp above 94 °C (got ${afterLow.coolantTempC} °C)`)
 console.log('4. Live diagnostic telemetry before & after activation across all required systems passed')
}

// 5. Restore Original Condition, Exit Diagnostic Mode & strict isolation from ordinary saves + probability preservation
{
 const doc=createMockDocument()
 const root=doc.createElement('div')
 const store=makeMemoryStorage()
 const saver=createConditionSaver(5,store)
 const trucks=[model(false),model(true)]
 const e=trucks[0],v=trucks[1]

 // Establish ordinary saved vehicle state (with custom probabilities & one ordinary fault)
 e.fuel=210;e.coolant=29.5;e.engineWear=0.12;e.odometerKm=420
 assert.equal(setTruckFailureProbability(e,'coolantLeak',33),true)
 assert.equal(setTruckFailureProbability(e,'turboFailure',77),true)
 assert.equal(activateFailure(e,'coolantLeak',{severity:0.4}),true)
 assert.equal(saveVehicleCondition(e,store),true)
 const savedSnapshotRaw=store.getItem(storageKeyFor(false))
 assert.ok(savedSnapshotRaw,'Saved condition payload must exist in storage')
 const writesBeforeDiag=store.writes

 const ui=mountFailureSettings({
  root,trucks,getActiveIndex:()=>0,
  onSave:u=>saver.flush(u)
 })
 ui.open(0,'test')

 // Trigger heavy diagnostic failures on Eicher (including compressor loss so primary leak outpaces recharge) & drive
 root.find(n=>n.dataset.diagFailure==='fuelLeak').find(n=>n.dataset.action==='trigger').dispatchEvent({type:'click'})
 root.find(n=>n.dataset.diagFailure==='airCompressorFailure').find(n=>n.dataset.action==='trigger').dispatchEvent({type:'click'})
 root.find(n=>n.dataset.diagFailure==='primaryBrakeLeak').find(n=>n.dataset.action==='trigger').dispatchEvent({type:'click'})
 e.ignition='running';e.gear=3;e.speed=10
 stepPhysics(e,{gas:0.6,brake:0,steer:0},4.0)

 assert.ok(e.fuel<210&&e.airPrimary<7.5,`Expected fuel<210 and airPrimary<7.5 (got fuel=${e.fuel.toFixed(2)}, airPrimary=${e.airPrimary.toFixed(2)})`)
 assert.equal(saveVehicleCondition(e,store),false,'Ordinary saves must be strictly blocked during diagnostic mode')
 assert.equal(store.writes,writesBeforeDiag,'Zero storage writes allowed during diagnostic testing')
 assert.equal(getActiveFailures(v).length,0,'Testing Eicher must never affect Volvo')

 // Click Restore Original Condition -> restores exact baseline while remaining safely in diagnostic mode
 ui.sync()
 root.find(n=>n.dataset.diagAction==='restore').dispatchEvent({type:'click'})
 assert.equal(isDiagnosticActive(e),true,'Restore Original Condition keeps diagnostic mode active')
 assert.equal(e.fuel,210,'Restore Original Condition must restore exact pre-diagnostic fuel')
 assert.equal(e.coolant,29.5,'Restore Original Condition must restore exact pre-diagnostic coolant')
 assert.equal(e.engineWear,0.12)
 assert.deepEqual(getActiveFailures(e),['coolantLeak'],'Pre-existing ordinary fault must be preserved')
 assert.equal(isFailureActive(e,'fuelLeak'),false)
 assert.equal(saveVehicleCondition(e,store),false,'Saves remain protected until exiting diagnostic mode')

 // Click Exit Diagnostic Mode -> restores baseline, unlocks Settings, and preserves probability config
 root.find(n=>n.dataset.diagAction==='exit').dispatchEvent({type:'click'})
 assert.equal(isDiagnosticActive(e),false,'Exit Diagnostic Mode must clear diagnosticMode')
 assert.equal(getFailure(e,'coolantLeak').probability,33,'Probability settings must be preserved')
 assert.equal(getFailure(e,'turboFailure').probability,77,'Probability settings must be preserved')
 assert.equal(store.getItem(storageKeyFor(false)),savedSnapshotRaw,'Stored ordinary save must remain untouched')

 // Verify automatic scheduling remains disabled during diagnostic mode even with 100% probabilities
 assert.equal(setTruckFailureProbability(v,'fuelLeak',100),true)
 assert.equal(setTruckFailureProbability(v,'turboFailure',100),true)
 v.diagnosticMode=true
 v.ignition='running';v.gear=5;v.speed=16
 stepPhysics(v,{gas:0.6,brake:0,steer:0},60.0)
 assert.deepEqual(getActiveFailures(v),[],'Automatic failure scheduling must remain disabled during diagnostic mode')
 v.diagnosticMode=false

 // Reload check from untouched storage confirms zero contamination
 const reloaded=model(false)
 assert.equal(loadVehicleCondition(reloaded,store).restored,true)
 assert.equal(reloaded.fuel,210)
 assert.equal(reloaded.coolant,29.5)
 assert.deepEqual(getActiveFailures(reloaded),['coolantLeak'])
 console.log('5. Restore Original Condition, Exit Diagnostic Mode, save isolation & probability preservation passed')
}

// 6. Verify every supported failure on both trucks can be triggered via UI without throwing and repaired cleanly
{
 for(const vIdx of [0,1]){
  const doc=createMockDocument()
  const root=doc.createElement('div')
  const trucks=[model(false),model(true)]
  const ui=mountFailureSettings({root,trucks,getActiveIndex:()=>vIdx})
  ui.open(vIdx,'test')
  const t=trucks[vIdx]
  for(const id of getSupportedFailureIds(!!t.v)){
   const row=root.find(n=>n.dataset.diagFailure===id)
   assert.ok(row,`Missing Test Failures row for ${id}`)
   row.find(n=>n.dataset.action==='trigger').dispatchEvent({type:'click'})
   assert.equal(isFailureActive(t,id),true,`UI trigger must activate ${id}`)
   row.find(n=>n.dataset.action==='repair').dispatchEvent({type:'click'})
   assert.equal(isFailureActive(t,id),false,`UI repair must clear ${id}`)
  }
  root.find(n=>n.dataset.diagAction==='exit').dispatchEvent({type:'click'})
  assert.equal(isDiagnosticActive(t),false)
 }
 console.log('6. All 19 Eicher & 18 Volvo failures triggerable & repairable via Test Failures UI passed')
}

console.log('All 6 Phase 4 manual mechanical failure diagnostic panel tests passed!')
