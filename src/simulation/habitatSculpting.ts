import type { BiomeType, GeoCoordinates } from '../types/game';
import type {
  FunctionalSpeciesId,
  HabitatIntervention,
  HabitatSculptEdit,
  HabitatSculptToolId,
} from '../types/livingUniverse';
import type { ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { angularDistanceDeg } from './weatherAndSurface';

export interface HabitatSculptToolSpec {
  id: HabitatSculptToolId;
  label: string;
  shortLabel: string;
  category: 'inspect' | 'terrain' | 'water' | 'flora' | 'structure';
  destructive: boolean;
  radiusDeg: number;
  elevationDelta: number;
  moistureDelta: number;
  floraDelta: number;
  shelterBonus: number;
  baskingBonus: number;
  pollinatorBonus: number;
  requiresLand: boolean;
  description: string;
  ecologicalEffect: string;
}

export const HABITAT_SCULPT_TOOLS: Record<HabitatSculptToolId, HabitatSculptToolSpec> = {
  inspect_suitability: {
    id: 'inspect_suitability',
    label: 'Inspect Habitat',
    shortLabel: 'Inspect',
    category: 'inspect',
    destructive: false,
    radiusDeg: 5.5,
    elevationDelta: 0,
    moistureDelta: 0,
    floraDelta: 0,
    shelterBonus: 0,
    baskingBonus: 0,
    pollinatorBonus: 0,
    requiresLand: false,
    description: 'Survey local elevation, moisture, and suitability for all 8 Genesis species.',
    ecologicalEffect: 'Read-only ecological survey with zero environmental disruption.',
  },
  raise_terrain: {
    id: 'raise_terrain',
    label: 'Raise Ridge',
    shortLabel: 'Raise',
    category: 'terrain',
    destructive: false,
    radiusDeg: 5.2,
    elevationDelta: 0.055,
    moistureDelta: -0.05,
    floraDelta: 0,
    shelterBonus: 0.15,
    baskingBonus: 0.35,
    pollinatorBonus: 0,
    requiresLand: false,
    description: 'Gently uplift a curved terrace or sunlit ridge along the planetary surface.',
    ecologicalEffect: 'Creates dry elevated basking ledges for Emerald Runners, Shellbacks, and gliding Prismwings.',
  },
  lower_terrain: {
    id: 'lower_terrain',
    label: 'Lower Basin',
    shortLabel: 'Lower',
    category: 'terrain',
    destructive: true,
    radiusDeg: 5.2,
    elevationDelta: -0.055,
    moistureDelta: 0.09,
    floraDelta: -0.1,
    shelterBonus: 0,
    baskingBonus: 0,
    pollinatorBonus: 0,
    requiresLand: false,
    description: 'Carve a shallow basin or shoreline depression (bounded safely to avoid chasms).',
    ecologicalEffect: 'Collects runoff moisture, encouraging shoreline wetlands while reducing dry upland cover.',
  },
  create_pool: {
    id: 'create_pool',
    label: 'Create Pool',
    shortLabel: 'Pool',
    category: 'water',
    destructive: false,
    radiusDeg: 4.8,
    elevationDelta: -0.032,
    moistureDelta: 0.34,
    floraDelta: 0.12,
    shelterBonus: 0.1,
    baskingBonus: 0.15,
    pollinatorBonus: 0.25,
    requiresLand: true,
    description: 'Form a clear freshwater basin with hydrated banks for drinking and insect breeding.',
    ecologicalEffect: 'Strongly boosts Dewhoppers, Glimmerdarts, and terrestrial hydration across nearby regions.',
  },
  restore_wetland: {
    id: 'restore_wetland',
    label: 'Restore Wetland',
    shortLabel: 'Wetland',
    category: 'water',
    destructive: false,
    radiusDeg: 5.8,
    elevationDelta: -0.014,
    moistureDelta: 0.38,
    floraDelta: 0.35,
    shelterBonus: 0.25,
    baskingBonus: 0.1,
    pollinatorBonus: 0.45,
    requiresLand: true,
    description: 'Cultivate reed marshes and damp moss banks that filter runoff and shelter larvae.',
    ecologicalEffect: 'Creates prime amphibious & dragonfly habitat and improves regional water quality.',
  },
  plant_flora: {
    id: 'plant_flora',
    label: 'Plant Flora Grove',
    shortLabel: 'Plant',
    category: 'flora',
    destructive: false,
    radiusDeg: 5.5,
    elevationDelta: 0,
    moistureDelta: 0.08,
    floraDelta: 0.58,
    shelterBonus: 0.35,
    baskingBonus: 0.1,
    pollinatorBonus: 0.65,
    requiresLand: true,
    description: 'Seed native flowering shrubs, canopy saplings, and nectar blossoms.',
    ecologicalEffect: 'Boosts Prismwings, Jewelbacks, Glimmerdarts, and Emerald Runners via blossoms, insects, and perches.',
  },
  clear_flora: {
    id: 'clear_flora',
    label: 'Clear Flora',
    shortLabel: 'Clear',
    category: 'flora',
    destructive: true,
    radiusDeg: 5.0,
    elevationDelta: 0,
    moistureDelta: -0.14,
    floraDelta: -0.68,
    shelterBonus: -0.25,
    baskingBonus: 0.32,
    pollinatorBonus: -0.45,
    requiresLand: true,
    description: 'Open a sunlit clearing by removing local understory and canopy cover.',
    ecologicalEffect: 'Opens sunny basking space for reptiles, but measurably reduces nectar, shelter, and forest food.',
  },
  place_rock_bask: {
    id: 'place_rock_bask',
    label: 'Basking Rocks',
    shortLabel: 'Rocks',
    category: 'structure',
    destructive: false,
    radiusDeg: 4.6,
    elevationDelta: 0.012,
    moistureDelta: -0.04,
    floraDelta: 0,
    shelterBonus: 0.35,
    baskingBonus: 0.85,
    pollinatorBonus: 0,
    requiresLand: true,
    description: 'Arrange sun-absorbing basalt and olivine slabs with warm crevices.',
    ecologicalEffect: 'Greatly improves thermal comfort and basking efficiency for Emerald Runners and Obsidian Shellbacks.',
  },
  place_log_shelter: {
    id: 'place_log_shelter',
    label: 'Fallen Log Shelter',
    shortLabel: 'Logs',
    category: 'structure',
    destructive: false,
    radiusDeg: 4.8,
    elevationDelta: 0,
    moistureDelta: 0.12,
    floraDelta: 0.18,
    shelterBonus: 0.82,
    baskingBonus: 0.18,
    pollinatorBonus: 0.15,
    requiresLand: true,
    description: 'Place hollow mossy timber logs rich in shaded cover and decaying wood.',
    ecologicalEffect: 'Provides storm shelter for small species and rich detritus foraging for Jewelbacks and Dewhoppers.',
  },
  place_nest_perch: {
    id: 'place_nest_perch',
    label: 'Canopy Nest Perch',
    shortLabel: 'Perch',
    category: 'structure',
    destructive: false,
    radiusDeg: 5.0,
    elevationDelta: 0.008,
    moistureDelta: 0.02,
    floraDelta: 0.22,
    shelterBonus: 0.62,
    baskingBonus: 0.22,
    pollinatorBonus: 0.35,
    requiresLand: true,
    description: 'Raise natural branching perches and reed roosts above ground predators.',
    ecologicalEffect: 'Gives Prismwings and Glimmerdarts safe stamina recovery perches and Emerald Runners climbing routes.',
  },
  create_feeding_zone: {
    id: 'create_feeding_zone',
    label: 'Natural Feeding Glade',
    shortLabel: 'Feed',
    category: 'structure',
    destructive: false,
    radiusDeg: 5.4,
    elevationDelta: 0,
    moistureDelta: 0.1,
    floraDelta: 0.42,
    shelterBonus: 0.25,
    baskingBonus: 0.15,
    pollinatorBonus: 0.72,
    requiresLand: true,
    description: 'Cultivate fruiting shrubs, lichen stones, and seed-rich wildflowers.',
    ecologicalEffect: 'Draws foraging herbivores, pollinators, and insectivores while gently replenishing local biomass.',
  },
};

export const HABITAT_SCULPT_TOOL_LIST: HabitatSculptToolSpec[] = [
  HABITAT_SCULPT_TOOLS.inspect_suitability,
  HABITAT_SCULPT_TOOLS.raise_terrain,
  HABITAT_SCULPT_TOOLS.lower_terrain,
  HABITAT_SCULPT_TOOLS.create_pool,
  HABITAT_SCULPT_TOOLS.restore_wetland,
  HABITAT_SCULPT_TOOLS.plant_flora,
  HABITAT_SCULPT_TOOLS.clear_flora,
  HABITAT_SCULPT_TOOLS.place_rock_bask,
  HABITAT_SCULPT_TOOLS.place_log_shelter,
  HABITAT_SCULPT_TOOLS.place_nest_perch,
  HABITAT_SCULPT_TOOLS.create_feeding_zone,
];

export const MAX_HABITAT_SCULPT_EDITS = 36;

export interface LocalSculptFieldSample {
  elevationDelta: number;
  moistureDelta: number;
  floraDelta: number;
  shelterBonus: number;
  baskingBonus: number;
  pollinatorBonus: number;
  hasPoolOrWetland: boolean;
  hasLogShelter: boolean;
  hasRockBask: boolean;
  hasNestPerch: boolean;
  hasFeedingZone: boolean;
  activeEditCount: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Evaluates cumulative bounded spherical falloff of local habitat sculpt edits at coordinates.
 * Uses smooth cubic Hermite falloff so terrain transitions curve naturally with zero spikes.
 */
export function evaluateLocalSculptField(
  coords: GeoCoordinates,
  edits: readonly HabitatSculptEdit[] | undefined,
): LocalSculptFieldSample {
  if (!edits || edits.length === 0) {
    return {
      elevationDelta: 0,
      moistureDelta: 0,
      floraDelta: 0,
      shelterBonus: 0,
      baskingBonus: 0,
      pollinatorBonus: 0,
      hasPoolOrWetland: false,
      hasLogShelter: false,
      hasRockBask: false,
      hasNestPerch: false,
      hasFeedingZone: false,
      activeEditCount: 0,
    };
  }

  let elevationDelta = 0;
  let moistureDelta = 0;
  let floraDelta = 0;
  let shelterBonus = 0;
  let baskingBonus = 0;
  let pollinatorBonus = 0;
  let hasPoolOrWetland = false;
  let hasLogShelter = false;
  let hasRockBask = false;
  let hasNestPerch = false;
  let hasFeedingZone = false;
  let activeEditCount = 0;

  for (let i = 0; i < edits.length; i++) {
    const e = edits[i];
    // Fast latitude rejection before trig distance
    if (Math.abs(coords.lat - e.coords.lat) > e.radiusDeg * 1.15) continue;
    const dist = angularDistanceDeg(coords, e.coords);
    if (dist >= e.radiusDeg) continue;

    const u = 1 - dist / Math.max(0.5, e.radiusDeg);
    const w = u * u * (3 - 2 * u); // smoothstep falloff
    activeEditCount++;

    elevationDelta += e.elevationDelta * w;
    moistureDelta += e.moistureDelta * w;
    floraDelta += e.floraDelta * w;
    shelterBonus += e.shelterBonus * w;
    baskingBonus += e.baskingBonus * w;
    pollinatorBonus += e.pollinatorBonus * w;

    if (e.tool === 'create_pool' || e.tool === 'restore_wetland') hasPoolOrWetland = true;
    if (e.tool === 'place_log_shelter') hasLogShelter = true;
    if (e.tool === 'place_rock_bask') hasRockBask = true;
    if (e.tool === 'place_nest_perch') hasNestPerch = true;
    if (e.tool === 'create_feeding_zone') hasFeedingZone = true;
  }

  return {
    // Hard safe clamping prevents extreme spikes, abysses, or unbounded stacks
    elevationDelta: clamp(elevationDelta, -0.18, 0.22),
    moistureDelta: clamp(moistureDelta, -0.35, 0.45),
    floraDelta: clamp(floraDelta, -0.8, 0.9),
    shelterBonus: clamp(shelterBonus, -0.35, 1.0),
    baskingBonus: clamp(baskingBonus, 0, 1.0),
    pollinatorBonus: clamp(pollinatorBonus, -0.5, 1.0),
    hasPoolOrWetland,
    hasLogShelter,
    hasRockBask,
    hasNestPerch,
    hasFeedingZone,
    activeEditCount,
  };
}

/**
 * Validates and constructs a bounded local habitat sculpt edit.
 */
export function createHabitatSculptEdit(params: {
  tool: Exclude<HabitatSculptToolId, 'inspect_suitability'>;
  coords: GeoCoordinates;
  planet: ProceduralPlanetGenerator;
  simDay: number;
  existingEdits: readonly HabitatSculptEdit[];
}): { ok: boolean; edit?: HabitatSculptEdit; reason: string } {
  const { tool, coords, planet, simDay, existingEdits } = params;
  const spec = HABITAT_SCULPT_TOOLS[tool];

  if (existingEdits.length >= MAX_HABITAT_SCULPT_EDITS) {
    return {
      ok: false,
      reason: `Local habitat sculpt limit (${MAX_HABITAT_SCULPT_EDITS}) reached. Undo an earlier edit to reshape more terrain.`,
    };
  }

  const safeCoords: GeoCoordinates = {
    lat: Math.round(clamp(coords.lat, -74, 74) * 100) / 100,
    lon: Math.round(coords.lon * 100) / 100,
  };
  const sample = planet.sampleAtLatLon(safeCoords.lat, safeCoords.lon);

  if (spec.requiresLand && (!sample.isLand || sample.elevation < -0.005)) {
    return {
      ok: false,
      reason: `${spec.label} requires solid land or shoreline — select a coastal or inland region.`,
    };
  }

  // Prevent unsafe extreme stacking on terrain elevation
  const currentField = evaluateLocalSculptField(safeCoords, existingEdits);
  if (tool === 'raise_terrain' && (sample.elevation > 0.56 || currentField.elevationDelta >= 0.19)) {
    return {
      ok: false,
      reason: 'This ridge is already at safe peak elevation to preserve natural planetary curvature.',
    };
  }
  if (tool === 'lower_terrain' && (sample.elevation < -0.34 || currentField.elevationDelta <= -0.16)) {
    return {
      ok: false,
      reason: 'This basin is already at safe lower depth to prevent unnatural terrain fractures.',
    };
  }

  const serial = existingEdits.length + 1;
  const edit: HabitatSculptEdit = {
    id: `sculpt-${tool}-${simDay}-${serial}`,
    tool,
    label: `${spec.label} #${serial}`,
    coords: safeCoords,
    radiusDeg: spec.radiusDeg,
    elevationDelta: spec.elevationDelta,
    moistureDelta: spec.moistureDelta,
    floraDelta: spec.floraDelta,
    shelterBonus: spec.shelterBonus,
    baskingBonus: spec.baskingBonus,
    pollinatorBonus: spec.pollinatorBonus,
    createdDay: simDay,
    ecologicalSummary: spec.ecologicalEffect,
  };

  return {
    ok: true,
    edit,
    reason: `Applied ${spec.label} at ${safeCoords.lat.toFixed(1)}°, ${safeCoords.lon.toFixed(1)}° (${sample.biome.replace(/_/g, ' ')}).`,
  };
}

export interface HabitatSuitabilityPreviewRow {
  speciesId: FunctionalSpeciesId;
  beforeScore: number;
  afterScore: number;
  delta: number;
  biome: BiomeType;
}

export function previewHabitatSculptImpact(params: {
  planet: ProceduralPlanetGenerator;
  coords: GeoCoordinates;
  tool: HabitatSculptToolId;
  interventions: HabitatIntervention[];
  existingEdits: HabitatSculptEdit[];
  speciesList: readonly FunctionalSpeciesId[];
  evaluateFn: (
    planet: ProceduralPlanetGenerator,
    coords: GeoCoordinates,
    speciesId: FunctionalSpeciesId,
    interventions: HabitatIntervention[],
    sculptEdits?: readonly HabitatSculptEdit[],
  ) => { score: number; biome: BiomeType };
}): HabitatSuitabilityPreviewRow[] {
  const { planet, coords, tool, interventions, existingEdits, speciesList, evaluateFn } = params;
  const simulatedAfterEdits = [...existingEdits];

  if (tool !== 'inspect_suitability') {
    const spec = HABITAT_SCULPT_TOOLS[tool];
    simulatedAfterEdits.push({
      id: 'preview-edit',
      tool,
      label: spec.label,
      coords,
      radiusDeg: spec.radiusDeg,
      elevationDelta: spec.elevationDelta,
      moistureDelta: spec.moistureDelta,
      floraDelta: spec.floraDelta,
      shelterBonus: spec.shelterBonus,
      baskingBonus: spec.baskingBonus,
      pollinatorBonus: spec.pollinatorBonus,
      createdDay: 1,
      ecologicalSummary: spec.ecologicalEffect,
    });
  }

  return speciesList.map((speciesId) => {
    const before = evaluateFn(planet, coords, speciesId, interventions, existingEdits);
    const after = evaluateFn(planet, coords, speciesId, interventions, simulatedAfterEdits);
    return {
      speciesId,
      beforeScore: before.score,
      afterScore: after.score,
      delta: after.score - before.score,
      biome: after.biome,
    };
  });
}
