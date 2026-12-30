import {instruments,updateInstruments} from './telemetry.js'
import {powertrain,gearFor,gears,initDrivetrain} from './drivetrain.js'
import {updatePneumaticBrakes,resetBrakes} from './brakes.js'
import {grip,settleGrip} from './grip.js'
import {suspend} from './course.js'
import {crankRate,advanceStartupAnimations} from './electrical.js'
import {getSpec,computeLiftAxleState} from './specs.js'
import {extractVehicleCondition,applyVehicleCondition} from './storage.js'
import {captureDiagnosticSnapshot,hasDiagnosticFailure,isFailureActive,getFailureSeverity,getSuspensionFailureSeverity} from './failures.js'
import {recordLiftAxleCycle} from './failure-risk.js'
import {computeWheelTyreState} from './tyres.js'
import {updateFluidSimulation,clearFluidParticles,cleanFluidContamination,snapCoolantReservoir,suppressSeizureSmoke} from './fluids.js'
// SI units. Origin is the centre of the rear group. The two axle groups
// share vertical load via a pitch DOF. Cab mounts respond independently.
export const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const {abs,min,max,cos,sin,tan,atan,sign,exp}=Math
const tare=v=>v?13800:14200
// Forward cockpit & shortened dashboard offset on Eicher (180 mm closer to windshield; Volvo = 0)
export const EICHER_COCKPIT_DZ=-.18
// Independently calibrated default seating positions & physical travel limits (forward = -Z)
export const SEAT_LIMITS=Object.freeze({
 eicher:Object.freeze({seatY:[-0.05,0.06],seatZ:[-0.28,0.10],colTilt:[-0.14,0.14],colReach:[-0.045,0.045]}),
 volvo:Object.freeze({seatY:[-0.05,0.06],seatZ:[-0.10,0.10],colTilt:[-0.14,0.14],colReach:[-0.045,0.045]})
})
export const DEFAULT_SEATING=Object.freeze({
 eicher:Object.freeze({seatY:-0.030,seatZ:-0.230,colTilt:-0.12,colReach:-0.030}),
 volvo:Object.freeze({seatY:-0.030,seatZ:-0.085,colTilt:-0.09,colReach:-0.015})
})
export const defaultSeatingFor=v=>({...DEFAULT_SEATING[v?'volvo':'eicher']})
export function model(v){
let axes=v?[1.48,3.49,6.04,7.48]:[1.48,3.56,7.02,8.46,9.90],rear=v?6.76:8.46
return {v,axes,L:v?8.91:11.79,R:v?.553:.52,rear,wheelbase:rear-(axes[0]+axes[1])/2,
tareMass:tare(v),liftThreshold:10000,liftMax:.098,
power:v?559000:345000,traction:v?85200:68000,
brakeForce:v?148000:174000,response:v?.122:.174,delay:v?.08:.128,
cg:v?1.49:1.62,load:v?.43:.39,
...reset(v)}
}
export function syncLiftAxleState(t){
 const st=computeLiftAxleState(t,t.axleLoads)
 t.axleLoads=st.axleLoads
 t.liftGrounded=st.grounded
 t.liftContactL=st.contactL
 t.liftContactR=st.contactR
 t.liftSupportFrac=st.supportFrac
 t.liftSupportedLoadKg=st.supportedLoadKg
 t.liftContactLoadKg=st.contactLoadKg
 t.liftRollingForce=st.rollingForce
 t.liftRefRollingForce=st.refRollingForce
 t.liftBellowsInflation=st.bellowsInflation
 if(!t.v){
  const spec=getSpec(false)
  const air=t.liftAir??spec.liftAirMaxBar
  t.liftAirLow=air<spec.liftAirLowBar
  if(air<spec.liftAirHoldDropBar)t.liftDropActive=true
  else if(air>=spec.liftAirHoldRecoverBar)t.liftDropActive=false
 }else{
  t.liftAirLow=false;t.liftDropActive=false;t.liftPassiveLowering=false;t.liftAutoRaiseBlocked=false
 }
 return st
}
export function reset(v,setup={}){
const payload=setup.payload??(v?10000:0),mass=tare(v)+payload
const lift=setup.lift??0,liftGoal=setup.liftGoal??0,liftAir=setup.liftAir??(v?0:8.5)
const st=computeLiftAxleState({v,mass,payload,load:v?.43:.39,lift,liftAir})
const seatDef=defaultSeatingFor(v)
return {ignition:'running',acc:false,crank:0,gaugeCalib:-1,tabBoot:-1,ignitionSequence:0,startupElapsed:0,startupFlareAge:null,handbrake:false,handbrakeWarn:0,wiperMode:0,washer:0,fanSpeed:0,domeLight:false,auxLight:false,sunVisorGoal:0,sunVisorAnim:0,curtainsGoal:0,curtainsAnim:0,rearWinGoal:0,rearWinAnim:0,seatY:setup.seatY??seatDef.seatY,seatZ:setup.seatZ??seatDef.seatZ,colTilt:setup.colTilt??seatDef.colTilt,colReach:setup.colReach??seatDef.colReach,mirrorAdj:{lr:[0,0],lw:[0,0],rr:[0,0],rw:[0,0]},
cabTilt:0,cabTiltGoal:0,doorL:0,doorGoalL:0,doorR:0,doorGoalR:0,winL:0,winGoalL:0,winR:0,winGoalR:0,cargoSideL:0,cargoSideGoalL:0,cargoSideR:0,cargoSideGoalR:0,cargoRear:0,cargoRearGoal:0,dirt:0,
...initDrivetrain(v),flex:0,flexVel:0,chassisTwist:0,vibY:0,vibR:0,vibP:0,vibPhase:0,groundedFlatCount:0,raisedFlatCount:0,flatBias:0,flatSteerBias:0,susp:null,staticSag:0,staticFrontSag:0,staticRearSag:0,staticPitch:0,tyreRoll:0,rollRisk:0,rollTimer:0,rolled:false,rolledSide:1,guided:false,exitDistance:0,x:v?-3.66:3.66,z:v?2.12:-1.74,yaw:0,speed:0,gear:1,dir:1,brake:0,applied:0,pedal:0,
lift,liftGoal,liftRequested:setup.liftRequested??liftGoal,liftAir,liftAirLow:!v&&liftAir<2.5,liftDropActive:!v&&liftAir<3.4,liftPassiveLowering:false,liftAutoRaiseBlocked:!!setup.liftAutoRaiseBlocked,
liftGrounded:st.grounded,liftContactL:st.contactL,liftContactR:st.contactR,liftSupportFrac:st.supportFrac,liftSupportedLoadKg:st.supportedLoadKg,liftContactLoadKg:st.contactLoadKg,liftRollingForce:st.rollingForce,liftRefRollingForce:st.refRollingForce,liftBellowsInflation:st.bellowsInflation,axleLoads:st.axleLoads,totalRollingResistance:0,
payload,mass,surface:'cleanAsphalt',surfaceLoad:0,obstacleLoad:0,wheelUnload:0,surfaceGrip:1,enginePowerScale:1,...instruments(v),
steer:0,angle:0,curve:0,rev:0,yawRate:0,sideSpeed:0,frontSlip:0,rearSlip:0,slip:"",radius:Infinity,wheel:0,travel:0,rotation:0,acc:0,ay:0,pitch:0,pitchVel:0,roll:0,rollVel:0,sway:0,swayVel:0,dip:0,dipVel:0,heave:0,heaveVel:0,neck:0,neckVel:0,trip:0,ride:null,grade:0,auto:0,stop:false,run:null,record:null,shift:0,braking:0}}
function spring(t,axis,goal,w,damp,dt){
let vel=axis+'Vel'
t[vel]+=dt*(w*w*(goal-t[axis])-2*damp*w*t[vel]);t[axis]+=t[vel]*dt
}
function emptyTank(t){
 t.ignition='empty';t.rpm=t.auto=t.pedal=t.rev=0;t.guided=false;t.run=null
 if(t.ride)t.ride.auto=0
}
function updateStaticSag(t){
 const v=t.v,L=t.wheelbase
 const ls=syncLiftAxleState(t)
 const liftRaised=!v&&((t.lift||0)>.02||(t.liftGoal===1&&!t.liftAutoRaiseBlocked))
 const loadFrac=clamp((t.payload||0)/24000,0,1)
 const airComp=!v?(1-.22*ls.supportFrac):1
 const sagScale=.55+.45*loadFrac
 let fFailSum=0,fFailCnt=0,rFailSum=0,rFailCnt=0,sprRollDiff=0,sprRollPairs=0
 for(let i=0;i<t.axes.length;i++){
  if(liftRaised&&!v&&i===2)continue
  const sevL=getSuspensionFailureSeverity(t,'springFailure',i,-1)
  const sevR=getSuspensionFailureSeverity(t,'springFailure',i,1)
  if(i<2){fFailSum+=sevL+sevR;fFailCnt+=2}
  else{rFailSum+=sevL+sevR;rFailCnt+=2}
  const sprDropScale=(i<2?(v?.032:.038):(v?.042:.050))*sagScale
  sprRollDiff+=(sevL-sevR)*sprDropScale;sprRollPairs++
 }
 const frontSprFail=fFailCnt?fFailSum/fFailCnt:0
 const rearSprFail=rFailCnt?rFailSum/rFailCnt:0
 let fTyreSum=0,fTyreCnt=0,rTyreSum=0,rTyreCnt=0,rollDropDiff=0,rollPairs=0
 if(!t.ride&&t.tyres){
  for(let i=0;i<t.axes.length;i++){
   if(liftRaised&&!v&&i===2)continue
   const dL=computeWheelTyreState(t,{i,s:-1}).hubDrop
   const dR=computeWheelTyreState(t,{i,s:1}).hubDrop
   if(i<2){fTyreSum+=dL+dR;fTyreCnt+=2}
   else{rTyreSum+=dL+dR;rTyreCnt+=2}
   rollDropDiff+=dL-dR;rollPairs++
  }
 }
 const frontTyreSag=fTyreCnt?fTyreSum/fTyreCnt:0
 const rearTyreSag=rTyreCnt?rTyreSum/rTyreCnt:0
 const tyreRollPart=rollPairs?atan((rollDropDiff/rollPairs)/2.124)*.75:0
 const sprRollPart=!t.ride&&sprRollPairs?atan((sprRollDiff/max(1,sprRollPairs*.45))/2.124)*.85:0
 t.tyreRoll=tyreRollPart+sprRollPart
 t.staticFrontSag=loadFrac*(v?.012:.016)+frontSprFail*(v?.032:.038)*sagScale+frontTyreSag
 t.staticRearSag=loadFrac*(v?.042:.056)*airComp+rearSprFail*(v?.042:.050)*sagScale+rearTyreSag
 const frontZ=(t.axes[0]+t.axes[1])*.5
 const sagFrac=clamp((t.L*.512-frontZ)/max(.1,L),0,1)
 t.staticSag=t.staticFrontSag+(t.staticRearSag-t.staticFrontSag)*sagFrac
 t.staticPitch=atan((t.staticRearSag-t.staticFrontSag)/max(.1,L))
 return liftRaised
}
export function advance(t,input,dt,opts={}){
t._lastDt=dt
if(t.fuel<=0&&t.ignition==='running')emptyTank(t)
advanceLiftAxle(t,dt)
// Hold stationary trucks through the lowering stroke or when lift-axle support air is too low.
// If suspension air fails while moving, cut propulsion/auto-drive and decelerate progressively instead of snapping speed to 0.
const locked=axleOverloaded(t)
const holdStationary=locked&&abs(t.speed)<=.02
const overloadDecel=locked&&!holdStationary
if(locked){
 t.pedal=t.auto=0
 t.run=t.record=null;t.stop=t.guided=false
 if(t.ride)t.ride.auto=0
 input={...input,gas:0}
 if(holdStationary){
  t.speed=t.travel=t.acc=0
  settleGrip(t)
 }
}
if(t.rolled){
 t.pedal=t.auto=0;t.ignition='off';t.rpm=0
 t.run=t.record=null;t.stop=t.guided=false
 if(t.ride)t.ride.auto=0
 input={...input,gas:0,steer:0,brake:0}
}
let {v,mass,wheelbase:L,cg,speed:old,dir}=t,a=abs(old),km=a*3.6

// Engine breakdown halts combustion immediately without zeroing vehicle speed/momentum
if(isFailureActive(t,'engineBreakdown')&&(t.ignition==='running'||t.ignition==='starting')){
 t.ignition='off';t.crank=0;t.pedal=0;t.auto=0;t.guided=false;t.run=null
 if(t.ride)t.ride.auto=0
}

// Advance startup gauge needle calibration sweep & dashboard tablet boot progress.
advanceStartupAnimations(t,dt)
// The ignition acknowledgement is timed from the actual accepted start.
if(t.ignition!=='running'&&t.ignition!=='starting')t.startupFlareAge=null
// Engine cranking works both at rest and while coasting after a stall
if(t.ignition==='starting'){
 t.startupElapsed=(t.startupElapsed||0)+dt
 t.stalled=false
 const spec=getSpec(v),rate=crankRate(t)
 t.crank=min(1,t.crank+(dt/(spec.starterBaseTime||.82))*rate)
 t.rpm=(v?585:695)*(.45+.55*rate)*(t.crank+.32*sin(t.crank*Math.PI)**3)
 if(t.crank===1){
  t.ignition='running';t.stallTimer=0;t.starterCrankTime=0
  // A successful start can flare only while stopped, with no accelerator demand.
  t.startupFlareAge=a<.15&&!(input.gas>.02)?0:null
 }
}

// Stationary key-off / cranking in garage: wheels at rest, brakes & instruments still tick
if((t.ignition==='off'||t.ignition==='starting')&&a<.001&&!t.rolled&&abs(t.grade||0)<=.004){
 t.speed=t.travel=t.pedal=t.vibY=t.vibR=t.vibP=0
 if(t.ignition==='off')t.rpm=0
 const clutchGoal=t.ignition==='starting'?.85:(input.clutch??t.clutchInput??0)
 t.clutchPedal=(t.clutchPedal??0)+(clutchGoal-(t.clutchPedal??0))*(1-exp(-dt*18))
 t.clutch=t.clutchPedal
 updatePneumaticBrakes(t,input.brake||0,false,0,dt)
 updateInstruments(t,dt,0,0,opts)
 const liftRaisedOff=updateStaticSag(t)
 if(t.ride)suspend(t,dt)
 else t.susp={
  frontCompression:t.staticFrontSag,
  rearCompression:t.staticRearSag,
  frontDamper:0,rearDamper:0,maxTravel:max(t.staticFrontSag,t.staticRearSag),
  raisedAxle:liftRaisedOff
 }
 spring(t,'pitch',t.staticPitch||0,v?9.9:8.2,.5,dt)
 spring(t,'roll',t.tyreRoll||0,7.1,.53,dt)
 updateFluidSimulation(t,dt)
 return
}

let {gas,brake,steer}=input
const manualClutchInput=input.clutch??t.clutchInput??0
const canPower=t.ignition==='running'&&t.fuel>0&&!locked
if(!canPower)gas=0
let rolling=(t.auto&&!t.guided)||t.ride?.auto||(t.run&&t.run.lead>0)
if(t.emergencySpringBrake){
 t.auto=0;t.guided=false;t.run=null;if(t.ride)t.ride.auto=0
 rolling=false;gas=0
}
if(t.auto||t.ride?.auto){gas=canPower?(t.guided?clamp(t.auto/3.6-a,0,.76):.22):0;steer=brake=0}

if(t.auto&&!t.guided&&t.demoSpeed!=null){
 gas=canPower?(old>t.demoSpeed+.01?0:old<t.demoSpeed-.01?.65:old<.01?0:.22):0
 brake=old>t.demoSpeed+.01||t.demoSpeed===0?.48:0
}
if(t.ride?.stop){steer=gas=0;brake=.55}
if(t.run){gas=steer=0;brake=rolling?0:1;if(rolling)t.run.lead-=dt}
// Full rack travel remains available at every speed (including while stalled/coasting).
let demand=clamp(steer,-1,1)
const winding=sign(demand)===sign(t.steer)&&abs(demand)>abs(t.steer)
const rackSpeed=winding?(v?1.39:1.19):2.25
t.steer+=clamp(demand-t.steer,-rackSpeed*dt,rackSpeed*dt)
const request=t.steer*(.58+.42*abs(t.steer))
t.angle+=((v?.539:.566)*request-t.angle)*(1-exp(-dt/(v?.076:.105)))
if(!demand&&abs(t.angle)<.00001)t.angle=0
const footBrake=t.ride?.stop?0:brake
const throttle=brake>.018||!canPower?0:gas
t.pedal+=(throttle-t.pedal)*(1-exp(-dt/.118))

// Dual-circuit pneumatic & spring parking brakes (no air drain on constant hold or parking brake)
const totalBrakeForce=updatePneumaticBrakes(t,brake,rolling,old,dt)
t.braking=totalBrakeForce
// If emergency low-air spring brakes just tripped on this tick, immediately disable auto/demo/rolling
if(t.emergencySpringBrake){
 t.auto=0;t.guided=false;t.run=null;if(t.ride)t.ride.auto=0
 rolling=false;gas=0;t.pedal=0
}

// Dynamic surface & terrain-object load model (asphalt, dirt, gravel, grass, mud, potholes, boulders, humps & ramps)
const SURF_DYN={
 cleanAsphalt:{crr:0,grip:1,load:0,slip:0},
 cleanConcrete:{crr:0,grip:1,load:0,slip:0},
 cleanGarage:{crr:0,grip:1,load:0,slip:0},
 dustyAsphalt:{crr:.002,grip:.99,load:.06,slip:.05},
 gravelRoad:{crr:.003,grip:.98,load:.14,slip:.14},
 dirtRoad:{crr:.005,grip:.97,load:.18,slip:.18},
 dryOffroad:{crr:.010,grip:.93,load:.26,slip:.24},
 grass:{crr:.036,grip:.78,load:.46,slip:.32}
}
const surfKey=t.surface||'cleanAsphalt'
const surfProf=SURF_DYN[surfKey]||SURF_DYN.cleanAsphalt
const mudDrag=(surfKey==='dirtRoad'||surfKey==='dryOffroad'||surfKey==='grass')?(t.mud||0)*.012:0
let obsRise=0,obsDrop=0,obsRough=0
if(t.ride&&t.ride.w&&a>.25){
 let ySum=0,yPos=0,yNeg=0,cnt=0
 for(let wi=0;wi<t.ride.w.length;wi++){
  const wy=t.ride.w[wi]?.y||0
  ySum+=wy;cnt++
  if(wy>.015)yPos+=wy-.015
  else if(wy<-.015)yNeg+=-wy-.015
 }
 const avgY=cnt?ySum/cnt:0
 const prevAvg=t._prevTerrainY??avgY
 const dy=(avgY-prevAvg)/max(dt,1e-4)
 t._prevTerrainY=avgY
 // Climbing onto boulders/speed-humps/pothole lips raises engine load; dropping into potholes/crests unloads wheels
 obsRise=clamp(yPos*4.6+max(0,dy)*.36,0,1)
 obsDrop=clamp(yNeg*4.8+max(0,-dy)*.32,0,1)
 obsRough=clamp((t.ride.activity||0)*4.0,0,1)
}else{
 t._prevTerrainY=0
}
const speedFactor=clamp(a/3.0,0,1)
const rawSurfLoad=surfProf.load+(mudDrag*6)
const rawObsLoad=clamp(obsRise*.85+obsRough*.28,0,1)*speedFactor
const rawUnload=clamp(obsDrop*.92,0,1)*speedFactor
t.surfaceLoad=(t.surfaceLoad||0)+(rawSurfLoad-(t.surfaceLoad||0))*(1-exp(-dt*7.5))
t.obstacleLoad=(t.obstacleLoad||0)+(rawObsLoad-(t.obstacleLoad||0))*(1-exp(-dt*15))
t.wheelUnload=(t.wheelUnload||0)+(rawUnload-(t.wheelUnload||0))*(1-exp(-dt*15))
t.surfaceGrip=surfProf.grip
t.surfaceSlipSens=surfProf.slip

// Manual clutch, RPM torque curves, turbo boost/lag, stalling, lugging & engine/exhaust braking
let drive=powertrain(t,km,dt,manualClutchInput,rolling)
if(!canPower||t.emergencySpringBrake||locked)drive=0

// Count grounded punctured tyres separately from raised pusher-axle punctures (isolated off road) before grip()
let flatCount=0,raisedFlatCount=0,flatBias=0,flatSteerBias=0
const liftRaised=!v&&(t.lift||0)>.02
for(const [ai,row] of (t.tyres||[]).entries()){
 const isRaised=liftRaised&&ai===2
 for(const [j,ty] of row.entries()){
  if(!ty.punctured)continue
  if(isRaised)raisedFlatCount++
  else{
   flatCount++
   const side=j<row.length/2?-1:1
   const pRatio=clamp((ty.bar??ty.cold??8)/(ty.cold||8),0,1)
   const sev=.35+.65*(1-pRatio)
   flatBias+=side*sev
   flatSteerBias+=side*sev*(ai<2?1:.45)
  }
 }
}
t.groundedFlatCount=flatCount
t.raisedFlatCount=raisedFlatCount
t.flatBias=flatBias
t.flatSteerBias=flatSteerBias
const {drift,loss,effectiveDrive,turningDrag}=grip(t,drive,totalBrakeForce,dt),ay=t.ay
// Decay forceful-downshift engine braking, jerk shock & rapid-downshift seizure window
if((t.overRevDownshiftTimer||0)>0)t.overRevDownshiftTimer=max(0,t.overRevDownshiftTimer-dt)
if((t.downshiftJerk||0)>0)t.downshiftJerk=max(0,t.downshiftJerk-dt)
if((t.engineBrake||0)>0){
 t.engineBrake=max(0,t.engineBrake-dt)
 if((t.pedal>.15&&!(t.downshiftJerk>0))||!t.gear||(t.clutchEngagement??1)<.1)t.engineBrake=0
 else if(t.engineBrakeGear&&km<=gears(v)[t.engineBrakeGear-1]*1.02){
  t.gear=t.engineBrakeGear;t.shift=v?.19:.24;t.engineBrake=0
 }
}
const coupledFrac=t.clutchEngagement??1
const jerkEnv=(t.downshiftJerk||0)>0&&a>.4&&!rolling?min(1,t.downshiftJerk/.45):0
const jerkStrength=t.downshiftJerkStrength||1
const jerkBrake=jerkEnv>0?mass*9.81*(.42+.30*jerkStrength)*jerkEnv*jerkEnv:0
const downshiftBrake=((t.engineBrake||0)>0&&t.gear>0&&a>1&&!rolling?coupledFrac*mass*9.81*.24:0)+jerkBrake
if(downshiftBrake>0&&t.ignition==='running'&&!t.engineSeized){const red=v?2100:2250;const peakRpm=jerkEnv>0?red*1.08:red*.95;t.rpm+=(peakRpm-t.rpm)*(1-exp(-dt*10));t.rev=max(t.rev,jerkEnv>0?1.08:.95)}

const ebForce=rolling?0:(t.engineBrakeForce||0)
const overloadDrag=overloadDecel?mass*9.81*.16:0
const liftRollForce=!v?(t.liftRollingForce||0):0
const surfaceExtraCrr=surfProf.crr+mudDrag
const obstacleImpactCrr=(t.obstacleLoad||0)*.006
t.totalRollingResistance=mass*9.81*(.0075+surfaceExtraCrr+flatCount*.018)+liftRollForce
const obstacleDrag=a>.2?mass*9.81*obstacleImpactCrr:0
let resistance=a>.0001?mass*(9.81*(.0075+surfaceExtraCrr+flatCount*.018)+loss+(t.gear&&coupledFrac>.1?1-t.pedal:0)*min(.14,a*.08)*coupledFrac)+liftRollForce+obstacleDrag+ebForce+downshiftBrake+overloadDrag+4.25*a*a+turningDrag:turningDrag
const motionDir=old<-1e-6?-1:old>1e-6?1:dir
const gradeForce=(a>.01||effectiveDrive>0||abs(t.grade||0)>.004)?mass*9.81*(t.grade||0):0
const activeForce=dir*effectiveDrive-gradeForce
let speed
if(holdStationary)speed=0
else if(t.rolled)speed=motionDir*max(0,a-dt*9.81*.62)
else if(rolling)speed=old
else if(a>1e-6){
 const along=activeForce*motionDir-totalBrakeForce-resistance
 const nextA=a+dt*along/mass
 if(nextA>=0){
  speed=motionDir*nextA
 }else if(dir!==motionDir&&effectiveDrive>0){
  const remainDt=dt*(-nextA)/(a-nextA)
  const fwdNet=effectiveDrive-totalBrakeForce-resistance-gradeForce*dir
  speed=dir*max(0,remainDt*fwdNet/mass)
 }else{
  speed=0
 }
}else{
 // Exact Coulomb static hold vs signed drivetrain + road-grade gravity (+ forward, - rollback)
 const staticHold=totalBrakeForce+t.totalRollingResistance+turningDrag
 if(abs(activeForce)>staticHold){
  speed=sign(activeForce)*dt*(abs(activeForce)-staticHold)/mass
 }else{
  speed=0
 }
}
if(t.auto&&!t.guided&&t.demoSpeed!=null&&!t.emergencySpringBrake&&!t.rolled){
 speed=clamp(t.demoSpeed,old-3.8*dt,old+1.6*dt)
 t.gear=gearFor(v,speed*3.6)
}
let ax=(speed-old)/dt,ds=.5*(speed+old)*dt
t.wheel-=ds/t.R;t.travel=ds;t.rotation=t.yawRate*dt
t.trip+=abs(ds)
let theta=t.yaw-.5*t.rotation
const flatPull=flatBias*min(1,a/10)*.04
t.x+=cos(theta)*(drift+flatPull)*dt-sin(theta)*ds;t.z-=cos(theta)*ds+sin(theta)*(drift+flatPull)*dt;t.yaw-=t.rotation
if(abs(t.yaw)>Math.PI)t.yaw-=sign(t.yaw)*2*Math.PI
t.speed=speed;t.acc=ax;if(!speed)settleGrip(t)
// Mass-dependent static suspension compression (air pusher ride-height compensation)
updateStaticSag(t)
if(t.ride)suspend(t,dt)
else t.susp={
 frontCompression:t.staticFrontSag,
 rearCompression:t.staticRearSag,
 frontDamper:0,rearDamper:0,maxTravel:max(t.staticFrontSag,t.staticRearSag),
 raisedAxle:liftRaised
}
// Physical cargo-weight & turning-speed rollover simulation (Lateral Load Transfer Ratio)
const halfTrack=1.062
const cgEff=cg+(t.payload/24000)*.42
const outerFlat=(t.tyres||[]).some((row,i)=>{
 if(liftRaised&&i===2)return false
 const outerIdx=ay>0?0:row.length-1
 return !!row[outerIdx]?.punctured
})
const effTrack=halfTrack*(outerFlat?.88:1)
const restoring=9.81*effTrack*max(.15,cos(abs(t.roll||0)))
t.rollRisk=abs(ay)*cgEff/max(.1,restoring)
// Progressive inside-wheel unloading (1 = full load, 0 = airborne) and lift height
t.innerLoad=t.rolled?0:max(0,min(1,1-t.rollRisk))
t.innerLift=t.rolled?0.45:max(0,min(0.45,(t.rollRisk-0.85)*0.55))
if(t.rollRisk>1.05&&!rolling&&!t.run){
 t.rollTimer=(t.rollTimer||0)+dt*(1+(t.rollRisk-1.05)*1.6)
 if(t.rollTimer>.35||abs(t.roll||0)>.56){
  t.rolled=true;t.rolledSide=sign(ay)||1;t.ignition='off';t.rpm=0;t.auto=0
  if(t.ride)t.ride.auto=0
 }
}else t.rollTimer=max(0,(t.rollTimer||0)-dt*2)
// Nose down gives negative pitch. Separate chassis, cab and driver's seat responses.
const uneven=(t.ride?.activity||0)*1.2+flatCount*.08
const stallSh=t.stallShudder||0
const lugShudder=((t.lugging||0)>.2?sin((t.vibPhase||0)*.5)*t.lugging*.015:0)+(stallSh>.05?sin((t.vibPhase||0)*1.15)*stallSh*.034:0)
const stallSway=stallSh>.05?cos((t.vibPhase||0)*.82)*stallSh*.022:0
let torsionGoal=ay*.0045
if(t.ride?.w?.length>=6){
 const fW=t.ride.w,fDelta=(fW[0]?.y||0)-(fW[1]?.y||0)
 const rIdx=v?4:6,rDelta=(fW[rIdx]?.y||0)-(fW[rIdx+1]?.y||0)
 torsionGoal+=clamp((rDelta-fDelta)*.28,-.038,.038)
}
torsionGoal+=sin(t.trip*1.3)*uneven*.012
spring(t,'flex',clamp(torsionGoal,-.055,.055),7.6,.48,dt)
t.chassisTwist=t.flex
const jerkShudder=jerkEnv>0?sin((t.downshiftJerk||0)*44)*.022*jerkEnv*jerkStrength:0
const jerkKick=jerkEnv>0?-.034*jerkEnv*jerkEnv*jerkStrength:0
const axSpr=clamp(ax,-12,12)
spring(t,'pitch',clamp(axSpr*cg/(L*(v?93:74))+jerkKick*.55,-.042,.022)+(t.staticPitch||0)+lugShudder*.4+jerkShudder*.45,v?9.9:8.2,.5,dt)
const tipBoost=t.rollRisk>1.05?1+(t.rollRisk-1.05)*.8:1
spring(t,'roll',t.rolled?t.rolledSide*1.18:ay*(v?.014:.017)*tipBoost+(t.tyreRoll||0),t.rolled?3.2:7.1,t.rolled?.68:.53,dt)
spring(t,'dip',axSpr*(v?.0067:.0085)-t.pitchVel*.024+lugShudder+jerkKick+jerkShudder,v?11.7:10.1,v?.39:.33,dt)
spring(t,'heave',axSpr*(v?.0037:.0046)-t.pitchVel*.042+lugShudder*.45+jerkKick*.45+jerkShudder*.5,12.2,.39,dt)
spring(t,'sway',ay*.009+stallSway,9.2,.43,dt)
spring(t,'neck',axSpr*.009+lugShudder*.8+jerkKick*1.1+jerkShudder*.7,13.2,.42,dt)
// Continuous 6-cylinder diesel cabin vibration (alive at idle, cruise & heavy low-RPM pre-stall shudder)
if(t.ignition==='running'||t.ignition==='starting'||stallSh>.02){
 const rpmNow=max(240,t.rpm||(v?585:695))
 const firingHz=(rpmNow/60)*3 // 3 firing strokes/rev for 6-cylinder 4-stroke diesel
 t.vibPhase=((t.vibPhase||0)+dt*(stallSh>.1?38:Math.min(48,firingHz*1.4)))%(Math.PI*200)
 const vibAmp=v?.0012:.0021
 const idleBoost=clamp(1.25-rpmNow/1400,.45,1.25)
 const loadBoost=1+(t.engineLoad||0)*.45+(t.lugging||0)*.6+(t.exhaustBrake&&t.pedal<.04&&a>2?.25:0)
 const roadBoost=1+min(.8,(t.ride?.activity||0)*.6+flatCount*.12)
 const baseAmp=(t.ignition==='running'||t.ignition==='starting')?vibAmp*idleBoost*loadBoost*roadBoost:0
 const shAmp=stallSh*(v?.013:.018)
 const amp=baseAmp+shAmp
 t.vibY=sin(t.vibPhase)*amp
 t.vibR=sin(t.vibPhase*.74)*(baseAmp*.72+shAmp*1.15)
 t.vibP=sin(t.vibPhase*.52)*(baseAmp*.35+shAmp*.95)
}else if(a>.3){
 t.vibPhase=((t.vibPhase||0)+dt*a*1.8)%(Math.PI*200)
 const roadAmp=min(.003,(t.ride?.activity||0)*.002+flatCount*.0006)*min(1,a/6)
 t.vibY=sin(t.vibPhase*2.1)*roadAmp
 t.vibR=sin(t.vibPhase*1.3)*roadAmp*.6
 t.vibP=0
}else{t.vibY=0;t.vibR=0;t.vibP=0}
updateInstruments(t,dt,(a+abs(speed))/2,ax,opts)
updateFluidSimulation(t,dt)
if(!t.fuel&&t.ignition==='running')emptyTank(t)
if(!rolling&&footBrake>.01&&a>.1&&!t.record)t.record={km,dist:0,time:0,peak:0,nose:0}
if(t.record){
let r=t.record;r.time+=dt;r.dist+=abs(ds);r.peak=max(r.peak,-ax*motionDir/9.81);r.nose=max(r.nose,abs(t.pitch+t.dip)*180/Math.PI)
if(!speed){t.result=r;t.record=null;t.run=null}
else if(gas>.04&&brake<.01)t.record=null
}
}
// Distinguish ordinary gameplay resets (preserving persistent wear/fluids/damage) from clean diagnostic test resets.
export function resetVehicle(t,mode='ordinary',setup={}){
 if(mode==='diagnostic'){
  captureDiagnosticSnapshot(t)
  const preCond=t._preDiagnosticCondition
  const preRt=t._preDiagnosticRuntime
  Object.assign(t,reset(t.v,setup))
  resetBrakes(t)
  t._preDiagnosticCondition=preCond
  t._preDiagnosticRuntime=preRt
  t.diagnosticMode=true
  cleanFluidContamination(t);snapCoolantReservoir(t)
  return t
 }
 const fromDiag=!!(t._preDiagnosticCondition||t.diagnosticMode||hasDiagnosticFailure(t))
 const fromAccel=!!(t._preAccelCondition||(t.failureAccelScale||1)>1||(t.deteriorationTestScale||1)>1)
 const snap=t._preDiagnosticCondition||t._preAccelCondition||extractVehicleCondition(t)
 const wasEmpty=!fromDiag&&!fromAccel&&(t.ignition==='empty'||t.fuel<=0)
 Object.assign(t,reset(t.v,setup))
 t._preDiagnosticCondition=null
 t._preDiagnosticRuntime=null
 t.diagnosticMode=false
 t._preAccelCondition=null
 t._preAccelRuntime=null
 t.failureAccelScale=1
 t.deteriorationTestScale=1
 applyVehicleCondition(t,snap)
 clearFluidParticles(t);snapCoolantReservoir(t)
 if(t.engineSeized||isFailureActive(t,'engineBreakdown'))suppressSeizureSmoke(t)
 if(wasEmpty&&setup.refuelOnEmpty)t.fuel=Math.max(t.fuel,30)
 return t
}
export function start(t,km){
if(axleOverloaded(t))return
Object.assign(t,reset(t.v,t));resetBrakes(t);t.speed=km/3.6;t.run={lead:1};t.gear=gearFor(t.v,km);t.result=null
}
// Separating axes for oriented truck bodies in the plane.
export function overlaps(a,b){
const corners=t=>[[-1.28,-t.rear],[1.28,-t.rear],[1.28,t.L-t.rear],[-1.28,t.L-t.rear]].map(([x,z])=>[t.x+x*cos(t.yaw)+z*sin(t.yaw),t.z-x*sin(t.yaw)+z*cos(t.yaw)])
let u=corners(a),v=corners(b)
for(let angle of [a.yaw,b.yaw])for(let k of [angle,angle+Math.PI/2]){
let f=([x,z])=>x*cos(k)-z*sin(k),p=u.map(f),q=v.map(f)
if(max(...p)<min(...q)||max(...q)<min(...p))return false}
return true
}

// Cargo and the manual pneumatic lift switch are independent.
export function setLoad(t,kg){
 if(t.v||t.speed||!Number.isFinite(kg))return
 t.payload=clamp(kg,0,24000)
 t.mass=t.tareMass+t.payload
 syncLiftAxleState(t)
}
export function axleOverloaded(t){
 if(t.v||t.payload<t.liftThreshold)return false
 if(t.lift>0||(t.liftGoal===1&&!t.liftAutoRaiseBlocked))return true
 // A lowered axle with insufficient air support does not bypass overload protection.
 const zeroBar=getSpec(false).liftAirSupportZeroBar??1.5
 return (t.liftAir??8.5)<zeroBar
}
export function toggleLiftAxle(t){
 if(t.v)return
 if(t.ignition!=='running')return 'Start the engine first'
 const wantsRaise=!t.liftGoal||!!t.liftAutoRaiseBlocked
 if(wantsRaise){
  if(t.speed)return 'Stop before lifting the axle'
  const spec=getSpec(false)
  const air=t.liftAir??spec.liftAirMaxBar
  if(air<spec.liftAirMinRaiseBar||t.liftDropActive){
   return 'Insufficient suspension air pressure to lift axle'
  }
  t.liftRequested=1;t.liftGoal=1;t.liftAutoRaiseBlocked=false
  recordLiftAxleCycle(t)
 }else{
  t.liftRequested=0;t.liftGoal=0;t.liftAutoRaiseBlocked=false
  recordLiftAxleCycle(t)
 }
}
export function advanceLiftAxle(t,dt){
 if(t.v){syncLiftAxleState(t);return}
 const spec=getSpec(false)
 // Dedicated suspension reservoir leakage (active while stationary, driving, reversing, or engine off)
 const liftLeakSev=getFailureSeverity(t,'liftAxleAirLeak')
 if(liftLeakSev>0&&dt>0){
  const leakRate=(spec.liftAirLeakMaxBarPerSec??.45)*liftLeakSev
  t.liftAir=max(0,(t.liftAir??spec.liftAirMaxBar)-leakRate*dt)
 }
 // Compressor recharges dedicated suspension tank only when engine is running
 if(t.ignition==='running'&&dt>0){
  t.liftAir=min(spec.liftAirMaxBar,t.liftAir+dt*(.105+.08*(t.rev||0)))
 }
 // Hysteresis prevents rapid oscillation around holding-pressure thresholds
 if(t.liftAir<spec.liftAirHoldDropBar)t.liftDropActive=true
 else if(t.liftAir>=spec.liftAirHoldRecoverBar)t.liftDropActive=false
 const holdMargin=clamp(t.liftAir/max(.1,spec.liftAirHoldDropBar),0,1)
 const passiveRate=(spec.liftPassiveDescentRate??.49)*(.35+.65*(1-holdMargin))
 if(t.lift>0&&t.liftDropActive){
  // Insufficient holding pressure: axle descends smoothly under its own weight (works even at 0 bar & engine off)
  t.liftPassiveLowering=true
  t.liftAutoRaiseBlocked=true
  t.lift=max(0,t.lift-passiveRate*dt)
  if(t.lift===0){
   t.liftPassiveLowering=false
   t.liftGoal=0
  }
 }else if(t.lift>0&&t.liftGoal===0){
  if(t.ignition==='running'&&t.liftAir>=spec.liftAirSupportZeroBar){
   t.liftPassiveLowering=false
   const old=t.lift,step=max(1.35*min(1,t.liftAir/5),passiveRate)*dt
   t.lift=max(0,old-step)
   t.liftAir=max(0,t.liftAir-abs(t.lift-old)*1.15)
  }else{
   // Depressurised actuator or engine off still allows passive gravity lowering (no zero-pressure deadlock)
   t.liftPassiveLowering=true
   t.lift=max(0,t.lift-passiveRate*dt)
   if(t.lift===0)t.liftPassiveLowering=false
  }
 }else if(t.lift<1&&t.liftGoal===1&&!t.liftDropActive&&!t.liftAutoRaiseBlocked&&t.ignition==='running'){
  t.liftPassiveLowering=false
  const old=t.lift,step=1.35*dt*min(1,t.liftAir/5)
  t.lift=min(1,old+step)
  t.liftAir=max(0,t.liftAir-abs(t.lift-old)*.48)
 }else{
  t.liftPassiveLowering=false
 }
 syncLiftAxleState(t)
}

// Ackermann wheel pointing and wheel-specific rolling distances.
export function wheelPose(t,w,dtArg){
const rack=tan(t.angle)/t.wheelbase
const isDriven=w.i>=(t.v?2:3)
const along=(t.diffLock&&isDriven)?1:1-w.s*1.062*rack
const across=w.i<2?(t.rear-w.z)*rack:0
w.heading=-atan(across/along)
const dt=dtArg>0?dtArg:(t._lastDt>0?t._lastDt:1/120)
// Eicher lift axle: airborne brush-spin vs smooth contact spin-up on touchdown
if(!t.v&&w.i===2){
 const rw=t.ride?.w?.[2*w.i+(w.s>0?1:0)]
 if((t.lift||0)>.02){
  const turn=rw?.brushTurn||0
  w.angVel=rw?.brushSpeed||0
  w.grounded=false
  w.phase=((w.phase||0)-turn)%(2*Math.PI)
  return
 }
 const stepRad=t.travel*Math.hypot(along,across)/t.R
 const roadOmega=stepRad/dt
 const sideContact=w.s<0?(t.liftContactL!==false):(t.liftContactR!==false)
 if(w.grounded===undefined){
  w.grounded=sideContact
  w.angVel=sideContact?roadOmega:0
  w.phase=((w.phase||0)-w.angVel*dt)%(2*Math.PI)
  return
 }
 if(sideContact){
  const spinRate=12+18*(t.liftSupportFrac??1)
  const prev=w.angVel||0
  w.angVel=prev+(roadOmega-prev)*(1-exp(-spinRate*dt))
  if(abs(w.angVel)<.01&&abs(roadOmega)<.01)w.angVel=0
 }else{
  w.angVel=(w.angVel||0)*exp(-1.5*dt)
  if(abs(w.angVel)<.01)w.angVel=0
 }
 w.grounded=sideContact
 w.phase=((w.phase||0)-w.angVel*dt)%(2*Math.PI)
 return
}
w.phase=((w.phase||0)-t.travel*Math.hypot(along,across)/t.R)%(2*Math.PI)
}
