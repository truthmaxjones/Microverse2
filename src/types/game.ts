import type { LivingUniverseState } from './livingUniverse';

export type AppScreen = 'title' | 'new_game' | 'universe' | 'explore';

export type GraphicsPresetId = 'low' | 'medium' | 'high' | 'ultra';

export type PlanetArchetype =
  | 'temperate_genesis'
  | 'oceanic_archipelago'
  | 'arid_canyon'
  | 'volcanic_forge'
  | 'glacial_tundra'
  | 'bioluminescent_canopy'
  | 'crystalline_steppe'
  | 'storm_belt'
  | 'amber_savanna'
  | 'twilight_tidallock'
  | 'fungal_mire'
  | 'aether_highlands';

export type BiomeType =
  | 'abyssal_ocean'
  | 'deep_ocean'
  | 'coastal_shelf'
  | 'shoreline'
  | 'arid_basin'
  | 'temperate_plains'
  | 'lush_forest'
  | 'highland_steppe'
  | 'alpine_mountain'
  | 'snow_peak'
  | 'polar_ice';

export type DiscoveryCategory =
  | 'geological'
  | 'ancient_structure'
  | 'mineral_region'
  | 'coastline'
  | 'proto_habitat';

export interface PlanetColorIdentity {
  deepOceanHex: string;
  shallowOceanHex: string;
  atmosphereHex: string;
  atmosphereHorizonHex: string;
  cloudTintHex: string;
  sunTintHex: string;
  landLowHex: string;
  landForestHex: string;
  landAridHex: string;
  landHighlandHex: string;
  landMountainHex: string;
  snowHex: string;
}

export interface PlanetGenerationParams {
  planetId: string;
  name: string;
  archetype: PlanetArchetype;
  seed: string;
  radius: number;
  /** Fraction roughly governing sea level threshold in [-0.25, 0.30] (higher = more ocean) */
  oceanCoverage: number;
  /** Scales continental domain frequency (0.7 to 2.2) */
  landmassFrequency: number;
  /** Scales mountain ridge prominence (0.4 to 1.8) */
  mountainFrequency: number;
  /** Elevation displacement multiplier (0.04 to 0.14) */
  elevationAmplitude: number;
  /** Moisture/climate shift (-0.25 to 0.25) */
  moistureBias: number;
  /** Polar ice cap latitude threshold (0.65 to 0.92) */
  polarCapStart: number;
  /** Cloud opacity multiplier (0 to 1) */
  cloudDensity: number;
  /** Atmosphere thickness/glow intensity (0.5 to 1.4) */
  atmosphereIntensity: number;
  /** Axial tilt in degrees */
  axialTiltDeg: number;
  colorIdentity: PlanetColorIdentity;
}

export interface GeoCoordinates {
  /** Latitude in degrees [-90, 90] */
  lat: number;
  /** Longitude in degrees [-180, 180] */
  lon: number;
}

export interface SurfaceSample {
  /** Unit normal vector on sphere */
  nx: number;
  ny: number;
  nz: number;
  coords: GeoCoordinates;
  /** Raw height relative to sea level (negative = underwater, positive = land) */
  elevation: number;
  /** Normalized mountain ridge factor [0, 1] */
  ridgeFactor: number;
  /** Normalized moisture [0, 1] */
  moisture: number;
  /** Surface temperature in Celsius */
  temperatureC: number;
  /** Mineral richness index [0, 100] */
  mineralIndex: number;
  /** Future Wildling/Homie habitability score [0, 100] */
  habitabilityIndex: number;
  biome: BiomeType;
  isLand: boolean;
  /** RGB vertex color in [0, 1] linear-friendly range */
  color: [number, number, number];
}

export interface DiscoverableFeature {
  /** Stable unique identifier derived from planet + seed + feature slot */
  id: string;
  slotKey: string;
  planetId: string;
  name: string;
  category: DiscoveryCategory;
  summary: string;
  fieldNotes: string;
  futureEcologyNote: string;
  coords: GeoCoordinates;
  /** Unit sphere direction */
  direction: [number, number, number];
  elevationMeters: number;
  biome: BiomeType;
  habitabilityIndex: number;
  mineralIndex: number;
  temperatureC: number;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Remarkable';
}

export interface DiscoveryRecord {
  id: string;
  featureId: string;
  slotKey: string;
  planetId: string;
  seed: string;
  name: string;
  category: DiscoveryCategory;
  summary: string;
  fieldNotes: string;
  futureEcologyNote: string;
  coords: GeoCoordinates;
  biome: BiomeType;
  elevationMeters: number;
  habitabilityIndex: number;
  mineralIndex: number;
  temperatureC: number;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Remarkable';
  discoveredAtIso: string;
}

export interface SelectedRegionInfo {
  coords: GeoCoordinates;
  direction: [number, number, number];
  sample: SurfaceSample;
  elevationMeters: number;
  nearbyFeature: DiscoverableFeature | null;
  regionLabel: string;
}

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
}

export interface TouchControlSettings {
  rotateSensitivity: number; // 0.5 .. 1.8 (default 1.0)
  zoomSensitivity: number; // 0.5 .. 1.8 (default 1.0)
  panSensitivity: number; // 0.5 .. 1.8 (default 1.0)
  inertiaEnabled: boolean; // default true
}

export interface EnvironmentControlsState {
  dayNightPaused: boolean;
  dayNightSpeed: number;
  solarTimeHours: number;
  showClouds: boolean;
  showAtmosphere: boolean;
  showMarkers: boolean;
}

export interface UniversePlanetSpec {
  id: string;
  order: number;
  name: string;
  classification: string;
  archetype: PlanetArchetype;
  unlocked: boolean;
  plannedOperation: string;
  accentHex: string;
  secondaryHex: string;
  orbitRadiusFactor: number;
  orbitAngleDeg: number;
  summary: string;
  defaultParams?: PlanetGenerationParams;
}

export interface PlayerProgress {
  totalScansCompleted: number;
  totalRegionsInspected: number;
  playtimeSeconds: number;
  lastPlayedAtIso: string;
}

export interface SaveDataV1 {
  schemaVersion: 1;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  progress: PlayerProgress;
  /** Reserved namespace for Operation 2+ (Wildlings, Homies, Ecosystems) */
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
  };
}

export interface SaveDataV2 {
  schemaVersion: 2;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  progress: PlayerProgress;
  livingUniverse: Record<string, unknown>;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
  };
}

export interface SaveDataV3 {
  schemaVersion: 3;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  touchControls?: TouchControlSettings;
  progress: PlayerProgress;
  livingUniverse: LivingUniverseState;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
  };
}

export interface SaveDataV4 {
  schemaVersion: 4;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  touchControls: TouchControlSettings;
  progress: PlayerProgress;
  livingUniverse: LivingUniverseState;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
  };
}

export interface SaveDataV5 {
  schemaVersion: 5;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  touchControls: TouchControlSettings;
  progress: PlayerProgress;
  livingUniverse: LivingUniverseState;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
    familyLineagesReady?: boolean;
  };
}

export interface SaveDataV6 {
  schemaVersion: 6;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  touchControls: TouchControlSettings;
  progress: PlayerProgress;
  livingUniverse: LivingUniverseState;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
    familyLineagesReady?: boolean;
    earthRealismEnabled?: boolean;
  };
}

export interface SaveDataV7 {
  schemaVersion: 7;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  touchControls: TouchControlSettings;
  progress: PlayerProgress;
  livingUniverse: LivingUniverseState;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
    familyLineagesReady?: boolean;
    earthRealismEnabled?: boolean;
    livingCivilizationOps8To10?: boolean;
    undergroundConstructionPrepared?: boolean;
  };
}

export interface SaveDataV8 {
  schemaVersion: 8;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  touchControls: TouchControlSettings;
  progress: PlayerProgress;
  livingUniverse: LivingUniverseState;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
    familyLineagesReady?: boolean;
    earthRealismEnabled?: boolean;
    livingCivilizationOps8To10?: boolean;
    undergroundConstructionPrepared?: boolean;
    livingCivilizationOps10To15?: boolean;
  };
}

export interface SaveDataV9 {
  schemaVersion: 9;
  saveId: string;
  createdAtIso: string;
  updatedAtIso: string;
  activePlanetId: string;
  genesisParams: PlanetGenerationParams;
  discoveries: DiscoveryRecord[];
  graphicsPreset: GraphicsPresetId;
  audio: AudioSettings;
  touchControls: TouchControlSettings;
  progress: PlayerProgress;
  livingUniverse: LivingUniverseState;
  futureSystems?: {
    wildlingLineagesCount?: number;
    homieSettlementsCount?: number;
    familyLineagesReady?: boolean;
    earthRealismEnabled?: boolean;
    livingCivilizationOps8To10?: boolean;
    undergroundConstructionPrepared?: boolean;
    livingCivilizationOps10To15?: boolean;
    sixFoundingClansEnabled?: boolean;
    physicalStockpilesEnabled?: boolean;
    threeLayerLearningEnabled?: boolean;
  };
}

export type SaveData = SaveDataV9;
