import {pi,tau,both,mat,group,box,cyl,tor,line,path,panel,side,label,decal,canvas,black,rubber,iron,plastic,deep,rim,chrome,steel,white,lens,grille} from './parts.js'

const alloy=mat(0xabb1b7,.28,.54),bezel=mat(0x1c2026,.29,.52),guard=mat(0x393e45,.42,.38)
const lip=mat(0x6a1416,.4,.22), polished=mat(0xf1f6fa,.13,.64),shade=mat(0x485660,.25,.44)
const mirrorX=(s,xy)=>xy.map(([x,y])=>[s*x,y])
function inset(points,f){
 let mx=0,my=0
 for(let [x,y] of points){mx+=x/points.length;my+=y/points.length}
 return points.map(([x,y])=>[mx+(x-mx)*f,my+(y-my)*f])
}
function bolt(p,x,y,z,r=.012){
 cyl(p,black,x,y,z,r*1.44,.009,'z',12)
 cyl(p,alloy,x,y,z-.007,r,.012,'z',6)
 cyl(p,iron,x,y,z-.015,r*.43,.005,'z',6)
}
function plate(p,t,y,z){
 box(p,black,0,y,z,.496,.139,.029,.009)
 box(p,alloy,0,y,z-.015,.474,.124,.006)
 label(p,t.v?'WB 25 F 0411':'WB 23 K 6048',0,y,z-.021,.465,.117,pi,'#191a19','#ffc327','bold 89px Arial')
 for(let s of both)bolt(p,s*.222,y+.002,z-.023,.006)
}
function projector(p,m,x,y,z,r){
 cyl(p,bezel,x,y,z,r,.023,'z',24)
 tor(p,polished,x,y,z-.013,r*.903,.006,'z',22)
 cyl(p,alloy,x,y,z-.015,r*.827,.01,'z',20)
 cyl(p,shade,x,y,z-.021,r*.69,.009,'z',20)
 cyl(p,m,x,y,z-.026,r*.565,.012,'z',22,r*.64)
 tor(p,chrome,x,y,z-.031,r*.58,.0026,'z',18)
 box(p,lens,x+.009,y+r*.284,z-.034,r*.42,.006,.002)
}
function vent(p,points,z,m=lip){
 panel(p,m,points,z,.013,false,.006)
 let pts=inset(points,.949)
 panel(p,deep,pts,z-.012,.006,false,.004)
 let left=Math.min(...pts.map(a=>a[0])),right=Math.max(...pts.map(a=>a[0]))
 let y=pts.reduce((a,b)=>a+b[1]/pts.length,0)
 for(let i=left+.09;i<right-.081;i+=.059)box(p,black,i,y,z-.018,.012,.073,.006)
 box(p,iron,(left+right)/2,y-.009,z-.021,(right-left)*.74,.008,.007)
}
export function eicher(p,t){
 const m=t.paint
 // Swept body-coloured fairing with three upper vents and two split rows below.
 box(p,black,0,.465,.235,2.287,.133,.472,.029)
 box(p,m,0,.799,.226,2.382,.549,.476,.047)
 box(p,m,0,1.183,.266,2.434,.208,.554,.039)
 box(p,black,0,1.305,.279,2.196,.083,.37)
 box(p,bezel,0,1.065,.158,2.351,.033,.338,.011)
 for(let i=-4;i<=4;i++)box(p,iron,i*.186,1.31,.074,.035,.083,.077)
 for(let x of [-.562,0,.562]){
  let w=x===0?.333:.184
  vent(p,[[x-w,1.233],[x+w,1.233],[x+w-.017,1.136],[x+w-.041,1.12],[x-w+.044,1.12],[x-w+.02,1.139]],-.022)
 }
 panel(p,lip,[[-.792,1.044],[.792,1.044],[.728,.957],[-.728,.957]],-.023,.016)
 panel(p,polished,[[-.77,1.033],[.77,1.033],[.724,.966],[-.724,.966]],-.037,.011,false,.004)
 box(p,alloy,0,.976,-.045,1.438,.018,.011)
 for(let s of both){
  const sym=(xy)=>mirrorX(s,xy)
  vent(p,sym([[.196,.931],[.692,.931],[.61,.803],[.222,.803],[.187,.845]]),-.033)
  vent(p,sym([[.169,.736],[.568,.736],[.485,.602],[.222,.602],[.178,.656]]),-.03)
  box(p,m,s*.517,.773,-.029,.577,.041,.037,.009)
  for(let y of [.594,.751,.936])bolt(p,s*.133,y,-.043,.008)
  // Sealed headlamp cassette, mirrored reflector facets and amber corner strip.
  const xy=sym([[.744,.667],[.948,.961],[1.151,1.014],[1.156,.747],[1.093,.679]])
  panel(p,lip,xy,-.03,.048,false,.011)
  panel(p,black,inset(xy,.957),-.061,.018,false,.006)
  panel(p,polished,inset(xy,.88),-.078,.018,false,.004)
  panel(p,steel,inset(xy,.792),-.092,.008)
  for(let j=0;j<5;j++){
   let x=1.024+.022*j
   line(p,alloy,[x*s,.729,-.099],[(x+.016)*s,.936+.006*j,-.099],.004)
  }
  line(p,polished,[s*.815,.703,-.104],[s*.969,.925,-.104],.011)
  projector(p,t.headGlass,s*1.038,.865,-.113,.082)
  projector(p,t.headGlass,s*.931,.765,-.11,.052)
  let flash=t.flash[s]
  panel(p,flash,sym([[1.015,.709],[1.103,.725],[1.129,.754],[1.129,.795],[1.058,.781]]),-.113,.016,false,.004)
  for(let x of [1.069,1.094,1.115])box(p,flash,s*x,.754,-.127,.012,.04,.011)
  cyl(p,lip,s*1.064,.592,-.018,.098,.056,'z',32)
  cyl(p,black,s*1.064,.592,-.047,.085,.043,'z',32)
  projector(p,t.fogGlass,s*1.064,.592,-.075,.058)
  box(p,iron,s*.731,.455,-.003,.331,.037,.079,.01)
  for(let k=0;k<3;k++)box(p,black,s*(.635+.09*k),.454,-.044,.036,.018,.008)
  box(p,rubber,s*1.199,.997,.233,.038,.013,.427)
  box(p,flash,s*1.197,.85,.127,.033,.065,.152,.015)
 }
 box(p,m,0,.774,-.064,.287,.364,.047,.008)
 plate(p,t,.78,-.106)
}
export function volvo(p,t){
 const m=t.paint
 // Split impact beam, inset radiator, stepped stone guard and replaceable skid shoe.
 box(p,iron,0,.679,.314,2.478,.397,.618,.072)
 box(p,guard,0,1.011,.215,1.847,.492,.478,.061)
 panel(p,black,[[-.764,1.179],[.764,1.179],[.709,.923],[-.709,.923]],-.043,.036,false,.007)
 grille(p,0,1.04,-.067,1.374,.18)
 box(p,black,0,1.206,-.033,1.659,.117,.101,.023)
 box(p,steel,0,1.232,-.092,1.459,.027,.039,.009)
 box(p,iron,0,1.151,-.076,1.564,.069,.066,.013)
 for(let x of [-.694,-.242,.242,.694])box(p,plastic,x,1.039,-.081,.049,.223,.049,.012)
 for(let i=-4;i<=4;i++)box(p,black,i*.045,1.026,-.103,.009,.152,.018)
 // Build an actual opening through the lower guard instead of a solid fascia.
 let outline=[[-.962,.506],[-.932,.694],[-.76,.92],[-.684,.947],[.684,.947],[.76,.92],[.932,.694],[.962,.506],[.712,.485],[.613,.765],[-.613,.765],[-.712,.485]]
 panel(p,black,outline,-.11,.117,false,.015)
 panel(p,guard,inset(outline,.96),-.179,.022,false,.012)
 panel(p,deep,[[-.695,.519],[.695,.519],[.593,.76],[-.593,.76]],-.054,.028)
 grille(p,0,.645,-.076,1.163,.191)
 for(let x of [-.36,0,.36])box(p,iron,x,.639,-.089,.035,.202,.037)
 box(p,alloy,0,.491,-.124,1.383,.143,.208,.041)
 box(p,chrome,0,.547,-.212,1.292,.027,.055,.011)
 for(let j=-4;j<=4;j++)box(p,steel,j*.126,.461,-.23,.067,.008,.008)
 for(let s of both){
  let sym=pts=>mirrorX(s,pts)
  panel(p,m,sym([[.806,1.232],[1.185,1.337],[1.234,1.276],[1.226,.761],[.939,.686]]),.223,.362,false,.028)
  box(p,m,1.183*s,1.029,.33,.135,.488,.394,.028)
  box(p,guard,s*1.083,.614,.217,.354,.248,.63,.048)
  box(p,iron,s*1.077,.506,.133,.365,.065,.461,.018)
  let xy=sym([[.831,.712],[.974,1.19],[1.206,1.282],[1.181,.949],[1.244,.949],[1.218,.805],[1.139,.763]])
  panel(p,bezel,xy,.002,.161,false,.012)
  panel(p,chrome,inset(xy,.912),-.086,.016,false,.007)
  panel(p,black,inset(xy,.849),-.097,.012)
  panel(p,t.drl,sym([[.873,.753],[1.002,1.151],[1.052,1.174],[.952,.878],[1.197,.919],[1.165,.819]]),-.107,.014,false,.005)
  panel(p,alloy,sym([[1.017,.931],[1.085,1.162],[1.166,1.187],[1.146,.959]]),-.109,.008)
  for(let [x,y,r] of [[1.101,1.105,.056],[1.072,.987,.051]])projector(p,t.headGlass,s*x,y,-.125,r)
  panel(p,t.flash[s],sym([[.993,1.155],[1.006,1.188],[1.174,1.248],[1.172,1.203]]),-.142,.012,false,.003)
  // Steel lamp guards follow the actual edges of the FMX light cluster.
  path(p,bezel,[[s*.864,.773,-.177],[s*.991,1.208,-.177],[s*1.21,1.275,-.177],[s*1.216,.828,-.177],[s*.864,.773,-.177]],.013)
  for(let i=0;i<4;i++){
   let x=.898+i*.028,y=.864+i*.09
   line(p,iron,[s*x,y,-.184],[s*1.217,y+.054,-.184],.009)
  }
  box(p,black,s*1.08,.614,-.103,.227,.101,.028,.015)
  box(p,t.fogGlass,s*1.08,.615,-.123,.154,.058,.015,.008)
  for(let [x,y] of [[.47,.859],[.67,.85],[.777,.741],[.845,.582],[.578,.491]])bolt(p,s*x,y,-.202,y<.54?.018:.015)
  for(let j=0;j<2;j++)bolt(p,s*(1.18-j*.202),.673,-.1,.01)
  box(p,t.flash[s],s*1.252,1.147,.273,.02,.067,.166,.009)
 }
 plate(p,t,.855,-.218)
}
