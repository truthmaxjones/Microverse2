import { SeededRNG } from '../procedural/noise';
import { ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import type { BiomeType, GeoCoordinates } from '../types/game';
import type {
  EcologicalEventRecord,
  FoodWebState,
  FunctionalSpeciesId,
  HabitatIntervention,
  HabitatSculptEdit,
  RegionalClimateSample,
  WildlingActivity,
  WildlingBodyFamily,
  WildlingCovering,
  WildlingGenome,
  WildlingGoal,
  WildlingIdleBehavior,
  WildlingIndividual,
  WildlingLocomotionState,
  WildlingNavigationState,
  WorldEnvironmentSimState,
} from '../types/livingUniverse';
import {
  ALL_FUNCTIONAL_SPECIES,
  SPECIES_ECOLOGY_META,
  SpatialWildlingGrid,
} from './ecosystemWeb';
import {
  SPECIES_GENETIC_SPECS,
  SPECIES_PREFIX_MAP,
  assessBreedingCompatibility,
  computeLifeStage,
  createDefaultNavigationState,
  generatePersonality,
  generateSpeciesGenome,
  hydrateWildlingNavigation,
  recombineSpeciesGenomes,
} from './geneticsEngine';
import { evaluateLocalSculptField } from './habitatSculpting';
import {
  computeNavigatedStep,
  getNavigationWorld,
  headingBetweenCoords,
  selectAutonomousDestination,
  stepCoordsAlongHeading,
} from './navigationWorld';
import { angularDistanceDeg, evaluateRegionalClimate, wrapLongitude } from './weatherAndSurface';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export interface WildlingSpeciesDefinition {
  speciesId: FunctionalSpeciesId;
  speciesName: string;
  bodyFamily: WildlingBodyFamily;
  covering: WildlingCovering;
  preferredBiomes: BiomeType[];
  diet: string;
  trophicRole: string;
  locomotionSummary: string;
  ecologicalRole: string;
  habitatBounds: string;
  description: string;
}

export const WILDLING_SPECIES_REGISTRY: Record<FunctionalSpeciesId, WildlingSpeciesDefinition> = {
  forest_stalker: {
    speciesId: 'forest_stalker',
    speciesName: 'Forest Stalker',
    bodyFamily: 'mammalian',
    covering: 'fur',
    preferredBiomes: ['lush_forest', 'temperate_plains', 'highland_steppe'],
    diet: 'Carnivorous-omnivorous predator (hunts small prey, lizards & shoreline amphibians, supplements with roots)',
    trophicRole: 'Apex Woodland Predator',
    locomotionSummary: 'Articulated quadrupedal prowling, sprinting, and scent-tracking',
    ecologicalRole: 'Regulates shoreline and woodland prey populations; sheds insulating bio-fiber.',
    habitatBounds: 'Solid terrestrial forests, plains, and steppe',
    description:
      'An agile, intelligent feline-lupine woodland predator with golden-accented fur, acute twilight vision, and deep social pack recognition.',
  },
  prismwing: {
    speciesId: 'prismwing',
    speciesName: 'Prismwing',
    bodyFamily: 'avian',
    covering: 'feathers',
    preferredBiomes: ['lush_forest', 'highland_steppe', 'temperate_plains', 'alpine_mountain'],
    diet: 'Frugivore-insectivore-nectarivore (canopy fruit, seeds, blossom nectar, airborne insects)',
    trophicRole: 'Canopy Pollinator & Seed Disperser',
    locomotionSummary: 'Ground hopping, powerful flapping takeoff, thermal ridge gliding, and canopy perching',
    ecologicalRole: 'Pollinates canopy groves, disperses seeds across ridges, and warns forest fauna of predators.',
    habitatBounds: 'Forest canopies, elevated ridges, and open skies above land',
    description:
      'An iridescent opal-and-emerald canopy glider with layered primary feathers, radiant crest plumes, and aerodynamic flight driven by wing loading and wind.',
  },
  opalfin: {
    speciesId: 'opalfin',
    speciesName: 'Opalfin',
    bodyFamily: 'aquatic',
    covering: 'scales',
    preferredBiomes: ['coastal_shelf', 'deep_ocean'],
    diet: 'Aquatic plankton, reef micro-flora, and nutrient drift',
    trophicRole: 'Marine Schooling Forager',
    locomotionSummary: 'Submerged sinuous hydrodynamic swimming and coordinated oceanic schooling',
    ecologicalRole: 'Cycles marine plankton nutrients along coastal shelves and responds sensitively to water temperature and quality.',
    habitatBounds: 'Strictly submerged in coastal shelves and open oceans (never terrestrial or airborne)',
    description:
      'A streamlined pelagic swimmer cloaked in shimmering sapphire-opal scales and translucent ribbon fins that glides in synchronized underwater schools.',
  },
  dewhopper: {
    speciesId: 'dewhopper',
    speciesName: 'Dewhopper',
    bodyFamily: 'amphibious',
    covering: 'membrane',
    preferredBiomes: ['shoreline', 'coastal_shelf', 'lush_forest', 'temperate_plains'],
    diet: 'Shoreline insects, wetland larvae, and moist moss shoots',
    trophicRole: 'Shoreline Amphibious Forager & Prey',
    locomotionSummary: 'Powerful parabolic hind-leg hopping on land and webbed swimming in shallows',
    ecologicalRole: 'Bridges aquatic and terrestrial food webs, thrives during rainfall, and serves as natural prey for Forest Stalkers.',
    habitatBounds: 'Moist shorelines, wetlands, oases, and shallow coastal fringes',
    description:
      'A sleek moisture-loving amphibian with glistening jade-teal skin, subtle bioluminescent twilight markings, and spring-loaded leaping hind limbs.',
  },
  emerald_runner: {
    speciesId: 'emerald_runner',
    speciesName: 'Emerald Runner',
    bodyFamily: 'reptilian',
    covering: 'scales',
    preferredBiomes: ['highland_steppe', 'lush_forest', 'temperate_plains', 'arid_basin'],
    diet: 'Insectivore-mesopredator (hunts beetles, marsh insects, and tender sun-warmed shoots)',
    trophicRole: 'Agile Reptilian Climber & Mesopredator',
    locomotionSummary: 'Sprawling rapid quadrupedal bursts, vertical rock/bark climbing, and solar basking',
    ecologicalRole: 'Balances woodland and rocky-outcrop insect numbers while cycling sunlit ridge micro-habitats.',
    habitatBounds: 'Sun-warmed rock ledges, woodland trunks, highland steppes, and dry basins',
    description:
      'A sleek emerald-and-gold climbing lizard with lamellar gripping toes, counterbalance whip-tail, and active solar thermoregulation.',
  },
  obsidian_shellback: {
    speciesId: 'obsidian_shellback',
    speciesName: 'Obsidian Shellback',
    bodyFamily: 'reptilian',
    covering: 'scales',
    preferredBiomes: ['highland_steppe', 'arid_basin', 'alpine_mountain', 'temperate_plains'],
    diet: 'Herbivorous-detritivorous grazer (mineral-rich highland shrubs, hardy roots, and fallen moss)',
    trophicRole: 'Armored Reptilian Grazer & Ecosystem Tank',
    locomotionSummary: 'Deliberate heavy-footed highland striding, solar heat-soaking, and fortress shell-brace defense',
    ecologicalRole: 'Grazes tough upland vegetation, opens mineral trails, and resists predation through basalt-hardened scutes at a speed cost.',
    habitatBounds: 'Rocky terraces, volcanic basins, highland steppes, and sheltered boulders',
    description:
      'A massive domed reptile plated in volcanic obsidian scutes that trades speed for extraordinary defensive resilience and slow thermal endurance.',
  },
  jewelback: {
    speciesId: 'jewelback',
    speciesName: 'Jewelback',
    bodyFamily: 'insectoid',
    covering: 'chitin',
    preferredBiomes: ['lush_forest', 'temperate_plains', 'shoreline', 'highland_steppe'],
    diet: 'Detritivore-pollinator (fallen timber, fungal detritus, blossom pollen, and tree sap)',
    trophicRole: 'Chitinous Decomposer & Secondary Pollinator',
    locomotionSummary: 'Alternating six-legged tripod hexapod gait across forest floors, mossy logs, and flower stems',
    ecologicalRole: 'Accelerates detritus nutrient recycling into fertile soil and transfers pollen across understory wildflowers.',
    habitatBounds: 'Woodland floors, mossy fallen logs, flowering meadows, and damp clearings',
    description:
      'An iridescent emerald-and-sapphire hexapod beetle with split structural-color elytra, articulated mandibles, and tire-less timber-recycling jaws.',
  },
  glimmerdart: {
    speciesId: 'glimmerdart',
    speciesName: 'Glimmerdart',
    bodyFamily: 'insectoid',
    covering: 'chitin',
    preferredBiomes: ['shoreline', 'lush_forest', 'temperate_plains', 'coastal_shelf'],
    diet: 'Aerial insectivore-pollinator (gnats, wetland larvae, nectar blossoms)',
    trophicRole: 'Aerial Wetland Interceptor & Pollinator',
    locomotionSummary: 'Four-winged out-of-phase high-frequency hovering, sharp darting banking, and reed perching',
    ecologicalRole: 'Patrols freshwater pools and flowering banks, pollinating wetland flora while balancing small airborne insect swarms.',
    habitatBounds: 'Freshwater pools, reedy wetlands, coastal streams, and flowering clearings',
    description:
      'A luminous four-winged dragonfly with panoramic compound eyes and razor-sharp aerial hover agility bounded by real flight stamina.',
  },
};

export function generateForestStalkerGenome(seed: string, index: number): WildlingGenome {
  return generateSpeciesGenome('forest_stalker', seed, index, 1, null);
}

function findHabitatPointForSpecies(
  generator: ProceduralPlanetGenerator,
  anchor: GeoCoordinates,
  speciesId: FunctionalSpeciesId,
  rng: SeededRNG,
  spreadDeg: number,
): GeoCoordinates {
  let best: GeoCoordinates = { lat: anchor.lat, lon: anchor.lon };
  let bestScore = -1e9;

  const attempts =
    speciesId === 'opalfin' || speciesId === 'dewhopper' || speciesId === 'glimmerdart' ? 220 : 120;
  for (let i = 0; i < attempts; i++) {
    const ring = i < 85 ? spreadDeg : i < 155 ? spreadDeg * 2.0 : spreadDeg * 3.1;
    const lat = clamp(anchor.lat + rng.range(-ring, ring), -56, 56);
    const lon = wrapLongitude(anchor.lon + rng.range(-ring * 1.2, ring * 1.2));
    const s = generator.sampleAtLatLon(lat, lon);
    const distFromAnchor = angularDistanceDeg(anchor, { lat, lon });
    let score = -distFromAnchor * 0.45;

    if (speciesId === 'opalfin') {
      if (s.isLand || s.elevation > -0.015) continue;
      score += s.biome === 'coastal_shelf' ? 120 : s.biome === 'deep_ocean' ? 92 : 40;
      if (s.temperatureC > 4) score += 16;
    } else if (speciesId === 'dewhopper' || speciesId === 'glimmerdart') {
      if (
        s.biome === 'abyssal_ocean' ||
        s.biome === 'deep_ocean' ||
        s.biome === 'polar_ice' ||
        s.biome === 'snow_peak'
      ) {
        continue;
      }
      if (s.biome === 'shoreline') score += 130;
      else if (s.biome === 'coastal_shelf' && s.elevation > -0.05 && speciesId === 'dewhopper') score += 96;
      else if (s.biome === 'lush_forest' && s.moisture > 0.5) score += 88;
      else if (s.isLand && s.elevation < 0.1 && s.moisture > 0.44) score += 72;
      else continue;
    } else if (speciesId === 'emerald_runner') {
      if (!s.isLand || s.elevation < 0.015 || s.biome === 'polar_ice' || s.biome === 'snow_peak') continue;
      if (s.biome === 'highland_steppe') score += 126;
      else if (s.biome === 'lush_forest') score += 108;
      else if (s.biome === 'arid_basin') score += 98;
      else if (s.biome === 'temperate_plains') score += 92;
      else score += 35;
    } else if (speciesId === 'obsidian_shellback') {
      if (!s.isLand || s.elevation < 0.025 || s.biome === 'polar_ice' || s.biome === 'snow_peak') continue;
      if (s.biome === 'highland_steppe') score += 130;
      else if (s.biome === 'arid_basin') score += 116;
      else if (s.biome === 'alpine_mountain' && s.elevation < 0.4) score += 104;
      else if (s.biome === 'temperate_plains') score += 86;
      else score += 32;
    } else if (speciesId === 'jewelback') {
      if (!s.isLand || s.elevation < 0.015 || s.biome === 'polar_ice' || s.biome === 'snow_peak') continue;
      if (s.biome === 'lush_forest') score += 132;
      else if (s.biome === 'temperate_plains') score += 106;
      else if (s.biome === 'shoreline') score += 88;
      else score += 40;
    } else if (speciesId === 'prismwing') {
      if (!s.isLand || s.elevation < 0.012) continue;
      if (s.biome === 'lush_forest') score += 125;
      else if (s.biome === 'highland_steppe') score += 105;
      else if (s.biome === 'temperate_plains') score += 88;
      else if (s.biome === 'alpine_mountain') score += 78;
      else score += 30;
    } else {
      if (!s.isLand || s.elevation < 0.018) continue;
      if (s.biome === 'lush_forest') score += 130;
      else if (s.biome === 'temperate_plains') score += 105;
      else if (s.biome === 'highland_steppe') score += 86;
      else score += 28;
    }

    if (score > bestScore) {
      bestScore = score;
      best = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
    }
  }

  return best;
}

function defaultLocomotionForSpecies(speciesId: FunctionalSpeciesId, rng: SeededRNG): WildlingLocomotionState {
  if (speciesId === 'opalfin') {
    return {
      medium: 'water',
      altitudeOffset: -(0.01 + rng.range(0.002, 0.01)),
      flightStamina: 0,
      isGliding: false,
      hopEnergy: 0,
    };
  }
  if (speciesId === 'prismwing') {
    const flying = rng.next() > 0.45;
    return {
      medium: flying ? 'air' : 'perch',
      altitudeOffset: flying ? rng.range(0.065, 0.13) : rng.range(0.018, 0.032),
      flightStamina: Math.round(rng.range(72, 96)),
      isGliding: flying,
      hopEnergy: 0,
    };
  }
  if (speciesId === 'glimmerdart') {
    const hovering = rng.next() > 0.35;
    return {
      medium: hovering ? 'air' : 'perch',
      altitudeOffset: hovering ? rng.range(0.032, 0.068) : 0.012,
      flightStamina: Math.round(rng.range(65, 95)),
      isGliding: false,
      hopEnergy: 0,
    };
  }
  return {
    medium: 'land',
    altitudeOffset: 0,
    flightStamina: 0,
    isGliding: false,
    hopEnergy: 0,
  };
}

export function spawnSingleSpeciesWildling(params: {
  generator: ProceduralPlanetGenerator;
  speciesId: FunctionalSpeciesId;
  coords: GeoCoordinates;
  seed: string;
  serialIndex: number;
  discoveredByPlayer?: boolean;
  customGenome?: WildlingGenome;
  ageDays?: number;
  parentNames?: [string, string];
  parentPersonalityA?: WildlingIndividual['personality'];
  parentPersonalityB?: WildlingIndividual['personality'];
}): WildlingIndividual {
  const { generator, speciesId, coords, seed, serialIndex } = params;
  const spec = SPECIES_GENETIC_SPECS[speciesId];
  const def = WILDLING_SPECIES_REGISTRY[speciesId];
  const rng = new SeededRNG(`${seed}-spawn-${speciesId}-${serialIndex}`);

  const genome = params.customGenome ?? generateSpeciesGenome(speciesId, seed, serialIndex, 1, null);
  const ageDays = params.ageDays ?? Math.round(rng.range(spec.juvenileMaxDays + 4, spec.elderMinDays - 22));
  const lifeStage = computeLifeStage(speciesId, ageDays);
  const personality = generatePersonality(
    speciesId,
    rng,
    params.parentPersonalityA,
    params.parentPersonalityB,
  );
  const nameBase = spec.namePool[serialIndex % spec.namePool.length];
  const name = serialIndex >= spec.namePool.length ? `${nameBase} II` : nameBase;

  const loco = defaultLocomotionForSpecies(speciesId, rng);
  const defaultActivity: WildlingActivity =
    speciesId === 'opalfin'
      ? 'schooling'
      : speciesId === 'prismwing'
        ? loco.medium === 'air'
          ? 'gliding'
          : 'perching'
        : speciesId === 'dewhopper'
          ? 'hopping'
          : speciesId === 'emerald_runner'
            ? 'basking'
            : speciesId === 'obsidian_shellback'
              ? 'foraging'
              : speciesId === 'jewelback'
                ? 'scavenging'
                : speciesId === 'glimmerdart'
                  ? loco.medium === 'air'
                    ? 'hovering'
                    : 'perching'
                  : 'exploring';

  const statusNote =
    speciesId === 'opalfin'
      ? `${name} is gliding through coastal currents in an Opalfin school.`
      : speciesId === 'prismwing'
        ? `${name} is riding thermal currents above the emerald canopy.`
        : speciesId === 'dewhopper'
          ? `${name} is bounding along moist shoreline reeds in search of insects.`
          : speciesId === 'emerald_runner'
            ? `${name} is warming emerald scales atop a sunlit rock ledge.`
            : speciesId === 'obsidian_shellback'
              ? `${name} is striding steadily across rocky highland scrub under volcanic armor.`
              : speciesId === 'jewelback'
                ? `${name} is climbing mossy forest timber while recycling organic detritus.`
                : speciesId === 'glimmerdart'
                  ? `${name} is hovering on four iridescent wings over reedy pools.`
                  : `${name} is tracking woodland scents across the forest margin.`;

  const lineageLabel = params.parentNames
    ? `Gen ${genome.generation} · Offspring of ${params.parentNames[0]} & ${params.parentNames[1]}`
    : `Gen ${genome.generation} · Wild Founder`;

  const sample = generator.sampleAtLatLon(coords.lat, coords.lon);
  const safeCoords =
    speciesId === 'opalfin' && sample.isLand
      ? findHabitatPointForSpecies(generator, coords, 'opalfin', rng, 18)
      : coords;

  return {
    id: `WILD-${SPECIES_PREFIX_MAP[speciesId]}-${String(serialIndex + 1).padStart(2, '0')}`,
    speciesId,
    speciesName: def.speciesName,
    name,
    discoveredByPlayer: params.discoveredByPlayer ?? serialIndex === 0,
    ageDays,
    lifeStage,
    lineageLabel,
    genome,
    needs: {
      energy: Math.round(rng.range(72, 96)),
      hunger: Math.round(rng.range(68, 92)),
      hydration: Math.round(rng.range(74, 96)),
      rest: Math.round(rng.range(74, 96)),
      health: Math.round(rng.range(88, 100)),
      comfort: Math.round(rng.range(76, 94)),
      moisture: Math.round(rng.range(74, 96)),
    },
    personality,
    preferredBiomes: [...def.preferredBiomes],
    coords: { ...safeCoords },
    homeCoords: { ...safeCoords },
    headingRad: rng.range(0, Math.PI * 2),
    activity: defaultActivity,
    currentGoal:
      speciesId === 'opalfin'
        ? 'school_migrate'
        : speciesId === 'emerald_runner'
          ? 'bask_sun'
          : speciesId === 'jewelback'
            ? 'scavenge_detritus'
            : speciesId === 'glimmerdart'
              ? 'pollinate_flowers'
              : 'explore',
    locomotion: loco,
    navigation: createDefaultNavigationState(
      `${seed}-${speciesId}-${serialIndex}`,
      speciesId === 'opalfin' ? 'school_migrate' : 'explore',
    ),
    socialBonds: [],
    reproduction: {
      mature: lifeStage !== 'juvenile',
      reproductiveMode: spec.reproductiveMode,
      gestationOrEggHours: 0,
      mateId: null,
      offspringIds: [],
      cooldownHours: Math.round(rng.range(8, 28)),
    },
    statusNote,
    trustPlayer: Math.round(rng.range(14, 34)),
    trustHomies: Math.round(rng.range(18, 42)),
    recentMemories: [
      params.parentNames
        ? `Hatched/born to ${params.parentNames[0]} & ${params.parentNames[1]} in ${sample.biome.replace(/_/g, ' ')}.`
        : `Established native territory in ${sample.biome.replace(/_/g, ' ')}.`,
    ],
    shedBioFiberReady:
      (speciesId === 'forest_stalker' || speciesId === 'emerald_runner' || speciesId === 'jewelback') &&
      serialIndex % 2 === 0,
    lodTier: 'nearby',
  };
}

function buildSpeciesCohort(
  generator: ProceduralPlanetGenerator,
  anchor: GeoCoordinates,
  speciesId: FunctionalSpeciesId,
  count: number,
  seed: string,
  rng: SeededRNG,
): WildlingIndividual[] {
  const clusterCenter =
    speciesId === 'opalfin' || speciesId === 'dewhopper' || speciesId === 'glimmerdart'
      ? findHabitatPointForSpecies(generator, anchor, speciesId, rng, 20)
      : speciesId === 'obsidian_shellback' || speciesId === 'emerald_runner'
        ? findHabitatPointForSpecies(generator, anchor, speciesId, rng, 18)
        : anchor;

  const speciesBatch: WildlingIndividual[] = [];
  for (let i = 0; i < count; i++) {
    const spread =
      speciesId === 'opalfin'
        ? 7
        : speciesId === 'dewhopper' || speciesId === 'glimmerdart'
          ? 8
          : 11;
    const coords = findHabitatPointForSpecies(generator, clusterCenter, speciesId, rng, spread);
    const ind = spawnSingleSpeciesWildling({
      generator,
      speciesId,
      coords,
      seed,
      serialIndex: i,
      discoveredByPlayer: i === 0,
      ageDays:
        i === count - 1 && count >= 3
          ? Math.max(3, SPECIES_GENETIC_SPECS[speciesId].juvenileMaxDays - 5)
          : undefined,
    });
    speciesBatch.push(ind);
  }

  for (let i = 0; i < speciesBatch.length; i++) {
    const a = speciesBatch[i];
    const partner = speciesBatch[(i + 1) % speciesBatch.length];
    const bondKind =
      speciesId === 'opalfin'
        ? 'school_mate'
        : speciesId === 'prismwing' || speciesId === 'glimmerdart'
          ? 'flock_mate'
          : 'pack_ally';
    if (partner.id !== a.id) {
      a.socialBonds.push({
        targetId: partner.id,
        targetName: partner.name,
        kind: bondKind,
        affinity: Math.round(rng.range(52, 78)),
      });
    }
    if (i === speciesBatch.length - 1 && speciesBatch.length >= 3) {
      const parentA = speciesBatch[0];
      const parentB = speciesBatch[1];
      a.genome.parentIds = [parentA.id, parentB.id];
      a.genome.generation = 2;
      a.genome.lineageRootId = parentA.genome.lineageRootId ?? parentA.genome.genomeId;
      a.lineageLabel = `Gen 2 · Offspring of ${parentA.name} & ${parentB.name}`;
      a.socialBonds.push({
        targetId: parentA.id,
        targetName: parentA.name,
        kind: 'parent',
        affinity: 86,
      });
      parentA.reproduction.offspringIds.push(a.id);
      parentA.socialBonds.push({
        targetId: a.id,
        targetName: a.name,
        kind: 'offspring',
        affinity: 88,
      });
    }
  }

  return speciesBatch;
}

/**
 * Deterministically spawns Genesis's 8 living species across 6 biological families
 * (balanced 31 active individuals for vibrant ecology + Operation 3.5 performance parity).
 */
export function spawnInitialWildlings(
  generator: ProceduralPlanetGenerator,
  anchor: GeoCoordinates,
  stalkerCount = 4,
): WildlingIndividual[] {
  const seed = generator.params.seed;
  const rng = new SeededRNG(`${seed}-multi-species-spawn-v4`);
  const list: WildlingIndividual[] = [];

  const counts: Record<FunctionalSpeciesId, number> = {
    forest_stalker: stalkerCount,
    prismwing: 4,
    opalfin: 4,
    dewhopper: 4,
    emerald_runner: 4,
    obsidian_shellback: 3,
    jewelback: 4,
    glimmerdart: 4,
  };

  for (const speciesId of ALL_FUNCTIONAL_SPECIES) {
    list.push(...buildSpeciesCohort(generator, anchor, speciesId, counts[speciesId], seed, rng));
  }

  return list;
}

/**
 * Hydrates missing Operation 4 species cohorts when migrating v1/v2/v3 saves
 * without modifying any pre-existing individuals or lineages.
 */
export function spawnMissingSpeciesCohorts(
  generator: ProceduralPlanetGenerator,
  anchor: GeoCoordinates,
  existing: WildlingIndividual[],
): WildlingIndividual[] {
  const seed = generator.params.seed;
  const rng = new SeededRNG(`${seed}-op4-migration-cohorts`);
  const added: WildlingIndividual[] = [];
  const defaultCounts: Record<FunctionalSpeciesId, number> = {
    forest_stalker: 4,
    prismwing: 4,
    opalfin: 4,
    dewhopper: 4,
    emerald_runner: 4,
    obsidian_shellback: 3,
    jewelback: 4,
    glimmerdart: 4,
  };

  for (const sp of ALL_FUNCTIONAL_SPECIES) {
    if (!existing.some((w) => w.speciesId === sp)) {
      added.push(...buildSpeciesCohort(generator, anchor, sp, defaultCounts[sp], seed, rng));
    }
  }
  return added;
}

function pickNaturalIdleBehavior(
  speciesId: FunctionalSpeciesId,
  activity: WildlingActivity,
  personality: WildlingIndividual['personality'],
  rng: () => number,
): WildlingIdleBehavior {
  if (activity === 'resting' || activity === 'sheltering' || activity === 'defending') return 'none';
  const r = rng();
  if (speciesId === 'forest_stalker') {
    if (activity === 'foraging' || activity === 'hunting') return 'sniffing';
    if (r < 0.28) return 'sniffing';
    if (r < 0.54) return 'scanning';
    if (r < 0.74) return 'grooming';
    if (r < 0.9) return 'stretching';
    return 'watching';
  }
  if (speciesId === 'prismwing' || speciesId === 'glimmerdart') {
    if (activity === 'perching') {
      if (r < 0.36) return 'scanning';
      if (r < 0.68) return 'grooming';
      if (r < 0.88) return 'calling';
      return 'watching';
    }
    return r < 0.6 ? 'scanning' : 'calling';
  }
  if (speciesId === 'emerald_runner') {
    if (activity === 'basking') return r < 0.5 ? 'watching' : 'stretching';
    return r < 0.55 ? 'scanning' : 'watching';
  }
  if (speciesId === 'obsidian_shellback') {
    return r < 0.45 ? 'watching' : r < 0.75 ? 'sniffing' : 'stretching';
  }
  if (speciesId === 'jewelback') {
    return r < 0.5 ? 'sniffing' : r < 0.8 ? 'grooming' : 'scanning';
  }
  if (speciesId === 'dewhopper') {
    if (r < 0.36) return 'calling';
    if (r < 0.68) return 'scanning';
    if (r < 0.86) return 'watching';
    return 'stretching';
  }
  return personality.curiosity > 55 && r < 0.5 ? 'scanning' : 'watching';
}

function isGoalUrgent(goal: WildlingGoal): boolean {
  return (
    goal === 'avoid_danger' ||
    goal === 'defend_shell' ||
    goal === 'find_shelter' ||
    goal === 'seek_moisture' ||
    goal === 'find_water' ||
    goal === 'rest' ||
    goal === 'find_food' ||
    goal === 'bask_sun'
  );
}

function stepSingleWildlingCore(params: {
  wildling: WildlingIndividual;
  generator: ProceduralPlanetGenerator;
  climate: RegionalClimateSample;
  foodWeb: Pick<
    FoodWebState,
    | 'floraBiomass'
    | 'nectarAndFruitIndex'
    | 'aquaticPlanktonIndex'
    | 'waterQualityIndex'
    | 'detritusAndSoilNutrients'
    | 'insectPreyIndex'
    | 'habitatInterventions'
    | 'habitatSculptEdits'
  >;
  neighbors: WildlingIndividual[];
  preyIndex: number;
  simDay: number;
  simHour: number;
  deltaSimHours: number;
  rng: () => number;
  lodTier: 'nearby' | 'distant' | 'remote';
  settlementCoords?: GeoCoordinates;
}): {
  updated: WildlingIndividual;
  pollinated: boolean;
  scavenged: boolean;
  shellDefended: boolean;
  foragedLand: boolean;
  foragedWater: boolean;
  predationTargetId: string | null;
  predationSucceeded: boolean;
  mateInitiatedWithId: string | null;
  readyToSpawnOffspring: boolean;
} {
  const {
    wildling,
    generator,
    climate,
    foodWeb,
    neighbors,
    preyIndex,
    simDay,
    simHour,
    deltaSimHours,
    rng,
    lodTier,
    settlementCoords,
  } = params;

  const dt = Math.max(0.05, Math.min(deltaSimHours, 8));
  const needs = { ...wildling.needs };
  const locomotion = { ...wildling.locomotion };
  const navBase = hydrateWildlingNavigation(
    wildling.navigation,
    `${generator.params.seed}-${wildling.id}`,
    wildling.currentGoal,
  );
  const nav: WildlingNavigationState = {
    ...navBase,
    waypoints: navBase.waypoints.map((w) => ({ ...w })),
    destination: navBase.destination ? { ...navBase.destination } : null,
    lastProgressCoords: navBase.lastProgressCoords ? { ...navBase.lastProgressCoords } : null,
    accumulatedSimHours: 0,
  };
  const reproduction = {
    ...wildling.reproduction,
    offspringIds: [...wildling.reproduction.offspringIds],
  };
  const socialBonds = wildling.socialBonds.map((b) => ({ ...b }));
  const memories = [...wildling.recentMemories];
  const g = wildling.genome;
  const p = wildling.personality;
  const speciesId = wildling.speciesId;
  const navWorld = getNavigationWorld(generator, settlementCoords);
  navWorld.syncSculptEdits(foodWeb.habitatSculptEdits, generator);

  const currentSample = generator.sampleAtLatLon(wildling.coords.lat, wildling.coords.lon);
  const localSculpt = evaluateLocalSculptField(wildling.coords, foodWeb.habitatSculptEdits);

  let nearSpring = localSculpt.hasPoolOrWetland;
  let nearGrove = localSculpt.pollinatorBonus > 0.3 || localSculpt.hasFeedingZone;
  let nearShelter = localSculpt.hasLogShelter || localSculpt.shelterBonus > 0.45;
  let nearSanctuary = false;
  const nearBaskRock = localSculpt.hasRockBask || localSculpt.baskingBonus > 0.45;
  const nearPerch = localSculpt.hasNestPerch;

  for (let i = 0; i < foodWeb.habitatInterventions.length; i++) {
    const h = foodWeb.habitatInterventions[i];
    if (angularDistanceDeg(wildling.coords, h.coords) <= h.radiusDeg) {
      if (h.kind === 'freshwater_spring') nearSpring = true;
      else if (h.kind === 'flowering_grove') nearGrove = true;
      else if (h.kind === 'habitat_shelter') nearShelter = true;
      else if (h.kind === 'sanctuary_zone') nearSanctuary = true;
    }
  }

  // 1. Age progression & life-stage transitions
  const nextAgeDays = Math.round((wildling.ageDays + dt / 24) * 100) / 100;
  const nextLifeStage = computeLifeStage(speciesId, nextAgeDays);
  reproduction.mature = nextLifeStage !== 'juvenile';
  if (reproduction.cooldownHours > 0) {
    reproduction.cooldownHours = Math.max(0, reproduction.cooldownHours - dt);
  }
  let readyToSpawnOffspring = false;
  if (reproduction.gestationOrEggHours > 0) {
    reproduction.gestationOrEggHours = Math.max(0, reproduction.gestationOrEggHours - dt);
    if (reproduction.gestationOrEggHours === 0) {
      readyToSpawnOffspring = true;
    }
  }

  // 2. Metabolic & environmental needs decay (ectotherm/armor/flight tradeoffs!)
  const armorMetabolicAdd =
    speciesId === 'obsidian_shellback' ? ((g.armorThickness ?? 1.0) - 0.85) * 0.25 : 0;
  const ectothermSavings =
    speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback' ? 0.82 : 1.0;
  const massMetabolicFactor = (0.78 + g.bodyMass * 0.24 + armorMetabolicAdd) * ectothermSavings;
  const elderFactor = nextLifeStage === 'elder' ? 1.12 : 1.0;

  needs.hunger = clamp(needs.hunger - dt * 1.85 * massMetabolicFactor, 12, 100);
  needs.hydration = clamp(
    needs.hydration -
      dt * (climate.condition === 'drought' ? 2.8 : 1.55) * (1.25 - g.traits.moistureEfficiency / 180) +
      (speciesId === 'opalfin' ? dt * 3.5 : nearSpring ? dt * 1.8 : 0),
    14,
    100,
  );
  needs.energy = clamp(needs.energy - dt * 1.55 * massMetabolicFactor * elderFactor, 10, 100);
  needs.rest = clamp(needs.rest - dt * 1.3 * elderFactor, 10, 100);

  if (speciesId === 'dewhopper') {
    const inWaterOrRain =
      !currentSample.isLand ||
      currentSample.biome === 'shoreline' ||
      climate.condition === 'rain' ||
      climate.condition === 'mist' ||
      nearSpring;
    const moistureDelta = inWaterOrRain
      ? dt * 6.5
      : climate.condition === 'drought'
        ? -dt * 5.2
        : (currentSample.moisture - 0.52) * dt * 5.6;
    needs.moisture = clamp(needs.moisture + moistureDelta, 12, 100);
  } else if (speciesId === 'opalfin') {
    needs.moisture = clamp(foodWeb.waterQualityIndex, 35, 100);
  } else {
    needs.moisture = clamp(needs.hydration * 0.65 + climate.effectiveMoisture * 35, 25, 100);
  }

  const idealTemp =
    speciesId === 'opalfin'
      ? 14
      : speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback'
        ? 23
        : speciesId === 'dewhopper' || speciesId === 'glimmerdart'
          ? 19
          : speciesId === 'prismwing' || speciesId === 'jewelback'
            ? 18
            : 15;
  const isDaytime = simHour >= 6.5 && simHour <= 18.5;
  const sunBaskBonus =
    (speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback') &&
    isDaytime &&
    climate.condition === 'clear' &&
    nearBaskRock
      ? 10
      : 0;
  const tempDiff = Math.abs(climate.effectiveTempC - idealTemp);
  const coldShield =
    climate.effectiveTempC < idealTemp ? g.traits.coldTolerance / 100 : g.traits.heatTolerance / 100;
  const stormPenalty =
    climate.condition === 'storm' && !nearShelter && speciesId !== 'opalfin' ? 18 : 0;
  const targetComfort = clamp(
    96 -
      Math.max(0, tempDiff - 5) * (2.2 - coldShield * 1.2) -
      stormPenalty +
      sunBaskBonus +
      (nearSanctuary ? 8 : 0),
    20,
    100,
  );
  needs.comfort = clamp(needs.comfort + (targetComfort - needs.comfort) * Math.min(1, 0.3 * dt), 18, 100);

  // 3. Individual diurnal rhythm
  const personalClock = (simHour + nav.schedulePhaseOffset) % 24;
  const isPersonalRestWindow =
    speciesId === 'forest_stalker'
      ? personalClock >= 11.5 && personalClock <= 14.2
      : speciesId === 'prismwing' || speciesId === 'glimmerdart' || speciesId === 'emerald_runner'
        ? personalClock >= 22.0 || personalClock <= 3.5
        : speciesId === 'dewhopper'
          ? personalClock >= 13.0 && personalClock <= 15.8
          : personalClock >= 2.0 && personalClock <= 4.2;

  // 4. Spatial perception (predators, prey, conspecifics, mates, offspring)
  let nearestPredator: WildlingIndividual | null = null;
  let nearestPrey: WildlingIndividual | null = null;
  let nearestSameSpecies: WildlingIndividual | null = null;
  let nearestMateCandidate: WildlingIndividual | null = null;
  let nearestOffspring: WildlingIndividual | null = null;
  let nearestPredDist = 999;
  let nearestPreyDist = 999;
  let nearestSameDist = 999;

  if (lodTier !== 'remote') {
    for (let i = 0; i < neighbors.length; i++) {
      const n = neighbors[i];
      const d = angularDistanceDeg(wildling.coords, n.coords);
      if (n.speciesId === speciesId) {
        if (d < nearestSameDist) {
          nearestSameDist = d;
          nearestSameSpecies = n;
        }
        if (
          reproduction.offspringIds.includes(n.id) &&
          (!nearestOffspring || d < angularDistanceDeg(wildling.coords, nearestOffspring.coords))
        ) {
          nearestOffspring = n;
        }
        if (
          !nearestMateCandidate &&
          d < 14 &&
          assessBreedingCompatibility(wildling, n).compatible
        ) {
          nearestMateCandidate = n;
        }
      } else {
        // Rare close-subfamily natural cross check (very low probability; handled in mating roll)
        if (!nearestMateCandidate && d < 8) {
          const cross = assessBreedingCompatibility(wildling, n);
          if (cross.compatible && cross.isRareCloseCross && rng() < 0.015) {
            nearestMateCandidate = n;
          }
        }

        // Predator detection
        const isPredatorForMe =
          (speciesId !== 'forest_stalker' &&
            speciesId !== 'opalfin' &&
            n.speciesId === 'forest_stalker') ||
          ((speciesId === 'jewelback' || speciesId === 'glimmerdart') &&
            (n.speciesId === 'emerald_runner' || n.speciesId === 'dewhopper'));
        if (isPredatorForMe) {
          const threatSenseRange =
            speciesId === 'prismwing' || speciesId === 'emerald_runner'
              ? 9.5
              : speciesId === 'obsidian_shellback'
                ? 6.5
                : 8.5;
          if (d < threatSenseRange && d < nearestPredDist) {
            nearestPredDist = d;
            nearestPredator = n;
          }
        }

        // Prey detection
        const isPreyForMe =
          (speciesId === 'forest_stalker' &&
            (n.speciesId === 'dewhopper' ||
              n.speciesId === 'emerald_runner' ||
              n.speciesId === 'obsidian_shellback' ||
              (n.speciesId === 'prismwing' && n.locomotion.medium !== 'air'))) ||
          (speciesId === 'emerald_runner' &&
            (n.speciesId === 'jewelback' ||
              (n.speciesId === 'glimmerdart' && n.locomotion.medium !== 'air')));
        if (isPreyForMe && d < 11.0 && d < nearestPreyDist) {
          nearestPreyDist = d;
          nearestPrey = n;
        }
      }
    }
  }

  nav.goalCommitHours = Math.max(0, nav.goalCommitHours - dt);
  nav.travelCooldownHours = Math.max(0, nav.travelCooldownHours - dt);

  // 5. LAYERED AUTONOMOUS DECISION ENGINE
  let goal: WildlingGoal = wildling.currentGoal;
  let activity: WildlingActivity = wildling.activity;
  let statusNote = wildling.statusNote;
  let targetCoords: GeoCoordinates | null = nav.destination;
  let pollinated = false;
  let scavenged = false;
  let shellDefended = false;
  let foragedLand = false;
  let foragedWater = false;
  let predationTargetId: string | null = null;
  let predationSucceeded = false;
  let mateInitiatedWithId: string | null = null;
  let shouldMove = true;
  let speedMultiplier = 1.0;

  const severeStorm = climate.condition === 'storm' && climate.windSpeedKmh > 46;
  const predatorThreat =
    nearestPredator !== null && !nearSanctuary && (p.caution > 28 || needs.energy < 65 || speciesId === 'obsidian_shellback');

  const atWaterSpot =
    speciesId === 'opalfin' ||
    !currentSample.isLand ||
    currentSample.biome === 'shoreline' ||
    nearSpring ||
    (nav.destination !== null &&
      (goal === 'find_water' || goal === 'seek_moisture') &&
      angularDistanceDeg(wildling.coords, nav.destination) <= 2.8);
  const atShelterSpot =
    nearShelter ||
    nearSanctuary ||
    currentSample.biome === 'lush_forest' ||
    (nav.destination !== null &&
      goal === 'find_shelter' &&
      angularDistanceDeg(wildling.coords, nav.destination) <= 2.8);
  const atBaskSpot =
    nearBaskRock ||
    currentSample.biome === 'highland_steppe' ||
    currentSample.biome === 'arid_basin' ||
    (nav.destination !== null &&
      goal === 'bask_sun' &&
      angularDistanceDeg(wildling.coords, nav.destination) <= 2.8);
  const atFoodSpot =
    nearGrove ||
    (speciesId === 'opalfin' && !currentSample.isLand) ||
    ((speciesId === 'dewhopper' || speciesId === 'glimmerdart') &&
      (currentSample.biome === 'shoreline' || !currentSample.isLand || nearSpring)) ||
    (speciesId === 'jewelback' &&
      (currentSample.biome === 'lush_forest' || nearShelter || nearGrove)) ||
    (speciesId !== 'opalfin' &&
      (currentSample.biome === 'lush_forest' ||
        currentSample.biome === 'temperate_plains' ||
        currentSample.biome === 'highland_steppe') &&
      nav.destination !== null &&
      (goal === 'find_food' || goal === 'scavenge_detritus' || goal === 'pollinate_flowers') &&
      angularDistanceDeg(wildling.coords, nav.destination) <= 3.0);

  const canSwitchGoal = nav.goalCommitHours <= 0 || !nav.destination;
  let selectedGoal: WildlingGoal = goal;

  // LAYER 1: Threat Response (Obsidian Shellback braces armor; others evade!)
  if (predatorThreat) {
    selectedGoal = speciesId === 'obsidian_shellback' ? 'defend_shell' : 'avoid_danger';
  }
  // LAYER 2: Urgent Survival Needs & Ectotherm Thermoregulation
  else if (severeStorm && speciesId !== 'opalfin') {
    selectedGoal = 'find_shelter';
  } else if (speciesId === 'dewhopper' && needs.moisture < 46) {
    selectedGoal = 'seek_moisture';
  } else if (speciesId !== 'opalfin' && needs.hydration < 42) {
    selectedGoal = 'find_water';
  } else if (
    (speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback') &&
    isDaytime &&
    climate.condition !== 'storm' &&
    (needs.comfort < 68 || (climate.effectiveTempC < 18 && needs.energy < 66))
  ) {
    selectedGoal = 'bask_sun';
  } else if (
    needs.rest < 34 ||
    needs.energy < 30 ||
    ((speciesId === 'prismwing' || speciesId === 'glimmerdart') && locomotion.flightStamina < 24) ||
    (isPersonalRestWindow && needs.rest < 58 && canSwitchGoal)
  ) {
    selectedGoal = 'rest';
  } else if (needs.hunger < 54) {
    selectedGoal =
      speciesId === 'jewelback'
        ? 'scavenge_detritus'
        : speciesId === 'glimmerdart' && rng() < 0.45
          ? 'pollinate_flowers'
          : 'find_food';
  }
  // LAYER 3: Persistent active goal commitment
  else if (!canSwitchGoal && nav.destination && angularDistanceDeg(wildling.coords, nav.destination) > 2.4) {
    selectedGoal = goal;
  }
  // LAYER 4 & 5: Offspring protection, mating, ecological specialty & social bonds
  else if (
    nearestOffspring &&
    p.protectiveness > 56 &&
    angularDistanceDeg(wildling.coords, nearestOffspring.coords) > 4.2
  ) {
    selectedGoal = 'protect_offspring';
  } else if (
    nearestMateCandidate &&
    reproduction.mature &&
    reproduction.cooldownHours <= 0 &&
    reproduction.gestationOrEggHours <= 0 &&
    needs.health >= 68 &&
    needs.hunger >= 58 &&
    needs.energy >= 52 &&
    rng() < (nearSanctuary ? 0.34 : 0.2) * dt
  ) {
    selectedGoal = 'find_mate';
  } else if (speciesId === 'opalfin') {
    selectedGoal = 'school_migrate';
  } else if (speciesId === 'jewelback' && rng() < 0.48) {
    selectedGoal = rng() < 0.65 ? 'scavenge_detritus' : 'pollinate_flowers';
  } else if (speciesId === 'glimmerdart' && rng() < 0.5) {
    selectedGoal = 'pollinate_flowers';
  } else if (speciesId === 'emerald_runner' && isDaytime && rng() < 0.32) {
    selectedGoal = rng() < 0.5 ? 'bask_sun' : 'climb_perch';
  } else if (
    nearestSameSpecies &&
    nearestSameDist < 9.5 &&
    p.sociability > p.solitaryBias - 8 &&
    rng() < 0.32
  ) {
    selectedGoal = 'socialize';
  } else if (p.territoriality > 74 && angularDistanceDeg(wildling.coords, wildling.homeCoords) > 38) {
    selectedGoal = 'return_habitat';
  } else {
    selectedGoal = 'explore';
  }

  const goalChanged = selectedGoal !== goal;
  goal = selectedGoal;
  nav.lastDecisionGoal = goal;

  const arrivedAtDest =
    nav.destination !== null && angularDistanceDeg(wildling.coords, nav.destination) <= 2.5;

  // Execute Goal Logic
  if (goal === 'defend_shell' && speciesId === 'obsidian_shellback' && nearestPredator) {
    activity = 'defending';
    shouldMove = false;
    shellDefended = true;
    nav.idleBehavior = 'none';
    needs.energy = clamp(needs.energy - dt * 2.2, 12, 100);
    statusNote = `${wildling.name} dropped its obsidian carapace flat against the rock, bracing against ${nearestPredator.name}.`;
    if (rng() < 0.22) {
      memories.unshift(`Day ${simDay}: Braced obsidian armor to deter ${nearestPredator.name}.`);
    }
  } else if (goal === 'avoid_danger' && nearestPredator) {
    activity =
      speciesId === 'prismwing'
        ? 'gliding'
        : speciesId === 'glimmerdart'
          ? 'hovering'
          : speciesId === 'emerald_runner'
            ? 'climbing'
            : 'evading';
    speedMultiplier = speciesId === 'emerald_runner' || speciesId === 'glimmerdart' ? 1.56 : 1.46;
    const awayHeading = headingBetweenCoords(nearestPredator.coords, wildling.coords);
    const escapeTarget = stepCoordsAlongHeading(wildling.coords, awayHeading, 11);
    nav.destination = escapeTarget;
    nav.destinationLabel = 'Safe Escape Route';
    nav.waypoints = [escapeTarget];
    nav.goalCommitHours = 1.25;
    nav.travelCooldownHours = 0;
    nav.idleBehavior = 'none';
    targetCoords = escapeTarget;
    needs.energy = clamp(needs.energy - dt * 3.0, 10, 100);
    if (speciesId === 'prismwing' || speciesId === 'glimmerdart') {
      locomotion.medium = 'air';
      locomotion.altitudeOffset = speciesId === 'prismwing' ? 0.11 : 0.062;
      locomotion.isGliding = false;
      locomotion.flightStamina = clamp(locomotion.flightStamina - dt * 11, 12, 100);
      statusNote = `${wildling.name} darted skyward to evade ${nearestPredator.name} (${nearestPredator.speciesName}).`;
    } else if (speciesId === 'emerald_runner') {
      locomotion.medium = 'land';
      locomotion.altitudeOffset = 0.008;
      statusNote = `${wildling.name} scrambled up steep basalt cover to escape ${nearestPredator.name}.`;
    } else {
      statusNote = `${wildling.name} retreated into thick cover to hide from ${nearestPredator.name}.`;
    }
    if (rng() < 0.25) {
      memories.unshift(`Day ${simDay}: Evaded ${nearestPredator.name} near ${currentSample.biome.replace(/_/g, ' ')}.`);
    }
  } else if (goal === 'bask_sun' && (speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback')) {
    if (atBaskSpot) {
      activity = 'basking';
      shouldMove = false;
      const thermalGain = nearBaskRock ? 22 : 15;
      needs.comfort = clamp(needs.comfort + dt * thermalGain, 0, 100);
      needs.energy = clamp(needs.energy + dt * 12, 0, 100);
      needs.rest = clamp(needs.rest + dt * 8, 0, 100);
      nav.idleBehavior = 'watching';
      locomotion.altitudeOffset = 0;
      statusNote = nearBaskRock
        ? `${wildling.name} is soaking solar warmth on sculpted basking rocks.`
        : `${wildling.name} flattened onto a sun-warmed ledge to raise core temperature.`;
      if (needs.comfort > 88 && needs.energy > 80) {
        nav.destination = null;
        nav.waypoints = [];
        nav.goalCommitHours = 0;
      }
    } else {
      activity = speciesId === 'emerald_runner' ? 'climbing' : 'exploring';
      speedMultiplier = 1.08;
      if (goalChanged || !nav.destination || arrivedAtDest) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'bask_sun',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 2.4;
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      statusNote = `${wildling.name} is seeking ${nav.destinationLabel ?? 'sun-warmed stone'} to bask.`;
    }
  } else if (goal === 'climb_perch' && speciesId === 'emerald_runner') {
    activity = 'climbing';
    locomotion.medium = 'land';
    locomotion.altitudeOffset = 0.009;
    speedMultiplier = 1.12;
    if (goalChanged || !nav.destination || arrivedAtDest) {
      const plan = selectAutonomousDestination({
        wildling,
        goal: 'climb_perch',
        generator,
        navWorld,
        interventions: foodWeb.habitatInterventions,
        rng,
      });
      nav.destination = plan.destination;
      nav.destinationLabel = plan.label;
      nav.waypoints = plan.waypoints;
      nav.goalCommitHours = 2.2;
    }
    targetCoords = nav.waypoints[0] ?? nav.destination;
    statusNote = `${wildling.name} is scaling rocky ledges and bark perches toward ${nav.destinationLabel ?? 'an overlook'}.`;
  } else if (goal === 'find_shelter') {
    if (atShelterSpot) {
      activity = 'sheltering';
      shouldMove = false;
      needs.rest = clamp(needs.rest + dt * 5.2, 0, 100);
      needs.energy = clamp(needs.energy + dt * 3.4, 0, 100);
      needs.comfort = clamp(needs.comfort + dt * 10, 0, 100);
      if (speciesId === 'prismwing' || speciesId === 'glimmerdart') {
        locomotion.medium = 'perch';
        locomotion.altitudeOffset = speciesId === 'prismwing' ? 0.022 : 0.012;
        locomotion.isGliding = false;
        locomotion.flightStamina = clamp(locomotion.flightStamina + dt * 16, 0, 100);
      }
      nav.idleBehavior = 'watching';
      statusNote = nearShelter
        ? `${wildling.name} took refuge inside sheltered cover during rough weather.`
        : `${wildling.name} is hunkered under ${nav.destinationLabel ?? 'dense foliage'} to wait out storm winds.`;
    } else {
      activity =
        speciesId === 'prismwing'
          ? 'gliding'
          : speciesId === 'glimmerdart'
            ? 'hovering'
            : speciesId === 'dewhopper'
              ? 'hopping'
              : 'exploring';
      speedMultiplier = 1.24;
      if (goalChanged || !nav.destination || arrivedAtDest) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'find_shelter',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 2.4;
        nav.travelCooldownHours = 0;
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      statusNote = `${wildling.name} is traveling toward ${nav.destinationLabel ?? 'shelter'} ahead of storm winds.`;
    }
  } else if (goal === 'seek_moisture' && speciesId === 'dewhopper') {
    if (atWaterSpot && (!currentSample.isLand || currentSample.biome === 'shoreline' || nearSpring)) {
      activity = currentSample.isLand ? 'drinking' : 'swimming';
      shouldMove = false;
      needs.moisture = clamp(needs.moisture + dt * (nearSpring ? 24 : 18), 0, 100);
      needs.hydration = clamp(needs.hydration + dt * 16, 0, 100);
      nav.idleBehavior = 'calling';
      if (needs.moisture > 84) {
        nav.destination = null;
        nav.waypoints = [];
        nav.goalCommitHours = 0;
      }
      statusNote = nearSpring
        ? `${wildling.name} is soaking in a sculpted pool/spring to rehydrate its dermal membrane.`
        : `${wildling.name} is rehydrating along ${nav.destinationLabel ?? 'damp shoreline shallows'}.`;
    } else {
      activity = 'hopping';
      speedMultiplier = 1.22;
      if (goalChanged || !nav.destination || arrivedAtDest) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'seek_moisture',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 2.5;
        nav.travelCooldownHours = 0;
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      statusNote = `${wildling.name} is hopping toward ${nav.destinationLabel ?? 'wetland shallows'} to replenish skin moisture.`;
    }
  } else if (goal === 'find_water' && speciesId !== 'opalfin') {
    if (atWaterSpot) {
      activity = 'drinking';
      shouldMove = false;
      const waterGain = nearSpring ? 26 : climate.effectiveMoisture > 0.45 ? 22 : 16;
      needs.hydration = clamp(needs.hydration + dt * waterGain, 0, 100);
      needs.energy = clamp(needs.energy + dt * 2.5, 0, 100);
      nav.idleBehavior = 'sniffing';
      if (speciesId === 'prismwing' || speciesId === 'glimmerdart') {
        locomotion.medium = 'land';
        locomotion.altitudeOffset = 0;
        locomotion.isGliding = false;
      }
      if (needs.hydration > 86) {
        nav.destination = null;
        nav.waypoints = [];
        nav.goalCommitHours = 0;
        nav.travelCooldownHours = 0.25;
      }
      statusNote = nearSpring
        ? `${wildling.name} is drinking calmly at a nurtured pool or spring.`
        : `${wildling.name} arrived at ${nav.destinationLabel ?? 'fresh water'} and is rehydrating.`;
    } else {
      activity =
        speciesId === 'prismwing'
          ? 'gliding'
          : speciesId === 'glimmerdart'
            ? 'hovering'
            : speciesId === 'dewhopper'
              ? 'hopping'
              : 'exploring';
      speedMultiplier = 1.18;
      if (goalChanged || !nav.destination || arrivedAtDest) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'find_water',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 2.6;
        nav.travelCooldownHours = 0;
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      statusNote = `${wildling.name} is traveling to ${nav.destinationLabel ?? 'freshwater'} to drink.`;
    }
  } else if (goal === 'rest') {
    activity = speciesId === 'prismwing' || speciesId === 'glimmerdart' ? 'perching' : 'resting';
    shouldMove = false;
    needs.rest = clamp(needs.rest + dt * 16, 0, 100);
    needs.energy = clamp(needs.energy + dt * 14, 0, 100);
    needs.health = clamp(needs.health + dt * 3.0, 0, 100);
    nav.idleBehavior = 'none';
    if (speciesId === 'prismwing' || speciesId === 'glimmerdart') {
      locomotion.medium = 'perch';
      locomotion.altitudeOffset = speciesId === 'prismwing' ? 0.024 : 0.012;
      locomotion.isGliding = false;
      const perchBonus = nearPerch ? 8 : 0;
      locomotion.flightStamina = clamp(locomotion.flightStamina + dt * (26 + perchBonus), 0, 100);
      statusNote =
        speciesId === 'glimmerdart'
          ? `${wildling.name} folded its four glassy wings onto a reed stem to recover flight stamina.`
          : `${wildling.name} is perched high in a canopy bough restoring wing stamina.`;
    } else if (speciesId === 'opalfin') {
      statusNote = `${wildling.name} is hovering calmly in sheltered reef eddies to rest.`;
    } else {
      statusNote = `${wildling.name} settled into shaded cover to conserve energy and recover.`;
    }
    if (
      needs.rest > 82 &&
      needs.energy > 76 &&
      ((speciesId !== 'prismwing' && speciesId !== 'glimmerdart') || locomotion.flightStamina > 74)
    ) {
      nav.goalCommitHours = 0;
      nav.travelCooldownHours = 0.2;
      nav.destination = null;
      nav.waypoints = [];
    } else if (goalChanged) {
      nav.goalCommitHours = 1.4;
    }
  } else if (goal === 'scavenge_detritus' && speciesId === 'jewelback') {
    if (atFoodSpot || localSculpt.hasLogShelter) {
      activity = 'scavenging';
      shouldMove = false;
      scavenged = true;
      foragedLand = true;
      if (rng() < 0.4) pollinated = true;
      const detritusYield = ((foodWeb.detritusAndSoilNutrients + (localSculpt.hasLogShelter ? 18 : 0)) / 70) * 20;
      needs.hunger = clamp(needs.hunger + dt * detritusYield, 0, 100);
      needs.energy = clamp(needs.energy + dt * 8, 0, 100);
      nav.idleBehavior = 'sniffing';
      statusNote = localSculpt.hasLogShelter
        ? `${wildling.name} is breaking down mossy shelter logs, returning rich nutrients to the soil.`
        : `${wildling.name} is scavenging fallen timber and leaf litter across the forest floor.`;
      if (needs.hunger > 86) {
        nav.destination = null;
        nav.waypoints = [];
        nav.goalCommitHours = 0;
      }
    } else {
      activity = 'climbing';
      speedMultiplier = 1.1;
      if (goalChanged || !nav.destination || arrivedAtDest) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'scavenge_detritus',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 2.6;
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      statusNote = `${wildling.name} is scuttling on six legs toward ${nav.destinationLabel ?? 'fallen forest timber'}.`;
    }
  } else if (goal === 'pollinate_flowers' && (speciesId === 'glimmerdart' || speciesId === 'jewelback')) {
    if (atFoodSpot || nearGrove) {
      activity = 'pollinating';
      pollinated = true;
      foragedLand = true;
      shouldMove = speciesId === 'glimmerdart';
      speedMultiplier = 0.72;
      const yieldAmt = ((foodWeb.nectarAndFruitIndex + (foodWeb.insectPreyIndex ?? 72)) * 0.5 / 72) * 20;
      needs.hunger = clamp(needs.hunger + dt * yieldAmt, 0, 100);
      needs.energy = clamp(needs.energy + dt * 6, 0, 100);
      if (speciesId === 'glimmerdart') {
        locomotion.medium = 'air';
        locomotion.altitudeOffset = 0.042;
        locomotion.flightStamina = clamp(locomotion.flightStamina - dt * 9.5, 10, 100);
        statusNote = `${wildling.name} is hovering from blossom to blossom, pollinating and snapping wetland midges.`;
      } else {
        nav.idleBehavior = 'sniffing';
        statusNote = `${wildling.name} is brushing pollen across woodland blossoms.`;
      }
      if (needs.hunger > 86 || (speciesId === 'glimmerdart' && locomotion.flightStamina < 28)) {
        nav.destination = null;
        nav.waypoints = [];
        nav.goalCommitHours = 0;
      }
    } else {
      activity = speciesId === 'glimmerdart' ? 'hovering' : 'foraging';
      speedMultiplier = 1.15;
      if (goalChanged || !nav.destination || arrivedAtDest) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'pollinate_flowers',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 2.6;
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      if (speciesId === 'glimmerdart') {
        locomotion.medium = 'air';
        locomotion.altitudeOffset = 0.052;
        locomotion.flightStamina = clamp(locomotion.flightStamina - dt * 8.5, 10, 100);
      }
      statusNote = `${wildling.name} is darting toward ${nav.destinationLabel ?? 'flowering wetland banks'}.`;
    }
  } else if (goal === 'find_food') {
    if (
      (speciesId === 'forest_stalker' || speciesId === 'emerald_runner') &&
      nearestPrey &&
      nearestPreyDist < 11.0 &&
      !nearSanctuary
    ) {
      activity = 'hunting';
      speedMultiplier = 1.42;
      targetCoords = nearestPrey.coords;
      nav.destination = { ...nearestPrey.coords };
      nav.destinationLabel = `Tracking ${nearestPrey.speciesName}`;
      nav.waypoints = [{ ...nearestPrey.coords }];
      nav.idleBehavior = 'none';
      if (nearestPreyDist < 4.2) {
        const huntEnergyCost = dt * (4.0 * g.bodyMass);
        needs.energy = clamp(needs.energy - huntEnergyCost, 12, 100);
        const hunterScore = g.traits.tracking * 0.45 + g.traits.agility * 0.35 + p.boldness * 0.2;
        // Obsidian Shellback armor dramatically deters predation (not invulnerable, but costly!)
        const armorDeterrence =
          nearestPrey.speciesId === 'obsidian_shellback'
            ? 32 + ((nearestPrey.genome.armorThickness ?? 1.1) - 1) * 28
            : nearestPrey.speciesId === 'jewelback'
              ? 12
              : 0;
        const preyEscapeScore =
          nearestPrey.genome.traits.agility * 0.45 +
          nearestPrey.genome.traits.sensoryAcuity * 0.25 +
          nearestPrey.personality.caution * 0.2 +
          armorDeterrence +
          (nearestPrey.speciesId === 'prismwing' ? 18 : 8);
        const successProb = clamp(0.28 + (hunterScore - preyEscapeScore) / 140, 0.08, 0.62);
        predationTargetId = nearestPrey.id;
        if (rng() < successProb) {
          predationSucceeded = true;
          foragedLand = true;
          needs.hunger = clamp(needs.hunger + 34, 0, 100);
          needs.energy = clamp(needs.energy + 12, 0, 100);
          nav.destination = null;
          nav.waypoints = [];
          nav.goalCommitHours = 0;
          nav.travelCooldownHours = 0.45;
          statusNote = `${wildling.name} executed a swift ambush in ${nearestPrey.speciesName} habitat and secured prey.`;
          memories.unshift(`Day ${simDay}: Successful hunt (${nearestPrey.speciesName} territory).`);
        } else {
          needs.hunger = clamp(needs.hunger + 5, 0, 100);
          statusNote =
            nearestPrey.speciesId === 'obsidian_shellback'
              ? `${wildling.name} broke off its approach after ${nearestPrey.name} braced its obsidian carapace.`
              : `${wildling.name} pursued ${nearestPrey.name}, who slipped away into cover.`;
        }
      } else {
        statusNote = `${wildling.name} is tracking ${nearestPrey.speciesName} trails through the terrain.`;
      }
    } else if (atFoodSpot) {
      shouldMove = speciesId === 'opalfin' || speciesId === 'glimmerdart';
      speedMultiplier = 0.65;
      if (speciesId === 'prismwing') {
        activity = rng() < 0.62 || nearGrove ? 'pollinating' : 'foraging';
        foragedLand = true;
        pollinated = true;
        const nectarYield = ((foodWeb.nectarAndFruitIndex + (nearGrove ? 18 : 0)) / 72) * 20;
        needs.hunger = clamp(needs.hunger + dt * nectarYield, 0, 100);
        needs.energy = clamp(needs.energy + dt * 8, 0, 100);
        locomotion.medium = 'perch';
        locomotion.altitudeOffset = 0.025;
        locomotion.isGliding = false;
        locomotion.flightStamina = clamp(locomotion.flightStamina + dt * 12, 0, 100);
        nav.idleBehavior = 'scanning';
        statusNote = nearGrove
          ? `${wildling.name} is sipping nectar and pollinating a flowering grove.`
          : `${wildling.name} is foraging canopy fruit at ${nav.destinationLabel ?? 'the woodland canopy'}.`;
      } else if (speciesId === 'opalfin') {
        activity = 'foraging';
        foragedWater = true;
        const planktonYield = (foodWeb.aquaticPlanktonIndex / 72) * 22;
        needs.hunger = clamp(needs.hunger + dt * planktonYield, 0, 100);
        needs.energy = clamp(needs.energy + dt * 8, 0, 100);
        locomotion.medium = 'water';
        locomotion.altitudeOffset = -(0.009 + rng() * 0.008);
        statusNote = `${wildling.name} is skimming glowing coastal plankton blooms along ${nav.destinationLabel ?? 'the shelf'}.`;
      } else if (speciesId === 'dewhopper' || speciesId === 'glimmerdart') {
        activity = speciesId === 'glimmerdart' ? 'hunting' : 'foraging';
        foragedLand = true;
        if (speciesId === 'glimmerdart') pollinated = rng() < 0.4;
        const insectYield =
          (((foodWeb.insectPreyIndex ?? 74) * 0.6 + foodWeb.floraBiomass * 0.4) / 70) * 21;
        needs.hunger = clamp(needs.hunger + dt * insectYield, 0, 100);
        needs.energy = clamp(needs.energy + dt * 7, 0, 100);
        if (speciesId === 'glimmerdart') {
          locomotion.medium = 'air';
          locomotion.altitudeOffset = 0.044;
          locomotion.flightStamina = clamp(locomotion.flightStamina - dt * 8, 12, 100);
          statusNote = `${wildling.name} is intercepting wetland insects on rapid hovering wings.`;
        } else {
          nav.idleBehavior = 'scanning';
          statusNote = `${wildling.name} is darting after wetland insects at ${nav.destinationLabel ?? 'the moist bank'}.`;
        }
      } else if (speciesId === 'obsidian_shellback') {
        activity = 'foraging';
        foragedLand = true;
        scavenged = rng() < 0.35;
        const grazeYield = ((foodWeb.floraBiomass * 0.65 + foodWeb.detritusAndSoilNutrients * 0.35) / 72) * 19;
        needs.hunger = clamp(needs.hunger + dt * grazeYield, 0, 100);
        needs.energy = clamp(needs.energy + dt * 7, 0, 100);
        nav.idleBehavior = 'sniffing';
        statusNote = `${wildling.name} is grazing tough upland shrubs and lichen around ${nav.destinationLabel ?? 'rocky terraces'}.`;
      } else if (speciesId === 'emerald_runner') {
        activity = 'hunting';
        foragedLand = true;
        const insectYield = (((foodWeb.insectPreyIndex ?? 74) * 0.7 + foodWeb.floraBiomass * 0.3) / 70) * 22;
        needs.hunger = clamp(needs.hunger + dt * insectYield, 0, 100);
        needs.energy = clamp(needs.energy + dt * 7, 0, 100);
        nav.idleBehavior = 'scanning';
        statusNote = `${wildling.name} is snapping quick-moving insects along sunlit bark and boulders.`;
      } else {
        activity = rng() < 0.55 ? 'hunting' : 'foraging';
        foragedLand = true;
        const yieldScale = (preyIndex * 0.55 + foodWeb.floraBiomass * 0.45) / 70;
        needs.hunger = clamp(needs.hunger + dt * 20 * yieldScale, 0, 100);
        needs.energy = clamp(needs.energy + dt * 6, 0, 100);
        nav.idleBehavior = 'sniffing';
        statusNote =
          activity === 'hunting'
            ? `${wildling.name} is stalking small woodland prey at ${nav.destinationLabel ?? 'the forest margin'}.`
            : `${wildling.name} is foraging forest roots and berries at ${nav.destinationLabel ?? 'the grove'}.`;
      }
      if (needs.hunger > 84) {
        nav.destination = null;
        nav.waypoints = [];
        nav.goalCommitHours = 0;
        nav.travelCooldownHours = 0.35;
      }
    } else {
      activity =
        speciesId === 'prismwing'
          ? 'gliding'
          : speciesId === 'glimmerdart'
            ? 'hovering'
            : speciesId === 'opalfin'
              ? 'swimming'
              : speciesId === 'dewhopper'
                ? 'hopping'
                : speciesId === 'emerald_runner'
                  ? 'climbing'
                  : 'foraging';
      speedMultiplier = 1.15;
      if (goalChanged || !nav.destination || arrivedAtDest) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'find_food',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 3.0;
        nav.travelCooldownHours = 0;
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      statusNote = `${wildling.name} is journeying to ${nav.destinationLabel ?? 'foraging grounds'} for food.`;
    }
  } else if (goal === 'protect_offspring' && nearestOffspring) {
    activity =
      speciesId === 'opalfin'
        ? 'schooling'
        : speciesId === 'prismwing'
          ? 'gliding'
          : speciesId === 'glimmerdart'
            ? 'hovering'
            : 'socializing';
    targetCoords = nearestOffspring.coords;
    nav.destination = { ...nearestOffspring.coords };
    nav.destinationLabel = `Near ${nearestOffspring.name}`;
    nav.waypoints = [{ ...nearestOffspring.coords }];
    nav.goalCommitHours = 1.5;
    statusNote = `${wildling.name} is keeping watch beside juvenile ${nearestOffspring.name}.`;
  } else if (goal === 'find_mate' && nearestMateCandidate) {
    activity = 'courting';
    mateInitiatedWithId = nearestMateCandidate.id;
    targetCoords = nearestMateCandidate.coords;
    nav.destination = { ...nearestMateCandidate.coords };
    nav.destinationLabel = `Courting ${nearestMateCandidate.name}`;
    nav.waypoints = [{ ...nearestMateCandidate.coords }];
    if (angularDistanceDeg(wildling.coords, nearestMateCandidate.coords) < 5.0) {
      const compat = assessBreedingCompatibility(wildling, nearestMateCandidate);
      if (compat.compatible && rng() <= compat.fertilityModifier) {
        reproduction.mateId = nearestMateCandidate.id;
        reproduction.gestationOrEggHours =
          speciesId === 'forest_stalker' || speciesId === 'obsidian_shellback' ? 36 : 22;
        reproduction.cooldownHours = 72;
        activity = 'nesting';
        shouldMove = false;
        nav.destination = null;
        nav.waypoints = [];
        nav.goalCommitHours = 1.0;
        statusNote = `${wildling.name} bonded with ${nearestMateCandidate.name} to establish a new ${wildling.speciesName} lineage.`;
        memories.unshift(`Day ${simDay}: Courted and paired with ${nearestMateCandidate.name}.`);
        const existingBond = socialBonds.find((b) => b.targetId === nearestMateCandidate!.id);
        if (existingBond) {
          existingBond.kind = 'mate';
          existingBond.affinity = clamp(existingBond.affinity + 18, 0, 100);
        } else {
          socialBonds.push({
            targetId: nearestMateCandidate.id,
            targetName: nearestMateCandidate.name,
            kind: 'mate',
            affinity: 82,
          });
        }
      } else {
        reproduction.cooldownHours = 18;
        nav.destination = null;
        nav.goalCommitHours = 0;
        statusNote = `${wildling.name} courted ${nearestMateCandidate.name}, though no clutch formed this cycle.`;
      }
    } else {
      statusNote = `${wildling.name} is traveling to court ${nearestMateCandidate.name}.`;
    }
  } else if (goal === 'socialize' && nearestSameSpecies) {
    activity = speciesId === 'opalfin' ? 'schooling' : 'socializing';
    targetCoords = nearestSameSpecies.coords;
    nav.destination = { ...nearestSameSpecies.coords };
    nav.destinationLabel = `With ${nearestSameSpecies.name}`;
    nav.waypoints = [{ ...nearestSameSpecies.coords }];
    needs.comfort = clamp(needs.comfort + dt * 4, 0, 100);
    const existing = socialBonds.find((b) => b.targetId === nearestSameSpecies!.id);
    if (existing) {
      existing.affinity = clamp(existing.affinity + 2, 0, 100);
    } else if (socialBonds.length < 4) {
      socialBonds.push({
        targetId: nearestSameSpecies.id,
        targetName: nearestSameSpecies.name,
        kind:
          speciesId === 'opalfin'
            ? 'school_mate'
            : speciesId === 'prismwing' || speciesId === 'glimmerdart'
              ? 'flock_mate'
              : 'pack_ally',
        affinity: 56,
      });
    }
    if (angularDistanceDeg(wildling.coords, nearestSameSpecies.coords) < 2.6) {
      shouldMove = speciesId === 'opalfin';
      nav.idleBehavior = pickNaturalIdleBehavior(speciesId, activity, p, rng);
      nav.goalCommitHours = Math.min(nav.goalCommitHours, 0.5);
    }
    statusNote = `${wildling.name} is socializing with ${nearestSameSpecies.name}.`;
  } else if (goal === 'school_migrate' && speciesId === 'opalfin') {
    activity = nearestSameSpecies && nearestSameDist < 10 ? 'schooling' : 'swimming';
    speedMultiplier = 1.12;
    if (goalChanged || !nav.destination || arrivedAtDest) {
      const mateNav = nearestSameSpecies?.navigation;
      if (
        mateNav?.destination &&
        nearestSameDist < 12 &&
        angularDistanceDeg(wildling.coords, mateNav.destination) > 6
      ) {
        nav.destination = { ...mateNav.destination };
        nav.destinationLabel = mateNav.destinationLabel ?? 'Coastal Migration Current';
        nav.waypoints =
          mateNav.waypoints.length > 0
            ? mateNav.waypoints.map((w) => ({ ...w }))
            : [{ ...mateNav.destination }];
        nav.goalCommitHours = 3.6;
      } else {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'school_migrate',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
          avoidCoords: arrivedAtDest ? nav.destination : null,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 4.2;
      }
      nav.travelCooldownHours = 0;
    }
    targetCoords = nav.waypoints[0] ?? nav.destination;
    statusNote = `${wildling.name} is gliding along ${nav.destinationLabel ?? 'coastal shelf currents'} with the school.`;
  } else if (goal === 'return_habitat') {
    activity =
      speciesId === 'prismwing'
        ? 'gliding'
        : speciesId === 'glimmerdart'
          ? 'hovering'
          : speciesId === 'dewhopper'
            ? 'hopping'
            : 'exploring';
    if (goalChanged || !nav.destination || arrivedAtDest) {
      nav.destination = { ...wildling.homeCoords };
      nav.destinationLabel = 'Home Range';
      nav.waypoints = [{ ...wildling.homeCoords }];
      nav.goalCommitHours = 3.2;
    }
    targetCoords = nav.waypoints[0] ?? nav.destination;
    statusNote = `${wildling.name} is returning across Genesis toward its home territory.`;
  } else {
    // AUTONOMOUS MULTI-REGION EXPLORATION
    if (arrivedAtDest && nav.travelCooldownHours <= 0 && nav.destination) {
      const arrivedLabel = nav.destinationLabel ?? 'a new ridge';
      nav.travelCooldownHours = 0.22 + (1 - p.curiosity / 100) * 0.42;
      nav.idleBehavior = pickNaturalIdleBehavior(speciesId, 'investigating', p, rng);
      nav.destination = null;
      nav.waypoints = [];
      nav.goalCommitHours = 0;
      shouldMove = false;
      activity =
        speciesId === 'prismwing' || speciesId === 'glimmerdart'
          ? 'perching'
          : speciesId === 'emerald_runner'
            ? 'basking'
            : 'investigating';
      if (speciesId === 'prismwing' || speciesId === 'glimmerdart') {
        locomotion.medium = 'perch';
        locomotion.altitudeOffset = speciesId === 'prismwing' ? 0.022 : 0.012;
        locomotion.isGliding = false;
        locomotion.flightStamina = clamp(locomotion.flightStamina + dt * 18, 0, 100);
      }
      statusNote = `${wildling.name} paused at ${arrivedLabel} (${nav.idleBehavior}) before roaming onward.`;
    } else if (nav.travelCooldownHours > 0 && !nav.destination) {
      shouldMove = false;
      activity =
        speciesId === 'prismwing' || speciesId === 'glimmerdart' ? 'perching' : 'investigating';
      if (nav.idleBehavior === 'none') {
        nav.idleBehavior = pickNaturalIdleBehavior(speciesId, activity, p, rng);
      }
      if (speciesId === 'prismwing' || speciesId === 'glimmerdart') {
        locomotion.flightStamina = clamp(locomotion.flightStamina + dt * 20, 0, 100);
      }
      statusNote = `${wildling.name} is ${nav.idleBehavior} the surroundings before continuing its journey.`;
    } else {
      if (!nav.destination || nav.waypoints.length === 0 || goalChanged) {
        const plan = selectAutonomousDestination({
          wildling,
          goal: 'explore',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
          avoidCoords: nav.destination,
        });
        nav.destination = plan.destination;
        nav.destinationLabel = plan.label;
        nav.waypoints = plan.waypoints;
        nav.goalCommitHours = 3.2 + (p.curiosity / 100) * 2.4;
        nav.idleBehavior = 'none';
      }
      targetCoords = nav.waypoints[0] ?? nav.destination;
      if (speciesId === 'prismwing') {
        const wingLoading = g.bodyMass / Math.max(0.65, g.wingArea);
        const windLiftFactor = clamp(climate.windSpeedKmh / 24, 0.4, 1.5);
        const canGlide = locomotion.flightStamina > 28 && climate.windSpeedKmh < 48;
        if (canGlide) {
          activity = 'gliding';
          locomotion.medium = 'air';
          locomotion.altitudeOffset = clamp(
            0.068 + (1.15 - wingLoading) * 0.045 + windLiftFactor * 0.025,
            0.058,
            0.155,
          );
          locomotion.isGliding = wingLoading < 1.08 && windLiftFactor > 0.65;
          const staminaBurn = locomotion.isGliding
            ? dt * 2.6 * wingLoading
            : (dt * (5.8 * wingLoading)) / Math.max(0.75, g.wingStrength);
          locomotion.flightStamina = clamp(locomotion.flightStamina - staminaBurn, 10, 100);
          needs.energy = clamp(needs.energy - dt * (locomotion.isGliding ? 1.0 : 2.3), 12, 100);
          statusNote = `${wildling.name} is ${locomotion.isGliding ? 'gliding on thermals' : 'beating iridescent wings'} toward ${nav.destinationLabel ?? 'distant ridges'}.`;
        } else {
          activity = 'perching';
          shouldMove = false;
          locomotion.medium = 'perch';
          locomotion.altitudeOffset = 0.022;
          locomotion.isGliding = false;
          locomotion.flightStamina = clamp(locomotion.flightStamina + dt * 22, 0, 100);
          nav.idleBehavior = pickNaturalIdleBehavior('prismwing', 'perching', p, rng);
          statusNote = `${wildling.name} perched high on a canopy branch to recover wing stamina.`;
        }
      } else if (speciesId === 'glimmerdart') {
        const canFly = locomotion.flightStamina > 26 && climate.windSpeedKmh < 42;
        if (canFly) {
          activity = 'hovering';
          locomotion.medium = 'air';
          locomotion.altitudeOffset = clamp(0.036 + rng() * 0.028, 0.03, 0.072);
          locomotion.isGliding = false;
          // Real high-frequency hover stamina tradeoff!
          const hoverBurn = dt * (9.5 * g.wingStrength);
          locomotion.flightStamina = clamp(locomotion.flightStamina - hoverBurn, 8, 100);
          needs.energy = clamp(needs.energy - dt * 2.4, 12, 100);
          statusNote = `${wildling.name} is darting and hovering over wetlands toward ${nav.destinationLabel ?? 'reedy banks'}.`;
        } else {
          activity = 'perching';
          shouldMove = false;
          locomotion.medium = 'perch';
          locomotion.altitudeOffset = 0.012;
          locomotion.flightStamina = clamp(locomotion.flightStamina + dt * 28, 0, 100);
          nav.idleBehavior = 'grooming';
          statusNote = `${wildling.name} landed on a reed stalk to cool its flight muscles and recover stamina.`;
        }
      } else if (speciesId === 'dewhopper') {
        const inWater = !currentSample.isLand;
        activity = inWater ? 'swimming' : 'hopping';
        locomotion.medium = inWater ? 'water' : 'land';
        locomotion.altitudeOffset = inWater ? -0.004 : 0;
        locomotion.hopEnergy = inWater ? 0 : clamp(g.hindLegPower * 0.78, 0.5, 1.0);
        statusNote = `${wildling.name} is ${inWater ? 'swimming' : 'hopping'} toward ${nav.destinationLabel ?? 'moist shoreline'}.`;
      } else if (speciesId === 'emerald_runner') {
        activity = currentSample.elevation > 0.16 ? 'climbing' : 'exploring';
        locomotion.altitudeOffset = activity === 'climbing' ? 0.007 : 0;
        statusNote = `${wildling.name} is darting across sun-dappled outcrops toward ${nav.destinationLabel ?? 'a warm ridge'}.`;
      } else if (speciesId === 'obsidian_shellback') {
        activity = 'exploring';
        statusNote = `${wildling.name} is lumbering steadily under basalt armor toward ${nav.destinationLabel ?? 'highland terraces'}.`;
      } else if (speciesId === 'jewelback') {
        activity = 'exploring';
        statusNote = `${wildling.name} is traversing mossy woodland litter toward ${nav.destinationLabel ?? 'a flowering clearing'}.`;
      } else {
        activity = 'exploring';
        statusNote = `${wildling.name} is roaming purposefully toward ${nav.destinationLabel ?? 'distant woodland'}.`;
      }
    }
  }

  // 6. Health equilibrium
  const needsMean = (needs.hunger + needs.hydration + needs.rest + needs.comfort) * 0.25;
  const diseaseFactor = g.traits.diseaseResistance / 100;
  if (needsMean > 60) {
    needs.health = clamp(needs.health + dt * (1.8 + diseaseFactor * 1.2), 28, 100);
  } else if (needsMean < 34) {
    needs.health = clamp(needs.health - dt * (1.6 - diseaseFactor * 0.6), 28, 100);
  }

  // 7. TERRAIN-AWARE, OBSTACLE-AVOIDING WAYPOINT NAVIGATION + STUCK RECOVERY
  let nextCoords = { ...wildling.coords };
  let nextHeading = wildling.headingRad;

  if (shouldMove && targetCoords) {
    nav.idleBehavior = 'none';

    const baseSpeedDegPerHour =
      speciesId === 'prismwing'
        ? locomotion.medium === 'air'
          ? 6.4 * (0.88 + g.wingspan * 0.16)
          : 2.2
        : speciesId === 'glimmerdart'
          ? locomotion.medium === 'air'
            ? 5.6 * (0.88 + g.wingStrength * 0.16)
            : 1.4
          : speciesId === 'opalfin'
            ? 4.2 * (0.88 + g.hydroSlimness * 0.16)
            : speciesId === 'emerald_runner'
              ? 4.4 * (0.85 + (g.traits.agility / 100) * 0.24)
              : speciesId === 'obsidian_shellback'
                ? 1.75 * clamp(1.22 - (g.armorThickness ?? 1.05) * 0.28, 0.72, 1.15)
                : speciesId === 'jewelback'
                  ? 2.25 * (0.88 + (g.climbingGrip ?? 1.0) * 0.14)
                  : speciesId === 'dewhopper'
                    ? 3.1 * (0.86 + g.hindLegPower * 0.18)
                    : 3.7 * (0.86 + (g.traits.agility / 100) * 0.24);

    const totalStepDeg = clamp(baseSpeedDegPerHour * speedMultiplier * dt, 0.22, 6.2);
    const subSteps = Math.max(1, Math.min(4, Math.ceil(totalStepDeg / 1.55)));
    const subDt = dt / subSteps;
    const subStepDeg = totalStepDeg / subSteps;
    const isAirborne =
      (speciesId === 'prismwing' || speciesId === 'glimmerdart') && locomotion.medium === 'air';

    let totalMovedThisTick = 0;
    let wasBlocked = false;

    for (let sIdx = 0; sIdx < subSteps; sIdx++) {
      while (
        nav.waypoints.length > 1 &&
        angularDistanceDeg(nextCoords, nav.waypoints[0]) <= 2.3
      ) {
        nav.waypoints.shift();
      }
      const activeWaypoint = nav.waypoints[0] ?? targetCoords;

      const move = computeNavigatedStep({
        wildling: { ...wildling, coords: nextCoords, headingRad: nextHeading },
        target: activeWaypoint,
        stepDeg: subStepDeg,
        deltaSimHours: subDt,
        isAirborne,
        neighbors: lodTier === 'remote' ? [] : neighbors,
        generator,
        navWorld,
      });

      if (move.blocked) {
        wasBlocked = true;
        nextHeading = move.headingRad;
        break;
      }

      nextCoords = move.nextCoords;
      nextHeading = move.headingRad;
      totalMovedThisTick += move.movedDeg;

      if (speciesId === 'dewhopper') {
        locomotion.medium = move.waterEntry ? 'water' : 'land';
        locomotion.altitudeOffset = move.waterEntry ? -0.004 : 0;
        if (move.waterEntry) activity = 'swimming';
      } else if (speciesId === 'opalfin') {
        locomotion.medium = 'water';
        locomotion.altitudeOffset = clamp(
          locomotion.altitudeOffset + (rng() - 0.5) * 0.003,
          -0.022,
          -0.008,
        );
      }

      if (nav.destination && angularDistanceDeg(nextCoords, nav.destination) <= 2.2) {
        break;
      }
    }

    nav.totalDistanceTraveledDeg =
      Math.round((nav.totalDistanceTraveledDeg + totalMovedThisTick) * 100) / 100;
    nav.currentSpeedDegPerHour = Math.round((totalMovedThisTick / dt) * 100) / 100;

    const progressFromLast = nav.lastProgressCoords
      ? angularDistanceDeg(nav.lastProgressCoords, nextCoords)
      : totalMovedThisTick;
    if (wasBlocked || totalMovedThisTick < 0.14 || progressFromLast < 0.12) {
      nav.stuckTicks += 1;
      if (nav.stuckTicks >= 2) {
        const recovery = selectAutonomousDestination({
          wildling: { ...wildling, coords: nextCoords, headingRad: nextHeading },
          goal: isGoalUrgent(goal) ? goal : 'explore',
          generator,
          navWorld,
          interventions: foodWeb.habitatInterventions,
          rng,
          avoidCoords: nav.destination,
        });
        nav.destination = recovery.destination;
        nav.destinationLabel = recovery.label;
        nav.waypoints = recovery.waypoints;
        nav.stuckTicks = 0;
        nav.goalCommitHours = 2.5;
        statusNote = `${wildling.name} navigated around rugged terrain toward ${recovery.label}.`;
      }
    } else {
      nav.stuckTicks = 0;
    }
    nav.lastProgressCoords = { ...nextCoords };
  } else {
    nav.currentSpeedDegPerHour = 0;
    nav.stuckTicks = 0;
    if (speciesId === 'opalfin') {
      locomotion.medium = 'water';
      locomotion.altitudeOffset = clamp(locomotion.altitudeOffset, -0.022, -0.008);
    }
  }

  const shedBioFiberReady =
    speciesId === 'forest_stalker' || speciesId === 'emerald_runner' || speciesId === 'jewelback'
      ? wildling.shedBioFiberReady || (needs.health > 82 && rng() < dt * 0.04)
      : false;

  const updated: WildlingIndividual = {
    ...wildling,
    ageDays: nextAgeDays,
    lifeStage: nextLifeStage,
    coords: {
      lat: Math.round(nextCoords.lat * 100) / 100,
      lon: Math.round(nextCoords.lon * 100) / 100,
    },
    headingRad: nextHeading,
    activity,
    currentGoal: goal,
    locomotion,
    navigation: nav,
    socialBonds: socialBonds.slice(0, 5),
    reproduction,
    statusNote,
    needs: {
      energy: Math.round(needs.energy),
      hunger: Math.round(needs.hunger),
      hydration: Math.round(needs.hydration),
      rest: Math.round(needs.rest),
      health: Math.round(needs.health),
      comfort: Math.round(needs.comfort),
      moisture: Math.round(needs.moisture),
    },
    recentMemories: memories.slice(0, 6),
    shedBioFiberReady,
    lodTier,
  };

  return {
    updated,
    pollinated,
    scavenged,
    shellDefended,
    foragedLand,
    foragedWater,
    predationTargetId,
    predationSucceeded,
    mateInitiatedWithId,
    readyToSpawnOffspring,
  };
}

export function stepWildlingAutonomy(
  wildling: WildlingIndividual,
  generator: ProceduralPlanetGenerator,
  climate: RegionalClimateSample,
  preyIndex: number,
  floraBiomass: number,
  deltaSimHours: number,
  rng: () => number,
  neighbors: WildlingIndividual[] = [],
  interventions: HabitatIntervention[] = [],
  sculptEdits: HabitatSculptEdit[] = [],
): WildlingIndividual {
  return stepSingleWildlingCore({
    wildling,
    generator,
    climate,
    foodWeb: {
      floraBiomass,
      nectarAndFruitIndex: floraBiomass,
      aquaticPlanktonIndex: 76,
      waterQualityIndex: 82,
      detritusAndSoilNutrients: 72,
      insectPreyIndex: 76,
      habitatInterventions: interventions,
      habitatSculptEdits: sculptEdits,
    },
    neighbors,
    preyIndex,
    simDay: 1,
    simHour: 12,
    deltaSimHours,
    rng,
    lodTier: 'nearby',
  }).updated;
}

export interface StepAllWildlingsResult {
  wildlings: WildlingIndividual[];
  pollinationsThisStep: number;
  scavengingThisStep: number;
  predationsThisStep: number;
  birthsThisStep: number;
  foragingDrawsThisStep: number;
  aquaticForagingThisStep: number;
  ecologicalEvents: EcologicalEventRecord[];
  chronicleNotes: Array<{ title: string; detail: string; actors: string[] }>;
  lodCounts: {
    nearby: number;
    distant: number;
    remote: number;
  };
}

export function classifyWildlingLodTier(
  wildling: WildlingIndividual,
  focusCoords: GeoCoordinates | null,
  followedWildlingId?: string | null,
): 'nearby' | 'distant' | 'remote' {
  if (followedWildlingId && wildling.id === followedWildlingId) {
    return 'nearby';
  }
  if (!focusCoords) {
    return 'nearby';
  }
  const dist = angularDistanceDeg(wildling.coords, focusCoords);
  if (dist <= 38) return 'nearby';
  if (dist <= 88) return 'distant';
  return 'remote';
}

export function stepAllWildlingsAutonomy(params: {
  wildlings: WildlingIndividual[];
  generator: ProceduralPlanetGenerator;
  environment: WorldEnvironmentSimState;
  foodWeb: FoodWebState;
  preyIndex: number;
  deltaSimHours: number;
  rng: () => number;
  focusCoords?: GeoCoordinates | null;
  followedWildlingId?: string | null;
  settlementCoords?: GeoCoordinates;
  tickNumber?: number;
}): StepAllWildlingsResult {
  const {
    wildlings,
    generator,
    environment,
    foodWeb,
    preyIndex,
    deltaSimHours,
    rng,
    focusCoords = null,
    followedWildlingId = null,
    settlementCoords,
    tickNumber = Math.round(environment.simDay * 100 + environment.simHour * 4),
  } = params;

  const grid = new SpatialWildlingGrid(wildlings, 18);

  let pollinationsThisStep = 0;
  let scavengingThisStep = 0;
  let predationsThisStep = 0;
  let birthsThisStep = 0;
  let foragingDrawsThisStep = 0;
  let aquaticForagingThisStep = 0;
  let nearbyCount = 0;
  let distantCount = 0;
  let remoteCount = 0;

  const ecologicalEvents: EcologicalEventRecord[] = [];
  const chronicleNotes: Array<{ title: string; detail: string; actors: string[] }> = [];

  const nextList: WildlingIndividual[] = [];
  const pendingOffspring: Array<{ parentA: WildlingIndividual; mateId: string | null }> = [];
  const preyStressMap = new Map<string, number>();

  for (let i = 0; i < wildlings.length; i++) {
    const w = wildlings[i];
    const lodTier = classifyWildlingLodTier(w, focusCoords, followedWildlingId);
    if (lodTier === 'nearby') nearbyCount++;
    else if (lodTier === 'distant') distantCount++;
    else remoteCount++;

    const cadence = lodTier === 'nearby' ? 1 : lodTier === 'distant' ? 2 : 4;
    const nav = hydrateWildlingNavigation(w.navigation, `${generator.params.seed}-${w.id}`, w.currentGoal);
    const shouldStepNow = cadence === 1 || (tickNumber + i) % cadence === 0;

    if (!shouldStepNow) {
      nextList.push({
        ...w,
        lodTier,
        navigation: {
          ...nav,
          accumulatedSimHours: nav.accumulatedSimHours + deltaSimHours,
        },
      });
      continue;
    }

    const effectiveDt = deltaSimHours + nav.accumulatedSimHours;
    const climate = evaluateRegionalClimate(generator, environment, w.coords);
    const neighbors = lodTier === 'remote' ? [] : grid.queryRadius(w.coords, lodTier === 'nearby' ? 15 : 10, w.id);

    const res = stepSingleWildlingCore({
      wildling: w,
      generator,
      climate,
      foodWeb,
      neighbors,
      preyIndex,
      simDay: environment.simDay,
      simHour: environment.simHour,
      deltaSimHours: effectiveDt,
      rng,
      lodTier,
      settlementCoords,
    });

    if (res.pollinated) pollinationsThisStep++;
    if (res.scavenged) scavengingThisStep++;
    if (res.foragedLand) foragingDrawsThisStep++;
    if (res.foragedWater) aquaticForagingThisStep++;

    if (res.shellDefended && rng() < 0.25) {
      ecologicalEvents.push({
        id: `eco-shell-${environment.simDay}-t${tickNumber}-${w.id}`,
        day: environment.simDay,
        hour: Math.floor(environment.simHour),
        season: environment.season,
        kind: 'shell_defense',
        title: `Obsidian Carapace Defense: ${w.name}`,
        detail: `${w.name} braced its basalt-plated shell on rocky ground to deter a nearby predator.`,
        speciesInvolved: ['obsidian_shellback', 'forest_stalker'],
      });
    }

    if (res.predationTargetId && res.predationSucceeded) {
      predationsThisStep++;
      preyStressMap.set(res.predationTargetId, (preyStressMap.get(res.predationTargetId) ?? 0) + 1);
      const target = wildlings.find((x) => x.id === res.predationTargetId);
      if (target) {
        ecologicalEvents.push({
          id: `eco-hunt-${environment.simDay}-t${tickNumber}-${w.id}-${target.id}`,
          day: environment.simDay,
          hour: Math.floor(environment.simHour),
          season: environment.season,
          kind: 'predation_hunt',
          title: `${w.name} Hunted in ${target.speciesName} Habitat`,
          detail: `${w.speciesName} ${w.name} pursued ${target.speciesName} prey; ${target.name} retreated to cover while ecosystem pressure adjusted.`,
          speciesInvolved: [w.speciesId, target.speciesId],
        });
      }
    }

    if (res.readyToSpawnOffspring) {
      pendingOffspring.push({ parentA: res.updated, mateId: res.updated.reproduction.mateId });
    }

    nextList.push(res.updated);
  }

  for (const ind of nextList) {
    const hits = preyStressMap.get(ind.id);
    if (hits) {
      ind.needs.energy = clamp(ind.needs.energy - 14 * hits, 18, 100);
      ind.needs.comfort = clamp(ind.needs.comfort - 18 * hits, 22, 100);
      ind.activity = ind.speciesId === 'obsidian_shellback' ? 'defending' : 'evading';
      ind.currentGoal = ind.speciesId === 'obsidian_shellback' ? 'defend_shell' : 'avoid_danger';
      ind.recentMemories = [
        `Day ${environment.simDay}: Survived a close predator ambush.`,
        ...ind.recentMemories,
      ].slice(0, 6);
    }
  }

  // Resolve completed gestations / hatched clutches with carrying capacity caps (<= 40 active total across 8 species)
  const seededRng = new SeededRNG(
    `${generator.params.seed}-births-${environment.simDay}-${Math.round(environment.simHour * 10)}`,
  );
  for (const item of pendingOffspring) {
    const speciesCount = nextList.filter((x) => x.speciesId === item.parentA.speciesId).length;
    const cap = SPECIES_ECOLOGY_META[item.parentA.speciesId].activeCarryingCapacity;
    if (speciesCount >= cap || nextList.length >= 40) continue;

    const parentB =
      nextList.find((x) => x.id === item.mateId) ??
      nextList.find((x) => x.id !== item.parentA.id && x.speciesId === item.parentA.speciesId);
    if (!parentB) continue;

    const compat = assessBreedingCompatibility(item.parentA, parentB);
    if (item.parentA.speciesId !== parentB.speciesId && !compat.isRareCloseCross) continue;

    const climate = evaluateRegionalClimate(generator, environment, item.parentA.coords);
    const serialIndex = speciesCount + foodWeb.totalBirths + birthsThisStep;
    const childGenome = recombineSpeciesGenomes(
      item.parentA,
      parentB,
      seededRng,
      serialIndex,
      climate,
    );
    const child = spawnSingleSpeciesWildling({
      generator,
      speciesId: item.parentA.speciesId,
      coords: { ...item.parentA.coords },
      seed: `${generator.params.seed}-child-${environment.simDay}`,
      serialIndex,
      discoveredByPlayer: false,
      customGenome: childGenome,
      ageDays: 1,
      parentNames: [item.parentA.name, parentB.name],
      parentPersonalityA: item.parentA.personality,
      parentPersonalityB: parentB.personality,
    });

    child.socialBonds.push(
      { targetId: item.parentA.id, targetName: item.parentA.name, kind: 'parent', affinity: 90 },
      { targetId: parentB.id, targetName: parentB.name, kind: 'parent', affinity: 84 },
    );
    item.parentA.reproduction.offspringIds.push(child.id);
    item.parentA.socialBonds.unshift({
      targetId: child.id,
      targetName: child.name,
      kind: 'offspring',
      affinity: 92,
    });
    item.parentA.socialBonds = item.parentA.socialBonds.slice(0, 5);
    parentB.reproduction.offspringIds.push(child.id);

    nextList.push(child);
    birthsThisStep++;

    const mutationNote =
      childGenome.mutations.length > 0 ? ` Mutation: ${childGenome.mutations[0]}.` : '';
    ecologicalEvents.push({
      id: `eco-birth-${environment.simDay}-${child.id}`,
      day: environment.simDay,
      hour: Math.floor(environment.simHour),
      season: environment.season,
      kind: 'offspring_born',
      title: `New ${child.speciesName} Born: ${child.name}`,
      detail: `${item.parentA.name} & ${parentB.name} raised Gen-${childGenome.generation} offspring ${child.name}.${mutationNote}`,
      speciesInvolved: [child.speciesId],
    });
    chronicleNotes.push({
      title: `New Generation: ${child.name} (${child.speciesName})`,
      detail: `${item.parentA.name} and ${parentB.name} welcomed Gen-${childGenome.generation} juvenile ${child.name}.${mutationNote}`,
      actors: [item.parentA.name, parentB.name, child.name],
    });
  }

  return {
    wildlings: nextList,
    pollinationsThisStep,
    scavengingThisStep,
    predationsThisStep,
    birthsThisStep,
    foragingDrawsThisStep,
    aquaticForagingThisStep,
    ecologicalEvents,
    chronicleNotes,
    lodCounts: {
      nearby: nearbyCount,
      distant: distantCount,
      remote: remoteCount,
    },
  };
}

export function applyPlayerWildlingInteraction(
  wildling: WildlingIndividual,
  action: 'observe' | 'feed' | 'shelter',
  simDay: number,
): { updated: WildlingIndividual; outcomeMessage: string } {
  const needs = { ...wildling.needs };
  let trust = wildling.trustPlayer;
  let activity = wildling.activity;
  let statusNote = wildling.statusNote;
  const memories = [...wildling.recentMemories];
  let outcomeMessage = '';

  if (action === 'observe') {
    trust = clamp(trust + (wildling.personality.caution > 70 ? 4 : 8), 0, 100);
    activity = wildling.speciesId === 'opalfin' ? 'schooling' : 'investigating';
    statusNote = `${wildling.name} noticed your quiet observation and continued its natural routine.`;
    memories.unshift(`Day ${simDay}: Calmly observed from a respectful distance.`);
    outcomeMessage = `Logged biological observations for ${wildling.name} (${wildling.speciesName}, Gen ${wildling.genome.generation}, ${wildling.personality.temperament}).`;
  } else if (action === 'feed') {
    needs.hunger = clamp(needs.hunger + 28, 0, 100);
    needs.energy = clamp(needs.energy + 14, 0, 100);
    needs.hydration = clamp(needs.hydration + 10, 0, 100);
    if (wildling.speciesId === 'dewhopper') needs.moisture = clamp(needs.moisture + 14, 0, 100);
    trust = clamp(trust + 12, 0, 100);
    activity = wildling.speciesId === 'jewelback' ? 'scavenging' : 'foraging';
    const foodLabel =
      wildling.speciesId === 'prismwing'
        ? 'canopy fruit & nectar provisions'
        : wildling.speciesId === 'opalfin'
          ? 'mineral-rich plankton provisions'
          : wildling.speciesId === 'dewhopper' || wildling.speciesId === 'glimmerdart'
            ? 'moist wetland insect provisions'
            : wildling.speciesId === 'emerald_runner'
              ? 'sun-warmed insect provisions'
              : wildling.speciesId === 'obsidian_shellback'
                ? 'mineral-rich highland forage'
                : wildling.speciesId === 'jewelback'
                  ? 'mossy timber & blossom provisions'
                  : 'foraged provisions';
    statusNote = `${wildling.name} accepted ${foodLabel} and grew more trusting.`;
    memories.unshift(`Day ${simDay}: Received safe provisions from observer.`);
    outcomeMessage = `${wildling.name} accepted ${foodLabel} (Hunger ${needs.hunger}%, Trust ${trust}%).`;
  } else {
    needs.rest = clamp(needs.rest + 24, 0, 100);
    needs.health = clamp(needs.health + 12, 0, 100);
    needs.comfort = clamp(needs.comfort + 20, 0, 100);
    if (wildling.speciesId === 'dewhopper') needs.moisture = clamp(needs.moisture + 22, 0, 100);
    trust = clamp(trust + 9, 0, 100);
    activity =
      wildling.speciesId === 'opalfin'
        ? 'resting'
        : wildling.speciesId === 'emerald_runner'
          ? 'basking'
          : 'sheltering';
    statusNote = `${wildling.name} settled into protected habitat cover to recover.`;
    memories.unshift(`Day ${simDay}: Rested peacefully in a sheltered alcove.`);
    outcomeMessage = `Guided ${wildling.name} toward calm shelter (Rest ${needs.rest}%, Health ${needs.health}%).`;
  }

  return {
    updated: {
      ...wildling,
      discoveredByPlayer: true,
      trustPlayer: trust,
      needs,
      activity,
      statusNote,
      recentMemories: memories.slice(0, 6),
    },
    outcomeMessage,
  };
}
