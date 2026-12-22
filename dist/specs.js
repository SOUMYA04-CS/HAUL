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
