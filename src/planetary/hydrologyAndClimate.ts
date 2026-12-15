import type { GeoCoordinates } from '../types/game';
import type {
  BedrockType,
  ClimateZoneId,
  ContinentAtlasEntry,
  LakeBasin,
  MajorRiverSystem,
  OceanBasinAtlasEntry,
  OceanCurrentBand,
  PlanetaryPhysicsProfile,
  RegionalEarthCell,
  RiverSegmentNode,
  SoilProfile,
  SoilTypeId,
  WatershedSummary,
} from '../types/planetary';
import { createSeededRng } from '../procedural/noise';
import { latLonToDirection, type ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { derivePlanetaryPhysicsProfile, getPlanetaryTectonicModel } from './earthModel';

export const EARTH_GRID_COLS = 72; // 5° longitude spacing (~556 km at equator)
export const EARTH_GRID_ROWS = 36; // 5° latitude spacing (~556 km)

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes solar declination in degrees from simulation day and planetary axial tilt.
 * Day 1 = Vernal Equinox (0°), Day 16 = Northern Summer Solstice (+tilt),
 * Day 31 = Autumnal Equinox (0°), Day 46 = Northern Winter Solstice (-tilt).
 */
export function computeSolarDeclinationDeg(
  simDay: number,
  axialTiltDeg: number,
  simDaysPerYear = 60,
): number {
  const phase = ((simDay - 1) / Math.max(1, simDaysPerYear)) * Math.PI * 2;
  return Math.round(axialTiltDeg * Math.sin(phase) * 100) / 100;
}

/**
 * Computes physically accurate daylight duration in hours at a given latitude & solar declination,
 * including 24-hour Polar Day and 0-hour Polar Night above polar circles.
 */
export function computeDayLengthHours(
  latDeg: number,
  solarDeclinationDeg: number,
  rotationPeriodHours = 24,
): number {
  const latRad = (clamp(latDeg, -89.9, 89.9) * Math.PI) / 180;
  const decRad = (solarDeclinationDeg * Math.PI) / 180;
  const cosH = -Math.tan(latRad) * Math.tan(decRad);
  if (cosH <= -1) return rotationPeriodHours;
  if (cosH >= 1) return 0;
  const hourAngle = Math.acos(cosH);
  return Math.round(((hourAngle / Math.PI) * rotationPeriodHours) * 10) / 10;
}

/**
 * Prevailing atmospheric circulation wind bearing (degrees clockwise from North) & baseline speed
 * derived from Hadley (0–30°), Ferrel (30–60°), and Polar (60–90°) circulation cells + Coriolis.
 */
export function computePrevailingWind(latDeg: number): {
  bearingDeg: number;
  speedKmh: number;
  beltName: string;
} {
  const absLat = Math.abs(latDeg);
  const north = latDeg >= 0;
  if (absLat < 7) {
    return { bearingDeg: 270, speedKmh: 11, beltName: 'Equatorial Convergence (ITCZ)' };
  }
  if (absLat < 30) {
    return {
      bearingDeg: north ? 235 : 305,
      speedKmh: Math.round(18 + Math.sin(((absLat - 7) / 23) * Math.PI) * 12),
      beltName: north ? 'NE Trade Winds' : 'SE Trade Winds',
    };
  }
  if (absLat < 60) {
    return {
      bearingDeg: north ? 65 : 115,
      speedKmh: Math.round(22 + Math.sin(((absLat - 30) / 30) * Math.PI) * 18),
      beltName: 'Prevailing Westerlies',
    };
  }
  return {
    bearingDeg: north ? 245 : 295,
    speedKmh: Math.round(16 + ((absLat - 60) / 30) * 14),
    beltName: 'Polar Easterlies',
  };
}

function classifyClimateZone(
  isLand: boolean,
  absLatDeg: number,
  tempC: number,
  precipMm: number,
  elevationMeters: number,
): ClimateZoneId {
  if (!isLand) {
    return absLatDeg > 64 || tempC < -1.2 ? 'marine_polar' : 'marine_pelagic';
  }
  if (tempC <= -8 || absLatDeg >= 74) return 'polar_ice_sheet';
  if (tempC <= 1.5 || absLatDeg >= 64) return 'polar_tundra';
  if (elevationMeters >= 2450) return 'alpine_highland';
  if (precipMm < 260 && tempC > 10) return 'subtropical_desert';
  if (precipMm < 520) return 'arid_steppe';
  if (absLatDeg < 18 && tempC > 21) {
    return precipMm >= 1450 ? 'equatorial_rainforest' : 'tropical_savanna';
  }
  if (tempC < 7.5 || absLatDeg > 52) return 'boreal_taiga';
  return precipMm >= 950 ? 'temperate_oceanic' : 'temperate_continental';
}

function deriveSoilProfile(
  isLand: boolean,
  bedrock: BedrockType,
  climate: ClimateZoneId,
  precipMm: number,
  slope: number,
  isRiverOrWetland: boolean,
): SoilProfile {
  if (!isLand) {
    return {
      type: 'marine_sediment',
      label: 'Pelagic Marine Sediment',
      fertility: 22,
      moisture: 100,
      drainage: 10,
      pH: 8.1,
      organicMatterPct: 2.4,
      erosionRisk: 15,
      parentRock: bedrock,
    };
  }
  if (climate === 'polar_ice_sheet' || climate === 'polar_tundra') {
    return {
      type: 'permafrost_gelisol',
      label: 'Permafrost Gelisol',
      fertility: 18,
      moisture: 62,
      drainage: 22,
      pH: 5.8,
      organicMatterPct: 5.2,
      erosionRisk: 28,
      parentRock: bedrock,
    };
  }
  if (slope > 0.52 || climate === 'alpine_highland') {
    return {
      type: 'exposed_bedrock',
      label: 'Alpine Lithosol & Bedrock',
      fertility: 16,
      moisture: 30,
      drainage: 92,
      pH: 6.4,
      organicMatterPct: 1.1,
      erosionRisk: 86,
      parentRock: bedrock,
    };
  }
  if (bedrock === 'volcanic_arc' || bedrock === 'rift_basalt') {
    return {
      type: 'volcanic_andosol',
      label: 'Volcanic Andosol',
      fertility: 91,
      moisture: clamp(Math.round(precipMm / 18), 35, 92),
      drainage: 74,
      pH: 6.3,
      organicMatterPct: 8.4,
      erosionRisk: Math.round(28 + slope * 45),
      parentRock: bedrock,
    };
  }
  if (isRiverOrWetland && precipMm >= 700) {
    const isPeat = climate === 'boreal_taiga' || precipMm > 1550;
    if (isPeat) {
      return {
        type: 'peat_histosol',
        label: 'Wetland Peat Histosol',
        fertility: 66,
        moisture: 96,
        drainage: 18,
        pH: 4.9,
        organicMatterPct: 16.5,
        erosionRisk: 16,
        parentRock: bedrock,
      };
    }
    return {
      type: 'alluvial_loam',
      label: 'Fertile Alluvial Loam',
      fertility: 94,
      moisture: 78,
      drainage: 66,
      pH: 6.8,
      organicMatterPct: 7.2,
      erosionRisk: 26,
      parentRock: bedrock,
    };
  }
  if (climate === 'subtropical_desert') {
    return {
      type: 'arid_regosol',
      label: 'Arid Sandy Regosol',
      fertility: 24,
      moisture: 12,
      drainage: 94,
      pH: 8.1,
      organicMatterPct: 0.7,
      erosionRisk: 64,
      parentRock: bedrock,
    };
  }
  if (climate === 'equatorial_rainforest' || climate === 'tropical_savanna') {
    return {
      type: 'lateritic_oxisol',
      label: 'Tropical Lateritic Oxisol',
      fertility: 54,
      moisture: 84,
      drainage: 68,
      pH: 5.2,
      organicMatterPct: 4.6,
      erosionRisk: 48,
      parentRock: bedrock,
    };
  }
  if (climate === 'arid_steppe' || climate === 'temperate_continental') {
    return {
      type: 'steppe_chernozem',
      label: 'Rich Steppe Chernozem',
      fertility: 86,
      moisture: 48,
      drainage: 72,
      pH: 7.1,
      organicMatterPct: 9.1,
      erosionRisk: 34,
      parentRock: bedrock,
    };
  }
  const type: SoilTypeId = 'forest_podzol';
  return {
    type,
    label: 'Temperate Forest Podzol',
    fertility: 72,
    moisture: 68,
    drainage: 64,
    pH: 5.9,
    organicMatterPct: 6.4,
    erosionRisk: 29,
    parentRock: bedrock,
  };
}

const RIVER_NAMES = [
  'Aurelia River',
  'Verdant Basin River',
  'Silverwind River',
  'Solis Grand River',
  'Cinderflow River',
  'Emerald Reach River',
  'Highland Cascade River',
  'Borealis Meltwater',
  'Orogenia Gorge River',
  'Saffron Delta River',
  'Mistvalley River',
  'Kestrel Fork River',
];

const LAKE_NAMES = [
  'Mirror Basin Lake',
  'Lumina Tarn',
  'Craterwater Sea',
  'Emerald Caldera Lake',
  'Steppe Salt Pan',
  'Highland Sapphire Lake',
  'Cinder Rim Lake',
  'Boreal Glacial Lake',
];

const CONTINENT_NAMES = [
  'Aurelia',
  'Verdantia',
  'Borealis Massif',
  'Solis Australis',
  'Orogenia',
  'Zephyria',
];

const RANGE_NAMES = [
  'Spine of Aurelia',
  'Verdant Cordillera',
  'Boreal Frost Peaks',
  'Cinder Crest Range',
  'Highland Divide',
  'Solis Thrust Mountains',
];

const OCEAN_NAMES = [
  'Thalassa Great Ocean',
  'Pelagic Abyssal Sea',
  'Boreal Polar Ocean',
  'Australis Southern Ocean',
];

const CURRENT_NAMES = [
  'Equatorial Solis Drift',
  'Aurelia Warm Boundary Current',
  'Thalassa Cold Upwelling',
  'Boreal Subpolar Gyre',
  'Australis Circumpolar Current',
  'Pelagic Return Current',
];

export interface GlobalEarthGeography {
  seed: string;
  planetId: string;
  cols: number;
  rows: number;
  physics: PlanetaryPhysicsProfile;
  cells: RegionalEarthCell[];
  rivers: MajorRiverSystem[];
  lakes: LakeBasin[];
  oceanCurrents: OceanCurrentBand[];
  watersheds: WatershedSummary[];
  continents: ContinentAtlasEntry[];
  oceanBasins: OceanBasinAtlasEntry[];
  meanGlobalPrecipMm: number;
  meanGlobalEvapMm: number;
  snowIceFraction: number;
  getCellAtLatLon: (lat: number, lon: number) => RegionalEarthCell;
}

function greatCircleKm(a: GeoCoordinates, b: GeoCoordinates, radiusKm: number): number {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * radiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

function idxOf(row: number, col: number): number {
  const wrappedCol = ((col % EARTH_GRID_COLS) + EARTH_GRID_COLS) % EARTH_GRID_COLS;
  const clampedRow = clamp(row, 0, EARTH_GRID_ROWS - 1);
  return clampedRow * EARTH_GRID_COLS + wrappedCol;
}

/**
 * Deterministic 72x36 spherical geography, climate, hydrology (strict D8 downhill drainage),
 * named rivers/lakes/watersheds/aquifers, 10 soils, ocean currents, and continental/oceanic atlas.
 */
export function buildGlobalEarthGeography(
  generator: ProceduralPlanetGenerator,
): GlobalEarthGeography {
  const physics = derivePlanetaryPhysicsProfile(generator.params);
  const tectonics = getPlanetaryTectonicModel(generator.params.planetId, generator.params.seed);
  const rng = createSeededRng(`${generator.params.planetId}:${generator.params.seed}:earth-geo-v6`);
  const total = EARTH_GRID_COLS * EARTH_GRID_ROWS;
  const cells: RegionalEarthCell[] = new Array(total);

  // Pass 1: Sample terrain, tectonics, and baseline climate across 72x36 spherical grid
  for (let row = 0; row < EARTH_GRID_ROWS; row++) {
    const lat = 90 - ((row + 0.5) / EARTH_GRID_ROWS) * 180;
    const wind = computePrevailingWind(lat);
    const absLat = Math.abs(lat);
    for (let col = 0; col < EARTH_GRID_COLS; col++) {
      const lon = -180 + ((col + 0.5) / EARTH_GRID_COLS) * 360;
      const dir = latLonToDirection(lat, lon);
      const surf = generator.sampleDirection(dir[0], dir[1], dir[2]);
      const tec = tectonics.sampleDirection(dir[0], dir[1], dir[2]);
      const elevM = generator.elevationToMeters(surf.elevation);

      // Ocean boundary current thermal delta: warm western boundaries, cold eastern upwelling
      const oceanDeltaC =
        absLat < 55
          ? Math.round(Math.sin((lon * Math.PI) / 90) * (absLat > 15 ? 3.2 : 1.5) * 10) / 10
          : -1.8;

      // Latitude + lapse rate + moisture-coupled annual precipitation
      const itczBoost = Math.exp(-Math.pow(absLat / 12, 2)) * 1150;
      const subtropDry = Math.exp(-Math.pow((absLat - 25) / 9, 2)) * -520;
      const midLatStorm = Math.exp(-Math.pow((absLat - 48) / 13, 2)) * 480;
      const basePrecip = clamp(
        520 + itczBoost + subtropDry + midLatStorm + (surf.moisture - 0.45) * 900,
        75,
        2850,
      );

      const index = row * EARTH_GRID_COLS + col;
      cells[index] = {
        index,
        row,
        col,
        coords: { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 },
        direction: dir,
        elevation: surf.elevation,
        elevationMeters: elevM,
        isLand: surf.isLand,
        slope: 0,
        plateId: tec.plateId,
        boundaryKind: tec.boundaryKind,
        bedrock: tec.bedrockType,
        baseTempC: Math.round((surf.temperatureC + (surf.isLand ? oceanDeltaC * 0.35 : oceanDeltaC)) * 10) / 10,
        annualPrecipMm: Math.round(basePrecip),
        evaporationMm: 0,
        runoffMm: 0,
        snowpackCm: 0,
        iceCover: 0,
        windBearingDeg: wind.bearingDeg,
        windSpeedKmh: wind.speedKmh,
        oceanCurrentTempDeltaC: oceanDeltaC,
        climateZone: 'temperate_oceanic',
        soil: deriveSoilProfile(surf.isLand, tec.bedrockType, 'temperate_oceanic', basePrecip, 0, false),
        downhillNeighbor: -1,
        flowAccumulation: surf.isLand ? 1 : 0,
        dischargeM3s: 0,
        isRiver: false,
        isLake: false,
        isWetland: false,
        watershedId: -1,
        aquiferCapacity: 50,
        aquiferLevel: 65,
        waterTableDepthM: 14,
      };
    }
  }

  // Pass 2: Orographic lift / rain shadows, terrain slopes, evaporation & climate zones
  for (let i = 0; i < total; i++) {
    const c = cells[i];
    const upColOffset = c.windBearingDeg > 180 ? 1 : -1;
    const upwind = cells[idxOf(c.row, c.col + upColOffset)];
    const downwind = cells[idxOf(c.row, c.col - upColOffset)];
    const north = cells[idxOf(c.row - 1, c.col)];
    const south = cells[idxOf(c.row + 1, c.col)];

    const maxDiffM = Math.max(
      Math.abs(c.elevationMeters - upwind.elevationMeters),
      Math.abs(c.elevationMeters - downwind.elevationMeters),
      Math.abs(c.elevationMeters - north.elevationMeters),
      Math.abs(c.elevationMeters - south.elevationMeters),
    );
    c.slope = clamp(maxDiffM / 4200, 0, 1);

    if (c.isLand) {
      // Windward climb increases rainfall; leeward descent behind mountains casts rain shadow
      const climbM = c.elevationMeters - upwind.elevationMeters;
      if (climbM > 350) {
        c.annualPrecipMm = Math.round(clamp(c.annualPrecipMm + climbM * 0.24, 90, 3200));
      } else if (climbM < -400 && upwind.elevationMeters > 1100) {
        c.annualPrecipMm = Math.round(clamp(c.annualPrecipMm * 0.68, 65, 2400));
      }
    }

    const tempFactor = clamp((c.baseTempC + 10) / 40, 0.08, 1.25);
    c.evaporationMm = Math.round(clamp(220 + tempFactor * 1150, 110, 1850));
    c.runoffMm = c.isLand ? Math.max(25, Math.round(c.annualPrecipMm - c.evaporationMm * 0.56)) : 0;
    c.snowpackCm = c.isLand && c.baseTempC < 2 ? Math.round(clamp((2 - c.baseTempC) * 14, 0, 260)) : 0;
    c.iceCover =
      c.baseTempC < -6 || Math.abs(c.coords.lat) > 74
        ? clamp((Math.abs(c.coords.lat) - 66) / 14 + (c.baseTempC < -8 ? 0.55 : 0.15), 0, 1)
        : 0;
    c.climateZone = classifyClimateZone(
      c.isLand,
      Math.abs(c.coords.lat),
      c.baseTempC,
      c.annualPrecipMm,
      c.elevationMeters,
    );
  }

  // Pass 3: Strictly downhill D8 drainage routing (guarantees zero uphill rivers!)
  const landIndices: number[] = [];
  for (let i = 0; i < total; i++) {
    const c = cells[i];
    if (!c.isLand) continue;
    landIndices.push(i);

    let bestNb = -1;
    let lowestElev = c.elevationMeters;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = c.row + dr;
        if (nr < 0 || nr >= EARTH_GRID_ROWS) continue;
        const nbIdx = idxOf(nr, c.col + dc);
        const nb = cells[nbIdx];
        if (nb.elevationMeters < lowestElev) {
          lowestElev = nb.elevationMeters;
          bestNb = nbIdx;
        }
      }
    }
    c.downhillNeighbor = bestNb;
  }

  // Sort land cells highest -> lowest to accumulate strictly downhill discharge
  landIndices.sort((a, b) => cells[b].elevationMeters - cells[a].elevationMeters);
  for (const idx of landIndices) {
    const c = cells[idx];
    const cellAreaKm2 =
      Math.pow(physics.kmPerDegree * 5, 2) * Math.max(0.15, Math.cos((c.coords.lat * Math.PI) / 180));
    const localRunoffM3s = (c.runoffMm / 1000) * (cellAreaKm2 * 1e6) / (365.25 * 86400);
    c.dischargeM3s += Math.max(12, localRunoffM3s);

    if (c.downhillNeighbor >= 0) {
      const target = cells[c.downhillNeighbor];
      target.flowAccumulation += c.flowAccumulation;
      target.dischargeM3s += c.dischargeM3s;
    } else if (c.flowAccumulation >= 2) {
      // Closed inland drainage depression becomes an inland lake basin
      c.isLake = true;
    }
  }

  // Label watersheds from terminal sink upward
  let nextWatershedId = 1;
  const sinkToWatershed = new Map<number, number>();
  for (const idx of landIndices) {
    let cur = idx;
    const chain: number[] = [];
    let guard = 0;
    while (cur >= 0 && cells[cur].isLand && cells[cur].watershedId === -1 && guard++ < 80) {
      chain.push(cur);
      const next = cells[cur].downhillNeighbor;
      if (next < 0 || !cells[next].isLand) {
        const sinkKey = next >= 0 ? next : cur;
        let ws = sinkToWatershed.get(sinkKey);
        if (ws === undefined) {
          ws = nextWatershedId++;
          sinkToWatershed.set(sinkKey, ws);
        }
        for (const member of chain) cells[member].watershedId = ws;
        break;
      }
      if (cells[next].watershedId !== -1) {
        for (const member of chain) cells[member].watershedId = cells[next].watershedId;
        break;
      }
      cur = next;
    }
  }

  // Mark river cells, wetlands, aquifers & final soil profiles
  for (let i = 0; i < total; i++) {
    const c = cells[i];
    if (!c.isLand) continue;
    c.isRiver = c.flowAccumulation >= 4 || c.dischargeM3s >= 900;
    c.isWetland = !c.isLake && c.slope < 0.14 && (c.isRiver || c.annualPrecipMm > 1400);
    const porosityBonus =
      c.bedrock === 'sedimentary_basin' || c.bedrock === 'limestone_shelf'
        ? 22
        : c.bedrock === 'volcanic_arc'
          ? 10
          : -8;
    c.aquiferCapacity = clamp(Math.round(58 + porosityBonus - c.slope * 24), 18, 96);
    c.aquiferLevel = clamp(
      Math.round((c.annualPrecipMm / 1350) * 65 + (c.isRiver ? 18 : 0) + porosityBonus * 0.4),
      22,
      95,
    );
    c.waterTableDepthM = Math.round(clamp((100 - c.aquiferLevel) * 0.48 + 1.8, 1.5, 58) * 10) / 10;
    c.soil = deriveSoilProfile(
      true,
      c.bedrock,
      c.climateZone,
      c.annualPrecipMm,
      c.slope,
      c.isRiver || c.isWetland,
    );
  }

  // Pass 4: Trace top coherent named MajorRiverSystems strictly downhill from headwaters to mouth
  const usedInRiver = new Set<number>();
  const riverCandidates = landIndices.filter(
    (idx) => cells[idx].elevationMeters >= 450 && cells[idx].downhillNeighbor >= 0,
  );
  // Trace candidate paths and score by length * discharge
  interface TracedPath {
    nodeIndices: number[];
    sinkType: MajorRiverSystem['sinkType'];
    score: number;
    dischargeM3s: number;
  }
  const tracedPaths: TracedPath[] = [];
  for (const startIdx of riverCandidates) {
    const path: number[] = [];
    let cur = startIdx;
    const seen = new Set<number>();
    let sinkType: MajorRiverSystem['sinkType'] = 'inland_lake';
    while (cur >= 0 && !seen.has(cur) && path.length < 30) {
      seen.add(cur);
      const cell = cells[cur];
      path.push(cur);
      if (!cell.isLand) {
        sinkType = path.length >= 4 && cell.elevationMeters > -400 ? 'ocean_delta' : 'ocean_estuary';
        break;
      }
      const next = cell.downhillNeighbor;
      if (next < 0) {
        sinkType = 'inland_lake';
        break;
      }
      cur = next;
    }
    if (path.length >= 3) {
      const mouthCell = cells[path[path.length - 1]];
      const peakDischarge = Math.max(...path.map((n) => cells[n].dischargeM3s));
      const oceanBonus = sinkType !== 'inland_lake' ? 1.5 : 0.8;
      tracedPaths.push({
        nodeIndices: path,
        sinkType,
        dischargeM3s: Math.round(peakDischarge + (mouthCell.isLand ? 0 : 350)),
        score: path.length * Math.sqrt(Math.max(50, peakDischarge)) * oceanBonus,
      });
    }
  }
  tracedPaths.sort((a, b) => b.score - a.score);

  const rivers: MajorRiverSystem[] = [];
  for (const tp of tracedPaths) {
    if (rivers.length >= 10) break;
    const overlap = tp.nodeIndices.filter((n) => usedInRiver.has(n)).length;
    if (overlap > Math.floor(tp.nodeIndices.length * 0.4)) continue;
    for (const n of tp.nodeIndices) usedInRiver.add(n);

    // Guarantee strictly non-increasing elevation along every node
    const nodes: RiverSegmentNode[] = [];
    let prevElev = Infinity;
    let totalLenKm = 0;
    for (let k = 0; k < tp.nodeIndices.length; k++) {
      const cell = cells[tp.nodeIndices[k]];
      const clampedElev = Math.min(prevElev, cell.elevationMeters);
      prevElev = clampedElev;
      if (k > 0) {
        totalLenKm += greatCircleKm(cells[tp.nodeIndices[k - 1]].coords, cell.coords, physics.meanRadiusKm);
      }
      nodes.push({
        coords: cell.coords,
        elevationMeters: Math.round(clampedElev),
        dischargeM3s: Math.round(cell.dischargeM3s),
      });
      if (cell.isLand) cell.isRiver = true;
    }

    const rIdx = rivers.length;
    rivers.push({
      id: `river-${rIdx + 1}`,
      name: RIVER_NAMES[rIdx % RIVER_NAMES.length],
      watershedId: `ws-${cells[tp.nodeIndices[0]].watershedId}`,
      headwaters: nodes[0].coords,
      mouth: nodes[nodes.length - 1].coords,
      sinkType: tp.sinkType,
      lengthKm: Math.max(420, Math.round(totalLenKm)),
      dischargeM3s: Math.max(240, tp.dischargeM3s),
      tributaryCount: Math.max(2, Math.min(14, Math.round(tp.nodeIndices.length * 1.4))),
      nodes,
    });
  }

  // Pass 5: Named Inland Lakes
  const lakeCells = landIndices
    .filter((idx) => cells[idx].isLake)
    .sort((a, b) => cells[b].dischargeM3s - cells[a].dischargeM3s)
    .slice(0, 8);
  const lakes: LakeBasin[] = lakeCells.map((idx, i) => {
    const c = cells[idx];
    const saline = c.climateZone === 'subtropical_desert' || c.climateZone === 'arid_steppe';
    return {
      id: `lake-${i + 1}`,
      name: LAKE_NAMES[i % LAKE_NAMES.length],
      coords: c.coords,
      elevationMeters: Math.round(c.elevationMeters),
      areaKm2: Math.round(1400 + c.flowAccumulation * 920 + rng() * 1200),
      salinity: saline ? 'endorheic_saline' : c.elevationMeters < 40 ? 'brackish' : 'freshwater',
      inflowM3s: Math.round(c.dischargeM3s),
    };
  });

  // Pass 6: Named Continents (connected land clusters) & Ocean Basins
  const visitedLand = new Uint8Array(total);
  const continentClusters: number[][] = [];
  for (const startIdx of landIndices) {
    if (visitedLand[startIdx]) continue;
    const queue = [startIdx];
    visitedLand[startIdx] = 1;
    const cluster: number[] = [];
    while (queue.length > 0) {
      const cur = queue.pop()!;
      cluster.push(cur);
      const cell = cells[cur];
      const nbs = [
        idxOf(cell.row - 1, cell.col),
        idxOf(cell.row + 1, cell.col),
        idxOf(cell.row, cell.col - 1),
        idxOf(cell.row, cell.col + 1),
      ];
      for (const nb of nbs) {
        if (!visitedLand[nb] && cells[nb].isLand) {
          visitedLand[nb] = 1;
          queue.push(nb);
        }
      }
    }
    if (cluster.length >= 6) {
      continentClusters.push(cluster);
    }
  }
  continentClusters.sort((a, b) => b.length - a.length);

  const continents: ContinentAtlasEntry[] = continentClusters.slice(0, 6).map((cluster, idx) => {
    let areaKm2 = 0;
    let peakM = -Infinity;
    let sumLat = 0;
    let sumLon = 0;
    const climateCounts = new Map<ClimateZoneId, number>();
    const rockCounts = new Map<BedrockType, number>();
    for (const cIdx of cluster) {
      const c = cells[cIdx];
      areaKm2 +=
        Math.pow(physics.kmPerDegree * 5, 2) * Math.max(0.15, Math.cos((c.coords.lat * Math.PI) / 180));
      if (c.elevationMeters > peakM) peakM = c.elevationMeters;
      sumLat += c.coords.lat;
      sumLon += c.coords.lon;
      climateCounts.set(c.climateZone, (climateCounts.get(c.climateZone) ?? 0) + 1);
      rockCounts.set(c.bedrock, (rockCounts.get(c.bedrock) ?? 0) + 1);
    }
    let dominantClimate: ClimateZoneId = 'temperate_oceanic';
    let bestC = -1;
    for (const [k, v] of climateCounts) {
      if (v > bestC) {
        bestC = v;
        dominantClimate = k;
      }
    }
    let dominantBedrock: BedrockType = 'granite_shield';
    let bestR = -1;
    for (const [k, v] of rockCounts) {
      if (v > bestR) {
        bestR = v;
        dominantBedrock = k;
      }
    }
    return {
      id: `continent-${idx + 1}`,
      name: CONTINENT_NAMES[idx % CONTINENT_NAMES.length],
      centerCoords: {
        lat: Math.round((sumLat / cluster.length) * 10) / 10,
        lon: Math.round((sumLon / cluster.length) * 10) / 10,
      },
      areaMillionKm2: Math.round((areaKm2 / 1e6) * 10) / 10,
      highestPeakMeters: Math.round(peakM),
      dominantClimate,
      dominantBedrock,
      majorMountainRange: RANGE_NAMES[idx % RANGE_NAMES.length],
    };
  });

  // Ocean Currents
  const oceanCells = cells.filter((c) => !c.isLand);
  const oceanCurrents: OceanCurrentBand[] = CURRENT_NAMES.map((name, i) => {
    const sampleCell =
      oceanCells.length > 0
        ? oceanCells[Math.floor(((i + 0.5) / CURRENT_NAMES.length) * oceanCells.length)]
        : cells[0];
    const thermalType: OceanCurrentBand['thermalType'] =
      i === 4 ? 'circumpolar' : i % 2 === 0 ? 'warm' : 'cold';
    return {
      id: `current-${i + 1}`,
      name,
      basinName: OCEAN_NAMES[i % OCEAN_NAMES.length],
      thermalType,
      centerCoords: sampleCell.coords,
      flowBearingDeg: thermalType === 'circumpolar' ? 90 : (sampleCell.windBearingDeg + 25) % 360,
      speedCmPerSec: Math.round(28 + rng() * 54),
      upwellingZone: thermalType === 'cold',
    };
  });

  // Named Ocean Basins (4 geographic quadrants)
  const oceanBasins: OceanBasinAtlasEntry[] = OCEAN_NAMES.map((name, idx) => {
    const bucket = oceanCells.filter((c) => {
      if (idx === 0) return c.coords.lon >= -90 && c.coords.lon < 90 && Math.abs(c.coords.lat) <= 55;
      if (idx === 1) return (c.coords.lon < -90 || c.coords.lon >= 90) && Math.abs(c.coords.lat) <= 55;
      if (idx === 2) return c.coords.lat > 45;
      return c.coords.lat < -45;
    });
    const list = bucket.length > 0 ? bucket : oceanCells;
    let sumDepth = 0;
    let deepestCell = list[0] ?? cells[0];
    let shallowestCell = list[0] ?? cells[0];
    for (const oc of list) {
      const d = Math.abs(Math.min(-80, oc.elevationMeters));
      sumDepth += d;
      if (oc.elevationMeters < deepestCell.elevationMeters) deepestCell = oc;
      if (oc.elevationMeters > shallowestCell.elevationMeters && oc.elevationMeters <= -40) {
        shallowestCell = oc;
      }
    }
    const meanDepthMeters = Math.round(sumDepth / Math.max(1, list.length));
    const maxTrenchDepthMeters = Math.max(
      meanDepthMeters + 1400,
      Math.round(Math.abs(deepestCell.elevationMeters) * 1.45),
    );
    const center = list[Math.floor(list.length / 2)] ?? cells[0];
    return {
      id: `ocean-${idx + 1}`,
      name,
      centerCoords: center.coords,
      meanDepthMeters,
      maxTrenchDepthMeters,
      trenchCoords: deepestCell.coords,
      dominantCurrent: oceanCurrents[idx % oceanCurrents.length].name,
      reefShelfCoords: shallowestCell.coords,
    };
  });

  // Watershed summaries
  const wsMap = new Map<number, RegionalEarthCell[]>();
  for (const idx of landIndices) {
    const c = cells[idx];
    const arr = wsMap.get(c.watershedId);
    if (arr) arr.push(c);
    else wsMap.set(c.watershedId, [c]);
  }
  const watersheds: WatershedSummary[] = Array.from(wsMap.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 10)
    .map(([wsId, members], i) => {
      let area = 0;
      let precip = 0;
      let maxRunoff = 0;
      let aquifer = 0;
      let wetlands = 0;
      let lat = 0;
      let lon = 0;
      let hasLakeSink = false;
      for (const m of members) {
        area += Math.pow(physics.kmPerDegree * 5, 2) * Math.max(0.15, Math.cos((m.coords.lat * Math.PI) / 180));
        precip += m.annualPrecipMm;
        if (m.dischargeM3s > maxRunoff) maxRunoff = m.dischargeM3s;
        aquifer += m.aquiferLevel;
        if (m.isWetland) wetlands++;
        if (m.isLake) hasLakeSink = true;
        lat += m.coords.lat;
        lon += m.coords.lon;
      }
      return {
        id: `ws-${wsId}`,
        name: `${CONTINENT_NAMES[i % CONTINENT_NAMES.length]} Watershed ${i + 1}`,
        continentName: continents[i % Math.max(1, continents.length)]?.name ?? 'Aurelia',
        areaKm2: Math.round(area),
        meanRainfallMmYr: Math.round(precip / members.length),
        runoffM3s: Math.round(maxRunoff),
        aquiferRechargePct: Math.round(aquifer / members.length),
        wetlandFraction: Math.round((wetlands / members.length) * 100) / 100,
        outletType: hasLakeSink ? 'inland_basin' : 'ocean',
        centerCoords: {
          lat: Math.round((lat / members.length) * 10) / 10,
          lon: Math.round((lon / members.length) * 10) / 10,
        },
      };
    });

  let sumPrecip = 0;
  let sumEvap = 0;
  let sumIce = 0;
  for (const c of cells) {
    sumPrecip += c.annualPrecipMm;
    sumEvap += c.evaporationMm;
    sumIce += c.iceCover;
  }

  const getCellAtLatLon = (lat: number, lon: number): RegionalEarthCell => {
    const row = clamp(Math.floor(((90 - clamp(lat, -90, 90)) / 180) * EARTH_GRID_ROWS), 0, EARTH_GRID_ROWS - 1);
    const wrappedLon = ((((lon + 180) % 360) + 360) % 360) - 180;
    const col = clamp(Math.floor(((wrappedLon + 180) / 360) * EARTH_GRID_COLS), 0, EARTH_GRID_COLS - 1);
    return cells[row * EARTH_GRID_COLS + col];
  };

  return {
    seed: generator.params.seed,
    planetId: generator.params.planetId,
    cols: EARTH_GRID_COLS,
    rows: EARTH_GRID_ROWS,
    physics,
    cells,
    rivers,
    lakes,
    oceanCurrents,
    watersheds,
    continents,
    oceanBasins,
    meanGlobalPrecipMm: Math.round(sumPrecip / total),
    meanGlobalEvapMm: Math.round(sumEvap / total),
    snowIceFraction: Math.round((sumIce / total) * 1000) / 1000,
    getCellAtLatLon,
  };
}

const geoCache = new Map<string, GlobalEarthGeography>();

export function getGlobalEarthGeography(
  generator: ProceduralPlanetGenerator,
): GlobalEarthGeography {
  const key = `${generator.params.planetId}::${generator.params.seed}::${generator.params.oceanCoverage}`;
  const cached = geoCache.get(key);
  if (cached) return cached;
  const built = buildGlobalEarthGeography(generator);
  if (geoCache.size > 6) {
    const first = geoCache.keys().next().value;
    if (first) geoCache.delete(first);
  }
  geoCache.set(key, built);
  return built;
}
