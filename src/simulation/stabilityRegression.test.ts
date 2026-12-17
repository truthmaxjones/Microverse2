import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
} from '../procedural/planetGenerator';
import {
  createInitialLivingUniverse,
  setSimulationSpeedAction,
  stepLivingUniverse,
} from './livingUniverseEngine';
import {
  SaveManager,
  createInitialSaveData,
  type StorageAdapter,
} from '../persistence/saveManager';

function findNonFiniteNumbers(value: unknown, path = 'root', out: string[] = []): string[] {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      out.push(`${path}=${String(value)}`);
    }
    return out;
  }
  if (!value || typeof value !== 'object') return out;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      findNonFiniteNumbers(value[i], `${path}[${i}]`, out);
    }
  } else {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      findNonFiniteNumbers(v, `${path}.${k}`, out);
    }
  }
  return out;
}

test('Long-horizon 100x stress simulation stays free of throws and non-finite values', () => {
  const planet = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(planet);
  state = setSimulationSpeedAction(state, 100);

  for (let i = 0; i < 240; i++) {
    state = stepLivingUniverse(state, planet, 1.0, { fastAggregate: true });
  }

  const badNumbers = findNonFiniteNumbers(state);
  assert.deepEqual(badNumbers, [], `Expected zero NaN/Infinity values, found: ${badNumbers.slice(0, 5).join(', ')}`);
  assert.ok(state.homies.length > 0, 'Homies should remain populated');
  assert.ok(state.wildlings.length > 0, 'Wildlings should remain populated');
});

test('Migrated legacy v6 save without Operations 8-15 fields runs cleanly at 50x', () => {
  const planet = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const save = createInitialSaveData(DEFAULT_GENESIS_PARAMS, 'low');
  const legacyPayload = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
  legacyPayload.schemaVersion = 6;
  const legacyLu = legacyPayload.livingUniverse as Record<string, unknown>;
  delete legacyLu.royalDynasty;
  delete legacyLu.genealogyArchive;
  delete legacyLu.constructionProjects;
  delete legacyLu.taxPolicy;
  delete legacyLu.royalTreasury;
  delete legacyLu.kingdomSentiment;
  delete legacyLu.households;
  delete legacyLu.businesses;

  const manager = new SaveManager();
  const imported = manager.importJson(JSON.stringify(legacyPayload));
  assert.equal(imported.valid, true, imported.error);
  assert.ok(imported.data);

  let state = setSimulationSpeedAction(imported.data.livingUniverse, 50);
  for (let i = 0; i < 60; i++) {
    state = stepLivingUniverse(state, planet, 1.0, { fastAggregate: true });
  }

  const badNumbers = findNonFiniteNumbers(state);
  assert.deepEqual(badNumbers, [], `Migrated save produced non-finite numbers: ${badNumbers.slice(0, 5).join(', ')}`);
  assert.equal(state.royalDynasty, undefined, 'Legacy save should not fabricate synthetic royalty');
  assert.ok(state.taxPolicy && state.royalTreasury && state.kingdomSentiment);
});

test('SaveManager gracefully survives tight localStorage quota by evicting backup and compacting logs without losing entities', () => {
  const planet = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const save = createInitialSaveData(DEFAULT_GENESIS_PARAMS, 'medium');
  let state = setSimulationSpeedAction(save.livingUniverse, 100);
  for (let i = 0; i < 180; i++) {
    state = stepLivingUniverse(state, planet, 1.0, { fastAggregate: true });
  }
  save.livingUniverse = state;
  const fullSize = JSON.stringify(save).length;

  // Create a quota-constrained adapter that fits a compacted single snapshot, but NOT full + backup
  const quotaLimit = Math.floor(fullSize * 0.92);
  const store = new Map<string, string>();
  const tightAdapter: StorageAdapter = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      let used = 0;
      for (const [k, v] of store.entries()) {
        if (k !== key) used += v.length;
      }
      if (used + value.length > quotaLimit) {
        throw new Error('QuotaExceededError');
      }
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };

  const manager = new SaveManager(tightAdapter);
  const res = manager.save(save);
  assert.equal(res.ok, true, `Expected quota-resilient save to succeed, got: ${res.error}`);

  const loaded = manager.load();
  assert.equal(loaded.status, 'loaded');
  assert.ok(loaded.data);
  assert.equal(loaded.data.livingUniverse.homies.length, save.livingUniverse.homies.length);
  assert.equal(loaded.data.livingUniverse.wildlings.length, save.livingUniverse.wildlings.length);
});
