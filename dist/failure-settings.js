// Individual Mechanical Failure Configuration UI & helpers (Phase 4, Checkpoint C).
// Reuses dist/failures.js directly without duplicating the failure registry or triggering faults.
import {
 FAILURE_DEFS,getSupportedFailureIds,getFailure,
 setFailureEnabled,setFailureProbability,configureFailure,isDiagnosticActive
} from './failures.js'

const clamp=(x,lo,hi)=>Math.min(hi,max(lo,x))
const {max,min,round}=Math

export const FAILURE_CATEGORIES=[
 {id:'electrical',title:'Electrical',systems:['electrical']},
 {id:'coolingLube',title:'Cooling and lubrication',systems:['cooling','lubrication']},
 {id:'engineTrans',title:'Engine and transmission',systems:['engine','drivetrain']},
 {id:'brakes',title:'Brakes',systems:['brakes']},
 {id:'tyresSusp',title:'Tyres and suspension',systems:['tyres','suspension']}
]

export function getFailureCategoriesForTruck(v=false){
 const ids=getSupportedFailureIds(!!v)
 const groups=[]
 for(const cat of FAILURE_CATEGORIES){
  const items=[]
  for(const id of ids){
   const def=FAILURE_DEFS[id]
   if(def&&cat.systems.includes(def.system))items.push(def)
  }
  if(items.length)groups.push({id:cat.id,title:cat.title,items})
 }
 return groups
}

export function canEditFailureSettings(t){
 return !!(t&&!isDiagnosticActive(t))
}

function parseProbabilityInput(raw){
 if(typeof raw==='number'){
  if(!Number.isFinite(raw))return null
  return clamp(round(raw),0,100)
 }
 if(typeof raw==='string'){
  const trimmed=raw.trim()
  if(!trimmed)return null
  const num=Number(trimmed)
  if(!Number.isFinite(num))return null
  return clamp(round(num),0,100)
 }
 return null
}

export function setTruckFailureEnabled(t,id,enabled){
 if(!canEditFailureSettings(t))return false
 return setFailureEnabled(t,id,!!enabled)
}

export function setTruckFailureProbability(t,id,rawProb){
 if(!canEditFailureSettings(t))return false
 const pct=parseProbabilityInput(rawProb)
 if(pct===null)return false
 return setFailureProbability(t,id,pct)
}

export function updateTruckFailureConfig(t,id,cfg={}){
 if(!canEditFailureSettings(t)||!cfg||typeof cfg!=='object')return false
 const clean={}
 if('enabled' in cfg)clean.enabled=!!cfg.enabled
 if('probability' in cfg){
  const pct=parseProbabilityInput(cfg.probability)
  if(pct===null)return false
  clean.probability=pct
 }
 return configureFailure(t,id,clean)
}

export function enableAllFailures(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v))setFailureEnabled(t,id,true)
 return true
}

export function disableAllFailures(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v))setFailureEnabled(t,id,false)
 return true
}

export function zeroAllFailureProbabilities(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v))setFailureProbability(t,id,0)
 return true
}

// Resets only configuration (enabled=true, probability=0%); never clears active faults or vehicle damage.
export function resetFailureConfigDefaults(t){
 if(!canEditFailureSettings(t))return false
 for(const id of getSupportedFailureIds(!!t.v)){
  configureFailure(t,id,{enabled:true,probability:0})
 }
 return true
}

export function formatFaultStatus(def,entry){
 if(!entry||!entry.active)return {active:false,diagnostic:false,text:'OK'}
 if(entry.diagnostic)return {active:true,diagnostic:true,text:'Diagnostic'}
 if(Array.isArray(entry.targets)&&entry.targets.length){
  const n=entry.targets.length
  return {active:true,diagnostic:false,text:`Active (${n})`}
 }
 if(def?.supportsSeverity){
  return {active:true,diagnostic:false,text:`Active (${round((entry.severity||0)*100)}%)`}
 }
 return {active:true,diagnostic:false,text:'Active'}
}

function el(doc,tag,cls,text){
 const node=doc.createElement(tag)
 if(cls)node.className=cls
 if(text!=null)node.textContent=text
 return node
}

export function mountFailureSettings({root,trucks,getActiveIndex=()=>0,onSave=()=>{},onNotice=()=>{}}={}){
 if(!root||!Array.isArray(trucks)||!trucks.length){
  return {open(){},sync(){},selectTruck(){},flushPending(){},getSelectedIndex:()=>0,getBuildCount:()=>0}
 }
 const doc=root.ownerDocument||document
 let selectedIdx=clamp(getActiveIndex()||0,0,trucks.length-1)
 let builtForTruck=null
 let buildCount=0
 const pendingSave=new Set()
 const rowRefs=new Map()

 // Prevent keyboard/touch/wheel interactions inside settings from leaking to driving controls or 3D canvas
 for(const ev of ['pointerdown','touchstart','wheel']){
  root.addEventListener(ev,e=>e.stopPropagation())
 }
 root.addEventListener('keydown',e=>{
  if(e.code!=='Escape'&&e.key!=='Escape')e.stopPropagation()
 })
 root.addEventListener('keyup',e=>{
  if(e.code!=='Escape'&&e.key!=='Escape')e.stopPropagation()
 })

 const headerBar=el(doc,'div','failTop')
 const truckTabs=el(doc,'div','modes failTruckTabs')
 truckTabs.setAttribute('role','tablist')
 truckTabs.setAttribute('aria-label','Select truck failure settings')
 const truckBtns=trucks.map((t,i)=>{
  const b=el(doc,'button','',t.v?'Volvo FMX D11':'Eicher Pro 6048 XP')
  b.type='button'
  b.dataset.truckIndex=String(i)
  b.setAttribute('role','tab')
  b.onclick=()=>{selectTruck(i);b.blur()}
  truckTabs.appendChild(b)
  return b
 })
 headerBar.appendChild(truckTabs)

 const note=el(doc,'p','failNote','Configure individual mechanical failures per truck (0–100%). Probabilities are saved for Phase 5 scheduling and do not trigger faults automatically.')
 headerBar.appendChild(note)

 const lockBanner=el(doc,'div','failLock','Failure settings are locked during diagnostic testing to protect your saved vehicle condition. Exit diagnostic mode to edit.')
 lockBanner.hidden=true
 headerBar.appendChild(lockBanner)

 const bulkBar=el(doc,'div','failBulk')
 const bulkDefs=[
  {id:'enableAll',label:'Enable all',title:'Enable all supported failures for this truck',fn:enableAllFailures,msg:'Enabled all failures'},
  {id:'disableAll',label:'Disable all',title:'Disable all supported failures for this truck',fn:disableAllFailures,msg:'Disabled all failures'},
  {id:'zeroAll',label:'All 0%',title:'Set all failure probabilities to 0% for this truck',fn:zeroAllFailureProbabilities,msg:'Set all failure probabilities to 0%'},
  {id:'resetCfg',label:'Reset defaults',title:'Reset failure configuration to defaults without repairing active faults',fn:resetFailureConfigDefaults,msg:'Reset failure configuration to defaults'}
 ]
 const bulkBtns=bulkDefs.map(bd=>{
  const b=el(doc,'button','failBulkBtn',bd.label)
  b.type='button'
  b.dataset.bulk=bd.id
  b.title=bd.title
  b.onclick=()=>{
   const t=trucks[selectedIdx]
   if(!bd.fn(t)){
    onNotice('Exit diagnostic mode before editing failure settings')
    sync()
    return
   }
   pendingSave.delete(t)
   onSave(t)
   sync()
   onNotice((t.v?'Volvo: ':'Eicher: ')+bd.msg)
   b.blur()
  }
  bulkBar.appendChild(b)
  return b
 })
 headerBar.appendChild(bulkBar)

 const listEl=el(doc,'div','failList')
 root.textContent=''
 root.appendChild(headerBar)
 root.appendChild(listEl)

 function flushPending(){
  if(!pendingSave.size)return 0
  let count=0
  for(const t of [...pendingSave]){
   pendingSave.delete(t)
   if(canEditFailureSettings(t)&&onSave(t))count++
  }
  return count
 }

 function buildList(t){
  rowRefs.clear()
  listEl.textContent=''
  const groups=getFailureCategoriesForTruck(!!t.v)
  const truckKey=t.v?'volvo':'eicher'
  for(const grp of groups){
   const sec=el(doc,'section','failCat')
   sec.dataset.category=grp.id
   const head=el(doc,'div','failCatHead')
   head.appendChild(el(doc,'h3','failCatTitle',grp.title))
   head.appendChild(el(doc,'span','failCatCount',String(grp.items.length)))
   sec.appendChild(head)

   for(const def of grp.items){
    const row=el(doc,'div','failRow')
    row.dataset.failure=def.id

    const top=el(doc,'div','failRowHead')
    const toggleWrap=el(doc,'label','failToggle')
    const chk=doc.createElement('input')
    chk.type='checkbox'
    chk.dataset.role='enabled'
    chk.setAttribute('aria-label',`Enable ${def.label}`)
    const nameSpan=el(doc,'span','failName',def.label)
    toggleWrap.appendChild(chk)
    toggleWrap.appendChild(nameSpan)

    const statusBadge=el(doc,'span','failStatus','OK')
    statusBadge.setAttribute('aria-label',`${def.label} fault status`)
    top.appendChild(toggleWrap)
    top.appendChild(statusBadge)

    const desc=el(doc,'div','failDesc',def.description||'')

    const ctrl=el(doc,'div','failCtrl')
    const slider=doc.createElement('input')
    slider.type='range'
    slider.min='0'
    slider.max='100'
    slider.step='1'
    slider.className='failSlider'
    slider.dataset.role='probability'
    slider.setAttribute('aria-label',`${def.label} probability percentage`)
    const pctVal=el(doc,'output','failPct','0%')
    ctrl.appendChild(slider)
    ctrl.appendChild(pctVal)

    chk.addEventListener('change',()=>{
     const cur=trucks[selectedIdx]
     if(!setTruckFailureEnabled(cur,def.id,chk.checked)){
      onNotice('Exit diagnostic mode before editing failure settings')
      sync()
      return
     }
     pendingSave.delete(cur)
     onSave(cur)
     syncRow(cur,def)
    })

    // Slider input updates in-memory config & numeric display smoothly without localStorage writes
    slider.addEventListener('input',()=>{
     const cur=trucks[selectedIdx]
     if(!setTruckFailureProbability(cur,def.id,slider.value)){
      syncRow(cur,def)
      return
     }
     pendingSave.add(cur)
     const entry=getFailure(cur,def.id)
     pctVal.textContent=`${entry.probability}%`
    })

    // Persist once when slider interaction commits
    slider.addEventListener('change',()=>{
     const cur=trucks[selectedIdx]
     if(!setTruckFailureProbability(cur,def.id,slider.value)){
      syncRow(cur,def)
      return
     }
     pendingSave.delete(cur)
     onSave(cur)
     syncRow(cur,def)
    })

    row.appendChild(top)
    row.appendChild(desc)
    row.appendChild(ctrl)
    sec.appendChild(row)
    rowRefs.set(def.id,{row,chk,slider,pctVal,statusBadge,def})
   }
   listEl.appendChild(sec)
  }
  builtForTruck=truckKey
  buildCount++
 }

 function syncRow(t,def){
  const ref=rowRefs.get(def.id)
  if(!ref)return
  const entry=getFailure(t,def.id)
  if(!entry)return
  const editable=canEditFailureSettings(t)
  ref.chk.checked=!!entry.enabled
  ref.chk.disabled=!editable
  ref.slider.value=String(round(entry.probability||0))
  ref.slider.disabled=!editable
  ref.pctVal.textContent=`${round(entry.probability||0)}%`
  ref.row.classList.toggle('is-disabled',!entry.enabled)

  const st=formatFaultStatus(def,entry)
  ref.statusBadge.textContent=st.text
  ref.statusBadge.classList.toggle('is-active',st.active&&!st.diagnostic)
  ref.statusBadge.classList.toggle('is-diag',st.diagnostic)
 }

 function sync(){
  const t=trucks[selectedIdx]
  if(!t)return
  const truckKey=t.v?'volvo':'eicher'
  if(builtForTruck!==truckKey)buildList(t)
  for(let i=0;i<truckBtns.length;i++){
   const active=i===selectedIdx
   truckBtns[i].classList.toggle('active',active)
   truckBtns[i].setAttribute('aria-selected',String(active))
  }
  const editable=canEditFailureSettings(t)
  lockBanner.hidden=editable
  for(const b of bulkBtns)b.disabled=!editable
  for(const ref of rowRefs.values())syncRow(t,ref.def)
 }

 function selectTruck(i){
  const next=clamp(i,0,trucks.length-1)
  if(next!==selectedIdx)flushPending()
  selectedIdx=next
  sync()
 }

 function open(activeIdx){
  if(typeof activeIdx==='number'&&Number.isFinite(activeIdx)){
   const next=clamp(activeIdx,0,trucks.length-1)
   if(next!==selectedIdx)flushPending()
   selectedIdx=next
  }
  sync()
 }

 return {
  open,
  sync,
  selectTruck,
  flushPending,
  getSelectedIndex:()=>selectedIdx,
  getBuildCount:()=>buildCount
 }
}
