import {pathAt,locate,wrap,total} from './course.js'
export const jobs=[
 {name:'Rice sacks',from:[30,'GT Market'],to:[110,'Curzon Gate'],par:90},
 {name:'Steel rods',from:[45,'GT Road'],to:[300,'Rail flyover'],par:150},
 {name:'Vegetables',from:[30,'GT Market'],to:[800,'NH 19'],par:300}]
export const score=(time,hits,par)=>Math.max(100,Math.round(1000-hits*150-Math.max(0,time-par)*3))
// Pure state machine, so it can be tested without a browser.
export function tracker(){
 const s={job:null,stage:'idle',time:0,hold:0,hits:0,cool:0,text:''}
 s.start=i=>Object.assign(s,{job:jobs[i],stage:'pickup',time:0,hold:0,hits:0,cool:0,text:''})
 s.cancel=why=>{if(s.stage==='pickup'||s.stage==='drop')Object.assign(s,{stage:'idle',text:why})}
 s.hit=()=>{if(s.cool<=0&&s.stage!=='idle')s.hits++;s.cool=2}
 s.target=()=>s.stage==='pickup'?s.job.from:s.job.to
 s.update=(t,dt)=>{
  if(s.stage!=='pickup'&&s.stage!=='drop')return
  if(t.auto||t.guided)return s.cancel('Job cancelled: demo used')
  s.time+=dt;s.cool-=dt
  const p=pathAt(s.target()[0],-2.38)
  s.hold=Math.hypot(t.x-p.x,t.z-p.z)<9&&Math.abs(t.speed)<.15&&t.ignition==='running'?s.hold+dt:0
  if(s.hold<2)return
  s.hold=0
  if(s.stage==='pickup')s.stage='drop'
  else{s.stage='done';s.score=score(s.time,s.hits,s.job.par)}
 }
 s.ahead=t=>Math.round(wrap(s.target()[0]-locate(t.x,t.z).s+total))
 return s
}
export function missionPanel(){
 const s=tracker(),box=document.createElement('section'),key='haul-best'
 let best={},last='',saved=false,next=0
 try{best=JSON.parse(localStorage.getItem(key))||{}}catch{}
 box.id='job';document.body.append(box)
 box.onclick=e=>{const b=e.target.closest('button');if(!b)return
  if(b.dataset.a==='go'){s.start(next);saved=false}else if(b.dataset.a==='next')next=(next+1)%jobs.length
  else s.cancel('Job cancelled');b.blur()}
 s.draw=(t,mode)=>{
  box.hidden=mode!=='town'
  const j=s.job,n=jobs[next];let h
  if(s.stage==='pickup'||s.stage==='drop'){
   const d=s.ahead(t),near=d<12||d>total-12
   h=`<b>${s.stage==='pickup'?'Load':'Deliver'} ${j.name}</b><p>${s.target()[1]} · ${near?'Stop here'+(s.hold?' · hold':''):d+' m ahead'}</p><p>${Math.floor(s.time)} s / ${j.par} s · hits ${s.hits}</p><button data-a="stop">Cancel</button>`
  }else{
   if(s.stage==='done'&&!saved){saved=true;best[j.name]=Math.max(best[j.name]||0,s.score);try{localStorage.setItem(key,JSON.stringify(best))}catch{}}
   h=(s.stage==='done'?`<p>Delivered! Score ${s.score}</p>`:s.text?`<p>${s.text}</p>`:'')+`<b>${n.name}</b><p>${n.from[1]} → ${n.to[1]} · best ${best[n.name]||'–'}</p><button data-a="go">Start job</button> <button data-a="next">Other job</button>`
  }
  if(h!==last)box.innerHTML=last=h
  const m=document.getElementById('monitor').getBoundingClientRect()
  box.style.top=m.bottom+8+'px';box.style.left=m.left+'px'
 }
 return s
}
