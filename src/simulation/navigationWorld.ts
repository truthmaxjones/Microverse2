import type { BiomeType, GeoCoordinates } from '../types/game';
import type {
  FunctionalSpeciesId,
  HabitatIntervention,
  HabitatSculptEdit,
  WildlingGoal,
  WildlingIndividual,
} from '../types/livingUniverse';
import {
  ProceduralPlanetGenerator,
  latLonToDirection,
} from '../procedural/planetGenerator';
import { angularDistanceDeg, generateLivingSurfaceLayout } from './weatherAndSurface';

export interface SurfaceObstacle {
  id: string;
  kind: 'cliff' | 'outcrop' | 'tree' | 'settlement';
  coords: GeoCoordinates;
  radiusDeg: number;
}

export type ResourceAnchorKind =
  | 'water'
  | 'forage'
  | 'shelter'
  | 'coastal_shelf'
  | 'wetland'
  | 'vista'
  | 'basking_rock'
  | 'flower_patch';

export interface EcologicalResourceAnchor {
  id: string;
  kind: ResourceAnchorKind;
  label: string;
  biome: BiomeType;
  coords: GeoCoordinates;
  richness: number; // 0..1
  dynamicSculpt?: boolean;
}

export interface NavigationSampleEvaluation {
  traversable: boolean;
  isLand: boolean;
  biome: BiomeType;
  elevation: number;
  slope: number;
  obstaclePenalty: number;
  blockedByObstacle: boolean;
}

export interface DestinationSelectionResult {
  destination: GeoCoordinates;
  label: string;
  waypoints: GeoCoordinates[];
  distanceDeg: number;
}

export interface SteeredMoveResult {
  nextCoords: GeoCoordinates;
  headingRad: number;
  movedDeg: number;
  speedDegPerHour: number;
  blocked: boolean;
  waterEntry: boolean;
}

const GRID_LAT_BINS = 18;
const GRID_LON_BINS = 36;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function wrapLon(lon: number): number {
  let out = lon;
  while (out > 180) out -= 360;
  while (out < -180) out += 360;
  return out;
}

export function deltaLonShortest(fromLon: number, toLon: number): number {
  let d = toLon - fromLon;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export function headingBetweenCoords(from: GeoCoordinates, to: GeoCoordinates): number {
  const latRad = (from.lat * Math.PI) / 180;
  const cosLat = Math.max(0.28, Math.cos(latRad));
  const dLat = to.lat - from.lat;
  const dLonScaled = deltaLonShortest(from.lon, to.lon) * cosLat;
  return Math.atan2(dLonScaled, dLat);
}

export function stepCoordsAlongHeading(
  from: GeoCoordinates,
  headingRad: number,
  stepDeg: number,
): GeoCoordinates {
  const latRad = (from.lat * Math.PI) / 180;
  const cosLat = Math.max(0.28, Math.cos(latRad));
  const nextLat = clamp(from.lat + Math.cos(headingRad) * stepDeg, -76, 76);
  const nextLon = wrapLon(from.lon + (Math.sin(headingRad) * stepDeg) / cosLat);
  return { lat: nextLat, lon: nextLon };
}

export function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Cached planetary navigation index per planet seed:
 * - Spatial obstacle grid (cliffs, outcrops, dense trees, settlement)
 * - Ecological resource anchor catalog (water, forage, shelter, coastal shelves, wetlands, vistas, basking rocks, flower patches)
 * - Incremental local sculpt anchor syncing (never rebuilds the entire planet graph on local edits)
 */
export class PlanetaryNavigationWorld {
  public readonly seed: string;
  public readonly obstacles: SurfaceObstacle[] = [];
  public readonly anchors: EcologicalResourceAnchor[] = [];
  private readonly obstacleCells = new Map<number, SurfaceObstacle[]>();
  private readonly settlementCoords: GeoCoordinates;
  private lastSculptSignature = '';

  constructor(generator: ProceduralPlanetGenerator, settlementCoords?: GeoCoordinates) {
    this.seed = generator.params.seed;
    const features = generator.generateDiscoverableFeatures();
    const proto = features.find((f) => f.category === 'proto_habitat');
    this.settlementCoords = settlementCoords ?? proto?.coords ?? { lat: 14, lon: 22 };

    const layout = generateLivingSurfaceLayout(generator, 190, 90);

    // 1. Settlement obstacle core
    this.addObstacle({
      id: 'obs-settlement-core',
      kind: 'settlement',
      coords: this.settlementCoords,
      radiusDeg: 1.55,
    });

    // 2. Geological obstacles, basking ledges & freshwater oases
    for (const prop of layout.geoProps) {
      if (prop.kind === 'basalt_cliff') {
        this.addObstacle({
          id: `obs-${prop.id}`,
          kind: 'cliff',
          coords: prop.coords,
          radiusDeg: 1.15 + prop.scale * 0.35,
        });
        this.anchors.push({
          id: `anc-bask-${prop.id}`,
          kind: 'basking_rock',
          label: 'Sun-Warmed Basalt Ledge',
          biome: prop.biome,
          coords: prop.coords,
          richness: 0.88,
        });
      } else if (prop.kind === 'mineral_outcrop') {
        this.addObstacle({
          id: `obs-${prop.id}`,
          kind: 'outcrop',
          coords: prop.coords,
          radiusDeg: 0.72 + prop.scale * 0.25,
        });
        this.anchors.push({
          id: `anc-bask-${prop.id}`,
          kind: 'basking_rock',
          label: 'Mineral Basking Outcrop',
          biome: prop.biome,
          coords: prop.coords,
          richness: 0.92,
        });
      } else if (prop.kind === 'freshwater_oasis') {
        this.anchors.push({
          id: `anc-${prop.id}`,
          kind: 'water',
          label: 'Freshwater Oasis',
          biome: prop.biome,
          coords: prop.coords,
          richness: 0.95,
        });
        this.anchors.push({
          id: `anc-wet-${prop.id}`,
          kind: 'wetland',
          label: 'Oasis Wetland Bank',
          biome: prop.biome,
          coords: prop.coords,
          richness: 0.9,
        });
      }
    }

    // 3. Flora groves (foraging, shelter, flower patches, and large trunk obstacles)
    for (let i = 0; i < layout.floraSites.length; i++) {
      const f = layout.floraSites[i];
      if ((f.kind === 'temperate_tree' || f.kind === 'alpine_pine') && i % 3 === 0) {
        this.addObstacle({
          id: `obs-${f.id}`,
          kind: 'tree',
          coords: f.coords,
          radiusDeg: 0.45 + f.scale * 0.16,
        });
      }
      if (i % 2 === 0) {
        if (f.kind === 'temperate_tree' || f.kind === 'canopy_fern') {
          this.anchors.push({
            id: `anc-for-${f.id}`,
            kind: 'forage',
            label: f.biome === 'lush_forest' ? 'Canopy Berry Grove' : 'Woodland Meadow',
            biome: f.biome,
            coords: f.coords,
            richness: 0.72 + f.suitability * 0.28,
          });
          if (i % 4 === 0) {
            this.anchors.push({
              id: `anc-shl-${f.id}`,
              kind: 'shelter',
              label: 'Dense Canopy Shelter',
              biome: f.biome,
              coords: f.coords,
              richness: 0.82,
            });
          }
        } else if (f.kind === 'wetland_reed') {
          this.anchors.push({
            id: `anc-wet-${f.id}`,
            kind: 'wetland',
            label: 'Tidal Reed Marsh',
            biome: f.biome,
            coords: f.coords,
            richness: 0.88,
          });
          this.anchors.push({
            id: `anc-wat-${f.id}`,
            kind: 'water',
            label: 'Coastal Reed Creek',
            biome: f.biome,
            coords: f.coords,
            richness: 0.8,
          });
        } else if (f.kind === 'meadow_shrub' || f.kind === 'alien_lumen_fungi') {
          this.anchors.push({
            id: `anc-for-${f.id}`,
            kind: 'forage',
            label: f.kind === 'alien_lumen_fungi' ? 'Lumen Spore Glade' : 'Flowering Steppe Patch',
            biome: f.biome,
            coords: f.coords,
            richness: 0.78,
          });
          this.anchors.push({
            id: `anc-flw-${f.id}`,
            kind: 'flower_patch',
            label: f.kind === 'alien_lumen_fungi' ? 'Spore Blossom Patch' : 'Sunlit Wildflower Glade',
            biome: f.biome,
            coords: f.coords,
            richness: 0.86,
          });
        } else if (f.kind === 'alpine_pine' && i % 4 === 0) {
          this.anchors.push({
            id: `anc-vis-${f.id}`,
            kind: 'vista',
            label: 'Highland Ridge Overlook',
            biome: f.biome,
            coords: f.coords,
            richness: 0.76,
          });
        }
      }
    }

    // 4. Planetary grid anchors for coastal shelves, shorelines, basking ridges & vistas
    let shelfIdx = 0;
    let shoreIdx = 0;
    let vistaIdx = 0;
    let baskIdx = 0;
    for (let lat = -58; lat <= 58; lat += 11) {
      for (let lon = -170; lon <= 170; lon += 14) {
        const dir = latLonToDirection(lat, lon);
        const s = generator.sampleDirection(dir[0], dir[1], dir[2]);
        if (!s.isLand && s.elevation < -0.025 && s.elevation > -0.24) {
          this.anchors.push({
            id: `anc-shelf-${shelfIdx++}`,
            kind: 'coastal_shelf',
            label: s.elevation > -0.11 ? 'Sunlit Reef Shelf' : 'Pelagic Plankton Drift',
            biome: s.biome,
            coords: { lat, lon },
            richness: s.elevation > -0.11 ? 0.92 : 0.78,
          });
        } else if (s.isLand && s.biome === 'shoreline') {
          this.anchors.push({
            id: `anc-shore-${shoreIdx++}`,
            kind: 'wetland',
            label: 'Mist-Washed Shoreline',
            biome: s.biome,
            coords: { lat, lon },
            richness: 0.85,
          });
          this.anchors.push({
            id: `anc-swat-${shoreIdx}`,
            kind: 'water',
            label: 'Tidal Estuary',
            biome: s.biome,
            coords: { lat, lon },
            richness: 0.78,
          });
        } else if (
          s.isLand &&
          (s.biome === 'highland_steppe' || s.biome === 'arid_basin' || s.biome === 'alpine_mountain') &&
          s.elevation < 0.42
        ) {
          this.anchors.push({
            id: `anc-gridbask-${baskIdx++}`,
            kind: 'basking_rock',
            label: s.biome === 'arid_basin' ? 'Sun-Baked Basalt Shelf' : 'Warm Highland Outcrop',
            biome: s.biome,
            coords: { lat, lon },
            richness: 0.82,
          });
        } else if (
          s.isLand &&
          (s.biome === 'lush_forest' || s.biome === 'temperate_plains' || s.biome === 'highland_steppe') &&
          s.habitabilityIndex > 52
        ) {
          this.anchors.push({
            id: `anc-vista-${vistaIdx++}`,
            kind: 'vista',
            label:
              s.biome === 'lush_forest'
                ? 'Deep Woodland Expanse'
                : s.biome === 'temperate_plains'
                  ? 'Wind-Swept Savanna'
                  : 'Sunlit Highland Terrace',
            biome: s.biome,
            coords: { lat, lon },
            richness: s.habitabilityIndex / 100,
          });
        }
      }
    }

    // 5. Discoverable landmarks as high-curiosity vistas
    for (const feat of features) {
      this.anchors.push({
        id: `anc-feat-${feat.id}`,
        kind: 'vista',
        label: feat.name,
        biome: feat.biome,
        coords: feat.coords,
        richness: 0.92,
      });
    }
  }

  /**
   * Incrementally synchronizes player local habitat sculpt edits into navigation anchors
   * without regenerating the underlying planetary obstacle/anchor index.
   */
  public syncSculptEdits(
    edits: readonly HabitatSculptEdit[] | undefined,
    generator: ProceduralPlanetGenerator,
  ): void {
    const sig = !edits || edits.length === 0 ? '' : edits.map((e) => e.id).join('|');
    if (sig === this.lastSculptSignature) return;
    this.lastSculptSignature = sig;

    // Remove previous dynamic sculpt anchors in-place
    for (let i = this.anchors.length - 1; i >= 0; i--) {
      if (this.anchors[i].dynamicSculpt) {
        this.anchors.splice(i, 1);
      }
    }
    if (!edits || edits.length === 0) return;

    for (let i = 0; i < edits.length; i++) {
      const e = edits[i];
      const biome = generator.sampleAtLatLon(e.coords.lat, e.coords.lon).biome;
      if (e.tool === 'create_pool') {
        this.anchors.push(
          { id: `anc-sculpt-${e.id}-w`, kind: 'water', label: e.label, biome, coords: e.coords, richness: 0.98, dynamicSculpt: true },
          { id: `anc-sculpt-${e.id}-m`, kind: 'wetland', label: e.label, biome, coords: e.coords, richness: 0.94, dynamicSculpt: true },
        );
      } else if (e.tool === 'restore_wetland') {
        this.anchors.push(
          { id: `anc-sculpt-${e.id}-m`, kind: 'wetland', label: e.label, biome, coords: e.coords, richness: 0.98, dynamicSculpt: true },
          { id: `anc-sculpt-${e.id}-f`, kind: 'flower_patch', label: e.label, biome, coords: e.coords, richness: 0.88, dynamicSculpt: true },
        );
      } else if (e.tool === 'plant_flora' || e.tool === 'create_feeding_zone') {
        this.anchors.push(
          { id: `anc-sculpt-${e.id}-for`, kind: 'forage', label: e.label, biome, coords: e.coords, richness: 0.96, dynamicSculpt: true },
          { id: `anc-sculpt-${e.id}-flw`, kind: 'flower_patch', label: e.label, biome, coords: e.coords, richness: 0.96, dynamicSculpt: true },
        );
      } else if (e.tool === 'place_rock_bask' || e.tool === 'raise_terrain') {
        this.anchors.push({
          id: `anc-sculpt-${e.id}-bask`,
          kind: 'basking_rock',
          label: e.label,
          biome,
          coords: e.coords,
          richness: 0.98,
          dynamicSculpt: true,
        });
      } else if (e.tool === 'place_log_shelter' || e.tool === 'place_nest_perch') {
        this.anchors.push(
          { id: `anc-sculpt-${e.id}-shl`, kind: 'shelter', label: e.label, biome, coords: e.coords, richness: 0.96, dynamicSculpt: true },
          { id: `anc-sculpt-${e.id}-for`, kind: 'forage', label: e.label, biome, coords: e.coords, richness: 0.84, dynamicSculpt: true },
        );
      }
    }
  }

  private cellKey(lat: number, lon: number): number {
    const la = clamp(Math.floor(((lat + 90) / 180) * GRID_LAT_BINS), 0, GRID_LAT_BINS - 1);
    const lo = clamp(Math.floor(((wrapLon(lon) + 180) / 360) * GRID_LON_BINS), 0, GRID_LON_BINS - 1);
    return la * GRID_LON_BINS + lo;
  }

  private addObstacle(obs: SurfaceObstacle): void {
    this.obstacles.push(obs);
    const key = this.cellKey(obs.coords.lat, obs.coords.lon);
    const bucket = this.obstacleCells.get(key);
    if (bucket) {
      bucket.push(obs);
    } else {
      this.obstacleCells.set(key, [obs]);
    }
  }

  public queryNearbyObstacles(coords: GeoCoordinates, maxRadiusDeg = 4.2): SurfaceObstacle[] {
    const laCenter = clamp(
      Math.floor(((coords.lat + 90) / 180) * GRID_LAT_BINS),
      0,
      GRID_LAT_BINS - 1,
    );
    const loCenter = clamp(
      Math.floor(((wrapLon(coords.lon) + 180) / 360) * GRID_LON_BINS),
      0,
      GRID_LON_BINS - 1,
    );
    const out: SurfaceObstacle[] = [];
    for (let dla = -1; dla <= 1; dla++) {
      const la = laCenter + dla;
      if (la < 0 || la >= GRID_LAT_BINS) continue;
      for (let dlo = -1; dlo <= 1; dlo++) {
        const lo = (loCenter + dlo + GRID_LON_BINS) % GRID_LON_BINS;
        const bucket = this.obstacleCells.get(la * GRID_LON_BINS + lo);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const obs = bucket[i];
          if (angularDistanceDeg(coords, obs.coords) <= maxRadiusDeg + obs.radiusDeg) {
            out.push(obs);
          }
        }
      }
    }
    return out;
  }

  public evaluatePoint(
    generator: ProceduralPlanetGenerator,
    speciesId: FunctionalSpeciesId,
    coords: GeoCoordinates,
    isAirborne = false,
  ): NavigationSampleEvaluation {
    const dir = latLonToDirection(coords.lat, coords.lon);
    const s = generator.sampleDirection(dir[0], dir[1], dir[2]);

    // Strictly aquatic Opalfin
    if (speciesId === 'opalfin') {
      const ok = !s.isLand && s.elevation <= -0.015;
      return {
        traversable: ok,
        isLand: s.isLand,
        biome: s.biome,
        elevation: s.elevation,
        slope: 0,
        obstaclePenalty: 0,
        blockedByObstacle: false,
      };
    }

    // Airborne Prismwing or Glimmerdart
    if ((speciesId === 'prismwing' || speciesId === 'glimmerdart') && isAirborne) {
      // Glimmerdart avoids deep open ocean far from land & frozen peaks
      const ok =
        speciesId === 'prismwing'
          ? true
          : (s.isLand || s.elevation > -0.14) && s.biome !== 'polar_ice' && s.biome !== 'snow_peak';
      return {
        traversable: ok,
        isLand: s.isLand,
        biome: s.biome,
        elevation: s.elevation,
        slope: 0,
        obstaclePenalty: 0,
        blockedByObstacle: false,
      };
    }

    let basicOk = false;
    let maxSlope = 0.3;
    if (speciesId === 'prismwing') {
      basicOk = s.isLand && s.elevation < 0.52;
      maxSlope = 0.42;
    } else if (speciesId === 'glimmerdart') {
      basicOk = s.isLand && s.elevation < 0.36 && s.biome !== 'polar_ice' && s.biome !== 'snow_peak';
      maxSlope = 0.44;
    } else if (speciesId === 'dewhopper') {
      basicOk = (s.isLand && s.elevation < 0.24) || (!s.isLand && s.elevation > -0.14);
      maxSlope = 0.28;
    } else if (speciesId === 'emerald_runner') {
      basicOk = s.isLand && s.elevation < 0.48 && s.biome !== 'polar_ice' && s.biome !== 'snow_peak';
      maxSlope = 0.48; // Agile climber handles rocky outcrops & steep ledges
    } else if (speciesId === 'obsidian_shellback') {
      basicOk = s.isLand && s.elevation < 0.42 && s.biome !== 'polar_ice' && s.biome !== 'snow_peak';
      maxSlope = 0.24; // Heavy armored reptile prefers stable ledges over sheer cliffs
    } else if (speciesId === 'jewelback') {
      basicOk = s.isLand && s.elevation < 0.4 && s.biome !== 'polar_ice' && s.biome !== 'snow_peak';
      maxSlope = 0.38; // Six-legged tripod climber handles logs & bark easily
    } else {
      basicOk = s.isLand && s.elevation < 0.44 && s.biome !== 'polar_ice';
      maxSlope = 0.3;
    }

    if (!basicOk) {
      return {
        traversable: false,
        isLand: s.isLand,
        biome: s.biome,
        elevation: s.elevation,
        slope: 0,
        obstaclePenalty: 0,
        blockedByObstacle: false,
      };
    }

    let slope = 0;
    if (s.isLand && s.elevation > 0.14) {
      const eps = 0.55;
      const dN = latLonToDirection(clamp(coords.lat + eps, -84, 84), coords.lon);
      const dE = latLonToDirection(coords.lat, wrapLon(coords.lon + eps));
      const sN = generator.sampleDirection(dN[0], dN[1], dN[2]);
      const sE = generator.sampleDirection(dE[0], dE[1], dE[2]);
      slope = Math.hypot(sN.elevation - s.elevation, sE.elevation - s.elevation) / eps;
    }

    const terrainOk = slope < maxSlope;

    let obstaclePenalty = 0;
    let blockedByObstacle = false;
    if (!isAirborne) {
      const nearby = this.queryNearbyObstacles(coords, 2.2);
      for (let i = 0; i < nearby.length; i++) {
        const obs = nearby[i];
        // Climbers (Emerald Runner & Jewelback) can traverse outcrops & tree trunks!
        if (
          (speciesId === 'emerald_runner' || speciesId === 'jewelback') &&
          (obs.kind === 'outcrop' || obs.kind === 'tree')
        ) {
          continue;
        }
        const dist = angularDistanceDeg(coords, obs.coords);
        if (dist < obs.radiusDeg * 0.72) {
          blockedByObstacle = true;
          obstaclePenalty += 1.0;
        } else if (dist < obs.radiusDeg * 1.45) {
          obstaclePenalty += (obs.radiusDeg * 1.45 - dist) / obs.radiusDeg;
        }
      }
    }

    return {
      traversable: terrainOk && !blockedByObstacle,
      isLand: s.isLand,
      biome: s.biome,
      elevation: s.elevation,
      slope,
      obstaclePenalty,
      blockedByObstacle,
    };
  }
}

const navWorldCache = new Map<string, PlanetaryNavigationWorld>();

export function getNavigationWorld(
  generator: ProceduralPlanetGenerator,
  settlementCoords?: GeoCoordinates,
): PlanetaryNavigationWorld {
  const key = `${generator.params.seed}:${generator.params.oceanCoverage}:${generator.params.landmassFrequency}`;
  const cached = navWorldCache.get(key);
  if (cached) return cached;
  const world = new PlanetaryNavigationWorld(generator, settlementCoords);
  if (navWorldCache.size > 6) {
    navWorldCache.clear();
  }
  navWorldCache.set(key, world);
  return world;
}

export function selectAutonomousDestination(params: {
  wildling: WildlingIndividual;
  goal: WildlingGoal;
  generator: ProceduralPlanetGenerator;
  navWorld: PlanetaryNavigationWorld;
  interventions: HabitatIntervention[];
  rng: () => number;
  avoidCoords?: GeoCoordinates | null;
}): DestinationSelectionResult {
  const { wildling, goal, generator, navWorld, interventions, rng, avoidCoords } = params;
  const sp = wildling.speciesId;

  const curiosityFactor = 0.7 + (wildling.personality.curiosity / 100) * 0.75;
  const territoryDamp = 1.0 - (wildling.personality.territoriality / 100) * 0.22;
  const minDist =
    goal === 'find_shelter' || goal === 'find_water' || goal === 'seek_moisture' || goal === 'bask_sun'
      ? 3.2
      : sp === 'prismwing'
        ? 12
        : sp === 'opalfin'
          ? 10
          : sp === 'glimmerdart'
            ? 8
            : sp === 'obsidian_shellback' || sp === 'jewelback'
              ? 4.5
              : 7.5;
  const idealDist =
    (sp === 'prismwing'
      ? 24
      : sp === 'opalfin'
        ? 20
        : sp === 'forest_stalker'
          ? 16
          : sp === 'glimmerdart'
            ? 15
            : sp === 'emerald_runner'
              ? 13
              : sp === 'dewhopper'
                ? 12
                : sp === 'obsidian_shellback'
                  ? 9
                  : 10) *
    curiosityFactor *
    territoryDamp;
  const maxDist =
    sp === 'prismwing'
      ? 48
      : sp === 'opalfin'
        ? 42
        : sp === 'obsidian_shellback'
          ? 24
          : 34;

  const desiredKinds = new Set<ResourceAnchorKind>();
  if (goal === 'find_water') {
    desiredKinds.add('water');
    desiredKinds.add('wetland');
  } else if (goal === 'seek_moisture') {
    desiredKinds.add('wetland');
    desiredKinds.add('water');
  } else if (goal === 'bask_sun' || goal === 'climb_perch') {
    desiredKinds.add('basking_rock');
    desiredKinds.add('vista');
    if (sp === 'emerald_runner') desiredKinds.add('shelter');
  } else if (goal === 'pollinate_flowers') {
    desiredKinds.add('flower_patch');
    desiredKinds.add('forage');
    if (sp === 'glimmerdart') desiredKinds.add('wetland');
  } else if (goal === 'scavenge_detritus') {
    desiredKinds.add('shelter');
    desiredKinds.add('forage');
  } else if (goal === 'find_shelter' || goal === 'rest') {
    desiredKinds.add(sp === 'opalfin' ? 'coastal_shelf' : 'shelter');
    if (sp === 'dewhopper' || sp === 'glimmerdart') desiredKinds.add('wetland');
    if (sp === 'obsidian_shellback') desiredKinds.add('basking_rock');
  } else if (goal === 'find_food') {
    if (sp === 'opalfin') desiredKinds.add('coastal_shelf');
    else if (sp === 'dewhopper' || sp === 'glimmerdart') {
      desiredKinds.add('wetland');
      desiredKinds.add('flower_patch');
      desiredKinds.add('forage');
    } else if (sp === 'jewelback') {
      desiredKinds.add('forage');
      desiredKinds.add('flower_patch');
      desiredKinds.add('shelter');
    } else if (sp === 'emerald_runner') {
      desiredKinds.add('forage');
      desiredKinds.add('basking_rock');
      desiredKinds.add('flower_patch');
    } else {
      desiredKinds.add('forage');
    }
  } else if (goal === 'school_migrate') {
    desiredKinds.add('coastal_shelf');
  } else {
    if (sp === 'opalfin') {
      desiredKinds.add('coastal_shelf');
    } else if (sp === 'dewhopper' || sp === 'glimmerdart') {
      desiredKinds.add('wetland');
      desiredKinds.add('water');
      desiredKinds.add('flower_patch');
    } else if (sp === 'emerald_runner' || sp === 'obsidian_shellback') {
      desiredKinds.add('basking_rock');
      desiredKinds.add('vista');
      desiredKinds.add('forage');
      desiredKinds.add('shelter');
    } else if (sp === 'jewelback') {
      desiredKinds.add('flower_patch');
      desiredKinds.add('forage');
      desiredKinds.add('shelter');
    } else {
      desiredKinds.add('vista');
      desiredKinds.add('forage');
      desiredKinds.add('shelter');
      desiredKinds.add('water');
    }
  }

  let bestScore = -Infinity;
  let bestCandidate: { coords: GeoCoordinates; label: string; dist: number } | null = null;
  const canFly = sp === 'prismwing' || sp === 'glimmerdart';

  // 1. Score player habitat interventions
  for (let i = 0; i < interventions.length; i++) {
    const h = interventions[i];
    const dist = angularDistanceDeg(wildling.coords, h.coords);
    if (dist < 2.2 || dist > maxDist * 1.15) continue;
    const relevant =
      (h.kind === 'freshwater_spring' &&
        (goal === 'find_water' || goal === 'seek_moisture' || sp === 'dewhopper' || sp === 'glimmerdart')) ||
      (h.kind === 'flowering_grove' &&
        (goal === 'find_food' || goal === 'pollinate_flowers' || goal === 'explore' || sp === 'prismwing' || sp === 'jewelback' || sp === 'glimmerdart')) ||
      ((h.kind === 'habitat_shelter' || h.kind === 'sanctuary_zone') &&
        (goal === 'find_shelter' || goal === 'rest' || goal === 'explore' || goal === 'scavenge_detritus'));
    if (!relevant) continue;
    const evalPt = navWorld.evaluatePoint(generator, sp, h.coords, canFly);
    if (!evalPt.traversable) continue;
    const score = 1.65 + (h.vitality / 100) * 0.6 - Math.abs(dist - idealDist * 0.7) * 0.025 + rng() * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = { coords: h.coords, label: h.name, dist };
    }
  }

  // 2. Pre-score cached + dynamic sculpt resource anchors
  const anchors = navWorld.anchors;
  const stride = anchors.length > 140 ? 2 : 1;
  const offset = Math.floor(rng() * stride);
  const topCandidates: Array<{ coords: GeoCoordinates; label: string; dist: number; score: number }> = [];

  for (let i = 0; i < anchors.length; i++) {
    const anc = anchors[i];
    if (!anc.dynamicSculpt && i % stride !== offset) continue;
    if (!desiredKinds.has(anc.kind)) continue;
    if (sp === 'opalfin' && anc.kind !== 'coastal_shelf') continue;
    if (sp !== 'opalfin' && anc.kind === 'coastal_shelf') continue;

    const dist = angularDistanceDeg(wildling.coords, anc.coords);
    if (dist < minDist || dist > maxDist) continue;
    if (avoidCoords && angularDistanceDeg(anc.coords, avoidCoords) < 5.0) continue;

    const biomeBonus = wildling.preferredBiomes.includes(anc.biome) ? 0.45 : 0.05;
    const sculptPull = anc.dynamicSculpt ? 0.65 : 0;
    const distScore =
      goal === 'find_water' || goal === 'find_shelter' || goal === 'seek_moisture' || goal === 'bask_sun'
        ? Math.max(0, 1.4 - dist * 0.045)
        : 1.0 - Math.min(1.0, Math.abs(dist - idealDist) / (idealDist * 1.15));
    const novelty =
      angularDistanceDeg(wildling.homeCoords, anc.coords) > 7 ? 0.32 * curiosityFactor : 0.05;
    const score = anc.richness * 0.7 + biomeBonus + sculptPull + distScore + novelty + rng() * 0.42;

    if (score > bestScore) {
      topCandidates.push({ coords: anc.coords, label: anc.label, dist, score });
    }
  }

  topCandidates.sort((a, b) => b.score - a.score);
  const maxValidate = Math.min(topCandidates.length, 6);
  for (let i = 0; i < maxValidate; i++) {
    const cand = topCandidates[i];
    if (cand.score <= bestScore) break;
    const evalPt = navWorld.evaluatePoint(generator, sp, cand.coords, false);
    if (evalPt.traversable) {
      bestScore = cand.score;
      bestCandidate = { coords: cand.coords, label: cand.label, dist: cand.dist };
      break;
    }
  }

  // 3. Fallback radial exploration probe
  if (!bestCandidate) {
    const baseAngle = rng() * Math.PI * 2;
    for (let attempt = 0; attempt < 16; attempt++) {
      const ang = baseAngle + attempt * ((Math.PI * 2) / 16);
      const probeDist = minDist + rng() * (idealDist - minDist + 6);
      const probe = stepCoordsAlongHeading(wildling.coords, ang, probeDist);
      const evalPt = navWorld.evaluatePoint(generator, sp, probe, canFly);
      if (evalPt.traversable) {
        bestCandidate = {
          coords: probe,
          label:
            sp === 'opalfin'
              ? 'Open Pelagic Current'
              : sp === 'prismwing'
                ? 'Highland Thermal Ridge'
                : sp === 'dewhopper'
                  ? 'Moist Shoreline Cove'
                  : sp === 'emerald_runner'
                    ? 'Sunlit Rocky Outcrop'
                    : sp === 'obsidian_shellback'
                      ? 'Volcanic Highland Terrace'
                      : sp === 'jewelback'
                        ? 'Mossy Woodland Floor'
                        : sp === 'glimmerdart'
                          ? 'Reedy Wetland Channel'
                          : 'Woodland Hunting Trail',
          dist: angularDistanceDeg(wildling.coords, probe),
        };
        break;
      }
    }
  }

  const destination = bestCandidate?.coords ?? wildling.homeCoords;
  const label = bestCandidate?.label ?? 'Regional Territory';
  const waypoints = buildWaypointRoute(
    wildling.coords,
    destination,
    sp,
    generator,
    navWorld,
  );

  return {
    destination,
    label,
    waypoints,
    distanceDeg: angularDistanceDeg(wildling.coords, destination),
  };
}

export function buildWaypointRoute(
  start: GeoCoordinates,
  goal: GeoCoordinates,
  speciesId: FunctionalSpeciesId,
  generator: ProceduralPlanetGenerator,
  navWorld: PlanetaryNavigationWorld,
): GeoCoordinates[] {
  const totalDist = angularDistanceDeg(start, goal);
  if (totalDist < 5.5) {
    return [goal];
  }

  const segments = clamp(Math.ceil(totalDist / 6.5), 2, 5);
  const waypoints: GeoCoordinates[] = [];
  const dLatTotal = goal.lat - start.lat;
  const dLonTotal = deltaLonShortest(start.lon, goal.lon);
  const baseHeading = headingBetweenCoords(start, goal);
  const isAir = speciesId === 'prismwing' || speciesId === 'glimmerdart';

  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const mid: GeoCoordinates = {
      lat: clamp(start.lat + dLatTotal * t, -76, 76),
      lon: wrapLon(start.lon + dLonTotal * t),
    };

    const evalMid = navWorld.evaluatePoint(generator, speciesId, mid, isAir);
    if (evalMid.traversable) {
      waypoints.push(mid);
      continue;
    }

    let foundDetour: GeoCoordinates | null = null;
    for (const radius of [3.2, 6.2, 9.8]) {
      for (const side of [1, -1]) {
        const perp = baseHeading + side * (Math.PI * 0.5);
        const candidate = stepCoordsAlongHeading(mid, perp, radius);
        if (navWorld.evaluatePoint(generator, speciesId, candidate, isAir).traversable) {
          foundDetour = candidate;
          break;
        }
      }
      if (foundDetour) break;
    }

    if (foundDetour) {
      waypoints.push(foundDetour);
    }
  }

  waypoints.push(goal);
  return waypoints;
}

export function computeNavigatedStep(params: {
  wildling: WildlingIndividual;
  target: GeoCoordinates;
  stepDeg: number;
  deltaSimHours: number;
  isAirborne: boolean;
  neighbors: WildlingIndividual[];
  generator: ProceduralPlanetGenerator;
  navWorld: PlanetaryNavigationWorld;
}): SteeredMoveResult {
  const { wildling, target, stepDeg, deltaSimHours, isAirborne, neighbors, generator, navWorld } =
    params;

  const desiredHeading = headingBetweenCoords(wildling.coords, target);
  let steerX = Math.sin(desiredHeading);
  let steerY = Math.cos(desiredHeading);

  if (!isAirborne && wildling.speciesId !== 'opalfin') {
    const obstacles = navWorld.queryNearbyObstacles(wildling.coords, 2.8);
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (
        (wildling.speciesId === 'emerald_runner' || wildling.speciesId === 'jewelback') &&
        (obs.kind === 'outcrop' || obs.kind === 'tree')
      ) {
        continue;
      }
      const dist = angularDistanceDeg(wildling.coords, obs.coords);
      const safeDist = obs.radiusDeg + 1.15;
      if (dist < safeDist && dist > 0.01) {
        const awayHeading = headingBetweenCoords(obs.coords, wildling.coords);
        const weight = ((safeDist - dist) / safeDist) * 1.45;
        steerX += Math.sin(awayHeading) * weight;
        steerY += Math.cos(awayHeading) * weight;
      }
    }
  }

  const sepRadius =
    wildling.speciesId === 'opalfin' || wildling.speciesId === 'jewelback' ? 1.5 : 2.05;
  for (let i = 0; i < neighbors.length; i++) {
    const other = neighbors[i];
    if (other.id === wildling.id) continue;
    const dist = angularDistanceDeg(wildling.coords, other.coords);
    if (dist < sepRadius && dist > 0.01) {
      const awayHeading = headingBetweenCoords(other.coords, wildling.coords);
      const weight = ((sepRadius - dist) / sepRadius) * 0.72;
      steerX += Math.sin(awayHeading) * weight;
      steerY += Math.cos(awayHeading) * weight;
    }
  }

  const combinedHeading = Math.atan2(steerX, steerY);
  const maxTurnRad = clamp(1.35 + deltaSimHours * 2.2, 0.9, Math.PI * 0.95);
  const deltaHeading = normalizeAngleDelta(combinedHeading - wildling.headingRad);
  const baseHeading = wildling.headingRad + clamp(deltaHeading, -maxTurnRad, maxTurnRad);

  const fanOffsets = [0, 0.38, -0.38, 0.78, -0.78, 1.25, -1.25, 1.85, -1.85];
  for (let i = 0; i < fanOffsets.length; i++) {
    const tryHeading = baseHeading + fanOffsets[i];
    const candidate = stepCoordsAlongHeading(wildling.coords, tryHeading, stepDeg);
    const evalPt = navWorld.evaluatePoint(generator, wildling.speciesId, candidate, isAirborne);
    if (evalPt.traversable) {
      const movedDeg = angularDistanceDeg(wildling.coords, candidate);
      return {
        nextCoords: candidate,
        headingRad: tryHeading,
        movedDeg,
        speedDegPerHour: deltaSimHours > 0 ? movedDeg / deltaSimHours : 0,
        blocked: false,
        waterEntry: !evalPt.isLand,
      };
    }
  }

  return {
    nextCoords: wildling.coords,
    headingRad: baseHeading + 0.9,
    movedDeg: 0,
    speedDegPerHour: 0,
    blocked: true,
    waterEntry: false,
  };
}
