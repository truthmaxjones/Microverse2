import type { GeoCoordinates, PlanetGenerationParams } from '../types/game';
import type {
  BedrockType,
  CrustType,
  PlateBoundaryKind,
  PlanetaryAnatomyLayer,
  PlanetaryPhysicsProfile,
  PlanetScaleTier,
  TectonicPlate,
  TectonicSample,
} from '../types/planetary';
import { createSeededRng, SeededNoise3D } from '../procedural/noise';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function localDirectionToLatLon(nx: number, ny: number, nz: number): GeoCoordinates {
  const lat = (Math.asin(clamp(ny, -1, 1)) * 180) / Math.PI;
  const lon = (Math.atan2(nz, nx) * 180) / Math.PI;
  return {
    lat: Math.round(lat * 100) / 100,
    lon: Math.round(lon * 100) / 100,
  };
}

export const EARTH_REFERENCE_PHYSICS: PlanetaryPhysicsProfile = {
  presetName: 'Earth Reference (Genesis Standard)',
  meanRadiusKm: 6371,
  equatorialRadiusKm: 6378.1,
  polarRadiusKm: 6356.8,
  flattening: 0.003353,
  renderRadiusUnits: 2.2,
  kmPerWorldUnit: Math.round((6371 / 2.2) * 100) / 100,
  kmPerDegree: Math.round(((Math.PI * 6371) / 180) * 1000) / 1000,
  massKg: 5.9722e24,
  meanDensityKgM3: 5514,
  surfaceGravityMs2: 9.81,
  rotationPeriodHours: 24.0,
  axialTiltDeg: 23.44,
  orbitalPeriodDays: 365.25,
  simDaysPerYear: 60,
  solarConstantWm2: 1361,
  surfacePressureKpa: 101.325,
  atmosphereScaleHeightKm: 8.5,
  atmosphereComposition: [
    { gas: 'Nitrogen', symbol: 'N₂', percent: 78.08 },
    { gas: 'Oxygen', symbol: 'O₂', percent: 20.95 },
    { gas: 'Argon', symbol: 'Ar', percent: 0.93 },
    { gas: 'Carbon Dioxide', symbol: 'CO₂', percent: 0.04 },
  ],
  greenhouseWarmingC: 33.0,
  meanAlbedo: 0.31,
};

/**
 * Derives a physically self-consistent planetary physics profile from generation parameters.
 * Genesis uses the Earth reference preset cleanly; other planet seeds vary radius, mass,
 * gravity, oblateness, and rotation within plausible terrestrial bounds.
 */
export function derivePlanetaryPhysicsProfile(
  params: PlanetGenerationParams,
): PlanetaryPhysicsProfile {
  const isDefaultGenesis =
    params.planetId === 'genesis-01' && params.archetype === 'temperate_genesis';

  const renderRadius = params.radius || 2.2;
  if (isDefaultGenesis) {
    const tilt = Number.isFinite(params.axialTiltDeg) ? params.axialTiltDeg : 23.44;
    return {
      ...EARTH_REFERENCE_PHYSICS,
      renderRadiusUnits: renderRadius,
      kmPerWorldUnit: Math.round((EARTH_REFERENCE_PHYSICS.meanRadiusKm / renderRadius) * 100) / 100,
      axialTiltDeg: Math.round((tilt === 18.5 ? 23.44 : tilt) * 100) / 100,
    };
  }

  const rng = createSeededRng(`${params.planetId}:${params.seed}:physics`);
  const radiusFactor = 0.86 + rng() * 0.28;
  const meanRadiusKm = Math.round(6371 * radiusFactor);
  const densityKgM3 = Math.round(5100 + rng() * 820);
  const volumeM3 = (4 / 3) * Math.PI * Math.pow(meanRadiusKm * 1000, 3);
  const massKg = volumeM3 * densityKgM3;
  const G = 6.6743e-11;
  const surfaceGravityMs2 =
    Math.round(((G * massKg) / Math.pow(meanRadiusKm * 1000, 2)) * 100) / 100;
  const rotationPeriodHours = Math.round((19 + rng() * 11) * 10) / 10;
  const omega = (2 * Math.PI) / (rotationPeriodHours * 3600);
  const flattening = clamp(
    (1.25 * omega * omega * (meanRadiusKm * 1000)) / Math.max(3, surfaceGravityMs2),
    0.0014,
    0.0095,
  );
  const equatorialRadiusKm = Math.round(meanRadiusKm * (1 + flattening / 3) * 10) / 10;
  const polarRadiusKm = Math.round(meanRadiusKm * (1 - (2 * flattening) / 3) * 10) / 10;

  return {
    ...EARTH_REFERENCE_PHYSICS,
    presetName: `${params.name} Terrestrial Model`,
    meanRadiusKm,
    equatorialRadiusKm,
    polarRadiusKm,
    flattening: Math.round(flattening * 1e6) / 1e6,
    renderRadiusUnits: renderRadius,
    kmPerWorldUnit: Math.round((meanRadiusKm / renderRadius) * 100) / 100,
    kmPerDegree: Math.round(((Math.PI * meanRadiusKm) / 180) * 1000) / 1000,
    massKg,
    meanDensityKgM3: densityKgM3,
    surfaceGravityMs2,
    rotationPeriodHours,
    axialTiltDeg: Math.round((Number.isFinite(params.axialTiltDeg) ? params.axialTiltDeg : 23.44) * 100) / 100,
  };
}

/**
 * Mean-radius-preserving oblate spheroid radial scale factor at unit-sphere height ny = sin(lat).
 * +f/3 at equator (ny=0), -2f/3 at poles (|ny|=1).
 */
export function computeOblateRadiusFactor(
  ny: number,
  flattening = EARTH_REFERENCE_PHYSICS.flattening,
): number {
  const sin2Lat = ny * ny;
  return 1 + flattening * (1 / 3 - sin2Lat);
}

/**
 * Converts Three.js camera distance from planet center into real kilometers above mean sea level.
 */
export function cameraDistanceToAltitudeKm(
  cameraDistanceUnits: number,
  physics: PlanetaryPhysicsProfile,
): number {
  const altitudeUnits = Math.max(0, cameraDistanceUnits - physics.renderRadiusUnits);
  return Math.round(altitudeUnits * physics.kmPerWorldUnit);
}

/**
 * Classifies current camera altitude into the multiscale Earth simulation zoom tier.
 */
export function classifyScaleTier(
  cameraDistanceUnits: number,
  physics: PlanetaryPhysicsProfile,
  underwaterActive = false,
): PlanetScaleTier {
  if (underwaterActive) return 'underwater';
  const altKm = cameraDistanceToAltitudeKm(cameraDistanceUnits, physics);
  if (altKm >= 4600) return 'orbital';
  if (altKm >= 1900) return 'regional';
  return 'local';
}

/**
 * Scientifically informed 8-layer internal planetary anatomy scaled to meanRadiusKm.
 */
export function buildPlanetaryAnatomyLayers(
  physics: PlanetaryPhysicsProfile,
): PlanetaryAnatomyLayer[] {
  const s = physics.meanRadiusKm / 6371;
  const rInner = Math.round(1221 * s);
  const rOuter = Math.round(3480 * s);
  const rLowerMantle = Math.round(5701 * s);
  const rUpperMantle = Math.round(6121 * s);
  const rAstheno = Math.round(6271 * s);
  const rLitho = Math.round(6331 * s);
  const rOceanic = Math.round(6341 * s);
  const rSurface = physics.meanRadiusKm;

  return [
    {
      id: 'inner_core',
      name: 'Solid Inner Core',
      innerRadiusKm: 0,
      outerRadiusKm: rInner,
      thicknessKm: `${rInner.toLocaleString()} km`,
      state: 'solid',
      temperatureRangeC: '5,200 – 5,700°C',
      densityGCm3: '12.8 – 13.1 g/cm³',
      composition: 'Crystalline Iron-Nickel Alloy (Fe-Ni)',
      roleSummary: 'Immense overburden pressure crystallizes iron-nickel, releasing latent heat that drives outer-core convection.',
      colorHex: '#fff3c4',
    },
    {
      id: 'outer_core',
      name: 'Liquid Outer Core',
      innerRadiusKm: rInner,
      outerRadiusKm: rOuter,
      thicknessKm: `${(rOuter - rInner).toLocaleString()} km`,
      state: 'liquid',
      temperatureRangeC: '4,000 – 5,200°C',
      densityGCm3: '9.9 – 12.2 g/cm³',
      composition: 'Convecting Molten Iron & Nickel with Light Sulfur/Oxygen',
      roleSummary: 'Planetary rotation and thermal convection sustain the geodynamo magnetic field shielding the atmosphere.',
      colorHex: '#f59e0b',
    },
    {
      id: 'lower_mantle',
      name: 'Lower Mantle (Mesosphere)',
      innerRadiusKm: rOuter,
      outerRadiusKm: rLowerMantle,
      thicknessKm: `${(rLowerMantle - rOuter).toLocaleString()} km`,
      state: 'ductile_solid',
      temperatureRangeC: '2,200 – 4,000°C',
      densityGCm3: '4.4 – 5.6 g/cm³',
      composition: 'Bridgmanite & Ferropericlase Magnesium Silicates',
      roleSummary: 'Slow solid-state convection transports core heat upward and spawns deep mantle plume hotspots.',
      colorHex: '#dc4b2a',
    },
    {
      id: 'upper_mantle',
      name: 'Upper Mantle Transition Zone',
      innerRadiusKm: rLowerMantle,
      outerRadiusKm: rUpperMantle,
      thicknessKm: `${(rUpperMantle - rLowerMantle).toLocaleString()} km`,
      state: 'ductile_solid',
      temperatureRangeC: '1,400 – 2,200°C',
      densityGCm3: '3.5 – 4.3 g/cm³',
      composition: 'Peridotite, Olivine, Wadsleyite & Ringwoodite',
      roleSummary: 'Mineral phase transitions store bound water and modulate ascending magma buoyancy.',
      colorHex: '#b83227',
    },
    {
      id: 'asthenosphere',
      name: 'Asthenosphere',
      innerRadiusKm: rUpperMantle,
      outerRadiusKm: rAstheno,
      thicknessKm: `${(rAstheno - rUpperMantle).toLocaleString()} km`,
      state: 'ductile_solid',
      temperatureRangeC: '1,250 – 1,450°C',
      densityGCm3: '3.3 – 3.4 g/cm³',
      composition: 'Partially Molten Ultramafic Silicate Peridotite',
      roleSummary: 'Low-viscosity mechanically weak layer enabling rigid lithospheric tectonic plates to glide and subduct.',
      colorHex: '#922b2e',
    },
    {
      id: 'lithosphere',
      name: 'Lithospheric Mantle Lid',
      innerRadiusKm: rAstheno,
      outerRadiusKm: rLitho,
      thicknessKm: `${(rLitho - rAstheno).toLocaleString()} km`,
      state: 'rigid_solid',
      temperatureRangeC: '600 – 1,250°C',
      densityGCm3: '3.2 – 3.3 g/cm³',
      composition: 'Cool Rigid Depleted Peridotite',
      roleSummary: 'Forms the strong mechanical keel beneath oceanic and continental tectonic plates.',
      colorHex: '#6b3e3b',
    },
    {
      id: 'oceanic_crust',
      name: 'Oceanic Crust',
      innerRadiusKm: rLitho,
      outerRadiusKm: rOceanic,
      thicknessKm: '6 – 10 km',
      state: 'rigid_solid',
      temperatureRangeC: '2 – 600°C',
      densityGCm3: '2.95 – 3.05 g/cm³',
      composition: 'Mafic Pillow Basalt, Sheeted Diabase & Gabbro',
      roleSummary: 'Continuously forged at divergent mid-ocean ridges and recycled into deep subduction trenches.',
      colorHex: '#2563eb',
    },
    {
      id: 'continental_crust',
      name: 'Continental Crust',
      innerRadiusKm: rOceanic,
      outerRadiusKm: rSurface,
      thicknessKm: '35 – 65 km',
      state: 'rigid_solid',
      temperatureRangeC: '-40 – 550°C',
      densityGCm3: '2.65 – 2.75 g/cm³',
      composition: 'Buoyant Granitic Shields, Metamorphic Belts & Sedimentary Basins',
      roleSummary: 'Buoyant cratons and orogenic belts host continents, watersheds, fertile soils, and terrestrial biospheres.',
      colorHex: '#3b8c5a',
    },
  ];
}

export interface MantleHotspot {
  id: string;
  name: string;
  dir: [number, number, number];
  coords: GeoCoordinates;
  strength: number;
}

const PLATE_NAMES = [
  'Aurelia Craton Plate',
  'Verdantia Continental Plate',
  'Thalassa Oceanic Plate',
  'Borealis Shield Plate',
  'Solis Ridge Plate',
  'Pelagia Abyssal Plate',
  'Cinder Arc Plate',
  'Australis Shelf Plate',
  'Orogenia Belt Plate',
  'Zephyr Basin Plate',
  'Hyperion Rift Plate',
  'Abyssal Trench Plate',
];

const PLATE_COLORS = [
  '#38bdf8',
  '#34d399',
  '#60a5fa',
  '#f59e0b',
  '#a78bfa',
  '#2dd4bf',
  '#fb7185',
  '#facc15',
  '#4ade80',
  '#818cf8',
  '#fb923c',
  '#22d3ee',
];

const HOTSPOT_NAMES = [
  'Ignis Plume',
  'Aether Caldera Plume',
  'Kestrel Seamount Chain',
  'Obsidian Mantle Vent',
];

/**
 * Deterministic 12-plate global tectonics model with Voronoi + domain-warped boundaries,
 * relative plate motion velocity vectors (cm/yr), boundary stress classification,
 * convergent orogeny / subduction trenches, divergent ridges / rifts, transform faults,
 * and 4 mantle plume hotspots.
 */
export class PlanetaryTectonicModel {
  public readonly planetId: string;
  public readonly seed: string;
  public readonly plates: TectonicPlate[];
  public readonly hotspots: MantleHotspot[];
  private readonly warpNoise: SeededNoise3D;
  private readonly detailNoise: SeededNoise3D;

  constructor(planetId: string, seed: string) {
    this.planetId = planetId;
    this.seed = seed;
    const rng = createSeededRng(`${planetId}:${seed}:tectonics-v6`);
    this.warpNoise = new SeededNoise3D(`${planetId}:${seed}:tectonic-warp`);
    this.detailNoise = new SeededNoise3D(`${planetId}:${seed}:tectonic-detail`);

    const count = 12;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const plates: TectonicPlate[] = [];

    for (let i = 0; i < count; i++) {
      // Fibonacci sphere distribution with deterministic jitter
      const baseY = 1 - ((i + 0.5) / count) * 2;
      const r = Math.sqrt(Math.max(0, 1 - baseY * baseY));
      const theta = goldenAngle * i + (rng() - 0.5) * 0.65;
      let sx = Math.cos(theta) * r + (rng() - 0.5) * 0.24;
      let sy = clamp(baseY + (rng() - 0.5) * 0.24, -0.94, 0.94);
      let sz = Math.sin(theta) * r + (rng() - 0.5) * 0.24;
      const sLen = Math.hypot(sx, sy, sz) || 1;
      sx /= sLen;
      sy /= sLen;
      sz /= sLen;

      // 5 continental plates + 7 oceanic plates (Earth-like ~41% continental crust / ~59% oceanic)
      const crustType: CrustType = i < 5 ? 'continental' : 'oceanic';

      // Random tangent motion vector on unit sphere
      let rx = rng() * 2 - 1;
      let ry = rng() * 2 - 1;
      let rz = rng() * 2 - 1;
      const dot = rx * sx + ry * sy + rz * sz;
      rx -= dot * sx;
      ry -= dot * sy;
      rz -= dot * sz;
      const mLen = Math.hypot(rx, ry, rz) || 1;
      const speedCmPerYear =
        crustType === 'oceanic'
          ? Math.round((3.4 + rng() * 6.2) * 10) / 10
          : Math.round((1.5 + rng() * 4.2) * 10) / 10;

      plates.push({
        id: `plate-${i + 1}`,
        name: PLATE_NAMES[i % PLATE_NAMES.length],
        crustType,
        seedDir: [sx, sy, sz],
        seedCoords: localDirectionToLatLon(sx, sy, sz),
        motionVec: [
          (rx / mLen) * speedCmPerYear,
          (ry / mLen) * speedCmPerYear,
          (rz / mLen) * speedCmPerYear,
        ],
        speedCmPerYear,
        ageMa:
          crustType === 'continental'
            ? Math.round(900 + rng() * 2200)
            : Math.round(25 + rng() * 165),
        crustThicknessKm:
          crustType === 'continental'
            ? Math.round(38 + rng() * 24)
            : Math.round(6 + rng() * 4),
        densityGCm3:
          crustType === 'continental'
            ? Math.round((2.66 + rng() * 0.1) * 100) / 100
            : Math.round((2.96 + rng() * 0.08) * 100) / 100,
        mantleConvectionDrive: Math.round((rng() * 2 - 1) * 100) / 100,
        areaFraction: 1 / count,
        colorHex: PLATE_COLORS[i % PLATE_COLORS.length],
      });
    }

    this.plates = plates;

    // 4 deterministic deep mantle plume hotspots
    const hotspots: MantleHotspot[] = [];
    for (let h = 0; h < 4; h++) {
      const hy = -0.65 + (h / 3) * 1.3 + (rng() - 0.5) * 0.2;
      const hr = Math.sqrt(Math.max(0.05, 1 - hy * hy));
      const hAng = rng() * Math.PI * 2;
      const hx = Math.cos(hAng) * hr;
      const hz = Math.sin(hAng) * hr;
      const hLen = Math.hypot(hx, hy, hz) || 1;
      const dir: [number, number, number] = [hx / hLen, hy / hLen, hz / hLen];
      hotspots.push({
        id: `hotspot-${h + 1}`,
        name: HOTSPOT_NAMES[h],
        dir,
        coords: localDirectionToLatLon(dir[0], dir[1], dir[2]),
        strength: Math.round((0.68 + rng() * 0.3) * 100) / 100,
      });
    }
    this.hotspots = hotspots;

    // Measure true spherical area fraction across a coarse Fibonacci sample grid
    const counts = new Array<number>(plates.length).fill(0);
    const areaSamples = 640;
    for (let k = 0; k < areaSamples; k++) {
      const y = 1 - ((k + 0.5) / areaSamples) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const th = goldenAngle * k;
      const sample = this.sampleDirection(Math.cos(th) * r, y, Math.sin(th) * r);
      const idx = this.plates.findIndex((p) => p.id === sample.plateId);
      if (idx >= 0) counts[idx]++;
    }
    for (let i = 0; i < plates.length; i++) {
      plates[i].areaFraction = Math.round((counts[i] / areaSamples) * 1000) / 1000;
    }
  }

  public sampleDirection(nx: number, ny: number, nz: number): TectonicSample {
    // Organic domain warp so plate margins look naturally sinuous rather than straight polygons
    const wx = nx + this.warpNoise.fbm3D(nx * 2.1 + 3.1, ny * 2.1, nz * 2.1, 3, 2.0, 0.5) * 0.16;
    const wy = ny + this.warpNoise.fbm3D(nx * 2.1, ny * 2.1 + 7.4, nz * 2.1, 3, 2.0, 0.5) * 0.16;
    const wz = nz + this.warpNoise.fbm3D(nx * 2.1, ny * 2.1, nz * 2.1 + 11.2, 3, 2.0, 0.5) * 0.16;
    const wLen = Math.hypot(wx, wy, wz) || 1;
    const qx = wx / wLen;
    const qy = wy / wLen;
    const qz = wz / wLen;

    let bestIdx = 0;
    let secondIdx = 1;
    let bestDot = -2;
    let secondDot = -2;

    for (let i = 0; i < this.plates.length; i++) {
      const sd = this.plates[i].seedDir;
      const d = qx * sd[0] + qy * sd[1] + qz * sd[2];
      if (d > bestDot) {
        secondDot = bestDot;
        secondIdx = bestIdx;
        bestDot = d;
        bestIdx = i;
      } else if (d > secondDot) {
        secondDot = d;
        secondIdx = i;
      }
    }

    const plateA = this.plates[bestIdx];
    const plateB = this.plates[secondIdx];

    // Margin proximity: 0 in deep plate interior, 1 directly on Voronoi boundary
    const marginGap = Math.max(0, bestDot - secondDot);
    const boundaryProximity = clamp(1 - marginGap / 0.19, 0, 1);

    // Compute direction from plateA center toward plateB center (boundary normal)
    const tx = plateB.seedDir[0] - plateA.seedDir[0];
    const ty = plateB.seedDir[1] - plateA.seedDir[1];
    const tz = plateB.seedDir[2] - plateA.seedDir[2];
    const tLen = Math.hypot(tx, ty, tz) || 1;
    const bx = tx / tLen;
    const by = ty / tLen;
    const bz = tz / tLen;

    // Relative velocity: vRel = vA - vB. Positive projection onto A->B means convergence!
    const dvx = plateA.motionVec[0] - plateB.motionVec[0];
    const dvy = plateA.motionVec[1] - plateB.motionVec[1];
    const dvz = plateA.motionVec[2] - plateB.motionVec[2];
    const convergenceCmYr = Math.round((dvx * bx + dvy * by + dvz * bz) * 100) / 100;

    // Tangential strike-slip shear component
    const totalRelSq = dvx * dvx + dvy * dvy + dvz * dvz;
    const shearCmYr =
      Math.round(Math.sqrt(Math.max(0, totalRelSq - convergenceCmYr * convergenceCmYr)) * 100) /
      100;

    let boundaryKind: PlateBoundaryKind = 'interior';
    if (boundaryProximity > 0.24) {
      if (convergenceCmYr > 1.35) {
        boundaryKind =
          plateA.crustType === 'continental' && plateB.crustType === 'continental'
            ? 'convergent_orogeny'
            : 'convergent_subduction';
      } else if (convergenceCmYr < -1.35) {
        boundaryKind =
          plateA.crustType === 'continental' && plateB.crustType === 'continental'
            ? 'divergent_rift'
            : 'divergent_ridge';
      } else {
        boundaryKind = 'transform_fault';
      }
    }

    // Hotspot volcanic proximity
    let hotspotHeat = 0;
    for (const hs of this.hotspots) {
      const hDot = nx * hs.dir[0] + ny * hs.dir[1] + nz * hs.dir[2];
      const ang = Math.acos(clamp(hDot, -1, 1));
      if (ang < 0.22) {
        hotspotHeat = Math.max(hotspotHeat, (1 - ang / 0.22) * hs.strength);
      }
    }

    const pSmooth = boundaryProximity * boundaryProximity * (3 - 2 * boundaryProximity);
    let tectonicElevationDelta = plateA.crustType === 'continental' ? 0.11 : -0.14;
    let orogenyFactor = 0;
    let trenchFactor = 0;
    let volcanicPotential = hotspotHeat;
    let seismicPotential = pSmooth * 0.4;

    if (boundaryKind === 'convergent_orogeny') {
      orogenyFactor = pSmooth * clamp(convergenceCmYr / 6.5, 0.35, 1.0);
      tectonicElevationDelta += orogenyFactor * 0.22;
      seismicPotential = Math.max(seismicPotential, pSmooth * 0.92);
      volcanicPotential = Math.max(volcanicPotential, pSmooth * 0.28);
    } else if (boundaryKind === 'convergent_subduction') {
      const intensity = clamp(convergenceCmYr / 7.5, 0.35, 1.0);
      if (plateA.crustType === 'oceanic') {
        // Subducting oceanic slab forms deep abyssal trench
        trenchFactor = pSmooth * intensity;
        tectonicElevationDelta -= trenchFactor * 0.16;
      } else {
        // Overriding continental plate builds volcanic coastal cordillera
        orogenyFactor = pSmooth * intensity * 0.85;
        tectonicElevationDelta += orogenyFactor * 0.18;
      }
      volcanicPotential = Math.max(volcanicPotential, pSmooth * 0.88);
      seismicPotential = Math.max(seismicPotential, pSmooth * 0.96);
    } else if (boundaryKind === 'divergent_ridge') {
      tectonicElevationDelta += pSmooth * 0.08;
      volcanicPotential = Math.max(volcanicPotential, pSmooth * 0.64);
      seismicPotential = Math.max(seismicPotential, pSmooth * 0.52);
    } else if (boundaryKind === 'divergent_rift') {
      tectonicElevationDelta -= pSmooth * 0.09;
      volcanicPotential = Math.max(volcanicPotential, pSmooth * 0.68);
      seismicPotential = Math.max(seismicPotential, pSmooth * 0.62);
    } else if (boundaryKind === 'transform_fault') {
      seismicPotential = Math.max(seismicPotential, pSmooth * clamp(shearCmYr / 6, 0.4, 0.95));
    }

    if (hotspotHeat > 0.25) {
      tectonicElevationDelta += hotspotHeat * 0.12;
    }

    // Bedrock rock province classification from crust + tectonic setting + subtle craton noise
    const rockNoise = this.detailNoise.noise3D(nx * 3.5, ny * 3.5, nz * 3.5);
    let bedrockType: BedrockType;
    if (hotspotHeat > 0.42 || (boundaryKind === 'convergent_subduction' && plateA.crustType === 'continental' && pSmooth > 0.45)) {
      bedrockType = 'volcanic_arc';
    } else if (boundaryKind === 'divergent_rift') {
      bedrockType = 'rift_basalt';
    } else if (boundaryKind === 'convergent_orogeny' && pSmooth > 0.38) {
      bedrockType = 'metamorphic_belt';
    } else if (plateA.crustType === 'oceanic') {
      bedrockType = boundaryProximity > 0.55 && rockNoise > 0.2 ? 'limestone_shelf' : 'basalt_oceanic';
    } else if (rockNoise > 0.22) {
      bedrockType = 'granite_shield';
    } else if (rockNoise < -0.25) {
      bedrockType = 'limestone_shelf';
    } else {
      bedrockType = 'sedimentary_basin';
    }

    return {
      plateId: plateA.id,
      plateName: plateA.name,
      neighborPlateId: plateB.id,
      crustType: plateA.crustType,
      boundaryKind,
      boundaryProximity: Math.round(boundaryProximity * 1000) / 1000,
      convergenceCmYr,
      shearCmYr,
      tectonicElevationDelta: clamp(tectonicElevationDelta, -0.28, 0.34),
      orogenyFactor: clamp(orogenyFactor, 0, 1),
      trenchFactor: clamp(trenchFactor, 0, 1),
      volcanicPotential: clamp(volcanicPotential, 0, 1),
      seismicPotential: clamp(seismicPotential, 0, 1),
      bedrockType,
    };
  }
}

const tectonicModelCache = new Map<string, PlanetaryTectonicModel>();

export function getPlanetaryTectonicModel(
  planetId: string,
  seed: string,
): PlanetaryTectonicModel {
  const key = `${planetId}::${seed}`;
  const cached = tectonicModelCache.get(key);
  if (cached) return cached;
  const model = new PlanetaryTectonicModel(planetId, seed);
  if (tectonicModelCache.size > 8) {
    const first = tectonicModelCache.keys().next().value;
    if (first) tectonicModelCache.delete(first);
  }
  tectonicModelCache.set(key, model);
  return model;
}
