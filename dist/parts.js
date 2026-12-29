import * as T from './three.js'
import {RoundedBoxGeometry} from './round.js'
import {mergeGeometries} from './buffer.js'
export {T}
export const pi=Math.PI, tau=pi*2, both=[-1,1], V=(...args)=>new T.Vector3(...args)
export const mat=(color,roughness=.56,metalness=.12,options={})=>new T.MeshStandardMaterial({color,roughness,metalness,...options})
export const black=mat(0x11151a,.62,.10,{envMapIntensity:.75}), rubber=mat(0x1e2126,.92,.02,{envMapIntensity:.45}), iron=mat(0x323942,.52,.55,{envMapIntensity:.85}),plastic=mat(0x313740,.62,.04,{envMapIntensity:.65}), deep=mat(0x080a0d,.90,.02,{envMapIntensity:.35}), rim=mat(0xb6bcc2,.26,.68,{envMapIntensity:1.05}),chrome=mat(0xe4e8ec,.09,.94,{envMapIntensity:1.25}), steel=mat(0x727c86,.30,.72,{envMapIntensity:1.0}),orange=mat(0xffad19,.32,.14,{emissive:0x603000}), white=mat(0xfaf8f2,.52,.04),lens=mat(0xe8f6ff,.14,.28,{emissive:0x646b70,envMapIntensity:1.15}),red=mat(0xbd131a,.34,.16,{envMapIntensity:.95})
const cache=new Map()
function geo(key,build){if(!cache.has(key))cache.set(key,build());return cache.get(key)}
export function group(p,x=0,y=0,z=0){let g=new T.Group;g.position.set(x,y,z);p?.add(g);return g}
export function mesh(p,g,m,x=0,y=0,z=0){let o=new T.Mesh(g,m);o.position.set(x,y,z);p.add(o);return o}
export function box(p,m,x,y,z,w,h,d,r=0){let o=mesh(p,r?geo([w,h,d,r].join(':'),()=>new RoundedBoxGeometry(w,h,d,1,r)):geo('b',()=>new T.BoxGeometry()),m,x,y,z);if(!r)o.scale.set(w,h,d);return o}
export function cyl(p,m,x,y,z,r,h,axis='y',n=20,r2=r){let o=mesh(p,geo('c'+[n,r2/r],()=>new T.CylinderGeometry(1,r2/r,1,n)),m,x,y,z);o.scale.set(r,h,r);if(axis==='z')o.rotation.x=pi/2;if(axis==='x')o.rotation.z=-pi/2;return o}
export function tor(p,m,x,y,z,r,t,axis='x',n=36){let o=mesh(p,geo('t'+[r,t,n],()=>new T.TorusGeometry(r,t,7,n)),m,x,y,z);if(axis==='x')o.rotation.y=pi/2;if(axis==='y')o.rotation.x=pi/2;return o}
export function line(p,m,a,b,r,flat=0){let u=V(...a),v=V(...b),dir=v.clone().sub(u),pos=u.lerp(v,.5)
let o=flat?box(p,m,...pos.toArray(),r,dir.length(),flat):cyl(p,m,...pos.toArray(),r,dir.length(),'y',8);o.quaternion.setFromUnitVectors(V(0,1,0),dir.normalize());return o}
export function path(p,m,points,r,flat=0){for(let i=1;i<points.length;i++)line(p,m,points[i-1],points[i],r,flat)}
// Plumb sections run along Z, side profiles along X.
export function panel(p,m,coords,z,d=.025,side=false,bevel=0){
let sh=new T.Shape(coords.map(([x,y])=>new T.Vector2(side?-x:x,y)))
let g=new T.ExtrudeGeometry(sh,{depth:d,bevelEnabled:!!bevel,bevelSegments:1,bevelSize:bevel,bevelThickness:bevel});g.translate(0,0,-d/2)
if(side)g.rotateY(pi/2)
return mesh(p,g,m,side?z:0,0,side?0:z)}
export const side=(p,m,xy,x,d=.025,r=0)=>panel(p,m,xy,x,d,true,r)
export function canvas(w,h,draw){
let c=document.createElement('canvas');c.width=w;c.height=h;let ctx=c.getContext('2d',{willReadFrequently:true});draw?.(ctx,w,h)
let map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
let m=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false});return m}
export function decal(p,m,x,y,z,w,h,rot=0){let o=mesh(p,geo('p',()=>new T.PlaneGeometry(1,1)),m,x,y,z);o.scale.set(w,h,1);o.rotation.y=rot;return o}
export function label(p,txt,x,y,z,w,h,rot=0,color='#f6f7f8',bg='',font='bold 82px Arial'){
let m=canvas(512,128,(c,W,H)=>{if(bg){c.fillStyle=bg;c.fillRect(0,0,W,H)}
c.font=font;c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.translate(W/2,H/2);c.scale(W*.91/c.measureText(txt).width,1);c.fillText(txt,0,6)})
return decal(p,m,x,y,z,w,h,rot)}
// Combine geometry within each rigid assembly, retaining independent joints.
export function bake(g){
g.updateWorldMatrix(true,true)
let inv=g.matrixWorld.clone().invert(), sets=new Map(), children=[]
g.traverse(o=>{if(o.isMesh){let m=o.material,geom=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geom.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld));if(!sets.has(m))sets.set(m,[]);sets.get(m).push(geom);children.push(o)}})
g.clear()
for(let [m,geoms] of sets){let geom=mergeGeometries(geoms);let part=mesh(g,geom,m,0,0,0);part.castShadow=part.receiveShadow=!m.transparent&&!m.isMeshBasicMaterial;part.renderOrder=m.userData.glass?3:0}
return g}
export function diskLogo(p,v,x,y,z,size,back=false){
let s=back?1:-1
if(v){
cyl(p,black,x,y,z,size,.012,'z',40);tor(p,chrome,x,y,z+s*.01,size*.89,.1*size,'z')
line(p,chrome,[x-s*.54*size,y+.55*size,z+s*.01],[x-s*size,y+size,z+s*.01],.16*size,.015)
box(p,chrome,x-s*.88*size,y+.91*size,z+s*.01,.34*size,.3*size,.012)
label(p,'V O L V O',x,y,z+s*.024,size*1.88,size*.58,back?0:pi,'#fff','#1c2a3a')
}else{
// Original VAJRA metallic brushed-chrome oval crest (stylized winged-V thunderbolt emblem — 100% original IP)
let m=canvas(256,160,(c,w,h)=>{
 let a=c.createLinearGradient(0,0,0,h);a.addColorStop(0,'#ffffff');a.addColorStop(.48,'#c6ccd3');a.addColorStop(1,'#55616d')
 c.fillStyle=a;c.beginPath();c.ellipse(128,80,122,74,0,0,tau);c.fill()
 c.strokeStyle='#1c232b';c.lineWidth=7;c.beginPath();c.ellipse(128,80,112,64,0,0,tau);c.stroke()
 c.fillStyle='#1b222a';c.beginPath();c.ellipse(128,80,106,58,0,0,tau);c.fill()
 // Stylized chrome winged-V crest
 const cg=c.createLinearGradient(0,28,0,132);cg.addColorStop(0,'#ffffff');cg.addColorStop(.55,'#d2d9e0');cg.addColorStop(1,'#7d8a96')
 c.fillStyle=cg
 c.beginPath()
 c.moveTo(42,46);c.lineTo(94,46);c.lineTo(128,104);c.lineTo(162,46);c.lineTo(214,46)
 c.lineTo(194,64);c.lineTo(170,64);c.lineTo(128,132);c.lineTo(86,64);c.lineTo(62,64);c.closePath();c.fill()
 // Center lightning spear accent
 c.fillStyle='#f25821'
 c.beginPath();c.moveTo(128,32);c.lineTo(142,64);c.lineTo(128,84);c.lineTo(114,64);c.closePath();c.fill()
})
decal(p,m,x,y,z+s*.01,size*2,size*1.3,back?0:pi)
}}
export function grille(p,x,y,z,w,h){
let m=canvas(512,128,(c,W,H)=>{c.fillStyle='#090c10';c.fillRect(0,0,W,H);c.fillStyle='#384047';for(let i=0;i<32;i++)for(let j=0;j<80;j++){let x=j*9+(i%2)*4.5,y=i*5;c.fillRect(x,y,6,1);c.fillRect(x,y,1,3)}})
m.transparent=false;m.depthWrite=true;decal(p,m,x,y,z,w,h,pi)}

