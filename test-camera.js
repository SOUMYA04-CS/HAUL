import assert from 'node:assert/strict'
import {holdCamera,garageDistance,localToWorld,exitPose} from './dist/garage.js'
const pBay=localToWorld(82,162)
const from={x:pBay.x,y:1.62,z:pBay.z}
for(const [dx,dy,dz] of [[20,3,0],[-20,3,0],[0,15,0],[0,3,20],[14,12,8]]){
 const pt=localToWorld(82+dx,162+dz)
 const to={x:pt.x,y:from.y+dy,z:pt.z},k=holdCamera(from,to)
 assert(k<1,'Camera inside Bay 01 must clamp against garage walls/roof')
}
const fIn=localToWorld(82,157),fOut=localToWorld(82,151)
assert(holdCamera({x:fIn.x,y:4.8,z:fIn.z},{x:fOut.x,y:5.25,z:fOut.z})<1,'Front fascia beam must block high upward camera ray')
const clearOut=localToWorld(82,135)
assert.equal(holdCamera(from,{x:clearOut.x,y:4,z:clearOut.z}),1,'Camera must exit cleanly through open garage bay front')
const ep0=exitPose(0)
assert(garageDistance(ep0.x,ep0.z)>180,'Bay 01 distance to GT Road must exceed 180 m')
assert.equal(garageDistance(70,220),null,'Curzon Gate must not report inside garage link road')
console.log('camera passed')
