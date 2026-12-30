// Verify the Bardhaman 4-Lane Cable-Stayed ROB section, garage merge, 7 interchange roads, and articulated rigs.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {T} from './dist/parts.js'
import {mode,choose,spawn,ignite,demoExit,before,move,city,lane} from './dist/drive.js'
import {model,advance,toggleLiftAxle,setLoad,EICHER_COCKPIT_DZ} from './dist/physics.js'
import {shiftGear,neutralGear,gears} from './dist/drivetrain.js'
import {exitPose,exitLength,onApron,linkHeight,localToWorld} from './dist/garage.js'
import {locate,pathAt,total,CYCLE,ROAD_BY_ID,sampleRoadHeight} from './dist/course.js'
import {updateMud,isOnOffroadDirt} from './dist/tracks.js'
import {fleet} from './dist/fleet.js'
const ctx={fillStyle:'',strokeStyle:'',font:'',textAlign:'',textBaseline:'',fillRect(){},strokeRect(){},fillText(){},clearRect(){},createImageData:(w,h)=>({data:new Uint8ClampedArray(4*w*h)}),putImageData(){}}
const nodes={},node=id=>nodes[id]??={id,hidden:false,disabled:false,value:'garage',textContent:'',title:'',dataset:{},style:{},classList:{toggle(){},add(){},remove(){}},setAttribute(k,v){this[k]=v},append(){}}
globalThis.document={createElement:()=>({dataset:{},getContext:()=>ctx}),getElementById:node,body:node('body')}
globalThis.performance={now:()=>0}
const scene=new T.Scene()
choose('town',scene,true)
city.animate(0,exitPose(0))
scene.updateMatrixWorld(true)
let tris=0
scene.traverse(o=>{
 if(!o.isMesh)return
 const g=o.geometry
 assert(g.attributes.position.count>0)
 assert(g.attributes.position.array.every(Number.isFinite))
 assert(o.matrixWorld.elements.every(Number.isFinite))
 tris+=(g.index?g.index.count:g.attributes.position.count)/3
})
console.log('triangles',Math.round(tris))

let minH=Infinity,maxH=-Infinity
for(let d=36;d<160;d+=2){
 const p=exitPose(d),c=Math.cos(p.yaw),s=Math.sin(p.yaw)
 for(let u=-3.2;u<=3.2;u+=.4){
  const h=linkHeight(p.x+u*c,p.z-u*s)
  if(h<minH)minH=h;if(h>maxH)maxH=h
 }
}
assert(minH<-.07&&maxH>.12,'Rough link road missing potholes/boulders: '+[minH,maxH])
assert(exitLength>185&&exitLength<205,'Garage exitLength must stay ~195 m (got '+exitLength.toFixed(1)+')')
console.log('Rough link road terrain ok',minH.toFixed(3),maxH.toFixed(3))

const idle={gas:0,brake:0,steer:0},dt=1/120
node('destination').value='garage'
for(const v of [false,true])for(const auto of [true,false]){
 const t=model(v);spawn(t)
 assert(t.ignition==='off'&&t.handbrake===true,'Garage spawn must start parked with handbrake engaged')
 assert(ignite(t),'Engine must be startable while handbrake is engaged');assert(!ignite(t))
 for(let i=0;i<140;i++)advance(t,{gas:0,brake:0,steer:0},1/120)
 assert(t.ignition==='running'&&t.handbrake===true)
 if(auto)assert(demoExit(t))
 else t.handbrake=false
 const step=(inp)=>{
  const old={x:t.x,z:t.z,yaw:t.yaw}
  advance(t,before(t,inp),1/120)
  const bump=move(t,old,1/120)
  assert(!bump,bump+' at '+[t.x,t.z])
 }
 if(auto){
  for(let i=0;i<120*34&&t.guided;i++)step({gas:0,brake:0,steer:0})
  assert(!t.guided,'Auto demo exit must merge cleanly onto NH 116A bridge approach')
  assert(t.ride&&t.ride.link&&t.ride.travel>.04,'Expected rough-road suspension motion')
 }
 console.log(v?'Volvo':'Eicher',auto?'auto':'manual','garage merge ok')
}

{
 const t=model(false)
 const pDirt=exitPose(95),pRoad=pathAt(50,-2.38),pBay=exitPose(0)
 assert.equal(isOnOffroadDirt(pDirt.x,pDirt.z),true)
 assert.equal(isOnOffroadDirt(pRoad.x,pRoad.z),false)
 assert.equal(isOnOffroadDirt(pBay.x,pBay.z),false)
 updateMud(t,6,true,false);assert(t.mud>.35)
 updateMud(t,5,true,true);assert.equal(t.mud,1)
 updateMud(t,20,false,false);assert(t.mud>.4&&t.mud<.7)
 updateMud(t,40,false,false);assert.equal(t.mud,0)
 console.log('Offroad mud pickup and track fade passed')
}

{
 assert.equal(city.cars.length,0,'Bridge-only section starts with 0 AI traffic vehicles')
 assert.equal(city.signals.length,0,'Bridge-only section starts with 0 traffic signals')
 const brP=ROAD_BY_ID.nh116a_bridge.sample(550,0)
 const klP=ROAD_BY_ID.kalna_outer.sample(220,0)
 assert.ok(sampleRoadHeight(brP.x,brP.z,7.5)>=7.4,'Cable-stayed bridge deck must sit at y = 7.50 m')
 assert.ok(sampleRoadHeight(klP.x,klP.z,0)<.1,'Kalna Inner underpass must sit at ground level (y = 0)')
 console.log('Bridge-only section empty traffic/signals & two-level separation passed')
}

choose('lane',scene,false)
const m=model(false)
node('pace').value=20
spawn(m,true)
lane.update(m)
assert(!city.root.visible&&lane.root.visible&&m.ride.auto===20)
choose('flat',scene,false)
assert(!city.root.visible&&!lane.root.visible&&mode==='flat')
console.log('Surface switches passed')

// Verify the articulated truck rigs with the same component constructors.
for(let op of ['beginPath','arc','moveTo','closePath','ellipse','lineTo','stroke','fill','rotate','save','restore','translate','scale'])ctx[op]=()=>{}
ctx.measureText=()=>({width:140})
ctx.createRadialGradient=ctx.createLinearGradient=()=>({addColorStop(){}})
globalThis.Path2D=class{}
const {chassis,cargo}=await import('./dist/chassis.js')
const {advanceTipper,resetTipper,gateRake,maxTip}=await import('./dist/tipper.js')
const {exterior,bumper}=await import('./dist/cab.js')
const {interior}=await import('./dist/interior.js')
const {mat,group,bake}=await import('./dist/parts.js')
const {lamps,syncLights}=await import('./dist/lights.js')
const {place}=await import('./dist/drive.js')
const {ride}=await import('./dist/course.js')
const {decodeFMX,attachFMX,unpackFMX}=await import('./dist/fmx.js')
const data=readFileSync(new URL('./dist/fmx-full.glb.gz',import.meta.url))
const fmx=await unpackFMX(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength))
assert.throws(()=>decodeFMX(new ArrayBuffer(24)))
assert.equal(Object.values(fmx).reduce((n,g)=>n+g.index.count/3,0),555856,'Preserve every source face')
assert(fmx.paint.getAttribute('position').array instanceof Float32Array)
assert(fmx.paint.getAttribute('normal').array instanceof Float32Array)
for(const [name,g] of Object.entries(fmx)){
 const pos=g.getAttribute('position')
 assert(pos.count>0&&pos.array.every(Number.isFinite))
 assert(g.getAttribute('normal').count===pos.count)
 assert(g.index.count%3===0&&g.index.array.every(k=>k<pos.count))
 if(name.startsWith('guard')){
  for(let i=0;i<pos.count;i++)
   assert(Math.hypot(pos.getY(i)-.553,pos.getZ(i))>.585,'Insufficient FMX tyre clearance')
 }
}
const {navigatorMap,cockpitFrame}=await import('./dist/minimap.js')
const atlas={width:400,height:400,getContext:()=>({...ctx,strokeText(){},setTransform(){}})}
const mini={classList:{toggle(){}},setAttribute(k,v){this[k]=v}}
const nav=navigatorMap(mini,atlas)
let previousNav
for(const [v,parts] of [[false,null],[true,null],[true,fmx]]){
 let t=model(v)
 t.fmx=parts
 lamps(t);syncLights(t,0)
 t.paint=mat(0xede423);t.light=mat(0xff0000)
 t.root=group();t.origin=group(t.root,0,0,-t.rear)
 t.frame=group(t.origin,0,1.1,t.L*.512)
 let body=group(t.frame,0,-1.1,-t.L*.512),base=group(body)
 chassis(t,base);cargo(t,base,body);if(!parts)bumper(t,base)
 if(!v){
  base.updateWorldMatrix(true,true)
  const cases=[]
  base.traverse(o=>{if(o.name==='Exide case')cases.push(new T.Box3().setFromObject(o))})
  assert.equal(cases.length,2)
  assert(!cases[0].intersectsBox(cases[1]))
  for(const b of cases){
   assert(b.max.x<0&&b.min.z>t.axes[0]-t.rear+t.R&&b.max.z<t.axes[1]-t.rear-t.R)
  }
  const bottle=new T.Box3().setFromObject(base.getObjectByName('Coolant reservoir'))
  assert(bottle.min.y>1.4&&bottle.max.x<0&&bottle.min.z+t.rear>2.49&&bottle.max.z+t.rear<2.662)
 }
 bake(base)
 if(v){
  assert(t.tipPivot&&t.gatePivot&&t.hoist&&t.updateTipper,'Volvo should have hydraulic tipper rig')
  const h0=t.hoist.children.reduce((m,c)=>Math.max(m,c.position.y+c.scale.y*.5),0)
  function lift(goal,ticks){
   t.tipGoal=goal
   for(let i=0;i<ticks;i++){
    const before=t.gateOpen
    advanceTipper(t,1/120)
    assert(t.gateOpen>=0&&t.gateOpen<=1.62)
    assert(Math.abs(t.gateOpen-before)<.013,'Tailgate snapped on reversal')
   }
   t.updateTipper()
  }
  lift(maxTip,60)
  const early=t.gateOpen
  lift(t.tip,30)
  assert(t.gateOpen>early+.05,'The door must swing while the ram is stationary')
  lift(0,24)
  lift(maxTip,790)
  assert(!t.gateMoving)
  assert(Math.abs(t.tipPivot.rotation.x+t.gatePivot.rotation.x+gateRake)<.001,
   'Fully raised tailgate must hang vertically')
  t.gatePivot.updateWorldMatrix(true,true)
  const bounds=new T.Box3().setFromObject(t.gatePivot,true)
  assert(bounds.min.y>.025,'Gate should clear the ground at full lift')
  assert(bounds.min.z+t.rear>t.L,'Gate should clear the rear chassis')
  // Applying thrust and releasing it should displace and then settle the door.
  t.acc=1.5;lift(maxTip,65)
  assert(t.gateOpen>maxTip+gateRake+.04)
  t.acc=0;lift(maxTip,750)
  assert(!t.gateMoving&&Math.abs(t.gateAngle)<.001)
  const h1=t.hoist.children.reduce((m,c)=>Math.max(m,c.position.y+c.scale.y*.5),0)
  assert(t.tipPivot.rotation.x>.8,'Tipper bed should tilt upward')
  assert(t.gatePivot.rotation.x<-.5,'Rear tailgate should swing open under gravity')
  assert(h1>h0+2,'Telescopic hydraulic cylinder should extend significantly')
  lift(0,430)
  assert.equal(t.gateOpen,0)
  assert.equal(t.gateSpeed,0)
  lift(maxTip,140)
  resetTipper(t);t.updateTipper()
  t.pitchVel=0
  console.log('Tipper travel, free swing, acceleration, reversal, relatch and reset passed')
  assert.equal(t.tipPivot.rotation.x,0)
  assert.equal(t.gatePivot.rotation.x,0)
 }
 t.cab=group(body,0,1.38,1.24)
 let cab=group(t.cab,0,-1.38,-1.24),skin=group(cab)
 if(parts){
  attachFMX(t,base,skin)
  assert.equal(base.getObjectByName('FMX frame').geometry,fmx.frame)
  assert.equal(skin.getObjectByName('FMX paint').geometry,fmx.paint)
  assert.equal(skin.getObjectByName('FMX glass').material,t.glass)
  assert.equal(skin.getObjectByName('FMX head').material,t.headGlass)
  assert(t.headGlass.transparent&&!t.headGlass.depthWrite&&t.headGlass.opacity<.5)
  assert.equal(skin.getObjectByName('FMX reflector').material,t.headReflector)
  t.headlights=true;syncLights(t,0)
  assert(t.headReflector.emissiveIntensity>1&&!t.flash[1].emissiveIntensity)
  t.headlights=false;syncLights(t,0)
  assert.equal(t.headReflector.emissiveIntensity,0)
  assert.equal(skin.getObjectByName('FMX turnL').material,t.flash[-1])
  assert.equal(skin.getObjectByName('FMX turnR').material,t.flash[1])
  assert.equal(skin.getObjectByName('FMX inserts').visible,false,'Keep the duplicate LHD wheel out of the active cockpit')
  assert.equal(fmx.frontMirror.index.count/3,1172)
  assert.deepEqual(t.axes,[1.48,3.49,6.04,7.48])
  assert.equal(t.wheels.length,8)
  for(const w of t.wheels){
   assert.equal(w.pivot.position.z,t.axes[w.i])
   assert.equal(w.spin.parent,w.pivot)
   if(w.i)assert(w.guard.children.some(o=>o.geometry===fmx['guard'+w.i+(w.s<0?'L':'R')]))
  }
 }else {exterior(t,skin);bake(skin)}
 if(!v){
  assert(t.headGlass.transparent&&!t.headGlass.depthWrite&&t.headGlass.opacity>0&&t.headGlass.opacity<.5)
  assert(skin.children.some(o=>o.material===t.glass))
  assert(!skin.children.some(o=>o.material===t.headGlass))
  for(const obj of [...base.children,...skin.children]){
   for(const key of ['position','normal'])assert(obj.geometry.attributes[key].array.every(Number.isFinite))
  }
  // Trace the high and low beams on both sides. A paint layer or grille
  // crossing the aperture must fail even when the lens is transparent.
  base.updateWorldMatrix(true,true)
  for(const s of [-1,1])for(const [x,y] of [[.89,.721],[1.035,.855]]){
   const start=base.localToWorld(new T.Vector3(s*x,y,-.35))
   const ray=new T.Raycaster(start,new T.Vector3(0,0,1),0,.45)
   const hits=ray.intersectObject(base).filter(h=>!h.object.material.isMeshBasicMaterial)
   assert.equal(hits[0]?.object.material===t.headGlass,true,'Missing Eicher lens')
   assert.equal(hits[1]?.object.material===t.headReflector,true,'Eicher reflector obscured')
  }
  t.headlights=true;syncLights(t,0)
  assert(t.headEmitter.emissiveIntensity>t.headReflector.emissiveIntensity&&t.headReflector.emissiveIntensity>1)
  assert(t.headGlass.emissiveIntensity<.1&&!t.flash[1].emissiveIntensity)
  t.headlights=false;t.signal=-1;syncLights(t,0)
  assert(!t.headEmitter.emissiveIntensity&&!t.headReflector.emissiveIntensity)
  assert(t.flash[-1].emissiveIntensity&&!t.flash[1].emissiveIntensity)
  t.signal=0;syncLights(t,0)
  console.log('Eicher high and low beam apertures, clear lenses and independent indicators passed')
 }
 interior(t,cab)
 assert.equal(!!t.tyreScreen,v)
 assert.equal(t.pressureMap.image.width,960)
 assert.equal(t.mirrors.length,7)
 assert(v?t.mirrors.find(m=>m.kind==='front').center.x>.6:t.mirrors.find(m=>m.kind==='front').center.x<-.5,v?'Volvo front mirror belongs on driver’s right':'Eicher front proximity mirror belongs on left A-pillar bar')
 assert.equal(new Set(t.mirrors.map(m=>m.tex.map)).size,t.mirrors.length)
 for(const s of [-1,1]){
  const pick=kind=>t.mirrors.find(m=>m.s===s&&m.kind===kind)
  const upper=pick('rear'),lower=pick('wide')
  assert(upper.center.y>lower.center.y&&upper.fov<lower.fov)
  assert(upper.target.z>lower.target.z&&lower.target.y<upper.target.y)
  const kerb=pick('kerb')
  assert(kerb.target.y===0&&kerb.target.x*s>1.3&&kerb.target.z<2)
 }
 if(!v||parts){
  t.glass.visible=false
  cab.updateWorldMatrix(true,true)
  const dz=v?0:EICHER_COCKPIT_DZ
  const eye=cab.localToWorld(new T.Vector3(.598,2.704,1.809+dz))
  for(const screen of [t.tyreScreen,t.cluster].filter(Boolean)){
   for(const x of [-.44,.44])for(const y of [-.42,.42]){
    const target=screen.localToWorld(new T.Vector3(x,y,0))
    const hits=new T.Raycaster(eye,target.sub(eye).normalize()).intersectObject(cab)
    assert.equal(hits.find(h=>h.object.material!==t.glass)?.object===screen,true,'Dashboard corner obscured')
   }
  }
  for(const m of t.mirrors){
   const targets=[cab.localToWorld(m.center.clone())]
   if(!v){
    // The Eicher's quarter-window divider can mask a mirror edge even
    // when its centre is visible. Sample inside the rounded glass corners.
    const face=cab.getObjectByProperty('material',m.tex)
    const vertices=face.geometry.attributes.position
    for(let i=0;i<vertices.count;i+=6){
     const edge=face.localToWorld(new T.Vector3().fromBufferAttribute(vertices,i))
     targets.push(edge.lerp(targets[0],.12))
    }
   }
   for(const target of targets){
    const hits=new T.Raycaster(eye,target.sub(eye).normalize()).intersectObject(cab)
    assert.equal(hits.find(h=>h.object.material!==t.glass)?.object.material===m.tex,true,
     'Blocked driver sightline to '+m.s+' '+m.kind)
   }
  }
  t.glass.visible=true
 }
 if(!v||parts){
  const {createMirrorRenderer}=await import('./dist/mirrors.js')
  const front=t.mirrors.find(m=>m.kind==='front')
  assert(front.target.z<0&&front.target.y===0)
  t.inside=cab
  const dz=v?0:EICHER_COCKPIT_DZ
  const eye=cab.localToWorld(new T.Vector3(.598,2.704,1.809+dz))
  const driver=new T.PerspectiveCamera(79,1.85,.025,500)
  driver.position.copy(eye);driver.rotateX(-.358);driver.updateMatrixWorld()
  const views=[],output={width:900,height:460}
  let viewport
  ctx.drawImage=ctx.setTransform=()=>{}
  const renderer={gpu:true,viewport(w,h){viewport=[w,h]},draw(scene,cam){
   assert(!cab.visible,'Mirror should never capture the cab or its own texture')
   views.push(cam.getWorldDirection(new T.Vector3()).toArray().join(','))
  }}
  const render=createMirrorRenderer(renderer,scene,output)
  render(t,driver,eye,'town',0)
  const first=views.length
  assert(first>=3&&first<7&&new Set(views).size===first&&front.tex.visible)
  assert(cab.visible);assert.deepEqual(viewport,[900,460])
  render(t,driver,eye,'town',20)
  assert.equal(views.length,first)
  render(t,driver,eye,'town',100)
  assert.equal(views.length,first+2,'Stagger visible mirror refreshes even when stationary')
  driver.rotation.set(0,1.12,0);driver.updateMatrixWorld()
  render(t,driver,eye,'town',110)
  assert(t.mirrors.find(m=>m.kind==='kerb'&&m.s===-1).tex.visible)
  assert(t.mirrors.every(m=>m.s!==1||!m.tex.visible))
  console.log('Cab sightlines, individual mirror cameras and refresh scheduling passed')
 }
 // A live tablet shares the HUD canvas and follows the active cab only.
 nav.mount(t,cab)
 const {screen,unit}=t.navigation
 const route={s:38,stage:'pickup'}
 nav.update(t,'town',city,route,true,0)
 assert(unit.visible&&screen.visible&&screen.material.map.image===atlas)
 if(previousNav){
  assert(!previousNav.unit.visible&&!previousNav.screen.visible)
  assert.equal(previousNav.screen.material.map,screen.material.map)
 }
 cab.updateWorldMatrix(true,true)
 const dz=v?0:EICHER_COCKPIT_DZ
 const eye=cab.localToWorld(new T.Vector3(.598,2.704,1.809+dz))
 const centre=screen.getWorldPosition(new T.Vector3())
 const hit=new T.Raycaster(eye,centre.clone().sub(eye).normalize()).intersectObject(cab)
 assert.equal(hit.find(h=>h.object.material!==t.glass)?.object===screen,true,'Navigation screen is obscured')
 for(const aspect of [.45,.56,.75,1,1.78,2.2]){
  const {yaw,fov}=cockpitFrame(aspect,true)
  const cam=new T.PerspectiveCamera(fov,aspect,.025,500)
  cam.position.copy(eye);cam.rotateY(yaw);cam.rotateX(-.358);cam.updateMatrixWorld()
  for(const x of [-.5,.5])for(const y of [-.5,.5]){
   const pt=screen.localToWorld(new T.Vector3(x,y,0)).project(cam)
   assert(Math.abs(pt.x)<1&&Math.abs(pt.y)<1,'Clipped tablet at aspect '+aspect)
  }
  assert(!nav.tap(t,cam,new T.Vector2(.9,.9)))
  assert(nav.tap(t,cam,centre.clone().project(cam)))
  assert.equal(mini['aria-pressed'],true)
  nav.update(t,'town',city,route,false,1)
  assert(!screen.visible&&mini['aria-pressed'],'Overview should return to the HUD')
  assert(!nav.tap(t,cam,centre.clone().project(cam)))
  mini.onclick()
  nav.update(t,'town',city,route,true,2)
  assert(screen.visible&&!mini['aria-pressed'])
 }
 const rev=screen.material.map.version
 nav.update(t,'town',city,route,true,30)
 assert.equal(screen.material.map.version,rev)
 nav.update(t,'town',city,route,true,90)
 assert.equal(screen.material.map.version,rev+1)
 nav.update(t,'lane',null,null,true,81)
 assert(!unit.visible)
 nav.update(t,'town',city,route,true,82)
 previousNav=t.navigation
 console.log('Dashboard map, framing, touch overview and camera transfer passed')
 // In cab coordinates the seat starts at z=1.451. Check the entire
 // steering assembly, including rotating spokes, against its front edge.
 const wheel=t.steering
 // Project the upper rim from the resting eye onto the dashboard plane.
 const rim=cab.worldToLocal(wheel.localToWorld(new T.Vector3(0,.237,0)))
 const eyeZ=1.809+dz,faceZ=.906+dz
 const height=2.704+(rim.y-2.704)*(eyeZ-faceZ)/(eyeZ-rim.z)
 assert(Math.abs(height-2.32)<.012,'Upper rim should cross mid-height of the cluster')
 for(let i=0;i<16;i++){
  wheel.rotation.z=i*Math.PI/8
  wheel.updateWorldMatrix(true,true)
  const local=cab.matrixWorld.clone().invert(),vertex=new T.Vector3()
  wheel.traverse(o=>{
   if(!o.isMesh)return
   const pos=o.geometry.attributes.position,transform=local.clone().multiply(o.matrixWorld)
   for(let j=0;j<pos.count;j++){
    vertex.fromBufferAttribute(pos,j).applyMatrix4(transform)
    assert(vertex.z<1.44+dz,'Steering wheel intrudes into seat')
   }
  })
 }
 wheel.rotation.z=0
 const lever=t.lever,knob=lever.handle.position,slots=new Set()
 function finish(){
  for(let i=0;i<40;i++)lever.update(dt)
  assert(!lever.moving)
  assert(Number.isFinite(knob.y))
  assert(Math.abs(knob.length()-(v?.216:.246))<1e-6)
  slots.add([knob.x,knob.z].join(','))
 }
 finish()
 assert(knob.z<0)
 for(let n=2;n<=gears(v).length;n++){
  const prev=knob.clone()
  assert.equal(shiftGear(t,1),'')
  lever.update(dt)
  assert(knob.distanceTo(prev)>0&&knob.distanceTo(prev)<.01,'Shift should start smoothly')
  for(let i=0;i<30;i++){
   const last=knob.clone()
   lever.update(dt)
   if(Math.abs(knob.x-last.x)>1e-6)assert(Math.abs(last.z)+Math.abs(knob.z)<1e-6,'Crossed a gate outside neutral')
  }
  finish()
  assert(n%2?knob.z<0:knob.z>0)
 }
 const high=knob.clone()
 assert.equal(shiftGear(t,1),'Top gear');finish();assert(knob.equals(high))
 assert.equal(neutralGear(t),'');finish();assert(knob.x===0&&knob.z===0)
 Object.assign(t,{dir:-1,gear:1,shift:0});finish()
 assert(knob.x<-.1&&knob.z<0)
 assert.equal(slots.size,gears(v).length+2)
 assert.equal(neutralGear(t),'');finish();assert(knob.x===0&&knob.z===0)
 Object.assign(t,{dir:1,gear:1,shift:0})
 lever.reset()
 console.log('Steering clearance and',slots.size,'lever positions passed')
 function checkSpringMounts(){
  for(const [i,bag] of bags.entries()){
   const s=i===0?-1:1
   const lower=bag.localToWorld(new T.Vector3(0,-1,0))
   const seat=t.wheels[4].beam.localToWorld(new T.Vector3(s*.31,.115,0))
   assert(lower.distanceTo(seat)<1e-6,'Air spring detached from axle saddle')
   assert(bag.scale.y>.015&&bag.scale.y<.43,'Invalid air spring length')
   assert(Math.abs(bag.parent.position.x)<.425&&bag.parent.position.z===t.axes[2])
  }
 }
 const bags=v?[]:['left','right'].map(side=>body.getObjectByName('Pusher bellows '+side))
 if(!v){
  setLoad(t,8000);advance(t,idle,dt);place(t)
  const extended=bags[0].scale.y
  toggleLiftAxle(t)
  const raised=ride(t,30)
  let peak=0,brush=0
  for(let i=0;i<1800;i++){
   advance(t,idle,dt)
   t.frame.rotation.set(0,0,0);t.cab.rotation.set(0,0,0);t.cab.position.y=1.38
   place(t)
   checkSpringMounts()
   if(t.lift!==1)continue
   for(const j of [4,5]){
    const w=t.wheels[j]
    assert.equal(w.pivot.parent.parent,body)
    assert.equal(w.pivot.position.y,t.R+t.liftMax)
    assert.equal(w.pivot.rotation.z,0)
    assert.equal(raised.w[j].support,0)
    assert(bags[j-4].scale.y<extended*.55)
    if(raised.progress-t.axes[2]<27)assert.equal(raised.w[j].brushTurn,0)
    else brush+=Math.abs(raised.w[j].brushTurn)
   }
   peak=Math.max(peak,Math.abs(raised.w[6].y))
  }
  assert(peak>.04&&brush>0)
  toggleLiftAxle(t)
  for(let i=0;i<120;i++)advance(t,idle,dt)
  place(t)
  assert(bags.every(b=>Math.abs(b.scale.y-extended)<.001))
  assert.equal(t.wheels[4].pivot.parent.parent,t.origin)
  assert.equal(t.wheels[4].pivot.position.y,t.R+raised.w[4].y)
  t.speed=0;setLoad(t,16000)
  console.log('Raised Eicher wheel rig stayed fixed to the frame over the rough road')
 }
 let q=ride(t,30)
 for(let i=0;i<1800;i++){
  advance(t,idle,dt)
  t.frame.rotation.set(0,0,0);t.cab.rotation.set(0,0,0);t.cab.position.y=1.38
  place(t)
  checkSpringMounts()
  assert(t.wheels.length===q.w.length)
  if(i%60===0){
   t.root.updateMatrixWorld(true)
   t.root.traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite)))
  }
 }
 assert(q.done)
 console.log('Rig passed for',parts?'Volvo FMX GLB':v?'Volvo fallback':'Eicher')
}

// A rolling straight truck leaves no rubber. High slip and heavy braking
// leave separate tyre paths, even on the elevated roadway.
{
 const {createSkids,skidStrength}=await import('./dist/skid.js')
 const group=new T.Group(),skids=createSkids(group,160)
 for(const v of [false,true]){
  skids.clear()
  const t=model(v)
  const bp=ROAD_BY_ID.nh116a_bridge.sample(520,-5.0)
  Object.assign(t,{speed:22,x:bp.x,z:bp.z,yaw:bp.yaw,roadY:bp.y,gear:8})
  for(let i=0;i<60;i++){advance(t,idle,dt);skids.update(t,'town')}
  assert.equal(skids.count,0)
  for(let i=0;i<125;i++){advance(t,{...idle,steer:1},dt);skids.update(t,'town')}
  assert(skids.count>10)
  const mesh=group.children[0]
  assert(mesh.geometry.attributes.position.getY(0)>7)
  skids.clear()
  assert(!mesh.visible)
  const u=model(v)
  Object.assign(u,{speed:22,gear:8})
  for(let i=0;i<290;i++){advance(u,{...idle,brake:1},dt);skids.update(u,'flat')}
  assert(skids.count>0&&skids.count<=160)
  const count=skids.count
  u.speed=0;u.travel=0
  assert.equal(skidStrength(u,false),0)
  skids.update(u,'flat');assert.equal(skids.count,count)
 }
 console.log('Front slip, rear brake scrub, bridge elevation and skid buffer passed')
}
