// Dedicated Phase 2 regression tests for suspension, raised tyre puncture isolation,
// functional spring/damper components, chassis twisting, continuous cabin vibration,
// individual brake circuit force distribution, and physical LTR rollover simulation.
import assert from 'node:assert/strict'
import {model,advance,setLoad,axleOverloaded} from './dist/physics.js'
import {grip} from './dist/grip.js'
import {updateInstruments,punctureTyre} from './dist/telemetry.js'
import {ride} from './dist/course.js'
import {ignite,place} from './dist/drive.js'
import {updateEicherExterior} from './dist/eicherExterior.js'
import {T} from './dist/parts.js'

const DT=1/120
function step(t,input,seconds){
 const n=Math.round(seconds/DT)
 for(let i=0;i<n;i++)advance(t,input,DT)
}

// 1. Raised pusher-axle puncture isolation (Eicher axle 2)
{
 const raised=model(false)
 raised.lift=1;raised.liftGoal=1;raised.ignition='running';raised.speed=12;raised.gear=4
 punctureTyre(raised,2,0)
 punctureTyre(raised,2,1)
 const barStart=raised.tyres[2][0].bar
 step(raised,{gas:0,brake:0,steer:0},1.0)
 assert.equal(raised.raisedFlatCount,2,'Raised pusher axle punctures must be tracked as raised')
 assert.equal(raised.groundedFlatCount,0,'Raised pusher axle punctures must NOT count as grounded flats')
 const raisedLoss=barStart-raised.tyres[2][0].bar

 const grounded=model(false)
 grounded.lift=0;grounded.liftGoal=0;grounded.ignition='running';grounded.speed=12;grounded.gear=4
 punctureTyre(grounded,2,0)
 punctureTyre(grounded,2,1)
 const gBarStart=grounded.tyres[2][0].bar
 step(grounded,{gas:0,brake:0,steer:0},1.0)
 assert.equal(grounded.groundedFlatCount,2,'Grounded pusher axle punctures must count as grounded')
 assert.equal(grounded.raisedFlatCount,0)
 const groundedLoss=gBarStart-grounded.tyres[2][0].bar

 assert.ok(groundedLoss>raisedLoss*5,`Grounded flat should deflate much faster than isolated raised flat (${groundedLoss.toFixed(2)} vs ${raisedLoss.toFixed(2)} bar)`)
 assert.ok(raised.speed>grounded.speed,'Raised punctured axle must not add rolling-resistance drag like a grounded flat')
 console.log(`PASS 1: Raised tyre puncture isolation (raisedLoss=${raisedLoss.toFixed(2)} bar vs groundedLoss=${groundedLoss.toFixed(2)} bar)`)
}

// 2. Functional suspension components (spring, damper & bump forces, raised axle zero support)
{
 const t=model(false)
 t.ride=ride(t)
 t.lift=1;t.liftGoal=1;t.ignition='running';t.speed=8;t.gear=3;t.z=-10
 step(t,{gas:0.2,brake:0,steer:0},0.8)
 assert.ok(t.susp,'t.susp summary must be populated when running on ride surface')
 assert.equal(t.susp.raisedAxle,true,'t.susp.raisedAxle must reflect lifted Eicher pusher axle')
 // Pusher axle wheels (i === 2, indices 4 and 5) carry zero support and zero spring/damper force
 for(const w of t.ride.w){
  if(w.i===2){
   assert.equal(w.support,0)
   assert.equal(w.springForce,0)
   assert.equal(w.damperForce,0)
  }
 }
 // Drop axle and drive over bumps — rear spring/damper forces must be populated
 t.lift=0;t.liftGoal=0
 step(t,{gas:0.3,brake:0,steer:0},0.5)
 assert.equal(t.susp.raisedAxle,false)
 assert.ok(t.ride.w.some(w=>w.i===2&&w.support>0),'Lowered pusher axle must carry load')
 console.log('PASS 2: Functional suspension spring/damper telemetry & raised axle unloading')
}

// 3. Chassis torsional twisting from cross-axle height differential
{
 const flat=model(false)
 flat.speed=5;flat.ay=0;flat.angle=0
 const twisted=model(false)
 twisted.speed=5;twisted.ay=0;twisted.angle=0
 // Set road heights directly so front-left is high and rear-right is high (strong cross-axle twist)
 const makeRide=(u,twist)=>{
  const r=ride(u)
  r.heightAt=(x,z)=>twist?(z<-4?(x<0?0.12:-0.12):(x>0?0.12:-0.12)):0
  return r
 }
 flat.ride=makeRide(flat,false);flat.ignition='running';flat.gear=2
 twisted.ride=makeRide(twisted,true);twisted.ignition='running';twisted.gear=2
 step(flat,{gas:0,brake:0,steer:0},0.5)
 step(twisted,{gas:0,brake:0,steer:0},0.5)
 assert.ok(Math.abs(twisted.chassisTwist)>Math.abs(flat.chassisTwist)+0.002,`Cross-axle uneven surface must induce chassis twist (${twisted.chassisTwist.toFixed(4)} vs ${flat.chassisTwist.toFixed(4)})`)
 console.log(`PASS 3: Chassis torsional twisting (flat=${flat.chassisTwist.toFixed(4)} rad vs twisted=${twisted.chassisTwist.toFixed(4)} rad)`)
}

// 4. Continuous 6-cylinder diesel cabin vibration at stationary idle
{
 const t=model(false)
 t.ignition='running';t.speed=0;t.rpm=695
 const samples=[]
 for(let i=0;i<15;i++){
  step(t,{gas:0,brake:0,steer:0},0.05)
  samples.push(t.vibY)
 }
 const minV=Math.min(...samples),maxV=Math.max(...samples)
 assert.ok(maxV-minV>0.002,`Cabin vibration must oscillate continuously at idle (span=${(maxV-minV).toFixed(5)})`)
 // Off & stationary -> zero vibration
 t.ignition='off';t.rpm=0
 step(t,{gas:0,brake:0,steer:0},0.05)
 assert.equal(t.vibY,0)
 assert.equal(t.vibR,0)
 assert.equal(t.vibP,0)
 console.log(`PASS 4: Continuous cabin vibration at idle (span=${(maxV-minV).toFixed(5)} m)`)
}

// 5. Physical LTR rollover simulation (cargo weight, turning speed, outer flat penalty)
{
 const light=model(false),heavy=model(false)
 light.payload=0;light.mass=light.tareMass
 heavy.payload=24000;heavy.mass=heavy.tareMass+24000
 for(const u of [light,heavy]){
  u.ignition='running';u.speed=22;u.gear=7;u.angle=0.25
  step(u,{gas:0,brake:0,steer:0.8},0.25)
 }
 assert.ok(heavy.rollRisk>light.rollRisk,`Heavier cargo must increase rollover risk (${heavy.rollRisk.toFixed(2)} vs ${light.rollRisk.toFixed(2)})`)

 // Outer grounded flat lowers rollover margin
 const flat=model(false)
 flat.payload=24000;flat.mass=flat.tareMass+24000;flat.ignition='running';flat.speed=22;flat.gear=7;flat.angle=0.25
 punctureTyre(flat,0,0)
 punctureTyre(flat,3,0)
 step(flat,{gas:0,brake:0,steer:0.8},0.25)
 assert.ok(flat.rollRisk>heavy.rollRisk*1.05,`Outer flat tyre must increase LTR rollover risk (${flat.rollRisk.toFixed(2)} vs ${heavy.rollRisk.toFixed(2)})`)

 assert.ok(heavy.innerLoad<light.innerLoad,'Heavier cargo must unload inside wheels more strongly')
 // Sustained extreme cornering on high-grip dry tarmac triggers physical rollover & cuts engine
 const r=model(false)
 r.payload=24000;r.mass=r.tareMass+24000;r.ignition='running';r.speed=30;r.gear=8;r.angle=0.45
 step(r,{gas:0,brake:0,steer:1},2.5)
 assert.equal(r.rolled,true,'Sustained extreme LTR must trigger physical rollover')
 assert.equal(r.ignition,'off','Rollover must shut off engine')
 assert.equal(r.innerLoad,0,'Inside wheels must be fully unloaded when rolled')
 assert.ok(r.innerLift>0.3,'Inside wheels must lift off the ground when rolled')
 assert.ok(Math.abs(r.roll)>0.95,`Rolled truck must settle onto its side, got ${r.roll.toFixed(2)} rad`)
 console.log(`PASS 5: Physical LTR rollover (light=${light.rollRisk.toFixed(2)}, heavy=${heavy.rollRisk.toFixed(2)}, outerFlat=${flat.rollRisk.toFixed(2)}, settledRoll=${r.roll.toFixed(2)} rad)`)
}

// 6. Individual brake circuit force distribution in grip()
{
 const pFail=model(false)
 pFail.speed=18;pFail.angle=0.18;pFail.yawRate=0.05;pFail.sideSpeed=0.2
 pFail.frontBrakeForce=0;pFail.rearBrakeForce=75000
 const sFail=model(false)
 sFail.speed=18;sFail.angle=0.18;sFail.yawRate=0.05;sFail.sideSpeed=0.2
 sFail.frontBrakeForce=75000;sFail.rearBrakeForce=0
 grip(pFail,0,75000,DT)
 grip(sFail,0,75000,DT)
 // With rear-only braking, rear lateral grip is reduced -> stronger yaw rate than front-only braking
 assert.ok(pFail.yawRate!==sFail.yawRate,'Front-only vs rear-only brake circuits must produce distinct axle yaw dynamics')
 assert.ok(pFail.yawRate>sFail.yawRate,'Rear-only braking (primary circuit failed) must induce greater yaw/oversteer tendency than front-only braking')
 console.log(`PASS 6: Individual brake circuit dynamics in grip() (pFail yawRate=${pFail.yawRate.toFixed(4)} vs sFail=${sFail.yawRate.toFixed(4)})`)
}

// 7. Rollover survives place(), progressive sliding speed decay, restart blocked, inner wheel lift
{
 const r=model(false)
 r.payload=24000;r.mass=r.tareMass+24000;r.ignition='running';r.speed=30;r.gear=8;r.angle=0.45
 r.root=new T.Group();r.origin=new T.Group();r.frame=new T.Group();r.cab=new T.Group()
 r.root.add(r.origin);r.origin.add(r.frame);r.frame.add(r.cab)
 r.wheels=[{i:0,s:-1,pivot:new T.Group(),guard:new T.Group()},{i:0,s:1,pivot:new T.Group(),guard:new T.Group()}]
 // Advance until rollover triggers and check speed decays progressively (not instant 0)
 let speedAtRoll=0,steps=0
 while(!r.rolled&&steps<300){advance(r,{gas:0,brake:0,steer:1},DT);steps++}
 assert.equal(r.rolled,true,'Truck must roll over under sustained extreme lateral load')
 speedAtRoll=Math.abs(r.speed)
 assert.ok(speedAtRoll>5,`Rollover must NOT instantaneously zero speed (speedAtRoll=${speedAtRoll.toFixed(1)} m/s)`)
 step(r,{gas:1,brake:0,steer:0},0.5)
 assert.ok(Math.abs(r.speed)<speedAtRoll,'Speed must decay progressively while sliding on side')
 assert.equal(ignite(r),false,'Overturned truck must NOT restart engine')
 assert.match(r.startBlocked||'',/rolled/i)
 // Run place() and confirm final rollover rotation & ground-contact elevation survive
 place(r)
 assert.ok(Math.abs(r.root.rotation.z)>0.5,`place() must preserve rollover rotation.z (got ${r.root.rotation.z.toFixed(3)})`)
 assert.ok(r.root.position.y>0.2,`place() must preserve ground-contact y lift (got ${r.root.position.y.toFixed(3)})`)
 // Verify inner wheel lifts during tipping before full rollover
 const tip=model(false)
 tip.ay=10.5;tip.innerLift=0.18;tip.rolled=false
 tip.root=new T.Group();tip.origin=new T.Group();tip.frame=new T.Group();tip.cab=new T.Group()
 tip.wheels=[{i:0,s:-1,pivot:new T.Group(),guard:new T.Group()},{i:0,s:1,pivot:new T.Group(),guard:new T.Group()}]
 place(tip)
 assert.ok(tip.wheels[1].pivot.position.y>tip.wheels[0].pivot.position.y+0.1,'Inner wheel pivot must visibly lift under lateral load')
 console.log(`PASS 7: Rollover survives place() (rotZ=${r.root.rotation.z.toFixed(3)}, slide=${speedAtRoll.toFixed(1)}->${Math.abs(r.speed).toFixed(1)} m/s)`)
}

// 8. Mass-dependent static suspension compression (actual chassis ride height, pitch, air compensation & overload lock)
{
 for(const v of [false,true]){
  const empty=model(v),loaded=model(v)
  empty.payload=0;empty.mass=empty.tareMass
  loaded.payload=24000;loaded.mass=loaded.tareMass+24000
  for(const u of [empty,loaded]){
   u.root=new T.Group();u.origin=new T.Group();u.frame=new T.Group();u.cab=new T.Group()
   u.root.add(u.origin);u.origin.add(u.frame);u.frame.add(u.cab)
   u.wheels=[{i:0,s:-1,pivot:new T.Group(),guard:new T.Group()},{i:0,s:1,pivot:new T.Group(),guard:new T.Group()}]
  }
  step(empty,{gas:0,brake:0,steer:0},0.8)
  step(loaded,{gas:0,brake:0,steer:0},0.8)
  place(empty);place(loaded)
  assert.equal(empty.staticSag,0,'Empty truck should have 0 extra static sag')
  assert.equal(empty.staticPitch,0,'Empty truck should have 0 static pitch')
  assert.ok(loaded.staticSag>0.015,'Loaded truck must compute positive chassis staticSag')
  assert.ok(loaded.staticRearSag>loaded.staticFrontSag,'Loaded rear tandem should compress more than front steer axle')
  assert.ok(loaded.frame.position.y<empty.frame.position.y-0.015,`Loaded chassis frame.position.y must drop (${loaded.frame.position.y.toFixed(4)} vs ${empty.frame.position.y.toFixed(4)})`)
  assert.ok(loaded.pitch>empty.pitch+0.002,`Loaded truck must pitch nose-up relative to rear (${loaded.pitch.toFixed(5)} vs ${empty.pitch.toFixed(5)})`)
  assert.equal(loaded.wheels[0].pivot.position.y,loaded.R,'Grounded wheel contact height must remain at tyre radius R')
  assert.ok(loaded.susp.rearCompression>empty.susp.rearCompression+0.02,'Loaded truck must show measurable static rear compression')
  if(!v){
   // Air-suspension ride-height compensation: low air pressure loses air-spring support and sags more
   const lowAir=model(false)
   lowAir.payload=24000;lowAir.mass=lowAir.tareMass+24000;lowAir.liftAir=2.0
   lowAir.root=new T.Group();lowAir.origin=new T.Group();lowAir.frame=new T.Group();lowAir.cab=new T.Group()
   lowAir.root.add(lowAir.origin);lowAir.origin.add(lowAir.frame);lowAir.frame.add(lowAir.cab)
   lowAir.wheels=[{i:0,s:-1,pivot:new T.Group(),guard:new T.Group()}]
   step(lowAir,{gas:0,brake:0,steer:0},0.8);place(lowAir)
   assert.ok(lowAir.frame.position.y<loaded.frame.position.y,'Air-compensated Eicher must sit higher than deflated-air Eicher')
   loaded.lift=1;loaded.liftGoal=1
   assert.equal(axleOverloaded(loaded),true,'Overload lock with raised pusher axle must remain active')
  }
  console.log(`PASS 8 (${v?'Volvo':'Eicher'}): Static chassis ride height (emptyY=${empty.frame.position.y.toFixed(3)}m, loadedY=${loaded.frame.position.y.toFixed(3)}m, pitch=${loaded.pitch.toFixed(4)} rad)`)
 }
 // Cargo change with engine off must still update static sag, pitch & chassis ride height
 const offTruck=model(false)
 offTruck.ignition='off';offTruck.rpm=0
 offTruck.root=new T.Group();offTruck.origin=new T.Group();offTruck.frame=new T.Group();offTruck.cab=new T.Group()
 offTruck.root.add(offTruck.origin);offTruck.origin.add(offTruck.frame);offTruck.frame.add(offTruck.cab)
 offTruck.wheels=[{i:0,s:-1,pivot:new T.Group(),guard:new T.Group()}]
 setLoad(offTruck,0);step(offTruck,{gas:0,brake:0,steer:0},0.4);place(offTruck)
 const yEmptyOff=offTruck.frame.position.y
 setLoad(offTruck,24000);step(offTruck,{gas:0,brake:0,steer:0},0.8);place(offTruck)
 assert.ok(offTruck.staticSag>0.015,'Engine-off cargo load must update staticSag')
 assert.ok(offTruck.frame.position.y<yEmptyOff-0.015,'Engine-off cargo load must lower chassis ride height')
 assert.ok(offTruck.pitch>0.002,'Engine-off cargo load must update static pitch')
 assert.ok(offTruck.susp.rearCompression>0.02,'Engine-off cargo load must update t.susp')
 // Engine-off with active ride surface must also update t.susp telemetry
 const offRide=model(false)
 offRide.ignition='off';offRide.rpm=0;offRide.ride=ride(offRide)
 setLoad(offRide,0);step(offRide,{gas:0,brake:0,steer:0},0.1)
 const r0=offRide.susp.rearCompression
 setLoad(offRide,24000);step(offRide,{gas:0,brake:0,steer:0},0.2)
 assert.ok(offRide.susp.rearCompression>r0+0.02,'Engine-off cargo load with active ride must update t.susp.rearCompression')
 console.log(`PASS 8b: Engine-off cargo change updates sag, pitch & ride t.susp (y=${yEmptyOff.toFixed(3)}->${offTruck.frame.position.y.toFixed(3)}m, rideRear=${r0.toFixed(3)}->${offRide.susp.rearCompression.toFixed(3)}m)`)
}

// 9. Suspension links follow actual animated wheel pivot movement in updateEicherExterior()
{
 const t=model(false)
 const wp=new T.Group();wp.position.y=0.64
 t.wheels=[{i:0,s:-1,pivot:wp,guard:new T.Group()}]
 const body=new T.Group(),root=new T.Group()
 const axleRef=new T.Group(),pack=new T.Group(),sTop=new T.Group(),sBot=new T.Group()
 const leaf=new T.Mesh(new T.BoxGeometry(.1,.02,.5),new T.MeshBasicMaterial())
 const shackle=new T.Group(),barrel=new T.Group(),piston=new T.Group()
 root.add(axleRef,sBot);body.add(pack,sTop,shackle);pack.add(leaf);sTop.add(barrel,piston)
 t.suspLinks=[{axleRef,pack,leaves:[{mesh:leaf,baseY:0}],shackle,sTop,sBot,barrel,piston,axleIdx:0,side:-1}]
 updateEicherExterior(t,DT,'flat')
 assert.equal(axleRef.position.y,0.64,'axleRef must track live wheel pivot y')
 assert.equal(sBot.position.y,0.68,'shock absorber bottom mount must track live wheel pivot y + 0.04')
 console.log('PASS 9: Suspension attachment points track live animated wheel pivots')
}

console.log('ALL PHASE 2 REGRESSION TESTS PASSED')
