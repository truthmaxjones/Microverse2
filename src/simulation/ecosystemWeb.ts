import { SeededRNG } from '../procedural/noise';
import { ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import type { BiomeType, GeoCoordinates } from '../types/game';
import type {
  EcologicalEventRecord,
  FoodWebState,
  FunctionalSpeciesId,
  HabitatIntervention,
  HabitatInterventionKind,
  HabitatSculptEdit,
  RemoteRegionalPopulation,
  SpeciesPopulationSummary,
  SpeciesTraitTrendSnapshot,
  TrophicRole,
  WildlingIndividual,
  WorldEnvironmentSimState,
} from '../types/livingUniverse';
import {
  SPECIES_GENETIC_SPECS,
  buildSpeciesTraitTrendSnapshot,
  computePopulationGeneticDiversity,
} from './geneticsEngine';
import { evaluateLocalSculptField } from './habitatSculpting';
import { angularDistanceDeg, evaluateRegionalClimate } from './weatherAndSurface';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const SPECIES_ECOLOGY_META: Record<
  FunctionalSpeciesId,
  {
    trophicRole: TrophicRole;
    activeCarryingCapacity: number;
    preferredBiomes: BiomeType[];
    requiresWater: boolean;
    requiresLand: boolean;
  }
> = {
  forest_stalker: {
    trophicRole: 'predator',
    activeCarryingCapacity: 6,
    preferredBiomes: ['lush_forest', 'temperate_plains', 'highland_steppe'],
    requiresWater: false,
    requiresLand: true,
  },
  prismwing: {
    trophicRole: 'omnivore_pollinator',
    activeCarryingCapacity: 6,
    preferredBiomes: ['lush_forest', 'highland_steppe', 'temperate_plains', 'alpine_mountain'],
    requiresWater: false,
    requiresLand: true,
  },
  opalfin: {
    trophicRole: 'aquatic_forager',
    activeCarryingCapacity: 6,
    preferredBiomes: ['coastal_shelf', 'deep_ocean'],
    requiresWater: true,
    requiresLand: false,
  },
  dewhopper: {
    trophicRole: 'amphibious_insectivore',
    activeCarryingCapacity: 6,
    preferredBiomes: ['shoreline', 'lush_forest', 'coastal_shelf', 'temperate_plains'],
    requiresWater: false,
    requiresLand: false,
  },
  emerald_runner: {
    trophicRole: 'agile_reptilian_mesopredator',
    activeCarryingCapacity: 6,
    preferredBiomes: ['highland_steppe', 'lush_forest', 'temperate_plains', 'arid_basin'],
    requiresWater: false,
    requiresLand: true,
  },
  obsidian_shellback: {
    trophicRole: 'armored_reptilian_forager',
    activeCarryingCapacity: 5,
    preferredBiomes: ['highland_steppe', 'arid_basin', 'alpine_mountain', 'temperate_plains'],
    requiresWater: false,
    requiresLand: true,
  },
  jewelback: {
    trophicRole: 'chitinous_decomposer_pollinator',
    activeCarryingCapacity: 6,
    preferredBiomes: ['lush_forest', 'temperate_plains', 'shoreline', 'highland_steppe'],
    requiresWater: false,
    requiresLand: true,
  },
  glimmerdart: {
    trophicRole: 'aerial_insect_predator_pollinator',
    activeCarryingCapacity: 6,
    preferredBiomes: ['shoreline', 'lush_forest', 'temperate_plains', 'coastal_shelf'],
    requiresWater: false,
    requiresLand: false,
  },
};

export const ALL_FUNCTIONAL_SPECIES: FunctionalSpeciesId[] = [
  'forest_stalker',
  'prismwing',
  'opalfin',
  'dewhopper',
  'emerald_runner',
  'obsidian_shellback',
  'jewelback',
  'glimmerdart',
];

export class SpatialWildlingGrid {
  private readonly cellSizeDeg: number;
  private readonly buckets = new Map<string, WildlingIndividual[]>();

  constructor(wildlings: WildlingIndividual[], cellSizeDeg = 18) {
    this.cellSizeDeg = cellSizeDeg;
    for (const w of wildlings) {
      const key = this.cellKey(w.coords.lat, w.coords.lon);
      const list = this.buckets.get(key);
      if (list) list.push(w);
      else this.buckets.set(key, [w]);
    }
  }

  private latBucket(lat: number): number {
    return Math.floor((lat + 90) / this.cellSizeDeg);
  }

  private lonBucket(lon: number): number {
    const count = Math.ceil(360 / this.cellSizeDeg);
    const wrapped = (((lon + 180) % 360) + 360) % 360;
    return Math.floor(wrapped / this.cellSizeDeg) % count;
  }

  private cellKey(lat: number, lon: number): string {
    return `${this.latBucket(lat)}:${this.lonBucket(lon)}`;
  }

  queryRadius(coords: GeoCoordinates, radiusDeg: number, excludeId?: string): WildlingIndividual[] {
    const lonCount = Math.ceil(360 / this.cellSizeDeg);
    const cellSpan = Math.max(1, Math.ceil(radiusDeg / this.cellSizeDeg));
    const centerLatB = this.latBucket(coords.lat);
    const centerLonB = this.lonBucket(coords.lon);
    const results: WildlingIndividual[] = [];

    for (let dLat = -cellSpan; dLat <= cellSpan; dLat++) {
      const lb = centerLatB + dLat;
      if (lb < 0 || lb > Math.ceil(180 / this.cellSizeDeg)) continue;
      for (let dLon = -cellSpan; dLon <= cellSpan; dLon++) {
        const mb = (((centerLonB + dLon) % lonCount) + lonCount) % lonCount;
        const bucket = this.buckets.get(`${lb}:${mb}`);
        if (!bucket) continue;
        for (const w of bucket) {
          if (excludeId && w.id === excludeId) continue;
          if (angularDistanceDeg(coords, w.coords) <= radiusDeg) {
            results.push(w);
          }
        }
      }
    }
    return results;
  }
}

export function evaluateHabitatSuitability(
  planet: ProceduralPlanetGenerator,
  coords: GeoCoordinates,
  speciesId: FunctionalSpeciesId,
  interventions: HabitatIntervention[],
  sculptEdits?: readonly HabitatSculptEdit[],
): { score: number; suitable: boolean; reason: string; biome: BiomeType } {
  const sample = planet.sampleAtLatLon(coords.lat, coords.lon);
  const sculpt = evaluateLocalSculptField(coords, sculptEdits);
  const effectiveMoisture = clamp(sample.moisture + sculpt.moistureDelta, 0, 1);
  let score = 40;

  if (speciesId === 'opalfin') {
    if (sample.isLand || sample.elevation > -0.008) {
      return {
        score: 0,
        suitable: false,
        reason: 'Opalfin require submerged coastal or pelagic ocean water.',
        biome: sample.biome,
      };
    }
    score = sample.biome === 'coastal_shelf' ? 88 : sample.biome === 'deep_ocean' ? 76 : 55;
    if (sample.temperatureC < 0) score -= 24;
  } else if (speciesId === 'dewhopper') {
    if (
      sample.biome === 'abyssal_ocean' ||
      sample.biome === 'deep_ocean' ||
      sample.biome === 'polar_ice' ||
      sample.biome === 'snow_peak'
    ) {
      return {
        score: 12,
        suitable: false,
        reason: 'Dewhoppers require moist shorelines, wetlands, or shallow coastal fringes.',
        biome: sample.biome,
      };
    }
    score =
      sample.biome === 'shoreline'
        ? 90
        : sample.biome === 'coastal_shelf'
          ? 76
          : sample.biome === 'lush_forest'
            ? 72
            : sample.biome === 'arid_basin'
              ? 24
              : 56;
    score += Math.round((effectiveMoisture - 0.5) * 34);
    if (sculpt.hasPoolOrWetland) score += 18;
    if (sculpt.hasLogShelter) score += 8;
    score += Math.round(sculpt.floraDelta * 10);
  } else if (speciesId === 'prismwing') {
    if (!sample.isLand) {
      return {
        score: 18,
        suitable: false,
        reason: 'Prismwings require terrestrial canopy trees or highland perches to nest and rest.',
        biome: sample.biome,
      };
    }
    score =
      sample.biome === 'lush_forest'
        ? 90
        : sample.biome === 'highland_steppe'
          ? 82
          : sample.biome === 'temperate_plains'
            ? 74
            : sample.biome === 'alpine_mountain'
              ? 66
              : 44;
    score += Math.round(sculpt.floraDelta * 22 + sculpt.pollinatorBonus * 14);
    if (sculpt.hasNestPerch) score += 14;
  } else if (speciesId === 'emerald_runner') {
    if (!sample.isLand || sample.biome === 'polar_ice' || sample.biome === 'snow_peak') {
      return {
        score: 4,
        suitable: false,
        reason: 'Emerald Runners require warm, sunlit rocky outcrops, canopy edges, or upland slopes.',
        biome: sample.biome,
      };
    }
    score =
      sample.biome === 'highland_steppe'
        ? 86
        : sample.biome === 'lush_forest'
          ? 82
          : sample.biome === 'temperate_plains'
            ? 76
            : sample.biome === 'arid_basin'
              ? 72
              : 50;
    if (sample.temperatureC > 16) score += 6;
    if (sample.temperatureC < 6) score -= 18;
    score += Math.round(sculpt.baskingBonus * 22 + sculpt.shelterBonus * 10 + sculpt.pollinatorBonus * 8);
    if (sculpt.hasRockBask || sculpt.hasNestPerch) score += 10;
  } else if (speciesId === 'obsidian_shellback') {
    if (!sample.isLand || sample.biome === 'polar_ice' || sample.biome === 'snow_peak') {
      return {
        score: 4,
        suitable: false,
        reason: 'Obsidian Shellbacks require rocky volcanic terraces, highland steppes, or sunlit basins.',
        biome: sample.biome,
      };
    }
    score =
      sample.biome === 'highland_steppe'
        ? 90
        : sample.biome === 'arid_basin'
          ? 84
          : sample.biome === 'alpine_mountain'
            ? 76
            : sample.biome === 'temperate_plains'
              ? 72
              : 54;
    score += Math.round(sculpt.baskingBonus * 20 + sculpt.shelterBonus * 12 + sculpt.elevationDelta * 45);
    if (sculpt.hasRockBask) score += 12;
  } else if (speciesId === 'jewelback') {
    if (!sample.isLand || sample.biome === 'polar_ice' || sample.biome === 'snow_peak') {
      return {
        score: 6,
        suitable: false,
        reason: 'Jewelbacks thrive in woodland floors, fallen timber, and flowering meadows.',
        biome: sample.biome,
      };
    }
    score =
      sample.biome === 'lush_forest'
        ? 90
        : sample.biome === 'temperate_plains'
          ? 80
          : sample.biome === 'shoreline'
            ? 72
            : sample.biome === 'highland_steppe'
              ? 64
              : 42;
    score += Math.round(sculpt.floraDelta * 22 + sculpt.shelterBonus * 16 + sculpt.pollinatorBonus * 14);
    if (sculpt.hasLogShelter) score += 16;
  } else if (speciesId === 'glimmerdart') {
    if (
      sample.biome === 'abyssal_ocean' ||
      sample.biome === 'deep_ocean' ||
      sample.biome === 'polar_ice' ||
      sample.biome === 'snow_peak'
    ) {
      return {
        score: 10,
        suitable: false,
        reason: 'Glimmerdarts need freshwater pools, reedy shorelines, and flowering meadows for aerial hunting.',
        biome: sample.biome,
      };
    }
    score =
      sample.biome === 'shoreline'
        ? 90
        : sample.biome === 'lush_forest'
          ? 78
          : sample.biome === 'temperate_plains'
            ? 72
            : sample.biome === 'coastal_shelf'
              ? 62
              : 42;
    score += Math.round((effectiveMoisture - 0.45) * 26 + sculpt.pollinatorBonus * 18);
    if (sculpt.hasPoolOrWetland) score += 18;
    if (sculpt.hasNestPerch) score += 10;
  } else {
    // forest_stalker
    if (!sample.isLand) {
      return {
        score: 0,
        suitable: false,
        reason: 'Forest Stalkers are terrestrial predators requiring solid woodland or steppe terrain.',
        biome: sample.biome,
      };
    }
    score =
      sample.biome === 'lush_forest'
        ? 90
        : sample.biome === 'temperate_plains'
          ? 80
          : sample.biome === 'highland_steppe'
            ? 72
            : 46;
    score += Math.round(sculpt.floraDelta * 16 + sculpt.shelterBonus * 12);
    if (sculpt.hasPoolOrWetland) score += 6;
  }

  for (const h of interventions) {
    if (angularDistanceDeg(coords, h.coords) <= h.radiusDeg) {
      if (h.kind === 'freshwater_spring' && speciesId !== 'opalfin') score += 12;
      if (
        h.kind === 'flowering_grove' &&
        (speciesId === 'prismwing' ||
          speciesId === 'forest_stalker' ||
          speciesId === 'jewelback' ||
          speciesId === 'glimmerdart')
      ) {
        score += 14;
      }
      if (h.kind === 'habitat_shelter' && speciesId !== 'opalfin') score += 10;
      if (h.kind === 'sanctuary_zone') score += 12;
    }
  }

  const finalScore = Math.round(clamp(score, 0, 100));
  const suitable = finalScore >= 48;
  return {
    score: finalScore,
    suitable,
    reason: suitable
      ? `${SPECIES_GENETIC_SPECS[speciesId].speciesName} thrive in ${sample.biome.replace(/_/g, ' ')} (${finalScore}% suitability).`
      : `${sample.biome.replace(/_/g, ' ')} provides marginal conditions (${finalScore}% suitability) for ${SPECIES_GENETIC_SPECS[speciesId].speciesName}.`,
    biome: sample.biome,
  };
}

export function createRemotePopulations(
  planet: ProceduralPlanetGenerator,
): RemoteRegionalPopulation[] {
  const rng = new SeededRNG(`${planet.params.seed}-remote-populations-v4`);
  const regionConfigs: Array<{
    id: string;
    regionName: string;
    speciesId: FunctionalSpeciesId;
    biomes: BiomeType[];
    baseCount: number;
    capacity: number;
  }> = [
    {
      id: 'remote-stalker-north',
      regionName: 'Northern Timberlands',
      speciesId: 'forest_stalker',
      biomes: ['lush_forest', 'temperate_plains'],
      baseCount: 18,
      capacity: 32,
    },
    {
      id: 'remote-prismwing-ridge',
      regionName: 'Emerald Sky-Canopy',
      speciesId: 'prismwing',
      biomes: ['lush_forest', 'highland_steppe', 'alpine_mountain'],
      baseCount: 42,
      capacity: 75,
    },
    {
      id: 'remote-opalfin-current',
      regionName: 'Sapphire Pelagic Shelf',
      speciesId: 'opalfin',
      biomes: ['coastal_shelf', 'deep_ocean'],
      baseCount: 86,
      capacity: 140,
    },
    {
      id: 'remote-dewhopper-marsh',
      regionName: 'Tidal Reed Deltas',
      speciesId: 'dewhopper',
      biomes: ['shoreline', 'lush_forest', 'coastal_shelf'],
      baseCount: 54,
      capacity: 95,
    },
    {
      id: 'remote-runner-sunrock',
      regionName: 'Sunlit Basalt Escarpments',
      speciesId: 'emerald_runner',
      biomes: ['highland_steppe', 'lush_forest', 'arid_basin'],
      baseCount: 46,
      capacity: 84,
    },
    {
      id: 'remote-shellback-terrace',
      regionName: 'Obsidian Highland Terraces',
      speciesId: 'obsidian_shellback',
      biomes: ['highland_steppe', 'arid_basin', 'alpine_mountain'],
      baseCount: 24,
      capacity: 46,
    },
    {
      id: 'remote-jewelback-understory',
      regionName: 'Mossy Fallen-Timber Valleys',
      speciesId: 'jewelback',
      biomes: ['lush_forest', 'temperate_plains'],
      baseCount: 112,
      capacity: 190,
    },
    {
      id: 'remote-glimmerdart-fen',
      regionName: 'Gossamer Marsh Channels',
      speciesId: 'glimmerdart',
      biomes: ['shoreline', 'lush_forest', 'temperate_plains'],
      baseCount: 94,
      capacity: 165,
    },
  ];

  return regionConfigs.map((cfg) => {
    let bestCoords: GeoCoordinates = { lat: rng.range(-35, 35), lon: rng.range(-150, 150) };
    let bestBiome: BiomeType = cfg.biomes[0];
    for (let i = 0; i < 60; i++) {
      const lat = rng.range(-48, 48);
      const lon = rng.range(-175, 175);
      const s = planet.sampleAtLatLon(lat, lon);
      if (cfg.biomes.includes(s.biome)) {
        bestCoords = { lat, lon };
        bestBiome = s.biome;
        break;
      }
    }
    return {
      id: cfg.id,
      regionName: cfg.regionName,
      speciesId: cfg.speciesId,
      biome: bestBiome,
      coords: bestCoords,
      estimatedCount: cfg.baseCount,
      carryingCapacity: cfg.capacity,
      habitatVitality: Math.round(rng.range(72, 88)),
      migrationPressure: Math.round(rng.range(12, 28)),
    };
  });
}

export function buildSpeciesPopulationSummaries(
  wildlings: WildlingIndividual[],
  remotePopulations: RemoteRegionalPopulation[],
  previous?: Partial<Record<FunctionalSpeciesId, SpeciesPopulationSummary>>,
  habitatSuitabilityBySpecies?: Partial<Record<FunctionalSpeciesId, number>>,
): Record<FunctionalSpeciesId, SpeciesPopulationSummary> {
  const result = {} as Record<FunctionalSpeciesId, SpeciesPopulationSummary>;

  for (const speciesId of ALL_FUNCTIONAL_SPECIES) {
    const active = wildlings.filter((w) => w.speciesId === speciesId);
    const remotes = remotePopulations.filter((r) => r.speciesId === speciesId);
    const remoteCount = remotes.reduce((sum, r) => sum + Math.round(r.estimatedCount), 0);
    const totalEstimated = active.length + remoteCount;
    const prevTotal = previous?.[speciesId]?.totalEstimatedPopulation ?? totalEstimated;
    const avgHealth =
      active.length > 0
        ? Math.round(active.reduce((s, w) => s + w.needs.health, 0) / active.length)
        : 75;
    const avgComfort =
      active.length > 0
        ? Math.round(active.reduce((s, w) => s + w.needs.comfort, 0) / active.length)
        : 75;
    const avgGeneration =
      active.length > 0
        ? Math.round((active.reduce((s, w) => s + w.genome.generation, 0) / active.length) * 100) / 100
        : 1;
    const mutationCount = active.reduce((s, w) => s + w.genome.mutations.length, 0);
    const geneticDiversityIndex = computePopulationGeneticDiversity(wildlings, speciesId);

    const trend: SpeciesPopulationSummary['trend'] =
      totalEstimated > prevTotal + 1
        ? 'growing'
        : totalEstimated < prevTotal - 1
          ? 'declining'
          : 'stable';

    result[speciesId] = {
      speciesId,
      speciesName: SPECIES_GENETIC_SPECS[speciesId].speciesName,
      family: SPECIES_GENETIC_SPECS[speciesId].bodyFamily,
      trophicRole: SPECIES_ECOLOGY_META[speciesId].trophicRole,
      activeIndividualCount: active.length,
      remoteRegionalCount: remoteCount,
      totalEstimatedPopulation: totalEstimated,
      carryingCapacity:
        SPECIES_ECOLOGY_META[speciesId].activeCarryingCapacity +
        remotes.reduce((sum, r) => sum + r.carryingCapacity, 0),
      juvenileCount: active.filter((w) => w.lifeStage === 'juvenile').length,
      adultCount: active.filter((w) => w.lifeStage === 'adult').length,
      elderCount: active.filter((w) => w.lifeStage === 'elder').length,
      avgHealth,
      avgComfort,
      habitatSuitability:
        habitatSuitabilityBySpecies?.[speciesId] ??
        (remotes.length > 0
          ? Math.round(remotes.reduce((s, r) => s + r.habitatVitality, 0) / remotes.length)
          : 78),
      trend,
      geneticDiversityIndex,
      avgGeneration,
      mutationCount,
    };
  }

  return result;
}

export function createInitialFoodWeb(
  planet: ProceduralPlanetGenerator,
  wildlings: WildlingIndividual[],
): FoodWebState {
  const remotePopulations = createRemotePopulations(planet);
  const speciesPopulations = buildSpeciesPopulationSummaries(wildlings, remotePopulations);
  const evolutionHistory: SpeciesTraitTrendSnapshot[] = ALL_FUNCTIONAL_SPECIES.map((sp) =>
    buildSpeciesTraitTrendSnapshot(wildlings, sp, 1),
  );

  return {
    floraBiomass: 78,
    nectarAndFruitIndex: 74,
    aquaticPlanktonIndex: 80,
    detritusAndSoilNutrients: 72,
    decomposerActivity: 76,
    pollinationRate: 71,
    seedDispersalIndex: 68,
    predatorPreyPressure: 42,
    waterQualityIndex: 84,
    insectPreyIndex: 76,
    trophicBalanceScore: 85,
    ecosystemHealthScore: 84,
    stabilityLabel: 'Thriving',
    speciesPopulations,
    remotePopulations,
    habitatInterventions: [],
    habitatSculptEdits: [],
    evolutionHistory,
    recentEcologicalEvents: [
      {
        id: 'eco-init-1',
        day: 1,
        hour: 9,
        season: 'Spring',
        kind: 'flowering_bloom',
        title: 'Spring Six-Family Biome Awakening',
        detail:
          'Emerald Runners bask on basalt outcrops, Obsidian Shellbacks graze rocky terraces, Jewelbacks recycle forest timber, and Glimmerdarts skim marsh reeds alongside Genesis canopy and coastal life.',
        speciesInvolved: [...ALL_FUNCTIONAL_SPECIES],
      },
    ],
    totalBirths: 0,
    totalPredationEvents: 0,
    totalPollinationEvents: 0,
    totalScavengingEvents: 0,
  };
}

export interface StepFoodWebResult {
  foodWeb: FoodWebState;
  newEvents: EcologicalEventRecord[];
}

export function stepFoodWebAndEcology(
  current: FoodWebState,
  wildlings: WildlingIndividual[],
  environment: WorldEnvironmentSimState,
  planet: ProceduralPlanetGenerator,
  deltaHours: number,
  stepStats: {
    pollinationsThisStep: number;
    predationsThisStep: number;
    birthsThisStep: number;
    foragingDrawsThisStep: number;
    aquaticForagingThisStep: number;
    scavengingThisStep?: number;
  },
): StepFoodWebResult {
  const rng = new SeededRNG(
    `${planet.params.seed}-foodweb-d${environment.simDay}-h${Math.floor(environment.simHour * 10)}`,
  );
  const newEvents: EcologicalEventRecord[] = [];
  const dt = Math.max(0.05, Math.min(deltaHours, 8));
  const scavengingThisStep = stepStats.scavengingThisStep ?? 0;
  const sculptEdits = current.habitatSculptEdits ?? [];

  const seasonFloraRate =
    environment.season === 'Spring'
      ? 1.25
      : environment.season === 'Summer'
        ? 0.95
        : environment.season === 'Autumn'
          ? 0.55
          : 0.22;

  const moistureFactor = clamp(environment.globalMoistureIndex / 65, 0.45, 1.35);
  const groveBonus = current.habitatInterventions.filter((h) => h.kind === 'flowering_grove').length * 3.5;
  const springBonus = current.habitatInterventions.filter((h) => h.kind === 'freshwater_spring').length * 3.0;
  const sanctuaryBonus = current.habitatInterventions.filter((h) => h.kind === 'sanctuary_zone').length * 2.5;

  // Aggregate real local habitat sculpt effects into regional ecological indices
  let sculptFloraNet = 0;
  let sculptWaterNet = 0;
  let sculptPollNet = 0;
  let sculptDetritusNet = 0;
  for (const e of sculptEdits) {
    sculptFloraNet += e.floraDelta * 2.4;
    if (e.tool === 'create_pool' || e.tool === 'restore_wetland') sculptWaterNet += 2.2;
    sculptPollNet += e.pollinatorBonus * 2.6;
    if (e.tool === 'place_log_shelter') sculptDetritusNet += 2.0;
  }
  sculptFloraNet = clamp(sculptFloraNet, -12, 16);
  sculptWaterNet = clamp(sculptWaterNet, 0, 14);
  sculptPollNet = clamp(sculptPollNet, -10, 16);
  sculptDetritusNet = clamp(sculptDetritusNet, 0, 12);

  // 1. Decomposers & soil nutrient cycling (Jewelbacks & Shellbacks accelerate detritus cycling!)
  const activeJewelbacks = wildlings.filter((w) => w.speciesId === 'jewelback').length;
  const decomposerActivity = clamp(
    current.decomposerActivity +
      (environment.globalMoistureIndex * 0.015 +
        current.detritusAndSoilNutrients * 0.01 +
        activeJewelbacks * 0.14 +
        scavengingThisStep * 0.65 +
        sculptDetritusNet * 0.04 -
        0.92) *
        dt *
        0.6,
    38,
    98,
  );
  const detritusAndSoilNutrients = clamp(
    current.detritusAndSoilNutrients +
      (stepStats.predationsThisStep * 2.2 +
        scavengingThisStep * 1.1 +
        sculptDetritusNet * 0.08 +
        (environment.season === 'Autumn' ? 1.2 : 0.48) * dt -
        decomposerActivity * 0.009 * dt),
    35,
    98,
  );

  // 2. Pollination & seed dispersal driven by Prismwings + Glimmerdarts + Jewelbacks
  const activePrismwings = wildlings.filter((w) => w.speciesId === 'prismwing').length;
  const activeGlimmerdarts = wildlings.filter((w) => w.speciesId === 'glimmerdart').length;
  const targetPollination = clamp(
    36 +
      activePrismwings * 5.2 +
      activeGlimmerdarts * 3.8 +
      activeJewelbacks * 2.6 +
      stepStats.pollinationsThisStep * 7 +
      groveBonus * 1.4 +
      sculptPollNet,
    24,
    98,
  );
  const pollinationRate = clamp(
    current.pollinationRate + (targetPollination - current.pollinationRate) * Math.min(1, 0.14 * dt),
    22,
    98,
  );
  const seedDispersalIndex = clamp(
    current.seedDispersalIndex +
      (pollinationRate * 0.65 + activePrismwings * 4.2 + activeJewelbacks * 1.6 - current.seedDispersalIndex) *
        Math.min(1, 0.1 * dt),
    20,
    98,
  );

  // 3. Producers & micro-arthropod insect prey index
  const herbivoryDrain = (stepStats.foragingDrawsThisStep * 0.42 + wildlings.length * 0.032) * dt;
  const floraGrowth =
    (seasonFloraRate * moistureFactor * (decomposerActivity / 70) * (pollinationRate / 68) * 1.38 +
      groveBonus * 0.12 +
      sculptFloraNet * 0.08) *
    dt;
  const floraBiomass = clamp(
    current.floraBiomass + floraGrowth - herbivoryDrain - (environment.season === 'Winter' ? 0.24 * dt : 0),
    28,
    99,
  );

  const nectarTarget = clamp(
    floraBiomass * (environment.season === 'Spring' ? 1.06 : environment.season === 'Winter' ? 0.58 : 0.92) +
      (pollinationRate - 50) * 0.25 +
      groveBonus * 1.8 +
      sculptPollNet * 0.9,
    24,
    99,
  );
  const nectarAndFruitIndex = clamp(
    current.nectarAndFruitIndex +
      (nectarTarget - current.nectarAndFruitIndex) * Math.min(1, 0.12 * dt) -
      stepStats.foragingDrawsThisStep * 0.28,
    22,
    99,
  );

  const waterQualityIndex = clamp(
    current.waterQualityIndex +
      ((environment.globalMoistureIndex > 45 ? 0.35 : -0.3) +
        springBonus * 0.18 +
        sculptWaterNet * 0.09 -
        stepStats.aquaticForagingThisStep * 0.08) *
        dt,
    45,
    99,
  );

  const planktonTarget = clamp(
    64 +
      (waterQualityIndex - 60) * 0.45 +
      (detritusAndSoilNutrients - 55) * 0.22 -
      stepStats.aquaticForagingThisStep * 0.7,
    34,
    98,
  );
  const aquaticPlanktonIndex = clamp(
    current.aquaticPlanktonIndex +
      (planktonTarget - current.aquaticPlanktonIndex) * Math.min(1, 0.14 * dt),
    32,
    98,
  );

  const insectPreyTarget = clamp(
    52 +
      (floraBiomass - 55) * 0.42 +
      (environment.globalMoistureIndex - 50) * 0.28 +
      sculptWaterNet * 0.8 +
      sculptPollNet * 0.5 -
      stepStats.predationsThisStep * 1.6,
    28,
    98,
  );
  const insectPreyIndex = clamp(
    (current.insectPreyIndex ?? 76) +
      (insectPreyTarget - (current.insectPreyIndex ?? 76)) * Math.min(1, 0.14 * dt),
    26,
    98,
  );

  // 4. Multi-trophic predator-prey balance (Forest Stalkers + Emerald Runners + Glimmerdarts vs prey base)
  const apexPredators = wildlings.filter((w) => w.speciesId === 'forest_stalker').length;
  const mesoPredators = wildlings.filter(
    (w) => w.speciesId === 'emerald_runner' || w.speciesId === 'glimmerdart',
  ).length;
  const landPrey = wildlings.filter(
    (w) =>
      w.speciesId === 'dewhopper' ||
      w.speciesId === 'prismwing' ||
      w.speciesId === 'jewelback' ||
      w.speciesId === 'emerald_runner' ||
      w.speciesId === 'obsidian_shellback',
  ).length;
  const rawPressure = clamp(
    ((apexPredators + mesoPredators * 0.35) / Math.max(2, landPrey)) * 68 +
      stepStats.predationsThisStep * 6 -
      sanctuaryBonus * 1.2,
    14,
    90,
  );
  const predatorPreyPressure = clamp(
    current.predatorPreyPressure + (rawPressure - current.predatorPreyPressure) * Math.min(1, 0.18 * dt),
    14,
    90,
  );

  // 5. Step Remote Regional Populations (all 8 species)
  const remotePopulations = current.remotePopulations.map((pop) => {
    const climate = evaluateRegionalClimate(planet, environment, pop.coords);
    const vitalityDelta =
      ((climate.condition === 'drought' ? -1.2 : climate.condition === 'rain' ? 0.85 : 0.25) +
        (floraBiomass - 60) * 0.025) *
      dt;
    const habitatVitality = clamp(pop.habitatVitality + vitalityDelta, 35, 98);
    const effectiveK = Math.max(12, Math.round(pop.carryingCapacity * (habitatVitality / 85)));
    const r = 0.035 * dt;
    const logisticDelta = r * pop.estimatedCount * (1 - pop.estimatedCount / effectiveK);
    const nextCount = clamp(pop.estimatedCount + logisticDelta, 6, pop.carryingCapacity);
    const migrationPressure = clamp(
      Math.round((nextCount / Math.max(1, effectiveK)) * 68 + (climate.condition === 'storm' ? 16 : 0)),
      5,
      95,
    );
    return {
      ...pop,
      estimatedCount: Math.round(nextCount * 10) / 10,
      habitatVitality: Math.round(habitatVitality),
      migrationPressure,
    };
  });

  // 6. Weather-age habitat interventions gently
  const habitatInterventions = current.habitatInterventions.map((h) => ({
    ...h,
    vitality: Math.round(
      clamp(h.vitality - 0.015 * dt + (environment.globalMoistureIndex > 55 ? 0.012 * dt : 0), 55, 100),
    ),
  }));

  // 7. Observable ecological events
  if (
    environment.season === 'Spring' &&
    nectarAndFruitIndex > 78 &&
    current.nectarAndFruitIndex <= 78
  ) {
    newEvents.push({
      id: `eco-bloom-${environment.simDay}-${Math.floor(environment.simHour)}`,
      day: environment.simDay,
      hour: Math.floor(environment.simHour),
      season: environment.season,
      kind: 'flowering_bloom',
      title: 'Canopy & Meadow Flowering Bloom',
      detail: 'High pollination and spring rains triggered a blossom surge drawing Prismwings, Jewelbacks, and Glimmerdarts.',
      speciesInvolved: ['prismwing', 'jewelback', 'glimmerdart'],
    });
  }

  if (stepStats.pollinationsThisStep >= 2 && rng.next() < 0.35) {
    newEvents.push({
      id: `eco-poll-${environment.simDay}-${Math.floor(environment.simHour * 10)}`,
      day: environment.simDay,
      hour: Math.floor(environment.simHour),
      season: environment.season,
      kind: 'pollination_surge',
      title: 'Multi-Species Pollination Wave',
      detail: 'Foraging Prismwings, Glimmerdarts, and Jewelbacks dispersed pollen and boosted regional flora regeneration.',
      speciesInvolved: ['prismwing', 'glimmerdart', 'jewelback'],
    });
  }

  if (scavengingThisStep >= 2 && rng.next() < 0.35) {
    newEvents.push({
      id: `eco-detritus-${environment.simDay}-${Math.floor(environment.simHour * 10)}`,
      day: environment.simDay,
      hour: Math.floor(environment.simHour),
      season: environment.season,
      kind: 'detritus_recycling',
      title: 'Forest-Floor Nutrient Cycling',
      detail: 'Jewelback beetles broke down fallen timber and leaf litter, enriching soil nutrients for woodland sprouts.',
      speciesInvolved: ['jewelback', 'obsidian_shellback'],
    });
  }

  if (environment.globalMoistureIndex < 44 && rng.next() < 0.08 * dt) {
    newEvents.push({
      id: `eco-drought-${environment.simDay}-${Math.floor(environment.simHour)}`,
      day: environment.simDay,
      hour: Math.floor(environment.simHour),
      season: environment.season,
      kind: 'drought_squeeze',
      title: 'Dry-Spell Water Convergence',
      detail: 'Lower surface moisture is drawing Dewhoppers and Glimmerdarts toward pools while reptiles bask along warm ridges.',
      speciesInvolved: ['dewhopper', 'glimmerdart', 'emerald_runner'],
    });
  } else if (environment.globalMoistureIndex > 70 && rng.next() < 0.06 * dt) {
    newEvents.push({
      id: `eco-rain-${environment.simDay}-${Math.floor(environment.simHour)}`,
      day: environment.simDay,
      hour: Math.floor(environment.simHour),
      season: environment.season,
      kind: 'rainfall_surge',
      title: 'Wetland Moisture Surge',
      detail: 'Fresh rainfall expanded amphibious foraging fringes and boosted wetland insect emergence.',
      speciesInvolved: ['dewhopper', 'opalfin', 'glimmerdart'],
    });
  }

  // 8. Autonomous generational evolution trend history (recorded once per new day or on births)
  const prevHistory = current.evolutionHistory ?? [];
  const lastRecordedDay = prevHistory.length > 0 ? prevHistory[prevHistory.length - 1].day : 0;
  let evolutionHistory = prevHistory;
  if (environment.simDay > lastRecordedDay || stepStats.birthsThisStep > 0) {
    const daySnapshots = ALL_FUNCTIONAL_SPECIES.map((sp) =>
      buildSpeciesTraitTrendSnapshot(wildlings, sp, environment.simDay),
    );
    // Replace same-day snapshots cleanly, keep up to 48 snapshots (6 day-points × 8 species)
    const filtered = prevHistory.filter((snap) => snap.day !== environment.simDay);
    evolutionHistory = [...filtered, ...daySnapshots].slice(-48);
  }

  // 9. Trophic balance & overall ecosystem health
  const pressureScore = 100 - Math.abs(predatorPreyPressure - 44) * 1.4;
  const activeSpeciesPresent = ALL_FUNCTIONAL_SPECIES.filter((s) =>
    wildlings.some((w) => w.speciesId === s),
  ).length;
  const diversityScore = (activeSpeciesPresent / ALL_FUNCTIONAL_SPECIES.length) * 100;

  const trophicBalanceScore = Math.round(
    clamp(
      pressureScore * 0.3 +
        diversityScore * 0.3 +
        pollinationRate * 0.2 +
        decomposerActivity * 0.2,
      20,
      100,
    ),
  );

  const ecosystemHealthScore = Math.round(
    clamp(
      floraBiomass * 0.24 +
        waterQualityIndex * 0.2 +
        aquaticPlanktonIndex * 0.14 +
        insectPreyIndex * 0.12 +
        trophicBalanceScore * 0.3,
      20,
      100,
    ),
  );

  const stabilityLabel: FoodWebState['stabilityLabel'] =
    ecosystemHealthScore >= 78 && trophicBalanceScore >= 74
      ? 'Thriving'
      : ecosystemHealthScore >= 62
        ? 'Balanced'
        : ecosystemHealthScore >= 46
          ? 'Shifting'
          : 'Stressed';

  const speciesPopulations = buildSpeciesPopulationSummaries(
    wildlings,
    remotePopulations,
    current.speciesPopulations,
  );

  const recentEcologicalEvents = [...newEvents, ...current.recentEcologicalEvents].slice(0, 32);

  return {
    foodWeb: {
      floraBiomass: Math.round(floraBiomass * 10) / 10,
      nectarAndFruitIndex: Math.round(nectarAndFruitIndex * 10) / 10,
      aquaticPlanktonIndex: Math.round(aquaticPlanktonIndex * 10) / 10,
      detritusAndSoilNutrients: Math.round(detritusAndSoilNutrients * 10) / 10,
      decomposerActivity: Math.round(decomposerActivity * 10) / 10,
      pollinationRate: Math.round(pollinationRate * 10) / 10,
      seedDispersalIndex: Math.round(seedDispersalIndex * 10) / 10,
      predatorPreyPressure: Math.round(predatorPreyPressure * 10) / 10,
      waterQualityIndex: Math.round(waterQualityIndex * 10) / 10,
      insectPreyIndex: Math.round(insectPreyIndex * 10) / 10,
      trophicBalanceScore,
      ecosystemHealthScore,
      stabilityLabel,
      speciesPopulations,
      remotePopulations,
      habitatInterventions,
      habitatSculptEdits: sculptEdits,
      evolutionHistory,
      recentEcologicalEvents,
      totalBirths: current.totalBirths + stepStats.birthsThisStep,
      totalPredationEvents: current.totalPredationEvents + stepStats.predationsThisStep,
      totalPollinationEvents: current.totalPollinationEvents + stepStats.pollinationsThisStep,
      totalScavengingEvents: (current.totalScavengingEvents ?? 0) + scavengingThisStep,
    },
    newEvents,
  };
}

export function createHabitatIntervention(
  kind: HabitatInterventionKind,
  coords: GeoCoordinates,
  planet: ProceduralPlanetGenerator,
  simDay: number,
  existingCount: number,
): { ok: boolean; intervention?: HabitatIntervention; reason: string } {
  const sample = planet.sampleAtLatLon(coords.lat, coords.lon);
  if (!sample.isLand && kind !== 'sanctuary_zone') {
    return {
      ok: false,
      reason: `Cannot place a ${kind.replace(/_/g, ' ')} in open ocean — select a terrestrial or shoreline region.`,
    };
  }
  if (existingCount >= 18) {
    return {
      ok: false,
      reason: 'Regional habitat intervention limit (18) reached to preserve planetary balance.',
    };
  }

  const labels: Record<
    HabitatInterventionKind,
    { prefix: string; radius: number; benefit: string }
  > = {
    freshwater_spring: {
      prefix: 'Freshwater Spring',
      radius: 16,
      benefit: 'Restores hydration, raises local humidity for Dewhoppers & Glimmerdarts, and buffers dry spells.',
    },
    flowering_grove: {
      prefix: 'Flowering Canopy Grove',
      radius: 18,
      benefit: 'Provides nectar & perches for Prismwings, Jewelbacks & Glimmerdarts, and enriches flora biomass.',
    },
    habitat_shelter: {
      prefix: 'Timber-Stone Shelter',
      radius: 15,
      benefit: 'Shields nearby Wildlings from storms, cold fronts, and predator stress.',
    },
    sanctuary_zone: {
      prefix: 'Ecological Sanctuary',
      radius: 22,
      benefit: 'Calms regional predator pressure and supports nesting, spawning, and recovery.',
    },
  };

  const cfg = labels[kind];
  const intervention: HabitatIntervention = {
    id: `hab-${kind}-${simDay}-${existingCount + 1}`,
    kind,
    name: `${cfg.prefix} #${existingCount + 1}`,
    coords: { lat: Math.round(coords.lat * 100) / 100, lon: Math.round(coords.lon * 100) / 100 },
    biome: sample.biome,
    createdDay: simDay,
    radiusDeg: cfg.radius,
    vitality: 100,
    benefitSummary: cfg.benefit,
  };

  return {
    ok: true,
    intervention,
    reason: `Established ${intervention.name} in ${sample.biome.replace(/_/g, ' ')}.`,
  };
}
