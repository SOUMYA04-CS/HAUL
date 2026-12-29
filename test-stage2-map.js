import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const ctx={
 fillStyle:'',strokeStyle:'',lineWidth:1,lineJoin:'',lineCap:'',font:'',textAlign:'',textBaseline:'',
 fillRect(){},strokeRect(){},clearRect(){},save(){},restore(){},translate(){},scale(){},rotate(){},
 beginPath(){},arc(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},rect(){},clip(){},ellipse(){},
 setLineDash(){},createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),
 fillText(){},strokeText(){},measureText:()=>({width:80}),drawImage(){},putImageData(){},setTransform(){},
 createImageData:(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
}
const nodes={},node=id=>nodes[id]??={id,hidden:false,disabled:false,value:'garage',textContent:'',title:'',dataset:{},style:{},classList:{toggle(){},add(){},remove(){}},setAttribute(k,v){this[k]=v},append(){}}
globalThis.document={createElement:()=>({width:256,height:256,dataset:{},getContext:()=>ctx}),getElementById:node,body:node('body')}
globalThis.performance={now:()=>1000}
globalThis.Path2D=class{}

const {T}=await import('./dist/parts.js')
const {
 WORLD_BOUNDS,BRIDGE_SPEC,JUNCTION6_DECK,isOnJunction6Deck,CARGO_PAD,isOnCargoPad,BRIDGE_PONDS,STATION_SPEC,stPt,isOnStationForecourt,ROADS,ROAD_BY_ID,RAIL_LINE,DVC_CANAL,
 LANDMARKS,DESTINATIONS,MAP_SIGNALS,sampleRoadHeight,describeLocation
}=await import('./dist/worldMap.js')
const {createPerfMonitor}=await import('./dist/graphics.js')
const {cityWorld}=await import('./dist/city.js')

assert.ok(WORLD_BOUNDS.width>=4500&&WORLD_BOUNDS.width<=5500,`Longest dimension must be 4.5-5.5 km (got ${WORLD_BOUNDS.width} m)`)
assert.ok(WORLD_BOUNDS.height>=3500&&WORLD_BOUNDS.height<=4000,`Secondary dimension must be ~3.5-4.0 km (got ${WORLD_BOUNDS.height} m)`)
console.log(`1. Map footprint verified: ${WORLD_BOUNDS.width} m x ${WORLD_BOUNDS.height} m (${WORLD_BOUNDS.longestKm} km)`)

assert.equal(ROADS.length,16,'Complete Burdwan road network must register 16 verified roads')
for(const id of ['nh116a_bridge','gt_road_nw','badshahi_underpass','badshahi_east','nh116a_teardrop','nh116a_upper_loop','kalna_outer','kalna_cargo','kalna_link','station_road','gt_road_south','bb_ghosh_road','gt_road_nw_ext','nh19_bypass','nh116a_north_ext','kalna_road_south']){
 assert.ok(ROAD_BY_ID[id]&&ROAD_BY_ID[id].length>(id==='station_road'?60:150),`Missing road ${id}`)
}
assert.equal(RAIL_LINE,null,'RAIL_LINE must be null in bridge-only mode')
assert.equal(DVC_CANAL,null,'DVC_CANAL must be null in bridge-only mode')
assert.equal(MAP_SIGNALS.length,0,'MAP_SIGNALS must be empty in bridge-only mode')
assert.equal(BRIDGE_SPEC.totalSpan,188.43)
assert.equal(BRIDGE_SPEC.deckHeight,7.50)
assert.equal(CARGO_PAD.halfW*2,50)
assert.equal(CARGO_PAD.halfL*2,50)
assert.equal(isOnCargoPad(CARGO_PAD.x,CARGO_PAD.z),true)
assert.equal(BRIDGE_PONDS.length,2)
assert.equal(LANDMARKS.length,14)
assert.equal(STATION_SPEC.tracksD.length,10,'Barddhaman Junction must include 10 parallel broad-gauge rail lines passing under the bridge')
assert.equal(STATION_SPEC.platforms.length,5,'Barddhaman Junction must include 5 covered station platforms (PF 1 to PF 8)')
assert.ok(STATION_SPEC.platforms.filter(p=>p.underBridge).length>=3,'At least 3 station platforms must extend under the bridge')
assert.ok(STATION_SPEC.mainBuilding.lat<=100,'Main station building must sit shifted close beside the bridge')
assert.ok(DESTINATIONS.garage&&DESTINATIONS.bridge&&DESTINATIONS.cargo&&DESTINATIONS.wowbiryani&&DESTINATIONS.station&&DESTINATIONS.nh19&&DESTINATIONS.alisha&&DESTINATIONS.nababhat)

const brP=ROAD_BY_ID.nh116a_bridge.sample(550,0)
const klP=ROAD_BY_ID.kalna_outer.sample(220,0)
const bdP=ROAD_BY_ID.badshahi_underpass.sample(160,0)
const ulStart=ROAD_BY_ID.nh116a_upper_loop.sample(0,0),ulEnd=ROAD_BY_ID.nh116a_upper_loop.sample(ROAD_BY_ID.nh116a_upper_loop.length,0)
assert.ok(sampleRoadHeight(brP.x,brP.z,7.5)>=7.4,'Cable-stayed bridge deck must be at y = 7.50 m')
assert.ok(sampleRoadHeight(klP.x,klP.z,0)<.1,'Kalna Road must be at y = 0')
const bdE=ROAD_BY_ID.badshahi_east.sample(398,0)
assert.ok(sampleRoadHeight(bdP.x,bdP.z,0)<.1&&sampleRoadHeight(bdE.x,bdE.z,0)<.1,'Both 1-way Badshahi roads must sit at y = 0')
assert.ok(isOnJunction6Deck(bdE.x,bdE.z),'Badshahi East (> SB) must pass directly under the 6-way roundabout deck')
assert.ok(ulStart.y>5.2&&ulEnd.y<.1,'Upper Loop must peel cleanly off elevated bridge (UP->DN) and reach ground level at Cargo Pad')
for(const [id,sLo] of [['nh116a_bridge',615],['nh116a_upper_loop',24],['nh116a_teardrop',24],['kalna_outer',24]]){
 const rd=ROAD_BY_ID[id]
 for(let i=4;i<rd.count-4;i++){
  if(rd.ss[i]<sLo||rd.ss[i]>rd.length-24)continue
  let d=rd.yaws[i+1]-rd.yaws[i-1];while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI
  if(Math.abs(d)>1e-6)assert.ok((rd.ss[i+1]-rd.ss[i-1])/Math.abs(d)>=44,`Ramp ${id} too sharp for long trucks at s=${rd.ss[i]}`)
 }
}
assert.equal(ROAD_BY_ID.nh116a_teardrop.width,8.5,'1-way Eastern Teardrop must be narrowed to 8.5 m')
assert.ok(ROAD_BY_ID.kalna_outer.sample(0,0).z<-400&&ROAD_BY_ID.kalna_outer.sample(ROAD_BY_ID.kalna_outer.length,0).z>180,'Kalna Outer must run from Wow Biriyani south to Kalna Road')
assert.equal(describeLocation(CARGO_PAD.x,CARGO_PAD.z,0).place,'Cargo Section (50×50)')
console.log('2. 7 bridge/interchange roads, 188.43m span, y=7.50m elevation, 50x50 Cargo Pad & 2 ponds verified')

const scene=new T.Scene()
const world=cityWorld(scene,true)
assert.equal(world.cars.length,0,'No AI traffic cars in bridge-only mode')
assert.equal(world.signals.length,0,'No traffic signals in bridge-only mode')
const cam=new T.PerspectiveCamera(60,16/9,.15,520)
cam.position.set(brP.x,12,brP.z+40);cam.lookAt(brP.x,7.5,brP.z);cam.updateMatrixWorld(true)
world.streamer.update({x:brP.x,z:brP.z},cam,true)
world.animate(1/60,{x:brP.x,z:brP.z,worldTimeMin:14*60+35})
const stStream=world.getStreamStats()
assert.ok(stStream.visibleRoads>0&&stStream.visibleLandmarks>0,`Expected visible roads & landmarks (got ${JSON.stringify(stStream)})`)
console.log('3. Bridge-only cityWorld & worldStreamer verified')

const pm=createPerfMonitor(100)
for(let i=0;i<99;i++)pm.sample(10.0)
pm.sample(25.0)
const st=pm.getStats()
assert.ok(Math.abs(st.fps-98.52)<0.2&&Math.abs(st.low1Fps-40.0)<0.2)
const html=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
assert.ok(html.includes('Bardhaman Cable-Stayed Bridge')&&html.includes('Cargo Section (50×50 m Pad)')&&html.includes('Wow Biriyani (North Stop)'))
assert.ok(!html.includes('Curzon Gate')&&!html.includes('Clock Tower')&&!html.includes('Sharanya Hospital'))
console.log('4. Perf monitor & bridge-only destination UI verified')

// 5. Solid-clearance sweep across all 7 driveable lanes (keeping left/right lanes clear of central raised median on nh116a_bridge)
{
 const {truckBody}=await import('./dist/contact.js')
 const {model,advance}=await import('./dist/physics.js')
 const {linkRide}=await import('./dist/course.js')
 const probe=model(false)
 for(const rd of ROADS){
  const offsets=rd.id==='nh116a_bridge'?[-1,1]:[0]
  for(const laneSign of offsets){
   for(let s=20;s<rd.length-20;s+=8){
    const off=rd.id==='nh116a_bridge'?laneSign*(s<=616?6.2:2.6):0
    const p=rd.sample(s,off)
    probe.x=p.x;probe.z=p.z;probe.yaw=p.yaw;probe.roadY=p.y
    const hit=world.solids.hit(truckBody(probe))
    assert.equal(hit,undefined,`Road ${rd.id} (off=${off}) blocked at s=${s} (${p.x.toFixed(1)}, ${p.z.toFixed(1)}, y=${p.y.toFixed(1)})`)
   }
  }
 }
 // 6. Variable surface RPM + M-key Big Map + Cargo Pad cleanConcrete
 const asp=model(false),grs=model(false),bump=model(false),hole=model(false)
 for(const u of [asp,grs,bump,hole]){u.ignition='running';u.gear=3;u.speed=18/3.6;u.rpm=1250}
 asp.surface='cleanAsphalt'
 grs.surface='grass'
 bump.surface='dirtRoad';linkRide(bump,()=>.14)
 hole.surface='dirtRoad';linkRide(hole,()=>-.14)
 for(let i=0;i<60;i++){
  advance(asp,{gas:1,brake:0,steer:0},1/120)
  advance(grs,{gas:1,brake:0,steer:0},1/120)
  advance(bump,{gas:1,brake:0,steer:0},1/120)
  advance(hole,{gas:1,brake:0,steer:0},1/120)
 }
 assert.ok(grs.surfaceLoad>asp.surfaceLoad+.3)
 assert.ok(grs.speed<asp.speed-.3)
 assert.ok(bump.obstacleLoad>.2&&bump.engineLoad>asp.engineLoad)
 assert.ok(hole.rpm>bump.rpm+30)
 assert.ok(grs.enginePowerScale<asp.enginePowerScale)
 assert.ok(Math.abs(bump.speed-asp.speed)<.35,'Rough road objects must modulate RPM without artificially slowing the truck')
 // 7. Anti-float elevation lock & anti-softlock barrier escape on curved teardrop ramp
 assert.equal(BRIDGE_SPEC.carriagewayWidth,26.0,'Widened bridge drivable deck must be 26.0 m')
 assert.ok(JUNCTION6_DECK.r>=24,'Expanded 6-way roundabout radius must be at least 24 m')
 // Verify wide outer roundabout deck returns y=7.50 m at 20 m from center while Badshahi underpass stays y=0!
 for(const ang of [0,.7,1.5,2.4,3.5,4.6,5.6]){
  const rx=JUNCTION6_DECK.x+20*Math.cos(ang),rz=JUNCTION6_DECK.z+20*Math.sin(ang)
  assert.ok(isOnJunction6Deck(rx,rz)&&Math.abs(sampleRoadHeight(rx,rz,7.5)-7.5)<.05,'Wide 6-way roundabout outer lane must stay at y=7.50 m')
 }
 // 7a. Verify inward highway superelevation (banking) on curved ramps & level 0% merge onto straight bridge
 const tdCW=ROAD_BY_ID.nh116a_teardrop,tdOutL=tdCW.sample(485,-4),tdInR=tdCW.sample(485,4)
 assert.ok(tdOutL.y>tdInR.y+.35,'Clockwise Round Pond ramp must bank inward (outer/left edge higher than inner/right)')
 const tdCCWL=tdCW.sample(570,-4),tdCCWR=tdCW.sample(570,4)
 assert.ok(tdCCWR.y>tdCCWL.y+.30,'Left-turn merge arc must bank inward (outer/right edge higher than inner/left)')
 assert.ok(Math.abs(tdCW.bankAt(tdCW.length-10))<.005,'Teardrop banking must return to 0% before merging onto straight bridge')
 const ulBank=ROAD_BY_ID.nh116a_upper_loop
 assert.ok(ulBank.sample(65,-4).y>ulBank.sample(65,4).y+.25,'Clockwise Upper Loop must bank inward (outer/left edge higher)')
 for(const id of ['nh116a_teardrop','nh116a_upper_loop','nh116a_bridge','gt_road_nw']){
  const rd=ROAD_BY_ID[id]
  for(let s=10;s<rd.length-10;s+=16){
   for(const off of [-2.5,0,2.5]){
    const p=rd.sample(s,off)
    const h=sampleRoadHeight(p.x,p.z,p.y)
    assert.ok(Math.abs(h-p.y)<.12,`Road ${id} s=${s} off=${off} height mismatch (got ${h.toFixed(2)} vs ${p.y.toFixed(2)})`)
   }
  }
 }
 const {contact}=await import('./dist/contact.js')
 const td=ROAD_BY_ID.nh116a_teardrop,ptd=td.sample(460,td.halfW-.6)
 const stuck=model(false);stuck.x=ptd.x;stuck.z=ptd.z;stuck.yaw=ptd.yaw;stuck.roadY=ptd.y
 const inward=td.sample(460,td.halfW-1.6)
 const esc=contact({...stuck,x:inward.x,z:inward.z},stuck,world)
 assert.equal(esc,undefined,'Truck grazing a curved parapet must always be able to steer/reverse back onto the lane')
 const {classifySurface}=await import('./dist/dust.js')
 const {createBigMap}=await import('./dist/minimap.js')
 assert.equal(classifySurface(CARGO_PAD.x,CARGO_PAD.z,'town',0),'cleanConcrete','50 x 50 m Cargo Pad must classify as cleanConcrete')
 assert.ok(html.includes('id="bigMap"')&&readFileSync(new URL('./dist/main.js',import.meta.url),'utf8').includes('KeyM:()=>toggleBigMap()'))
 const bm=createBigMap(node('bigMap'),{width:1280,height:720,getContext:()=>ctx})
 assert.equal(bm.isOpen(),false);bm.toggle(asp);assert.equal(bm.isOpen(),true);bm.close();assert.equal(bm.isOpen(),false)
 console.log('5-6. 7-road lane clearance sweep, Cargo Pad cleanConcrete, M-key Big Map & surface RPM passed')
}
console.log('All Stage 2: Bardhaman 4-Lane Cable-Stayed ROB Section tests passed!')
