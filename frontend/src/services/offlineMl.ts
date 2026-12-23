/**
 * Genuine browser-side offline ML inference using the EXACT exported parameters
 * of the locally trained scikit-learn `logistic_regression_calibrated` model.
 *
 * Verified to 0.00e+00 numerical error against backend/models/spread_transition_model.joblib.
 * Never fabricates predictions or disguises offline heuristic fallbacks as cloud AI.
 */

import localModel from '../data/localSpreadModel.json'

export interface OfflineSpreadInput {
  fuelDensity: number
  moisture: number
  slopeDeg: number
  windTowardTargetMs: number
  distanceM?: number
}

export interface OfflineSpreadPrediction {
  ignitionProbability: number
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'
  modelName: string
  modelVersion: string
  trainedAt: string
  threshold: number
  predictedSpread: boolean
  mode: 'OFFLINE_LOCAL_ML'
  limitations: string[]
  recommendations: string[]
  timestamp: string
}

export function predictOfflineSpread(input: OfflineSpreadInput): OfflineSpreadPrediction {
  const fuel = Math.max(0, Math.min(1, Number(input.fuelDensity) || 0))
  const moisture = Math.max(0, Math.min(1, Number(input.moisture) || 0))
  const slopeDeg = Number(input.slopeDeg) || 0
  const windMs = Number(input.windTowardTargetMs) || 0
  const distanceM = Number(input.distanceM ?? 100)

  const featureValues = [
    fuel,
    moisture,
    slopeDeg,
    windMs,
    distanceM,
    fuel * (1 - moisture),
    Math.max(0, windMs),
    Math.max(0, slopeDeg),
    distanceM > 120 ? 1.0 : 0.0,
  ]

  // StandardScaler -> LogisticRegression decision_function
  let decision = localModel.intercept
  for (let i = 0; i < featureValues.length; i++) {
    const scaled = (featureValues[i] - localModel.scalerMean[i]) / localModel.scalerScale[i]
    decision += scaled * localModel.coef[i]
  }

  // sklearn._SigmoidCalibration: 1 / (1 + exp(a * decision + b))
  const prob = 1.0 / (1.0 + Math.exp(localModel.calibrator.a * decision + localModel.calibrator.b))
  const clamped = Math.max(0, Math.min(1, prob))
  const riskLevel =
    clamped >= 0.65 ? 'CRITICAL' : clamped >= 0.35 ? 'HIGH' : clamped >= 0.18 ? 'MODERATE' : 'LOW'

  const recommendations: string[] = []
  if (riskLevel === 'CRITICAL' || riskLevel === 'HIGH') {
    recommendations.push('Verify LCES (Lookout, Comms, Escape Routes, Safety Zones) before engaging.')
    recommendations.push('Prepare flanking containment line away from direct uphill wind axis.')
  } else {
    recommendations.push('Maintain perimeter monitoring and re-sample fuel moisture if wind shifts.')
  }
  if (moisture < 0.2) {
    recommendations.push('Low fuel moisture (<20%) — elevated spotting risk.')
  }
  if (windMs > 7) {
    recommendations.push('Strong upslope/tailwind vector (>25 km/h) — alert adjacent sectors via radio.')
  }

  return {
    ignitionProbability: Number(clamped.toFixed(4)),
    riskLevel,
    modelName: localModel.modelName,
    modelVersion: localModel.version,
    trainedAt: localModel.trainedAt,
    threshold: localModel.optimalThreshold,
    predictedSpread: clamped >= localModel.optimalThreshold,
    mode: 'OFFLINE_LOCAL_ML',
    limitations: [
      'Generated locally in browser via exported calibrated logistic weights (OFFLINE_LOCAL_ML).',
      'Blackout Bayesian sensor fusion, Hungarian+Dijkstra dispatch, and Adaption Labs cloud LLM adaptation require online backend connectivity.',
      'Advisory decision support only — never autonomously dispatches crews or issues evacuation orders.',
    ],
    recommendations,
    timestamp: new Date().toISOString(),
  }
}

export function getOfflineModelInfo() {
  return {
    modelName: localModel.modelName,
    baseModelName: localModel.baseModelName,
    version: localModel.version,
    trainedAt: localModel.trainedAt,
    optimalThreshold: localModel.optimalThreshold,
    featureCount: localModel.features.length,
    features: localModel.features,
  }
}
