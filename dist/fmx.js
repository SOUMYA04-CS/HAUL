// Adapted from "volvo fmx" by yarifmx (CC BY 4.0). Full credit in the
// controls dialog and GLB metadata. Coordinates are metres, nose along -Z.
import {T,mat,mesh,group,box,cyl,side,bake,decal,canvas,label,both,pi,iron,black,steel,plastic} from './parts.js'
import {halos} from './lights.js'

// Only the bundled model's static, indexed KHR_mesh_quantization layout.
// Expand once because the software renderer also reads raw float arrays.
export function decodeFMX(data){
 const header=new DataView(data),size=header.getUint32(12,true)
 if(header.getUint32(0,true)!==0x46546c67||header.getUint32(8,true)!==data.byteLength)
  throw Error('Incomplete FMX model')
 const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)))
 function attribute(id,Type,width){
  const a=gltf.accessors[id],view=gltf.bufferViews[a.bufferView]
  return new Type(data,28+size+view.byteOffset,a.count*width)
 }
 const parts={}
 for(const node of gltf.nodes){
  const part=gltf.meshes[node.mesh].primitives[0]
  const p=attribute(part.attributes.POSITION,Int16Array,4)
  const n=attribute(part.attributes.NORMAL,Int8Array,4)
  const indices=attribute(part.indices,Uint16Array,1)
  const pos=new Float32Array(p.length/4*3),normal=new Float32Array(pos.length)
  for(let i=0,j=0;i<p.length;i+=4,j+=3)for(let k=0;k<3;k++){
   pos[j+k]=p[i+k]*node.scale[k]
   normal[j+k]=n[i+k]/127
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setAttribute('normal',new T.BufferAttribute(normal,3))
  g.setIndex(new T.BufferAttribute(indices,1))
  parts[node.name]=g
 }
 for(const name of ['paint','trim','grille','step','alloy','glass','head','drl','turnL','turnR','frame',
  'guard1L','guard1R','guard2L','guard2R','guard3L','guard3R']){
  if(!parts[name])throw Error('Missing FMX part '+name)
 }
 return parts
}
export async function loadFMX(){
 const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),6500)
 try{
  const response=await fetch(new URL('./fmx.glb',import.meta.url),{signal:abort.signal})
  if(!response.ok)throw Error('HTTP '+response.status)
  return decodeFMX(await response.arrayBuffer())
 }catch(error){
  console.warn('Using the original Volvo while the FMX model is unavailable',error)
  return null
 }finally{clearTimeout(timeout)}
}

export function attachFMX(t,base,skin){
 const parts=t.fmx
 const glass=t.glass=mat(0x304658,.14,.26,{transparent:true,opacity:.59,depthWrite:false})
 glass.userData.glass=true
 const materials={paint:t.paint,glass,head:t.headGlass,drl:t.drl,
  turnL:t.flash[-1],turnR:t.flash[1],frame:iron,step:mat(0x424950,.6,.3),
  trim:mat(0x252c32,.55,.22),grille:mat(0x101419,.7,.16),alloy:mat(0xc0cbd1,.27,.53)}
 // Frame follows chassis pitch and roll. Cab parts follow the suspended cab.
 for(const [name,material] of Object.entries(materials)){
  const o=mesh(name==='frame'?base:skin,parts[name],material)
  o.name='FMX '+name
  o.castShadow=o.receiveShadow=name!=='glass'
  if(name==='glass')o.renderOrder=3
 }
 // The six guards were recentered around the original wheel pivots.
 for(const {i,s,guard} of t.wheels)if(i){
  const o=mesh(guard,parts['guard'+i+(s<0?'L':'R')],iron,-guard.position.x)
  o.castShadow=o.receiveShadow=true
 }
 // The source is a bare frame. Fit the tipper subframe and rear hinge
 // between its rails and the existing bed, clear of the moving mudguards.
 const mountings=group(base),lining=group(skin)
 for(const s of both){
  box(mountings,iron,s*.47,1.193,5.61,.14,.282,5.23)
  box(mountings,steel,s*.47,1.302,5.61,.18,.043,5.23)
  cyl(mountings,iron,s*.59,1.207,8.035,.134,.32,'x')
  cyl(mountings,steel,s*.59,1.207,8.035,.082,.35,'x')
  // Interior faces of the door and B-pillar, around the imported glass.
  side(lining,plastic,[[.36,1.79],[2.18,1.79],[2.18,3.13],[.35,3.13],
   [.35,2.57],[.52,2.71],[.77,2.80],[1.368,2.84],[1.368,2.145],
   [.51,1.94],[.36,1.94]],s*1.157,.056)
  box(lining,plastic,s*1.116,2.53,.368,.091,1.04,.093,.024).rotation.x=.161
 }
 for(const z of [3.1,4.72,6.68,8.04])box(mountings,iron,0,1.21,z,1.19,.211,.14)
 bake(mountings);bake(lining)
 t.mirrors=[]
 for(const s of both){
  for(const [y,h,z] of [[2.54,.378,.692],[2.148,.192,.65]]){
   const mount=group(skin,s*1.482,y,z)
   mount.rotation.y=-s*.15
   box(mount,black,0,0,-.007,.196,h+.019,.011,.005)
   const tex=canvas(160,h>.3?292:158)
   tex.transparent=false;tex.depthWrite=true;tex.visible=false
   decal(mount,tex,0,0,0,.173,h-.007)
   t.mirrors.push({s,top:h>.3,tex})
  }
 }
 box(skin,black,0,.929,-.108,.534,.158,.032,.012)
 label(skin,'WB 25 F 0411',0,.93,-.126,.49,.124,pi,'#191a19','#ffc327','bold 89px Arial')
 halos(t,base,skin)
}
