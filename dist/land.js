import {T,group,mat,mesh,box,canvas,decal,pi,black,orange,white,bake} from './parts.js'
import {height,grid,build,pathAt,total,highwayStart,bridge,zones,signals} from './course.js'
const {cos,sin,abs,min,max,round,floor}=Math
export function surface(w,h,fn){
 let m=canvas(w,h,fn);m.transparent=false;m.depthWrite=true;m.map.anisotropy=4
 return m
}
export function board(g,text,x,y,z,width,h,angle=0,color='#14585a',ink='#fff'){
 let m=surface(512,128,c=>{
  c.fillStyle=color;c.fillRect(0,0,512,128);c.lineWidth=4;c.strokeStyle=ink;c.strokeRect(7,7,498,114)
  c.fillStyle=ink;c.font='bold 65px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(text,256,68,465)
 })
 let o=decal(g,m,x,y,z,width,h,angle)
 return o
}
export function sheet(g,m,W,H,vertex){
 let pos=[],uv=[],idx=[]
 for(let j=0;j<=H;j++)for(let i=0;i<=W;i++){
  let p=vertex(i,j)
  pos.push(...p);uv.push(i/W,j/H)
  if(i*j){let k=j*(W+1)+i;idx.push(k-W-2,k-W-1,k-1,k-W-1,k,k-1)}
 }
 let geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals()
 let o=mesh(g,geo,m);o.receiveShadow=true;o.userData.floor=true
 return o
}
const roadMaterials=[]
export function setRoadWetness(wet=0){
 const w=Math.max(0,Math.min(1,wet||0))
 for(const m of roadMaterials){
  m.roughness=.86-w*.62
  m.metalness=.04+w*.14
  m.envMapIntensity=.52+w*.88
 }
}
export function paving(w,h,paint){
 let base=surface(w,h,paint)
 let m=mat(0xefefef,.86,.04,{map:base.map,envMapIntensity:.52})
 m.userData.street=true
 roadMaterials.push(m)
 return m
}
export function roughRoad(scene){
 build()
 let root=group(scene),patches=[]
 for(let k=0;k<17;k++){
  let d=k*10-20
  let m=paving(440,400,(c,W,H)=>{
   let im=c.createImageData(W,H),p=im.data
   for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    let x=i/40-5.5,a=abs(x),s=d+10-j/40,h=height(x,s),noise=Math.random()-.5,
    slope=(height(x+.05,s)-height(x-.05,s)-height(x,s+.05)+height(x,s-.05))*6
    let dust=min(1,max(0,(a-2.38)*.92+.1*sin(s*4+x*11)+noise*.11))
    let col=92+50*dust+noise*38+sin(13*x+3*s)*3+6*cos(6*x-s)+5*sin(32*x+s)
    if(h<-.018&&s<27)col=44+noise*51+abs(h)*96
    if(h>.019&&s<51||a>3.45)col=135+noise*45+sin(21*x+s*11)*6
    let scale=min(1.48,max(.34,1+slope))
    let rgb=[col+6+17*dust,col,col-4-16*dust]
    if(abs(a-3.09)<.057&&noise>-.41)rgb=[237,179,52]
    if(abs(s-round(s/5)*5)<.055&&a<3.1&&a>2.45)rgb=[235,230,218]
    if(abs(s-120)<.42&&a<3.09)rgb=Array(3).fill((floor(x*2.4)+floor(s*2.4))&1?232:35)
    let b=(j*W+i)*4
    for(let ch=0;ch<3;ch++)p[b+ch]=(rgb[ch]+noise*19)*scale
    p[b+3]=255
   }
   c.putImageData(im,0,0)
  })
  let make=step=>sheet(root,m,110/step,100/step,(i,j)=>[(i*step-55)*.1,grid[(k*100+j*step)*111+i*step],-d-j*step*.1])
  let o=make(5);patches.push({d:d+5,o,make})
 }
 let posts=group(root)
 for(let d=-15;d<145;d+=10)for(let sign of [-1,1]){
  let x=sign*3.47,y=height(x,d)
  box(posts,black,x,y+.07,-d,.24,.14,.23);box(posts,white,x,y+.37,-d,.11,.72,.11)
  box(posts,black,x,y+.57,-d,.12,.18,.12);box(posts,orange,x,y+.57,-d,.13,.075,.13)
 }
 for(let [i,d] of [0,27,51,72,99].entries()){
  let x=-4.05,y=height(x,d)
  box(posts,black,x,.47+y,-d,.09,.99,.09)
  for(let sign of [1,-1])board(posts,'0'+(i+1)+'   '+zones[i].toUpperCase(),x,1.03+y,-d+.04*sign,1.79,.46,sign<0?pi:0,'#232e38','#ffbb57')
 }
 bake(posts)
 return {root,update(t){
  for(let p of patches){
   let near=abs(p.d+t.z)<20
   if(near&&!p.fine)p.fine=p.make(1)
   p.o.visible=!near;if(p.fine)p.fine.visible=near
  }
 }}
}
export function streets(root){
 let maps=[0,1].map(hwy=>paving(512,512,(c,W,H)=>{
  let im=c.createImageData(W,H),p=im.data
  for(let i=0;i<p.length;i+=4){
   let col=76+18*(Math.random()-.5)-5*cos((i/4%512)*pi/32)
   p[i]=col;p[i+1]=col+4;p[i+2]=col+8;p[i+3]=255
  }
  c.putImageData(im,0,0)
  for(let x of [12,500,128,384]){
   c.fillStyle='#e6e8df'
   if(x===128||x===384)for(let i=0;i<4;i++)c.fillRect(x-2,i*128+23,4,63)
   else c.fillRect(x-2,0,4,512)
  }
  c.fillStyle='#ffbd41';for(let x of [252,260])c.fillRect(x-2,0,4,512)
  if(hwy){c.fillStyle='#9ea39e';c.fillRect(245,0,22,512);for(let j=0;j<16;j++){c.fillStyle=j%2?'#292c2b':'#ffb832';c.fillRect(248,j*32,16,32)}}
 }))
 // Reduced segment count (72 optimized strips) spanning the full 1915 m open corridor.
 const n=72
 for(let k=0;k<n;k++){
  let st=k*total/n
  const segs=st>highwayStart-40&&st<highwayStart+220?10:6
  sheet(root,maps[+(st>=highwayStart)],4,segs,(i,j)=>{
   let s=(k+j/segs)*total/n,p=pathAt(s,i*4.5-9)
   return [p.x,bridge(-p.z,p.x),p.z]
  })
 }
 // Zebra crossings painted cleanly at every traffic signal and village crossing.
 const stripe=mat(0xeef1ea,.85,0)
 for(const sig of signals){
  const p=pathAt(sig.s),y=bridge(-p.z,p.x)+.025
  const zg=group(root,p.x,y,p.z);zg.rotation.y=p.yaw
  for(let x=-7.2;x<=7.2;x+=1.8)box(zg,stripe,x,0,0,.92,.02,3.4)
  box(zg,stripe,0,0,2.7,17.2,.02,.42)
  box(zg,stripe,0,0,-2.7,17.2,.02,.42)
 }
}
