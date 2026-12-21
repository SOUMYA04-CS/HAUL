import {beams} from './lights.js'
import {T,V,pi,tau} from './parts.js'
// The white pad uses only projected witness marks and contact shadows.
// Keep the marks fixed in world space regardless of camera.
export function ground(canvas,cam,trucks){
const c=canvas.getContext('2d'), w=canvas.width,h=canvas.height
let f=h*.5*cam.projectionMatrix.elements[5],e=cam.matrixWorldInverse.elements
let at=(x,y,z)=>{
let d=-(x*e[2]+y*e[6]+z*e[10]+e[14])
if(d<.25)return null
return [w*.5+f*(e[0]*x+e[4]*y+e[8]*z+e[12])/d,h*.5-f*(e[1]*x+e[5]*y+e[9]*z+e[13])/d,d]}
let horizon=at(cam.position.x-e[2]*30000,0,cam.position.z-e[10]*30000)
let y=Math.max(0,Math.min(h,horizon?horizon[1]:0))
let l=c.createLinearGradient(0,-.01,0,h)
l.addColorStop(0,'#c1d1de');l.addColorStop(y/h*.92,'#e5ebef');l.addColorStop(y/h,'#f1f4f6');l.addColorStop(.42+y/h*.58,'#fafbfc');l.addColorStop(1,'#f2f4f6')
c.fillStyle=l;c.fillRect(0,0,w,h)
beams(c,trucks,at)
if(canvas.dataset.city){
 let sky=c.createLinearGradient(0,0,0,Math.max(y,1))
 sky.addColorStop(0,'#73b6e2');sky.addColorStop(1,'#f4eee0')
 c.fillStyle=sky;c.fillRect(0,0,w,y+.5)
 let land=c.createLinearGradient(0,y,0,h);land.addColorStop(0,'#c5c9a6');land.addColorStop(1,'#829655')
 c.fillStyle=land;c.fillRect(0,y,w,h-y)
 return
}
let X=Math.round(cam.position.x/5)*5,Z=Math.round(cam.position.z/5)*5
c.strokeStyle='rgb(124,143,164)'
for(let x=X-75;x<=X+75;x+=5)for(let z=Z-75;z<=Z+75;z+=5){
let a=at(x,0,z)
if(!a||a[0]<-10||a[0]>w+10||a[1]<0||a[1]>h+10)continue
let size=Math.min(2,f/(a[2]*40))
c.globalAlpha=.64*Math.max(0,1-a[2]/72)
c.lineWidth=Math.min(2.7,.65+size*.57)
c.beginPath()
for(let [dx,dz] of [[.112,0],[0,.112]]){
let A=at(x+dx,0,z+dz),B=at(x-dx,0,z-dz)
if(A&&B){c.moveTo(A[0],A[1]);c.lineTo(B[0],B[1])}}
c.stroke()
}
c.globalAlpha=1
}
export function stage(output,scene){
const gl=output.getContext('webgl2',{alpha:true,antialias:true})
if(!gl)return software(output)
const r=new T.WebGLRenderer({canvas:output,context:gl,antialias:true,alpha:true})
r.setClearColor(0x000000,0)
let sky=new T.HemisphereLight(0xfffffe,0xc7d2dd,1.45);scene.add(sky)
let key=new T.DirectionalLight(0xfff9ee,2.14)
key.castShadow=true;key.shadow.mapSize.set(2048,2048)
Object.assign(key.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:.5,far:80})
key.shadow.normalBias=.018;key.shadow.bias=-.00017;key.shadow.radius=3
scene.add(key,key.target)
let fill=new T.DirectionalLight(0xeaf2ff,1.17);fill.position.set(3,5,4);scene.add(fill)
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap
let mat=new T.ShadowMaterial({color:0x343744,opacity:.215})
let floor=new T.Mesh(new T.PlaneGeometry(80,80),mat);floor.rotation.x=-pi/2;floor.receiveShadow=true;scene.add(floor)
let w=512,h=256,env=new Float32Array(w*h*4)
for(let j=0;j<h;j++)for(let i=0;i<w;i++){
let y=j/h,x=i/w,k=4*(i+w*j),v=y<.42?.52:y<.52?.075:y<.63?.3:.9
if(y>.53&&y<.71&&(x<.135||x>.89||x>.39&&x<.593))v=2.7
if(y>.78&&y<.85)v=2.1
env.set([v*.94,v*.98,v*1.07,1],k)}
let map=new T.DataTexture(env,w,h,T.RGBAFormat,T.FloatType);map.mapping=T.EquirectangularReflectionMapping;map.needsUpdate=true
scene.environment=map;scene.environmentIntensity=.67
return {resize:(w,h)=>r.setSize(w,h,false),viewport:(w,h)=>r.setViewport(0,0,w,h),draw(scene,cam,target,thumb){
r.shadowMap.autoUpdate=!thumb || !key.shadow.map;floor.visible=!thumb&&!scene.userData.extra;floor.position.set(target.x,0,target.z);key.target.position.copy(target);key.position.copy(target).add(V(-7,14,-8));r.render(scene,cam)
},gpu:true}
}
// Software rasterizer for browsers without WebGL 2. Uses the same meshes,
// depth buffer, dynamic dash textures and camera transforms as the GPU path.
function software(out){
let ctx=out.getContext('2d'),buffer,depth,rgba,W,H,nd=new T.Matrix3,model=new T.Matrix4,
verts=new Float32Array(0),col=new T.Color
let texCache=new WeakMap
// Intersect edges with the near plane in camera space. Projecting a roof
// or wall vertex behind the eye as if it were in front can fill the screen.
const polygon=new Int32Array(4)
function cut(v,i,j,out){
 const t=(.025-v[i+5])/(v[j+5]-v[i+5]),u=1-t
 v[out]=W*.5+40*(u*(v[i]-W*.5)/v[i+2]+t*(v[j]-W*.5)/v[j+2])
 v[out+1]=H*.5+40*(u*(v[i+1]-H*.5)/v[i+2]+t*(v[j+1]-H*.5)/v[j+2])
 v[out+2]=40
 for(let k=3;k<8;k++)v[out+k]=v[i+k]*u+v[j+k]*t
}
function resize(w,h){
W=out.width=w;H=out.height=h;buffer=ctx.createImageData(W,H);rgba=buffer.data;depth=new Float32Array(W*H)}
function draw(scene,camera,target,thumb){
depth.fill(0);rgba.fill(0)
scene.updateMatrixWorld();camera.updateMatrixWorld()
let list=[]
scene.traverseVisible(o=>{if(o.isMesh)list.push(o)})
list.sort((a,b)=>(a.material.transparent-b.material.transparent)||(a.renderOrder-b.renderOrder))
let f=H*.5*camera.projectionMatrix.elements[5],eye=camera.position
for(let o of list){
let m=o.material,geo=o.geometry,uv=geo.attributes.uv?.array,idx=geo.index?.array,pt=geo.attributes.position.array,norm=geo.attributes.normal.array
if(!m.visible||m.opacity===0)continue
model.multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld)
if(!geo.boundingSphere)geo.computeBoundingSphere()
let s=geo.boundingSphere,e=model.elements,b=s.center,d=-(b.x*e[2]+b.y*e[6]+b.z*e[10]+e[14]),r=s.radius*model.getMaxScaleOnAxis()
if(d+r<.03||d>155&&o.frustumCulled)continue
let xf=e[0]*b.x+e[4]*b.y+e[8]*b.z+e[12],yf=e[1]*b.x+e[5]*b.y+e[9]*b.z+e[13]
if(Math.abs(xf)>(d+r)*W/(2*f)+r||Math.abs(yf)>(d+r)*H/(2*f)+r)continue
let tex=null,tw=0,th=0
if(m.map){
let i=m.map.image,entry=texCache.get(m.map)
if(!entry||entry.rev!==m.map.version){entry={rev:m.map.version,data:i.getContext('2d').getImageData(0,0,i.width,i.height).data};texCache.set(m.map,entry)}
tex=entry.data;tw=i.width;th=i.height}
let world=o.matrixWorld.elements,n=nd.getNormalMatrix(o.matrixWorld).elements
col.copy(m.color).convertLinearToSRGB()
let rr=col.r*255,gg=col.g*255,bb=col.b*255,shine=m.metalness||0,glass=m.userData.glass
let lit=!m.isMeshBasicMaterial,er=lit?m.emissive.r*m.emissiveIntensity*132:0,eg=lit?m.emissive.g*m.emissiveIntensity*132:0,eb=lit?m.emissive.b*m.emissiveIntensity*132:0
let colors=geo.attributes.color?.array,street=m.userData.street?scene.userData.truck:null
let cs=street?Math.cos(street.yaw):0,sn=street?Math.sin(street.yaw):0
let count=pt.length/3
if(verts.length<(count+2)*8)verts=new Float32Array((count+2)*8)
let v=verts
for(let i=0,j=0;i<pt.length;i+=3,j+=8){
let x=pt[i],y=pt[i+1],z=pt[i+2],D=-(e[2]*x+e[6]*y+e[10]*z+e[14])
let inv=1/Math.max(.025,D)
v[j]=W*.5+f*(e[0]*x+e[4]*y+e[8]*z+e[12])*inv
v[j+1]=H*.5-f*(e[1]*x+e[5]*y+e[9]*z+e[13])*inv
v[j+2]=inv
if(lit){
let a=norm[i],b=norm[i+1],c=norm[i+2],nx=n[0]*a+n[3]*b+n[6]*c,ny=n[1]*a+n[4]*b+n[7]*c,nz=n[2]*a+n[5]*b+n[8]*c,
k=1/Math.sqrt(nx*nx+ny*ny+nz*nz+.000001)
nx*=k;ny*=k;nz*=k
let vx=eye.x-world[0]*x-world[4]*y-world[8]*z-world[12],vy=eye.y-world[1]*x-world[5]*y-world[9]*z-world[13],vz=eye.z-world[2]*x-world[6]*y-world[10]*z-world[14],
q=1/Math.sqrt(vx*vx+vy*vy+vz*vz+.000001),N=(nx*vx+ny*vy+nz*vz)*q,ref=ny*2*N-vy*q,
sun=Math.max(0,-.438*nx+.747*ny-.49*nz)
v[j+3]=.626+.11*ny+.49*sun+.113*Math.max(0,.665*nx+.5*ny+.57*nz)+shine*(ref>.03?.11:-.21)
let fres=1-Math.min(1,Math.abs(N))
v[j+4]=(1-m.roughness)*((fres*fres*fres)*94+(ref>.18&&ref<.36?36:ref>.68?19:2))+(glass?3:0)
}
if(street){
 let dx=x-street.x,dz=z-street.z,side=Math.abs(dx*cs-dz*sn),along=dz*cs+dx*sn+street.rear
 let shadow=Math.max(0,Math.min(1,(2.19-side)*.93,(along+1)*.89,(street.L+1-along)*.9))
 v[j+3]=1-shadow*.66+(street.headlights&&along<0?Math.max(0,1+along*.048)*Math.max(0,1-side/5)*.45:0)
}
v[j+5]=D;if(tex){v[j+6]=uv[i/3*2];v[j+7]=uv[i/3*2+1]}
}
let len=Math.min(idx?idx.length:count,geo.drawRange.count),op=m.opacity
for(let i=0;i<len;i+=3){
let a=8*(idx?idx[i]:i),b=8*(idx?idx[i+1]:i+1),c=8*(idx?idx[i+2]:i+2),original=a
if(v[a+5]<.025&&v[b+5]<.025&&v[c+5]<.025)continue
let size=3
if(v[a+5]<.025||v[b+5]<.025||v[c+5]<.025){
 size=0
 let spare=count*8
 for(let q=0;q<3;q++){
  let from=q===0?a:q===1?b:c,to=q===0?b:q===1?c:a
  if(v[from+5]>=.025)polygon[size++]=from
  if((v[from+5]>=.025)!==(v[to+5]>=.025)){
   cut(v,from,to,spare);polygon[size++]=spare;spare+=8
  }
 }
 a=polygon[0];b=polygon[1];c=polygon[2]
}
for(let face=2;face<size;face++){
if(face===3){b=c;c=polygon[3]}
let ax=v[a],ay=v[a+1],bx=v[b],by=v[b+1],cx=v[c],cy=v[c+1],
ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay,area=ux*vy-uy*vx
if(area>=-.025)continue
let x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.floor(Math.max(ax,bx,cx))),
y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.floor(Math.max(ay,by,cy)))
if(x1<x0||y1<y0)continue
if(colors){
 let k=original/8*3
 rr=255*Math.sqrt(colors[k]);gg=255*Math.sqrt(colors[k+1]);bb=255*Math.sqrt(colors[k+2])
}
let iz=v[a+2],jz=v[b+2],kz=v[c+2],ub=a+6,vb=b+6,wb=c+6
let dx=vy/area,dy=-vx/area,ex=-uy/area,ey=ux/area
for(let y=y0;y<=y1;y++){
let l=(x0-ax)*dx+(y-ay)*dy,g=(x0-ax)*ex+(y-ay)*ey
for(let x=x0,k=y*W+x0;x<=x1;x++,k++,l+=dx,g+=ex){
let h=1-l-g
if(l<-.00002||g<-.00002||h<-.00002)continue
let z=h*iz+l*jz+g*kz
if(z<=depth[k])continue
let R=rr,G=gg,B=bb,alpha=op
if(tex){let p=h*iz/z,q=l*jz/z,r=g*kz/z
let u=Math.min(tw-1,Math.max(0,(tw*(p*v[ub]+q*v[vb]+r*v[wb]))|0)),w=Math.min(th-1,Math.max(0,(th*(1-p*v[ub+1]-q*v[vb+1]-r*v[wb+1]))|0)),o=(u+w*tw)*4
R=tex[o];G=tex[o+1];B=tex[o+2];alpha*=tex[o+3]/255
if(street){let light=p*v[a+3]+q*v[b+3]+r*v[c+3];R*=light;G*=light;B*=light}
if(alpha<.005)continue
}else if(lit){
let light=h*v[a+3]+l*v[b+3]+g*v[c+3],m=h*v[a+4]+l*v[b+4]+g*v[c+4]
R=R*light+m+er;G=G*light+m+eg;B=B*light+m+eb}
let p=k*4
if(alpha<.998){let q=rgba[p+3]*(1-alpha)/255,A=alpha+q
rgba[p]=(R*alpha+rgba[p]*q)/A;rgba[p+1]=(G*alpha+rgba[p+1]*q)/A;rgba[p+2]=(B*alpha+rgba[p+2]*q)/A;rgba[p+3]=A*255}
else{rgba[p]=R;rgba[p+1]=G;rgba[p+2]=B;rgba[p+3]=255;depth[k]=z}
}
}
}
}
}
ctx.putImageData(buffer,0,0)
}
return {resize,draw,gpu:false}
}
