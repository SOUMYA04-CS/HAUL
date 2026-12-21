// Regenerate the pre-rendered loops after changing the synthesis.
import {writeFileSync} from 'node:fs'
import {synth,voices} from './dist/diesel.js'
let loops=voices.map(({v,rpm,load})=>synth(v,rpm,load))
let bytes=loops.reduce((n,x)=>n+x.length*2,0)
let b=Buffer.alloc(44+bytes),p=44
b.write('RIFF');b.writeUInt32LE(36+bytes,4);b.write('WAVEfmt ',8)
b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34)
b.write('data',36);b.writeUInt32LE(bytes,40)
for(let loop of loops)for(let sample of loop){b.writeInt16LE(Math.round(sample*32767),p);p+=2}
writeFileSync(new URL('./dist/engines.wav',import.meta.url),b)
