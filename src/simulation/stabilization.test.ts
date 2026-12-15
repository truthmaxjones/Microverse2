import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
} from '../procedural/planetGenerator';
import {
  createInitialLivingUniverse,
  stepLivingUniverse,
} from './livingUniverseEngine';
import { getNavigationWorld } from './navigationWorld';
import { angularDistanceDeg } from './weatherAndSurface';
import {
  SaveManager,
  createInitialSaveData,
  type StorageAdapter,
} from '../persistence/saveManager';

class MemoryStorage implements StorageAdapter {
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

test('Autonomous travel: all 4 species explore meaningful multi-region paths without aimless jitter', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  const startCoords = new Map(state.wildlings.map((w) => [w.id, { ...w.coords }]));
  const totalPathDeg = new Map<string, number>();

  for (let step = 0; step < 80; step++) {
    const prevCoords = new Map(state.wildlings.map((w) => [w.id, { ...w.coords }]));
    state = stepLivingUniverse(state, gen, 0.25, {
      focusCoords: state.settlement.coords,
    });
    for (const w of state.wildlings) {
      const prev = prevCoords.get(w.id);
      if (prev) {
        const d = angularDistanceDeg(prev, w.coords);
        totalPathDeg.set(w.id, (totalPathDeg.get(w.id) ?? 0) + d);
      }
    }
  }

  const bySpecies = new Map<string, { net: number[]; path: number[] }>();
  for (const w of state.wildlings) {
    const s = startCoords.get(w.id);
    if (!s) continue;
    const net = angularDistanceDeg(s, w.coords);
    const path = totalPathDeg.get(w.id) ?? 0;
    const bucket = bySpecies.get(w.speciesId) ?? { net: [], path: [] };
    bucket.net.push(net);
    bucket.path.push(path);
    bySpecies.set(w.speciesId, bucket);
  }

  for (const sp of ['forest_stalker', 'prismwing', 'opalfin', 'dewhopper'] as const) {
    const bucket = bySpecies.get(sp);
    assert.ok(bucket && bucket.net.length > 0, `Expected species ${sp} in simulation`);
    const avgNet = bucket.net.reduce((a, b) => a + b, 0) / bucket.net.length;
    const avgPath = bucket.path.reduce((a, b) => a + b, 0) / bucket.path.length;
    assert.ok(
      avgPath > 12,
      `Expected ${sp} to travel >12 deg total path over 20 sim hours, got ${avgPath.toFixed(2)}`,
    );
    assert.ok(
      avgNet > 3.5,
      `Expected ${sp} to achieve meaningful net displacement >3.5 deg, got ${avgNet.toFixed(2)}`,
    );
  }
});

test('Layered AI priority: urgent survival needs override idle wandering with real ecological destinations', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  const stalker = state.wildlings.find((w) => w.speciesId === 'forest_stalker');
  const hopper = state.wildlings.find((w) => w.speciesId === 'dewhopper');
  assert.ok(stalker && hopper);

  // Force urgent thirst on Stalker and urgent moisture loss on Dewhopper
  // (keep predators outside Dewhopper's immediate threat-evasion radius so Priority 2 survival need is tested cleanly)
  state = {
    ...state,
    wildlings: state.wildlings.map((w) => {
      if (w.id === stalker.id) {
        return {
          ...w,
          needs: { ...w.needs, hydration: 22, hunger: 85, energy: 85 },
          navigation: { ...w.navigation!, destination: null, goalCommitHours: 0 },
        };
      }
      if (w.id === hopper.id) {
        return {
          ...w,
          needs: { ...w.needs, moisture: 22, hydration: 75, hunger: 85, energy: 85 },
          navigation: { ...w.navigation!, destination: null, goalCommitHours: 0 },
        };
      }
      if (w.speciesId === 'forest_stalker' || w.speciesId === 'emerald_runner') {
        const dLat = Math.abs(w.coords.lat - hopper.coords.lat);
        const dLon = Math.abs(w.coords.lon - hopper.coords.lon);
        if (dLat < 16 && dLon < 16) {
          return {
            ...w,
            coords: {
              lat: w.coords.lat,
              lon: ((w.coords.lon + 60 + 180) % 360) - 180,
            },
          };
        }
      }
      return w;
    }),
  };

  // Run 4 steps so even non-focus-adjacent actors execute their LOD update
  let next = state;
  for (let i = 0; i < 4; i++) {
    next = stepLivingUniverse(next, gen, 0.25, {
      focusCoords: stalker.coords,
    });
  }

  const nextStalker = next.wildlings.find((w) => w.id === stalker.id)!;
  const nextHopper = next.wildlings.find((w) => w.id === hopper.id)!;

  assert.equal(nextStalker.currentGoal, 'find_water');
  assert.ok(
    nextStalker.navigation?.destination !== null,
    'Thirsty Forest Stalker should commit to a concrete water destination',
  );
  assert.equal(nextHopper.currentGoal, 'seek_moisture');
  assert.ok(
    nextHopper.navigation?.destination !== null || nextHopper.needs.moisture > 22,
    'Dehydrated Dewhopper should either travel to a wet destination or immediately rehydrate at the shoreline',
  );
});

test('Terrain legality & stuck recovery: Opalfins stay submerged, Stalkers stay on land, stuck actors replan', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);
  const navWorld = getNavigationWorld(gen, state.settlement.coords);
  assert.ok(navWorld.anchors.length > 20, 'Navigation world should cache planetary ecological anchors');

  // Inject an artificial stuck state on the first Forest Stalker
  const firstStalker = state.wildlings.find((w) => w.speciesId === 'forest_stalker')!;
  const stuckDest = { lat: firstStalker.coords.lat + 0.05, lon: firstStalker.coords.lon + 0.05 };
  state = {
    ...state,
    wildlings: state.wildlings.map((w) =>
      w.id === firstStalker.id
        ? {
            ...w,
            navigation: {
              ...w.navigation!,
              destination: stuckDest,
              destinationLabel: 'Blocked Spot',
              stuckTicks: 3,
              lastProgressCoords: { ...w.coords },
            },
          }
        : w,
    ),
  };

  for (let i = 0; i < 30; i++) {
    state = stepLivingUniverse(state, gen, 0.25, {
      focusCoords: firstStalker.coords,
    });

    for (const w of state.wildlings) {
      if (w.speciesId === 'opalfin') {
        const sample = gen.sampleAtLatLon(w.coords.lat, w.coords.lon);
        assert.equal(sample.isLand, false, `Opalfin ${w.name} must remain in open water`);
      }
      if (w.speciesId === 'forest_stalker') {
        const sample = gen.sampleAtLatLon(w.coords.lat, w.coords.lon);
        assert.equal(sample.isLand, true, `Forest Stalker ${w.name} must remain on land`);
      }
    }
  }

  const recovered = state.wildlings.find((w) => w.id === firstStalker.id)!;
  assert.ok(
    (recovered.navigation?.stuckTicks ?? 0) < 3,
    'Stuck Forest Stalker should recover and clear stuckTicks via route replanning',
  );
  assert.notEqual(
    recovered.navigation?.destinationLabel,
    'Blocked Spot',
    'Stuck recovery should replace the blocked destination with an alternative',
  );
});

test('3-Tier simulation LOD scheduling updates nearby/distant/remote tiers cleanly without freezing remote organisms', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  // Focus camera ~44 deg off-center so organisms immediately span nearby, distant, and remote LOD tiers
  const rawLon = state.settlement.coords.lon + 44;
  const focus = {
    lat: state.settlement.coords.lat,
    lon: rawLon > 180 ? rawLon - 360 : rawLon,
  };
  const startCoords = new Map(state.wildlings.map((w) => [w.id, { ...w.coords }]));

  let sawTieredSplit = false;
  for (let step = 0; step < 36; step++) {
    state = stepLivingUniverse(state, gen, 0.25, { focusCoords: focus });
    const tel = state.simTelemetry;
    if (tel && (tel.distantCount > 0 || tel.remoteCount > 0) && tel.nearbyCount > 0) {
      sawTieredSplit = true;
    }
  }

  assert.ok(
    sawTieredSplit,
    'Expected active 3-tier LOD split across nearby and distant/remote Wildlings',
  );

  // Confirm remote/distant Wildlings still accumulated distance and did NOT freeze
  const movedWildlings = state.wildlings.filter((w) => {
    const s = startCoords.get(w.id);
    return s && (w.navigation?.totalDistanceTraveledDeg ?? 0) > 2.0;
  });
  assert.ok(
    movedWildlings.length >= Math.floor(state.wildlings.length * 0.8),
    `Expected >=80% of Wildlings across all LOD tiers to travel meaningfully; got ${movedWildlings.length}/${state.wildlings.length}`,
  );
});

test('Individuality & schedules: Wildlings have distinct schedule phases and natural idle variety', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  const phases = new Set(
    state.wildlings.map((w) => Math.round((w.navigation?.schedulePhaseOffset ?? 0) * 10)),
  );
  assert.ok(
    phases.size >= 6,
    `Expected diverse per-individual schedule phases, got ${phases.size} distinct values`,
  );

  const observedIdles = new Set<string>();
  for (let i = 0; i < 40; i++) {
    state = stepLivingUniverse(state, gen, 0.25, { focusCoords: state.settlement.coords });
    for (const w of state.wildlings) {
      if (w.navigation?.idleBehavior && w.navigation.idleBehavior !== 'none') {
        observedIdles.add(w.navigation.idleBehavior);
      }
    }
  }
  assert.ok(
    observedIdles.size >= 2,
    `Expected multiple natural idle behaviors over time, got [${Array.from(observedIdles).join(', ')}]`,
  );
});

test('Save/load continuity: navigation goals, destinations, waypoints, and travel stats persist cleanly', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager(storage);
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);

  let save = createInitialSaveData(DEFAULT_GENESIS_PARAMS);
  for (let i = 0; i < 16; i++) {
    save = {
      ...save,
      livingUniverse: stepLivingUniverse(save.livingUniverse, gen, 0.25, {
        focusCoords: save.livingUniverse.settlement.coords,
      }),
    };
  }

  const withDest = save.livingUniverse.wildlings.find((w) => w.navigation?.destination !== null);
  assert.ok(withDest, 'Expected at least one Wildling with an active navigation destination');

  const saveRes = manager.save(save);
  assert.equal(saveRes.ok, true);

  const loadRes = manager.load();
  assert.equal(loadRes.status, 'loaded');
  assert.ok(loadRes.data);

  const reloaded = loadRes.data.livingUniverse.wildlings.find((w) => w.id === withDest.id)!;
  assert.ok(reloaded.navigation);
  assert.deepEqual(reloaded.navigation.destination, withDest.navigation!.destination);
  assert.equal(reloaded.navigation.destinationLabel, withDest.navigation!.destinationLabel);
  assert.equal(reloaded.navigation.accumulatedSimHours, 0);
  assert.ok(
    Math.abs(
      reloaded.navigation.totalDistanceTraveledDeg - withDest.navigation!.totalDistanceTraveledDeg,
    ) < 0.01,
  );
});
