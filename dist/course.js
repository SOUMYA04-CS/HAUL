import {gearFor} from './drivetrain.js'
// SI units. The same samples are used for rendering and tyre contact.
const {sin,cos,abs,max,min,PI,hypot,floor,atan2}=Math
export const length=520,R=78,arc=PI*R,total=2*(length+arc)
export const wrap=s=>(s%total+total)%total
export function pathAt(st,offset=0){
 let s=wrap(st),x,d,a
 if(s<length){x=0;d=s;a=0}
 else if(s<length+arc){a=(s-length)/R;x=R*(1-cos(a));d=length+R*sin(a)}
 else if(s<2*length+arc){a=PI;x=R*2;d=2*length+arc-s}
 else{a=PI+(s-2*length-arc)/R;x=R*(1-cos(a));d=R*sin(a)}
 return {x:x+offset*cos(a),z:-d+offset*sin(a),yaw:-a}
}
export function locate(x,z){
 let s,d=-z
 if(d>length)s=length+R*atan2(d-length,R-x)
 else if(d<0)s=2*length+arc+R*atan2(-d,x-R)
 else s=x<R?d:2*length+arc-d
 let p=pathAt(s);return {s,offset:(x-p.x)*cos(p.yaw)-(z-p.z)*sin(p.yaw)}
}
export function bridge(d){
 let u=min(1,max(0,(149-abs(d-366))/117))
 return 8.1*u*u*(3-2*u)
}
export const zones=['Potholes','Boulders','Washboard','Offset humps','Runout']
const features=[
[-1.07,3.15,.87,1.04,-.128],[1.1,5.8,.7,.9,-.088],[2.32,3,.48,.54,-.078],
[1.04,9.4,1.03,1.18,-.155],[-1.95,7.4,.52,.75,-.085],[-.97,11.5,.56,.84,-.091],[.02,13.5,.48,.57,-.065],[-1.26,16.4,1.14,.87,-.135],[1.23,16.6,.77,.91,-.102],[-.48,20.3,.95,1.12,-.079],[1.14,22,.91,1.2,-.13],[-2.16,23,.6,.79,-.121],[-1.16,25,.63,.78,-.091],
[-1.06,29.3,.59,.68,.128],[2.39,28.8,.64,.83,.22],[.89,31.3,.74,.65,.148],[-.12,33.4,.43,.75,.095],[-1.13,35,.96,.94,.185],[1.16,36.5,.54,.71,.133],[1.08,39,.84,.93,.19],[-1.1,39.18,.72,.65,.115],[-2.46,40,.55,.58,.18],[-1.02,42.2,.51,.73,.137],[1.1,43,.57,.59,.104],[.08,45,.73,.86,.115],[1.08,46.93,.79,.91,.172],[-1.1,48.24,.6,.87,.132]]
let seed=182
const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
for(let i=0;i<124;i++){
 let w=.21+rnd()*.57
 features.push([(rnd()>.5?1:-1)*(3.8+rnd()*.72),rnd()*117-14,w,w*1.3,w*(.28+.4*rnd())])
}
for(let i=0;i<58;i++)features.push([rnd()*6-3,27.6+rnd()*22,.12+.26*rnd(),.12+.27*rnd(),.03+.055*rnd()])
const bins=Array.from({length:172},(_,i)=>features.filter(a=>abs(i-22-a[1])<3))
const smooth=x=>(x=min(1,max(0,x)),x*x*(3-2*x))
export function shape(x,d){
 let h=0
 if(d>0&&d<99){
  h=.005*(sin(3*x+d*4.7)+.45*cos(x*11.3-d*6.1))*smooth(d)*smooth(99-d)
  if(d>51&&d<72){let u=d-51;h+=(.037+.009*sin(u*1.46))*sin(u*3.54+.043*u*u+.25*sin(x*1.8))*smooth(u*.8)*smooth((21-u)*.8)}
  if(d>72)for(let i=0;i<6;i++){
   let u=(d-74.8-i*3.94)/1.82
   if(abs(u)<1)h+=(i<3?.144:.186)*(.5+.5*cos(PI*u))*smooth((x*(i%2?1:-1)+.73)/1.4)*smooth(3.65-abs(x))
  }
 }
 for(let [cx,cd,w,l,y] of bins[floor(d)+22]||[]){
  let a=(x-cx)/w,b=(d-cd)/l
  if(abs(a)>1.3||abs(b)>1.3)continue
  let j=sin(a*5+b*3+cx)*.057+.034*sin(b*10-a*3+cd)
  if(y<0){let r=hypot(a,b)+j;h+=y*smooth((1-r)*3.6)*(.82+.18*smooth(1-r))+.014*smooth((.116-abs(r-1.01))/.092)}
  else h=max(h,y*max(0,min(1-.21*abs(a+.42*b)+.077*b+j,(1-max(abs(a),abs(b)*.89,abs(.77*a+.68*b),abs(.66*a-.83*b))-j)*1.76)))
 }
 return h*smooth((5.5-abs(x))*2)
}
export const grid=new Float32Array(111*1701)
let built=false
export function build(){
 if(built)return
 for(let i=0;i<=1700;i++)for(let j=0;j<=110;j++)grid[i*111+j]=shape((j-55)*.1,(i-200)*.1)
 built=true
}
export function height(x,d){
 if(abs(x)>=5.5||d<=-20||d>=150)return 0
 let u=x*10+55,v=d*10+200,i=floor(u),j=floor(v),a=u-i,b=v-j,k=j*111+i
 return a+b<1?grid[k]*(1-a-b)+grid[k+1]*a+grid[k+111]*b:grid[k+112]*(a+b-1)+grid[k+1]*(1-b)+grid[k+111]*(1-a)
}
export function ride(t,km=0){
 build()
 let cg=t.rear-t.load*t.wheelbase,w=[]
 for(let [i,z] of t.axes.entries())for(let side of [-1,1])w.push({i,z,side,a:cg-z,b:side*(i<2?1.062:.904),weight:i<2?t.load/4:(1-t.load)/(t.axes.length-2)/2,y:0,v:0,road:0})
 t.x=0;t.z=t.rear;t.yaw=0;t.speed=km/3.6
 if(km)t.gear=gearFor(t.v,km)
 return t.ride={w,cg,auto:km,y:0,p:0,r:0,vy:0,vp:0,vr:0,cab:0,tilt:0,lean:0,eye:0,vcab:0,vtilt:0,vlean:0,veye:0,travel:0,peak:0,roll:0,progress:0,trace:[],tick:0,activity:0}
}
// Attaches the same axle/cab suspension solver to a world-space rough road without resetting truck pose.
export function linkRide(t,heightAt){
 let cg=t.rear-t.load*t.wheelbase,w=[]
 for(let [i,z] of t.axes.entries())for(let side of [-1,1])w.push({i,z,side,a:cg-z,b:side*(i<2?1.062:.904),weight:i<2?t.load/4:(1-t.load)/(t.axes.length-2)/2,y:0,v:0,road:0})
 return t.ride={w,cg,link:true,heightAt,auto:0,y:0,p:0,r:0,vy:0,vp:0,vr:0,cab:0,tilt:0,lean:0,eye:0,vcab:0,vtilt:0,vlean:0,veye:0,travel:0,peak:0,roll:0,progress:0,trace:[],tick:0,activity:0}
}
function mount(q,key,target,speed,k,d,h){
 let v='v'+key
 q[v]+=h*(k*k*(target-q[key])+2*k*d*(speed-q[v]))
 q[key]+=h*q[v]
}
export function suspend(t,dt){
 let q=t.ride,c=cos(t.yaw),s=sin(t.yaw),arm=q.cg-1.24,v=t.v
 q.progress=-t.z+t.rear*c
 for(let w of q.w){
  let l=t.rear-w.z,x=t.x+w.side*1.062*c-s*l,d=-t.z+w.side*1.062*s+c*l
  let road=-1
  for(let i=-3;i<=3;i++){
   let a=.122*i,u=x-a*s,b=d+c*a,g=t.R-Math.sqrt(t.R*t.R-a*a)
   road=max(road,(q.heightAt?q.heightAt(u,-b):height(u,b))-g)
   if(w.i>=2)road=max(road,(q.heightAt?q.heightAt(u-c*w.side*.316,-(b-s*w.side*.316)):height(u-c*w.side*.316,b-s*w.side*.316))-g)
  }
  w.road=road
 }
 let h=dt*.5,energy=0
 for(let j=0;j<2;j++){
  let F=0,P=0,B=0
  for(let w of q.w){
   let gap=w.y-q.y-w.a*q.p-w.b*q.r,rel=w.v-q.vy-w.a*q.vp-w.b*q.vr,mu=w.i<2?.084:.115
   let f=(v?121:90)*gap+(v?8.6:6.22)*rel+640*max(0,gap-.091)+420*min(0,gap+.127)
   let n=max(-9.81*(1+mu),(v?510:430)*(w.road-w.y)-3.4*w.v)
   w.v+=h*(n-f)/mu;w.y+=h*w.v
   if(w.y<w.road-.045){w.y=w.road-.045;w.v=max(0,w.v)}
   F+=f*w.weight;P+=w.a*f*w.weight;B+=w.b*f*w.weight
   energy+=rel*rel*w.weight*.5
   if(!q.done)q.travel=max(q.travel,abs(gap))
  }
  q.vy+=h*F;q.y+=h*q.vy;q.vp+=h*P/(t.L*.283)**2;q.p+=h*q.vp;q.vr+=h*(B/1.31-1.46*q.vr);q.r+=h*q.vr
  mount(q,'cab',q.y+q.p*arm,q.vy+q.vp*arm,v?11.3:10.2,v?.49:.4,h)
  mount(q,'tilt',q.p,q.vp,11.2,.45,h);mount(q,'lean',q.r,q.vr,10.5,.44,h)
  mount(q,'eye',q.cab,q.vcab,13.4,.55,h)
 }
 q.activity+=(Math.sqrt(energy)-q.activity)*.13
 if(!q.done){
  q.peak=max(q.peak,abs(q.cab));q.roll=max(q.roll,abs(q.lean))
  if(++q.tick%4===0){q.trace.push(q.cab);if(q.trace.length>120)q.trace.shift()}
  if(!q.link&&q.progress>=120){q.done=true;if(q.auto){q.stop=true;q.auto=0}}
 }
 if(q.stop&&!t.speed)q.stop=false
}

