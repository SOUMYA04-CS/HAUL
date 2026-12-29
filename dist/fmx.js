// Adapted from "volvo fmx" by yarifmx (CC BY 4.0). Full credit in the
// controls dialog and GLB metadata. Coordinates are metres, nose along -Z.
import {T,mat,mesh,group,box,side,bake,label,both,pi,iron,black,plastic} from './parts.js'
import {createTruckGlassMaterial} from './graphics.js'
import {addMirror,auxiliaryMirrors} from './mirrors.js'
import {halos} from './lights.js'

// The bundled GLB uses tightly packed float positions and source normals.
// Guard translations are provided by the wheel rig during assembly.
export function decodeFMX(data){
 const header=new DataView(data),size=header.getUint32(12,true)
 if(header.getUint32(0,true)!==0x46546c67||header.getUint32(8,true)!==data.byteLength)
  throw Error('Incomplete FMX model')
 const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)))
 function attribute(id,width){
  const a=gltf.accessors[id],view=gltf.bufferViews[a.bufferView]
  const Type={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
  const values=new Type(data,28+size+view.byteOffset,a.count*width)
  return new T.BufferAttribute(values,width)
 }
 const parts={}
 let triangles=0
 for(const node of gltf.nodes){
  const part=gltf.meshes[node.mesh].primitives[0]
  const g=new T.BufferGeometry()
  g.setAttribute('position',attribute(part.attributes.POSITION,3))
  g.setAttribute('normal',attribute(part.attributes.NORMAL,3))
  g.setIndex(attribute(part.indices,1))
  triangles+=g.index.count/3
  parts[node.name]=g
 }
 if(triangles!==555856)throw Error('Incomplete FMX geometry')
 for(const name of ['paint','trim','grille','frontMirror','step','alloy','glass','head','reflector','drl','turnL','turnR','frame','inserts',
  'guard1L','guard1R','guard2L','guard2R','guard3L','guard3R']){
  if(!parts[name])throw Error('Missing FMX part '+name)
 }
 return parts
}
export async function unpackFMX(data){
 // Hosting providers may already have decoded Content-Encoding: gzip.
 if(new Uint8Array(data)[0]===0x1f){
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  data=await new Response(stream).arrayBuffer()
 }
 return decodeFMX(data)
}
export async function loadFMX(){
 const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),60000)
 try{
  const response=await fetch(new URL('./fmx-full.glb.gz?v=3',import.meta.url),{signal:abort.signal})
  if(!response.ok)throw Error('HTTP '+response.status)
  return await unpackFMX(await response.arrayBuffer())
 }catch(error){
  console.warn('Using the original Volvo while the FMX model is unavailable',error)
  return null
 }finally{clearTimeout(timeout)}
}

export function attachFMX(t,base,skin){
 const parts=t.fmx
 const glass=t.glass=createTruckGlassMaterial(0x2a3f50,.44,false)
 const materials={paint:t.paint,inserts:plastic,glass,head:t.headGlass,reflector:t.headReflector,drl:t.drl,
  turnL:t.flash[-1],turnR:t.flash[1],frame:iron,step:mat(0x464e56,.46,.52,{envMapIntensity:.9}),
  trim:mat(0x232a30,.58,.12,{envMapIntensity:.7}),grille:mat(0x101419,.62,.20,{envMapIntensity:.7}),alloy:mat(0xc8d2d8,.20,.82,{envMapIntensity:1.15})}
 // Frame follows chassis pitch and roll. Cab parts follow the suspended cab.
 for(const [name,material] of Object.entries(materials)){
  const o=mesh(name==='frame'?base:skin,parts[name],material)
  o.name='FMX '+name
  o.castShadow=o.receiveShadow=!material.transparent
  if(name==='glass')o.renderOrder=3
  if(name==='head')o.renderOrder=1
  // The live right-hand-drive seat and wheel replace the static LHD props.
  if(name==='inserts')o.visible=false
 }
 // The six guards were recentered around the original wheel pivots.
 for(const {i,s,guard} of t.wheels)if(i){
  const o=mesh(guard,parts['guard'+i+(s<0?'L':'R')],iron,-guard.position.x)
  o.castShadow=o.receiveShadow=true
 }
 const lining=group(skin)
 for(const s of both){
  // Return flanges behind the door shut lines, step and lamp pockets.
  // Model these on the cab so the reveals stay closed under suspension.
  side(lining,black,[[.29,.51],[.411,.51],[.441,1.381],[.268,1.381]],s*1.083,.09)
  // Painted return on the trailing edge of the headlamp housing.
  const lip=side(lining,t.paint,[[.263,1.19],[.383,1.19],[.383,1.273],
   [.318,1.38],[.298,1.412],[.265,1.412]],s*1.146,.058,.003)
  const edge=lip.geometry.attributes.position
  for(let i=0;i<edge.count;i++){
   const inset=Math.max(0,edge.getY(i)-1.23)*.35+Math.max(0,.326-edge.getZ(i))*.82
   edge.setX(i,edge.getX(i)-s*inset)
  }
  lip.geometry.computeVertexNormals()
  box(lining,black,s*1.124,1.06,.382,.084,.523,.035,.007)
  box(lining,black,s*1.095,1.105,.623,.096,.5,.42,.024)
  side(lining,black,[[.397,1.206],[.838,1.206],[1.22,1.361],[2.185,1.35],
   [2.185,1.91],[.4,1.91]],s*1.081,.092)
  box(lining,black,s*1.067,2.057,.302,.074,.161,.246,.012)
  box(lining,black,s*1.084,2.961,1.268,.096,.15,1.588,.02)
  // Interior faces of the door and B-pillar, kept behind the yellow FMX A-pillar and upper corner.
  side(lining,plastic,[[.52,1.79],[2.18,1.79],[2.18,3.13],[.58,3.11],
   [.48,2.62],[.58,2.72],[.77,2.80],[1.368,2.84],[1.368,2.145],
   [.56,1.94],[.52,1.94]],s*1.115,.04)
 }
 // Solid backing for the air intake and a recessed radiator behind the grilles.
 const intake=side(lining,black,[[1.104,3.33],[1.322,3.059],[2.202,3.07],[2.174,3.33]],-1.21,.009)
 // Follow the curved roof under the slats without intersecting their faces.
 const vertices=intake.geometry.attributes.position
 for(let i=0;i<vertices.count;i++)vertices.setX(i,vertices.getX(i)+.155*(vertices.getY(i)-3.105))
 intake.geometry.computeVertexNormals()
 box(lining,black,0,1.25,.36,2.198,1.395,.31,.052)
 box(lining,black,0,.805,.167,1.735,.587,.202,.044)
 box(lining,black,0,2.043,.207,2.15,.089,.093,.02)
 bake(lining)
 t.mirrors=[];t.mirrorMounts=[]
 for(const s of both){
  for(const [y,h,z] of [[2.54,.378,.692],[2.17,.192,.65]]){
   const mount=group(skin,s*1.482,y,z)
   mount.rotation.y=-s*.15
   box(mount,black,0,0,-.007,.196,h+.019,.011,.005)
   addMirror(t,mount,s,h>.3?'rear':'wide',.173,h-.007,.004)
   const m=t.mirrors[t.mirrors.length-1]
   t.mirrorMounts.push({key:(s<0?'l':'r')+(h>.3?'r':'w'),mount,baseRx:0,baseRy:-s*.15,zOff:.004,mirror:m,baseTarget:m.target.clone()})
  }
 }
 auxiliaryMirrors(t,skin)
 box(skin,black,0,.929,-.108,.534,.158,.032,.012)
 label(skin,'WB 25 F 0411',0,.93,-.126,.49,.124,pi,'#191a19','#ffc327','bold 89px Arial')
 halos(t,base,skin)
}
