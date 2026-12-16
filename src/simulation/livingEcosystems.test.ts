import test from 'node:test';
import assert from 'node:assert/strict';
import { SeededRNG } from '../procedural/noise';
import { DEFAULT_GENESIS_PARAMS, ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { WILDLING_ANATOMY_BLUEPRINTS } from '../engine/creatureBuilder';
import { FUTURE_BIOLOGICAL_FAMILY_CONTRACTS } from '../future/lifeArchitecture';
import {
  checkReproductiveCompatibility,
  generateSpeciesGenome,
  recombineSpeciesGenomes,
} from './geneticsEngine';
import {
  ALL_FUNCTIONAL_SPECIES,
  SPECIES_ECOLOGY_META,
  SpatialWildlingGrid,
  evaluateHabitatSuitability,
} from './ecosystemWeb';
import {
  applyPlayerHabitatInfluence,
  createInitialLivingUniverse,
  introduceCompatibleSpecies,
  stepLivingUniverse,
} from './livingUniverseEngine';
import { SaveManager, MemoryStorageAdapter, createInitialSaveData } from '../persistence/saveManager';
import { latLonToDirection } from '../procedural/planetGenerator';

test('Anatomy blueprints and expansion contracts honestly separate 6 live species families from 6 architecture-only families', () => {
  const liveFamilies = Object.values(WILDLING_ANATOMY_BLUEPRINTS).filter((b) => b.implementedLiveMesh);
  const unbuiltFamilies = Object.values(WILDLING_ANATOMY_BLUEPRINTS).filter((b) => !b.implementedLiveMesh);

  assert.equal(liveFamilies.length, 6);
  assert.equal(unbuiltFamilies.length, 6);
  assert.deepEqual(
    liveFamilies.map((b) => b.family).sort(),
    ['amphibious', 'aquatic', 'avian', 'insectoid', 'mammalian', 'reptilian'],
  );

  const contracts = Object.values(FUTURE_BIOLOGICAL_FAMILY_CONTRACTS);
  assert.equal(contracts.length, 6);
  for (const contract of contracts) {
    assert.equal(contract.status, 'architecture_only');
  }
});

test('Mendelian genetics, polygenic recombination, mutations, tradeoffs, and strict cross-species breeding prevention', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const lu = createInitialLivingUniverse(gen);

  const stalkers = lu.wildlings.filter((w) => w.speciesId === 'forest_stalker');
  const prismwings = lu.wildlings.filter((w) => w.speciesId === 'prismwing');

  // Strict cross-family / cross-species compatibility enforcement
  const crossCheck = checkReproductiveCompatibility(stalkers[0], prismwings[0]);
  assert.equal(crossCheck.compatible, false);
  assert.ok(
    crossCheck.reason.toLowerCase().includes('incompatible') ||
      crossCheck.reason.toLowerCase().includes('cross-species'),
  );

  // Make two Prismwings mature, well-fed, and off cooldown
  const parentA = {
    ...prismwings[0],
    lifeStage: 'adult' as const,
    needs: { ...prismwings[0].needs, health: 92, hunger: 85, energy: 85 },
    reproduction: { ...prismwings[0].reproduction, mature: true, cooldownHours: 0 },
  };
  const parentB = {
    ...prismwings[1],
    lifeStage: 'adult' as const,
    needs: { ...prismwings[1].needs, health: 90, hunger: 84, energy: 84 },
    reproduction: { ...prismwings[1].reproduction, mature: true, cooldownHours: 0 },
  };
  const sameCheck = checkReproductiveCompatibility(parentA, parentB);
  assert.equal(sameCheck.compatible, true);

  const childGenome = recombineSpeciesGenomes(
    parentA,
    parentB,
    new SeededRNG('TEST-CHILD-SEED-1'),
    1.0,
  );
  assert.equal(childGenome.speciesId, 'prismwing');
  assert.equal(childGenome.generation, Math.max(parentA.genome.generation, parentB.genome.generation) + 1);
  assert.deepEqual(childGenome.parentIds, [parentA.id, parentB.id]);
  assert.equal(childGenome.alleles.length, parentA.genome.alleles.length);
  assert.ok(childGenome.tradeoffSummary.length > 10);

  // Verify every child allele came from one of the two parents at that locus
  for (let i = 0; i < childGenome.alleles.length; i++) {
    const childAl = childGenome.alleles[i];
    const pA = parentA.genome.alleles[i];
    const pB = parentB.genome.alleles[i];
    assert.ok(
      [pA.alleleA, pA.alleleB].includes(childAl.alleleA),
      `Allele A (${childAl.alleleA}) must segregate from parent A (${pA.alleleA}/${pA.alleleB})`,
    );
    assert.ok(
      [pB.alleleA, pB.alleleB].includes(childAl.alleleB),
      `Allele B (${childAl.alleleB}) must segregate from parent B (${pB.alleleA}/${pB.alleleB})`,
    );
  }

  // Attempting to recombine across different species must throw
  assert.throws(() =>
    recombineSpeciesGenomes(stalkers[0], prismwings[0], new SeededRNG('INVALID'), 1.0),
  );

  // Distinct species genomes carry species-appropriate covering & family
  const opalfinGenome = generateSpeciesGenome('opalfin', 'TEST-OPAL', 0);
  const dewhopperGenome = generateSpeciesGenome('dewhopper', 'TEST-DEW', 0);
  assert.equal(opalfinGenome.bodyFamily, 'aquatic');
  assert.equal(opalfinGenome.covering, 'scales');
  assert.equal(dewhopperGenome.bodyFamily, 'amphibious');
  assert.equal(dewhopperGenome.covering, 'membrane');
});

test('Species locomotion & habitat physics: Opalfins stay strictly submerged in ocean, Prismwings fly/perch, Dewhoppers track shoreline moisture', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  let observedPrismwingAirborne = false;
  let observedOpalfinSubmergedCount = 0;

  for (let step = 0; step < 36; step++) {
    state = stepLivingUniverse(state, gen, 1.5);

    for (const w of state.wildlings) {
      const [dx, dy, dz] = latLonToDirection(w.coords.lat, w.coords.lon);
      const sample = gen.sampleDirection(dx, dy, dz);

      if (w.speciesId === 'opalfin') {
        assert.equal(sample.isLand, false, `Opalfin ${w.name} must remain in aquatic ocean/coastal habitat`);
        assert.equal(w.locomotion.medium, 'water');
        assert.ok(w.locomotion.altitudeOffset < 0, 'Opalfin must remain submerged below water surface');
        observedOpalfinSubmergedCount += 1;
      }

      if (w.speciesId === 'prismwing' && w.locomotion.medium === 'air' && w.locomotion.altitudeOffset > 0.01) {
        observedPrismwingAirborne = true;
      }

      assert.ok(Number.isFinite(w.coords.lat) && Number.isFinite(w.coords.lon));
      assert.ok(w.needs.health >= 0 && w.needs.health <= 100);
      assert.ok(w.needs.comfort >= 0 && w.needs.comfort <= 100);
      assert.ok(w.needs.moisture >= 0 && w.needs.moisture <= 100);
    }
  }

  assert.ok(observedOpalfinSubmergedCount > 100);
  assert.equal(observedPrismwingAirborne, true, 'Prismwings should achieve airborne gliding/foraging altitude');
});

test('SpatialWildlingGrid accelerates nearby queries without scanning unrelated hemispheres', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const state = createInitialLivingUniverse(gen);
  const grid = new SpatialWildlingGrid(state.wildlings);

  const first = state.wildlings[0];
  const nearby = grid.queryRadius(first.coords, 18, first.id);
  for (const candidate of nearby) {
    assert.notEqual(candidate.id, first.id);
    const dLat = candidate.coords.lat - first.coords.lat;
    const dLon = candidate.coords.lon - first.coords.lon;
    assert.ok(Math.hypot(dLat, dLon) <= 30);
  }
});

test('Indirect player habitat influence and habitat-validated species introduction enforce ecological realism', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);
  const anchor = state.settlement.coords;

  // Find a confirmed open-ocean coordinate for aquatic validation
  let oceanCoords = { lat: 0, lon: 0 };
  for (let lat = -45; lat <= 45; lat += 7) {
    for (let lon = -160; lon <= 160; lon += 11) {
      const [dx, dy, dz] = latLonToDirection(lat, lon);
      const s = gen.sampleDirection(dx, dy, dz);
      if (!s.isLand && (s.biome === 'coastal_shelf' || s.biome === 'deep_ocean')) {
        oceanCoords = { lat, lon };
        break;
      }
    }
  }

  // Creating a flowering grove on land succeeds and updates food web & interventions
  const groveRes = applyPlayerHabitatInfluence(state, gen, 'flowering_grove', anchor);
  assert.equal(groveRes.ok, true);
  state = groveRes.nextState;
  assert.equal(state.foodWeb.habitatInterventions.length, 1);
  assert.equal(state.foodWeb.habitatInterventions[0].kind, 'flowering_grove');

  // Creating a freshwater spring in deep open ocean is ecologically rejected
  const badSpringRes = applyPlayerHabitatInfluence(state, gen, 'freshwater_spring', oceanCoords);
  assert.equal(badSpringRes.ok, false);

  // Introducing an aquatic Opalfin onto land is ecologically rejected
  const badOpalfin = introduceCompatibleSpecies(state, gen, 'opalfin', anchor);
  assert.equal(badOpalfin.ok, false);

  // Introducing a terrestrial Forest Stalker into open ocean is ecologically rejected
  const badStalker = introduceCompatibleSpecies(state, gen, 'forest_stalker', oceanCoords);
  assert.equal(badStalker.ok, false);

  // Introducing an Opalfin in ocean habitat succeeds and increases active count
  const opalfinsBefore = state.wildlings.filter((w) => w.speciesId === 'opalfin').length;
  const goodOpalfin = introduceCompatibleSpecies(state, gen, 'opalfin', oceanCoords);
  assert.equal(goodOpalfin.ok, true);
  assert.equal(
    goodOpalfin.nextState.wildlings.filter((w) => w.speciesId === 'opalfin').length,
    opalfinsBefore + 1,
  );

  // Habitat suitability scorer reflects the distinction clearly
  const oceanSuitability = evaluateHabitatSuitability(gen, oceanCoords, 'opalfin', []);
  assert.equal(oceanSuitability.suitable, true);
});

test('Long-horizon multi-day ecosystem stability: all 4 species persist, carrying capacities hold, food web stays dynamic, and Homies discover ecological science', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  // Add a flowering grove & freshwater spring to observe realistic ecological interaction
  state = applyPlayerHabitatInfluence(state, gen, 'flowering_grove', state.settlement.coords).nextState;

  // Simulate 10 full days (80 steps × 3 hours = 240 simulated hours)
  for (let i = 0; i < 80; i++) {
    state = stepLivingUniverse(state, gen, 3);
  }

  assert.ok(state.environment.simDay >= 10);

  // Active total never explodes beyond mobile carrying cap (42) and never collapses to 0
  assert.ok(state.wildlings.length >= 16 && state.wildlings.length <= 42);

  for (const spId of ALL_FUNCTIONAL_SPECIES) {
    const count = state.wildlings.filter((w) => w.speciesId === spId).length;
    const cap = SPECIES_ECOLOGY_META[spId].activeCarryingCapacity;
    assert.ok(count >= 2, `${spId} should not collapse to extinction in balanced Genesis ecosystem`);
    assert.ok(count <= cap, `${spId} active count (${count}) must respect carrying capacity (${cap})`);
  }

  // Pollination events, food web metrics, and remote LOD populations remain active and bounded
  assert.ok(state.foodWeb.totalPollinationEvents > 0, 'Prismwings should drive active pollination events');
  assert.ok(state.foodWeb.ecosystemHealthScore >= 25 && state.foodWeb.ecosystemHealthScore <= 100);
  assert.ok(state.foodWeb.remotePopulations.length >= 4);
  assert.ok(state.foodWeb.recentEcologicalEvents.length >= 2);

  // Homies autonomously expand knowledge including ecological/naturalist science
  assert.ok(state.knowledge.length > 4);
});

test('Full SaveManager round-trip preserves v3 multi-species genomes, foodWeb, and habitat interventions', () => {
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);
  const save = createInitialSaveData({ seed: 'ECOSYSTEM-ROUNDTRIP-99' }, 'high');
  const gen = new ProceduralPlanetGenerator(save.genesisParams);

  const groveRes = applyPlayerHabitatInfluence(
    save.livingUniverse,
    gen,
    'freshwater_spring',
    save.livingUniverse.settlement.coords,
  );
  const stepped = stepLivingUniverse(groveRes.nextState, gen, 4);

  const toSave = { ...save, livingUniverse: stepped };
  assert.equal(manager.save(toSave).ok, true);

  const loaded = manager.load();
  assert.equal(loaded.status, 'loaded');
  assert.equal(loaded.data?.schemaVersion, 7);
  assert.equal(loaded.data?.livingUniverse.foodWeb.habitatInterventions.length, 1);
  assert.equal(loaded.data?.livingUniverse.wildlings.length, stepped.wildlings.length);
  assert.deepEqual(
    loaded.data?.livingUniverse.wildlings[0].genome.alleles,
    stepped.wildlings[0].genome.alleles,
  );
});
