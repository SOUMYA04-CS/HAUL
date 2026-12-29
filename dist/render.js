import {beams} from './lights.js'
import {T,V,pi,tau} from './parts.js'
import {
 DEFAULT_GRAPHICS,SHADOW_CONFIG,REFLECTION_CONFIG,AA_CONFIG,LIGHTING_PROFILES,
 normalizeGraphicsSettings,createSkyEnvironment,applySceneAnisotropy,evaluateDayNightCycle,
 detectHardwareProfile,selectAutoGraphicsPreset
} from './graphics.js'

// Deterministic sky starfield unit directions (upper hemisphere) for dusk & night skies
const SKY_STARS=(()=>{
 const list=[]
 let s=133791
 const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
 for(let i=0;i<110;i++){
  const az=rnd()*tau
  const el=.07+Math.pow(rnd(),.75)*(pi*.46)
  const ce=Math.cos(el)
  list.push([ce*Math.sin(az),Math.sin(el),ce*Math.cos(az),.6+rnd()*1.1,.45+rnd()*.55,rnd()*tau])
 }
 return list
})()

// The white pad uses only projected witness marks and contact shadows.
// Keep the marks fixed in world space regardless of camera.
export function ground(canvas,cam,trucks,profile=LIGHTING_PROFILES.day){
const c=canvas.getContext('2d'), w=canvas.width,h=canvas.height
let f=h*.5*cam.projectionMatrix.elements[5],e=cam.matrixWorldInverse.elements
let at=(x,y,z)=>{
let d=-(x*e[2]+y*e[6]+z*e[10]+e[14])
if(d<.25)return null
return [w*.5+f*(e[0]*x+e[4]*y+e[8]*z+e[12])/d,h*.5-f*(e[1]*x+e[5]*y+e[9]*z+e[13])/d,d]}
let horizon=at(cam.position.x-e[2]*30000,0,cam.position.z-e[10]*30000)
let y=Math.max(0,Math.min(h,horizon?horizon[1]:0))
if(canvas.dataset.city){
 const p=profile||LIGHTING_PROFILES.day
 let sky=c.createLinearGradient(0,0,0,Math.max(y,1))
 sky.addColorStop(0,p.backdropSkyTop||'#6eb3e3');sky.addColorStop(1,p.backdropSkyBottom||'#f2ede0')
 c.fillStyle=sky;c.fillRect(0,0,w,y+.5)

 // Celestial sky pass (clipped strictly above the horizon): stars, Moon & Sun
 // Guard optional 2D path/clip methods so minimal headless test canvas mocks (e.g. test-city.js) remain safe.
 if(c.save&&c.rect&&c.clip&&c.arc&&c.createRadialGradient){
 c.save()
 c.beginPath();c.rect(0,0,w,Math.max(1,y+1));c.clip()
 const starA=p.starAlpha||0
 if(starA>.02){
  const twT=(p.worldTimeMin||0)*1.7
  for(const [sx,sy,sz,szPx,br,ph] of SKY_STARS){
   const pt=at(cam.position.x+sx*24000,cam.position.y+sy*24000,cam.position.z+sz*24000)
   if(!pt||pt[0]<-4||pt[0]>w+4||pt[1]<-4||pt[1]>y+2)continue
   const tw=.72+.28*Math.sin(twT+ph)
   c.fillStyle=`rgba(235,244,255,${(starA*br*tw).toFixed(3)})`
   c.beginPath();c.arc(pt[0],pt[1],Math.max(.7,szPx*(h/820)),0,tau);c.fill()
  }
 }
 // Moon disc with subtle craters & soft silver-blue lunar halo
 const moonA=p.moonAlpha||0
 if(moonA>.02&&p.moonDir&&p.moonDir[1]>-.05){
  const [mx,my,mz]=p.moonDir
  const mpt=at(cam.position.x+mx*24000,cam.position.y+my*24000,cam.position.z+mz*24000)
  if(mpt&&mpt[0]>-w*.4&&mpt[0]<w*1.4&&mpt[1]>-h*.4&&mpt[1]<y+h*.25){
   const mr=Math.max(7,f*.022)
   const halo=c.createRadialGradient(mpt[0],mpt[1],mr*.6,mpt[0],mpt[1],mr*4.8)
   halo.addColorStop(0,`rgba(220,234,255,${(.44*moonA).toFixed(3)})`)
   halo.addColorStop(.38,`rgba(166,196,240,${(.18*moonA).toFixed(3)})`)
   halo.addColorStop(1,'rgba(120,160,220,0)')
   c.fillStyle=halo;c.beginPath();c.arc(mpt[0],mpt[1],mr*4.8,0,tau);c.fill()
   c.save()
   c.globalAlpha=Math.min(1,moonA)
   const mg=c.createRadialGradient(mpt[0]-mr*.22,mpt[1]-mr*.22,mr*.1,mpt[0],mpt[1],mr)
   mg.addColorStop(0,'#fdfeff');mg.addColorStop(.72,'#dfe8f6');mg.addColorStop(1,'#b8c7dc')
   c.fillStyle=mg;c.beginPath();c.arc(mpt[0],mpt[1],mr,0,tau);c.fill()
   // Subtle lunar maria patches
   c.fillStyle='rgba(128,144,168,0.24)'
   for(const [cx,cy,cr] of [[-.26,-.16,.28],[.22,.18,.24],[.08,-.30,.18],[-.12,.30,.20]]){
    c.beginPath();c.arc(mpt[0]+cx*mr,mpt[1]+cy*mr,cr*mr,0,tau);c.fill()
   }
   c.restore()
  }
 }
 // Sun disc + warm atmospheric solar corona (occluded automatically by 3D cab/visor/buildings in #road!)
 const sunA=p.sunAlpha??1
 const sDir=p.sunDir||[-.41,.79,-.44]
 if(sunA>.02&&sDir[1]>-.07){
  const spt=at(cam.position.x+sDir[0]*24000,cam.position.y+sDir[1]*24000,cam.position.z+sDir[2]*24000)
  if(spt&&spt[0]>-w*.6&&spt[0]<w*1.6&&spt[1]>-h*.6&&spt[1]<y+h*.35){
   const sr=Math.max(9,f*.026)
   const low=Math.max(0,Math.min(1,1-(p.sunElevationDeg??45)/28))
   const cr=255,cg=Math.round(244-low*72),cb=Math.round(220-low*145)
   const bloom=c.createRadialGradient(spt[0],spt[1],sr*.3,spt[0],spt[1],sr*7.5)
   bloom.addColorStop(0,`rgba(255,254,244,${(.96*sunA).toFixed(3)})`)
   bloom.addColorStop(.16,`rgba(${cr},${cg},${cb},${(.68*sunA).toFixed(3)})`)
   bloom.addColorStop(.45,`rgba(${cr},${Math.max(120,cg-24)},${Math.max(40,cb-36)},${(.24*sunA).toFixed(3)})`)
   bloom.addColorStop(1,`rgba(${cr},${Math.max(100,cg-40)},${Math.max(20,cb-50)},0)`)
   c.fillStyle=bloom;c.beginPath();c.arc(spt[0],spt[1],sr*7.5,0,tau);c.fill()
   const disc=c.createRadialGradient(spt[0],spt[1],0,spt[0],spt[1],sr)
   disc.addColorStop(0,`rgba(255,255,252,${sunA.toFixed(3)})`)
   disc.addColorStop(.78,`rgba(255,${Math.min(255,cg+18)},${Math.min(255,cb+35)},${sunA.toFixed(3)})`)
   disc.addColorStop(1,`rgba(${cr},${cg},${cb},0)`)
   c.fillStyle=disc;c.beginPath();c.arc(spt[0],spt[1],sr,0,tau);c.fill()
  }
 }
 c.restore()
 }

 let land=c.createLinearGradient(0,y,0,h)
 land.addColorStop(0,p.backdropLandTop||'#c4c8a6');land.addColorStop(1,p.backdropLandBottom||'#819556')
 c.fillStyle=land;c.fillRect(0,y,w,h-y)
 return
}
let l=c.createLinearGradient(0,-.01,0,h)
l.addColorStop(0,'#c1d1de');l.addColorStop(y/h*.92,'#e5ebef');l.addColorStop(y/h,'#f1f4f6');l.addColorStop(.42+y/h*.58,'#fafbfc');l.addColorStop(1,'#f2f4f6')
c.fillStyle=l;c.fillRect(0,0,w,h)
beams(c,trucks,at)
let X=Math.round(cam.position.x/5)*5,Z=Math.round(cam.position.z/5)*5
c.strokeStyle='rgb(124,143,164)'
for(let x=X-75;x<=X+75;x+=5)for(let z=Z-75;z<=Z+75;z+=5){
let a=at(x,0,z)
if(!a||a[0]<-10||a[0]>w+10||a[1]<0||a[1]>h+10)continue
let size=Math.min(2,f/(a[2]*40))
c.globalAlpha=.64*Math.max(0,1-a[2]/72)
c.lineWidth=Math.min(2.7,.65+size*.57)
c.beginPath()
for(let [dx,dz] of [[.112,0],[0,.112]]){
let A=at(x+dx,0,z+dz),B=at(x-dx,0,z-dz)
if(A&&B){c.moveTo(A[0],A[1]);c.lineTo(B[0],B[1])}}
c.stroke()
}
c.globalAlpha=1
}

// Real 3D sun-ray occlusion check: tests whether Vajra's hinged driver sun visor,
// solid cab roof/pillars/curtains, or world buildings block direct sunlight from reaching the camera.
const _sunRay=new T.Raycaster(),_sunVec=new T.Vector3(),_camFwd=new T.Vector3(),_sunProj=new T.Vector3(),_occHits=[]
// Fast visibility-pruned raycast: skips entire hidden subtrees (like the inactive 555k-tri FMX truck!)
// before Three.js ever runs triangle intersection, and stops on the very first solid blocker hit.
function raycastFirstVisible(ray,node,skipNode,acceptMesh){
 if(!node||!node.visible||node===skipNode)return false
 if(node.isMesh){
  if(acceptMesh(node)){
   _occHits.length=0
   ray.intersectObject(node,false,_occHits)
   if(_occHits.length)return true
  }
 }
 const ch=node.children
 for(let i=0;i<ch.length;i++){
  if(raycastFirstVisible(ray,ch[i],skipNode,acceptMesh))return true
 }
 return false
}
export function evaluateSunOcclusion(cam,profile,truck,scene,inCockpit=false){
 const out={visible:false,sx:0,sy:0,forwardDot:0,visorBlocked:false,solidBlocked:false,transmittance:0}
 if(!cam||!profile?.sunDir)return out
 const sunA=profile.sunAlpha??1
 if(sunA<=.04||profile.sunDir[1]<-.01)return out
 _sunVec.set(profile.sunDir[0],profile.sunDir[1],profile.sunDir[2]).normalize()
 cam.getWorldDirection(_camFwd)
 const fdot=_camFwd.dot(_sunVec)
 out.forwardDot=fdot
 if(fdot<.28)return out
 // Project along sun direction strictly inside [cam.near, cam.far] (24000 > far=500 caused NDC z > 1!)
 const projDist=Math.min(200,Math.max(10,(cam.far||500)*.5))
 _sunProj.copy(cam.position).addScaledVector(_sunVec,projDist).project(cam)
 if(_sunProj.z<-1||_sunProj.z>1)return out
 out.sx=(_sunProj.x*.5+.5)
 out.sy=(.5-_sunProj.y*.5)
 if(out.sx<-.35||out.sx>1.35||out.sy<-.35||out.sy>1.15)return out
 out.visible=true

 _sunRay.set(cam.position,_sunVec)
 _sunRay.near=.03;_sunRay.far=140

 // 1. Check Vajra's hinged 3D driver sun visor in Cockpit view (tiny mesh, <50 tris)
 if(inCockpit&&truck&&!truck.v&&truck.driverVisorPivot){
  truck.driverVisorPivot.updateWorldMatrix(true,true)
  _occHits.length=0
  _sunRay.intersectObject(truck.driverVisorPivot,true,_occHits)
  if(_occHits.length){
   out.visorBlocked=true
  }
 }

 // 2. Check visible solid cab structure (roof header, A-pillars, closed curtains — skips hidden meshes & glass)
 if(inCockpit&&truck?.inside){
  truck.inside.updateWorldMatrix(true,true)
  const visorPivot=truck.driverVisorPivot||null
  const glassMat=truck.glass||null
  out.solidBlocked=raycastFirstVisible(_sunRay,truck.inside,visorPivot,o=>{
   const m=o.material
   if(!m||m===glassMat||m.userData?.glass)return false
   if(m.transparent&&(m.opacity??1)<.45)return false
   return true
  })
 }

 // 3. Check visible solid world geometry (garage roof, buildings, flyover — skips ALL hidden subtrees & active truck!)
 if(!out.solidBlocked&&scene){
  const truckRoot=truck?.root||null
  const ch=scene.children
  for(let i=0;i<ch.length;i++){
   if(raycastFirstVisible(_sunRay,ch[i],truckRoot,o=>{
    const m=o.material
    if(!m||o.userData?.floor||o.userData?.contactAO)return false
    if(m.transparent&&(m.opacity??1)<.65)return false
    if(m.isMeshBasicMaterial)return false
    return true
   })){out.solidBlocked=true;break}
  }
 }

 out.transmittance=out.solidBlocked?0:(out.visorBlocked?.10:1.0)
 return out
}

// Smooth screen-space blinding sunlight veiling glare + subtle lens flare rings on #sunGlare.
// Automatically dims by ~90% the moment Vajra's driver sun visor swings down across the sun!
export function createSunGlareRenderer(canvas){
 let smoothAmt=0,lastCheck=-1e9,lastVisor=-1,lastCurtain=-1,lastCab=false,wasCleared=true
 let lastFwdX=0,lastFwdY=0,lastFwdZ=0
 let cachedOcc={visible:false,sx:0,sy:0,forwardDot:0,visorBlocked:false,solidBlocked:false,transmittance:0}
 return {
  draw(cam,profile,truck,scene,inCockpit,dt=1/60){
   if(!canvas)return {visorBlocked:false,solidBlocked:false,glare:0}
   const ctx=canvas.getContext('2d')
   if(!ctx)return {visorBlocked:false,solidBlocked:false,glare:0}
   const w=canvas.width,h=canvas.height
   const now=typeof performance!=='undefined'?performance.now():0
   cam.getWorldDirection(_camFwd)
   const vAnim=truck?.sunVisorAnim??0,cAnim=truck?.curtainsAnim??0
   const movedCam=Math.abs(_camFwd.x-lastFwdX)+Math.abs(_camFwd.y-lastFwdY)+Math.abs(_camFwd.z-lastFwdZ)>.012
   const needCheck=(now-lastCheck>=95)||movedCam||vAnim!==lastVisor||cAnim!==lastCurtain||inCockpit!==lastCab
   if(needCheck){
    lastCheck=now;lastVisor=vAnim;lastCurtain=cAnim;lastCab=inCockpit
    lastFwdX=_camFwd.x;lastFwdY=_camFwd.y;lastFwdZ=_camFwd.z
    cachedOcc=evaluateSunOcclusion(cam,profile,truck,scene,inCockpit)
   }else if(cachedOcc.visible&&profile?.sunDir){
    // Keep projected sun screen coords 100% locked every frame between raycast ticks
    _sunVec.set(profile.sunDir[0],profile.sunDir[1],profile.sunDir[2]).normalize()
    const projDist=Math.min(200,Math.max(10,(cam.far||500)*.5))
    _sunProj.copy(cam.position).addScaledVector(_sunVec,projDist).project(cam)
    cachedOcc.sx=_sunProj.x*.5+.5;cachedOcc.sy=.5-_sunProj.y*.5
   }
   const occ=cachedOcc
   const lowBoost=1+.45*Math.max(0,Math.min(1,1-(profile?.sunElevationDeg??45)/30))
   const angleW=Math.pow(Math.max(0,(occ.forwardDot-.28)/.72),1.75)
   const sunA=profile?.sunAlpha??1
   const target=occ.visible?Math.min(1,angleW*lowBoost*sunA*occ.transmittance):0
   const rate=target<smoothAmt?16:9
   smoothAmt+=(target-smoothAmt)*(1-Math.exp(-Math.max(.004,dt||1/60)*rate))
   if(smoothAmt<.003)smoothAmt=0

   if(smoothAmt===0){
    if(!wasCleared){ctx.clearRect(0,0,w,h);wasCleared=true}
   }else{
    ctx.clearRect(0,0,w,h)
    wasCleared=false
   }
   if(smoothAmt>0&&occ.visible){
    const px=occ.sx*w,py=occ.sy*h
    const low=Math.max(0,Math.min(1,1-(profile?.sunElevationDeg??45)/28))
    const cr=255,cg=Math.round(238-low*62),cb=Math.round(196-low*115)
    const maxR=Math.hypot(w,h)*.52
    // Broad warm veiling glare across upper windshield / view when unshaded
    const veil=ctx.createRadialGradient(px,py,0,px,py,maxR)
    veil.addColorStop(0,`rgba(255,252,240,${(.54*smoothAmt).toFixed(3)})`)
    veil.addColorStop(.18,`rgba(${cr},${cg},${cb},${(.34*smoothAmt).toFixed(3)})`)
    veil.addColorStop(.52,`rgba(${cr},${Math.max(130,cg-20)},${Math.max(50,cb-30)},${(.12*smoothAmt).toFixed(3)})`)
    veil.addColorStop(1,`rgba(${cr},${cg},${cb},0)`)
    ctx.fillStyle=veil;ctx.fillRect(0,0,w,h)

    // Subtle optical lens-flare discs along the sun-to-center axis (only strong when visor is UP!)
    if(smoothAmt>.18){
     const cx=w*.5,cy=h*.5,dx=cx-px,dy=cy-py
     for(const [k,rad,op,tint] of [[.36,.038,.18,'255,232,188'],[.72,.058,.12,'255,210,165'],[1.18,.032,.14,'195,228,255'],[1.48,.072,.09,'255,220,175']]){
      const fx=px+dx*k,fy=py+dy*k,fr=Math.min(w,h)*rad
      const fg=ctx.createRadialGradient(fx,fy,fr*.15,fx,fy,fr)
      fg.addColorStop(0,`rgba(${tint},${(op*smoothAmt).toFixed(3)})`)
      fg.addColorStop(.72,`rgba(${tint},${(op*.45*smoothAmt).toFixed(3)})`)
      fg.addColorStop(1,`rgba(${tint},0)`)
      ctx.fillStyle=fg;ctx.beginPath();ctx.arc(fx,fy,fr,0,tau);ctx.fill()
     }
    }
   }
   if(truck){
    truck.sunVisorBlocking=occ.visible&&occ.visorBlocked&&!occ.solidBlocked
    truck.sunGlare=smoothAmt
   }
   return {visorBlocked:occ.visible&&occ.visorBlocked&&!occ.solidBlocked,solidBlocked:occ.solidBlocked,glare:smoothAmt}
  }
 }
}

// Lightweight single-pass WebGL2 Depth-Aware SSAO + FXAA composite shader.
// Runs ONLY on the main view when AO='ssao', preserves transparent alpha for the 2D sky backdrop,
// uses range-checked spiral depth taps (zero dark halos), and applies Three.js's exact
// ACESFilmic tone mapping + sRGB encoding so brightness matches direct MSAA rendering identically.
const POST_VERT=`
varying vec2 vUv;
void main(){
 vUv=uv;
 gl_Position=vec4(position.xy,0.0,1.0);
}
`
const POST_FRAG=`
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform float uAoStrength;
uniform float uFxaa;
varying vec2 vUv;

float linearDepth(float d){
 float z=d*2.0-1.0;
 return (2.0*uNear*uFar)/(uFar+uNear-z*(uFar-uNear));
}

vec3 sampleFxaa(vec2 uv,vec3 center){
 if(uFxaa<0.5)return center;
 vec3 nw=texture2D(tColor,uv+vec2(-uTexel.x,-uTexel.y)).rgb;
 vec3 ne=texture2D(tColor,uv+vec2( uTexel.x,-uTexel.y)).rgb;
 vec3 sw=texture2D(tColor,uv+vec2(-uTexel.x, uTexel.y)).rgb;
 vec3 se=texture2D(tColor,uv+vec2( uTexel.x, uTexel.y)).rgb;
 vec3 luma=vec3(0.299,0.587,0.114);
 float lM=dot(center,luma);
 float lNW=dot(nw,luma),lNE=dot(ne,luma),lSW=dot(sw,luma),lSE=dot(se,luma);
 float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE)));
 float lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
 if(lMax-lMin<max(0.035,lMax*0.09))return center;
 vec2 dir=vec2(-((lNW+lNE)-(lSW+lSE)),((lNW+lSW)-(lNE+lSE)));
 float dirReduce=max((lNW+lNE+lSW+lSE)*0.03125,0.0078125);
 float invDir=1.0/(min(abs(dir.x),abs(dir.y))+dirReduce);
 dir=clamp(dir*invDir,vec2(-4.0),vec2(4.0))*uTexel;
 vec3 a=0.5*(texture2D(tColor,uv+dir*(1.0/3.0-0.5)).rgb+texture2D(tColor,uv+dir*(2.0/3.0-0.5)).rgb);
 vec3 b=0.5*a+0.25*(texture2D(tColor,uv+dir*-0.5).rgb+texture2D(tColor,uv+dir*0.5).rgb);
 float lB=dot(b,luma);
 return (lB<lMin||lB>lMax)?a:b;
}

void main(){
 vec4 base=texture2D(tColor,vUv);
 if(base.a<0.004){gl_FragColor=vec4(0.0);return;}
 float d0=texture2D(tDepth,vUv).r;
 float z0=d0<0.99985?linearDepth(d0):uFar;
 bool inCockpit=uNear<0.05;
 // Keep cockpit gauges, LCD, FM radio & GPS razor-sharp: never smudge close interior text with FXAA
 vec3 col=(inCockpit&&z0<2.4)?base.rgb:sampleFxaa(vUv,base.rgb);
 if(uAoStrength>0.001&&d0<0.99985&&base.a>0.92){
  float nearFade=inCockpit?smoothstep(1.35,2.40,z0):smoothstep(0.22,0.55,z0);
  if(nearFade>0.005&&z0<58.0){
   float distFade=(1.0-smoothstep(28.0,58.0,z0))*nearFade;
   float radPx=clamp(14.0/max(z0,1.2),2.2,9.5);
   float radiusZ=clamp(z0*0.055,0.12,0.85);
   float bias=0.014+z0*0.0032;
   float occ=0.0;
   float ang=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453)*6.2831853;
   float ca=cos(ang),sa=sin(ang);
   mat2 rot=mat2(ca,-sa,sa,ca);
   vec2 scaleUv=uTexel*radPx;
   vec2 kOff[8];
   kOff[0]=vec2(0.4000,0.0000);kOff[1]=vec2(-0.3539,0.3242);kOff[2]=vec2(0.0490,-0.5579);kOff[3]=vec2(0.3894,0.5079);
   kOff[4]=vec2(-0.7090,-0.1254);kOff[5]=vec2(0.6750,-0.4294);kOff[6]=vec2(-0.2285,0.8498);kOff[7]=vec2(-0.4425,-0.8520);
   for(int i=0;i<8;i++){
    vec2 suv=clamp(vUv+(rot*kOff[i])*scaleUv,uTexel,1.0-uTexel);
    float sd=texture2D(tDepth,suv).r;
    if(sd<0.99985){
     float zs=linearDepth(sd);
     float diff=z0-zs;
     if(diff>bias&&diff<radiusZ){
      float rangeW=1.0-smoothstep(radiusZ*0.35,radiusZ,diff);
      occ+=rangeW*smoothstep(bias,bias+radiusZ*0.25,diff);
     }
    }
   }
   float ao=1.0-clamp((occ/8.0)*uAoStrength*distFade,0.0,0.42);
   col*=ao;
  }
 }
 gl_FragColor=vec4(col,base.a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`

export function stage(output,scene,initialGraphics=null){
const gl=output.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'})
if(!gl)return software(output)
const r=new T.WebGLRenderer({canvas:output,context:gl,antialias:true,alpha:true,powerPreference:'high-performance'})
r.setClearColor(0x000000,0)
r.outputColorSpace=T.SRGBColorSpace
r.toneMapping=T.ACESFilmicToneMapping
r.toneMappingExposure=LIGHTING_PROFILES.day.exposure
r.shadowMap.enabled=true
r.shadowMap.type=T.PCFSoftShadowMap

const hwProfile=detectHardwareProfile({gl})
let graphics=normalizeGraphicsSettings(initialGraphics||selectAutoGraphicsPreset(hwProfile))
let profile=LIGHTING_PROFILES.day
// Reuse a single persistent PMREMGenerator across 24h sky rebuilds so zero GPU shaders/memory leak
const skyPmrem=new T.PMREMGenerator(r)
skyPmrem.compileEquirectangularShader()
let envHandle=createSkyEnvironment(r,profile,skyPmrem)
scene.environment=envHandle.texture
scene.environmentIntensity=profile.envIntensity

const sky=new T.HemisphereLight(profile.hemiSky,profile.hemiGround,profile.hemiIntensity)
scene.add(sky)
const key=new T.DirectionalLight(profile.sunColor,profile.sunIntensity)
key.castShadow=true
scene.add(key,key.target)
const fill=new T.DirectionalLight(profile.fillColor,profile.fillIntensity)
fill.position.set(4,6,5)
scene.add(fill)

const floorMat=new T.ShadowMaterial({color:0x2b303c,opacity:.24})
const floor=new T.Mesh(new T.PlaneGeometry(80,80),floorMat)
floor.rotation.x=-pi/2;floor.receiveShadow=true;scene.add(floor)

// Sun orthonormal basis for shadow-map texel-grid snapping (eliminates edge crawling/flickering)
const sunOffset=new T.Vector3(...profile.sunDir)
const sunDir=new T.Vector3(),sunRight=new T.Vector3(),sunUp=new T.Vector3(),snappedTarget=new T.Vector3()
function updateSunBasis(){
 sunDir.copy(sunOffset).normalize()
 sunRight.crossVectors(V(0,1,0),sunDir)
 if(sunRight.lengthSq()<1e-4)sunRight.set(1,0,0)
 else sunRight.normalize()
 sunUp.crossVectors(sunDir,sunRight).normalize()
}
updateSunBasis()

// Optional amortized local CubeCamera reflection probe (High reflections only)
let probeRT=null,probeCam=null,probePmrem=null,probeEnv=null
let lastProbeTime=-1e9
const lastProbePos=new T.Vector3(1e9,1e9,1e9)
function disposeProbe(){
 if(probeEnv){probeEnv.dispose();probeEnv=null}
 if(probeRT){probeRT.dispose();probeRT=null}
 if(probePmrem){probePmrem.dispose();probePmrem=null}
 probeCam=null
}
function ensureProbe(){
 if(probeRT)return
 probeRT=new T.WebGLCubeRenderTarget(64,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,type:T.UnsignedByteType})
 probeCam=new T.CubeCamera(.8,140,probeRT)
 probePmrem=new T.PMREMGenerator(r)
 probePmrem.compileCubemapShader()
}

// Optional lightweight WebGL2 Depth-Aware SSAO + FXAA post-pass (High / AO='ssao' only)
const postScene=new T.Scene(),postCam=new T.OrthographicCamera(-1,1,1,-1,0,1)
const postMat=new T.ShaderMaterial({
 vertexShader:POST_VERT,
 fragmentShader:POST_FRAG,
 transparent:true,
 depthTest:false,
 depthWrite:false,
 uniforms:{
  tColor:{value:null},
  tDepth:{value:null},
  uTexel:{value:new T.Vector2(1/1280,1/720)},
  uNear:{value:.15},
  uFar:{value:520},
  uAoStrength:{value:.52},
  uFxaa:{value:1}
 }
})
const postQuad=new T.Mesh(new T.PlaneGeometry(2,2),postMat)
postQuad.frustumCulled=false
postScene.add(postQuad)
let postRT=null,postSamples=0,curW=output.width||1,curH=output.height||1
const hasHalfFloat=!!(r.capabilities.isWebGL2&&r.extensions.has('EXT_color_buffer_half_float'))
const maxMsaaSamples=r.capabilities.isWebGL2?Math.min(4,r.capabilities.maxSamples||0):0
function desiredPostSamples(){
 const ac=AA_CONFIG[graphics.aa]||AA_CONFIG.medium
 return ac.fxaa?maxMsaaSamples:0
}
function disposePostRT(){
 if(postRT){
  postRT.depthTexture?.dispose()
  postRT.dispose()
  postRT=null
  postSamples=0
 }
}
function ensurePostRT(w,h){
 if(w<2||h<2)return null
 const wantSamples=desiredPostSamples()
 if(postRT&&postRT.width===w&&postRT.height===h&&postSamples===wantSamples)return postRT
 disposePostRT()
 const depthTex=new T.DepthTexture(w,h,T.UnsignedIntType)
 depthTex.minFilter=T.NearestFilter;depthTex.magFilter=T.NearestFilter
 // Use native WebGL2 hardware MSAA directly in the SSAO render target (samples: 4, resolveDepthBuffer: true)
 // so edges stay smooth while cockpit gauges, LCD & GPS stay 100% sharp with zero FXAA blur!
 const useNearest=wantSamples>0||!(AA_CONFIG[graphics.aa]?.fxaa)
 postRT=new T.WebGLRenderTarget(w,h,{
  type:hasHalfFloat?T.HalfFloatType:T.UnsignedByteType,
  minFilter:useNearest?T.NearestFilter:T.LinearFilter,
  magFilter:useNearest?T.NearestFilter:T.LinearFilter,
  depthBuffer:true,
  stencilBuffer:false,
  resolveDepthBuffer:true,
  samples:wantSamples,
  depthTexture:depthTex
 })
 postSamples=wantSamples
 postMat.uniforms.tColor.value=postRT.texture
 postMat.uniforms.tDepth.value=depthTex
 postMat.uniforms.uTexel.value.set(1/w,1/h)
 // Only fall back to FXAA if WebGL2 MSAA render targets are unavailable on this GPU
 postMat.uniforms.uFxaa.value=(wantSamples===0&&AA_CONFIG[graphics.aa]?.fxaa)?1:0
 return postRT
}

function applyShadowSettings(){
 const sc=SHADOW_CONFIG[graphics.shadows]||SHADOW_CONFIG.medium
 key.castShadow=sc.enabled
 r.shadowMap.enabled=sc.enabled
 const desiredType=sc.soft?T.PCFSoftShadowMap:T.PCFShadowMap
 if(r.shadowMap.type!==desiredType)r.shadowMap.type=desiredType
 const e=sc.extent
 Object.assign(key.shadow.camera,{left:-e,right:e,top:e,bottom:-e,near:.5,far:85})
 key.shadow.camera.updateProjectionMatrix()
 key.shadow.bias=sc.bias
 key.shadow.normalBias=sc.normalBias
 key.shadow.radius=sc.radius
 if(key.shadow.mapSize.x!==sc.mapSize||key.shadow.mapSize.y!==sc.mapSize){
  key.shadow.mapSize.set(sc.mapSize,sc.mapSize)
  if(key.shadow.map){key.shadow.map.dispose();key.shadow.map=null}
 }
 r.shadowMap.needsUpdate=true
}

function applyEnvironmentSettings(){
 const rc=REFLECTION_CONFIG[graphics.reflections]||REFLECTION_CONFIG.medium
 if(!rc.useProbe){
  disposeProbe()
  scene.environment=envHandle.texture
 }else{
  ensureProbe()
  scene.environment=probeEnv?probeEnv.texture:envHandle.texture
 }
 scene.environmentIntensity=profile.envIntensity*rc.envScale
}

function applyGraphics(next){
 graphics=normalizeGraphicsSettings(next)
 applyShadowSettings()
 applyEnvironmentSettings()
 const ac=AA_CONFIG[graphics.aa]||AA_CONFIG.medium
 const maxAniso=Math.min(ac.anisotropy,r.capabilities.getMaxAnisotropy?.()||4)
 applySceneAnisotropy(scene,maxAniso)
 const wantSamples=desiredPostSamples()
 postMat.uniforms.uFxaa.value=(wantSamples===0&&ac.fxaa)?1:0
 if(graphics.ao!=='ssao'||(postRT&&postSamples!==wantSamples))disposePostRT()
 return {...graphics}
}

let lastEnvMin=-1e9,sunOverride=null
function resolveSunOverride(baseProf){
 if(!sunOverride)return baseProf
 const out={...baseProf}
 if(Array.isArray(sunOverride.dir)&&sunOverride.dir.length===3){
  const [x,y,z]=sunOverride.dir,n=Math.hypot(x,y,z)||1
  out.sunDir=[x/n,y/n,z/n]
  out.lightDir=[(x/n)*18,Math.max(.18,y/n)*18,(z/n)*18]
  out.sunElevationDeg=Math.asin(Math.max(-1,Math.min(1,y/n)))*180/pi
 }else if(typeof sunOverride.elevationDeg==='number'||typeof sunOverride.azimuthDeg==='number'){
  const el=(sunOverride.elevationDeg??baseProf.sunElevationDeg??35)*pi/180
  const az=(sunOverride.azimuthDeg??-15)*pi/180
  const ce=Math.cos(el)
  const sx=ce*Math.sin(az),sy=Math.sin(el),sz=-ce*Math.cos(az)
  out.sunDir=[sx,sy,sz]
  out.lightDir=[sx*18,Math.max(.18,sy)*18,sz*18]
  out.sunElevationDeg=el*180/pi
 }
 if(typeof sunOverride.intensity==='number'&&Number.isFinite(sunOverride.intensity))out.sunIntensity=Math.max(0,sunOverride.intensity)
 if(typeof sunOverride.color==='number')out.sunColor=sunOverride.color
 return out
}
function applyLightingProfile(next,rebuildEnv=true){
 profile=resolveSunOverride(next)
 r.toneMappingExposure=profile.exposure
 sky.color.setHex(profile.hemiSky);sky.groundColor.setHex(profile.hemiGround);sky.intensity=profile.hemiIntensity
 key.color.setHex(profile.sunColor);key.intensity=profile.sunIntensity
 fill.color.setHex(profile.fillColor);fill.intensity=profile.fillIntensity
 const lDir=profile.lightDir||profile.sunDir
 sunOffset.set(lDir[0],lDir[1],lDir[2]);updateSunBasis()
 if(scene.fog&&profile.fogColor!=null)scene.fog.color.setHex(profile.fogColor)
 if(rebuildEnv){
  const prevEnv=envHandle
  envHandle=createSkyEnvironment(r,profile,skyPmrem)
  if(!probeEnv)scene.environment=envHandle.texture
  prevEnv?.dispose()
 }
 const rc=REFLECTION_CONFIG[graphics.reflections]||REFLECTION_CONFIG.medium
 scene.environmentIntensity=profile.envIntensity*rc.envScale
 return profile
}
function setLighting(nameOrProfile){
 const next=typeof nameOrProfile==='string'?(LIGHTING_PROFILES[nameOrProfile]||LIGHTING_PROFILES.day):(nameOrProfile||LIGHTING_PROFILES.day)
 lastEnvMin=-1e9
 applyLightingProfile(next,true)
 applyEnvironmentSettings()
 return profile
}
function setWorldTime(worldTimeMin){
 const next=evaluateDayNightCycle(worldTimeMin)
 const dm=Math.abs(next.worldTimeMin-lastEnvMin)
 const wrapDm=Math.min(dm,1440-dm)
 const needEnv=lastEnvMin<-1e8||wrapDm>=12
 if(needEnv)lastEnvMin=next.worldTimeMin
 return applyLightingProfile(next,needEnv)
}
function setSunConfig(cfg){
 sunOverride=cfg&&typeof cfg==='object'?{...(sunOverride||{}),...cfg}:null
 lastEnvMin=-1e9
 return applyLightingProfile(profile,true)
}
function clearSunConfig(){
 sunOverride=null
 lastEnvMin=-1e9
 return applyLightingProfile(profile,true)
}

function updateProbeIfDue(target,now){
 const rc=REFLECTION_CONFIG[graphics.reflections]
 if(!rc?.useProbe||!probeCam||!probePmrem)return
 const movedSq=lastProbePos.distanceToSquared(target)
 if(probeEnv&&now-lastProbeTime<rc.probeIntervalMs&&movedSq<64)return
 lastProbeTime=now
 lastProbePos.copy(target)
 const activeTruck=scene.userData.truck
 const prevVis=activeTruck?.root?activeTruck.root.visible:null
 const prevFloor=floor.visible
 const prevShadow=r.shadowMap.autoUpdate
 try{
  if(activeTruck?.root)activeTruck.root.visible=false
  floor.visible=false
  r.shadowMap.autoUpdate=false
  probeCam.position.set(target.x,target.y+1.8,target.z)
  probeCam.update(r,scene)
  const nextEnv=probePmrem.fromCubemap(probeRT.texture)
  if(probeEnv)probeEnv.dispose()
  probeEnv=nextEnv
  scene.environment=probeEnv.texture
 }finally{
  if(activeTruck?.root&&prevVis!==null)activeTruck.root.visible=prevVis
  floor.visible=prevFloor
  r.shadowMap.autoUpdate=prevShadow
 }
}

// GPU-native mirror render targets + 2-triangle GPU horizon sky/land backdrop pass:
// eliminates synchronous 2D drawImage(webglCanvas) GPU->CPU stalls while rendering true
// Dawn/Day/Evening/Dusk/Night sky & ground gradients behind the 3D scene in every mirror!
const mirrorRTs=new Set()
const mirrorBgScene=new T.Scene(),mirrorBgCam=new T.OrthographicCamera(-1,1,1,-1,0,1)
const mirrorBgMat=new T.ShaderMaterial({
 depthTest:false,
 depthWrite:false,
 uniforms:{
  uSkyTop:{value:new T.Color('#6eb3e3')},
  uSkyBot:{value:new T.Color('#f2ede0')},
  uLandTop:{value:new T.Color('#c4c8a6')},
  uLandBot:{value:new T.Color('#819556')},
  uFwd:{value:new T.Vector3(0,0,-1)},
  uUp:{value:new T.Vector3(0,1,0)},
  uRight:{value:new T.Vector3(1,0,0)},
  uTanHalf:{value:.58},
  uAspect:{value:1}
 },
 vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
 fragmentShader:`
  uniform vec3 uSkyTop,uSkyBot,uLandTop,uLandBot,uFwd,uUp,uRight;
  uniform float uTanHalf,uAspect;
  varying vec2 vUv;
  void main(){
   vec2 ndc=vUv*2.0-1.0;
   vec3 dir=normalize(uFwd+uRight*(ndc.x*uTanHalf*uAspect)+uUp*(ndc.y*uTanHalf));
   vec3 col=dir.y>=0.0
    ?mix(uSkyBot,uSkyTop,pow(clamp(dir.y*2.4,0.0,1.0),0.65))
    :mix(uLandTop,uLandBot,pow(clamp(-dir.y*2.6,0.0,1.0),0.75));
   gl_FragColor=vec4(col,1.0);
  }`
})
const mirrorBgQuad=new T.Mesh(new T.PlaneGeometry(2,2),mirrorBgMat)
mirrorBgQuad.frustumCulled=false
mirrorBgScene.add(mirrorBgQuad)
const _mFwd=new T.Vector3(),_mUp=new T.Vector3(),_mRight=new T.Vector3()
function disposeMirrorRTs(){
 for(const rt of mirrorRTs)rt.dispose()
 mirrorRTs.clear()
}
function renderMirror(m,scn,cam,target,mode){
 const rc=REFLECTION_CONFIG[graphics.reflections]||REFLECTION_CONFIG.medium
 const scale=rc.mirrorScale??.85
 const baseImg=m._origMap?.image||m.tex.map?.image
 const baseW=baseImg?.width||192,baseH=baseImg?.height||192
 const w=Math.max(64,Math.min(256,Math.round(baseW*scale)))
 const h=Math.max(64,Math.min(256,Math.round(baseH*scale)))
 const rear=m.kind==='rear'||m.kind==='wide'||m.kind==='interior'
 if(!m._gpuRT||m._gpuRT.width!==w||m._gpuRT.height!==h){
  if(m._gpuRT){mirrorRTs.delete(m._gpuRT);m._gpuRT.dispose()}
  m._gpuRT=new T.WebGLRenderTarget(w,h,{
   type:hasHalfFloat?T.HalfFloatType:T.UnsignedByteType,
   minFilter:T.LinearFilter,
   magFilter:T.LinearFilter,
   depthBuffer:true,
   stencilBuffer:false,
   samples:0
  })
  const tex=m._gpuRT.texture
  tex.wrapS=T.ClampToEdgeWrapping;tex.wrapT=T.ClampToEdgeWrapping
  tex.repeat.set(rear?-1:1,1)
  tex.offset.set(rear?1:0,0)
  mirrorRTs.add(m._gpuRT)
 }
 if(!m._origMap)m._origMap=m.tex.map
 if(m.tex.map!==m._gpuRT.texture){
  m.tex.map=m._gpuRT.texture
  m.tex.color.setHex(0xeaf1f7)
  m.tex.toneMapped=true
  m.tex.needsUpdate=true
 }
 const prevShadow=r.shadowMap.autoUpdate
 const prevFloor=floor.visible
 const prevAutoClear=r.autoClear
 r.shadowMap.autoUpdate=false
 floor.visible=false
 const isTown=mode==='town'
 mirrorBgMat.uniforms.uSkyTop.value.set(isTown?(profile.backdropSkyTop||'#6eb3e3'):'#c1d1de')
 mirrorBgMat.uniforms.uSkyBot.value.set(isTown?(profile.backdropSkyBottom||'#f2ede0'):'#f1f4f6')
 mirrorBgMat.uniforms.uLandTop.value.set(isTown?(profile.backdropLandTop||'#c4c8a6'):'#fafbfc')
 mirrorBgMat.uniforms.uLandBot.value.set(isTown?(profile.backdropLandBottom||'#819556'):'#f2f4f6')
 cam.matrixWorld.extractBasis(_mRight,_mUp,_mFwd)
 _mFwd.negate()
 mirrorBgMat.uniforms.uFwd.value.copy(_mFwd)
 mirrorBgMat.uniforms.uUp.value.copy(_mUp)
 mirrorBgMat.uniforms.uRight.value.copy(_mRight)
 mirrorBgMat.uniforms.uTanHalf.value=Math.tan((cam.fov||60)*pi/360)
 mirrorBgMat.uniforms.uAspect.value=cam.aspect||1
 r.setRenderTarget(m._gpuRT)
 r.autoClear=false
 r.clear(true,true,false)
 r.render(mirrorBgScene,mirrorBgCam)
 r.render(scn,cam)
 r.setRenderTarget(null)
 r.autoClear=prevAutoClear
 r.shadowMap.autoUpdate=prevShadow
 floor.visible=prevFloor
}

applyGraphics(graphics)

return {
 resize:(w,h)=>{
  curW=Math.max(1,w|0);curH=Math.max(1,h|0)
  r.setSize(curW,curH,false)
  if(postRT&&(postRT.width!==curW||postRT.height!==curH))disposePostRT()
 },
 viewport:(w,h)=>r.setViewport(0,0,w,h),
 renderMirror,
 setGraphics:applyGraphics,
 getGraphics:()=>({...graphics}),
 setLighting,
 setWorldTime,
 setSunConfig,
 clearSunConfig,
 getLighting:()=>profile,
 getHardwareProfile:()=>({...hwProfile}),
 getAutoGraphics:()=>selectAutoGraphicsPreset(hwProfile),
 getMirrorPolicy:()=>REFLECTION_CONFIG[graphics.reflections]||REFLECTION_CONFIG.medium,
 getResolutionScale:(innerW,innerH,dpr=1)=>{
  const ac=AA_CONFIG[graphics.aa]||AA_CONFIG.medium
  return Math.min(Math.max(1,dpr),ac.maxDpr,ac.maxWidth/Math.max(1,innerW))
 },
 applyAnisotropy:()=>{
  const ac=AA_CONFIG[graphics.aa]||AA_CONFIG.medium
  applySceneAnisotropy(scene,Math.min(ac.anisotropy,r.capabilities.getMaxAnisotropy?.()||4))
 },
 draw(scene,cam,target,thumb){
  const sc=SHADOW_CONFIG[graphics.shadows]||SHADOW_CONFIG.medium
  const inCabin=cam.near<.05
  r.shadowMap.autoUpdate=sc.enabled&&(!thumb||!key.shadow.map)
  floor.visible=!thumb&&!scene.userData.extra&&sc.enabled
  floor.position.set(target.x,0,target.z)
  if(sc.enabled){
   const texel=(sc.extent*2)/sc.mapSize
   const rx=Math.round(target.dot(sunRight)/texel)*texel
   const ry=Math.round(target.dot(sunUp)/texel)*texel
   const rz=target.dot(sunDir)
   snappedTarget.copy(sunRight).multiplyScalar(rx).addScaledVector(sunUp,ry).addScaledVector(sunDir,rz)
   key.target.position.copy(snappedTarget)
   key.position.copy(snappedTarget).add(sunOffset)
  }else{
   key.target.position.copy(target)
   key.position.copy(target).add(sunOffset)
  }
  // Exterior-only 6-face reflection probe (skip inside cabin where exterior cab shell isn't visible)
  if(!thumb&&!inCabin&&graphics.reflections==='high'){
   updateProbeIfDue(target,performance.now())
  }
  // Inside cabin: render directly to native hardware-MSAA backbuffer (razor-sharp gauges + zero 4x MSAA RT overhead!)
  if(!thumb&&!inCabin&&graphics.ao==='ssao'){
   const rt=ensurePostRT(curW,curH)
   if(rt){
    r.setRenderTarget(rt)
    r.clear(true,true,false)
    r.render(scene,cam)
    r.setRenderTarget(null)
    r.clear(true,true,false)
    postMat.uniforms.uNear.value=cam.near
    postMat.uniforms.uFar.value=cam.far
    postMat.uniforms.uAoStrength.value=.52
    r.render(postScene,postCam)
    return
   }
  }
  r.render(scene,cam)
 },
 getRenderInfo:()=>({calls:r.info?.render?.calls||0,triangles:r.info?.render?.triangles||0}),
 dispose:()=>{disposePostRT();disposeMirrorRTs();disposeProbe();envHandle?.dispose();skyPmrem?.dispose();if(key.shadow.map){key.shadow.map.dispose();key.shadow.map=null};r.dispose()},
 gpu:true
}
}
// Software rasterizer for browsers without WebGL 2. Uses the same meshes,
// depth buffer, dynamic dash textures and camera transforms as the GPU path.
function software(out){
let ctx=out.getContext('2d'),buffer,depth,rgba,W,H,nd=new T.Matrix3,model=new T.Matrix4,
verts=new Float32Array(0),col=new T.Color
let texCache=new WeakMap
// Intersect edges with the near plane in camera space. Projecting a roof
// or wall vertex behind the eye as if it were in front can fill the screen.
const polygon=new Int32Array(4)
function cut(v,i,j,out){
 const t=(.025-v[i+5])/(v[j+5]-v[i+5]),u=1-t
 v[out]=W*.5+40*(u*(v[i]-W*.5)/v[i+2]+t*(v[j]-W*.5)/v[j+2])
 v[out+1]=H*.5+40*(u*(v[i+1]-H*.5)/v[i+2]+t*(v[j+1]-H*.5)/v[j+2])
 v[out+2]=40
 for(let k=3;k<8;k++)v[out+k]=v[i+k]*u+v[j+k]*t
}
function resize(w,h){
W=out.width=w;H=out.height=h;buffer=ctx.createImageData(W,H);rgba=buffer.data;depth=new Float32Array(W*H)}
function draw(scene,camera,target,thumb){
depth.fill(0);rgba.fill(0)
scene.updateMatrixWorld();camera.updateMatrixWorld()
let list=[]
scene.traverseVisible(o=>{if(o.isMesh)list.push(o)})
list.sort((a,b)=>(a.material.transparent-b.material.transparent)||(a.renderOrder-b.renderOrder))
let f=H*.5*camera.projectionMatrix.elements[5],eye=camera.position
for(let o of list){
let m=o.material,geo=o.geometry,uv=geo.attributes.uv?.array,idx=geo.index?.array,pt=geo.attributes.position.array,norm=geo.attributes.normal.array
if(!m.visible||m.opacity===0)continue
model.multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld)
if(!geo.boundingSphere)geo.computeBoundingSphere()
let s=geo.boundingSphere,e=model.elements,b=s.center,d=-(b.x*e[2]+b.y*e[6]+b.z*e[10]+e[14]),r=s.radius*model.getMaxScaleOnAxis()
if(d+r<.03||d>155&&o.frustumCulled)continue
let xf=e[0]*b.x+e[4]*b.y+e[8]*b.z+e[12],yf=e[1]*b.x+e[5]*b.y+e[9]*b.z+e[13]
if(Math.abs(xf)>(d+r)*W/(2*f)+r||Math.abs(yf)>(d+r)*H/(2*f)+r)continue
let tex=null,tw=0,th=0
if(m.map){
let i=m.map.image,entry=texCache.get(m.map)
if(!entry||entry.rev!==m.map.version){entry={rev:m.map.version,data:i.getContext('2d').getImageData(0,0,i.width,i.height).data};texCache.set(m.map,entry)}
tex=entry.data;tw=i.width;th=i.height}
let world=o.matrixWorld.elements,n=nd.getNormalMatrix(o.matrixWorld).elements
col.copy(m.color).convertLinearToSRGB()
let rr=col.r*255,gg=col.g*255,bb=col.b*255,shine=m.metalness||0,glass=m.userData.glass
let lit=!m.isMeshBasicMaterial,er=lit?m.emissive.r*m.emissiveIntensity*132:0,eg=lit?m.emissive.g*m.emissiveIntensity*132:0,eb=lit?m.emissive.b*m.emissiveIntensity*132:0
let colors=geo.attributes.color?.array,street=m.userData.street?scene.userData.truck:null
let cs=street?Math.cos(street.yaw):0,sn=street?Math.sin(street.yaw):0
let count=pt.length/3
if(verts.length<(count+2)*8)verts=new Float32Array((count+2)*8)
let v=verts
for(let i=0,j=0;i<pt.length;i+=3,j+=8){
let x=pt[i],y=pt[i+1],z=pt[i+2],D=-(e[2]*x+e[6]*y+e[10]*z+e[14])
let inv=1/Math.max(.025,D)
v[j]=W*.5+f*(e[0]*x+e[4]*y+e[8]*z+e[12])*inv
v[j+1]=H*.5-f*(e[1]*x+e[5]*y+e[9]*z+e[13])*inv
v[j+2]=inv
if(lit){
let a=norm[i],b=norm[i+1],c=norm[i+2],nx=n[0]*a+n[3]*b+n[6]*c,ny=n[1]*a+n[4]*b+n[7]*c,nz=n[2]*a+n[5]*b+n[8]*c,
k=1/Math.sqrt(nx*nx+ny*ny+nz*nz+.000001)
nx*=k;ny*=k;nz*=k
let vx=eye.x-world[0]*x-world[4]*y-world[8]*z-world[12],vy=eye.y-world[1]*x-world[5]*y-world[9]*z-world[13],vz=eye.z-world[2]*x-world[6]*y-world[10]*z-world[14],
q=1/Math.sqrt(vx*vx+vy*vy+vz*vz+.000001),N=(nx*vx+ny*vy+nz*vz)*q,ref=ny*2*N-vy*q,
sun=Math.max(0,-.438*nx+.747*ny-.49*nz)
v[j+3]=.626+.11*ny+.49*sun+.113*Math.max(0,.665*nx+.5*ny+.57*nz)+shine*(ref>.03?.11:-.21)
let fres=1-Math.min(1,Math.abs(N))
v[j+4]=(1-m.roughness)*((fres*fres*fres)*94+(ref>.18&&ref<.36?36:ref>.68?19:2))+(glass?3:0)
}
if(street){
 let dx=x-street.x,dz=z-street.z,side=Math.abs(dx*cs-dz*sn),along=dz*cs+dx*sn+street.rear
 let shadow=Math.max(0,Math.min(1,(2.19-side)*.93,(along+1)*.89,(street.L+1-along)*.9))
 v[j+3]=1-shadow*.66+(street.headlights&&along<0?Math.max(0,1+along*.048)*Math.max(0,1-side/5)*.45:0)
}
v[j+5]=D;if(tex){v[j+6]=uv[i/3*2];v[j+7]=uv[i/3*2+1]}
}
let len=Math.min(idx?idx.length:count,geo.drawRange.count),op=m.opacity
for(let i=0;i<len;i+=3){
let a=8*(idx?idx[i]:i),b=8*(idx?idx[i+1]:i+1),c=8*(idx?idx[i+2]:i+2),original=a
if(v[a+5]<.025&&v[b+5]<.025&&v[c+5]<.025)continue
let size=3
if(v[a+5]<.025||v[b+5]<.025||v[c+5]<.025){
 size=0
 let spare=count*8
 for(let q=0;q<3;q++){
  let from=q===0?a:q===1?b:c,to=q===0?b:q===1?c:a
  if(v[from+5]>=.025)polygon[size++]=from
  if((v[from+5]>=.025)!==(v[to+5]>=.025)){
   cut(v,from,to,spare);polygon[size++]=spare;spare+=8
  }
 }
 a=polygon[0];b=polygon[1];c=polygon[2]
}
for(let face=2;face<size;face++){
if(face===3){b=c;c=polygon[3]}
let ax=v[a],ay=v[a+1],bx=v[b],by=v[b+1],cx=v[c],cy=v[c+1],
ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay,area=ux*vy-uy*vx
if(area>=-.025)continue
let x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.floor(Math.max(ax,bx,cx))),
y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.floor(Math.max(ay,by,cy)))
if(x1<x0||y1<y0)continue
if(colors){
 let k=original/8*3
 rr=255*Math.sqrt(colors[k]);gg=255*Math.sqrt(colors[k+1]);bb=255*Math.sqrt(colors[k+2])
}
let iz=v[a+2],jz=v[b+2],kz=v[c+2],ub=a+6,vb=b+6,wb=c+6
let dx=vy/area,dy=-vx/area,ex=-uy/area,ey=ux/area
for(let y=y0;y<=y1;y++){
let l=(x0-ax)*dx+(y-ay)*dy,g=(x0-ax)*ex+(y-ay)*ey
for(let x=x0,k=y*W+x0;x<=x1;x++,k++,l+=dx,g+=ex){
let h=1-l-g
if(l<-.00002||g<-.00002||h<-.00002)continue
let z=h*iz+l*jz+g*kz
if(z<=depth[k])continue
let R=rr,G=gg,B=bb,alpha=op
if(tex){let p=h*iz/z,q=l*jz/z,r=g*kz/z
let u=Math.min(tw-1,Math.max(0,(tw*(p*v[ub]+q*v[vb]+r*v[wb]))|0)),w=Math.min(th-1,Math.max(0,(th*(1-p*v[ub+1]-q*v[vb+1]-r*v[wb+1]))|0)),o=(u+w*tw)*4
R=tex[o];G=tex[o+1];B=tex[o+2];alpha*=tex[o+3]/255
if(street){let light=p*v[a+3]+q*v[b+3]+r*v[c+3];R*=light;G*=light;B*=light}
if(alpha<.005)continue
}else if(lit){
let light=h*v[a+3]+l*v[b+3]+g*v[c+3],m=h*v[a+4]+l*v[b+4]+g*v[c+4]
R=R*light+m+er;G=G*light+m+eg;B=B*light+m+eb}
let p=k*4
if(alpha<.998){let q=rgba[p+3]*(1-alpha)/255,A=alpha+q
rgba[p]=(R*alpha+rgba[p]*q)/A;rgba[p+1]=(G*alpha+rgba[p+1]*q)/A;rgba[p+2]=(B*alpha+rgba[p+2]*q)/A;rgba[p+3]=A*255}
else{rgba[p]=R;rgba[p+1]=G;rgba[p+2]=B;rgba[p+3]=255;depth[k]=z}
}
}
}
}
}
ctx.putImageData(buffer,0,0)
}
const swHw=detectHardwareProfile({isSoftware:true,gpuName:'Software 2D Fallback'})
let swGfx=selectAutoGraphicsPreset(swHw),swProf=LIGHTING_PROFILES.day
return {
 resize,draw,gpu:false,
 setGraphics:next=>{swGfx=normalizeGraphicsSettings(next);return {...swGfx}},
 getGraphics:()=>({...swGfx}),
 setLighting:n=>{swProf=typeof n==='string'?(LIGHTING_PROFILES[n]||LIGHTING_PROFILES.day):(n||LIGHTING_PROFILES.day);return swProf},
 setWorldTime:m=>{swProf=evaluateDayNightCycle(m);return swProf},
 setSunConfig:()=>swProf,
 clearSunConfig:()=>swProf,
 getLighting:()=>swProf,
 getHardwareProfile:()=>({...swHw}),
 getAutoGraphics:()=>selectAutoGraphicsPreset(swHw),
 getMirrorPolicy:()=>REFLECTION_CONFIG.low,
 getResolutionScale:(iw,ih)=>Math.min(1.6,2140/Math.max(1,iw),1480/Math.max(1,ih)),
 applyAnisotropy:()=>{}
}
}
