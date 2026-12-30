import {scenery} from './contact.js'
import {garage} from './garage.js'
import {T,group,mesh,box,cyl,line,bake,mat} from './parts.js'
import {mergeGeometries} from './buffer.js'
import {streets} from './land.js'
import {createWorldStreamer,createInstancedProps} from './worldStream.js'
import {buildAllLandmarks} from './landmarks.js'

const palette=new Map()
function paint(c){if(!palette.has(c))palette.set(c,mat(c,.81,.03));return palette.get(c)}
const b=(p,c,...args)=>box(p,paint(c),...args)
const tube=(p,c,...args)=>cyl(p,paint(c),...args)
const rod=(p,c,...args)=>line(p,paint(c),...args)
const solid=mat(0xffffff,.82,0,{vertexColors:true})
const solidLod=mat(0xffffff,.88,0,{vertexColors:true})

function batch(g,useLod=false){
 bake(g)
 const many=[]
 for(const o of [...g.children]){
  if(o.material.map||o.userData.dynamic)continue
  const a=o.geometry,c=o.material.color,colors=new Float32Array(a.attributes.position.count*3)
  for(let i=0;i<colors.length;i+=3)c.toArray(colors,i)
  a.setAttribute('color',new T.BufferAttribute(colors,3))
  many.push(a);g.remove(o)
 }
 if(many.length){
  const o=mesh(g,mergeGeometries(many),useLod?solidLod:solid)
  o.castShadow=!useLod
  o.receiveShadow=true
 }
 return g
}

export function cityWorld(scene,gpu){
 const root=group(scene),solids=scenery(),cars=[],parked=[],lightRefs=[]
 const streamer=createWorldStreamer(scene)
 const props=createInstancedProps(root)

 const garageAnchor=garage(root,{
  solids,
  b:(p,c,...args)=>b(p,c,...args),
  tube:(p,c,...args)=>tube(p,c,...args),
  batch
 })
 streamer.registerLandmark(-13,630,garageAnchor,180)

 streets(root,streamer)
 const bridgeCtrl=buildAllLandmarks(root,{b,tube,rod,batch,streamer,solids})
 props.build?.()

 function placeCar(){}
 function refresh(t,cam=null,sunAlpha=1){
  props.setNightGlow(sunAlpha)
  bridgeCtrl?.setNightGlow?.(sunAlpha)
  return streamer.update(t,cam,false)
 }
 function animate(dt,t){
  if(!dt){
   streamer.update(t,null,true)
   refresh(t,null,1)
   bridgeCtrl?.update?.(0,t)
   return
  }
  bridgeCtrl?.update?.(dt,t)
 }

 return {
  root,solids,cars,parked,signals:lightRefs,
  streamer,props,placeCar,
  animate,refresh,
  getStreamStats:()=>({...streamer.getStats(),instanced:props.getCounts()})
 }
}
