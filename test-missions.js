import assert from 'node:assert/strict'
import {tracker,jobs} from './dist/missions.js'
import {pathAt} from './dist/course.js'
import {exitPose} from './dist/garage.js'
const at=s=>({...pathAt(s,-2.38),speed:0,ignition:'running'}),run=(m,t)=>{for(let i=0;i<300;i++)m.update(t,1/120)}
for(let i=0;i<jobs.length;i++){
 const m=tracker();m.start(i)
 assert.equal(m.activeTarget().stage,'pickup')
 const fromDepot=m.direction(exitPose(0))
 assert.equal(fromDepot.inDepot,true)
 assert(fromDepot.dist>jobs[i].from[0]+180)
 run(m,at(jobs[i].from[0]));assert.equal(m.stage,'drop')
 assert.equal(m.activeTarget().stage,'drop')
 const overshoot=m.direction(at(jobs[i].to[0]+25))
 assert.equal(overshoot.back,true)
 assert(overshoot.dist<0)
 m.hit();m.hit();assert.equal(m.hits,1)
 run(m,at(jobs[i].to[0]));assert.equal(m.stage,'done');assert.equal(m.score,850)
 assert.equal(m.activeTarget(),null)
 m.hit();assert.equal(m.hits,1) // hits ignored once delivered
 m.start(i);m.update({...at(0),auto:36},.01);assert.equal(m.stage,'idle')
}
console.log('missions passed')

// A missed pickup on an open road is behind the player at any distance.
const missed=tracker();missed.start(0)
assert.equal(missed.ahead(at(145)),-100)
assert(missed.direction(at(145)).back)
assert.equal(missed.direction(at(1495)).dist,-1450)
