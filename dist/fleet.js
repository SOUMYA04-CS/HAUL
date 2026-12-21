import {T,group,mesh,box,cyl,line,both,pi} from './parts.js'

// Stylised traffic silhouettes, in metres. Front faces local -Z.
// name, length, width, height, tyre radius, windscreen foot, roof start/end,
// rear glass foot (fractions of length from the front), paint, grille family.
export const fleet=[
 ['Maruti 800',3.34,1.44,1.41,.265,.28,.41,.86,.95,0xd23a30,'classic'],
 ['Mahindra Thar',3.96,1.83,1.85,.39,.32,.38,.94,.96,0x394d42,'jeep'],
 ['Toyota Fortuner',4.80,1.86,1.84,.375,.29,.42,.86,.97,0xeaece6,'chrome'],
 ['Renault Kwid',3.73,1.58,1.48,.299,.26,.42,.84,.96,0x2486bd,'diamond'],
 ['Volkswagen Polo',3.97,1.69,1.47,.305,.29,.44,.85,.965,0x982734,'slats'],
 ['Kia Seltos',4.32,1.8,1.64,.347,.28,.41,.855,.965,0xe29427,'tiger'],
 ['Honda City',4.56,1.75,1.49,.305,.28,.455,.70,.855,0xb6c1cd,'sedan'],
 ['Hyundai Creta',4.33,1.79,1.64,.35,.28,.42,.865,.96,0x223957,'split']
]
const dark=0x171c23,tyre=0x14171c,glass=0x253e50,chrome=0xd4dde1,bright=0xf3faff,
 amber=0xff931c,red=0xd91d24
// Keep each tyre, rim and its spokes in one mesh, centred on the axle.
// The body is already batched when this is called, so only the wheel rolls.
export function roadWheel(parent,paint,batch,x,z,r,spokes=5,width=.20){
 const g=group(),half=width/2
 cyl(g,paint(tyre),0,0,0,r,width,'x',24)
 // Shallow tread ribs also show rotation when viewed from behind.
 for(let i=0;i<12;i++){
  const a=i*pi/6
  box(g,paint(0x292c30),0,Math.cos(a)*r,Math.sin(a)*r,width*.91,.005,r*.08).rotation.x=a
 }
 for(const side of x===0?both:[Math.sign(x)]){
  const face=side*(half+.023)
  cyl(g,paint(chrome),side*(half+.005),0,0,r*.66,.012,'x',20)
  cyl(g,paint(0x313841),side*(half+.014),0,0,r*.56,.008,'x',20)
  for(let i=0;i<spokes;i++){
   const a=2*pi*i/spokes
   box(g,paint(0xd7dfe3),face,Math.cos(a)*r*.34,Math.sin(a)*r*.34,
    .016,r*.55,r*.131).rotation.x=a
  }
  cyl(g,paint(dark),side*(half+.036),0,0,r*.18,.017,'x',12)
  // An off-centre sidewall marking breaks the spokes' rotational symmetry.
  box(g,paint(0x70767a),side*(half+.003),r*.815,0,.008,r*.072,r*.32)
 }
 batch(g)
 const wheel=g.children[0]
 wheel.position.set(x,r,z)
 wheel.userData.radius=r
 parent.add(wheel)
}
export function makeCar(spec,paint,batch,color=spec[9]){
 const [name,L,W,H,R,a,b,c,d,,style]=spec
 const jeep=style==='jeep',classic=style==='classic',saloon=style==='sedan'
 const suv=['jeep','chrome','split','tiger'].includes(style)
 const g=group(),w=W/2,h=H*(classic?.585:jeep?.60:.635),roof=H-.074
 const z=u=>(u-.5)*L,axles=[jeep?.18:saloon?.195:.19,jeep?.798:saloon?.792:.813].map(z)
 const block=(col,...args)=>box(g,paint(col),...args)
 const wheel=(col,...args)=>cyl(g,paint(col),...args)
 const trim=(col,v,u,r=.017)=>line(g,paint(col),v,u,r,r)
 // Continuous tapered panels with chamfered corners. Each pair of rings
 // forms a body section, allowing separate bonnet, roof and boot slopes.
 function loft(col,rings){
  const points=[]
  for(let j=1;j<rings.length;j++){
   const p=rings[j-1],q=rings[j]
   for(let i=0;i<p.length;i++){
    const n=(i+1)%p.length
    points.push(...p[i],...p[n],...q[n],...p[i],...q[n],...q[i])
   }
  }
  for(const edge of [rings[0].slice().reverse(),rings.at(-1)])
   for(let j=2;j<edge.length;j++)points.push(...edge[0],...edge[j-1],...edge[j])
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(points.length/3*2,2))
  geo.computeVertexNormals()
  mesh(g,geo,paint(col))
 }
 const base=R*.69
 function lower(u,width,top){
  const x=w*width
  return [[-x*.93,base],[x*.93,base],[x,base+.09],[x,top-.095],[x*.93,top],[-x*.93,top],[-x,top-.095],[-x,base+.09]].map(([x,y])=>[x,y,z(u)])
 }
 loft(color,[lower(0,.91,h-.115),lower(.055,1,h-.09),lower(a,1,h),lower(d,1,h+.016),lower(1,.925,h-.048)])
 const rw=w*(jeep?.96:classic?.875:.81),bw=w*.955
 const pane=(u,v,x,y)=>[[-bw,h-.015,z(u)],[bw,h-.015,z(u)],[x,y,z(v)],[-x,y,z(v)]]
 loft(glass,[pane(a,b,rw,roof),pane(d,c,rw,roof)])
 const cap=jeep||style==='split'||style==='tiger'?dark:color
 const top=(u,x,y)=>[[-x,roof-.018,z(u)],[x,roof-.018,z(u)],[x*.94,y,z(u)],[-x*.94,y,z(u)]]
 loft(cap,[top(b-.008,rw+.021,H-.034),top(b+.08,rw+.027,H),top(c-.067,rw+.023,H),top(c+.012,rw+.016,H-.04)])
 const front=-L/2,rear=L/2
 const fascia=style==='chrome'||style==='split'||style==='tiger'
 // Windscreen sun strip and a narrow cowl below the wipers.
 const rake=(b-a)*L/(roof-h+.015)
 block(0x1d2c3d,0,roof-.045,z(b)-.045*rake-.009,rw*1.99,.071*Math.hypot(1,rake),.014).rotation.x=Math.atan(rake)
 block(dark,0,h+.009,z(a)-.016,w*1.82,.019,.065)
 for(const side of both){
  trim(dark,[w*side*.44-.27,h+.032,z(a)],[w*side*.44+.21,h+.032,z(a)],.019)
  // Split the front overhang into a bonnet and lower air dam.
  if(!classic)trim(jeep?dark:color,[side*w*.67,h-.082,z(.06)],[side*w*.73,h+.006,z(a)],.022)
  if(suv){
   block(dark,side*w*.81,base+.222,front-.047,.208,.257,.07)
   block(chrome,side*w*.81,base+.176,front-.094,.116,.042,.034)
   block(dark,side*w*.49,base+.076,rear+.065,w*.68,.091,.03)
   block(red,side*w*.75,base+.126,rear+.089,.148,.032,.019)
  }
  if(jeep){
   block(dark,side*(w+.058),base-.004,.08,.175,.062,L*.349)
   block(dark,side*w*.619,base+.252,front-.103,.083,.124,.14)
   block(0x445059,side*(w+.014),h-.047,z(.199),.028,.058,.212)
  }
 }
 if(!classic&&!jeep){
  const mid=(base+.24+h-.304)/2
  block(dark,0,mid,front-.013,w*1.26,Math.max(.13,h-.46-base),.072)
  for(let j=0;j<3;j++)block(0x39434d,0,mid-.046+j*.046,front-.055,w*1.18,.014,.018)
  if(fascia){
   block(0x84929b,0,base+.04,front-.081,w*1.31,.058,.045)
   for(const side of both)trim(style==='chrome'?chrome:dark,[side*w*.638,h-.209,front-.067],[side*w*.496,base+.221,front-.076],.045)
  }
 }
 for(const s of both){
  const sx=s*bw,rx=s*rw
  trim(color,[sx,h,z(a)],[rx,roof,z(b)],.067)
  trim(cap,[sx,h,z(d)],[rx,roof,z(c)],jeep?.145:.112)
  trim(suv?chrome:dark,[sx,h,z(a)],[sx,h+.018,z(d)],.029)
  const pillar=jeep?.695:saloon?.554:.57
  trim(dark,[sx,h,z(pillar)],[rx,roof,z(pillar+.008)],.064)
  if(suv&&!jeep)trim(dark,[sx,h,z(.773)],[rx,roof,z(.755)],.054)
  if(suv&&!jeep)block(0x89949f,s*rw*.88,H+.018,z((b+c)/2),.043,.045,L*(c-b)*.85)
  for(const u of jeep?[a,pillar]:[a,pillar,d-.064]){
   block(0x45484b,s*(w+.002),(h+base)/2,z(u),.01,h-base-.21,.012)
   if(u!==a)block(jeep?dark:chrome,s*(w+.018),h-.167,z(u-.052),.04,.036,.147)
  }
  block(suv?dark:0x424950,s*w,base+.085,0,.042,.095,L*.83)
  block(dark,s*w,h+.042,z(a+.065),.122,.04,.061)
  block(jeep?dark:color,s*(w+.081),h+.08,z(a+.067),.162,.108,.119)
  block(0x91b5c8,s*(w+.081),h+.08,z(a+.067)+.061,.134,.079,.013)
  for(const Z of axles)wheel(0x23272b,s*w,R*1.075,Z,R*1.075,.046,'x',20)
  if(jeep)for(const u of [.18,.798])block(dark,s*w,2*R+.023,z(u),.17,.105,R*2.48)
 }
 // Fascia, registration plates, lamps and individual grille details.
 const lamp=h-.245,Y=lamp-.069
 for(const end of both){
  const Z=end*L/2
  block(jeep||classic?dark:color,0,base+.127,Z,w*1.92,.18,.114)
  block(dark,0,base+.054,Z,w*1.78,.082,.125)
  if(end<0)block(dark,0,base+.15,Z-.061,w*1.18,.112,.026)
  const px=jeep&&end>0?w*.62:0,py=base+.154
  block(dark,px,py,Z+end*.08,.467,.124,.022)
  block(bright,px,py,Z+end*.094,.433,.096,.012)
  for(let i=-4;i<=4;i++)block(0x283039,px+i*.041,py,Z+end*.103,i%3?.022:.012,.05,.006)
 }
 const grilleW=w*(classic?1:jeep?1.23:style==='split'?1.47:1.19)
 const grilleH=classic?.154:jeep?.341:style==='slats'?.17:suv?.312:.216
 block(dark,0,Y,front-.019,grilleW,grilleH,.053)
 if(jeep){
  for(let i=-3;i<=3;i++)block(color,i*.145,Y,front-.054,.047,.339,.028)
  for(const s of both){
   wheel(dark,s*w*.748,lamp,front-.023,.145,.087,'z',18)
   wheel(bright,s*w*.748,lamp,front-.073,.111,.019,'z',18)
   wheel(amber,s*w*.75,lamp-.199,front-.066,.047,.025,'z',10)
  }
  wheel(tyre,0,h+.081,rear+.128,R*.964,.222,'z',18)
  wheel(0x515d68,0,h+.081,rear+.244,R*.574,.024,'z',12)
  wheel(dark,0,h+.081,rear+.263,.113,.025,'z',10)
 }else{
  if(style==='split'||style==='tiger'){
   for(let i=-4;i<=4;i++)for(let k of both)block(0x64717c,i*grilleW/10,Y+k*.054,front-.052,.057,.038,.021).rotation.z=k*.27
  }else for(let i=0;i<(style==='chrome'?3:2);i++)
   block(classic?0x555966:chrome,0,Y+grilleH*(.34-i*.30),front-.053,grilleW*.97,saloon||style==='chrome'?.042:.017,.018)
  for(const s of both){
   const X=s*w*.728
   block(dark,X,lamp,front-.02,w*.396,.16,.066)
   block(bright,X,lamp+.017,front-.061,w*.34,classic?.115:.079,.027).rotation.z=s*(classic?0:.14)
   block(amber,s*w*.882,lamp-.039,front-.07,.052,.057,.023)
   block(0x141b23,s*w*.73,base+.16,front-.065,.185,.11,.025)
   block(chrome,s*w*.73,base+.16,front-.082,.111,.053,.023)
   if(style==='split'||style==='tiger')block(bright,s*w*.884,lamp-.107,front-.077,.036,.176,.023)
  }
  if(style==='diamond')block(chrome,0,Y,front-.076,.128,.128,.038).rotation.z=pi/4
  else wheel(chrome,0,Y,front-.079,.067,.039,'z',12)
 }
 for(const s of both){
  const x=s*w*.771,vertical=classic||style==='split'||jeep
  block(0x62131d,x,h-.233,rear+.02,vertical?.193:.385,vertical?.258:.151,.068)
  block(red,x,h-.207,rear+.059,vertical?.147:.361,vertical?.204:.091,.028)
  block(bright,x,h-.254,rear+.076,.121,.036,.014)
  block(amber,x,h-.316,rear+.068,vertical?.13:.24,.033,.015)
  if(!vertical)block(red,s*w*.959,h-.205,rear-.216,.035,.092,.231)
 }
 if(!jeep){
  if(!saloon)block(0x921011,0,roof-.017,z(c)+.161,.348,.036,.017)
  if(suv||saloon)block(chrome,0,h-.289,rear+.049,w*1.32,.025,.034)
  block(chrome,0,h-.207,rear+.043,.104,.052,.037)
  if(!saloon)block(cap,0,roof+.012,z(c)+.063,rw*2,.045,.184)
  if(style==='tiger'||style==='split')block(0x98141f,0,h-.194,rear+.065,w*1.39,.033,.024)
 }
 g.name=name
 batch(g)
 for(const s of both)for(const Z of axles)
  roadWheel(g,paint,batch,s*(w-.05),Z,R,classic?4:jeep?6:5)
 return g
}
