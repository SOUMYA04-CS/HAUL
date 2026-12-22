// Eicher Pro 6048 XP. Original parametric model based on the two supplied
// reference photos. Dimensions in metres, +Y up, -Z towards the road ahead.
import {T,pi,both,mat,decal,group,mesh,box,cyl,tor,line,path,side,label,canvas,black,rubber,iron,deep,chrome,steel,orange,white,diskLogo} from './parts.js'
import {halos} from './lights.js'
import {addMirror,auxiliaryMirrors} from './mirrors.js'

const bright=mat(0xe5e8eb,.21,.48),nickel=mat(0xb3bec6,.26,.57),shadow=mat(0x080a0c,.79,0)
const graphite=mat(0x22262c,.37,.27),reveal=mat(0x770d15,.42,.16),satin=mat(0x32373d,.35,.45)
const {abs,cos,sin,min,max,sign,hypot}=Math
const pair=half=>[...half,...half.slice().reverse().map(([x,y])=>[-x,y])]
const flip=(s,points)=>points.map(([x,y])=>[s*x,y])
const scale=(pts,k)=>{const x=pts.reduce((a,b)=>a+b[0],0)/pts.length,y=pts.reduce((a,b)=>a+b[1],0)/pts.length
 return pts.map(([u,v])=>[x+(u-x)*k,y+(v-y)*k])}
const rect=(x,y,w,h)=>[[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]]
function outline(pts,r){
 const shape=new T.Shape()
 for(let i=0;i<pts.length;i++){
  const [x,y]=pts[i]
  function toward([a,b]){
   const f=min(.48,r/(hypot(a-x,b-y)||1))
   return [x+(a-x)*f,y+(b-y)*f]
  }
  const start=toward(pts[(i+pts.length-1)%pts.length])
  if(i)shape.lineTo(...start);else shape.moveTo(...start)
  if(r)shape.quadraticCurveTo(x,y,...toward(pts[(i+1)%pts.length]))
 }
 shape.closePath()
 return shape
}

// The same developed sheet coordinates locate the paint, rubber seals,
// lenses and window cutouts. Split triangles at each bend station so no
// long triangle bridges a corner, even across an aperture or a bevel.
function fold(start,radius,nose,lean=0){
 const end=start+radius*pi/2,cuts=[]
 for(const s of both)for(let j=0;j<=16;j++)cuts.push(s*(start+(end-start)*j/16))
 cuts.sort((a,b)=>a-b)
 function point(u,y,d=0){
  const a=max(0,min(pi/2,(abs(u)-start)/radius))
  return [sign(u)*(min(abs(u),start)+(radius-d)*sin(a)),y,
   nose+radius-(radius-d)*cos(a)+max(0,abs(u)-end)+lean*(y-2.08)]
 }
 function bend(geo){
  const {position:p,normal:n}=geo.attributes,positions=[],normals=[]
  function emit(v){
   const [u,y,d,nx,ny,nz]=v
   const a=sign(u)*max(0,min(pi/2,(abs(u)-start)/radius))
   const X=nx*cos(a)-nz*sin(a),Z=nx*sin(a)+nz*cos(a),Y=ny-lean*Z
   const L=hypot(X,Y,Z)||1
   positions.push(...point(u,y,d));normals.push(X/L,Y/L,Z/L)
  }
  function fan(poly){
   for(let j=2;j<poly.length;j++){emit(poly[0]);emit(poly[j-1]);emit(poly[j])}
  }
  const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)]
  for(let i=0;i<p.count;i+=3){
   let poly=[vertex(i),vertex(i+1),vertex(i+2)]
   const lo=min(poly[0][0],poly[1][0],poly[2][0]),hi=max(poly[0][0],poly[1][0],poly[2][0])
   for(const cut of cuts){
    if(cut<=lo||cut>=hi)continue
    const left=[],right=[]
    let a=poly[poly.length-1]
    for(const b of poly){
     if((a[0]-cut)*(b[0]-cut)<0){
      const f=(cut-a[0])/(b[0]-a[0]),mid=a.map((v,k)=>v+(b[k]-v)*f)
      left.push(mid);right.push(mid)
     }
     if(b[0]<=cut)left.push(b)
     if(b[0]>=cut)right.push(b)
     a=b
    }
    fan(left);poly=right
   }
   fan(poly)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('uv',new T.BufferAttribute(new Float32Array(positions.length/3*2),2))
  return g
 }
 function sheet(parent,m,pts,z,depth,round=.015,bevel=.004,holes=[]){
  const contour=outline(pts,round)
  for(const [hole,r] of holes)contour.holes.push(outline(hole,r))
  const g=new T.ExtrudeGeometry(contour,{depth,steps:1,curveSegments:5,bevelEnabled:!!bevel,
   bevelSegments:4,bevelSize:bevel,bevelThickness:bevel})
  g.translate(0,0,z)
  return mesh(parent,bend(g),m)
 }
 // A single optical surface avoids stacking transparent front/back faces.
 function cover(parent,m,pts,z,r){
  const g=new T.ShapeGeometry(outline(pts,r),8).toNonIndexed()
  g.scale(1,1,-1)
  const p=g.attributes.position
  for(let i=0;i<p.count;i+=3){
   const x=p.getX(i),y=p.getY(i)
   p.setXY(i,p.getX(i+1),p.getY(i+1));p.setXY(i+1,x,y)
  }
  g.translate(0,0,z)
  return mesh(parent,bend(g),m)
 }
 return {sheet,cover,point}
}
const bumper=fold(1.046,.159,-.089)
const lower=fold(.955,.222,.036)
const top=fold(.955,.222,.036,.228)
const arcEnd=.955+.222*pi/2
const sideU=(z,y)=>arcEnd+z-.258-.228*(y-2.08)
const windowCoords=pts=>pts.map(([z,y])=>[sideU(z,y),y])
const lamp=[[.777,.661],[1.007,.912],[1.053,.934],[1.233,.966],[1.226,.787],[1.171,.718],[1.066,.683],[.93,.658]]
const port=[[.201,.844],[.684,.844],[.584,.73],[.21,.73]]
const slot=[[.204,.681],[.541,.681],[.459,.588],[.206,.588]]
const cornerVent=[[.392,1.114],[.771,1.114],[.753,1.014],[.387,1.014]]
const fog=Array.from({length:48},(_,i)=>[1.122+.073*cos(i*pi/24),.58+.073*sin(i*pi/24)])

// Each optical bowl has a stepped, faceted parabolic return around its bulb.
// The outer clear cover and the indicator remain independent of the emitters.
function bowl(p,t,s,quad,x,y){
 const g=new T.BufferGeometry(),positions=[]
 const at=(u,v)=>{
  const mix=k=>(1-v)*(quad[0][k]*(1-u)+quad[1][k]*u)+v*(quad[3][k]*(1-u)+quad[2][k]*u)
  return bumper.point(s*mix(0),mix(1),.022+.042*(1-(u-.5)**2*2-(v-.5)**2*2))
 }
 for(let i=0;i<10;i++)for(let j=0;j<6;j++){
  const u=i/10,v=j/6,a=at(u,v),b=at(u+.1,v),c=at(u+.1,v+1/6),d=at(u,v+1/6)
  for(const pt of s===1?[a,d,b,b,d,c]:[a,b,d,b,c,d])positions.push(...pt)
 }
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.setAttribute('uv',new T.BufferAttribute(new Float32Array(positions.length/3*2),2))
 g.computeVertexNormals()
 mesh(p,g,t.headReflector)
 const bulb=group(p,...bumper.point(s*x,y,.036))
 bulb.rotation.y=-s*max(0,(x-1.046)/.159)
 cyl(bulb,steel,0,0,0,.019,.019,'z',24)
 cyl(bulb,t.headEmitter,0,0,-.012,.013,.016,'z',20)
 tor(bulb,bright,0,0,-.021,.013,.002,'z',28)
}
function headlamp(p,t,s){
 const outline=flip(s,lamp)
 bumper.sheet(p,shadow,scale(outline,1.04),.073,.013,.027)
 bumper.sheet(p,nickel,scale(outline,.935),.066,.008,.023,.002)
 bumper.sheet(p,graphite,outline,.003,.068,.023,.002,[[scale(outline,.942),.022]])
 const hi=[[.97,.791],[1.105,.797],[1.135,.928],[1.035,.908]]
 const lo=[[.824,.682],[.98,.683],[1.087,.783],[.922,.784]]
 for(const [q,x,y] of [[hi,1.067,.849],[lo,.962,.73]]){
  bowl(p,t,s,q,x,y)
  path(p,bright,[...q,q[0]].map(([u,v])=>bumper.point(s*u,v,.018)),.004)
 }
 const corner=[[1.012,.688],[1.117,.717],[1.198,.799],[1.205,.941],[1.151,.933],[1.123,.799]]
 bumper.sheet(p,bright,flip(s,corner),.032,.008,.011,.002)
 for(let i=0;i<12;i++){
  const u=1.067+i*.011
  const y=.71+(u-1.067)*.56
  line(p,i%2?nickel:chrome,bumper.point(s*u,y,.022),bumper.point(s*(u+.007),u<1.133?y+.023:.914,.022),.003)
 }
 path(p,chrome,[[.99,.681],[1.111,.793],[1.144,.929]].map(([u,v])=>bumper.point(s*u,v,.012)),.006)
 bumper.sheet(p,t.flash[s],flip(s,[[1.109,.744],[1.159,.766],[1.187,.81],[1.133,.803]]),.012,.006,.012,.002)
 bumper.cover(p,t.headGlass,scale(outline,.965),-.001,.023)
 const pod=group(p,...bumper.point(s*1.122,.58,.009))
 pod.rotation.y=-s*.478
 cyl(pod,rubber,0,0,.016,.075,.053,'z',48)
 tor(pod,graphite,0,0,-.011,.062,.009,'z',48)
 cyl(pod,t.fogGlass,0,0,-.011,.054,.006,'z',48)
 tor(pod,iron,0,0,-.014,.043,.002,'z',40)
}
export function eicherBumper(t,p){
 const red=t.paint
 box(p,shadow,0,.895,.329,2.16,.93,.582,.061)
 box(p,black,0,.422,.213,2.287,.139,.512,.047)
 const upper=pair([[.761,1.187],[.842,1.222],[1.57,1.257],[1.57,.985],[.813,.964],[.765,.948]])
 const bottom=pair([[.761,.933],[.813,.95],[1.57,.971],[1.57,.494],[1.138,.473],[.45,.467]])
 const high=[[rect(0,1.064,.712,.1),.045]],low=[],lamps=[]
 for(const s of both){
  high.push([flip(s,cornerVent),.036])
  low.push([flip(s,port),.032],[flip(s,slot),.031])
  lamps.push([flip(s,lamp),.025],[flip(s,fog),0])
 }
 bumper.sheet(p,red,upper,.002,.069,.019,.006,high)
 bumper.sheet(p,red,bottom,0,.069,.024,.006,[...low,...lamps])
 bumper.sheet(p,reveal,pair([[.79,1.012],[1.516,1.045],[1.516,.967],[1.22,.959],[.792,.934]]),.018,.053,.015)
 for(const [hole,r] of [...high,...low]){
  bumper.sheet(p,shadow,scale(hole,1.026),.059,.015,r,.002)
 }
 for(let i=-17;i<=17;i++)box(p,black,i*.044,.845,-.037,.006,.6,.009)
 for(const s of both){
  for(let [x,y] of [[.456,.638],[.489,1.062],[.616,1.062],[.528,.783]])cyl(p,iron,s*x,y,-.045,.013,.011,'z',8)
  headlamp(p,t,s)
 }
 bumper.sheet(p,bright,pair([[.751,.917],[.693,.864]]),-.009,.011,.009,.002)
 for(let i=-4;i<=4;i++)cyl(p,steel,i*.151,.891,-.102,.0035,.004,'z',10)
 box(p,black,0,.702,-.098,.379,.112,.024,.009)
 label(p,'WB 23 K 6048',0,.702,-.112,.36,.097,pi,'#151718','#ffc12b','bold 82px Arial')
 for(const s of both){
  box(p,black,s*.85,1.258,.29,.487,.15,.284,.031)
  box(p,iron,s*.392,1.25,.06,.042,.146,.055)
  cyl(p,steel,s*.39,1.251,.022,.012,.018,'z',12)
 }
 for(let j=-4;j<=4;j++)box(p,iron,0,1.25+j*.012,.044,1.49,.005,.019)
 stepsAndArches(p,t)
 halos(t,p)
}

function stepsAndArches(p,t){
 const arch=[[.712,.476],[.729,1.02],[.945,1.249],[1.047,1.311],[1.941,1.311],[2.174,1.208],[2.238,.955],[2.249,.727],[2.135,.704],[2.082,.935],[1.893,1.123],[1.102,1.123],[.9,.93],[.855,.489]]
 for(const s of both){
  const x=s*1.101
  const wing=outline(arch,.089)
  const geo=new T.ExtrudeGeometry(wing,{depth:.26,bevelSegments:6,bevelSize:.025,bevelThickness:.025,curveSegments:9})
  geo.translate(0,0,-.13);geo.rotateY(-pi/2)
  mesh(p,geo,t.paint,x)
  side(p,orange,[[.968,1.22],[1.077,1.263],[2.042,1.263],[2.098,1.222]],s*1.259,.006,.003)
  box(p,rubber,x,1.168,1.48,.292,.11,.897,.046)
  // Inboard wheel well and step return, behind the steering envelope.
  side(p,black,[[.706,.54],[.706,1.354],[2.234,1.354],[2.234,.56],[2.067,.56],[1.96,.928],[1.798,1.055],[1.211,1.055],[.977,.874],[.903,.54]],s*.801,.058,.012)
  box(p,shadow,s*1.01,1.306,1.468,.21,.126,1.851,.041)
  box(p,t.paint,s*1.112,.916,.381,.151,.857,.083,.023)
  box(p,t.paint,s*1.097,.919,.62,.09,.812,.41,.029)
  box(p,rubber,x,.615,2.183,.26,.38,.054,.012)
  box(p,reveal,s*.973,.906,.558,.222,.782,.483,.042)
  box(p,t.paint,s*1.094,.494,.572,.251,.077,.392,.026)
  for(let j=0;j<3;j++){
   const y=.538+j*.271
   box(p,black,s*1.128,y,.573,.227,.056,.388,.017)
   box(p,iron,s*1.169,y+.023,.573,.159,.019,.373,.008)
   for(let i=0;i<10;i++)box(p,rubber,s*1.178,y+.034,.416+i*.035,.135,.005,.012)
  }
 }
}

// The fixed bumper and sprung cab are separate rigid assemblies. Window
// apertures go through the skin so the cockpit has real sightlines.
function shell(p,t){
 const paint=t.paint
 const glass=t.glass=mat(0x12212b,.11,.31,{transparent:true,opacity:.79,side:T.DoubleSide,depthWrite:false})
 glass.userData.glass=true
 // Front cowl/nose and rear cab corners split around the real door openings (z=0.30..1.72).
 const dFront=sideU(.30,2.08),dRear=sideU(1.72,2.08)
 lower.sheet(p,paint,pair([[dFront,2.08],[dFront,1.356],[1.29,1.317],[.816,1.307]]),0,.069,.044,.006)
 for(const s of both){
  lower.sheet(p,paint,flip(s,[[dRear,2.08],[3.443,2.08],[3.443,1.43],[3.32,1.356],[dRear,1.356]]),0,.069,.044,.006)
  // Low door threshold sill strip
  lower.sheet(p,paint,flip(s,[[dFront,1.395],[dRear,1.395],[dRear,1.35],[dFront,1.318]]),0,.069,.012,.004)
  // Painted triangular rear corner filler closing the gap beneath the slanted door bottom edge
  side(p,paint,[[1.11,1.36],[1.73,1.678],[1.73,1.356]],s*1.168,.048,.006)
  // Dark inner door jamb / stepwell frame
  box(p,black,s*1.12,1.72,.30,.12,.72,.04,.008)
  box(p,black,s*1.12,1.72,1.72,.12,.72,.04,.008)
 }
 // Closed dark cab floor riser & recessed doorway stepwells sealing the engine bay when cab is down.
 // Riser meets the interior floor mat (y=1.83) and drops straight down to the door sill (y=1.35) so nothing from the engine peeks out.
 box(p,graphite,0,1.59,1.273,1.86,.48,2.24,.03)
 for(const s of both){
  // Low stepwell landing inside each doorway connecting door sill to cab floor riser
  box(p,black,s*1.04,1.38,1.01,.28,.06,1.40,.012)
  // Vertical sill skirt closing any gap below the floor edge
  box(p,graphite,s*.93,1.59,1.01,.06,.48,1.42,.01)
 }
 box(p,paint,0,2.26,2.397,2.351,1.751,.19,.085)
 box(p,paint,0,1.916,.171,2.166,.316,.186,.032)
 const wind=pair([[1.074,3.097],[1.133,2.137],[.78,2.121]])
 const frontPanes=[[wind,.066]]
 t.doorWinSpecs={}
 const uDoorStart=sideU(.775,2.08),uDoorEnd=sideU(1.662,2.08)
 const uDoorTopStart=sideU(.781,3.09),uDoorTopEnd=sideU(1.54,3.09)
 const uBackTop=sideU(2.397,3.16),uBackBot=sideU(2.397,2.08)
 for(const s of both){
  const quarter=[[.306,2.134],[.53,3.088],[.743,3.088],[.737,2.157],[.63,2.127]]
  const main=[[.775,2.182],[.781,3.088],[1.54,3.088],[1.662,3.015],[1.662,2.186]]
  const berth=[[1.796,2.169],[1.796,3.045],[2.201,3.045],[2.289,2.932],[2.289,2.225],[2.202,2.154]]
  t.doorWinSpecs[s<0?'L':'R']={pts:flip(s,windowCoords(main)),r:.05}
  const qCoords=flip(s,windowCoords(quarter))
  const bCoords=flip(s,windowCoords(berth))
  frontPanes.push([qCoords,.05])
  // Rear side wall + berth window (aft of door window opening)
  top.sheet(p,paint,flip(s,[[uDoorTopEnd,3.16],[uBackTop,3.16],[uBackBot,2.08],[uDoorEnd,2.08]]),0,.066,.019,.005,[[bCoords,.05]])
  // Upper roof header rail bridging above the door window opening (no bottom strip across doorway)
  top.sheet(p,paint,flip(s,[[uDoorTopStart,3.16],[uDoorTopEnd,3.16],[uDoorTopEnd,3.088],[uDoorTopStart,3.088]]),0,.066,.008,.004)
  for(const [pts,r] of [[qCoords,.05],[bCoords,.05]]){
   const outer=scale(pts,1.029),inner=scale(pts,.959)
   top.sheet(p,black,outer,-.004,.051,r,.002,[[inner,r]])
   top.cover(p,glass,pts,.004,r)
  }
 }
 // Front windshield + A-pillars + quarter windows (stopping cleanly at the door front edge)
 top.sheet(p,paint,pair([[uDoorTopStart,3.16],[uDoorStart,2.08]]),0,.066,.019,.005,frontPanes)
 {
  const outer=scale(wind,1.029),inner=scale(wind,.959)
  top.sheet(p,black,outer,-.004,.051,.066,.002,[[inner,.066]])
  top.cover(p,glass,wind,.004,.066)
 }
 // Rolled roof with a transverse crown, rain gutters and pressed ribs.
 roof(p,paint)
 for(const s of both){
  box(p,black,s*1.172,3.112,1.431,.032,.019,1.835,.008)
  box(p,paint,s*1.182,3.137,1.431,.052,.031,1.852,.014)
  box(p,iron,s*.878,3.295,.687,.087,.053,.15,.023)
  box(p,white,s*.878,3.301,.633,.071,.047,.058,.019)
 }
 cyl(p,rubber,-.68,3.309,.774,.032,.041)
 line(p,black,[-.68,3.316,.774],[-.68,3.575,.897],.005)
}
function roof(p,paint){
 const coords=[],indices=[]
 const corners=12,span=24,half=2*(corners+1)+span-1
 // Sweep the eaves up to the crown. Each section has four radiused corners.
 const crown=x=>.05*(1-(x/1.185)**2)
 const ring=(inset,y)=>{
  const w=1.185-inset,r=.206-inset,z0=.242+inset,z1=2.49-inset
  const first=coords.length/3
  for(let j=0;j<4;j++){
   const cx=j===0||j===3?w-r:-w+r,cz=j<2?z1-r:z0+r
   for(let i=0;i<=corners;i++){
    const a=(j+i/corners)*pi/2,x=cx+r*cos(a)
    coords.push(x,y+crown(x),cz+r*sin(a))
   }
   const s=j===0?-1:1
   if(j%2===0)for(let i=1;i<span;i++){
    const x=s*(w-r)*(2*i/span-1)
    coords.push(x,y+crown(x),cz-s*r)
   }
  }
  const n=coords.length/3-first
  if(first)for(let i=0;i<n;i++){
   const a=first+i,b=first+(i+1)%n
   indices.push(a-n,a,b,b,b-n,a-n)
  }
  return first
 }
 ring(.04,3.061)
 ring(.006,3.094)
 for(let i=0;i<=10;i++){
  const a=pi/2*i/10
  ring(.147*(1-cos(a)),3.121+.141*sin(a))
 }
 // Join the two long runs across the top. Each corner is a quarter fan.
 const k=ring(.174,3.265)
 const left=k+corners+span,right=left+half
 for(let j=0;j<span;j++){
  const a=k+corners+j,b=right-j
  indices.push(a,b,a+1,a+1,b,b-1)
 }
 for(const a of [right,left]){
  const mid=coords.length/3,x=coords[a*3]
  coords.push(x,3.265+crown(x),1.38)
  for(let j=0;j<2*corners+1;j++){
   const c=k+(a-k+j)%(2*half),d=k+(a-k+j+1)%(2*half)
   indices.push(mid,d,c)
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(coords,3))
 g.setAttribute('uv',new T.BufferAttribute(new Float32Array(coords.length/3*2),2))
 g.setIndex(indices);g.computeVertexNormals()
 mesh(p,g,paint)
 for(let i=-4;i<=4;i++){
  const x=i*.214
  box(p,paint,x,3.268+crown(x),1.425,.092,.023,1.466,.011)
 }
}
// Raised block lettering and the recessed grille below the service panel.
function lettering(p){
 const E=[[0,0],[0,10],[7,10],[7,8],[2,8],[2,6],[6,6],[6,4],[2,4],[2,2],[7,2],[7,0]]
 const I=[[2.4,0],[2.4,10],[4.6,10],[4.6,0]]
 const C=[[1,0],[0,1],[0,9],[1,10],[6,10],[7,9],[7,7],[5,7],[5,8],[2,8],[2,2],[5,2],[5,3],[7,3],[7,1],[6,0]]
 const H=[[0,0],[0,10],[2,10],[2,6],[5,6],[5,10],[7,10],[7,0],[5,0],[5,4],[2,4],[2,0]]
 const R=[[0,0],[0,10],[6,10],[7,9],[7,5],[5,4],[7,0],[4.6,0],[3,4],[2,4],[2,0]]
 ;[E,I,C,H,E,R].forEach((glyph,i)=>{
  const coords=pts=>pts.map(([x,y])=>[(2.5-i)*.14-(x-3.5)*.0095,1.508+y*.0095])
  lower.sheet(p,bright,coords(glyph),-.11,.015,.003,.0015,i===5?[[coords(rect(3.5,7,3,2)),.002]]:[])
 })
}
function face(p,t){
 const bonnet=pair([[1.045,2.017],[1.016,1.847],[.795,1.491],[.723,1.341]])
 lower.sheet(p,reveal,bonnet,-.012,.022,.048,.003)
 lower.sheet(p,t.paint,scale(bonnet,.981),-.022,.024,.044,.006)
 const grille=pair([[.702,1.821],[.759,1.852],[.963,1.869],[.81,1.614],[.606,1.535],[.542,1.386]])
 lower.sheet(p,deep,grille,-.052,.046,.039,.009)
 lower.sheet(p,graphite,scale(grille,.965),-.065,.038,.036,.008)
 lower.sheet(p,shadow,pair([[.708,1.806],[.628,1.645]]),-.079,.021,.026,.003)
 lower.sheet(p,satin,pair([[.684,1.793],[.623,1.665]]),-.086,.026,.013,.004)
 lower.sheet(p,nickel,pair([[.692,1.813],[.682,1.798]]),-.089,.018,.004,.001)
 lower.sheet(p,iron,pair([[.61,1.637],[.563,1.493]]),-.094,.036,.019,.004)
 for(const s of both){
  const vent=flip(s,[[.043,1.482],[.511,1.482],[.48,1.419],[.04,1.419]])
  lower.sheet(p,shadow,vent,-.079,.022,.016,.003)
  for(let j=0;j<10;j++)box(p,black,s*(.069+.044*j),1.447,-.045,.009,.043,.007)
  lower.sheet(p,t.drl,flip(s,[[.789,1.424],[1.287,1.48],[1.287,1.429],[.755,1.37]]),-.012,.017,.006,.002)
 }
 lettering(p)
 cyl(p,black,0,1.731,-.067,.093,.043,'z',48).scale.x*=1.31
 tor(p,nickel,0,1.731,-.092,.086,.006,'z',54).scale.x=1.32
 diskLogo(p,false,0,1.731,-.089,.113)
 label(p,'Pro 6048 XP',-.804,1.941,-.001,.361,.086,pi,'#f5eeee','','italic bold 86px Arial')
 label(p,'NON STOP',.826,1.941,-.001,.275,.076,pi)
 const mHost=p.parent||p
 t.eicherWipers=[]
 const nrm=new T.Vector3(0,.228,-1).normalize()
 for(const s of both){
  const x=.497*s
  // Recessed cowl step pocket and horizontal grab handle above it (below windshield seal)
  box(p,black,x,2.025,-.001,.156,.056,.072,.017)
  box(p,graphite,x,2.031,-.032,.126,.042,.027,.009)
  path(p,black,[[x-.115,2.092,-.008],[x-.092,2.092,-.048],[x+.092,2.092,-.048],[x+.115,2.092,-.008]],.011)
  for(const end of [-1,1])cyl(p,iron,x+end*.115,2.092,-.012,.016,.014,'z',12)
 }
 // 3-wiper RHD Eicher Pro 6048 XP assembly with long blades and cranked connecting rods
 for(const a of [.92,.32,-.28]){
  cyl(p,black,a,2.09,-.002,.028,.068,'z')
  const wp=group(mHost,a,2.09,-.033)
  const rel=pt=>[pt[0]-a,pt[1]-2.09,pt[2]+.033]
  const elbow=rel(top.point(a-.28,2.195,-.042))
  const mount=rel(top.point(a-.46,2.20,-.042))
  path(wp,black,[[0,0,0],elbow,mount],.011)
  const blade=(u,d)=>rel(top.point(a+u,2.20,-.026+d))
  line(wp,black,blade(-.80,0),blade(-.16,0),.011)
  path(wp,graphite,[blade(-.72,-.009),blade(-.54,-.028),blade(-.34,-.028),blade(-.20,-.009)],.008)
  t.eicherWipers.push({pivot:wp,normal:nrm})
 }
 // Windshield washer nozzles, pressurized jet streams & dynamic glass water film.
 const sprayMat=mat(0xe6f6ff,.05,0,{transparent:true,opacity:.45,depthWrite:false})
 t.washerJets=[];t.washerJetMat=sprayMat
 for(const nx of [.62,.02,-.58]){
  box(p,black,nx,2.105,-.022,.022,.016,.022,.005)
  const jet=group(mHost,nx,2.112,-.028)
  jet.visible=false
  for(const dx of [-.038,.038]){
   line(jet,sprayMat,[0,0,0],[dx,.36,.088],.0035)
  }
  t.washerJets.push(jet)
 }
 const wc=canvas(512,256)
 wc.side=T.DoubleSide;wc.opacity=0;wc.transparent=true;wc.depthWrite=false
 const wPlane=decal(mHost,wc,0,2.61,.142,1.86,.88)
 wPlane.rotation.x=.224
 wPlane.visible=false
 wPlane.raycast=()=>{}
 t.washerFilm={mat:wc,mesh:wPlane,drops:[]}
}

function doors(p,t){
 t.mirrors=[];t.mirrorMounts=[];t.doorPivots={};t.doorWindows={}
 const mHost=p.parent||p
 for(const s of both){
  const key=s<0?'L':'R'
  const x=s*1.182
  // Door hinge barrels on the A-pillar
  for(const hy of [1.56,1.98])cyl(p,iron,x+s*.006,hy,.285,.02,.082,'y',10)
  // Articulated hinged door assembly (pivots outward at front seam x=s*1.182, z=0.281)
  const dPiv=t.doorPivots[key]=group(mHost,x,1.95,.281)
  const dBody=group(dPiv,-x,-1.95,-.281)
  // Full-height solid lower door shell from hinge line (z=0.285) to rear latch edge (z=1.725)
  const shellPts=[[.285,2.14],[1.725,2.14],[1.725,1.672],[1.13,1.369],[.335,1.362],[.285,1.425]]
  side(dBody,t.paint,shellPts,x-s*.018,.048,.006)
  // Solid hinge straps joining front door edge directly to the A-pillar hinge barrels
  for(const hy of [1.56,1.98])box(dBody,iron,x-s*.002,hy,.308,.042,.048,.075,.006)
  // Continuous window beltline sill uniting lower door panel and upper window frame
  box(dBody,t.paint,x-s*.012,2.145,1.005,.058,.082,1.445,.012)
  box(dBody,black,x-s*.012,2.185,1.005,.052,.028,1.43,.006)
  // Raised exterior door stamping, orange accent stripe, flush handle & EICHER lettering
  const stamp=[[.366,1.607],[.366,1.904],[.423,1.967],[1.529,1.967],[1.647,1.859],[1.626,1.724],[1.082,1.507],[.459,1.507]]
  side(dBody,reveal,stamp,x+s*.006,.008,.006)
  side(dBody,t.paint,scale(stamp,.966),x+s*.009,.011,.008)
  side(dBody,orange,[[.588,1.47],[1.129,1.47],[1.056,1.418],[.588,1.418]],x+s*.008,.011,.003)
  box(dBody,black,x+s*.02,1.826,1.566,.032,.089,.257,.02)
  box(dBody,graphite,x+s*.042,1.84,1.564,.032,.041,.242,.011)
  cyl(dBody,chrome,x+s*.024,1.748,1.655,.019,.024,'x')
  cyl(dBody,black,x+s*.036,1.748,1.655,.009,.009,'x')
  label(dBody,'E I C H E R',x+s*.022,1.888,1.166,.361,.089,s*pi/2)
  // Interior door trim panel, armrest & window switch recess flush against inside face
  const cardPts=[[.31,2.10],[1.70,2.10],[1.70,1.69],[1.12,1.40],[.35,1.39],[.31,1.45]]
  side(dBody,graphite,cardPts,x-s*.048,.026,.006)
  box(dBody,black,x-s*.078,1.88,1.08,.056,.056,.46,.014)
  box(dBody,steel,x-s*.064,1.84,.68,.018,.045,.075,.006)
  // Sliding main side window pane + solid upper sash frame connected down into the beltline
  const spec=t.doorWinSpecs?.[key]
  if(spec){
   const outerFrame=scale(spec.pts,1.032),innerFrame=scale(spec.pts,.962)
   top.sheet(dBody,t.paint,outerFrame,-.006,.056,spec.r,.004,[[innerFrame,spec.r]])
   top.sheet(dBody,black,scale(spec.pts,1.018),-.002,.048,spec.r,.002,[[scale(spec.pts,.972),spec.r]])
   // Front & rear sash legs tying the window frame firmly down into the solid door beltline
   box(dBody,t.paint,x-s*.012,2.19,.775,.054,.14,.055,.008)
   box(dBody,t.paint,x-s*.012,2.19,1.662,.054,.14,.055,.008)
   const winGrp=t.doorWindows[key]=group(dBody)
   top.cover(winGrp,t.glass,spec.pts,.004,spec.r)
  }
  box(p,black,x,1.444,.489,.063,.087,.168,.021)
  box(p,t.flash[s],x+s*.035,1.444,.489,.034,.063,.137,.018)
  box(p,black,s*1.15,2.477,2.402,.115,.941,.129,.045)
  for(let i=0;i<18;i++)box(p,iron,s*1.205,2.116+i*.043,2.405,.011,.021,.097,.004)
  decal(p,t.blinkGlow[s],s*1.24,1.444,.489,.413,.363,s*pi/2)
  // Eicher Pro 6048 XP twin-arm mirrors fixed directly to the swinging door frame (dBody).
  // Upper kerb & front cross-view mirrors remain fixed on the cabin roof frame (auxiliaryMirrors).
  const u=s*1.418,w=s*1.462,post=s<0?.69:.565
  const angle=s<0?.84:-.48
  const topAnchorZ=.795,botAnchorZ=.72
  box(dBody,black,x,2.135,botAnchorZ,.088,.082,.148,.02)
  box(dBody,black,x,3.075,topAnchorZ,.072,.062,.124,.016)
  // Upper & lower chrome tubular struts meeting dark knuckle collars on the door frame.
  path(dBody,chrome,[[x,3.075,topAnchorZ],[s*1.345,3.10,post+.06],[u,3.085,post]],.016)
  path(dBody,chrome,[[x,2.135,botAnchorZ],[s*1.345,2.10,post+.05],[u,2.13,post]],.016)
  line(dBody,black,[u,3.085,post],[u,2.46,post],.019)
  line(dBody,black,[u,2.46,post],[w,2.30,post+.05],.016)
  line(dBody,black,[u,2.13,post],[w,2.24,post+.05],.015)
  for(const y of [2.98,2.52,2.16])cyl(dBody,graphite,u,y,post,.026,.042,'y',14)
  const mainM=group(dBody,u,2.755,post+.09);mainM.rotation.set(0,angle,0,'YXZ')
  box(mainM,black,0,0,0,.272,.472,.146,.044)
  box(mainM,t.paint,0,.028,-.068,.246,.396,.082,.038)
  box(mainM,chrome,0,.115,-.106,.198,.016,.014,.006)
  box(mainM,graphite,0,-.188,-.056,.228,.062,.054,.018)
  cyl(mainM,black,0,-.03,-.108,.044,.032,'z',24)
  box(mainM,nickel,0,0,.078,.234,.428,.018,.008)
  addMirror(t,mainM,s,'rear',.226,.412,.091)
  {const m=t.mirrors[t.mirrors.length-1];t.mirrorMounts.push({key:(s<0?'l':'r')+'r',mount:mainM,baseRx:0,baseRy:angle,mirror:m,baseTarget:m.target.clone()})}
  // Separate outboard lower wide-angle convex mirror pod mounted on door bracket.
  const wideM=group(dBody,w,2.295,post+.12);wideM.rotation.set(.08,angle,0,'YXZ')
  box(wideM,black,0,0,0,.248,.224,.138,.052)
  box(wideM,graphite,0,0,-.054,.214,.182,.064,.034)
  box(wideM,t.paint,0,.068,-.072,.186,.048,.026,.012)
  box(wideM,nickel,0,0,.074,.212,.186,.016,.008)
  addMirror(t,wideM,s,'wide',.204,.178,.086)
  {const m=t.mirrors[t.mirrors.length-1];t.mirrorMounts.push({key:(s<0?'l':'r')+'w',mount:wideM,baseRx:.08,baseRy:angle,mirror:m,baseTarget:m.target.clone()})}
  // Compact curved kerb mirror attached directly to the top rail of the swinging door frame.
  const kz=1.15
  box(dBody,black,x,3.092,kz,.075,.046,.078,.014)
  line(dBody,black,[x,3.095,kz],[s*1.29,3.112,kz],.012)
  line(dBody,black,[s*1.29,3.112,kz],[s*1.29,3.065,kz],.011)
  const kerbM=group(dBody,s*1.28,3.048,kz)
  kerbM.rotation.set(.42,-s*(s>0?.86:1.05),0,'YXZ')
  box(kerbM,black,0,0,0,.156,.086,.05,.024)
  addMirror(t,kerbM,s,'kerb',.136,.066,.028)
 }
}
export function eicherCab(t,p){
 shell(p,t)
 face(p,t)
 doors(p,t)
 auxiliaryMirrors(t,p)
}
