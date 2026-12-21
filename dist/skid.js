import {T} from './parts.js'
import {bridge,locate,height} from './course.js'
import {linkHeight,onLinkRoad} from './garage.js'

// Lateral slip is measured by grip.js. At high brake demand, approximate
// longitudinal scrub from the available grip and dynamic axle loading.
export function skidStrength(t,front){
 const v=Math.abs(t.speed)
 if(v<3||!t.travel||t.guided||t.auto||t.ride?.auto)return 0
 const slip=Math.abs(front?t.frontSlip:t.rearSlip)
 const transfer=Math.max(0,-t.acc)*t.cg/(9.81*t.wheelbase)
 const weight=front?t.load+transfer:1-t.load-transfer
 const bias=front?t.load+.055:1-t.load-.055
 const demand=t.brake*t.brakeForce*bias/(t.mass*9.81*(t.ride?.65:.76)*Math.max(.12,weight))
 return Math.min(1,Math.max(0,(slip-(front?.105:.09))*5,(demand-.785)*5))*Math.min(1,(v-3)/3)
}
function ground(mode,x,z){
 if(mode==='flat')return 0
 if(mode==='lane')return height(x,-z)
 if(onLinkRoad(x,z)&&Math.hypot(x-78,z)>87.4)return linkHeight(x,z)
 return Math.abs(locate(x,z).offset)<9.6?bridge(-z):0
}

// Six continuous strips in a single reusable geometry. Samples follow
// the centres of the front tyre pair and the two pairs of rear twins.
export function createSkids(scene,capacity=1800){
 const canvas=document.createElement('canvas')
 canvas.width=64;canvas.height=64
 const c=canvas.getContext('2d'),im=c.createImageData(64,64)
 for(let j=0;j<64;j++)for(let i=0;i<64;i++){
  const k=(j*64+i)*4
  im.data[k]=18;im.data[k+1]=19;im.data[k+2]=22
  const edge=Math.min(1,i/6,(63-i)/6)
  const groove=i%15<2?.48:1
  im.data[k+3]=edge*groove*(1-j/64)*(195+23*Math.sin(i*16.25))
 }
 c.putImageData(im,0,0)
 const map=new T.CanvasTexture(canvas)
 map.colorSpace=T.SRGBColorSpace
 const geo=new T.BufferGeometry()
 const pos=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage)
 const uv=new T.BufferAttribute(new Float32Array(capacity*8),2).setUsage(T.DynamicDrawUsage)
 const indices=[]
 for(let i=0;i<capacity*4;i+=4)indices.push(i,i+1,i+2,i+2,i+1,i+3)
 geo.setIndex(indices);geo.setAttribute('position',pos);geo.setAttribute('uv',uv)
 geo.setAttribute('normal',new T.BufferAttribute(new Float32Array(capacity*12),3))
 const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide}))
 mesh.renderOrder=3;mesh.frustumCulled=false;mesh.visible=false
 mesh.name='Tyre rubber';scene.add(mesh)
 const last=[]
 let cursor=0,count=0,previous
 function write(index,p){
  pos.setXYZ(index,p.x0,p.y0,p.z0);pos.setXYZ(index+1,p.x1,p.y1,p.z1)
  uv.setXY(index,0,p.alpha);uv.setXY(index+1,1,p.alpha)
 }
 function update(t,mode){
  if(previous!==t){previous=t;last.length=0}
  const front=skidStrength(t,true),back=skidStrength(t,false)
  if(!front&&!back){last.length=0;return}
  const cs=Math.cos(t.yaw),sn=Math.sin(t.yaw)
  for(let i=0;i<6;i++){
   const alpha=i<2?front:back
   if(alpha<.035){last[i]=null;continue}
   const across=(i%2?1:-1)*(i<2?1.062:i<4?.754:1.055)
   const along=i<2?t.axes[0]-t.rear:0
   const x=t.x+cs*across+sn*along,z=t.z-sn*across+cs*along
   const old=last[i],distance=old?Math.hypot(x-old.x,z-old.z):0
   if(old&&distance<((mode==='lane'||t.ride?.link) ? .16 : .34))continue
   const width=i<2?.151:.134
   const x0=x-cs*width,x1=x+cs*width,z0=z+sn*width,z1=z-sn*width
   const p={x,z,x0,x1,z0,z1,alpha:Math.min(.99,.16+alpha*.83),
    y0:ground(mode,x0,z0)+.024,y1:ground(mode,x1,z1)+.024}
   last[i]=p
   if(!old||distance>1.5)continue
   write(cursor*4,old);write(cursor*4+2,p)
   cursor=(cursor+1)%capacity;count=Math.min(count+1,capacity)
   geo.setDrawRange(0,count*6)
   pos.needsUpdate=true;uv.needsUpdate=true;geo.boundingSphere=null
   mesh.visible=true
  }
 }
 function clear(){
  count=cursor=last.length=0;mesh.visible=false
  geo.setDrawRange(0,0);pos.array.fill(0);geo.boundingSphere=null
 }
 return {update,clear,get count(){return count}}
}
