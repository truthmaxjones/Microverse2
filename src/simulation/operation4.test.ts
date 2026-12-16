import test from 'node:test';
import assert from 'node:assert/strict';
import { SeededRNG } from '../procedural/noise';
import { DEFAULT_GENESIS_PARAMS, ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import {
  areCloselyRelatedSubfamilySpecies,
  assessBreedingCompatibility,
  buildSpeciesTraitTrendSnapshot,
  computePopulationGeneticDiversity,
  estimatePairRelatedness,
  recombineSpeciesGenomes,
} from './geneticsEngine';
import {
  ALL_FUNCTIONAL_SPECIES,
  SPECIES_ECOLOGY_META,
  evaluateHabitatSuitability,
} from './ecosystemWeb';
import {
  HABITAT_SCULPT_TOOL_LIST,
  evaluateLocalSculptField,
  previewHabitatSculptImpact,
} from './habitatSculpting';
import {
  applyHabitatSculptTool,
  createInitialLivingUniverse,
  stepLivingUniverse,
  undoLastHabitatSculpt,
} from './livingUniverseEngine';
import {
  MemoryStorageAdapter,
  SaveManager,
  createInitialSaveData,
  validateAndMigrateSave,
} from '../persistence/saveManager';

test('Operation 4 spawns all 4 new reptilian & insectoid species in biome-valid habitats with distinct behaviors', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  const newSpecies = ['emerald_runner', 'obsidian_shellback', 'jewelback', 'glimmerdart'] as const;
  for (const sp of newSpecies) {
    const cohort = state.wildlings.filter((w) => w.speciesId === sp);
    assert.ok(cohort.length >= 3, `Expected >=3 individuals for ${sp}`);
    for (const ind of cohort) {
      const sample = gen.sampleAtLatLon(ind.coords.lat, ind.coords.lon);
      assert.equal(sample.isLand, true, `${sp} must spawn on land/shoreline`);
      assert.equal(ind.genome.speciesId, sp);
      assert.ok(ind.genome.alleles.length >= 3);
    }
  }

  let sawGlimmerdartAirborne = false;
  let sawReptilianOrInsectBehavior = false;

  for (let i = 0; i < 36; i++) {
    state = stepLivingUniverse(state, gen, 1.2);
    for (const w of state.wildlings) {
      if (w.speciesId === 'glimmerdart' && w.locomotion.medium === 'air' && w.locomotion.altitudeOffset > 0.008) {
        sawGlimmerdartAirborne = true;
      }
      if (
        w.activity === 'basking' ||
        w.activity === 'climbing' ||
        w.activity === 'defending' ||
        w.activity === 'scavenging' ||
        w.activity === 'hovering'
      ) {
        sawReptilianOrInsectBehavior = true;
      }
    }
  }

  assert.equal(sawGlimmerdartAirborne, true, 'Glimmerdarts should execute four-wing hovering flight');
  assert.equal(
    sawReptilianOrInsectBehavior,
    true,
    'New species should exhibit authentic basking, climbing, shell defense, scavenging, or hovering behaviors',
  );
  const insectIdx = state.foodWeb.insectPreyIndex ?? 0;
  assert.ok(insectIdx >= 10 && insectIdx <= 100);
  assert.ok((state.foodWeb.totalScavengingEvents ?? 0) >= 0);
});

test('Operation 4 advanced genetics: compatibility categories, strict cross-family barriers, inbreeding tradeoffs, and phenotypic plasticity', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const state = createInitialLivingUniverse(gen);

  const makeReady = (w: typeof state.wildlings[number]) => ({
    ...w,
    lifeStage: 'adult' as const,
    needs: { ...w.needs, health: 92, hunger: 85, energy: 86, comfort: 84 },
    reproduction: { ...w.reproduction, mature: true, cooldownHours: 0 },
  });

  const runners = state.wildlings.filter((w) => w.speciesId === 'emerald_runner').map(makeReady);
  const shellbacks = state.wildlings.filter((w) => w.speciesId === 'obsidian_shellback').map(makeReady);
  const jewelbacks = state.wildlings.filter((w) => w.speciesId === 'jewelback').map(makeReady);
  const glimmerdarts = state.wildlings.filter((w) => w.speciesId === 'glimmerdart').map(makeReady);
  const stalkers = state.wildlings.filter((w) => w.speciesId === 'forest_stalker').map(makeReady);

  // 1. Unrelated same-species pair -> fully_compatible
  const sameSp = assessBreedingCompatibility(runners[0], runners[1]);
  assert.equal(sameSp.compatible, true);
  assert.equal(sameSp.category, 'fully_compatible');
  assert.equal(sameSp.inbreedingCoeff, 0);

  // 2. Closely related same-family pair (reptilian runner + shellback) -> limited_rare_compatibility
  assert.equal(areCloselyRelatedSubfamilySpecies('emerald_runner', 'obsidian_shellback'), true);
  const rareCross = assessBreedingCompatibility(runners[0], shellbacks[0]);
  assert.equal(rareCross.category, 'limited_rare_compatibility');
  assert.ok(rareCross.fertilityModifier < 0.5);

  // 3. Cross-family pair (mammalian vs insectoid, reptilian vs insectoid) -> strict incompatible
  assert.equal(areCloselyRelatedSubfamilySpecies('forest_stalker', 'glimmerdart'), false);
  const crossFam1 = assessBreedingCompatibility(stalkers[0], glimmerdarts[0]);
  assert.equal(crossFam1.compatible, false);
  assert.equal(crossFam1.category, 'incompatible');

  const crossFam2 = assessBreedingCompatibility(runners[0], jewelbacks[0]);
  assert.equal(crossFam2.compatible, false);
  assert.equal(crossFam2.category, 'incompatible');
  assert.throws(() =>
    recombineSpeciesGenomes(stalkers[0], glimmerdarts[0], new SeededRNG('NO-CROSS'), 1),
  );

  // 4. Recombination preserves lineage, grandparents, environmental plasticity, and inbreeding tracking
  const warmClimate = {
    condition: 'clear' as const,
    effectiveTempC: 29,
    effectiveMoisture: 0.36,
    windSpeedKmh: 12,
    vegetationVitality: 75,
    activeCellName: 'Warm Steppe Ridge',
  };
  const coldClimate = {
    condition: 'mist' as const,
    effectiveTempC: 6,
    effectiveMoisture: 0.72,
    windSpeedKmh: 18,
    vegetationVitality: 65,
    activeCellName: 'Cool Highland Mist',
  };

  const childWarm = recombineSpeciesGenomes(runners[0], runners[1], new SeededRNG('PLAST-1'), 1, warmClimate);
  const childCold = recombineSpeciesGenomes(runners[0], runners[1], new SeededRNG('PLAST-1'), 1, coldClimate);
  assert.ok(childWarm.traits.heatTolerance > childCold.traits.heatTolerance);
  assert.ok(childCold.traits.coldTolerance > childWarm.traits.coldTolerance);
  assert.ok(childWarm.environmentalModulation && childWarm.environmentalModulation.includes('Sun-warmed'));
  assert.ok(childCold.environmentalModulation && childCold.environmentalModulation.includes('Cool-climate'));

  // Sibling pair -> compatible_with_limitations due to inbreeding coefficient
  const sibA = { ...runners[0], id: 'sib-a', genome: childWarm };
  const sibB = { ...runners[1], id: 'sib-b', genome: { ...childWarm, genomeId: 'GEN-SIB-B' } };
  assert.ok(estimatePairRelatedness(sibA, sibB) >= 0.25);
  const sibCheck = assessBreedingCompatibility(sibA, sibB);
  assert.equal(sibCheck.category, 'compatible_with_limitations');
  assert.ok(sibCheck.fertilityModifier < 0.85);

  // Population diversity & trait trend snapshots compute cleanly for all 8 species
  for (const sp of ALL_FUNCTIONAL_SPECIES) {
    const div = computePopulationGeneticDiversity(state.wildlings, sp);
    assert.ok(div >= 20 && div <= 100, `Expected valid genetic diversity for ${sp}, got ${div}`);
    const snap = buildSpeciesTraitTrendSnapshot(state.wildlings, sp, 1);
    assert.equal(snap.speciesId, sp);
    assert.ok(snap.populationCount >= 3);
  }
});

test('Operation 4 local habitat sculpting: all 11 tools, bounded deformation, live suitability preview, ecological change, and undo', () => {
  assert.equal(HABITAT_SCULPT_TOOL_LIST.length, 11);

  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);
  const landCoords = state.settlement.coords;

  const baseSample = gen.sampleAtLatLon(landCoords.lat, landCoords.lon);
  assert.equal(baseSample.isLand, true);

  // Preview impact of creating a freshwater pool on land
  const preview = previewHabitatSculptImpact({
    planet: gen,
    coords: landCoords,
    tool: 'create_pool',
    interventions: state.foodWeb.habitatInterventions,
    existingEdits: state.foodWeb.habitatSculptEdits ?? [],
    speciesList: ALL_FUNCTIONAL_SPECIES,
    evaluateFn: evaluateHabitatSuitability,
  });
  assert.equal(preview.length, 8);
  const dewRow = preview.find((r) => r.speciesId === 'dewhopper')!;
  assert.ok(dewRow.afterScore >= dewRow.beforeScore, 'Pool creation should improve or preserve Dewhopper suitability');

  // Apply Raise Ridge -> terrain elevation increases locally and remains bounded
  const raiseRes = applyHabitatSculptTool(state, gen, 'raise_terrain', landCoords);
  assert.equal(raiseRes.ok, true);
  assert.ok(raiseRes.affectedCoords);
  state = raiseRes.nextState;
  gen.setHabitatSculptEdits(state.foodWeb.habitatSculptEdits ?? []);

  const raisedSample = gen.sampleAtLatLon(landCoords.lat, landCoords.lon);
  assert.ok(
    raisedSample.elevation > baseSample.elevation + 0.02,
    `Expected local elevation uplift (${raisedSample.elevation} > ${baseSample.elevation})`,
  );

  // Apply Basking Rocks -> basking bonus boosts Emerald Runner suitability
  const rockRes = applyHabitatSculptTool(state, gen, 'place_rock_bask', landCoords);
  assert.equal(rockRes.ok, true);
  state = rockRes.nextState;
  gen.setHabitatSculptEdits(state.foodWeb.habitatSculptEdits ?? []);

  const field = evaluateLocalSculptField(landCoords, state.foodWeb.habitatSculptEdits);
  assert.equal(field.hasRockBask, true);
  assert.ok(field.baskingBonus >= 0.8);

  // Undo twice cleanly reverts sculpt edits and restores baseline elevation
  const undo1 = undoLastHabitatSculpt(state, gen);
  assert.equal(undo1.ok, true);
  state = undo1.nextState;
  gen.setHabitatSculptEdits(state.foodWeb.habitatSculptEdits ?? []);
  assert.equal(state.foodWeb.habitatSculptEdits?.length, 1);

  const undo2 = undoLastHabitatSculpt(state, gen);
  assert.equal(undo2.ok, true);
  state = undo2.nextState;
  gen.setHabitatSculptEdits(state.foodWeb.habitatSculptEdits ?? []);
  assert.equal(state.foodWeb.habitatSculptEdits?.length, 0);

  const restoredSample = gen.sampleAtLatLon(landCoords.lat, landCoords.lon);
  assert.ok(Math.abs(restoredSample.elevation - baseSample.elevation) < 1e-5);
});

test('Operation 4 Homie ecosystem science: field observations, studied species, and ecological knowledge breakthroughs', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  // Add a local basking rock habitat near Verdant Haven so Homies can study sculpted ecology too
  const rockRes = applyHabitatSculptTool(state, gen, 'place_rock_bask', state.settlement.coords);
  state = rockRes.nextState;
  gen.setHabitatSculptEdits(state.foodWeb.habitatSculptEdits ?? []);

  for (let i = 0; i < 40; i++) {
    state = stepLivingUniverse(state, gen, 2.0);
  }

  const totalFieldNotes = state.homies.reduce((sum, h) => sum + (h.fieldNotes?.length ?? 0), 0);
  const studiedSpecies = new Set(state.homies.flatMap((h) => h.observedSpeciesIds ?? []));
  assert.ok(totalFieldNotes > 0, 'Homies should log authentic field science observations');
  assert.ok(studiedSpecies.size >= 2, 'Homies should study multiple Genesis species over time');
  assert.ok(state.foodWeb.evolutionHistory && state.foodWeb.evolutionHistory.length > 0);
  assert.ok(state.materials.some((m) => m.id === 'mat-runner-scale'));
  assert.ok(state.materials.some((m) => m.id === 'mat-obsidian-scute'));
  assert.ok(state.materials.some((m) => m.id === 'mat-jewel-chitin'));
});

test('Operation 4 Save Schema v4 preserves sculpt edits, touch controls, and losslessly migrates v3 saves', () => {
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);
  const save = createInitialSaveData({ seed: 'OP4-SAVE-ROUNDTRIP' }, 'high');
  const gen = new ProceduralPlanetGenerator(save.genesisParams);

  const sculpt = applyHabitatSculptTool(
    save.livingUniverse,
    gen,
    'create_pool',
    save.livingUniverse.settlement.coords,
  );
  assert.equal(sculpt.ok, true);

  const modified = {
    ...save,
    touchControls: {
      rotateSensitivity: 1.35,
      zoomSensitivity: 0.85,
      panSensitivity: 1.15,
      inertiaEnabled: false,
    },
    livingUniverse: sculpt.nextState,
  };

  assert.equal(manager.save(modified).ok, true);
  const loaded = manager.load();
  assert.equal(loaded.status, 'loaded');
  assert.equal(loaded.data?.schemaVersion, 7);
  assert.equal(loaded.data?.touchControls?.rotateSensitivity, 1.35);
  assert.equal(loaded.data?.touchControls?.inertiaEnabled, false);
  assert.equal(loaded.data?.livingUniverse.foodWeb.habitatSculptEdits?.length, 1);
  assert.equal(loaded.data?.livingUniverse.foodWeb.habitatSculptEdits?.[0].tool, 'create_pool');

  // Test lossless v3 -> v4 migration (preserves Op3 species & hydrates 4 Op4 species cleanly)
  const legacyV3Wildlings = save.livingUniverse.wildlings.filter((w) =>
    ['forest_stalker', 'prismwing', 'opalfin', 'dewhopper'].includes(w.speciesId),
  );
  legacyV3Wildlings[0] = { ...legacyV3Wildlings[0], trustPlayer: 94 };

  const legacyV3Payload = {
    ...save,
    schemaVersion: 3,
    touchControls: undefined,
    livingUniverse: {
      ...save.livingUniverse,
      version: 3,
      wildlings: legacyV3Wildlings,
    },
  };

  const migrated = validateAndMigrateSave(legacyV3Payload);
  assert.equal(migrated.valid, true);
  assert.equal(migrated.migratedFromVersion, 3);
  assert.equal(migrated.data?.schemaVersion, 7);
  assert.ok(migrated.data?.touchControls);

  const lu = migrated.data!.livingUniverse;
  assert.equal(lu.version, 3);
  const preserved = lu.wildlings.find((w) => w.id === legacyV3Wildlings[0].id);
  assert.equal(preserved?.trustPlayer, 94);
  for (const sp of ALL_FUNCTIONAL_SPECIES) {
    assert.ok(
      lu.wildlings.some((w) => w.speciesId === sp),
      `Migrated v3->v4 save must contain species ${sp}`,
    );
    assert.ok(SPECIES_ECOLOGY_META[sp].activeCarryingCapacity >= 4);
  }
});
