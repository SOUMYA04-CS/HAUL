import {group,pi,both} from './parts.js'
import {board,paving,sheet as pavement} from './land.js'
import {total} from './course.js'

// The outlying depot faces the city. The road joins the inner lane tangentially
// just before the market. Keep mesh, steering assistance and collisions together.
const X=-25.5,Z=190,laneX=-2.38,blend=110,step=.25
const clamp=u=>Math.max(0,Math.min(1,u))
function centre(z){
 let u=clamp(z/blend)
 return laneX+(X-laneX)*u*u*(3-2*u)
}
function slope(z){
 let u=clamp(z/blend)
 return (X-laneX)*6*u*(1-u)/blend
}
const lengths=[0]
for(let i=1;i<=Z/step;i++){
 const z=Z-i*step
 lengths.push(lengths[i-1]+Math.hypot(step,centre(z)-centre(z+step)))
}
export const exitLength=lengths.at(-1)
export function exitPose(distance){
 let z=Z-distance
 if(distance>=exitLength)z=exitLength-distance
 else if(z<blend){
  let lo=0,hi=lengths.length-1
  while(hi-lo>1){
   let mid=(lo+hi)>>1
   if(lengths[mid]<distance)lo=mid
   else hi=mid
  }
  z=Z-step*(lo+(distance-lengths[lo])/(lengths[hi]-lengths[lo]))
 }
 return {x:centre(z),z,yaw:Math.atan(slope(z))}
}
export function guide(t,ds){
 t.exitDistance+=ds
 Object.assign(t,exitPose(t.exitDistance))
 t.curve=t.z>0&&t.z<blend?(X-laneX)*6*(1-2*t.z/blend)/(blend**2*(1+slope(t.z)**2)**1.5):0
 t.radius=t.curve?1/Math.abs(t.curve):Infinity
 t.angle=Math.atan(t.curve*t.wheelbase)
 t.ay=t.curve*t.speed*t.speed
 if(t.exitDistance>=exitLength){t.guided=false;t.s=-t.z}
}
function local(x,z){return {u:x-X,f:Z-z}}
export function onApron(x,z){
 if(z<=0||z>Z+4)return false
 const u=Math.abs(x-centre(z))
 if(z>Z-12.5)return u<4.6
 if(z>Z-29)return u<8.3
 return u<4.75
}
const linkEnd=Z-32
export function onLinkRoad(x,z){
 return z>0&&z<=linkEnd+4&&Math.abs(x-centre(z))<5.6
}
export function inDepot(t){return t.z>Z-29&&t.z<Z+7&&Math.abs(t.x-X)<11}
export function yieldPoint(t){
 return t.x<0&&t.z<125&&t.z>8&&Math.abs(t.x-centre(t.z))<5?total-54:null
}

export function garageDistance(x,z){
 if(z<=0||z>Z+4||Math.abs(x-centre(z))>11)return null
 const idx=Math.min(lengths.length-1,Math.max(0,Math.round((Z-z)/step)))
 return Math.max(0,exitLength-lengths[idx])
}

// Rough rural link road (z = 158 down to z = 0) using the same pothole,
// boulder, washboard and offset-hump shaping style as the Rough road test track.
const {sin,cos,abs,max,min,PI,hypot,floor}=Math
const smooth=x=>(x=min(1,max(0,x)),x*x*(3-2*x))
const linkFeatures=[
 // Zone 1 (d=8..38): potholes across left and right wheel tracks
 [-1.1,10,.9,1.1,-.13],[1.05,13.5,.75,.95,-.095],[2.3,11.5,.5,.58,-.082],
 [.95,18,1.05,1.2,-.155],[-1.95,16.5,.55,.8,-.09],[-.9,21.5,.6,.9,-.1],
 [.05,24,.5,.62,-.07],[-1.25,27.5,1.15,.9,-.14],[1.2,28,.8,.95,-.108],
 [-.45,32,.95,1.15,-.085],[1.1,34.5,.95,1.25,-.135],[-2.1,36,.62,.82,-.122],
 // Zone 2 (d=40..70): boulders & rocky mounds
 [-1.05,41.5,.62,.72,.13],[2.2,42.5,.66,.84,.2],[.9,45.5,.76,.68,.15],
 [-.15,48,.45,.76,.098],[-1.15,50.5,.96,.94,.182],[1.15,53,.56,.74,.138],
 [1.05,56.5,.86,.94,.192],[-1.12,58.5,.74,.68,.12],[-2.35,60,.58,.62,.175],
 [-1.0,63.5,.55,.76,.14],[1.08,66,.6,.64,.11],[.1,68.5,.76,.88,.12],
 // Extra potholes before GT Road merge (d=108..119)
 [-1.1,110,.82,.9,-.115],[1.1,114,.85,.95,-.128],[-.2,118,.6,.74,-.088]
]
let lSeed=417
const lRnd=()=>((lSeed=Math.imul(lSeed,1664525)+1013904223>>>0)/4294967296)
for(let i=0;i<96;i++){
 let w=.22+lRnd()*.48
 linkFeatures.push([(lRnd()>.5?1:-1)*(3.65+lRnd()*.75),6+lRnd()*112,w,w*1.28,Math.min(.28,w*(.24+.32*lRnd()))])
}
for(let i=0;i<48;i++)linkFeatures.push([lRnd()*5.8-2.9,40+lRnd()*30,.13+.25*lRnd(),.13+.26*lRnd(),.032+.055*lRnd()])
const linkBins=Array.from({length:164},(_,i)=>linkFeatures.filter(a=>abs(i-3-a[1])<3))
function rawLinkHeight(u,d){
 if(d<=0||d>=linkEnd||abs(u)>=4.92)return 0
 const z=linkEnd-d,wx=centre(z)+u
 const gtClear=smooth((hypot(wx-78,z)-87.4)/6)
 if(gtClear<=0)return 0
 let h=.005*(sin(3*u+d*4.5)+.45*cos(u*10.7-d*5.9))*smooth(d/4)*gtClear
 // Zone 3 (d=71..94): washboard corrugations
 if(d>71&&d<94){
  let w=d-71
  h+=(.035+.008*sin(w*1.4))*sin(w*3.4+.038*w*w+.22*sin(u*1.7))*smooth(w*.7)*smooth((23-w)*.7)
 }
 // Zone 4 (d=94..118): offset speed humps (clear of GT Road merge)
 if(d>94&&d<118)for(let i=0;i<5;i++){
  let k=(d-97-i*4.4)/1.75
  if(abs(k)<1)h+=(i<3?.136:.168)*(.5+.5*cos(PI*k))*smooth((u*(i%2?1:-1)+.73)/1.4)*smooth(3.55-abs(u))
 }
 for(let [cu,cd,w,l,y] of linkBins[floor(d)+3]||[]){
  let a=(u-cu)/w,b=(d-cd)/l
  if(abs(a)>1.3||abs(b)>1.3)continue
  let j=sin(a*5+b*3+cu)*.057+.034*sin(b*10-a*3+cd)
  if(y<0){let r=hypot(a,b)+j;h+=y*smooth((1-r)*3.6)*(.82+.18*smooth(1-r))+.014*smooth((.116-abs(r-1.01))/.092)}
  else h=max(h,y*max(0,min(1-.21*abs(a+.42*b)+.077*b+j,(1-max(abs(a),abs(b)*.89,abs(.77*a+.68*b),abs(.66*a-.83*b))-j)*1.76)))
 }
 return h*smooth((4.92-abs(u))*1.8)*smooth(d/5)*gtClear
}
const linkCols=51,linkRows=633,linkGrid=new Float32Array(linkCols*linkRows)
for(let j=0;j<linkRows;j++)for(let i=0;i<linkCols;i++)linkGrid[j*linkCols+i]=rawLinkHeight((i-25)*.2,j*.25)
function linkGridAt(u,d){
 if(abs(u)>=4.92||d<=0||d>=linkEnd)return 0
 let fu=u*5+25,fd=d*4,i=min(linkCols-2,max(0,floor(fu))),j=min(linkRows-2,max(0,floor(fd)))
 let a=fu-i,b=fd-j,k=j*linkCols+i
 return a+b<1?linkGrid[k]*(1-a-b)+linkGrid[k+1]*a+linkGrid[k+linkCols]*b:linkGrid[k+linkCols+1]*(a+b-1)+linkGrid[k+1]*(1-b)+linkGrid[k+linkCols]*(1-a)
}
export function linkHeight(x,z){
 if(z<=0||z>=linkEnd||hypot(x-78,z)<87.4)return 0
 return linkGridAt(x-centre(z),linkEnd-z)
}

// Fraction of the way from the truck to the camera that is clear of the building.
function solid(p){
 const u=Math.abs(p.x-X),f=Z-p.z,y=p.y
 const side=u>5.45&&u<6.45&&f>-5.8&&f<11.2&&y<6.5
 const rear=u<6.45&&f>-5.8&&f<-5.05&&y<6.5
 const top=u<7&&f>-6.4&&f<11.3&&y>5.3&&y<6.7
 const fascia=u<6.5&&f>10.2&&f<11.3&&y>4.95&&y<6.7
 return side||rear||top||fascia
}
export function holdCamera(from,to){
 const n=200,p={}
 for(let i=1;i<=n;i++){
  for(const a of 'xyz')p[a]=from[a]+(to[a]-from[a])*i/n
  if(solid(p))return (i-1)/n
 }
 return 1
}
export function garage(root,{b,tube,batch,tree}){
 const lot=group(root),bay=group(root,X,0,Z)
 const deck=group(bay),roof=group(bay),back=group(bay)
 const navy=0x1b3447,steel=0x577183,sheet=0x9fb1ba,cream=0xf6f5e9,amber=0xffb822,orange=0xef5b24,dark=0x212631
 const concrete=paving(320,672,(ctx,w,h)=>{
  let im=ctx.createImageData(w,h),pixels=im.data
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   let p=4*(i+j*w),u=i/16-10,f=(h-j)/16-10
   let bayFloor=Math.abs(u)<6.1&&f<10.5&&f> -5.5
   let v=(bayFloor?137:173)+(Math.random()-.5)*12
   if(!bayFloor&&(i%72===0||j%96===0))v-=24
   pixels[p]=v;pixels[p+1]=v+4;pixels[p+2]=v+(bayFloor?10:4);pixels[p+3]=255
  }
  ctx.putImageData(im,0,0)
 })
 pavement(root,concrete,25,52,(i,j)=>[X-10+i*.8,0,Z+10-j*42/52])
 for(let s of both){
  b(lot,sheet,X+10*s,.77,Z-11,.25,1.54,42)
  for(let i=0;i<8;i++)b(lot,navy,X+9.98*s,.86,Z+10-i*6,.37,1.72,.32)
  b(lot,steel,X+7.6*s,.68,Z-31.9,4.8,1.36,.2)
  for(let i=0;i<6;i++)tree(lot,X+14*s,Z+9-i*8,5+i%3)
  for(let d=26;d<33;d+=3){
   tube(lot,cream,X+4.91*s,.48,Z-d,.11,.96,'y',10)
   tube(lot,orange,X+4.91*s,.68,Z-d,.117,.19,'y',10)
  }
 }
 b(lot,steel,X,.78,Z+10,20,1.56,.2)
 // Natural dirt offroad access road (z = 158 down to z = 0) with muddy potholes,
 // earthy sandstone boulders, worn wheel ruts, washboard and offset humps.
 const segs=8,segLen=linkEnd/segs
 for(let k=0;k<segs;k++){
  const d0=k*segLen
  const roughMat=paving(256,320,(ctx,w,h)=>{
   let im=ctx.createImageData(w,h),px=im.data
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let u=(i/(w-1)-.5)*9.84,a=abs(u),d=d0+(1-j/(h-1))*segLen
    let y=linkGridAt(u,d),n1=Math.random()-.5
    let slope=(linkGridAt(u+.06,d)-linkGridAt(u-.06,d)-linkGridAt(u,d+.06)+linkGridAt(u,d-.06))*6.5
    // Organic patchy soil variation + darker packed wheel ruts around u ≈ ±1.05 m.
    let patch=sin(u*1.1+d*.19)*.5+sin(d*.43-u*1.7)*.3+cos(u*2.8+d*.81)*.2
    let rut=Math.exp(-(((abs(u)-1.06)/.62)**2))*(.65+.35*sin(d*.55+u*2))
    let edgeNoise=sin(d*.38+u*.9)*.28+cos(d*.85)*.16
    let grass=Math.min(1,Math.max(0,(a-3.7+edgeNoise)/.95))
    let r=146+patch*16-rut*24+n1*22,g=114+patch*12-rut*19+n1*18,b=76+patch*9-rut*14+n1*14
    // Dry ochre dusty shoulders along the edges.
    let dust=Math.min(1,Math.max(0,(a-2.35+edgeNoise*.6)/1.35))
    r+=dust*24;g+=dust*20;b+=dust*12
    // Muddy dirt potholes with damp dark rims and wet puddle centers.
    if(y<-.01){
     let depth=Math.min(1,abs(y)/.12)
     let wet=Math.min(1,Math.max(0,(abs(y)-.055)/.065))
     r=r*(1-depth*.62)+46*depth*.62-wet*8
     g=g*(1-depth*.64)+34*depth*.64-wet*6
     b=b*(1-depth*.66)+22*depth*.66+wet*6
    }else if(y>.022){
     // Weathered sandstone boulders and packed dirt mounds with darker base rings.
     let rock=Math.min(1,(y-.022)/.12)
     let speckle=sin(u*19+d*15)*.5+n1*.8
     r=r*(1-rock*.58)+(148+speckle*18)*rock*.58
     g=g*(1-rock*.58)+(134+speckle*15)*rock*.58
     b=b*(1-rock*.58)+(112+speckle*13)*rock*.58
    }
    // Soft grassy dirt verge blending smoothly into the countryside.
    if(grass>0){
     let gr=116+n1*16+patch*10,gg=132+n1*18+patch*12,gb=70+n1*10
     r=r*(1-grass)+gr*grass;g=g*(1-grass)+gg*grass;b=b*(1-grass)+gb*grass
    }
    // Fade to dusty highway-shoulder earth where the offroad merges into GT Road.
    let wx=centre(linkEnd-d)+u,gtFade=1-smooth((hypot(wx-78,linkEnd-d)-87.4)/11)
    if(gtFade>0){
     r=r*(1-gtFade*.45)+168*gtFade*.45
     g=g*(1-gtFade*.45)+142*gtFade*.45
     b=b*(1-gtFade*.45)+104*gtFade*.45
    }
    let scale=min(1.42,max(.36,1+slope))
    let p=4*(j*w+i)
    px[p]=min(255,max(0,r*scale));px[p+1]=min(255,max(0,g*scale));px[p+2]=min(255,max(0,b*scale));px[p+3]=255
   }
   ctx.putImageData(im,0,0)
  })
  const patch=pavement(root,roughMat,32,48,(i,j)=>{
   const d=d0+j/48*segLen,z=linkEnd-d,u=(i/32-.5)*9.84
   const wx=centre(z)+u,r=hypot(wx-78,z)
   const sink=r<86.9?-.035:r<88.4?-.035*(88.4-r)/1.5:0
   return [wx,linkGridAt(u,d)+sink,z]
  })
  patch.userData.roughLink=true
 }
 // Dusty feathered transition spilling from the offroad track onto GT Road's edge & left lane.
 const dustMerge=paving(256,384,(ctx,w,h)=>{
  let im=ctx.createImageData(w,h),px=im.data
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   let u=i/(w-1),v=1-j/(h-1) // v=0 at south offroad mouth, v=1 tapering north onto clean GT Road
   let n=sin(u*19+v*13)*.12+cos(u*37-v*29)*.08+(Math.random()-.5)*.14
   // Heavy dust spill hugging the offroad mouth (left side u < .35) plus fading tyre plumes.
   let mouth=Math.exp(-(((u-.16)/.30)**2))*Math.exp(-(((v-.22)/.32)**2))*.92
   let trackL=Math.exp(-(((u-.28-v*.08)/.075)**2))*(1-v*.92)*.56
   let trackR=Math.exp(-(((u-.49-v*.06)/.075)**2))*(1-v*.92)*.48
   let haze=Math.exp(-(((v-.16)/.45)**2))*(1-u*.75)*.26
   let alpha=Math.min(.88,Math.max(0,(mouth+trackL+trackR+haze+n)*(1-smooth((v-.82)/.18))*smooth(v/.06)*smooth(u/.05)*smooth((1-u)/.12)))
   let p=4*(j*w+i)
   px[p]=166+(Math.random()-.5)*14;px[p+1]=136+(Math.random()-.5)*12;px[p+2]=96+(Math.random()-.5)*10;px[p+3]=alpha*255
  }
  ctx.putImageData(im,0,0)
 })
 dustMerge.transparent=true;dustMerge.depthWrite=false
 const dustSheet=pavement(root,dustMerge,12,24,(i,j)=>{
  // Follows the south curve into the GT Road straight (z = 40 down to z = -22).
  const v=j/24,z=40-v*62,u=i/12
  const leftX=z>0?78-Math.sqrt(Math.max(0,87*87-z*z)):-9
  return [leftX+u*9.2,.011,z]
 })
 dustSheet.renderOrder=1;dustSheet.userData.floor=true
 // Subtle dust feathers at the Bay 01 concrete exit where dirt starts.
 const apronDust=paving(256,128,(ctx,w,h)=>{
  let im=ctx.createImageData(w,h),px=im.data
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   let u=i/(w-1),v=1-j/(h-1) // v=0 at z=158 dirt edge, v=1 at z=166 clean concrete
   let n=(Math.random()-.5)*.14+sin(u*21+v*9)*.08
   let track=Math.exp(-(((u-.38)/.09)**2))+Math.exp(-(((u-.62)/.09)**2))
   let alpha=Math.min(.78,Math.max(0,((1-v)*.75+track*(1-v)*.35+n)*smooth(u/.08)*smooth((1-u)/.08)))
   let p=4*(j*w+i)
   px[p]=158+(Math.random()-.5)*12;px[p+1]=128+(Math.random()-.5)*10;px[p+2]=90+(Math.random()-.5)*8;px[p+3]=alpha*255
  }
  ctx.putImageData(im,0,0)
 })
 apronDust.transparent=true;apronDust.depthWrite=false
 const exitDust=pavement(root,apronDust,12,8,(i,j)=>[X+(i/12-.5)*9.8,.011,linkEnd+j/8*8])
 exitDust.renderOrder=1;exitDust.userData.floor=true
 for(let side of both){
  for(let j=0;j<11;j++){
   let z=150-j*11,x=centre(z)+side*5.36
   b(lot,cream,x,.42,z,.17,.84,.19)
   b(lot,dark,x,.64,z,.18,.26,.2)
   b(lot,amber,x,.64,z+.108,.14,.12,.025)
   if(j%2===0&&z>48)tree(lot,centre(z)+side*(10+j%5),z,5.4+j%3)
  }
  // Low field boundaries and standing crops beyond the approach road.
  for(let j=0;j<5;j++){
   if(side>0&&j===0)continue // keeps clear of the south curved city loop road
   let z=85+j*26,x=X+side*(side>0?48:41)
   let width=side>0?62:53
   b(lot,[0x95ae50,0xb0ba62,0xadc35b,0x94b563,0xbac463][j],x,-.14,z,width,.23,25.7)
   for(let k=-4;k<=4;k++)b(lot,0x79974f,x,.025,z+2.62*k,width,.08,.19)
   b(lot,0x897a46,x,.08,z-12.8,width,.2,.65)
   tree(lot,x+side*(j*9-18),z+11,5+j%3)
  }
 }
 function sign(x,z,caption,bg='#146159',fg='#fff'){
  board(lot,caption,x,2.6,z,4.9,1.21,0,bg,fg)
  for(let u of [-1.96,1.96])tube(lot,navy,x+u,1.14,z,.068,2.28)
 }
 sign(X-8.1,Z-38,'↑   GT ROAD')
 sign(X+8.1,Z-36,'OFFROAD · DIRT','#f2b705','#171e26')
 sign(centre(55)-8.2,55,'↑   GT MARKET')
 for(let d of [15,23,31]){
  let {x,z,yaw}=exitPose(d),arrow=group(lot,x,.022,z)
  arrow.rotation.y=yaw
  b(arrow,cream,0,0,.45,.24,.018,2.69)
  for(let s of both)b(arrow,cream,s*.51,0,-.42,.26,.019,1.54).rotation.y=s*.76
 }

 b(back,sheet,0,3,5.58,12.35,6,.19)
 b(back,navy,0,1,5.43,12.3,2,.15)
 b(back,orange,0,2.1,5.43,12.3,.19,.15)
 board(back,'B A Y    0 1',0,4.28,5.44,3.55,1.08,pi,'#163046')
 b(roof,navy,0,6.14,-2.65,13.34,.27,17.41)
 b(roof,sheet,0,6.34,-2.65,13.53,.17,17.65)
 for(let z of [5.3,1.45,-2.5,-6.45]){
  b(roof,steel,0,5.87,z,12.35,.29,.23)
  for(let sign of both)b(roof,cream,sign*3.08,5.68,z,2.67,.09,.22)
 }
 b(roof,navy,0,5.68,-10.63,12.6,1.34,.46)
 b(roof,orange,0,5.03,-10.91,12.58,.105,.11)
 board(roof,'HAUL   GARAGE',.16,5.72,-10.96,5.94,1.08,pi,'#172e42')
 board(roof,'BAY  01',-4.16,5.72,-10.96,2.24,1.08,pi,'#ffb822','#172e42')
 board(roof,'EXIT    ↑    GT ROAD',0,5.56,-10.36,6.4,.84,0)
 for(let sign of both){
  let side=group(bay)
  let x=sign*6.07
  b(side,sheet,x,3,-2.52,.16,6,16.12)
  b(side,navy,x,1,-2.52,.21,2,16.12)
  b(side,orange,x,2.1,-2.52,.23,.18,16.12)
  for(let i=0;i<42;i++)b(side,steel,x,4.14,5.39-i*.386,.21,3.71,.05)
  for(let z of [5.3,1.45,-2.5,-6.45,-10.4]){
   b(side,navy,x*.96,3,z,.38,6,.38)
   b(side,amber,x*.96,.99,z,.42,1.98,.42)
   for(let i=0;i<4;i++)b(side,dark,x*.96,.25+.46*i,z,.43,.21,.43)
  }
  b(deck,amber,sign*2.22,.024,-5.2,.13,.015,19.5)
  b(deck,amber,sign*2.65,.024,-23.5,.1,.015,17)
  b(deck,navy,sign*5.55,.095,-10.89,.62,.19,.72)
  tube(deck,amber,sign*5.55,.69,-10.89,.135,1.33)
  for(let h of [.58,1.01])tube(deck,dark,sign*5.55,h,-10.89,.142,.18)
  for(let j=0;j<3;j++){
   let z=-2.6+j*1.28
   for(let k=0;k<=j+1;k++)tube(side,dark,x*.84,.195+k*.36,z,.52,.335,'y',20)
  }
  let a=x*.86
  b(side,orange,a,.76,-6.65,1.03,1.49,2.56)
  b(side,dark,a,1.56,-6.65,1.12,.12,2.69)
  for(let i=0;i<5;i++){
   b(side,navy,a,.24+i*.27,-7.94,.94,.235,.028)
   b(side,sheet,a,.27+i*.27,-7.97,.61,.04,.04)
  }
  batch(side)
 }
 b(deck,amber,0,.024,4.47,4.48,.015,.15)
 for(let part of [lot,deck,roof,back])batch(part)
 // Roof and walls stay solid; holdCamera keeps the camera from passing through them.
 return ()=>{}
}
