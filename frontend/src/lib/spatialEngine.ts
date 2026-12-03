/**
 * BhuNetra - In-Browser Geospatial Engine (Turf.js)
 * Replaces PostgreSQL/PostGIS spatial queries for 100% client-side static hosting.
 */

import {
  area,
  booleanIntersects,
  distance,
  explode,
  featureCollection,
  flatten,
  intersect,
  pointToLineDistance,
  polygonToLine,
} from '@turf/turf';

export interface SpatialDataset {
  districts: any;
  villages: any;
  fields: any;
  water_sources: any;
  soil_stations: any;
  weather_stations: any;
  risk_zones: any;
  land_use: any;
  satellite_observations: any[];
  satellite_catalog: any[];
  vegetation_indices: any[];
  raster_layers: any[];
}

let cachedDatasetPromise: Promise<SpatialDataset> | null = null;

export async function loadSpatialDataset(): Promise<SpatialDataset> {
  if (!cachedDatasetPromise) {
    cachedDatasetPromise = fetch(`${import.meta.env.BASE_URL}data/bhunetra_data.json`).then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to load spatial dataset (${res.status})`);
      }
      return res.json();
    });
  }
  return cachedDatasetPromise;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function extractLines(feature: any): any[] {
  const geomType = feature?.geometry?.type;
  if (!geomType) return [];
  if (geomType === 'LineString') return [feature];
  if (geomType === 'MultiLineString') return flatten(feature).features;
  if (geomType === 'Polygon' || geomType === 'MultiPolygon') {
    const lineRes: any = polygonToLine(feature);
    if (lineRes.type === 'FeatureCollection') return lineRes.features;
    if (lineRes.geometry?.type === 'MultiLineString') return flatten(lineRes).features;
    return [lineRes];
  }
  return [];
}

/**
 * Computes minimum geodesic distance in meters between two GeoJSON features
 * (Polygon, MultiPolygon, LineString, or Point).
 */
export function computeGeodesicDistanceMeters(featA: any, featB: any): number {
  try {
    if (booleanIntersects(featA, featB)) return 0;
  } catch {
    // Fallback to vertex/edge distance if topology check raises
  }

  let minMeters = Infinity;
  const linesA = extractLines(featA);
  const linesB = extractLines(featB);
  const ptsA = explode(featA).features;
  const ptsB = explode(featB).features;

  for (const pt of ptsA) {
    for (const ln of linesB) {
      const d = pointToLineDistance(pt, ln, { units: 'meters' });
      if (d < minMeters) minMeters = d;
    }
  }
  for (const pt of ptsB) {
    for (const ln of linesA) {
      const d = pointToLineDistance(pt, ln, { units: 'meters' });
      if (d < minMeters) minMeters = d;
    }
  }
  if (minMeters === Infinity) {
    for (const pa of ptsA) {
      for (const pb of ptsB) {
        const d = distance(pa, pb, { units: 'meters' });
        if (d < minMeters) minMeters = d;
      }
    }
  }
  return Number.isFinite(minMeters) ? round1(minMeters) : 0;
}

function classifyNdviStatus(ndvi: number | null | undefined): string {
  if (ndvi === null || ndvi === undefined) return 'Pending Observation';
  if (ndvi >= 0.7) return 'Optimal / Highly Vigorous';
  if (ndvi >= 0.5) return 'Healthy / Moderate';
  if (ndvi >= 0.3) return 'Sub-optimal / Stressed';
  return 'Severe Deficit / Bare';
}

export async function clientGetHealth() {
  return {
    status: 'healthy',
    service: 'BhuNetra Platform (Browser Static Engine)',
    database: 'connected',
    mode: 'browser-static',
    postgis_version: 'Turf.js Geospatial + Client ML',
    target_region: 'Nagpur District, Maharashtra, India',
  };
}

export async function clientGetOverview() {
  const db = await loadSpatialDataset();
  const nagpur = db.districts.features.find((f: any) => f.properties.district_name === 'Nagpur');
  const totalDistrictAreaSqKm = nagpur?.properties?.area_sq_km ?? 9892.0;
  const totalAgriAreaHa = round1(
    db.fields.features.reduce((acc: number, f: any) => acc + Number(f.properties.area_hectares || 0), 0)
  );
  const ndvis = db.vegetation_indices.map((v) => v.ndvi).filter((v) => v !== null && v !== undefined);
  const avgNdvi = ndvis.length ? round3(ndvis.reduce((a: number, b: number) => a + b, 0) / ndvis.length) : 0.0;
  const latestDate =
    db.satellite_observations
      .map((s) => s.observation_date)
      .sort()
      .reverse()[0] || '2026-10-20';

  return {
    total_area_analyzed_sq_km: totalDistrictAreaSqKm,
    total_agricultural_area_ha: totalAgriAreaHa,
    average_ndvi: avgNdvi,
    analyzed_fields_count: db.fields.features.length,
    satellite_observations_count: db.satellite_observations.length,
    potential_risk_zones: db.risk_zones.features.length,
    latest_analysis_date: latestDate,
  };
}

export async function clientGetHistoricalComparison() {
  const db = await loadSpatialDataset();
  return db.fields.features
    .map((f: any) => {
      const vis = db.vegetation_indices.filter((v) => v.field_id === f.properties.id);
      if (!vis.length) return null;
      const sep = vis.find((v) => v.observation_date === '2026-09-25')?.ndvi ?? null;
      const oct = vis.find((v) => v.observation_date === '2026-10-20')?.ndvi ?? null;
      const delta = sep !== null && oct !== null ? round3(oct - sep) : null;
      let trend = 'Rapid Decline / Stress';
      if (delta !== null && delta >= -0.05) trend = 'Vigor Maintained';
      else if (delta !== null && delta >= -0.2) trend = 'Normal Senescence / Harvest';
      return {
        field_id: f.properties.id,
        field_name: f.properties.field_name,
        village_name: f.properties.village_name,
        sep_ndvi: sep,
        oct_ndvi: oct,
        ndvi_change: delta,
        trend,
      };
    })
    .filter(Boolean);
}

export async function clientGetHotspots() {
  const db = await loadSpatialDataset();
  const rows = db.villages.features
    .map((v: any) => {
      const vFields = db.fields.features.filter((f: any) => f.properties.village_id === v.properties.id);
      if (!vFields.length) return null;
      const vFieldIds = new Set(vFields.map((f: any) => f.properties.id));
      const vVis = db.vegetation_indices.filter((vi) => vFieldIds.has(vi.field_id));
      const avgNdvi = vVis.length
        ? round3(vVis.reduce((a: number, b: any) => a + Number(b.ndvi || 0), 0) / vVis.length)
        : 0.0;

      const phs = vFields.map((f: any) => {
        let bestDist = Infinity;
        let bestPh: number | null = null;
        for (const s of db.soil_stations.features) {
          const d = computeGeodesicDistanceMeters(f, s);
          if (d < bestDist) {
            bestDist = d;
            bestPh = s.properties.ph;
          }
        }
        return bestPh;
      }).filter((p: any) => p !== null) as number[];

      const avgSoilPh = phs.length ? round2(phs.reduce((a, b) => a + b, 0) / phs.length) : null;
      let category = 'Moisture Deficit / Low Vegetation Vulnerability Hotspot';
      if (avgNdvi >= 0.7) category = 'High Productivity Evergreen / Orchard Hotspot';
      else if (avgNdvi >= 0.55) category = 'Moderate Agricultural Production';

      return {
        village_name: v.properties.village_name,
        field_count: vFields.length,
        avg_ndvi: avgNdvi,
        avg_soil_ph: avgSoilPh,
        category,
      };
    })
    .filter(Boolean) as any[];

  return rows.sort((a, b) => b.avg_ndvi - a.avg_ndvi);
}

export async function clientGetDistricts() {
  const db = await loadSpatialDataset();
  return db.districts.features.map((f: any) => ({
    id: f.properties.id,
    district_name: f.properties.district_name,
    state_name: f.properties.state_name,
    area_sq_km: f.properties.area_sq_km,
    village_count: f.properties.village_count,
  }));
}

export async function clientGetDistrictsGeoJSON(districtId?: number) {
  const db = await loadSpatialDataset();
  const features = districtId
    ? db.districts.features.filter((f: any) => f.properties.id === districtId)
    : db.districts.features;
  return { type: 'FeatureCollection', features };
}

export async function clientGetVillages(districtId?: number) {
  const db = await loadSpatialDataset();
  return db.villages.features
    .filter((f: any) => !districtId || f.properties.district_id === districtId)
    .map((f: any) => ({
      id: f.properties.id,
      village_name: f.properties.village_name,
      district_id: f.properties.district_id,
      district_name: f.properties.district_name,
      area_sq_km: f.properties.area_sq_km,
      field_count: f.properties.field_count,
      agricultural_hectares: f.properties.agricultural_hectares,
      avg_ndvi: f.properties.avg_ndvi,
    }));
}

export async function clientGetVillagesGeoJSON(districtId?: number) {
  const db = await loadSpatialDataset();
  const features = districtId
    ? db.villages.features.filter((f: any) => f.properties.district_id === districtId)
    : db.villages.features;
  return { type: 'FeatureCollection', features };
}

export async function clientGetFields(page = 1, pageSize = 25, villageId?: number) {
  const db = await loadSpatialDataset();
  const filtered = db.fields.features.filter(
    (f: any) => !villageId || f.properties.village_id === villageId
  );
  const offset = (page - 1) * pageSize;
  const paged = filtered.slice(offset, offset + pageSize).map((f: any) => {
    const p = f.properties;
    return {
      id: p.id,
      field_name: p.field_name,
      village_id: p.village_id,
      village_name: p.village_name,
      area_hectares: p.area_hectares,
      latest_ndvi: p.latest_ndvi,
      latest_ndwi: p.latest_ndwi,
      latest_analysis_date: p.latest_analysis_date,
      health_status: classifyNdviStatus(p.latest_ndvi),
      nearest_water_source: p.nearest_water_source,
      nearest_water_type: p.nearest_water_type,
      nearest_water_distance_m: p.nearest_water_distance_m,
    };
  });

  return {
    total: filtered.length,
    page,
    page_size: pageSize,
    items: paged,
  };
}

export async function clientGetFieldsGeoJSON(villageId?: number) {
  const db = await loadSpatialDataset();
  const features = villageId
    ? db.fields.features.filter((f: any) => f.properties.village_id === villageId)
    : db.fields.features;
  return { type: 'FeatureCollection', features };
}

export async function clientGetFieldDetail(fieldId: number) {
  const db = await loadSpatialDataset();
  const feat = db.fields.features.find((f: any) => f.properties.id === fieldId);
  if (!feat) {
    throw new Error(`Field ${fieldId} not found`);
  }
  const p = feat.properties;

  // Nearest soil station via geodesic distance
  let nearestSoil: any = null;
  let minSoilDist = Infinity;
  for (const s of db.soil_stations.features) {
    const d = computeGeodesicDistanceMeters(feat, s);
    if (d < minSoilDist) {
      minSoilDist = d;
      nearestSoil = s.properties;
    }
  }

  const history = db.vegetation_indices
    .filter((vi) => vi.field_id === fieldId)
    .sort((a, b) => a.observation_date.localeCompare(b.observation_date))
    .map((vi) => ({
      observation_id: vi.observation_id,
      date: vi.observation_date,
      satellite: vi.satellite_name,
      ndvi: vi.ndvi,
      ndwi: vi.ndwi,
    }));

  return {
    id: p.id,
    field_name: p.field_name,
    village_id: p.village_id,
    village_name: p.village_name,
    district_name: p.district_name,
    area_hectares: p.area_hectares,
    geometry: feat.geometry,
    nearest_water_source: p.nearest_water_source,
    nearest_water_type: p.nearest_water_type,
    nearest_water_distance_m: p.nearest_water_distance_m,
    nearest_water: {
      source_name: p.nearest_water_source,
      source_type: p.nearest_water_type,
      distance_meters: p.nearest_water_distance_m,
    },
    soil_profile: nearestSoil
      ? {
          soil_type: nearestSoil.soil_type,
          ph: nearestSoil.ph,
          nitrogen_kgha: nearestSoil.nitrogen_kgha,
          organic_carbon_pct: nearestSoil.organic_carbon_pct,
        }
      : null,
    vegetation_history: history,
    observations: history,
  };
}

export async function clientGetAllSpatialLayers() {
  const db = await loadSpatialDataset();
  return {
    districts: db.districts,
    villages: db.villages,
    fields: db.fields,
    water_sources: db.water_sources,
    soil_stations: db.soil_stations,
    weather_stations: db.weather_stations,
    risk_zones: db.risk_zones,
    land_use: db.land_use,
  };
}

export async function clientGetBufferAnalysis(bufferMeters = 2000) {
  const db = await loadSpatialDataset();
  const results: any[] = [];
  for (const field of db.fields.features) {
    for (const water of db.water_sources.features) {
      const dist = computeGeodesicDistanceMeters(field, water);
      if (dist <= bufferMeters) {
        results.push({
          field_id: field.properties.id,
          field_name: field.properties.field_name,
          village_name: field.properties.village_name,
          area_hectares: field.properties.area_hectares,
          water_source_id: water.properties.id,
          water_source_name: water.properties.source_name,
          water_source_type: water.properties.source_type,
          distance_meters: dist,
        });
      }
    }
  }
  results.sort((a, b) => a.distance_meters - b.distance_meters);
  return {
    buffer_radius_meters: bufferMeters,
    matching_fields_count: results.length,
    results,
  };
}

export async function clientGetRiskIntersections() {
  const db = await loadSpatialDataset();
  const results: any[] = [];
  for (const field of db.fields.features) {
    for (const risk of db.risk_zones.features) {
      if (!booleanIntersects(field, risk)) continue;
      const inter = intersect(featureCollection([field, risk]));
      if (!inter) continue;
      const totalHa = round2(area(field) / 10000);
      const affectedHa = round2(area(inter) / 10000);
      const pct = totalHa > 0 ? round1((affectedHa / totalHa) * 100) : 0;
      results.push({
        field_id: field.properties.id,
        field_name: field.properties.field_name,
        village_name: field.properties.village_name,
        risk_type: risk.properties.risk_type,
        risk_level: risk.properties.risk_level,
        confidence_score: risk.properties.confidence_score,
        total_field_ha: totalHa,
        affected_area_ha: affectedHa,
        percent_risk_exposure: pct,
        intersection_geometry: inter.geometry,
      });
    }
  }
  return results;
}

export async function clientGetSatelliteObservations() {
  const db = await loadSpatialDataset();
  return db.satellite_observations;
}

export async function clientGetSatelliteCatalog() {
  const db = await loadSpatialDataset();
  return db.satellite_catalog;
}

export async function clientGetRasterLayers() {
  const db = await loadSpatialDataset();
  const base = import.meta.env.BASE_URL;
  return db.raster_layers.map((layer: any) => ({
    ...layer,
    overlay_url: layer.overlay_url.startsWith('/') ? `${base}${layer.overlay_url.slice(1)}` : layer.overlay_url,
    geotiff_url: layer.geotiff_url.startsWith('/') ? `${base}${layer.geotiff_url.slice(1)}` : layer.geotiff_url,
  }));
}

export async function clientGetVegetationSummary() {
  const db = await loadSpatialDataset();
  const vis = db.vegetation_indices;
  const ndvis = vis.map((v) => v.ndvi).filter((x) => x !== null && x !== undefined);
  const ndwis = vis.map((v) => v.ndwi).filter((x) => x !== null && x !== undefined);
  const mean = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  return {
    total_records: vis.length,
    mean_ndvi: round4(mean(ndvis)),
    min_ndvi: ndvis.length ? round4(Math.min(...ndvis)) : 0,
    max_ndvi: ndvis.length ? round4(Math.max(...ndvis)) : 0,
    mean_ndwi: round4(mean(ndwis)),
    distribution: {
      dense_healthy: ndvis.filter((v) => v >= 0.7).length,
      moderate_healthy: ndvis.filter((v) => v >= 0.5 && v < 0.7).length,
      stressed_deficit: ndvis.filter((v) => v >= 0.3 && v < 0.5).length,
      critical_bare: ndvis.filter((v) => v < 0.3).length,
    },
  };
}

export async function clientGetVegetationTrends() {
  const db = await loadSpatialDataset();
  const byObs = new Map<string, { observation_date: string; satellite_name: string; ndvis: number[]; ndwis: number[] }>();
  for (const v of db.vegetation_indices) {
    const key = `${v.observation_date}__${v.satellite_name}`;
    if (!byObs.has(key)) {
      byObs.set(key, {
        observation_date: v.observation_date,
        satellite_name: v.satellite_name,
        ndvis: [],
        ndwis: [],
      });
    }
    const entry = byObs.get(key)!;
    if (v.ndvi !== null && v.ndvi !== undefined) entry.ndvis.push(v.ndvi);
    if (v.ndwi !== null && v.ndwi !== undefined) entry.ndwis.push(v.ndwi);
  }
  return Array.from(byObs.values())
    .sort((a, b) => a.observation_date.localeCompare(b.observation_date))
    .map((e) => ({
      observation_date: e.observation_date,
      satellite_name: e.satellite_name,
      avg_ndvi: e.ndvis.length ? round3(e.ndvis.reduce((a, b) => a + b, 0) / e.ndvis.length) : null,
      avg_ndwi: e.ndwis.length ? round3(e.ndwis.reduce((a, b) => a + b, 0) / e.ndwis.length) : null,
      sample_fields: e.ndvis.length,
    }));
}

export async function clientGetSoilData() {
  const db = await loadSpatialDataset();
  return db.soil_stations.features.map((f: any) => ({ ...f.properties }));
}

export async function clientGetSoilStats() {
  const stations = await clientGetSoilData();
  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const phs = stations.map((s: any) => Number(s.ph));
  const avgPh = round2(avg(phs));
  return {
    avg_ph: avgPh,
    ph: {
      mean: avgPh,
      min: phs.length ? round2(Math.min(...phs)) : 0,
      max: phs.length ? round2(Math.max(...phs)) : 0,
    },
    nitrogen_kgha: { mean: round1(avg(stations.map((s: any) => Number(s.nitrogen_kgha)))) },
    phosphorus_kgha: { mean: round1(avg(stations.map((s: any) => Number(s.phosphorus_kgha)))) },
    potassium_kgha: { mean: round1(avg(stations.map((s: any) => Number(s.potassium_kgha)))) },
    organic_carbon_pct: { mean: round2(avg(stations.map((s: any) => Number(s.organic_carbon_pct)))) },
  };
}

export async function clientGetWeatherData() {
  const db = await loadSpatialDataset();
  return db.weather_stations.features.map((f: any) => ({ ...f.properties }));
}

export async function clientGetLatestWeather() {
  const rows = await clientGetWeatherData();
  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const latestDate = rows.map((r: any) => r.observation_date).sort().reverse()[0] ?? null;
  const avgRain = round1(avg(rows.map((r: any) => Number(r.rainfall_mm))));
  return {
    latest_observation_date: latestDate,
    avg_temperature_c: round1(avg(rows.map((r: any) => Number(r.temperature_c)))),
    avg_rainfall_mm: avgRain,
    total_rainfall_mm: avgRain,
    avg_humidity_pct: round1(avg(rows.map((r: any) => Number(r.humidity_pct)))),
    active_stations: rows.length,
  };
}
