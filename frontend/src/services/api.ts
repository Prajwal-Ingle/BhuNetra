import axios from 'axios';
import { OverviewData, District, Village, RasterLayer, RiskIntersection, BufferResult } from '../types';
import {
  clientGetAllSpatialLayers,
  clientGetBufferAnalysis,
  clientGetDistricts,
  clientGetDistrictsGeoJSON,
  clientGetFieldDetail,
  clientGetFields,
  clientGetFieldsGeoJSON,
  clientGetHealth,
  clientGetHistoricalComparison,
  clientGetHotspots,
  clientGetLatestWeather,
  clientGetOverview,
  clientGetRasterLayers,
  clientGetRiskIntersections,
  clientGetSatelliteCatalog,
  clientGetSatelliteObservations,
  clientGetSoilData,
  clientGetSoilStats,
  clientGetVegetationSummary,
  clientGetVegetationTrends,
  clientGetVillages,
  clientGetVillagesGeoJSON,
  clientGetWeatherData,
} from '../lib/spatialEngine';
import {
  getClientModelsMetadata,
  runAnomalyDetection,
  runCropHealthPrediction,
  runDroughtRiskEvaluation,
  runLandUseClassification,
} from '../lib/mlEngine';
import { clientGeneratePdfReport, clientListPdfReports } from '../lib/pdfEngine';

const USE_BACKEND = import.meta.env.VITE_API_MODE === 'backend';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

export const getHealth = async () =>
  USE_BACKEND ? (await api.get('/health/')).data : clientGetHealth();

export const getOverview = async (): Promise<OverviewData> =>
  USE_BACKEND ? (await api.get('/analysis/overview')).data : clientGetOverview();

export const getHistoricalComparison = async () =>
  USE_BACKEND ? (await api.get('/analysis/historical-comparison')).data : clientGetHistoricalComparison();

export const getHotspots = async () =>
  USE_BACKEND ? (await api.get('/analysis/hotspots')).data : clientGetHotspots();

export const getDistricts = async (): Promise<District[]> =>
  USE_BACKEND ? (await api.get('/districts/')).data : clientGetDistricts();

export const getDistrictsGeoJSON = async () =>
  USE_BACKEND ? (await api.get('/districts/geojson')).data : clientGetDistrictsGeoJSON();

export const getVillages = async (districtId?: number): Promise<Village[]> =>
  USE_BACKEND
    ? (await api.get('/villages/', { params: { district_id: districtId } })).data
    : clientGetVillages(districtId);

export const getVillagesGeoJSON = async (districtId?: number) =>
  USE_BACKEND
    ? (await api.get('/villages/geojson', { params: { district_id: districtId } })).data
    : clientGetVillagesGeoJSON(districtId);

export const getFields = async (page = 1, pageSize = 25, villageId?: number) =>
  USE_BACKEND
    ? (await api.get('/fields/', { params: { page, page_size: pageSize, village_id: villageId } })).data
    : clientGetFields(page, pageSize, villageId);

export const getFieldsGeoJSON = async (villageId?: number) =>
  USE_BACKEND
    ? (await api.get('/fields/geojson', { params: { village_id: villageId } })).data
    : clientGetFieldsGeoJSON(villageId);

export const getFieldDetail = async (fieldId: number) =>
  USE_BACKEND ? (await api.get(`/fields/${fieldId}`)).data : clientGetFieldDetail(fieldId);

export const getAllSpatialLayers = async () =>
  USE_BACKEND ? (await api.get('/spatial/all-layers')).data : clientGetAllSpatialLayers();

export const getBufferAnalysis = async (
  bufferMeters = 2000
): Promise<{ buffer_radius_meters: number; matching_fields_count: number; results: BufferResult[] }> =>
  USE_BACKEND
    ? (await api.get('/spatial/buffer-analysis', { params: { buffer_meters: bufferMeters } })).data
    : clientGetBufferAnalysis(bufferMeters);

export const getRiskIntersections = async (): Promise<RiskIntersection[]> =>
  USE_BACKEND ? (await api.get('/spatial/risk-intersections')).data : clientGetRiskIntersections();

export const getSatelliteObservations = async () =>
  USE_BACKEND ? (await api.get('/satellite/observations')).data : clientGetSatelliteObservations();

export const getSatelliteCatalog = async () =>
  USE_BACKEND ? (await api.get('/satellite/catalog')).data : clientGetSatelliteCatalog();

export const getRasterLayers = async (): Promise<RasterLayer[]> =>
  USE_BACKEND ? (await api.get('/satellite/layers')).data : clientGetRasterLayers();

export const getVegetationSummary = async () =>
  USE_BACKEND ? (await api.get('/vegetation/summary')).data : clientGetVegetationSummary();

export const getVegetationTrends = async () =>
  USE_BACKEND ? (await api.get('/vegetation/trends')).data : clientGetVegetationTrends();

export const getSoilData = async () =>
  USE_BACKEND ? (await api.get('/soil/')).data : clientGetSoilData();

export const getSoilStats = async () =>
  USE_BACKEND ? (await api.get('/soil/stats')).data : clientGetSoilStats();

export const getWeatherData = async () =>
  USE_BACKEND ? (await api.get('/weather/')).data : clientGetWeatherData();

export const getLatestWeather = async () =>
  USE_BACKEND ? (await api.get('/weather/latest')).data : clientGetLatestWeather();

export const predictCropHealth = async (payload: any) =>
  USE_BACKEND ? (await api.post('/ml/predict-crop-health', payload)).data : runCropHealthPrediction(payload);

export const detectAnomalies = async (payload: any) =>
  USE_BACKEND ? (await api.post('/ml/detect-anomalies', payload)).data : runAnomalyDetection(payload);

export const evaluateDroughtRisk = async (payload: any) =>
  USE_BACKEND ? (await api.post('/ml/drought-risk', payload)).data : runDroughtRiskEvaluation(payload);

export const classifyLandUse = async (payload: any) =>
  USE_BACKEND ? (await api.post('/ml/classify-landuse', payload)).data : runLandUseClassification(payload);

export const getModelsMetadata = async () =>
  USE_BACKEND ? (await api.get('/ml/models-metadata')).data : getClientModelsMetadata();

export const generatePdfReport = async (regionName: string) =>
  USE_BACKEND
    ? (await api.post('/reports/generate-pdf', null, { params: { region_name: regionName } })).data
    : clientGeneratePdfReport(regionName);

export const listPdfReports = async () =>
  USE_BACKEND ? (await api.get('/reports/list')).data : clientListPdfReports();

export default api;
