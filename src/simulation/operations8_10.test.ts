import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
  latLonToDirection,
} from '../procedural/planetGenerator';
import {
  createInitialLivingUniverse,
  proposeRegionalConstructionAction,
  stepLivingUniverse,
  studyWildlingCompatibilityAction,
} from './livingUniverseEngine';
import {
  attemptHomieWildlingHybridBirth,
  computeColdComfortIndex,
  deriveHomiePhenotype,
  recombineHomieGenomes,
  stepHomiePopulationAndGenetics,
} from './homieGenetics';
import {
  evaluateHomieUtilityDecision,
  stepHomieAutonomousIntelligence,
} from './homieIntelligence';
import {
  evaluateConstructionSite,
  getCompletedConstructionBonuses,
  proposeConstructionProject,
  stepLivingConstruction,
} from './livingConstruction';
import {
  MemoryStorageAdapter,
  SAVE_SCHEMA_VERSION,
  SaveManager,
  createInitialSaveData,
  validateAndMigrateSave,
} from '../persistence/saveManager';
import { createSeededRng } from '../procedural/noise';

function createGen(seed = 'OPS-8-10-TEST-SEED'): ProceduralPlanetGenerator {
  return new ProceduralPlanetGenerator({ ...DEFAULT_GENESIS_PARAMS, seed });
}

function angularSepDeg(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const [ax, ay, az] = latLonToDirection(a.lat, a.lon);
  const [bx, by, bz] = latLonToDirection(b.lat, b.lon);
  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
  return (Math.acos(dot) * 180) / Math.PI;
}

// ============================================================================
// OPERATION 8 TESTS — 10 FOUNDERS, REGIONAL DISTRIBUTION, GENETICS & HYBRIDS
// ============================================================================

test('Op8: New Game spawns exactly 10 original founders (5M/5F) across 5 distinct habitable regions with >=2 cold-adapted founders and deterministic reproducibility', () => {
  const genA = createGen('OP8-DET-SEED-01');
  const genB = createGen('OP8-DET-SEED-01');

  const luA = createInitialLivingUniverse(genA);
  const luB = createInitialLivingUniverse(genB);

  assert.equal(luA.homies.length, 12, 'New Game must start with 12 Homies (10 original founders + player ruler + spouse)');
  const originalFounders = luA.homies.filter((h) =>
    luA.genealogyArchive?.originalFounderIds.includes(h.id),
  );
  assert.equal(originalFounders.length, 10, 'All 10 original founders must be preserved');
  const males = originalFounders.filter((h) => h.sex === 'male');
  const females = originalFounders.filter((h) => h.sex === 'female');
  assert.equal(males.length, 5, 'Must start with 5 male original founders');
  assert.equal(females.length, 5, 'Must start with 5 female original founders');

  // Unique persistent IDs
  assert.equal(new Set(luA.homies.map((h) => h.id)).size, 12);

  // Special original pair at primary starting site
  const specialMale = luA.homies.find((h) => h.founderRole === 'special_origin_male');
  const specialFemale = luA.homies.find((h) => h.founderRole === 'special_origin_female');
  assert.ok(specialMale && specialFemale, 'Special original male and female must exist');
  assert.equal(specialMale.regionId, 'reg-origin-01');
  assert.equal(specialFemale.regionId, 'reg-origin-01');
  assert.equal(specialMale.bloodlineId, specialFemale.bloodlineId);

  // 4 additional couples across 4 additional distinct valid habitable regions (5 regions total)
  const regions = luA.regionalCommunities ?? [];
  assert.equal(regions.length, 5, 'Must establish 5 distinct founding regions');
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    const sample = genA.sampleAtLatLon(r.coords.lat, r.coords.lon);
    assert.equal(sample.isLand, true, `Region ${r.name} must be verified dry land`);
    assert.ok(r.transportArrival.vehicleName.length > 4, 'Each region must preserve transport-arrival record');
    assert.equal(r.founderIds.length, 2, `Region ${r.name} must host one male/female couple`);
    for (let j = i + 1; j < regions.length; j++) {
      assert.ok(
        angularSepDeg(r.coords, regions[j].coords) >= 6,
        `Regions ${r.id} and ${regions[j].id} must be geographically distinct`,
      );
    }
  }

  // At least 2 cold-adapted original founders
  const coldFounders = luA.homies.filter((h) => h.phenotype?.coldAdapted);
  assert.ok(coldFounders.length >= 2, `Expected >=2 cold-adapted original founders, found ${coldFounders.length}`);

  // Deterministic reproducibility from seed
  assert.deepEqual(
    luA.regionalCommunities?.map((r) => r.coords),
    luB.regionalCommunities?.map((r) => r.coords),
  );
  assert.deepEqual(
    luA.homies.map((h) => ({ id: h.id, regionId: h.regionId, cold: h.phenotype?.coldAdaptationRating })),
    luB.homies.map((h) => ({ id: h.id, regionId: h.regionId, cold: h.phenotype?.coldAdaptationRating })),
  );
});

test('Op8: Genetic recombination, multi-generation births, cold-adaptation survival impact, and permanent Genealogy Archive across death', () => {
  const gen = createGen('OP8-GENETICS-02');
  const lu = createInitialLivingUniverse(gen);

  // 1. Cold-adapted founder maintains strictly higher thermal comfort & lower energy drain in cold weather
  const coldFounder = lu.homies.find((h) => h.phenotype?.coldAdapted)!;
  const warmFounder = lu.homies.find((h) => !h.phenotype?.coldAdapted)!;
  assert.ok(
    computeColdComfortIndex(coldFounder, -4, false) > computeColdComfortIndex(warmFounder, -4, false),
    'Cold-adapted founder must have higher thermal comfort in freezing conditions',
  );
  assert.ok(
    (coldFounder.phenotype?.coldEnergyRetentionBonus ?? 0) >
      (warmFounder.phenotype?.coldEnergyRetentionBonus ?? 0),
    'Cold-adapted founder must retain more metabolic energy in cold weather',
  );

  // 2. Recombination blends parent traits cleanly with diploid alleles
  const rng = createSeededRng('OP8-RECOMB-CHECK');
  const childGenome = recombineHomieGenomes(coldFounder.genetics!, warmFounder.genetics!, rng, 0);
  assert.equal(childGenome.alleles.length, coldFounder.genetics!.alleles.length);
  const childPheno = deriveHomiePhenotype(childGenome, 0.5, 'female', 10, 88, false);
  assert.ok(childPheno.heightScale < 0.75, 'Infant height scale must reflect infant life stage');

  // 3. Multi-generation birth + elder passing recorded permanently in Genealogy Archive
  const seededHomies = lu.homies.map((h) => {
    if (h.id === 'HOM-04') {
      return {
        ...h,
        gestation: {
          partnerId: 'HOM-01',
          partnerName: 'Orin',
          conceptionDay: 1,
          expectedBirthDay: 2,
          progressPct: 95,
          isHybrid: false,
          hybridSpeciesId: null,
          note: 'Due on Day 2',
        },
      };
    }
    if (h.id === 'HOM-09') {
      return {
        ...h,
        ageYears: 118, // elder well past lifespanPotential to verify permanent archive retention on death
      };
    }
    return h;
  });

  let stepRes = stepHomiePopulationAndGenetics({
    homies: seededHomies,
    regionalCommunities: lu.regionalCommunities!,
    genealogyArchive: lu.genealogyArchive!,
    hybridCompatibilityMatrix: lu.hybridCompatibilityMatrix!,
    wildlings: lu.wildlings,
    simDay: 2,
    simHour: 12,
    seasonTempOffsetC: -5,
    stepHours: 6,
    seed: lu.seed,
    housingCapacity: 24,
    foodReserve: 80,
  });

  assert.equal(stepRes.genealogyArchive.totalBirths, 1, 'Expected Day 2 birth to register');
  assert.equal(stepRes.genealogyArchive.maxGeneration, 2, 'Max generation must advance to 2');
  const baby = stepRes.homies.find((h) => h.founderRole === 'descendant');
  assert.ok(baby, 'Living population must include newborn descendant');
  assert.deepEqual(baby.parentIds, ['HOM-04', 'HOM-01']);
  assert.equal(baby.lifeStage, 'newborn');
  assert.ok(stepRes.genealogyArchive.individuals[baby.id], 'Archive must record newborn permanently');

  // Run elder checks until natural passing occurs and confirm archive preserves the deceased founder permanently
  for (let d = 3; d <= 60; d++) {
    if (!stepRes.homies.some((h) => h.id === 'HOM-09')) break;
    stepRes = stepHomiePopulationAndGenetics({
      homies: stepRes.homies,
      regionalCommunities: stepRes.regionalCommunities,
      genealogyArchive: stepRes.genealogyArchive,
      hybridCompatibilityMatrix: stepRes.hybridCompatibilityMatrix,
      wildlings: lu.wildlings,
      simDay: d,
      simHour: 12,
      seasonTempOffsetC: 0,
      stepHours: 24,
      seed: lu.seed,
      housingCapacity: 24,
      foodReserve: 80,
    });
  }
  const torinArchive = stepRes.genealogyArchive.individuals['HOM-09'];
  assert.ok(torinArchive, 'Deceased original founder must remain permanently in Genealogy Archive');
  assert.equal(torinArchive.alive, false);
  assert.ok(torinArchive.deathDay !== null);
});

test('Op8: Homie-Wildling hybrid framework enforces biological incompatibility and produces coherent dual-ancestry hybrids only for compatible species', () => {
  const gen = createGen('OP8-HYBRID-03');
  const lu = createInitialLivingUniverse(gen);
  const homieParent = lu.homies[0];
  const fish = lu.wildlings.find((w) => w.speciesId === 'opalfin')!;
  const bird = lu.wildlings.find((w) => w.speciesId === 'prismwing')!;
  const stalker = lu.wildlings.find((w) => w.speciesId === 'forest_stalker')!;

  // Incompatible species must be strictly rejected
  const fishAttempt = attemptHomieWildlingHybridBirth({
    homieParent,
    wildlingParent: fish,
    matrix: lu.hybridCompatibilityMatrix!,
    archive: lu.genealogyArchive!,
    simDay: 5,
    seed: lu.seed,
    localTempC: 16,
  });
  assert.equal(fishAttempt.allowed, false);

  const birdAttempt = attemptHomieWildlingHybridBirth({
    homieParent,
    wildlingParent: bird,
    matrix: lu.hybridCompatibilityMatrix!,
    archive: lu.genealogyArchive!,
    simDay: 5,
    seed: lu.seed,
    localTempC: 16,
  });
  assert.equal(birdAttempt.allowed, false);

  // Study Jewelback resolves unknown_pending_discovery -> incompatible
  const studied = studyWildlingCompatibilityAction(lu, 'jewelback');
  const jewelRec = studied.nextState.hybridCompatibilityMatrix?.find((m) => m.speciesId === 'jewelback');
  assert.equal(jewelRec?.knownToHomies, true);
  assert.equal(jewelRec?.compatibility, 'incompatible');

  // Rare-limited compatible species (Forest Stalker) produces biologically coherent hybrid with constraints & permanent ancestry
  const hybridAttempt = attemptHomieWildlingHybridBirth({
    homieParent,
    wildlingParent: stalker,
    matrix: lu.hybridCompatibilityMatrix!,
    archive: lu.genealogyArchive!,
    simDay: 8,
    seed: lu.seed,
    localTempC: 14,
  });
  assert.equal(hybridAttempt.allowed, true);
  assert.ok(hybridAttempt.offspring);
  assert.equal(hybridAttempt.offspring!.ancestryKind, 'homie_wildling_hybrid');
  assert.equal(hybridAttempt.offspring!.hybridSpeciesId, 'forest_stalker');
  assert.ok((hybridAttempt.offspring!.hybridLimitations?.length ?? 0) >= 2);
  assert.ok(
    hybridAttempt.offspring!.genetics!.traits.fertility <= 36,
    'Rare-limited hybrid must reflect reduced fertility constraint',
  );
  assert.equal(hybridAttempt.updatedArchive?.totalHybridBirths, 1);
  assert.deepEqual(hybridAttempt.updatedArchive?.individuals[hybridAttempt.offspring!.id]?.parentIds, [
    homieParent.id,
    stalker.id,
  ]);
});

// ============================================================================
// OPERATION 9 TESTS — UTILITY AI, LEARNING, CULTURE & SCALABILITY AT 60+ AGENTS
// ============================================================================

test('Op9: Autonomous utility AI responds to urgent needs & climate, advances skills by practice, transmits cultural traditions, and scales smoothly to 64 Homies', () => {
  const gen = createGen('OP9-AI-CULTURE-04');
  const lu = createInitialLivingUniverse(gen);

  // 1. Urgent survival need overrides normal work
  const thirstyHomie = { ...lu.homies[0], needs: { ...lu.homies[0].needs, hydration: 18 } };
  const urgentDecision = evaluateHomieUtilityDecision({
    homie: thirstyHomie,
    localTempC: 18,
    weather: 'clear',
    economy: lu.economy,
    activeProjects: lu.constructionProjects ?? [],
  });
  assert.equal(urgentDecision.chosenPriority, 'urgent_survival');
  assert.ok(urgentDecision.reason.toLowerCase().includes('water'));

  // 2. Non-cold-adapted Homie in freezing storm seeks shelter
  const chillyHomie = { ...lu.homies[0], coldComfortIndex: 34 };
  const stormDecision = evaluateHomieUtilityDecision({
    homie: chillyHomie,
    localTempC: -3,
    weather: 'storm',
    economy: lu.economy,
    activeProjects: lu.constructionProjects ?? [],
  });
  assert.equal(stormDecision.chosenPriority, 'cold_shelter');

  // 3. Cultural inheritance spreads to a newcomer/child without cultural traditions via regional mentoring
  const youthWithoutCulture = {
    ...lu.homies[0],
    id: 'HOM-99',
    name: 'Elara',
    ageYears: 12,
    lifeStage: 'adolescent' as const,
    culturalTraditionIds: [],
    familyFoundation: { lineageId: 'BL-ORIGIN-01', generation: 2, status: 'active_lineage' as const },
  };
  let aiHomies = [...lu.homies, youthWithoutCulture];
  let aiTraditions = lu.culturalTraditions!;
  let aiKnowledge = lu.knowledge;
  const startXp = youthWithoutCulture.skillDomains!.gathering.xp + youthWithoutCulture.skillDomains!.research.xp;

  for (let t = 0; t < 25; t++) {
    const res = stepHomieAutonomousIntelligence({
      homies: aiHomies,
      regionalCommunities: lu.regionalCommunities!,
      culturalTraditions: aiTraditions,
      knowledge: aiKnowledge,
      constructionProjects: lu.constructionProjects ?? [],
      economy: lu.economy,
      weather: 'clear',
      seasonTempOffsetC: 0,
      simDay: 2 + Math.floor(t / 4),
      simHour: (t * 6) % 24,
      stepHours: 2,
      seed: lu.seed,
    });
    aiHomies = res.homies;
    aiTraditions = res.culturalTraditions;
    aiKnowledge = res.knowledge;
  }

  const updatedYouth = aiHomies.find((h) => h.id === 'HOM-99')!;
  const endXp =
    Object.values(updatedYouth.skillDomains!).reduce((acc, d) => acc + d.level * 100 + d.xp, 0);
  assert.ok(endXp > startXp + 900, 'Practice must steadily increase skill XP without instant max mastery');
  assert.ok(
    (updatedYouth.culturalTraditionIds?.length ?? 0) >= 1,
    'Regional cultural tradition must be passed via mentoring separately from genetics',
  );

  // 4. Scalability benchmark with 64 living Homies
  const largePop = Array.from({ length: 64 }, (_, idx) => ({
    ...lu.homies[idx % lu.homies.length],
    id: `HOM-SCALE-${idx + 1}`,
    name: `Homie ${idx + 1}`,
  }));
  const scaleRes = stepHomieAutonomousIntelligence({
    homies: largePop,
    regionalCommunities: lu.regionalCommunities!,
    culturalTraditions: aiTraditions,
    knowledge: aiKnowledge,
    constructionProjects: lu.constructionProjects ?? [],
    economy: lu.economy,
    weather: 'clear',
    seasonTempOffsetC: 0,
    simDay: 15,
    simHour: 10,
    stepHours: 1,
    seed: lu.seed,
  });
  assert.equal(scaleRes.aiSchedulerStats.totalLivingHomies, 64);
  assert.ok(scaleRes.aiSchedulerStats.schedulerTierStride >= 2, 'Large populations must activate staggered scheduler stride');
  assert.ok(scaleRes.aiSchedulerStats.lastTickCpuMs < 35, `Expected fast mobile-safe AI tick, got ${scaleRes.aiSchedulerStats.lastTickCpuMs}ms`);
});

// ============================================================================
// OPERATION 10 TESTS — REAL RESOURCE CONSTRUCTION, INTERRUPTIONS & UNDERGROUND
// ============================================================================

test('Op10: Construction consumes real materials and labor, halts honestly on shortages or storms, unlocks real bonuses on completion, and marks underground architecture honestly', () => {
  const gen = createGen('OP10-BUILD-05');
  const lu = createInitialLivingUniverse(gen);

  // Site evaluation reflects terrain slope, soil stability, drainage, exposure
  const siteEval = evaluateConstructionSite(gen, lu.settlement.coords);
  assert.ok(siteEval.slopeDeg >= 1 && siteEval.feasibilityScore >= 10 && siteEval.engineeringMultiplier >= 0.85);

  // Underground foundation is honestly marked prepared_architecture
  assert.equal(lu.undergroundFoundation?.status, 'prepared_architecture');
  assert.ok((lu.undergroundFoundation?.excavationTaskContracts.length ?? 0) >= 5);

  // 1. Cannot complete when required materials are missing (0 stockpile -> honest halt!)
  const emptyMaterials = lu.materials.map((m) => ({ ...m, stockpile: 0 }));
  const bareProject = proposeConstructionProject({
    kind: 'storage',
    region: lu.regionalCommunities![0],
    proposer: lu.homies[0],
    generator: gen,
    materials: emptyMaterials,
    simDay: 2,
    existingProjects: [],
  });
  let haltedProjects = [bareProject];
  let testHomies = lu.homies;
  let testMats = emptyMaterials;
  for (let i = 0; i < 10; i++) {
    const step = stepLivingConstruction({
      projects: haltedProjects,
      homies: testHomies,
      materials: testMats,
      regionalCommunities: lu.regionalCommunities!,
      generator: gen,
      weather: 'clear',
      simDay: 2 + i,
      simHour: 10,
      stepHours: 2,
      housingNeedHigh: false,
      storageNeedHigh: false,
      foodNeedHigh: false,
      waterNeedHigh: false,
    });
    haltedProjects = step.projects;
    testHomies = step.homies;
    testMats = step.materials;
  }
  assert.equal(haltedProjects[0].stage, 'halted', 'Construction without materials must halt instead of completing');
  assert.ok(haltedProjects[0].haltReason?.includes('Material shortage'));

  // 2. Storm interrupts active construction and resumes cleanly when weather clears
  const fullMats = lu.materials.map((m) => ({ ...m, stockpile: 40 }));
  const timberBefore = fullMats.find((m) => m.id === 'mat-timber')!.stockpile;
  const realProject = proposeConstructionProject({
    kind: 'shelter',
    region: lu.regionalCommunities![0],
    proposer: lu.homies[0],
    generator: gen,
    materials: fullMats,
    simDay: 3,
    existingProjects: [],
  });
  let activeProj = [realProject];
  let activeHomies = lu.homies.map((h) => ({ ...h, needs: { ...h.needs, energy: 92, health: 95 } }));
  let activeMats = fullMats;

  // Step 1 clear day -> enters site_prep
  let cStep = stepLivingConstruction({
    projects: activeProj,
    homies: activeHomies,
    materials: activeMats,
    regionalCommunities: lu.regionalCommunities!,
    generator: gen,
    weather: 'clear',
    simDay: 3,
    simHour: 9,
    stepHours: 2,
    housingNeedHigh: false,
    storageNeedHigh: false,
    foodNeedHigh: false,
    waterNeedHigh: false,
  });
  activeProj = cStep.projects;
  activeHomies = cStep.homies;
  activeMats = cStep.materials;
  assert.notEqual(activeProj[0].stage, 'proposed');

  // Storm hits -> halts cleanly
  cStep = stepLivingConstruction({
    projects: activeProj,
    homies: activeHomies,
    materials: activeMats,
    regionalCommunities: lu.regionalCommunities!,
    generator: gen,
    weather: 'storm',
    simDay: 3,
    simHour: 12,
    stepHours: 2,
    housingNeedHigh: false,
    storageNeedHigh: false,
    foodNeedHigh: false,
    waterNeedHigh: false,
  });
  activeProj = cStep.projects;
  assert.equal(activeProj[0].stage, 'halted', 'Severe storm must interrupt outdoor construction');
  assert.ok(activeProj[0].haltReason?.toLowerCase().includes('storm'));

  // Clear skies resume and build all the way through foundation -> framing -> finishing -> completed
  for (let i = 0; i < 36; i++) {
    activeHomies = activeHomies.map((h) => ({ ...h, needs: { ...h.needs, energy: 90, health: 95 } }));
    cStep = stepLivingConstruction({
      projects: activeProj,
      homies: activeHomies,
      materials: activeMats,
      regionalCommunities: lu.regionalCommunities!,
      generator: gen,
      weather: 'clear',
      simDay: 4 + Math.floor(i / 4),
      simHour: 10,
      stepHours: 2,
      housingNeedHigh: false,
      storageNeedHigh: false,
      foodNeedHigh: false,
      waterNeedHigh: false,
    });
    activeProj = cStep.projects;
    activeHomies = cStep.homies;
    activeMats = cStep.materials;
    if (activeProj[0].stage === 'completed') break;
  }

  const finished = activeProj[0];
  assert.equal(finished.stage, 'completed', 'Project with real materials and labor must complete');
  assert.ok(
    activeMats.find((m) => m.id === 'mat-timber')!.stockpile < timberBefore,
    'Timber stockpile must genuinely decrease after construction delivery/consumption',
  );
  assert.ok(finished.materials.every((l) => l.consumed === l.required));
  assert.ok(finished.assignedWorkers.some((w) => w.laborContributedHours > 0));
  assert.ok(finished.historyLog.length >= 4);

  const bonuses = getCompletedConstructionBonuses(activeProj);
  assert.ok(bonuses.housingCapacityBonus >= 4, 'Completed shelter must grant real housing capacity bonus');
});

// ============================================================================
// SAVE SCHEMA v7 ROUND-TRIP & LEGACY v6 (6-FOUNDER) PRESERVATION TEST
// ============================================================================

test('Ops 8-10: Save Schema v7 round-trip preserves 10 founders, genealogy, culture, and construction; v6 (6-founder) migrates losslessly without wiping founders', () => {
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);
  const save = createInitialSaveData({ seed: 'OPS-8-10-SAVE-06' }, 'medium');
  assert.equal(save.schemaVersion, SAVE_SCHEMA_VERSION);
  assert.equal(SAVE_SCHEMA_VERSION, 9);

  const gen = new ProceduralPlanetGenerator(save.genesisParams);
  let lu = save.livingUniverse;
  const proposed = proposeRegionalConstructionAction(lu, gen, 'workshop', lu.regionalCommunities![0].id, 'Haven Joinery Hall');
  assert.equal(proposed.ok, true);
  lu = proposed.nextState;

  for (let i = 0; i < 8; i++) {
    lu = stepLivingUniverse(lu, gen, 1);
  }

  assert.equal(manager.save({ ...save, livingUniverse: lu }).ok, true);
  const loaded = manager.load();
  assert.equal(loaded.status, 'loaded');
  assert.equal(loaded.data?.schemaVersion, 9);
  assert.equal(loaded.data?.livingUniverse.genealogyArchive?.originalFounderIds.length, 10);
  assert.equal(loaded.data?.livingUniverse.regionalCommunities?.length, 5);
  assert.ok(
    loaded.data?.livingUniverse.constructionProjects?.some((p) => p.name === 'Haven Joinery Hall'),
    'Proposed construction project must survive Save v8 round-trip',
  );

  // Simulate legacy v6 6-founder save -> must keep EXACTLY those 6 founders without silently replacing with 10 or 12!
  const legacyV6 = {
    ...save,
    schemaVersion: 6,
    livingUniverse: {
      ...save.livingUniverse,
      homies: save.livingUniverse.homies.slice(0, 6).map((h) => ({
        ...h,
        genetics: undefined,
        phenotype: undefined,
        founderRole: undefined,
        bloodlineId: undefined,
      })),
      genealogyArchive: undefined,
      regionalCommunities: undefined,
      hybridCompatibilityMatrix: undefined,
      culturalTraditions: undefined,
      constructionProjects: undefined,
      undergroundFoundation: undefined,
    },
  };

  const migrated = validateAndMigrateSave(legacyV6);
  assert.equal(migrated.valid, true);
  assert.equal(migrated.migratedFromVersion, 6);
  assert.equal(migrated.data?.schemaVersion, 9);
  assert.equal(
    migrated.data?.livingUniverse.homies.length,
    6,
    'Legacy v6 6-founder save must preserve its exact 6 founders without wiping or inflating to 10',
  );
  assert.ok(migrated.data?.livingUniverse.genealogyArchive);
  assert.equal(migrated.data?.livingUniverse.genealogyArchive?.originalFounderIds.length, 6);
  assert.ok((migrated.data?.livingUniverse.culturalTraditions?.length ?? 0) >= 1);
  assert.ok((migrated.data?.livingUniverse.constructionProjects?.length ?? 0) >= 1);
  assert.equal(migrated.data?.livingUniverse.undergroundFoundation?.status, 'prepared_architecture');
});
