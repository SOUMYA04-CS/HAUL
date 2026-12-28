// Periodic crank-synchronous synthesis + natural physics-synchronized Eicher audio engine.
import {isFailureActive,getFailureSeverity} from './failures.js'
const rate=24000, TAU=Math.PI*2
let clamp=(x,l,h)=>Math.max(l,Math.min(x,h))
function noise(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1}
}
export function synth(v,rpm,load){
 const revs=18,n=Math.round(revs*60/rpm*rate),samples=new Float32Array(n)
 const rng=noise((v?173:817)+rpm+(load?340:70))
 const firing=v?[1,.94,.98,.92,.97,.95]:[1,.77,1.06,.85,.93,.87]
 const k=rpm/1200
 const modes=v?[[52,19,1.18],[78,28,.86],[109,46,.69],[172,60,.25],[278,84,.25],[473,96,.085]]:[[88,30,.56],[134,37,.99],[193,48,.82],[294,65,.49],[423,86,.33],[645,109,.22]]
 for(let i=0;i<revs*3;i++){
  const amp=(1+rng()*.041)*firing[i%6],base=Math.round(i*n/(revs*3)+rng()*(v?3:7))
  const pitch=1+rng()*.022
  for(let j=0;j<rate*.24;j++){
   let x=j/rate,crack=0,idx=(base+j+n)%n
   for(let [hz,d,gain] of modes){
    let y=hz*pitch*(.93+k*.059)
    let phase=y*(x+(load?.0027:.0013)*(1-Math.exp(-x*158)))
    crack+=gain*Math.exp(-x*d)*Math.sin(TAU*phase)
   }
   let pop=0
   if(x<.041){
    let grit=rng()*.79+Math.sin(TAU*(v?872:1150)*x)*.58+Math.sin(TAU*1715*x)*.28
    pop=grit*(Math.exp(-x*398)+.43*Math.exp(-Math.abs(x-.0043)*523))*(v?.245:.79)
    pop+=rng()*Math.exp(-x*75)*(v?.161:.259)
   }
   samples[idx]+=amp*(crack*(load?1.32:.87)+pop*(load?1.24:1.1))*(1-Math.exp(-x*3400))
  }
 }
 // Gear train and camshaft harmonics. Remove DC and equalize bank levels.
 let avg=0,power=0
 for(let j=0;j<n;j++){
   let angle=j/n*TAU*revs
   let cycle=v?.29*Math.sin(angle*3)+.23*Math.sin(angle*4.5)+.106*Math.sin(angle*6):.224*Math.sin(angle*6)+.155*Math.sin(angle*9)+.122*Math.sin(angle*12)
   samples[j]=Math.tanh((samples[j]+cycle)*(v?.53:.7))
   avg+=samples[j]/n
 }
 for(let j=0;j<n;j++){samples[j]-=avg;power+=samples[j]**2/n}
 let level=.235/Math.sqrt(power)
 for(let j=0;j<n;j++)samples[j]*=level
 return samples
}
function buf(ac,samples){
 let b=ac.createBuffer(1,samples.length,rate)
 b.copyToChannel(samples,0);return b
}
export const voices=[]
for(let v of [0,1])for(let rpm of [640,1260,1960])for(let load of [0,1]){
 voices.push({v,rpm,load,n:Math.round(18*60/rpm*rate)})
}
export const EICHER_AUDIO_ASSETS=Object.freeze({
 startBeep:'./audio/eicher-start-beep.wav',
 crank:'./audio/eicher-crank.wav',
 fire:'./audio/eicher-fire.wav',
 stop:'./audio/eicher-stop.wav',
 idle:'./audio/eicher-idle.wav',
 low:'./audio/eicher-low.wav',
 steady:'./audio/eicher-steady.wav',
 med:'./audio/eicher-med.wav',
 high:'./audio/eicher-high.wav',
 decel:'./audio/eicher-decel.wav',
 brakeLoop:'./audio/eicher-brake-loop.wav',
 brakeRelease:'./audio/eicher-brake-release.wav',
 brakeStop:'./audio/eicher-brake-stop.wav',
 reverseBeep:'./audio/eicher-reverse-beep.wav'
})
// Compute tightly synchronized, pitch-locked RPM/load/gear/deceleration/braking/reverse Eicher mix.
export function computeEicherLayerMix(t,state={},dt=1/60){
 const rpm=Math.max(0,t?.rpm||0)
 const running=t?.ignition==='running'&&rpm>40
 const cranking=t?.ignition==='starting'
 const pedal=clamp(t?.pedal||0,0,1)
 const brk=clamp(t?.brake||0,0,1)
 const brkCmd=clamp(t?.brakeDemand??brk,0,1)
 const brkEff=Math.max(brk,brkCmd*.65)
 const spd=Math.abs(t?.speed||0)
 const kmh=spd*3.6
 const dir=t?.dir<0?-1:1
 const gearNum=Math.max(0,Number(t?.gear)||0)
 const inNeutral=!gearNum||(t?.clutchEngagement??1)<.2
 const isReverse=running&&(t?.dir<0)&&gearNum>0
 const shifting=(t?.shift||0)>0
 // Fast derivatives (dRPM/dt & dPedal/dt) + actual longitudinal deceleration for instant synchronization
 const safeDt=Math.max(.004,dt)
 const prevRpm=state.prevRpm??rpm
 const rawVel=(rpm-prevRpm)/safeDt
 const rpmVel=(state.rpmVel??0)+(rawVel-(state.rpmVel??0))*clamp(safeDt*12,0,1)
 const prevPedal=state.prevPedal??pedal
 const rawPedalVel=(pedal-prevPedal)/safeDt
 const pedalVel=(state.pedalVel??0)+(rawPedalVel-(state.pedalVel??0))*clamp(safeDt*14,0,1)
 state.prevRpm=rpm;state.rpmVel=rpmVel;state.prevPedal=pedal;state.pedalVel=pedalVel
 const accelSurge=clamp(rpmVel/720+Math.max(0,pedalVel)*.22,0,1)
 const decelDrop=clamp(-rpmVel/620+Math.max(0,-pedalVel)*.25,0,1)
 const motionDir=(t?.speed||0)<-1e-4?-1:(t?.speed||0)>1e-4?1:dir
 const decelMs2=spd>.25?Math.max(0,-(t?.acc||0)*motionDir):0
 const decelG=clamp(decelMs2/5.2,0,1)
 let load=clamp((t?.engineLoad??pedal)*(shifting?.10:1),0,1)
 if(running&&t?.startupFlareAge!=null){
  load=Math.max(load,.30*Math.max(0,1-t.startupFlareAge/1.55))
 }
 // Braking while moving immediately closes combustion brightness; stationary brake does not disturb idle
 const brkToneSuppress=spd>.45?brkEff*.42:0
 const throttleTone=clamp(Math.max(load,pedal*(inNeutral?.92:.86))+accelSurge*.24-decelDrop*.24-brkToneSuppress-(shifting?.34:0),0,1)
 const k=clamp((rpm-650)/1550,0,1)
 // Harmonically pitch-locked RPM crossfade zones anchored to exact measured WAV fundamentals:
 // idle=695 (46.9Hz), low=1070 (72.3Hz), steady=1245 (84.0Hz), med=1450 (97.7Hz), high=1765 (119.1Hz), decel=1190 (80.1Hz)
 const tri=(x,lo,peak,hi)=>x<=lo||x>=hi?0:x<peak?(x-lo)/(peak-lo):(hi-x)/(hi-peak)
 const wIdle=running?(rpm<=730?1:clamp((1050-rpm)/320,0,1)):0
 const wLow=running?tri(rpm,730,1070,1440):0
 const wMed=running?tri(rpm,1060,1450,1790):0
 const wHigh=running?clamp((rpm-1440)/350,0,1):0
 const sumW=wIdle+wLow+wMed+wHigh||1
 // Smooth handoff from eicher-fire.wav into continuous idle right after ignition catches
 const fireHandoff=(running&&t?.startupFlareAge!=null&&t.startupFlareAge<.48)?clamp(.38+.62*(t.startupFlareAge/.48),0,1):1
 const dynEnv=.68+.34*throttleTone+accelSurge*.09-decelDrop*.10
 const basePresence=running?clamp(rpm/420,0,1)*dynEnv*fireHandoff:0
 // Steady highway cruise layer ONLY inside its natural RPM window (860..1660) so pitch never drifts
 const moving=clamp((kmh-8)/16,0,1)
 const steadyRpmWin=tri(rpm,860,1245,1660)
 const cruiseFactor=running&&!isReverse&&!inNeutral?moving*steadyRpmWin*clamp(1-Math.max(0,throttleTone-.42)/.58,0.16,1)*clamp(1-brkEff*.85,0.08,1)*clamp(1-decelDrop*.70,0.20,1):0
 // Gear bias: lower gears favor 1622 low-gear torque; higher gears open cleanly into 1617 mid/high roar
 const gearHiBias=inNeutral?.5:clamp((gearNum-2)/3.5,0,1)
 const idleGain=running?Math.sqrt(wIdle/sumW)*basePresence*.84:0
 const lowGain=running?Math.sqrt(wLow/sumW)*basePresence*(.92-.12*gearHiBias)*(1-cruiseFactor*.30):0
 const medGain=running?Math.sqrt(wMed/sumW)*basePresence*(.84+.16*gearHiBias)*(1-cruiseFactor*.28):0
 const highGain=running?Math.sqrt(wHigh/sumW)*basePresence*(.88+.16*gearHiBias):0
 const steadyGain=running?cruiseFactor*(.34+.40*clamp(kmh/55,0,1))*(.62+.38*clamp(1-Math.abs(throttleTone-.26),0,1)):0
 // Natural off-throttle deceleration & engine/exhaust braking rumble (harmonically anchored at 1190 RPM)
 const exhActive=!!t?.exhaustBrake&&(t?.engineBrakeForce||0)>4000
 const coastOff=running&&!inNeutral&&spd>1.0&&pedal<.16?clamp((.16-pedal)/.16,0,1)*clamp((rpm-740)/900,0,1)*clamp(spd/11,0.22,1):0
 const brkDecelAssist=running&&!inNeutral&&spd>1.2&&brkEff>.10?brkEff*clamp((rpm-720)/900,0,1)*clamp(spd/10,0.2,1)*.52:0
 const decelDrive=clamp(Math.max(coastOff*.80,decelDrop*clamp(spd/7,0.18,1)*.76,brkDecelAssist)+(exhActive?.50:0),0,1)
 const decelGain=running?decelDrive*.74:0
 // Active braking friction & metallic brake-shoe bite loop: builds progressively on sustained moving braking, STRICTLY ZERO when stationary (spd <= 0.20 m/s)!
 // Prevents abrupt high-pitch squeal on brief brake taps; opens smoothly into metallic brake-shoe bite as braking continues and speed drops.
 const brakingActive=spd>.20&&(brk>.04||brkCmd>.06)
 const spdBrakeEnv=clamp((spd-.20)/1.8,0,1)
 const pressFactor=clamp(Math.max(brk,brkCmd*.75),0,1)
 const decelWeight=decelMs2>.1?(.76+.24*decelG):.90
 if(brakingActive){
  state.brakeDur=Math.min(6,(state.brakeDur||0)+safeDt)
  const holdRamp=clamp((state.brakeDur-.20)/.58,0,1)
  const lowSpdAffinity=clamp(1-(kmh-22)/36,.34,1)
  const targetSqueal=holdRamp*lowSpdAffinity*pressFactor
  state.squealBuild=(state.squealBuild||0)+(targetSqueal-(state.squealBuild||0))*clamp(safeDt*5.8,0,1)
 }else{
  state.brakeDur=Math.max(0,(state.brakeDur||0)-safeDt*3.5)
  state.squealBuild=Math.max(0,(state.squealBuild||0)-safeDt*12)
 }
 const squeal=brakingActive?(state.squealBuild||0):0
 const brakeLoopGain=brakingActive?clamp(pressFactor*spdBrakeEnv*decelWeight*(.14+.82*squeal),0,.94):0
 // Dynamic brake filter: starts warm/closed (~1.5-2.1 kHz) on initial tap so high pitch never blasts immediately, opening smoothly to 8.2 kHz on sustained slowing
 const lowSpdCrawl=brakingActive?tri(kmh,0.8,10.0,26.0)*pressFactor:0
 const brakeCutoff=clamp(1550+squeal*(4700+lowSpdCrawl*1600+pressFactor*700)+clamp(kmh/60,0,1)*450,1450,8200)
 const brakeResFreq=clamp(1400+squeal*1600+lowSpdCrawl*600,1300,3600)
 const brakeResGain=clamp(squeal*(lowSpdCrawl*2.1+pressFactor*.9),0,3.0)
 // Clean isolated reverse backup alarm at exact 1.0x cadence while engine responds normally to RPM/gas
 const reverseBeepGain=isReverse?(.36+.34*clamp(spd/2.5+pedal*.45,0,1)):0
 // Dynamic combustion tone filter & warm body EQ (responsive to throttle, deceleration & gear shifts)
 const toneCutoff=clamp(1360+k*2050+throttleTone*1980+accelSurge*760-decelDrop*640-(shifting?680:0),1020,5800)
 const bodyBoost=clamp(throttleTone*3.5+accelSurge*1.5-decelDrop*1.5+(exhActive?2.0:0),-1.6,4.8)
 const crankBus=clamp(t?.busPower??1,.35,1)
 const crankGain=cranking?crankBus*(t?.startupElapsed<.18?.65:1)*.82:0
 return {
  crank:{gain:crankGain,rate:clamp(.76+.24*crankBus+(rpm/695)*.14,.62,1.16)},
  idle:{gain:idleGain,rate:clamp(rpm/695,.62,1.55)},
  low:{gain:lowGain,rate:clamp(rpm/1070,.65,1.38)},
  steady:{gain:steadyGain,rate:clamp(rpm/1245,.68,1.36)},
  med:{gain:medGain,rate:clamp(rpm/1450,.70,1.28)},
  high:{gain:highGain,rate:clamp(rpm/1765,.78,1.42)},
  decel:{gain:decelGain,rate:clamp(rpm/1190,.60,1.48)},
  brakeLoop:{gain:brakeLoopGain,rate:clamp(.84+clamp(spd/20,0,1)*.22,.82,1.08)},
  reverseBeep:{gain:reverseBeepGain,rate:1.0},
  throttleTone,
  toneCutoff,
  bodyBoost,
  brakeCutoff,
  brakeResFreq,
  brakeResGain,
  rpmVel,
  isReverse,
  brakingActive
 }
}
// Keep the expensive synthesis off the driving thread. Reuse identical
// phase-aligned PCM samples on every device, with no rate conversion.
let tracks,beepBytes,eicherRawAssets
function prepareIgnitionBeep(){
 if(!beepBytes)beepBytes=fetch(new URL('./ignition-beep.wav',import.meta.url))
  .then(res=>res.ok?res.arrayBuffer():null).catch(()=>null)
 return beepBytes
}
export function prepareEicherAudio(){
 if(!eicherRawAssets){
  const q=typeof window!=='undefined'?'?v=p5b11':''
  eicherRawAssets=Promise.all(
   Object.entries(EICHER_AUDIO_ASSETS).map(([key,rel])=>
    fetch(new URL(rel+q,import.meta.url))
     .then(res=>res.ok?res.arrayBuffer():null)
     .catch(()=>null)
     .then(data=>[key,data])
   )
  ).then(entries=>Object.fromEntries(entries)).catch(()=>null)
 }
 return eicherRawAssets
}
export function prepareAudio(){
 prepareIgnitionBeep()
 prepareEicherAudio()
 if(!tracks)tracks=fetch(new URL('./engines.wav',import.meta.url)).then(res=>{
   if(!res.ok)throw Error('Audio unavailable')
   return res.arrayBuffer()
 }).then(data=>{
  let cursor=44
  if(data.byteLength!==44+voices.reduce((a,b)=>a+b.n*2,0))throw Error('Incorrect audio length')
  return voices.map(({n})=>{
   let wave=Float32Array.from(new Int16Array(data,cursor,n),x=>x/32767)
   cursor+=n*2
   return wave
  })
 }).catch(()=>null)
 return tracks
}
export function createEngine(){
 let ac=new AudioContext(),gain=ac.createGain(),cabFilter=ac.createBiquadFilter(),compress=ac.createDynamicsCompressor()
 gain.gain.value=0;cabFilter.type='lowpass';cabFilter.frequency.value=5200
 compress.threshold.value=-12;compress.ratio.value=4
 cabFilter.connect(gain).connect(compress).connect(ac.destination)
 // Dedicated dynamic combustion tone shaping bus for Eicher engine layers
 let engineBody=ac.createBiquadFilter(),engineTone=ac.createBiquadFilter()
 engineBody.type='peaking';engineBody.frequency.value=280;engineBody.Q.value=1.05
 if(engineBody.gain)engineBody.gain.value=0
 engineTone.type='lowpass';engineTone.frequency.value=2400;engineTone.Q.value=.75
 engineBody.connect(engineTone).connect(cabFilter)
 // Dedicated speed/pressure-driven brake friction & drum-shoe squeal bus (bypasses engine cabFilter so active braking cuts cleanly through)
 let brakeRes=ac.createBiquadFilter(),brakeTone=ac.createBiquadFilter()
 brakeRes.type='peaking';brakeRes.frequency.value=2800;brakeRes.Q.value=1.8
 if(brakeRes.gain)brakeRes.gain.value=0
 brakeTone.type='lowpass';brakeTone.frequency.value=4800;brakeTone.Q.value=.7
 brakeRes.connect(brakeTone).connect(gain)
 function band(type,freq,q){
  let node=ac.createBiquadFilter()
  node.type=type;node.frequency.value=freq;node.Q.value=q;node.connect(cabFilter)
  return node
 }
 function loop(source,dest=cabFilter){
  let vol=ac.createGain();vol.gain.value=0
  source.connect(vol).connect(dest);return {source,vol:vol.gain}
 }
 let ignitionBeep=null,eicherStartBeep=null,eicherCrankBuf=null,eicherFire=null,eicherStop=null
 let eicherBrakeRelease=null,eicherBrakeStop=null,eicherLayers=null
 const eicherReady=()=>!!(eicherLayers?.idle&&eicherLayers?.low&&eicherLayers?.steady&&eicherLayers?.med&&eicherLayers?.high)
 // Irrational stagger offsets & subtle drift frequencies prevent loop periodicity on long steady drives
 const layerMeta={
  idle:{off:0.00,w1:0.53,w2:1.27,p1:0.2,p2:1.7,drift:true},
  low:{off:0.41,w1:0.67,w2:1.51,p1:1.1,p2:2.6,drift:true},
  steady:{off:0.89,w1:0.61,w2:1.39,p1:1.9,p2:0.9,drift:true},
  med:{off:0.73,w1:0.79,w2:1.73,p1:2.3,p2:0.4,drift:true},
  high:{off:0.37,w1:0.89,w2:1.97,p1:0.8,p2:3.1,drift:true},
  decel:{off:0.29,w1:0.71,w2:1.63,p1:0.5,p2:2.1,drift:true},
  brakeLoop:{off:0.17,w1:0.83,w2:1.81,p1:1.4,p2:0.7,drift:true},
  reverseBeep:{off:0.00,w1:0,w2:0,p1:0,p2:0,drift:false}
 }
 prepareIgnitionBeep().then(data=>data?ac.decodeAudioData(data.slice(0)):null)
  .then(buffer=>{ignitionBeep=buffer}).catch(()=>{})
 prepareEicherAudio().then(async raw=>{
  if(!raw)return
  const decoded={}
  for(const [k,bytes] of Object.entries(raw)){
   if(!bytes)continue
   try{
    const b=await ac.decodeAudioData(bytes.slice(0))
    if(b)decoded[k]=b
   }catch{}
  }
  const valid=b=>!!(b&&typeof b.getChannelData==='function')
  if(valid(decoded.startBeep))eicherStartBeep=decoded.startBeep
  if(valid(decoded.crank))eicherCrankBuf=decoded.crank
  if(valid(decoded.fire))eicherFire=decoded.fire
  if(valid(decoded.stop))eicherStop=decoded.stop
  if(valid(decoded.brakeRelease))eicherBrakeRelease=decoded.brakeRelease
  if(valid(decoded.brakeStop))eicherBrakeStop=decoded.brakeStop
  const loopKeys=['idle','low','steady','med','high','decel','brakeLoop','reverseBeep']
  const built={}
  const t0=ac.currentTime+.03
  for(const k of loopKeys){
   const b=decoded[k]
   if(!valid(b))continue
   const src=ac.createBufferSource()
   src.buffer=b;src.loop=true
   const dest=k==='brakeLoop'?brakeRes:k==='reverseBeep'?cabFilter:engineBody
   const node=loop(src,dest)
   const meta=layerMeta[k]||{off:0}
   const off=b.duration>0?meta.off%b.duration:0
   src.start(t0,off)
   built[k]=node
  }
  if(Object.keys(built).length)eicherLayers=built
 }).catch(()=>{})
 const beepPlayed=new WeakMap()
 const crankPlayed=new WeakMap()
 const firePlayed=new WeakMap()
 const lastIgnition=new WeakMap()
 let activeCrank=null
 function stopActiveCrank(time,fade=.05){
  if(!activeCrank)return
  const cur=activeCrank;activeCrank=null
  try{
   cur.vol.setTargetAtTime(.0001,time,fade*.45)
   cur.src.stop(time+fade*2.2)
  }catch{}
 }
 const banks=[]
 prepareAudio().then(async tracks=>{
  for(let [i,{v,rpm,load}] of voices.entries()){
   if(!tracks)await new Promise(resolve=>setTimeout(resolve,15))
   let source=ac.createBufferSource()
   source.buffer=buf(ac,tracks?tracks[i]:synth(v,rpm,load));source.loop=true
   banks.push({v,rpm,load,...loop(source)})
  }
  let time=ac.currentTime+.03
  for(let b of banks)b.source.start(time)
 })
 let rng=noise(82829)
 const randomBuffer=buf(ac,Float32Array.from({length:rate*3},()=>rng()))
 function hiss(freq,q){
  let source=ac.createBufferSource();source.buffer=randomBuffer;source.loop=true
  let flt=band('bandpass',freq,q)
  return {...loop(source,flt),flt}
 }
 let rumble=hiss(98,1.16),gravel=hiss(1230,.52),rattle=hiss(340,2.8),wind=hiss(325,.72),boost=hiss(1480,1.42)
 let whistle=loop(ac.createOscillator()),whistle2=loop(ac.createOscillator())
 let exhaust=loop(ac.createOscillator()),gearWhine=loop(ac.createOscillator()),diffWhine=loop(ac.createOscillator())
 whistle.source.type='sine';whistle2.source.type='triangle'
 exhaust.source.type='sawtooth';gearWhine.source.type='sine';diffWhine.source.type='triangle'
 let exhaustFilt=ac.createBiquadFilter();exhaustFilt.type='lowpass';exhaustFilt.frequency.value=420
 exhaust.source.disconnect();exhaust.source.connect(exhaustFilt)
 let exhaustGain=ac.createGain();exhaustGain.gain.value=0;exhaustFilt.connect(exhaustGain).connect(cabFilter)
 exhaust.vol=exhaustGain.gain
 let starter=loop(ac.createOscillator());starter.source.type='sawtooth'
 let starterFilt=ac.createBiquadFilter();starterFilt.type='bandpass';starterFilt.frequency.value=440;starterFilt.Q.value=1.8
 starter.source.disconnect();starter.source.connect(starterFilt)
 let starterGain=ac.createGain();starterGain.gain.value=0;starterFilt.connect(starterGain).connect(cabFilter)
 starter.vol=starterGain.gain
 let startAt=ac.currentTime+.04
 for(let a of [rumble,gravel,rattle,wind,boost,whistle,whistle2,exhaust,gearWhine,diffWhine,starter])a.source.start(startAt)
 let varRng=noise(49157)
 const rand01=()=>((varRng()+1)*.5)
 function emit(type){
  const click=type==='on'||type==='off'
  let s=ac.createBufferSource(),amp=ac.createGain(),f=ac.createBiquadFilter(),time=ac.currentTime
  s.buffer=randomBuffer
  f.type='bandpass'
  f.frequency.value={on:1360,off:970,air:2380,purge:3150,gear:273,clunk:165,grind:540,solenoid:1850}[type]||1000
  f.Q.value=click?4.4:type==='solenoid'?3.6:type==='purge'?1.35:type==='air'?.75:type==='clunk'?2.4:type==='grind'?2.6:.8
  let len=click?.056:type==='solenoid'?.042:type==='air'?.58:type==='purge'?.36:type==='clunk'?.11:type==='grind'?.26:.14
  let vol=click?.36:type==='solenoid'?.34:type==='air'?.32:type==='purge'?.38:type==='clunk'?.22:type==='grind'?.38:.24
  amp.gain.setValueAtTime(.0001,time)
  amp.gain.exponentialRampToValueAtTime(vol,time+(type==='purge'?.004:.003))
  amp.gain.exponentialRampToValueAtTime(.0001,time+len)
  s.connect(f).connect(amp).connect(cabFilter);s.start(time,.38);s.stop(time+len)
  if(type==='air'){
   let s2=ac.createBufferSource(),a2=ac.createGain(),f2=ac.createBiquadFilter()
   s2.buffer=randomBuffer;f2.type='lowpass';f2.frequency.value=620
   a2.gain.setValueAtTime(.0001,time);a2.gain.exponentialRampToValueAtTime(.18,time+.006)
   a2.gain.exponentialRampToValueAtTime(.0001,time+.16)
   s2.connect(f2).connect(a2).connect(cabFilter);s2.start(time,.12);s2.stop(time+.17)
  }
 }
 // Subtle muted mechanical shoe-contact cue ONLY on firm moving press (no air puff on small taps)
 function playEicherBrakeApply(spd,internal,openAmt,time){
  if(ac.state!=='running')return false
  const s=ac.createBufferSource(),f=ac.createBiquadFilter(),amp=ac.createGain()
  s.buffer=randomBuffer
  f.type='bandpass';f.frequency.value=320+clamp(spd/20,0,1)*220;f.Q.value=1.6
  const vol=clamp((.032+clamp(spd/18,0,1)*.038)*(internal?.75+openAmt*.25:1),.025,.07)
  amp.gain.setValueAtTime(.0001,time)
  amp.gain.exponentialRampToValueAtTime(vol,time+.010)
  amp.gain.exponentialRampToValueAtTime(.0001,time+.070)
  s.connect(f).connect(amp).connect(cabFilter);s.start(time,.22+rand01()*.6);s.stop(time+.080)
  return true
 }
 // Crisp effort-scaled pneumatic air-brake exhaust (dry 9.64s PSSHT, ONLY after moving brake release or park-brake toggle)
 function playEicherBrakeRelease(intensity,holdSec,isPark,internal,openAmt,time){
  if(eicherBrakeRelease&&ac.state==='running'){
   const src=ac.createBufferSource(),flt=ac.createBiquadFilter(),level=ac.createGain()
   src.buffer=eicherBrakeRelease
   const effort=clamp(intensity*.72+Math.min(1,holdSec*.60)*.28,0,1)
   src.playbackRate.value=clamp(isPark?(.92+rand01()*.06):(.96+(1-effort)*.10+(rand01()-.5)*.06),.88,1.14)
   flt.type='lowpass'
   flt.frequency.value=isPark?(8800+rand01()*1600):(5800+effort*5400+(rand01()-.5)*700)
   const maxDur=eicherBrakeRelease.duration||.56
   const dur=clamp(isPark?(.52+rand01()*.04):(.24+effort*.30+rand01()*.03),.22,maxDur)
   const peak=clamp((isPark?.56:.28+effort*.36)*(internal?.78+openAmt*.22:1),.22,.66)
   level.gain.setValueAtTime(.0001,time)
   level.gain.exponentialRampToValueAtTime(peak,time+.006)
   level.gain.setValueAtTime(peak,time+Math.max(.05,dur-.08))
   level.gain.exponentialRampToValueAtTime(.0001,time+dur)
   src.connect(flt).connect(level).connect(gain)
   src.start(time,0,dur)
   return true
  }
  emit('air')
  return false
 }
 // Complete-stop real chassis halt settle + crisp dry pneumatic air-brake exhaust triggered once at 0 km/h
 function playEicherBrakeStop(stopStrength,internal,openAmt,time){
  if(!eicherBrakeStop||ac.state!=='running')return false
  const src=ac.createBufferSource(),flt=ac.createBiquadFilter(),level=ac.createGain()
  src.buffer=eicherBrakeStop
  const str=clamp(stopStrength,.25,1)
  src.playbackRate.value=clamp(.95+(1-str)*.07+(rand01()-.5)*.04,.90,1.06)
  flt.type='lowpass';flt.frequency.value=6200+str*5200
  const maxDur=eicherBrakeStop.duration||.72
  const dur=clamp(.56+str*.16,.54,maxDur)
  const peak=clamp((.36+str*.34)*(internal?.78+openAmt*.22:1),.28,.72)
  level.gain.setValueAtTime(.0001,time)
  level.gain.exponentialRampToValueAtTime(peak,time+.008)
  level.gain.setValueAtTime(peak,time+Math.max(.14,dur-.09))
  level.gain.exponentialRampToValueAtTime(.0001,time+dur)
  src.connect(flt).connect(level).connect(gain)
  src.start(time,0,dur)
  return true
 }
 let buzzer=loop(ac.createOscillator())
 buzzer.source.type='square';buzzer.source.frequency.value=2150;buzzer.source.start(startAt)
 let prev=0,gear=1,prevDir=1,peakBrake=0,brakeHold=0,peakBrakeSpd=0,brakeMoved=false,brakeStopDone=false,brakeApplyDone=false
 let prevPark=false,lastT=null,turbo=0,prevAir=8.2,purgeCd=0,airBrakeCd=0,stopHissCd=0,lastTime=ac.currentTime,rattleCd=0,lastGrind=0,clickCd=0
 const eicherMixState={}
 let a={ac,gain,on:false,hasAuthenticEicherAudio:eicherReady,update(t,internal,enabled){
  let time=ac.currentTime,dt=clamp(time-lastTime,.001,.1);lastTime=time
  let ramp=(param,value,tau=.04)=>{param.setTargetAtTime(value,time,tau)}
  if(!(a.on&&enabled)){
   if(gain.gain.value>.00001)ramp(gain.gain,0)
   ramp(buzzer.vol,0,.02);ramp(starter.vol,0,.02)
   stopActiveCrank(time,.04)
   if(eicherLayers)for(const node of Object.values(eicherLayers))ramp(node.vol,0,.02)
   return
  }
  // Ignition start beep: Eicher plays its extracted 280ms start beep; Volvo keeps original ignition-beep.wav.
  if(t.ignition==='starting'&&t.ignitionSequence&&beepPlayed.get(t)!==t.ignitionSequence){
   const age=t.startupElapsed||0
   if(age>=.24)beepPlayed.set(t,t.ignitionSequence)
   else if(((!t.v&&eicherStartBeep)||ignitionBeep)&&ac.state==='running'){
    beepPlayed.set(t,t.ignitionSequence)
    const bufUse=(!t.v&&eicherStartBeep)?eicherStartBeep:ignitionBeep
    const dur=(bufUse===eicherStartBeep?eicherStartBeep.duration:ignitionBeep.duration)||.2
    const src=ac.createBufferSource(),level=ac.createGain()
    src.buffer=bufUse;level.gain.value=internal?(bufUse===eicherStartBeep?.44:.35):(bufUse===eicherStartBeep?.22:.17)
    src.connect(level).connect(gain);src.start(time,Math.min(age,Math.max(0,dur-.002)))
   }
  }
  // Trigger synchronized Eicher starter crank right as the short start beep decays (+0.14s), lasting through physics crank!
  if(!t.v&&t.ignition==='starting'&&t.ignitionSequence&&eicherCrankBuf&&ac.state==='running'){
   if(crankPlayed.get(t)!==t.ignitionSequence){
    crankPlayed.set(t,t.ignitionSequence)
    stopActiveCrank(time,.025)
    const src=ac.createBufferSource(),vol=ac.createGain()
    src.buffer=eicherCrankBuf
    const dur=eicherCrankBuf.duration||.62
    // Loop only if weak battery extends cranking past the normal ~0.83s start
    src.loop=true;src.loopStart=.12;src.loopEnd=Math.max(.26,dur-.04)
    const jitter=.985+rand01()*.03
    src.playbackRate.value=jitter
    const delay=Math.max(0,.14-(t.startupElapsed||0))
    vol.gain.setValueAtTime(.0001,time+delay)
    vol.gain.exponentialRampToValueAtTime(.80,time+delay+.03)
    src.connect(vol).connect(cabFilter)
    src.start(time+delay,0)
    activeCrank={src,vol:vol.gain,jitter,truck:t}
   }
  }else if(activeCrank&&(t.v||t.ignition!=='starting'||activeCrank.truck!==t)){
   stopActiveCrank(time,t.ignition==='running'?.04:.075)
  }
  // Trigger Eicher engine catch & flare once on exact physics combustion transition (never on failed start!)
  if(!t.v&&t.ignition==='running'&&t.ignitionSequence&&t.startupFlareAge!=null&&t.startupFlareAge<.22&&firePlayed.get(t)!==t.ignitionSequence){
   firePlayed.set(t,t.ignitionSequence)
   if(eicherFire&&ac.state==='running'){
    const src=ac.createBufferSource(),level=ac.createGain()
    src.buffer=eicherFire
    src.playbackRate.value=.985+rand01()*.03
    level.gain.value=internal?.82:.98
    src.connect(level).connect(cabFilter);src.start(time,0)
   }
  }
  // Trigger clean diesel shutdown wind-down once when transitioning running -> off / empty / stalled
  const prevIgn=lastIgnition.get(t)
  if(!t.v&&prevIgn==='running'&&(t.ignition==='off'||t.ignition==='empty'||t.ignition==='stalled')){
   if(eicherStop&&ac.state==='running'){
    const src=ac.createBufferSource(),level=ac.createGain()
    src.buffer=eicherStop
    src.playbackRate.value=.97+rand01()*.06
    level.gain.value=internal?.76:.94
    src.connect(level).connect(cabFilter);src.start(time,0)
   }
  }
  lastIgnition.set(t,t.ignition)
  let rpm=t.rpm,k=clamp((rpm-600)/1350,0,1),load=clamp((t.engineLoad??t.pedal)*(t.shift>0?.12:1),0,1)
  if(t.ignition==='running'&&t.startupFlareAge!=null)
   load=Math.max(load,.32*Math.max(0,1-t.startupFlareAge/1.65))
  let spd=Math.abs(t.speed||0)
  // Window & door sound insulation: cab muffles harsh highs naturally; opening windows/doors opens exterior clarity
  let openAmt=t.v?0:clamp(Math.max(t.winL||0,t.winR||0,(t.doorL||0)>.05?Math.min(1,(t.doorL||0)*2):0,(t.doorR||0)>.05?Math.min(1,(t.doorR||0)*2):0),0,1)
  let targetGain=internal?(.68+openAmt*.22):.92
  let baseCut=t.v?1180:2900
  let targetCut=internal?(baseCut+openAmt*(7800-baseCut)):(t.v?5800:9500)
  ramp(gain.gain,targetGain,.05)
  ramp(cabFilter.frequency,targetCut,.065)
  const useEicherSamples=!t.v&&eicherReady()
  // Tightly synchronized, pitch-locked Eicher audio engine (dynamic combustion + brake tone buses)
  if(eicherLayers){
   if(!t.v){
    const mix=computeEicherLayerMix(t,eicherMixState,dt)
    if(activeCrank){
     ramp(activeCrank.vol,mix.crank.gain,.025)
     ramp(activeCrank.src.playbackRate,mix.crank.rate*activeCrank.jitter,.025)
    }
    const toneMod=1+.030*Math.sin(time*.618)+.018*Math.sin(time*1.414)
    ramp(engineTone.frequency,clamp(mix.toneCutoff*toneMod,980,5900),.026)
    ramp(engineBody.frequency,230+k*175+mix.throttleTone*65,.04)
    if(engineBody.gain)ramp(engineBody.gain,mix.bodyBoost,.035)
    const brkCabScale=internal?(.82+openAmt*.18):1
    ramp(brakeTone.frequency,clamp(mix.brakeCutoff*brkCabScale,1200,8600),.055)
    ramp(brakeRes.frequency,mix.brakeResFreq,.050)
    if(brakeRes.gain)ramp(brakeRes.gain,mix.brakeResGain*(internal?(.82+openAmt*.18):1),.050)
    for(const key of ['idle','low','steady','med','high','decel','brakeLoop','reverseBeep']){
     const node=eicherLayers[key]
     if(!node)continue
     const m=mix[key]
     const meta=layerMeta[key]
     let gainMod=1,rateMod=1
     if(meta?.drift){
      const drift=Math.sin(time*meta.w1+meta.p1)*.55+Math.sin(time*meta.w2+meta.p2)*.45
      gainMod=1+drift*.024
      rateMod=1+drift*.003
     }
     const tau=key==='brakeLoop'?(m.gain>.001?.085:.014):key==='reverseBeep'?.025:key==='decel'?.028:.025
     ramp(node.vol,m.gain*gainMod,tau)
     ramp(node.source.playbackRate,m.rate*rateMod,key==='reverseBeep'?.02:.020)
    }
   }else{
    // Strict Eicher/Volvo isolation: silence all Eicher sample layers when driving Volvo!
    for(const node of Object.values(eicherLayers))ramp(node.vol,0,.025)
   }
  }
  // Procedural banks: always drive Volvo (v===1), and serve as seamless fallback for Eicher if WAVs fail to load.
  for(let b of banks){
   let active=b.v===Number(t.v)&&rpm>40&&!(b.v===0&&useEicherSamples)
   let mix=clamp(1-Math.abs(rpm-b.rpm)/(rpm>b.rpm?b.rpm===640?620:700:b.rpm===1260?620:700),0,1)
   let gainScale=clamp(rpm/420,0,1)
   ramp(b.vol,active?Math.sqrt(mix)*gainScale*(b.load?load*1.31:(1-load)*.84):0,.044)
   if(active)ramp(b.source.playbackRate,Math.max(.35,rpm/b.rpm),.041)
  }
  // Synthetic exhaust/turbo/whine: full for Volvo & procedural fallback, silenced/minimal when Eicher WAVs are active
  const firingHz=Math.max(18,rpm/60*3)
  ramp(exhaust.source.frequency,firingHz,.03)
  ramp(exhaustFilt.frequency,(t.v?290:360)+load*380+k*210,.05)
  ramp(exhaust.vol,useEicherSamples?0:(t.v?.055:.085)*(.35+.65*load)*clamp(rpm/650,0,1)*(rpm>40?1:0),.05)
  const turboFailSev=isFailureActive(t,'turboFailure')?Math.max(.18,getFailureSeverity(t,'turboFailure')):0
  const turboHealth=clamp(1-turboFailSev,0,1)
  const boostNorm=t.boost!=null?clamp(t.boost/(t.v?2.15:1.85),0,1):clamp(load*(.35+.85*k)+k*.22,0,1.2)
  const turboTarget=t.boost!=null?boostNorm:clamp(load*(.35+.85*k)+k*.22,0,1.2)
  turbo+=(turboTarget-turbo)*clamp(dt*(turboTarget>turbo?2.2:1.4),0,1)
  const exhActive=!!t.exhaustBrake&&(t.engineBrakeForce||0)>5000
  const synthTurboScale=useEicherSamples?0:1
  ramp(boost.vol,((.014+turbo*.115)*k*(t.v?1.35:.88)*turboHealth*synthTurboScale)+(exhActive&&!useEicherSamples?.045:0),.09)
  const wFreq=(t.v?620:1080)+(t.v?980:780)*k+turbo*460
  ramp(whistle.source.frequency,wFreq,.12)
  ramp(whistle.vol,turbo*k*(t.v?.024:.016)*turboHealth*synthTurboScale*(internal?.75+openAmt*.45:1),.08)
  ramp(whistle2.source.frequency,wFreq*1.5,.12)
  ramp(whistle2.vol,turbo*k*(t.v?.008:.0055)*turboHealth*synthTurboScale,.08)
  const gearFactor=t.gear?clamp(1.15/Math.max(1,t.gear),.2,1):0
  ramp(gearWhine.source.frequency,210+rpm*.24*(t.dir<0?1.35:1),.05)
  ramp(gearWhine.vol,useEicherSamples?0:(t.gear&&spd>.4?(.008+load*.016)*gearFactor*(t.dir<0?1.6:1):0),.06)
  ramp(diffWhine.source.frequency,165+spd*24,.06)
  ramp(diffWhine.vol,useEicherSamples?0:(spd>1.5?clamp(spd/28,0,1)*(.006+load*.009)*(t.diffLock?1.25:1):0),.08)
  // Suspension & chassis rattling + low-air warning buzzer
  let impact=Math.min(1,(t.ride?.activity||0)*2.4)
  ramp(rumble.vol,.72*impact+(t.lugging||0)*.20,.038)
  ramp(gravel.vol,.095*impact,.032)
  ramp(rattle.vol,(.06*impact+clamp(spd/25,0,.35)*.025)*(t.v?.75:1.15),.04)
  rattleCd=Math.max(0,rattleCd-dt)
  if(impact>.48&&spd>1.8&&rattleCd<=0){emit('clunk');rattleCd=.35+Math.random()*.45}
  ramp(wind.vol,spd*(internal?.0028+openAmt*.0052:.0048)+(exhActive?.04:0))
  const lowAir=!!(t.lowAirWarning||t.airLow)&&(t.ignition==='running'||t.ignition==='stalled'||t.acc)
  const buzzOn=lowAir&&((time%0.68)<0.22)
  ramp(buzzer.vol,buzzOn?(internal?.042:.018):0,.015)
  // Electric starter fallback (Volvo unchanged; Eicher falls back only if eicher-crank.wav is unavailable)
  const cranking=t.ignition==='starting'
  const crankPulse=.78+.22*Math.sin(time*28)
  const crankBus=clamp(t.busPower??1,.35,1)
  const useRecordedCrank=!t.v&&!!eicherCrankBuf
  ramp(starter.source.frequency,150+(rpm||120)*.42,.03)
  ramp(starterFilt.frequency,340+(rpm||120)*.85,.04)
  ramp(starter.vol,cranking&&!useRecordedCrank?(internal?.06:.09)*crankPulse*crankBus*(t.startupElapsed<.18?.28:1):0,.02)
  clickCd=Math.max(0,clickCd-dt)
  if((t.starterClickTimer||0)>0&&clickCd<=0){emit('solenoid');clickCd=.16}
  // Signal clicks, motion-gated braking state machine (ZERO sound on stationary brake!), park brake, gear shift, grind & purge
  let signal=t.flags&3
  if(signal!==prev&&(t.signal||signal))emit(signal?'on':'off')
  purgeCd=Math.max(0,purgeCd-dt)
  airBrakeCd=Math.max(0,airBrakeCd-dt)
  stopHissCd=Math.max(0,stopHissCd-dt)
  const brkVal=clamp(t.brake||0,0,1)
  const brkCmd=clamp(t.brakeDemand??brkVal,0,1)
  const brakePressed=brkVal>.08||brkCmd>.08
  const brakeReleased=brkVal<.06&&brkCmd<.06
  const parkNow=!!(t.handbrake||t.springBrake)
  if(t===lastT){
   if(brakePressed){
    // Latch movement ONLY if the truck is genuinely moving during this brake press (never on stationary press!)
    if(!brakeStopDone){
     if(spd>=.45)brakeMoved=true
     if(brakeMoved){
      peakBrake=Math.max(peakBrake,Math.max(brkVal,brkCmd*.85))
      peakBrakeSpd=Math.max(peakBrakeSpd,spd)
      // Accumulate moving brake duration only while wheels are actually rolling (never while standing still)
      if(spd>=.35)brakeHold+=dt
      if(!t.v&&!brakeApplyDone&&spd>=1.2&&(brkCmd>.18||brkVal>.18)){
       playEicherBrakeApply(spd,internal,openAmt,time)
       brakeApplyDone=true
      }
     }
    }
    // Complete stop after long/sustained moving braking -> play pneumatic stop exhaust ONCE, then lock out until released!
    if(!t.v&&brakeMoved&&!brakeStopDone&&peakBrakeSpd>=2.2&&brakeHold>=.70&&spd<=.35&&(brkVal>.15||brkCmd>.15)&&stopHissCd<=0){
     const stopStrength=clamp((peakBrakeSpd-1.8)/11,0,1)*.65+peakBrake*.35
     playEicherBrakeStop(stopStrength,internal,openAmt,time)
     stopHissCd=1.8;airBrakeCd=.55
     brakeStopDone=true;brakeMoved=false;peakBrake=0;brakeHold=0;peakBrakeSpd=0
    }
   }else if(brakeReleased){
    // Pneumatic air-brake release ONLY after long/sustained moving braking (NEVER on small taps or while standing!)
    if(brakeMoved&&!brakeStopDone&&brakeHold>=.85&&peakBrake>=.35&&peakBrakeSpd>=2.2&&airBrakeCd<=0){
     if(!t.v)playEicherBrakeRelease(peakBrake,brakeHold,false,internal,openAmt,time)
     else if(peakBrake>.54)emit('air')
     airBrakeCd=.42
    }
    brakeMoved=false;brakeStopDone=false;brakeApplyDone=false
    peakBrake=0;brakeHold=0;peakBrakeSpd=0
   }
   if(!t.v&&parkNow!==prevPark&&airBrakeCd<=0){
    playEicherBrakeRelease(.82,.65,true,internal,openAmt,time)
    airBrakeCd=.38
   }
   if((t.gear!==gear||t.dir!==prevDir)&&(spd>.6||t.gear>0)&&t.ignition==='running')emit('gear')
   if((t.grind||0)>.15&&time-lastGrind>.28){emit('grind');lastGrind=time}
   if((t.purgePop||(prevAir<9.0&&(t.air??0)>=9.0))&&t.ignition==='running'&&purgeCd<=0){emit('purge');purgeCd=12}
  }else{
   brakeMoved=false;brakeStopDone=false;brakeApplyDone=false
   peakBrake=0;brakeHold=0;peakBrakeSpd=0
  }
  prevPark=parkNow;prevAir=t.air??prevAir;gear=t.gear;prevDir=t.dir;prev=signal;lastT=t
 }}
 return a
}
