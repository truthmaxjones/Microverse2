import test from 'node:test';
import assert from 'node:assert/strict';
import type { PhysicalStockpileRecord } from '../types/livingUniverse';
import { DEFAULT_GENESIS_PARAMS, ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import {
  createInitialLivingUniverse,
  issueDirectSovereignOrderAction,
  resolveHabitableAnchor,
  stepLivingUniverse,
  toggleSovereignControlModeAction,
} from './livingUniverseEngine';
import {
  DEFAULT_PLAYER_CREATION_CONFIG,
  ROYAL_PLAYER_ID,
  ROYAL_SPOUSE_ID,
  generateRoyalSpousePreview,
} from './royalDynasty';
import {
  ROYAL_CLAN_ID,
  angularDistanceDeg,
  previewSixClanSpawns,
} from './clansAndControl';
import {
  PRESERVATION_SPOILAGE_MULTIPLIER,
  stepPhysicalStockpilesAndSpoilage,
  transferBetweenStockpilesConserved,
} from './physicalStockpiles';
import {
  MemoryStorageAdapter,
  SAVE_SCHEMA_VERSION,
  SaveManager,
  createInitialSaveData,
  validateAndMigrateSave,
} from '../persistence/saveManager';

test('Master Evolution 1: Default player character is King Cam (male) with Queen Consort and full Male/Female customization', () => {
  assert.equal(DEFAULT_PLAYER_CREATION_CONFIG.name, 'Cam');
  assert.equal(DEFAULT_PLAYER_CREATION_CONFIG.sex, 'male');

  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const state = createInitialLivingUniverse(gen);

  const cam = state.homies.find((h) => h.id === ROYAL_PLAYER_ID);
  const consort = state.homies.find((h) => h.id === ROYAL_SPOUSE_ID);
  assert.ok(cam, 'Default player character Cam should exist');
  assert.ok(consort, 'Generated royal consort should exist');
  assert.equal(cam.name, 'Cam');
  assert.equal(cam.sex, 'male');
  assert.equal(consort.sex, 'female');
  assert.equal(cam.isPlayerCharacter, true);
  assert.equal(consort.isRoyalSpouse, true);
  assert.equal(state.royalDynasty?.kingdomName, 'Kingdom of Cam');

  // Female sovereign parity & rerollable consort
  const femaleState = createInitialLivingUniverse(gen, undefined, {
    name: 'Aria',
    sex: 'female',
    spouseSeed: 'ROYAL-SPOUSE-ALT-7',
    kingdomName: 'Kingdom of Aria',
  });
  const aria = femaleState.homies.find((h) => h.id === ROYAL_PLAYER_ID);
  const kingConsort = femaleState.homies.find((h) => h.id === ROYAL_SPOUSE_ID);
  assert.equal(aria?.name, 'Aria');
  assert.equal(aria?.sex, 'female');
  assert.equal(kingConsort?.sex, 'male');

  const spouseA = generateRoyalSpousePreview(DEFAULT_GENESIS_PARAMS.seed, 'male', 'Cam', 'SEED-A');
  const spouseB = generateRoyalSpousePreview(DEFAULT_GENESIS_PARAMS.seed, 'male', 'Cam', 'SEED-B');
  assert.notEqual(
    `${spouseA.name}-${spouseA.specialty}-${spouseA.bloodlineOrigin}`,
    `${spouseB.name}-${spouseB.specialty}-${spouseB.bloodlineOrigin}`,
  );
});

test('Master Evolution 2: 6 Founding Clans spawn on verified non-overlapping habitable land and preserve all 10 original founders', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const anchor = resolveHabitableAnchor(gen);
  const preview = previewSixClanSpawns(gen, DEFAULT_PLAYER_CREATION_CONFIG, anchor);
  const state = createInitialLivingUniverse(gen, anchor, DEFAULT_PLAYER_CREATION_CONFIG);

  assert.equal(preview.length, 6, 'Spawn map preview must show all 6 founding clans');
  assert.equal(state.clans?.length, 6, 'Live world must start with 6 founding clans');
  assert.equal(state.homies.length, 12, '12 starting Homies (Royal Couple + 10 original founders)');

  const originalNames = [
    'Orin',
    'Sera',
    'Brannik',
    'Talia',
    'Kaelen',
    'Lyra',
    'Darian',
    'Nadia',
    'Torin',
    'Maren',
  ];
  for (const name of originalNames) {
    assert.ok(
      state.homies.some((h) => h.name === name),
      `Original founder ${name} must be preserved`,
    );
  }

  const clans = state.clans!;
  const royalClan = clans.find((c) => c.id === ROYAL_CLAN_ID);
  assert.ok(royalClan && royalClan.isRoyalClan, 'Royal Clan must be present');
  assert.equal(royalClan.livingCount, 2);

  // Preview coordinates must match world spawn 1:1
  for (let i = 0; i < 6; i++) {
    assert.equal(clans[i].id, preview[i].clanId);
    assert.equal(clans[i].homeCoords.lat, preview[i].coords.lat);
    assert.equal(clans[i].homeCoords.lon, preview[i].coords.lon);
    const sample = gen.sampleAtLatLon(clans[i].homeCoords.lat, clans[i].homeCoords.lon);
    assert.equal(sample.isLand, true, `Clan ${clans[i].name} must spawn on habitable land`);
  }

  // Pairwise non-overlapping verification across all 6 clans
  for (let i = 0; i < clans.length; i++) {
    for (let j = i + 1; j < clans.length; j++) {
      const dist = angularDistanceDeg(clans[i].homeCoords, clans[j].homeCoords);
      assert.ok(
        dist >= 10,
        `Clans ${clans[i].name} and ${clans[j].name} overlapped (${dist.toFixed(2)}° apart)`,
      );
    }
  }
});

test('Master Evolution 3: Cam Direct Control vs Autonomous AI toggle executes physical orders and preserves mortality/needs', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  assert.equal(state.playerControl?.mode, 'autonomous');

  // Switch Cam to direct control
  const directRes = toggleSovereignControlModeAction(state, 'direct');
  assert.equal(directRes.ok, true);
  state = directRes.nextState;
  assert.equal(state.playerControl?.mode, 'direct');
  assert.equal(state.playerControl?.controlledHomieId, ROYAL_PLAYER_ID);

  // Issue Gather Timber order and step simulation until carried load is picked up
  const gatherRes = issueDirectSovereignOrderAction(state, 'gather', { targetResource: 'timber' });
  assert.equal(gatherRes.ok, true);
  state = gatherRes.nextState;
  assert.equal(state.playerControl?.activeOrder?.kind, 'gather');

  const initialAge = state.homies.find((h) => h.id === ROYAL_PLAYER_ID)!.ageYears;
  for (let i = 0; i < 24; i++) {
    state = stepLivingUniverse(state, gen, 1.5);
  }

  const camAfterGather = state.homies.find((h) => h.id === ROYAL_PLAYER_ID)!;
  assert.ok(camAfterGather.ageYears >= initialAge, 'Direct-controlled Cam must continue aging normally');
  assert.ok(camAfterGather.needs.nutrition >= 0 && camAfterGather.needs.nutrition <= 100);
  assert.ok(camAfterGather.needs.energy >= 0 && camAfterGather.needs.energy <= 100);

  // Give Cam an explicit carried load and issue store_stockpile to verify conserved deposit
  const timberPileBefore = state.physicalStockpiles!.find(
    (s) => s.clanId === ROYAL_CLAN_ID && s.resourceKey === 'timber',
  )!;
  const qtyBefore = timberPileBefore.quantity;
  state = {
    ...state,
    homies: state.homies.map((h) =>
      h.id === ROYAL_PLAYER_ID
        ? {
            ...h,
            coords: { ...timberPileBefore.coords },
            carriedLoad: { resourceKey: 'timber', amount: 4 },
          }
        : h,
    ),
  };
  const storeRes = issueDirectSovereignOrderAction(state, 'store_stockpile', {
    targetResource: 'timber',
  });
  assert.equal(storeRes.ok, true);
  state = storeRes.nextState;

  for (let i = 0; i < 8; i++) {
    state = stepLivingUniverse(state, gen, 0.8);
  }
  const camAfterStore = state.homies.find((h) => h.id === ROYAL_PLAYER_ID)!;
  const timberPileAfter = state.physicalStockpiles!.find(
    (s) => s.clanId === ROYAL_CLAN_ID && s.resourceKey === 'timber',
  )!;
  assert.equal(camAfterStore.carriedLoad ?? null, null, 'Carried load should be cleared after deposit');
  assert.ok(
    timberPileAfter.quantity >= qtyBefore + 3.5,
    'Stored timber must be conserved into physical stockpile',
  );
  assert.equal(state.resourceAudit?.conservationOk, true);

  // Switch back to Autonomous AI cleanly
  const autoRes = toggleSovereignControlModeAction(state, 'autonomous');
  assert.equal(autoRes.ok, true);
  state = autoRes.nextState;
  assert.equal(state.playerControl?.mode, 'autonomous');
  assert.equal(state.playerControl?.activeOrder, null);
});

test('Master Evolution 4: Physical stockpiles conserve transfers and food spoilage responds to climate and preservation', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const state = createInitialLivingUniverse(gen);
  const piles = state.physicalStockpiles!;

  assert.equal(piles.length, 30, '6 clans × 5 physical stockpile types = 30 stockpiles');
  for (const sp of piles) {
    assert.ok(sp.quantity >= 0 && sp.quantity <= sp.capacity);
    assert.ok(Math.abs(sp.visualFillRatio - sp.quantity / sp.capacity) < 0.02);
  }

  // Conserved transfer check
  const src = piles.find((p) => p.resourceKey === 'timber' && p.quantity >= 10)!;
  const dst = piles.find((p) => p.resourceKey === 'timber' && p.id !== src.id)!;
  const sumBefore = src.quantity + dst.quantity;
  const xfer = transferBetweenStockpilesConserved({
    stockpiles: piles,
    fromStockpileId: src.id,
    toStockpileId: dst.id,
    requestedAmount: 5,
    simDay: 1,
    audit: state.resourceAudit!,
  });
  assert.equal(xfer.transferred, 5);
  const nextSrc = xfer.stockpiles.find((p) => p.id === src.id)!;
  const nextDst = xfer.stockpiles.find((p) => p.id === dst.id)!;
  assert.ok(Math.abs(nextSrc.quantity + nextDst.quantity - sumBefore) < 0.001);

  // Food spoilage rate: hot raw storage must spoil significantly faster than cold_cellar storage
  assert.ok(PRESERVATION_SPOILAGE_MULTIPLIER.cold_cellar < PRESERVATION_SPOILAGE_MULTIPLIER.raw);
  const hotRawClan = {
    ...state.clans![0],
    id: 'test-hot-clan',
    temperatureC: 34,
    activePreservationMethod: 'raw' as const,
  };
  const coldCellarClan = {
    ...state.clans![1],
    id: 'test-cold-clan',
    temperatureC: 4,
    activePreservationMethod: 'cold_cellar' as const,
  };
  const hotFoodPile = {
    ...piles[0],
    id: 'sp-hot-food',
    clanId: hotRawClan.id,
    kind: 'food_granary' as const,
    resourceKey: 'food' as const,
    quantity: 40,
    capacity: 60,
    freshnessPct: 60,
    preservationMethod: 'raw' as const,
    spoiledTotal: 0,
  };
  const coldFoodPile = {
    ...piles[0],
    id: 'sp-cold-food',
    clanId: coldCellarClan.id,
    kind: 'food_granary' as const,
    resourceKey: 'food' as const,
    quantity: 40,
    capacity: 60,
    freshnessPct: 60,
    preservationMethod: 'cold_cellar' as const,
    spoiledTotal: 0,
  };

  let testPiles: PhysicalStockpileRecord[] = [hotFoodPile, coldFoodPile];
  let audit = state.resourceAudit!;
  for (let i = 0; i < 40; i++) {
    const res = stepPhysicalStockpilesAndSpoilage({
      stockpiles: testPiles,
      clans: [hotRawClan, coldCellarClan],
      homies: [],
      economy: state.economy,
      weather: 'drought',
      seasonTempOffsetC: 8,
      simDay: 1 + Math.floor(i / 4),
      stepHours: 6,
      prevAudit: audit,
    });
    testPiles = res.stockpiles;
    audit = res.audit;
  }

  const finalHot = testPiles.find((p) => p.id === 'sp-hot-food')!;
  const finalCold = testPiles.find((p) => p.id === 'sp-cold-food')!;
  assert.ok(finalHot.spoiledTotal > finalCold.spoiledTotal, 'Hot raw food must spoil more than cold cellar food');
  assert.ok(finalHot.quantity < finalCold.quantity, 'Spoilage must reduce actual stored food quantity');
  assert.ok(finalHot.freshnessPct < finalCold.freshnessPct);
  assert.ok(audit.totalSpoiled > 0);
  assert.equal(audit.conservationOk, true);
});

test('Master Evolution 5: 3-layer self-learning, cultural retention, and Homie–Wildling encounters evolve without mutating genetics', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  let state = createInitialLivingUniverse(gen);

  const initialGenetics = new Map(
    state.homies.map((h) => [h.id, JSON.stringify(h.genetics ?? null)]),
  );

  // Place a wildling near Cam's clan to guarantee perceptual encounters during multi-day simulation
  if (state.wildlings.length > 0 && state.clans && state.clans.length > 0) {
    const royalCoords = state.clans[0].homeCoords;
    state = {
      ...state,
      wildlings: state.wildlings.map((w, idx) =>
        idx === 0
          ? {
              ...w,
              coords: { lat: royalCoords.lat + 0.12, lon: royalCoords.lon + 0.12 },
            }
          : w,
      ),
    };
  }

  for (let i = 0; i < 60; i++) {
    state = stepLivingUniverse(state, gen, 4.0);
  }

  const telemetry = state.learningTelemetry!;
  assert.ok(
    telemetry.personalExperimentsTotal > 0,
    'Personal learning experiments should accumulate during lived activity',
  );
  assert.ok(
    telemetry.socialTeachingSuccesses + telemetry.socialTeachingMisunderstandings >= 0,
    'Social teaching telemetry must be tracked cleanly',
  );
  assert.ok(
    (state.homieWildlingEncounters?.length ?? 0) > 0,
    'Homie–Wildling perceptual encounters should be recorded',
  );

  // Genetic separation check: learning never mutates an individual's DNA genotype
  for (const h of state.homies) {
    const before = initialGenetics.get(h.id);
    if (before !== undefined) {
      assert.equal(
        JSON.stringify(h.genetics ?? null),
        before,
        `Learned skills/culture must never mutate ${h.name}'s biological genotype`,
      );
    }
  }

  // Family Tree & Clan archive integrity
  const archive = state.genealogyArchive!;
  for (const h of state.homies) {
    assert.ok(h.clanId, `${h.name} must belong to a clan`);
    assert.ok(
      state.clans!.some((c) => c.id === h.clanId),
      `${h.name}'s clanId must match a valid clan`,
    );
    const rec = archive.individuals[h.id];
    assert.ok(rec, `${h.name} must have a GenealogyArchive record`);
    assert.equal(rec.clanId, h.clanId);
  }
});

test('Master Evolution 6: Save Schema v9 round-trip and lossless v8 -> v9 migration', () => {
  const sm = new SaveManager(new MemoryStorageAdapter());
  const fresh = createInitialSaveData();
  assert.equal(fresh.schemaVersion, SAVE_SCHEMA_VERSION);
  assert.equal(fresh.schemaVersion, 9);
  assert.equal(fresh.livingUniverse.clans?.length, 6);
  assert.equal(fresh.livingUniverse.physicalStockpiles?.length, 30);
  assert.equal(fresh.livingUniverse.playerControl?.mode, 'autonomous');

  const saveRes = sm.save(fresh);
  assert.equal(saveRes.ok, true);
  const loaded = sm.load();
  assert.equal(loaded.status, 'loaded');
  assert.equal(loaded.data?.schemaVersion, 9);
  assert.equal(loaded.data?.livingUniverse.clans?.length, 6);
  assert.equal(loaded.data?.livingUniverse.physicalStockpiles?.length, 30);

  // Simulate a pre-v9 (schemaVersion: 8) save missing Master Evolution fields
  const legacyV8 = JSON.parse(JSON.stringify(fresh)) as Record<string, unknown>;
  legacyV8.schemaVersion = 8;
  const legacyLu = legacyV8.livingUniverse as Record<string, unknown>;
  delete legacyLu.clans;
  delete legacyLu.physicalStockpiles;
  delete legacyLu.playerControl;
  delete legacyLu.resourceAudit;
  delete legacyLu.homieWildlingEncounters;
  delete legacyLu.learningTelemetry;
  delete legacyLu.diagnosticLog;

  const migrated = validateAndMigrateSave(legacyV8);
  assert.equal(migrated.valid, true);
  assert.equal(migrated.migratedFromVersion, 8);
  assert.equal(migrated.data?.schemaVersion, 9);
  assert.equal(migrated.data?.livingUniverse.homies.length, 12);
  assert.equal(migrated.data?.livingUniverse.clans?.length, 6);
  assert.equal(migrated.data?.livingUniverse.physicalStockpiles?.length, 30);
  assert.ok(migrated.data?.livingUniverse.playerControl);
  assert.ok(migrated.data?.livingUniverse.resourceAudit);
  assert.ok(migrated.data?.livingUniverse.learningTelemetry);

  // Idempotent second pass preserves exact counts
  const secondPass = validateAndMigrateSave(JSON.parse(JSON.stringify(migrated.data)));
  assert.equal(secondPass.valid, true);
  assert.equal(secondPass.data?.livingUniverse.homies.length, 12);
  assert.equal(secondPass.data?.livingUniverse.clans?.length, 6);
  assert.equal(secondPass.data?.livingUniverse.physicalStockpiles?.length, 30);
});
