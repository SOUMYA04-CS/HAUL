import {ride,locate,pathAt,total} from './dist/course.js'
import {model,advance} from './dist/physics.js'
import assert from 'node:assert/strict'
for(let i=0;i<total;i+=.5){
 let p=pathAt(i,-2.1),a=locate(p.x,p.z)
 assert(Math.abs(a.offset+2.1)<1e-7&&Math.abs(a.s-i)<1e-7)
}
for(let v of [false,true])for(let km of [10,20,30,40]){
 let t=model(v),q=ride(t,km),l=0,r=0
 for(let i=0;i<120*52;i++){
  advance(t,{gas:0,brake:0,steer:0},1/120)
  if(q.progress<5){l=Math.min(l,q.w[0].y);r=Math.min(r,q.w[1].y)}
 }
 assert(l<-.04&&r>-.025&&q.done&&q.travel<.3&&q.peak>.05&&Math.abs(q.cab)<.001&&!t.speed)
 console.log(v?'Volvo':'Eicher',km,Math.round(q.travel*1000), Math.round(q.peak*1000),(q.roll*180/Math.PI).toFixed(1))
}
