// Stage 1: Graphics Foundation — PBR material helpers, color/tone-mapping config,
// day/night-ready lighting profiles, PMREM IBL builder, grounded contact AO,
// quality presets (Low / Medium / High) tuned for Ryzen 5 6600H + RTX 3050 4GB,
// and rolling frame-time/FPS monitor.
import {T,pi} from './parts.js'

export const SHADOW_TIERS=Object.freeze(['off','low','medium','high'])
export const AO_MODES=Object.freeze(['off','contact','ssao'])
export const REFLECTION_TIERS=Object.freeze(['low','medium','high'])
export const AA_TIERS=Object.freeze(['low','medium','high'])

export const GRAPHICS_PRESETS=Object.freeze({
 low:Object.freeze({preset:'low',shadows:'low',ao:'contact',reflections:'low',aa:'low'}),
 medium:Object.freeze({preset:'medium',shadows:'medium',ao:'contact',reflections:'medium',aa:'medium'}),
 high:Object.freeze({preset:'high',shadows:'high',ao:'ssao',reflections:'high',aa:'high'})
})

export const DEFAULT_GRAPHICS=GRAPHICS_PRESETS.medium

export const SHADOW_CONFIG=Object.freeze({
 off:Object.freeze({enabled:false,mapSize:512,extent:16,radius:1,bias:-.00025,normalBias:.024,soft:false}),
 low:Object.freeze({enabled:true,mapSize:1024,extent:18,radius:1.5,bias:-.00022,normalBias:.024,soft:false}),
 medium:Object.freeze({enabled:true,mapSize:2048,extent:22,radius:2.4,bias:-.00018,normalBias:.020,soft:true}),
 high:Object.freeze({enabled:true,mapSize:4096,extent:26,radius:2.8,bias:-.00014,normalBias:.016,soft:true})
})

export const REFLECTION_CONFIG=Object.freeze({
 low:Object.freeze({envScale:.74,mirrorIntervalMs:145,mirrorMaxPerFrame:1,mirrorScale:.75,useProbe:false,probeIntervalMs:99999}),
 medium:Object.freeze({envScale:1.0,mirrorIntervalMs:85,mirrorMaxPerFrame:2,mirrorScale:.90,useProbe:false,probeIntervalMs:99999}),
 high:Object.freeze({envScale:1.12,mirrorIntervalMs:55,mirrorMaxPerFrame:2,mirrorScale:1.0,useProbe:true,probeIntervalMs:420})
})

export const AA_CONFIG=Object.freeze({
 low:Object.freeze({maxDpr:1.0,maxWidth:1440,anisotropy:2,fxaa:false}),
 medium:Object.freeze({maxDpr:1.35,maxWidth:1920,anisotropy:4,fxaa:true}),
 high:Object.freeze({maxDpr:1.80,maxWidth:2560,anisotropy:8,fxaa:true})
})

// Day/night-ready lighting profiles calibrated for ACESFilmic tone mapping + sRGB output.
// Keeps default daytime Burdwan natural and vibrant without blowing out highlights, while
// remaining compatible with existing LED headlights and interior dashboard/dome illumination.
export const LIGHTING_PROFILES=Object.freeze({
 day:Object.freeze({
  name:'day',
  exposure:1.02,
  sunDir:Object.freeze([-7.5,14.5,-8.0]),
  sunColor:0xfff6e8,
  sunIntensity:2.35,
  hemiSky:0xdcecff,
  hemiGround:0x8e8a80,
  hemiIntensity:1.08,
  fillColor:0xdce8ff,
  fillIntensity:.52,
  envIntensity:.78,
  skyTop:[.36,.63,.95],
  skyHorizon:[.92,.94,.96],
  groundLow:[.20,.21,.19],
  groundHorizon:[.56,.55,.49],
  sunGlow:[3.6,3.3,2.75],
  backdropSkyTop:'#6eb3e3',
  backdropSkyBottom:'#f2ede0',
  backdropLandTop:'#c4c8a6',
  backdropLandBottom:'#819556',
  fogColor:0xcad5cf
 }),
 golden:Object.freeze({
  name:'golden',
  exposure:1.0,
  sunDir:Object.freeze([-13.5,6.2,-10.0]),
  sunColor:0xffc98b,
  sunIntensity:2.15,
  hemiSky:0xffdfb8,
  hemiGround:0x66584b,
  hemiIntensity:.86,
  fillColor:0x9eb8e2,
  fillIntensity:.42,
  envIntensity:.72,
  skyTop:[.28,.45,.76],
  skyHorizon:[1.08,.76,.52],
  groundLow:[.16,.13,.11],
  groundHorizon:[.48,.38,.30],
  sunGlow:[4.2,2.6,1.45],
  backdropSkyTop:'#527ab0',
  backdropSkyBottom:'#f5c792',
  backdropLandTop:'#b5a380',
  backdropLandBottom:'#6c7548',
  fogColor:0xd6bfa2
 }),
 overcast:Object.freeze({
  name:'overcast',
  exposure:1.04,
  sunDir:Object.freeze([-5.5,16.0,-6.0]),
  sunColor:0xedf2f8,
  sunIntensity:1.35,
  hemiSky:0xcfd9e3,
  hemiGround:0x7c7f7c,
  hemiIntensity:1.22,
  fillColor:0xd7e1ec,
  fillIntensity:.58,
  envIntensity:.76,
  skyTop:[.58,.64,.70],
  skyHorizon:[.78,.81,.84],
  groundLow:[.20,.21,.20],
  groundHorizon:[.46,.47,.46],
  sunGlow:[1.45,1.48,1.52],
  backdropSkyTop:'#8fa0b0',
  backdropSkyBottom:'#d5dce2',
  backdropLandTop:'#a5aa98',
  backdropLandBottom:'#6e7b59',
  fogColor:0xc2cad0
 }),
 dusk:Object.freeze({
  name:'dusk',
  exposure:.96,
  sunDir:Object.freeze([-14.0,3.2,-9.5]),
  sunColor:0xff965c,
  sunIntensity:1.05,
  hemiSky:0x6a7ea8,
  hemiGround:0x363238,
  hemiIntensity:.58,
  fillColor:0x5b73a4,
  fillIntensity:.28,
  envIntensity:.44,
  skyTop:[.10,.15,.30],
  skyHorizon:[.64,.42,.36],
  groundLow:[.07,.07,.08],
  groundHorizon:[.18,.16,.16],
  sunGlow:[2.6,1.25,.65],
  backdropSkyTop:'#223154',
  backdropSkyBottom:'#b87a68',
  backdropLandTop:'#56544c',
  backdropLandBottom:'#323b2c',
  fogColor:0x6d6870
 }),
 night:Object.freeze({
  name:'night',
  exposure:.98,
  sunDir:Object.freeze([8.0,14.0,7.0]),
  sunColor:0xaec8ff,
  sunIntensity:.52,
  hemiSky:0x45608c,
  hemiGround:0x262d3a,
  hemiIntensity:.58,
  fillColor:0x4a6692,
  fillIntensity:.30,
  envIntensity:.42,
  skyTop:[.03,.06,.13],
  skyHorizon:[.10,.14,.23],
  groundLow:[.03,.04,.05],
  groundHorizon:[.08,.09,.11],
  sunGlow:[.58,.68,.92],
  backdropSkyTop:'#0b1326',
  backdropSkyBottom:'#1f2e4a',
  backdropLandTop:'#21292c',
  backdropLandBottom:'#131919',
  fogColor:0x1c273c
 })
})

export function detectGraphicsPreset(cfg){
 if(!cfg||typeof cfg!=='object')return 'medium'
 for(const name of ['low','medium','high']){
  const p=GRAPHICS_PRESETS[name]
  if(cfg.shadows===p.shadows&&cfg.ao===p.ao&&cfg.reflections===p.reflections&&cfg.aa===p.aa)return name
 }
 return 'custom'
}

export function normalizeGraphicsSettings(raw){
 if(typeof raw==='string'&&GRAPHICS_PRESETS[raw])return {...GRAPHICS_PRESETS[raw]}
 const src=raw&&typeof raw==='object'?raw:{}
 const base=GRAPHICS_PRESETS[src.preset]||DEFAULT_GRAPHICS
 const out={
  shadows:SHADOW_TIERS.includes(src.shadows)?src.shadows:base.shadows,
  ao:AO_MODES.includes(src.ao)?src.ao:base.ao,
  reflections:REFLECTION_TIERS.includes(src.reflections)?src.reflections:base.reflections,
  aa:AA_TIERS.includes(src.aa)?src.aa:base.aa,
  preset:'medium'
 }
 out.preset=detectGraphicsPreset(out)
 return out
}

export function applyGraphicsPreset(name){
 return {...(GRAPHICS_PRESETS[name]||DEFAULT_GRAPHICS)}
}

// Hardware capability inspection & automatic quality tier selection.
// Targets smooth 60 FPS on Ryzen 5 6600H + RTX 3050 4GB + 16GB RAM (recommends Medium),
// scales up to High on >=6GB-class discrete GPUs, and falls back to Low on mobile/software/low-RAM devices.
export function detectHardwareProfile(opts={}){
 const gl=opts.gl||null
 const nav=opts.nav||(typeof navigator!=='undefined'?navigator:{})
 const win=opts.win||(typeof window!=='undefined'?window:null)
 let gpuName=typeof opts.gpuName==='string'?opts.gpuName:''
 let maxTextureSize=Number(opts.maxTextureSize)||0
 let maxSamples=Number(opts.maxSamples)||0
 if(gl&&typeof gl.getParameter==='function'){
  try{
   if(!maxTextureSize)maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE)||0
   if(!maxSamples&&gl.MAX_SAMPLES!=null)maxSamples=gl.getParameter(gl.MAX_SAMPLES)||0
   if(!gpuName){
    const dbg=gl.getExtension?.('WEBGL_debug_renderer_info')
    gpuName=String((dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))||gl.getParameter(gl.RENDERER)||'')
   }
  }catch{}
 }
 const cores=Number(opts.cores??nav.hardwareConcurrency)||4
 const memoryGb=Number(opts.memoryGb??nav.deviceMemory)||8
 const isMobile=opts.isMobile!=null?!!opts.isMobile:Boolean(win?.matchMedia?.('(pointer:coarse)')?.matches||/Android|iPhone|iPad|Mobile/i.test(nav.userAgent||''))
 const isSoftware=/swiftshader|llvmpipe|softpipe|microsoft basic render|mesa offscreen/i.test(gpuName)
 const isLowGpu=/adreno\s*[345]|mali-4|mali-t|powervr|intel.*hd\s*[2345]|uhd\s*600|uhd\s*605/i.test(gpuName)
 const isHighDiscrete=/rtx\s*(20[6-9]0|30[6-9]0|40[6-9]0|50[6-9]0|a[456]000)|rx\s*(6[789]00|7[789]00)|radeon\s*pro|apple\s*m[234]\s*(pro|max|ultra)/i.test(gpuName)
 const isMidDiscrete=/rtx\s*(2050|3050|4050)|gtx\s*(10[678]0|16[56]0)|rx\s*(5[567]00|6[56]00|7600)|arc\s*a[57]|apple\s*m[1-4]/i.test(gpuName)

 let recommendedPreset='medium'
 if(isSoftware||isMobile||isLowGpu||(maxTextureSize>0&&maxTextureSize<4096)||memoryGb<=4||cores<=2){
  recommendedPreset='low'
 }else if(isHighDiscrete&&memoryGb>=8&&cores>=6&&(maxTextureSize===0||maxTextureSize>=8192)){
  recommendedPreset='high'
 }else if(isMidDiscrete){
  recommendedPreset='medium'
 }else if(memoryGb>=8&&cores>=6&&maxSamples>=4&&maxTextureSize>=8192){
  recommendedPreset='medium'
 }
 return {gpuName:gpuName||'WebGL2 GPU',cores,memoryGb,maxTextureSize,maxSamples,isMobile,isSoftware,recommendedPreset}
}

export function selectAutoGraphicsPreset(hwProfileOrOpts){
 const hw=hwProfileOrOpts&&hwProfileOrOpts.recommendedPreset?hwProfileOrOpts:detectHardwareProfile(hwProfileOrOpts)
 return applyGraphicsPreset(hw.recommendedPreset)
}

// Hero automotive PBR paint material (MeshPhysicalMaterial with clearcoat).
// Used only on truck painted body shells so environment geometry remains lightweight.
export function createTruckPaintMaterial(colorHex){
 return new T.MeshPhysicalMaterial({
  color:colorHex,
  roughness:.28,
  metalness:.22,
  ior:1.52,
  clearcoat:.92,
  clearcoatRoughness:.08,
  envMapIntensity:1.15
 })
}

// Hero automotive laminated glass material (clearcoat + physical IOR 1.5 Fresnel reflection).
// Note: in Three.js MeshPhysicalMaterial, reflectivity is a setter alias that overwrites ior,
// so keep ior:1.5 directly without passing a conflicting reflectivity value.
export function createTruckGlassMaterial(colorHex,opacity=.62,doubleSide=false){
 const m=new T.MeshPhysicalMaterial({
  color:colorHex,
  roughness:.06,
  metalness:.05,
  ior:1.5,
  clearcoat:1.0,
  clearcoatRoughness:.04,
  envMapIntensity:1.35,
  transparent:true,
  opacity,
  depthWrite:false,
  side:doubleSide?T.DoubleSide:T.FrontSide
 })
 m.userData.glass=true
 return m
}

// Build a smooth physically-inspired sky/sun/horizon/ground equirectangular environment
// and prefilter it through PMREMGenerator for accurate roughness-based PBR reflections.
export function createSkyEnvironment(renderer,profile=LIGHTING_PROFILES.day,sharedPmrem=null){
 const w=256,h=128
 const sDir=new T.Vector3(...profile.sunDir).normalize()
 const canHalf=!!(renderer?.capabilities?.isWebGL2&&renderer?.extensions?.has?.('EXT_color_buffer_half_float'))
 const useFloat=canHalf&&typeof Float32Array!=='undefined'
 const data=useFloat?new Float32Array(w*h*4):new Uint8Array(w*h*4)
 for(let j=0;j<h;j++){
  const v=(j+.5)/h
  const phi=(1-v)*pi // 0 = zenith (+Y), pi = nadir (-Y)
  const sinP=Math.sin(phi),cosP=Math.cos(phi)
  for(let i=0;i<w;i++){
   const theta=((i+.5)/w)*pi*2
   const dx=sinP*Math.cos(theta),dy=cosP,dz=sinP*Math.sin(theta)
   let r,g,b
   if(dy>=0){
    const t=Math.pow(Math.min(1,dy),.58)
    r=profile.skyHorizon[0]+(profile.skyTop[0]-profile.skyHorizon[0])*t
    g=profile.skyHorizon[1]+(profile.skyTop[1]-profile.skyHorizon[1])*t
    b=profile.skyHorizon[2]+(profile.skyTop[2]-profile.skyHorizon[2])*t
    const sunDot=Math.max(0,dx*sDir.x+dy*sDir.y+dz*sDir.z)
    const halo=Math.pow(sunDot,14)*.28+Math.pow(sunDot,160)*1.0
    r+=profile.sunGlow[0]*halo
    g+=profile.sunGlow[1]*halo
    b+=profile.sunGlow[2]*halo
   }else{
    const t=Math.pow(Math.min(1,-dy),.55)
    r=profile.groundHorizon[0]+(profile.groundLow[0]-profile.groundHorizon[0])*t
    g=profile.groundHorizon[1]+(profile.groundLow[1]-profile.groundHorizon[1])*t
    b=profile.groundHorizon[2]+(profile.groundLow[2]-profile.groundHorizon[2])*t
   }
   const k=4*(i+w*j)
   if(useFloat){
    data[k]=r;data[k+1]=g;data[k+2]=b;data[k+3]=1
   }else{
    data[k]=Math.min(255,Math.round(Math.pow(r/(1+r*.35),1/2.2)*255))
    data[k+1]=Math.min(255,Math.round(Math.pow(g/(1+g*.35),1/2.2)*255))
    data[k+2]=Math.min(255,Math.round(Math.pow(b/(1+b*.35),1/2.2)*255))
    data[k+3]=255
   }
  }
 }
 const rawTex=new T.DataTexture(data,w,h,T.RGBAFormat,useFloat?T.FloatType:T.UnsignedByteType)
 rawTex.mapping=T.EquirectangularReflectionMapping
 if(!useFloat)rawTex.colorSpace=T.SRGBColorSpace
 rawTex.magFilter=T.LinearFilter;rawTex.minFilter=T.LinearFilter
 rawTex.needsUpdate=true
 if(renderer?.isWebGLRenderer){
  const pmrem=sharedPmrem||new T.PMREMGenerator(renderer)
  if(!sharedPmrem)pmrem.compileEquirectangularShader()
  const target=pmrem.fromEquirectangular(rawTex)
  rawTex.dispose()
  if(!sharedPmrem)pmrem.dispose()
  return {texture:target.texture,dispose:()=>target.dispose()}
 }
 return {texture:rawTex,dispose:()=>rawTex.dispose()}
}

let sharedContactAOTex=null
function getContactAOTexture(){
 if(sharedContactAOTex)return sharedContactAOTex
 const c=document.createElement('canvas')
 c.width=128;c.height=256
 const ctx=c.getContext('2d')
 if(ctx){
  ctx.clearRect(0,0,128,256)
  const g=ctx.createRadialGradient(64,128,12,64,128,64)
  g.addColorStop(0,'rgba(12,15,20,0.84)')
  g.addColorStop(.52,'rgba(14,17,22,0.52)')
  g.addColorStop(.82,'rgba(16,20,26,0.16)')
  g.addColorStop(1,'rgba(16,20,26,0)')
  ctx.save();ctx.translate(64,128);ctx.scale(1,1.95);ctx.translate(-64,-128)
  ctx.fillStyle=g;ctx.fillRect(0,0,128,256)
  ctx.restore()
 }
 const map=new T.CanvasTexture(c)
 map.colorSpace=T.SRGBColorSpace
 sharedContactAOTex=map
 return map
}

// Attach a single lightweight grounded contact-AO shadow plane beneath each truck's
// chassis/wheel footprint so tires and underbody read firmly planted on asphalt.
export function attachContactAO(t,parent){
 if(!t||!parent)return null
 const mat=new T.MeshBasicMaterial({
  map:getContactAOTexture(),
  transparent:true,
  opacity:.42,
  depthWrite:false,
  polygonOffset:true,
  polygonOffsetFactor:-1,
  polygonOffsetUnits:-1
 })
 const geo=new T.PlaneGeometry(t.v?2.95:2.90,t.L+1.15)
 geo.rotateX(-pi/2)
 const m=new T.Mesh(geo,mat)
 m.position.set(0,.015,t.L*.5)
 m.renderOrder=1
 m.userData.floor=true
 m.userData.contactAO=true
 m.name='Truck contact AO'
 parent.add(m)
 t.contactAO=m
 return m
}

export function syncTruckContactAO(trucks,aoMode){
 const show=aoMode!=='off'
 const op=aoMode==='ssao'?.34:.44
 for(const t of trucks||[]){
  if(!t?.contactAO)continue
  t.contactAO.visible=show
  if(t.contactAO.material)t.contactAO.material.opacity=op
 }
}

// Update anisotropic filtering across all scene textures (road markings, decals, signage)
// so grazing-angle lines stay crisp without excessive bandwidth on Low settings.
export function applySceneAnisotropy(scene,aniso){
 if(!scene)return 0
 let count=0
 const seen=new Set()
 scene.traverse(o=>{
  const mats=Array.isArray(o.material)?o.material:o.material?[o.material]:[]
  for(const m of mats){
   for(const key of ['map','roughnessMap','metalnessMap','normalMap','emissiveMap']){
    const tex=m[key]
    if(tex&&!seen.has(tex)){
     seen.add(tex)
     if(tex.anisotropy!==aniso){tex.anisotropy=aniso;tex.needsUpdate=true}
     count++
    }
   }
  }
 })
 return count
}

export const TIME_SCALES=Object.freeze([1,12,60,240,0])

function lerpNum(a,b,t){return a+(b-a)*t}
function lerpArr3(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]}
function lerpHex(a,b,t){
 const ar=(a>>16)&255,ag=(a>>8)&255,ab=a&255
 const br=(b>>16)&255,bg=(b>>8)&255,bb=b&255
 const r=Math.round(ar+(br-ar)*t),g=Math.round(ag+(bg-ag)*t),bl=Math.round(ab+(bb-ab)*t)
 return (r<<16)|(g<<8)|bl
}
function hexToCss(hex){return '#'+hex.toString(16).padStart(6,'0')}
function cssToHex(s){return parseInt(String(s||'#000000').replace('#',''),16)||0}
function lerpCss(a,b,t){return hexToCss(lerpHex(cssToHex(a),cssToHex(b),t))}
function smoothstep(e0,e1,x){
 const span=e1-e0
 if(Math.abs(span)<1e-5)return x>=e1?1:0
 const u=Math.max(0,Math.min(1,(x-e0)/span))
 return u*u*(3-2*u)
}

// Smooth 24-hour keyframe palette table (minutes 0..1440) for continuous Day -> Evening -> Night -> Dawn -> Day.
const SKY_KEYS=[
 [0,     LIGHTING_PROFILES.night],
 [305,   LIGHTING_PROFILES.night],   // 05:05 deep night before pre-dawn
 [345,   LIGHTING_PROFILES.dusk],    // 05:45 pre-dawn twilight
 [390,   LIGHTING_PROFILES.golden],  // 06:30 warm sunrise / dawn
 [465,   LIGHTING_PROFILES.day],     // 07:45 crisp morning day
 [950,   LIGHTING_PROFILES.day],     // 15:50 afternoon daylight
 [1035,  LIGHTING_PROFILES.golden],  // 17:15 warm golden-hour evening (visor test window 16:45-17:15)
 [1110,  LIGHTING_PROFILES.dusk],    // 18:30 sunset & twilight dusk
 [1175,  LIGHTING_PROFILES.night],   // 19:35 full night
 [1440,  LIGHTING_PROFILES.night]
]

// Compute continuous Sun & Moon directions, sky/lighting colors, and phase name from worldTimeMin (0..1440).
// Road orientation: Burdwan GT Road runs toward -Z (West), so the sun rises in the East (+Z) at ~06:00,
// arcs high overhead around 12:15, descends directly into the driver's windshield/visor zone (16°-23° elev)
// during 16:45-17:15 Evening, sets straight ahead at ~18:20, and hands off to the Moon + stars overnight.
export function evaluateDayNightCycle(worldTimeMin=14*60+35){
 const m=((Number.isFinite(worldTimeMin)?worldTimeMin:14*60+35)%1440+1440)%1440
 const h=m/60
 const a24=(h-6.25)*(pi/12)
 const incl=24*pi/180
 let sx=-Math.sin(a24)*Math.sin(incl)
 let sy=Math.sin(a24)*Math.cos(incl)+.04
 let sz=Math.cos(a24)
 const sn=Math.hypot(sx,sy,sz)||1
 sx/=sn;sy/=sn;sz/=sn

 // Full/gibbous Moon rises in East near sunset (~16:30-18:00), peaks high at night, and descends ahead (-Z) ~02:30-04:00
 const m24=a24-pi+.42
 const mincl=16*pi/180
 let mx=Math.sin(m24)*Math.sin(mincl)
 let my=Math.sin(m24)*Math.cos(mincl)+.04
 let mz=Math.cos(m24)
 const mn=Math.hypot(mx,my,mz)||1
 mx/=mn;my/=mn;mz/=mn

 const sunElevationDeg=Math.asin(Math.max(-1,Math.min(1,sy)))*180/pi
 const moonElevationDeg=Math.asin(Math.max(-1,Math.min(1,my)))*180/pi

 // Locate bracketing keyframes & smoothstep-interpolate all lighting/sky properties
 let k0=SKY_KEYS[0],k1=SKY_KEYS[SKY_KEYS.length-1]
 for(let i=1;i<SKY_KEYS.length;i++){
  if(m<=SKY_KEYS[i][0]){k0=SKY_KEYS[i-1];k1=SKY_KEYS[i];break}
 }
 const rawT=k1[0]>k0[0]?(m-k0[0])/(k1[0]-k0[0]):0
 const t=rawT*rawT*(3-2*rawT)
 const a=k0[1],b=k1[1]

 // Active directional shadow/light vector: follows Sun while above horizon, hands off smoothly to Moon at night
 const useMoon=sy<.03&&my>.03
 const lx=useMoon?mx:sx,ly=Math.max(.18,useMoon?my:sy),lz=useMoon?mz:sz
 const ln=Math.hypot(lx,ly,lz)||1
 const lightDir=[(lx/ln)*18,(ly/ln)*18,(lz/ln)*18]

 const sunAlpha=smoothstep(-4,2.5,sunElevationDeg)
 const moonAlpha=smoothstep(-2,5,moonElevationDeg)*(1-smoothstep(4,24,sunElevationDeg)*.72)
 const starAlpha=smoothstep(4,-8,sunElevationDeg)
 const twilightFactor=smoothstep(-10,2,sunElevationDeg)*(1-smoothstep(6,22,sunElevationDeg))
 const dayFactor=smoothstep(-2,12,sunElevationDeg)
 const nightFactor=1-dayFactor

 let phase='Day'
 if(m<320||m>=1170)phase='Night'
 else if(m<415)phase='Dawn'
 else if(m<965)phase='Day'
 else if(m<1100)phase='Evening'
 else phase='Dusk'

 return {
  name:phase.toLowerCase(),
  phase,
  worldTimeMin:m,
  sunDir:[sx,sy,sz],
  moonDir:[mx,my,mz],
  lightDir,
  sunElevationDeg,
  moonElevationDeg,
  sunAlpha,
  moonAlpha,
  starAlpha,
  twilightFactor,
  dayFactor,
  nightFactor,
  exposure:lerpNum(a.exposure,b.exposure,t),
  sunColor:lerpHex(a.sunColor,b.sunColor,t),
  sunIntensity:lerpNum(a.sunIntensity,b.sunIntensity,t),
  hemiSky:lerpHex(a.hemiSky,b.hemiSky,t),
  hemiGround:lerpHex(a.hemiGround,b.hemiGround,t),
  hemiIntensity:lerpNum(a.hemiIntensity,b.hemiIntensity,t),
  fillColor:lerpHex(a.fillColor,b.fillColor,t),
  fillIntensity:lerpNum(a.fillIntensity,b.fillIntensity,t),
  envIntensity:lerpNum(a.envIntensity,b.envIntensity,t),
  skyTop:lerpArr3(a.skyTop,b.skyTop,t),
  skyHorizon:lerpArr3(a.skyHorizon,b.skyHorizon,t),
  groundLow:lerpArr3(a.groundLow,b.groundLow,t),
  groundHorizon:lerpArr3(a.groundHorizon,b.groundHorizon,t),
  sunGlow:lerpArr3(a.sunGlow,b.sunGlow,t),
  backdropSkyTop:lerpCss(a.backdropSkyTop,b.backdropSkyTop,t),
  backdropSkyBottom:lerpCss(a.backdropSkyBottom,b.backdropSkyBottom,t),
  backdropLandTop:lerpCss(a.backdropLandTop,b.backdropLandTop,t),
  backdropLandBottom:lerpCss(a.backdropLandBottom,b.backdropLandBottom,t),
  fogColor:lerpHex(a.fogColor,b.fogColor,t)
 }
}

// Lightweight rolling frame-time / FPS monitor for live verification inside settings.
export function createPerfMonitor(windowSize=180){
 const samples=new Float32Array(windowSize)
 let count=0,cursor=0,sum=0
 return {
  sample(dtMs){
   if(!(dtMs>0)||dtMs>500)return
   if(count<windowSize){samples[cursor]=dtMs;sum+=dtMs;count++}
   else{sum-=samples[cursor];samples[cursor]=dtMs;sum+=dtMs}
   cursor=(cursor+1)%windowSize
  },
  getStats(){
   if(!count)return {fps:0,low1Fps:0,frameMs:0,low1Ms:0,samples:0}
   const avg=sum/count
   const sorted=[]
   for(let i=0;i<count;i++)sorted.push(samples[i])
   sorted.sort((a,b)=>b-a)
   const tailN=Math.max(1,Math.ceil(count*.01))
   let tailSum=0;for(let i=0;i<tailN;i++)tailSum+=sorted[i]
   const low1Ms=tailSum/tailN
   return {fps:avg>0?1000/avg:0,low1Fps:low1Ms>0?1000/low1Ms:0,frameMs:avg,low1Ms,samples:count}
  },
  reset(){count=0;cursor=0;sum=0;samples.fill(0)}
 }
}
