/**
 * BhuNetra - In-Browser Machine Learning Inference Engine
 * Executes exact Random Forest (StandardScaler + DecisionTree ensemble) and
 * Isolation Forest inference directly in the browser from exported scikit-learn weights.
 */

interface RFTree {
  children_left: number[];
  children_right: number[];
  feature: number[];
  threshold: number[];
  values: (number[] | null)[];
}

interface IFTree {
  features_map: number[];
  children_left: number[];
  children_right: number[];
  feature: number[];
  threshold: number[];
  n_node_samples: number[];
  depths: number[];
}

interface ExportedModels {
  crop_health: {
    labels: Record<string, string>;
    scaler: { mean: number[]; scale: number[] };
    trees: RFTree[];
  };
  anomaly: {
    offset: number;
    max_samples: number;
    trees: IFTree[];
  };
  drought_risk: {
    labels: Record<string, string>;
    trees: RFTree[];
  };
  land_use: {
    labels: Record<string, string>;
    trees: RFTree[];
  };
  metadata: Record<string, any>;
}

let cachedModelsPromise: Promise<ExportedModels> | null = null;

async function loadModels(): Promise<ExportedModels> {
  if (!cachedModelsPromise) {
    cachedModelsPromise = fetch(`${import.meta.env.BASE_URL}models/ml_models.json`).then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to load ML models (${res.status})`);
      }
      return res.json();
    });
  }
  return cachedModelsPromise;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function predictRandomForestProba(trees: RFTree[], vec: number[], nClasses: number): number[] {
  const sumProbs = new Array<number>(nClasses).fill(0);
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    let node = 0;
    while (t.children_left[node] !== -1) {
      if (vec[t.feature[node]] <= t.threshold[node]) {
        node = t.children_left[node];
      } else {
        node = t.children_right[node];
      }
    }
    const leafProbs = t.values[node];
    if (leafProbs) {
      for (let c = 0; c < nClasses; c++) {
        sumProbs[c] += leafProbs[c];
      }
    }
  }
  const nTrees = trees.length || 1;
  return sumProbs.map((p) => p / nTrees);
}

function argMax(arr: number[]): number {
  let bestIdx = 0;
  let bestVal = arr[0] ?? -Infinity;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] > bestVal) {
      bestVal = arr[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

function averagePathLength(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + 0.57721566490153286) - (2 * (n - 1)) / n;
}

export async function runCropHealthPrediction(payload: {
  ndvi: number;
  ndwi: number;
  ndvi_change: number;
  soil_ph: number;
  soil_nitrogen: number;
  organic_carbon: number;
  temperature: number;
  rainfall: number;
}) {
  const models = await loadModels();
  const { scaler, trees, labels } = models.crop_health;
  const rawVec = [
    Number(payload.ndvi),
    Number(payload.ndwi),
    Number(payload.ndvi_change),
    Number(payload.soil_ph),
    Number(payload.soil_nitrogen),
    Number(payload.organic_carbon),
    Number(payload.temperature),
    Number(payload.rainfall),
  ];
  const scaledVec = rawVec.map((val, idx) => (val - scaler.mean[idx]) / (scaler.scale[idx] || 1));
  const nClasses = Object.keys(labels).length;
  const probs = predictRandomForestProba(trees, scaledVec, nClasses);
  const predClass = argMax(probs);
  const label = labels[String(predClass)];

  const classProbabilities: Record<string, number> = {};
  for (let i = 0; i < nClasses; i++) {
    classProbabilities[labels[String(i)]] = round4(probs[i]);
  }

  return {
    class_id: predClass,
    label,
    predicted_health: label,
    confidence_score: round4(probs[predClass]),
    class_probabilities: classProbabilities,
  };
}

export async function runAnomalyDetection(payload: {
  current_ndvi: number;
  previous_ndvi: number;
  current_ndwi: number;
}) {
  const models = await loadModels();
  const currentNdvi = Number(payload.current_ndvi);
  const previousNdvi = Number(payload.previous_ndvi);
  const currentNdwi = Number(payload.current_ndwi);
  const delta = currentNdvi - previousNdvi;
  const vec = [currentNdvi, delta, currentNdwi];

  const { offset, max_samples, trees } = models.anomaly;
  const cMax = averagePathLength(max_samples);
  let totalDepth = 0;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    let node = 0;
    while (t.children_left[node] !== -1) {
      const feat = t.features_map[t.feature[node]];
      if (vec[feat] <= t.threshold[node]) {
        node = t.children_left[node];
      } else {
        node = t.children_right[node];
      }
    }
    totalDepth += t.depths[node] + averagePathLength(t.n_node_samples[node]);
  }
  const meanDepth = totalDepth / (trees.length || 1);
  const decisionScore = -Math.pow(2, -meanDepth / cMax) - offset;
  const isAnomaly = decisionScore < 0;

  let severity = 'Normal Trajectory';
  if (isAnomaly) {
    if (delta < -0.30 || decisionScore < -0.15) {
      severity = 'Critical Anomaly (Severe Vegetation Collapse)';
    } else if (delta < -0.18) {
      severity = 'Moderate Anomaly (Noticeable Deficit / Stress)';
    } else {
      severity = 'Mild Anomaly (Atypical Variation)';
    }
  }

  return {
    is_anomaly: isAnomaly,
    severity,
    diagnosis: severity,
    decision_score: round4(decisionScore),
    ndvi_delta: round4(delta),
    current_ndvi: round4(currentNdvi),
    current_ndwi: round4(currentNdwi),
  };
}

export async function runDroughtRiskEvaluation(payload: {
  vci: number;
  tci: number;
  rainfall_ratio: number;
  soil_moisture_est?: number;
  soil_moisture_estimate?: number;
}) {
  const models = await loadModels();
  const { trees, labels } = models.drought_risk;
  const soilMoist = Number(payload.soil_moisture_est ?? payload.soil_moisture_estimate ?? 0.2);
  const vec = [Number(payload.vci), Number(payload.tci), Number(payload.rainfall_ratio), soilMoist];
  const nClasses = Object.keys(labels).length;
  const probs = predictRandomForestProba(trees, vec, nClasses);
  const pred = argMax(probs);
  const riskLevel = labels[String(pred)];

  const probabilities: Record<string, number> = {};
  for (let i = 0; i < nClasses; i++) {
    probabilities[labels[String(i)]] = round4(probs[i]);
  }

  return {
    risk_code: pred,
    risk_level: riskLevel,
    confidence_score: round4(probs[pred]),
    probabilities,
  };
}

export async function runLandUseClassification(payload: {
  b03_green: number;
  b04_red: number;
  b08_nir: number;
  b11_swir: number;
}) {
  const models = await loadModels();
  const { trees, labels } = models.land_use;
  const b03 = Number(payload.b03_green);
  const b04 = Number(payload.b04_red);
  const b08 = Number(payload.b08_nir);
  const b11 = Number(payload.b11_swir);
  const ndvi = (b08 - b04) / (b08 + b04 + 1e-6);
  const ndwi = (b03 - b08) / (b03 + b08 + 1e-6);
  const vec = [b03, b04, b08, b11, ndvi, ndwi];

  const nClasses = Object.keys(labels).length;
  const probs = predictRandomForestProba(trees, vec, nClasses);
  const pred = argMax(probs);
  const label = labels[String(pred)];

  return {
    class_id: pred,
    classification_type: label,
    predicted_class: label,
    confidence_score: round4(probs[pred]),
    ndvi: round4(ndvi),
    ndwi: round4(ndwi),
  };
}

export async function getClientModelsMetadata() {
  const models = await loadModels();
  return models.metadata;
}
