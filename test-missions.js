import assert from 'node:assert/strict'
import {tracker,jobs,score,missionPanel} from './dist/missions.js'

assert.equal(jobs.length,0,'Clean canvas starts with 0 mission jobs until sections register routes')
assert.equal(score(50,0,65),1000)
assert.equal(score(65,1,65),850)

const m=tracker()
assert.equal(m.stage,'idle')
assert.equal(m.activeTarget(),null)
m.start(0)
assert.equal(m.stage,'idle','Starting a missing job index stays idle safely')
m.cancel('No active job')
assert.equal(m.stage,'idle')

const el={hidden:false,innerHTML:'',setAttribute(){},closest(){return null}}
globalThis.document={createElement:()=>el,body:{append(){}}}
const panel=missionPanel()
panel.draw({},'town')
assert.equal(el.hidden,true,'missionPanel must hide cleanly when jobs array is empty')
console.log('missions passed')
