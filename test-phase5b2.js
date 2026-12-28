import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {model,advance} from './dist/physics.js'
import {ignite} from './dist/drive.js'
import {getSpec} from './dist/specs.js'
import {activateFailure} from './dist/failures.js'
const idle={gas:0,brake:0,steer:0}
const step=(t,dt,input=idle)=>advance(t,input,dt)
function cold(v){const t=model(v);t.ignition='off';t.rpm=0;t.gear=0;return t}
function trace(v,hz){
 const t=cold(v),dt=1/hz
 assert.equal(ignite(t),true)
 let fire=-1,peak=0
 for(let i=0;i<hz*4;i++){
  step(t,dt)
  if(t.ignition==='running'){
   if(fire<0)fire=(i+1)*dt
   peak=Math.max(peak,t.rpm)
  }else assert.equal(t.startupFlareAge,null)
  assert.ok(Math.abs(t.speed)<.001,'Startup must not propel the truck')
 }
 assert.ok(fire>.7&&fire<.9)
 assert.ok(peak>(v?950:1100)&&peak<(v?1150:1300),`Unexpected flare ${peak}`)
 assert.ok(Math.abs(t.rpm-getSpec(v).idleRpm)<3)
 assert.equal(t.startupFlareAge,null)
 return {peak,fire}
}
for(const v of [false,true]){
 const a=trace(v,120),b=trace(v,30)
 assert.ok(Math.abs(a.peak-b.peak)<25)
 const fail=cold(v);activateFailure(fail,'engineBreakdown');assert.equal(ignite(fail),false)
 assert.equal(fail.ignitionSequence,0);assert.equal(fail.startupFlareAge,null)
 const weak=cold(v);weak.batCharge=15;step(weak,.05);assert.equal(ignite(weak),true)
 for(let i=0;i<120*3;i++)step(weak,1/120)
 assert.equal(weak.ignition,'off');assert.equal(weak.startupFlareAge,null)
 const abort=cold(v);assert.equal(ignite(abort),true)
 for(let i=0;i<120;i++)step(abort,1/120)
 assert.notEqual(abort.startupFlareAge,null)
 abort.ignition='off';step(abort,1/120)
 assert.equal(abort.startupFlareAge,null);assert.equal(abort.rpm,0)
 const old=abort.ignitionSequence;assert.equal(ignite(abort),true);assert.notEqual(abort.ignitionSequence,old)
 const driver=cold(v);assert.equal(ignite(driver),true)
 for(let i=0;i<120;i++)step(driver,1/120)
 for(let i=0;i<10;i++)step(driver,1/120,{...idle,gas:.5})
 assert.equal(driver.startupFlareAge,null,'Driver throttle must cancel automatic flare')
 console.log(`${v?'Volvo':'Eicher'}: ${Math.round(a.peak)} RPM peak, ${a.fire.toFixed(3)} s starter, idle recovery, 30/120 Hz, failure/abort/restart/driver override passed`)
}
const wav=readFileSync(new URL('./dist/ignition-beep.wav',import.meta.url))
assert.equal(wav.toString('ascii',0,4),'RIFF')
assert.ok(wav.length>1000)
const audio=readFileSync(new URL('./dist/diesel.js',import.meta.url),'utf8')
assert.match(audio,/beepPlayed=new WeakMap/)
assert.match(audio,/ignitionBeep\.duration/)
assert.match(audio,/t\.startupFlareAge/)
console.log('Generated ignition beep asset and one-shot, RPM-coupled playback wiring passed')

// Execute the actual one-shot playback path using a WebAudio test double.
// No real device/audio is required for this deterministic regression test.
const playEvents=[]
class Param{constructor(){this.value=0}setTargetAtTime(v){this.value=v}setValueAtTime(v){this.value=v}exponentialRampToValueAtTime(v){this.value=v}}
class Node{
 constructor(){for(const p of ['gain','frequency','Q','threshold','ratio','playbackRate'])this[p]=new Param()}
 connect(n){return n}disconnect(){}stop(){}
 start(...args){if(this.buffer?.isIgnitionBeep)playEvents.push(args)}
}
globalThis.AudioContext=class{
 constructor(){this.currentTime=0;this.state='running';this.destination=new Node()}
 createGain(){return new Node()}createBiquadFilter(){return new Node()}
 createDynamicsCompressor(){return new Node()}createBufferSource(){return new Node()}
 createOscillator(){return new Node()}
 createBuffer(c,n,rate){return {duration:n/rate,copyToChannel(){}}}
 async decodeAudioData(){return {duration:.195,isIgnitionBeep:true}}
}
globalThis.fetch=async url=>({ok:true,arrayBuffer:async()=>{
 const b=readFileSync(url);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
}})
const {createEngine,prepareAudio}=await import('./dist/diesel.js')
await prepareAudio()
const kit=createEngine();kit.on=true
await new Promise(resolve=>setImmediate(resolve))
const e=cold(false),v=cold(true)
assert.equal(ignite(e),true)
kit.update(e,true,true);kit.update(e,true,true)
assert.equal(playEvents.length,1,'Held ignition must not repeat the beep')
assert.equal(ignite(v),true);kit.update(v,true,true);kit.update(e,true,true)
assert.equal(playEvents.length,2,'Switching trucks must not repeat a prior beep')
e.ignition='off';assert.equal(ignite(e),true);e.startupElapsed=.3
kit.update(e,true,true)
assert.equal(playEvents.length,2,'An old start must not play a late beep')
e.ignition='off';assert.equal(ignite(e),true)
kit.on=false;kit.update(e,true,true)
assert.equal(playEvents.length,2,'Muted audio must not play the beep')
kit.on=true;e.startupElapsed=.3;kit.update(e,true,true)
assert.equal(playEvents.length,2,'Late unmute must not replay ignition')
console.log('WebAudio one-shot execution: repeat, truck switching, stale start and mute isolation passed')
