// Periodic crank-synchronous synthesis. Three equally spaced firings per
// revolution with cylinder-to-cylinder differences over a four-stroke cycle.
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
// Keep the expensive synthesis off the driving thread. Reuse identical
// phase-aligned PCM samples on every device, with no rate conversion.
let tracks
export function prepareAudio(){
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
 function band(type,freq,q){
  let node=ac.createBiquadFilter()
  node.type=type;node.frequency.value=freq;node.Q.value=q;node.connect(cabFilter)
  return node
 }
 function loop(source,dest=cabFilter){
  let vol=ac.createGain();vol.gain.value=0
  source.connect(vol).connect(dest);return {source,vol:vol.gain}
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
  return loop(source,band('bandpass',freq,q))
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
   // Secondary low-end air valve pop
   let s2=ac.createBufferSource(),a2=ac.createGain(),f2=ac.createBiquadFilter()
   s2.buffer=randomBuffer;f2.type='lowpass';f2.frequency.value=620
   a2.gain.setValueAtTime(.0001,time);a2.gain.exponentialRampToValueAtTime(.18,time+.006)
   a2.gain.exponentialRampToValueAtTime(.0001,time+.16)
   s2.connect(f2).connect(a2).connect(cabFilter);s2.start(time,.12);s2.stop(time+.17)
  }
 }
 let buzzer=loop(ac.createOscillator())
 buzzer.source.type='square';buzzer.source.frequency.value=2150;buzzer.source.start(startAt)
 let prev=0,gear=1,brake=false,lastT=null,turbo=0,prevAir=8.2,purgeCd=0,lastTime=ac.currentTime,rattleCd=0,lastGrind=0,clickCd=0
 let a={ac,gain,on:false,update(t,internal,enabled){
  let time=ac.currentTime,dt=clamp(time-lastTime,.001,.1);lastTime=time
  let ramp=(param,value,tau=.05)=>{param.setTargetAtTime(value,time,tau)}
  if(!(a.on&&enabled)){if(gain.gain.value>.00001)ramp(gain.gain,0);ramp(buzzer.vol,0,.02);ramp(starter.vol,0,.02);return}
  let rpm=t.rpm,k=clamp((rpm-600)/1350,0,1),load=clamp((t.engineLoad??t.pedal)*(t.shift>0?.14:1),0,1)
  let spd=Math.abs(t.speed||0)
  // Window & door sound insulation: opening windows or doors lets outside diesel/turbo/wind rush in.
  let openAmt=t.v?0:clamp(Math.max(t.winL||0,t.winR||0,(t.doorL||0)>.05?Math.min(1,(t.doorL||0)*2):0,(t.doorR||0)>.05?Math.min(1,(t.doorR||0)*2):0),0,1)
  let targetGain=internal?(.62+openAmt*.24):.88
  let baseCut=t.v?1180:1480
  let targetCut=internal?(baseCut+openAmt*(5200-baseCut)):5600
  ramp(gain.gain,targetGain,.06)
  ramp(cabFilter.frequency,targetCut,.08)
  for(let b of banks){
   let active=b.v===Number(t.v)&&rpm>40
   let mix=clamp(1-Math.abs(rpm-b.rpm)/(rpm>b.rpm?b.rpm===640?620:700:b.rpm===1260?620:700),0,1)
   let gainScale=clamp(rpm/420,0,1)
   ramp(b.vol,active?Math.sqrt(mix)*gainScale*(b.load?load*1.31:(1-load)*.84):0,.044)
   if(active)ramp(b.source.playbackRate,Math.max(.35,rpm/b.rpm),.041)
  }
  // Distinct 6-cylinder exhaust firing pulse (3 firings per crank revolution)
  const firingHz=Math.max(18,rpm/60*3)
  ramp(exhaust.source.frequency,firingHz,.03)
  ramp(exhaustFilt.frequency,(t.v?290:410)+load*380+k*210,.05)
  ramp(exhaust.vol,(t.v?.055:.085)*(.35+.65*load)*clamp(rpm/650,0,1)*(rpm>40?1:0),.05)
  // Load-reactive turbocharger spool & twin-harmonic whistle
  const boostNorm=t.boost!=null?clamp(t.boost/(t.v?2.15:1.85),0,1):clamp(load*(.35+.85*k)+k*.22,0,1.2)
  const turboTarget=t.boost!=null?boostNorm:clamp(load*(.35+.85*k)+k*.22,0,1.2)
  turbo+=(turboTarget-turbo)*clamp(dt*(turboTarget>turbo?2.2:1.4),0,1)
  const exhActive=!!t.exhaustBrake&&(t.engineBrakeForce||0)>5000
  ramp(boost.vol,(.014+turbo*.115)*k*(t.v?1.35:.88)+(exhActive?.045:0),.09)
  const wFreq=(t.v?620:1080)+(t.v?980:780)*k+turbo*460
  ramp(whistle.source.frequency,wFreq,.12)
  ramp(whistle.vol,turbo*k*(t.v?.024:.016)*(internal?.75+openAmt*.45:1),.08)
  ramp(whistle2.source.frequency,wFreq*1.5,.12)
  ramp(whistle2.vol,turbo*k*(t.v?.008:.0055),.08)
  // Gearbox whine (scales with RPM, torque & lower gear ratio) + differential whine (scales with road speed)
  const gearFactor=t.gear?clamp(1.15/Math.max(1,t.gear),.2,1):0
  ramp(gearWhine.source.frequency,210+rpm*.24*(t.dir<0?1.35:1),.05)
  ramp(gearWhine.vol,t.gear&&spd>.4?(.008+load*.016)*gearFactor*(t.dir<0?1.6:1):0,.06)
  ramp(diffWhine.source.frequency,165+spd*24,.06)
  ramp(diffWhine.vol,spd>1.5?clamp(spd/28,0,1)*(.006+load*.009)*(t.diffLock?1.25:1):0,.08)
  // Suspension & chassis rattling on rough surfaces / speed + low-air warning buzzer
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
  // Electric starter motor cranking whine & weak-battery solenoid click
  const cranking=t.ignition==='starting'
  const crankPulse=.78+.22*Math.sin(time*28)
  const crankBus=clamp(t.busPower??1,.35,1)
  ramp(starter.source.frequency,150+(rpm||120)*.42,.03)
  ramp(starterFilt.frequency,340+(rpm||120)*.85,.04)
  ramp(starter.vol,cranking?(internal?.06:.09)*crankPulse*crankBus:0,.02)
  clickCd=Math.max(0,clickCd-dt)
  if((t.starterClickTimer||0)>0&&clickCd<=0){emit('solenoid');clickCd=.16}
  // Signal clicks, air-brake release, gear shifts, gear grind, and air compressor cut-off purge sneeze
  let signal=t.flags&3
  if(signal!==prev&&(t.signal||signal))emit(signal?'on':'off')
  purgeCd=Math.max(0,purgeCd-dt)
  if(t===lastT){
   if(brake&&t.brake<.17){emit('air');brake=false}
   if(t.gear!==gear&&spd>1.2)emit('gear')
   if((t.grind||0)>.15&&time-lastGrind>.28){emit('grind');lastGrind=time}
   if((t.purgePop||(prevAir<9.0&&(t.air??0)>=9.0))&&t.ignition==='running'&&purgeCd<=0){emit('purge');purgeCd=12}
  }else brake=false
  if(t.brake>.54)brake=true
  prevAir=t.air??prevAir;gear=t.gear;prev=signal;lastT=t
 }}
 return a
}
