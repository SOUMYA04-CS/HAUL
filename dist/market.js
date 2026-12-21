import {T,group,mesh,tor,pi,both} from './parts.js'
import {board} from './land.js'

// The west pavement of GT Road, in metres. Storefronts and carts face +X.
const cream=0xfff0d1,ink=0x202930,wood=0x985632,light=0xe1bb76,iron=0x536773
const shops=[
 ['SITABHOG',0xa52a36,0xf0bf80,2],['BENGAL TEA',0x126a61,0xeee0b5,1],
 ['FRESH FRUIT',0x20634b,0xc5d495,0],['M I H I D A N A',0xca4420,0xf6b695,2],
 ['BASU CLOTH',0x28457c,0xadc9d5,1],['SPICE HOUSE',0x913341,0xf6ce89,0],
 ['RICE & DAL',0x367674,0xf2d7bb,1],['KOLKATA ROLLS',0xc43b28,0xcdcfc9,2],
 ['CHAI GHAR',0x145179,0xe7b38d,1]
]
const round=new T.IcosahedronGeometry(1,0)
const panels=Array.from({length:10},(_,i)=>new T.CylinderGeometry(.08,1.61,.58,2,1,true,i*pi/5,pi/5+.001))
export function market({block,b,tube,rod,paint,tree}){
 function oval(g,c,x,y,z,w,h=w,l=w){
  const o=mesh(g,round,paint(c),x,y,z);o.scale.set(w,h,l)
 }
 function fruit(g,i){
  const colors=[0xf79412,0x89b735,0xd43b25,0xf5cd38,0x4d883c]
  for(let j=-1;j<=1;j++){
   let x=.73*j
   b(g,wood,x,.99,0,.71,.17,1.17)
   for(let s of both)b(g,light,x,.995,s*.58,.69,.093,.036)
   for(let k=-1;k<=1;k++)for(let l=-2;l<=2;l++){
    const c=colors[(i+j+1)%5]
    oval(g,c,x+k*.209,1.11,l*.21,.118)
    if(!k&&Math.abs(l)<2)oval(g,c,x,1.28,l*.206,.118)
   }
  }
 }
 function tea(g){
  b(g,ink,-.56,1.01,0,.73,.22,.76)
  tube(g,0xbbc9cb,-.56,1.37,0,.3,.55,'y',12,.34)
  tube(g,iron,-.56,1.66,0,.36,.062,'y',12)
  tube(g,ink,-.56,1.73,0,.082,.095)
  rod(g,iron,[-.34,1.27,0],[-.04,1.55,0],.064)
  for(let j=0;j<3;j++)for(let k=0;k<3;k++){
   tube(g,0xc76a39,.35+j*.235,1.05,.4-k*.24,.095,.21,'y',9,.061)
  }
  for(let x of [.29,.72]){
   tube(g,0xe6b546,x,1.22,-.36,.19,.54,'y',10)
   tube(g,0xb22d22,x,1.5,-.36,.2,.07,'y',10)
  }
 }
 function seller(g,c){
  let skin=0xa8623f
  for(let s of both){
   b(g,ink,.25*s,.44,-1,.21,.86,.28)
   rod(g,c,[.27*s,1.41,-1],[.43*s,1.14,-.78],.099)
   rod(g,skin,[.43*s,1.14,-.78],[.36*s,1.21,-.48],.07)
  }
  tube(g,c,0,1.09,-1,.32,.75,'y',8,.275)
  tube(g,skin,0,1.51,-1,.107,.18)
  oval(g,skin,0,1.7,-1,.184,.228,.178)
  oval(g,ink,0,1.834,-1.04,.201,.124,.188)
  for(let s of both)oval(g,ink,.072*s,1.72,-.836,.021)
 }
 function thela(p,i,color){
  let g=group(p,i%2?1.03:-.73,.16,5.84)
  g.rotation.y=i%2?-.085:.09
  // Two full-size spoked wheels, axle, handles, stand, painted bed.
  tube(g,iron,0,.439,0,.053,1.65,'z',8)
  for(let s of both){
   let z=s*.731
   tor(g,paint(ink),0,.44,z,.402,.045,'z',20)
   tube(g,light,0,.44,z,.084,.11,'z',10)
   for(let j=0;j<6;j++){
    const x=.39*Math.cos(j*pi/6),y=.39*Math.sin(j*pi/6)
    rod(g,iron,[-x,.44-y,z],[x,.44+y,z],.012)
   }
   b(g,wood,1.49,.78,s*.52,1.26,.09,.095)
   b(g,wood,-.95,.4,s*.42,.082,.8,.092)
  }
  b(g,wood,0,.837,0,2.45,.154,1.38)
  b(g,color,0,.86,.707,2.48,.21,.041)
  for(let j=-2;j<=2;j++)b(g,cream,j*.5,.86,.737,.18,.072,.02)
  let hot=i%3===1
  if(hot)tea(g)
  else fruit(g,i)
  seller(g,i%2?0xefad47:0x43a39d)
  // Fabric parasol in alternating wedges.
  tube(g,iron,-.56,1.39,-.68,.042,2.78,'y',9)
  for(let j=0;j<10;j++)mesh(g,panels[j],paint(j%2?cream:color),-.56,2.62,-.68)
  tube(g,color,-.56,2.95,-.68,.09,.14,'y',8)
  board(g,hot?'CHAI   ₹10':i%3===0?'ORANGES':'MANGO',.78,1.87,-.61,1.25,.46,0,'#ffcf5d','#652715')
  b(g,wood,.76,1.33,-.67,.05,.86,.05)
 }
 for(let [i,[name,sign,wall,levels]] of shops.entries()){
  const d=5+i*10
  block(-18,-d,g=>{
   let p=group(g,-17,0,-d);p.rotation.y=pi/2
   b(p,0xb7b2a6,0,.049,0,10,.22,16)
   for(let j=0;j<10;j++)b(p,j%2?0x2773b5:cream,j-4.5,.14,7.85,1,.36,.31)
   b(p,wall,0,2+1.52*levels,-5.55,9.91,4+3.04*levels,11.1)
   let h=4+3.04*levels
   b(p,cream,0,h,-5.45,10,.25,11.68)
   b(p,wall,0,h+.33,.02,9.92,.6,.19)
   if(levels)tube(p,ink,2.69,h+.93,-3,1.12,1.86,'y',10)
   for(let k=0;k<levels;k++){
    let y=5.59+k*3.04
    for(let x of [-3.12,0,3.12]){
     b(p,cream,x,y,.061,2.18,2.12,.12)
     b(p,0x385060,x,y,.14,1.9,1.83,.07)
     b(p,iron,x,y,.19,.069,1.86,.041)
     b(p,cream,x,y+.99,.44,2.38,.115,.83)
    }
    b(p,cream,0,y-1.12,.58,9.18,.21,1.18)
    for(let j=0;j<3;j++)b(p,ink,0,y-.79+j*.29,1.1,9,.057,.058)
    for(let j=-6;j<=6;j++)b(p,ink,j*.74,y-.56,1.1,.055,1.1,.06)
   }
   b(p,ink,0,1.58,.05,9.46,2.9,.13)
   for(let x of [-4.6,0,4.6])b(p,wall,x,1.64,.25,.21,3,.51)
   for(let x of [-2.32,2.32]){
    for(let k=0;k<3;k++){
     b(p,wood,x,.68+.61*k,.52,4.23,.09,.76)
     for(let j=-3;j<=3;j++)b(p,[0xe0a651,0xe56737,0x78a988,0xffe1a1][(i+j+k+4)%4],x+.52*j,.92+.61*k,.58,.413,.4,.48)
    }
    b(p,sign,x,.63,1.47,4.25,.96,.83)
    b(p,cream,x,1.16,1.47,4.41,.12,.92)
    for(let j=-2;j<=2;j++)b(p,light,x+j*.73,1.34,1.48,.61,.32,.74)
   }
   b(p,sign,0,3.55,.24,9.76,1.04,.49)
   board(p,name,0,3.56,.51,7.81,.99,0,'#'+sign.toString(16))
   for(let j=0;j<16;j++){
    let x=(j-7.5)*.61,c=j%2?cream:sign
    b(p,c,x,2.76,1.65,.611,.102,2.77).rotation.x=.195
    b(p,c,x,2.39,3,.61,.28,.105)
   }
   if(i!==4&&i!==7)thela(p,i,[0xf45624,0x008374,0xed3741,0xffad16,0x204fac][i%5])
   else{
    tree(p,-2.85,5.1,6.2)
    for(let k=0;k<3;k++){
     b(p,wood,.96,.56+k*.72,5,1.69,.68,1.24)
     for(let j of [-1,1])b(p,light,.96,.56+k*.72+.21*j,5.65,1.71,.093,.07)
    }
   }
   if(i===0||i===5){
    tube(p,ink,-4.1,2.46,5,.089,4.92)
    board(p,'GT MARKET',-4.1,4.62,5.02,4.76,1.17,-pi/2,'#903224','#ffedb5')
   }
  },19)
 }
}
