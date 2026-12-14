import type { GeoCoordinates } from '../types/game';
import type {
  FloraClusterKind,
  GeologicalPropKind,
  RegionalClimateSample,
  SeasonName,
  SurfaceFloraSite,
  SurfaceGeoProp,
  WeatherCell,
  WeatherCondition,
  WorldEnvironmentSimState,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import { ProceduralPlanetGenerator } from '../procedural/planetGenerator';

const SEASONS: ReadonlyArray<SeasonName> = ['Spring', 'Summer', 'Autumn', 'Winter'];
const DAYS_PER_SEASON = 15;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function angularDistanceDeg(a: GeoCoordinates, b: GeoCoordinates): number {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const rad = 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  return (rad * 180) / Math.PI;
}

export function wrapLongitude(lon: number): number {
  let out = ((lon + 180) % 360 + 360) % 360 - 180;
  if (out === -180) out = 180;
  return Math.round(out * 100) / 100;
}

export function createInitialEnvironmentState(seed: string): WorldEnvironmentSimState {
  const rng = createSeededRng(`${seed}:weather_init`);

  const cellTemplates: Array<{
    id: string;
    name: string;
    condition: WeatherCondition;
    lat: number;
    lon: number;
    radiusDeg: number;
    intensity: number;
    windSpeedKmh: number;
    moistureDelta: number;
    tempDeltaC: number;
    driftLon: number;
  }> = [
    {
      id: 'wx-monsoon-1',
      name: 'Azure Trade Rainband',
      condition: 'rain',
      lat: 16 + (rng() - 0.5) * 14,
      lon: -40 + rng() * 80,
      radiusDeg: 28,
      intensity: 0.72,
      windSpeedKmh: 28,
      moistureDelta: 0.24,
      tempDeltaC: -2.2,
      driftLon: 3.4,
    },
    {
      id: 'wx-cyclone-2',
      name: 'Meridian Squall Front',
      condition: 'storm',
      lat: -24 + (rng() - 0.5) * 16,
      lon: 65 + rng() * 70,
      radiusDeg: 22,
      intensity: 0.88,
      windSpeedKmh: 68,
      moistureDelta: 0.34,
      tempDeltaC: -4.5,
      driftLon: 4.8,
    },
    {
      id: 'wx-mist-3',
      name: 'Boreal Mist Bank',
      condition: 'mist',
      lat: 44 + (rng() - 0.5) * 12,
      lon: -120 + rng() * 90,
      radiusDeg: 26,
      intensity: 0.52,
      windSpeedKmh: 14,
      moistureDelta: 0.14,
      tempDeltaC: -1.4,
      driftLon: 2.2,
    },
    {
      id: 'wx-high-4',
      name: 'Saffron Dry High',
      condition: 'drought',
      lat: 8 + (rng() - 0.5) * 18,
      lon: 140 + (rng() - 0.5) * 60,
      radiusDeg: 25,
      intensity: 0.68,
      windSpeedKmh: 19,
      moistureDelta: -0.26,
      tempDeltaC: 5.4,
      driftLon: -1.9,
    },
  ];

  const weatherCells: WeatherCell[] = cellTemplates.map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    condition: tpl.condition,
    coords: {
      lat: Math.round(clamp(tpl.lat, -68, 68) * 10) / 10,
      lon: wrapLongitude(tpl.lon),
    },
    radiusDeg: tpl.radiusDeg,
    intensity: tpl.intensity,
    windSpeedKmh: tpl.windSpeedKmh,
    moistureDelta: tpl.moistureDelta,
    tempDeltaC: tpl.tempDeltaC,
    remainingHours: 14 + Math.floor(rng() * 18),
    driftLonPerHour: tpl.driftLon,
    driftLatPerHour: (rng() - 0.5) * 0.45,
  }));

  return {
    simDay: 1,
    simHour: 10.5,
    season: 'Spring',
    year: 1,
    globalMoistureIndex: 62,
    globalFloraVitality: 76,
    stormDamageEvents: 0,
    weatherCells,
  };
}

/**
 * Evaluates live weather, temperature, moisture, wind, and vegetation vitality at any coordinates on Genesis.
 */
export function evaluateRegionalClimate(
  generator: ProceduralPlanetGenerator,
  env: WorldEnvironmentSimState,
  coords: GeoCoordinates,
  baseSample?: { temperatureC: number; moisture: number; isLand: boolean },
): RegionalClimateSample {
  const sample =
    baseSample ??
    (() => {
      const phi = (coords.lat * Math.PI) / 180;
      const theta = (coords.lon * Math.PI) / 180;
      const cosP = Math.cos(phi);
      return generator.sampleDirection(cosP * Math.sin(theta), Math.sin(phi), cosP * Math.cos(theta));
    })();

  // Seasonal thermal swing (Northern & Southern hemispheres invert naturally)
  const hemiSign = coords.lat >= 0 ? 1 : -1;
  const seasonThermalOffset =
    env.season === 'Summer'
      ? 5.5 * hemiSign
      : env.season === 'Winter'
        ? -6.0 * hemiSign
        : env.season === 'Spring'
          ? 1.2 * hemiSign
          : -1.0 * hemiSign;

  // Diurnal day/night temperature oscillation based on local longitude solar offset
  const localSolarHour = (((env.simHour + coords.lon / 15) % 24) + 24) % 24;
  const diurnalOffset = Math.sin(((localSolarHour - 8) / 24) * Math.PI * 2) * 3.8;

  let tempDelta = seasonThermalOffset + diurnalOffset;
  let moistureDelta = env.season === 'Spring' ? 0.06 : env.season === 'Winter' ? -0.04 : 0;
  let windSpeedKmh = 12;
  let dominantCondition: WeatherCondition = 'clear';
  let dominantStrength = 0;
  let activeCellName: string | null = null;

  for (const cell of env.weatherCells) {
    const dist = angularDistanceDeg(coords, cell.coords);
    if (dist < cell.radiusDeg) {
      const falloff = 1 - dist / cell.radiusDeg;
      const strength = falloff * cell.intensity;
      tempDelta += cell.tempDeltaC * falloff;
      moistureDelta += cell.moistureDelta * falloff;
      windSpeedKmh = Math.max(windSpeedKmh, Math.round(10 + cell.windSpeedKmh * falloff));
      if (strength > dominantStrength) {
        dominantStrength = strength;
        dominantCondition = cell.condition;
        activeCellName = cell.name;
      }
    }
  }

  const effectiveTempC = Math.round((sample.temperatureC + tempDelta) * 10) / 10;
  const effectiveMoisture = clamp(sample.moisture + moistureDelta, 0.05, 1);

  const tempComfort = 1 - clamp(Math.abs(effectiveTempC - 18) / 38, 0, 1);
  const stormPenalty = dominantCondition === 'storm' ? 0.14 * dominantStrength : 0;
  const vegetationVitality = Math.round(
    clamp((tempComfort * 0.45 + effectiveMoisture * 0.55 - stormPenalty) * 100, 8, 100),
  );

  return {
    condition: dominantCondition,
    effectiveTempC,
    effectiveMoisture: Math.round(effectiveMoisture * 100) / 100,
    windSpeedKmh,
    vegetationVitality,
    activeCellName,
  };
}

/**
 * Advances planetary clock, seasons, weather cell drift, storm/drought transitions, and global moisture/vitality.
 */
export function stepEnvironmentSimulation(
  env: WorldEnvironmentSimState,
  deltaSimHours: number,
  seed: string,
): { next: WorldEnvironmentSimState; notableWeatherEvent: string | null } {
  const totalHours = env.simHour + deltaSimHours;
  const dayCarry = Math.floor(totalHours / 24);
  const nextHour = totalHours - dayCarry * 24;
  const nextDay = env.simDay + dayCarry;
  const totalSeasonIdx = Math.floor((nextDay - 1) / DAYS_PER_SEASON);
  const nextSeason = SEASONS[totalSeasonIdx % SEASONS.length];
  const nextYear = Math.floor(totalSeasonIdx / SEASONS.length) + 1;

  let notableWeatherEvent: string | null = null;
  if (nextSeason !== env.season) {
    notableWeatherEvent = `Season shifted to ${nextSeason} of Year ${nextYear}, altering planetary winds and regional temperatures.`;
  }

  let stormDamageEvents = env.stormDamageEvents;
  let moistureAccumulator = 0;

  const nextCells: WeatherCell[] = env.weatherCells.map((cell, idx) => {
    const nextLat = clamp(cell.coords.lat + cell.driftLatPerHour * deltaSimHours, -68, 68);
    const nextLon = wrapLongitude(cell.coords.lon + cell.driftLonPerHour * deltaSimHours);
    let remaining = cell.remainingHours - deltaSimHours;
    let condition = cell.condition;
    let intensity = cell.intensity;
    let windSpeedKmh = cell.windSpeedKmh;
    let moistureDelta = cell.moistureDelta;
    let tempDeltaC = cell.tempDeltaC;
    let name = cell.name;

    if (remaining <= 0) {
      const rng = createSeededRng(`${seed}:wx:${cell.id}:${nextDay}:${idx}`);
      const roll = rng();
      if (roll < 0.34) {
        condition = 'rain';
        name = 'Temperate Rainfront';
        intensity = 0.65 + rng() * 0.25;
        windSpeedKmh = 24 + Math.round(rng() * 14);
        moistureDelta = 0.26;
        tempDeltaC = -2.1;
      } else if (roll < 0.56) {
        condition = 'storm';
        name = 'Cyclonic Tempest Cell';
        intensity = 0.78 + rng() * 0.2;
        windSpeedKmh = 58 + Math.round(rng() * 26);
        moistureDelta = 0.34;
        tempDeltaC = -4.2;
        stormDamageEvents += 1;
        if (!notableWeatherEvent) {
          notableWeatherEvent = `A ${name} intensified near ${Math.abs(nextLat).toFixed(0)}°${nextLat >= 0 ? 'N' : 'S'}, soaking soils and buffeting forest canopies.`;
        }
      } else if (roll < 0.78) {
        condition = 'mist';
        name = 'Coastal Mist Front';
        intensity = 0.48 + rng() * 0.2;
        windSpeedKmh = 12 + Math.round(rng() * 10);
        moistureDelta = 0.14;
        tempDeltaC = -1.2;
      } else {
        condition = 'drought';
        name = 'Dry Thermal Ridge';
        intensity = 0.62 + rng() * 0.26;
        windSpeedKmh = 18 + Math.round(rng() * 10);
        moistureDelta = -0.28;
        tempDeltaC = 5.6;
        if (!notableWeatherEvent) {
          notableWeatherEvent = `A ${name} formed over mid-latitude basins, parching grasslands and tightening water supplies.`;
        }
      }
      remaining = 16 + Math.floor(rng() * 20);
    }

    moistureAccumulator += moistureDelta * intensity;

    return {
      ...cell,
      name,
      condition,
      intensity: Math.round(intensity * 100) / 100,
      windSpeedKmh,
      moistureDelta,
      tempDeltaC,
      remainingHours: Math.round(remaining * 10) / 10,
      coords: { lat: Math.round(nextLat * 10) / 10, lon: nextLon },
    };
  });

  const targetMoisture = clamp(60 + moistureAccumulator * 38, 22, 95);
  const globalMoistureIndex = Math.round(
    env.globalMoistureIndex + (targetMoisture - env.globalMoistureIndex) * Math.min(1, deltaSimHours * 0.15),
  );
  const stormPenalty = nextCells.filter((c) => c.condition === 'storm').length * 3;
  const targetVitality = clamp(
    46 + globalMoistureIndex * 0.52 - stormPenalty + (nextSeason === 'Spring' ? 6 : nextSeason === 'Winter' ? -8 : 0),
    24,
    98,
  );
  const globalFloraVitality = Math.round(
    env.globalFloraVitality + (targetVitality - env.globalFloraVitality) * Math.min(1, deltaSimHours * 0.12),
  );

  return {
    next: {
      simDay: nextDay,
      simHour: Math.round(nextHour * 100) / 100,
      season: nextSeason,
      year: nextYear,
      globalMoistureIndex,
      globalFloraVitality,
      stormDamageEvents,
      weatherCells: nextCells,
    },
    notableWeatherEvent,
  };
}

/**
 * Deterministically populates Genesis with biome-accurate regional flora clusters and geological formations
 * (forests, alpine pines, alien bioluminescent fungi, wetlands, cliffs, mineral outcrops, hydrothermal vents).
 */
export function generateLivingSurfaceLayout(
  generator: ProceduralPlanetGenerator,
  maxFloraSites = 260,
  maxGeoProps = 95,
): { floraSites: SurfaceFloraSite[]; geoProps: SurfaceGeoProp[] } {
  const rng = createSeededRng(`${generator.params.planetId}:${generator.params.seed}:living_surface`);
  const floraSites: SurfaceFloraSite[] = [];
  const geoProps: SurfaceGeoProp[] = [];

  const totalCandidates = 1350;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const yawOffset = rng() * Math.PI * 2;

  for (let i = 0; i < totalCandidates; i++) {
    const y = 1 - (i / (totalCandidates - 1)) * 2;
    const rY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i + yawOffset;
    const dx = Math.cos(theta) * rY;
    const dz = Math.sin(theta) * rY;

    const sample = generator.sampleDirection(dx, y, dz);
    const roll = rng();

    if (sample.isLand && floraSites.length < maxFloraSites) {
      let kind: FloraClusterKind | null = null;
      let colorTintHex = '#3b8751';
      let suitability = sample.habitabilityIndex;

      if (sample.biome === 'lush_forest' && sample.moisture > 0.54) {
        if (roll < 0.18 && sample.moisture > 0.72) {
          kind = 'alien_lumen_fungi';
          colorTintHex = '#48d1b5';
        } else if (roll < 0.42) {
          kind = 'canopy_fern';
          colorTintHex = '#2e7d4f';
        } else {
          kind = 'temperate_tree';
          colorTintHex = roll > 0.7 ? '#3e8c4c' : '#2c6f46';
        }
      } else if (sample.biome === 'temperate_plains' && sample.moisture > 0.42 && roll < 0.65) {
        kind = roll < 0.42 ? 'temperate_tree' : 'meadow_shrub';
        colorTintHex = roll < 0.42 ? '#59994a' : '#85a84c';
      } else if (sample.biome === 'highland_steppe' && sample.elevation < 0.34 && roll < 0.5) {
        kind = 'alpine_pine';
        colorTintHex = '#37614c';
      } else if (sample.biome === 'shoreline' && sample.moisture > 0.5 && roll < 0.35) {
        kind = 'wetland_reed';
        colorTintHex = '#5fa16f';
      }

      if (kind) {
        floraSites.push({
          id: `flora-${floraSites.length}`,
          kind,
          biome: sample.biome,
          direction: [sample.nx, sample.ny, sample.nz],
          coords: sample.coords,
          elevation: sample.elevation,
          suitability,
          scale: 0.78 + rng() * 0.52,
          colorTintHex,
        });
        continue;
      }
    }

    if (geoProps.length < maxGeoProps) {
      let propKind: GeologicalPropKind | null = null;
      if (sample.isLand) {
        if (sample.biome === 'alpine_mountain' && sample.ridgeFactor > 0.48 && roll < 0.35) {
          propKind = 'basalt_cliff';
        } else if (
          (sample.biome === 'arid_basin' || sample.biome === 'highland_steppe') &&
          sample.mineralIndex > 62 &&
          roll < 0.32
        ) {
          propKind = 'mineral_outcrop';
        } else if (
          sample.biome === 'temperate_plains' &&
          sample.moisture > 0.52 &&
          sample.elevation > 0.04 &&
          sample.elevation < 0.14 &&
          roll < 0.12
        ) {
          propKind = 'freshwater_oasis';
        }
      } else if (sample.elevation < -0.18 && sample.mineralIndex > 66 && roll < 0.08) {
        propKind = 'hydrothermal_vent';
      }

      if (propKind) {
        geoProps.push({
          id: `geo-${geoProps.length}`,
          kind: propKind,
          biome: sample.biome,
          direction: [sample.nx, sample.ny, sample.nz],
          coords: sample.coords,
          elevation: sample.elevation,
          scale: 0.8 + rng() * 0.55,
          mineralYield: sample.mineralIndex,
        });
      }
    }
  }

  return { floraSites, geoProps };
}
