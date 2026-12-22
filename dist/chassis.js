import {gateRake,gateLength,resetTipper} from './tipper.js'
import {T,pi,tau,both,V,mat,group,mesh,box,cyl,tor,line,path,panel,side,label,decal,bake,canvas,black,rubber,iron,plastic,deep,rim,chrome,steel,orange,white,lens,red} from './parts.js'
const tread=mat(0x191c1f,.88,0),wall=mat(0x292b2e,.76,0),hub=mat(0x525960,.38,.5)
const sets={}
function wheel(v,dual){
let key=v+'-'+dual;if(sets[key])return sets[key].clone()
let p=group(),R=v?.553:.52
for(let j=0;j<=(dual?1:0);j++){
let b=group(p,-j*.316)
let profile=[[.27,-.129],[.301,-.136],[.35,-.148],[R-.075,-.154],[R-.026,-.146],[R,-.123],[R,.123],[R-.026,.146],[R-.075,.154],[.36,.15],[.30,.136],[.27,.13],[.27,-.129]]
let g=new T.LatheGeometry(profile.map(i=>new T.Vector2(...i)),48);g.rotateZ(-pi/2);mesh(b,g,rubber,0,0,0)
for(let k of [-.082,0,.082])tor(b,deep,k,0,0,R-.002,.007,'x',48)
for(let a=0;a<56;a++){let t=tau*a/56;let o=box(b,tread,0,R*Math.cos(t),R*Math.sin(t),.265,.006,.010);o.rotation.x=t}
if(j){cyl(b,iron,0,0,0,.272,.26,'x',32);cyl(b,deep,0,0,0,.252,.266,'x',32);continue}
for(let k of [.32,.338,R-.045,R-.061])tor(b,wall,.147,0,0,k,.005)
if(dual){
 // Rear dual drive wheel: deep inward-concave steel rim barrel + recessed dark planetary axle hub.
 const dish=[[.286,.126],[.281,.132],[.259,.116],[.244,-.045],[.232,-.084],[.155,-.089],[.106,-.082],[.106,-.115],[.286,-.115],[.286,.126]]
 const dg=new T.LatheGeometry(dish.map(([r,x])=>new T.Vector2(r,x)),40);dg.rotateZ(-pi/2)
 mesh(b,dg,rim,0,0,0)
 tor(b,chrome,.127,0,0,.282,.011,'x',40)
 tor(b,steel,.102,0,0,.256,.012,'x',40)
 tor(b,deep,-.052,0,0,.240,.011,'x',40)
 for(let i=0;i<10;i++){
  let a=i*tau/10,c=Math.cos(a),s=Math.sin(a)
  cyl(b,deep,-.076,c*.194,s*.194,.029,.014,'x',10)
  cyl(b,steel,-.074,s*.128,c*.128,.017,.024,'x',6)
  cyl(b,iron,-.059,s*.128,c*.128,.012,.014,'x',6)
 }
 // Recessed dark reduction hub deep inside the barrel (stays well behind the +0.126 rim lip).
 cyl(b,iron,-.026,0,0,.103,.116,'x',32)
 cyl(b,black,.032,0,0,.083,.024,'x',24)
 cyl(b,hub,.045,0,0,.066,.012,'x',24)
 for(let i=0;i<8;i++){
  let a=i*tau/8
  cyl(b,steel,.042,Math.cos(a)*.069,Math.sin(a)*.069,.008,.014,'x',6)
 }
}else{
 // Front steer wheel: outward-domed silver rim dish + prominent black hub cap + 10 bright chrome lug nuts.
 const dish=[[.286,.122],[.281,.132],[.263,.126],[.232,.148],[.175,.157],[.106,.149],[.106,-.04],[.286,-.04],[.286,.122]]
 const dg=new T.LatheGeometry(dish.map(([r,x])=>new T.Vector2(r,x)),40);dg.rotateZ(-pi/2)
 mesh(b,dg,rim,0,0,0)
 tor(b,chrome,.127,0,0,.28,.012,'x',40)
 tor(b,steel,.146,0,0,.242,.009,'x',40)
 for(let i=0;i<10;i++){
  let a=i*tau/10,c=Math.cos(a),s=Math.sin(a)
  cyl(b,deep,.147,c*.206,s*.206,.024,.012,'x',10)
  cyl(b,iron,.158,s*.132,c*.132,.02,.024,'x',8)
  cyl(b,chrome,.174,s*.132,c*.132,.014,.024,'x',6)
 }
 cyl(b,black,.166,0,0,.097,.052,'x',28)
 cyl(b,iron,.195,0,0,.083,.014,'x',24)
 cyl(b,black,.205,0,0,.056,.014,'x',20)
 for(let i=0;i<6;i++){
  let a=i*tau/6
  cyl(b,chrome,.202,Math.cos(a)*.069,Math.sin(a)*.069,.007,.012,'x',6)
 }
}
}
sets[key]=bake(p);return p.clone()}
// Motion LOD for software graphics, with distinct convex steer vs deep-dish dual wheel faces.
function simple(v,dual){
let key='motion'+v+dual;if(sets[key])return sets[key].clone()
const p=group(),R=v?.553:.52
cyl(p,tread,dual?-.154:0,0,0,R,dual?.589:.289,'x',24)
let face=canvas(160,160,(c,w,h)=>{
c.translate(80,80)
function circle(x,y,r,m){c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=m;c.fill()}
circle(0,0,80,'#24272b');circle(0,0,74,'#15191c');circle(0,0,72,'#212328')
if(dual){
 const g=c.createRadialGradient(0,0,10,0,0,47)
 g.addColorStop(0,'#1e2329');g.addColorStop(.52,'#343c44');g.addColorStop(.78,'#6a747e');g.addColorStop(1,'#cfd5dc')
 circle(0,0,47,g);circle(0,0,44,'#4e565e');circle(0,0,40,g)
 for(let i=0;i<10;i++){c.rotate(tau/10);circle(29,0,4.5,'#0e1216');circle(19,0,2.3,'#5c656f')}
 circle(0,0,16,'#22272e');circle(0,0,12,'#353c45');circle(0,0,6,'#181c22')
}else{
 const g=c.createRadialGradient(0,0,8,0,0,47)
 g.addColorStop(0,'#dce2e8');g.addColorStop(.68,'#bac2ca');g.addColorStop(1,'#879099')
 circle(0,0,47,'#dfe5ec');circle(0,0,44,g)
 for(let i=0;i<10;i++){c.rotate(tau/10);circle(32,0,4,'#13171c');circle(21,0,3.2,'#2b323a');circle(21,0,2.1,'#e8edf2')}
 circle(0,0,16,'#181c22');circle(0,0,12,'#2e353d');circle(0,0,6,'#11151a')
}
})
decal(p,face,.148,0,0,R*2,R*2,pi/2)
sets[key]=bake(p);return p.clone()
}
function shadow(w,h,dark){
let m=canvas(128,128,(c,W,H)=>{let l=c.createRadialGradient(64,64,1,64,64,64);l.addColorStop(0,'rgba(15,20,32,'+dark+')');l.addColorStop(.52,'rgba(22,29,38,'+dark*.66+')');l.addColorStop(1,'rgba(24,26,31,0)');c.fillStyle=l;c.fillRect(0,0,W,H)})
return m}
let tireSh=shadow(1,1,.84),shadowBody=shadow(1,1,.64),softer=shadow(1,1,.26)
function shade(g,m,x,z,w,h){let o=decal(g,m,x,.009,z,w,h);o.rotation.x=-pi/2;o.renderOrder=-1;o.userData.floor=true;return o}
// Suspension reservoir on the right frame rail, with retaining straps,
// rounded end caps, drain, supply line and a cross-feed to the far bag.
function airTank(p,z){
 const tank=group(p,.93,.796,z),alloy=mat(0x778595,.36,.55)
 const hose=mat(0x227aa2,.54),brass=mat(0xd29541,.37,.54)
 cyl(tank,alloy,0,0,0,.169,.58,'z',32)
 for(const s of both){
  mesh(tank,new T.SphereGeometry(1,24,12),alloy,0,0,s*.29).scale.set(.169,.169,.088)
  tor(tank,steel,0,0,s*.284,.169,.005,'z')
  cyl(tank,black,0,0,s*.193,.177,.055,'z',32)
  cyl(tank,rim,0,0,s*.193,.18,.031,'z',32)
  box(tank,iron,-.224,0,s*.193,.18,.11,.064)
  cyl(tank,brass,0,0,s*.38,.026,.046,'z',6)
 }
 cyl(tank,brass,0,-.182,0,.019,.039,'y',6)
 tor(tank,steel,0,-.22,0,.024,.004)
 label(tank,'AIR',.171,0,0,.19,.068,pi/2,'#edf4f9','#293a48')
 path(tank,hose,[[0,0,.4],[0,0,.43],[0,.19,.46],[0,.245,.5],[0,.245,.61]],.012)
 path(tank,hose,[[0,.245,.61],[-1.86,.245,.61]],.013)
 for(const x of [0,-1.86]){
  cyl(tank,brass,x,.218,.61,.021,.066,'y',6)
  cyl(tank,hose,x,.193,.61,.012,.04)
 }
}
// The upper plate is bolted to the frame. Scale a two-lobe rubber profile
// between plates and move the lower saddle with the axle on this side.
function airSpring(p,s,z){
 const x=s*.93,top=.955,full=.197,offset=.88
 const seat=group(p.parent,x,top,z-offset)
 box(p,iron,s*.785,top+.044,z-offset,.56,.052,.28,.012)
 cyl(p,steel,x,top+.014,z-offset,.15,.028,'y',24)
 for(const j of both)cyl(p,rim,s*1.065,top+.045,z-offset+.088*j,.017,.024,'x',6)
 const profile=[[.103,-1],[.127,-.96],[.143,-.84],[.147,-.74],[.143,-.63],[.13,-.56],[.113,-.51],[.113,-.49],[.13,-.44],[.143,-.37],[.147,-.26],[.143,-.16],[.127,-.04],[.103,0]]
 const bag=group(seat)
 bag.name='Pusher bellows '+(s<0?'left':'right')
 mesh(bag,new T.LatheGeometry(profile.map(a=>new T.Vector2(...a)),32),wall,0,0,0)
 cyl(bag,steel,0,-.5,0,.12,.055,'y',24)
 bake(bag)
 const saddle=group(seat)
 cyl(saddle,steel,0,-.012,0,.145,.024,'y',24)
 box(saddle,iron,-s*.19,-.062,0,.56,.081,.18,.012)
 cyl(saddle,rim,s*.092,-.061,0,.027,.016,'x',6)
 bake(saddle)
 // Inboard trailing arm clears the inner twin tyre.
 const arm=group(seat,-s*.42,0,0)
 box(arm,iron,0,-.085,offset/2,.098,.102,offset,.014).rotation.x=Math.atan(.17/offset)
 cyl(arm,steel,0,-.17,offset,.095,.112,'x',18)
 bake(arm)
 return {update(t){
  const q=t.ride,w=q?.w[s<0?4:5]
  const axle=t.lift>0?t.lift*t.liftMax:(w?w.y-q.y-w.a*q.p-w.b*q.r:0)
  const stroke=Math.min(full-.055,Math.max(-.105,axle))
  const bulge=1+.095*stroke/t.liftMax
  bag.scale.set(bulge,full-stroke,bulge)
  saddle.position.y=stroke-full
  arm.position.y=saddle.position.y-.062
 }}
}
export function chassis(t,p){
const {v,L,axes,R,origin:root,paint}=t
t.wheels=[]
const liftParts=!v?{rig:group(root),shadows:[],bellows:[]}:null
shade(root,softer,-.47,L*.54,5.3,L*1.46)
for(let i=1.25;i<L;i+=2.4)shade(root,shadowBody,0,i,3.55,5.25)
for(let [i,z] of axes.entries()){
let dual=i>=2,isLift=!v&&i===2
const mount=isLift?liftParts.rig:root
let beam=group(mount,0,R,z);cyl(beam,black,0,0,0,.078,2.13,'x')
if(dual){cyl(beam,iron,0,0,0,.19,.38,'x');cyl(beam,black,0,0,0,.151,.49,'z')}
for(let s of both){
let pivot=group(mount,s*1.062,R,z),spin=group(pivot)
let wh=wheel(v,dual);wh.rotation.y=s<0?pi:0;spin.add(wh)
let low=simple(v,dual);low.rotation.y=wh.rotation.y;low.visible=false;spin.add(low)
let guard=group(mount,s*.963,0,z)
t.wheels.push({pivot,spin,i,z,s,low,wh,guard,beam:s<0?beam:null})
const sh=shade(root,tireSh,s*(dual?.907:1.06),z,dual?1.18:.66,1.22)
if(isLift)liftParts.shadows.push(sh)
if(isLift){
 liftParts.bellows.push(airSpring(p,s,z))
}else{
 for(let j=0;j<4;j++)box(beam,iron,s*.598,.665-R+j*.028,0,.135,.022,.88-j*.135)
 line(p,steel,[s*.65,.58,z],[s*.65,1,z+.26],.043)
}
if(i>0){
if(!t.fmx){
let m=dual?rubber:iron
box(guard,m,0,1.181,0,.606,.08,.94,.026)
for(let a of both)line(guard,m,[0,1.181,a*.43],[0,.85,a*.658],.59,.075)
}
if(!t.fmx||i===axes.length-1)box(guard,rubber,s*.023,.542,.665,.55,.58,.041)
if(i===axes.length-1)label(guard,v?'V O L V O':'E I C H E R',s*.023,.37,.691,.411,.10)
bake(guard)
}
}bake(beam)}
if(liftParts){
 airTank(p,axes[2]-1.49)
 for(const sh of liftParts.shadows)sh.material=sh.material.clone()
 // The body and wheel origin share rest coordinates. In the raised
 // position the entire rig inherits frame pitch, roll and heave.
 const body=p.parent
 t.updateLiftAxle=()=>{
  const l=t.lift,sc=1-l*.22
  const parent=l>0?body:root
  if(liftParts.rig.parent!==parent)parent.add(liftParts.rig)
  for(const sh of liftParts.shadows){sh.scale.set(1.18*sc,1.22*sc,1);sh.material.opacity=Math.max(.28,1-l*.62)}
  for(const spring of liftParts.bellows)spring.update(t)
 }
 t.updateLiftAxle()
}
for(let s of both){
if(!t.fmx){
box(p,iron,s*.49,.923,L/2,.13,.294,L-.46)
box(p,deep,s*.56,.932,L/2,.06,.162,L-.5)
box(p,steel,s*.58,1.112,L/2,.07,.051,L-.62)
}
let mid=(axes[1]+axes[2])*.5,w=axes[2]-axes[1]-1.38
const railMid=mid,railLength=w+.18
if(!v){
 const space=s>0?1.22:.46
 mid-=space/2;w-=space
}
box(p,s===1?iron:steel,s*.881,.78,mid,.578,.633,w,.095)
for(let k of [-.32,.32])box(p,black,s*.891,.786,mid+w*k,.591,.65,.077,.02)
cyl(p,black,s*1.147,.934,mid-w*.23,.067,.079,'x')
for(let z of [mid-.32*w,mid+.32*w]){
box(p,steel,s*1.187,.705,z,.059,.79,.088)
for(let y of [.45,.83])cyl(p,black,s*1.234,y,z,.016,.04,'x',6)}
box(p,rim,s*1.214,.839,mid,.051,.083,w+.18,.012)
box(p,rim,s*1.214,.451,railMid,.051,.083,railLength,.012)
if(!v)line(p,steel,[s*.54,.89,axes[2]-.67],[s*1.2,.451,axes[2]-.67],.052,.063)
if(!t.fmx){
box(p,black,s*.89,.882,2.52,.59,.546,.468,.04)
for(let y of [.79,.875,.96])box(p,iron,s*1.19,y,2.52,.012,.022,.39)
}
box(p,iron,s*.553,.751,L-.393,.09,.794,.153)
box(p,black,s*.9,.92,L-.15,.499,.206,.194,.02)
for(let j=-1;j<2;j++)box(p,j===0?t.light:j===1?t.flash[s]:t.tail,s*(.89+j*.146),.923,L-.049,.136,.14,.045,.01)
for(let j=-1;j<=1;j++){
let x=s*(.89+j*.146)
for(let k of [-.047,-.025,0,.025,.047])box(p,iron,x+k,.923,L-.024,.0025,.13,.004)
}
box(p,red,s*.876,.405,L-.15,.297,.067,.037)
}
if(!t.fmx)for(let z=1;z<L;z+=1.6)box(p,black,0,.94,z,1.4,.2,.143)
cyl(p,iron,0,.627,L/2,.08,L-2,'z')
box(p,steel,0,.41,L-.23,2.35,.158,.121,.012)
// Stowed spare on the rear overhang, slung between the frame rails.
cyl(p,tread,0,.702,L-.977,R,.289,'y',32)
for(let y of [.633,.781])tor(p,rubber,0,y,L-.977,R-.003,.009,'y')
cyl(p,steel,0,.549,L-.977,.267,.039,'y')
box(p,iron,0,.526,L-.977,.184,.05,.693)
box(p,iron,0,.942,L-.154,1.36,.25,.19)
label(p,v?'WB 25  F  0411':'WB 23  K  6048',0,.94,L-.045,.546,.147,0,'#171d1e','#ffca18')
}
export function cargo(t,p,rig=p){
let {L,v}=t
if(!v){
const red=mat(0xb6161c,.4,.23),rib=mat(0xde2326,.32,.28),groove=mat(0x7d1516),inner=mat(0x842127),a=2.745,w=L-a,c=a+w/2
box(p,groove,0,1.315,c,2.487,.212,w,.028)
box(p,inner,0,1.423,c,2.43,.04,w-.09)
for(let s of both){
box(p,red,s*1.195,2.035,c,.065,1.31,w)
for(let i=0;i<78;i++){
let z=a+(i+.5)*w/78
box(p,groove,s*1.231,2.025,z,.012,1.32,.065)
box(p,rib,s*1.236,2.025,z+.036,.022,1.32,.019)}
for(let j=0;j<=10;j++){
let z=a+.044+j*(w-.088)/10
box(p,rib,s*1.248,2.39,z,.073,2.213,.069,.01)
for(let y of [1.53,2.51]){box(p,groove,s*1.278,y,z,.027,.08,.109);cyl(p,steel,s*1.294,y,z,.015,.024,'x',6)}
box(p,iron,s*1.246,1.343,z,.07,.088,.118)
if(j%2===0)box(p,orange,s*1.287,1.31,z,.03,.047,.114)
}
for(let y of [1.382,2.669,2.945,3.22,3.475])box(p,rib,s*1.22,y,c,.079,.058,w,.009)
box(p,orange,s*1.27,1.448,c,.01,.034,w)
}
for(let z of [a,L-.048]){
box(p,red,0,2.395,z,2.44,2.16,.081)
for(let y=1.42;y<3.45;y+=.139)box(p,rib,0,y,z,2.49,.044,.127)
for(let x of [-1.19,-.58,0,.58,1.19])box(p,rib,x,2.4,z,.073,2.21,.166)
}
for(let s of both){box(p,red,s*.59,2.365,L+.044,1.044,.344,.025);label(p,s<0?'BLOW':'HORN',s*.59,2.37,L+.063,.845,.196)}
box(p,orange,0,1.539,L+.05,2.46,.076,.02)
}else{
 // Solid subframe & rear hinge pins mounted to the rigid chassis (baked with base).
 const sub=group(p)
 for(const s of both){
  box(sub,iron,s*.47,1.193,5.61,.14,.282,5.23)
  box(sub,steel,s*.47,1.302,5.61,.18,.043,5.23)
  cyl(sub,iron,s*.59,1.207,8.035,.134,.32,'x')
  cyl(sub,steel,s*.59,1.207,8.035,.082,.35,'x')
 }
 for(const z of [3.1,4.72,6.68,8.04])box(sub,iron,0,1.21,z,1.19,.211,.14)
 // Lower hoist trunnion bracket bolted behind the cab.
 const baseX=0,baseY=1.08,baseZ=2.76
 box(sub,iron,baseX,baseY+.02,baseZ,.42,.22,.28)
 cyl(sub,steel,baseX,baseY,baseZ,.078,.46,'x')
 // Hinged tipper bed group pivoted at rear hinge (0, 1.207, 8.035) on the unbaked rig group.
 const pivotY=1.207,pivotZ=8.035
 const tipPivot=t.tipPivot=group(rig,0,pivotY,pivotZ)
 const bed=group(tipPivot,0,-pivotY,-pivotZ)
 let m=mat(0x454f5a,.43,.52),edge=mat(0x616b76,.33,.46),inner=mat(0x333941,.64,.26)
 const a=2.63,profile=[[a,3.12],[a+.38,1.42],[L-.86,1.42],[L-.04,3.12]]
 box(bed,inner,0,1.406,5.56,2.42,.161,5.17)
 for(let s of both){
  side(bed,m,profile,s*1.17,.096,.012)
  box(bed,edge,s*1.192,3.121,5.76,.143,.194,6.276,.02)
  box(bed,edge,s*1.228,1.51,5.542,.1,.17,5.193)
  for(let i=0;i<6;i++){
   let z=2.702+i*1.215,b=3.09+i*1.002
   side(bed,edge,[[z-.05,3.09],[z+.086,3.09],[b+.076,1.462],[b-.068,1.462]],s*1.258,.129,.009)
   if(i<5)box(bed,orange,s*1.245,1.65,b+.492,.027,.055,.897)
  }
  label(bed,'V O L V O',s*1.27,3.115,3.452,1.16,.189,s*pi/2)
  for(let z of [3.37,3.817])box(bed,black,s*1.342,2.39,z,.046,1.72,.044)
  for(let y=1.71;y<3.19;y+=.29)cyl(bed,iron,s*1.342,y,3.599,.023,.47,'z')
 }
 // Fixed angled front bulkhead.
 {
  let g=group(bed,0,2.262,2.82);g.rotation.x=-.22
  box(g,m,0,0,0,2.43,1.89,.122)
  for(let x of [-1.11,-.56,0,.56,1.11])box(g,edge,x,0,0,.105,1.89,.199)
  for(let y of [-.81,.81])box(g,edge,0,y,0,2.54,.198,.237)
 }
 // Upper hoist bracket on front bulkhead.
 const pinLocalY=2.92-pivotY,pinLocalZ=2.66-pivotZ
 box(bed,iron,0,2.92,2.68,.32,.22,.22)
 cyl(bed,steel,0,2.92,2.66,.066,.38,'x')
 // Cab shield & visor attached to tipping bed.
 box(bed,m,0,3.351,2.633,2.52,.527,.114)
 box(bed,m,0,3.623,1.774,2.594,.117,1.89,.017)
 for(let s of both){
  side(bed,edge,[[.83,3.688],[2.724,3.688],[3.18,3.08],[2.61,3.08],[2.132,3.53],[.83,3.53]],s*1.242,.095)
  box(bed,orange,s*1.298,3.627,1.54,.017,.042,1.224)
 }
 // Both pin centres sit on the same axis as the rotating top rail.
 const gateY=3.12,gateZ=L+.017
 box(bed,inner,0,1.47,8.074,2.36,.105,.147,.008)
 for(const s of both){
  box(bed,iron,s*1.236,gateY,gateZ-.079,.092,.184,.266,.022)
  cyl(bed,steel,s*1.245,gateY,gateZ,.073,.163,'x',24)
  cyl(bed,iron,s*1.33,gateY,gateZ,.04,.018,'x',12)
 }
 bake(bed)
 const gatePivot=t.gatePivot=group(tipPivot,0,gateY-pivotY,gateZ-pivotZ)
 const leaf=group(gatePivot)
 leaf.rotation.x=gateRake
 const gate=group(leaf,0,-gateLength/2,0)
 box(gate,m,0,0,0,2.43,gateLength,.122)
 for(let x of [-1.11,-.56,0,.56,1.11])box(gate,edge,x,0,0,.105,gateLength,.199)
 for(let y of [-.79,.79])box(gate,edge,0,y,0,2.54,.198,.237)
 box(gate,orange,0,-.79,.124,2.37,.053,.013);label(gate,'V O L V O',0,.79,.13,1.089,.19)
 cyl(gatePivot,iron,0,0,0,.071,2.45,'x',20)
 bake(gatePivot)
 // 4-stage telescopic hydraulic cylinder (outer dark barrel + 3 chrome rams) anchored at chassis trunnion.
 const hoist=t.hoist=group(rig,baseX,baseY,baseZ)
 const stages=[[iron,.108],[chrome,.086],[chrome,.068],[chrome,.052]].map(([mt,rad])=>{
  const c=cyl(hoist,mt,0,0,0,rad,1,'y',16)
  c.castShadow=c.receiveShadow=true
  return c
 })
 const up=V(0,1,0),dir=V(),p0=V(baseX,baseY,baseZ),p1=V()
 resetTipper(t)
 t.updateTipper=()=>{
  const ang=t.tip||0
  tipPivot.rotation.x=ang
  gatePivot.rotation.x=-t.gateOpen||0
  const cy=Math.cos(ang),sy=Math.sin(ang)
  p1.set(0,pivotY+pinLocalY*cy-pinLocalZ*sy,pivotZ+pinLocalY*sy+pinLocalZ*cy)
  dir.subVectors(p1,p0)
  const len=Math.max(.1,dir.length())
  hoist.quaternion.setFromUnitVectors(up,dir.normalize())
  // Nested telescopic stage lengths: barrel stays ~1.72 m, inner chrome rams share the extension.
  const baseLen=Math.min(1.72,len*.85),ext=Math.max(0,len-baseLen)
  const st1=Math.min(1.62,ext*.42+.35),st2=Math.min(1.62,ext*.35+.25)
  const sLens=[baseLen,st1,st2,Math.max(.4,len-baseLen-st1-st2+.45)]
  let cursor=0
  for(let i=0;i<stages.length;i++){
   const st=stages[i],sl=sLens[i]
   const pos=i===0?baseLen*.5:i===stages.length-1?len-sl*.5:cursor+sl*.45
   st.scale.y=sl
   st.position.y=pos
   cursor+=i===0?baseLen*.86:sl*.76
  }
 }
 t.updateTipper()
 }}

