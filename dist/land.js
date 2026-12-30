import {T,group,mat,mesh,box,canvas,decal,pi,black,orange,white,bake} from './parts.js'
import {height,grid,build,pathAt,total,highwayStart,zones,signals,ROADS,ROAD_BY_ID,RAIL_LINE,DVC_CANAL} from './course.js'
const {cos,sin,abs,min,max,round,floor}=Math
export function surface(w,h,fn){
 let m=canvas(w,h,fn);m.transparent=false;m.depthWrite=true;m.map.anisotropy=4
 return m
}
export function board(g,text,x,y,z,width,h,angle=0,color='#14585a',ink='#fff'){
 let m=surface(512,128,c=>{
  c.fillStyle=color;c.fillRect(0,0,512,128);c.lineWidth=4;c.strokeStyle=ink;c.strokeRect(7,7,498,114)
  c.fillStyle=ink;c.font='bold 65px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(text,256,68,465)
 })
 let o=decal(g,m,x,y,z,width,h,angle)
 return o
}
export function sheet(g,m,W,H,vertex,vRepeat=1){
 let pos=[],uv=[],idx=[]
 for(let j=0;j<=H;j++)for(let i=0;i<=W;i++){
  let p=vertex(i,j)
  pos.push(...p);uv.push(i/W,(j/H)*vRepeat)
  if(i*j){let k=j*(W+1)+i;idx.push(k-W-2,k-W-1,k-1,k-W-1,k,k-1)}
 }
 let geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals()
 let o=mesh(g,geo,m);o.receiveShadow=true;o.userData.floor=true
 return o
}
const roadMaterials=[]
export function setRoadWetness(wet=0){
 const w=Math.max(0,Math.min(1,wet||0))
 for(const m of roadMaterials){
  m.roughness=.86-w*.62
  m.metalness=.04+w*.14
  m.envMapIntensity=.52+w*.88
 }
}
export function paving(w,h,paint){
 let base=surface(w,h,paint)
 let m=mat(0xefefef,.86,.04,{map:base.map,envMapIntensity:.52})
 m.userData.street=true
 roadMaterials.push(m)
 return m
}
export function roughRoad(scene){
 build()
 let root=group(scene),patches=[]
 for(let k=0;k<17;k++){
  let d=k*10-20
  let m=paving(440,400,(c,W,H)=>{
   let im=c.createImageData(W,H),p=im.data
   for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    let x=i/40-5.5,a=abs(x),s=d+10-j/40,h=height(x,s),noise=Math.random()-.5,
    slope=(height(x+.05,s)-height(x-.05,s)-height(x,s+.05)+height(x,s-.05))*6
    let dust=min(1,max(0,(a-2.38)*.92+.1*sin(s*4+x*11)+noise*.11))
    let col=92+50*dust+noise*38+sin(13*x+3*s)*3+6*cos(6*x-s)+5*sin(32*x+s)
    if(h<-.018&&s<27)col=44+noise*51+abs(h)*96
    if(h>.019&&s<51||a>3.45)col=135+noise*45+sin(21*x+s*11)*6
    let scale=min(1.48,max(.34,1+slope))
    let rgb=[col+6+17*dust,col,col-4-16*dust]
    if(abs(a-3.09)<.057&&noise>-.41)rgb=[237,179,52]
    if(abs(s-round(s/5)*5)<.055&&a<3.1&&a>2.45)rgb=[235,230,218]
    if(abs(s-120)<.42&&a<3.09)rgb=Array(3).fill((floor(x*2.4)+floor(s*2.4))&1?232:35)
    let b=(j*W+i)*4
    for(let ch=0;ch<3;ch++)p[b+ch]=(rgb[ch]+noise*19)*scale
    p[b+3]=255
   }
   c.putImageData(im,0,0)
  })
  let make=step=>sheet(root,m,110/step,100/step,(i,j)=>[(i*step-55)*.1,grid[(k*100+j*step)*111+i*step],-d-j*step*.1])
  let o=make(5);patches.push({d:d+5,o,make})
 }
 let posts=group(root)
 for(let d=-15;d<145;d+=10)for(let sign of [-1,1]){
  let x=sign*3.47,y=height(x,d)
  box(posts,black,x,y+.07,-d,.24,.14,.23);box(posts,white,x,y+.37,-d,.11,.72,.11)
  box(posts,black,x,y+.57,-d,.12,.18,.12);box(posts,orange,x,y+.57,-d,.13,.075,.13)
 }
 for(let [i,d] of [0,27,51,72,99].entries()){
  let x=-4.05,y=height(x,d)
  box(posts,black,x,.47+y,-d,.09,.99,.09)
  for(let sign of [1,-1])board(posts,'0'+(i+1)+'   '+zones[i].toUpperCase(),x,1.03+y,-d+.04*sign,1.79,.46,sign<0?pi:0,'#232e38','#ffbb57')
 }
 bake(posts)
 return {root,update(t){
  for(let p of patches){
   let near=abs(p.d+t.z)<20
   if(near&&!p.fine)p.fine=p.make(1)
   p.o.visible=!near;if(p.fine)p.fine.visible=near
  }
 }}
}
export function streets(root,streamer=null){
 const makeRoadTex=(kind)=>paving(512,512,(c,W,H)=>{
  // Unified realistic Indian highway asphalt aggregate grain + subtle wear tracks (identical base tone across all kinds!)
  const im=c.createImageData(W,H),p=im.data
  let seed=7919
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let y=0;y<H;y++){
   for(let x=0;x<W;x++){
    const idx=(y*W+x)*4
    const nx=x/W
    const track=(cx,w)=>{const d=(nx-cx)/w;return Math.exp(-d*d)}
    let wear=0
    if(kind===0)wear=track(.15,.07)+track(.35,.07)+track(.65,.07)+track(.85,.07)
    else if(kind===2||kind===3)wear=track(.27,.10)+track(.73,.10)
    else wear=.35 // matched mean luminance on plain junction deck so seams vanish!
    const fine=(rnd()-.5)*24,coarse=(rnd()-.5)*12
    const pebble=rnd()>.965?14:0
    const col=max(44,min(118,74+fine+coarse+pebble-wear*8-1.8*sin(y*pi/64)))
    p[idx]=col;p[idx+1]=col+2;p[idx+2]=col+4;p[idx+3]=255
   }
  }
  c.putImageData(im,0,0)
  // Subtle tar micro-seams & aggregate texture depth
  c.fillStyle='rgba(26,30,34,0.18)'
  for(let k=0;k<55;k++)c.fillRect(rnd()*W,rnd()*H,1+rnd()*2,5+rnd()*16)
  c.fillStyle='rgba(145,150,154,0.09)'
  for(let k=0;k<70;k++)c.fillRect(rnd()*W,rnd()*H,2,2)
  if(kind===1)return // Seamless junction asphalt (identical tone & aggregate grain, zero clashing stripes!)
  // Crisp outer white shoulder edge lines
  c.fillStyle='#e5e8e0'
  const edgeX=kind===0?[12,500]:[18,494]
  for(const ex of edgeX)c.fillRect(ex-3,0,6,H)
  if(kind===0){
   // 4-lane divided highway/bridge: crisp dashed lane lines + clean double-yellow inner edge lines flanking physical median
   for(const lx of [126,386])for(let i=0;i<4;i++)c.fillRect(lx-2,i*128+24,4,62)
   c.fillStyle='#eab338'
   for(const mx of [232,280])c.fillRect(mx-2,0,4,H)
  }else if(kind===2){
   // 2-way undivided road: crisp double-yellow center line
   c.fillStyle='#eab338'
   c.fillRect(249,0,4,H);c.fillRect(259,0,4,H)
  }else if(kind===3){
   // Clean 1-way road/ramp: crisp white dashed lane divider (directional arrows deferred to traffic section)
   for(let i=0;i<4;i++)c.fillRect(254,i*128+24,4,60)
  }
 })
 const maps=[makeRoadTex(0),makeRoadTex(1),makeRoadTex(2),makeRoadTex(3)]
 for(const m of maps){m.map.wrapS=T.RepeatWrapping;m.map.wrapT=T.RepeatWrapping;m.map.anisotropy=8;m.map.needsUpdate=true}
 root.userData.plainAsphaltMat=maps[1]
 const railMat=paving(256,256,(c,W,H)=>{
  c.fillStyle='#5c564c';c.fillRect(0,0,W,H)
  c.fillStyle='#3d342b'
  for(let y=0;y<H;y+=16)c.fillRect(14,y,W-28,6)
  c.fillStyle='#aeb6bc'
  for(const rx of [34,82,174,222])c.fillRect(rx,0,5,H)
 })
 railMat.map.wrapT=T.RepeatWrapping;railMat.map.needsUpdate=true
 const canalMat=mat(0x2a6982,.18,.12,{envMapIntensity:1.15})

 for(const road of ROADS){
  const isMainBridge=road.id==='nh116a_bridge'
  const isCityBranch=road.id==='route13_gt_nw'||road.id==='sh114_nababhat'||road.id==='gt_road_central'||road.id==='route13_sripally'||road.id==='nh116a_south'||road.id==='bb_ghosh_road'||road.id==='raiganj_central_link'||road.id==='kalna_road_east'||road.id==='eastern_city_link'
  const isCurved=road.elevated||road.id==='nh116a_upper_loop'||road.id==='kalna_outer'||road.id==='kalna_cargo'||road.id==='kalna_link'||road.id==='station_road'||road.id==='badshahi_underpass'||road.id==='badshahi_east'||road.id==='nh19_corridor'||isCityBranch
  const stripLen=road.id==='nh19_corridor'?64:(isCurved?42:75)
  const n=max(2,Math.ceil(road.length/stripLen))
  const baseLift=isMainBridge?.030:road.id==='nh116a_upper_loop'?.026:road.elevated?.025:road.id==='nh19_corridor'?.019:.016
  for(let k=0;k<n;k++){
   const s0=(k/n)*road.length,s1=((k+1)/n)*road.length
   const sMid=(s0+s1)*.5
   const mid=road.sample(sMid,0)
   // Clean per-road-type markings: 4-lane divided (0), plain junction/gore (1), 2-way undivided (2), 1-way ramp (3)
   const matIdx=isMainBridge
    ?((sMid>=374&&sMid<=440)||(sMid>=616&&sMid<=656)||(sMid>=884&&sMid<=914)?1:(sMid<616?0:2))
    :(road.id==='nh19_corridor'?0
      :((road.id==='gt_road_nw'&&sMid>road.length-40)
      ||(road.id==='nh116a_teardrop'&&(sMid<36||sMid>road.length-54))
      ||(road.id==='nh116a_upper_loop'&&(sMid<46||(sMid>=124&&sMid<=174)))
      ||(road.id==='kalna_outer'&&(sMid<32||(sMid>=192&&sMid<=235)||(sMid>=530&&sMid<=580)))
      ||((road.id==='badshahi_underpass'||road.id==='badshahi_east')&&(sMid<46||sMid>road.length-46))?1
      :(road.oneWay?3:2)))
   const segs=isCurved?22:8
   const vRep=max(1,round((s1-s0)/24))
   const obj=sheet(root,maps[matIdx],4,segs,(i,j)=>{
    const s=s0+(s1-s0)*(j/segs)
    const w=road.widthAt?road.widthAt(s):road.width
    // Tuck ramp noses cleanly underneath bridge asphalt & recess ground junction lips so seams never Z-fight!
    let lift=baseLift
    if(road.id==='gt_road_nw'&&s>road.length-40)lift=.020
    else if(road.id==='nh116a_teardrop'&&s>road.length-54){const f=max(0,min(1,(s-(road.length-54))/26));lift=.025-.040*f}
    else if(road.id==='nh116a_teardrop'&&s<38)lift=.018
    else if(road.id==='nh116a_upper_loop'&&s<46){const f=max(0,min(1,(46-s)/20));lift=.026-.042*f}
    else if(road.id==='nh116a_upper_loop'&&s>=122&&s<=176)lift=.020
    else if((road.id==='badshahi_underpass'||road.id==='badshahi_east')&&(s<52||s>road.length-52))lift=.011
    else if(road.id==='kalna_outer'&&(s<34||(s>=200&&s<=570)))lift=.011
    else if(road.id==='kalna_cargo'&&(s<34||s>road.length-24))lift=.011
    else if(road.id==='kalna_link'&&(s<24||s>road.length-34))lift=.011
    else if(road.id==='nh116a_upper_loop'&&s>road.length-24)lift=.011
    else if(road.id==='station_road'&&s<24)lift=.012
    else if(road.id==='nh116a_south'&&abs(s-415)<32)lift=.013
    else if(isCityBranch&&(s<30||s>road.length-30))lift=.013
    const p=road.sample(s,(i/4-.5)*w)
    return [p.x,p.y+lift,p.z]
   },vRep)
   obj.name=`Road ${road.id}_${k}`
   if(streamer)streamer.registerRoadStrip(mid.x,mid.z,(s1-s0)*.6,obj)
  }
 }

 if(RAIL_LINE){
  const n=Math.ceil(RAIL_LINE.length/140)
  for(let k=0;k<n;k++){
   const s0=(k/n)*RAIL_LINE.length,s1=((k+1)/n)*RAIL_LINE.length
   const mid=RAIL_LINE.sample((s0+s1)*.5,0)
   const rRep=max(1,round((s1-s0)/12))
   const obj=sheet(root,railMat,2,5,(i,j)=>{
    const s=s0+(s1-s0)*(j/5),p=RAIL_LINE.sample(s,(i/2-.5)*RAIL_LINE.width)
    return [p.x,.004,p.z]
   },rRep)
   obj.name=`Rail_${k}`
   if(streamer)streamer.registerRoadStrip(mid.x,mid.z,90,obj)
  }
 }

 if(DVC_CANAL){
  const n=Math.ceil(DVC_CANAL.length/180)
  for(let k=0;k<n;k++){
   const s0=(k/n)*DVC_CANAL.length,s1=((k+1)/n)*DVC_CANAL.length
   const mid=DVC_CANAL.sample((s0+s1)*.5,0)
   const obj=sheet(root,canalMat,2,4,(i,j)=>{
    const s=s0+(s1-s0)*(j/4),p=DVC_CANAL.sample(s,(i/2-.5)*DVC_CANAL.width)
    return [p.x,-.08,p.z]
   })
   obj.name=`Canal_${k}`
   if(streamer)streamer.registerRoadStrip(mid.x,mid.z,120,obj)
  }
 }

 const stripe=mat(0xeef1ea,.85,0)
 const juncAsphalt=mat(0x4b4f54,.88,.04)
 for(const sig of signals){
  const rd=ROAD_BY_ID[sig.road]||ROAD_BY_ID.gt_main
  if(!rd)continue
  const p=rd.sample(sig.s,0)
  const zg=group(root,p.x,p.y+.034,p.z);zg.rotation.y=p.yaw
  if(sig.crossRoad){
   // Signalized 4-way ground-level Down Joint apron + crisp stop bars on all 4 approaches
   box(zg,juncAsphalt,0,-.006,0,rd.width+4.8,.012,rd.width+4.8)
   const stopD=rd.halfW+3.2
   for(const s of [-1,1])box(zg,stripe,0,0,s*stopD,rd.width-.6,.02,.48)
   const crd=ROAD_BY_ID[sig.crossRoad]
   if(crd){
    const cp=crd.sample(sig.crossS,0)
    const cg=group(root,cp.x,cp.y+.034,cp.z);cg.rotation.y=cp.yaw
    for(const s of [-1,1])box(cg,stripe,0,0,s*(crd.halfW+3.2),crd.width-.6,.02,.48)
    if(streamer)streamer.registerRoadStrip(cp.x,cp.z,20,cg)
   }
  }else{
   const hw=rd.halfW-1.6
   for(let x=-hw;x<=hw+.01;x+=1.6)box(zg,stripe,x,0,0,.85,.02,3.2)
   box(zg,stripe,0,0,2.5,rd.width-.6,.02,.4)
   box(zg,stripe,0,0,-2.5,rd.width-.6,.02,.4)
  }
  if(streamer)streamer.registerRoadStrip(p.x,p.z,20,zg)
 }
}
