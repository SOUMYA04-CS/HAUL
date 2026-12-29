// Section 1: Bardhaman 4-Lane Asymmetric Cable-Stayed Rail Overbridge (ROB)
// 1:1 Metric Real-World Specs:
//   - Total cable-stayed span: 188.43 m (Main span CP1->P1 = 124.16 m steel-composite, Back span P1->CP2 = 64.27 m RCC)
//   - Deck elevation: y = 7.50 m (6.50 m clear soffit height, 1.00 m girder depth)
//   - Drivable carriageway width: 26.0 m (total deck 31.0 m with 2.1 m raised median + crash barriers + footpaths)
//   - Single asymmetric 3-leg vertical steel portal pylon P1 rising 54.77 m above deck (y = 7.50 -> 62.27 m)
//   - 54 parallel harp-pattern stay cables across 3 vertical planes ([-14.8, 0, +14.8])
//   - Clean 6-road interchange network (underneath upper-section road removed):
//       1. nh116a_bridge       : Divided South -> 6-Way "I Love Bardhaman" Roundabout -> 188.43 m ROB -> S-curve -> Wow Biriyani
//       2. gt_road_nw          : Undivided NW GT Road -> climbs OVER Badshahi underpass -> 6-Way Roundabout
//       3. badshahi_underpass  : Ground-level (y=0) underpass under GT_NW & beside 6-Way Roundabout -> Divided South
//       4. nh116a_teardrop     : Narrow 8.5 m 1-way DN->UP clockwise Round Pond loop -> merges cleanly past CP2 onto SW bridge
//       5. nh116a_upper_loop   : Narrow 8.5 m 1-way UP->DN clockwise C2 loop off bridge -> SE ground road -> Cargo Pad
//       6. kalna_outer         : Ground-level 9.0 m 1-way SE Kalna Road from Wow Biriyani -> outer Round Pond -> South Kalna
import {T,group,mesh,box,cyl,line,mat,canvas,decal,pi,both} from '../parts.js'

const {sin,cos,abs,min,max,hypot,atan2,ceil}=Math
const smoothstep=(e0,e1,v)=>{
 const u=max(0,min(1,(v-e0)/max(1e-5,e1-e0)))
 return u*u*(3-2*u)
}

// ENE bearing of the real Bardhaman Cable-Stayed ROB (~60 deg clockwise from North -> +X = East, -Z = North)
const UX=cos(pi/6),UZ=-sin(pi/6)
const brPt=(d,lat=0)=>{
 const x0=-80+d*UX,z0=46.3+d*UZ
 return [+(x0+lat*(-UZ)).toFixed(2),+(z0+lat*UX).toFixed(2)]
}

export const BRIDGE_SPEC=Object.freeze({
 totalSpan:188.43,
 mainSpan:124.16,
 backSpan:64.27,
 deckHeight:7.50,
 girderDepth:1.00,
 deckWidthTotal:31.0,
 carriagewayWidth:26.0,
 medianWidth:2.1,
 pylonHeightAboveDeck:54.77,
 cablePlanes:[-14.8,0,14.8],
 mainCablesPerPlane:9,
 backCablesPerPlane:9,
 mainCableSpacing:12.0,
 backCableSpacing:6.88,
 sJunction:412,
 sCP1:426,
 sP1:550,
 sCP2:614,
 sOverUpperLoop:866
})

// Flat 50 m x 50 m ground-level Cargo Section staging pad tucked cleanly inside Arc 1 pocket (flush with Upper Loop gate!)
export const JUNCTION6_DECK=Object.freeze({
 x:-92,z:53,r:28.5,y:7.50
})

export function isOnJunction6Deck(x,z,pad=0){
 return hypot(x-JUNCTION6_DECK.x,z-JUNCTION6_DECK.z)<=JUNCTION6_DECK.r+pad
}

export const CARGO_PAD=Object.freeze({
 x:52,z:-125,yaw:-pi/6,halfW:25,halfL:25
})

export function isOnCargoPad(x,z,pad=0){
 const dx=x-CARGO_PAD.x,dz=z-CARGO_PAD.z
 const c=cos(CARGO_PAD.yaw),s=sin(CARGO_PAD.yaw)
 const lx=dx*c-dz*s,lz=dx*s+dz*c
 return abs(lx)<=CARGO_PAD.halfW+pad&&abs(lz)<=CARGO_PAD.halfL+pad
}

// Reference ponds centered inside the true circular Eastern Teardrop (C3) & central triangle
export const BRIDGE_PONDS=Object.freeze([
 {id:'round_pond',name:'Bajepratappur Round Pond',x:279.6,z:-0.5,r:44},
 {id:'small_pond',name:'Central Triangle Pond',x:182,z:-86,r:16}
])

export const BRIDGE_LANDMARKS=Object.freeze([
 {id:'garage',     name:'HAUL Garage',           sub:'Bay 01 · Rough Link',      road:'nh116a_bridge',     s:0,   x:-13, z:630,  zone:'Bridge Section',tall:false},
 {id:'junction6',  name:'I Love Bardhaman Jct',  sub:'6-Way Elevated Roundabout',road:'nh116a_bridge',     s:412, x:-92, z:53,   zone:'Bridge Section',tall:false},
 {id:'bridge_rob', name:'Bardhaman Cable ROB',   sub:'188.4m · 3-Leg Pylon P1',  road:'nh116a_bridge',     s:550, x:28,  z:-16,  zone:'Bridge Section',tall:true},
 {id:'badshahi',   name:'Badshahi Underpass',    sub:'1-Way Ground Under 6-Way', road:'badshahi_east',     s:398, x:-95, z:56,   zone:'Bridge Section',tall:false},
 {id:'cargo',      name:'Cargo Section (50×50)', sub:'North of ROB · Ground',    road:'nh116a_upper_loop', s:305, x:52,  z:-125, zone:'Bridge Section',tall:false},
 {id:'teardrop',   name:'116A Teardrop Loop',    sub:'1-Way DN → UP (R=66m)',    road:'nh116a_teardrop',   s:360, x:338, z:32,   zone:'Bridge Section',tall:false},
 {id:'kalna',      name:'Kalna Road (SE ↔ Cargo)',sub:'Wow Biriyani → Kalna',    road:'kalna_outer',       s:660, x:318, z:155,  zone:'Bridge Section',tall:false},
 {id:'wowbiryani', name:'Wow Biriyani (Stop)',   sub:'NH 116A North Terminus',   road:'nh116a_bridge',     s:1080,x:132, z:-458, zone:'Bridge Section',tall:false},
 {id:'station',    name:'Barddhaman Jn Station', sub:'Eastern Rly · PF 1–8',     road:'station_road',      s:66,  x:-13, z:114,  zone:'Station Section',tall:true},
 {id:'spandan',    name:'Spandan Ground',        sub:'BB Ghosh Rd · West Town',  road:'bb_ghosh_road',     s:340, x:-405,z:355,  zone:'West Burdwan',tall:false},
 {id:'nababhat',   name:'Nababhat / Zoo Jct',    sub:'GT Rd NW × NH 19',         road:'gt_road_nw_ext',    s:490, x:-830,z:-370, zone:'North Burdwan',tall:false},
 {id:'nh19_katwa', name:'NH 19 Katwa Crossing',  sub:'Durgapur Expy × NH 116A',  road:'nh19_bypass',       s:1010,x:220, z:-745, zone:'NH 19 Corridor',tall:false},
 {id:'alisha',     name:'Alisha Bypass Jct',     sub:'NH 19 × Kalna × GT South', road:'nh19_bypass',       s:2580,x:520, z:680,  zone:'East Burdwan',tall:false},
 {id:'town_south', name:'Burdwan Town South',    sub:'GT Road South Arterial',   road:'gt_road_south',     s:580, x:180, z:825,  zone:'South Burdwan',tall:false}
])

export const BRIDGE_DESTINATIONS=Object.freeze({
 garage:     {label:'Garage (Bay 01 · Rough Link)',    road:'garage',             s:0,    lane:-3.8},
 bridge:     {label:'Bardhaman Cable-Stayed Bridge',   road:'nh116a_bridge',      s:440,  lane:-6.2},
 junction6:  {label:'6-Way Elevated Roundabout',       road:'nh116a_bridge',      s:365,  lane:-6.0},
 badshahi:   {label:'Badshahi Road Underpass',         road:'badshahi_east',      s:338,  lane:0},
 teardrop:   {label:'116A Teardrop Loop (DN → UP)',    road:'nh116a_teardrop',    s:220,  lane:0},
 kalna:      {label:'Kalna Road (Wow Biriyani → Kalna)',road:'kalna_outer',       s:280,  lane:0},
 cargo:      {label:'Cargo Section (50×50 m Pad)',     road:'nh116a_upper_loop',  s:285,  lane:0},
 wowbiryani: {label:'Wow Biriyani (North Stop)',       road:'nh116a_bridge',      s:1055, lane:-3.0},
 station:    {label:'Barddhaman Junction Station',     road:'station_road',       s:48,   lane:0},
 nababhat:   {label:'Nababhat / Zoo (NH 19 West)',     road:'gt_road_nw_ext',     s:320,  lane:-3.2},
 nh19:       {label:'NH 19 Bypass (Katwa Crossing)',   road:'nh19_bypass',        s:1000, lane:-4.5},
 alisha:     {label:'Alisha Bypass (Kalna × GT South)',road:'kalna_road_south',   s:460,  lane:-2.5},
 spandan:    {label:'BB Ghosh Road (Spandan Ground)',  road:'bb_ghosh_road',      s:280,  lane:-2.5}
})

// Even-chord (~16 m) line & circular-arc control-point builders so Catmull-Rom never overshoots at tangent transitions!
const linePts=(p0,p1,step=16,skipFirst=false)=>{
 const dist=hypot(p1[0]-p0[0],p1[1]-p0[1]),n=max(1,Math.round(dist/step)),out=[]
 for(let k=skipFirst?1:0;k<=n;k++)out.push([+(p0[0]+(p1[0]-p0[0])*(k/n)).toFixed(2),+(p0[1]+(p1[1]-p0[1])*(k/n)).toFixed(2)])
 return out
}
const arcPts=(cx,cz,R,deg0,deg1,step=16,skipFirst=false)=>{
 const n=max(2,Math.round(abs((deg1-deg0)*pi/180)*R/step)),out=[]
 for(let k=skipFirst?1:0;k<=n;k++){
  const a=(deg0+(deg1-deg0)*(k/n))*pi/180
  out.push([+(cx+R*cos(a)).toFixed(2),+(cz+R*sin(a)).toFixed(2)])
 }
 return out
}

export function createBardhamanBridgeRoads(buildSpline){
 // Exact G1-tangent circular arc geometry matching the real Bajepratappur satellite interchange (all radii >= 45 m!):
 //   - T1 pushed past CP2 (d=218 m) so Teardrop merges cleanly PAST CP2 footpath with zero barrier conflict!
 //   - Arc 1 (C1, R1=62 m) -> 18 m inflection -> Circle C2 (R2=58 m) -> NNE Wow Biriyani
 //   - Upper Loop (R2=58 m) splits cleanly at C2 +188 deg (only 10 m before BR exits NNE -> zero overlapping double textures!)
 //   - Straight SE Boulevard (278 m) -> Circle C3 (R3=66 m Round Pond) -> Arc 4 (R4=73 m) merging at 0 deg past CP2!
 const T1=brPt(218,0),R1=62
 const C1=[T1[0]-R1*.5,T1[1]-R1*UX]
 const angInf=-62*pi/180
 const INF0=[C1[0]+R1*cos(angInf),C1[1]+R1*sin(angInf)]
 const INF1=[INF0[0]+18*sin(angInf),INF0[1]-18*cos(angInf)]
 const R2=58
 const C2=[INF1[0]+R2*cos(angInf),INF1[1]+R2*sin(angInf)]

 const angBlvd=-35*pi/180
 const B0=[C2[0]+R2*cos(angBlvd),C2[1]+R2*sin(angBlvd)]
 const dirSE=[cos(55*pi/180),sin(55*pi/180)]
 const B1=[B0[0]+278*dirSE[0],B0[1]+278*dirSE[1]]
 const R3=66
 const C3=[B1[0]-R3*cos(angBlvd),B1[1]-R3*sin(angBlvd)]

 // Solve exact tangent Arc 4 merging tightly past CP2 (dm >= 195 m) at lat = +7.8 m (snug against narrowed east taper!)
 let bestErr=Infinity,dmBest=199,R4=73,T4=brPt(199,7.8),C4=[126,13]
 for(let dm=195;dm<=228;dm++){
  const t4=brPt(dm,7.8)
  for(let r4x=540;r4x<=820;r4x+=2){
   const r4=r4x*.1,c4x=t4[0]+r4*.5,c4z=t4[1]+r4*UX
   const e=abs(hypot(c4x-C3[0],c4z-C3[1])-(R3+r4))
   if(e<bestErr){bestErr=e;dmBest=dm;R4=r4;T4=t4;C4=[c4x,c4z]}
  }
 }
 const deg34=((atan2(C4[1]-C3[1],C4[0]-C3[0])*180/pi)+360)%360
 const deg43=(deg34+180)%360

 const pC2Exit=arcPts(C2[0],C2[1],R2,198,198,16)[0]
 const dirNNE=[cos(-72*pi/180),sin(-72*pi/180)]
 const pWowEnd=[+(pC2Exit[0]+235*dirNNE[0]).toFixed(2),+(pC2Exit[1]+235*dirNNE[1]).toFixed(2)]

 // 1. Primary corridor: Divided South -> 6-Way Roundabout -> 26m Cable-Stayed ROB -> Arc 1 (R=62m) -> C2 West -> NNE Wow Biriyani
 const NH116A_BRIDGE=buildSpline({
  id:'nh116a_bridge',name:'Bardhaman 4-Lane Cable-Stayed ROB',kind:'bridge',width:BRIDGE_SPEC.carriagewayWidth,step:2,elevated:true,
  elev:s=>BRIDGE_SPEC.deckHeight*smoothstep(155,365,s)*(1-smoothstep(790,1020,s)),
  widthAt:s=>s<370?(20+6*smoothstep(245,370,s)):(s<=616?26:(26-13.5*smoothstep(616,672,s))),
  maxBank:.055,bankRange:[660,985],
  ctrl:[
   [-95,465],[-95,350],[-95,240],[-95,135],[-95,75],[-92,53],
   brPt(0),brPt(45),brPt(94.2),brPt(124.16),brPt(158),
   ...linePts(brPt(188.43),T1,16,false),
   ...arcPts(C1[0],C1[1],R1,60,-62,16,true),
   [+INF1[0].toFixed(2),+INF1[1].toFixed(2)],
   ...arcPts(C2[0],C2[1],R2,118,198,16,true),
   ...linePts(pC2Exit,pWowEnd,16,true)
  ]
 })

 // 2. GT Road NW Arm (16 m -> smoothly flares to 24 m entering 6-Way Elevated Roundabout!)
 const GT_ROAD_NW=buildSpline({
  id:'gt_road_nw',name:'GT Road NW (Bridge Approach)',kind:'bridge',width:16.0,step:2,elevated:true,
  elev:s=>BRIDGE_SPEC.deckHeight*smoothstep(55,260,s),
  widthAt:(s,len)=>16+8*smoothstep(len-105,len-36,s),
  ctrl:[
   [-405,-155],[-310,-112],[-215,-62],[-145,-4],[-112,30],[-92,53]
  ]
 })

 // Helper: sample tight parallel ground-road offset from GT Road / Bridge centerline
 const offPt=(rd,s,off)=>{const p=rd.sample(s,off);return [+p.x.toFixed(2),+p.z.toFixed(2)]}

 // 3a. Badshahi / GT Service Road West (1-Way NORTHBOUND ^, 8.5 m, y=0):
 //     Peels tangentially off West side of South GT Road -> hugs tight along West ramp wall -> sweeps around West of 6-Way -> hugs tight along SW of GT_NW -> merges flush at NW!
 const BADSHAHI_UNDERPASS=buildSpline({
  id:'badshahi_underpass',name:'Badshahi Road West (1-Way NB · Close to GT Rd)',kind:'arterial',width:8.5,step:2,elevated:false,oneWay:true,
  elev:()=>0,
  ctrl:[
   offPt(NH116A_BRIDGE,75,-5.6),offPt(NH116A_BRIDGE,112,-9.8),offPt(NH116A_BRIDGE,152,-14.8),
   offPt(NH116A_BRIDGE,210,-15.2),offPt(NH116A_BRIDGE,275,-16.8),offPt(NH116A_BRIDGE,330,-18.8),
   [-117,88],[-125,46],[-139,10],
   offPt(GT_ROAD_NW,250,14.2),offPt(GT_ROAD_NW,185,13.0),offPt(GT_ROAD_NW,120,12.9),
   offPt(GT_ROAD_NW,62,12.8),offPt(GT_ROAD_NW,30,8.2),offPt(GT_ROAD_NW,0,3.8)
  ]
 })

 // 3b. Badshahi / GT Underpass East (1-Way SOUTHBOUND >, 8.5 m, y=0):
 //     Peels tangentially off NE side of NW GT Road -> hugs tight along NE ramp wall -> passes DEAD CENTER UNDER 6-Way Roundabout Deck (-95, +56, y=0 under y=7.50m!) -> hugs tight along East wall of South ramp -> merges flush!
 const BADSHAHI_EAST=buildSpline({
  id:'badshahi_east',name:'Badshahi Road East (1-Way SB · Under 6-Way Deck)',kind:'arterial',width:8.5,step:2,elevated:false,oneWay:true,
  elev:()=>0,
  ctrl:[
   offPt(GT_ROAD_NW,0,-3.8),offPt(GT_ROAD_NW,30,-8.2),offPt(GT_ROAD_NW,62,-12.8),
   offPt(GT_ROAD_NW,125,-12.9),offPt(GT_ROAD_NW,190,-13.2),
   [-176,-56],[-132,-30],[-106,-4],[-98,24],[-95,56],[-86,94],
   offPt(NH116A_BRIDGE,330,18.2),offPt(NH116A_BRIDGE,275,16.8),offPt(NH116A_BRIDGE,210,15.2),
   offPt(NH116A_BRIDGE,152,14.8),offPt(NH116A_BRIDGE,112,9.8),offPt(NH116A_BRIDGE,75,5.6)
  ]
 })

 // 4. Upper Loop Down-Ramp (TRUE R=58 m CIRCULAR LOOP, 8.5 m 1-way UP -> DN):
 //    Splits cleanly off nh116a_bridge at C2 +188 deg (only 10 m before BR exits straight NNE — zero double-texture overlap!)
 //    -> descends smoothly clockwise around C2 to ground y=0 at B0 -> continues straight SW under Arc 1 (y=7.50 m!) flush into Cargo Pad!
 const pUL0=arcPts(C2[0],C2[1],R2,188,188,16)[0]
 let sUL0=866,bestULd=Infinity
 for(let i=0;i<NH116A_BRIDGE.count;i++){
  const d=hypot(NH116A_BRIDGE.xs[i]-pUL0[0],NH116A_BRIDGE.zs[i]-pUL0[1])
  if(d<bestULd){bestULd=d;sUL0=NH116A_BRIDGE.ss[i]}
 }
 const pC2SE=arcPts(C2[0],C2[1],R2,420,420,16)[0]
 const pCargoGate=[+(pC2SE[0]-86*UX).toFixed(2),+(pC2SE[1]-86*UZ).toFixed(2)]
 const sULB0=abs((325-188)*pi/180)*R2
 const yUL42=NH116A_BRIDGE.sample(sUL0+42,0).y
 const NH116A_UPPER_LOOP=buildSpline({
  id:'nh116a_upper_loop',name:'116A Bridge-to-Cargo Loop (1-Way UP→DN)',kind:'bridge',width:8.5,step:2,elevated:true,oneWay:true,
  elev:s=>s<=42?NH116A_BRIDGE.sample(sUL0+s,0).y:yUL42*(1-smoothstep(42,sULB0-18,s)),
  maxBank:.070,maxBankAt:s=>.055+.015*smoothstep(38,72,s),bankRange:[-40,sULB0-20],
  ctrl:[
   ...arcPts(C2[0],C2[1],R2,188,420,16,false),
   ...linePts(pC2SE,pCargoGate,16,true)
  ]
 })

 // 5. Eastern Teardrop Loop (NARROWED 8.5 m 1-way DN -> UP — shares flat B0->B1->C3(+22 deg) road with Kalna Road,
 //    then climbs smoothly around Round Pond & merges cleanly into bridge past CP2!)
 const sTearClimb=372
 const sTearT4=278+abs((deg34+35)*pi/180)*R3+abs((deg43-240)*pi/180)*R4
 const NH116A_TEARDROP=buildSpline({
  id:'nh116a_teardrop',name:'116A Eastern Teardrop (1-Way DN→UP)',kind:'bridge',width:8.5,step:2,elevated:true,oneWay:true,
  elev:s=>BRIDGE_SPEC.deckHeight*smoothstep(sTearClimb,sTearT4-24,s),
  maxBank:.072,bankRange:[sTearClimb+8,sTearT4-18],
  ctrl:[
   ...linePts(B0,B1,16,false),
   ...arcPts(C3[0],C3[1],R3,-35,deg34,16,true),
   ...arcPts(C4[0],C4[1],R4,deg43,240,16,true),
   brPt(dmBest-14,7.0),
   brPt(dmBest-28,6.2)
  ]
 })

 // 6. Kalna Road from Wow Biriyani -> SHARED narrowed B0..B1 boulevard -> peels South off Round Pond East -> South Kalna!
 const Rkn2=160,CKN2=[B0[0]+Rkn2*cos(angBlvd),B0[1]+Rkn2*sin(angBlvd)]
 const pKn2Start=arcPts(CKN2[0],CKN2[1],Rkn2,186,145,16)[0]
 const a22=22*pi/180,CKS2=[C3[0]+(R3+95)*cos(a22),C3[1]+(R3+95)*sin(a22)]
 const pKs2End=arcPts(CKS2[0],CKS2[1],95,202,180,16).slice(-1)[0]
 const pK2South=[+pKs2End[0].toFixed(2),+(pKs2End[1]+145).toFixed(2)]

 const KALNA_OUTER=buildSpline({
  id:'kalna_outer',name:'Kalna Road (Wow Biriyani → Kalna · 1-Way SE)',kind:'arterial',width:8.5,step:2,elevated:false,oneWay:true,
  elev:()=>0,
  ctrl:[
   ...linePts(pWowEnd,pKn2Start,16,false),
   ...arcPts(CKN2[0],CKN2[1],Rkn2,186,145,16,true),
   ...linePts(B0,B1,16,true),
   ...arcPts(C3[0],C3[1],R3,-35,22,16,true),
   ...arcPts(CKS2[0],CKS2[1],95,202,180,16,true),
   ...linePts(pKs2End,pK2South,16,true)
  ]
 })

 // 7. Kalna-to-Cargo Connector (terminates flush at Cargo Pad East gate!)
 const KALNA_CARGO=buildSpline({
  id:'kalna_cargo',name:'Kalna Road → Cargo Section (1-Way NW)',kind:'arterial',width:8.0,step:2,elevated:false,oneWay:true,
  elev:()=>0,
  ctrl:[
   [+(pK2South[0]-8).toFixed(2),pK2South[1]],
   [292,162],[232,126],[172,86],[120,32],[68,-34],[66,-76],[66.7,-101.5]
  ]
 })

 // 8. Kalna Link Road (Cargo Pad East gate -> straight SE under bridge/teardrop neck -> South Kalna!)
 const KALNA_LINK=buildSpline({
  id:'kalna_link',name:'Kalna Link Road (Cargo → South Kalna · 1-Way SE)',kind:'arterial',width:8.5,step:2,elevated:false,oneWay:true,
  elev:()=>0,
  ctrl:[
   [72.2,-111],[96,-82],[118,-52],[152,-4],[194,46],[248,94],[304,128],[325,168]
  ]
 })

 // 9. Barddhaman Junction Station Approach Road (from Badshahi East -> dead center through Welcome Gantry -> Shifted Station Forecourt!)
 const STATION_ROAD=buildSpline({
  id:'station_road',name:'Barddhaman Junction Station Forecourt Road',kind:'arterial',width:9.0,step:2,elevated:false,oneWay:false,
  elev:()=>0,
  ctrl:[
   offPt(BADSHAHI_EAST,520,0),[-70,154],[-56,138.5],brPt(-5.2,92),brPt(2.0,92)
  ]
 })

 // 10-15. Remaining Burdwan Arterial Road Network (closes every open road into a complete ~6.5 km drivable city loop!)
 const GT_ROAD_SOUTH=buildSpline({
  id:'gt_road_south',name:'GT Road South (Burdwan Town → Alisha Bypass)',kind:'arterial',width:14.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-95,465],[-112,535],[-152,615],[-162,710],[-100,800],[45,840],[215,825],[385,770],[520,680]
  ]
 })
 const BB_GHOSH_ROAD=buildSpline({
  id:'bb_ghosh_road',name:'BB Ghosh Road (Spandan Ground → West Ring)',kind:'arterial',width:12.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-95,285],[-165,295],[-290,325],[-460,370],[-640,355],[-770,235],[-810,45],[-775,-145],[-680,-280]
  ]
 })
 const GT_ROAD_NW_EXT=buildSpline({
  id:'gt_road_nw_ext',name:'GT Road NW (Burdwan Zoo → Nababhat NH 19)',kind:'arterial',width:16.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-405,-155],[-530,-212],[-680,-280],[-830,-370],[-880,-520],[-740,-680]
  ]
 })
 const NH19_BYPASS=buildSpline({
  id:'nh19_bypass',name:'NH 19 Durgapur Expressway (Burdwan Northern & Eastern Ring)',kind:'highway',width:20.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-740,-680],[-480,-785],[-140,-825],[220,-745],[520,-610],[740,-380],[840,-70],[815,260],[695,520],[520,680]
  ]
 })
 const NH116A_NORTH_EXT=buildSpline({
  id:'nh116a_north_ext',name:'NH 116A North (Wow Biriyani → NH 19 Katwa Crossing)',kind:'arterial',width:13.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   pWowEnd,[162,-555],[190,-648],[220,-745]
  ]
 })
 const KALNA_ROAD_SOUTH=buildSpline({
  id:'kalna_road_south',name:'Kalna Road South (Loco Colony → Alisha Bypass)',kind:'arterial',width:12.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   pK2South,[345,315],[395,445],[460,570],[520,680]
  ]
 })

 return [
  NH116A_BRIDGE,
  GT_ROAD_NW,
  BADSHAHI_UNDERPASS,
  BADSHAHI_EAST,
  NH116A_TEARDROP,
  NH116A_UPPER_LOOP,
  KALNA_OUTER,
  KALNA_CARGO,
  KALNA_LINK,
  STATION_ROAD,
  GT_ROAD_SOUTH,
  BB_GHOSH_ROAD,
  GT_ROAD_NW_EXT,
  NH19_BYPASS,
  NH116A_NORTH_EXT,
  KALNA_ROAD_SOUTH
 ]
}

// Extrude continuous vertex-matched ribbon along spline samples supporting dynamic widths, banking & smooth tapered ends!
function extrudeRibbon(parent,rd,sList,rInFn,rOutFn,yBotFn,yTopFn,material,castShadow=true){
 if(sList.length<2)return null
 const rings=sList.map((s,idx)=>{
  const r1=typeof rInFn==='function'?rInFn(s):rInFn
  const r2=typeof rOutFn==='function'?rOutFn(s):rOutFn
  const rA=min(r1,r2),rB=max(r1,r2)
  const yb=typeof yBotFn==='function'?yBotFn(s,idx,sList.length):yBotFn
  const yt=typeof yTopFn==='function'?yTopFn(s,idx,sList.length):yTopFn
  const a=rd.sample(s,rA),c=rd.sample(s,rB)
  return [[a.x,a.y+yb,a.z],[c.x,c.y+yb,c.z],[c.x,c.y+yt,c.z],[a.x,a.y+yt,a.z]]
 })
 const pos=[]
 const pushTri=(u,v,w)=>pos.push(u[0],u[1],u[2],v[0],v[1],v[2],w[0],w[1],w[2])
 const pushQuad=(a0,a1,b1,b0)=>{pushTri(a0,a1,b1);pushTri(a0,b1,b0)}
 for(let i=0;i<rings.length-1;i++){
  const q0=rings[i],q1=rings[i+1]
  for(let e=0;e<4;e++){
   const en=(e+1)&3
   pushQuad(q0[e],q1[e],q1[en],q0[en])
  }
 }
 const f0=rings[0],fL=rings[rings.length-1]
 pushTri(f0[0],f0[1],f0[2]);pushTri(f0[0],f0[2],f0[3])
 pushTri(fL[0],fL[2],fL[1]);pushTri(fL[0],fL[3],fL[2])
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geo.computeVertexNormals()
 const o=mesh(parent,geo,material)
 o.castShadow=castShadow;o.receiveShadow=true
 return o
}

// Extrude a curved concrete parapet wall along an arbitrary 2D (x, z) polyline at elevation y0
function extrudeCurveWall(parent,ptsXZ,y0,halfThick,yBot,yTop,material,solids){
 if(ptsXZ.length<2)return null
 const rings=[]
 for(let i=0;i<ptsXZ.length;i++){
  const pPrev=ptsXZ[max(0,i-1)],pNext=ptsXZ[min(ptsXZ.length-1,i+1)]
  const dx=pNext[0]-pPrev[0],dz=pNext[1]-pPrev[1],len=max(1e-5,hypot(dx,dz))
  const nx=-dz/len,nz=dx/len
  const [x,z]=ptsXZ[i]
  const ax=x-nx*halfThick,az=z-nz*halfThick
  const bx=x+nx*halfThick,bz=z+nz*halfThick
  rings.push([[ax,y0+yBot,az],[bx,y0+yBot,bz],[bx,y0+yTop,bz],[ax,y0+yTop,az]])
 }
 const pos=[]
 const pushTri=(u,v,w)=>pos.push(u[0],u[1],u[2],v[0],v[1],v[2],w[0],w[1],w[2])
 const pushQuad=(a0,a1,b1,b0)=>{pushTri(a0,a1,b1);pushTri(a0,b1,b0)}
 for(let i=0;i<rings.length-1;i++){
  const q0=rings[i],q1=rings[i+1]
  for(let e=0;e<4;e++){
   const en=(e+1)&3
   pushQuad(q0[e],q1[e],q1[en],q0[en])
  }
 }
 const f0=rings[0],fL=rings[rings.length-1]
 pushTri(f0[0],f0[1],f0[2]);pushTri(f0[0],f0[2],f0[3])
 pushTri(fL[0],fL[2],fL[1]);pushTri(fL[0],fL[3],fL[2])
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geo.computeVertexNormals()
 const o=mesh(parent,geo,material)
 o.castShadow=true;o.receiveShadow=true
 if(solids){
  for(let i=0;i<ptsXZ.length-1;i++){
   const [x0,z0]=ptsXZ[i],[x1,z1]=ptsXZ[i+1]
   const dx=x1-x0,dz=z1-z0,len=hypot(dx,dz)
   if(len<.3)continue
   solids.addBox((x0+x1)*.5,(z0+z1)*.5,atan2(-dx,-dz),halfThick*.72,len*.5,y0-.05,yTop+.12,true)
  }
 }
 return o
}

function quadBezierPts(a,ctrl,c,steps=12){
 const out=[]
 for(let i=0;i<=steps;i++){
  const t=i/steps,u=1-t
  out.push([u*u*a[0]+2*u*t*ctrl[0]+t*t*c[0],u*u*a[1]+2*u*t*ctrl[1]+t*t*c[1]])
 }
 return out
}

export function buildBardhamanBridgeSection(root,{roadById,solids,streamer,b,tube,rod,batch,isRoadBlocked2D,isSameLevelRoadBlocked}){
 const bridge=roadById.nh116a_bridge
 const gtNw=roadById.gt_road_nw
 const teardrop=roadById.nh116a_teardrop
 const upperLoop=roadById.nh116a_upper_loop
 if(!bridge)return {setNightGlow(){}}

 const deckMat=mat(0x9aa2a8,.86,.04)
 const steelDeckMat=mat(0x4a5866,.46,.52)
 const barrierMat=mat(0xdce1e5,.78,.03)
 const walkMat=mat(0xb8bec2,.88,.02)
 const medianMat=mat(0xcfd5da,.80,.03)
 const brickPlazaMat=mat(0xa85642,.88,.02)
 const kerbWhite=0xedf0ea
 const kerbBlack=0x23272c
 const pylonWhite=0xedf1f4
 const pylonBlue=0x165b9c
 const cableWhite=0xe5eaee
 const steelDark=0x39444e
 const concretePier=0xb6bcc0
 const waterMat=mat(0x235f78,.18,.12,{envMapIntensity:1.15})

 const lampBulbs=[]

 // ============================================================================
 // 1. ICONIC ASYMMETRIC 3-LEG VERTICAL STEEL PYLON (P1) + 54 PARALLEL HARP CABLES
 // ============================================================================
 {
  const pP1=bridge.sample(BRIDGE_SPEC.sP1,0)
  const pylonG=group(root)
  pylonG.name='Bardhaman 3-Leg Portal Pylon P1'
  const pg=group(pylonG,pP1.x,0,pP1.z);pg.rotation.y=pP1.yaw
  const yDeck=pP1.y
  const H=BRIDGE_SPEC.pylonHeightAboveDeck
  const planes=BRIDGE_SPEC.cablePlanes

  const plinth=b(pg,concretePier,0,.55,0,33.2,1.1,5.6);plinth.userData.support=true
  for(const px of planes){
   const pierLeg=b(pg,concretePier,px,(yDeck-1.0)*.5+.25,0,2.8,yDeck-1.1,3.8)
   pierLeg.userData.support=true
  }
  const pierCap=b(pg,0x9ea5aa,0,yDeck-1.05,0,32.4,1.15,3.4);pierCap.userData.support=true

  const pylonGlowMat=mat(0x38bdf8,.22,.1,{emissive:0x1d8cf8,emissiveIntensity:.2})
  lampBulbs.push(pylonGlowMat)
  for(const px of planes){
   // Chamfered M50 concrete protective tower base pedestal + royal-blue stripe collar
   b(pg,0xc7cdd2,px,yDeck+1.1,0,2.4,2.2,3.3)
   b(pg,pylonBlue,px,yDeck+2.3,0,2.25,.35,2.9)
   // Lower & tapered upper vertical steel box tower leg with signature Bardhaman royal-blue vertical edge ribs
   b(pg,pylonWhite,px,yDeck+H*.28,0,2.15,H*.56,2.65)
   b(pg,pylonWhite,px,yDeck+H*.78,0,1.85,H*.44,2.30)
   for(const sz of both){
    b(pg,pylonBlue,px,yDeck+H*.5,sz*1.30,1.45,H-.8,.18)
    const ledStrip=mesh(pg,new T.BoxGeometry(.18,H-6,.10),pylonGlowMat,px,yDeck+H*.5+1,sz*1.40)
    ledStrip.userData.dynamic=true
   }
   // Visible steel stay-cable anchor saddle collars along the upper pylon shaft (yDeck+18..51 m)
   for(let k=1;k<=9;k++)b(pg,0x2a5680,px,yDeck+14.0+k*4.15,0,2.25,.58,2.75)
   // Stepped architectural royal-blue & white crown cap + lightning finial + red aviation beacon
   b(pg,pylonBlue,px,yDeck+H+.48,0,2.35,.96,2.85)
   b(pg,pylonWhite,px,yDeck+H+1.18,0,1.65,.48,2.05)
   const beaconMat=mat(0xff2b20,.25,.05,{emissive:0xff2b20,emissiveIntensity:2.2})
   const beacon=mesh(pg,new T.SphereGeometry(.38,10,8),beaconMat,px,yDeck+H+1.82,0)
   beacon.userData.dynamic=true
   lampBulbs.push(beaconMat)
  }

  // 3 Portal Cross-Tie Beams with diagonal corner haunch gussets joining all 3 legs
  for(const [tieH,bh,bd,col] of [
   [14.5,1.65,1.9,pylonWhite],
   [34.0,1.50,1.75,pylonWhite],
   [51.5,2.05,2.15,pylonBlue]
  ]){
   b(pg,col,0,yDeck+tieH,0,30.2,bh,bd)
   b(pg,pylonBlue,0,yDeck+tieH+bh*.5+.12,0,30.4,.22,bd+.15)
   for(const gx of [-12.6,-2.2,2.2,12.6]){
    const gus=b(pg,col,gx,yDeck+tieH-1.25,0,2.4,1.3,bd*.85)
    gus.rotation.z=(gx<0?-1:1)*(abs(gx)>6?.45:-.45)
   }
  }

  const toLoc=(wx,wy,wz)=>{
   const dx=wx-pP1.x,dzW=wz-pP1.z,c=cos(-pP1.yaw),s=sin(-pP1.yaw)
   return [dx*c+dzW*s,wy,-dx*s+dzW*c]
  }
  for(const px of planes){
   for(let k=1;k<=BRIDGE_SPEC.mainCablesPerPlane;k++){
    const dDeck=k*BRIDGE_SPEC.mainCableSpacing
    const hTower=yDeck+14.0+k*4.15
    const pAnc=bridge.sample(BRIDGE_SPEC.sP1-dDeck,px)
    const ancLoc=toLoc(pAnc.x,pAnc.y+.35,pAnc.z)
    rod(pg,cableWhite,[px,hTower,0],ancLoc,.095)
    const dx=px-ancLoc[0],dy=hTower-ancLoc[1],dz=0-ancLoc[2],len=hypot(dx,dy,dz)
    const slv=[ancLoc[0]+dx*(2.2/len),ancLoc[1]+dy*(2.2/len),ancLoc[2]+dz*(2.2/len)]
    rod(pg,pylonBlue,ancLoc,slv,.17)
   }
   for(let k=1;k<=BRIDGE_SPEC.backCablesPerPlane;k++){
    const dDeck=k*BRIDGE_SPEC.backCableSpacing
    const hTower=yDeck+14.0+k*4.15
    const pAnc=bridge.sample(BRIDGE_SPEC.sP1+dDeck,px)
    const ancLoc=toLoc(pAnc.x,pAnc.y+.35,pAnc.z)
    rod(pg,cableWhite,[px,hTower,0],ancLoc,.095)
    const dx=px-ancLoc[0],dy=hTower-ancLoc[1],dz=0-ancLoc[2],len=hypot(dx,dy,dz)
    const slv=[ancLoc[0]+dx*(2.2/len),ancLoc[1]+dy*(2.2/len),ancLoc[2]+dz*(2.2/len)]
    rod(pg,pylonBlue,ancLoc,slv,.17)
   }
  }

  for(const sEnd of [BRIDGE_SPEC.sCP1,BRIDGE_SPEC.sCP2]){
   const pe=bridge.sample(sEnd,0)
   const eg=group(pylonG,pe.x,0,pe.z);eg.rotation.y=pe.yaw
   for(const sx of [-12.8,0,12.8]){
    const col=b(eg,concretePier,sx,(pe.y-1.0)*.5,0,2.2,pe.y-1.0,2.4)
    col.userData.support=true
   }
   const cap=b(eg,0x9ea5aa,0,pe.y-1.0,0,31.2,1.0,2.8);cap.userData.support=true
  }

  // Steel-composite cross-girders, external blue-grey longitudinal box girders, web stiffeners & footpath cantilevers (CP1 -> P1)
  for(let s=BRIDGE_SPEC.sCP1+4;s<BRIDGE_SPEC.sP1-2;s+=4){
   const p=bridge.sample(s,0)
   const gg=group(pylonG,p.x,p.y-.52,p.z);gg.rotation.y=p.yaw
   const cg=b(gg,steelDark,0,0,0,31.2,.86,.34);cg.userData.deck=true
   for(const side of both){
    // External longitudinal steel web stiffener rib + cantilevered outer footpath bracket
    const rib=b(gg,pylonBlue,side*15.55,-.05,0,.32,1.12,.22);rib.userData.deck=true
    const brk=b(gg,steelDark,side*14.6,.12,0,2.2,.24,.26);brk.rotation.z=side*.22;brk.userData.deck=true
   }
  }
  // Steel finger-plate expansion joints at CP1 & CP2 + Overhead NH 116A Highway Portal Gantry at bridge entry!
  for(const sExp of [BRIDGE_SPEC.sCP1,BRIDGE_SPEC.sCP2]){
   const pe=bridge.sample(sExp,0)
   const eg=group(pylonG,pe.x,pe.y+.035,pe.z);eg.rotation.y=pe.yaw
   const plate=b(eg,0x2e353b,0,0,0,26.2,.02,.75);plate.userData.deck=true
  }
  {
   const pG=bridge.sample(BRIDGE_SPEC.sCP1+10,0)
   const gg=group(pylonG,pG.x,pG.y,pG.z);gg.rotation.y=pG.yaw
   for(const side of both)tube(gg,steelDark,side*13.6,3.7,0,.22,7.4,'y',8)
   b(gg,steelDark,0,7.25,0,27.6,.42,.42)
   const signM=canvas(512,96,c=>{
    c.fillStyle='#14539a';c.fillRect(0,0,512,96)
    c.strokeStyle='#ffffff';c.lineWidth=4;c.strokeRect(5,5,502,86)
    c.fillStyle='#ffffff';c.font='bold 34px Arial';c.textAlign='center';c.textBaseline='middle'
    c.fillText('NH 116A · BARDHAMAN CABLE-STAYED ROB',256,48,480)
   })
   signM.transparent=false;signM.depthWrite=true
   decal(gg,signM,0,7.25,.26,16.5,1.85,0)
   decal(gg,signM,0,7.25,-.26,16.5,1.85,pi)
  }

  solids.capture(pylonG)
  batch(pylonG)
  streamer.registerLandmark(pP1.x,pP1.z,pylonG,215)
 }

 // ============================================================================
 // 2. CONTINUOUS EXTRUDED DECKS, SEAMLESS PARAPETS, FOOTPATHS & ROAD-SAFE PIERS
 // ============================================================================
 const sJctSouth=376,sJctEne=438,sJctNw=gtNw?(gtNw.length-38):0
 const sULB0=abs((325-188)*pi/180)*58
 // Exact surgical gore openings verified to < 0.5 m — keeps continuous outer wall alongside cable-stayed span & eliminates walls poking into asphalt!
 const tearMergeOpen=s=>s>628&&s<653
 const ulSplitOpen=s=>s>890&&s<910
 const chunkLen=60,sampleStep=2
 const elevRoads=[
  [bridge,34],
  [gtNw,34],
  [teardrop,32],
  [upperLoop,32]
 ]
 for(const [rd,pierStep] of elevRoads){
  if(!rd)continue
  const isMainBridge=rd===bridge
  const halfWAt=s=>rd.halfWAt?rd.halfWAt(s):rd.halfW
  const nChunks=ceil(rd.length/chunkLen)
  for(let ci=0;ci<nChunks;ci++){
   const s0=ci*chunkLen,s1=min(rd.length,(ci+1)*chunkLen)
   const deckS=[]
   for(let s=s0;s<=s1+.01;s+=sampleStep){
    const sc=min(s1,s),p=rd.sample(sc,0)
    if(p.y>.12)deckS.push(sc)
   }
   if(deckS.length<2)continue

   const stripG=group(root)
   stripG.name=`BridgeStruct ${rd.id}_${ci}`
   const pMid=rd.sample((deckS[0]+deckS[deckS.length-1])*.5,0)

   // 2a. Solid concrete / steel-composite deck girder underside (clipped cleanly inside the wide 50 m roundabout!)
   const underMat=(isMainBridge&&pMid.s>=BRIDGE_SPEC.sCP1&&pMid.s<=BRIDGE_SPEC.sP1)?steelDeckMat:deckMat
   const underSpans=[]
   let uCur=[]
   for(const s of deckS){
    const insideJct=(isMainBridge&&s>sJctSouth+2&&s<sJctEne-2)||(rd===gtNw&&s>sJctNw+2)
    if(insideJct){if(uCur.length>=2)underSpans.push(uCur);uCur=[]}
    else uCur.push(s)
   }
   if(uCur.length>=2)underSpans.push(uCur)
   for(const uSp of underSpans){
    extrudeRibbon(
     stripG,rd,uSp,
     s=>-(isMainBridge&&s>=BRIDGE_SPEC.sCP1&&s<=BRIDGE_SPEC.sCP2?(BRIDGE_SPEC.deckWidthTotal*.5):(halfWAt(s)+.54)),
     s=> (isMainBridge&&s>=BRIDGE_SPEC.sCP1&&s<=BRIDGE_SPEC.sCP2?(BRIDGE_SPEC.deckWidthTotal*.5):(halfWAt(s)+.54)),
     isMainBridge?-1.00:-.94,
     s=>{
      if(isMainBridge)return -.03
      if(rd===teardrop&&s>rd.length-44)return -.26
      if(rd===upperLoop&&s<50)return -.26
      if(rd===gtNw&&s>sJctNw-4)return -.18
      return -.06
     },
     underMat,true
    )
   }

   // 2b. Sleek 2.1 m raised central concrete median with brick top & clean junction connection
   if(isMainBridge){
    const medSpans=[]
    let cur=[]
    for(const s of deckS){
     const hasMed=(s>=210&&s<=sJctSouth+2)||(s>=sJctEne-2&&s<=BRIDGE_SPEC.sCP2-2)
     if(hasMed)cur.push(s)
     else{if(cur.length>=2)medSpans.push(cur);cur=[]}
    }
    if(cur.length>=2)medSpans.push(cur)
    for(const sp of medSpans){
     const taperS=(sp[0]>=sJctEne-4&&sp[0]<=sJctEne+2)||(sp[0]>=208&&sp[0]<=214)
     const taperE=(sp[sp.length-1]>=sJctSouth-2&&sp[sp.length-1]<=sJctSouth+4)||(sp[sp.length-1]>=BRIDGE_SPEC.sCP2-4&&sp[sp.length-1]<=BRIDGE_SPEC.sCP2+2)
     extrudeRibbon(stripG,rd,sp,-1.02,1.02,-.04,(s,idx,len)=>{
      let h=.82
      if(taperS&&idx<4)h=.16+.66*(idx/4)
      if(taperE&&idx>len-5)h=.16+.66*((len-1-idx)/4)
      return h
     },medianMat,true)
     for(let k=0;k<sp.length-1;k+=2){
      const pa=rd.sample(sp[k],0),pb=rd.sample(sp[min(sp.length-1,k+2)],0)
      const dx=pb.x-pa.x,dz=pb.z-pa.z,len=hypot(dx,dz)
      if(len<.4)continue
      solids.addBox((pa.x+pb.x)*.5,(pa.z+pb.z)*.5,atan2(-dx,-dz),.96,len*.5,min(pa.y,pb.y)-.05,.90,true)
     }
    }
   }

   // 2c. Outer New Jersey crash barriers — FULL 0.98 m height into 6-way fillet walls (ZERO notch!) + clean wide gore openings!
   for(const side of both){
    const spans=[]
    let cur=[]
    for(const s of deckS){
     const hw=halfWAt(s)
     const rp=rd.sample(s,side*(hw+.32))
     const inJctArm=(isMainBridge&&s>sJctSouth+1&&s<sJctEne-1)||(rd===gtNw&&s>sJctNw+1)
     const inGore=(isMainBridge&&side>0&&(tearMergeOpen(s)||ulSplitOpen(s)))
      ||(rd===teardrop&&side>0&&s>rd.length-52)
      ||(rd===teardrop&&side<0&&s>rd.length-27)
      ||(rd===upperLoop&&side<0&&(s<45||s>sULB0-28))
      ||(rd===upperLoop&&side>0&&s<26)
     const openMouth=inJctArm||inGore
     if(openMouth){if(cur.length>=2)spans.push(cur);cur=[]}
     else cur.push(s)
    }
    if(cur.length>=2)spans.push(cur)
    for(const sp of spans){
     // Only taper at ground touchdown or free gore nose — NEVER taper where connecting to 6-way curved fillet wall!
     const atJctStart=(isMainBridge&&abs(sp[0]-sJctEne)<3)||(rd===gtNw&&abs(sp[0]-sJctNw)<3)
     const atJctEnd=(isMainBridge&&abs(sp[sp.length-1]-sJctSouth)<3)||(rd===gtNw&&abs(sp[sp.length-1]-sJctNw)<3)
     const startFree=!atJctStart&&(sp[0]>s0+.5||rd.sample(sp[0],0).y<.6)
     const endFree=!atJctEnd&&(sp[sp.length-1]<s1-.5||rd.sample(sp[sp.length-1],0).y<.6)
     extrudeRibbon(
      stripG,rd,sp,
      s=>side*(halfWAt(s)+.08),
      s=>side*(halfWAt(s)+.54),
      -.06,
      (s,idx,len)=>{
       let h=.98
       const pEnd=rd.sample(s,0)
       if(pEnd.y<.9)h=min(h,.22+.76*(pEnd.y/.9))
       if(startFree&&idx<3)h=min(h,.32+.66*(idx/3))
       if(endFree&&idx>len-4)h=min(h,.32+.66*((len-1-idx)/3))
       return h
      },
      barrierMat,true
     )
     for(let k=0;k<sp.length-1;k++){
      const sa=sp[k],sb=sp[k+1]
      const pa=rd.sample(sa,side*(halfWAt(sa)+.44)),pb=rd.sample(sb,side*(halfWAt(sb)+.44))
      const dx=pb.x-pa.x,dz=pb.z-pa.z,len=hypot(dx,dz)
      if(len<.3)continue
      solids.addBox((pa.x+pb.x)*.5,(pa.z+pb.z)*.5,atan2(-dx,-dz),.16,len*.5,min(pa.y,pb.y)-.05,1.10,true)
     }
     if(isMainBridge){
      const walkEnd=BRIDGE_SPEC.sCP2
      const walkS=sp.filter(s=>s>=BRIDGE_SPEC.sCP1&&s<=walkEnd)
      if(walkS.length>=2){
       extrudeRibbon(stripG,rd,walkS,s=>side*(halfWAt(s)+.54),s=>side*(halfWAt(s)+2.50),-.06,.24,walkMat,true)
       // Open white-and-blue tubular pedestrian hand-railing + vertical stanchions every 4 m
       extrudeRibbon(stripG,rd,walkS,s=>side*(halfWAt(s)+2.38),s=>side*(halfWAt(s)+2.50),1.16,1.28,mat(pylonBlue,.4,.5),false)
       extrudeRibbon(stripG,rd,walkS,s=>side*(halfWAt(s)+2.40),s=>side*(halfWAt(s)+2.48),.68,.76,barrierMat,false)
       for(let k=0;k<walkS.length;k+=2){
        const pw=rd.sample(walkS[k],side*(halfWAt(walkS[k])+2.44))
        const stPost=b(stripG,pylonWhite,pw.x,pw.y+.74,pw.z,.10,1.02,.10);stPost.userData.deck=true
       }
      }
     }
    }
   }

   // 2d. Road-safe concrete viaduct piers (skipped across 188.43 m cable-stayed span, 6-way junction & over any lower road!)
   const pierG=group(stripG)
   for(let s=ceil(max(60,s0)/pierStep)*pierStep;s<min(rd.length-35,s1);s+=pierStep){
    if(isMainBridge&&s>BRIDGE_SPEC.sCP1-12&&s<BRIDGE_SPEC.sCP2+12)continue
    if(isMainBridge&&s>sJctSouth-8&&s<sJctEne+8)continue
    const p=rd.sample(s,0)
    if(p.y<1.8)continue
    if(isRoadBlocked2D(p.x,p.z,4.5,rd.id))continue
    const wHere=rd.widthAt?rd.widthAt(s):rd.width
    const sg=group(pierG,p.x,0,p.z);sg.rotation.y=p.yaw
    const col=tube(sg,concretePier,0,(p.y-.95)*.5,0,.95,max(.4,p.y-.95),'y',10)
    col.userData.support=true
    const cap=b(sg,0x9ea5aa,0,p.y-.95,0,wHere-1.2,.9,1.9)
    cap.userData.support=true
   }
   if(pierG.children.length){solids.capture(pierG);batch(pierG)}
   else stripG.remove(pierG)

   // 2e. Central-median double-arm LED streetlamps along Cable-Stayed ROB & divided South ramp
   if(isMainBridge){
    const lampG=group(stripG)
    for(let s=ceil(max(220,s0)/36)*36;s<min(BRIDGE_SPEC.sCP2-12,s1);s+=36){
     if(s>sJctSouth-4&&s<sJctEne+4)continue
     if(abs(s-BRIDGE_SPEC.sP1)<14)continue
     const p=rd.sample(s,0)
     const lg=group(lampG,p.x,p.y+.82,p.z);lg.rotation.y=p.yaw
     tube(lg,steelDark,0,4.2,0,.11,8.4,'y',6)
     b(lg,steelDark,0,8.2,0,4.2,.14,.14)
     const bm=mat(0xfff4d6,.2,.05,{emissive:0xffe4a8,emissiveIntensity:.1})
     for(const side of both){
      const hd=mesh(lg,new T.BoxGeometry(.9,.16,.38),bm,side*1.85,8.08,0)
      hd.userData.dynamic=true
     }
     lampBulbs.push(bm)
    }
    if(lampG.children.length)batch(lampG)
    else stripG.remove(lampG)
   }

   streamer.registerRoadStrip(pMid.x,pMid.z,(deckS[deckS.length-1]-deckS[0])*.65+18,stripG)
  }
 }

 // ============================================================================
 // 2f. SPACIOUS 50 m DIAMETER 6-WAY "I LOVE BARDHAMAN" ELEVATED ROUNDABOUT
 //     - Outward-bowed true R=25.0 m roundabout rim (19.8 m wide circulating road!)
 //     - 0 deg G1-tangent-matched curved parapet walls fusing seamlessly into all 3 arms
 //     - Two concentric dashed circulating lane rings (r=10.4 m & r=16.0 m)
 //     - Grand "I ♥ BARDHAMAN" brick-apron central island + B/W kerbs + 13.5 m floodlight
 //     - Flush brick-and-kerb tapered splitter islands well clear of the circulating circle!
 // ============================================================================
 if(gtNw){
  const jg=group(root)
  jg.name='6-Way I Love Bardhaman Wide Roundabout'
  const yJ=BRIDGE_SPEC.deckHeight
  const JX=JUNCTION6_DECK.x,JZ=JUNCTION6_DECK.z,R_RIM=JUNCTION6_DECK.r
  const edgeAndFwd=(rd,s,side,extra=0)=>{
   const hw=(rd.halfWAt?rd.halfWAt(s):rd.halfW)+extra
   const p=rd.sample(s,side*hw)
   return {pt:[p.x,p.z],dir:[-sin(p.yaw),-cos(p.yaw)]}
  }
  // Smooth outward-convex roundabout wall (fills all 3 pinched waists cleanly with ZERO S-curve dip!)
  const buildConvexWall=(pA,pB,extraOut=0,steps=18)=>{
   const mx=(pA[0]+pB[0])*.5,mz=(pA[1]+pB[1])*.5
   const vx=mx-JX,vz=mz-JZ,vl=max(1e-5,hypot(vx,vz))
   const targetR=max(vl+2.0+extraOut,26.8+extraOut)
   const pMid=[JX+targetR*(vx/vl),JZ+targetR*(vz/vl)]
   const ctrl=[2*pMid[0]-mx,2*pMid[1]-mz]
   return quadBezierPts(pA,ctrl,pB,steps)
  }

  const makeWideRoundaboutShape=(outExtra=0)=>{
   const sR=edgeAndFwd(bridge,sJctSouth,+1,outExtra),sL=edgeAndFwd(bridge,sJctSouth,-1,outExtra)
   const eR=edgeAndFwd(bridge,sJctEne,+1,outExtra),eL=edgeAndFwd(bridge,sJctEne,-1,outExtra)
   const nL=edgeAndFwd(gtNw,sJctNw,-1,outExtra),nR=edgeAndFwd(gtNw,sJctNw,+1,outExtra)
   const ptsSE=buildConvexWall(sR.pt,eR.pt,outExtra)
   const ptsN=buildConvexWall(eL.pt,nL.pt,outExtra)
   const ptsW=buildConvexWall(nR.pt,sL.pt,outExtra)
   const all=[...ptsSE,...ptsN,...ptsW]
   const sh=new T.Shape()
   sh.moveTo(all[0][0],-all[0][1])
   for(let i=1;i<all.length;i++)sh.lineTo(all[i][0],-all[i][1])
   sh.closePath()
   return sh
  }

  // Seamless asphalt top deck using matching aggregate grain (world-metric UV tiling!)
  const topGeo=new T.ShapeGeometry(makeWideRoundaboutShape(.16),16)
  const posAttr=topGeo.attributes.position,uvAttr=new Float32Array(posAttr.count*2)
  for(let i=0;i<posAttr.count;i++){uvAttr[i*2]=posAttr.getX(i)/24;uvAttr[i*2+1]=posAttr.getY(i)/24}
  topGeo.setAttribute('uv',new T.BufferAttribute(uvAttr,2))
  const jAsphalt=root.userData.plainAsphaltMat||mat(0x4a4e53,.86,.04)
  const topMesh=mesh(jg,topGeo,jAsphalt,0,yJ+.033,0)
  topMesh.rotation.x=-pi/2;topMesh.receiveShadow=true;topMesh.userData.deck=true

  // Matching 1.0 m solid concrete underside
  const underGeo=new T.ExtrudeGeometry(makeWideRoundaboutShape(.54),{depth:1.0,bevelEnabled:false,curveSegments:16})
  const underMesh=mesh(jg,underGeo,deckMat,0,yJ-1.01,0)
  underMesh.rotation.x=-pi/2;underMesh.castShadow=true;underMesh.receiveShadow=true;underMesh.userData.deck=true

  // 3 continuous full-height 0.98 m smooth outward-convex roundabout parapet walls (zero inward pinch!)
  {
   const sR=edgeAndFwd(bridge,sJctSouth,+1,.32),sL=edgeAndFwd(bridge,sJctSouth,-1,.32)
   const eR=edgeAndFwd(bridge,sJctEne,+1,.32),eL=edgeAndFwd(bridge,sJctEne,-1,.32)
   const nL=edgeAndFwd(gtNw,sJctNw,-1,.32),nR=edgeAndFwd(gtNw,sJctNw,+1,.32)
   const wallSE=buildConvexWall(sR.pt,eR.pt,.32)
   const wallN=buildConvexWall(eL.pt,nL.pt,.32)
   const wallW=buildConvexWall(nR.pt,sL.pt,.32)
   for(const pts of [wallSE,wallN,wallW])extrudeCurveWall(jg,pts,yJ,.23,-.06,.98,barrierMat,solids)
  }

  // Painted thermoplastic road markings across the wide 50 m roundabout:
  // Two concentric dashed circulating lane rings (r=10.4 m & r=16.0 m -> 3 generous circulating lanes!) + yield bars at all 3 arms!
  const paintMat=mat(0xe8ebe3,.84,0)
  for(const [rRing,segs] of [[10.4,24],[16.0,32]]){
   for(let k=0;k<segs;k++){
    const a0=(k/segs)*2*pi,a1=((k+.52)/segs)*2*pi
    const mx=JX+rRing*cos((a0+a1)*.5),mz=JZ+rRing*sin((a0+a1)*.5)
    const dg=group(jg,mx,yJ+.042,mz);dg.rotation.y=-(a0+a1)*.5
    const dash=mesh(dg,new T.BoxGeometry(.26,.012,rRing*(a1-a0)),paintMat)
    dash.userData.deck=true
   }
  }
  // Crisp white yield/stop bars along all 3 arm entry seams
  for(const [rdArm,sArm] of [[bridge,sJctSouth+.5],[bridge,sJctEne-.5],[gtNw,sJctNw+.5]]){
   const pa=rdArm.sample(sArm,0),wa=rdArm.widthAt?rdArm.widthAt(sArm):rdArm.width
   const sg=group(jg,pa.x,yJ+.042,pa.z);sg.rotation.y=pa.yaw
   const bar=mesh(sg,new T.BoxGeometry(wa-1.2,.012,.52),paintMat);bar.userData.deck=true
   for(let x=-(wa*.5-2.2);x<=wa*.5-2.2;x+=1.8){
    const tick=mesh(sg,new T.BoxGeometry(.85,.012,.36),paintMat,x,0,.85);tick.userData.deck=true
   }
  }

  // GRAND CENTRAL "I ♥ BARDHAMAN" ROUNDABOUT ISLAND at (-92, +53):
  //   r=5.2 m mountable brick truck apron + r=4.2 m B/W kerb ring -> leaves 19.8 m of open circulating road all around!
  const islG=group(jg,JX,yJ,JZ)
  const apronRing=mesh(islG,new T.CylinderGeometry(5.15,5.35,.09,36),brickPlazaMat,0,.055,0)
  apronRing.receiveShadow=true;apronRing.userData.deck=true
  const kerbN=24
  for(let k=0;k<kerbN;k++){
   const ang=(k/kerbN)*2*pi
   const kg=group(islG,4.18*cos(ang),.24,4.18*sin(ang));kg.rotation.y=-ang
   const kb=b(kg,k%2===0?kerbWhite:kerbBlack,0,0,0,.32,.34,1.06)
   kb.userData.deck=true
  }
  const coreBase=mesh(islG,new T.CylinderGeometry(4.02,4.10,.38,32),brickPlazaMat,0,.22,0)
  coreBase.castShadow=true;coreBase.receiveShadow=true;coreBase.userData.deck=true
  const grassRing=mesh(islG,new T.CylinderGeometry(3.25,3.35,.12,28),mat(0x3a6b35,.92,0),0,.45,0)
  grassRing.receiveShadow=true;grassRing.userData.deck=true
  b(islG,0xeef1f3,0,.80,0,3.4,.62,1.35)
  b(islG,0xdce2e6,0,1.30,0,2.8,.44,.95)
  const signBoard=(g,text,x,y,z,w,h,angle,bg,ink)=>{
   const m=canvas(512,128,c=>{
    c.fillStyle=bg;c.fillRect(0,0,512,128);c.lineWidth=4;c.strokeStyle=ink;c.strokeRect(7,7,498,114)
    c.fillStyle=ink;c.font='bold 65px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(text,256,68,465)
   })
   m.transparent=false;m.depthWrite=true
   return decal(g,m,x,y,z,w,h,angle)
  }
  signBoard(islG,'I ♥ BARDHAMAN',0,2.14,.52,4.2,1.12,0,'#1b2a38','#ff4b5c')
  signBoard(islG,'I ♥ BARDHAMAN',0,2.14,-.52,4.2,1.12,pi,'#1b2a38','#ff4b5c')
  // Tall 13.5 m central high-mast floodlight
  tube(islG,steelDark,0,7.0,0,.17,13.2,'y',8)
  const crown=mesh(islG,new T.CylinderGeometry(1.05,.82,.30,12),mat(steelDark,.5,.4),0,13.5,0)
  crown.userData.deck=true
  const floodMat=mat(0xfff5db,.2,.05,{emissive:0xffe4a8,emissiveIntensity:.15})
  for(let k=0;k<4;k++){
   const ang=k*pi*.5
   const fl=mesh(islG,new T.BoxGeometry(.54,.20,.36),floodMat,.96*cos(ang),13.30,.96*sin(ang))
   fl.rotation.y=-ang;fl.userData.dynamic=true
  }
  lampBulbs.push(floodMat)
  solids.addBox(JX,JZ,0,2.05,2.05,yJ-.05,1.8,true)

  // Flush, low-profile painted/brick splitter chevrons at the 3 arm mouths (never overlapping the median ramp or choking the circle!)
  for(const [rdSp,sA,sB,hasCol] of [
   [bridge,sJctSouth+3,sJctSouth+11,true],
   [bridge,sJctEne-11,sJctEne-3,true]
  ]){
   const pA=rdSp.sample(sA,0),pB=rdSp.sample(sB,0)
   const mx=(pA.x+pB.x)*.5,mz=(pA.z+pB.z)*.5
   const dx=pB.x-pA.x,dz=pB.z-pA.z,len=hypot(dx,dz),yaw=atan2(-dx,-dz)
   const sg=group(jg,mx,yJ,mz);sg.rotation.y=yaw
   const islTop=b(sg,0xa85642,0,.10,0,1.7,.16,len);islTop.userData.deck=true
   for(const side of both){
    for(let k=0;k<4;k++){
     const kz=-len*.5+(k+.5)*(len/4)
     const kb=b(sg,k%2===0?kerbWhite:kerbBlack,side*.92,.11,kz,.20,.18,len/4-.06)
     kb.userData.deck=true
    }
   }
   if(hasCol)solids.addBox(mx,mz,yaw,.88,len*.45,yJ-.05,.45,true)
  }
  {
   const pNW=gtNw.sample(sJctNw+5,0)
   const ng=group(jg,pNW.x,yJ,pNW.z);ng.rotation.y=pNW.yaw
   const padNW=mesh(ng,new T.BoxGeometry(1.7,.10,9.5),brickPlazaMat,0,.07,0);padNW.userData.deck=true
   for(const side of both){
    const rim=mesh(ng,new T.BoxGeometry(.22,.12,9.6),paintMat,side*.92,.08,0);rim.userData.deck=true
   }
  }

  // Road-safe concrete portal piers supporting the expanded 50 m roundabout (strictly clear of Badshahi underpass!)
  const jPierG=group(jg)
  for(const [px,pz] of [[-74,72],[-74,28],[-108,72],[-108,32]]){
   if(!isRoadBlocked2D(px,pz,4.5,'nh116a_bridge')){
    const col=tube(jPierG,concretePier,px,(yJ-1.0)*.5,pz,1.1,yJ-1.0,'y',10)
    col.userData.support=true
   }
  }
  if(jPierG.children.length){solids.capture(jPierG);batch(jPierG)}
  else jg.remove(jPierG)

  streamer.registerLandmark(JX,JZ,jg,68)
 }

 // ============================================================================
 // 2g. ELEVATED V-NOSE BULLNOSE CAPS (185131 TEARDROP MERGE & 185243 UPPER SPLIT)
 //     + GROUND-LEVEL B0 Y-JUNCTION (185332 — CARGO SECTION vs 116A TEARDROP!)
 // ============================================================================
 {
  const paintMat=mat(0xe8ebe3,.84,0)
  const jAsphalt=root.userData.plainAsphaltMat||mat(0x4a4e53,.86,.04)
  const signBoard=(g,text,x,y,z,w,h,angle,bg,ink)=>{
   const m=canvas(512,128,c=>{
    c.fillStyle=bg;c.fillRect(0,0,512,128);c.lineWidth=4;c.strokeStyle=ink;c.strokeRect(7,7,498,114)
    c.fillStyle=ink;c.font='bold 54px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(text,256,68,470)
   })
   m.transparent=false;m.depthWrite=true
   return decal(g,m,x,y,z,w,h,angle)
  }

  // (i) V-Nose 1: Sculpted concrete bullnose cap sealing the Teardrop merge V-junction cleanly (`192333`)
  if(teardrop){
   const pB=bridge.sample(653,(bridge.halfWAt?bridge.halfWAt(653):bridge.halfW)+.32)
   const pT=teardrop.sample(teardrop.length-52,teardrop.halfW+.32)
   const vg=group(root,(pB.x+pT.x)*.5,min(pB.y,pT.y),(pB.z+pT.z)*.5)
   const nose=mesh(vg,new T.CylinderGeometry(.55,.68,.86,16),barrierMat,0,.43,0)
   nose.castShadow=true;nose.receiveShadow=true;nose.userData.deck=true
   const capYel=mesh(vg,new T.CylinderGeometry(.58,.58,.14,16),mat(0xf6c92c,.5,0),0,.88,0)
   capYel.userData.deck=true
   streamer.registerRoadStrip(pB.x,pB.z,16,vg)
  }

  // (ii) V-Nose 2: Sculpted concrete bullnose cap sealing the Upper Loop split V-junction cleanly (`192402`)
  if(upperLoop){
   const pB=bridge.sample(910,(bridge.halfWAt?bridge.halfWAt(910):bridge.halfW)+.32)
   const pU=upperLoop.sample(45,-upperLoop.halfW-.32)
   const vg=group(root,(pB.x+pU.x)*.5,min(pB.y,pU.y),(pB.z+pU.z)*.5)
   const nose=mesh(vg,new T.CylinderGeometry(.55,.68,.86,16),barrierMat,0,.43,0)
   nose.castShadow=true;nose.receiveShadow=true;nose.userData.deck=true
   const capYel=mesh(vg,new T.CylinderGeometry(.58,.58,.14,16),mat(0xf6c92c,.5,0),0,.88,0)
   capYel.userData.deck=true
   streamer.registerRoadStrip(pB.x,pB.z,16,vg)
  }

  // (iii) Proper Ground-Level Y-Junction at B0 (`185332.png`) where Upper Loop splits into Cargo Section (SW) & 116A Teardrop (SE)!
  if(upperLoop&&teardrop){
   const sB0=abs((325-188)*pi/180)*58 // exact ground touchdown arc length (~138.7 m)
   const sIn=sB0-12,sSw=sB0+36,sSe=36
   const ptXZ=(rd,s,off)=>{const p=rd.sample(s,off);return [p.x,p.z]}
   const poly=[]
   for(let k=0;k<=4;k++)poly.push(ptXZ(upperLoop,sIn+k*(sB0-sIn)/4,-4.4))
   for(let k=1;k<=6;k++)poly.push(ptXZ(teardrop,k*sSe/6,-4.4))
   poly.push(ptXZ(teardrop,sSe,4.4))
   const nT=ptXZ(teardrop,30,4.4),nU=ptXZ(upperLoop,sB0+30,-4.4)
   poly.push([(nT[0]+nU[0])*.5,(nT[1]+nU[1])*.5])
   poly.push(ptXZ(upperLoop,sSw,-4.4))
   poly.push(ptXZ(upperLoop,sSw,4.4))
   for(let k=1;k<=8;k++)poly.push(ptXZ(upperLoop,sSw-k*(sSw-sIn)/8,4.4))
   poly.reverse() // CCW in (x, -z) space for +Y top normal!

   const yg=group(root)
   yg.name='B0 Ground Y-Junction (Cargo vs 116A Teardrop)'
   const ySh=new T.Shape()
   ySh.moveTo(poly[0][0],-poly[0][1])
   for(let i=1;i<poly.length;i++)ySh.lineTo(poly[i][0],-poly[i][1])
   ySh.closePath()
   const yGeo=new T.ShapeGeometry(ySh,8)
   const pa=yGeo.attributes.position,uv=new Float32Array(pa.count*2)
   for(let i=0;i<pa.count;i++){uv[i*2]=pa.getX(i)/24;uv[i*2+1]=pa.getY(i)/24}
   yGeo.setAttribute('uv',new T.BufferAttribute(uv,2))
   const yMesh=mesh(yg,yGeo,jAsphalt,0,.028,0)
   yMesh.rotation.x=-pi/2;yMesh.receiveShadow=true;yMesh.userData.deck=true

   // Crisp white yield/entry guide bars across the 3 ground Y-junction mouths
   for(const [rdA,sA] of [[upperLoop,sIn+.5],[upperLoop,sSw-.5],[teardrop,sSe-.5]]){
    const p=rdA.sample(sA,0)
    const bg=group(yg,p.x,.034,p.z);bg.rotation.y=p.yaw
    const bar=mesh(bg,new T.BoxGeometry(7.6,.012,.42),paintMat);bar.userData.deck=true
   }

   // Raised triangular terracotta-brick & B/W kerb Y-splitter island nestled cleanly in the V-pocket (1.35 m+ clear of both lanes!)
   const tA1=ptXZ(teardrop,38,5.4),tA2=ptXZ(upperLoop,sB0+38,-5.4)
   const triA=[(tA1[0]+tA2[0])*.5,(tA1[1]+tA2[1])*.5]
   const triB=ptXZ(teardrop,58,5.6),triC=ptXZ(upperLoop,sB0+58,-5.6)
   const triSh=new T.Shape()
   triSh.moveTo(triA[0],-triA[1]);triSh.lineTo(triC[0],-triC[1]);triSh.lineTo(triB[0],-triB[1]);triSh.closePath()
   const triGeo=new T.ExtrudeGeometry(triSh,{depth:.24,bevelEnabled:false})
   const triMesh=mesh(yg,triGeo,brickPlazaMat,0,.02,0)
   triMesh.rotation.x=-pi/2;triMesh.castShadow=true;triMesh.receiveShadow=true;triMesh.userData.deck=true
   // B/W kerb trim along the 3 island edges
   for(const [e0,e1] of [[triA,triB],[triB,triC],[triC,triA]]){
    const dx=e1[0]-e0[0],dz=e1[1]-e0[1],len=hypot(dx,dz),nK=max(3,Math.round(len/2.2))
    const yaw=atan2(-dx,-dz)
    for(let k=0;k<nK;k++){
     const f=(k+.5)/nK
     const kg=group(yg,e0[0]+dx*f,.15,e0[1]+dz*f);kg.rotation.y=yaw
     const kb=b(kg,k%2===0?kerbWhite:kerbBlack,0,0,0,.26,.26,len/nK-.06);kb.userData.deck=true
    }
   }

   // Highway directional signpost & junction streetlamp standing inside the brick splitter island (facing approaching drivers!)
   const ix=(triA[0]+triB[0]+triC[0])/3,iz=(triA[1]+triB[1]+triC[1])/3
   const pIn=upperLoop.sample(sB0-4,0)
   const sg=group(yg,ix,0,iz);sg.rotation.y=pIn.yaw+pi
   for(const sx of [-1.8,1.8])tube(sg,steelDark,sx,2.2,0,.11,4.4,'y',8)
   signBoard(sg,'↙ CARGO (50×50)  |  ↘ 116A LOOP',0,3.8,.12,6.4,1.25,0,'#145a46','#fff')
   signBoard(sg,'↙ CARGO (50×50)  |  ↘ 116A LOOP',0,3.8,-.12,6.4,1.25,pi,'#145a46','#fff')
   // Twin overhead junction LED mast right behind the sign
   tube(sg,steelDark,0,4.6,-1.4,.13,9.2,'y',8)
   b(sg,steelDark,0,9.0,-1.4,4.2,.14,.14)
   const jLampMat=mat(0xfff4d6,.2,.05,{emissive:0xffe4a8,emissiveIntensity:.12})
   for(const side of both){
    const hd=mesh(sg,new T.BoxGeometry(.9,.16,.38),jLampMat,side*1.85,8.88,-1.4)
    hd.userData.dynamic=true
   }
   lampBulbs.push(jLampMat)
   solids.addBox(ix,iz,pIn.yaw,1.8,1.8,0,2.2,true)

   streamer.registerLandmark(ix,iz,yg,52)
  }
 }

 // ============================================================================
 // 3. 50 m x 50 m CARGO SECTION PAD + SEALED TEXTURED LOGISTICS WAREHOUSE & PONDS
 // ============================================================================
 {
  const cg=group(root,CARGO_PAD.x,0,CARGO_PAD.z);cg.rotation.y=CARGO_PAD.yaw
  const pad=b(cg,0x8c9094,0,.016,0,CARGO_PAD.halfW*2,.032,CARGO_PAD.halfL*2)
  pad.userData.deck=true
  // Crisp yellow boundary striping — cleanly open along East gate entry mouths so roads enter seamlessly without a protruding apron!
  const lnW=b(cg,0xf6c92c,-24.4,.036,0,.35,.012,49.2);lnW.userData.deck=true
  const lnN=b(cg,0xf6c92c,0,.036,-24.4,49.2,.012,.35);lnN.userData.deck=true
  const lnS=b(cg,0xf6c92c,0,.036,24.4,49.2,.012,.35);lnS.userData.deck=true
  const lnE1=b(cg,0xf6c92c,24.4,.036,-21.2,.35,.012,6.6);lnE1.userData.deck=true
  const lnE2=b(cg,0xf6c92c,24.4,.036,21.5,.35,.012,6.0);lnE2.userData.deck=true
  for(const bx of [-16,-8,0]){
   const bayLn=b(cg,0xe8ebe3,bx,.036,-19.5,.24,.012,10.5);bayLn.userData.deck=true
  }

  // Separate front (with 3 roller-shutter bay doors) & side/back (clean corrugated cladding, ZERO doors on sides/back/roof!)
  const makeWarehouseTex=(withDoors)=>canvas(512,256,(c,W,H)=>{
   c.fillStyle='#dfe4e8';c.fillRect(0,0,W,H)
   for(let x=0;x<W;x+=8){
    c.fillStyle=x%16===0?'rgba(40,55,70,0.12)':'rgba(255,255,255,0.16)'
    c.fillRect(x,0,4,H)
   }
   c.fillStyle='#1d4e89';c.fillRect(0,0,W,28);c.fillRect(0,H-54,W,54)
   c.fillStyle='#f59e0b';c.fillRect(0,H-58,W,6)
   if(withDoors){
    for(const dx of [64,210,356]){
     c.fillStyle='#f5b81d';c.fillRect(dx-6,H-134,104,134)
     c.fillStyle='#3c4650';c.fillRect(dx,H-128,92,128)
     c.fillStyle='#55626e'
     for(let ry=H-122;ry<H-4;ry+=10)c.fillRect(dx+3,ry,86,4)
    }
   }
  })
  const whFrontTex=makeWarehouseTex(true),whSideTex=makeWarehouseTex(false)
  whFrontTex.transparent=false;whFrontTex.depthWrite=true;whFrontTex.map.anisotropy=8
  whSideTex.transparent=false;whSideTex.depthWrite=true;whSideTex.map.anisotropy=8
  const whFrontMat=mat(0xffffff,.74,.18,{map:whFrontTex.map})
  const whSideMat=mat(0xffffff,.74,.18,{map:whSideTex.map})

  // Main Cargo Logistics Warehouse (`lx=-8, lz=-31.5`, 26x12x7.8 m): single-material body + flush front loading-bay wall (bake()-safe!)
  const wx=-8,wz=-31.5,ww=26,wd=12,wh=7.8
  const whBody=mesh(cg,new T.BoxGeometry(ww,wh,wd),whSideMat,wx,wh*.5,wz)
  whBody.castShadow=true;whBody.receiveShadow=true;whBody.userData.dynamic=true
  const whFrontWall=mesh(cg,new T.PlaneGeometry(ww,wh),whFrontMat,wx,wh*.5,wz+wd*.5+.03)
  whFrontWall.receiveShadow=true;whFrontWall.userData.dynamic=true
  // Sealed triangular gable end plates on East & West ends (ZERO hollow open triangle under roof!)
  const gableSh=new T.Shape()
  gableSh.moveTo(-wd*.5,0);gableSh.lineTo(wd*.5,0);gableSh.lineTo(0,1.52);gableSh.closePath()
  const gableGeo=new T.ExtrudeGeometry(gableSh,{depth:.36,bevelEnabled:false})
  for(const sx of both){
   const gp=mesh(cg,gableGeo,whSideMat,wx+sx*(ww*.5-.18),wh-.04,wz)
   gp.rotation.y=pi*.5;gp.castShadow=true;gp.receiveShadow=true;gp.userData.dynamic=true
  }
  // Raised concrete loading dock platform + overhanging cantilevered steel canopy facing South (+Z onto Cargo Pad)
  b(cg,0xa2a8ae,wx,.65,wz+wd*.5+1.1,ww,1.3,2.2)
  const can=b(cg,0x2a4d6e,wx,5.6,wz+wd*.5+2.2,ww+.8,.24,4.4);can.rotation.x=.12
  for(const sx of [-19,-11,-3,4])b(cg,0x23272c,sx,.75,wz+wd*.5+2.25,.55,.55,.26)
  // Seated sloped corrugated gable roof panels + solid ridge cap beam + exhaust vents
  for(const sz of both){
   const rf=b(cg,0x3c5266,wx,wh+.78,wz+sz*(wd*.26),ww+1.2,.24,wd*.56)
   rf.rotation.x=sz*.24
  }
  b(cg,0x293947,wx,wh+1.52,wz,ww+1.25,.28,.55) // ridge cap beam
  for(const vx of [-15,-8,-1])tube(cg,0x9aa2a8,vx,wh+1.92,wz,.50,.65,'y',10)

  // Textured 2-story Dispatch Office & Weighbridge Cabin on West side (`lx = -23.5, lz = -30.5`)
  const offTex=canvas(256,256,(c,W,H)=>{
   c.fillStyle='#e4e8ec';c.fillRect(0,0,W,H)
   c.fillStyle='#1d4e89';c.fillRect(0,0,W,26);c.fillRect(0,H-32,W,32)
   c.fillStyle='#f59e0b';c.fillRect(0,H-36,W,5)
   for(const wy of [48,142])for(const wx0 of [28,144]){
    c.fillStyle='#2b3f52';c.fillRect(wx0,wy,84,60)
    c.fillStyle='#6c9bb8';c.fillRect(wx0+5,wy+5,34,50);c.fillRect(wx0+45,wy+5,34,50)
   }
  })
  offTex.transparent=false;offTex.depthWrite=true;offTex.map.anisotropy=8
  const offMat=mat(0xffffff,.76,.10,{map:offTex.map})
  const offBox=mesh(cg,new T.BoxGeometry(5.0,6.8,9.0),offMat,-23.5,3.4,-30.5)
  offBox.castShadow=true;offBox.receiveShadow=true;offBox.userData.dynamic=true
  b(cg,0x1d4e89,-23.5,6.9,-30.5,5.4,.45,9.4)
  // Bold terminal fascia signboard ("HAUL CARGO SECTION · BAYS 01–03")
  const cSignM=canvas(512,96,c=>{
   c.fillStyle='#145a46';c.fillRect(0,0,512,96)
   c.strokeStyle='#f6c92c';c.lineWidth=5;c.strokeRect(5,5,502,86)
   c.fillStyle='#ffffff';c.font='bold 34px Arial';c.textAlign='center';c.textBaseline='middle'
   c.fillText('HAUL CARGO SECTION · BAYS 01–03',256,48,480)
  })
  cSignM.transparent=false;cSignM.depthWrite=true
  decal(cg,cSignM,wx,6.65,wz+wd*.5+.08,16.0,1.75,0)

  // Textured corrugated 20-ft steel shipping containers on clean concrete pad behind warehouse (no blocked doors!)
  const makeContainerMat=(hex)=>{
   const cm=canvas(256,128,(c,W,H)=>{
    c.fillStyle=hex;c.fillRect(0,0,W,H)
    for(let x=10;x<W-10;x+=10){
     c.fillStyle='rgba(0,0,0,0.22)';c.fillRect(x,8,4,H-16)
     c.fillStyle='rgba(255,255,255,0.14)';c.fillRect(x+4,8,3,H-16)
    }
    c.strokeStyle='rgba(20,24,28,0.55)';c.lineWidth=8;c.strokeRect(4,4,W-8,H-8)
    c.fillStyle='rgba(255,255,255,0.85)';c.font='bold 20px Arial';c.textAlign='center';c.fillText('HAUL FREIGHT',W*.5,H*.56)
   })
   cm.transparent=false;cm.depthWrite=true;cm.map.anisotropy=4
   return mat(0xffffff,.68,.26,{map:cm.map})
  }
  const cPad=b(cg,0x85898d,-16,.014,-40.2,16,.028,4.6);cPad.userData.deck=true
  for(const [cx,cy,cz,hex] of [[-19.5,1.32,-40.2,'#b83a28'],[-12.5,1.32,-40.2,'#1b5682'],[-16.0,3.94,-40.2,'#cc7614']]){
   const ct=mesh(cg,new T.BoxGeometry(6.1,2.6,2.45),makeContainerMat(hex),cx,cy,cz)
   ct.castShadow=true;ct.receiveShadow=true;ct.userData.dynamic=true
  }
  // Warm loading-bay dock floodlights (night glow enabled!)
  const dockGlowMat=mat(0xfff5dc,.2,.05,{emissive:0xffe4a8,emissiveIntensity:.14})
  for(const lx of [-15,-8,-1]){
   const fl=mesh(cg,new T.BoxGeometry(1.1,.16,.38),dockGlowMat,lx,5.32,wz+wd*.5+3.8)
   fl.userData.dynamic=true
  }
  lampBulbs.push(dockGlowMat)

  // Register solid collider for Cargo Warehouse + Dispatch Office in world space
  const cC=cos(CARGO_PAD.yaw),sC=sin(CARGO_PAD.yaw)
  const cwX=CARGO_PAD.x+wx*cC+wz*sC,cwZ=CARGO_PAD.z-wx*sC+wz*cC
  solids.addBox(cwX,cwZ,CARGO_PAD.yaw,ww*.5,wd*.5,0,wh+.5,false)
  const ofX=CARGO_PAD.x+(-23.5)*cC+(-30.5)*sC,ofZ=CARGO_PAD.z-(-23.5)*sC+(-30.5)*cC
  solids.addBox(ofX,ofZ,CARGO_PAD.yaw,2.6,4.6,0,7.0,false)

  batch(cg)
  streamer.registerLandmark(CARGO_PAD.x,CARGO_PAD.z,cg,85)
 }

 for(const pd of BRIDGE_PONDS){
  const pg=group(root,pd.x,-.06,pd.z)
  const disc=mesh(pg,new T.CylinderGeometry(pd.r,pd.r,.08,32),waterMat)
  disc.receiveShadow=true
  streamer.registerLandmark(pd.x,pd.z,pg,pd.r+20)
 }

 return {
  setNightGlow(sunAlpha=1){
   const glow=max(.08,min(2.6,(1-sunAlpha)*2.4))
   for(const m of lampBulbs)if(m.color.getHex()!==0xff2b20)m.emissiveIntensity=glow
  }
 }
}
