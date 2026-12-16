import type { GeoCoordinates, SurfaceSample } from '../types/game';
import { createSeededRng } from './noise';
import { generateRegionName, ProceduralPlanetGenerator } from './planetGenerator';

export interface StartingRegionCandidate {
  id: string;
  coords: GeoCoordinates;
  label: string;
  biome: SurfaceSample['biome'];
  habitabilityIndex: number;
  temperatureC: number;
  moisture: number;
  elevation: number;
}

/** Deterministic, seed-specific landing regions filtered for safe, temperate land. */
export function generateStartingRegionCandidates(
  generator: ProceduralPlanetGenerator,
  count = 6,
): StartingRegionCandidate[] {
  const seed = generator.params.seed;
  const rng = createSeededRng(`${seed}:founding-regions`);
  const yaw = rng() * Math.PI * 2;
  const total = 720;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const candidates: Array<{ sample: SurfaceSample; score: number }> = [];
  const fallbackLand: Array<{ sample: SurfaceSample; score: number }> = [];
  for (let i = 0; i < total; i++) {
    const y = 1 - (i / (total - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i + yaw;
    const sample = generator.sampleDirection(Math.cos(theta) * r, y, Math.sin(theta) * r);
    if (!sample.isLand || sample.elevation < 0.02) continue;
    const score = sample.habitabilityIndex * 0.58 + sample.moisture * 18
      - Math.abs(sample.temperatureC - 17) * 0.55
      - sample.ridgeFactor * 8 + (sample.biome === 'temperate_plains' ? 5 : 0);
    fallbackLand.push({ sample, score });
    if (sample.elevation < 0.025 || sample.elevation > 0.30) continue;
    if (Math.abs(sample.coords.lat) > 58 || sample.temperatureC < 2 || sample.temperatureC > 31) continue;
    if (sample.biome === 'alpine_mountain' || sample.biome === 'snow_peak' || sample.biome === 'polar_ice') continue;
    candidates.push({ sample, score });
  }
  const pool = candidates.length > 0 ? candidates : fallbackLand;
  pool.sort((a, b) => b.score - a.score);
  const chosen: StartingRegionCandidate[] = [];
  for (const candidate of pool) {
    if (chosen.some((item) => {
      const latA = item.coords.lat * Math.PI / 180, latB = candidate.sample.coords.lat * Math.PI / 180;
      const dLon = (item.coords.lon - candidate.sample.coords.lon) * Math.PI / 180;
      const dot = Math.sin(latA) * Math.sin(latB) + Math.cos(latA) * Math.cos(latB) * Math.cos(dLon);
      return dot > 0.91;
    })) continue;
    const s = candidate.sample;
    chosen.push({
      id: `landing-${chosen.length + 1}`,
      coords: s.coords,
      label: generateRegionName(s),
      biome: s.biome,
      habitabilityIndex: s.habitabilityIndex,
      temperatureC: s.temperatureC,
      moisture: s.moisture,
      elevation: s.elevation,
    });
    if (chosen.length >= count) break;
  }
  return chosen;
}
