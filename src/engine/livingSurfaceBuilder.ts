import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GeoCoordinates } from '../types/game';
import type {
  ClanRecord,
  ConstructionProjectRecord,
  HabitatIntervention,
  HabitatSculptEdit,
  LivingUniverseState,
  PhysicalStockpileRecord,
  RegionalCommunityRecord,
  WeatherCell,
  WildlingIndividual,
} from '../types/livingUniverse';
import type { GraphicsQualityProfile } from '../systems/graphicsConfig';
import { ProceduralPlanetGenerator, latLonToDirection } from '../procedural/planetGenerator';
import { createSeededRng } from '../procedural/noise';
import { generateLivingSurfaceLayout } from '../simulation/weatherAndSurface';
import { computeOblateBaseRadius, computeTerrainRadialOffset } from './planetMeshBuilder';
import {
  createMicroverseMaterialLibrary,
  type MicroverseMaterialLibrary,
} from './materialLibrary';
import {
  animateWildlingRig,
  buildWildlingRig,
  type UnifiedWildlingRig,
} from './creatureBuilder';
import {
  animateHomie,
  buildDetailedVerdantHaven,
  buildIndividualHomie,
  type HomieRigHandles,
  type SettlementVisualHandles,
} from './homieBuilder';
import {
  batchRigidHierarchy,
  batchStaticArchitecture,
  buildSingleDrawActorLodMesh,
} from './meshBatching';

interface WildlingLodEntry {
  articulatedChildren: THREE.Object3D[];
  lodProxy: THREE.Mesh | null;
}

function batchAndBuildWildlingLod(
  rig: UnifiedWildlingRig,
  disposables: Array<{ dispose: () => void }>,
): WildlingLodEntry {
  const skip = new Set<THREE.Object3D>([rig.hitTarget]);
  if (rig.kind === 'prismwing') {
    skip.add(rig.shadowDisc);
    skip.add(rig.ring);
  } else if (rig.kind === 'opalfin') {
    skip.add(rig.dorsalFin);
  } else if (rig.kind === 'dewhopper') {
    skip.add(rig.shadowDisc);
    skip.add(rig.throatSac);
  } else if (
    rig.kind === 'emerald_runner' ||
    rig.kind === 'obsidian_shellback' ||
    rig.kind === 'jewelback' ||
    rig.kind === 'glimmerdart'
  ) {
    skip.add(rig.shadowDisc);
  }
  batchRigidHierarchy(rig.group, skip, disposables);
  const articulatedChildren = rig.group.children.filter((c) => c !== rig.hitTarget);
  const lodProxy = buildSingleDrawActorLodMesh(rig.group, skip, disposables);
  if (lodProxy) {
    lodProxy.visible = false;
    rig.group.add(lodProxy);
  }
  return { articulatedChildren, lodProxy };
}

export interface LivingActorSelection {
  entityType: 'wildling' | 'homie' | 'settlement' | 'transport';
  entityId: string;
}

export interface VisualActorMotionState {
  lastLat: number;
  lastLon: number;
  lastAlt: number;
  targetDir: THREE.Vector3;
  currentDir: THREE.Vector3;
  targetSurfaceRadius: number;
  currentRadius: number;
  currentForward: THREE.Vector3;
  desiredForward: THREE.Vector3;
  speedNorm: number;
  turnRate: number;
  initialized: boolean;
}

export interface LivingWorldSyncMetrics {
  activeAnimations: number;
  visibleActors: number;
  activeParticles: number;
}

export interface LivingWorldBuildArtifacts {
  rootGroup: THREE.Group;
  groundCoverGroup: THREE.Group;
  ambientParticles: THREE.Points | null;
  ambientParticleMat: THREE.PointsMaterial | null;
  ambientParticleCount: number;
  weatherGroup: THREE.Group;
  weatherVisuals: Map<
    string,
    {
      group: THREE.Group;
      swirlMesh: THREE.Mesh;
      swirlMat: THREE.MeshBasicMaterial;
      rainLines: THREE.LineSegments;
      rainMat: THREE.LineBasicMaterial;
    }
  >;
  wildlingRigs: Map<string, UnifiedWildlingRig>;
  wildlingLodEntries: Map<string, WildlingLodEntry>;
  homieRigs: Map<string, HomieRigHandles>;
  actorMotionCache: Map<string, VisualActorMotionState>;
  syncFrameCounter: number;
  habitatGroup: THREE.Group;
  habitatProps: Map<string, THREE.Group>;
  sculptGroup: THREE.Group;
  sculptProps: Map<string, THREE.Group>;
  regionalCampsGroup: THREE.Group;
  constructionGroup: THREE.Group;
  constructionProps: Map<string, { group: THREE.Group; stage: string }>;
  stockpilesGroup: THREE.Group;
  stockpileProps: Map<string, { group: THREE.Group; fillNode: THREE.Object3D; lastRatio: number }>;
  settlementHandles: SettlementVisualHandles;
  settlementDir: THREE.Vector3;
  materialLibrary: MicroverseMaterialLibrary;
  actorHitTargets: THREE.Object3D[];
  actorDisposables: Map<string, Array<{ dispose: () => void }>>;
  disposables: Array<{ dispose: () => void }>;
}

const _up = new THREE.Vector3(0, 1, 0);
const _altNorth = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _basisMat = new THREE.Matrix4();
const _color = new THREE.Color();
const _north = new THREE.Vector3();
const _east = new THREE.Vector3();
const _right = new THREE.Vector3();
const _tangentDelta = new THREE.Vector3();
const _crossTmp = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();

const _weatherStormColor = new THREE.Color('#93c5fd');
const _weatherRainColor = new THREE.Color('#bfdbfe');
const _weatherDroughtColor = new THREE.Color('#fcd34d');
const _weatherClearColor = new THREE.Color('#e2e8f0');

export function getTerrainSurfaceRadius(
  generator: ProceduralPlanetGenerator,
  dx: number,
  dy: number,
  dz: number,
): { radius: number; isLand: boolean } {
  const sample = generator.sampleDirection(dx, dy, dz);
  const flattening = generator.getPhysicsProfile().flattening;
  const r = computeOblateBaseRadius(sample.ny, generator.params, flattening);
  const offset = sample.isLand ? computeTerrainRadialOffset(sample, generator.params) : 0.004;
  return { radius: r + offset, isLand: sample.isLand };
}

function headingToTangentForward(
  surfaceUp: THREE.Vector3,
  headingRad: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  // Project planetary North (0,1,0) onto tangent plane perpendicular to surfaceUp
  const ref = Math.abs(surfaceUp.y) < 0.985 ? _up : _altNorth;
  _north.copy(ref).addScaledVector(surfaceUp, -ref.dot(surfaceUp)).normalize();
  // East = cross(up, north) -> verify: at (0,0,1) with north=(0,1,0), up x north = (-1,0,0), north x up = (1,0,0)
  _east.crossVectors(_north, surfaceUp).normalize();
  out
    .copy(_north)
    .multiplyScalar(Math.cos(headingRad))
    .addScaledVector(_east, Math.sin(headingRad));
  if (out.lengthSq() < 1e-8) {
    out.copy(_north);
  } else {
    out.normalize();
  }
  return out;
}

function orientOnPlanet(
  target: THREE.Object3D,
  generator: ProceduralPlanetGenerator,
  coords: GeoCoordinates,
  headingRad: number,
  extraAltitude = 0,
): void {
  const d = latLonToDirection(coords.lat, coords.lon);
  _dir.set(d[0], d[1], d[2]).normalize();
  const surf = getTerrainSurfaceRadius(generator, _dir.x, _dir.y, _dir.z);
  _targetPos.copy(_dir).multiplyScalar(surf.radius + extraAltitude);
  headingToTangentForward(_dir, headingRad, _tangentDelta);
  _right.crossVectors(_dir, _tangentDelta).normalize();
  _basisMat.makeBasis(_right, _dir, _tangentDelta);
  _targetQuat.setFromRotationMatrix(_basisMat);
  target.position.copy(_targetPos);
  target.quaternion.copy(_targetQuat);
}

function createActorMotionState(): VisualActorMotionState {
  return {
    lastLat: Number.NaN,
    lastLon: Number.NaN,
    lastAlt: 0,
    targetDir: new THREE.Vector3(0, 1, 0),
    currentDir: new THREE.Vector3(0, 1, 0),
    targetSurfaceRadius: 2.0,
    currentRadius: 2.0,
    currentForward: new THREE.Vector3(0, 0, 1),
    desiredForward: new THREE.Vector3(0, 0, 1),
    speedNorm: 0,
    turnRate: 0,
    initialized: false,
  };
}

/**
 * Allocation-free cached actor transform interpolator:
 * Only samples expensive planetary FBM terrain height when (lat, lon) actually changes (1Hz),
 * glides smoothly across the sphere surface between sim steps, and steers heading smoothly
 * along the true tangent travel direction with bounded turn rate and banking signal.
 */
function syncCachedActorTransform(
  cache: Map<string, VisualActorMotionState>,
  cacheKey: string,
  target: THREE.Object3D,
  generator: ProceduralPlanetGenerator,
  coords: GeoCoordinates,
  headingRad: number,
  extraAltitude: number,
  dt: number,
  fixedRadiusOverride?: number,
): VisualActorMotionState {
  let state = cache.get(cacheKey);
  if (!state) {
    state = createActorMotionState();
    cache.set(cacheKey, state);
  }

  const coordsChanged =
    !state.initialized ||
    Math.abs(coords.lat - state.lastLat) > 1e-5 ||
    Math.abs(coords.lon - state.lastLon) > 1e-5;

  if (coordsChanged) {
    const d = latLonToDirection(coords.lat, coords.lon);
    state.targetDir.set(d[0], d[1], d[2]).normalize();
    if (fixedRadiusOverride !== undefined) {
      state.targetSurfaceRadius = fixedRadiusOverride;
    } else {
      const surf = getTerrainSurfaceRadius(
        generator,
        state.targetDir.x,
        state.targetDir.y,
        state.targetDir.z,
      );
      state.targetSurfaceRadius = surf.radius;
    }
    state.lastLat = coords.lat;
    state.lastLon = coords.lon;

    if (!state.initialized) {
      state.currentDir.copy(state.targetDir);
      state.currentRadius = state.targetSurfaceRadius + extraAltitude;
      state.lastAlt = extraAltitude;
      headingToTangentForward(state.currentDir, headingRad, state.currentForward);
      state.desiredForward.copy(state.currentForward);
      state.initialized = true;
    }
  }

  const safeDt = Math.max(0.004, Math.min(dt, 0.1));
  const posAlpha = 1 - Math.exp(-3.8 * safeDt);
  const altAlpha = 1 - Math.exp(-5.0 * safeDt);

  // Measure tangent displacement toward targetDir to drive real travel speed & forward alignment
  _tangentDelta.copy(state.targetDir).sub(state.currentDir);
  _tangentDelta.addScaledVector(state.currentDir, -_tangentDelta.dot(state.currentDir));
  const distToTarget = _tangentDelta.length();

  if (distToTarget > 0.00018) {
    state.desiredForward.copy(_tangentDelta).multiplyScalar(1 / distToTarget);
  } else {
    headingToTangentForward(state.currentDir, headingRad, state.desiredForward);
  }

  // Smooth speedNorm (0..1) reflecting actual visual travel velocity across the surface
  const instantSpeedNorm = THREE.MathUtils.clamp(distToTarget / 0.022, 0, 1);
  const speedAlpha = 1 - Math.exp(-6.0 * safeDt);
  state.speedNorm += (instantSpeedNorm - state.speedNorm) * speedAlpha;

  // Glide smoothly along the unit sphere and altitude
  if (distToTarget > 1e-6) {
    state.currentDir.lerp(state.targetDir, posAlpha).normalize();
  }
  const targetTotalRadius = state.targetSurfaceRadius + extraAltitude;
  state.currentRadius += (targetTotalRadius - state.currentRadius) * altAlpha;

  // Re-project currentForward and desiredForward onto current tangent plane
  state.currentForward
    .addScaledVector(state.currentDir, -state.currentForward.dot(state.currentDir));
  if (state.currentForward.lengthSq() < 1e-8) {
    headingToTangentForward(state.currentDir, headingRad, state.currentForward);
  } else {
    state.currentForward.normalize();
  }

  state.desiredForward
    .addScaledVector(state.currentDir, -state.desiredForward.dot(state.currentDir));
  if (state.desiredForward.lengthSq() < 1e-8) {
    state.desiredForward.copy(state.currentForward);
  } else {
    state.desiredForward.normalize();
  }

  // Signed turning angle around surface normal for smooth angular-velocity steering & banking
  const dotFwd = THREE.MathUtils.clamp(state.currentForward.dot(state.desiredForward), -1, 1);
  _crossTmp.crossVectors(state.currentForward, state.desiredForward);
  const sinAngle = _crossTmp.dot(state.currentDir);
  const signedAngle = Math.atan2(sinAngle, dotFwd);
  const maxTurnStep = 3.4 * safeDt;
  const appliedTurn = THREE.MathUtils.clamp(signedAngle * 0.45, -maxTurnStep, maxTurnStep);

  if (Math.abs(appliedTurn) > 1e-5) {
    _yawQuat.setFromAxisAngle(state.currentDir, appliedTurn);
    state.currentForward.applyQuaternion(_yawQuat).normalize();
  }

  const instantTurnRate = THREE.MathUtils.clamp(signedAngle / 0.85, -1, 1);
  state.turnRate += (instantTurnRate - state.turnRate) * (1 - Math.exp(-7.0 * safeDt));

  // Build exact right-handed tangent frame: Y = outward normal, Z = forward, X = Y x Z
  _right.crossVectors(state.currentDir, state.currentForward).normalize();
  _basisMat.makeBasis(_right, state.currentDir, state.currentForward);
  _targetQuat.setFromRotationMatrix(_basisMat);

  target.position.copy(state.currentDir).multiplyScalar(state.currentRadius);
  target.quaternion.copy(_targetQuat);
  return state;
}

function computeWildlingAltitudeOffset(wildling: WildlingIndividual): number {
  if (wildling.speciesId === 'opalfin') {
    // Strictly submerged in the upper translucent ocean column beneath the wave surface
    return -0.0022;
  }
  if (wildling.speciesId === 'prismwing') {
    return 0.001 + Math.max(0, wildling.locomotion.altitudeOffset);
  }
  if (wildling.speciesId === 'glimmerdart') {
    return 0.001 + Math.max(0, wildling.locomotion.altitudeOffset);
  }
  if (wildling.speciesId === 'dewhopper') {
    return wildling.locomotion.medium === 'water' ? -0.0018 : 0.001;
  }
  if (wildling.speciesId === 'emerald_runner' && wildling.activity === 'climbing') {
    return 0.0045;
  }
  return 0.001;
}

function buildHabitatInterventionProp(
  intervention: HabitatIntervention,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = `habitat-${intervention.id}`;

  if (intervention.kind === 'freshwater_spring') {
    const poolGeo = new THREE.CylinderGeometry(0.052, 0.056, 0.007, 18);
    const rimGeo = new THREE.TorusGeometry(0.055, 0.009, 7, 18);
    rimGeo.rotateX(Math.PI / 2);
    const pool = new THREE.Mesh(poolGeo, matLib.materials.oasis_water);
    pool.position.y = 0.004;
    const rim = new THREE.Mesh(rimGeo, matLib.materials.limestone);
    rim.position.y = 0.005;
    grp.add(pool, rim);
    disposables.push(poolGeo, rimGeo);
  } else if (intervention.kind === 'flowering_grove') {
    const { trunkGeo, canopyGeo } = createBroadleafTreeGeometries();
    const blossomGeo = new THREE.OctahedronGeometry(0.006, 0);
    const offsets: Array<[number, number, number]> = [
      [0, 0, 0],
      [0.032, 0.02, 0.85],
      [-0.03, 0.018, 0.78],
      [0.008, -0.032, 0.9],
    ];
    for (const [ox, oz, sc] of offsets) {
      const s = sc === 0 ? 1.15 : sc;
      const trunk = new THREE.Mesh(trunkGeo, matLib.materials.bark);
      const canopy = new THREE.Mesh(canopyGeo, matLib.materials.foliage_broadleaf);
      const bloom = new THREE.Mesh(blossomGeo, matLib.materials.foliage_flower);
      trunk.position.set(ox, -0.002, oz);
      canopy.position.set(ox, -0.002, oz);
      trunk.scale.setScalar(s);
      canopy.scale.setScalar(s);
      bloom.position.set(ox, 0.068 * s, oz);
      grp.add(trunk, canopy, bloom);
    }
    disposables.push(trunkGeo, canopyGeo, blossomGeo);
  } else if (intervention.kind === 'habitat_shelter') {
    const archGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.056, 10, 1, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    const roof = new THREE.Mesh(archGeo, matLib.materials.bark);
    roof.position.y = 0.004;
    const stoneBaseGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.008, 12);
    const base = new THREE.Mesh(stoneBaseGeo, matLib.materials.basalt);
    base.position.y = 0.003;
    grp.add(base, roof);
    disposables.push(archGeo, stoneBaseGeo);
  } else {
    // sanctuary_zone
    const ringGeo = new THREE.RingGeometry(0.064, 0.074, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.004;
    grp.add(ring);
    const cairnGeo = new THREE.CylinderGeometry(0.006, 0.01, 0.032, 6);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const cairn = new THREE.Mesh(cairnGeo, matLib.materials.granite);
      cairn.position.set(Math.cos(a) * 0.066, 0.015, Math.sin(a) * 0.066);
      grp.add(cairn);
    }
    disposables.push(ringGeo, ringMat, cairnGeo);
  }

  return grp;
}

/**
 * Safely merges multiple procedural sub-geometries into one non-indexed normalized BufferGeometry
 * so multi-part stylized trees, ferns, crystals, and basalt cliffs render in a single instanced draw call.
 */
function mergePartGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    raw.dispose();
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge procedural asset parts.');
  }
  return merged;
}

// ============================================================================
// MULTI-PART STYLIZED-REALISM PROCEDURAL GEOMETRY FAMILIES
// ============================================================================

/** Multi-branch broadleaf tree (flared trunk + 3 forked limbs; 5 organic canopy bough clusters) */
function createBroadleafTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.0042, 0.0095, 0.036, 7);
  mainTrunk.translate(0, 0.018, 0);
  trunkParts.push(mainTrunk);

  // Flared root buttresses
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const root = new THREE.CylinderGeometry(0.0022, 0.0052, 0.012, 5);
    root.rotateZ(0.42);
    root.rotateY(a);
    root.translate(Math.cos(a) * 0.005, 0.004, Math.sin(a) * 0.005);
    trunkParts.push(root);
  }

  // Three forked upper branches
  const branchSpecs = [
    { angle: 0.2, tilt: 0.48, len: 0.022, y: 0.033 },
    { angle: 2.35, tilt: 0.52, len: 0.02, y: 0.031 },
    { angle: 4.45, tilt: 0.44, len: 0.019, y: 0.034 },
  ];
  for (const b of branchSpecs) {
    const limb = new THREE.CylinderGeometry(0.0018, 0.0036, b.len, 5);
    limb.translate(0, b.len * 0.5, 0);
    limb.rotateZ(b.tilt);
    limb.rotateY(b.angle);
    limb.translate(0, b.y, 0);
    trunkParts.push(limb);
  }

  // 5 sculpted organic canopy boughs (rich asymmetric silhouette, zero soccer-ball spheres!)
  const canopyParts: THREE.BufferGeometry[] = [];
  const clusterSpecs = [
    { x: 0.0, y: 0.056, z: 0.0, rx: 0.023, ry: 0.017, rz: 0.022 },
    { x: 0.014, y: 0.047, z: 0.007, rx: 0.017, ry: 0.014, rz: 0.016 },
    { x: -0.014, y: 0.048, z: 0.008, rx: 0.016, ry: 0.013, rz: 0.017 },
    { x: 0.003, y: 0.046, z: -0.014, rx: 0.017, ry: 0.013, rz: 0.016 },
    { x: -0.006, y: 0.063, z: -0.004, rx: 0.015, ry: 0.012, rz: 0.014 },
  ];
  for (const c of clusterSpecs) {
    const puff = new THREE.IcosahedronGeometry(1, 1);
    puff.scale(c.rx, c.ry, c.rz);
    puff.translate(c.x, c.y, c.z);
    canopyParts.push(puff);
  }

  return {
    trunkGeo: mergePartGeometries(trunkParts),
    canopyGeo: mergePartGeometries(canopyParts),
  };
}

/** 4-tier scalloped alpine conifer (tapered trunk + 4 stacked bough whorls) */
function createAlpineConiferGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  boughsGeo: THREE.BufferGeometry;
} {
  const trunk = new THREE.CylinderGeometry(0.0025, 0.0068, 0.024, 6);
  trunk.translate(0, 0.012, 0);

  const tierParts: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 0.022, r: 0.024, h: 0.022, rot: 0.0 },
    { y: 0.036, r: 0.02, h: 0.021, rot: 0.52 },
    { y: 0.05, r: 0.015, h: 0.019, rot: 1.05 },
    { y: 0.062, r: 0.0095, h: 0.017, rot: 0.25 },
  ];
  for (const t of tiers) {
    const whorl = new THREE.ConeGeometry(t.r, t.h, 7);
    whorl.rotateY(t.rot);
    whorl.translate(0, t.y, 0);
    tierParts.push(whorl);
  }
  return {
    trunkGeo: trunk,
    boughsGeo: mergePartGeometries(tierParts),
  };
}

/** Flowering meadow shrub (3-mound leafy bush + colorful blossom accents) */
function createFloweringShrubGeometries(): {
  bushGeo: THREE.BufferGeometry;
  blossomGeo: THREE.BufferGeometry;
} {
  const bushParts: THREE.BufferGeometry[] = [];
  const mounds = [
    { x: 0, y: 0.011, z: 0, rx: 0.016, ry: 0.011, rz: 0.015 },
    { x: 0.01, y: 0.009, z: 0.006, rx: 0.012, ry: 0.009, rz: 0.011 },
    { x: -0.009, y: 0.009, z: -0.005, rx: 0.011, ry: 0.009, rz: 0.012 },
  ];
  for (const m of mounds) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(m.rx, m.ry, m.rz);
    g.translate(m.x, m.y, m.z);
    bushParts.push(g);
  }

  const blossomParts: THREE.BufferGeometry[] = [];
  const buds = [
    [0.008, 0.019, 0.004],
    [-0.007, 0.018, 0.006],
    [0.002, 0.021, -0.006],
    [-0.012, 0.014, -0.002],
    [0.013, 0.014, 0.008],
  ];
  for (const [bx, by, bz] of buds) {
    const bud = new THREE.OctahedronGeometry(0.0036, 0);
    bud.translate(bx, by, bz);
    blossomParts.push(bud);
  }
  return {
    bushGeo: mergePartGeometries(bushParts),
    blossomGeo: mergePartGeometries(blossomParts),
  };
}

/** 6-frond arching broadleaf fern rosette */
function createFernRosetteGeometry(): THREE.BufferGeometry {
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.14;
    const blade = new THREE.PlaneGeometry(0.009, 0.028, 1, 3);
    const pos = blade.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v) + 0.014; // 0 .. 0.028
      const frac = y / 0.028;
      // Taper leaf tip & arch gracefully outward
      pos.setX(v, pos.getX(v) * Math.sin(frac * Math.PI * 0.92 + 0.12));
      pos.setY(v, Math.sin(frac * Math.PI * 0.62) * 0.019);
      pos.setZ(v, frac * frac * 0.022);
    }
    blade.computeVertexNormals();
    blade.rotateY(a);
    fronds.push(blade);
  }
  return mergePartGeometries(fronds);
}

/** Grass blade cluster tuft (5 angled crossed blades for close-range lush meadow cover) */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2;
    const h = 0.014 + (i % 3) * 0.0035;
    const blade = new THREE.ConeGeometry(0.0022, h, 3);
    blade.translate(0, h * 0.5, 0);
    blade.rotateZ(0.24 + (i % 2) * 0.12);
    blade.rotateY(a);
    blade.translate(Math.cos(a) * 0.003, 0, Math.sin(a) * 0.003);
    blades.push(blade);
  }
  return mergePartGeometries(blades);
}

/** Wetland reed bundle */
function createWetlandReedGeometry(): THREE.BufferGeometry {
  const reeds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const h = 0.026 + (i % 3) * 0.007;
    const stalk = new THREE.CylinderGeometry(0.0009, 0.0018, h, 4);
    stalk.translate(0, h * 0.5, 0);
    stalk.rotateZ(0.14 + (i % 2) * 0.08);
    stalk.rotateY(a);
    stalk.translate(Math.cos(a) * 0.005, 0, Math.sin(a) * 0.005);
    reeds.push(stalk);
  }
  return mergePartGeometries(reeds);
}

/** Bioluminescent mushroom cluster (3 curved stalks + sculpted glowing umbrella caps) */
function createLumenFungiGeometries(): {
  stalkGeo: THREE.BufferGeometry;
  capGeo: THREE.BufferGeometry;
} {
  const stalkParts: THREE.BufferGeometry[] = [];
  const capParts: THREE.BufferGeometry[] = [];
  const specs = [
    { x: 0, z: 0, h: 0.028, r: 0.018, tilt: 0.08, rot: 0 },
    { x: 0.012, z: 0.007, h: 0.019, r: 0.012, tilt: 0.22, rot: 1.8 },
    { x: -0.011, z: -0.006, h: 0.015, r: 0.01, tilt: 0.25, rot: 4.1 },
  ];
  for (const s of specs) {
    const stalk = new THREE.CylinderGeometry(s.r * 0.18, s.r * 0.28, s.h, 6);
    stalk.translate(0, s.h * 0.5, 0);
    stalk.rotateZ(s.tilt);
    stalk.rotateY(s.rot);
    stalk.translate(s.x, 0, s.z);
    stalkParts.push(stalk);

    const cap = new THREE.SphereGeometry(s.r, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.54);
    cap.scale(1.0, 0.72, 1.0);
    cap.translate(
      s.x - Math.sin(s.tilt) * Math.cos(s.rot) * s.h * 0.55,
      s.h * 0.94,
      s.z + Math.sin(s.tilt) * Math.sin(s.rot) * s.h * 0.55,
    );
    capParts.push(cap);
  }
  return {
    stalkGeo: mergePartGeometries(stalkParts),
    capGeo: mergePartGeometries(capParts),
  };
}

/** Columnar Basalt Cliff formation (5 stepped hexagonal basalt prisms) */
function createBasaltCliffGeometry(): THREE.BufferGeometry {
  const cols: THREE.BufferGeometry[] = [];
  const specs = [
    { x: 0, z: 0, r: 0.015, h: 0.048 },
    { x: 0.016, z: 0.005, r: 0.012, h: 0.036 },
    { x: -0.014, z: 0.009, r: 0.013, h: 0.032 },
    { x: 0.004, z: -0.015, r: 0.011, h: 0.026 },
    { x: -0.013, z: -0.011, r: 0.01, h: 0.02 },
  ];
  for (const c of specs) {
    const prism = new THREE.CylinderGeometry(c.r * 0.9, c.r, c.h, 6);
    prism.translate(c.x, c.h * 0.45, c.z);
    cols.push(prism);
  }
  return mergePartGeometries(cols);
}

/** Stratified Granite / Sandstone crag outcrop */
function createRockyOutcropGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const specs = [
    { x: 0, y: 0.012, z: 0, rx: 0.022, ry: 0.016, rz: 0.018, rot: 0.2 },
    { x: 0.014, y: 0.008, z: 0.008, rx: 0.014, ry: 0.011, rz: 0.013, rot: 1.1 },
    { x: -0.013, y: 0.007, z: -0.007, rx: 0.013, ry: 0.009, rz: 0.015, rot: 2.3 },
  ];
  for (const s of specs) {
    const rock = new THREE.DodecahedronGeometry(1, 0);
    rock.scale(s.rx, s.ry, s.rz);
    rock.rotateY(s.rot);
    rock.translate(s.x, s.y, s.z);
    parts.push(rock);
  }
  return mergePartGeometries(parts);
}

/** Faceted 5-spire hexagonal crystal cluster (Quartz, Emerald, Opal, Obsidian shards) */
function createFacetedCrystalClusterGeometry(): THREE.BufferGeometry {
  const spires: THREE.BufferGeometry[] = [];
  const specs = [
    { x: 0, z: 0, r: 0.0082, h: 0.044, tiltX: 0.08, tiltZ: 0.06, rot: 0 },
    { x: 0.01, z: 0.004, r: 0.0064, h: 0.032, tiltX: 0.24, tiltZ: -0.32, rot: 0.7 },
    { x: -0.009, z: 0.006, r: 0.0058, h: 0.028, tiltX: -0.28, tiltZ: 0.28, rot: 2.1 },
    { x: 0.003, z: -0.01, r: 0.0052, h: 0.024, tiltX: -0.34, tiltZ: -0.15, rot: 3.4 },
    { x: -0.007, z: -0.008, r: 0.0046, h: 0.019, tiltX: 0.22, tiltZ: 0.36, rot: 4.9 },
  ];
  for (const s of specs) {
    const shaft = new THREE.CylinderGeometry(s.r * 0.88, s.r, s.h * 0.72, 6);
    shaft.translate(0, s.h * 0.36, 0);
    const tip = new THREE.ConeGeometry(s.r * 0.88, s.h * 0.36, 6);
    tip.translate(0, s.h * 0.72 + s.h * 0.18, 0);
    const spire = mergePartGeometries([shaft, tip]);
    spire.rotateX(s.tiltX);
    spire.rotateZ(s.tiltZ);
    spire.rotateY(s.rot);
    spire.translate(s.x, 0, s.z);
    spires.push(spire);
  }
  return mergePartGeometries(spires);
}

/** Metallic ore boulder (host stone + protruding metallic ore ribs) */
function createMetallicOreGeometries(): {
  hostGeo: THREE.BufferGeometry;
  oreVeinGeo: THREE.BufferGeometry;
} {
  const hostGeo = createRockyOutcropGeometry();
  const veins: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const rib = new THREE.OctahedronGeometry(0.0085, 0);
    rib.scale(0.85, 1.45, 0.65);
    rib.rotateZ(0.38);
    rib.rotateY(a);
    rib.translate(Math.cos(a) * 0.011, 0.015, Math.sin(a) * 0.011);
    veins.push(rib);
  }
  return {
    hostGeo,
    oreVeinGeo: mergePartGeometries(veins),
  };
}

function createStormVortexTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.48);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.42, 'rgba(230,244,255,0.52)');
    grad.addColorStop(0.75, 'rgba(200,230,255,0.16)');
    grad.addColorStop(1, 'rgba(200,230,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4;
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      const baseAngle = (arm * Math.PI * 2) / 3;
      for (let t = 0; t <= 24; t++) {
        const f = t / 24;
        const r = f * size * 0.42;
        const a = baseAngle + f * 2.4;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(220,252,231,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWeatherCellVisual(
  cell: WeatherCell,
  planetRadius: number,
  vortexTex: THREE.CanvasTexture,
  profile: GraphicsQualityProfile,
  disposables: Array<{ dispose: () => void }>,
): {
  group: THREE.Group;
  swirlMesh: THREE.Mesh;
  swirlMat: THREE.MeshBasicMaterial;
  rainLines: THREE.LineSegments;
  rainMat: THREE.LineBasicMaterial;
} {
  const group = new THREE.Group();
  group.name = `weather-${cell.id}`;

  const capRadius = planetRadius + 0.118;
  const capGeo = new THREE.SphereGeometry(capRadius, 18, 10, 0, Math.PI * 2, 0, 0.21);
  capGeo.translate(0, -capRadius, 0);
  const posAttr = capGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  const maxR = capRadius * Math.sin(0.21);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    uvArr[i * 2] = 0.5 + x / (maxR * 2);
    uvArr[i * 2 + 1] = 0.5 + z / (maxR * 2);
  }
  capGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  const swirlMat = new THREE.MeshBasicMaterial({
    map: vortexTex,
    color: cell.condition === 'storm' ? '#93c5fd' : cell.condition === 'drought' ? '#fcd34d' : '#e2e8f0',
    transparent: true,
    opacity: cell.condition === 'storm' ? 0.42 : cell.condition === 'rain' ? 0.3 : 0.18,
    depthWrite: false,
  });
  const swirlMesh = new THREE.Mesh(capGeo, swirlMat);
  group.add(swirlMesh);
  disposables.push(capGeo, swirlMat);

  const streakCount = Math.max(10, Math.floor(profile.maxStormParticles / 4));
  const positions = new Float32Array(streakCount * 6);
  for (let i = 0; i < streakCount; i++) {
    const a = (i / streakCount) * Math.PI * 2;
    const r = 0.045 + ((i * 29) % 100) * 0.0019;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    positions[i * 6] = x;
    positions[i * 6 + 1] = -0.012;
    positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x * 0.985;
    positions[i * 6 + 4] = -0.058;
    positions[i * 6 + 5] = z * 0.985;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: cell.condition === 'storm' || cell.condition === 'rain' ? 0.4 : 0.0,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.visible = cell.condition === 'storm' || cell.condition === 'rain';
  group.add(rainLines);
  disposables.push(rainGeo, rainMat);

  return { group, swirlMesh, swirlMat, rainLines, rainMat };
}

/**
 * Builds all Visual Ascension 3D living-planet layers using our reusable PBR Material Library:
 * - Multi-part branching broadleaf trees, 4-tier alpine conifers, flowering shrubs, 6-frond ferns,
 *   wetland reeds, bioluminescent stalked lumen fungi (all instanced & wind-animated!)
 * - Close-range progressive LOD ground cover (grass tufts, wildflowers, moss stones, grove saplings)
 *   densely enriched around lush valleys & Verdant Haven
 * - Multi-material geological formations (columnar basalt cliffs, stratified granite/sandstone crags,
 *   obsidian spires, faceted quartz/emerald/opal crystals, metallic ore veins, stone-rimmed oases, vents)
 * - Floating sunlit pollen & bioluminescent spore motes
 * - Detailed Verdant Haven settlement, 18-part articulated Forest Stalkers, and individualized Homies
 */
export function buildLivingWorldLayer(
  generator: ProceduralPlanetGenerator,
  profile: GraphicsQualityProfile,
  livingState: LivingUniverseState,
  maxAnisotropy = 4,
): LivingWorldBuildArtifacts {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'living-world-layer';
  const groundCoverGroup = new THREE.Group();
  groundCoverGroup.name = 'living-ground-cover-lod';
  rootGroup.add(groundCoverGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const actorHitTargets: THREE.Object3D[] = [];
  const matLib = createMicroverseMaterialLibrary(generator.params.seed, profile, maxAnisotropy);
  const rng = createSeededRng(`${generator.params.seed}:visual_ascension_props`);

  const { floraSites, geoProps } = generateLivingSurfaceLayout(
    generator,
    profile.maxFloraInstances,
    profile.maxGeoPropInstances,
  );

  // =========================================================================
  // 1. MULTI-PART INSTANCED BIOME VEGETATION (Zero Single-Primitive Trees!)
  // =========================================================================
  const broadleafSites = floraSites.filter((s) => s.kind === 'temperate_tree');
  const fernSites = floraSites.filter((s) => s.kind === 'canopy_fern');
  const shrubSites = floraSites.filter((s) => s.kind === 'meadow_shrub');
  const pineSites = floraSites.filter((s) => s.kind === 'alpine_pine');
  const reedSites = floraSites.filter((s) => s.kind === 'wetland_reed');
  const fungiSites = floraSites.filter((s) => s.kind === 'alien_lumen_fungi');

  const placeInstanceOnPlanet = (
    dx: number,
    dy: number,
    dz: number,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    yaw: number,
    sinkOffset = -0.003,
  ) => {
    _dir.set(dx, dy, dz).normalize();
    const surf = getTerrainSurfaceRadius(generator, _dir.x, _dir.y, _dir.z);
    _pos.copy(_dir).multiplyScalar(surf.radius + sinkOffset);
    _quat.setFromUnitVectors(_up, _dir);
    _yawQuat.setFromAxisAngle(_up, yaw);
    _quat.multiply(_yawQuat);
    _scale.set(scaleX, scaleY, scaleZ);
    _mat4.compose(_pos, _quat, _scale);
  };

  // 1A. Branching Broadleaf Canopy Trees (Flared trunk + branches + 5-cluster dappled canopy)
  if (broadleafSites.length > 0) {
    const { trunkGeo, canopyGeo } = createBroadleafTreeGeometries();
    const trunkInst = new THREE.InstancedMesh(trunkGeo, matLib.materials.bark, broadleafSites.length);
    const canopyInst = new THREE.InstancedMesh(
      canopyGeo,
      matLib.materials.foliage_broadleaf,
      broadleafSites.length,
    );
    trunkInst.castShadow = true;
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;

    broadleafSites.forEach((site, i) => {
      const s = site.scale * (0.9 + rng() * 0.34);
      const sy = s * (0.92 + rng() * 0.25);
      placeInstanceOnPlanet(
        site.direction[0],
        site.direction[1],
        site.direction[2],
        s,
        sy,
        s,
        rng() * Math.PI * 2,
        -0.0035,
      );
      trunkInst.setMatrixAt(i, _mat4);
      canopyInst.setMatrixAt(i, _mat4);
      _color.set(site.colorTintHex).offsetHSL((rng() - 0.5) * 0.04, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.08);
      canopyInst.setColorAt(i, _color);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    canopyInst.computeBoundingSphere();
    rootGroup.add(trunkInst, canopyInst);
    disposables.push(trunkGeo, canopyGeo);
  }

  // 1B. 4-Tier Scalloped Alpine Conifers
  if (pineSites.length > 0) {
    const { trunkGeo, boughsGeo } = createAlpineConiferGeometries();
    const trunkInst = new THREE.InstancedMesh(trunkGeo, matLib.materials.bark, pineSites.length);
    const boughsInst = new THREE.InstancedMesh(boughsGeo, matLib.materials.foliage_conifer, pineSites.length);
    boughsInst.castShadow = true;
    boughsInst.receiveShadow = true;

    pineSites.forEach((site, i) => {
      const s = site.scale * (0.88 + rng() * 0.36);
      placeInstanceOnPlanet(
        site.direction[0],
        site.direction[1],
        site.direction[2],
        s,
        s * (0.95 + rng() * 0.32),
        s,
        rng() * Math.PI * 2,
        -0.003,
      );
      trunkInst.setMatrixAt(i, _mat4);
      boughsInst.setMatrixAt(i, _mat4);
      _color.set(site.colorTintHex).offsetHSL((rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.09);
      boughsInst.setColorAt(i, _color);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    boughsInst.instanceMatrix.needsUpdate = true;
    if (boughsInst.instanceColor) boughsInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    boughsInst.computeBoundingSphere();
    rootGroup.add(trunkInst, boughsInst);
    disposables.push(trunkGeo, boughsGeo);
  }

  // 1C. Flowering Meadow Shrubs
  if (shrubSites.length > 0) {
    const { bushGeo, blossomGeo } = createFloweringShrubGeometries();
    const bushInst = new THREE.InstancedMesh(bushGeo, matLib.materials.foliage_broadleaf, shrubSites.length);
    const blossomInst = new THREE.InstancedMesh(blossomGeo, matLib.materials.foliage_flower, shrubSites.length);
    const flowerPalette = ['#fde047', '#f9a8d4', '#93c5fd', '#fed7aa', '#fef08a'];

    shrubSites.forEach((site, i) => {
      const s = site.scale * (0.85 + rng() * 0.35);
      placeInstanceOnPlanet(
        site.direction[0],
        site.direction[1],
        site.direction[2],
        s,
        s,
        s,
        rng() * Math.PI * 2,
        -0.0025,
      );
      bushInst.setMatrixAt(i, _mat4);
      blossomInst.setMatrixAt(i, _mat4);
      _color.set(site.colorTintHex).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.07);
      bushInst.setColorAt(i, _color);
      _color.set(flowerPalette[i % flowerPalette.length]);
      blossomInst.setColorAt(i, _color);
    });
    bushInst.instanceMatrix.needsUpdate = true;
    blossomInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    if (blossomInst.instanceColor) blossomInst.instanceColor.needsUpdate = true;
    bushInst.computeBoundingSphere();
    blossomInst.computeBoundingSphere();
    rootGroup.add(bushInst, blossomInst);
    disposables.push(bushGeo, blossomGeo);
  }

  // 1D. Broadleaf Canopy Fern Rosettes
  if (fernSites.length > 0) {
    const fernGeo = createFernRosetteGeometry();
    const fernInst = new THREE.InstancedMesh(fernGeo, matLib.materials.foliage_fern, fernSites.length);
    fernSites.forEach((site, i) => {
      const s = site.scale * (1.05 + rng() * 0.4);
      placeInstanceOnPlanet(
        site.direction[0],
        site.direction[1],
        site.direction[2],
        s,
        s,
        s,
        rng() * Math.PI * 2,
        -0.002,
      );
      fernInst.setMatrixAt(i, _mat4);
      _color.set(site.colorTintHex).offsetHSL((rng() - 0.5) * 0.04, 0.05, (rng() - 0.5) * 0.08);
      fernInst.setColorAt(i, _color);
    });
    fernInst.instanceMatrix.needsUpdate = true;
    if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
    fernInst.computeBoundingSphere();
    rootGroup.add(fernInst);
    disposables.push(fernGeo);
  }

  // 1E. Wetland Reed Clusters
  if (reedSites.length > 0) {
    const reedGeo = createWetlandReedGeometry();
    const reedInst = new THREE.InstancedMesh(reedGeo, matLib.materials.wetland_reed, reedSites.length);
    reedSites.forEach((site, i) => {
      const s = site.scale * (0.9 + rng() * 0.35);
      placeInstanceOnPlanet(
        site.direction[0],
        site.direction[1],
        site.direction[2],
        s,
        s,
        s,
        rng() * Math.PI * 2,
        -0.002,
      );
      reedInst.setMatrixAt(i, _mat4);
      _color.set(site.colorTintHex).offsetHSL((rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.07);
      reedInst.setColorAt(i, _color);
    });
    reedInst.instanceMatrix.needsUpdate = true;
    if (reedInst.instanceColor) reedInst.instanceColor.needsUpdate = true;
    reedInst.computeBoundingSphere();
    rootGroup.add(reedInst);
    disposables.push(reedGeo);
  }

  // 1F. Bioluminescent Stalked Lumen Fungi Clusters
  if (fungiSites.length > 0) {
    const { stalkGeo, capGeo } = createLumenFungiGeometries();
    const stalkInst = new THREE.InstancedMesh(stalkGeo, matLib.materials.lumen_fungi_stalk, fungiSites.length);
    const capInst = new THREE.InstancedMesh(capGeo, matLib.materials.lumen_fungi_cap, fungiSites.length);
    fungiSites.forEach((site, i) => {
      const s = site.scale * (0.92 + rng() * 0.36);
      placeInstanceOnPlanet(
        site.direction[0],
        site.direction[1],
        site.direction[2],
        s,
        s,
        s,
        rng() * Math.PI * 2,
        -0.002,
      );
      stalkInst.setMatrixAt(i, _mat4);
      capInst.setMatrixAt(i, _mat4);
    });
    stalkInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    stalkInst.computeBoundingSphere();
    capInst.computeBoundingSphere();
    rootGroup.add(stalkInst, capInst);
    disposables.push(stalkGeo, capGeo);
  }

  // =========================================================================
  // 2. CLOSE-RANGE LOD GROUND COVER & HAVEN MICRO-ECOSYSTEM GROVE
  // =========================================================================
  // Generates dense miniature-world grass tufts, wildflowers, ferns, mossy stones, and
  // lush perimeter trees around Verdant Haven and nearby Wildling habitats for rich close-up exploration!
  const groundBudget = profile.maxGroundCoverInstances;
  if (groundBudget > 0) {
    const grassGeo = createGrassTuftGeometry();
    const havenTreeGeos = createBroadleafTreeGeometries();
    const fernGeo = createFernRosetteGeometry();

    const grassTargets: Array<{ dir: [number, number, number]; scale: number; tint: string }> = [];
    const groveTrees: Array<{ dir: [number, number, number]; scale: number; tint: string }> = [];
    const havenFerns: Array<{ dir: [number, number, number]; scale: number; tint: string }> = [];

    // Cluster lush miniature-world trees, ferns & grass right around Verdant Haven & Wildling sanctuaries
    const focusAnchors: Array<{ coords: GeoCoordinates; radiusDeg: number; count: number; keepClearDeg: number }> = [
      { coords: livingState.settlement.coords, radiusDeg: 9.5, count: Math.floor(groundBudget * 0.38), keepClearDeg: 2.8 },
      ...livingState.wildlings.slice(0, 4).map((w) => ({
        coords: w.homeCoords,
        radiusDeg: 7.5,
        count: Math.floor(groundBudget * 0.08),
        keepClearDeg: 0.6,
      })),
    ];

    for (const anchor of focusAnchors) {
      for (let k = 0; k < anchor.count; k++) {
        const angle = rng() * Math.PI * 2;
        const distDeg = anchor.keepClearDeg + Math.sqrt(rng()) * (anchor.radiusDeg - anchor.keepClearDeg);
        const lat = Math.max(-75, Math.min(75, anchor.coords.lat + Math.sin(angle) * distDeg));
        const lon = anchor.coords.lon + Math.cos(angle) * distDeg;
        const d = latLonToDirection(lat, lon);
        const s = generator.sampleDirection(d[0], d[1], d[2]);
        if (!s.isLand || s.biome === 'snow_peak' || s.biome === 'polar_ice') continue;

        const r = rng();
        if (r < 0.16 && groveTrees.length < Math.max(24, Math.floor(groundBudget * 0.14))) {
          groveTrees.push({
            dir: [s.nx, s.ny, s.nz],
            scale: 0.72 + rng() * 0.55,
            tint: r < 0.08 ? '#3d8b4e' : '#2e6f44',
          });
        } else if (r < 0.36 && havenFerns.length < Math.max(28, Math.floor(groundBudget * 0.18))) {
          havenFerns.push({
            dir: [s.nx, s.ny, s.nz],
            scale: 0.8 + rng() * 0.55,
            tint: '#3c9455',
          });
        } else {
          grassTargets.push({
            dir: [s.nx, s.ny, s.nz],
            scale: 0.85 + rng() * 0.65,
            tint: s.moisture > 0.58 ? '#5ea64e' : '#85ab52',
          });
        }
      }
    }

    // Also scatter grass tufts globally around existing temperate flora sites so every zoomed-in continent looks alive
    const remainingGrass = Math.max(0, groundBudget - grassTargets.length - groveTrees.length - havenFerns.length);
    for (let i = 0; i < remainingGrass && floraSites.length > 0; i++) {
      const host = floraSites[i % floraSites.length];
      const lat = Math.max(-72, Math.min(72, host.coords.lat + (rng() - 0.5) * 4.5));
      const lon = host.coords.lon + (rng() - 0.5) * 4.5;
      const d = latLonToDirection(lat, lon);
      const s = generator.sampleDirection(d[0], d[1], d[2]);
      if (!s.isLand) continue;
      grassTargets.push({
        dir: [s.nx, s.ny, s.nz],
        scale: 0.8 + rng() * 0.65,
        tint: s.moisture > 0.54 ? '#559e4c' : '#8cab56',
      });
    }

    if (grassTargets.length > 0) {
      const grassInst = new THREE.InstancedMesh(grassGeo, matLib.materials.foliage_grass, grassTargets.length);
      grassTargets.forEach((item, i) => {
        placeInstanceOnPlanet(
          item.dir[0],
          item.dir[1],
          item.dir[2],
          item.scale,
          item.scale,
          item.scale,
          rng() * Math.PI * 2,
          -0.002,
        );
        grassInst.setMatrixAt(i, _mat4);
        _color.set(item.tint).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.08);
        grassInst.setColorAt(i, _color);
      });
      grassInst.instanceMatrix.needsUpdate = true;
      if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
      grassInst.computeBoundingSphere();
      groundCoverGroup.add(grassInst);
    }

    if (havenFerns.length > 0) {
      const fernInst = new THREE.InstancedMesh(fernGeo, matLib.materials.foliage_fern, havenFerns.length);
      havenFerns.forEach((item, i) => {
        placeInstanceOnPlanet(
          item.dir[0],
          item.dir[1],
          item.dir[2],
          item.scale,
          item.scale,
          item.scale,
          rng() * Math.PI * 2,
          -0.002,
        );
        fernInst.setMatrixAt(i, _mat4);
        _color.set(item.tint).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.08);
        fernInst.setColorAt(i, _color);
      });
      fernInst.instanceMatrix.needsUpdate = true;
      if (fernInst.instanceColor) fernInst.instanceColor.needsUpdate = true;
      fernInst.computeBoundingSphere();
      groundCoverGroup.add(fernInst);
    }

    if (groveTrees.length > 0) {
      const gtTrunk = new THREE.InstancedMesh(havenTreeGeos.trunkGeo, matLib.materials.bark, groveTrees.length);
      const gtCanopy = new THREE.InstancedMesh(
        havenTreeGeos.canopyGeo,
        matLib.materials.foliage_broadleaf,
        groveTrees.length,
      );
      gtCanopy.castShadow = true;
      groveTrees.forEach((item, i) => {
        placeInstanceOnPlanet(
          item.dir[0],
          item.dir[1],
          item.dir[2],
          item.scale,
          item.scale * (0.95 + rng() * 0.2),
          item.scale,
          rng() * Math.PI * 2,
          -0.003,
        );
        gtTrunk.setMatrixAt(i, _mat4);
        gtCanopy.setMatrixAt(i, _mat4);
        _color.set(item.tint).offsetHSL((rng() - 0.5) * 0.05, 0, (rng() - 0.5) * 0.08);
        gtCanopy.setColorAt(i, _color);
      });
      gtTrunk.instanceMatrix.needsUpdate = true;
      gtCanopy.instanceMatrix.needsUpdate = true;
      if (gtCanopy.instanceColor) gtCanopy.instanceColor.needsUpdate = true;
      gtTrunk.computeBoundingSphere();
      gtCanopy.computeBoundingSphere();
      rootGroup.add(gtTrunk, gtCanopy);
    }

    disposables.push(grassGeo, fernGeo, havenTreeGeos.trunkGeo, havenTreeGeos.canopyGeo);
  }

  // =========================================================================
  // 3. MULTI-MATERIAL GEOLOGICAL & FACETED MINERAL FORMATIONS
  // =========================================================================
  const basaltCliffs = geoProps.filter((g) => g.kind === 'basalt_cliff');
  const mineralOutcrops = geoProps.filter((g) => g.kind === 'mineral_outcrop');
  const oases = geoProps.filter((g) => g.kind === 'freshwater_oasis');
  const vents = geoProps.filter((g) => g.kind === 'hydrothermal_vent');

  // Split basalt cliffs into Columnar Basalt (65%) & Glossy Obsidian Spires (35%)
  const columnarBasalt = basaltCliffs.filter((_, idx) => idx % 3 !== 0);
  const obsidianSpires = basaltCliffs.filter((_, idx) => idx % 3 === 0);

  if (columnarBasalt.length > 0) {
    const cliffGeo = createBasaltCliffGeometry();
    const cliffInst = new THREE.InstancedMesh(cliffGeo, matLib.materials.basalt, columnarBasalt.length);
    cliffInst.castShadow = true;
    cliffInst.receiveShadow = true;
    columnarBasalt.forEach((prop, i) => {
      const s = prop.scale * (0.92 + rng() * 0.42);
      placeInstanceOnPlanet(prop.direction[0], prop.direction[1], prop.direction[2], s, s * 1.15, s, rng() * Math.PI * 2, -0.005);
      cliffInst.setMatrixAt(i, _mat4);
    });
    cliffInst.instanceMatrix.needsUpdate = true;
    cliffInst.computeBoundingSphere();
    rootGroup.add(cliffInst);
    disposables.push(cliffGeo);
  }

  if (obsidianSpires.length > 0) {
    const obsGeo = createFacetedCrystalClusterGeometry();
    const obsInst = new THREE.InstancedMesh(obsGeo, matLib.materials.obsidian, obsidianSpires.length);
    obsInst.castShadow = true;
    obsidianSpires.forEach((prop, i) => {
      const s = prop.scale * (1.0 + rng() * 0.38);
      placeInstanceOnPlanet(prop.direction[0], prop.direction[1], prop.direction[2], s, s * 1.25, s, rng() * Math.PI * 2, -0.004);
      obsInst.setMatrixAt(i, _mat4);
    });
    obsInst.instanceMatrix.needsUpdate = true;
    obsInst.computeBoundingSphere();
    rootGroup.add(obsInst);
    disposables.push(obsGeo);
  }

  // Distribute mineral outcrops across authentic geological material classes:
  // Quartz Crystal, Emerald Beryl, Iridescent Opal, Metallic Ore Veins, and Sandstone/Granite Crags!
  const quartzSites = mineralOutcrops.filter((_, i) => i % 5 === 0);
  const emeraldSites = mineralOutcrops.filter((_, i) => i % 5 === 1);
  const opalSites = mineralOutcrops.filter((_, i) => i % 5 === 2);
  const oreSites = mineralOutcrops.filter((_, i) => i % 5 === 3);
  const sandstoneSites = mineralOutcrops.filter((_, i) => i % 5 === 4);

  const crystalClusterGeo = createFacetedCrystalClusterGeometry();
  disposables.push(crystalClusterGeo);

  const addCrystalGroup = (sites: typeof mineralOutcrops, material: THREE.Material) => {
    if (sites.length === 0) return;
    const inst = new THREE.InstancedMesh(crystalClusterGeo, material, sites.length);
    inst.castShadow = true;
    sites.forEach((prop, i) => {
      const s = prop.scale * (1.05 + rng() * 0.4);
      placeInstanceOnPlanet(prop.direction[0], prop.direction[1], prop.direction[2], s, s, s, rng() * Math.PI * 2, -0.004);
      inst.setMatrixAt(i, _mat4);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    rootGroup.add(inst);
  };

  addCrystalGroup(quartzSites, matLib.materials.quartz_crystal);
  addCrystalGroup(emeraldSites, matLib.materials.emerald_crystal);
  addCrystalGroup(opalSites, matLib.materials.opal_mineral);

  if (oreSites.length > 0) {
    const { hostGeo, oreVeinGeo } = createMetallicOreGeometries();
    const hostInst = new THREE.InstancedMesh(hostGeo, matLib.materials.granite, oreSites.length);
    const oreInst = new THREE.InstancedMesh(oreVeinGeo, matLib.materials.metallic_ore, oreSites.length);
    oreSites.forEach((prop, i) => {
      const s = prop.scale * (1.0 + rng() * 0.35);
      placeInstanceOnPlanet(prop.direction[0], prop.direction[1], prop.direction[2], s, s, s, rng() * Math.PI * 2, -0.004);
      hostInst.setMatrixAt(i, _mat4);
      oreInst.setMatrixAt(i, _mat4);
    });
    hostInst.instanceMatrix.needsUpdate = true;
    oreInst.instanceMatrix.needsUpdate = true;
    hostInst.computeBoundingSphere();
    oreInst.computeBoundingSphere();
    rootGroup.add(hostInst, oreInst);
    disposables.push(hostGeo, oreVeinGeo);
  }

  if (sandstoneSites.length > 0) {
    const cragGeo = createRockyOutcropGeometry();
    const cragInst = new THREE.InstancedMesh(cragGeo, matLib.materials.sandstone, sandstoneSites.length);
    cragInst.castShadow = true;
    sandstoneSites.forEach((prop, i) => {
      const s = prop.scale * (1.05 + rng() * 0.45);
      placeInstanceOnPlanet(prop.direction[0], prop.direction[1], prop.direction[2], s, s * 1.15, s, rng() * Math.PI * 2, -0.004);
      cragInst.setMatrixAt(i, _mat4);
    });
    cragInst.instanceMatrix.needsUpdate = true;
    cragInst.computeBoundingSphere();
    rootGroup.add(cragInst);
    disposables.push(cragGeo);
  }

  // Stone-rimmed Freshwater Oases with glistening water surface
  if (oases.length > 0) {
    const poolGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.005, 16);
    const rimGeo = new THREE.TorusGeometry(0.039, 0.006, 6, 16);
    rimGeo.rotateX(Math.PI / 2);
    const poolInst = new THREE.InstancedMesh(poolGeo, matLib.materials.oasis_water, oases.length);
    const rimInst = new THREE.InstancedMesh(rimGeo, matLib.materials.limestone, oases.length);
    oases.forEach((prop, i) => {
      placeInstanceOnPlanet(prop.direction[0], prop.direction[1], prop.direction[2], prop.scale, 1, prop.scale, rng() * Math.PI * 2, 0.002);
      poolInst.setMatrixAt(i, _mat4);
      rimInst.setMatrixAt(i, _mat4);
    });
    poolInst.instanceMatrix.needsUpdate = true;
    rimInst.instanceMatrix.needsUpdate = true;
    poolInst.computeBoundingSphere();
    rimInst.computeBoundingSphere();
    rootGroup.add(poolInst, rimInst);
    disposables.push(poolGeo, rimGeo);
  }

  // Deep-Sea Hydrothermal Vents
  if (vents.length > 0) {
    const ventGeo = new THREE.ConeGeometry(0.017, 0.034, 8);
    ventGeo.translate(0, 0.015, 0);
    const ventInst = new THREE.InstancedMesh(ventGeo, matLib.materials.vent_crust, vents.length);
    vents.forEach((prop, i) => {
      _dir.set(prop.direction[0], prop.direction[1], prop.direction[2]).normalize();
      const r = generator.params.radius - 0.005;
      _pos.copy(_dir).multiplyScalar(r);
      _quat.setFromUnitVectors(_up, _dir);
      _scale.set(prop.scale, prop.scale, prop.scale);
      _mat4.compose(_pos, _quat, _scale);
      ventInst.setMatrixAt(i, _mat4);
    });
    ventInst.instanceMatrix.needsUpdate = true;
    ventInst.computeBoundingSphere();
    rootGroup.add(ventInst);
    disposables.push(ventGeo);
  }

  // =========================================================================
  // 4. AMBIENT ENVIRONMENTAL PARTICLES (Sunlit Pollen & Bioluminescent Spores)
  // =========================================================================
  let ambientParticles: THREE.Points | null = null;
  let ambientParticleMat: THREE.PointsMaterial | null = null;
  if (profile.ambientParticleCount > 0) {
    const pCount = profile.ambientParticleCount;
    const pPos = new Float32Array(pCount * 3);
    const pCol = new Float32Array(pCount * 3);
    const pollenColor = new THREE.Color('#fef08a');
    const sporeColor = new THREE.Color('#5eead4');
    const mistColor = new THREE.Color('#bae6fd');

    for (let i = 0; i < pCount; i++) {
      let d: [number, number, number];
      if (i < pCount * 0.42) {
        // Concentrate warm glowing motes above Verdant Haven & surrounding forest canopy
        const a = rng() * Math.PI * 2;
        const dist = rng() * 11;
        d = latLonToDirection(
          livingState.settlement.coords.lat + Math.sin(a) * dist,
          livingState.settlement.coords.lon + Math.cos(a) * dist,
        );
      } else if (floraSites.length > 0) {
        const site = floraSites[i % floraSites.length];
        d = site.direction;
      } else {
        d = [0, 1, 0];
      }
      _dir.set(d[0], d[1], d[2]).normalize();
      const surf = getTerrainSurfaceRadius(generator, _dir.x, _dir.y, _dir.z);
      const alt = 0.025 + rng() * 0.085;
      pPos[i * 3] = _dir.x * (surf.radius + alt);
      pPos[i * 3 + 1] = _dir.y * (surf.radius + alt);
      pPos[i * 3 + 2] = _dir.z * (surf.radius + alt);

      const c = i % 3 === 0 ? sporeColor : i % 3 === 1 ? pollenColor : mistColor;
      pCol[i * 3] = c.r;
      pCol[i * 3 + 1] = c.g;
      pCol[i * 3 + 2] = c.b;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    const pTex = createSoftParticleTexture();
    ambientParticleMat = new THREE.PointsMaterial({
      size: 0.022,
      map: pTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    ambientParticles = new THREE.Points(pGeo, ambientParticleMat);
    ambientParticles.name = 'ambient-environmental-particles';
    rootGroup.add(ambientParticles);
    disposables.push(pGeo, ambientParticleMat, pTex);
  }

  // =========================================================================
  // 5. DYNAMIC WEATHER CELLS
  // =========================================================================
  const weatherGroup = new THREE.Group();
  weatherGroup.name = 'dynamic-weather-cells';
  const vortexTex = createStormVortexTexture();
  disposables.push(vortexTex);
  const weatherVisuals = new Map<
    string,
    {
      group: THREE.Group;
      swirlMesh: THREE.Mesh;
      swirlMat: THREE.MeshBasicMaterial;
      rainLines: THREE.LineSegments;
      rainMat: THREE.LineBasicMaterial;
    }
  >();
  for (const cell of livingState.environment.weatherCells) {
    const built = buildWeatherCellVisual(cell, generator.params.radius, vortexTex, profile, disposables);
    orientOnPlanet(built.group, generator, cell.coords, 0, 0.118);
    weatherGroup.add(built.group);
    weatherVisuals.set(cell.id, built);
  }
  rootGroup.add(weatherGroup);

  // =========================================================================
  // 6. DETAILED VERDANT HAVEN SETTLEMENT
  // =========================================================================
  const settlementHandles = buildDetailedVerdantHaven(livingState, matLib, disposables);
  batchStaticArchitecture(
    settlementHandles.group,
    new Set<THREE.Object3D>([
      settlementHandles.hitTarget,
      settlementHandles.armillaryRing,
      settlementHandles.cisternWaterMesh,
      settlementHandles.milestoneRing,
      settlementHandles.hoistCraneGroup,
      settlementHandles.irrigationChannelGroup,
      ...settlementHandles.smokePuffs,
    ]),
    disposables,
  );
  orientOnPlanet(settlementHandles.group, generator, livingState.settlement.coords, 0, -0.0025);
  const sDirArr = latLonToDirection(livingState.settlement.coords.lat, livingState.settlement.coords.lon);
  const settlementDir = new THREE.Vector3(sDirArr[0], sDirArr[1], sDirArr[2]).normalize();
  rootGroup.add(settlementHandles.group);
  actorHitTargets.push(settlementHandles.hitTarget);

  // =========================================================================
  // 7. ARTICULATED MULTI-SPECIES WILDLINGS (Mammalian, Avian, Aquatic, Amphibious)
  // =========================================================================
  const actorDisposables = new Map<string, Array<{ dispose: () => void }>>();
  const wildlingRigs = new Map<string, UnifiedWildlingRig>();
  const wildlingLodEntries = new Map<string, WildlingLodEntry>();
  for (const w of livingState.wildlings) {
    const localDisposables: Array<{ dispose: () => void }> = [];
    const rig = buildWildlingRig(w, matLib, localDisposables);
    const lodEntry = batchAndBuildWildlingLod(rig, localDisposables);
    orientOnPlanet(rig.group, generator, w.coords, w.headingRad, computeWildlingAltitudeOffset(w));
    rootGroup.add(rig.group);
    wildlingRigs.set(w.id, rig);
    wildlingLodEntries.set(w.id, lodEntry);
    actorDisposables.set(`wildling:${w.id}`, localDisposables);
    actorHitTargets.push(rig.hitTarget);
  }

  // =========================================================================
  // 7B. PLAYER HABITAT INFLUENCE STRUCTURES (Springs, Groves, Shelters, Sanctuaries)
  // =========================================================================
  const habitatGroup = new THREE.Group();
  habitatGroup.name = 'habitat-interventions';
  const habitatProps = new Map<string, THREE.Group>();
  for (const hab of livingState.foodWeb.habitatInterventions) {
    const prop = buildHabitatInterventionProp(hab, matLib, disposables);
    batchStaticArchitecture(prop, new Set<THREE.Object3D>(), disposables);
    orientOnPlanet(prop, generator, hab.coords, 0, 0.001);
    habitatGroup.add(prop);
    habitatProps.set(hab.id, prop);
  }
  rootGroup.add(habitatGroup);

  // =========================================================================
  // 7C. LOCAL HABITAT SCULPT PROPS (Pools, Wetlands, Groves, Basking Rocks, Logs, Perches)
  // =========================================================================
  const sculptGroup = new THREE.Group();
  sculptGroup.name = 'habitat-sculpt-props';
  const sculptProps = new Map<string, THREE.Group>();
  for (const edit of livingState.foodWeb.habitatSculptEdits ?? []) {
    const prop = buildLocalSculptProp(edit, matLib);
    if (prop) {
      orientOnPlanet(prop, generator, edit.coords, 0, 0.001);
      sculptGroup.add(prop);
      sculptProps.set(edit.id, prop);
    }
  }
  rootGroup.add(sculptGroup);

  // =========================================================================
  // 7D. REGIONAL EXPEDITION CAMPS & ROYAL CLAN PAVILION (All 6 Founding Clans)
  // =========================================================================
  const regionalCampsGroup = new THREE.Group();
  regionalCampsGroup.name = 'regional-expedition-camps';
  for (const reg of livingState.regionalCommunities ?? []) {
    if (reg.isPrimaryHaven) continue;
    const camp = buildRegionalExpeditionCampProp(reg, matLib);
    orientOnPlanet(camp, generator, reg.coords, 0.4, 0.001);
    regionalCampsGroup.add(camp);
  }
  const royalClan = (livingState.clans ?? []).find((c) => c.isRoyalClan);
  if (royalClan) {
    const royalPavilion = buildRoyalClanPavilionProp(royalClan, matLib);
    orientOnPlanet(royalPavilion, generator, royalClan.homeCoords, 0.2, 0.001);
    regionalCampsGroup.add(royalPavilion);
  }
  rootGroup.add(regionalCampsGroup);

  // =========================================================================
  // 7E. STAGED LIVING CONSTRUCTION SITES (Operation 10)
  // =========================================================================
  const constructionGroup = new THREE.Group();
  constructionGroup.name = 'living-construction-sites';
  const constructionProps = new Map<string, { group: THREE.Group; stage: string }>();
  for (const proj of livingState.constructionProjects ?? []) {
    const siteProp = buildConstructionSiteProp(proj, matLib);
    orientOnPlanet(siteProp, generator, proj.coords, 0.25, 0.001);
    constructionGroup.add(siteProp);
    constructionProps.set(proj.id, { group: siteProp, stage: proj.stage });
  }
  rootGroup.add(constructionGroup);

  // =========================================================================
  // 7F. VISIBLE QUANTITY-SCALED PHYSICAL STOCKPILES (All 6 Clans)
  // =========================================================================
  const stockpilesGroup = new THREE.Group();
  stockpilesGroup.name = 'physical-stockpiles';
  const stockpileProps = new Map<string, { group: THREE.Group; fillNode: THREE.Object3D; lastRatio: number }>();
  for (const sp of livingState.physicalStockpiles ?? []) {
    const built = buildPhysicalStockpileProp(sp, matLib);
    orientOnPlanet(built.group, generator, sp.coords, 0.15, 0.001);
    applyStockpileFillVisual(built.fillNode, sp.visualFillRatio);
    stockpilesGroup.add(built.group);
    stockpileProps.set(sp.id, { group: built.group, fillNode: built.fillNode, lastRatio: sp.visualFillRatio });
  }
  rootGroup.add(stockpilesGroup);

  // =========================================================================
  // 8. INDIVIDUALIZED HOMIES (Pre-batched with 1-draw-call far LOD)
  // =========================================================================
  const homieRigs = new Map<string, HomieRigHandles>();
  for (const h of livingState.homies) {
    const localDisposables: Array<{ dispose: () => void }> = [];
    const rig = buildIndividualHomie(h, matLib, localDisposables);
    orientOnPlanet(rig.group, generator, h.coords, h.headingRad, 0.001);
    rootGroup.add(rig.group);
    homieRigs.set(h.id, rig);
    actorDisposables.set(`homie:${h.id}`, localDisposables);
    actorHitTargets.push(rig.hitTarget);
  }

  // Ensure every remaining actor rig and dynamic prop geometry disposes cleanly on planet teardown
  disposables.push({
    dispose: () => {
      for (const list of actorDisposables.values()) {
        for (const item of list) item.dispose();
      }
      actorDisposables.clear();
      disposePropGroup(regionalCampsGroup);
      for (const prop of sculptProps.values()) disposePropGroup(prop);
      sculptProps.clear();
      for (const entry of constructionProps.values()) disposePropGroup(entry.group);
      constructionProps.clear();
      for (const entry of stockpileProps.values()) disposePropGroup(entry.group);
      stockpileProps.clear();
    },
  });
  disposables.push(matLib);

  return {
    rootGroup,
    groundCoverGroup,
    ambientParticles,
    ambientParticleMat,
    ambientParticleCount: profile.ambientParticleCount,
    weatherGroup,
    weatherVisuals,
    wildlingRigs,
    wildlingLodEntries,
    homieRigs,
    actorMotionCache: new Map<string, VisualActorMotionState>(),
    syncFrameCounter: 0,
    habitatGroup,
    habitatProps,
    sculptGroup,
    sculptProps,
    regionalCampsGroup,
    constructionGroup,
    constructionProps,
    stockpilesGroup,
    stockpileProps,
    settlementHandles,
    settlementDir,
    materialLibrary: matLib,
    actorHitTargets,
    actorDisposables,
    disposables,
  };
}

/**
 * Syncs animated multi-species Wildlings, Homies, Verdant Haven observatory & hearth smoke,
 * GPU wind uniforms, distance-based ground-cover LOD, and drifting weather systems.
 * Uses cached terrain elevation lookups (zero per-frame FBM noise) and 3-tier animation LOD.
 */
export function syncLivingWorldActors(
  artifacts: LivingWorldBuildArtifacts,
  generator: ProceduralPlanetGenerator,
  livingState: LivingUniverseState,
  elapsedSeconds: number,
  cameraDistance = 6.5,
  dt = 0.016,
  cameraLocalDir?: THREE.Vector3,
  solarTimeHours = 10.5,
): LivingWorldSyncMetrics {
  artifacts.syncFrameCounter = (artifacts.syncFrameCounter + 1) & 0x7fffffff;
  const frameIdx = artifacts.syncFrameCounter;

  // Update GPU wind sway uniforms (zero array allocation)
  const cells = livingState.environment.weatherCells;
  let stormCount = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].condition === 'storm') stormCount++;
  }
  const windStrength = 0.85 + stormCount * 0.32;
  const windUniforms = artifacts.materialLibrary.windUniforms;
  for (let i = 0; i < windUniforms.length; i++) {
    windUniforms[i].uTime.value = elapsedSeconds;
    windUniforms[i].uWindStrength.value = windStrength;
  }

  // Smooth distance-based progressive LOD for close-range ground cover (zero abrupt popping!)
  const closeFactor = THREE.MathUtils.clamp((6.1 - cameraDistance) / 2.2, 0, 1);
  artifacts.groundCoverGroup.visible = closeFactor > 0.02;
  let activeParticles = 0;
  if (artifacts.ambientParticleMat && artifacts.ambientParticles) {
    const showParticles = closeFactor > 0.08;
    artifacts.ambientParticles.visible = showParticles;
    if (showParticles) {
      artifacts.ambientParticleMat.opacity = 0.15 + closeFactor * 0.58;
      artifacts.ambientParticles.rotation.y = Math.sin(elapsedSeconds * 0.18) * 0.012;
      activeParticles = artifacts.ambientParticleCount;
    }
  }

  // Planet-horizon occlusion culling + living visuals for Verdant Haven settlement
  const settlementVisible = !cameraLocalDir || artifacts.settlementDir.dot(cameraLocalDir) >= -0.22;
  artifacts.settlementHandles.group.visible = settlementVisible;
  if (settlementVisible) {
    const sh = artifacts.settlementHandles;
    sh.armillaryRing.rotation.z = elapsedSeconds * 0.45;
    sh.armillaryRing.rotation.y = elapsedSeconds * 0.25;
    const puffs = sh.smokePuffs;
    for (let idx = 0; idx < puffs.length; idx++) {
      const puff = puffs[idx];
      const cycle = (elapsedSeconds * 0.35 + idx * 0.25) % 1;
      puff.position.y = 0.056 + cycle * 0.058;
      puff.position.x = 0.018 + Math.sin(elapsedSeconds * 1.4 + idx) * 0.006 * cycle;
      puff.scale.setScalar(0.55 + cycle * 1.15);
    }

    // Dusk/night warm village lantern illumination
    const hourNorm = ((solarTimeHours % 24) + 24) % 24;
    const nightWarmth =
      hourNorm >= 18.5 || hourNorm <= 5.5
        ? 1.0
        : hourNorm >= 16.5
          ? (hourNorm - 16.5) / 2.0
          : hourNorm <= 7.5
            ? (7.5 - hourNorm) / 2.0
            : 0.0;
    sh.lanternGlassMat.emissiveIntensity =
      0.38 + nightWarmth * 1.15 + Math.sin(elapsedSeconds * 3.1) * 0.06;

    // Gentle cistern water shimmer
    sh.cisternWaterMesh.rotation.y = elapsedSeconds * 0.14;

    // Dynamic invention-unlocked architecture (hoist crane & gravity irrigation sluice)
    const invs = livingState.inventions;
    let hasHoist = false;
    let hasIrrigation = false;
    for (let i = 0; i < invs.length; i++) {
      const inv = invs[i];
      if (
        inv.worldUpgradeKey === 'pulley_hoist' ||
        inv.worldUpgradeKey === 'workshop_tools' ||
        inv.id === 'inv-pulley-hoist-rig'
      ) {
        hasHoist = true;
      }
      if (
        inv.worldUpgradeKey === 'terrace_irrigation' ||
        inv.id === 'inv-hydro-filtration-mill'
      ) {
        hasIrrigation = true;
      }
    }
    sh.hoistCraneGroup.visible = hasHoist;
    sh.irrigationChannelGroup.visible = hasIrrigation;

    // Subtle celebration ring glow on invention / milestone days
    const recentMilestone =
      livingState.settlement.recentMilestoneDay !== null &&
      livingState.settlement.recentMilestoneDay !== undefined &&
      livingState.environment.simDay - livingState.settlement.recentMilestoneDay <= 2;
    sh.milestoneRing.visible = recentMilestone;
    if (recentMilestone) {
      sh.milestoneRingMat.opacity = 0.22 + Math.sin(elapsedSeconds * 2.6) * 0.14;
      sh.milestoneRing.rotation.z = elapsedSeconds * 0.25;
    }
  }

  let activeAnimations = 0;
  let visibleActors = 0;

  // Update articulated multi-species Wildlings with cached terrain height, horizon occlusion & 1-draw-call distance LOD
  const wildlings = livingState.wildlings;
  const liveWildlingIds = new Set<string>();
  for (let idx = 0; idx < wildlings.length; idx++) {
    const w = wildlings[idx];
    liveWildlingIds.add(w.id);
    let rig = artifacts.wildlingRigs.get(w.id);
    let lodEntry = artifacts.wildlingLodEntries.get(w.id);
    if (!rig) {
      const localDisposables: Array<{ dispose: () => void }> = [];
      rig = buildWildlingRig(w, artifacts.materialLibrary, localDisposables);
      lodEntry = batchAndBuildWildlingLod(rig, localDisposables);
      artifacts.rootGroup.add(rig.group);
      artifacts.wildlingRigs.set(w.id, rig);
      artifacts.wildlingLodEntries.set(w.id, lodEntry);
      artifacts.actorDisposables.set(`wildling:${w.id}`, localDisposables);
      artifacts.actorHitTargets.push(rig.hitTarget);
    }

    const motion = syncCachedActorTransform(
      artifacts.actorMotionCache,
      w.id,
      rig.group,
      generator,
      w.coords,
      w.headingRad,
      computeWildlingAltitudeOffset(w),
      dt,
    );

    // Planet-horizon occlusion culling + 3-tier animation & 1-draw-call geometry LOD
    const hemisphereDot = cameraLocalDir ? motion.currentDir.dot(cameraLocalDir) : 1.0;
    const isBackside = hemisphereDot < -0.18;
    rig.group.visible = !isBackside;

    if (!isBackside) {
      visibleActors++;
      const lodDotThreshold = cameraDistance < 4.5 ? 0.8 : 0.56;
      const useLodProxy = Boolean(
        lodEntry?.lodProxy && (hemisphereDot < lodDotThreshold || cameraDistance > 4.95),
      );

      if (lodEntry?.lodProxy) {
        lodEntry.lodProxy.visible = useLodProxy;
        const artChildren = lodEntry.articulatedChildren;
        for (let c = 0; c < artChildren.length; c++) {
          artChildren[c].visible = !useLodProxy;
        }
      }

      if (useLodProxy) {
        if (lodEntry?.lodProxy && motion.speedNorm > 0.08) {
          lodEntry.lodProxy.position.y = Math.abs(Math.sin(elapsedSeconds * 4.5 + idx)) * 0.0022;
        }
      } else {
        const isNearVisible = hemisphereDot > 0.25 && cameraDistance < 6.8;
        if (isNearVisible || ((frameIdx + idx) & 1) === 0) {
          animateWildlingRig(rig, w, elapsedSeconds, idx, cameraDistance, {
            speedNorm: motion.speedNorm,
            turnRate: motion.turnRate,
            idleBehavior: w.navigation?.idleBehavior ?? 'none',
            dt: isNearVisible ? dt : dt * 2,
            detailLod: isNearVisible && cameraDistance < 5.6,
          });
          activeAnimations++;
        }
      }
    }
  }
  // Remove and dispose deceased Wildling rigs so GPU geometries/materials never leak
  for (const [wid, rig] of artifacts.wildlingRigs.entries()) {
    if (!liveWildlingIds.has(wid)) {
      artifacts.rootGroup.remove(rig.group);
      artifacts.wildlingRigs.delete(wid);
      artifacts.wildlingLodEntries.delete(wid);
      artifacts.actorMotionCache.delete(wid);
      const hitIdx = artifacts.actorHitTargets.indexOf(rig.hitTarget);
      if (hitIdx >= 0) artifacts.actorHitTargets.splice(hitIdx, 1);
      const key = `wildling:${wid}`;
      const localDisposables = artifacts.actorDisposables.get(key);
      if (localDisposables) {
        for (const d of localDisposables) d.dispose();
        artifacts.actorDisposables.delete(key);
      }
    }
  }

  // Dynamically mount any newly placed Habitat Intervention props without rebuilding the planet
  const interventions = livingState.foodWeb.habitatInterventions;
  for (let i = 0; i < interventions.length; i++) {
    const hab = interventions[i];
    if (!artifacts.habitatProps.has(hab.id)) {
      const prop = buildHabitatInterventionProp(hab, artifacts.materialLibrary, artifacts.disposables);
      batchStaticArchitecture(prop, new Set<THREE.Object3D>(), artifacts.disposables);
      orientOnPlanet(prop, generator, hab.coords, 0, 0.001);
      artifacts.habitatGroup.add(prop);
      artifacts.habitatProps.set(hab.id, prop);
    }
  }

  // Dynamically sync local habitat sculpt props (mount new edits & cleanly remove undone edits!)
  const sculptEdits = livingState.foodWeb.habitatSculptEdits ?? [];
  const activeSculptIds = new Set<string>();
  for (let i = 0; i < sculptEdits.length; i++) {
    const edit = sculptEdits[i];
    activeSculptIds.add(edit.id);
    if (!artifacts.sculptProps.has(edit.id)) {
      const prop = buildLocalSculptProp(edit, artifacts.materialLibrary);
      if (prop) {
        orientOnPlanet(prop, generator, edit.coords, 0, 0.001);
        artifacts.sculptGroup.add(prop);
        artifacts.sculptProps.set(edit.id, prop);
      }
    }
  }
  for (const [id, prop] of artifacts.sculptProps.entries()) {
    if (!activeSculptIds.has(id)) {
      artifacts.sculptGroup.remove(prop);
      disposePropGroup(prop);
      artifacts.sculptProps.delete(id);
    }
  }

  // Sync staged 3D construction site meshes whenever a project is added or transitions stage
  const projects = livingState.constructionProjects ?? [];
  const activeProjectIds = new Set<string>();
  for (const proj of projects) {
    activeProjectIds.add(proj.id);
    const existing = artifacts.constructionProps.get(proj.id);
    if (!existing || existing.stage !== proj.stage) {
      if (existing) {
        artifacts.constructionGroup.remove(existing.group);
        disposePropGroup(existing.group);
      }
      const rebuilt = buildConstructionSiteProp(proj, artifacts.materialLibrary);
      orientOnPlanet(rebuilt, generator, proj.coords, 0.25, 0.001);
      artifacts.constructionGroup.add(rebuilt);
      artifacts.constructionProps.set(proj.id, { group: rebuilt, stage: proj.stage });
    }
  }
  for (const [pid, entry] of artifacts.constructionProps.entries()) {
    if (!activeProjectIds.has(pid)) {
      artifacts.constructionGroup.remove(entry.group);
      disposePropGroup(entry.group);
      artifacts.constructionProps.delete(pid);
    }
  }

  // Sync visible physical stockpiles — stack heights & fill visuals mirror authoritative quantities
  const stockpiles = livingState.physicalStockpiles ?? [];
  const activeStockpileIds = new Set<string>();
  for (let i = 0; i < stockpiles.length; i++) {
    const sp = stockpiles[i];
    activeStockpileIds.add(sp.id);
    const existing = artifacts.stockpileProps.get(sp.id);
    if (!existing) {
      const built = buildPhysicalStockpileProp(sp, artifacts.materialLibrary);
      orientOnPlanet(built.group, generator, sp.coords, 0.15, 0.001);
      applyStockpileFillVisual(built.fillNode, sp.visualFillRatio);
      artifacts.stockpilesGroup.add(built.group);
      artifacts.stockpileProps.set(sp.id, {
        group: built.group,
        fillNode: built.fillNode,
        lastRatio: sp.visualFillRatio,
      });
    } else if (Math.abs(existing.lastRatio - sp.visualFillRatio) > 0.015) {
      applyStockpileFillVisual(existing.fillNode, sp.visualFillRatio);
      existing.lastRatio = sp.visualFillRatio;
    }
  }
  for (const [sid, entry] of artifacts.stockpileProps.entries()) {
    if (!activeStockpileIds.has(sid)) {
      artifacts.stockpilesGroup.remove(entry.group);
      disposePropGroup(entry.group);
      artifacts.stockpileProps.delete(sid);
    }
  }

  // Update individualized Homies with dynamic newborn spawns, cached height, smooth tangent steering, horizon occlusion & 3-tier LOD
  const homies = livingState.homies;
  const liveHomieIds = new Set<string>();
  for (let idx = 0; idx < homies.length; idx++) {
    const h = homies[idx];
    liveHomieIds.add(h.id);
    let rig = artifacts.homieRigs.get(h.id);
    if (!rig) {
      const localDisposables: Array<{ dispose: () => void }> = [];
      rig = buildIndividualHomie(h, artifacts.materialLibrary, localDisposables);
      orientOnPlanet(rig.group, generator, h.coords, h.headingRad, 0.001);
      artifacts.rootGroup.add(rig.group);
      artifacts.homieRigs.set(h.id, rig);
      artifacts.actorDisposables.set(`homie:${h.id}`, localDisposables);
      artifacts.actorHitTargets.push(rig.hitTarget);
    }
    const motion = syncCachedActorTransform(
      artifacts.actorMotionCache,
      h.id,
      rig.group,
      generator,
      h.coords,
      h.headingRad,
      0.001,
      dt,
    );
    const hemisphereDot = cameraLocalDir ? motion.currentDir.dot(cameraLocalDir) : 1.0;
    const visible = hemisphereDot >= -0.18;
    rig.group.visible = visible;
    if (visible) {
      visibleActors++;
      const lodTier: 0 | 1 | 2 =
        cameraDistance <= 4.65 && hemisphereDot >= 0.45
          ? 0
          : cameraDistance <= 6.25 && hemisphereDot >= 0.25
            ? 1
            : 2;
      animateHomie(rig, h, elapsedSeconds, idx, dt, motion.speedNorm, motion.turnRate, lodTier);
      if (lodTier < 2) activeAnimations++;
    }
  }
  // Remove and dispose deceased Homie rigs cleanly so per-Homie materials/geometries never leak
  for (const [hid, rig] of artifacts.homieRigs.entries()) {
    if (!liveHomieIds.has(hid)) {
      artifacts.rootGroup.remove(rig.group);
      artifacts.homieRigs.delete(hid);
      artifacts.actorMotionCache.delete(hid);
      const hitIdx = artifacts.actorHitTargets.indexOf(rig.hitTarget);
      if (hitIdx >= 0) artifacts.actorHitTargets.splice(hitIdx, 1);
      const key = `homie:${hid}`;
      const localDisposables = artifacts.actorDisposables.get(key);
      if (localDisposables) {
        for (const d of localDisposables) d.dispose();
        artifacts.actorDisposables.delete(key);
      }
    }
  }

  // Update dynamic weather cells using fixed atmospheric shell radius (zero terrain noise calls!)
  const weatherShellRadius = generator.params.radius + 0.122;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const vis = artifacts.weatherVisuals.get(cell.id);
    if (!vis) continue;
    const motion = syncCachedActorTransform(
      artifacts.actorMotionCache,
      `weather-${cell.id}`,
      vis.group,
      generator,
      cell.coords,
      0,
      0,
      dt,
      weatherShellRadius,
    );
    const weatherVisible = !cameraLocalDir || motion.currentDir.dot(cameraLocalDir) >= -0.28;
    vis.group.visible = weatherVisible;
    if (!weatherVisible) continue;
    vis.swirlMesh.rotation.y = elapsedSeconds * (cell.condition === 'storm' ? 0.55 : 0.24);
    vis.swirlMat.color.copy(
      cell.condition === 'storm'
        ? _weatherStormColor
        : cell.condition === 'rain'
          ? _weatherRainColor
          : cell.condition === 'drought'
            ? _weatherDroughtColor
            : _weatherClearColor,
    );
    vis.swirlMat.opacity =
      cell.condition === 'storm'
        ? 0.42
        : cell.condition === 'rain'
          ? 0.3
          : cell.condition === 'drought'
            ? 0.2
            : 0.14;
    const wet = cell.condition === 'storm' || cell.condition === 'rain';
    vis.rainLines.visible = wet;
    vis.rainMat.opacity = cell.condition === 'storm' ? 0.44 : 0.26;
  }

  return { activeAnimations, visibleActors, activeParticles };
}

function disposePropGroup(group: THREE.Group): void {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
    }
  });
}

function buildLocalSculptProp(
  edit: HabitatSculptEdit,
  matLib: MicroverseMaterialLibrary,
): THREE.Group | null {
  const g = new THREE.Group();
  g.name = `sculpt-prop-${edit.id}`;
  const m = matLib.materials;

  if (edit.tool === 'create_pool') {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.006, 14), m.basalt);
    basin.position.y = 0.002;
    g.add(basin);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.004, 14), m.oasis_water);
    water.position.y = 0.0055;
    g.add(water);
  } else if (edit.tool === 'restore_wetland') {
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.004, 14), m.oasis_water);
    pond.position.y = 0.003;
    g.add(pond);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const reed = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.036, 5), m.wetland_reed);
      reed.position.set(Math.cos(ang) * 0.048, 0.018, Math.sin(ang) * 0.048);
      reed.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
      g.add(reed);
    }
  } else if (edit.tool === 'plant_flora' || edit.tool === 'create_feeding_zone') {
    const count = edit.tool === 'plant_flora' ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + 0.3;
      const dist = 0.018 + (i % 2) * 0.022;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.028, 5), m.bark);
      trunk.position.set(Math.cos(ang) * dist, 0.014, Math.sin(ang) * dist);
      g.add(trunk);
      const canopy = new THREE.Mesh(
        new THREE.DodecahedronGeometry(edit.tool === 'plant_flora' ? 0.017 : 0.014, 0),
        i % 2 === 0 ? m.foliage_broadleaf : m.foliage_grass,
      );
      canopy.position.set(Math.cos(ang) * dist, 0.031, Math.sin(ang) * dist);
      g.add(canopy);
    }
    if (edit.tool === 'create_feeding_zone') {
      const blossom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.011, 0), m.lumen_fungi_cap);
      blossom.position.set(0, 0.012, 0);
      g.add(blossom);
    }
  } else if (edit.tool === 'place_rock_bask') {
    const slab = new THREE.Mesh(new THREE.DodecahedronGeometry(0.034, 0), m.basalt);
    slab.scale.set(1.45, 0.48, 1.18);
    slab.position.set(0, 0.012, 0);
    g.add(slab);
    const side = new THREE.Mesh(new THREE.DodecahedronGeometry(0.02, 0), m.granite);
    side.scale.set(1.2, 0.56, 1.0);
    side.position.set(0.032, 0.009, 0.016);
    g.add(side);
  } else if (edit.tool === 'place_log_shelter') {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.072, 8), m.settlement_timber);
    log.rotation.z = Math.PI * 0.5;
    log.position.set(0, 0.012, 0);
    g.add(log);
    const moss = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), m.foliage_grass);
    moss.scale.set(1.8, 0.55, 0.9);
    moss.position.set(0.008, 0.022, 0.003);
    g.add(moss);
  } else if (edit.tool === 'place_nest_perch') {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.056, 6), m.bark);
    post.position.y = 0.028;
    g.add(post);
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.044, 5), m.bark);
    branch.rotation.z = 1.05;
    branch.position.set(0.014, 0.044, 0);
    g.add(branch);
    const nest = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.004, 5, 10), m.settlement_crop);
    nest.rotation.x = Math.PI * 0.5;
    nest.position.set(0.022, 0.052, 0);
    g.add(nest);
  } else if (edit.tool === 'clear_flora') {
    const clearing = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.05, 0.0025, 12), m.settlement_terrace_soil);
    clearing.position.y = 0.002;
    g.add(clearing);
  } else {
    // raise_terrain / lower_terrain deform the terrain mesh directly; no extra clutter prop needed
    return null;
  }

  return g;
}

function buildRegionalExpeditionCampProp(
  region: RegionalCommunityRecord,
  matLib: MicroverseMaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `regional-camp-${region.id}`;
  const m = matLib.materials;

  // Compact grounded expedition shuttle hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.024, 0.095), m.basalt);
  hull.position.set(-0.04, 0.015, -0.02);
  g.add(hull);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.006, 0.036), m.settlement_clay);
  wing.position.set(-0.04, 0.012, -0.02);
  g.add(wing);

  // Two founding hearth shelters (timber-clay dome tents)
  for (const offset of [
    [0.035, 0.025],
    [0.028, -0.032],
  ] as Array<[number, number]>) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.022, 8), m.settlement_clay);
    base.position.set(offset[0], 0.011, offset[1]);
    g.add(base);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.022, 8), m.settlement_terracotta);
    roof.position.set(offset[0], 0.031, offset[1]);
    g.add(roof);
  }

  // Central hearth fire ring
  const hearth = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.007, 8), m.basalt);
  hearth.position.set(0.005, 0.004, 0);
  g.add(hearth);
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 5), m.settlement_brass);
  ember.position.set(0.005, 0.01, 0);
  g.add(ember);

  return g;
}

function buildRoyalClanPavilionProp(
  royalClan: ClanRecord,
  matLib: MicroverseMaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `royal-clan-pavilion-${royalClan.id}`;
  const m = matLib.materials;

  // Stone royal dais
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.008, 12), m.granite);
  dais.position.y = 0.004;
  g.add(dais);

  // Royal Pavilion hall
  const hall = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.028, 10), m.settlement_clay);
  hall.position.set(0.01, 0.02, 0.01);
  g.add(hall);
  const crownRoof = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.026, 10), m.settlement_brass);
  crownRoof.position.set(0.01, 0.045, 0.01);
  g.add(crownRoof);

  // Royal Banner mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0032, 0.072, 6), m.settlement_timber);
  mast.position.set(-0.024, 0.038, 0.026);
  g.add(mast);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.016, 0.003), m.settlement_brass);
  banner.position.set(-0.012, 0.064, 0.026);
  g.add(banner);

  // Grounded Royal Vessel Sovereign-0 nearby
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.024, 0.098), m.basalt);
  hull.position.set(-0.048, 0.015, -0.028);
  g.add(hull);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.007, 0.046), m.settlement_brass);
  trim.position.set(-0.048, 0.026, -0.028);
  g.add(trim);

  return g;
}

function applyStockpileFillVisual(fillNode: THREE.Object3D, ratio: number): void {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  if (clamped < 0.03) {
    fillNode.visible = false;
    fillNode.scale.set(1, 0.08, 1);
  } else {
    fillNode.visible = true;
    const yScale = 0.18 + clamped * 0.92;
    const xzScale = 0.72 + clamped * 0.34;
    fillNode.scale.set(xzScale, yScale, xzScale);
  }
}

function buildPhysicalStockpileProp(
  sp: PhysicalStockpileRecord,
  matLib: MicroverseMaterialLibrary,
): { group: THREE.Group; fillNode: THREE.Object3D } {
  const g = new THREE.Group();
  g.name = `stockpile-${sp.id}`;
  const m = matLib.materials;

  // Base pallet / foundation always stays visible so empty sites look clearly depleted
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.004, 8), m.settlement_terrace_soil);
  base.position.y = 0.002;
  g.add(base);

  const fillNode = new THREE.Group();
  fillNode.position.y = 0.004;

  if (sp.kind === 'timber_yard') {
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0048, 0.034, 6), m.settlement_timber);
      log.rotation.z = Math.PI * 0.5;
      log.position.set(0, 0.005 + i * 0.007, (i - 1) * 0.006);
      fillNode.add(log);
    }
  } else if (sp.kind === 'stone_quarry_pile') {
    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.017, 0), m.granite);
    mound.scale.set(1.2, 0.85, 1.1);
    mound.position.y = 0.012;
    fillNode.add(mound);
  } else if (sp.kind === 'food_granary') {
    const basketA = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.008, 0.018, 7), m.settlement_crop);
    basketA.position.set(-0.007, 0.009, 0.004);
    fillNode.add(basketA);
    const basketB = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.007, 0.016, 7), m.settlement_brass);
    basketB.position.set(0.008, 0.008, -0.004);
    fillNode.add(basketB);
  } else if (sp.kind === 'water_cistern') {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.01, 10), m.basalt);
    rim.position.y = 0.006;
    g.add(rim);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.01, 10), m.oasis_water);
    water.position.y = 0.006;
    fillNode.add(water);
  } else {
    // workshop_rack / ore_depot
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 0.018), m.settlement_terracotta);
    crate.position.y = 0.008;
    fillNode.add(crate);
  }

  g.add(fillNode);
  return { group: g, fillNode };
}

function buildConstructionSiteProp(
  project: ConstructionProjectRecord,
  matLib: MicroverseMaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `construction-site-${project.id}`;
  const m = matLib.materials;

  // Always lay cleared site earth pad
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.005, 10), m.settlement_clay);
  pad.position.y = 0.0025;
  g.add(pad);

  const stage = project.stage === 'halted' ? (project.previousActiveStage ?? 'site_prep') : project.stage;

  // Stakes for proposed / site_prep / gathering_materials
  if (stage === 'proposed' || stage === 'site_prep' || stage === 'gathering_materials') {
    for (const [x, z] of [
      [-0.028, -0.028],
      [0.028, -0.028],
      [-0.028, 0.028],
      [0.028, 0.028],
    ]) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0032, 0.022, 5), m.bark);
      stake.position.set(x, 0.011, z);
      g.add(stake);
    }
    if (stage === 'gathering_materials') {
      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.016), m.bark);
      stack.position.set(0, 0.009, 0.012);
      g.add(stack);
    }
    return g;
  }

  // Stone foundation slab for foundation / framing / finishing / completed
  const foundation = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.011, 0.054), m.basalt);
  foundation.position.y = 0.008;
  g.add(foundation);
  if (stage === 'foundation') return g;

  // Corner timber posts & rafters for framing / finishing
  for (const [x, z] of [
    [-0.026, -0.022],
    [0.026, -0.022],
    [-0.026, 0.022],
    [0.026, 0.022],
  ]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.036, 0.006), m.bark);
    post.position.set(x, 0.028, z);
    g.add(post);
  }
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.005, 0.006), m.bark);
  ridgeBeam.position.set(0, 0.047, 0);
  g.add(ridgeBeam);
  if (stage === 'framing') return g;

  // Walls + roof for finishing / completed
  const walls = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.03, 0.046), m.settlement_clay);
  walls.position.y = 0.026;
  g.add(walls);

  if (stage === 'completed') {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.026, 4), m.settlement_terracotta);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 0.053;
    g.add(roof);
  }

  return g;
}


/**
 * Forces actors & local props near a sculpted region to refresh their cached terrain elevation
 * so no Wildling, Homie, or prop floats or sinks after local terrain sculpting or undo.
 */
export function invalidateActorHeightsNear(
  artifacts: LivingWorldBuildArtifacts,
  generator: ProceduralPlanetGenerator,
  coords: GeoCoordinates,
  radiusDeg: number,
): void {
  const cutoff = radiusDeg * 1.65;
  for (const state of artifacts.actorMotionCache.values()) {
    if (
      Math.abs(state.lastLat - coords.lat) <= cutoff * 1.4
    ) {
      state.lastLat = Number.NaN;
      state.lastLon = Number.NaN;
    }
  }
  // Re-seat any nearby habitat or sculpt props on the updated surface height
  for (const prop of artifacts.sculptProps.values()) {
    const pos = prop.position;
    const len = pos.length();
    if (len > 0.1) {
      const surf = getTerrainSurfaceRadius(generator, pos.x / len, pos.y / len, pos.z / len);
      pos.multiplyScalar((surf.radius + 0.001) / len);
    }
  }
}

