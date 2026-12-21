import assert from 'node:assert/strict'
import {holdCamera,garageDistance} from './dist/garage.js'
const from={x:-25.5,y:1.62,z:187}
for(const [dx,dy,dz] of [[20,3,0],[-20,3,0],[0,15,0],[0,3,20],[14,12,8]]){
 const to={x:from.x+dx,y:from.y+dy,z:from.z+dz},k=holdCamera(from,to)
 assert(k<1&&Math.abs(dx*k)<6&&from.y+dy*k<5.5&&from.z+dz*k<195.1)
}
// Front fascia beam drops to y=5.01 around f=10.6 (z=179.4)
const fascia=holdCamera({x:-25.5,y:4.8,z:182},{x:-25.5,y:5.25,z:176})
assert(fascia<1)
assert.equal(holdCamera(from,{x:-25.5,y:4,z:160}),1) // out through the open front
assert(garageDistance(-25.5,190)>190)
assert.equal(garageDistance(0,-40),null)
console.log('camera passed')
