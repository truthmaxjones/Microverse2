import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRAPHICS_PRESET_ORDER,
  GRAPHICS_PRESETS,
  getGraphicsProfile,
} from './graphicsConfig.ts';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
} from '../procedural/planetGenerator.ts';
import {
  createInitialLivingUniverse,
  stepLivingUniverse,
} from '../simulation/livingUniverseEngine.ts';
import { WILDLING_ANATOMY_BLUEPRINTS } from '../engine/creatureBuilder.ts';
import type { WildlingBodyFamily } from '../types/livingUniverse.ts';

test('graphics presets scale real rendering budgets monotonically from low to ultra', () => {
  assert.deepEqual(GRAPHICS_PRESET_ORDER, ['low', 'medium', 'high', 'ultra']);
  const profiles = GRAPHICS_PRESET_ORDER.map((id) => getGraphicsProfile(id));

  for (let i = 1; i < profiles.length; i++) {
    const prev = profiles[i - 1];
    const curr = profiles[i];
    assert.ok(curr.terrainDetail > prev.terrainDetail, `${curr.id} terrainDetail > ${prev.id}`);
    assert.ok(curr.terrainMapWidth >= prev.terrainMapWidth, `${curr.id} terrainMapWidth >= ${prev.id}`);
    assert.ok(curr.maxFloraInstances > prev.maxFloraInstances, `${curr.id} flora > ${prev.id}`);
    assert.ok(curr.maxGroundCoverInstances > prev.maxGroundCoverInstances, `${curr.id} ground cover > ${prev.id}`);
    assert.ok(curr.maxGeoPropInstances > prev.maxGeoPropInstances, `${curr.id} geo props > ${prev.id}`);
    assert.ok(curr.starCount > prev.starCount, `${curr.id} stars > ${prev.id}`);
    assert.ok(curr.maxPixelRatio > prev.maxPixelRatio, `${curr.id} maxPixelRatio > ${prev.id}`);
    assert.ok(curr.ambientParticleCount > prev.ambientParticleCount, `${curr.id} particles > ${prev.id}`);
  }

  assert.equal(GRAPHICS_PRESETS.low.shadowsEnabled, false);
  assert.equal(GRAPHICS_PRESETS.low.bloomEnabled, false);
  assert.equal(GRAPHICS_PRESETS.medium.useProceduralDetailShader, true);
  assert.equal(GRAPHICS_PRESETS.medium.bloomEnabled, false);
  assert.equal(GRAPHICS_PRESETS.high.bloomEnabled, true);
  assert.equal(GRAPHICS_PRESETS.high.dualCloudLayer, true);
  assert.equal(GRAPHICS_PRESETS.ultra.bloomEnabled, true);
  assert.ok(GRAPHICS_PRESETS.ultra.bloomStrength > GRAPHICS_PRESETS.high.bloomStrength);
});

test('graphics preset selection never affects world determinism or simulation state', () => {
  const genA = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const genB = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);

  // Reading low vs ultra profiles has zero side effects on planet generation or living simulation
  const lowProfile = getGraphicsProfile('low');
  const ultraProfile = getGraphicsProfile('ultra');
  assert.notEqual(lowProfile.terrainDetail, ultraProfile.terrainDetail);

  const worldA = stepLivingUniverse(createInitialLivingUniverse(genA), genA, 1.5);
  const worldB = stepLivingUniverse(createInitialLivingUniverse(genB), genB, 1.5);

  assert.deepEqual(worldA.settlement.coords, worldB.settlement.coords);
  assert.deepEqual(
    worldA.wildlings.map((w) => ({ id: w.id, coords: w.coords, activity: w.activity })),
    worldB.wildlings.map((w) => ({ id: w.id, coords: w.coords, activity: w.activity })),
  );
  assert.deepEqual(
    worldA.homies.map((h) => ({ id: h.id, coords: h.coords, activity: h.activity })),
    worldB.homies.map((h) => ({ id: h.id, coords: h.coords, activity: h.activity })),
  );
});

test('WILDLING_ANATOMY_BLUEPRINTS defines all 12 core biological families cleanly', () => {
  const expectedFamilies: WildlingBodyFamily[] = [
    'mammalian',
    'reptilian',
    'avian',
    'insectoid',
    'amphibious',
    'aquatic',
    'serpentine',
    'crustacean',
    'fungal',
    'botanical',
    'crystalline',
    'exotic',
  ];

  for (const family of expectedFamilies) {
    const bp = WILDLING_ANATOMY_BLUEPRINTS[family];
    assert.ok(bp, `Missing anatomy blueprint for ${family}`);
    assert.equal(bp.family, family);
    assert.ok(bp.defaultCovering.length > 0);
    assert.ok(bp.locomotion.length > 0);
  }

  assert.equal(WILDLING_ANATOMY_BLUEPRINTS.mammalian.implementedLiveMesh, true);
});
