import assert from 'node:assert/strict'
import {model,advance,resetVehicle} from './dist/physics.js'
import {
 FAILURE_DEFS,getSupportedFailureIds,getFailure,isFailureActive,getFailureSeverity,
 getFailureTargets,getActiveFailures,activateFailure,activateDiagnosticFailure,
 exitDiagnosticMode
} from './dist/failures.js'
import {
 FAILURE_CATEGORIES,getFailureCategoriesForTruck,canEditFailureSettings,
 setTruckFailureEnabled,setTruckFailureProbability,updateTruckFailureConfig,
 enableAllFailures,disableAllFailures,zeroAllFailureProbabilities,resetFailureConfigDefaults,
 formatFaultStatus,mountFailureSettings
} from './dist/failure-settings.js'
import {
 CONDITION_SAVE_VERSION,storageKeyFor,
 saveVehicleCondition,loadVehicleCondition,createConditionSaver
} from './dist/storage.js'

const DT=1/120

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

// Lightweight DOM stub for headless Node verification of mountFailureSettings()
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

// 1. Supported failure types & dynamic 5-category organization for Eicher (19) and Volvo (18)
{
 assert.equal(FAILURE_CATEGORIES.length,5,'UI must organize failures into exactly 5 categories')
 assert.deepEqual(FAILURE_CATEGORIES.map(c=>c.title),[
  'Electrical',
  'Cooling and fuel',
  'Engine and transmission',
  'Brakes',
  'Tyres and suspension'
 ])

 for(const [isVolvo,expectedCount] of [[false,19],[true,18]]){
  const groups=getFailureCategoriesForTruck(isVolvo)
  assert.equal(groups.length,5,'Every truck must display all 5 categories')
  const flatIds=groups.flatMap(g=>g.items.map(d=>d.id))
  const supported=getSupportedFailureIds(isVolvo)
  assert.equal(flatIds.length,expectedCount,`${isVolvo?'Volvo':'Eicher'} must list ${expectedCount} failures`)
  assert.equal(new Set(flatIds).size,expectedCount,'Dynamic category list must not duplicate any failure')
  assert.deepEqual([...flatIds].sort(),[...supported].sort(),'Dynamic categories must exactly match getSupportedFailureIds()')
  for(const id of flatIds){
   const def=FAILURE_DEFS[id]
   assert.ok(def.label&&def.label.length>0,`Failure ${id} must have a label`)
   assert.ok(def.description&&def.description.length>10,`Failure ${id} must have a short behaviour description`)
  }
  if(isVolvo){
   assert.equal(flatIds.includes('liftAxleAirLeak'),false,'Volvo must NOT list Eicher-only liftAxleAirLeak')
  }else{
   assert.equal(flatIds.includes('liftAxleAirLeak'),true,'Eicher must list liftAxleAirLeak')
  }
 }
 console.log('1. Dynamic 5-category grouping & truck-specific failure counts (Eicher=19, Volvo=18) passed')
}

// 2. Probability boundaries (0–100%, 1% increments) & invalid input handling
{
 const e=model(false),v=model(true)
 assert.equal(setTruckFailureProbability(e,'coolantLeak',0),true)
 assert.equal(getFailure(e,'coolantLeak').probability,0)
 assert.equal(setTruckFailureProbability(e,'coolantLeak',1),true)
 assert.equal(getFailure(e,'coolantLeak').probability,1)
 assert.equal(setTruckFailureProbability(e,'coolantLeak',100),true)
 assert.equal(getFailure(e,'coolantLeak').probability,100)
 // Fractional input rounds to 1% increment; out-of-range clamps cleanly
 assert.equal(setTruckFailureProbability(e,'coolantLeak',33.6),true)
 assert.equal(getFailure(e,'coolantLeak').probability,34)
 assert.equal(setTruckFailureProbability(e,'coolantLeak','47'),true)
 assert.equal(getFailure(e,'coolantLeak').probability,47)
 assert.equal(setTruckFailureProbability(e,'coolantLeak',-25),true)
 assert.equal(getFailure(e,'coolantLeak').probability,0)
 assert.equal(setTruckFailureProbability(e,'coolantLeak',250),true)
 assert.equal(getFailure(e,'coolantLeak').probability,100)

 // Invalid inputs must be rejected without modifying the current valid probability
 setTruckFailureProbability(e,'coolantLeak',42)
 for(const bad of [NaN,Infinity,-Infinity,'abc','',null,undefined,{},[]]){
  assert.equal(setTruckFailureProbability(e,'coolantLeak',bad),false,`Invalid probability ${String(bad)} must be rejected`)
  assert.equal(getFailure(e,'coolantLeak').probability,42,'Rejected input must leave previous probability intact')
 }

 // Unsupported failure IDs rejected cleanly
 assert.equal(setTruckFailureProbability(e,'unknownFault',50),false)
 assert.equal(setTruckFailureProbability(v,'liftAxleAirLeak',50),false,'Volvo must reject liftAxleAirLeak probability')
 assert.equal(setTruckFailureEnabled(v,'liftAxleAirLeak',false),false,'Volvo must reject liftAxleAirLeak toggle')
 console.log('2. Probability boundaries, 1% rounding & invalid input rejection passed')
}

// 3. Independent enable/disable settings & per-truck bulk configuration operations
{
 const e=model(false),v=model(true)

 // Individual toggle independence
 assert.equal(setTruckFailureEnabled(e,'coolantLeak',false),true)
 assert.equal(setTruckFailureProbability(e,'coolantLeak',65),true)
 assert.equal(getFailure(e,'coolantLeak').enabled,false)
 assert.equal(getFailure(e,'coolantLeak').probability,65,'Disabling a failure must preserve its probability')
 assert.equal(getFailure(v,'coolantLeak').enabled,true,'Editing Eicher must not affect Volvo')
 assert.equal(getFailure(v,'coolantLeak').probability,0)

 // Set distinct configs on Volvo
 assert.equal(updateTruckFailureConfig(v,'turboFailure',{enabled:false,probability:55}),true)
 assert.equal(setTruckFailureProbability(v,'fuelLeak',30),true)

 // Bulk disable all on Eicher ONLY
 assert.equal(disableAllFailures(e),true)
 for(const id of getSupportedFailureIds(false))assert.equal(getFailure(e,id).enabled,false)
 assert.equal(getFailure(e,'coolantLeak').probability,65,'disableAllFailures must not wipe probabilities')
 assert.equal(getFailure(v,'fuelLeak').enabled,true,'Bulk disable on Eicher must not touch Volvo')

 // Bulk enable all on Eicher ONLY
 assert.equal(enableAllFailures(e),true)
 for(const id of getSupportedFailureIds(false))assert.equal(getFailure(e,id).enabled,true)
 assert.equal(getFailure(v,'turboFailure').enabled,false,'Bulk enable on Eicher must not touch Volvo')

 // Bulk zero probabilities on Eicher ONLY
 assert.equal(setTruckFailureEnabled(e,'starterFailure',false),true)
 assert.equal(zeroAllFailureProbabilities(e),true)
 for(const id of getSupportedFailureIds(false))assert.equal(getFailure(e,id).probability,0)
 assert.equal(getFailure(e,'starterFailure').enabled,false,'zeroAllFailureProbabilities must preserve enabled toggles')
 assert.equal(getFailure(v,'turboFailure').probability,55,'Bulk zero on Eicher must not touch Volvo')

 // Bulk reset defaults on Eicher ONLY
 assert.equal(setTruckFailureProbability(e,'gearboxFailure',80),true)
 assert.equal(resetFailureConfigDefaults(e),true)
 for(const id of getSupportedFailureIds(false)){
  assert.equal(getFailure(e,id).enabled,true)
  assert.equal(getFailure(e,id).probability,0)
 }
 assert.equal(getFailure(v,'turboFailure').enabled,false,'Reset defaults on Eicher must not touch Volvo')
 assert.equal(getFailure(v,'turboFailure').probability,55)
 console.log('3. Independent toggles & per-truck bulk configuration operations passed')
}

// 4. Existing active faults & vehicle condition remain unchanged when settings are edited or reset
{
 const e=model(false)
 e.engineWear=0.21;e.coolant=23.5;e.oil=17.5;e.batCharge=66;e.brakeWear=78
 assert.equal(activateFailure(e,'coolantLeak',{severity:0.65}),true)
 assert.equal(activateFailure(e,'tyrePuncture',{axle:3,wheel:1}),true)
 assert.equal(activateFailure(e,'springFailure',{axle:4,side:-1,severity:0.75}),true)

 // Edit toggles, probabilities, disable all, zero all, reset defaults -> active faults & damage MUST remain intact
 assert.equal(setTruckFailureEnabled(e,'coolantLeak',false),true)
 assert.equal(setTruckFailureProbability(e,'coolantLeak',90),true)
 assert.equal(disableAllFailures(e),true)
 assert.equal(zeroAllFailureProbabilities(e),true)
 assert.equal(resetFailureConfigDefaults(e),true)

 assert.equal(isFailureActive(e,'coolantLeak'),true,'Resetting failure settings must NOT repair active coolantLeak')
 assert.equal(getFailureSeverity(e,'coolantLeak'),0.65)
 assert.equal(isFailureActive(e,'tyrePuncture'),true,'Resetting failure settings must NOT repair active tyrePuncture')
 assert.equal(e.tyres[3][1].punctured,true)
 assert.equal(getFailureTargets(e,'tyrePuncture').length,1)
 assert.equal(isFailureActive(e,'springFailure'),true,'Resetting failure settings must NOT repair active springFailure')
 assert.equal(getFailureSeverity(e,'springFailure'),0.75)
 assert.equal(e.engineWear,0.21,'Resetting failure settings must NOT heal engineWear')
 assert.equal(e.coolant,23.5,'Resetting failure settings must NOT refill coolant')
 assert.equal(e.oil,17.5,'Resetting failure settings must NOT refill oil')
 assert.equal(e.batCharge,66,'Resetting failure settings must NOT recharge battery')
 assert.equal(e.brakeWear,78,'Resetting failure settings must NOT repair brakes')

 // Active fault status formatting is read-only & distinct from probability
 assert.equal(formatFaultStatus(FAILURE_DEFS.coolantLeak,getFailure(e,'coolantLeak')).text,'Active (65%)')
 assert.equal(formatFaultStatus(FAILURE_DEFS.tyrePuncture,getFailure(e,'tyrePuncture')).text,'Active (1)')
 assert.equal(formatFaultStatus(FAILURE_DEFS.fuelLeak,getFailure(e,'fuelLeak')).text,'OK')
 console.log('4. Active faults & vehicle damage preservation across configuration edits/reset passed')
}

// 5. Independent Eicher & Volvo configuration persistence and reload
{
 const store=makeMemoryStorage()
 const e1=model(false),v1=model(true)

 updateTruckFailureConfig(e1,'liftAxleAirLeak',{enabled:false,probability:37})
 updateTruckFailureConfig(e1,'clutchSlip',{enabled:true,probability:62})
 updateTruckFailureConfig(v1,'turboFailure',{enabled:false,probability:48})
 updateTruckFailureConfig(v1,'primaryBrakeLeak',{enabled:true,probability:19})

 assert.equal(saveVehicleCondition(e1,store),true)
 assert.equal(saveVehicleCondition(v1,store),true)
 assert.equal(JSON.parse(store.getItem(storageKeyFor(false))).version,CONDITION_SAVE_VERSION)

 const e2=model(false),v2=model(true)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(loadVehicleCondition(v2,store).restored,true)

 assert.equal(getFailure(e2,'liftAxleAirLeak').enabled,false)
 assert.equal(getFailure(e2,'liftAxleAirLeak').probability,37)
 assert.equal(getFailure(e2,'clutchSlip').probability,62)
 assert.equal(getFailure(e2,'turboFailure').probability,0)

 assert.equal(getFailure(v2,'turboFailure').enabled,false)
 assert.equal(getFailure(v2,'turboFailure').probability,48)
 assert.equal(getFailure(v2,'primaryBrakeLeak').probability,19)
 assert.equal(getFailure(v2,'clutchSlip').probability,0)
 assert.equal(getFailure(v2,'liftAxleAirLeak'),null,'Volvo must still not have liftAxleAirLeak after reload')
 console.log('5. Independent Eicher & Volvo configuration persistence & reload passed')
}

// 6. Diagnostic isolation: editing locked during diagnostic mode & diagnostic faults; clean save after exit
{
 const store=makeMemoryStorage()
 const t=model(false)
 updateTruckFailureConfig(t,'fuelLeak',{enabled:true,probability:28})
 assert.equal(saveVehicleCondition(t,store),true)
 const baselineWrites=store.writes

 // 6a. Active diagnostic fault locks failure settings editing
 assert.equal(activateDiagnosticFailure(t,'coolantLeak',0.8),true)
 assert.equal(canEditFailureSettings(t),false,'Settings editing must lock when a diagnostic fault is active')
 assert.equal(setTruckFailureProbability(t,'fuelLeak',95),false)
 assert.equal(setTruckFailureEnabled(t,'fuelLeak',false),false)
 assert.equal(disableAllFailures(t),false)
 assert.equal(zeroAllFailureProbabilities(t),false)
 assert.equal(resetFailureConfigDefaults(t),false)
 assert.equal(getFailure(t,'fuelLeak').probability,28,'Locked diagnostic mode must preserve fuelLeak probability')
 assert.equal(store.writes,baselineWrites)

 // Exiting diagnostic mode restores full editing & clean persistence
 assert.equal(exitDiagnosticMode(t),true)
 assert.equal(canEditFailureSettings(t),true)
 assert.equal(getFailure(t,'fuelLeak').probability,28)
 assert.equal(setTruckFailureProbability(t,'fuelLeak',35),true)
 assert.equal(saveVehicleCondition(t,store),true)

 // 6b. Diagnostic test reset also locks failure settings editing
 resetVehicle(t,'diagnostic')
 assert.equal(canEditFailureSettings(t),false,'Settings editing must lock during diagnostic reset mode')
 assert.equal(setTruckFailureProbability(t,'fuelLeak',99),false)
 assert.equal(exitDiagnosticMode(t),true)
 assert.equal(getFailure(t,'fuelLeak').probability,35)
 console.log('6. Diagnostic isolation & post-exit configuration editing passed')
}

// 7. Zero-probability & disabled-failure isolation across all failures (Eicher + Volvo)
{
 for(const isVolvo of [false,true]){
  const t=model(isVolvo)
  assert.equal(enableAllFailures(t),true)
  assert.equal(zeroAllFailureProbabilities(t),true)
  t.ignition='running';t.gear=5;t.speed=15;t.rpm=1550
  stepPhysics(t,{gas:0.6,brake:0,steer:0},5)
  assert.deepEqual(getActiveFailures(t),[],`${isVolvo?'Volvo':'Eicher'} must NOT activate any failure at 0% probability`)
  assert.equal(disableAllFailures(t),true)
  for(const id of getSupportedFailureIds(isVolvo))assert.equal(setTruckFailureProbability(t,id,100),true)
  stepPhysics(t,{gas:0.6,brake:0,steer:0},5)
  assert.deepEqual(getActiveFailures(t),[],`${isVolvo?'Volvo':'Eicher'} must NOT activate disabled failures even at 100%`)
 }
 console.log('7. Zero-probability & disabled-failure isolation passed (Eicher + Volvo)')
}

// 8. UI controller (mountFailureSettings): dynamic rendering, truck switching, debounced persistence, diagnostic lock & event isolation
{
 const doc=createMockDocument()
 const outer=doc.createElement('div')
 const root=doc.createElement('div')
 outer.appendChild(root)

 const store=makeMemoryStorage()
 const saver=createConditionSaver(5,store)
 const trucks=[model(false),model(true)]
 activateFailure(trucks[0],'coolantLeak',{severity:0.6})
 const notices=[]

 const ui=mountFailureSettings({
  root,
  trucks,
  getActiveIndex:()=>0,
  onSave:t=>saver.flush(t),
  onNotice:m=>notices.push(m)
 })

 // Open for Eicher -> 5 categories, 19 rows, built once
 ui.open(0)
 assert.equal(ui.getBuildCount(),1)
 const eicherCats=root.findAll(n=>n.classList.contains('failCat'))
 const eicherRows=root.findAll(n=>n.classList.contains('failRow'))
 assert.equal(eicherCats.length,5,'UI must render 5 categories for Eicher')
 assert.equal(eicherRows.length,19,'UI must render 19 failure rows for Eicher')
 assert.ok(eicherRows.some(r=>r.dataset.failure==='liftAxleAirLeak'))

 // Calling sync() again does NOT rebuild DOM
 ui.sync()
 ui.sync()
 assert.equal(ui.getBuildCount(),1,'Repeated sync() must update in place without rebuilding DOM')

 // Active coolantLeak badge shows Active (60%) while probability slider remains 0%
 const coolRow=eicherRows.find(r=>r.dataset.failure==='coolantLeak')
 const coolBadge=coolRow.find(n=>n.classList.contains('failStatus'))
 const coolSlider=coolRow.find(n=>n.dataset.role==='probability')
 const coolPct=coolRow.find(n=>n.classList.contains('failPct'))
 assert.equal(coolBadge.textContent,'Active (60%)')
 assert.equal(coolPct.textContent,'0%')

 // Continuous slider drag (20 input events) updates state & percentage text with ZERO localStorage writes!
 const writesBeforeDrag=store.writes
 for(let pct=5;pct<=100;pct+=5){
  coolSlider.value=String(pct)
  coolSlider.dispatchEvent({type:'input'})
 }
 assert.equal(getFailure(trucks[0],'coolantLeak').probability,100)
 assert.equal(coolPct.textContent,'100%')
 assert.equal(store.writes,writesBeforeDrag,'Continuous slider drag must NOT write to localStorage on every movement')

 // Releasing slider (change event) writes once
 coolSlider.dispatchEvent({type:'change'})
 assert.equal(store.writes,writesBeforeDrag+1,'Slider commit must persist once')

 // Pending drag flushed cleanly on close (flushPending) even without change event
 coolSlider.value='45'
 coolSlider.dispatchEvent({type:'input'})
 assert.equal(store.writes,writesBeforeDrag+1)
 assert.equal(ui.flushPending(),1,'Closing dialog must flush pending unsaved slider edits')
 assert.equal(store.writes,writesBeforeDrag+2)

 // Bulk button click performs ONE save write (not 19)
 const bulkZeroBtn=root.find(n=>n.dataset.bulk==='zeroAll')
 bulkZeroBtn.dispatchEvent({type:'click'})
 assert.equal(store.writes,writesBeforeDrag+3,'Bulk action must trigger a single save write')
 assert.equal(getFailure(trucks[0],'coolantLeak').probability,0)
 assert.equal(isFailureActive(trucks[0],'coolantLeak'),true,'Bulk zero must not clear active coolantLeak')

 // Switch to Volvo -> 5 categories, 18 rows, NO liftAxleAirLeak
 ui.selectTruck(1)
 assert.equal(ui.getBuildCount(),2)
 const volvoRows=root.findAll(n=>n.classList.contains('failRow'))
 assert.equal(volvoRows.length,18,'UI must render 18 failure rows for Volvo')
 assert.equal(volvoRows.some(r=>r.dataset.failure==='liftAxleAirLeak'),false,'UI must hide liftAxleAirLeak for Volvo')

 // Diagnostic lock disables UI controls & displays lock banner
 const lockBanner=root.find(n=>n.classList.contains('failLock'))
 assert.equal(lockBanner.hidden,true)
 activateDiagnosticFailure(trucks[1],'turboFailure',0.8)
 ui.sync()
 assert.equal(lockBanner.hidden,false,'Lock banner must show when selected truck is in diagnostic mode')
 const volvoSlider=volvoRows[0].find(n=>n.dataset.role==='probability')
 const volvoChk=volvoRows[0].find(n=>n.dataset.role==='enabled')
 assert.equal(volvoSlider.disabled,true)
 assert.equal(volvoChk.disabled,true)
 assert.equal(bulkZeroBtn.disabled,true)
 exitDiagnosticMode(trucks[1])
 ui.sync()
 assert.equal(lockBanner.hidden,true)
 assert.equal(volvoSlider.disabled,false)

 // Event isolation: driving keys stop at settings root, while Escape bubbles to close dialog
 let leakedW=false,leakedEsc=false
 outer.addEventListener('keydown',e=>{
  if(e.code==='KeyW')leakedW=true
  if(e.code==='Escape')leakedEsc=true
 })
 volvoSlider.dispatchEvent({type:'keydown',code:'KeyW',key:'w'})
 volvoSlider.dispatchEvent({type:'keydown',code:'Escape',key:'Escape'})
 assert.equal(leakedW,false,'Driving keys inside settings panel must not leak to truck controls')
 assert.equal(leakedEsc,true,'Escape key must propagate so dialog can close')
 console.log('8. UI controller (dynamic build, efficient save, diagnostic lock & event isolation) passed')
}

console.log('All Phase 4 Checkpoint C failure configuration UI tests passed!')
