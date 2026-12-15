import type {
  BiomeType,
  DiscoverableFeature,
  DiscoveryCategory,
  GeoCoordinates,
  PlanetColorIdentity,
  PlanetGenerationParams,
  SurfaceSample,
} from '../types/game';
import type { HabitatSculptEdit } from '../types/livingUniverse';
import type { PlanetaryPhysicsProfile } from '../types/planetary';
import {
  derivePlanetaryPhysicsProfile,
  getPlanetaryTectonicModel,
  type PlanetaryTectonicModel,
} from '../planetary/earthModel';
import { createSeededRng, hashSeedString, SeededNoise3D } from './noise';

export const DEFAULT_GENESIS_COLOR_IDENTITY: PlanetColorIdentity = {
  deepOceanHex: '#0b2d52',
  shallowOceanHex: '#1d7894',
  atmosphereHex: '#5cb8ff',
  atmosphereHorizonHex: '#a8dcff',
  cloudTintHex: '#f4f8ff',
  sunTintHex: '#fff3db',
  landLowHex: '#59914b',
  landForestHex: '#2c6843',
  landAridHex: '#c9a66b',
  landHighlandHex: '#7d8458',
  landMountainHex: '#6c6f78',
  snowHex: '#eef4fa',
};

export const DEFAULT_GENESIS_PARAMS: PlanetGenerationParams = {
  planetId: 'genesis-01',
  name: 'Genesis',
  archetype: 'temperate_genesis',
  seed: 'GENESIS-7429-PRIME',
  radius: 2.2,
  oceanCoverage: 0.04,
  landmassFrequency: 1.25,
  mountainFrequency: 1.15,
  elevationAmplitude: 0.11,
  moistureBias: 0.04,
  polarCapStart: 0.78,
  cloudDensity: 0.68,
  atmosphereIntensity: 1.0,
  axialTiltDeg: 23.44,
  colorIdentity: DEFAULT_GENESIS_COLOR_IDENTITY,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hexToRgb01(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0.5, 0.5, 0.5];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

export function directionToLatLon(nx: number, ny: number, nz: number): GeoCoordinates {
  const len = Math.hypot(nx, ny, nz) || 1;
  const x = nx / len;
  const y = clamp(ny / len, -1, 1);
  const z = nz / len;
  const lat = (Math.asin(y) * 180) / Math.PI;
  const lon = (Math.atan2(x, z) * 180) / Math.PI;
  return {
    lat: Math.round(lat * 100) / 100,
    lon: Math.round(lon * 100) / 100,
  };
}

export function latLonToDirection(lat: number, lon: number): [number, number, number] {
  const phi = (lat * Math.PI) / 180;
  const theta = (lon * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  return [cosPhi * Math.sin(theta), Math.sin(phi), cosPhi * Math.cos(theta)];
}

export function formatCoordinates(coords: GeoCoordinates): string {
  const ns = coords.lat >= 0 ? 'N' : 'S';
  const ew = coords.lon >= 0 ? 'E' : 'W';
  return `${Math.abs(coords.lat).toFixed(1)}°${ns} · ${Math.abs(coords.lon).toFixed(1)}°${ew}`;
}

export function biomeDisplayName(biome: BiomeType): string {
  switch (biome) {
    case 'abyssal_ocean':
      return 'Abyssal Trench';
    case 'deep_ocean':
      return 'Pelagic Ocean';
    case 'coastal_shelf':
      return 'Coastal Shelf';
    case 'shoreline':
      return 'Tidal Shoreline';
    case 'arid_basin':
      return 'Arid Mineral Basin';
    case 'temperate_plains':
      return 'Temperate Plains';
    case 'lush_forest':
      return 'Verdant Canopy';
    case 'highland_steppe':
      return 'Highland Steppe';
    case 'alpine_mountain':
      return 'Alpine Ridge';
    case 'snow_peak':
      return 'Glacial Summit';
    case 'polar_ice':
      return 'Polar Ice Cap';
  }
}

export function categoryDisplayName(category: DiscoveryCategory): string {
  switch (category) {
    case 'geological':
      return 'Geological Formation';
    case 'ancient_structure':
      return 'Ancient Lithic Structure';
    case 'mineral_region':
      return 'Mineral-Rich Basin';
    case 'coastline':
      return 'Coastal Anomaly';
    case 'proto_habitat':
      return 'Proto-Habitat Cradle';
  }
}

interface FeatureBlueprint {
  slotKey: string;
  name: string;
  category: DiscoveryCategory;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Remarkable';
  summary: string;
  fieldNotes: string;
  futureEcologyNote: string;
  scoreSample: (s: SurfaceSample) => number;
}

const GENESIS_FEATURE_BLUEPRINTS: ReadonlyArray<FeatureBlueprint> = [
  {
    slotKey: 'spire_caldera',
    name: 'Aurelia Crown Ridge',
    category: 'geological',
    rarity: 'Rare',
    summary: 'Crystalline uplifted mountain spine shaped by twin continental plates.',
    fieldNotes:
      'Stratified basalt and quartz bands rise sharply above the cloud deck, creating localized thermal updrafts and alpine meltwater channels.',
    futureEcologyNote:
      'High-altitude crags ideal for future winged or climbing Wildling species.',
    scoreSample: (s) =>
      s.isLand ? s.elevation * 2.4 + s.ridgeFactor * 1.4 - Math.abs(s.ny) * 0.35 : -10,
  },
  {
    slotKey: 'verdant_cradle',
    name: 'Emerald Sanctuary Valley',
    category: 'proto_habitat',
    rarity: 'Remarkable',
    summary: 'Sheltered temperate watershed with balanced humidity and fertile alluvial soil.',
    fieldNotes:
      'Persistent mist banks trap solar warmth across rolling emerald plains. Organic soil markers indicate optimal conditions for early macro-flora.',
    futureEcologyNote:
      'Prime cradle for founding Wildling herds and early Homie river settlements.',
    scoreSample: (s) =>
      s.isLand && s.elevation > 0.03 && s.elevation < 0.24
        ? s.habitabilityIndex * 0.04 + s.moisture * 1.4 - s.ridgeFactor * 0.6
        : -10,
  },
  {
    slotKey: 'prism_coast',
    name: 'Solstice Atoll Arch',
    category: 'coastline',
    rarity: 'Uncommon',
    summary: 'Curving tidal barrier peninsula enclosing luminous shallow turquoise lagoons.',
    fieldNotes:
      'Gentle coastal shelves absorb wave energy while mineral-rich tidal pools cycle warm equatorial currents into calm brackish nurseries.',
    futureEcologyNote:
      'Promising tidal incubator for amphibious Wildlings and coastal foraging.',
    scoreSample: (s) => {
      const shoreCloseness = 1 - Math.min(1, Math.abs(s.elevation - 0.015) / 0.045);
      return shoreCloseness * 2.4 + (1 - Math.abs(s.ny)) * 0.8 + s.moisture * 0.5;
    },
  },
  {
    slotKey: 'ochre_vein',
    name: 'Saffron Meridian Basin',
    category: 'mineral_region',
    rarity: 'Rare',
    summary: 'Exposed evaporite plateau laced with copper-silicate and magnetite strata.',
    fieldNotes:
      'Orbital spectrometry detects layered iron-oxide terraces and conductive quartz veins formed when an ancient inland sea receded.',
    futureEcologyNote:
      'Valuable mineral reserve for future Homie toolmaking and desert-adapted Wildlings.',
    scoreSample: (s) =>
      s.isLand && s.elevation > 0.05
        ? s.mineralIndex * 0.035 + (1 - s.moisture) * 1.3 - Math.abs(s.ny) * 0.5
        : -10,
  },
  {
    slotKey: 'monolith_ring',
    name: 'Sunken Basalt Ring',
    category: 'ancient_structure',
    rarity: 'Remarkable',
    summary: 'Concentric hexagonal stone terraces aligned with the planet’s magnetic axis.',
    fieldNotes:
      'Whether sculpted by resonant tectonic harmonics or an older forgotten epoch, these precision-fractured basalt rings radiate faint geomagnetic anomalies.',
    futureEcologyNote:
      'High cultural intrigue site for future Homie exploration and lore discovery.',
    scoreSample: (s) =>
      s.isLand && s.elevation > 0.12 && s.elevation < 0.42
        ? s.ridgeFactor * 1.1 + s.mineralIndex * 0.02 + (1 - Math.abs(s.ny)) * 0.4
        : -10,
  },
  {
    slotKey: 'boreal_fjord',
    name: 'Cryo-Glass Fjord',
    category: 'coastline',
    rarity: 'Uncommon',
    summary: 'Glacially carved high-latitude inlet bordered by terraced ice shelves.',
    fieldNotes:
      'Sub-glacial freshwater plumes mix with cold ocean currents, oxygenating deep coastal canyons beneath translucent pack ice.',
    futureEcologyNote:
      'Cold-water sanctuary suited for insulated polar Wildling adaptations.',
    scoreSample: (s) => {
      const latBand = 1 - Math.min(1, Math.abs(Math.abs(s.ny) - 0.72) / 0.18);
      const coastFit = 1 - Math.min(1, Math.abs(s.elevation - 0.02) / 0.09);
      return latBand * 2.0 + coastFit * 1.4;
    },
  },
  {
    slotKey: 'canopy_mesa',
    name: 'Highland Cloud Terraces',
    category: 'proto_habitat',
    rarity: 'Common',
    summary: 'Elevated mist-fed plateaus shielded from coastal storms by mountain ridges.',
    fieldNotes:
      'Steady orographic rainfall sustains mossy stepped plateaus with mild diurnal swings and abundant freshwater springs.',
    futureEcologyNote:
      'Isolated upland niche that encourages unique endemic Wildling mutations.',
    scoreSample: (s) =>
      s.isLand && s.elevation > 0.16 && s.elevation < 0.38
        ? s.moisture * 1.6 + s.habitabilityIndex * 0.025
        : -10,
  },
  {
    slotKey: 'tectonic_scar',
    name: 'Obsidian Rift Trench',
    category: 'geological',
    rarity: 'Rare',
    summary: 'Active hydrothermal rift zone venting mineral plumes along a deep seabed fault.',
    fieldNotes:
      'Subsurface thermal gradients warm the surrounding abyssal waters, seeding rich sulfur and iron precipitates along a jagged volcanic ridge.',
    futureEcologyNote:
      'Chemosynthetic hotspot where extremophile aquatic lineages may first awaken.',
    scoreSample: (s) =>
      !s.isLand && s.elevation < -0.08
        ? s.ridgeFactor * 1.6 + s.mineralIndex * 0.025 + Math.abs(s.elevation) * 1.1
        : -10,
  },
];

export class ProceduralPlanetGenerator {
  public readonly params: PlanetGenerationParams;
  private readonly continentNoise: SeededNoise3D;
  private readonly ridgeNoise: SeededNoise3D;
  private readonly moistureNoise: SeededNoise3D;
  private readonly detailNoise: SeededNoise3D;
  private readonly mineralNoise: SeededNoise3D;
  private readonly physicsProfile: PlanetaryPhysicsProfile;
  private readonly tectonicModel: PlanetaryTectonicModel;
  private readonly palette: {
    deepOcean: [number, number, number];
    shallowOcean: [number, number, number];
    sand: [number, number, number];
    low: [number, number, number];
    forest: [number, number, number];
    arid: [number, number, number];
    highland: [number, number, number];
    mountain: [number, number, number];
    snow: [number, number, number];
  };
  private cachedFeatures: DiscoverableFeature[] | null = null;
  private sculptFieldEntries: Array<{
    dirX: number;
    dirY: number;
    dirZ: number;
    cosRadius: number;
    radiusRad: number;
    elevationDelta: number;
    moistureDelta: number;
    floraDelta: number;
  }> = [];

  constructor(params: PlanetGenerationParams) {
    this.params = { ...params, colorIdentity: { ...params.colorIdentity } };
    const baseHash = hashSeedString(`${params.planetId}:${params.seed}`);
    this.continentNoise = new SeededNoise3D(baseHash ^ 0x1a2b3c4d);
    this.ridgeNoise = new SeededNoise3D(baseHash ^ 0x5e6f7a8b);
    this.moistureNoise = new SeededNoise3D(baseHash ^ 0x9c0d1e2f);
    this.detailNoise = new SeededNoise3D(baseHash ^ 0x3b4c5d6e);
    this.mineralNoise = new SeededNoise3D(baseHash ^ 0x7f8a9b0c);
    this.physicsProfile = derivePlanetaryPhysicsProfile(this.params);
    this.tectonicModel = getPlanetaryTectonicModel(this.params.planetId, this.params.seed);

    const c = params.colorIdentity;
    this.palette = {
      deepOcean: hexToRgb01(c.deepOceanHex),
      shallowOcean: hexToRgb01(c.shallowOceanHex),
      sand: [0.84, 0.77, 0.59],
      low: hexToRgb01(c.landLowHex),
      forest: hexToRgb01(c.landForestHex),
      arid: hexToRgb01(c.landAridHex),
      highland: hexToRgb01(c.landHighlandHex),
      mountain: hexToRgb01(c.landMountainHex),
      snow: hexToRgb01(c.snowHex),
    };
  }

  public getPhysicsProfile(): PlanetaryPhysicsProfile {
    return this.physicsProfile;
  }

  public getTectonicModel(): PlanetaryTectonicModel {
    return this.tectonicModel;
  }

  /**
   * Registers local curved-sphere habitat sculpt edits so terrain mesh vertices,
   * simulation navigation, and actor surface seating share the exact same elevation & moisture field.
   */
  public setHabitatSculptEdits(edits: readonly HabitatSculptEdit[] | undefined): void {
    if (!edits || edits.length === 0) {
      this.sculptFieldEntries = [];
      return;
    }
    this.sculptFieldEntries = edits.map((e) => {
      const [dx, dy, dz] = latLonToDirection(e.coords.lat, e.coords.lon);
      const radiusRad = (Math.max(0.5, e.radiusDeg) * Math.PI) / 180;
      return {
        dirX: dx,
        dirY: dy,
        dirZ: dz,
        cosRadius: Math.cos(radiusRad),
        radiusRad,
        elevationDelta: e.elevationDelta,
        moistureDelta: e.moistureDelta,
        floraDelta: e.floraDelta,
      };
    });
  }

  /**
   * Samples deterministic elevation, climate, biome, habitability, and vertex color at lat/lon degrees.
   */
  public sampleAtLatLon(lat: number, lon: number): SurfaceSample {
    const [dx, dy, dz] = latLonToDirection(lat, lon);
    return this.sampleDirection(dx, dy, dz);
  }

  /**
   * Samples deterministic elevation, climate, biome, habitability, and vertex color at any unit sphere direction.
   */
  public sampleDirection(dx: number, dy: number, dz: number): SurfaceSample {
    const len = Math.hypot(dx, dy, dz) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const nz = dz / len;

    const p = this.params;
    const f = p.landmassFrequency;

    // Domain warp for organic coastlines and curved tectonic peninsulas
    const warpX = this.detailNoise.fbm3D(nx * 2.1, ny * 2.1, nz * 2.1, 3) * 0.28;
    const warpY = this.detailNoise.fbm3D(nx * 2.1 + 7.3, ny * 2.1 - 3.1, nz * 2.1 + 2.4, 3) * 0.28;
    const warpZ = this.detailNoise.fbm3D(nx * 2.1 - 4.2, ny * 2.1 + 5.7, nz * 2.1 - 1.9, 3) * 0.28;

    const wx = (nx + warpX) * f;
    const wy = (ny + warpY) * f;
    const wz = (nz + warpZ) * f;

    // Macro continental shelf
    const continent = this.continentNoise.fbm3D(wx, wy, wz, 5, 2.08, 0.5);
    // Archipelago island clusters
    const islands = this.detailNoise.fbm3D(nx * f * 3.4, ny * f * 3.4, nz * f * 3.4, 3, 2.1, 0.48) * 0.16;

    // Tectonic mountain chains concentrated along continental interiors
    const rawRidge = this.ridgeNoise.ridged3D(
      (nx + warpX * 0.5) * p.mountainFrequency * 2.35,
      (ny + warpY * 0.5) * p.mountainFrequency * 2.35,
      (nz + warpZ * 0.5) * p.mountainFrequency * 2.35,
      4,
      2.15,
      0.52,
    );

    // Deterministic tectonic plate coupling (coherent continents, orogeny belts, subduction trenches)
    const tec = this.tectonicModel.sampleDirection(nx, ny, nz);

    const baseHeight =
      continent * 0.68 + tec.tectonicElevationDelta * 0.34 + islands - p.oceanCoverage;
    const landMask = smoothstep(-0.04, 0.22, baseHeight);
    const tectonicOrogenyBoost = tec.orogenyFactor * 0.2 * (0.45 + rawRidge * 0.55);
    const tectonicTrenchCut = !(baseHeight > 0.06) ? -tec.trenchFactor * 0.2 : 0;
    const mountainLift =
      (Math.pow(rawRidge, 1.55) * 0.42 + tectonicOrogenyBoost) *
      landMask *
      clamp(p.mountainFrequency, 0.4, 1.8);
    const microRelief = this.detailNoise.noise3D(nx * 11.5, ny * 11.5, nz * 11.5) * 0.025 * landMask;

    let sculptElevDelta = 0;
    let sculptMoistDelta = 0;
    if (this.sculptFieldEntries.length > 0) {
      for (let i = 0; i < this.sculptFieldEntries.length; i++) {
        const entry = this.sculptFieldEntries[i];
        const dot = nx * entry.dirX + ny * entry.dirY + nz * entry.dirZ;
        if (dot <= entry.cosRadius) continue;
        const ang = Math.acos(clamp(dot, -1, 1));
        const u = clamp(1 - ang / entry.radiusRad, 0, 1);
        const w = u * u * (3 - 2 * u);
        sculptElevDelta += entry.elevationDelta * w;
        sculptMoistDelta += entry.moistureDelta * w;
      }
      sculptElevDelta = clamp(sculptElevDelta, -0.18, 0.22);
      sculptMoistDelta = clamp(sculptMoistDelta, -0.35, 0.45);
    }

    const elevation = clamp(
      baseHeight + mountainLift + tectonicTrenchCut + microRelief + sculptElevDelta,
      -0.75,
      0.95,
    );
    const isLand = elevation >= 0;

    // Latitude climate & moisture
    const absLat = Math.abs(ny);
    const moistureRaw =
      this.moistureNoise.fbm3D(nx * 2.1 + 14.2, ny * 2.1 - 9.4, nz * 2.1 + 6.1, 4) * 0.5 +
      0.5 +
      p.moistureBias +
      sculptMoistDelta -
      Math.max(0, elevation - 0.28) * 0.45;
    const moisture = clamp(moistureRaw, 0, 1);

    // Realistic surface temperature in Celsius
    const solarLatFactor = 1 - Math.pow(absLat, 1.55);
    const altitudeCooling = isLand ? elevation * 34 : 0;
    const temperatureC =
      Math.round((-24 + solarLatFactor * 58 - altitudeCooling + (moisture - 0.5) * 4) * 10) / 10;

    // Mineral richness concentrates along tectonic boundaries, ridges, arid basins, and deep trenches
    const mineralNoiseVal =
      this.mineralNoise.fbm3D(nx * 4.2, ny * 4.2, nz * 4.2, 3) * 0.5 + 0.5;
    const mineralRaw =
      mineralNoiseVal * 48 +
      rawRidge * 30 +
      tec.boundaryProximity * 14 +
      tec.volcanicPotential * 8 +
      (isLand && moisture < 0.42 ? 15 : 0) +
      (!isLand && elevation < -0.18 ? 14 : 0);
    const mineralIndex = Math.round(clamp(mineralRaw, 8, 99));

    // Biome classification & stylized-realistic vertex color blending
    let biome: BiomeType;
    let color: [number, number, number];

    const polarThreshold = p.polarCapStart - (moisture - 0.5) * 0.06;
    const isPolarIce = absLat > polarThreshold + (isLand ? -0.04 : 0.06);

    if (isPolarIce) {
      biome = 'polar_ice';
      color = mixRgb(this.palette.snow, [0.79, 0.89, 0.96], smoothstep(polarThreshold, 1.0, absLat) * 0.4);
    } else if (!isLand) {
      if (elevation < -0.26) {
        biome = 'abyssal_ocean';
        color = mixRgb([0.03, 0.11, 0.24], this.palette.deepOcean, smoothstep(-0.65, -0.26, elevation));
      } else if (elevation < -0.07) {
        biome = 'deep_ocean';
        color = mixRgb(this.palette.deepOcean, this.palette.shallowOcean, smoothstep(-0.26, -0.07, elevation) * 0.55);
      } else {
        biome = 'coastal_shelf';
        color = mixRgb(this.palette.deepOcean, this.palette.shallowOcean, 0.55 + smoothstep(-0.07, 0.0, elevation) * 0.45);
      }
    } else if (elevation < 0.024) {
      biome = 'shoreline';
      color = mixRgb(this.palette.sand, this.palette.low, smoothstep(0.008, 0.024, elevation) * 0.4);
    } else if (elevation > 0.52 || (elevation > 0.42 && absLat > 0.58)) {
      biome = 'snow_peak';
      color = mixRgb(this.palette.mountain, this.palette.snow, smoothstep(0.44, 0.58, elevation));
    } else if (elevation > 0.31) {
      biome = 'alpine_mountain';
      color = mixRgb(this.palette.highland, this.palette.mountain, smoothstep(0.3, 0.46, elevation));
    } else if (elevation > 0.2) {
      biome = 'highland_steppe';
      const wetTint = mixRgb(this.palette.arid, this.palette.highland, smoothstep(0.22, 0.72, moisture));
      color = mixRgb(wetTint, this.palette.mountain, smoothstep(0.24, 0.32, elevation) * 0.38);
    } else if (moisture < 0.36 && absLat < 0.55) {
      biome = 'arid_basin';
      color = mixRgb(this.palette.arid, [0.76, 0.53, 0.34], smoothstep(0.36, 0.12, moisture) * 0.45);
    } else if (moisture > 0.56) {
      biome = 'lush_forest';
      color = mixRgb(this.palette.low, this.palette.forest, smoothstep(0.52, 0.82, moisture));
    } else {
      biome = 'temperate_plains';
      color = mixRgb(this.palette.arid, this.palette.low, smoothstep(0.32, 0.56, moisture));
    }

    // Subtle organic tonal variation so continents never look flat
    const microShade = 0.94 + (this.detailNoise.noise3D(nx * 18, ny * 18, nz * 18) * 0.5 + 0.5) * 0.12;
    color = [
      clamp(color[0] * microShade, 0, 1),
      clamp(color[1] * microShade, 0, 1),
      clamp(color[2] * microShade, 0, 1),
    ];

    // Habitability index for future Wildling / Homie ecosystem simulation
    const tempScore = 1 - clamp(Math.abs(temperatureC - 17) / 42, 0, 1);
    const moistureScore = 1 - clamp(Math.abs(moisture - 0.62) / 0.65, 0, 1);
    const elevationScore = isLand
      ? 1 - clamp(Math.max(0, elevation - 0.24) / 0.45, 0, 1)
      : elevation > -0.1
        ? 0.65
        : 0.32;
    const habitabilityIndex = Math.round(
      clamp((tempScore * 0.44 + moistureScore * 0.32 + elevationScore * 0.24) * 100, 5, 99),
    );

    return {
      nx,
      ny,
      nz,
      coords: directionToLatLon(nx, ny, nz),
      elevation,
      ridgeFactor: rawRidge,
      moisture,
      temperatureC,
      mineralIndex,
      habitabilityIndex,
      biome,
      isLand,
      color,
    };
  }

  public elevationToMeters(elevation: number): number {
    return Math.round(elevation * 8400);
  }

  /**
   * Deterministically locates 8 rich discoverable features on terrain that authentically matches each feature's identity.
   */
  public generateDiscoverableFeatures(): DiscoverableFeature[] {
    if (this.cachedFeatures) {
      return this.cachedFeatures;
    }

    // Generate 420 evenly distributed Fibonacci sphere candidate points (seeded slight rotation)
    const rng = createSeededRng(`${this.params.planetId}:${this.params.seed}:features`);
    const yawOffset = rng() * Math.PI * 2;
    const candidateCount = 420;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const samples: SurfaceSample[] = [];

    for (let i = 0; i < candidateCount; i++) {
      const y = 1 - (i / (candidateCount - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i + yawOffset;
      const x = Math.cos(theta) * radiusAtY;
      const z = Math.sin(theta) * radiusAtY;
      samples.push(this.sampleDirection(x, y, z));
    }

    const chosenDirs: Array<[number, number, number]> = [];
    const features: DiscoverableFeature[] = [];
    const seedSlug = hashSeedString(this.params.seed).toString(36).toUpperCase().slice(0, 6);

    for (const bp of GENESIS_FEATURE_BLUEPRINTS) {
      let bestSample = samples[0];
      let bestScore = -Infinity;

      for (const s of samples) {
        // Keep features geographically spread around the globe (angular separation >= ~32 deg)
        let tooClose = false;
        for (const prev of chosenDirs) {
          const dot = s.nx * prev[0] + s.ny * prev[1] + s.nz * prev[2];
          if (dot > 0.84) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        const score = bp.scoreSample(s);
        if (score > bestScore) {
          bestScore = score;
          bestSample = s;
        }
      }

      chosenDirs.push([bestSample.nx, bestSample.ny, bestSample.nz]);
      features.push({
        id: `MV-${this.params.planetId.toUpperCase()}-${seedSlug}-${bp.slotKey.toUpperCase()}`,
        slotKey: bp.slotKey,
        planetId: this.params.planetId,
        name: bp.name,
        category: bp.category,
        summary: bp.summary,
        fieldNotes: bp.fieldNotes,
        futureEcologyNote: bp.futureEcologyNote,
        coords: bestSample.coords,
        direction: [bestSample.nx, bestSample.ny, bestSample.nz],
        elevationMeters: this.elevationToMeters(bestSample.elevation),
        biome: bestSample.biome,
        habitabilityIndex: bestSample.habitabilityIndex,
        mineralIndex: bestSample.mineralIndex,
        temperatureC: bestSample.temperatureC,
        rarity: bp.rarity,
      });
    }

    this.cachedFeatures = features;
    return features;
  }

  /**
   * Finds the nearest discoverable feature within an angular threshold (in radians).
   */
  public findNearbyFeature(
    direction: [number, number, number],
    maxAngleRad = 0.22,
  ): DiscoverableFeature | null {
    const features = this.generateDiscoverableFeatures();
    const minDot = Math.cos(maxAngleRad);
    let best: DiscoverableFeature | null = null;
    let bestDot = minDot;

    for (const f of features) {
      const dot =
        direction[0] * f.direction[0] +
        direction[1] * f.direction[1] +
        direction[2] * f.direction[2];
      if (dot > bestDot) {
        bestDot = dot;
        best = f;
      }
    }
    return best;
  }

  /** Computes macro statistics across the planet for universe overview & diagnostics */
  public computePlanetaryMetrics(): {
    landPercent: number;
    oceanPercent: number;
    avgHabitability: number;
    avgTempC: number;
  } {
    const count = 240;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    let land = 0;
    let habSum = 0;
    let tempSum = 0;

    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const s = this.sampleDirection(Math.cos(theta) * r, y, Math.sin(theta) * r);
      if (s.isLand) land++;
      habSum += s.habitabilityIndex;
      tempSum += s.temperatureC;
    }

    const landPercent = Math.round((land / count) * 100);
    return {
      landPercent,
      oceanPercent: 100 - landPercent,
      avgHabitability: Math.round(habSum / count),
      avgTempC: Math.round((tempSum / count) * 10) / 10,
    };
  }
}

export function generateRegionName(sample: SurfaceSample): string {
  const hemisphere = sample.coords.lat >= 28 ? 'Northern' : sample.coords.lat <= -28 ? 'Southern' : 'Equatorial';
  return `${hemisphere} ${biomeDisplayName(sample.biome)}`;
}
