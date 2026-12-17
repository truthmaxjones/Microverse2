import type { GeoCoordinates } from '../types/game';
import type {
  ChronicleEvent,
  ConstructionBuildingKind,
  ConstructionMaterialLine,
  ConstructionProjectRecord,
  ConstructionRole,
  ConstructionSiteEvaluation,
  ConstructionStage,
  HomieIndividual,
  HomieSkillDomain,
  MaterialRecord,
  RegionalCommunityRecord,
  UndergroundConstructionFoundation,
  WeatherCondition,
} from '../types/livingUniverse';
import { ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import {
  getSkillEfficiencyMultiplier,
  grantSkillXp,
  syncLegacySkillsFromDomains,
} from './homieCivilization';
import { recordHomieMemory } from './homieIntelligence';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function wrapLon(lon: number): number {
  let x = lon;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

// ============================================================================
// MODULAR BUILDING BLUEPRINTS (10 REAL CONSTRUCTION TYPES)
// ============================================================================

export interface ConstructionBlueprint {
  kind: ConstructionBuildingKind;
  defaultName: string;
  purpose: string;
  requiredSkillDomain: HomieSkillDomain;
  minSkillLevel: number;
  baseWorkHours: number;
  deteriorationRatePerDay: number;
  materials: Array<{ materialId: string; amount: number }>;
  functionalEffects: ConstructionProjectRecord['functionalEffects'];
}

export const CONSTRUCTION_BLUEPRINTS: Record<ConstructionBuildingKind, ConstructionBlueprint> = {
  shelter: {
    kind: 'shelter',
    defaultName: 'Insulated Timber-Stone Hearth House',
    purpose: 'Provides warm family housing and storm protection for growing bloodlines.',
    requiredSkillDomain: 'construction',
    minSkillLevel: 1,
    baseWorkHours: 9,
    deteriorationRatePerDay: 0.35,
    materials: [
      { materialId: 'mat-timber', amount: 6 },
      { materialId: 'mat-basalt-ceramic', amount: 3 },
      { materialId: 'mat-stalker-fiber', amount: 2 },
    ],
    functionalEffects: { housingCapacityBonus: 4, shelterSafetyBonus: 10 },
  },
  storage: {
    kind: 'storage',
    defaultName: 'Stone-Lined Granary & Material Vault',
    purpose: 'Dry, pest-resistant communal storage for food, timber, stone, and crafted goods.',
    requiredSkillDomain: 'construction',
    minSkillLevel: 1,
    baseWorkHours: 10,
    deteriorationRatePerDay: 0.28,
    materials: [
      { materialId: 'mat-timber', amount: 5 },
      { materialId: 'mat-basalt-ceramic', amount: 5 },
    ],
    functionalEffects: { storageCapacityBonus: 32 },
  },
  workshop: {
    kind: 'workshop',
    defaultName: 'Regional Timber & Stone Workshop',
    purpose: 'Dedicated craft benches, kiln hearth, and toolmaking stations.',
    requiredSkillDomain: 'crafting',
    minSkillLevel: 2,
    baseWorkHours: 12,
    deteriorationRatePerDay: 0.4,
    materials: [
      { materialId: 'mat-timber', amount: 6 },
      { materialId: 'mat-silicate-ore', amount: 4 },
      { materialId: 'mat-basalt-ceramic', amount: 4 },
    ],
    functionalEffects: { craftSpeedBonus: 16 },
  },
  farm: {
    kind: 'farm',
    defaultName: 'Retained-Soil Contour Farm Terrace',
    purpose: 'Stone-edged crop beds designed for drainage and reliable seasonal harvests.',
    requiredSkillDomain: 'agriculture',
    minSkillLevel: 1,
    baseWorkHours: 8,
    deteriorationRatePerDay: 0.45,
    materials: [
      { materialId: 'mat-timber', amount: 4 },
      { materialId: 'mat-basalt-ceramic', amount: 3 },
    ],
    functionalEffects: { foodOutputBonus: 18 },
  },
  water_works: {
    kind: 'water_works',
    defaultName: 'Gravity-Fed Cistern & Aqueduct Channel',
    purpose: 'Collects, filters, and stores clean freshwater for drinking and irrigation.',
    requiredSkillDomain: 'construction',
    minSkillLevel: 2,
    baseWorkHours: 11,
    deteriorationRatePerDay: 0.3,
    materials: [
      { materialId: 'mat-basalt-ceramic', amount: 6 },
      { materialId: 'mat-silicate-ore', amount: 3 },
    ],
    functionalEffects: { waterOutputBonus: 22 },
  },
  road: {
    kind: 'road',
    defaultName: 'Graded Stone-Gravel Connector Road',
    purpose: 'Stabilized overland pathway speeding hauling and regional movement.',
    requiredSkillDomain: 'construction',
    minSkillLevel: 1,
    baseWorkHours: 8,
    deteriorationRatePerDay: 0.5,
    materials: [
      { materialId: 'mat-silicate-ore', amount: 5 },
      { materialId: 'mat-timber', amount: 3 },
    ],
    functionalEffects: { travelSpeedBonus: 18 },
  },
  bridge: {
    kind: 'bridge',
    defaultName: 'Timber-Arch Stream Crossing Bridge',
    purpose: 'Safe all-weather stream and gully crossing for carriers and scouts.',
    requiredSkillDomain: 'mechanics',
    minSkillLevel: 2,
    baseWorkHours: 13,
    deteriorationRatePerDay: 0.42,
    materials: [
      { materialId: 'mat-timber', amount: 8 },
      { materialId: 'mat-silicate-ore', amount: 4 },
      { materialId: 'mat-stalker-fiber', amount: 3 },
    ],
    functionalEffects: { travelSpeedBonus: 14, shelterSafetyBonus: 6 },
  },
  gathering_hall: {
    kind: 'gathering_hall',
    defaultName: 'Community Council & Teaching Hall',
    purpose: 'Shared civic hall for councils, mentoring sessions, and cultural gatherings.',
    requiredSkillDomain: 'construction',
    minSkillLevel: 2,
    baseWorkHours: 14,
    deteriorationRatePerDay: 0.32,
    materials: [
      { materialId: 'mat-timber', amount: 8 },
      { materialId: 'mat-basalt-ceramic', amount: 5 },
      { materialId: 'mat-stalker-fiber', amount: 3 },
    ],
    functionalEffects: { socialMoraleBonus: 16, housingCapacityBonus: 2 },
  },
  defense_wall: {
    kind: 'defense_wall',
    defaultName: 'Reinforced Windbreak & Perimeter Palisade',
    purpose: 'Shields camps from gale winds, drifting snow, and predator intrusions.',
    requiredSkillDomain: 'construction',
    minSkillLevel: 1,
    baseWorkHours: 10,
    deteriorationRatePerDay: 0.45,
    materials: [
      { materialId: 'mat-timber', amount: 7 },
      { materialId: 'mat-silicate-ore', amount: 4 },
    ],
    functionalEffects: { shelterSafetyBonus: 20 },
  },
  logistics_depot: {
    kind: 'logistics_depot',
    defaultName: 'Overland Supply & Cart Logistics Depot',
    purpose: 'Staging yard for hauling carts, regional trade bundles, and tool repair.',
    requiredSkillDomain: 'mechanics',
    minSkillLevel: 2,
    baseWorkHours: 12,
    deteriorationRatePerDay: 0.38,
    materials: [
      { materialId: 'mat-timber', amount: 6 },
      { materialId: 'mat-silicate-ore', amount: 4 },
      { materialId: 'mat-stalker-fiber', amount: 3 },
    ],
    functionalEffects: { storageCapacityBonus: 22, travelSpeedBonus: 12 },
  },
};

// ============================================================================
// SITE EVALUATION (SLOPE, SOIL STABILITY, DRAINAGE, CLIMATE EXPOSURE)
// ============================================================================

export function evaluateConstructionSite(
  generator: ProceduralPlanetGenerator,
  coords: GeoCoordinates,
): ConstructionSiteEvaluation {
  const center = generator.sampleAtLatLon(coords.lat, coords.lon);
  const north = generator.sampleAtLatLon(clamp(coords.lat + 0.35, -84, 84), coords.lon);
  const east = generator.sampleAtLatLon(coords.lat, wrapLon(coords.lon + 0.35));

  const dElevLat = Math.abs(north.elevation - center.elevation);
  const dElevLon = Math.abs(east.elevation - center.elevation);
  const slopeRaw = Math.hypot(dElevLat, dElevLon);
  const slopeDeg = round1(clamp(slopeRaw * 190, 1.0, 36.0));

  const soilStability = Math.round(
    clamp(
      82 -
        slopeDeg * 1.15 -
        (center.moisture > 0.78 ? 16 : 0) +
        (center.biome === 'temperate_plains' || center.biome === 'highland_steppe' ? 10 : 0),
      28,
      96,
    ),
  );

  const drainageScore = Math.round(
    clamp(
      76 +
        (slopeDeg >= 3 && slopeDeg <= 14 ? 12 : -8) -
        (center.moisture > 0.78 ? 18 : 0),
      26,
      96,
    ),
  );

  const climateExposure = Math.round(
    clamp(
      32 +
        Math.abs(center.temperatureC - 17) * 1.9 +
        center.elevation * 55 +
        (center.biome === 'alpine_mountain' ? 18 : 0),
      15,
      92,
    ),
  );

  const feasibilityScore = Math.round(
    clamp(
      soilStability * 0.42 +
        drainageScore * 0.28 +
        (100 - climateExposure) * 0.2 +
        (center.isLand ? 12 : -60),
      10,
      98,
    ),
  );

  // Engineering difficulty scales required work hours honestly with terrain & soil
  const engineeringMultiplier = round1(
    clamp(0.9 + slopeDeg * 0.015 + (100 - soilStability) * 0.004 + climateExposure * 0.002, 0.85, 1.48),
  );

  const notes: string[] = [];
  if (!center.isLand) {
    notes.push('Warning: submerged terrain requires relocation to dry land.');
  } else if (slopeDeg > 14) {
    notes.push(`Steep slope (${slopeDeg}°) requires terraced foundation shoring.`);
  } else {
    notes.push(`Favorable grade (${slopeDeg}°) suitable for solid stone-timber footings.`);
  }
  if (drainageScore < 55) {
    notes.push('Saturated ground requires gravel trench drainage.');
  }
  if (climateExposure >= 62) {
    notes.push('High wind/cold exposure requires reinforced thermal framing.');
  }

  return {
    slopeDeg,
    soilStability,
    drainageScore,
    climateExposure,
    feasibilityScore,
    engineeringMultiplier,
    notes,
  };
}

// ============================================================================
// UNDERGROUND CONSTRUCTION FOUNDATION (HONESTLY MARKED PREPARED ARCHITECTURE)
// ============================================================================

export function createUndergroundConstructionFoundation(): UndergroundConstructionFoundation {
  return {
    status: 'prepared_architecture',
    schemaVersion: 1,
    summary:
      'Modular subsurface excavation and chamber data contracts prepared for future underground construction and burrowing-species integration. Active gameplay currently simulates surface construction only.',
    excavationTaskContracts: [
      {
        taskType: 'shaft_excavation',
        requiredRockMechanicsFields: ['rockStrengthMPa', 'fractureDensity', 'waterTableDepthM'],
        collapseRiskModel: 'Overburden stress vs timber/stone shoring factor',
        status: 'prepared_architecture',
      },
      {
        taskType: 'tunnel_boring',
        requiredRockMechanicsFields: ['lithologyType', 'slopeVector', 'spoilHaulDistanceM'],
        collapseRiskModel: 'Arch-span shear stress with periodic bracing intervals',
        status: 'prepared_architecture',
      },
      {
        taskType: 'chamber_carving',
        requiredRockMechanicsFields: ['spanWidthM', 'pillarSpacingM', 'ceilingThicknessM'],
        collapseRiskModel: 'Load-bearing pillar ratio + seismic/moisture degradation',
        status: 'prepared_architecture',
      },
      {
        taskType: 'ventilation_duct',
        requiredRockMechanicsFields: ['depthM', 'airflowVolumeM3h', 'thermalChimneyDeltaC'],
        collapseRiskModel: 'Casing integrity & moisture condensation check',
        status: 'prepared_architecture',
      },
      {
        taskType: 'drainage_sump',
        requiredRockMechanicsFields: ['aquiferPermeability', 'inflowLitersPerHour'],
        collapseRiskModel: 'Hydrostatic wall saturation threshold',
        status: 'prepared_architecture',
      },
      {
        taskType: 'timber_stone_shoring',
        requiredRockMechanicsFields: ['materialStrength', 'beamSpacingM', 'humidityPct'],
        collapseRiskModel: 'Beam deflection & rot/wear inspection cadence',
        status: 'prepared_architecture',
      },
    ],
    subsurfaceGeometryHooks: {
      supportsMultiLevelChambers: true,
      supportsInsectoidBurrowIntegration: true,
      supportsVentilationAndDrainageGraphs: true,
      supportsLoadBearingSupportColumns: true,
    },
  };
}

// ============================================================================
// PROJECT PROPOSAL, ROLE ASSIGNMENT & STAGED RESOURCE-CONSUMING EXECUTION
// ============================================================================

export function proposeConstructionProject(params: {
  kind: ConstructionBuildingKind;
  region: RegionalCommunityRecord;
  proposer: HomieIndividual;
  generator: ProceduralPlanetGenerator;
  materials: MaterialRecord[];
  simDay: number;
  existingProjects: ConstructionProjectRecord[];
  customName?: string;
}): ConstructionProjectRecord {
  const { kind, region, proposer, generator, materials, simDay, existingProjects, customName } = params;
  const bp = CONSTRUCTION_BLUEPRINTS[kind];
  const idx = existingProjects.length + 1;

  // Place project slightly offset around the regional center on valid land
  const angle = (idx * 1.45) % (Math.PI * 2);
  const offsetDist = 0.65 + (idx % 3) * 0.25;
  let candidateCoords: GeoCoordinates = {
    lat: clamp(region.coords.lat + Math.sin(angle) * offsetDist, -78, 78),
    lon: wrapLon(region.coords.lon + Math.cos(angle) * offsetDist),
  };
  if (!generator.sampleAtLatLon(candidateCoords.lat, candidateCoords.lon).isLand) {
    candidateCoords = { ...region.coords };
  }

  const siteEvaluation = evaluateConstructionSite(generator, candidateCoords);
  const matLines: ConstructionMaterialLine[] = bp.materials.map((req) => {
    const found = materials.find((m) => m.id === req.materialId);
    return {
      materialId: req.materialId,
      materialName: found?.name ?? req.materialId,
      required: req.amount,
      delivered: 0,
      consumed: 0,
    };
  });

  const totalWorkHours = round1(bp.baseWorkHours * siteEvaluation.engineeringMultiplier);

  return {
    id: `const-${kind}-${String(idx).padStart(2, '0')}`,
    name: customName?.trim() || `${region.regionLabel.split(' ')[0]} ${bp.defaultName}`,
    kind,
    purpose: bp.purpose,
    regionId: region.id,
    regionName: region.regionLabel,
    coords: candidateCoords,
    stage: 'proposed',
    haltReason: null,
    proposedDay: simDay,
    startedDay: null,
    completedDay: null,
    proposedById: proposer.id,
    proposedByName: proposer.name,
    siteEvaluation,
    materials: matLines,
    requiredSkillDomain: bp.requiredSkillDomain,
    minSkillLevel: bp.minSkillLevel,
    totalWorkHours,
    completedWorkHours: 0,
    assignedWorkers: [],
    durability: 100,
    maxDurability: 100,
    deteriorationRatePerDay: bp.deteriorationRatePerDay,
    lastMaintainedDay: simDay,
    functionalEffects: { ...bp.functionalEffects },
    historyLog: [
      {
        day: simDay,
        actorName: proposer.name,
        event: `Proposed ${bp.defaultName} at ${region.regionLabel} (feasibility ${siteEvaluation.feasibilityScore}/100, slope ${siteEvaluation.slopeDeg}°).`,
      },
    ],
  };
}

export function createInitialConstructionProjects(
  generator: ProceduralPlanetGenerator,
  regionalCommunities: RegionalCommunityRecord[],
  homies: HomieIndividual[],
  materials: MaterialRecord[],
): ConstructionProjectRecord[] {
  const projects: ConstructionProjectRecord[] = [];
  const primary = regionalCommunities[0];
  const primaryProposer = homies.find((h) => h.regionId === primary?.id) ?? homies[0];
  if (primary && primaryProposer) {
    // Primary haven begins a real Insulated Hearth House in site_prep so the living build loop is active from Day 1
    const first = proposeConstructionProject({
      kind: 'shelter',
      region: primary,
      proposer: primaryProposer,
      generator,
      materials,
      simDay: 1,
      existingProjects: projects,
      customName: 'Verdant Haven Family Hearth',
    });
    first.stage = 'site_prep';
    first.startedDay = 1;
    projects.push(first);
  }

  // Cold-adapted expedition region proposes a windbreak / insulated shelter
  const coldRegion = regionalCommunities.find((r, i) => i > 0 && r.coldClimate);
  const coldProposer = coldRegion
    ? homies.find((h) => h.regionId === coldRegion.id) ?? primaryProposer
    : null;
  if (coldRegion && coldProposer) {
    const second = proposeConstructionProject({
      kind: 'storage',
      region: coldRegion,
      proposer: coldProposer,
      generator,
      materials,
      simDay: 1,
      existingProjects: projects,
      customName: `${coldRegion.regionLabel.split(' ')[0]} Cold-Larder Storehouse`,
    });
    projects.push(second);
  }

  return projects;
}

function chooseBestRoleForHomie(
  homie: HomieIndividual,
  stage: ConstructionStage,
  existingRoles: ConstructionRole[],
): ConstructionRole {
  if (stage === 'gathering_materials') {
    if (!existingRoles.includes('gatherer')) return 'gatherer';
    if (!existingRoles.includes('carrier')) return 'carrier';
    return homie.specialty === 'engineer' ? 'craftsperson' : 'gatherer';
  }
  if (homie.specialty === 'engineer') return 'craftsperson';
  if (homie.specialty === 'scientist' || homie.specialty === 'medic') return 'specialist';
  if ((homie.genetics?.traits.strength ?? 60) >= 68) return 'builder';
  return existingRoles.includes('builder') ? 'carrier' : 'builder';
}

function areAllMaterialsDelivered(project: ConstructionProjectRecord): boolean {
  return project.materials.every((m) => m.delivered >= m.required);
}

/**
 * Advances all construction projects with genuine resource consumption, labor,
 * role coordination, weather/shortage interruptions, and structural maintenance.
 */
export function stepLivingConstruction(params: {
  projects: ConstructionProjectRecord[];
  homies: HomieIndividual[];
  materials: MaterialRecord[];
  regionalCommunities: RegionalCommunityRecord[];
  generator: ProceduralPlanetGenerator;
  weather: WeatherCondition;
  simDay: number;
  simHour: number;
  stepHours: number;
  housingNeedHigh: boolean;
  storageNeedHigh: boolean;
  foodNeedHigh: boolean;
  waterNeedHigh: boolean;
}): {
  projects: ConstructionProjectRecord[];
  homies: HomieIndividual[];
  materials: MaterialRecord[];
  chronicleAdditions: ChronicleEvent[];
} {
  const {
    regionalCommunities,
    generator,
    weather,
    simDay,
    simHour,
    stepHours,
    housingNeedHigh,
    storageNeedHigh,
    foodNeedHigh,
    waterNeedHigh,
  } = params;

  const projects = params.projects.map((p) => ({
    ...p,
    materials: p.materials.map((m) => ({ ...m })),
    assignedWorkers: p.assignedWorkers.map((w) => ({ ...w })),
    historyLog: [...p.historyLog],
  }));
  const homies = params.homies.map((h) => ({ ...h }));
  const materials = params.materials.map((m) => ({ ...m }));
  const chronicleAdditions: ChronicleEvent[] = [];

  const materialMap = new Map(materials.map((m) => [m.id, m]));

  // Autonomous need-driven proposal when community has fewer than 3 active projects
  const activeCount = projects.filter((p) => p.stage !== 'completed').length;
  if (activeCount < 2 && simDay >= 3 && projects.length < 10) {
    const neededKind: ConstructionBuildingKind | null = housingNeedHigh
      ? 'shelter'
      : waterNeedHigh
        ? 'water_works'
        : foodNeedHigh
          ? 'farm'
          : storageNeedHigh
            ? 'storage'
            : null;
    if (neededKind) {
      const targetRegion =
        regionalCommunities.find((r) => !projects.some((p) => p.regionId === r.id && p.stage !== 'completed')) ??
        regionalCommunities[0];
      const proposer = homies.find((h) => {
        const st = h.lifeStage ?? 'adult';
        return (
          (h.regionId ?? 'reg-origin-01') === targetRegion?.id &&
          (st === 'young_adult' || st === 'adult' || st === 'mature_adult')
        );
      });
      if (targetRegion && proposer) {
        const created = proposeConstructionProject({
          kind: neededKind,
          region: targetRegion,
          proposer,
          generator,
          materials,
          simDay,
          existingProjects: projects,
        });
        projects.push(created);
      }
    }
  }

  // Assign available healthy adult/adolescent Homies in each region to active projects
  const busyHomieIds = new Set<string>();
  for (const project of projects) {
    if (project.stage === 'completed') {
      // Deterioration & maintenance for completed structures
      const stormWear = weather === 'storm' ? 1.8 : 1.0;
      const exposureMult = 0.85 + project.siteEvaluation.climateExposure * 0.004;
      project.durability = round1(
        clamp(
          project.durability - project.deteriorationRatePerDay * (stepHours / 24) * stormWear * exposureMult,
          18,
          project.maxDurability,
        ),
      );
      if (project.durability < 75 && weather !== 'storm') {
        const maintainer = homies.find((h) => {
          const st = h.lifeStage ?? 'adult';
          return (
            (h.regionId ?? 'reg-origin-01') === project.regionId &&
            (st === 'young_adult' || st === 'adult' || st === 'mature_adult') &&
            h.needs.energy > 45 &&
            h.healthStatus !== 'injured'
          );
        });
        if (maintainer) {
          project.durability = round1(clamp(project.durability + 4.5 * stepHours, 0, project.maxDurability));
          project.lastMaintainedDay = simDay;
        }
      }
      continue;
    }

    // Clear unavailable / injured / exhausted workers
    const healthyRegionalWorkers = homies.filter((h) => {
      const stage = h.lifeStage ?? 'adult';
      if (stage === 'newborn' || stage === 'infant' || stage === 'child' || stage === 'deceased') return false;
      if (h.healthStatus === 'injured' || h.healthStatus === 'ill') return false;
      if (h.needs.energy < 24 || h.needs.health < 45) return false;
      if (busyHomieIds.has(h.id)) return false;
      return (h.regionId ?? 'reg-origin-01') === project.regionId;
    });

    // Ensure up to 3 workers coordinate roles on active site
    const activeWorkerIds = new Set(project.assignedWorkers.map((w) => w.homieId));
    for (const candidate of healthyRegionalWorkers) {
      if (activeWorkerIds.size >= 3) break;
      if (activeWorkerIds.has(candidate.id)) continue;
      const role = chooseBestRoleForHomie(
        candidate,
        project.stage,
        project.assignedWorkers.map((w) => w.role),
      );
      project.assignedWorkers.push({
        homieId: candidate.id,
        homieName: candidate.name,
        role,
        laborContributedHours: 0,
      });
      activeWorkerIds.add(candidate.id);
    }

    const activeWorkersThisTick: Array<{ worker: HomieIndividual; assignmentIdx: number }> = [];
    for (let i = 0; i < project.assignedWorkers.length; i++) {
      const assignment = project.assignedWorkers[i];
      const homie = homies.find((h) => h.id === assignment.homieId);
      if (
        homie &&
        (homie.lifeStage ?? 'adult') !== 'newborn' &&
        (homie.lifeStage ?? 'adult') !== 'infant' &&
        (homie.lifeStage ?? 'adult') !== 'child' &&
        (homie.lifeStage ?? 'adult') !== 'deceased' &&
        homie.healthStatus !== 'injured' &&
        homie.healthStatus !== 'ill' &&
        homie.needs.energy >= 24 &&
        !busyHomieIds.has(homie.id)
      ) {
        busyHomieIds.add(homie.id);
        homie.activeConstructionProjectId = project.id;
        homie.activeConstructionRole = assignment.role;
        activeWorkersThisTick.push({ worker: homie, assignmentIdx: i });
      }
    }

    // Interruption check 1: severe storm halts outdoor structural work
    if (weather === 'storm' && project.stage !== 'proposed') {
      if (project.stage !== 'halted') {
        project.previousActiveStage = project.stage;
        project.stage = 'halted';
        project.haltReason = 'Severe storm forced crew into shelter; resuming once skies clear.';
        project.historyLog = [
          ...project.historyLog.slice(-14),
          { day: simDay, actorName: 'Weather', event: project.haltReason },
        ];
      }
      continue;
    }

    // Interruption check 2: zero available healthy workers
    if (activeWorkersThisTick.length === 0) {
      if (project.stage !== 'halted' && project.stage !== 'proposed') {
        project.previousActiveStage = project.stage;
        project.stage = 'halted';
        project.haltReason = 'Paused due to insufficient healthy/rested labor.';
        project.historyLog = [
          ...project.historyLog.slice(-14),
          { day: simDay, actorName: 'Site Steward', event: project.haltReason },
        ];
      }
      continue;
    }

    // Resume from halt if conditions recovered
    if (project.stage === 'halted') {
      project.stage = project.previousActiveStage ?? 'gathering_materials';
      project.haltReason = null;
      project.historyLog = [
        ...project.historyLog.slice(-14),
        { day: simDay, actorName: activeWorkersThisTick[0].worker.name, event: `Resumed ${project.stage.replace(/_/g, ' ')}.` },
      ];
    }

    // Stage 1: Proposed -> Site Prep
    if (project.stage === 'proposed') {
      project.stage = 'site_prep';
      project.startedDay = simDay;
      project.historyLog = [
        ...project.historyLog.slice(-14),
        {
          day: simDay,
          actorName: activeWorkersThisTick[0].worker.name,
          event: 'Cleared site stakes and began foundation layout.',
        },
      ];
    }

    // Compute real combined labor hours this tick (scaled by skill efficiency & physical strength/endurance)
    let tickLaborHours = 0;
    for (const { worker, assignmentIdx } of activeWorkersThisTick) {
      const skillMult = getSkillEfficiencyMultiplier(worker, project.requiredSkillDomain);
      const strengthFactor = 0.8 + ((worker.phenotype?.effectiveStrength ?? 60) / 100) * 0.4;
      const contrib = round1(stepHours * 0.65 * skillMult * strengthFactor);
      tickLaborHours += contrib;
      project.assignedWorkers[assignmentIdx].laborContributedHours = round1(
        project.assignedWorkers[assignmentIdx].laborContributedHours + contrib,
      );
      worker.needs.energy = clamp(worker.needs.energy - 1.1 * stepHours, 8, 100);
      if (worker.skillDomains) {
        grantSkillXp(worker.skillDomains, project.requiredSkillDomain, Math.max(1, Math.round(contrib * 4)));
        worker.skills = syncLegacySkillsFromDomains(worker.skillDomains, worker.skills);
      }
    }

    // Stage 2: Site Prep -> Gathering Materials (takes first 12% of labor)
    if (project.stage === 'site_prep') {
      project.completedWorkHours = round1(
        Math.min(project.totalWorkHours * 0.14, project.completedWorkHours + tickLaborHours),
      );
      if (project.completedWorkHours >= project.totalWorkHours * 0.12) {
        project.stage = 'gathering_materials';
        project.historyLog = [
          ...project.historyLog.slice(-14),
          {
            day: simDay,
            actorName: activeWorkersThisTick[0].worker.name,
            event: 'Site graded; crew hauling required materials from community stockpiles.',
          },
        ];
      }
      continue;
    }

    // Stage 3: Gathering & Hauling Real Materials from Stockpile (STRICT resource consumption — zero free materials!)
    if (project.stage === 'gathering_materials') {
      let deliveredAny = false;
      const missingMatNames: string[] = [];

      for (const line of project.materials) {
        if (line.delivered >= line.required) continue;
        const mat = materialMap.get(line.materialId);
        if (!mat) continue;

        const needed = line.required - line.delivered;
        const carryCap = Math.max(1, Math.ceil(activeWorkersThisTick.length * stepHours * 0.9));

        if (mat.stockpile > 0) {
          const transfer = Math.min(needed, carryCap, mat.stockpile);
          if (transfer > 0) {
            mat.stockpile = Math.max(0, round1(mat.stockpile - transfer));
            line.delivered = round1(line.delivered + transfer);
            deliveredAny = true;
          }
        } else {
          missingMatNames.push(line.materialName);
        }
      }

      if (areAllMaterialsDelivered(project)) {
        project.stage = 'foundation';
        project.haltReason = null;
        project.historyLog = [
          ...project.historyLog.slice(-14),
          {
            day: simDay,
            actorName: activeWorkersThisTick[0].worker.name,
            event: 'All required materials delivered on-site; laying structural foundation.',
          },
        ];
      } else if (!deliveredAny && missingMatNames.length > 0) {
        // Honest halt when required materials are genuinely depleted in community stockpiles
        project.previousActiveStage = 'gathering_materials';
        project.stage = 'halted';
        project.haltReason = `Material shortage: awaiting ${missingMatNames.join(', ')} in stockpile.`;
      }
      continue;
    }

    // Stages 4–6: Foundation -> Framing -> Finishing (consumes delivered materials proportionally as work advances!)
    if (
      project.stage === 'foundation' ||
      project.stage === 'framing' ||
      project.stage === 'finishing'
    ) {
      if (!areAllMaterialsDelivered(project)) {
        project.stage = 'gathering_materials';
        continue;
      }

      project.completedWorkHours = round1(
        Math.min(project.totalWorkHours, project.completedWorkHours + tickLaborHours),
      );
      const ratio = clamp(project.completedWorkHours / Math.max(1, project.totalWorkHours), 0, 1);

      // Consume delivered materials monotonically as structural work progresses
      for (const line of project.materials) {
        line.consumed = round1(Math.min(line.delivered, line.required * ratio));
      }

      if (project.stage === 'foundation' && ratio >= 0.42) {
        project.stage = 'framing';
        project.historyLog = [
          ...project.historyLog.slice(-14),
          {
            day: simDay,
            actorName: activeWorkersThisTick[0].worker.name,
            event: 'Foundation cured and anchored; raising structural framing.',
          },
        ];
      } else if (project.stage === 'framing' && ratio >= 0.78) {
        project.stage = 'finishing';
        project.historyLog = [
          ...project.historyLog.slice(-14),
          {
            day: simDay,
            actorName: activeWorkersThisTick[0].worker.name,
            event: 'Primary framing secured; fitting roof, insulation, and interior joinery.',
          },
        ];
      } else if (ratio >= 1) {
        // Finalize material consumption & unlock functional structure effects
        for (const line of project.materials) {
          line.consumed = line.required;
        }
        project.stage = 'completed';
        project.completedDay = simDay;
        project.haltReason = null;
        project.durability = 100;
        project.lastMaintainedDay = simDay;
        const contributors = project.assignedWorkers.map((w) => w.homieName);
        project.historyLog = [
          ...project.historyLog.slice(-14),
          {
            day: simDay,
            actorName: contributors.join(', ') || project.proposedByName,
            event: `Construction completed (${project.totalWorkHours}h total labor). Functional capabilities online.`,
          },
        ];

        for (const { worker } of activeWorkersThisTick) {
          worker.activeConstructionProjectId = null;
          worker.activeConstructionRole = null;
          recordHomieMemory(worker, {
            day: simDay,
            kind: 'long_term',
            category: 'construction',
            summary: `Helped complete "${project.name}" at ${project.regionName}.`,
            salience: 86,
            relatedIds: [project.id],
          });
        }

        chronicleAdditions.push({
          id: `chr-const-done-${project.id}-${simDay}`,
          day: simDay,
          hour: Math.floor(simHour),
          season: 'Spring',
          category: 'society',
          title: `Structure Completed: ${project.name}`,
          detail: `${contributors.join(' & ') || project.proposedByName} completed ${project.name} at ${project.regionName} after delivering all materials and ${project.totalWorkHours} hours of labor.`,
          actors: contributors.length > 0 ? contributors : [project.proposedByName],
        });
      }
    }
  }

  return {
    projects,
    homies,
    materials,
    chronicleAdditions,
  };
}

export function getCompletedConstructionBonuses(projects: ConstructionProjectRecord[]): {
  housingCapacityBonus: number;
  storageCapacityBonus: number;
  foodOutputBonus: number;
  waterOutputBonus: number;
  craftSpeedBonus: number;
  travelSpeedBonus: number;
  shelterSafetyBonus: number;
  socialMoraleBonus: number;
} {
  const totals = {
    housingCapacityBonus: 0,
    storageCapacityBonus: 0,
    foodOutputBonus: 0,
    waterOutputBonus: 0,
    craftSpeedBonus: 0,
    travelSpeedBonus: 0,
    shelterSafetyBonus: 0,
    socialMoraleBonus: 0,
  };

  for (const p of projects) {
    if (p.stage !== 'completed') continue;
    // Degraded structures deliver proportionally reduced effectiveness
    const conditionFactor = clamp(p.durability / 100, 0.4, 1);
    totals.housingCapacityBonus += Math.round((p.functionalEffects.housingCapacityBonus ?? 0) * conditionFactor);
    totals.storageCapacityBonus += Math.round((p.functionalEffects.storageCapacityBonus ?? 0) * conditionFactor);
    totals.foodOutputBonus += Math.round((p.functionalEffects.foodOutputBonus ?? 0) * conditionFactor);
    totals.waterOutputBonus += Math.round((p.functionalEffects.waterOutputBonus ?? 0) * conditionFactor);
    totals.craftSpeedBonus += Math.round((p.functionalEffects.craftSpeedBonus ?? 0) * conditionFactor);
    totals.travelSpeedBonus += Math.round((p.functionalEffects.travelSpeedBonus ?? 0) * conditionFactor);
    totals.shelterSafetyBonus += Math.round((p.functionalEffects.shelterSafetyBonus ?? 0) * conditionFactor);
    totals.socialMoraleBonus += Math.round((p.functionalEffects.socialMoraleBonus ?? 0) * conditionFactor);
  }

  return totals;
}
