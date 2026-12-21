import assert from 'node:assert/strict'
import {tracker,jobs} from './dist/missions.js'
import {pathAt} from './dist/course.js'
const at=s=>({...pathAt(s,-2.38),speed:0,ignition:'running'}),run=(m,t)=>{for(let i=0;i<300;i++)m.update(t,1/120)}
for(let i=0;i<jobs.length;i++){
 const m=tracker();m.start(i)
 run(m,at(jobs[i].from[0]));assert.equal(m.stage,'drop')
 m.hit();m.hit();assert.equal(m.hits,1)
 run(m,at(jobs[i].to[0]));assert.equal(m.stage,'done');assert.equal(m.score,850)
 m.start(i);m.update({...at(0),auto:36},.01);assert.equal(m.stage,'idle')
}
console.log('missions passed')
