import {pathAt,locate,wrap,total,bridge} from './course.js'
import {garageDistance} from './garage.js'
import {T,pi} from './parts.js'
export const jobs=[
 {name:'Rice sacks',from:[45,'GT Market'],to:[205,'Curzon Gate'],par:40},
 {name:'Lyangcha boxes',from:[45,'GT Market'],to:[1085,'Saktigarh Village'],par:125},
 {name:'Steel rods',from:[1085,'Saktigarh'],to:[1690,'Palsit Village'],par:95}]
export const score=(time,hits,par)=>Math.max(100,Math.round(1000-hits*150-Math.max(0,time-par)*3))
// Pure state machine, so it can be tested without a browser.
export function tracker(){
 const s={job:null,stage:'idle',time:0,hold:0,hits:0,cool:0,text:''}
 s.start=i=>Object.assign(s,{job:jobs[i],stage:'pickup',time:0,hold:0,hits:0,cool:0,text:''})
 s.cancel=why=>{if(s.stage==='pickup'||s.stage==='drop')Object.assign(s,{stage:'idle',text:why})}
 s.hit=()=>{if((s.stage==='pickup'||s.stage==='drop')&&s.cool<=0){s.hits++;s.cool=2}}
 s.target=()=>s.stage==='pickup'?s.job.from:s.job.to
 s.activeTarget=()=>{
  if(s.stage!=='pickup'&&s.stage!=='drop')return null
  const [at,label]=s.target()
  return {s:at,label,stage:s.stage,hold:s.hold}
 }
 s.update=(t,dt)=>{
  if(s.stage!=='pickup'&&s.stage!=='drop')return
  if(t.auto||t.guided)return s.cancel('Job cancelled: demo used')
  s.time+=dt;s.cool=Math.max(0,s.cool-dt)
  const p=pathAt(s.target()[0],-2.38)
  s.hold=Math.hypot(t.x-p.x,t.z-p.z)<9&&Math.abs(t.speed)<.15&&t.ignition==='running'?s.hold+dt:0
  if(s.hold<2)return
  s.hold=0
  if(s.stage==='pickup')s.stage='drop'
  else{s.stage='done';s.score=score(s.time,s.hits,s.job.par)}
 }
 s.ahead=t=>{
  const depot=garageDistance(t.x,t.z)
  if(depot!==null)return Math.round(depot+s.target()[0])
  return Math.round(wrap(s.target()[0]-locate(t.x,t.z).s+total))
 }
 s.direction=t=>{
  const depot=garageDistance(t.x,t.z)
  if(depot!==null)return {inDepot:true,dist:Math.round(depot+s.target()[0]),near:false}
  const delta=wrap(s.target()[0]-locate(t.x,t.z).s+total/2)-total/2
  if(Math.abs(delta)<12)return {inDepot:false,dist:Math.round(delta),near:true}
  if(delta<0&&delta>-90)return {inDepot:false,dist:Math.round(delta),near:false,back:true}
  return {inDepot:false,dist:Math.round(wrap(s.target()[0]-locate(t.x,t.z).s+total)),near:false}
 }
 return s
}
export function missionMarker(scene){
 const g=new T.Group()
 g.visible=false
 const ringGeo=new T.RingGeometry(2.6,3.8,40)
 ringGeo.rotateX(-pi/2)
 const ringMat=new T.MeshBasicMaterial({color:0xffb020,transparent:true,opacity:.85,side:T.DoubleSide,depthWrite:false})
 const ring=new T.Mesh(ringGeo,ringMat)
 ring.position.y=.12
 const beamGeo=new T.CylinderGeometry(3.2,3.2,11,32,1,true)
 const beamMat=new T.MeshBasicMaterial({color:0xffb020,transparent:true,opacity:.19,side:T.DoubleSide,depthWrite:false})
 const beam=new T.Mesh(beamGeo,beamMat)
 beam.position.y=5.5
 const capGeo=new T.ConeGeometry(1.15,2.2,4)
 capGeo.rotateX(pi)
 const capMat=new T.MeshBasicMaterial({color:0xffb020})
 const cap=new T.Mesh(capGeo,capMat)
 g.add(ring,beam,cap)
 scene.add(g)
 return {
  update(info,now){
   if(!info){g.visible=false;return}
   g.visible=true
   const p=pathAt(info.s,-2.38),y=bridge(-p.z)
   g.position.set(p.x,y,p.z)
   const col=info.hold>0?0x22c55e:info.stage==='pickup'?0xffb020:0x38bdf8
   ringMat.color.setHex(col);beamMat.color.setHex(col);capMat.color.setHex(col)
   const pulse=1+.08*Math.sin(now*.005)
   ring.scale.set(pulse,1,pulse)
   beamMat.opacity=info.hold>0?.28+.08*Math.sin(now*.012):.16+.05*Math.sin(now*.004)
   cap.position.y=9.6+.7*Math.sin(now*.004)
   cap.rotation.y=now*.0018
  }
 }
}
export function missionPanel(){
 const s=tracker(),box=document.createElement('section'),key='haul-best'
 let best={},last='',saved=false,next=0
 try{best=JSON.parse(localStorage.getItem(key))||{}}catch{}
 box.id='job';box.setAttribute('aria-live','polite');document.body.append(box)
 box.onclick=e=>{const b=e.target.closest('button');if(!b)return
  if(b.dataset.a==='go'){s.start(next);saved=false}else if(b.dataset.a==='next')next=(next+1)%jobs.length
  else s.cancel('Job cancelled');b.blur()}
 s.draw=(t,mode)=>{
  const hide=mode!=='town'
  box.hidden=hide
  if(hide)return
  const j=s.job,n=jobs[next];let h
  if(s.stage==='pickup'||s.stage==='drop'){
   const dir=s.direction(t)
   const status=dir.inDepot?'Exit garage · '+dir.dist+' m':dir.near?'Stop here'+(s.hold?' · hold':''):dir.back?'Missed stop · '+Math.abs(dir.dist)+' m back':dir.dist+' m ahead'
   const holdPct=Math.min(100,Math.round(s.hold/2*100))
   h=`<b>${s.stage==='pickup'?'Load':'Deliver'} ${j.name}</b><p>${s.target()[1]} · ${status}</p>${s.hold>0?`<div class="holdbar"><i style="width:${holdPct}%"></i></div>`:''}<p class="jobmeta">${Math.floor(s.time)} s / ${j.par} s · hits ${s.hits}</p><button data-a="stop">Cancel</button>`
  }else{
   if(s.stage==='done'&&!saved){saved=true;best[j.name]=Math.max(best[j.name]||0,s.score);try{localStorage.setItem(key,JSON.stringify(best))}catch{}}
   h=(s.stage==='done'?`<p class="jobok">Delivered! Score ${s.score}</p>`:s.text?`<p class="jobwarn">${s.text}</p>`:'')+`<b>${n.name}</b><p>${n.from[1]} → ${n.to[1]} · best ${best[n.name]||'–'}</p><div class="jobbtns"><button data-a="go">Start job</button><button data-a="next">Other job</button></div>`
  }
  if(h!==last)box.innerHTML=last=h
 }
 return s
}
