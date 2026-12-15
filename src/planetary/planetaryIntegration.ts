import type { GeoCoordinates } from '../types/game';
import type {
  ChronicleEvent,
  EarlyEconomyLedgerEntry,
  LivingUniverseState,
  WorldEnvironmentSimState,
} from '../types/livingUniverse';
import type {
  GeologicalEventRecord,
  GeologicalResourceDeposit,
  LocalRegionEarthInspect,
  PlanetaryEarthState,
  PlanetaryWaterCycleSnapshot,
  PlanetOverlayMode,
} from '../types/planetary';
import {
  latLonToDirection,
  type ProceduralPlanetGenerator,
} from '../procedural/planetGenerator';
import {
  derivePlanetaryPhysicsProfile,
  getPlanetaryTectonicModel,
} from './earthModel';
import {
  computeDayLengthHours,
  computeSolarDeclinationDeg,
  getGlobalEarthGeography,
} from './hydrologyAndClimate';
import {
  getGeologicalDepositsForWorld,
  MATERIAL_PHYSICS_LIBRARY,
} from './resourceGeology';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

const SIMULATION_SCOPE_NOTES: PlanetaryEarthState['simulationScopeNotes'] = {
  implemented: [
    'Earth-reference planetary physics (R=6,371 km, equatorial/polar oblateness f=1/298.257, 9.81 m/s² gravity, 24h day, 23.44° axial tilt) mapped deterministically to Three.js world space.',
    '8-layer internal planetary anatomy (Inner Core through Continental/Oceanic Crust) with interactive 2D SVG profile and toggleable 3D planetary cutaway.',
    '12 deterministic tectonic plates with motion vectors (cm/yr), convergent orogeny/subduction trenches, divergent ridges/rifts, transform faults, 4 mantle hotspots, and bedrock classification.',
    'Global 72×36 spherical geography & hydrology: D8 strictly-downhill drainage routing, named river systems (headwaters to ocean deltas/estuaries or inland lakes), watersheds, wetlands, and groundwater aquifers.',
    'Latitude/altitude climate model with Hadley/Ferrel/Polar prevailing wind belts, ocean boundary current thermal effects, orographic lift/rain shadows, seasonal solar declination, and polar day/night.',
    '10 bedrock-and-climate-coupled soil profiles linked directly to Verdant Haven crop suitability and groundwater aquifer sustainability.',
    '11 tectonic/bedrock-provenance geological resource deposits with operational material physics, finite reserves, Homie survey/extraction integration, and real exchange ledger logging.',
    'Inspectable 3D Underwater Seafloor stage dynamically generated from real local bathymetry depth, light absorption, reef/ridge/trench geology, vents, and Opalfin schools.',
  ],
  approximated: [
    'Mantle convection & plate drift are modeled as steady deterministic velocity vectors and boundary stress fields rather than real-time 3D finite-element mantle fluid dynamics.',
    'Atmospheric circulation and ocean currents use zonal wind-belt & boundary-current parameterization rather than a full Navier-Stokes global circulation model (GCM).',
    'Long-term erosion, ice-sheet balance, and sea-level drift evolve via coarse bounded planetary rates so gameplay timescales stay responsive on mobile.',
    'Sub-regional local detail uses procedural multi-octave terrain + cached 5° regional geography rather than storing gigabytes of planetary height tiles.',
  ],
  architectureOnly: [
    'Multi-million-year supercontinent breakup/reassembly continental drift geometry re-meshing (plate velocity vectors are computed; full geological-epoch re-meshing is deferred).',
    'Subsurface 3D cave networks, deep-ocean submarine construction, and industrial-scale deep-shaft mining.',
    'Global atmospheric carbon/methane radiative-forcing climate tipping loops and multi-planet orbital mechanics.',
  ],
};

function computeWaterCycleSnapshot(
  generator: ProceduralPlanetGenerator,
  havenCoords: GeoCoordinates,
  simDay: number,
  havenAquiferPct: number,
  seaLevelOffsetMeters: number,
): PlanetaryWaterCycleSnapshot {
  const geo = getGlobalEarthGeography(generator);
  const havenCell = geo.getCellAtLatLon(havenCoords.lat, havenCoords.lon);
  const declination = computeSolarDeclinationDeg(
    simDay,
    geo.physics.axialTiltDeg,
    geo.physics.simDaysPerYear,
  );
  const totalDischarge = geo.rivers.reduce((sum, r) => sum + r.dischargeM3s, 0);
  const aquiferRatio = clamp(havenAquiferPct / 100, 0.1, 1);
  const cropSuitability = Math.round(
    clamp(
      havenCell.soil.fertility * 0.56 +
        aquiferRatio * 28 +
        (havenCell.annualPrecipMm >= 500 && havenCell.annualPrecipMm <= 1900 ? 18 : 8) -
        havenCell.slope * 18,
      18,
      98,
    ),
  );
  const waterTableM = Math.round(clamp((100 - havenAquiferPct) * 0.42 + 2.2, 1.5, 58) * 10) / 10;

  return {
    globalEvaporationMmYr: geo.meanGlobalEvapMm,
    globalPrecipitationMmYr: geo.meanGlobalPrecipMm,
    snowIceAreaPct: Math.round(geo.snowIceFraction * 1000) / 10,
    meanSeaLevelOffsetM: Math.round(seaLevelOffsetMeters * 100) / 100,
    totalRiverDischargeM3s: Math.round(totalDischarge),
    havenAquiferPct: Math.round(havenAquiferPct * 10) / 10,
    havenWaterTableM: waterTableM,
    havenSoilFertility: havenCell.soil.fertility,
    havenSoilLabel: havenCell.soil.label,
    havenCropSuitabilityPct: cropSuitability,
    havenClimateZone: havenCell.climateZone,
    solarDeclinationDeg: declination,
    polarDayHemisphere:
      declination > 2.5 ? 'North' : declination < -2.5 ? 'South' : 'Equinox',
  };
}

export function createInitialPlanetaryEarthState(
  generator: ProceduralPlanetGenerator,
  havenCoords: GeoCoordinates,
  simDay = 1,
): PlanetaryEarthState {
  const physics = derivePlanetaryPhysicsProfile(generator.params);
  const geo = getGlobalEarthGeography(generator);
  const havenCell = geo.getCellAtLatLon(havenCoords.lat, havenCoords.lon);
  const deposits = getGeologicalDepositsForWorld(geo, havenCoords);
  const starterDiscovered = deposits.filter((d) => d.discovered).map((d) => d.id);
  const initialAquifer = clamp(havenCell.aquiferLevel, 52, 92);

  return {
    version: 6,
    physicsProfile: physics,
    discoveredDepositIds: starterDiscovered,
    extractedTonnesByDeposit: {},
    havenAquiferPct: initialAquifer,
    cumulativeErosionIndex: 0.12,
    seaLevelOffsetMeters: 0,
    geologicalEvents: [
      {
        id: 'geo-init-1',
        day: simDay,
        kind: 'volcanic_vent',
        title: 'Subduction Arc Baseline Logged',
        detail: `Planetary seismographs established baseline tectonic monitoring across ${getPlanetaryTectonicModel(generator.params.planetId, generator.params.seed).plates.length} interlocking plates.`,
        coords: deposits[0]?.coords ?? havenCoords,
        severity: 'minor',
      },
    ],
    geologicalAlertsEnabled: true,
    activeOverlayMode: 'natural',
    waterCycle: computeWaterCycleSnapshot(generator, havenCoords, simDay, initialAquifer, 0),
    simulationScopeNotes: SIMULATION_SCOPE_NOTES,
  };
}

export function hydratePlanetaryEarthState(
  existing: PlanetaryEarthState | undefined,
  generator: ProceduralPlanetGenerator,
  havenCoords: GeoCoordinates,
  simDay: number,
): PlanetaryEarthState {
  if (!existing) {
    return createInitialPlanetaryEarthState(generator, havenCoords, simDay);
  }
  const physics = derivePlanetaryPhysicsProfile(generator.params);
  const aquifer = clamp(existing.havenAquiferPct ?? 74, 12, 99);
  const seaLevel = clamp(existing.seaLevelOffsetMeters ?? 0, -4, 4);
  return {
    ...existing,
    version: 6,
    physicsProfile: physics,
    discoveredDepositIds: Array.isArray(existing.discoveredDepositIds)
      ? existing.discoveredDepositIds
      : [],
    extractedTonnesByDeposit: existing.extractedTonnesByDeposit ?? {},
    havenAquiferPct: aquifer,
    cumulativeErosionIndex: existing.cumulativeErosionIndex ?? 0.12,
    seaLevelOffsetMeters: seaLevel,
    geologicalEvents: Array.isArray(existing.geologicalEvents)
      ? existing.geologicalEvents.slice(0, 18)
      : [],
    geologicalAlertsEnabled: existing.geologicalAlertsEnabled ?? true,
    activeOverlayMode: existing.activeOverlayMode ?? 'natural',
    waterCycle: computeWaterCycleSnapshot(generator, havenCoords, simDay, aquifer, seaLevel),
    simulationScopeNotes: SIMULATION_SCOPE_NOTES,
  };
}

export function stepPlanetaryEarthSimulation(
  earthState: PlanetaryEarthState,
  generator: ProceduralPlanetGenerator,
  env: WorldEnvironmentSimState,
  havenCoords: GeoCoordinates,
  havenWaterDemandPerDay: number,
  havenWeatherCondition: 'clear' | 'mist' | 'rain' | 'storm' | 'drought',
  deltaSimHours: number,
  rng: () => number,
): {
  next: PlanetaryEarthState;
  notableEvent: GeologicalEventRecord | null;
} {
  const dayFraction = deltaSimHours / 24;
  const geo = getGlobalEarthGeography(generator);
  const havenCell = geo.getCellAtLatLon(havenCoords.lat, havenCoords.lon);

  const rainRechargeBonus =
    havenWeatherCondition === 'rain'
      ? 3.8
      : havenWeatherCondition === 'storm'
        ? 4.6
        : havenWeatherCondition === 'drought'
          ? -2.8
          : 1.2;
  const baseRecharge = (havenCell.annualPrecipMm / 950) * 2.2 + (havenCell.isRiver ? 1.8 : 0);
  const extractionDraw = (havenWaterDemandPerDay / 16) * 1.9;
  const aquiferDelta = (baseRecharge + rainRechargeBonus - extractionDraw) * dayFraction;
  const nextAquifer = clamp(earthState.havenAquiferPct + aquiferDelta, 15, 98);

  const seasonMelt = env.season === 'Summer' ? 0.008 : env.season === 'Winter' ? -0.007 : 0.001;
  const nextSeaLevel = clamp(earthState.seaLevelOffsetMeters + seasonMelt * dayFraction, -1.8, 1.8);
  const nextErosion =
    Math.round((earthState.cumulativeErosionIndex + dayFraction * (havenWeatherCondition === 'storm' ? 0.015 : 0.004)) * 1000) /
    1000;

  let notableEvent: GeologicalEventRecord | null = null;
  let events = earthState.geologicalEvents;

  if (rng() < 0.045 * dayFraction) {
    const activeCells = geo.cells.filter(
      (c) =>
        c.boundaryKind === 'convergent_subduction' ||
        c.boundaryKind === 'convergent_orogeny' ||
        c.boundaryKind === 'divergent_rift' ||
        c.boundaryKind === 'transform_fault',
    );
    const chosen = activeCells.length > 0
      ? activeCells[Math.floor(rng() * activeCells.length)]
      : havenCell;

    const isVolcanic =
      chosen.boundaryKind === 'convergent_subduction' || chosen.boundaryKind === 'divergent_rift';
    const kind: GeologicalEventRecord['kind'] =
      havenWeatherCondition === 'storm' && rng() < 0.38
        ? 'flood_pulse'
        : isVolcanic && rng() < 0.5
          ? 'volcanic_vent'
          : 'earthquake';

    const title =
      kind === 'earthquake'
        ? `Tectonic Tremor along ${chosen.boundaryKind.replace(/_/g, ' ')}`
        : kind === 'volcanic_vent'
          ? 'Hydrothermal & Volcanic Plume Activity'
          : 'Watershed High-Runoff Flood Pulse';

    const detail =
      kind === 'earthquake'
        ? `Minor crustal slip recorded at ${Math.abs(chosen.coords.lat).toFixed(1)}°${chosen.coords.lat >= 0 ? 'N' : 'S'}, ${Math.abs(chosen.coords.lon).toFixed(1)}°${chosen.coords.lon >= 0 ? 'E' : 'W'} (${chosen.bedrock.replace(/_/g, ' ')}).`
        : kind === 'volcanic_vent'
          ? `Mineral-rich volcanic venting enriched soils and hydrothermal plumes near ${Math.abs(chosen.coords.lat).toFixed(1)}°${chosen.coords.lat >= 0 ? 'N' : 'S'}, ${Math.abs(chosen.coords.lon).toFixed(1)}°${chosen.coords.lon >= 0 ? 'E' : 'W'}.`
          : `Heavy watershed rainfall increased downstream river discharge and alluvial silt deposition near Verdant Haven.`;

    notableEvent = {
      id: `geo-ev-${env.simDay}-${Math.round(env.simHour * 10)}-${events.length + 1}`,
      day: env.simDay,
      kind,
      title,
      detail,
      coords: kind === 'flood_pulse' ? havenCoords : chosen.coords,
      severity: rng() < 0.25 ? 'notable' : 'minor',
    };
    events = [notableEvent, ...events].slice(0, 18);
  }

  return {
    next: {
      ...earthState,
      havenAquiferPct: Math.round(nextAquifer * 10) / 10,
      cumulativeErosionIndex: nextErosion,
      seaLevelOffsetMeters: Math.round(nextSeaLevel * 1000) / 1000,
      geologicalEvents: events,
      waterCycle: computeWaterCycleSnapshot(
        generator,
        havenCoords,
        env.simDay,
        nextAquifer,
        nextSeaLevel,
      ),
    },
    notableEvent,
  };
}

export function inspectLocalEarthRegion(
  generator: ProceduralPlanetGenerator,
  coords: GeoCoordinates,
  earthState: PlanetaryEarthState | undefined,
  havenCoords: GeoCoordinates,
  simDay: number,
): LocalRegionEarthInspect {
  const geo = getGlobalEarthGeography(generator);
  const tectonics = getPlanetaryTectonicModel(generator.params.planetId, generator.params.seed);
  const [dx, dy, dz] = latLonToDirection(coords.lat, coords.lon);
  const surface = generator.sampleDirection(dx, dy, dz);
  const tec = tectonics.sampleDirection(dx, dy, dz);
  const cell = geo.getCellAtLatLon(coords.lat, coords.lon);
  const declination = computeSolarDeclinationDeg(
    simDay,
    geo.physics.axialTiltDeg,
    geo.physics.simDaysPerYear,
  );
  const dayLengthHours = computeDayLengthHours(
    coords.lat,
    declination,
    geo.physics.rotationPeriodHours,
  );

  const deposits = getGeologicalDepositsForWorld(
    geo,
    havenCoords,
    earthState?.discoveredDepositIds,
    earthState?.extractedTonnesByDeposit,
  );
  let nearestDeposit: GeologicalResourceDeposit | null = null;
  let bestDepDist = Infinity;
  for (const dep of deposits) {
    const d = Math.hypot(dep.coords.lat - coords.lat, dep.coords.lon - coords.lon);
    if (d < bestDepDist && d < 32) {
      bestDepDist = d;
      nearestDeposit = dep;
    }
  }

  let nearestRiver = null;
  let bestRivDist = Infinity;
  for (const r of geo.rivers) {
    for (const node of r.nodes) {
      const d = Math.hypot(node.coords.lat - coords.lat, node.coords.lon - coords.lon);
      if (d < bestRivDist && d < 18) {
        bestRivDist = d;
        nearestRiver = r;
      }
    }
  }

  return {
    coords,
    elevationMeters: generator.elevationToMeters(surface.elevation),
    isLand: surface.isLand,
    biome: surface.biome,
    climateZone: cell.climateZone,
    plateName: tec.plateName,
    crustType: tec.crustType,
    boundaryKind: tec.boundaryKind,
    bedrock: tec.bedrockType,
    soil: cell.soil,
    annualPrecipMm: cell.annualPrecipMm,
    dischargeM3s: Math.round(cell.dischargeM3s),
    isRiver: cell.isRiver,
    isLake: cell.isLake,
    isWetland: cell.isWetland,
    aquiferLevelPct: cell.aquiferLevel,
    waterTableDepthM: cell.waterTableDepthM,
    windSpeedKmh: cell.windSpeedKmh,
    windBearingDeg: cell.windBearingDeg,
    dayLengthHours,
    nearestDeposit,
    nearestRiver,
  };
}

export function performDepositSurveyOrExtract(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  depositId: string,
): { nextState: LivingUniverseState; ok: boolean; feedback: string } {
  const earthState = hydratePlanetaryEarthState(
    state.earthState,
    generator,
    state.settlement.coords,
    state.environment.simDay,
  );
  const geo = getGlobalEarthGeography(generator);
  const deposits = getGeologicalDepositsForWorld(
    geo,
    state.settlement.coords,
    earthState.discoveredDepositIds,
    earthState.extractedTonnesByDeposit,
  );
  const target = deposits.find((d) => d.id === depositId);
  if (!target) {
    return { nextState: state, ok: false, feedback: 'Geological deposit not found on this planet.' };
  }

  const naturalist = state.homies.find((h) => h.specialty === 'naturalist') ?? state.homies[0];
  const engineer = state.homies.find((h) => h.specialty === 'engineer') ?? state.homies[1] ?? naturalist;

  if (!target.discovered) {
    if (state.economy.commodities.food.supply < 12 || state.economy.commodities.fresh_water.supply < 12) {
      return {
        nextState: state,
        ok: false,
        feedback: 'Need at least 12 food & water reserves to provision a Homie geological survey expedition.',
      };
    }

    const nextDiscovered = Array.from(new Set([...earthState.discoveredDepositIds, target.id]));
    const nextCommodities = {
      ...state.economy.commodities,
      food: {
        ...state.economy.commodities.food,
        supply: Math.round((state.economy.commodities.food.supply - 4) * 10) / 10,
      },
      fresh_water: {
        ...state.economy.commodities.fresh_water,
        supply: Math.round((state.economy.commodities.fresh_water.supply - 4) * 10) / 10,
      },
    };

    const ledgerEntry: EarlyEconomyLedgerEntry = {
      id: `led-geo-${state.environment.simDay}-${(state.economy.exchangeLedger?.length ?? 0) + 1}`,
      day: state.environment.simDay,
      fromLabel: 'Verdant Haven Provisions',
      toLabel: `${naturalist.name} Geological Survey`,
      itemLabel: `Survey Expedition (${target.name})`,
      quantity: 4,
      mode: 'community_allocation',
      note: `Surveyed ${target.provinceName} (${target.gradePct}% grade, ${target.depthMeters}m depth).`,
    };

    const chrEntry: ChronicleEvent = {
      id: `chr-geo-${state.environment.simDay}-${state.chronicle.length + 1}`,
      day: state.environment.simDay,
      hour: Math.round(state.environment.simHour * 10) / 10,
      season: state.environment.season,
      category: 'science',
      title: `Geological Survey: ${target.name}`,
      detail: `${naturalist.name} mapped ${target.name} in ${target.provinceName} (${target.hostBedrock.replace(/_/g, ' ')}, ${target.gradePct}% grade, ~${target.estimatedTonnes.toLocaleString()} t).`,
      actors: [naturalist.name, 'Verdant Haven'],
    };

    return {
      nextState: {
        ...state,
        earthState: {
          ...earthState,
          discoveredDepositIds: nextDiscovered,
        },
        economy: {
          ...state.economy,
          commodities: nextCommodities,
          exchangeLedger: [ledgerEntry, ...(state.economy.exchangeLedger ?? [])].slice(0, 30),
        },
        chronicle: [chrEntry, ...state.chronicle].slice(0, 56),
      },
      ok: true,
      feedback: `${naturalist.name} surveyed ${target.name} (${target.gradePct}% grade, ${target.estimatedTonnes.toLocaleString()} t reserve).`,
    };
  }

  if (target.remainingTonnes <= 0) {
    return {
      nextState: state,
      ok: false,
      feedback: `${target.name} is exhausted (0 tonnes remaining). Survey a new geological province.`,
    };
  }
  if (state.economy.commodities.crafted_tools.supply < 6) {
    return {
      nextState: state,
      ok: false,
      feedback: 'Need at least 6 Crafted Tools in Verdant Haven to run a geological extraction crew.',
    };
  }

  const extractTonnes = Math.min(
    target.remainingTonnes,
    Math.max(15, Math.round(35 + target.accessibilityScore * 0.65)),
  );
  const refinedUnits = Math.max(4, Math.round((extractTonnes * target.gradePct) / 260));
  const nextExtractedMap = {
    ...earthState.extractedTonnesByDeposit,
    [target.id]: (earthState.extractedTonnesByDeposit[target.id] ?? 0) + extractTonnes,
  };

  let matchedMaterial = false;
  const nextMaterials = state.materials.map((m) => {
    if (m.id === target.linkedMaterialId) {
      matchedMaterial = true;
      return {
        ...m,
        discovered: true,
        stockpile: m.stockpile + refinedUnits,
        physicsSpec: m.physicsSpec ?? MATERIAL_PHYSICS_LIBRARY[m.id],
      };
    }
    return m;
  });
  if (!matchedMaterial && nextMaterials.length > 0) {
    nextMaterials[0] = {
      ...nextMaterials[0],
      stockpile: nextMaterials[0].stockpile + refinedUnits,
    };
  }

  const cid = target.linkedCommodityId;
  const nextCommodities = {
    ...state.economy.commodities,
    crafted_tools: {
      ...state.economy.commodities.crafted_tools,
      supply: Math.max(2, Math.round((state.economy.commodities.crafted_tools.supply - 3) * 10) / 10),
    },
    [cid]: {
      ...state.economy.commodities[cid],
      supply: Math.min(140, Math.round((state.economy.commodities[cid].supply + refinedUnits) * 10) / 10),
    },
  };

  const ledgerEntry: EarlyEconomyLedgerEntry = {
    id: `led-ext-${state.environment.simDay}-${(state.economy.exchangeLedger?.length ?? 0) + 1}`,
    day: state.environment.simDay,
    fromLabel: target.name,
    toLabel: `${engineer.name} Workshop & Storage`,
    itemLabel: `${target.resourceKind.replace(/_/g, ' ')} (+${refinedUnits} refined)`,
    quantity: refinedUnits,
    mode: 'guild_transfer',
    note: `Extracted ${extractTonnes} t raw ore (3 tool wear). Remaining: ${Math.max(0, target.remainingTonnes - extractTonnes).toLocaleString()} t.`,
  };

  const chrEntry: ChronicleEvent = {
    id: `chr-ext-${state.environment.simDay}-${state.chronicle.length + 1}`,
    day: state.environment.simDay,
    hour: Math.round(state.environment.simHour * 10) / 10,
    season: state.environment.season,
    category: 'society',
    title: `Resource Extraction: ${target.name}`,
    detail: `${engineer.name}'s logistics crew extracted ${extractTonnes} t from ${target.name} (+${refinedUnits} refined stock, -3 tool wear).`,
    actors: [engineer.name, 'Verdant Haven'],
  };

  return {
    nextState: {
      ...state,
      earthState: {
        ...earthState,
        extractedTonnesByDeposit: nextExtractedMap,
      },
      materials: nextMaterials,
      economy: {
        ...state.economy,
        commodities: nextCommodities,
        exchangeLedger: [ledgerEntry, ...(state.economy.exchangeLedger ?? [])].slice(0, 30),
      },
      chronicle: [chrEntry, ...state.chronicle].slice(0, 56),
    },
    ok: true,
    feedback: `Extracted ${extractTonnes} t from ${target.name} (+${refinedUnits} refined stock, ${Math.max(0, target.remainingTonnes - extractTonnes).toLocaleString()} t left).`,
  };
}

export function setOverlayModeInState(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
  mode: PlanetOverlayMode,
): LivingUniverseState {
  const earthState = hydratePlanetaryEarthState(
    state.earthState,
    generator,
    state.settlement.coords,
    state.environment.simDay,
  );
  return {
    ...state,
    earthState: {
      ...earthState,
      activeOverlayMode: mode,
    },
  };
}

export function toggleGeologicalAlertsInState(
  state: LivingUniverseState,
  generator: ProceduralPlanetGenerator,
): LivingUniverseState {
  const earthState = hydratePlanetaryEarthState(
    state.earthState,
    generator,
    state.settlement.coords,
    state.environment.simDay,
  );
  return {
    ...state,
    earthState: {
      ...earthState,
      geologicalAlertsEnabled: !earthState.geologicalAlertsEnabled,
    },
  };
}
