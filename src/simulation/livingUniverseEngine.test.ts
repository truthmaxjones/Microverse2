import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GENESIS_PARAMS, ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { generateLivingSurfaceLayout, evaluateRegionalClimate } from './weatherAndSurface';
import { generateStartingRegionCandidates } from '../procedural/startingRegions';
import {
  createInitialLivingUniverse,
  encourageHomieCollaboration,
  executeDirectAllocation,
  interactWithWildling,
  setCivilizationControlMode,
  setGuidancePriority,
  stepLivingUniverse,
} from './livingUniverseEngine';

test('New Game landing candidates are deterministic, habitable land and become the actual settlement and transport site', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const candidatesA = generateStartingRegionCandidates(gen, 6);
  const candidatesB = generateStartingRegionCandidates(new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS), 6);
  assert.ok(candidatesA.length > 0);
  assert.deepEqual(candidatesA, candidatesB);
  for (const candidate of candidatesA) {
    const direction = [
      Math.cos(candidate.coords.lat * Math.PI / 180) * Math.sin(candidate.coords.lon * Math.PI / 180),
      Math.sin(candidate.coords.lat * Math.PI / 180),
      Math.cos(candidate.coords.lat * Math.PI / 180) * Math.cos(candidate.coords.lon * Math.PI / 180),
    ] as const;
    const sample = gen.sampleDirection(...direction);
    assert.equal(sample.isLand, true);
    assert.ok(sample.elevation >= 0.02);
  }
  const chosen = candidatesA[0];
  const world = createInitialLivingUniverse(gen, chosen.coords);
  assert.deepEqual(world.settlement.coords, chosen.coords);
  assert.deepEqual(world.foundingArrival?.coords, chosen.coords);
  assert.equal(world.foundingArrival?.method, 'transport');
});

test('Living surface layout deterministically generates biome-appropriate flora and geological props', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const a = generateLivingSurfaceLayout(gen, 200, 70);
  const b = generateLivingSurfaceLayout(gen, 200, 70);

  assert.ok(a.floraSites.length > 80);
  assert.ok(a.geoProps.length > 15);
  assert.deepEqual(a.floraSites[0], b.floraSites[0]);
  assert.deepEqual(a.geoProps[0], b.geoProps[0]);
});

test('LivingUniverse initializes deterministically with 31 genetically distinct Wildlings across 8 species / 6 families and 6 Homies', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const lu1 = createInitialLivingUniverse(gen);
  const lu2 = createInitialLivingUniverse(gen);

  assert.equal(lu1.wildlings.length, 31);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'forest_stalker').length, 4);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'prismwing').length, 4);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'opalfin').length, 4);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'dewhopper').length, 4);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'emerald_runner').length, 4);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'obsidian_shellback').length, 3);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'jewelback').length, 4);
  assert.equal(lu1.wildlings.filter((w) => w.speciesId === 'glimmerdart').length, 4);
  assert.equal(lu1.homies.length, 12);
  assert.equal(lu1.genealogyArchive?.originalFounderIds.length, 10);
  assert.deepEqual(lu1.wildlings[0].genome, lu2.wildlings[0].genome);

  // Confirm genuine individual anatomical variation across all individuals
  const uniqueGenomeIds = new Set(lu1.wildlings.map((w) => w.genome.genomeId));
  assert.equal(uniqueGenomeIds.size, 31);
  const scaleSpread =
    Math.max(...lu1.wildlings.map((w) => w.genome.bodyScale)) -
    Math.min(...lu1.wildlings.map((w) => w.genome.bodyScale));
  assert.ok(scaleSpread > 0.05);
});

test('Wildling player interactions build trust, restore needs, and record individual memories', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const initial = createInitialLivingUniverse(gen);
  const target = initial.wildlings[1];
  const prevTrust = target.trustPlayer;

  const { nextState, feedback } = interactWithWildling(initial, target.id, 'feed');
  const updated = nextState.wildlings.find((w) => w.id === target.id)!;

  assert.ok(feedback.includes(target.name));
  assert.equal(updated.discoveredByPlayer, true);
  assert.ok(updated.trustPlayer > prevTrust);
  assert.ok(updated.recentMemories[0].includes('provisions'));
  assert.equal(nextState.chronicle[0].category, 'player');
});

test('Homies collaborate to elevate knowledge tiers and synthesize emergent procedural inventions', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  assert.equal(state.inventions.length, 0);
  const { nextState, feedback } = encourageHomieCollaboration(state);
  state = nextState;

  // Initial state holds both kn-stalker-fiber-insulation (Orin) and kn-basalt-heat-retention (Brannik),
  // so collaboration synthesizes the Bio-Insulated Geothermal Boiler directly!
  assert.equal(state.inventions.length, 1);
  assert.equal(state.inventions[0].id, 'inv-insulated-thermal-boiler');
  assert.ok(feedback.includes('Bio-Insulated Geothermal Boiler'));
  assert.ok(state.settlement.energyCapacity > 28);
});

test('Multi-day simulation advances seasons, weather, autonomous discoveries, organizations, and dynamic economy', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);
  const initialFoodPrice = state.economy.commodities.food.currentPrice;

  // Simulate 16 days (enough to advance past Spring into Summer and trigger autonomous discoveries/organizations)
  for (let i = 0; i < 64; i++) {
    state = stepLivingUniverse(state, gen, 6);
  }

  assert.ok(state.environment.simDay >= 16);
  assert.equal(state.environment.season, 'Summer');
  assert.ok(state.knowledge.length > 4, 'Homies should autonomously discover new knowledge');
  assert.ok(state.organizations.length >= 1, 'An autonomous organization should emerge');
  assert.ok(state.spaceProgram.readinessScore > 14, 'Space readiness should advance with research');
  assert.notEqual(state.economy.commodities.food.currentPrice, initialFoodPrice);

  const climate = evaluateRegionalClimate(gen, state.environment, state.settlement.coords);
  assert.ok(Number.isFinite(climate.effectiveTempC));
  assert.ok(climate.vegetationVitality >= 8 && climate.vegetationVitality <= 100);
});

test('Governance control modes, guidance priorities, and direct management allocations mutate economy state', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  state = setCivilizationControlMode(state, 'direct');
  assert.equal(state.economy.controlMode, 'direct');

  state = setGuidancePriority(state, 'science_materials');
  assert.equal(state.economy.guidancePriority, 'science_materials');

  const treasuryBefore = state.economy.communityTreasury;
  const foodBefore = state.economy.commodities.food.supply;
  const res = executeDirectAllocation(state, 'food_water');

  assert.equal(res.nextState.economy.communityTreasury, treasuryBefore - 40);
  assert.ok(res.nextState.economy.commodities.food.supply > foodBefore);
});
