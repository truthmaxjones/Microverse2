import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
} from '../procedural/planetGenerator';
import {
  EARTH_REFERENCE_PHYSICS,
  buildPlanetaryAnatomyLayers,
  cameraDistanceToAltitudeKm,
  classifyScaleTier,
  computeOblateRadiusFactor,
  derivePlanetaryPhysicsProfile,
  getPlanetaryTectonicModel,
} from './earthModel';
import {
  buildGlobalEarthGeography,
  computeDayLengthHours,
  computePrevailingWind,
  computeSolarDeclinationDeg,
} from './hydrologyAndClimate';
import {
  MATERIAL_PHYSICS_LIBRARY,
  getGeologicalDepositsForWorld,
} from './resourceGeology';
import {
  createInitialLivingUniverse,
  dispatchDepositSurveyOrExtract,
  setPlanetOverlayPreference,
  stepLivingUniverse,
} from '../simulation/livingUniverseEngine';
import {
  MemoryStorageAdapter,
  SAVE_SCHEMA_VERSION,
  SaveManager,
  createInitialSaveData,
  validateAndMigrateSave,
} from '../persistence/saveManager';

describe('Operation 6 — Earth Realism: Planetary Scale, Anatomy, Geography & Physics', () => {
  it('derives Earth-reference planetary physics and oblate spheroid geometry accurately', () => {
    const physics = derivePlanetaryPhysicsProfile(DEFAULT_GENESIS_PARAMS);
    assert.equal(physics.meanRadiusKm, EARTH_REFERENCE_PHYSICS.meanRadiusKm);
    assert.ok(physics.equatorialRadiusKm > physics.polarRadiusKm);
    assert.ok(Math.abs(physics.flattening - 0.003353) < 0.0002);
    assert.equal(physics.surfaceGravityMs2, 9.81);
    assert.equal(physics.rotationPeriodHours, 24);
    assert.equal(physics.axialTiltDeg, 23.44);

    // Oblate radius factor must bulge at equator (ny=0) and flatten at poles (|ny|=1)
    const eqFactor = computeOblateRadiusFactor(0, physics.flattening);
    const poleFactor = computeOblateRadiusFactor(1, physics.flattening);
    assert.ok(eqFactor > poleFactor, 'Equatorial radius factor must exceed polar factor');

    // Scale tier classification from orbital down to local & underwater
    assert.equal(classifyScaleTier(7.2, physics, false), 'orbital');
    assert.equal(classifyScaleTier(3.4, physics, false), 'regional');
    assert.equal(classifyScaleTier(2.55, physics, false), 'local');
    assert.equal(classifyScaleTier(6.0, physics, true), 'underwater');
    assert.ok(cameraDistanceToAltitudeKm(7.2, physics) > 10000);
    assert.ok(cameraDistanceToAltitudeKm(2.4, physics) < 1000);

    // 8 concentric internal anatomy layers reaching planetary radius
    const layers = buildPlanetaryAnatomyLayers(physics);
    assert.equal(layers.length, 8);
    assert.equal(layers[0].id, 'inner_core');
    assert.equal(layers[0].innerRadiusKm, 0);
    assert.equal(layers[layers.length - 1].outerRadiusKm, physics.meanRadiusKm);
  });

  it('generates deterministic 12-plate tectonics with convergent, divergent, and transform boundaries', () => {
    const modelA = getPlanetaryTectonicModel(
      DEFAULT_GENESIS_PARAMS.planetId,
      DEFAULT_GENESIS_PARAMS.seed,
    );
    const modelB = getPlanetaryTectonicModel(
      DEFAULT_GENESIS_PARAMS.planetId,
      DEFAULT_GENESIS_PARAMS.seed,
    );
    assert.equal(modelA.plates.length, 12);
    assert.equal(modelA.hotspots.length, 4);
    assert.deepEqual(
      modelA.plates.map((p) => p.name),
      modelB.plates.map((p) => p.name),
    );

    const boundaries = new Set<string>();
    const bedrocks = new Set<string>();
    for (let lat = -75; lat <= 75; lat += 10) {
      for (let lon = -170; lon <= 170; lon += 15) {
        const latR = (lat * Math.PI) / 180;
        const lonR = (lon * Math.PI) / 180;
        const sample = modelA.sampleDirection(
          Math.cos(latR) * Math.cos(lonR),
          Math.sin(latR),
          Math.cos(latR) * Math.sin(lonR),
        );
        boundaries.add(sample.boundaryKind);
        bedrocks.add(sample.bedrockType);
      }
    }
    assert.ok(boundaries.has('interior'));
    assert.ok(
      boundaries.has('convergent_orogeny') || boundaries.has('convergent_subduction'),
      'Must have convergent plate boundaries',
    );
    assert.ok(
      boundaries.has('divergent_ridge') || boundaries.has('divergent_rift'),
      'Must have divergent plate boundaries',
    );
    assert.ok(bedrocks.size >= 4, 'Must classify multiple distinct bedrock rock provinces');
  });

  it('routes every named river strictly downhill to an ocean or lake sink without uphill flow', () => {
    const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
    const geoA = buildGlobalEarthGeography(gen);
    const geoB = buildGlobalEarthGeography(gen);

    assert.equal(geoA.rivers.length, geoB.rivers.length);
    assert.ok(geoA.rivers.length >= 4, 'Should generate coherent major river systems');
    assert.ok(geoA.continents.length >= 2, 'Should classify named continents');
    assert.ok(geoA.oceanBasins.length >= 2, 'Should classify named ocean basins');

    for (const river of geoA.rivers) {
      assert.ok(river.nodes.length >= 2, `River ${river.name} should have >=2 nodes`);
      assert.ok(
        river.sinkType === 'ocean_delta' ||
          river.sinkType === 'ocean_estuary' ||
          river.sinkType === 'inland_lake',
      );
      for (let i = 0; i < river.nodes.length - 1; i++) {
        assert.ok(
          river.nodes[i + 1].elevationMeters <= river.nodes[i].elevationMeters,
          `River ${river.name} flowed uphill from ${river.nodes[i].elevationMeters}m to ${river.nodes[i + 1].elevationMeters}m`,
        );
      }
    }
  });

  it('models seasonal solar declination, polar day/night, and three-cell prevailing winds', () => {
    const tilt = 23.44;
    const yearDays = 60;
    const decEquinox = computeSolarDeclinationDeg(1, tilt, yearDays);
    const decSummer = computeSolarDeclinationDeg(16, tilt, yearDays);
    const decWinter = computeSolarDeclinationDeg(46, tilt, yearDays);

    assert.ok(Math.abs(decEquinox) < 0.5);
    assert.ok(decSummer > 22);
    assert.ok(decWinter < -22);

    // At 78°N during Northern summer solstice -> 24h polar day; at 78°S -> 0h polar night
    assert.equal(computeDayLengthHours(78, decSummer, 24), 24);
    assert.equal(computeDayLengthHours(-78, decSummer, 24), 0);
    // At equator, day length stays ~12h year-round
    assert.ok(Math.abs(computeDayLengthHours(0, decSummer, 24) - 12) < 0.2);

    // Hadley trades vs Ferrel westerlies
    const trade = computePrevailingWind(15);
    const westerly = computePrevailingWind(45);
    assert.notEqual(trade.bearingDeg, westerly.bearingDeg);
    assert.ok(westerly.speedKmh > 10);
  });

  it('couples bedrock-provenance deposits, operational material physics, and finite Homie extraction', () => {
    const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
    const initial = createInitialLivingUniverse(gen);
    assert.ok(initial.earthState, 'LivingUniverse must hydrate earthState');
    assert.ok(Object.keys(MATERIAL_PHYSICS_LIBRARY).length >= 10);
    assert.ok(
      initial.materials.some((m) => Boolean(m.physicsSpec && m.physicsSpec.densityKgM3 > 0)),
      'Materials must carry operational MaterialPhysicsSpec',
    );

    const geo = buildGlobalEarthGeography(gen);
    const deposits = getGeologicalDepositsForWorld(
      geo,
      initial.settlement.coords,
      initial.earthState!.discoveredDepositIds,
      initial.earthState!.extractedTonnesByDeposit,
    );
    assert.equal(deposits.length, 11);

    const uncharted = deposits.find((d) => !d.discovered);
    assert.ok(uncharted, 'Should have uncharted geological deposits to survey');

    // Step 1: Survey uncharted deposit (consumes food/water provisions & logs exchange ledger)
    const prevFood = initial.economy.commodities.food.supply;
    const surveyRes = dispatchDepositSurveyOrExtract(initial, gen, uncharted!.id);
    assert.equal(surveyRes.ok, true);
    assert.ok(surveyRes.nextState.earthState!.discoveredDepositIds.includes(uncharted!.id));
    assert.ok(surveyRes.nextState.economy.commodities.food.supply < prevFood);

    // Step 2: Extract finite batch (depletes remainingTonnes, wears tools, increases commodity stock)
    const prevTools = surveyRes.nextState.economy.commodities.crafted_tools.supply;
    const extractRes = dispatchDepositSurveyOrExtract(surveyRes.nextState, gen, uncharted!.id);
    assert.equal(extractRes.ok, true);
    const extractedAmount =
      extractRes.nextState.earthState!.extractedTonnesByDeposit[uncharted!.id] ?? 0;
    assert.ok(extractedAmount > 0, 'Extraction must deplete finite reserve');
    assert.ok(
      extractRes.nextState.economy.commodities.crafted_tools.supply < prevTools,
      'Extraction must incur real tool wear',
    );

    // Step 3: Step living universe and verify aquifer/water cycle stays finite and bounded
    const stepped = stepLivingUniverse(extractRes.nextState, gen, 6);
    assert.ok(stepped.earthState!.havenAquiferPct >= 15 && stepped.earthState!.havenAquiferPct <= 98);
    assert.ok(stepped.earthState!.waterCycle.havenCropSuitabilityPct >= 18);
  });

  it('persists Save Schema v6 round-trip and losslessly migrates v5 saves to v6', () => {
    assert.equal(SAVE_SCHEMA_VERSION, 6);
    const storage = new MemoryStorageAdapter();
    const mgr = new SaveManager(storage);

    const initialSave = createInitialSaveData();
    assert.equal(initialSave.schemaVersion, 6);
    assert.ok(initialSave.livingUniverse.earthState);

    // Toggle overlay preference and verify persistence across Save v6 round-trip
    const gen = new ProceduralPlanetGenerator(initialSave.genesisParams);
    const updatedLu = setPlanetOverlayPreference(initialSave.livingUniverse, gen, 'tectonics');
    const saved = mgr.save({ ...initialSave, livingUniverse: updatedLu });
    assert.equal(saved.ok, true);

    const loaded = mgr.load();
    assert.equal(loaded.status, 'loaded');
    assert.equal(loaded.data?.schemaVersion, 6);
    assert.equal(loaded.data?.livingUniverse.earthState?.activeOverlayMode, 'tectonics');

    // Simulate legacy v5 save (no earthState) and confirm lossless v5 -> v6 migration
    const legacyV5 = {
      ...initialSave,
      schemaVersion: 5,
      livingUniverse: {
        ...initialSave.livingUniverse,
        earthState: undefined,
      },
    };
    const migrated = validateAndMigrateSave(legacyV5);
    assert.equal(migrated.valid, true);
    assert.equal(migrated.migratedFromVersion, 5);
    assert.equal(migrated.data?.schemaVersion, 6);
    assert.equal(migrated.data?.livingUniverse.homies.length, initialSave.livingUniverse.homies.length);
    assert.equal(
      migrated.data?.livingUniverse.wildlings.length,
      initialSave.livingUniverse.wildlings.length,
    );
    assert.ok(migrated.data?.livingUniverse.earthState);
    assert.equal(
      migrated.data?.livingUniverse.earthState?.physicsProfile.meanRadiusKm,
      EARTH_REFERENCE_PHYSICS.meanRadiusKm,
    );
  });
});
