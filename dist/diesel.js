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
 let rumble=hiss(98,1.16),gravel=hiss(1230,.52),wind=hiss(325,.72),boost=hiss(1480,1.42),whistle=loop(ac.createOscillator())
 whistle.source.type='sine'
 let startAt=ac.currentTime+.04
 for(let a of [rumble,gravel,wind,boost,whistle])a.source.start(startAt)
 function emit(type){
  const click=type==='on'||type==='off'
  let s=ac.createBufferSource(),amp=ac.createGain(),f=ac.createBiquadFilter(),time=ac.currentTime
  s.buffer=randomBuffer;f.type='bandpass';f.frequency.value={on:1360,off:970,air:2270,gear:273}[type]
  f.Q.value=click?4.4:.8
  let len=click?.056:type==='air'?.49:.14
  let vol=click?.36:type==='air'?.27:.24
  amp.gain.setValueAtTime(.0001,time);amp.gain.exponentialRampToValueAtTime(vol,time+.003)
  amp.gain.exponentialRampToValueAtTime(.0001,time+len)
  s.connect(f).connect(amp).connect(cabFilter);s.start(time,.38);s.stop(time+len)
 }
 let prev=0,gear=1,brake=false,lastT=null
 let a={ac,gain,on:false,update(t,internal,enabled){
  let time=ac.currentTime
  let ramp=(param,value,tau=.05)=>{param.setTargetAtTime(value,time,tau)}
  if(!(a.on&&enabled)){if(gain.gain.value>.00001)ramp(gain.gain,0);return}
  let rpm=t.rpm,k=clamp((rpm-600)/1350,0,1),load=t.pedal*(t.shift>0?.14:1)
  ramp(gain.gain,internal?.68:.87)
  ramp(cabFilter.frequency,internal?(t.v?1200:1610):5200)
  for(let b of banks){
   let active=b.v===Number(t.v)
   let mix=clamp(1-Math.abs(rpm-b.rpm)/(rpm>b.rpm?b.rpm===640?620:700:b.rpm===1260?620:700),0,1)
   ramp(b.vol,active?Math.sqrt(mix)*(b.load?load*1.31:(1-load)*.84):0,.044)
   if(active)ramp(b.source.playbackRate,rpm/b.rpm,.041)
  }
  let impact=Math.min(1,(t.ride?.activity||0)*2.4)
  ramp(rumble.vol,.70*impact,.038)
  ramp(gravel.vol,.085*impact,.032)
  ramp(wind.vol,Math.abs(t.speed)*.004)
  ramp(boost.vol,(.016+load*.098)*k*(t.v?1.37:.67),.165)
  ramp(whistle.source.frequency,(t.v?535:990)+(t.v?860:598)*k+load*193,.213)
  ramp(whistle.vol,k*(t.v?.021:.007)*load,.126)
  let signal=t.flags&3
  if(signal!==prev&&(t.signal||signal))emit(signal?'on':'off')
  if(t===lastT){
   if(brake&&t.brake<.17){emit('air');brake=false}
   if(t.gear!==gear&&t.speed>1.2)emit('gear')
  }else brake=false
  if(t.brake>.54)brake=true
  gear=t.gear;prev=signal;lastT=t
 }}
 return a
}
