// Section 3: Reconstructed Bardhaman Outer & Urban Road Network (60-70% scaled gameplay resemblance)
// Strictly connects ONLY to the outer ground-level endpoints of the preserved bridge & station network:
//   - NH 19 (AH1): Open NW -> West -> South -> East through-corridor (Isufabad -> Nababhat -> Kanchan Nagar -> Hotel RJ -> Ulhas -> East)
//   - Route 13 (GT Road): Distinct continuous urban spine (Nababhat -> Zoo / Khagragorh -> preserved gt_road_nw -> Khosbagan -> Curzon Gate -> Clock Tower -> Sripally -> Ulhas)
//   - SH 114: Independent NNW branch from Nababhat
//   - NH 116A South: Central Bardhaman -> NH 19 South -> open SSW exit (while North NH 116A stops cleanly at Wow Biryani — Option A)
//   - Kalna Road East: Independent eastern exit from Bajepratappur/Kalna approach + eastern city link to Sripally (NO artificial NH 19 ring!)
//   - Western urban roads: BB Ghosh Rd anchored cleanly at ground level on badshahi_underpass -> Spandan Ground -> Raiganj -> Kanchan Nagar (NH 19 West) + Raiganj-Central link

export const CITY_LANDMARKS=Object.freeze([
 {id:'isufabad',      name:'Isufabad (NH 19 NW)',     sub:'AH1 / NH 19 West Entry',    road:'nh19_corridor',       s:420,  x:-1660,z:-825, zone:'NH 19 West',       tall:false},
 {id:'nababhat',      name:'Nababhat Junction',       sub:'NH 19 × RT 13 × SH 114',    road:'nh19_corridor',       s:1080, x:-1080,z:-520, zone:'North-West Town',  tall:false},
 {id:'zoo',           name:'Bardhaman Zoo Park',      sub:'Route 13 · Khagragorh',     road:'route13_gt_nw',       s:210,  x:-590, z:-250, zone:'North-West Town',  tall:false},
 {id:'khagragorh',    name:'Khagragorh',              sub:'North of Route 13',         road:'route13_gt_nw',       s:420,  x:-775, z:-350, zone:'North-West Town',  tall:false},
 {id:'kanchan_nagar', name:'Kanchan Nagar',           sub:'NH 19 West × BB Ghosh Rd',  road:'nh19_corridor',       s:1860, x:-1030,z:240,  zone:'West Bardhaman',   tall:false},
 {id:'raiganj',       name:'Raiganj',                 sub:'BB Ghosh Rd · West Urban',  road:'bb_ghosh_road',       s:480,  x:-580, z:335,  zone:'West Bardhaman',   tall:false},
 {id:'spandan',       name:'Spandan Ground',          sub:'BB Ghosh Rd · Badshahi W',  road:'bb_ghosh_road',       s:155,  x:-260, z:292,  zone:'West Bardhaman',   tall:false},
 {id:'khosbagan',     name:'Khosbagan',               sub:'GT Road Central Corridor',  road:'gt_road_central',     s:165,  x:-148, z:615,  zone:'Central Bardhaman',tall:false},
 {id:'curzon_gate',   name:'Curzon Gate · Central',   sub:'Central Bardhaman × 116A S',road:'gt_road_central',     s:400,  x:-65,  z:825,  zone:'Central Bardhaman',tall:false},
 {id:'clock_tower',   name:'Clock Tower · Perbirhata',sub:'GT Road / Route 13 Core',   road:'gt_road_central',     s:545,  x:80,   z:860,  zone:'Central Bardhaman',tall:false},
 {id:'sripally',      name:'Sripally (Route 13 SE)',  sub:'Route 13 East Arterial',    road:'route13_sripally',    s:365,  x:430,  z:945,  zone:'South-East Town',  tall:false},
 {id:'nh116a_s_jct',  name:'NH 116A South × NH 19',   sub:'Hotel RJ · South Corridor', road:'nh19_corridor',       s:3065, x:-320, z:1160, zone:'NH 19 South',      tall:false},
 {id:'ulhas',         name:'Ulhas (NH 19 × RT 13)',   sub:'NH 19 East Corridor',       road:'nh19_corridor',       s:4420, x:980,  z:1060, zone:'NH 19 East',       tall:false},
 {id:'kalna_east',    name:'Kalna Road East',         sub:'Independent Eastern Exit',  road:'kalna_road_east',     s:820,  x:1120, z:335,  zone:'East Bardhaman',   tall:false}
])

export const CITY_DESTINATIONS=Object.freeze({
 nababhat:      {label:'Nababhat Junction (NH 19 × RT 13)', road:'route13_gt_nw',    s:710,  lane:-3.2},
 zoo:           {label:'Bardhaman Zoological Park (RT 13)', road:'route13_gt_nw',    s:210,  lane:-3.2},
 kanchan_nagar: {label:'Kanchan Nagar (NH 19 West)',        road:'nh19_corridor',    s:1860, lane:-4.5},
 raiganj:       {label:'Raiganj / BB Ghosh Road',           road:'bb_ghosh_road',    s:480,  lane:-2.5},
 khosbagan:     {label:'Khosbagan (GT Road Central)',       road:'gt_road_central',  s:165,  lane:-2.8},
 curzon_gate:   {label:'Curzon Gate · Central Bardhaman',   road:'gt_road_central',  s:395,  lane:-2.8},
 clock_tower:   {label:'Clock Tower · Perbirhata',          road:'route13_sripally', s:35,   lane:-2.8},
 sripally:      {label:'Sripally (Route 13 SE)',            road:'route13_sripally', s:365,  lane:-2.8},
 nh116a_south:  {label:'NH 116A South × NH 19 (Hotel RJ)',  road:'nh116a_south',     s:420,  lane:-2.8},
 ulhas:         {label:'Ulhas (NH 19 East × Route 13)',     road:'nh19_corridor',    s:4420, lane:-4.5},
 kalna_east:    {label:'Kalna Road East (Eastern Exit)',    road:'kalna_road_east',  s:820,  lane:-2.5}
})

// Damodar River approximate SW alignment for minimap/Big Map visual orientation
export const DAMODAR_RIVER_PTS=Object.freeze([
 [-2350,560],[-1850,740],[-1350,1040],[-880,1360],[-340,1620],[220,1740]
])

export function createBardhamanCityRoads(buildSpline,protectedById){
 const br=protectedById.nh116a_bridge
 const gtNw=protectedById.gt_road_nw
 const badW=protectedById.badshahi_underpass
 const kalOut=protectedById.kalna_outer

 const ptAt=(rd,s)=>{const p=rd.sample(s,0);return [+p.x.toFixed(2),+p.z.toFixed(2)]}
 const pBrSouth=ptAt(br,0)                     // (-95.0, +465.0)
 const pGtNwOuter=ptAt(gtNw,0)                 // (-405.0, -155.0)
 const pBadWestMid=ptAt(badW,130)              // (-110.14, +260.57) — strictly ground y=0, 4.6 m clear of bridge ramp wall!
 const pKalnaSouth=ptAt(kalOut,kalOut.length)  // (+325.41, +206.83)

 // 11. Open NH 19 / AH1 Through-Corridor (20 m 4-lane divided highway, y=0):
 //     Isufabad (NW) -> Nababhat -> West outskirts (Kanchan Nagar) -> South (NH 116A S / Hotel RJ) -> East (Ulhas -> open East exit)
 const NH19_CORRIDOR=buildSpline({
  id:'nh19_corridor',name:'NH 19 / AH1 Corridor (Isufabad → Nababhat → Ulhas)',kind:'highway',width:20.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-2050,-1020],[-1660,-825],[-1340,-660],[-1080,-520],
   [-1015,-270],[-1045,-10],[-1030,240],[-890,580],
   [-640,900],[-320,1160],[-60,1255],[260,1285],
   [620,1225],[980,1060],[1420,940],[1950,840]
  ]
 })

 // 12. Route 13 NW (GT Road NW Diagonal, 16 m, y=0):
 //     Continues preserved gt_road_nw (-405,-155) WNW past Bardhaman Zoo & Khagragorh -> Nababhat on NH 19
 const ROUTE13_GT_NW=buildSpline({
  id:'route13_gt_nw',name:'Route 13 · GT Road NW (Zoo → Nababhat)',kind:'arterial',width:16.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   pGtNwOuter,[-540,-222],[-690,-302],[-860,-396],[-1080,-520]
  ]
 })

 // 13. SH 114 Nababhat North Branch (12 m, y=0):
 //     Independent NNW route out of Nababhat (separate from NH 19 and Route 13)
 const SH114_NABABHAT=buildSpline({
  id:'sh114_nababhat',name:'SH 114 (Nababhat North)',kind:'arterial',width:12.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-1080,-520],[-1125,-720],[-1205,-960],[-1305,-1220]
  ]
 })

 // 14. Central GT Road (14 m, y=0):
 //     South Bridge (-95,+465, sweeping safely West of Garage Bay 01) -> Khosbagan -> Curzon Gate / Central -> Clock Tower / Perbirhata
 const GT_ROAD_CENTRAL=buildSpline({
  id:'gt_road_central',name:'GT Road Central (Khosbagan → Curzon Gate → Clock Tower)',kind:'arterial',width:14.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   pBrSouth,[-115,535],[-148,615],[-142,725],[-65,825],[80,860]
  ]
 })

 // 15. Route 13 SE (14 m, y=0):
 //     Clock Tower / Perbirhata -> Sripally -> Ulhas on NH 19 East
 const ROUTE13_SRIPALLY=buildSpline({
  id:'route13_sripally',name:'Route 13 SE (Clock Tower → Sripally → Ulhas)',kind:'arterial',width:14.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [80,860],[240,895],[430,945],[690,1010],[980,1060]
  ]
 })

 // 16. Southern NH 116A (14 m, y=0):
 //     Central Bardhaman / Curzon Gate -> intersects NH 19 South (Hotel RJ) -> open SSW exit
 const NH116A_SOUTH=buildSpline({
  id:'nh116a_south',name:'NH 116A South (Central Bardhaman → NH 19 South)',kind:'arterial',width:14.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-65,825],[-175,965],[-320,1160],[-415,1340],[-480,1500]
  ]
 })

 // 17. BB Ghosh Road / Western Urban Corridor (12 m, y=0):
 //     Clean ground-level branch off badshahi_underpass -> Spandan Ground -> Raiganj -> Kanchan Nagar on NH 19 West
 const BB_GHOSH_ROAD=buildSpline({
  id:'bb_ghosh_road',name:'BB Ghosh Road (Spandan Ground → Raiganj → Kanchan Nagar)',kind:'arterial',width:12.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   pBadWestMid,[-235,285],[-415,320],[-580,335],[-795,295],[-1030,240]
  ]
 })

 // 18. Raiganj–Central Local Connector (10 m, y=0):
 //     Truck-accessible urban diagonal linking Raiganj to Central Bardhaman / Khosbagan
 const RAIGANJ_CENTRAL_LINK=buildSpline({
  id:'raiganj_central_link',name:'Raiganj → Central Bardhaman Link',kind:'urban',width:10.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   [-580,335],[-450,485],[-310,625],[-142,725]
  ]
 })

 // 19. Independent Kalna Road East (12 m, y=0):
 //     Extends independently East from preserved kalna_outer (+325.4,+206.8) -> open eastern exit (NO connection to NH 19!)
 const KALNA_ROAD_EAST=buildSpline({
  id:'kalna_road_east',name:'Kalna Road East (Bajepratappur → Eastern Exit)',kind:'arterial',width:12.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   pKalnaSouth,[430,265],[680,315],[1060,335],[1520,330],[1960,320]
  ]
 })

 // 20. Eastern City Link (10 m, y=0):
 //     Connects Kalna approach south-southwest into Central Bardhaman / Sripally (Route 13) without touching NH 19
 const EASTERN_CITY_LINK=buildSpline({
  id:'eastern_city_link',name:'Eastern City Road (Kalna Approach → Sripally)',kind:'urban',width:10.0,step:2,elevated:false,
  elev:()=>0,
  ctrl:[
   pKalnaSouth,[338,340],[330,520],[295,710],[240,895]
  ]
 })

 return [
  NH19_CORRIDOR,
  ROUTE13_GT_NW,
  SH114_NABABHAT,
  GT_ROAD_CENTRAL,
  ROUTE13_SRIPALLY,
  NH116A_SOUTH,
  BB_GHOSH_ROAD,
  RAIGANJ_CENTRAL_LINK,
  KALNA_ROAD_EAST,
  EASTERN_CITY_LINK
 ]
}
