import type {
  AudioSettings,
  DiscoveryRecord,
  GraphicsPresetId,
  PlanetGenerationParams,
  SaveData,
  TouchControlSettings,
} from '../types/game';
import type {
  HabitatSculptEdit,
  LivingUniverseState,
  PlayerCharacterCreationConfig,
  WildlingIndividual,
} from '../types/livingUniverse';
import { DEFAULT_GENESIS_PARAMS, ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { createInitialLivingUniverse, resolveHabitableAnchor } from '../simulation/livingUniverseEngine';
import {
  ALL_FUNCTIONAL_SPECIES,
  buildSpeciesPopulationSummaries,
  createInitialFoodWeb,
  createRemotePopulations,
} from '../simulation/ecosystemWeb';
import { hydrateLegacyWildling, hydrateWildlingNavigation } from '../simulation/geneticsEngine';
import { createInitialMaterials } from '../simulation/homiesAndKnowledge';
import {
  createFutureEconomicFoundations,
  createInitialContributionRecords,
  createInitialExchangeLedger,
  electCommunityCouncil,
  hydrateHomieForOp5,
  hydrateOrganizationsForOp5,
  hydrateSettlementForOp5,
} from '../simulation/homieCivilization';
import { spawnMissingSpeciesCohorts } from '../simulation/wildlingBiology';
import { DEFAULT_TOUCH_CAMERA_SETTINGS } from '../engine/touchCameraController';
import { hydratePlanetaryEarthState } from '../planetary/planetaryIntegration';
import { MATERIAL_PHYSICS_LIBRARY } from '../planetary/resourceGeology';
import {
  MAX_HOMIE_AGE_YEARS,
  getHomieLifeStage,
  hydrateOp8StateForLegacySave,
} from '../simulation/homieGenetics';
import { createInitialCulturalTraditions } from '../simulation/homieIntelligence';
import {
  createInitialConstructionProjects,
  createUndergroundConstructionFoundation,
} from '../simulation/livingConstruction';
import { createBirthDateFromAge, hydrateSimulationClock } from '../simulation/simulationClock';
import {
  createInitialRoyalTreasury,
  createInitialTaxPolicy,
  evaluateKingdomSentiment,
} from '../simulation/royalDynasty';
import { initializeEconomyEntities } from '../simulation/homieEconomy';
import { createInitialPlayerControl, hydrateClansForSave } from '../simulation/clansAndControl';
import {
  createInitialResourceAudit,
  hydratePhysicalStockpiles,
} from '../simulation/physicalStockpiles';
import { createInitialLearningTelemetry } from '../simulation/livingEcologyLearning';

export const SAVE_SCHEMA_VERSION = 9 as const;
export const PRIMARY_SAVE_KEY = 'microverse_living_worlds_save_v1';
export const BACKUP_SAVE_KEY = 'microverse_living_worlds_save_backup_v1';

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Safe browser localStorage adapter with fallback when running in restricted contexts.
 */
export class LocalStorageAdapter implements StorageAdapter {
  getItem(key: string): string | null {
    try {
      return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(key)
        : null;
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      throw new Error('Local storage write failed or quota exceeded.');
    }
  }

  removeItem(key: string): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore cleanup failures
    }
  }
}

export class MemoryStorageAdapter implements StorageAdapter {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  masterVolume: 0.7,
  ambienceVolume: 0.55,
  sfxVolume: 0.8,
};

export const DEFAULT_TOUCH_CONTROL_SETTINGS: TouchControlSettings = {
  ...DEFAULT_TOUCH_CAMERA_SETTINGS,
};

function generateSaveId(): string {
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase();
  return `MV-SAVE-${stamp}-${rand}`;
}

export function createInitialSaveData(
  customParams?: Partial<PlanetGenerationParams>,
  graphicsPreset: GraphicsPresetId = 'medium',
  startingCoords?: import('../types/game').GeoCoordinates,
  playerConfig?: PlayerCharacterCreationConfig,
): SaveData {
  const now = new Date().toISOString();
  const genesisParams: PlanetGenerationParams = {
    ...DEFAULT_GENESIS_PARAMS,
    ...customParams,
    colorIdentity: {
      ...DEFAULT_GENESIS_PARAMS.colorIdentity,
      ...(customParams?.colorIdentity ?? {}),
    },
  };
  const generator = new ProceduralPlanetGenerator(genesisParams);
  const livingUniverse = createInitialLivingUniverse(generator, startingCoords, playerConfig);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    saveId: generateSaveId(),
    createdAtIso: now,
    updatedAtIso: now,
    activePlanetId: 'genesis-01',
    genesisParams,
    discoveries: [],
    graphicsPreset,
    audio: { ...DEFAULT_AUDIO_SETTINGS },
    touchControls: { ...DEFAULT_TOUCH_CONTROL_SETTINGS },
    progress: {
      totalScansCompleted: 0,
      totalRegionsInspected: 0,
      playtimeSeconds: 0,
      lastPlayedAtIso: now,
    },
    livingUniverse,
    futureSystems: {
      wildlingLineagesCount: livingUniverse.wildlings.length,
      homieSettlementsCount: livingUniverse.clans?.length ?? livingUniverse.regionalCommunities?.length ?? 6,
      familyLineagesReady: true,
      earthRealismEnabled: true,
      livingCivilizationOps8To10: true,
      livingCivilizationOps10To15: true,
      undergroundConstructionPrepared: true,
      sixFoundingClansEnabled: true,
      physicalStockpilesEnabled: true,
      threeLayerLearningEnabled: true,
    },
  };
}

export interface SaveValidationResult {
  valid: boolean;
  data?: SaveData;
  migratedFromVersion?: number;
  error?: string;
}

const VALID_PRESETS: ReadonlySet<string> = new Set(['low', 'medium', 'high', 'ultra']);

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function validateDiscoveryRecord(item: unknown): item is DiscoveryRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  const coords = r.coords as Record<string, unknown> | undefined;
  return (
    isNonEmptyString(r.id) &&
    isNonEmptyString(r.featureId) &&
    isNonEmptyString(r.name) &&
    isNonEmptyString(r.planetId) &&
    isNonEmptyString(r.category) &&
    Boolean(coords) &&
    isFiniteNumber(coords?.lat) &&
    isFiniteNumber(coords?.lon) &&
    isNonEmptyString(r.discoveredAtIso)
  );
}

function isValidLivingUniverseV3(raw: unknown): raw is LivingUniverseState {
  if (!raw || typeof raw !== 'object') return false;
  const lu = raw as Record<string, unknown>;
  return (
    lu.version === 3 &&
    isNonEmptyString(lu.seed) &&
    Boolean(lu.environment) &&
    typeof lu.environment === 'object' &&
    Boolean(lu.foodWeb) &&
    typeof lu.foodWeb === 'object' &&
    Array.isArray(lu.wildlings) &&
    Array.isArray(lu.homies) &&
    Array.isArray(lu.knowledge) &&
    Array.isArray(lu.materials) &&
    Array.isArray(lu.inventions) &&
    Array.isArray(lu.organizations) &&
    Boolean(lu.settlement) &&
    Boolean(lu.economy) &&
    Boolean(lu.spaceProgram) &&
    Array.isArray(lu.chronicle)
  );
}

function isValidLivingUniverseV2(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return false;
  const lu = raw as Record<string, unknown>;
  return (
    lu.version === 2 &&
    isNonEmptyString(lu.seed) &&
    Boolean(lu.environment) &&
    typeof lu.environment === 'object' &&
    Array.isArray(lu.wildlings) &&
    Array.isArray(lu.homies) &&
    Array.isArray(lu.knowledge) &&
    Array.isArray(lu.materials) &&
    Array.isArray(lu.inventions) &&
    Array.isArray(lu.organizations) &&
    Boolean(lu.settlement) &&
    Boolean(lu.economy) &&
    Boolean(lu.spaceProgram) &&
    Array.isArray(lu.chronicle)
  );
}

function sanitizeSculptEdits(raw: unknown): HabitatSculptEdit[] {
  if (!Array.isArray(raw)) return [];
  const valid: HabitatSculptEdit[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const c = e.coords as Record<string, unknown> | undefined;
    if (
      isNonEmptyString(e.id) &&
      isNonEmptyString(e.tool) &&
      c &&
      isFiniteNumber(c.lat) &&
      isFiniteNumber(c.lon) &&
      isFiniteNumber(e.radiusDeg)
    ) {
      valid.push({
        id: String(e.id),
        tool: e.tool as HabitatSculptEdit['tool'],
        label: isNonEmptyString(e.label) ? String(e.label) : 'Sculpted Micro-Habitat',
        coords: { lat: Number(c.lat), lon: Number(c.lon) },
        radiusDeg: Math.min(8, Math.max(1.5, Number(e.radiusDeg))),
        elevationDelta: isFiniteNumber(e.elevationDelta) ? Number(e.elevationDelta) : 0,
        moistureDelta: isFiniteNumber(e.moistureDelta) ? Number(e.moistureDelta) : 0,
        floraDelta: isFiniteNumber(e.floraDelta) ? Number(e.floraDelta) : 0,
        shelterBonus: isFiniteNumber(e.shelterBonus) ? Number(e.shelterBonus) : 0,
        baskingBonus: isFiniteNumber(e.baskingBonus) ? Number(e.baskingBonus) : 0,
        pollinatorBonus: isFiniteNumber(e.pollinatorBonus) ? Number(e.pollinatorBonus) : 0,
        createdDay: isFiniteNumber(e.createdDay) ? Number(e.createdDay) : 1,
        ecologicalSummary: isNonEmptyString(e.ecologicalSummary)
          ? String(e.ecologicalSummary)
          : 'Localized habitat edit preserved.',
      });
    }
  }
  return valid.slice(0, 36);
}

function hydrateLivingUniverseForOp4(
  rawLu: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  updatedAtIso?: string,
): LivingUniverseState {
  const seed = rawLu.seed;
  const sculptEdits = sanitizeSculptEdits(rawLu.foodWeb?.habitatSculptEdits);
  generator.setHabitatSculptEdits(sculptEdits);

  // Preserve every existing individual while hydrating Op3.5 nav & Op4 genetics fields
  const hydratedExisting: WildlingIndividual[] = rawLu.wildlings.map((w, idx) => {
    const base = hydrateLegacyWildling(w as unknown as Record<string, unknown>, seed, idx, [
      'lush_forest',
      'temperate_plains',
      'highland_steppe',
    ]);
    return {
      ...base,
      navigation: hydrateWildlingNavigation(base.navigation, `${seed}-${base.id}`, base.currentGoal),
    };
  });

  // Spawn any missing Operation 4 species cohorts (e.g., reptilian & insectoid families from v2/v3 saves)
  const anchor = rawLu.settlement?.coords ?? resolveHabitableAnchor(generator);
  const missingCohorts = spawnMissingSpeciesCohorts(generator, anchor, hydratedExisting);
  const mergedWildlings = [...hydratedExisting, ...missingCohorts];

  // Ensure remote populations include all 8 live species
  const existingRemote = Array.isArray(rawLu.foodWeb?.remotePopulations)
    ? rawLu.foodWeb.remotePopulations
    : [];
  const existingRemoteSpecies = new Set(existingRemote.map((r) => r.speciesId));
  const missingRemote = createRemotePopulations(generator).filter(
    (r) => !existingRemoteSpecies.has(r.speciesId),
  );
  const mergedRemote = [...existingRemote, ...missingRemote];

  // Merge any newly introduced biological materials without losing existing stockpiles
  const existingMaterials = Array.isArray(rawLu.materials) ? rawLu.materials : [];
  const existingMatIds = new Set(existingMaterials.map((m) => m.id));
  const newMaterials = createInitialMaterials().filter((m) => !existingMatIds.has(m.id));

  // Deduplicate & hydrate Settlement and Homies for Operation 5 without duplicating any individual or structure
  const hydratedSettlement = hydrateSettlementForOp5(rawLu.settlement);
  const seenHomieIds = new Set<string>();
  const uniqueRawHomies = rawLu.homies.filter((h) => {
    if (seenHomieIds.has(h.id)) return false;
    seenHomieIds.add(h.id);
    return true;
  });
  const hydratedHomies = uniqueRawHomies.map((h) =>
    hydrateHomieForOp5(
      {
        ...h,
        activeObservationTargetId: h.activeObservationTargetId ?? null,
        activeObservationCoords: h.activeObservationCoords ?? null,
        fieldResearchProgress: isFiniteNumber(h.fieldResearchProgress) ? h.fieldResearchProgress : 12,
        observedSpeciesIds: Array.isArray(h.observedSpeciesIds) ? h.observedSpeciesIds : [],
        fieldNotes: Array.isArray(h.fieldNotes) ? h.fieldNotes : [],
      },
      hydratedSettlement,
      uniqueRawHomies,
    ),
  );

  // Deduplicate & hydrate organizations, knowledge, and early-economy ledger
  const seenOrgIds = new Set<string>();
  const uniqueOrgs = (Array.isArray(rawLu.organizations) ? rawLu.organizations : []).filter((o) => {
    if (seenOrgIds.has(o.id)) return false;
    seenOrgIds.add(o.id);
    return true;
  });
  const hydratedOrgs = hydrateOrganizationsForOp5(
    uniqueOrgs,
    hydratedHomies,
    hydratedSettlement,
    rawLu.environment?.simDay ?? 1,
  );
  for (const h of hydratedHomies) {
    if (!h.organizationId) {
      const org = hydratedOrgs.find((o) => o.memberIds.includes(h.id));
      if (org) h.organizationId = org.id;
    }
  }

  const hydratedEconomy = {
    ...rawLu.economy,
    exchangeLedger: Array.isArray(rawLu.economy?.exchangeLedger)
      ? rawLu.economy.exchangeLedger
      : createInitialExchangeLedger(),
    contributionRecords:
      rawLu.economy?.contributionRecords && typeof rawLu.economy.contributionRecords === 'object'
        ? rawLu.economy.contributionRecords
        : createInitialContributionRecords(hydratedHomies),
    futureEconomicFoundations:
      rawLu.economy?.futureEconomicFoundations ?? createFutureEconomicFoundations(),
  };

  const hydratedCouncil =
    rawLu.council ??
    electCommunityCouncil(
      hydratedHomies,
      hydratedSettlement,
      hydratedEconomy,
      rawLu.environment?.simDay ?? 1,
    );

  const hydratedKnowledge = (Array.isArray(rawLu.knowledge) ? rawLu.knowledge : []).map((k) => ({
    ...k,
    confidence: isFiniteNumber(k.confidence) ? k.confidence : 70,
    evidenceCount: isFiniteNumber(k.evidenceCount) ? k.evidenceCount : Math.max(2, k.experimentAttempts),
    appliedByNames: Array.isArray(k.appliedByNames) ? k.appliedByNames : [],
    improvedByNames: Array.isArray(k.improvedByNames) ? k.improvedByNames : [],
    taughtCount: isFiniteNumber(k.taughtCount) ? k.taughtCount : Math.max(0, k.contributorIds.length - 1),
  }));

  const speciesPopulations = buildSpeciesPopulationSummaries(
    mergedWildlings,
    mergedRemote,
    rawLu.foodWeb?.speciesPopulations,
  );

  // Verify every species key exists cleanly
  for (const sp of ALL_FUNCTIONAL_SPECIES) {
    if (!speciesPopulations[sp]) {
      const fresh = createInitialFoodWeb(generator, mergedWildlings);
      speciesPopulations[sp] = fresh.speciesPopulations[sp];
    }
  }

  const mergedMaterials = [...existingMaterials, ...newMaterials].map((m) => ({
    ...m,
    physicsSpec: m.physicsSpec ?? MATERIAL_PHYSICS_LIBRARY[m.id],
  }));

  const hydratedEarthState = hydratePlanetaryEarthState(
    rawLu.earthState,
    generator,
    hydratedSettlement.coords,
    rawLu.environment?.simDay ?? 1,
  );

  // Operation 8-10 lossless hydration (preserves legacy 6-founder saves without replacing or duplicating Homies!)
  const op8Hydrated = hydrateOp8StateForLegacySave({
    homies: hydratedHomies,
    settlement: hydratedSettlement,
    generator,
    seed,
    simDay: rawLu.environment?.simDay ?? 1,
    existingArchive: rawLu.genealogyArchive,
    existingRegions: rawLu.regionalCommunities,
    existingMatrix: rawLu.hybridCompatibilityMatrix,
    foundingArrival: rawLu.foundingArrival,
  });

  const hydratedTraditions =
    Array.isArray(rawLu.culturalTraditions) && rawLu.culturalTraditions.length > 0
      ? rawLu.culturalTraditions
      : createInitialCulturalTraditions(op8Hydrated.regionalCommunities, op8Hydrated.homies);

  // Sync initial cultural tradition memberships onto hydrated Homies if empty
  const homiesWithCulture = op8Hydrated.homies.map((h) => {
    if (h.culturalTraditionIds && h.culturalTraditionIds.length > 0) return h;
    const regionTradIds = hydratedTraditions
      .filter((t) => t.adopterIds.includes(h.id))
      .map((t) => t.id);
    return { ...h, culturalTraditionIds: regionTradIds };
  });

  const hydratedProjects = Array.isArray(rawLu.constructionProjects)
    ? rawLu.constructionProjects
    : createInitialConstructionProjects(
        generator,
        op8Hydrated.regionalCommunities,
        homiesWithCulture,
        mergedMaterials,
      );

  const undergroundFoundation =
    rawLu.undergroundFoundation ?? createUndergroundConstructionFoundation();

  // Operations 10-15 idempotent hydration (preserves legacy 6-founder & 10-founder rosters untouched!)
  const simulationClock = hydrateSimulationClock(
    rawLu.simulationClock,
    rawLu.environment?.simDay ?? 1,
    rawLu.environment?.simHour ?? 10.5,
    Boolean(rawLu.paused),
    rawLu.timeScale ?? 1,
    updatedAtIso,
  );

  const homiesWithLifecycles = homiesWithCulture.map((h) => {
    const safeAge = Math.min(MAX_HOMIE_AGE_YEARS, Math.max(0, isFiniteNumber(h.ageYears) ? h.ageYears : 25));
    return {
      ...h,
      ageYears: safeAge,
      lifeStage: getHomieLifeStage(safeAge, true),
      birthDate: h.birthDate ?? createBirthDateFromAge(simulationClock.totalSimHours, safeAge),
    };
  });

  const econEntities = initializeEconomyEntities({
    homies: homiesWithLifecycles,
    regionalCommunities: op8Hydrated.regionalCommunities,
    constructionProjects: hydratedProjects,
    economy: hydratedEconomy,
    simDay: rawLu.environment?.simDay ?? 1,
    seed,
    existingHouseholds: rawLu.households,
    existingBusinesses: rawLu.businesses,
  });

  const hydratedTaxPolicy = rawLu.taxPolicy ?? createInitialTaxPolicy();
  const hydratedRoyalTreasury = rawLu.royalTreasury ?? createInitialRoyalTreasury();
  const hydratedKingdomSentiment =
    rawLu.kingdomSentiment ??
    evaluateKingdomSentiment(hydratedTaxPolicy, econEntities.homies, undefined, 1);

  // Master Evolution (v9) lossless hydration — preserves legacy 6-founder & 10-founder rosters untouched
  const hydratedClanPack = hydrateClansForSave({
    existingClans: rawLu.clans,
    generator,
    regionalCommunities: op8Hydrated.regionalCommunities,
    homies: econEntities.homies,
    archive: op8Hydrated.genealogyArchive,
    royalDynasty: rawLu.royalDynasty,
  });

  const hydratedStockpiles = hydratePhysicalStockpiles(
    rawLu.physicalStockpiles,
    hydratedClanPack.clans,
    rawLu.environment?.simDay ?? 1,
  );

  const hydratedPlayerControl =
    rawLu.playerControl && typeof rawLu.playerControl === 'object'
      ? {
          ...createInitialPlayerControl(hydratedClanPack.homies),
          ...rawLu.playerControl,
          orderHistory: Array.isArray(rawLu.playerControl.orderHistory)
            ? rawLu.playerControl.orderHistory.slice(0, 20)
            : [],
        }
      : createInitialPlayerControl(hydratedClanPack.homies);

  const hydratedResourceAudit =
    rawLu.resourceAudit && typeof rawLu.resourceAudit === 'object'
      ? { ...createInitialResourceAudit(), ...rawLu.resourceAudit }
      : createInitialResourceAudit();

  const hydratedLearningTelemetry =
    rawLu.learningTelemetry && typeof rawLu.learningTelemetry === 'object'
      ? { ...createInitialLearningTelemetry(), ...rawLu.learningTelemetry }
      : createInitialLearningTelemetry();

  return {
    ...rawLu,
    version: 3,
    paused: simulationClock.pausedByUser,
    timeScale: simulationClock.speed,
    simulationClock,
    ecosystem: {
      ...rawLu.ecosystem,
      wildlingCount: mergedWildlings.length,
      carryingCapacity: Math.max(40, rawLu.ecosystem?.carryingCapacity ?? 40),
    },
    foodWeb: {
      ...rawLu.foodWeb,
      insectPreyIndex: isFiniteNumber(rawLu.foodWeb?.insectPreyIndex)
        ? rawLu.foodWeb.insectPreyIndex
        : 68,
      totalScavengingEvents: isFiniteNumber(rawLu.foodWeb?.totalScavengingEvents)
        ? rawLu.foodWeb.totalScavengingEvents
        : 0,
      habitatSculptEdits: sculptEdits,
      evolutionHistory: Array.isArray(rawLu.foodWeb?.evolutionHistory)
        ? rawLu.foodWeb.evolutionHistory
        : [],
      remotePopulations: mergedRemote,
      speciesPopulations,
    },
    settlement: {
      ...hydratedSettlement,
      populationCount: hydratedClanPack.homies.length,
    },
    wildlings: mergedWildlings,
    homies: hydratedClanPack.homies,
    knowledge: hydratedKnowledge,
    organizations: hydratedOrgs,
    economy: hydratedEconomy,
    materials: mergedMaterials,
    council: hydratedCouncil,
    teachingSessions: Array.isArray(rawLu.teachingSessions) ? rawLu.teachingSessions : [],
    prototypeProjects: Array.isArray(rawLu.prototypeProjects) ? rawLu.prototypeProjects : [],
    directDirectives: Array.isArray(rawLu.directDirectives) ? rawLu.directDirectives : [],
    earthState: hydratedEarthState,
    genealogyArchive: hydratedClanPack.archive,
    regionalCommunities: op8Hydrated.regionalCommunities,
    hybridCompatibilityMatrix: op8Hydrated.hybridCompatibilityMatrix,
    culturalTraditions: hydratedTraditions,
    constructionProjects: econEntities.constructionProjects,
    undergroundFoundation,
    households: econEntities.households,
    businesses: econEntities.businesses,
    auditedLedger: Array.isArray(rawLu.auditedLedger) ? rawLu.auditedLedger : [],
    royalDynasty: rawLu.royalDynasty,
    royalTreasury: hydratedRoyalTreasury,
    taxPolicy: hydratedTaxPolicy,
    kingdomSentiment: hydratedKingdomSentiment,
    clans: hydratedClanPack.clans,
    physicalStockpiles: hydratedStockpiles,
    playerControl: hydratedPlayerControl,
    resourceAudit: hydratedResourceAudit,
    homieWildlingEncounters: Array.isArray(rawLu.homieWildlingEncounters)
      ? rawLu.homieWildlingEncounters.slice(0, 60)
      : [],
    learningTelemetry: hydratedLearningTelemetry,
    diagnosticLog: Array.isArray(rawLu.diagnosticLog) ? rawLu.diagnosticLog.slice(0, 80) : [],
  };
}

function upgradeLivingUniverseV2ToV4(
  rawV2: Record<string, unknown>,
  generator: ProceduralPlanetGenerator,
): LivingUniverseState {
  const seed = String(rawV2.seed);
  const rawWildlings = Array.isArray(rawV2.wildlings) ? rawV2.wildlings : [];
  const hydratedExisting: WildlingIndividual[] = rawWildlings.map((w, idx) =>
    hydrateLegacyWildling((w ?? {}) as Record<string, unknown>, seed, idx, [
      'lush_forest',
      'temperate_plains',
      'highland_steppe',
    ]),
  );

  const anchor = resolveHabitableAnchor(generator);
  const missingCohorts = spawnMissingSpeciesCohorts(generator, anchor, hydratedExisting);
  const mergedWildlings = [...hydratedExisting, ...missingCohorts];
  const foodWeb = createInitialFoodWeb(generator, mergedWildlings);

  const existingMaterials = Array.isArray(rawV2.materials)
    ? (rawV2.materials as LivingUniverseState['materials'])
    : [];
  const existingMatIds = new Set(existingMaterials.map((m) => m.id));
  const newMaterials = createInitialMaterials().filter((m) => !existingMatIds.has(m.id));

  const prevEco = (rawV2.ecosystem ?? {}) as Record<string, number>;
  const baseV3: LivingUniverseState = {
    ...(rawV2 as unknown as LivingUniverseState),
    version: 3,
    ecosystem: {
      regionalFloraBiomass: prevEco.regionalFloraBiomass ?? Math.round(foodWeb.floraBiomass),
      preyPopulationIndex: prevEco.preyPopulationIndex ?? 74,
      wildlingCount: mergedWildlings.length,
      biodiversityIndex: foodWeb.ecosystemHealthScore,
      carryingCapacity: 40,
    },
    foodWeb,
    wildlings: mergedWildlings,
    materials: [...existingMaterials, ...newMaterials],
  };

  return hydrateLivingUniverseForOp4(baseV3, generator);
}

/**
 * Validates and migrates raw parsed save payloads (supporting automatic v1/v2/v3 -> v4 migration).
 * Never silently wipes invalid user input.
 */
export function validateAndMigrateSave(raw: unknown): SaveValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Save payload is not a valid JSON object.' };
  }

  const obj = raw as Record<string, unknown>;
  const rawVersion = obj.schemaVersion;

  if (
    rawVersion !== 1 &&
    rawVersion !== 2 &&
    rawVersion !== 3 &&
    rawVersion !== 4 &&
    rawVersion !== 5 &&
    rawVersion !== 6 &&
    rawVersion !== 7 &&
    rawVersion !== 8 &&
    rawVersion !== SAVE_SCHEMA_VERSION
  ) {
    return {
      valid: false,
      error: `Unsupported save schema version: ${String(rawVersion)}.`,
    };
  }

  if (!isNonEmptyString(obj.saveId)) {
    return { valid: false, error: 'Save file is missing a valid saveId.' };
  }

  const gp = obj.genesisParams as Record<string, unknown> | undefined;
  if (!gp || typeof gp !== 'object' || !isNonEmptyString(gp.seed) || !isNonEmptyString(gp.planetId)) {
    return { valid: false, error: 'Save file is missing required Genesis planet parameters.' };
  }

  if (!Array.isArray(obj.discoveries)) {
    return { valid: false, error: 'Save file discoveries field is malformed.' };
  }

  const validDiscoveries: DiscoveryRecord[] = [];
  const seenIds = new Set<string>();
  for (const item of obj.discoveries) {
    if (!validateDiscoveryRecord(item)) {
      return { valid: false, error: 'Save file contains a corrupted discovery record.' };
    }
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id);
      validDiscoveries.push(item);
    }
  }

  const presetRaw = typeof obj.graphicsPreset === 'string' ? obj.graphicsPreset : 'medium';
  const graphicsPreset: GraphicsPresetId = VALID_PRESETS.has(presetRaw)
    ? (presetRaw as GraphicsPresetId)
    : 'medium';

  const audioRaw = (obj.audio ?? {}) as Record<string, unknown>;
  const audio: AudioSettings = {
    muted: Boolean(audioRaw.muted),
    masterVolume: isFiniteNumber(audioRaw.masterVolume)
      ? Math.min(1, Math.max(0, audioRaw.masterVolume))
      : DEFAULT_AUDIO_SETTINGS.masterVolume,
    ambienceVolume: isFiniteNumber(audioRaw.ambienceVolume)
      ? Math.min(1, Math.max(0, audioRaw.ambienceVolume))
      : DEFAULT_AUDIO_SETTINGS.ambienceVolume,
    sfxVolume: isFiniteNumber(audioRaw.sfxVolume)
      ? Math.min(1, Math.max(0, audioRaw.sfxVolume))
      : DEFAULT_AUDIO_SETTINGS.sfxVolume,
  };

  const mergedParams: PlanetGenerationParams = {
    ...DEFAULT_GENESIS_PARAMS,
    ...(gp as Partial<PlanetGenerationParams>),
    seed: String(gp.seed).trim(),
    oceanCoverage: isFiniteNumber(gp.oceanCoverage)
      ? Math.min(0.28, Math.max(-0.22, gp.oceanCoverage))
      : DEFAULT_GENESIS_PARAMS.oceanCoverage,
    landmassFrequency: isFiniteNumber(gp.landmassFrequency)
      ? Math.min(2.2, Math.max(0.7, gp.landmassFrequency))
      : DEFAULT_GENESIS_PARAMS.landmassFrequency,
    mountainFrequency: isFiniteNumber(gp.mountainFrequency)
      ? Math.min(1.8, Math.max(0.4, gp.mountainFrequency))
      : DEFAULT_GENESIS_PARAMS.mountainFrequency,
    elevationAmplitude: isFiniteNumber(gp.elevationAmplitude)
      ? Math.min(0.16, Math.max(0.05, gp.elevationAmplitude))
      : DEFAULT_GENESIS_PARAMS.elevationAmplitude,
    colorIdentity: {
      ...DEFAULT_GENESIS_PARAMS.colorIdentity,
      ...((gp.colorIdentity as Partial<PlanetGenerationParams['colorIdentity']>) ?? {}),
    },
  };

  const touchRaw = (obj.touchControls ?? {}) as Record<string, unknown>;
  const touchControls: TouchControlSettings = {
    rotateSensitivity: isFiniteNumber(touchRaw.rotateSensitivity)
      ? Math.min(2.0, Math.max(0.4, touchRaw.rotateSensitivity))
      : DEFAULT_TOUCH_CONTROL_SETTINGS.rotateSensitivity,
    zoomSensitivity: isFiniteNumber(touchRaw.zoomSensitivity)
      ? Math.min(2.0, Math.max(0.4, touchRaw.zoomSensitivity))
      : DEFAULT_TOUCH_CONTROL_SETTINGS.zoomSensitivity,
    panSensitivity: isFiniteNumber(touchRaw.panSensitivity)
      ? Math.min(2.0, Math.max(0.4, touchRaw.panSensitivity))
      : DEFAULT_TOUCH_CONTROL_SETTINGS.panSensitivity,
    inertiaEnabled:
      typeof touchRaw.inertiaEnabled === 'boolean'
        ? touchRaw.inertiaEnabled
        : DEFAULT_TOUCH_CONTROL_SETTINGS.inertiaEnabled,
  };

  const progressRaw = (obj.progress ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  const gen = new ProceduralPlanetGenerator(mergedParams);
  const updatedAtIsoStr = isNonEmptyString(obj.updatedAtIso) ? String(obj.updatedAtIso) : now;
  let livingUniverse: LivingUniverseState;
  if (
    (rawVersion === 3 ||
      rawVersion === 4 ||
      rawVersion === 5 ||
      rawVersion === 6 ||
      rawVersion === 7 ||
      rawVersion === 8 ||
      rawVersion === SAVE_SCHEMA_VERSION) &&
    isValidLivingUniverseV3(obj.livingUniverse)
  ) {
    livingUniverse = hydrateLivingUniverseForOp4(obj.livingUniverse, gen, updatedAtIsoStr);
  } else if (rawVersion === 2 && isValidLivingUniverseV2(obj.livingUniverse)) {
    livingUniverse = upgradeLivingUniverseV2ToV4(obj.livingUniverse, gen);
  } else {
    livingUniverse = createInitialLivingUniverse(gen);
  }

  const migrated: SaveData = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    saveId: String(obj.saveId),
    createdAtIso: isNonEmptyString(obj.createdAtIso) ? String(obj.createdAtIso) : now,
    updatedAtIso: updatedAtIsoStr,
    activePlanetId: isNonEmptyString(obj.activePlanetId) ? String(obj.activePlanetId) : 'genesis-01',
    genesisParams: mergedParams,
    discoveries: validDiscoveries,
    graphicsPreset,
    audio,
    touchControls,
    progress: {
      totalScansCompleted: isFiniteNumber(progressRaw.totalScansCompleted)
        ? Math.max(0, Math.floor(progressRaw.totalScansCompleted))
        : validDiscoveries.length,
      totalRegionsInspected: isFiniteNumber(progressRaw.totalRegionsInspected)
        ? Math.max(0, Math.floor(progressRaw.totalRegionsInspected))
        : 0,
      playtimeSeconds: isFiniteNumber(progressRaw.playtimeSeconds)
        ? Math.max(0, Math.floor(progressRaw.playtimeSeconds))
        : 0,
      lastPlayedAtIso: isNonEmptyString(progressRaw.lastPlayedAtIso)
        ? String(progressRaw.lastPlayedAtIso)
        : now,
    },
    livingUniverse,
    futureSystems: {
      wildlingLineagesCount: livingUniverse.wildlings.length,
      homieSettlementsCount: livingUniverse.clans?.length ?? livingUniverse.regionalCommunities?.length ?? 1,
      familyLineagesReady: true,
      earthRealismEnabled: true,
      livingCivilizationOps8To10: true,
      livingCivilizationOps10To15: true,
      undergroundConstructionPrepared: true,
      sixFoundingClansEnabled: true,
      physicalStockpilesEnabled: true,
      threeLayerLearningEnabled: true,
    },
  };

  return {
    valid: true,
    data: migrated,
    migratedFromVersion:
      rawVersion === 1 ||
      rawVersion === 2 ||
      rawVersion === 3 ||
      rawVersion === 4 ||
      rawVersion === 5 ||
      rawVersion === 6 ||
      rawVersion === 7 ||
      rawVersion === 8
        ? rawVersion
        : undefined,
  };
}

export interface SaveLoadOutcome {
  status: 'loaded' | 'recovered_backup' | 'empty' | 'corrupted';
  data?: SaveData;
  migratedFromVersion?: number;
  error?: string;
}

export class SaveManager {
  private readonly storage: StorageAdapter;

  constructor(storage: StorageAdapter = new LocalStorageAdapter()) {
    this.storage = storage;
  }

  public hasExistingSave(): boolean {
    return (
      this.storage.getItem(PRIMARY_SAVE_KEY) !== null ||
      this.storage.getItem(BACKUP_SAVE_KEY) !== null
    );
  }

  public load(): SaveLoadOutcome {
    const rawPrimary = this.storage.getItem(PRIMARY_SAVE_KEY);
    if (rawPrimary !== null) {
      try {
        const parsed: unknown = JSON.parse(rawPrimary);
        const result = validateAndMigrateSave(parsed);
        if (result.valid && result.data) {
          return {
            status: 'loaded',
            data: result.data,
            migratedFromVersion: result.migratedFromVersion,
          };
        }
      } catch {
        // Fall through to backup recovery
      }
    }

    const rawBackup = this.storage.getItem(BACKUP_SAVE_KEY);
    if (rawBackup !== null) {
      try {
        const parsedBackup: unknown = JSON.parse(rawBackup);
        const resultBackup = validateAndMigrateSave(parsedBackup);
        if (resultBackup.valid && resultBackup.data) {
          return {
            status: 'recovered_backup',
            data: resultBackup.data,
            migratedFromVersion: resultBackup.migratedFromVersion,
          };
        }
      } catch {
        return {
          status: 'corrupted',
          error: 'Both primary and backup save records are unreadable.',
        };
      }
    }

    if (rawPrimary !== null) {
      return {
        status: 'corrupted',
        error: 'Stored save data failed integrity validation.',
      };
    }

    return { status: 'empty' };
  }

  /**
   * Lightweight structural check for already-hydrated live v6 saves so frequent autosaves
   * never reconstruct ProceduralPlanetGenerator or spike mobile RAM/CPU every 15 seconds.
   */
  private isHydratedCurrentSave(data: SaveData): boolean {
    if (!data || typeof data !== 'object') return false;
    if (data.schemaVersion !== SAVE_SCHEMA_VERSION) return false;
    if (!isNonEmptyString(data.saveId)) return false;
    if (!data.genesisParams || !isNonEmptyString(data.genesisParams.seed) || !isNonEmptyString(data.genesisParams.planetId)) {
      return false;
    }
    if (!Array.isArray(data.discoveries)) return false;
    const lu = data.livingUniverse;
    if (
      !lu ||
      lu.version !== 3 ||
      !isNonEmptyString(lu.seed) ||
      !lu.simulationClock ||
      !lu.earthState ||
      lu.earthState.version !== 6 ||
      !lu.genealogyArchive ||
      !Array.isArray(lu.constructionProjects) ||
      !Array.isArray(lu.households) ||
      !Array.isArray(lu.businesses) ||
      !lu.taxPolicy ||
      !lu.royalTreasury ||
      !Array.isArray(lu.wildlings) ||
      !Array.isArray(lu.homies) ||
      !Array.isArray(lu.clans) ||
      !Array.isArray(lu.physicalStockpiles) ||
      !lu.playerControl ||
      !lu.resourceAudit ||
      !lu.settlement
    ) {
      return false;
    }
    return true;
  }

  /**
   * Atomically backs up the previous known-good save before writing the new snapshot.
   * Stamps exact UTC timestamp onto simulationClock so offline progression resumes accurately.
   */
  public save(data: SaveData): { ok: boolean; savedAtIso?: string; error?: string } {
    let validatedData: SaveData;
    if (this.isHydratedCurrentSave(data)) {
      validatedData = data;
    } else {
      const validation = validateAndMigrateSave(data);
      if (!validation.valid || !validation.data) {
        return { ok: false, error: validation.error ?? 'Save validation failed.' };
      }
      validatedData = validation.data;
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const clock = hydrateSimulationClock(
      validatedData.livingUniverse.simulationClock,
      validatedData.livingUniverse.environment.simDay,
      validatedData.livingUniverse.environment.simHour,
      validatedData.livingUniverse.paused,
      validatedData.livingUniverse.timeScale,
      now,
    );
    const stampedClock = {
      ...clock,
      lastSavedUtcMs: nowMs,
      lastProcessedCheckpointHours: Math.max(clock.lastProcessedCheckpointHours, clock.totalSimHours),
    };

    const toPersist: SaveData = {
      ...validatedData,
      updatedAtIso: now,
      progress: {
        ...validatedData.progress,
        lastPlayedAtIso: now,
      },
      livingUniverse: {
        ...validatedData.livingUniverse,
        simulationClock: stampedClock,
      },
    };

    const compactForTightQuota = (source: SaveData): SaveData => {
      const lu = source.livingUniverse;
      return {
        ...source,
        livingUniverse: {
          ...lu,
          chronicle: lu.chronicle.slice(0, 24),
          auditedLedger: (lu.auditedLedger ?? []).slice(0, 24),
          teachingSessions: (lu.teachingSessions ?? []).slice(0, 10),
          homieWildlingEncounters: (lu.homieWildlingEncounters ?? []).slice(0, 16),
          diagnosticLog: (lu.diagnosticLog ?? []).slice(0, 20),
          royalTreasury: lu.royalTreasury
            ? { ...lu.royalTreasury, taxLedger: lu.royalTreasury.taxLedger.slice(0, 24) }
            : lu.royalTreasury,
          economy: {
            ...lu.economy,
            exchangeLedger: (lu.economy.exchangeLedger ?? []).slice(0, 20),
          },
          foodWeb: {
            ...lu.foodWeb,
            recentEcologicalEvents: lu.foodWeb.recentEcologicalEvents.slice(0, 12),
            evolutionHistory: (lu.foodWeb.evolutionHistory ?? []).slice(-16),
          },
          homies: lu.homies.map((h) => ({
            ...h,
            memories: h.memories.slice(0, 5),
            shortTermMemories: h.shortTermMemories?.slice(-4),
            longTermMemories: h.longTermMemories?.slice(-8),
            fieldNotes: h.fieldNotes?.slice(0, 4),
            economicProfile: h.economicProfile
              ? {
                  ...h.economicProfile,
                  recentTransactions: h.economicProfile.recentTransactions.slice(0, 6),
                }
              : h.economicProfile,
          })),
          wildlings: lu.wildlings.map((w) => ({
            ...w,
            recentMemories: w.recentMemories.slice(0, 4),
          })),
        },
      };
    };

    try {
      const serialized = JSON.stringify(toPersist);
      try {
        const existing = this.storage.getItem(PRIMARY_SAVE_KEY);
        if (existing) {
          this.storage.setItem(BACKUP_SAVE_KEY, existing);
        }
      } catch {
        // On tight mobile storage quotas, do not block saving the primary snapshot if backup copy fails.
      }

      try {
        this.storage.setItem(PRIMARY_SAVE_KEY, serialized);
        return { ok: true, savedAtIso: now };
      } catch {
        // Free backup slot first and retry full snapshot before compacting historical logs.
        try {
          this.storage.removeItem(BACKUP_SAVE_KEY);
          this.storage.setItem(PRIMARY_SAVE_KEY, serialized);
          return { ok: true, savedAtIso: now };
        } catch {
          const compacted = compactForTightQuota(toPersist);
          this.storage.setItem(PRIMARY_SAVE_KEY, JSON.stringify(compacted));
          return { ok: true, savedAtIso: now };
        }
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to write save data.',
      };
    }
  }

  public exportJson(data: SaveData): string {
    return JSON.stringify(data, null, 2);
  }

  public importJson(rawJson: string): SaveValidationResult {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      return validateAndMigrateSave(parsed);
    } catch {
      return { valid: false, error: 'Invalid JSON syntax in imported save data.' };
    }
  }

  public clearSave(): void {
    this.storage.removeItem(PRIMARY_SAVE_KEY);
    this.storage.removeItem(BACKUP_SAVE_KEY);
  }
}

