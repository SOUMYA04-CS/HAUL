import {total,pathAt} from './course.js'
import {exitLength,exitPose} from './garage.js'
const points=(d,fn)=>Array.from({length:Math.ceil(d/3)+1},(_,i)=>fn(i*d/Math.ceil(d/3)))
const ring=points(total,s=>pathAt(s)),link=points(exitLength,exitPose)
const branch=[{x:0,z:-201},{x:41,z:-201},{x:41,z:-292}]
const locations=[[-25.5,190,'Garage'],[0,-35,'Market'],[0,-118,'Gate'],[41,-300,'Station'],[0,-362,'Flyover'],[156,-448,'NH 19']]
export function navigatorMap(button,canvas){
 const ctx=canvas.getContext('2d')
 let overview=false,last=-Infinity
 function toggle(){
  overview=!overview;last=-Infinity
  button.setAttribute('aria-pressed',overview)
  button.classList.toggle('overview',overview)
 }
 button.onclick=toggle
 return function update(t,mode,city,target=null){
  if(mode!=='town')return
  let now=performance.now()
  if(now-last<65)return
  last=now
  const size=200,scale=overview?.211:.84
  ctx.setTransform(canvas.width/size,0,0,canvas.height/size,0,0)
  let X=x=>100+scale*(x-(overview?62:t.x)),Z=z=>100+scale*(z-(overview?-204:t.z))
  ctx.fillStyle='#142731';ctx.fillRect(0,0,200,200)
  ctx.lineJoin=ctx.lineCap='round'
  function path(pts,width,color){
   ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath()
   for(let p of pts)ctx.lineTo(X(p.x),Z(p.z))
   ctx.stroke()
  }
  const rect=(x,z,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(X(x),Z(z),w*scale,h*scale)}
  for(let i=0;i<16;i++){
   rect(-38,-i*13-12,26,10,'#2f4550')
   if(i<14)rect(12,-i*13-12,20,10,'#2f4550')
  }
  for(let i=0;i<6;i++)for(let x of [-100,-4])rect(x,62+i*24,59,22,'#1e3b38')
  rect(-36,158,20,42,'#49625e')
  rect(13,-304,75,106,'#304752')
  for(let z of [-363,-357])path([{x:-100,z},{x:275,z}],1.7,'#80939b')
  const w=overview?5:15
  path(ring,w+2,'#9daeb4');path(link,w*.65+2,'#9daeb4')
  path(ring,w,'#50646e');path(link,w*.65,'#50646e');path(branch,w*.69,'#50646e')
  path(ring,1.3,'#f1c777')
  for(let [x,z,label] of locations){
   let px=X(x),pz=Z(z)
   if(px<5||px>195||pz<9||pz>190)continue
   ctx.fillStyle='#f8e1a1';ctx.beginPath();ctx.arc(px,pz,3.1,0,Math.PI*2);ctx.fill()
   ctx.font='bold 13px Arial';ctx.textAlign=px>137||overview&&x<=0?'right':'left'
   let tx=px+(ctx.textAlign==='left'?9:-9)
   ctx.lineWidth=3;ctx.strokeStyle='#13252f';ctx.strokeText(label,tx,pz+4);ctx.fillStyle='#fff';ctx.fillText(label,tx,pz+4)
  }
  if(!overview)for(let car of city.cars){
   const p=car.g.position
   ctx.fillStyle='#99dee5';ctx.beginPath();ctx.arc(X(p.x),Z(p.z),2.4,0,Math.PI*2);ctx.fill()
  }
  if(target){
   const tp=pathAt(target.s,-2.38),tx=X(tp.x),tz=Z(tp.z)
   const col=target.hold>0?'#22c55e':target.stage==='pickup'?'#ffb020':'#38bdf8'
   const pulse=6.5+2.5*Math.sin(now*.008)
   const onMap=tx>=10&&tx<=190&&tz>=10&&tz<=190
   if(onMap){
    ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(tx,tz,pulse,0,Math.PI*2);ctx.stroke()
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(tx,tz,4,0,Math.PI*2);ctx.fill()
   }else{
    const ang=Math.atan2(tz-100,tx-100),ex=100+Math.cos(ang)*84,ey=100+Math.sin(ang)*84
    ctx.save();ctx.translate(ex,ey);ctx.rotate(ang)
    ctx.fillStyle=col;ctx.strokeStyle='#0c1821';ctx.lineWidth=2
    ctx.beginPath();ctx.moveTo(9,0);ctx.lineTo(-6,-6);ctx.lineTo(-3,0);ctx.lineTo(-6,6);ctx.closePath();ctx.fill();ctx.stroke()
    ctx.restore()
   }
  }
  ctx.save()
  ctx.translate(X(t.x),Z(t.z));ctx.rotate(-t.yaw)
  if(overview)ctx.scale(.72,.72)
  ctx.fillStyle='#ff561e';ctx.strokeStyle='#fff';ctx.lineWidth=2.5
  ctx.beginPath();ctx.moveTo(0,-13);ctx.lineTo(9,10);ctx.lineTo(0,6);ctx.lineTo(-9,10);ctx.closePath();ctx.fill();ctx.stroke()
  ctx.restore()
  ctx.fillStyle='#0c1821';ctx.beginPath();ctx.arc(18,18,13,0,Math.PI*2);ctx.fill()
  ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 13px Arial';ctx.fillText('N',18,23)
  ctx.fillStyle='#fff';ctx.fillRect(145,185,scale*(overview?200:50),2)
  ctx.font='bold 11px Arial';ctx.fillText(overview?'200 m':'50 m',166,180)
 }
}
