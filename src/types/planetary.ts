import type { BiomeType, GeoCoordinates } from './game';

export type PlanetOverlayMode =
  | 'natural'
  | 'tectonics'
  | 'climate'
  | 'hydrology'
  | 'resources';

export type PlanetScaleTier = 'orbital' | 'regional' | 'local' | 'underwater';

export interface PlanetaryPhysicsProfile {
  presetName: string;
  /** Mean spherical radius in km (Earth reference: 6371) */
  meanRadiusKm: number;
  /** Equatorial radius in km (Earth reference: 6378.1) */
  equatorialRadiusKm: number;
  /** Polar radius in km (Earth reference: 6356.8) */
  polarRadiusKm: number;
  /** Oblate flattening f = (a - b) / a (Earth reference: 0.003353) */
  flattening: number;
  /** Render sphere radius in Three.js world units (preserved 2.2 for save/actor continuity) */
  renderRadiusUnits: number;
  /** Exact conversion factor: km per Three.js world unit */
  kmPerWorldUnit: number;
  /** Exact conversion factor: km per degree of great-circle arc */
  kmPerDegree: number;
  /** Planetary mass in kg (Earth reference: 5.972e24) */
  massKg: number;
  /** Mean bulk density in kg/m³ (Earth reference: 5514) */
  meanDensityKgM3: number;
  /** Surface gravity in m/s² (Earth reference: 9.81) */
  surfaceGravityMs2: number;
  /** Sidereal/solar rotation period in hours (Earth reference: 24.0) */
  rotationPeriodHours: number;
  /** Axial tilt / obliquity in degrees (Earth reference: 23.44) */
  axialTiltDeg: number;
  /** Orbital period in solar days (Earth reference: 365.25; sim year uses 60-day accelerated epoch) */
  orbitalPeriodDays: number;
  /** Accelerated simulation days per seasonal year */
  simDaysPerYear: number;
  /** Solar irradiance at top of atmosphere in W/m² (Earth reference: 1361) */
  solarConstantWm2: number;
  /** Sea-level atmospheric pressure in kPa (Earth reference: 101.325) */
  surfacePressureKpa: number;
  /** Tropospheric scale height in km (Earth reference: 8.5) */
  atmosphereScaleHeightKm: number;
  /** Atmospheric composition percentages */
  atmosphereComposition: ReadonlyArray<{ gas: string; symbol: string; percent: number }>;
  /** Greenhouse warming contribution in °C */
  greenhouseWarmingC: number;
  /** Mean planetary Bond albedo [0, 1] */
  meanAlbedo: number;
}

export interface PlanetaryAnatomyLayer {
  id:
    | 'inner_core'
    | 'outer_core'
    | 'lower_mantle'
    | 'upper_mantle'
    | 'asthenosphere'
    | 'lithosphere'
    | 'oceanic_crust'
    | 'continental_crust';
  name: string;
  innerRadiusKm: number;
  outerRadiusKm: number;
  thicknessKm: string;
  state: 'solid' | 'liquid' | 'ductile_solid' | 'rigid_solid';
  temperatureRangeC: string;
  densityGCm3: string;
  composition: string;
  roleSummary: string;
  colorHex: string;
}

export type CrustType = 'continental' | 'oceanic';

export type PlateBoundaryKind =
  | 'interior'
  | 'convergent_orogeny'
  | 'convergent_subduction'
  | 'divergent_ridge'
  | 'divergent_rift'
  | 'transform_fault';

export interface TectonicPlate {
  id: string;
  name: string;
  crustType: CrustType;
  seedDir: [number, number, number];
  seedCoords: GeoCoordinates;
  /** Tangent plate motion vector on unit sphere (scaled to cm/yr) */
  motionVec: [number, number, number];
  speedCmPerYear: number;
  /** Geological crust age in millions of years */
  ageMa: number;
  /** Base crust thickness in km (35-65 continental, 6-10 oceanic) */
  crustThicknessKm: number;
  /** Crust density in g/cm³ (~2.7 continental, ~3.0 oceanic) */
  densityGCm3: number;
  /** Simplified mantle convection upwelling (+) / downwelling (-) index [-1, 1] */
  mantleConvectionDrive: number;
  /** Approximate fractional surface coverage [0, 1] */
  areaFraction: number;
  colorHex: string;
}

export interface TectonicSample {
  plateId: string;
  plateName: string;
  neighborPlateId: string;
  crustType: CrustType;
  boundaryKind: PlateBoundaryKind;
  /** 0 = far interior, 1 = directly on plate boundary */
  boundaryProximity: number;
  /** Signed convergence rate (cm/yr): positive = colliding, negative = diverging */
  convergenceCmYr: number;
  /** Shear strike-slip rate (cm/yr) */
  shearCmYr: number;
  /** Normalized tectonic elevation contribution [-0.28, +0.34] */
  tectonicElevationDelta: number;
  /** Mountain belt / arc ridge boost [0, 1] */
  orogenyFactor: number;
  /** Trench depth factor [0, 1] */
  trenchFactor: number;
  /** Volcanic / hotspot activity index [0, 1] */
  volcanicPotential: number;
  /** Seismic earthquake potential [0, 1] */
  seismicPotential: number;
  /** Dominant rock province */
  bedrockType: BedrockType;
}

export type BedrockType =
  | 'granite_shield'
  | 'basalt_oceanic'
  | 'sedimentary_basin'
  | 'metamorphic_belt'
  | 'volcanic_arc'
  | 'rift_basalt'
  | 'limestone_shelf';

export type ClimateZoneId =
  | 'equatorial_rainforest'
  | 'tropical_savanna'
  | 'subtropical_desert'
  | 'arid_steppe'
  | 'temperate_oceanic'
  | 'temperate_continental'
  | 'boreal_taiga'
  | 'alpine_highland'
  | 'polar_tundra'
  | 'polar_ice_sheet'
  | 'marine_pelagic'
  | 'marine_polar';

export type SoilTypeId =
  | 'alluvial_loam'
  | 'volcanic_andosol'
  | 'forest_podzol'
  | 'steppe_chernozem'
  | 'lateritic_oxisol'
  | 'arid_regosol'
  | 'peat_histosol'
  | 'permafrost_gelisol'
  | 'exposed_bedrock'
  | 'marine_sediment';

export interface SoilProfile {
  type: SoilTypeId;
  label: string;
  fertility: number; // 0..100
  moisture: number; // 0..100
  drainage: number; // 0..100
  pH: number; // 4.5..8.5
  organicMatterPct: number; // 0..18
  erosionRisk: number; // 0..100
  parentRock: BedrockType;
}

export interface RiverSegmentNode {
  coords: GeoCoordinates;
  elevationMeters: number;
  dischargeM3s: number;
}

export interface MajorRiverSystem {
  id: string;
  name: string;
  watershedId: string;
  headwaters: GeoCoordinates;
  mouth: GeoCoordinates;
  sinkType: 'ocean_delta' | 'ocean_estuary' | 'inland_lake';
  lengthKm: number;
  dischargeM3s: number;
  tributaryCount: number;
  nodes: RiverSegmentNode[];
}

export interface LakeBasin {
  id: string;
  name: string;
  coords: GeoCoordinates;
  elevationMeters: number;
  areaKm2: number;
  salinity: 'freshwater' | 'brackish' | 'endorheic_saline';
  inflowM3s: number;
}

export interface OceanCurrentBand {
  id: string;
  name: string;
  basinName: string;
  thermalType: 'warm' | 'cold' | 'circumpolar';
  centerCoords: GeoCoordinates;
  flowBearingDeg: number;
  speedCmPerSec: number;
  upwellingZone: boolean;
}

export interface WatershedSummary {
  id: string;
  name: string;
  continentName: string;
  areaKm2: number;
  meanRainfallMmYr: number;
  runoffM3s: number;
  aquiferRechargePct: number;
  wetlandFraction: number;
  outletType: 'ocean' | 'inland_basin';
  centerCoords: GeoCoordinates;
}

export interface ContinentAtlasEntry {
  id: string;
  name: string;
  centerCoords: GeoCoordinates;
  areaMillionKm2: number;
  highestPeakMeters: number;
  dominantClimate: ClimateZoneId;
  dominantBedrock: BedrockType;
  majorMountainRange: string;
}

export interface OceanBasinAtlasEntry {
  id: string;
  name: string;
  centerCoords: GeoCoordinates;
  meanDepthMeters: number;
  maxTrenchDepthMeters: number;
  trenchCoords: GeoCoordinates;
  dominantCurrent: string;
  reefShelfCoords: GeoCoordinates;
}

export interface RegionalEarthCell {
  index: number;
  row: number;
  col: number;
  coords: GeoCoordinates;
  direction: [number, number, number];
  elevation: number;
  elevationMeters: number;
  isLand: boolean;
  slope: number;
  plateId: string;
  boundaryKind: PlateBoundaryKind;
  bedrock: BedrockType;
  baseTempC: number;
  annualPrecipMm: number;
  evaporationMm: number;
  runoffMm: number;
  snowpackCm: number;
  iceCover: number; // 0..1
  windBearingDeg: number;
  windSpeedKmh: number;
  oceanCurrentTempDeltaC: number;
  climateZone: ClimateZoneId;
  soil: SoilProfile;
  downhillNeighbor: number; // -1 if ocean or sink
  flowAccumulation: number;
  dischargeM3s: number;
  isRiver: boolean;
  isLake: boolean;
  isWetland: boolean;
  watershedId: number;
  aquiferCapacity: number; // 0..100
  aquiferLevel: number; // 0..100
  waterTableDepthM: number;
}

export type GeologicalSetting =
  | 'hydrothermal_arc'
  | 'igneous_intrusion'
  | 'sedimentary_basin'
  | 'metamorphic_belt'
  | 'placer_alluvial'
  | 'lateritic_weathering'
  | 'rift_volcanic';

export interface MaterialPhysicsSpec {
  densityKgM3: number;
  hardnessMohs: number;
  compressiveStrengthMpa: number;
  tensileStrengthMpa: number;
  toughness: number; // 0..100
  flexibility: number; // 0..100
  thermalResistanceC: number;
  conductivity: number; // 0..100
  weatheringResistance: number; // 0..100
  porosity: number; // 0..100
  permeability: number; // 0..100
  workability: number; // 0..100
  geologicalOrigin: string;
}

export interface GeologicalResourceDeposit {
  id: string;
  name: string;
  resourceKind:
    | 'iron_silicate_ore'
    | 'copper_vein'
    | 'basalt_quarry'
    | 'granite_massif'
    | 'obsidian_flow'
    | 'limestone_karst'
    | 'clay_alluvium'
    | 'evaporite_salt'
    | 'silica_sand'
    | 'metamorphic_slate'
    | 'rare_quartz_vein';
  linkedMaterialId: string;
  linkedCommodityId: 'silicate_ore' | 'timber' | 'fresh_water' | 'food' | 'crafted_tools';
  provinceName: string;
  setting: GeologicalSetting;
  hostBedrock: BedrockType;
  coords: GeoCoordinates;
  elevationMeters: number;
  depthMeters: number;
  gradePct: number; // 1..95
  estimatedTonnes: number;
  remainingTonnes: number;
  accessibilityScore: number; // 0..100
  discovered: boolean;
  discoveredDay: number | null;
  discoveredBy: string | null;
  provenanceNote: string;
}

export interface PlanetaryWaterCycleSnapshot {
  globalEvaporationMmYr: number;
  globalPrecipitationMmYr: number;
  snowIceAreaPct: number;
  meanSeaLevelOffsetM: number;
  totalRiverDischargeM3s: number;
  havenAquiferPct: number;
  havenWaterTableM: number;
  havenSoilFertility: number;
  havenSoilLabel: string;
  havenCropSuitabilityPct: number;
  havenClimateZone: ClimateZoneId;
  solarDeclinationDeg: number;
  polarDayHemisphere: 'North' | 'South' | 'Equinox';
}

export interface GeologicalEventRecord {
  id: string;
  day: number;
  kind: 'earthquake' | 'volcanic_vent' | 'flood_pulse' | 'landslide' | 'glacial_melt';
  title: string;
  detail: string;
  coords: GeoCoordinates;
  severity: 'minor' | 'moderate' | 'notable';
}

/**
 * Compact persisted Operation 6 planetary state stored in Save Schema v6.
 * Static continents, plates, watersheds, and deposits regenerate deterministically from seed;
 * this persists player discoveries, extraction deltas, long-term geological history, and preferences.
 */
export interface PlanetaryEarthState {
  version: 6;
  physicsProfile: PlanetaryPhysicsProfile;
  discoveredDepositIds: string[];
  extractedTonnesByDeposit: Record<string, number>;
  havenAquiferPct: number;
  cumulativeErosionIndex: number;
  seaLevelOffsetMeters: number;
  geologicalEvents: GeologicalEventRecord[];
  geologicalAlertsEnabled: boolean;
  activeOverlayMode: PlanetOverlayMode;
  waterCycle: PlanetaryWaterCycleSnapshot;
  /** Documented approximations & deferred physics boundaries for honest UI/reporting */
  simulationScopeNotes: {
    implemented: string[];
    approximated: string[];
    architectureOnly: string[];
  };
}

export interface LocalRegionEarthInspect {
  coords: GeoCoordinates;
  elevationMeters: number;
  isLand: boolean;
  biome: BiomeType;
  climateZone: ClimateZoneId;
  plateName: string;
  crustType: CrustType;
  boundaryKind: PlateBoundaryKind;
  bedrock: BedrockType;
  soil: SoilProfile;
  annualPrecipMm: number;
  dischargeM3s: number;
  isRiver: boolean;
  isLake: boolean;
  isWetland: boolean;
  aquiferLevelPct: number;
  waterTableDepthM: number;
  windSpeedKmh: number;
  windBearingDeg: number;
  dayLengthHours: number;
  nearestDeposit: GeologicalResourceDeposit | null;
  nearestRiver: MajorRiverSystem | null;
}
