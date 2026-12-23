// Shared mechanical specifications for Eicher Pro 6048 XP (v=false) and Volvo FMX D11 (v=true).
// Gameplay-tuned parameters preserving existing vehicle top speeds and handling baselines.

export const SPECS = {
 eicher: {
  name: 'Eicher Pro 6048 XP',
  idleRpm: 695,
  stallRpm: 420,
  luggingRpm: 980,
  redlineRpm: 2250,
  overRevRpm: 2520,
  maxTorque: 1580,
  engineInertia: 2.35,
  turboMaxBoost: 1.85,
  turboSpoolUp: 1.45,
  turboSpoolDown: 3.1,
  engineBrakeCoeff: 0.42,
  exhaustBrakeForce: 19500,
  clutchBiteStart: 0.84,
  clutchBiteEnd: 0.24,
  clutchCapacity: 2450,
  clutchThermalCap: 320,
  reverseMaxSpeed: 14,
  reverseEngageMaxMs: 0.55,
  governorCutIn: 7.4,
  governorCutOut: 9.2,
  compRate: 0.34,
  applyAirCost: 0.24,
  releaseAirCost: 0.08,
  parkReleaseCost: 0.22,
  lowAirBar: 5.5,
  springEngageBar: 4.2,
  springReleaseBar: 4.8,
  brakeFadeTemp: 255,
  brakeMaxTemp: 560,
  brakeCoolRate: 0.016,
  brakeLeakMaxBarPerSec: 0.95,
  // Gameplay-calibrated Eicher lift-axle pneumatic, passive descent, support & rolling parameters (not manufacturer figures)
  liftAirLeakMaxBarPerSec: 0.45,
  liftAirMaxBar: 8.5,
  liftAirLowBar: 2.5,
  liftAirHoldDropBar: 3.4,
  liftAirHoldRecoverBar: 4.2,
  liftAirMinRaiseBar: 4.2,
  liftAirSupportZeroBar: 1.5,
  liftAirSupportFullBar: 5.0,
  liftPassiveDescentRate: 0.49,
  liftUnsprungMassKg: 950,
  liftAxleCrr: 0.0028,
  liftAxleBearingDragN: 65,
  liftFuelLPerKwh: 0.27,
  batCapacityAh: 130,
  batInternalOhm: 0.014,
  batChargeTaperSoc: 80,
  batFloatAmps: 0.35,
  batChargeEff: 0.9,
  batTimeScale: 84,
  altCutInRpm: 520,
  altMaxAmps: 80,
  altRegVoltage: 28.2,
  starterAmps: 210,
  starterMinVolt: 17.5,
  starterClickVolt: 19.8,
  starterBaseTime: 0.82,
  starterOverheatTemp: 115,
  starterCoolRate: 0.045,
  // Gameplay-estimated cooling, lubrication & maintenance interval parameters (not manufacturer specs)
  coolantCap: 34,
  coolantReservoirCap: 5.5,
  coolantReservoirMaxFrac: 0.557,
  coolantReservoirMinFrac: 0.212,
  coolantReservoirEmptySystemFrac: 0.55,
  coolantLowFrac: 0.60,
  coolantLeakMaxLps: 0.18,
  thermostatOpenTemp: 82,
  thermostatFullTemp: 92,
  fanOnTemp: 93,
  fanFullTemp: 101,
  overheatTemp: 104,
  criticalOverheatTemp: 112,
  maxCoolantTemp: 126,
  oilCap: 24,
  oilLowFrac: 0.55,
  oilLowBar: 1.2,
  oilReliefBar: 5.8,
  oilHighTemp: 118,
  oilMaxTemp: 142,
  oilLeakMaxLps: 0.14,
  serviceIntervalKm: 20000,
  serviceIntervalHours: 500,
  oilIntervalKm: 10000,
  oilIntervalHours: 250,
  torqueCurve: [
   [350, 0.25],
   [695, 0.56],
   [1000, 0.78],
   [1250, 0.96],
   [1450, 1.00],
   [1700, 0.95],
   [1950, 0.89],
   [2250, 0.78],
   [2500, 0.28]
  ]
 },
 volvo: {
  name: 'Volvo FMX D11',
  idleRpm: 585,
  stallRpm: 380,
  luggingRpm: 880,
  redlineRpm: 2100,
  overRevRpm: 2380,
  maxTorque: 2280,
  engineInertia: 2.85,
  turboMaxBoost: 2.15,
  turboSpoolUp: 1.75,
  turboSpoolDown: 3.4,
  engineBrakeCoeff: 0.48,
  exhaustBrakeForce: 26500,
  clutchBiteStart: 0.82,
  clutchBiteEnd: 0.22,
  clutchCapacity: 3350,
  clutchThermalCap: 360,
  reverseMaxSpeed: 14,
  reverseEngageMaxMs: 0.55,
  governorCutIn: 7.6,
  governorCutOut: 9.4,
  compRate: 0.40,
  applyAirCost: 0.21,
  releaseAirCost: 0.07,
  parkReleaseCost: 0.20,
  lowAirBar: 5.5,
  springEngageBar: 4.2,
  springReleaseBar: 4.8,
  brakeFadeTemp: 300,
  brakeMaxTemp: 620,
  brakeCoolRate: 0.018,
  brakeLeakMaxBarPerSec: 1.05,
  batCapacityAh: 170,
  batInternalOhm: 0.011,
  batChargeTaperSoc: 80,
  batFloatAmps: 0.45,
  batChargeEff: 0.9,
  batTimeScale: 84,
  altCutInRpm: 460,
  altMaxAmps: 110,
  altRegVoltage: 28.4,
  starterAmps: 245,
  starterMinVolt: 17.5,
  starterClickVolt: 19.8,
  starterBaseTime: 0.82,
  starterOverheatTemp: 120,
  starterCoolRate: 0.048,
  // Gameplay-estimated cooling, lubrication & maintenance interval parameters (not manufacturer specs)
  coolantCap: 40,
  coolantReservoirCap: 6.5,
  coolantReservoirMaxFrac: 0.557,
  coolantReservoirMinFrac: 0.212,
  coolantReservoirEmptySystemFrac: 0.55,
  coolantLowFrac: 0.60,
  coolantLeakMaxLps: 0.21,
  thermostatOpenTemp: 80,
  thermostatFullTemp: 90,
  fanOnTemp: 91,
  fanFullTemp: 99,
  overheatTemp: 104,
  criticalOverheatTemp: 112,
  maxCoolantTemp: 126,
  oilCap: 32,
  oilLowFrac: 0.55,
  oilLowBar: 1.2,
  oilReliefBar: 6.0,
  oilHighTemp: 120,
  oilMaxTemp: 145,
  oilLeakMaxLps: 0.18,
  serviceIntervalKm: 25000,
  serviceIntervalHours: 600,
  oilIntervalKm: 12000,
  oilIntervalHours: 300,
  torqueCurve: [
   [320, 0.28],
   [585, 0.60],
   [950, 0.85],
   [1150, 0.99],
   [1400, 1.00],
   [1650, 0.94],
   [1900, 0.88],
   [2100, 0.78],
   [2380, 0.26]
  ]
 }
}

export const getSpec = v => v ? SPECS.volvo : SPECS.eicher

export function sampleTorqueCurve(spec, rpm) {
 const pts = spec.torqueCurve
 if (rpm <= pts[0][0]) return pts[0][1]
 for (let i = 1; i < pts.length; i++) {
  if (rpm <= pts[i][0]) {
   const [r0, t0] = pts[i - 1], [r1, t1] = pts[i]
   const u = (rpm - r0) / (r1 - r0)
   return t0 + (t1 - t0) * u
  }
 }
 return Math.max(0.1, pts[pts.length - 1][1] * 0.5)
}

// Shared pure calculation of Eicher lift-axle ground contact, payload support, mass-conserving
// per-axle loads (kg), bellows inflation and extra lift-axle rolling resistance (N).
export function computeLiftAxleState(t, outLoads = null) {
 const mass = Math.max(0, t.mass || (t.tareMass || (t.v ? 13800 : 14200)) + (t.payload || 0))
 const frontShare = t.load ?? (t.v ? 0.43 : 0.39)
 const frontEach = (frontShare * 0.5) * mass
 const rearTotal = (1 - frontShare) * mass
 if (t.v) {
  const driveEach = rearTotal * 0.5
  const axleLoads = Array.isArray(outLoads) && outLoads.length === 4 ? outLoads : [0, 0, 0, 0]
  axleLoads[0] = frontEach; axleLoads[1] = frontEach; axleLoads[2] = driveEach; axleLoads[3] = driveEach
  return {
   grounded: false, contactL: false, contactR: false,
   supportFrac: 0, supportedLoadKg: 0, contactLoadKg: 0,
   rollingForce: 0, refRollingForce: 0, bellowsInflation: 0, axleLoads
  }
 }
 const spec = SPECS.eicher
 const lift = Math.max(0, Math.min(1, t.lift || 0))
 const liftAir = Math.max(0, Math.min(spec.liftAirMaxBar, t.liftAir ?? spec.liftAirMaxBar))
 const grounded = lift <= 0.02
 const fullA2Total = rearTotal / 3
 const unsprung = Math.min(spec.liftUnsprungMassKg, fullA2Total)
 const fullA2Sprung = Math.max(0, fullA2Total - unsprung)
 const zeroBar = spec.liftAirSupportZeroBar
 const fullBar = spec.liftAirSupportFullBar
 const supportFrac = grounded ? Math.max(0, Math.min(1, (liftAir - zeroBar) / Math.max(0.1, fullBar - zeroBar))) : 0
 const supportedLoadKg = fullA2Sprung * supportFrac
 const contactLoadKg = grounded ? unsprung + supportedLoadKg : 0
 const driveEach = (rearTotal - contactLoadKg) * 0.5
 const axleLoads = Array.isArray(outLoads) && outLoads.length === 5 ? outLoads : [0, 0, 0, 0, 0]
 axleLoads[0] = frontEach; axleLoads[1] = frontEach; axleLoads[2] = contactLoadKg; axleLoads[3] = driveEach; axleLoads[4] = driveEach
 const isInnerL = !t.rolled && (t.ay || 0) < 0 && (t.innerLift || 0) > 0.01
 const isInnerR = !t.rolled && (t.ay || 0) > 0 && (t.innerLift || 0) > 0.01
 const rwL = t.ride?.w?.[4], rwR = t.ride?.w?.[5]
 const contactL = grounded && !isInnerL && (!rwL || typeof rwL.normalForce !== 'number' || rwL.normalForce > -9.6)
 const contactR = grounded && !isInnerR && (!rwR || typeof rwR.normalForce !== 'number' || rwR.normalForce > -9.6)
 const contactSideFrac = grounded ? ((contactL ? 0.5 : 0) + (contactR ? 0.5 : 0)) : 0
 const rollingForce = grounded && contactSideFrac > 0
  ? contactSideFrac * (spec.liftAxleBearingDragN + contactLoadKg * 9.81 * spec.liftAxleCrr)
  : 0
 const refRollingForce = spec.liftAxleBearingDragN + fullA2Total * 9.81 * spec.liftAxleCrr
 const pressureFrac = Math.max(0, Math.min(1, (liftAir - 0.3) / Math.max(0.5, fullBar - 0.3)))
 const bellowsInflation = pressureFrac * (1 - lift)
 return {
  grounded, contactL, contactR,
  supportFrac, supportedLoadKg, contactLoadKg,
  rollingForce, refRollingForce, bellowsInflation, axleLoads
 }
}
