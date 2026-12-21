import {eicher,volvo} from './front.js'
import {halos} from './lights.js'
import {T,pi,tau,both,V,mat,group,mesh,box,cyl,tor,line,path,panel,side,label,decal,bake,canvas,black,rubber,iron,plastic,deep,rim,chrome,steel,orange,white,lens,red,diskLogo,grille} from './parts.js'
const foil=mat(0xc2d1dd,.12,.65),light=mat(0xeaf8ff,.23,.27,{emissive:0x8799a4}), graphite=mat(0x20242b,.37,.38),darkGrey=mat(0x101319,.38,.04)
export function bumper(t,p){
let {v,paint:m}=t
box(p,deep,0,1.134,.491,2.19,.72,.62,.09)
box(p,black,0,.539,.394,2.274,.211,.74,.061)
box(p,black,0,.954,.73,1.845,.559,.612,.074)
box(p,iron,0,.542,.71,1.425,.182,.657,.035)
for(let s of both)box(p,rubber,s*.994,.983,1.439,.349,.194,.973,.072)
if(v)volvo(p,t)
else eicher(p,t)
halos(t,p)
for(let s of both){
let f=[[.736,.56],[.758,.979],[1.04,1.251],[1.877,1.251],[2.176,.982],[2.215,.676],[2.113,.655],[2.025,.973],[1.81,1.14],[1.132,1.14],[.91,.933],[.844,.56]]
side(p,v?iron:m,f,s*1.099,.304,.021)
if(!v)side(p,orange,[[.951,1.155],[1.047,1.24],[1.862,1.24],[1.963,1.155]],s*1.264,.009)
box(p,deep,s*1.051,.851,.48,.213,.71,.532)
for(let j=0;j<3;j++){box(p,iron,s*1.115,.482+j*.268,.529,.243,.073,.519,.01)
box(p,steel,s*1.223,.501+j*.268,.529,.038,.034,.49)
for(let z=.322;z<.771;z+=.055)box(p,black,s*1.244,.5+j*.268,z,.006,.017,.028)}
}}
export function exterior(t,p){
const {v,paint:m}=t
let W=v?1.237:1.16,H=v?3.328:3.268,back=v?2.367:2.488
let glass=t.glass=mat(0x354654,.13,.34,{transparent:true,opacity:.64,side:T.DoubleSide,depthWrite:false})
glass.userData.glass=true
box(p,m,0,1.589,1.251,W*2,.463,2.322,.059)
box(p,m,0,1.899,.221,W*2,.466,.265,.052)
for(let s of both)box(p,m,s*(W-.056),1.936,1.338,.112,.447,back-.267,.026)
box(p,m,0,1.934,back-.133,W*2,.43,.182,.034)
t.mirrors=[]
box(p,m,0,1.427,1.597,W*2,.364,back-1.597,.064)
box(p,m,0,2.563,back-.086,W*2,1.352,.171,.046)
box(p,m,0,H-.098,(back+.32)/2,W*2,.202,back-.27,.085)
box(p,m,0,H-.046,(back+.345)/2,W*1.91,.16,back-.392,.078)
for(let i=-4;i<=4;i++)box(p,m,i*.205,H+.034,1.434,.102,.026,1.51,.012)
let angle=.226
function wind(m,y,z,w,h,d,r){let o=box(p,m,0,y,z,w,h,d,r);o.rotation.x=angle;return o}
wind(glass,2.599,.221,2*W-.126,1.077,.012,0)
wind(black,2.104,.089,2*W-.098,.088,.049,.019)
wind(black,3.087,.323,2*W-.109,.073,.071,.017)
wind(darkGrey,2.043,.075,2*W-.156,.065,.077,.019)
if(v){
wind(graphite,3.122,.205,2.488,.159,.342,.034)
wind(steel,3.123,.022,2.375,.046,.011)
for(let x of [-1.083,-.233,0,.233,1.083])box(p,t.drl,x,3.219,.205,.086,.049,.143,.012)
box(p,graphite,0,1.881,.135,2.377,.35,.161,.058)
let xy=[[-1.208,2.065],[1.208,2.065],[1.151,1.839],[.876,1.7],[-.876,1.7],[-1.151,1.839]]
panel(p,graphite,xy,.044,.064,false,.012)
box(p,chrome,0,1.971,-.005,2.016,.028,.042,.008)
line(p,chrome,[.563,1.722,-.035],[-.553,1.965,-.035],.047,.026)
diskLogo(p,true,0,1.846,-.058,.108)
box(p,iron,0,1.464,.07,1.89,.232,.144,.048)
grille(p,0,1.461,-.008,1.16,.139)
label(p,'V O L V O',.756,1.483,-.017,.293,.079,pi)
label(p,'FMX',-.759,1.483,-.016,.233,.102,pi,'#efefef','','italic bold 86px Arial')
}else{
let shape=[[-1.017,1.872],[1.017,1.872],[.866,1.609],[.657,1.534],[.571,1.412],[-.571,1.412],[-.657,1.534],[-.866,1.609]]
panel(p,black,shape,.073,.073,false,.009)
panel(p,iron,[[-.723,1.834],[.723,1.834],[.62,1.673],[-.62,1.673]],.021,.022)
for(let s of both){
for(let j=0;j<4;j++)line(p,plastic,[s*(.669+j*.023),1.615+j*.072,.018],[s*(.838+j*.04),1.653+j*.072,.018],.027,.022)
line(p,white,[s*.839,1.451,.061],[s*1.135,1.489,.069],.034,.018)
}
diskLogo(p,false,0,1.751,-.029,.127)
label(p,'E I C H E R',0,1.573,.003,1.014,.164,pi)
label(p,'Pro 6048 XP',-.827,1.966,.061,.455,.101,pi,'#ffffff','','italic bold 86px Arial')
label(p,'NON STOP',.854,1.957,.062,.29,.077,pi)
for(let x of [-.41,-.17,.17,.41])box(p,steel,x,1.46,.029,.151,.021,.03)
}
for(let s of both){
const x=s*W
// Swept A-pillar, split door surround and quarter light.
line(p,m,[s*(W-.058),2.052,.147],[s*(W-.088),3.167,.393],.098)
line(p,black,[s*(W-.113),2.101,.103],[s*(W-.116),3.136,.337],.026)
box(p,m,s*(W-.069),2.607,(back+1.73)*.5,.141,1.156,back-1.693,.034)
let coords=[[.176,2.108],[.404,3.06],[.478,3.096],[1.592,3.096],[1.737,2.961],[1.737,2.212],[1.65,2.114]]
side(p,glass,coords,x,.006)
path(p,black,[...coords,coords[0]].map(([z,y])=>[x,y,z]),.035)
line(p,black,[x,2.116,.626],[x,3.086,.655],.019)
let door=[[.177,2.08],[.468,3.136],[1.715,3.136],[1.845,2.98],[1.845,1.514],[1.713,1.336],[.988,1.336],[.791,1.19],[.219,1.19],[.177,2.08]]
path(p,iron,door.map(([z,y])=>[x+s*.004,y,z]),.008)
side(p,m,[[.228,1.48],[.846,1.482],[1.044,1.352],[1.726,1.352],[1.84,1.492],[1.84,1.616],[.228,1.697]],x,.04,.006)
box(p,deep,x+s*.016,1.839,1.581,.058,.103,.272,.022)
box(p,plastic,x+s*.045,1.85,1.589,.043,.046,.241,.018)
cyl(p,rim,x+s*.069,1.835,1.668,.013,.018,'x')
label(p,v?'460':'E I C H E R',x+s*.022,1.893,v?2.062:.953,v?.289:.433,.095,s*pi/2,v?'#262c32':'white')
if(v){label(p,'D 1 1',x+s*.023,1.786,2.061,.223,.074,s*pi/2,'#21272b');box(p,black,x,3.181,1.924,.104,.173,.753,.039)}
box(p,black,x,1.473,.397,.065,.084,.172,.012)
box(p,t.flash[s],x+s*.036,1.473,.397,.047,.055,.128,.008)
// Exterior mirrors and support tubes
let u=s*(W+.248)
path(p,black,[[s*(W-.015),3.107,.435],[u,3.056,.42],[u,2.138,.364],[s*(W+.012),2.004,.377]],.023)
for(let [y,h] of [[2.734,.454],[2.341,.259]]){
let g=group(p,u,y,.464);g.rotation.y=-s*.22
box(g,black,0,0,0,.261,h,.177,.045);box(g,foil,0,0,.093,.226,h-.043,.018,.008)
let tex=canvas(160,h>.3?292:158)
tex.transparent=false;tex.depthWrite=true;tex.visible=false
decal(g,tex,0,0,.104,.222,h-.047)
t.mirrors.push({s,top:h>.3,tex})
}
box(p,black,x,2.055,.38,.087,.179,.199,.032)
box(p,black,x,3.098,.459,.1,.087,.179,.016)
box(p,black,s*.54,2.011,.026,.235,.07,.087,.021)
let X=s*.526
line(p,black,[X+.256,2.025,-.017],[X-.136,2.204,.041],.016)
line(p,black,[X-.413,2.19,.042],[X+.408,2.232,.056],.022,.026)
line(p,steel,[X-.408,2.204,.029],[X+.402,2.246,.043],.006)
}
line(p,black,[-.679,H,.697],[-.669,H+.264,.817],.008)
}

