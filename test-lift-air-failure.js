import assert from 'node:assert/strict'

// Headless DOM/canvas stub matching test-city.js & test-tyre-deformation.js before dynamic imports.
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

const {T,mat,group,bake}=await import('./dist/parts.js')
const {lamps,syncLights}=await import('./dist/lights.js')
const {chassis}=await import('./dist/chassis.js')
const {getSpec,computeLiftAxleState}=await import('./dist/specs.js')
const {model,advance,advanceLiftAxle,toggleLiftAxle,axleOverloaded,setLoad,wheelPose,resetVehicle}=await import('./dist/physics.js')
const {place}=await import('./dist/drive.js')
const {linkRide,suspend}=await import('./dist/course.js')
const {fuelRate,updateInstruments,punctureTyre,repairTyres,serviceTruck,getMaintenanceStatus}=await import('./dist/telemetry.js')
const {activateFailure,activateDiagnosticFailure,repairFailure,isFailureActive,exitDiagnosticMode,FAILURE_IDS}=await import('./dist/failures.js')
const {saveVehicleCondition,loadVehicleCondition,createConditionSaver}=await import('./dist/storage.js')
const {computeWheelTyreState}=await import('./dist/tyres.js')

const DT=1/120
const idle={gas:0,brake:0,steer:0}

function stepPhysics(t,input,seconds,dt=DT){
 const n=Math.round(seconds/dt)
 for(let i=0;i<n;i++)advance(t,input,dt)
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

function buildTruck(v){
 const scene=new T.Scene()
 const t=model(v)
 t.fmx=null
 lamps(t)
 syncLights(t,0)
 t.paint=mat(v?0xffb718:0xe52628,.265,.245)
 t.light=mat(0xc21b23,.25,.28,{emissive:0xff0e00,emissiveIntensity:0})
 t.root=group(scene)
 t.origin=group(t.root,0,0,-t.rear)
 t.frame=group(t.origin,0,1.1,t.L*.512)
 const body=group(t.frame,0,-1.1,-t.L*.512)
 t.base=group(body)
 chassis(t,t.base)
 bake(t.base)
 t.cab=group(body,0,1.38,1.24)
 place(t)
 return t
}

// 1. Healthy raised axle isolation
{
 const t=model(false)
 setLoad(t,8000)
 assert.equal(toggleLiftAxle(t),undefined)
 stepPhysics(t,idle,1.2)
 assert.equal(t.lift,1)
 assert.equal(t.liftGrounded,false)
 assert.equal(t.liftContactL,false)
 assert.equal(t.liftContactR,false)
 assert.equal(t.liftSupportFrac,0)
 assert.equal(t.liftSupportedLoadKg,0)
 assert.equal(t.liftContactLoadKg,0)
 assert.equal(t.liftRollingForce,0,'Healthy raised axle must produce zero continuous lift-axle rolling resistance')
 assert.ok(Math.abs(t.axleLoads.reduce((a,b)=>a+b,0)-t.mass)<1e-6,'Mass must be conserved when raised')
 assert.equal(t.axleLoads[2],0)
 console.log('1. Healthy raised axle isolation passed')
}

// 2. Healthy lowered axle load distribution
{
 const t=model(false)
 setLoad(t,8000)
 stepPhysics(t,idle,0.1)
 assert.equal(t.lift,0)
 assert.equal(t.liftGrounded,true)
 assert.equal(t.liftSupportFrac,1)
 assert.ok(t.liftSupportedLoadKg>3000,'Healthy lowered axle must carry meaningful sprung payload share')
 const rearShare=(1-t.load)*t.mass/3
 assert.ok(Math.abs(t.axleLoads[2]-rearShare)<1e-4)
 assert.ok(Math.abs(t.axleLoads[3]-rearShare)<1e-4)
 assert.ok(Math.abs(t.axleLoads[4]-rearShare)<1e-4)
 assert.ok(Math.abs(t.axleLoads.reduce((a,b)=>a+b,0)-t.mass)<1e-6)
 console.log('2. Healthy lowered axle load distribution passed')
}

// 3. Raised axle passive descent during leakage (stationary, no snap, hysteresis, manual lift blocked at low pressure)
{
 const spec=getSpec(false)
 const t=model(false)
 setLoad(t,6000)
 assert.equal(toggleLiftAxle(t),undefined)
 stepPhysics(t,idle,1.2)
 assert.equal(t.lift,1)
 assert.equal(t.liftRequested,1)

 assert.equal(activateFailure(t,'liftAxleAirLeak',{severity:0.85}),true)
 let sawLowering=false,maxSingleStepDrop=0,prevLift=t.lift
 for(let i=0;i<3600;i++){
  prevLift=t.lift
  advance(t,idle,DT)
  const drop=prevLift-t.lift
  if(drop>0)maxSingleStepDrop=Math.max(maxSingleStepDrop,drop)
  if(t.liftPassiveLowering&&t.lift>0&&t.lift<1){
   sawLowering=true
   assert.equal(t.liftRequested,1,'User requested position must remain distinct from physical height during passive descent')
  }
  if(t.lift===0)break
 }
 assert.equal(sawLowering,true,'Raised axle must passively descend smoothly during air leakage')
 assert.equal(t.lift,0,'Raised axle must reach the ground rather than staying suspended')
 assert.ok(maxSingleStepDrop<0.01,`Passive descent must not snap instantaneously (maxStep=${maxSingleStepDrop.toFixed(4)})`)

 // Prevent manual lifting when pressure is below minimum raise threshold
 const raiseErr=toggleLiftAxle(t)
 assert.match(raiseErr||'',/insufficient|pressure|lift/i,'Manual raising must be refused when suspension air is too low')
 assert.equal(t.liftGoal,0)

 // Hysteresis check: raising liftAir into the deadband [3.4, 4.2) must NOT clear liftDropActive
 repairFailure(t,'liftAxleAirLeak')
 t.liftAir=3.8
 advanceLiftAxle(t,DT)
 assert.equal(t.liftDropActive,true,'Hysteresis must keep liftDropActive latched below recovery threshold 4.2 bar')
 t.liftAir=4.3
 advanceLiftAxle(t,DT)
 assert.equal(t.liftDropActive,false,'Hysteresis must clear liftDropActive once pressure reaches >= 4.2 bar')

 // Verify calibrated passive descent timing (~25% faster than 0.34 baseline) & severity-dependent speed
 function measurePassiveDescent(sev){
  const u=model(false)
  u.lift=1;u.liftGoal=1;u.liftRequested=1;u.liftAir=spec.liftAirHoldDropBar
  activateFailure(u,'liftAxleAirLeak',{severity:sev})
  let sec=0
  while(u.lift>0&&sec<15){advance(u,idle,DT);sec+=DT}
  return sec
 }
 const dLowSev=measurePassiveDescent(0.5)
 const dDefault=measurePassiveDescent(0.7)
 const dHighSev=measurePassiveDescent(1.0)
 assert.ok(dDefault>3.8&&dDefault<5.1,`Default (0.7) passive descent must complete smoothly in ~4.6 s (got ${dDefault.toFixed(2)} s)`)
 assert.ok(dLowSev>dDefault+0.2&&dDefault>dHighSev+0.2,`Passive descent must remain pressure/severity-dependent (0.5=${dLowSev.toFixed(2)}s > 0.7=${dDefault.toFixed(2)}s > 1.0=${dHighSev.toFixed(2)}s)`)
 console.log(`3. Raised axle passive descent, hysteresis & low-pressure lift lock passed (0.5=${dLowSev.toFixed(2)}s, 0.7=${dDefault.toFixed(2)}s, 1.0=${dHighSev.toFixed(2)}s)`)
}

// 4. Passive descent while driving (forward & reverse)
{
 for(const dir of [1,-1]){
  const t=model(false)
  setLoad(t,5000)
  t.lift=1;t.liftGoal=1;t.liftRequested=1;t.liftAir=3.6
  t.dir=dir;t.gear=dir>0?4:1;t.speed=dir*8;t.rpm=1300
  activateFailure(t,'liftAxleAirLeak',{severity:0.85})
  stepPhysics(t,{gas:0.25,brake:0,steer:0},10)
  assert.equal(t.lift,0,`Raised axle must passively descend while driving ${dir>0?'forward':'in reverse'}`)
  assert.equal(t.liftGrounded,true)
 }
 console.log('4. Passive descent while driving forward and reversing passed')
}

// 5. Passive descent with engine switched off
{
 const t=model(false)
 t.lift=1;t.liftGoal=1;t.liftRequested=1;t.liftAir=3.5
 t.ignition='off';t.rpm=0;t.speed=0
 activateFailure(t,'liftAxleAirLeak',{severity:0.8})
 stepPhysics(t,idle,10)
 assert.equal(t.lift,0,'Raised axle must passively descend even with engine switched off')
 assert.ok(t.liftAir<1.0)
 console.log('5. Passive descent with engine switched off passed')
}

// 6. Zero-pressure lowering without actuator deadlock
{
 const t=model(false)
 t.ignition='running';t.lift=1;t.liftGoal=0;t.liftAir=0
 stepPhysics(t,idle,5)
 assert.equal(t.lift,0,'Completely depressurised actuator at 0 bar must still allow passive lowering without deadlock')
 const tOff=model(false)
 tOff.ignition='off';tOff.lift=1;tOff.liftGoal=0;tOff.liftAir=0
 stepPhysics(tOff,idle,5)
 assert.equal(tOff.lift,0,'0 bar actuator with engine off must also passively lower to ground')
 console.log('6. Zero-pressure passive lowering without actuator deadlock passed')
}

// 7. Ground contact and smooth wheel rotation during failure (no instantaneous angular velocity jump)
{
 const t=model(false)
 setLoad(t,6000)
 t.lift=0.05;t.liftGoal=1;t.liftRequested=1;t.liftAir=0.8;t.liftDropActive=true
 t.ignition='running';t.gear=5;t.speed=12;t.rpm=1400
 const wL={i:2,s:-1,z:t.axes[2],phase:0}
 const wR={i:2,s:1,z:t.axes[2],phase:0}
 wheelPose(t,wL,DT);wheelPose(t,wR,DT)
 assert.equal(wL.grounded,false)
 assert.equal(wL.angVel,0)

 let firstContactVel=null,maxStepDv=0,prevVel=0
 for(let i=0;i<240;i++){
  advance(t,{gas:0.35,brake:0,steer:0},DT)
  prevVel=wL.angVel||0
  wheelPose(t,wL,DT);wheelPose(t,wR,DT)
  if(t.lift<=0.02){
   if(firstContactVel===null)firstContactVel=Math.abs(wL.angVel)
   maxStepDv=Math.max(maxStepDv,Math.abs((wL.angVel||0)-prevVel))
  }
 }
 const targetOmega=Math.abs(t.speed)/t.R
 assert.equal(t.lift,0)
 assert.equal(wL.grounded,true);assert.equal(wR.grounded,true)
 assert.ok(firstContactVel>0&&firstContactVel<targetOmega*0.35,`Wheel must spin up smoothly on touchdown rather than snapping (firstVel=${firstContactVel.toFixed(2)} vs target=${targetOmega.toFixed(2)} rad/s)`)
 assert.ok(maxStepDv<targetOmega*0.35,`Per-step angular velocity change must stay smooth (maxStepDv=${maxStepDv.toFixed(2)})`)
 assert.ok(Math.abs(Math.abs(wL.angVel)-targetOmega)<targetOmega*0.15,'Wheel must converge to road angular velocity after sustained contact')
 assert.notEqual(wL.phase,0)
 console.log('7. Smooth wheel spin-up on surface contact during failure passed')
}

// 8 & 9. Zero meaningful payload support at complete pressure loss + remaining axle load redistribution & mass conservation
{
 const spec=getSpec(false)
 const healthy=model(false),failed=model(false)
 setLoad(healthy,16000);setLoad(failed,16000)
 healthy.lift=0;healthy.liftAir=8.5
 failed.lift=0;failed.liftAir=0
 stepPhysics(healthy,idle,0.5)
 stepPhysics(failed,idle,0.5)

 assert.equal(failed.liftGrounded,true)
 assert.equal(failed.liftSupportFrac,0,'At 0 bar, available payload support must be 0')
 assert.equal(failed.liftSupportedLoadKg,0,'At 0 bar, axle 2 must carry 0 kg of sprung chassis/cargo load')
 assert.equal(failed.liftContactLoadKg,spec.liftUnsprungMassKg,'At 0 bar, only unsprung axle assembly mass remains in contact')
 assert.equal(failed.axleLoads[2],spec.liftUnsprungMassKg)
 assert.ok(failed.axleLoads[3]>healthy.axleLoads[3]+1500,'Unsupported load must redistribute onto rear drive axle 3')
 assert.ok(failed.axleLoads[4]>healthy.axleLoads[4]+1500,'Unsupported load must redistribute onto rear drive axle 4')
 assert.ok(Math.abs(healthy.axleLoads.reduce((a,b)=>a+b,0)-healthy.mass)<1e-6,'Healthy mass conservation')
 assert.ok(Math.abs(failed.axleLoads.reduce((a,b)=>a+b,0)-failed.mass)<1e-6,'Failed mass conservation')
 assert.ok(failed.staticRearSag>healthy.staticRearSag,'Failed unsupported lift axle must increase rear chassis sag')
 assert.ok(failed.staticPitch>healthy.staticPitch,'Failed unsupported lift axle must increase rear-squat pitch')

 // Also verify rough-road suspend() redistribution & mass/support conservation
 linkRide(failed,()=>0)
 suspend(failed,DT)
 assert.equal(failed.ride.w[4].support,0,'Unsupported axle 2 must contribute 0 sprung support in suspend()')
 assert.equal(failed.ride.w[5].support,0)
 assert.ok(Math.abs(failed.ride.w.reduce((s,w)=>s+w.support,0)-1)<1e-10,'Total suspension support weights must still sum to 1.0')
 // Verify unsupported grounded wheel still tracks a rock / bump physically
 const rockT=model(false)
 rockT.x=0;rockT.z=0;rockT.lift=0;rockT.liftAir=0
 linkRide(rockT,(x,z)=>Math.abs(z+1.44)<0.5?0.12:0)
 for(let i=0;i<60;i++)suspend(rockT,DT)
 assert.ok(rockT.ride.w[4].y>0.06,'Unsupported grounded lift-axle wheel must still track road bump height')
 assert.equal(rockT.ride.w[4].support,0,'Tracking road bump at 0 bar must still transmit 0 sprung support weight')
 console.log('8 & 9. Zero payload support at 0 bar, redistribution, mass conservation & road tracking passed')
}

// 10. Partial pressure support reduction
{
 const t=model(false)
 setLoad(t,12000)
 const samples=[]
 for(const bar of [0,2.5,3.25,4.2,5.5]){
  t.liftAir=bar
  stepPhysics(t,idle,0.05)
  samples.push({bar,frac:t.liftSupportFrac,sup:t.liftSupportedLoadKg,a3:t.axleLoads[3],sag:t.staticRearSag})
 }
 assert.equal(samples[0].frac,0)
 assert.ok(samples[1].frac>0&&samples[1].frac<samples[2].frac)
 assert.ok(samples[2].frac>0.45&&samples[2].frac<0.55)
 assert.ok(samples[3].frac>samples[2].frac&&samples[3].frac<1)
 assert.equal(samples[4].frac,1)
 assert.ok(samples[0].a3>samples[2].a3&&samples[2].a3>samples[4].a3,'Rear drive axle load must rise progressively as lift air drops')
 assert.ok(samples[0].sag>samples[2].sag&&samples[2].sag>samples[4].sag,'Rear static sag must deepen progressively as lift air drops')
 console.log('10. Partial pressure progressive support reduction passed')
}

// 11. Failed bellows visual deflation (pressure-driven, attachments connected)
{
 const t=buildTruck(false)
 setLoad(t,8000)
 const bagL=t.frame.getObjectByName('Pusher bellows left')
 const bagR=t.frame.getObjectByName('Pusher bellows right')
 assert.ok(bagL&&bagR,'Eicher pusher bellows must exist')

 // Healthy lowered
 t.lift=0;t.liftAir=8.5;advance(t,idle,DT);place(t)
 const healthyWidth=bagL.scale.x
 const healthyInf=bagL.userData.inflation

 // Partial pressure lowered
 t.liftAir=2.6;advance(t,idle,DT);place(t)
 const partialWidth=bagL.scale.x
 const partialInf=bagL.userData.inflation

 // Failed 0 bar lowered (wheels on ground, bellows deflated!)
 t.liftAir=0;advance(t,idle,DT);place(t)
 const failedWidth=bagL.scale.x
 const failedInf=bagL.userData.inflation
 // Attachment check: lower end of bag must still meet axle saddle
 t.root.updateMatrixWorld(true)
 const lower=bagL.localToWorld(new T.Vector3(0,-1,0))
 const seat=t.wheels[4].beam.localToWorld(new T.Vector3(-.31,.115,0))
 assert.ok(lower.distanceTo(seat)<1e-5,'Deflated bellows must stay connected to axle saddle')
 assert.ok(healthyWidth>partialWidth+0.05&&partialWidth>failedWidth+0.05,`Bellows width must deflate progressively with pressure (${healthyWidth.toFixed(3)} -> ${partialWidth.toFixed(3)} -> ${failedWidth.toFixed(3)})`)
 assert.ok(healthyInf>0.95&&partialInf>0.3&&partialInf<0.7&&failedInf===0)
 console.log('11. Failed bellows visual deflation & saddle attachment preservation passed')
}

// 12, 13, 14 & 15. Fuel consumption comparisons (raised vs failed grounded vs healthy lowered, stationary zero penalty, matched 10 km run)
{
 // 14. Stationary zero extra rolling fuel consumption
 const sRaised=model(false),sLowered=model(false),sFailed=model(false)
 for(const u of [sRaised,sLowered,sFailed]){u.ignition='running';u.gear=0;u.speed=0;u.rpm=695;setLoad(u,8000)}
 sRaised.lift=1;sRaised.liftAir=8.5
 sLowered.lift=0;sLowered.liftAir=8.5
 sFailed.lift=0;sFailed.liftAir=0
 assert.equal(fuelRate(sRaised,0,0),fuelRate(sLowered,0,0),'Stationary idle fuel rate must not add rolling penalty')
 assert.equal(fuelRate(sRaised,0,0),fuelRate(sFailed,0,0),'Stationary failed axle must not add rolling penalty')
 // Engine off -> 0 fuel
 sLowered.ignition='off'
 assert.equal(fuelRate(sLowered,15,0),0,'Engine off must burn 0 fuel')

 // 12, 13, 15. Matched-speed (60 km/h), matched-distance (10 km), matched-payload (8 t) comparison
 const speed=60/3.6,distM=10000,runSec=distM/speed,steps=Math.round(runSec/DT)
 function runMatched10km(label,lift,liftAir){
  const t=model(false)
  setLoad(t,8000)
  t.fuel=200;t.ignition='running';t.gear=7;t.rpm=1400;t.pedal=0.35;t.clutchEngagement=1
  t.lift=lift;t.liftGoal=lift;t.liftAir=liftAir
  const ls=computeLiftAxleState(t)
  const startFuel=t.fuel
  for(let i=0;i<steps;i++)updateInstruments(t,DT,speed,0)
  const used=startFuel-t.fuel
  const kmpl=10/used
  return {label,liftAir,lift,ls,used,kmpl}
 }
 const rRaised=runMatched10km('Healthy raised ',1,8.5)
 const rFailed=runMatched10km('Failed lowered ',0,0.0)
 const rPartial=runMatched10km('Partial lowered',0,3.25)
 const rLowered=runMatched10km('Healthy lowered',0,8.5)

 assert.ok(rLowered.used>rRaised.used,'Healthy lowered axle must burn more fuel than raised axle over 10 km')
 assert.ok(rFailed.used>rRaised.used,'Failed passively grounded axle must burn more fuel than raised axle over 10 km')
 assert.ok(rLowered.used>rFailed.used,'Healthy fully loaded axle must burn more fuel than unsupported failed axle')
 assert.ok(rPartial.used>rFailed.used&&rPartial.used<rLowered.used,'Partial support fuel burn must fall between failed and healthy lowered')
 assert.ok(rRaised.ls.rollingForce===0&&rFailed.ls.rollingForce>50&&rLowered.ls.rollingForce>rFailed.ls.rollingForce)

 console.log('--- Measured Eicher Lift-Axle Comparison (8 t cargo = 22.2 t, 60 km/h, 10 km) ---')
 for(const r of [rRaised,rFailed,rPartial,rLowered]){
  const ax=r.ls.axleLoads.map(x=>x.toFixed(0)).join('/')
  console.log(`  ${r.label} | air=${r.liftAir.toFixed(2)} bar | lift=${r.lift.toFixed(2)} | sup=${r.ls.supportedLoadKg.toFixed(0)} kg | axles=[${ax}] kg | liftF=${r.ls.rollingForce.toFixed(1)} N | 10km=${r.used.toFixed(4)} L | ${r.kmpl.toFixed(3)} km/L`)
 }
 console.log('12-15. Fuel consumption (raised vs failed vs partial vs healthy lowered, stationary & 10 km) passed')
}

// 16 & 17. Overload protection despite physical ground contact + progressive deceleration without velocity snapping
{
 const t=model(false)
 setLoad(t,16000)
 t.ignition='running';t.gear=5;t.dir=1;t.rpm=1500;t.speed=15;t.lift=0;t.liftAir=1.65;t.auto=54;t.guided=true
 activateFailure(t,'liftAxleAirLeak',{severity:0.85})
 let crossed=false,maxDrop=0
 for(let i=0;i<900;i++){
  const prev=t.speed
  advance(t,{gas:1,brake:0,steer:0},DT)
  if(axleOverloaded(t)){
   if(!crossed){
    crossed=true
    assert.equal(t.lift,0,'Axle is physically on the ground yet overload protection must still trigger')
    assert.ok(t.speed>10,'Must decelerate progressively without velocity snapping')
    assert.equal(t.auto,0);assert.equal(t.guided,false);assert.equal(t.pedal,0)
    assert.ok(getMaintenanceStatus(t).warnings.includes('Lift axle unsupported'))
   }
   maxDrop=Math.max(maxDrop,prev-t.speed)
  }
  if(crossed&&t.speed===0)break
 }
 assert.equal(crossed,true)
 assert.ok(maxDrop<0.1)
 if(t.speed>0)stepPhysics(t,{gas:1,brake:0,steer:0},12)
 assert.equal(t.speed,0)
 // Stationary lock holds until pressure recovers or cargo is reduced below 10 t
 stepPhysics(t,{gas:1,brake:0,steer:0},1.5)
 assert.equal(t.speed,0,'Stationary overload lock must hold while unsupported')
 setLoad(t,8000)
 assert.equal(axleOverloaded(t),false,'Reducing cargo below 10 t must release overload lock')
 console.log('16 & 17. Overload protection despite ground contact & progressive deceleration passed')
}

// 18. Repair, compressor recharge, progressive support recovery & fresh manual lift command required
{
 const t=model(false)
 setLoad(t,6000)
 assert.equal(toggleLiftAxle(t),undefined)
 stepPhysics(t,idle,1.2)
 assert.equal(t.lift,1)
 activateFailure(t,'liftAxleAirLeak',{severity:1.0})
 stepPhysics(t,idle,25)
 assert.equal(t.lift,0)
 assert.ok(t.liftAir<0.5)

 const airBeforeRepair=t.liftAir
 assert.equal(repairFailure(t,'liftAxleAirLeak'),true)
 assert.equal(isFailureActive(t,'liftAxleAirLeak'),false)
 assert.equal(t.liftAir,airBeforeRepair,'Ordinary leak repair must NOT instantly refill suspension reservoir')

 // Compressor rebuilds pressure gradually while engine runs, restoring support WITHOUT auto-raising axle!
 stepPhysics(t,idle,25)
 assert.ok(t.liftAir>2.5&&t.liftSupportFrac>0.25,'Compressor must gradually rebuild pressure and restore support')
 stepPhysics(t,idle,40)
 assert.ok(t.liftAir>6.0&&t.liftSupportFrac===1,'Full support must recover after compressor recharge')
 assert.equal(t.lift,0,'Axle must NOT auto-raise after repair without a fresh manual lift command')

 // Fresh manual lift command raises axle cleanly now that pressure recovered
 assert.equal(toggleLiftAxle(t),undefined)
 stepPhysics(t,idle,1.2)
 assert.equal(t.lift,1,'Fresh manual lift command must raise axle once pressure is restored')
 console.log('18. Repair, gradual compressor recharge, progressive recovery & manual re-lift passed')
}

// 19. Brake and suspension reservoir isolation + failure registry count preserved
{
 assert.equal(FAILURE_IDS.length,19,'Failure registry count must remain 19 (no duplicate failure added)')
 const brakeLeakTruck=model(false),suspLeakTruck=model(false)
 brakeLeakTruck.ignition='off';suspLeakTruck.ignition='off'
 brakeLeakTruck.airLeak=1.8
 activateFailure(suspLeakTruck,'liftAxleAirLeak',{severity:0.9})
 stepPhysics(brakeLeakTruck,idle,8)
 stepPhysics(suspLeakTruck,idle,8)
 assert.ok(brakeLeakTruck.airPrimary<6.0,'Brake air leak must drain brake reservoir')
 assert.equal(brakeLeakTruck.liftAir,8.5,'Brake air leak must NOT drain Eicher suspension tank')
 assert.ok(suspLeakTruck.liftAir<6.0,'Suspension leak must drain Eicher suspension tank')
 assert.equal(suspLeakTruck.airPrimary,8.2,'Suspension leak must NOT drain primary brake reservoir')
 assert.equal(suspLeakTruck.airSecondary,8.2,'Suspension leak must NOT drain secondary brake reservoir')
 console.log('19. Brake & suspension reservoir isolation + 19-failure count preservation passed')
}

// 20. Frame-rate independence at 30, 60 and 120 Hz
{
 const snaps=[]
 for(const hz of [30,60,120]){
  const dt=1/hz
  const t=model(false)
  t.ignition='off';t.lift=1;t.liftGoal=1;t.liftAir=4.0
  activateFailure(t,'liftAxleAirLeak',{severity:0.8})
  stepPhysics(t,idle,4.0,dt)
  snaps.push({hz,lift:t.lift,air:t.liftAir})
 }
 assert.ok(Math.abs(snaps[0].lift-snaps[2].lift)<0.02,`Passive descent must be frame-rate independent (30Hz=${snaps[0].lift.toFixed(4)} vs 120Hz=${snaps[2].lift.toFixed(4)})`)
 assert.ok(Math.abs(snaps[1].lift-snaps[2].lift)<0.01)
 assert.ok(Math.abs(snaps[0].air-snaps[2].air)<0.02)
 console.log('20. Frame-rate independence at 30, 60 and 120 Hz passed')
}

// 21. Puncture, tyre deformation & suspension regression with unsupported vs healthy lift axle
{
 const t=buildTruck(false)
 setLoad(t,16000)
 t.tyres[3][0].punctured=true;t.tyres[3][0].bar=0
 t.tyres[2][0].punctured=true;t.tyres[2][0].bar=0
 // Healthy lowered: axle 2 carries load, axle 3 carries normal 1/3 share
 t.lift=0;t.liftAir=8.5;advance(t,idle,DT);place(t)
 const a2HealthyDefl=computeWheelTyreState(t,t.wheels[4]).slots[0].deflection
 const a3HealthyDefl=computeWheelTyreState(t,t.wheels[6]).slots[0].deflection
 // Failed 0 bar lowered: axle 2 carries only unsprung weight (less deflection), axle 3 absorbs redistributed cargo (more deflection!)
 t.liftAir=0;advance(t,idle,DT);place(t)
 const a2FailedDefl=computeWheelTyreState(t,t.wheels[4]).slots[0].deflection
 const a3FailedDefl=computeWheelTyreState(t,t.wheels[6]).slots[0].deflection
 assert.ok(a2FailedDefl<a2HealthyDefl,'Unsupported axle 2 punctured tyre must deflect less under light unsprung load than under full payload')
 assert.ok(a3FailedDefl>a3HealthyDefl,'Drive axle 3 punctured tyre must deflect more when absorbing redistributed unsupported load')
 console.log('21. Puncture & tyre deformation redistribution regression passed')
}

// 22. Volvo behaviour remains completely unchanged
{
 const v=model(true)
 const fBefore=fuelRate(v,60/3.6,0)
 assert.equal(activateFailure(v,'liftAxleAirLeak',{severity:1.0}),false,'Volvo must still reject liftAxleAirLeak')
 assert.equal(toggleLiftAxle(v),undefined)
 stepPhysics(v,idle,1.0)
 assert.equal(v.lift,0);assert.equal(v.liftAir,0);assert.equal(v.liftAirLow,false)
 assert.equal(v.axleLoads.length,4)
 assert.ok(Math.abs(v.axleLoads.reduce((a,b)=>a+b,0)-v.mass)<1e-6)
 assert.equal(fuelRate(v,60/3.6,0),fBefore,'Volvo fuel rate must remain completely unchanged')
 console.log('22. Volvo unchanged behaviour verification passed')
}

// 23. Persistence and diagnostic isolation
{
 const store=makeMemoryStorage()
 const saver=createConditionSaver(5,store)
 const e1=model(false)
 setLoad(e1,6000)
 e1.lift=0;e1.liftGoal=0;e1.liftRequested=1;e1.liftAutoRaiseBlocked=true;e1.liftAir=0.9
 activateFailure(e1,'liftAxleAirLeak',{severity:0.7})
 stepPhysics(e1,idle,0.05)
 assert.equal(saver.flush(e1),true)

 // Ordinary reset preserves liftAir, active leak & auto-raise block
 resetVehicle(e1,'ordinary')
 assert.equal(isFailureActive(e1,'liftAxleAirLeak'),true)
 assert.equal(e1.liftAutoRaiseBlocked,true)
 assert.ok(e1.liftAir<1.0)

 // Reload into fresh truck restores exact state
 const e2=model(false)
 assert.equal(loadVehicleCondition(e2,store).restored,true)
 assert.equal(isFailureActive(e2,'liftAxleAirLeak'),true)
 assert.equal(e2.liftAutoRaiseBlocked,true)
 assert.equal(e2.liftSupportFrac,0)
 assert.ok(Math.abs(e2.liftAir-e1.liftAir)<0.05)

 // Diagnostic suspension leak overlay must NOT contaminate saved clean truck
 const cleanStore=makeMemoryStorage()
 const c=model(false)
 c.lift=1;c.liftGoal=1;c.liftRequested=1;c.liftAir=8.2
 assert.equal(saveVehicleCondition(c,cleanStore),true)
 const writes0=cleanStore.writes
 assert.equal(activateDiagnosticFailure(c,'liftAxleAirLeak',1.0),true)
 stepPhysics(c,idle,15)
 assert.ok(c.lift<1&&c.liftAir<4)
 assert.equal(saveVehicleCondition(c,cleanStore),false,'Diagnostic liftAxleAirLeak must block saving')
 assert.equal(cleanStore.writes,writes0)
 assert.equal(exitDiagnosticMode(c),true)
 assert.equal(c.lift,1,'Exiting diagnostic mode must restore pre-diagnostic raised axle height')
 assert.ok(Math.abs(c.liftAir-8.2)<0.05,'Exiting diagnostic mode must restore pre-diagnostic liftAir')
 assert.equal(isFailureActive(c,'liftAxleAirLeak'),false)
 assert.equal(saveVehicleCondition(c,cleanStore),true)
 console.log('23. Persistence and diagnostic isolation passed')
}

console.log('All 23 Eicher lift-axle air leakage, passive lowering & fuel consumption tests passed!')
