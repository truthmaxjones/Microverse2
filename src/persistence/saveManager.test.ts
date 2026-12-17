import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_SAVE_KEY,
  MemoryStorageAdapter,
  PRIMARY_SAVE_KEY,
  SaveManager,
  createInitialSaveData,
  validateAndMigrateSave,
} from './saveManager';

test('SaveManager persists, loads, and preserves discoveries and graphics presets', () => {
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);

  assert.equal(manager.hasExistingSave(), false);
  assert.equal(manager.load().status, 'empty');

  const initial = createInitialSaveData({ seed: 'GENESIS-TEST-101' }, 'high');
  initial.discoveries.push({
    id: 'REC-001',
    featureId: 'MV-GENESIS-01-TEST-SPIRE_CALDERA',
    slotKey: 'spire_caldera',
    planetId: 'genesis-01',
    seed: 'GENESIS-TEST-101',
    name: 'Aurelia Crown Ridge',
    category: 'geological',
    summary: 'Crystalline mountain spine.',
    fieldNotes: 'Stratified quartz bands.',
    futureEcologyNote: 'High-altitude crags.',
    coords: { lat: 24.5, lon: -42.1 },
    biome: 'alpine_mountain',
    elevationMeters: 4210,
    habitabilityIndex: 58,
    mineralIndex: 82,
    temperatureC: 4.2,
    rarity: 'Rare',
    discoveredAtIso: new Date().toISOString(),
  });

  const saved = manager.save(initial);
  assert.equal(saved.ok, true);
  assert.equal(manager.hasExistingSave(), true);

  const loaded = manager.load();
  assert.equal(loaded.status, 'loaded');
  assert.equal(loaded.data?.genesisParams.seed, 'GENESIS-TEST-101');
  assert.equal(loaded.data?.graphicsPreset, 'high');
  assert.equal(loaded.data?.discoveries.length, 1);
  assert.equal(loaded.data?.discoveries[0].id, 'REC-001');
});

test('SaveManager recovers automatically from backup when primary save is corrupted', () => {
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);

  const save1 = createInitialSaveData({ seed: 'SEED-ALPHA' }, 'medium');
  manager.save(save1);
  const save2 = { ...save1, graphicsPreset: 'ultra' as const };
  manager.save(save2);

  // Corrupt primary save entry
  storage.setItem(PRIMARY_SAVE_KEY, '{corrupted json');
  assert.ok(storage.getItem(BACKUP_SAVE_KEY) !== null);

  const outcome = manager.load();
  assert.equal(outcome.status, 'recovered_backup');
  assert.equal(outcome.data?.genesisParams.seed, 'SEED-ALPHA');
});

test('validateAndMigrateSave rejects unsupported versions and malformed payloads', () => {
  const wrongVersion = validateAndMigrateSave({ schemaVersion: 99, saveId: 'X' });
  assert.equal(wrongVersion.valid, false);

  const missingSeed = validateAndMigrateSave({
    schemaVersion: 1,
    saveId: 'MV-1',
    genesisParams: { planetId: 'genesis-01', seed: '' },
    discoveries: [],
  });
  assert.equal(missingSeed.valid, false);
});

test('SaveManager JSON export and import round-trip cleanly', () => {
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);
  const save = createInitialSaveData({ seed: 'EXPORT-SEED-77', oceanCoverage: 0.12 }, 'low');

  const json = manager.exportJson(save);
  const imported = manager.importJson(json);

  assert.equal(imported.valid, true);
  assert.equal(imported.data?.genesisParams.seed, 'EXPORT-SEED-77');
  assert.equal(imported.data?.genesisParams.oceanCoverage, 0.12);
  assert.equal(imported.data?.graphicsPreset, 'low');
  assert.equal(imported.data?.schemaVersion, 9);
  assert.equal(imported.data?.livingUniverse.wildlings.length, 31);
  assert.equal(
    imported.data?.livingUniverse.wildlings.filter((w) => w.speciesId === 'forest_stalker').length,
    4,
  );
  assert.ok(imported.data?.livingUniverse.foodWeb.ecosystemHealthScore > 0);
});

test('validateAndMigrateSave losslessly upgrades Operation Genesis v1 saves to v3 with multi-species LivingUniverse state', () => {
  const legacyV1 = {
    schemaVersion: 1,
    saveId: 'MV-SAVE-LEGACY-01',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    updatedAtIso: '2026-01-02T00:00:00.000Z',
    activePlanetId: 'genesis-01',
    genesisParams: {
      planetId: 'genesis-01',
      name: 'Genesis',
      seed: 'LEGACY-GENESIS-777',
    },
    discoveries: [
      {
        id: 'REC-LEGACY-1',
        featureId: 'MV-GENESIS-01-LEGACY-1',
        slotKey: 'proto_habitat',
        planetId: 'genesis-01',
        seed: 'LEGACY-GENESIS-777',
        name: 'Emerald Sanctuary Valley',
        category: 'proto_habitat',
        summary: 'Lush cradle valley.',
        fieldNotes: 'High habitability.',
        futureEcologyNote: 'Ideal settlement site.',
        coords: { lat: 12.2, lon: 18.4 },
        biome: 'lush_forest',
        elevationMeters: 410,
        habitabilityIndex: 92,
        mineralIndex: 62,
        temperatureC: 19.5,
        rarity: 'Remarkable',
        discoveredAtIso: '2026-01-02T00:00:00.000Z',
      },
    ],
    graphicsPreset: 'high',
    audio: { muted: true, masterVolume: 0.5, ambienceVolume: 0.4, sfxVolume: 0.6 },
    progress: {
      totalScansCompleted: 4,
      totalRegionsInspected: 12,
      playtimeSeconds: 320,
      lastPlayedAtIso: '2026-01-02T00:00:00.000Z',
    },
  };

  const result = validateAndMigrateSave(legacyV1);
  assert.equal(result.valid, true);
  assert.equal(result.migratedFromVersion, 1);
  assert.equal(result.data?.schemaVersion, 9);
  assert.equal(result.data?.discoveries.length, 1);
  assert.equal(result.data?.discoveries[0].id, 'REC-LEGACY-1');
  assert.equal(result.data?.graphicsPreset, 'high');
  assert.equal(result.data?.audio.muted, true);
  assert.equal(result.data?.livingUniverse.seed, 'LEGACY-GENESIS-777');
  assert.equal(result.data?.livingUniverse.homies.length, 12);
  assert.equal(result.data?.livingUniverse.genealogyArchive?.originalFounderIds.length, 10);
  assert.equal(result.data?.livingUniverse.wildlings.length, 31);
  assert.equal(result.data?.livingUniverse.version, 3);
});

test('validateAndMigrateSave losslessly upgrades Operation 2 v2 saves to v3 while preserving Forest Stalkers and hydrating new species', () => {
  const baseV3 = createInitialSaveData({ seed: 'MIGRATE-V2-SEED' }, 'medium');
  // Simulate an Operation 2 v2 payload with only Forest Stalkers and no foodWeb / v3 genome fields
  const legacyStalkers = baseV3.livingUniverse.wildlings
    .filter((w) => w.speciesId === 'forest_stalker')
    .map((w, idx) => ({
      ...w,
      trustPlayer: idx === 0 ? 88 : w.trustPlayer,
      recentMemories: idx === 0 ? ['Remembered player from Operation 2.'] : w.recentMemories,
      lifeStage: undefined,
      locomotion: undefined,
      reproduction: undefined,
      socialBonds: undefined,
    }));

  const legacyV2 = {
    ...baseV3,
    schemaVersion: 2,
    livingUniverse: {
      ...baseV3.livingUniverse,
      version: 2,
      foodWeb: undefined,
      wildlings: legacyStalkers,
    },
  };

  const migrated = validateAndMigrateSave(legacyV2);
  assert.equal(migrated.valid, true);
  assert.equal(migrated.migratedFromVersion, 2);
  assert.equal(migrated.data?.schemaVersion, 9);

  const lu = migrated.data!.livingUniverse;
  assert.equal(lu.version, 3);
  assert.ok(lu.foodWeb);
  assert.equal(lu.wildlings.length, 31);

  const preservedFirst = lu.wildlings.find((w) => w.id === legacyStalkers[0].id);
  assert.ok(preservedFirst);
  assert.equal(preservedFirst.trustPlayer, 88);
  assert.equal(preservedFirst.recentMemories[0], 'Remembered player from Operation 2.');
  assert.ok(preservedFirst.genome.alleles.length > 0);
  assert.ok(preservedFirst.locomotion.medium === 'land');

  // Verify the 7 newer Operation 3 + Operation 4 species were populated alongside preserved Forest Stalkers
  assert.ok(lu.wildlings.filter((w) => w.speciesId === 'prismwing').length >= 3);
  assert.ok(lu.wildlings.filter((w) => w.speciesId === 'opalfin').length >= 3);
  assert.ok(lu.wildlings.filter((w) => w.speciesId === 'dewhopper').length >= 3);
  assert.ok(lu.wildlings.filter((w) => w.speciesId === 'emerald_runner').length >= 3);
  assert.ok(lu.wildlings.filter((w) => w.speciesId === 'obsidian_shellback').length >= 3);
  assert.ok(lu.wildlings.filter((w) => w.speciesId === 'jewelback').length >= 3);
  assert.ok(lu.wildlings.filter((w) => w.speciesId === 'glimmerdart').length >= 3);
});


