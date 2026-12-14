import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
  directionToLatLon,
  latLonToDirection,
} from './planetGenerator';

test('ProceduralPlanetGenerator produces identical terrain and features for the same seed', () => {
  const genA = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const genB = new ProceduralPlanetGenerator({ ...DEFAULT_GENESIS_PARAMS });

  const sampleA = genA.sampleDirection(0.42, 0.31, -0.85);
  const sampleB = genB.sampleDirection(0.42, 0.31, -0.85);

  assert.equal(sampleA.elevation, sampleB.elevation);
  assert.equal(sampleA.biome, sampleB.biome);
  assert.equal(sampleA.moisture, sampleB.moisture);
  assert.equal(sampleA.habitabilityIndex, sampleB.habitabilityIndex);
  assert.deepEqual(sampleA.color, sampleB.color);

  const featuresA = genA.generateDiscoverableFeatures();
  const featuresB = genB.generateDiscoverableFeatures();

  assert.equal(featuresA.length, 8);
  assert.deepEqual(
    featuresA.map((f) => f.id),
    featuresB.map((f) => f.id),
  );
  assert.deepEqual(
    featuresA.map((f) => f.coords),
    featuresB.map((f) => f.coords),
  );
});

test('Different seeds generate distinct geography and unique persistent feature IDs', () => {
  const genA = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const genB = new ProceduralPlanetGenerator({
    ...DEFAULT_GENESIS_PARAMS,
    seed: 'GENESIS-ALT-9091',
  });

  const sampleA = genA.sampleDirection(0.35, 0.25, 0.9);
  const sampleB = genB.sampleDirection(0.35, 0.25, 0.9);
  assert.notEqual(sampleA.elevation, sampleB.elevation);

  const featuresA = genA.generateDiscoverableFeatures();
  const featuresB = genB.generateDiscoverableFeatures();
  assert.notEqual(featuresA[0].id, featuresB[0].id);
});

test('Genesis default parameters produce balanced continents and oceans with varied biomes', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const metrics = gen.computePlanetaryMetrics();

  assert.ok(metrics.landPercent >= 20 && metrics.landPercent <= 78, `landPercent=${metrics.landPercent}`);
  assert.equal(metrics.landPercent + metrics.oceanPercent, 100);
  assert.ok(metrics.avgHabitability >= 35 && metrics.avgHabitability <= 90);

  const features = gen.generateDiscoverableFeatures();
  const uniqueIds = new Set(features.map((f) => f.id));
  assert.equal(uniqueIds.size, features.length);
  assert.ok(features.every((f) => f.elevationMeters > -7000 && f.elevationMeters < 9000));
});

test('latLonToDirection and directionToLatLon round-trip accurately', () => {
  const cases = [
    { lat: 0, lon: 0 },
    { lat: 41.25, lon: -73.5 },
    { lat: -62.4, lon: 142.8 },
  ];

  for (const c of cases) {
    const dir = latLonToDirection(c.lat, c.lon);
    const out = directionToLatLon(dir[0], dir[1], dir[2]);
    assert.ok(Math.abs(out.lat - c.lat) < 0.05, `lat mismatch: ${out.lat} vs ${c.lat}`);
    assert.ok(Math.abs(out.lon - c.lon) < 0.05, `lon mismatch: ${out.lon} vs ${c.lon}`);
  }
});

test('findNearbyFeature locates a feature near its exact direction and returns null far away', () => {
  const gen = new ProceduralPlanetGenerator(DEFAULT_GENESIS_PARAMS);
  const features = gen.generateDiscoverableFeatures();
  const target = features[0];

  const found = gen.findNearbyFeature(target.direction, 0.2);
  assert.ok(found);
  assert.equal(found.id, target.id);

  // Opposite side of the planet should not match this feature
  const antipode: [number, number, number] = [
    -target.direction[0],
    -target.direction[1],
    -target.direction[2],
  ];
  const opposite = gen.findNearbyFeature(antipode, 0.02);
  if (opposite) {
    assert.notEqual(opposite.id, target.id);
  }
});
