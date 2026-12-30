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
 WORLD_BOUNDS,BRIDGE_SPEC,JUNCTION6_DECK,isOnJunction6Deck,CARGO_PAD,isOnCargoPad,BRIDGE_PONDS,
 STATION_SPEC,stPt,isOnStationForecourt,ROADS,ROAD_BY_ID,RAIL_LINE,DVC_CANAL,
 LANDMARKS,DESTINATIONS,MAP_SIGNALS,sampleRoadHeight,describeLocation
}=await import('./dist/worldMap.js')
const {createPerfMonitor}=await import('./dist/graphics.js')
const {cityWorld}=await import('./dist/city.js')

const dist2D=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const nearestOn=(rd,x,z)=>{
 let bi=0,bd=Infinity
 for(let i=0;i<rd.count;i++){
  const d=(x-rd.xs[i])**2+(z-rd.zs[i])**2
  if(d<bd){bd=d;bi=i}
 }
 return {dist:Math.sqrt(bd),y:rd.ys[bi],s:rd.ss[bi]}
}

// 1. Map footprint & road registry (10 protected bridge/station roads + 10 reconstructed Bardhaman roads)
assert.ok(WORLD_BOUNDS.width>=4500&&WORLD_BOUNDS.width<=5500,`Longest dimension must be 4.5-5.5 km (got ${WORLD_BOUNDS.width} m)`)
assert.ok(WORLD_BOUNDS.height>=3500&&WORLD_BOUNDS.height<=4000,`Secondary dimension must be ~3.5-4.0 km (got ${WORLD_BOUNDS.height} m)`)
const EXPECTED_ROADS=[
 'nh116a_bridge','gt_road_nw','badshahi_underpass','badshahi_east','nh116a_teardrop',
 'nh116a_upper_loop','kalna_outer','kalna_cargo','kalna_link','station_road',
 'nh19_corridor','route13_gt_nw','sh114_nababhat','gt_road_central','route13_sripally',
 'nh116a_south','bb_ghosh_road','raiganj_central_link','kalna_road_east','eastern_city_link'
]
assert.equal(ROADS.length,EXPECTED_ROADS.length,`Expected ${EXPECTED_ROADS.length} verified Bardhaman roads (got ${ROADS.length})`)
for(const id of EXPECTED_ROADS){
 assert.ok(ROAD_BY_ID[id]&&ROAD_BY_ID[id].length>(id==='station_road'?60:150),`Missing or short road ${id}`)
}
for(const removed of ['nh19_bypass','nh116a_north_ext','kalna_road_south','gt_road_south','gt_road_nw_ext']){
 assert.equal(ROAD_BY_ID[removed],undefined,`Fabricated road ${removed} must be removed`)
}
console.log(`1. Map footprint (${WORLD_BOUNDS.width}m x ${WORLD_BOUNDS.height}m) & 20-road registry verified`)

// 2. Test 1: NH 19 must be an OPEN through-corridor (NW -> West -> South -> East), NOT a closed city ring!
{
 const nh19=ROAD_BY_ID.nh19_corridor
 const p0=nh19.sample(0,0),p1=nh19.sample(nh19.length,0)
 assert.ok(dist2D(p0,p1)>3500,`NH 19 must remain an open corridor with distant endpoints (gap=${dist2D(p0,p1).toFixed(0)} m)`)
 assert.ok(p0.x<-1800&&p0.z<-800,'NH 19 NW end must enter from Isufabad/NW')
 assert.ok(p1.x>1600&&p1.z>500,'NH 19 East end must exit open past Ulhas')
 for(let i=0;i<nh19.count;i++){
  assert.ok(!(nh19.xs[i]>-600&&nh19.zs[i]<0),`NH 19 must NOT loop through the North/NE quadrant (found ${nh19.xs[i].toFixed(0)},${nh19.zs[i].toFixed(0)})`)
 }
 console.log('2. NH 19 open NW->West->South->East corridor (zero fabricated ring) verified')
}

// 3. Test 2 & 3: Northwestern roads (Isufabad, Nababhat, SH 114, Zoo/Khagragorh, Kanchan Nagar) & distinct Route 13 identity
{
 const nh19=ROAD_BY_ID.nh19_corridor,rt13nw=ROAD_BY_ID.route13_gt_nw,sh114=ROAD_BY_ID.sh114_nababhat,gtNw=ROAD_BY_ID.gt_road_nw
 const nab=rt13nw.sample(rt13nw.length,0)
 assert.ok(nearestOn(nh19,nab.x,nab.z).dist<6,'Route 13 NW must join NH 19 cleanly at Nababhat')
 assert.ok(dist2D(sh114.sample(0,0),nab)<6,'SH 114 must branch cleanly from Nababhat')
 assert.ok(dist2D(rt13nw.sample(0,0),gtNw.sample(0,0))<2,'Route 13 NW must connect flush to preserved gt_road_nw outer end')
 const rt13se=ROAD_BY_ID.route13_sripally,gtc=ROAD_BY_ID.gt_road_central
 assert.ok(dist2D(gtc.sample(0,0),ROAD_BY_ID.nh116a_bridge.sample(0,0))<2,'Central GT Road must continue flush from south bridge approach')
 assert.ok(dist2D(gtc.sample(gtc.length,0),rt13se.sample(0,0))<2,'Central GT Road must join Route 13 SE at Clock Tower/Perbirhata')
 assert.ok(nearestOn(nh19,rt13se.sample(rt13se.length,0).x,rt13se.sample(rt13se.length,0).z).dist<6,'Route 13 SE must join NH 19 East at Ulhas')
 assert.ok(nearestOn(nh19,ROAD_BY_ID.bb_ghosh_road.sample(ROAD_BY_ID.bb_ghosh_road.length,0).x,ROAD_BY_ID.bb_ghosh_road.sample(ROAD_BY_ID.bb_ghosh_road.length,0).z).dist<6,'BB Ghosh / Kanchan Nagar Rd must join NH 19 West')
 console.log('3. NW urban corridor (Isufabad/Nababhat/SH 114/Zoo) & distinct Route 13 continuity verified')
}

// 4. Test 4 & 5: NH 116A continuity & strict Wow Biryani village-bound road termination (Option A)
{
 const br=ROAD_BY_ID.nh116a_bridge,nh116s=ROAD_BY_ID.nh116a_south
 const wow=br.sample(br.length,0)
 assert.ok(Math.abs(wow.x-135.7)<1.5&&Math.abs(wow.z+472.2)<1.5,`nh116a_bridge must terminate at Wow Biryani (+135.7,-472.2), got (${wow.x.toFixed(1)},${wow.z.toFixed(1)})`)
 const nearWow=ROADS.filter(r=>r.id!=='nh116a_bridge'&&nearestOn(r,wow.x,wow.z).dist<80).map(r=>r.id)
 assert.deepEqual(nearWow,['kalna_outer'],'No northern extension or highway junction may attach at Wow Biryani (only preserved kalna_outer)')
 assert.ok(nearestOn(ROAD_BY_ID.gt_road_central,nh116s.sample(0,0).x,nh116s.sample(0,0).z).dist<5,'NH 116A South must connect to Central Bardhaman')
 const crossHit=nearestOn(ROAD_BY_ID.nh19_corridor,nh116s.sample(420,0).x,nh116s.sample(420,0).z)
 assert.ok(crossHit.dist<15,'NH 116A South must intersect NH 19 southern corridor')
 assert.ok(nh116s.sample(nh116s.length,0).z>1400,'NH 116A South must continue open SSW past NH 19')
 console.log('4. NH 116A continuity & strict Wow Biryani terminal stop (Option A) verified')
}

// 5. Test 6 & 7: Preserved bridge, approaches, elevation & Barddhaman Junction railway station unchanged
{
 assert.equal(BRIDGE_SPEC.totalSpan,188.43)
 assert.equal(BRIDGE_SPEC.mainSpan,124.16)
 assert.equal(BRIDGE_SPEC.backSpan,64.27)
 assert.equal(BRIDGE_SPEC.deckHeight,7.50)
 assert.equal(BRIDGE_SPEC.carriagewayWidth,26.0)
 assert.equal(BRIDGE_SPEC.pylonHeightAboveDeck,54.77)
 assert.equal(CARGO_PAD.halfW*2,50);assert.equal(CARGO_PAD.halfL*2,50)
 assert.equal(isOnCargoPad(CARGO_PAD.x,CARGO_PAD.z),true)
 assert.equal(BRIDGE_PONDS.length,2)
 assert.equal(STATION_SPEC.tracksD.length,10)
 assert.equal(STATION_SPEC.platforms.length,5)
 assert.ok(STATION_SPEC.platforms.filter(p=>p.underBridge).length>=3)
 assert.ok(STATION_SPEC.mainBuilding.lat<=100)
 const brP=ROAD_BY_ID.nh116a_bridge.sample(550,0)
 const bdP=ROAD_BY_ID.badshahi_underpass.sample(160,0)
 const bdE=ROAD_BY_ID.badshahi_east.sample(398,0)
 const ulStart=ROAD_BY_ID.nh116a_upper_loop.sample(0,0),ulEnd=ROAD_BY_ID.nh116a_upper_loop.sample(ROAD_BY_ID.nh116a_upper_loop.length,0)
 assert.ok(sampleRoadHeight(brP.x,brP.z,7.5)>=7.4,'Cable-stayed bridge deck must sit at y = 7.50 m')
 assert.ok(sampleRoadHeight(bdP.x,bdP.z,0)<.1&&sampleRoadHeight(bdE.x,bdE.z,0)<.1,'Both 1-way Badshahi underpass roads must sit at y = 0')
 assert.ok(isOnJunction6Deck(bdE.x,bdE.z),'Badshahi East must pass directly under the 6-way roundabout deck')
 assert.ok(ulStart.y>5.2&&ulEnd.y<.1,'Upper Loop must peel off elevated bridge and reach ground level at Cargo Pad')
 console.log('5. Preserved bridge spec, approaches, elevation & 10-track railway station verified')
}

// 6. Test 8: Independent Kalna Road East connectivity (zero fabricated NH 19 ring link)
{
 const kalE=ROAD_BY_ID.kalna_road_east,kalOut=ROAD_BY_ID.kalna_outer,eastCity=ROAD_BY_ID.eastern_city_link,nh19=ROAD_BY_ID.nh19_corridor
 assert.ok(dist2D(kalE.sample(0,0),kalOut.sample(kalOut.length,0))<2,'Kalna Road East must connect flush to preserved kalna_outer')
 assert.ok(kalE.sample(kalE.length,0).x>1800,'Kalna Road East must extend independently East')
 assert.ok(dist2D(eastCity.sample(0,0),kalOut.sample(kalOut.length,0))<2,'Eastern city link must branch from Kalna approach')
 assert.ok(nearestOn(ROAD_BY_ID.route13_sripally,eastCity.sample(eastCity.length,0).x,eastCity.sample(eastCity.length,0).z).dist<6,'Eastern city link must connect into Route 13 / Sripally')
 for(let s=0;s<=kalE.length;s+=20){
  const p=kalE.sample(s,0)
  assert.ok(nearestOn(nh19,p.x,p.z).dist>350,'Kalna Road East must NOT connect to any fabricated NH 19 ring')
 }
 console.log('6. Independent Kalna Road East & eastern city connectivity verified')
}

// 7. Test 9 & 10: Full road-graph connectivity (0 disconnected roads), turning radii & zero conflicting elevation overlaps
{
 const adj=new Map(ROADS.map(r=>[r.id,new Set()]))
 for(let i=0;i<ROADS.length;i++){
  for(let j=i+1;j<ROADS.length;j++){
   const ra=ROADS[i],rb=ROADS[j]
   let linked=false
   for(let s=0;s<=ra.length;s+=14){
    const p=ra.sample(Math.min(ra.length,s),0)
    const h=nearestOn(rb,p.x,p.z)
    if(h.dist<14&&Math.abs(h.y-p.y)<1.2){linked=true;break}
   }
   if(!linked){
    for(const p of [ra.sample(0,0),ra.sample(ra.length,0)]){
     const h=nearestOn(rb,p.x,p.z)
     if(h.dist<14&&Math.abs(h.y-p.y)<1.2){linked=true;break}
    }
   }
   if(linked){adj.get(ra.id).add(rb.id);adj.get(rb.id).add(ra.id)}
  }
 }
 const seen=new Set(['nh116a_bridge']),q=['nh116a_bridge']
 while(q.length){const c=q.shift();for(const n of adj.get(c))if(!seen.has(n)){seen.add(n);q.push(n)}}
 assert.equal(seen.size,ROADS.length,`All ${ROADS.length} roads must form one connected drivable network (disconnected: ${ROADS.filter(r=>!seen.has(r.id)).map(r=>r.id)})`)
 const bb0=ROAD_BY_ID.bb_ghosh_road.sample(0,0)
 assert.ok(nearestOn(ROAD_BY_ID.nh116a_bridge,bb0.x,bb0.z).dist>14,'BB Ghosh Road must not overlap the climbing nh116a_bridge ramp')
 for(const [id,sLo,minR] of [['nh116a_bridge',615,44],['nh116a_upper_loop',24,44],['nh116a_teardrop',24,44],['kalna_outer',24,44],['nh19_corridor',24,100],['gt_road_central',24,60],['kalna_road_east',24,100]]){
  const rd=ROAD_BY_ID[id]
  for(let i=4;i<rd.count-4;i++){
   if(rd.ss[i]<sLo||rd.ss[i]>rd.length-24)continue
   let d=rd.yaws[i+1]-rd.yaws[i-1];while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI
   if(Math.abs(d)>1e-6)assert.ok((rd.ss[i+1]-rd.ss[i-1])/Math.abs(d)>=minR,`Road ${id} radius too tight at s=${rd.ss[i]}`)
  }
 }
 console.log('7. Full 20-road connectivity, elevation separation & truck turning radii verified')
}

// 8. World streaming, animation, destination UI & perf monitor
const scene=new T.Scene()
const world=cityWorld(scene,true)
assert.equal(world.cars.length,0,'No AI traffic cars in Stage 2')
assert.equal(world.signals.length,0,'No traffic signals in Stage 2')
const brP=ROAD_BY_ID.nh116a_bridge.sample(550,0)
const cam=new T.PerspectiveCamera(60,16/9,.15,520)
cam.position.set(brP.x,12,brP.z+40);cam.lookAt(brP.x,7.5,brP.z);cam.updateMatrixWorld(true)
world.streamer.update({x:brP.x,z:brP.z},cam,true)
world.animate(1/60,{x:brP.x,z:brP.z,worldTimeMin:14*60+35})
const stStream=world.getStreamStats()
assert.ok(stStream.visibleRoads>0&&stStream.visibleLandmarks>0,`Expected visible roads & landmarks (got ${JSON.stringify(stStream)})`)

const pm=createPerfMonitor(100)
for(let i=0;i<99;i++)pm.sample(10.0)
pm.sample(25.0)
const st=pm.getStats()
assert.ok(Math.abs(st.fps-98.52)<0.2&&Math.abs(st.low1Fps-40.0)<0.2)
const html=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
for(const label of ['Bardhaman Cable-Stayed Bridge','Wow Biriyani (North Stop)','Barddhaman Junction Station','Nababhat Junction','Curzon Gate','Clock Tower','Sripally','Ulhas','Kalna Road East']){
 assert.ok(html.includes(label),`Destination dropdown missing ${label}`)
}
assert.ok(!html.includes('Katwa Crossing')&&!html.includes('Alisha Bypass'),'Fabricated NH 19 ring destinations must be removed from index.html')
assert.ok(DESTINATIONS.nababhat&&DESTINATIONS.curzon_gate&&DESTINATIONS.ulhas&&DESTINATIONS.kalna_east&&DESTINATIONS.nh116a_south)
console.log('8. cityWorld, worldStreamer, live station animation & updated Bardhaman UI verified')

// 9. Test 11: Full OBB truck clearance sweep across ALL 20 roads (keeping bridge left/right lanes clear of central raised median)
{
 const {truckBody}=await import('./dist/contact.js')
 const {model}=await import('./dist/physics.js')
 const probe=model(false)
 for(const rd of ROADS){
  const offsets=rd.id==='nh116a_bridge'?[-1,1]:[0]
  for(const laneSign of offsets){
   for(let s=20;s<rd.length-20;s+=10){
    const off=rd.id==='nh116a_bridge'?laneSign*(s<=616?6.2:2.6):0
    const p=rd.sample(s,off)
    probe.x=p.x;probe.z=p.z;probe.yaw=p.yaw;probe.roadY=p.y
    const hit=world.solids.hit(truckBody(probe))
    assert.equal(hit,undefined,`Road ${rd.id} (off=${off}) blocked at s=${s} (${p.x.toFixed(1)}, ${p.z.toFixed(1)}, y=${p.y.toFixed(1)})`)
   }
  }
 }
 console.log('9. Full OBB truck clearance sweep passed across all 20 roads')
}

// 10. Banking, anti-float road-height fidelity, roundabout deck, escape recovery & Cargo/Station concrete dust classification
{
 const {model}=await import('./dist/physics.js')
 const {contact}=await import('./dist/contact.js')
 const {classifySurface}=await import('./dist/dust.js')
 assert.ok(JUNCTION6_DECK.r>=24)
 for(const ang of [0,.7,1.5,2.4,3.5,4.6,5.6]){
  const rx=JUNCTION6_DECK.x+20*Math.cos(ang),rz=JUNCTION6_DECK.z+20*Math.sin(ang)
  assert.ok(isOnJunction6Deck(rx,rz)&&Math.abs(sampleRoadHeight(rx,rz,7.5)-7.5)<.05,'Wide 6-way roundabout outer lane must stay at y=7.50 m')
 }
 const tdCW=ROAD_BY_ID.nh116a_teardrop,tdOutL=tdCW.sample(485,-4),tdInR=tdCW.sample(485,4)
 assert.ok(tdOutL.y>tdInR.y+.35,'Clockwise Round Pond ramp must bank inward')
 assert.ok(tdCW.sample(570,4).y>tdCW.sample(570,-4).y+.30,'Left-turn merge arc must bank inward')
 assert.ok(Math.abs(tdCW.bankAt(tdCW.length-10))<.005,'Ramp banking must flatten to 0% before joining straight bridge')
 const ulBank=ROAD_BY_ID.nh116a_upper_loop
 assert.ok(ulBank.sample(65,-4).y>ulBank.sample(65,4).y+.25,'Clockwise Upper Loop must bank inward')
 for(const id of ['nh116a_teardrop','nh116a_upper_loop','nh116a_bridge','gt_road_nw']){
  const rd=ROAD_BY_ID[id]
  for(let s=10;s<rd.length-10;s+=16){
   for(const off of [-2.5,0,2.5]){
    const p=rd.sample(s,off)
    assert.ok(Math.abs(sampleRoadHeight(p.x,p.z,p.y)-p.y)<.10,`Float/sink on ${id} at s=${s} off=${off}`)
   }
  }
 }
 const ptd=tdCW.sample(460,tdCW.halfW-.6)
 const stuck=model(false);stuck.x=ptd.x;stuck.z=ptd.z;stuck.yaw=ptd.yaw;stuck.roadY=ptd.y
 const inward=tdCW.sample(460,tdCW.halfW-1.6)
 assert.equal(contact({...stuck,x:inward.x,z:inward.z},stuck,world),undefined,'Truck grazing curved parapet must escape cleanly')
 assert.equal(classifySurface(CARGO_PAD.x,CARGO_PAD.z,'town',0),'cleanConcrete')
 assert.equal(describeLocation(CARGO_PAD.x,CARGO_PAD.z,0).place,'Cargo Section (50×50)')
 console.log('10. Banking, anti-float height, escape recovery & surface classification passed')
}

// 11. Big Map & M-key integration
{
 const {createBigMap}=await import('./dist/minimap.js')
 const bm=createBigMap(node('bigMap'),document.createElement('canvas'),{closeBtn:node('bmC'),zoomIn:node('bmI'),zoomOut:node('bmO'),fitBtn:node('bmF'),centerBtn:node('bmG'),locEl:node('bmL')})
 bm.toggle({x:0,z:0,yaw:0,roadY:0})
 assert.equal(bm.isOpen(),true)
 bm.update({x:brP.x,z:brP.z,yaw:0,roadY:7.5},world,null,2000,true)
 bm.close();assert.equal(bm.isOpen(),false)
 assert.ok(html.includes('id="bigMap"')&&readFileSync(new URL('./dist/main.js',import.meta.url),'utf8').includes('KeyM:()=>toggleBigMap()'))
 console.log('11. Big Map modal & M-key navigation verified')
}

console.log('All Stage 2: Bardhaman Corrected Road Network tests passed!')
