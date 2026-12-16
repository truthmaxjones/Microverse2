import type { GeoCoordinates } from '../types/game';
import type {
  ChronicleCategory,
  ChronicleEvent,
  CivilizationControlMode,
  CommodityId,
  EconomyState,
  FunctionalSpeciesId,
  GuidancePriority,
  HabitatInterventionKind,
  HabitatSculptToolId,
  LivingUniverseState,
  MarketCommodity,
  MonetaryStage,
  SpaceMilestone,
  SpaceProgramState,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import { ProceduralPlanetGenerator, latLonToDirection } from '../procedural/planetGenerator';
import {
  ALL_FUNCTIONAL_SPECIES,
  SPECIES_ECOLOGY_META,
  buildSpeciesPopulationSummaries,
  createHabitatIntervention,
  createInitialFoodWeb,
  evaluateHabitatSuitability,
  stepFoodWebAndEcology,
} from './ecosystemWeb';
import {
  createInitialEnvironmentState,
  evaluateRegionalClimate,
  stepEnvironmentSimulation,
} from './weatherAndSurface';
import {
  applyPlayerWildlingInteraction,
  spawnInitialWildlings,
  spawnSingleSpeciesWildling,
  stepAllWildlingsAutonomy,
} from './wildlingBiology';
import {
  createInitialKnowledge,
  createInitialMaterials,
  createInitialSettlementAndHomies,
  stepHomiesAndKnowledge,
  triggerHomieCollaboration,
} from './homiesAndKnowledge';
import {
  createFutureEconomicFoundations,
  createInitialContributionRecords,
  createInitialExchangeLedger,
  createInitialOrganizationsOp5,
  electCommunityCouncil,
  evaluateDirectTaskAssignment,
  hydrateHomieForOp5,
  hydrateSettlementForOp5,
  stepOperation5Civilization,
} from './homieCivilization';
import { getNavigationWorld } from './navigationWorld';
import { createHabitatSculptEdit } from './habitatSculpting';
import type { HomieTaskKind } from '../types/livingUniverse';
import type { PlanetOverlayMode } from '../types/planetary';
import {
  createInitialPlanetaryEarthState,
  hydratePlanetaryEarthState,
  performDepositSurveyOrExtract,
  setOverlayModeInState,
  stepPlanetaryEarthSimulation,
  toggleGeologicalAlertsInState,
} from '../planetary/planetaryIntegration';
import { MATERIAL_PHYSICS_LIBRARY } from '../planetary/resourceGeology';
import {
  createTenFoundersAndGenealogy,
  hydrateOp8StateForLegacySave,
  stepHomiePopulationAndGenetics,
  studyWildlingHybridCompatibility,
} from './homieGenetics';
import {
  createInitialCulturalTraditions,
  stepHomieAutonomousIntelligence,
} from './homieIntelligence';
import {
  createInitialConstructionProjects,
  createUndergroundConstructionFoundation,
  getCompletedConstructionBonuses,
  proposeConstructionProject,
  stepLivingConstruction,
} from './livingConstruction';
import type { ConstructionBuildingKind } from '../types/livingUniverse';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function createInitialEconomy(): EconomyState {
  const commodities: Record<CommodityId, MarketCommodity> = {
    food: {
      id: 'food',
      name: 'Terrace Provisions',
      supply: 74,
      demand: 62,
      productionPerDay: 18,
      consumptionPerDay: 14,
      baseValue: 10,
      currentPrice: 9.4,
      priceTrend: 'steady',
      quality: 74,
    },
    fresh_water: {
      id: 'fresh_water',
      name: 'Purified Water',
      supply: 82,
      demand: 64,
      productionPerDay: 22,
      consumptionPerDay: 16,
      baseValue: 6,
      currentPrice: 5.6,
      priceTrend: 'steady',
      quality: 78,
    },
    timber: {
      id: 'timber',
      name: 'Heartwood Timber',
      supply: 68,
      demand: 52,
      productionPerDay: 14,
      consumptionPerDay: 10,
      baseValue: 12,
      currentPrice: 11.2,
      priceTrend: 'steady',
      quality: 76,
    },
    silicate_ore: {
      id: 'silicate_ore',
      name: 'Ferric Silicate Ore',
      supply: 36,
      demand: 44,
      productionPerDay: 8,
      consumptionPerDay: 9,
      baseValue: 22,
      currentPrice: 24.4,
      priceTrend: 'rising',
      quality: 70,
    },
    bio_fiber: {
      id: 'bio_fiber',
      name: 'Stalker Bio-Fiber',
      supply: 22,
      demand: 34,
      productionPerDay: 4,
      consumptionPerDay: 5,
      baseValue: 34,
      currentPrice: 39.2,
      priceTrend: 'rising',
      quality: 88,
    },
    medicinal_herbs: {
      id: 'medicinal_herbs',
      name: 'Canopy Botanicals',
      supply: 48,
      demand: 46,
      productionPerDay: 9,
      consumptionPerDay: 8,
      baseValue: 18,
      currentPrice: 17.8,
      priceTrend: 'steady',
      quality: 80,
    },
    crafted_tools: {
      id: 'crafted_tools',
      name: 'Kiln & Ferric Tools',
      supply: 32,
      demand: 42,
      productionPerDay: 6,
      consumptionPerDay: 7,
      baseValue: 30,
      currentPrice: 33.4,
      priceTrend: 'rising',
      quality: 74,
    },
  };

  return {
    controlMode: 'guidance',
    guidancePriority: 'balanced',
    monetaryStage: 'commodity_exchange',
    currencyName: 'Haven Grain-Tallies',
    moneySupply: 480,
    inflationRatePct: 1.4,
    communityTreasury: 260,
    commodities,
  };
}

function createInitialSpaceProgram(): SpaceProgramState {
  const milestones: SpaceMilestone[] = [
    {
      id: 'spc-1',
      order: 1,
      name: 'Meridian Sky Cartography',
      description: 'Record planetary seasons and sister-world constellations from Genesis.',
      requiredReadiness: 12,
      unlocked: true,
    },
    {
      id: 'spc-2',
      order: 2,
      name: 'Precision Optical Astronomy',
      description: 'Synthesize refracting lenses and resolve neighboring planetary atmospheres.',
      requiredReadiness: 28,
      unlocked: false,
    },
    {
      id: 'spc-3',
      order: 3,
      name: 'Stratospheric Composite Probes',
      description: 'Launch lightweight bio-composite instruments above Genesis cloud strata.',
      requiredReadiness: 48,
      unlocked: false,
    },
    {
      id: 'spc-4',
      order: 4,
      name: 'Orbital Telemetry & Rocketry',
      description: 'Achieve high-energy propulsion and orbital beacon relay capability.',
      requiredReadiness: 72,
      unlocked: false,
    },
    {
      id: 'spc-5',
      order: 5,
      name: 'Interplanetary Expedition Vessel',
      description: 'Equip Homies to chart and journey toward the next worlds in the Microverse.',
      requiredReadiness: 92,
      unlocked: false,
    },
  ];

  return {
    readinessScore: 14,
    astronomicalCatalogCount: 2,
    milestones,
  };
}

export function resolveHabitableAnchor(generator: ProceduralPlanetGenerator): GeoCoordinates {
  const features = generator.generateDiscoverableFeatures();
  const proto = features.find((f) => f.category === 'proto_habitat');
  if (proto) {
    return proto.coords;
  }
  const landFeature = features.find((f) => {
    const s = generator.sampleDirection(f.direction[0], f.direction[1], f.direction[2]);
    return s.isLand && s.habitabilityIndex > 50;
  });
  if (landFeature) {
    return landFeature.coords;
  }
  return { lat: 14, lon: 22 };
}

export function createInitialLivingUniverse(
  generator: ProceduralPlanetGenerator,
  startingCoords?: GeoCoordinates,
): LivingUniverseState {
  const seed = generator.params.seed;
  generator.setHabitatSculptEdits([]);
  const selectedDirection = startingCoords ? latLonToDirection(startingCoords.lat, startingCoords.lon) : null;
  const selectedSample = selectedDirection ? generator.sampleDirection(...selectedDirection) : null;
  const anchor = selectedSample?.isLand && selectedSample.elevation >= 0.02
    ? { ...selectedSample.coords }
    : resolveHabitableAnchor(generator);
  getNavigationWorld(generator, anchor);
  const environment = createInitialEnvironmentState(seed);
  const wildlings = spawnInitialWildlings(generator, anchor, 4);
  const foodWeb = createInitialFoodWeb(generator, wildlings);
  const { settlement: rawSettlement } = createInitialSettlementAndHomies(
    generator,
    anchor,
    seed,
  );
  const settlement = hydrateSettlementForOp5(rawSettlement);
  // Operation 8: 10 Original Founders (5M/5F) — 1 special original pair at selected site + 4 couples across 4 distinct habitable regions
  const op8Init = createTenFoundersAndGenealogy(generator, anchor, settlement);
  const culturalTraditions = createInitialCulturalTraditions(
    op8Init.regionalCommunities,
    op8Init.homies,
  );
  const regionalCommunities = op8Init.regionalCommunities.map((reg) => ({
    ...reg,
    traditionIds: culturalTraditions.filter((t) => t.regionId === reg.id).map((t) => t.id),
  }));
  const homies = op8Init.homies.map((h) => ({
    ...h,
    culturalTraditionIds: culturalTraditions
      .filter((t) => t.adopterIds.includes(h.id))
      .map((t) => t.id),
  }));
  settlement.populationCount = homies.length;

  const organizations = createInitialOrganizationsOp5(homies, settlement, 1);
  for (const h of homies) {
    const org = organizations.find((o) => o.memberIds.includes(h.id));
    if (org) h.organizationId = org.id;
  }
  const materials = createInitialMaterials().map((m) => ({
    ...m,
    physicsSpec: MATERIAL_PHYSICS_LIBRARY[m.id] ?? m.physicsSpec,
  }));
  const constructionProjects = createInitialConstructionProjects(
    generator,
    regionalCommunities,
    homies,
    materials,
  );
  const undergroundFoundation = createUndergroundConstructionFoundation();
  const earthState = createInitialPlanetaryEarthState(generator, anchor, 1);
  const knowledge = createInitialKnowledge().map((k) => ({
    ...k,
    confidence: 72,
    evidenceCount: Math.max(2, k.experimentAttempts),
    appliedByNames: [],
    improvedByNames: [],
    taughtCount: Math.max(0, k.contributorIds.length - 1),
    learnerIds: [...k.contributorIds],
    adoptingRegionIds: ['reg-origin-01'],
    derivativeIds: [],
    experimentLog: [],
  }));
  const baseEconomy = createInitialEconomy();
  const economy: EconomyState = {
    ...baseEconomy,
    exchangeLedger: createInitialExchangeLedger(),
    contributionRecords: createInitialContributionRecords(homies),
    futureEconomicFoundations: createFutureEconomicFoundations(),
  };
  const council = electCommunityCouncil(homies, settlement, economy, 1);
  const spaceProgram = createInitialSpaceProgram();

  const primaryRegion = regionalCommunities[0];
  const chronicle: ChronicleEvent[] = [
    {
      id: 'chr-init-transport',
      day: 1,
      hour: 10.0,
      season: 'Spring',
      category: 'society',
      title: 'Ten Original Founders Arrive Across Five Regions',
      detail: `Orin & Sera (First Dawn Lineage) touched down at ${primaryRegion?.regionLabel ?? 'Verdant Haven'} aboard ${primaryRegion?.transportArrival.vehicleName ?? 'Pioneer Pod Aurora-1'}, while four companion expedition couples landed across four distinct habitable regions—including cold-adapted lineages in the cooler highlands.`,
      actors: homies.map((h) => h.name),
    },
    {
      id: 'chr-init-1',
      day: 1,
      hour: 10.5,
      season: 'Spring',
      category: 'society',
      title: 'Verdant Haven & Regional Hearths Founded',
      detail: `Ten autonomous Homies (5 male, 5 female) established Verdant Haven at ${Math.abs(anchor.lat).toFixed(1)}°${anchor.lat >= 0 ? 'N' : 'S'}, ${Math.abs(anchor.lon).toFixed(1)}°${anchor.lon >= 0 ? 'E' : 'W'} and four companion camps with five cooperative workplaces and a community council coordinated by ${council.coordinatorName}.`,
      actors: homies.map((h) => h.name),
    },
    {
      id: 'chr-init-2',
      day: 1,
      hour: 10.5,
      season: 'Spring',
      category: 'life',
      title: 'Six-Family Living Ecosystem Awakened',
      detail: `Eight distinct species across six biological families are active across Genesis: Forest Stalkers, Prismwings, Opalfins, Dewhoppers, Emerald Runners, Obsidian Shellbacks, Jewelbacks, and Glimmerdarts.`,
      actors: ['Forest Stalkers', 'Prismwings', 'Emerald Runners', 'Jewelbacks', 'Glimmerdarts'],
    },
  ];

  return {
    version: 3,
    seed,
    foundingArrival: {
      method: 'transport',
      vehicleName: primaryRegion?.transportArrival.vehicleName ?? 'Pioneer Pod Aurora-1',
      status: 'operational',
      landedDay: 1,
      coords: { ...anchor },
      history:
        primaryRegion?.transportArrival.history ??
        'The primary founding pair landed at Verdant Haven while four companion expedition shuttles established regional hearths across Genesis.',
    },
    paused: false,
    timeScale: 1,
    environment,
    ecosystem: {
      regionalFloraBiomass: Math.round(foodWeb.floraBiomass),
      preyPopulationIndex: 74,
      wildlingCount: wildlings.length,
      biodiversityIndex: foodWeb.ecosystemHealthScore,
      carryingCapacity: 40,
    },
    foodWeb,
    settlement,
    wildlings,
    homies,
    knowledge,
    materials,
    inventions: [],
    organizations,
    economy,
    spaceProgram,
    chronicle,
    council,
    teachingSessions: [],
    prototypeProjects: [],
    directDirectives: [],
    earthState,
    genealogyArchive: op8Init.genealogyArchive,
    regionalCommunities,
    hybridCompatibilityMatrix: op8Init.hybridCompatibilityMatrix,
    culturalTraditions,
    constructionProjects,
    undergroundFoundation,
    aiSchedulerStats: {
      lastTickUpdatedAgents: homies.length,
      totalLivingHomies: homies.length,
      schedulerTierStride: 1,
      lastTickCpuMs: 0,
    },
  };
}

function appendChronicle(
  list: ChronicleEvent[],
  day: number,
  hour: number,
  season: LivingUniverseState['environment']['season'],
  category: ChronicleCategory,
  title: string,
  detail: string,
  actors: string[],
): ChronicleEvent[] {
  const entry: ChronicleEvent = {
    id: `chr-${day}-${Math.round(hour * 10)}-${list.length + 1}`,
    day,
    hour: Math.round(hour * 10) / 10,
    season,
    category,
    title,
    detail,
    actors,
  };
  return [entry, ...list].slice(0, 56);
}

/**
 * Pure deterministic step function advancing weather, multi-species biology, food webs,
 * genetics/reproduction, Homies, Collective Knowledge, Procedural Inventions, Organizations,
 * Supply-and-Demand Economy, Living Standards, Space Readiness, and World Chronicle.
 */
export interface StepLivingUniverseOptions {
  focusCoords?: GeoCoordinates | null;
  followedWildlingId?: string | null;
}

export function stepLivingUniverse(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  deltaSimHours: number,
  options?: StepLivingUniverseOptions,
): LivingUniverseState {
  if (state.paused || deltaSimHours <= 0) return state;

  const stepStartMs = typeof performance !== 'undefined' ? performance.now() : 0;
  const prevTicks = state.simTelemetry?.tickCount ?? 0;
  const nextTickCount = prevTicks + 1;

  const rng = createSeededRng(
    `${state.seed}:tick:${state.environment.simDay}:${Math.round(state.environment.simHour * 100)}:${nextTickCount}`,
  );

  // 1. Step planetary environment & weather cells
  const envStep = stepEnvironmentSimulation(state.environment, deltaSimHours, state.seed);
  const nextEnv = envStep.next;
  let chronicle = state.chronicle;

  if (envStep.notableWeatherEvent) {
    chronicle = appendChronicle(
      chronicle,
      nextEnv.simDay,
      nextEnv.simHour,
      nextEnv.season,
      'weather',
      'Regional Weather Shift',
      envStep.notableWeatherEvent,
      [],
    );
  }

  // Ensure generator reflects persisted local habitat sculpt edits
  const sculptEdits = state.foodWeb.habitatSculptEdits ?? [];
  generator.setHabitatSculptEdits(sculptEdits);

  // 2. Step all Wildlings across all 6 live biological families (8 species) with SpatialWildlingGrid + 3-tier LOD scheduling
  const wildlingStep = stepAllWildlingsAutonomy({
    wildlings: state.wildlings,
    generator,
    environment: nextEnv,
    foodWeb: state.foodWeb,
    preyIndex: state.ecosystem.preyPopulationIndex,
    deltaSimHours,
    rng,
    focusCoords: options?.focusCoords ?? state.settlement.coords,
    followedWildlingId: options?.followedWildlingId ?? null,
    settlementCoords: state.settlement.coords,
    tickNumber: nextTickCount,
  });

  const nextWildlings = wildlingStep.wildlings;

  for (const note of wildlingStep.chronicleNotes) {
    chronicle = appendChronicle(
      chronicle,
      nextEnv.simDay,
      nextEnv.simHour,
      nextEnv.season,
      'life',
      note.title,
      note.detail,
      note.actors,
    );
  }

  // 3. Step Food Web, Trophic Balance, Pollination, Scavenging/Nutrient Cycling & Evolution History
  const foodWebStep = stepFoodWebAndEcology(
    state.foodWeb,
    nextWildlings,
    nextEnv,
    generator,
    deltaSimHours,
    {
      pollinationsThisStep: wildlingStep.pollinationsThisStep,
      predationsThisStep: wildlingStep.predationsThisStep,
      birthsThisStep: wildlingStep.birthsThisStep,
      foragingDrawsThisStep: wildlingStep.foragingDrawsThisStep,
      aquaticForagingThisStep: wildlingStep.aquaticForagingThisStep,
      scavengingThisStep: wildlingStep.scavengingThisStep,
    },
  );

  const seenEcoIds = new Set<string>();
  const dedupedEcoEvents = [
    ...wildlingStep.ecologicalEvents,
    ...foodWebStep.foodWeb.recentEcologicalEvents,
  ].filter((ev) => {
    if (seenEcoIds.has(ev.id)) return false;
    seenEcoIds.add(ev.id);
    return true;
  });

  const nextFoodWeb = {
    ...foodWebStep.foodWeb,
    recentEcologicalEvents: dedupedEcoEvents.slice(0, 28),
  };

  const regionalFloraBiomass = Math.round(nextFoodWeb.floraBiomass);
  const targetPrey = clamp(
    regionalFloraBiomass * 0.65 +
      nextFoodWeb.nectarAndFruitIndex * 0.2 +
      (nextFoodWeb.insectPreyIndex ?? 68) * 0.18 -
      nextWildlings.filter((w) => w.speciesId === 'forest_stalker').length * 1.2,
    26,
    96,
  );
  const preyPopulationIndex = Math.round(
    state.ecosystem.preyPopulationIndex +
      (targetPrey - state.ecosystem.preyPopulationIndex) * Math.min(1, deltaSimHours * 0.12),
  );

  // 4. Step Homies field science & discoveries, then Operation 5 autonomous civilization systems
  const settlementClimate = evaluateRegionalClimate(generator, nextEnv, state.settlement.coords);
  const homiesBaseResult = stepHomiesAndKnowledge({
    homies: state.homies,
    knowledge: state.knowledge,
    materials: state.materials,
    inventions: state.inventions,
    organizations: state.organizations,
    settlement: state.settlement,
    wildlings: nextWildlings,
    habitatSculptEdits: nextFoodWeb.habitatSculptEdits ?? [],
    generator,
    settlementClimate,
    simDay: nextEnv.simDay,
    simHour: nextEnv.simHour,
    controlMode: state.economy.controlMode,
    guidancePriority: state.economy.guidancePriority,
    deltaSimHours,
    rng,
  });

  const prevHomieMap = new Map(state.homies.map((h) => [h.id, h]));
  const op5InputHomies = homiesBaseResult.homies.map((h) => {
    const prev = prevHomieMap.get(h.id);
    if (!prev) return h;
    return {
      ...h,
      coords: { ...prev.coords },
      headingRad: prev.headingRad,
      needs: { ...prev.needs },
    };
  });

  const op5Result = stepOperation5Civilization({
    homies: op5InputHomies,
    knowledge: homiesBaseResult.knowledge,
    materials: homiesBaseResult.materials,
    inventions: homiesBaseResult.inventions,
    organizations: homiesBaseResult.organizations,
    settlement: homiesBaseResult.settlement,
    economy: state.economy,
    council: state.council,
    teachingSessions: state.teachingSessions,
    prototypeProjects: state.prototypeProjects,
    directDirectives: state.directDirectives,
    wildlings: nextWildlings,
    generator,
    settlementClimate,
    simDay: nextEnv.simDay,
    simHour: nextEnv.simHour,
    controlMode: state.economy.controlMode,
    guidancePriority: state.economy.guidancePriority,
    deltaSimHours,
    rng,
  });

  const homiesResult = {
    ...op5Result,
    events: [...homiesBaseResult.events, ...op5Result.events],
  };

  for (const ev of homiesResult.events) {
    chronicle = appendChronicle(
      chronicle,
      nextEnv.simDay,
      nextEnv.simHour,
      nextEnv.season,
      ev.category,
      ev.title,
      ev.detail,
      ev.actors,
    );
  }

  // 4.2. Operations 8, 9 & 10 — Living Population/Genetics, Living Construction & Autonomous Intelligence/Culture
  const op8Hydrated =
    state.genealogyArchive && state.regionalCommunities && state.hybridCompatibilityMatrix
      ? {
          homies: homiesResult.homies,
          regionalCommunities: state.regionalCommunities,
          genealogyArchive: state.genealogyArchive,
          hybridCompatibilityMatrix: state.hybridCompatibilityMatrix,
        }
      : hydrateOp8StateForLegacySave({
          homies: homiesResult.homies,
          settlement: homiesResult.settlement,
          generator,
          seed: state.seed,
          simDay: nextEnv.simDay,
          existingArchive: state.genealogyArchive,
          existingRegions: state.regionalCommunities,
          existingMatrix: state.hybridCompatibilityMatrix,
          foundingArrival: state.foundingArrival,
        });

  const existingProjects = Array.isArray(state.constructionProjects)
    ? state.constructionProjects
    : createInitialConstructionProjects(
        generator,
        op8Hydrated.regionalCommunities,
        op8Hydrated.homies,
        homiesResult.materials,
      );
  const existingTraditions =
    Array.isArray(state.culturalTraditions) && state.culturalTraditions.length > 0
      ? state.culturalTraditions
      : createInitialCulturalTraditions(op8Hydrated.regionalCommunities, op8Hydrated.homies);
  const undergroundFoundation =
    state.undergroundFoundation ?? createUndergroundConstructionFoundation();

  const preBuildBonuses = getCompletedConstructionBonuses(existingProjects);
  const seasonTempOffsetC =
    nextEnv.season === 'Winter'
      ? -7
      : nextEnv.season === 'Summer'
        ? 5
        : nextEnv.season === 'Autumn'
          ? -2
          : 1;

  // Operation 8 step: aging, cold-weather adaptation, partnering, gestation/births, natural mortality, Genealogy Archive
  const op8Step = stepHomiePopulationAndGenetics({
    homies: op8Hydrated.homies,
    regionalCommunities: op8Hydrated.regionalCommunities,
    genealogyArchive: op8Hydrated.genealogyArchive,
    hybridCompatibilityMatrix: op8Hydrated.hybridCompatibilityMatrix,
    wildlings: nextWildlings,
    simDay: nextEnv.simDay,
    simHour: nextEnv.simHour,
    seasonTempOffsetC,
    stepHours: deltaSimHours,
    seed: state.seed,
    housingCapacity: 14 + preBuildBonuses.housingCapacityBonus,
    foodReserve: state.economy.commodities.food.supply,
  });

  // Operation 10 step: real resource-consuming staged construction, worker roles, interruptions & durability
  const op10Step = stepLivingConstruction({
    projects: existingProjects,
    homies: op8Step.homies,
    materials: homiesResult.materials,
    regionalCommunities: op8Step.regionalCommunities,
    generator,
    weather: settlementClimate.condition,
    simDay: nextEnv.simDay,
    simHour: nextEnv.simHour,
    stepHours: deltaSimHours,
    housingNeedHigh: op8Step.homies.length >= 12 + preBuildBonuses.housingCapacityBonus,
    storageNeedHigh: existingProjects.filter((p) => p.kind === 'storage').length < 2,
    foodNeedHigh: state.economy.commodities.food.supply < 36,
    waterNeedHigh: state.economy.commodities.fresh_water.supply < 36,
  });

  // Operation 9 step: scalable utility AI, short/long-term memories, cultural inheritance & discovery experimentation
  const op9Step = stepHomieAutonomousIntelligence({
    homies: op10Step.homies,
    regionalCommunities: op8Step.regionalCommunities,
    culturalTraditions: existingTraditions,
    knowledge: homiesResult.knowledge,
    constructionProjects: op10Step.projects,
    economy: op5Result.economy,
    weather: settlementClimate.condition,
    seasonTempOffsetC,
    simDay: nextEnv.simDay,
    simHour: nextEnv.simHour,
    stepHours: deltaSimHours,
    seed: state.seed,
  });

  const constructionBonuses = getCompletedConstructionBonuses(op10Step.projects);
  for (const extraEv of [
    ...op8Step.chronicleAdditions,
    ...op10Step.chronicleAdditions,
    ...op9Step.chronicleAdditions,
  ]) {
    chronicle = appendChronicle(
      chronicle,
      extraEv.day,
      extraEv.hour,
      nextEnv.season,
      extraEv.category,
      extraEv.title,
      extraEv.detail,
      extraEv.actors,
    );
  }

  homiesResult.homies = op9Step.homies;
  homiesResult.knowledge = op9Step.knowledge;
  homiesResult.materials = op10Step.materials;
  homiesResult.settlement = {
    ...homiesResult.settlement,
    populationCount: op9Step.homies.length,
  };

  // 4.5. Step Operation 6 Planetary Earth Simulation (aquifers, soil fertility, sea-level drift, tectonic/flood events)
  const prevEarthState = hydratePlanetaryEarthState(
    state.earthState,
    generator,
    homiesResult.settlement.coords,
    nextEnv.simDay,
  );
  const earthStep = stepPlanetaryEarthSimulation(
    prevEarthState,
    generator,
    nextEnv,
    homiesResult.settlement.coords,
    state.economy.commodities.fresh_water.consumptionPerDay,
    settlementClimate.condition,
    deltaSimHours,
    rng,
  );
  if (earthStep.notableEvent && earthStep.next.geologicalAlertsEnabled) {
    chronicle = appendChronicle(
      chronicle,
      nextEnv.simDay,
      nextEnv.simHour,
      nextEnv.season,
      'weather',
      earthStep.notableEvent.title,
      earthStep.notableEvent.detail,
      ['Planet Science'],
    );
  }

  // 5. Dynamic Supply-and-Demand Economy (weather + pollination + soil/aquifer realism + construction bonuses + priorities + inventions)
  const foodInvBonus =
    homiesResult.inventions.reduce((acc, i) => acc + (i.effect.foodOutputBonus ?? 0), 0) +
    constructionBonuses.foodOutputBonus;
  const waterConstBonus = constructionBonuses.waterOutputBonus;
  const craftConstBonus = constructionBonuses.craftSpeedBonus;
  const healthInvBonus = homiesResult.inventions.reduce(
    (acc, i) => acc + (i.effect.healthBonus ?? 0),
    0,
  );
  const spaceInvBonus = homiesResult.inventions.reduce(
    (acc, i) => acc + (i.effect.spaceReadinessBonus ?? 0),
    0,
  );

  const weatherCropMult =
    settlementClimate.condition === 'drought'
      ? 0.72
      : settlementClimate.condition === 'storm'
        ? 0.82
        : settlementClimate.condition === 'rain'
          ? 1.14
          : 1.0;
  const pollinationCropMult = 0.88 + (nextFoodWeb.pollinationRate / 100) * 0.28;
  const soilCropMult = 0.86 + (earthStep.next.waterCycle.havenCropSuitabilityPct / 100) * 0.28;
  const aquiferWaterMult = 0.78 + (earthStep.next.havenAquiferPct / 100) * 0.34;
  const priorityFoodMult = state.economy.guidancePriority === 'ecology_food' ? 1.24 : 1.0;
  const priorityTradeMult = state.economy.guidancePriority === 'trade_prosperity' ? 1.18 : 1.0;

  const dayFraction = deltaSimHours / 24;
  const nextCommodities: Record<CommodityId, MarketCommodity> = {
    ...state.economy.commodities,
  };

  const productionAdjust: Record<CommodityId, number> = {
    food:
      18 *
      weatherCropMult *
      pollinationCropMult *
      soilCropMult *
      priorityFoodMult *
      (1 + foodInvBonus / 100),
    fresh_water:
      22 *
      aquiferWaterMult *
      (settlementClimate.condition === 'drought' ? 0.76 : 1.08) *
      (1 + waterConstBonus / 100),
    timber: 14 * (regionalFloraBiomass / 78),
    silicate_ore: 8 * (state.economy.guidancePriority === 'science_materials' ? 1.26 : 1.0),
    bio_fiber: 4 + nextWildlings.filter((w) => w.shedBioFiberReady).length * 0.9,
    medicinal_herbs: 9 * (settlementClimate.vegetationVitality / 75),
    crafted_tools:
      6 *
      (1 + homiesResult.inventions.length * 0.2 + craftConstBonus / 100) *
      priorityTradeMult,
  };

  let avgPriceRatio = 0;
  const commodityKeys = Object.keys(nextCommodities) as CommodityId[];

  for (const cid of commodityKeys) {
    const prev = state.economy.commodities[cid];
    const prod = Math.round(productionAdjust[cid] * 10) / 10;
    const cons = prev.consumptionPerDay;
    const nextSupply = clamp(prev.supply + (prod - cons) * dayFraction * 2.2, 6, 140);
    const nextDemand = clamp(
      prev.demand + (homiesResult.settlement.populationCount * 0.45 - (nextSupply - 55) * 0.04) * dayFraction,
      18,
      130,
    );

    const scarcityRatio = nextDemand / Math.max(10, nextSupply);
    const targetPrice = prev.baseValue * clamp(Math.pow(scarcityRatio, 0.72), 0.55, 2.4);
    const nextPrice =
      Math.round((prev.currentPrice + (targetPrice - prev.currentPrice) * Math.min(1, deltaSimHours * 0.25)) * 10) /
      10;
    const diff = nextPrice - prev.currentPrice;
    const priceTrend: MarketCommodity['priceTrend'] =
      diff > 0.12 ? 'rising' : diff < -0.12 ? 'falling' : 'steady';

    avgPriceRatio += nextPrice / prev.baseValue;

    nextCommodities[cid] = {
      ...prev,
      productionPerDay: prod,
      supply: Math.round(nextSupply * 10) / 10,
      demand: Math.round(nextDemand * 10) / 10,
      currentPrice: nextPrice,
      priceTrend,
      quality: clamp(Math.round(prev.quality + homiesResult.inventions.length * 0.08), 50, 99),
    };
  }

  avgPriceRatio /= commodityKeys.length;
  const inflationRatePct = Math.round(clamp((avgPriceRatio - 0.96) * 8.5, -2.5, 14.0) * 10) / 10;

  let monetaryStage: MonetaryStage = state.economy.monetaryStage;
  let currencyName = state.economy.currencyName;
  if (homiesResult.inventions.length >= 4 && homiesResult.organizations.length >= 2) {
    monetaryStage = 'coinage';
    currencyName = 'Genesis Silicate Coins';
  } else if (homiesResult.inventions.length >= 2 || homiesResult.organizations.length >= 1) {
    monetaryStage = 'standardized_currency';
    currencyName = 'Verdant Guild Notes';
  }

  const nextTreasury = Math.round(
    state.economy.communityTreasury +
      (nextCommodities.crafted_tools.productionPerDay * 0.65 + homiesResult.organizations.length * 4) *
        dayFraction *
        priorityTradeMult,
  );

  // 6. Update Living Standards
  const ls = homiesResult.settlement.livingStandards;
  ls.nutrition = Math.round(clamp(56 + nextCommodities.food.supply * 0.42, 35, 99));
  ls.waterSafety = Math.round(clamp(58 + nextCommodities.fresh_water.supply * 0.36 + healthInvBonus * 0.4, 38, 99));
  ls.healthcare = Math.round(clamp(62 + nextCommodities.medicinal_herbs.supply * 0.32 + healthInvBonus * 0.9, 40, 99));
  ls.sanitation = Math.round(clamp(60 + ls.waterSafety * 0.32 + homiesResult.inventions.length * 2.5, 40, 99));
  ls.housing = Math.round(clamp(64 + nextCommodities.timber.supply * 0.25 + homiesResult.settlement.energyCapacity * 0.2, 45, 99));
  ls.education = Math.round(
    clamp(54 + homiesResult.knowledge.length * 4.5 + homiesResult.organizations.length * 8, 45, 99),
  );
  ls.environmentalQuality = Math.round(clamp(nextFoodWeb.ecosystemHealthScore * 0.72 + 24, 42, 99));

  // 7. Update Space Program Readiness & Milestones
  const sharedOrHigherCount = homiesResult.knowledge.filter((k) => k.tier !== 'individual').length;
  const readinessScore = Math.round(
    clamp(
      12 +
        sharedOrHigherCount * 5 +
        homiesResult.inventions.length * 8 +
        homiesResult.organizations.length * 7 +
        spaceInvBonus,
      10,
      100,
    ),
  );

  const nextMilestones = state.spaceProgram.milestones.map((m) => {
    const unlocked = m.unlocked || readinessScore >= m.requiredReadiness;
    if (unlocked && !m.unlocked) {
      chronicle = appendChronicle(
        chronicle,
        nextEnv.simDay,
        nextEnv.simHour,
        nextEnv.season,
        'science',
        `Space Milestone: ${m.name}`,
        m.description,
        ['Kaelen', 'Verdant Haven'],
      );
    }
    return { ...m, unlocked };
  });

  return {
    ...state,
    version: 3,
    environment: nextEnv,
    ecosystem: {
      regionalFloraBiomass,
      preyPopulationIndex,
      wildlingCount: nextWildlings.length,
      biodiversityIndex: nextFoodWeb.ecosystemHealthScore,
      carryingCapacity: 40,
    },
    foodWeb: nextFoodWeb,
    settlement: homiesResult.settlement,
    wildlings: nextWildlings,
    homies: homiesResult.homies,
    knowledge: homiesResult.knowledge,
    materials: homiesResult.materials,
    inventions: homiesResult.inventions,
    organizations: homiesResult.organizations,
    economy: {
      ...op5Result.economy,
      monetaryStage,
      currencyName,
      moneySupply: Math.round(state.economy.moneySupply + dayFraction * 6),
      inflationRatePct,
      communityTreasury: nextTreasury,
      commodities: nextCommodities,
    },
    spaceProgram: {
      readinessScore,
      astronomicalCatalogCount: Math.min(12, 2 + Math.floor(readinessScore / 12)),
      milestones: nextMilestones,
    },
    chronicle,
    council: op5Result.council,
    teachingSessions: op5Result.teachingSessions,
    prototypeProjects: op5Result.prototypeProjects,
    directDirectives: op5Result.directDirectives,
    earthState: earthStep.next,
    genealogyArchive: op8Step.genealogyArchive,
    regionalCommunities: op8Step.regionalCommunities.map((reg) => ({
      ...reg,
      traditionIds: op9Step.culturalTraditions.filter((t) => t.regionId === reg.id).map((t) => t.id),
    })),
    hybridCompatibilityMatrix: op8Step.hybridCompatibilityMatrix,
    culturalTraditions: op9Step.culturalTraditions,
    constructionProjects: op10Step.projects,
    undergroundFoundation,
    aiSchedulerStats: op9Step.aiSchedulerStats,
    simTelemetry: {
      nearbyCount: wildlingStep.lodCounts.nearby,
      distantCount: wildlingStep.lodCounts.distant,
      remoteCount: wildlingStep.lodCounts.remote,
      lastStepCpuMs:
        typeof performance !== 'undefined'
          ? Math.round((performance.now() - stepStartMs) * 100) / 100
          : 0,
      tickCount: nextTickCount,
    },
  };
}

// ============================================================================
// PLAYER INTERVENTION & HABITAT INFLUENCE HANDLERS (INDIRECT, AUTONOMY-SAFE)
// ============================================================================

export function interactWithWildling(
  state: LivingUniverseState,
  wildlingId: string,
  action: 'observe' | 'feed' | 'shelter',
): { nextState: LivingUniverseState; feedback: string } {
  const idx = state.wildlings.findIndex((w) => w.id === wildlingId);
  if (idx === -1) return { nextState: state, feedback: 'Wildling not found.' };

  const target = state.wildlings[idx];
  const res = applyPlayerWildlingInteraction(target, action, state.environment.simDay);
  const nextWildlings = [...state.wildlings];
  nextWildlings[idx] = res.updated;

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    `${action === 'observe' ? 'Observed' : action === 'feed' ? 'Fed' : 'Sheltered'} ${target.name}`,
    res.outcomeMessage,
    [target.name],
  );

  return {
    nextState: {
      ...state,
      wildlings: nextWildlings,
      foodWeb: {
        ...state.foodWeb,
        speciesPopulations: buildSpeciesPopulationSummaries(
          nextWildlings,
          state.foodWeb.remotePopulations,
          state.foodWeb.speciesPopulations,
        ),
      },
      chronicle,
    },
    feedback: res.outcomeMessage,
  };
}

/**
 * Player Habitat Influence: create springs, flowering groves, shelters, or sanctuaries
 * that improve local ecological suitability without overriding creature autonomy.
 */
export function applyPlayerHabitatInfluence(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  kind: HabitatInterventionKind,
  coords: GeoCoordinates,
): { nextState: LivingUniverseState; ok: boolean; feedback: string } {
  const res = createHabitatIntervention(
    kind,
    coords,
    generator,
    state.environment.simDay,
    state.foodWeb.habitatInterventions.length,
  );
  if (!res.ok || !res.intervention) {
    return { nextState: state, ok: false, feedback: res.reason };
  }

  const nextInterventions = [...state.foodWeb.habitatInterventions, res.intervention];
  const ecoEvent = {
    id: `eco-hab-${res.intervention.id}`,
    day: state.environment.simDay,
    hour: Math.floor(state.environment.simHour),
    season: state.environment.season,
    kind: 'habitat_intervention' as const,
    title: `Created ${res.intervention.name}`,
    detail: res.intervention.benefitSummary,
    speciesInvolved: [...ALL_FUNCTIONAL_SPECIES],
  };

  const floraBoost = kind === 'flowering_grove' ? 4 : 1;
  const nectarBoost = kind === 'flowering_grove' ? 6 : 0;
  const waterBoost = kind === 'freshwater_spring' ? 5 : 1;

  const nextFoodWeb = {
    ...state.foodWeb,
    floraBiomass: Math.min(99, Math.round((state.foodWeb.floraBiomass + floraBoost) * 10) / 10),
    nectarAndFruitIndex: Math.min(99, Math.round((state.foodWeb.nectarAndFruitIndex + nectarBoost) * 10) / 10),
    waterQualityIndex: Math.min(99, Math.round((state.foodWeb.waterQualityIndex + waterBoost) * 10) / 10),
    habitatInterventions: nextInterventions,
    recentEcologicalEvents: [ecoEvent, ...state.foodWeb.recentEcologicalEvents].slice(0, 28),
  };

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    `Habitat Stewardship: ${res.intervention.name}`,
    `${res.reason} ${res.intervention.benefitSummary}`,
    ['Ecosystem'],
  );

  return {
    nextState: {
      ...state,
      ecosystem: {
        ...state.ecosystem,
        regionalFloraBiomass: Math.round(nextFoodWeb.floraBiomass),
      },
      foodWeb: nextFoodWeb,
      chronicle,
    },
    ok: true,
    feedback: res.reason,
  };
}

/**
 * Ecologically validated species introduction: only permits introducing a species
 * when the chosen coordinates offer suitable habitat AND carrying capacity allows it.
 */
export function introduceCompatibleSpecies(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  speciesId: FunctionalSpeciesId,
  coords: GeoCoordinates,
): { nextState: LivingUniverseState; ok: boolean; feedback: string } {
  const suitability = evaluateHabitatSuitability(
    generator,
    coords,
    speciesId,
    state.foodWeb.habitatInterventions,
    state.foodWeb.habitatSculptEdits,
  );
  if (!suitability.suitable) {
    return { nextState: state, ok: false, feedback: suitability.reason };
  }

  const currentSpeciesCount = state.wildlings.filter((w) => w.speciesId === speciesId).length;
  const cap = SPECIES_ECOLOGY_META[speciesId].activeCarryingCapacity;
  if (currentSpeciesCount >= cap || state.wildlings.length >= 40) {
    return {
      nextState: state,
      ok: false,
      feedback: `Active habitat carrying capacity (${cap}) for this species is currently full.`,
    };
  }

  const newcomer = spawnSingleSpeciesWildling({
    generator,
    speciesId,
    coords,
    seed: `${state.seed}-intro-${state.environment.simDay}-${state.wildlings.length}`,
    serialIndex: currentSpeciesCount + state.foodWeb.totalBirths + 1,
    discoveredByPlayer: true,
  });

  const nextWildlings = [...state.wildlings, newcomer];
  const nextFoodWeb = {
    ...state.foodWeb,
    speciesPopulations: buildSpeciesPopulationSummaries(
      nextWildlings,
      state.foodWeb.remotePopulations,
      state.foodWeb.speciesPopulations,
    ),
    recentEcologicalEvents: [
      {
        id: `eco-intro-${newcomer.id}`,
        day: state.environment.simDay,
        hour: Math.floor(state.environment.simHour),
        season: state.environment.season,
        kind: 'habitat_recovery' as const,
        title: `Introduced ${newcomer.speciesName} ${newcomer.name}`,
        detail: `${suitability.reason} ${newcomer.name} joined the autonomous regional food web.`,
        speciesInvolved: [speciesId],
      },
      ...state.foodWeb.recentEcologicalEvents,
    ].slice(0, 28),
  };

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    `Habitat Reintroduction: ${newcomer.name}`,
    `${newcomer.speciesName} ${newcomer.name} was introduced into suitable ${suitability.biome.replace(/_/g, ' ')} habitat (${suitability.score}% suitability).`,
    [newcomer.name],
  );

  return {
    nextState: {
      ...state,
      ecosystem: { ...state.ecosystem, wildlingCount: nextWildlings.length },
      foodWeb: nextFoodWeb,
      wildlings: nextWildlings,
      chronicle,
    },
    ok: true,
    feedback: `Introduced ${newcomer.speciesName} ${newcomer.name} (${suitability.score}% habitat suitability).`,
  };
}

export function encourageHomieCollaboration(state: LivingUniverseState): {
  nextState: LivingUniverseState;
  feedback: string;
} {
  const res = triggerHomieCollaboration({
    homies: state.homies,
    knowledge: state.knowledge,
    inventions: state.inventions,
    settlement: state.settlement,
    simDay: state.environment.simDay,
  });

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    res.chronicleEvent.category,
    res.chronicleEvent.title,
    res.chronicleEvent.detail,
    res.chronicleEvent.actors,
  );

  return {
    nextState: {
      ...state,
      homies: res.homies,
      knowledge: res.knowledge,
      inventions: res.inventions,
      settlement: res.settlement,
      chronicle,
    },
    feedback: res.message,
  };
}

export function setCivilizationControlMode(
  state: LivingUniverseState,
  mode: CivilizationControlMode,
): LivingUniverseState {
  if (state.economy.controlMode === mode) return state;
  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    `Governance Mode: ${mode.toUpperCase()}`,
    `Switched planetary civilization oversight to ${mode} mode.`,
    ['Verdant Haven'],
  );
  return {
    ...state,
    economy: { ...state.economy, controlMode: mode },
    chronicle,
  };
}

export function setGuidancePriority(
  state: LivingUniverseState,
  priority: GuidancePriority,
): LivingUniverseState {
  if (state.economy.guidancePriority === priority) return state;
  return {
    ...state,
    economy: { ...state.economy, guidancePriority: priority },
  };
}

export function executeDirectAllocation(
  state: LivingUniverseState,
  target: 'food_water' | 'ore_tools' | 'research_grant',
): { nextState: LivingUniverseState; feedback: string } {
  if (state.economy.communityTreasury < 40) {
    return { nextState: state, feedback: 'Insufficient community treasury (40 required).' };
  }

  const nextCommodities = { ...state.economy.commodities };
  let detail = '';
  let nextHomies = state.homies;

  if (target === 'food_water') {
    nextCommodities.food = { ...nextCommodities.food, supply: Math.min(140, nextCommodities.food.supply + 20) };
    nextCommodities.fresh_water = {
      ...nextCommodities.fresh_water,
      supply: Math.min(140, nextCommodities.fresh_water.supply + 20),
    };
    detail = 'Allocated 40 treasury to expand terrace food and purified water reserves.';
  } else if (target === 'ore_tools') {
    nextCommodities.silicate_ore = {
      ...nextCommodities.silicate_ore,
      supply: Math.min(140, nextCommodities.silicate_ore.supply + 16),
    };
    nextCommodities.crafted_tools = {
      ...nextCommodities.crafted_tools,
      supply: Math.min(140, nextCommodities.crafted_tools.supply + 14),
    };
    detail = 'Allocated 40 treasury to boost ferric ore extraction and workshop tool output.';
  } else {
    nextHomies = state.homies.map((h) => ({
      ...h,
      needs: { ...h.needs, morale: Math.min(100, h.needs.morale + 10) },
    }));
    detail = 'Funded a 40-credit research grant lifting Homie morale and material experimentation.';
  }

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    'Direct Settlement Allocation',
    detail,
    ['Verdant Haven'],
  );

  return {
    nextState: {
      ...state,
      homies: nextHomies,
      economy: {
        ...state.economy,
        communityTreasury: state.economy.communityTreasury - 40,
        commodities: nextCommodities,
      },
      chronicle,
    },
    feedback: detail,
  };
}

/**
 * Operation 5 Direct Governance Action: Assign a specific task/facility to a Homie in Direct Mode.
 * Preserves realistic Homie autonomy (exhausted, injured/ill, or mismatched Homies politely refuse).
 */
export function assignDirectHomieTask(
  state: LivingUniverseState,
  homieId: string,
  taskKind: HomieTaskKind,
  facilityId: string,
): { nextState: LivingUniverseState; accepted: boolean; feedback: string } {
  if (state.economy.controlMode !== 'direct') {
    return {
      nextState: state,
      accepted: false,
      feedback: 'Switch Governance Mode to Direct to issue individual task assignments.',
    };
  }
  const idx = state.homies.findIndex((h) => h.id === homieId);
  if (idx === -1) {
    return { nextState: state, accepted: false, feedback: 'Homie not found.' };
  }

  const settlement = hydrateSettlementForOp5(state.settlement);
  const target = hydrateHomieForOp5(state.homies[idx], settlement, state.homies);
  const evalRes = evaluateDirectTaskAssignment(
    target,
    taskKind,
    facilityId,
    settlement,
    state.environment.simDay,
  );
  const nextHomies = [...state.homies];
  nextHomies[idx] = evalRes.homie;

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    evalRes.accepted
      ? `Direct Assignment: ${target.name}`
      : `${target.name} Politely Declined Assignment`,
    evalRes.reason,
    [target.name],
  );

  return {
    nextState: {
      ...state,
      settlement,
      homies: nextHomies,
      chronicle,
    },
    accepted: evalRes.accepted,
    feedback: evalRes.reason,
  };
}

/**
 * Operation 5 Community Council Action: Convene the Verdant Haven Council to evaluate current
 * food/water/health/material conditions and publish transparent member stances & priority.
 */
export function conveneCommunityCouncil(
  state: LivingUniverseState,
): { nextState: LivingUniverseState; feedback: string } {
  const settlement = hydrateSettlementForOp5(state.settlement);
  const homies = state.homies.map((h) => hydrateHomieForOp5(h, settlement, state.homies));
  const council = electCommunityCouncil(
    homies,
    settlement,
    state.economy,
    state.environment.simDay,
    state.council,
  );

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'society',
    `Council Convened by ${council.coordinatorName}`,
    `${council.activeProblem} Decision: ${council.activeDecision}`,
    [council.coordinatorName, 'Verdant Haven'],
  );

  return {
    nextState: {
      ...state,
      settlement,
      homies,
      council,
      chronicle,
    },
    feedback: `${council.coordinatorName} chaired council: ${council.activeDecision}`,
  };
}

/**
 * Operation 4: Localized, bounded habitat sculpting with immediate ecological consequences,
 * incremental navigation sync, and persistence. Never regenerates the planet.
 */
export function applyHabitatSculptTool(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  tool: HabitatSculptToolId,
  coords: GeoCoordinates,
): {
  nextState: LivingUniverseState;
  ok: boolean;
  feedback: string;
  affectedCoords?: GeoCoordinates;
  affectedRadiusDeg?: number;
} {
  if (tool === 'inspect_suitability') {
    return {
      nextState: state,
      ok: true,
      feedback: 'Surveyed local habitat suitability without altering terrain.',
      affectedCoords: coords,
      affectedRadiusDeg: 5.5,
    };
  }

  const existingEdits = state.foodWeb.habitatSculptEdits ?? [];
  const res = createHabitatSculptEdit({
    tool,
    coords,
    planet: generator,
    simDay: state.environment.simDay,
    existingEdits,
  });

  if (!res.ok || !res.edit) {
    return { nextState: state, ok: false, feedback: res.reason };
  }

  const edit = res.edit;
  const nextEdits = [...existingEdits, edit];

  // Immediately sync procedural terrain field and navigation spatial grid
  generator.setHabitatSculptEdits(nextEdits);
  getNavigationWorld(generator, state.settlement.coords).syncSculptEdits(nextEdits, generator);

  // Real ecological delta from the sculpted micro-habitat
  const floraDelta =
    edit.floraDelta > 0 ? edit.floraDelta * 6.5 : edit.floraDelta < 0 ? edit.floraDelta * 5.0 : 0;
  const waterDelta = edit.moistureDelta > 0 ? edit.moistureDelta * 7.5 : edit.moistureDelta * 3.5;
  const nectarDelta =
    tool === 'plant_flora' || tool === 'create_feeding_zone'
      ? 4.2
      : tool === 'clear_flora'
        ? -2.8
        : 0;
  const insectDelta =
    tool === 'restore_wetland' || tool === 'create_pool' || tool === 'place_log_shelter'
      ? 3.8
      : tool === 'clear_flora'
        ? -2.4
        : 0;

  const ecoEvent = {
    id: `eco-sculpt-${edit.id}`,
    day: state.environment.simDay,
    hour: Math.floor(state.environment.simHour),
    season: state.environment.season,
    kind: 'habitat_sculpted' as const,
    title: `Sculpted ${edit.label}`,
    detail: edit.ecologicalSummary,
    speciesInvolved: [...ALL_FUNCTIONAL_SPECIES],
  };

  const nextFoodWeb = {
    ...state.foodWeb,
    floraBiomass: clamp(Math.round((state.foodWeb.floraBiomass + floraDelta) * 10) / 10, 20, 99),
    nectarAndFruitIndex: clamp(
      Math.round((state.foodWeb.nectarAndFruitIndex + nectarDelta) * 10) / 10,
      18,
      99,
    ),
    waterQualityIndex: clamp(
      Math.round((state.foodWeb.waterQualityIndex + waterDelta) * 10) / 10,
      24,
      99,
    ),
    insectPreyIndex: clamp(
      Math.round(((state.foodWeb.insectPreyIndex ?? 68) + insectDelta) * 10) / 10,
      22,
      99,
    ),
    habitatSculptEdits: nextEdits,
    recentEcologicalEvents: [ecoEvent, ...state.foodWeb.recentEcologicalEvents].slice(0, 28),
  };

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    `Habitat Sculpting: ${edit.label}`,
    edit.ecologicalSummary,
    ['Ecosystem'],
  );

  return {
    nextState: {
      ...state,
      ecosystem: {
        ...state.ecosystem,
        regionalFloraBiomass: Math.round(nextFoodWeb.floraBiomass),
      },
      foodWeb: nextFoodWeb,
      chronicle,
    },
    ok: true,
    feedback: res.reason,
    affectedCoords: edit.coords,
    affectedRadiusDeg: edit.radiusDeg,
  };
}

/**
 * Reverts the most recent local habitat sculpt edit cleanly, updating terrain field,
 * navigation grid, and ecology without resetting the planet.
 */
export function undoLastHabitatSculpt(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
): {
  nextState: LivingUniverseState;
  ok: boolean;
  feedback: string;
  affectedCoords?: GeoCoordinates;
  affectedRadiusDeg?: number;
} {
  const existingEdits = state.foodWeb.habitatSculptEdits ?? [];
  if (existingEdits.length === 0) {
    return { nextState: state, ok: false, feedback: 'No habitat sculpt edits to undo.' };
  }

  const removed = existingEdits[existingEdits.length - 1];
  const nextEdits = existingEdits.slice(0, -1);

  generator.setHabitatSculptEdits(nextEdits);
  getNavigationWorld(generator, state.settlement.coords).syncSculptEdits(nextEdits, generator);

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'player',
    `Reverted ${removed.label}`,
    `Restored local terrain and micro-habitat at ${Math.abs(removed.coords.lat).toFixed(1)}°${removed.coords.lat >= 0 ? 'N' : 'S'}, ${Math.abs(removed.coords.lon).toFixed(1)}°${removed.coords.lon >= 0 ? 'E' : 'W'}.`,
    ['Ecosystem'],
  );

  return {
    nextState: {
      ...state,
      foodWeb: {
        ...state.foodWeb,
        habitatSculptEdits: nextEdits,
      },
      chronicle,
    },
    ok: true,
    feedback: `Undid ${removed.label}.`,
    affectedCoords: removed.coords,
    affectedRadiusDeg: removed.radiusDeg,
  };
}

/**
 * Operation 6: Dispatches Homie geological survey or finite-reserve extraction at a real bedrock deposit.
 */
export function dispatchDepositSurveyOrExtract(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  depositId: string,
): { nextState: LivingUniverseState; ok: boolean; feedback: string } {
  return performDepositSurveyOrExtract(state, generator, depositId);
}

/**
 * Operation 6: Persists the active 3D planetary science overlay preference.
 */
export function setPlanetOverlayPreference(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  mode: PlanetOverlayMode,
): LivingUniverseState {
  return setOverlayModeInState(state, generator, mode);
}

/**
 * Operation 6: Toggles geological chronicle alerts (tremors, vents, flood pulses).
 */
export function toggleGeologicalAlerts(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
): LivingUniverseState {
  return toggleGeologicalAlertsInState(state, generator);
}

/**
 * Operation 10: Proposes a real resource-consuming regional construction project.
 */
export function proposeRegionalConstructionAction(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  kind: ConstructionBuildingKind,
  regionId?: string,
  customName?: string,
): { nextState: LivingUniverseState; ok: boolean; feedback: string } {
  const regions = state.regionalCommunities ?? [];
  const region =
    regions.find((r) => r.id === regionId) ??
    regions[0] ?? {
      id: 'reg-origin-01',
      name: state.settlement.name,
      regionLabel: state.settlement.name,
      biome: state.settlement.biome,
      coords: state.settlement.coords,
      temperatureC: 17,
      habitabilityIndex: 82,
      isPrimaryHaven: true,
      coldClimate: false,
      founderIds: state.homies.map((h) => h.id),
      memberIds: state.homies.map((h) => h.id),
      traditionIds: [],
      specialization: 'Primary Settlement',
      transportArrival: {
        vehicleName: 'Pioneer Pod Aurora-1',
        landedDay: 1,
        status: 'landed' as const,
        coords: state.settlement.coords,
        history: 'Founding landing craft.',
      },
    };
  const proposer =
    state.homies.find((h) => (h.regionId ?? 'reg-origin-01') === region.id && (h.lifeStage ?? 'adult') === 'adult') ??
    state.homies[0];
  if (!proposer) {
    return { nextState: state, ok: false, feedback: 'No living Homie available to propose construction.' };
  }

  const existing = state.constructionProjects ?? [];
  const project = proposeConstructionProject({
    kind,
    region,
    proposer,
    generator,
    materials: state.materials,
    simDay: state.environment.simDay,
    existingProjects: existing,
    customName,
  });

  const chronicle = appendChronicle(
    state.chronicle,
    state.environment.simDay,
    state.environment.simHour,
    state.environment.season,
    'society',
    `Construction Proposed: ${project.name}`,
    `${proposer.name} surveyed a site at ${region.regionLabel} (slope ${project.siteEvaluation.slopeDeg}°, feasibility ${project.siteEvaluation.feasibilityScore}/100) for ${project.name}.`,
    [proposer.name],
  );

  return {
    nextState: {
      ...state,
      constructionProjects: [...existing, project],
      chronicle,
    },
    ok: true,
    feedback: `Proposed ${project.name} at ${region.regionLabel} — requires real materials and labor to build.`,
  };
}

/**
 * Operation 8: Dispatches a Homie naturalist/medic to study Wildling hybrid compatibility scientifically.
 */
export function studyWildlingCompatibilityAction(
  state: LivingUniverseState,
  speciesId: FunctionalSpeciesId,
): { nextState: LivingUniverseState; ok: boolean; feedback: string } {
  const matrix = state.hybridCompatibilityMatrix ?? [];
  const researcher =
    state.homies.find((h) => h.specialty === 'medic' || h.specialty === 'naturalist' || h.specialty === 'scientist') ??
    state.homies[0];
  if (!researcher || matrix.length === 0) {
    return { nextState: state, ok: false, feedback: 'No researcher available.' };
  }

  const nextMatrix = studyWildlingHybridCompatibility(matrix, speciesId, researcher.id);
  const updated = nextMatrix.find((m) => m.speciesId === speciesId);
  return {
    nextState: {
      ...state,
      hybridCompatibilityMatrix: nextMatrix,
    },
    ok: true,
    feedback: updated
      ? `${researcher.name} documented ${updated.speciesName}: ${updated.compatibility.replace(/_/g, ' ')}.`
      : 'Compatibility study logged.',
  };
}


