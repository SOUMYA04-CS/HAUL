// Bardhaman 4-Lane Cable-Stayed ROB + Barddhaman Junction Railway Station Dispatcher
import {ROAD_BY_ID,isRoadBlocked2D,isSameLevelRoadBlocked} from './worldMap.js'
import {buildBardhamanBridgeSection,buildBardhamanStationSection} from './sections/index.js'

export function buildAllLandmarks(root,{b,tube,rod,batch,streamer,solids}){
 const bridgeCtrl=buildBardhamanBridgeSection(root,{
  roadById:ROAD_BY_ID,
  solids,
  streamer,
  b,tube,rod,batch,
  isRoadBlocked2D,
  isSameLevelRoadBlocked
 })
 const stationCtrl=buildBardhamanStationSection(root,{solids,streamer,b,tube,batch})
 return {
  setNightGlow(sunAlpha=1){
   bridgeCtrl?.setNightGlow?.(sunAlpha)
   stationCtrl?.setNightGlow?.(sunAlpha)
  },
  update(dt,t){
   bridgeCtrl?.update?.(dt,t)
   stationCtrl?.update?.(dt,t)
  }
 }
}
