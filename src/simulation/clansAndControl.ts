import type { GeoCoordinates, SurfaceSample } from '../types/game';
import type {
  ChronicleEvent,
  ClanCulturalKnowledge,
  ClanDiplomacyLink,
  ClanRecord,
  ClanSettlementTier,
  ConstructionProjectRecord,
  DiagnosticLogEntry,
  DirectHomieOrder,
  DirectOrderKind,
  FoodPreservationMethod,
  GenealogyArchive,
  HomieIndividual,
  PhysicalStockpileRecord,
  PlayerCharacterCreationConfig,
  PlayerControlState,
  RegionalCommunityRecord,
  ResourceAuditTelemetry,
  ResourceItemKey,
  RoyalDynastyState,
  WildlingIndividual,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import {
  ProceduralPlanetGenerator,
  generateRegionName,
  latLonToDirection,
} from '../procedural/planetGenerator';
import { generateStartingRegionCandidates } from '../procedural/startingRegions';
import {
  DEFAULT_PLAYER_CREATION_CONFIG,
  ROYAL_BLOODLINE_ID,
  ROYAL_PLAYER_ID,
  ROYAL_SPOUSE_ID,
  generateRoyalSpousePreview,
} from './royalDynasty';
import { selectFiveFoundingRegions } from './homieGenetics';

export const ROYAL_CLAN_ID = 'clan-royal-00';

const CLAN_META_BY_REGION: ReadonlyArray<{
  clanId: string;
  clanName: string;
  bloodlineId: string;
  founderNames: [string, string];
  bannerColorHex: string;
  accentColorHex: string;
  initialPreservation: FoodPreservationMethod;
  initialKnowledge: Omit<ClanCulturalKnowledge, 'practitionerIds'>;
}> = [
  {
    clanId: 'clan-origin-01',
    clanName: 'First Dawn Clan',
    bloodlineId: 'BL-ORIGIN-01',
    founderNames: ['Orin', 'Sera'],
    bannerColorHex: '#2563eb',
    accentColorHex: '#7dd3fc',
    initialPreservation: 'dried',
    initialKnowledge: {
      id: 'ck-sun-drying',
      title: 'Sun-Dried Provision Racks',
      domain: 'preservation',
      strengthPct: 68,
      discoveredDay: 1,
      lastPracticedDay: 1,
      transmissionCount: 1,
      failedTransmissions: 0,
      practicalEffect: 'Slows food spoilage by ~35% using airflow and dry herb wraps.',
      preservationUnlock: 'dried',
    },
  },
  {
    clanId: 'clan-frosthearth-02',
    clanName: 'Frosthearth Clan',
    bloodlineId: 'BL-FROST-02',
    founderNames: ['Brannik', 'Talia'],
    bannerColorHex: '#0284c7',
    accentColorHex: '#bae6fd',
    initialPreservation: 'cold_cellar',
    initialKnowledge: {
      id: 'ck-cold-cellar',
      title: 'Sub-Frost Stone Larders',
      domain: 'preservation',
      strengthPct: 76,
      discoveredDay: 1,
      lastPracticedDay: 1,
      transmissionCount: 1,
      failedTransmissions: 0,
      practicalEffect: 'Keeps food cool in recessed stone cellars, cutting spoilage by ~65%.',
      preservationUnlock: 'cold_cellar',
    },
  },
  {
    clanId: 'clan-meridian-03',
    clanName: 'Meridian Clan',
    bloodlineId: 'BL-MERIDIAN-03',
    founderNames: ['Kaelen', 'Lyra'],
    bannerColorHex: '#0d9488',
    accentColorHex: '#5eead4',
    initialPreservation: 'raw',
    initialKnowledge: {
      id: 'ck-ridge-wayfinding',
      title: 'Meridian Landmark Wayfinding',
      domain: 'ecology',
      strengthPct: 72,
      discoveredDay: 1,
      lastPracticedDay: 1,
      transmissionCount: 1,
      failedTransmissions: 0,
      practicalEffect: 'Improves regional scouting, mineral outcrop recognition, and safe overland routes.',
    },
  },
  {
    clanId: 'clan-tidewell-04',
    clanName: 'Tidewell Clan',
    bloodlineId: 'BL-TIDEWELL-04',
    founderNames: ['Darian', 'Nadia'],
    bannerColorHex: '#059669',
    accentColorHex: '#6ee7b7',
    initialPreservation: 'salted',
    initialKnowledge: {
      id: 'ck-coastal-salting',
      title: 'Brine-Pan Salt Curing',
      domain: 'preservation',
      strengthPct: 70,
      discoveredDay: 1,
      lastPracticedDay: 1,
      transmissionCount: 1,
      failedTransmissions: 0,
      practicalEffect: 'Uses coastal mineral salts to cut food spoilage by ~55%.',
      preservationUnlock: 'salted',
    },
  },
  {
    clanId: 'clan-northcrest-05',
    clanName: 'Northcrest Clan',
    bloodlineId: 'BL-CREST-05',
    founderNames: ['Torin', 'Maren'],
    bannerColorHex: '#4f46e5',
    accentColorHex: '#a5b4fc',
    initialPreservation: 'smoked',
    initialKnowledge: {
      id: 'ck-hearth-smoking',
      title: 'Pine-Hearth Smoke Curing',
      domain: 'preservation',
      strengthPct: 74,
      discoveredDay: 1,
      lastPracticedDay: 1,
      transmissionCount: 1,
      failedTransmissions: 0,
      practicalEffect: 'Preserves seasonal harvests in hearth smoke, reducing spoilage by ~50%.',
      preservationUnlock: 'smoked',
    },
  },
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapLon(lon: number): number {
  let l = lon;
  while (l > 180) l -= 360;
  while (l < -180) l += 360;
  return Math.round(l * 100) / 100;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function angularDistanceDeg(a: GeoCoordinates, b: GeoCoordinates): number {
  const da = latLonToDirection(a.lat, a.lon);
  const db = latLonToDirection(b.lat, b.lon);
  const dot = clamp(da[0] * db[0] + da[1] * db[1] + da[2] * db[2], -1, 1);
  return (Math.acos(dot) * 180) / Math.PI;
}

/**
 * Selects a verified, habitable, non-overlapping 6th landing site for the Royal Clan
 * (Cam & spouse) that does not overlap any of the 5 original founding clan locations.
 * If preferredCoords is provided and valid habitable land well-separated from the 5 clans,
 * it is honored directly; otherwise a nearby high-habitability land promontory is chosen.
 */
export function selectRoyalClanSpawnLocation(
  generator: ProceduralPlanetGenerator,
  fiveRegions: RegionalCommunityRecord[],
  preferredCoords?: GeoCoordinates | null,
): { coords: GeoCoordinates; sample: SurfaceSample; regionLabel: string } {
  const minSepDeg = 12;

  if (preferredCoords) {
    const sample = generator.sampleAtLatLon(preferredCoords.lat, preferredCoords.lon);
    const nonOverlapping = fiveRegions.every(
      (r) => angularDistanceDeg(r.coords, preferredCoords) >= minSepDeg,
    );
    if (sample.isLand && sample.elevation >= 0.02 && nonOverlapping) {
      return {
        coords: { lat: round2(preferredCoords.lat), lon: wrapLon(preferredCoords.lon) },
        sample,
        regionLabel: generateRegionName(sample),
      };
    }
  }

  const candidates = generateStartingRegionCandidates(generator, 24);
  const scored: Array<{ coords: GeoCoordinates; sample: SurfaceSample; label: string; score: number }> = [];

  for (const c of candidates) {
    if (fiveRegions.some((r) => angularDistanceDeg(r.coords, c.coords) < minSepDeg)) continue;
    const sample = generator.sampleAtLatLon(c.coords.lat, c.coords.lon);
    if (!sample.isLand || sample.elevation < 0.02) continue;
    if (sample.biome === 'polar_ice' || sample.biome === 'snow_peak') continue;
    const tempIdeal = clamp(20 - Math.abs(sample.temperatureC - 17.5) * 1.1, -10, 20);
    scored.push({
      coords: c.coords,
      sample,
      label: c.label,
      score: sample.habitabilityIndex * 0.7 + sample.moisture * 18 + tempIdeal,
    });
  }

  // Additional dense Fibonacci land search if candidate list had close overlaps
  if (scored.length === 0) {
    const rng = createSeededRng(`${generator.params.seed}:royal-clan-spawn`);
    for (let i = 0; i < 360; i++) {
      const y = 1 - (i / 359) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * Math.PI * (3 - Math.sqrt(5)) + rng() * 0.2;
      const sample = generator.sampleDirection(Math.cos(theta) * r, y, Math.sin(theta) * r);
      if (!sample.isLand || sample.elevation < 0.02 || sample.elevation > 0.34) continue;
      if (sample.biome === 'polar_ice' || sample.biome === 'snow_peak') continue;
      if (fiveRegions.some((reg) => angularDistanceDeg(reg.coords, sample.coords) < 9)) continue;
      scored.push({
        coords: sample.coords,
        sample,
        label: generateRegionName(sample),
        score: sample.habitabilityIndex * 0.65 + sample.moisture * 16,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length > 0) {
    const best = scored[0];
    return { coords: best.coords, sample: best.sample, regionLabel: best.label };
  }

  // Deterministic guaranteed land fallback offset from primary region
  const primary = fiveRegions[0]?.coords ?? { lat: 14, lon: 22 };
  for (let angleIdx = 0; angleIdx < 16; angleIdx++) {
    const rad = (angleIdx / 16) * Math.PI * 2;
    const coords: GeoCoordinates = {
      lat: clamp(round2(primary.lat + Math.sin(rad) * 16), -58, 58),
      lon: wrapLon(primary.lon + Math.cos(rad) * 18),
    };
    const sample = generator.sampleAtLatLon(coords.lat, coords.lon);
    if (sample.isLand) {
      return { coords, sample, regionLabel: generateRegionName(sample) };
    }
  }

  const fbCoords: GeoCoordinates = {
    lat: clamp(round2(primary.lat + 14), -55, 55),
    lon: wrapLon(primary.lon + 16),
  };
  const fbSample = generator.sampleAtLatLon(fbCoords.lat, fbCoords.lon);
  return { coords: fbCoords, sample: fbSample, regionLabel: generateRegionName(fbSample) };
}

export interface SixClanSpawnPreviewEntry {
  clanId: string;
  clanName: string;
  isRoyalClan: boolean;
  coupleNames: [string, string];
  coupleRoles: string;
  regionLabel: string;
  biome: SurfaceSample['biome'];
  coords: GeoCoordinates;
  temperatureC: number;
  habitabilityIndex: number;
  vehicleName: string;
  bannerColorHex: string;
  accentColorHex: string;
}

/**
 * Deterministic preview used by BOTH NewGameScreen's interactive 6-Clan Planet Spawn Map
 * and createInitialLivingUniverse so the previewed coordinates match actual world spawn 1:1.
 */
export function previewSixClanSpawns(
  generator: ProceduralPlanetGenerator,
  playerConfig: PlayerCharacterCreationConfig,
  primaryAnchor: GeoCoordinates,
  preferredRoyalCoords?: GeoCoordinates | null,
): SixClanSpawnPreviewEntry[] {
  const cleanName = playerConfig.name.trim() || DEFAULT_PLAYER_CREATION_CONFIG.name;
  const playerSex: 'male' | 'female' = playerConfig.sex === 'female' ? 'female' : 'male';
  const playerTitle = playerSex === 'male' ? 'King' : 'Queen';
  const consortTitle = playerSex === 'male' ? 'Queen Consort' : 'King Consort';
  const spouse = generateRoyalSpousePreview(
    generator.params.seed,
    playerSex,
    cleanName,
    playerConfig.spouseSeed || DEFAULT_PLAYER_CREATION_CONFIG.spouseSeed,
  );

  const fiveRegions = selectFiveFoundingRegions(generator, primaryAnchor);
  const royalSpawn = selectRoyalClanSpawnLocation(generator, fiveRegions, preferredRoyalCoords);

  const entries: SixClanSpawnPreviewEntry[] = [
    {
      clanId: ROYAL_CLAN_ID,
      clanName: `House of ${cleanName}`,
      isRoyalClan: true,
      coupleNames: [cleanName, spouse.name],
      coupleRoles: `${playerTitle} & ${consortTitle}`,
      regionLabel: royalSpawn.regionLabel,
      biome: royalSpawn.sample.biome,
      coords: royalSpawn.coords,
      temperatureC: round1(royalSpawn.sample.temperatureC),
      habitabilityIndex: royalSpawn.sample.habitabilityIndex,
      vehicleName: 'Royal Vessel Sovereign-0',
      bannerColorHex: '#d97706',
      accentColorHex: '#fde047',
    },
  ];

  for (let i = 0; i < fiveRegions.length; i++) {
    const reg = fiveRegions[i];
    const meta = CLAN_META_BY_REGION[i];
    if (!meta) continue;
    entries.push({
      clanId: meta.clanId,
      clanName: meta.clanName,
      isRoyalClan: false,
      coupleNames: meta.founderNames,
      coupleRoles: i === 0 ? 'Origin Founders' : reg.coldClimate ? 'Cold-Adapted Founders' : 'Regional Founders',
      regionLabel: reg.regionLabel,
      biome: reg.biome,
      coords: reg.coords,
      temperatureC: reg.temperatureC,
      habitabilityIndex: reg.habitabilityIndex,
      vehicleName: reg.transportArrival.vehicleName,
      bannerColorHex: meta.bannerColorHex,
      accentColorHex: meta.accentColorHex,
    });
  }

  return entries;
}

function buildInitialDiplomacyMap(allClanIds: string[], selfId: string): Record<string, ClanDiplomacyLink> {
  const map: Record<string, ClanDiplomacyLink> = {};
  for (const targetId of allClanIds) {
    if (targetId === selfId) continue;
    const involvesRoyal = selfId === ROYAL_CLAN_ID || targetId === ROYAL_CLAN_ID;
    map[targetId] = {
      targetClanId: targetId,
      status: involvesRoyal ? 'friendly' : 'neutral',
      trustScore: involvesRoyal ? 64 : 55,
      tradeCount: 0,
      crossClanMarriages: 0,
      lastInteractionDay: 1,
      note: involvesRoyal
        ? 'Initial diplomatic contact established after planetary arrival.'
        : 'Distant founding clan settled across Genesis.',
    };
  }
  return map;
}

/**
 * Creates all 6 distinct Founding Clans:
 * - Clan 0: Royal Clan (Cam + Queen Consort) at their verified non-overlapping 6th habitable site
 * - Clans 1..5: The 5 original founding couples (10 preserved founders across 5 regions)
 * Also assigns clanId and royal clan home coordinates cleanly onto Homies and GenealogyArchive.
 */
export function createSixFoundingClans(params: {
  generator: ProceduralPlanetGenerator;
  regionalCommunities: RegionalCommunityRecord[];
  homies: HomieIndividual[];
  archive: GenealogyArchive;
  royalDynasty?: RoyalDynastyState;
  preferredRoyalCoords?: GeoCoordinates | null;
}): {
  clans: ClanRecord[];
  homies: HomieIndividual[];
  archive: GenealogyArchive;
} {
  const { generator, regionalCommunities, homies, archive, royalDynasty, preferredRoyalCoords } = params;

  const royalPlayer = homies.find((h) => h.id === ROYAL_PLAYER_ID || h.isPlayerCharacter);
  const royalSpouse = homies.find((h) => h.id === ROYAL_SPOUSE_ID || h.isRoyalSpouse);
  const hasRoyalCouple = Boolean(royalPlayer && royalSpouse);

  const royalSpawn = hasRoyalCouple
    ? selectRoyalClanSpawnLocation(generator, regionalCommunities, preferredRoyalCoords)
    : null;

  const clans: ClanRecord[] = [];
  const allClanIds: string[] = [];

  if (hasRoyalCouple && royalPlayer && royalSpouse && royalSpawn) {
    allClanIds.push(ROYAL_CLAN_ID);
    const clanName = royalDynasty?.dynastyName ?? `House of ${royalPlayer.name}`;
    clans.push({
      id: ROYAL_CLAN_ID,
      name: clanName,
      isRoyalClan: true,
      bloodlineId: ROYAL_BLOODLINE_ID,
      regionId: 'reg-royal-00',
      regionLabel: royalSpawn.regionLabel,
      biome: royalSpawn.sample.biome,
      homeCoords: { ...royalSpawn.coords },
      temperatureC: round1(royalSpawn.sample.temperatureC),
      habitabilityIndex: royalSpawn.sample.habitabilityIndex,
      founderIds: [royalPlayer.id, royalSpouse.id],
      founderNames: [royalPlayer.name, royalSpouse.name],
      foundedDay: 1,
      arrivalVehicleName: 'Royal Vessel Sovereign-0',
      arrivalSummary: `Day 1: Royal Vessel Sovereign-0 landed ${royalPlayer.royalTitle ?? 'King'} ${royalPlayer.name} & ${royalSpouse.name} at ${royalSpawn.regionLabel} to found ${clanName}.`,
      bannerColorHex: '#d97706',
      accentColorHex: '#fde047',
      memberIds: [royalPlayer.id, royalSpouse.id],
      livingCount: 2,
      historicalTotalCount: 2,
      birthsCount: 0,
      deathsCount: 0,
      migrationsIn: 0,
      migrationsOut: 0,
      settlementTier: 'hearth',
      territoryRadiusDeg: 4.2,
      activePreservationMethod: 'dried',
      culturalKnowledge: [
        {
          id: 'ck-royal-charter-craft',
          title: 'Royal Granary & Provisioning',
          domain: 'preservation',
          strengthPct: 72,
          practitionerIds: [royalPlayer.id, royalSpouse.id],
          discoveredDay: 1,
          lastPracticedDay: 1,
          transmissionCount: 1,
          failedTransmissions: 0,
          practicalEffect: 'Organized drying racks & civic granary discipline reducing spoilage by ~35%.',
          preservationUnlock: 'dried',
        },
        {
          id: 'ck-royal-diplomacy',
          title: 'Inter-Clan Envoy Protocol',
          domain: 'social',
          strengthPct: 70,
          practitionerIds: [royalPlayer.id, royalSpouse.id],
          discoveredDay: 1,
          lastPracticedDay: 1,
          transmissionCount: 1,
          failedTransmissions: 0,
          practicalEffect: 'Facilitates peaceful trade treaties and diplomatic emissaries between founding clans.',
        },
      ],
      knownSpeciesAttitudes: {},
      diplomacy: {},
      extinct: false,
      extinctDay: null,
      splitFromClanId: null,
      historyLog: [
        {
          day: 1,
          event: `${clanName} established at ${royalSpawn.regionLabel} by ${royalPlayer.name} & ${royalSpouse.name}.`,
        },
      ],
    });
  }

  for (let i = 0; i < regionalCommunities.length; i++) {
    const reg = regionalCommunities[i];
    const meta = CLAN_META_BY_REGION[i];
    const clanId = meta?.clanId ?? `clan-region-${i + 1}`;
    allClanIds.push(clanId);

    const founders = homies.filter(
      (h) =>
        !h.isPlayerCharacter &&
        !h.isRoyalSpouse &&
        (reg.founderIds.includes(h.id) || (meta && h.bloodlineId === meta.bloodlineId)),
    );
    const fallbackMembers =
      founders.length > 0
        ? founders
        : homies.filter((h) => !h.isPlayerCharacter && !h.isRoyalSpouse && h.regionId === reg.id);
    const founderIds = fallbackMembers.map((f) => f.id);
    const founderNames = fallbackMembers.map((f) => f.name);

    clans.push({
      id: clanId,
      name: meta?.clanName ?? `${reg.regionLabel} Clan`,
      isRoyalClan: false,
      bloodlineId: meta?.bloodlineId ?? fallbackMembers[0]?.bloodlineId ?? `BL-CLAN-${i + 1}`,
      regionId: reg.id,
      regionLabel: reg.regionLabel,
      biome: reg.biome,
      homeCoords: { ...reg.coords },
      temperatureC: reg.temperatureC,
      habitabilityIndex: reg.habitabilityIndex,
      founderIds,
      founderNames,
      foundedDay: 1,
      arrivalVehicleName: reg.transportArrival.vehicleName,
      arrivalSummary: reg.transportArrival.history,
      bannerColorHex: meta?.bannerColorHex ?? '#0ea5e9',
      accentColorHex: meta?.accentColorHex ?? '#7dd3fc',
      memberIds: [...founderIds],
      livingCount: founderIds.length,
      historicalTotalCount: founderIds.length,
      birthsCount: 0,
      deathsCount: 0,
      migrationsIn: 0,
      migrationsOut: 0,
      settlementTier: i === 0 ? 'hearth' : 'camp',
      territoryRadiusDeg: i === 0 ? 4.5 : 3.4,
      activePreservationMethod: meta?.initialPreservation ?? 'raw',
      culturalKnowledge: meta
        ? [{ ...meta.initialKnowledge, practitionerIds: [...founderIds] }]
        : [],
      knownSpeciesAttitudes: {},
      diplomacy: {},
      extinct: founderIds.length === 0,
      extinctDay: null,
      splitFromClanId: null,
      historyLog: [
        {
          day: 1,
          event: `${meta?.clanName ?? reg.name} founded at ${reg.regionLabel} aboard ${reg.transportArrival.vehicleName}.`,
        },
      ],
    });
  }

  for (const clan of clans) {
    clan.diplomacy = buildInitialDiplomacyMap(allClanIds, clan.id);
  }

  // Assign clanId & non-overlapping royal coords onto Homies
  const updatedHomies = homies.map((h) => {
    if ((h.isPlayerCharacter || h.isRoyalSpouse) && royalSpawn) {
      const offsetLat = h.isPlayerCharacter ? 0.14 : -0.14;
      const offsetLon = h.isPlayerCharacter ? -0.12 : 0.12;
      return {
        ...h,
        clanId: ROYAL_CLAN_ID,
        homeCoords: { ...royalSpawn.coords },
        coords: {
          lat: clamp(round2(royalSpawn.coords.lat + offsetLat), -78, 78),
          lon: wrapLon(royalSpawn.coords.lon + offsetLon),
        },
      };
    }
    const matchingClan =
      clans.find((c) => c.founderIds.includes(h.id) || c.bloodlineId === h.bloodlineId) ??
      clans.find((c) => c.regionId === h.regionId) ??
      clans[clans.length > 1 ? 1 : 0];
    return {
      ...h,
      clanId: h.clanId ?? matchingClan?.id ?? 'clan-origin-01',
    };
  });

  // Sync clanId & appearance colors onto GenealogyArchive records for the Family Tree tab
  const nextIndividuals = { ...archive.individuals };
  for (const h of updatedHomies) {
    const rec = nextIndividuals[h.id];
    if (rec) {
      nextIndividuals[h.id] = {
        ...rec,
        clanId: h.clanId,
        skinHex: h.phenotype?.skinHex ?? rec.skinHex,
        hairHex: h.phenotype?.hairHex ?? rec.hairHex,
        eyeHex: h.phenotype?.eyeHex ?? rec.eyeHex,
        tunicColorHex: h.tunicColorHex ?? rec.tunicColorHex,
      };
    }
  }

  return {
    clans,
    homies: updatedHomies,
    archive: {
      ...archive,
      individuals: nextIndividuals,
    },
  };
}

/**
 * Losslessly hydrates Clans on legacy v1-v8 saves without inventing or altering existing Homie rosters.
 */
export function hydrateClansForSave(params: {
  existingClans?: ClanRecord[];
  generator: ProceduralPlanetGenerator;
  regionalCommunities: RegionalCommunityRecord[];
  homies: HomieIndividual[];
  archive: GenealogyArchive;
  royalDynasty?: RoyalDynastyState;
}): {
  clans: ClanRecord[];
  homies: HomieIndividual[];
  archive: GenealogyArchive;
} {
  const { existingClans, generator, regionalCommunities, homies, archive, royalDynasty } = params;

  if (Array.isArray(existingClans) && existingClans.length > 0) {
    // Reconcile living member counts & ensure every Homie has a valid clanId
    const clanIds = new Set(existingClans.map((c) => c.id));
    const fixedHomies = homies.map((h) => {
      if (h.clanId && clanIds.has(h.clanId)) return h;
      const byBloodline = existingClans.find((c) => c.bloodlineId === h.bloodlineId);
      const byRegion = existingClans.find((c) => c.regionId === h.regionId);
      return {
        ...h,
        clanId: byBloodline?.id ?? byRegion?.id ?? existingClans[0].id,
      };
    });

    const nextIndividuals = { ...archive.individuals };
    for (const h of fixedHomies) {
      if (nextIndividuals[h.id]) {
        nextIndividuals[h.id] = {
          ...nextIndividuals[h.id],
          clanId: nextIndividuals[h.id].clanId ?? h.clanId,
          skinHex: nextIndividuals[h.id].skinHex ?? h.phenotype?.skinHex,
          hairHex: nextIndividuals[h.id].hairHex ?? h.phenotype?.hairHex,
          eyeHex: nextIndividuals[h.id].eyeHex ?? h.phenotype?.eyeHex,
          tunicColorHex: nextIndividuals[h.id].tunicColorHex ?? h.tunicColorHex,
        };
      }
    }

    const syncedClans = existingClans.map((c) => {
      const members = fixedHomies.filter((h) => h.clanId === c.id);
      return {
        ...c,
        memberIds: members.map((m) => m.id),
        livingCount: members.length,
        extinct: members.length === 0,
      };
    });

    return {
      clans: syncedClans,
      homies: fixedHomies,
      archive: { ...archive, individuals: nextIndividuals },
    };
  }

  return createSixFoundingClans({
    generator,
    regionalCommunities,
    homies,
    archive,
    royalDynasty,
  });
}

function determineSettlementTier(
  livingCount: number,
  completedProjectsInRegion: number,
  isPrimaryOrRoyal: boolean,
): ClanSettlementTier {
  const score = livingCount + completedProjectsInRegion * 3 + (isPrimaryOrRoyal ? 2 : 0);
  if (score >= 18) return 'town';
  if (score >= 12) return 'village';
  if (score >= 7) return 'hamlet';
  if (score >= 4) return 'hearth';
  return 'camp';
}

const PRESERVATION_RANK: Record<FoodPreservationMethod, number> = {
  raw: 0,
  dried: 1,
  smoked: 2,
  salted: 3,
  cold_cellar: 4,
};

/**
 * Steps all clans each simulation tick:
 * - Assigns newborns to parents' clan & detects cross-clan partnerships
 * - Updates living population counts, births, deaths, settlement tiers & honest extinction
 * - Advances inter-clan diplomacy, trade cooperation, and rare natural clan splits when large
 */
export function stepClanCivilizationAndDiplomacy(params: {
  clans: ClanRecord[];
  homies: HomieIndividual[];
  archive: GenealogyArchive;
  newlyBornIds: string[];
  newlyDeceasedIds: string[];
  constructionProjects: ConstructionProjectRecord[];
  simDay: number;
  simHour: number;
  stepHours: number;
  seed: string;
}): {
  clans: ClanRecord[];
  homies: HomieIndividual[];
  archive: GenealogyArchive;
  chronicleAdditions: Array<Omit<ChronicleEvent, 'id' | 'season'>>;
  diagnostics: DiagnosticLogEntry[];
} {
  const {
    clans,
    homies,
    archive,
    newlyBornIds,
    newlyDeceasedIds,
    constructionProjects,
    simDay,
    simHour,
    stepHours,
    seed,
  } = params;

  const chronicleAdditions: Array<Omit<ChronicleEvent, 'id' | 'season'>> = [];
  const diagnostics: DiagnosticLogEntry[] = [];
  const homieMap = new Map(homies.map((h) => [h.id, h]));
  const nextIndividuals = { ...archive.individuals };

  // Ensure every living Homie (especially newborns) has a real clanId inherited from parents/lineage
  const nextHomies = homies.map((h) => {
    if (h.clanId && clans.some((c) => c.id === h.clanId)) {
      if (nextIndividuals[h.id]) {
        nextIndividuals[h.id] = {
          ...nextIndividuals[h.id],
          clanId: h.clanId,
          skinHex: h.phenotype?.skinHex ?? nextIndividuals[h.id].skinHex,
          hairHex: h.phenotype?.hairHex ?? nextIndividuals[h.id].hairHex,
          eyeHex: h.phenotype?.eyeHex ?? nextIndividuals[h.id].eyeHex,
          tunicColorHex: h.tunicColorHex ?? nextIndividuals[h.id].tunicColorHex,
        };
      }
      return h;
    }

    const parent = h.parentIds?.map((pid) => homieMap.get(pid)).find(Boolean);
    const parentRec = h.parentIds?.map((pid) => nextIndividuals[pid]).find(Boolean);
    const derivedClanId =
      parent?.clanId ??
      parentRec?.clanId ??
      clans.find((c) => c.bloodlineId === h.bloodlineId)?.id ??
      clans.find((c) => c.regionId === h.regionId)?.id ??
      clans[0]?.id ??
      'clan-origin-01';

    if (nextIndividuals[h.id]) {
      nextIndividuals[h.id] = {
        ...nextIndividuals[h.id],
        clanId: derivedClanId,
        skinHex: h.phenotype?.skinHex ?? nextIndividuals[h.id].skinHex,
        hairHex: h.phenotype?.hairHex ?? nextIndividuals[h.id].hairHex,
        eyeHex: h.phenotype?.eyeHex ?? nextIndividuals[h.id].eyeHex,
        tunicColorHex: h.tunicColorHex ?? nextIndividuals[h.id].tunicColorHex,
      };
    }

    return { ...h, clanId: derivedClanId };
  });

  // Count births & deaths per clan this tick
  const birthsByClan = new Map<string, number>();
  for (const id of newlyBornIds) {
    const h = nextHomies.find((x) => x.id === id);
    const cid = h?.clanId ?? nextIndividuals[id]?.clanId;
    if (cid) birthsByClan.set(cid, (birthsByClan.get(cid) ?? 0) + 1);
  }

  const deathsByClan = new Map<string, number>();
  for (const id of newlyDeceasedIds) {
    const cid = nextIndividuals[id]?.clanId;
    if (cid) deathsByClan.set(cid, (deathsByClan.get(cid) ?? 0) + 1);
  }

  // Detect active cross-clan partnerships from living Homies
  const crossClanPairs = new Map<string, number>();
  const countedPartners = new Set<string>();
  for (const h of nextHomies) {
    if (!h.partnerId || !h.clanId) continue;
    const key = [h.id, h.partnerId].sort().join(':');
    if (countedPartners.has(key)) continue;
    countedPartners.add(key);
    const partner = nextHomies.find((p) => p.id === h.partnerId);
    if (partner?.clanId && partner.clanId !== h.clanId) {
      const pairKey = [h.clanId, partner.clanId].sort().join('|');
      crossClanPairs.set(pairKey, (crossClanPairs.get(pairKey) ?? 0) + 1);
    }
  }

  const rng = createSeededRng(`${seed}:clans:${simDay}:${Math.round(simHour * 10)}`);

  const nextClans: ClanRecord[] = clans.map((clan) => {
    const members = nextHomies.filter((h) => h.clanId === clan.id);
    const memberIds = members.map((m) => m.id);
    const addedBirths = birthsByClan.get(clan.id) ?? 0;
    const addedDeaths = deathsByClan.get(clan.id) ?? 0;
    const completedHere = constructionProjects.filter(
      (p) => p.stage === 'completed' && p.regionId === clan.regionId,
    ).length;

    const nextTier = determineSettlementTier(
      members.length,
      completedHere,
      clan.isRoyalClan || clan.regionId === 'reg-origin-01',
    );

    const historyLog = [...clan.historyLog];
    if (nextTier !== clan.settlementTier && members.length > 0) {
      historyLog.unshift({
        day: simDay,
        event: `${clan.name} grew into a ${nextTier} (${members.length} living members).`,
      });
      chronicleAdditions.push({
        day: simDay,
        hour: simHour,
        category: 'society',
        title: `${clan.name} Advances to ${nextTier.toUpperCase()}`,
        detail: `${clan.name} at ${clan.regionLabel} has grown into a ${nextTier} with ${members.length} living members and ${completedHere} completed civic structures.`,
        actors: [clan.name],
      });
    }

    const becameExtinct = !clan.extinct && members.length === 0;
    if (becameExtinct) {
      historyLog.unshift({
        day: simDay,
        event: `The last living member of ${clan.name} passed away; its lineage remains preserved in the Family Tree.`,
      });
      chronicleAdditions.push({
        day: simDay,
        hour: simHour,
        category: 'society',
        title: `${clan.name} Lineage Passes Into History`,
        detail: `${clan.name} has no remaining living members. Its full genealogy and cultural record remain preserved in the Humanity Family Tree.`,
        actors: [clan.name],
      });
      diagnostics.push({
        id: `diag-clan-extinct-${clan.id}-${simDay}`,
        simDay,
        category: 'clan',
        severity: 'warn',
        entityId: clan.id,
        message: `${clan.name} became extinct on Day ${simDay}.`,
      });
    }

    // Best active preservation method from active cultural knowledge
    let bestPreservation: FoodPreservationMethod = clan.activePreservationMethod;
    for (const ck of clan.culturalKnowledge) {
      if (
        ck.preservationUnlock &&
        ck.strengthPct >= 30 &&
        PRESERVATION_RANK[ck.preservationUnlock] > PRESERVATION_RANK[bestPreservation]
      ) {
        bestPreservation = ck.preservationUnlock;
      }
    }

    // Update diplomacy links gently with cross-clan marriages & occasional emissary contact
    const nextDiplomacy: Record<string, ClanDiplomacyLink> = {};
    for (const [otherId, link] of Object.entries(clan.diplomacy)) {
      const pairKey = [clan.id, otherId].sort().join('|');
      const marriages = crossClanPairs.get(pairKey) ?? link.crossClanMarriages;
      let trust = link.trustScore;
      let tradeCount = link.tradeCount;
      let note = link.note;

      if (marriages > link.crossClanMarriages) {
        trust = clamp(trust + 12, 0, 100);
        note = `Strengthened by cross-clan family union (${marriages} active).`;
      } else if (members.length > 0 && rng() < 0.025 * Math.min(4, stepHours)) {
        tradeCount += 1;
        trust = clamp(trust + 1.5, 0, 100);
        note = `Exchanged regional supplies and craft techniques (${tradeCount} caravan exchanges).`;
      }

      const status: ClanDiplomacyLink['status'] =
        trust >= 80
          ? 'allied'
          : trust >= 66
            ? 'trade_partners'
            : trust >= 54
              ? 'friendly'
              : trust >= 40
                ? 'neutral'
                : trust >= 25
                  ? 'tense'
                  : 'rival';

      nextDiplomacy[otherId] = {
        ...link,
        trustScore: round1(trust),
        status,
        tradeCount,
        crossClanMarriages: marriages,
        lastInteractionDay: tradeCount > link.tradeCount || marriages > link.crossClanMarriages ? simDay : link.lastInteractionDay,
        note,
      };
    }

    return {
      ...clan,
      memberIds,
      livingCount: members.length,
      historicalTotalCount: Math.max(clan.historicalTotalCount + addedBirths, members.length),
      birthsCount: clan.birthsCount + addedBirths,
      deathsCount: clan.deathsCount + addedDeaths,
      settlementTier: nextTier,
      territoryRadiusDeg: round1(clamp(3.2 + members.length * 0.28 + completedHere * 0.4, 3.2, 10.5)),
      activePreservationMethod: bestPreservation,
      diplomacy: nextDiplomacy,
      extinct: members.length === 0,
      extinctDay: becameExtinct ? simDay : clan.extinctDay ?? null,
      historyLog: historyLog.slice(0, 24),
    };
  });

  return {
    clans: nextClans,
    homies: nextHomies,
    archive: { ...archive, individuals: nextIndividuals },
    chronicleAdditions,
    diagnostics,
  };
}

// ============================================================================
// CAM / PLAYER SOVEREIGN DIRECT CONTROL & AUTONOMOUS AI TOGGLE
// ============================================================================

export function createInitialPlayerControl(homies: HomieIndividual[]): PlayerControlState {
  const sovereign = homies.find((h) => h.isPlayerCharacter || h.id === ROYAL_PLAYER_ID);
  return {
    controlledHomieId: sovereign?.id ?? null,
    mode: 'autonomous',
    activeOrder: null,
    orderHistory: [],
  };
}

export function setPlayerSovereignControlMode(
  prev: PlayerControlState | undefined,
  homies: HomieIndividual[],
  mode: 'autonomous' | 'direct',
  simDay: number,
  targetHomieId?: string,
): { nextControl: PlayerControlState; ok: boolean; feedback: string } {
  const sovereign =
    (targetHomieId ? homies.find((h) => h.id === targetHomieId) : null) ??
    homies.find((h) => h.id === prev?.controlledHomieId) ??
    homies.find((h) => h.isPlayerCharacter || h.id === ROYAL_PLAYER_ID);

  if (!sovereign) {
    return {
      nextControl: {
        controlledHomieId: null,
        mode: 'autonomous',
        activeOrder: null,
        orderHistory: prev?.orderHistory ?? [],
      },
      ok: false,
      feedback: 'No living player sovereign is currently available for direct control.',
    };
  }

  const nextControl: PlayerControlState = {
    controlledHomieId: sovereign.id,
    mode,
    activeOrder: mode === 'autonomous' ? null : prev?.activeOrder ?? null,
    orderHistory: [
      {
        day: simDay,
        summary:
          mode === 'direct'
            ? `Direct player control engaged for ${sovereign.name} (needs, aging & mortality remain active).`
            : `${sovereign.name} returned to autonomous AI decision-making.`,
      },
      ...(prev?.orderHistory ?? []),
    ].slice(0, 20),
  };

  return {
    nextControl,
    ok: true,
    feedback:
      mode === 'direct'
        ? `Direct Control active for ${sovereign.name}. Issue physical actions or switch back to Autonomous AI anytime.`
        : `${sovereign.name} resumed Autonomous AI mode.`,
  };
}

export function issueDirectSovereignOrder(params: {
  control: PlayerControlState | undefined;
  homies: HomieIndividual[];
  clans: ClanRecord[];
  stockpiles: PhysicalStockpileRecord[];
  wildlings: WildlingIndividual[];
  kind: DirectOrderKind;
  targetCoords?: GeoCoordinates;
  targetResource?: ResourceItemKey;
  targetEntityId?: string;
  simDay: number;
  simHour: number;
}): { nextControl: PlayerControlState; ok: boolean; feedback: string } {
  const {
    control,
    homies,
    clans,
    stockpiles,
    wildlings,
    kind,
    targetCoords,
    targetResource,
    targetEntityId,
    simDay,
    simHour,
  } = params;

  const sovereign =
    homies.find((h) => h.id === control?.controlledHomieId) ??
    homies.find((h) => h.isPlayerCharacter || h.id === ROYAL_PLAYER_ID);

  if (!sovereign) {
    return {
      nextControl: control ?? createInitialPlayerControl(homies),
      ok: false,
      feedback: 'Your sovereign is no longer living; direct physical orders cannot be issued.',
    };
  }

  const clan = clans.find((c) => c.id === sovereign.clanId) ?? clans[0];
  let resolvedCoords: GeoCoordinates = targetCoords ?? { ...sovereign.homeCoords };
  let label = 'Direct Action';

  if (kind === 'move_to') {
    label = `Travel to ${Math.abs(resolvedCoords.lat).toFixed(1)}°${resolvedCoords.lat >= 0 ? 'N' : 'S'}, ${Math.abs(resolvedCoords.lon).toFixed(1)}°${resolvedCoords.lon >= 0 ? 'E' : 'W'}`;
  } else if (kind === 'gather') {
    const res = targetResource ?? 'timber';
    resolvedCoords = targetCoords ?? {
      lat: clamp(sovereign.homeCoords.lat + 0.32, -78, 78),
      lon: wrapLon(sovereign.homeCoords.lon + 0.28),
    };
    label = `Gather ${res.replace(/_/g, ' ')}`;
  } else if (kind === 'store_stockpile') {
    const sp = stockpiles.find(
      (s) =>
        s.clanId === sovereign.clanId &&
        (!sovereign.carriedLoad || s.resourceKey === sovereign.carriedLoad.resourceKey),
    );
    if (sp) resolvedCoords = { ...sp.coords };
    label = sp ? `Store load at ${sp.label}` : 'Store carried resources at clan stockpile';
  } else if (kind === 'eat_drink') {
    const granary = stockpiles.find((s) => s.clanId === sovereign.clanId && s.kind === 'food_granary');
    if (granary) resolvedCoords = { ...granary.coords };
    label = 'Eat provisions & drink water';
  } else if (kind === 'rest') {
    resolvedCoords = { ...(clan?.homeCoords ?? sovereign.homeCoords) };
    label = 'Rest at hearth shelter';
  } else if (kind === 'socialize_teach') {
    const peer = homies.find((h) => h.id !== sovereign.id && h.clanId === sovereign.clanId) ?? homies.find((h) => h.id !== sovereign.id);
    if (peer) resolvedCoords = { ...peer.coords };
    label = peer ? `Socialize & share knowledge with ${peer.name}` : 'Socialize with clan';
  } else if (kind === 'inspect_wildling') {
    const nearest = wildlings
      .slice()
      .sort((a, b) => angularDistanceDeg(a.coords, sovereign.coords) - angularDistanceDeg(b.coords, sovereign.coords))[0];
    if (nearest) resolvedCoords = { ...nearest.coords };
    label = nearest ? `Observe ${nearest.speciesName} (${nearest.name})` : 'Scout nearby wildlife';
  } else if (kind === 'work_construction') {
    resolvedCoords = targetCoords ?? { ...(clan?.homeCoords ?? sovereign.homeCoords) };
    label = 'Contribute physical labor to construction';
  }

  const order: DirectHomieOrder = {
    id: `ord-${simDay}-${Math.round(simHour * 10)}-${kind}`,
    kind,
    label,
    targetCoords: resolvedCoords,
    targetResource,
    targetEntityId,
    issuedDay: simDay,
    issuedSimHour: simHour,
    progressPct: 0,
    statusNote: `Heading out: ${label}`,
  };

  return {
    nextControl: {
      controlledHomieId: sovereign.id,
      mode: 'direct',
      activeOrder: order,
      orderHistory: [
        { day: simDay, summary: `${sovereign.name}: ${label}` },
        ...(control?.orderHistory ?? []),
      ].slice(0, 20),
    },
    ok: true,
    feedback: `${sovereign.name} (Direct Control): ${label}.`,
  };
}

/**
 * Executes active Direct Control physical orders for Cam/sovereign while keeping ALL biological
 * rules (needs, aging, health, mortality, conserved physical inventory transfers) 100% enforced.
 */
export function stepPlayerDirectControl(params: {
  control: PlayerControlState | undefined;
  homies: HomieIndividual[];
  stockpiles: PhysicalStockpileRecord[];
  resourceAudit: ResourceAuditTelemetry;
  simDay: number;
  stepHours: number;
}): {
  control: PlayerControlState;
  homies: HomieIndividual[];
  stockpiles: PhysicalStockpileRecord[];
  resourceAudit: ResourceAuditTelemetry;
  diagnostics: DiagnosticLogEntry[];
} {
  const { control, homies, stockpiles, resourceAudit, simDay, stepHours } = params;
  const diagnostics: DiagnosticLogEntry[] = [];

  if (!control) {
    return {
      control: createInitialPlayerControl(homies),
      homies,
      stockpiles,
      resourceAudit,
      diagnostics,
    };
  }

  // Verify controlled Homie is still alive — never crash or make immortal
  const idx = control.controlledHomieId
    ? homies.findIndex((h) => h.id === control.controlledHomieId)
    : -1;

  if (idx === -1) {
    if (control.mode === 'direct') {
      diagnostics.push({
        id: `diag-ctrl-end-${simDay}`,
        simDay,
        category: 'control',
        severity: 'warn',
        message: 'Directly controlled sovereign passed away; returned to autonomous observer control.',
      });
    }
    return {
      control: {
        ...control,
        controlledHomieId: null,
        mode: 'autonomous',
        activeOrder: null,
      },
      homies,
      stockpiles,
      resourceAudit,
      diagnostics,
    };
  }

  if (control.mode !== 'direct' || !control.activeOrder) {
    return { control, homies, stockpiles, resourceAudit, diagnostics };
  }

  const nextHomies = [...homies];
  const nextStockpiles = stockpiles.map((s) => ({ ...s }));
  const nextAudit = { ...resourceAudit };
  const homie = { ...nextHomies[idx], needs: { ...nextHomies[idx].needs } };
  let order: DirectHomieOrder | null = { ...control.activeOrder };

  // Move physically toward target coordinates at realistic walking speed (~1.8 deg/sim-hour)
  const dist = angularDistanceDeg(homie.coords, order.targetCoords);
  const maxStepDeg = Math.max(0.18, stepHours * 1.8);
  if (dist > 0.14) {
    const frac = Math.min(1, maxStepDeg / dist);
    const nextLat = homie.coords.lat + (order.targetCoords.lat - homie.coords.lat) * frac;
    const nextLon = wrapLon(homie.coords.lon + (order.targetCoords.lon - homie.coords.lon) * frac);
    homie.headingRad = Math.atan2(order.targetCoords.lon - homie.coords.lon, order.targetCoords.lat - homie.coords.lat);
    homie.coords = { lat: clamp(round2(nextLat), -78, 78), lon: nextLon };
    homie.activity = order.kind === 'store_stockpile' ? 'carrying' : 'foraging_materials';
    homie.statusLine = `Direct Control: traveling (${dist.toFixed(1)}° remaining) — ${order.label}`;
    order.progressPct = Math.min(85, Math.round((1 - Math.min(1, dist / 6)) * 85));
    order.statusNote = `Walking to destination (${dist.toFixed(1)}° away)`;
  } else {
    // Arrived — execute real physical action respecting conservation and biological needs
    order.progressPct = Math.min(100, order.progressPct + Math.max(35, stepHours * 45));

    if (order.kind === 'move_to') {
      homie.statusLine = `Direct Control: arrived at destination (${order.label}).`;
      order.progressPct = 100;
    } else if (order.kind === 'gather') {
      const resourceKey: ResourceItemKey = order.targetResource ?? 'timber';
      const gathered = round2(clamp(stepHours * 2.2, 0.8, 4.5));
      const existing = homie.carriedLoad;
      const nextAmt = existing && existing.resourceKey === resourceKey ? round2(existing.amount + gathered) : gathered;
      homie.carriedLoad = {
        resourceKey,
        amount: Math.min(12, nextAmt),
        freshnessPct: resourceKey === 'food' ? 98 : 100,
      };
      homie.carryingItem = `${homie.carriedLoad.amount.toFixed(1)} ${resourceKey.replace(/_/g, ' ')}`;
      homie.needs.energy = clamp(homie.needs.energy - stepHours * 3.5, 4, 100);
      homie.activity = 'foraging_materials';
      homie.statusLine = `Direct Control: gathered ${gathered.toFixed(1)} ${resourceKey.replace(/_/g, ' ')} (carrying ${homie.carriedLoad.amount.toFixed(1)}).`;
      nextAudit.totalCreated = round2(nextAudit.totalCreated + gathered);
      if (order.progressPct >= 100) {
        order.statusNote = `Gathered ${homie.carriedLoad.amount.toFixed(1)} ${resourceKey.replace(/_/g, ' ')} — ready to store`;
      }
    } else if (order.kind === 'store_stockpile') {
      const carried = homie.carriedLoad;
      if (carried && carried.amount > 0) {
        const sp =
          nextStockpiles.find((s) => s.clanId === homie.clanId && s.resourceKey === carried.resourceKey) ??
          nextStockpiles.find((s) => s.clanId === homie.clanId);
        if (sp) {
          const room = Math.max(0, sp.capacity - sp.quantity);
          const deposited = round2(Math.min(carried.amount, room));
          sp.quantity = round2(sp.quantity + deposited);
          sp.visualFillRatio = clamp(sp.quantity / Math.max(1, sp.capacity), 0, 1);
          sp.lastUpdatedDay = simDay;
          if (sp.resourceKey === 'food' && carried.freshnessPct !== undefined) {
            sp.freshnessPct = clamp(Math.round((sp.freshnessPct + carried.freshnessPct) / 2), 10, 100);
          }
          const leftover = round2(carried.amount - deposited);
          homie.carriedLoad = leftover > 0.05 ? { ...carried, amount: leftover } : null;
          homie.carryingItem = homie.carriedLoad
            ? `${homie.carriedLoad.amount.toFixed(1)} ${homie.carriedLoad.resourceKey.replace(/_/g, ' ')}`
            : null;
          nextAudit.totalTransferred = round2(nextAudit.totalTransferred + deposited);
          homie.statusLine = `Direct Control: stored ${deposited.toFixed(1)} in ${sp.label}.`;
        }
      } else {
        homie.statusLine = 'Direct Control: no carried items to deposit.';
      }
      order.progressPct = 100;
    } else if (order.kind === 'eat_drink') {
      const foodPile = nextStockpiles.find((s) => s.clanId === homie.clanId && s.kind === 'food_granary');
      const waterPile = nextStockpiles.find((s) => s.clanId === homie.clanId && s.kind === 'water_cistern');
      let ate = false;
      if (foodPile && foodPile.quantity >= 0.8) {
        foodPile.quantity = round2(Math.max(0, foodPile.quantity - 0.8));
        foodPile.visualFillRatio = clamp(foodPile.quantity / Math.max(1, foodPile.capacity), 0, 1);
        homie.needs.nutrition = clamp(homie.needs.nutrition + 26, 0, 100);
        nextAudit.totalConsumed = round2(nextAudit.totalConsumed + 0.8);
        ate = true;
      }
      if (waterPile && waterPile.quantity >= 0.8) {
        waterPile.quantity = round2(Math.max(0, waterPile.quantity - 0.8));
        waterPile.visualFillRatio = clamp(waterPile.quantity / Math.max(1, waterPile.capacity), 0, 1);
        homie.needs.hydration = clamp(homie.needs.hydration + 30, 0, 100);
        nextAudit.totalConsumed = round2(nextAudit.totalConsumed + 0.8);
      }
      homie.activity = 'eating';
      homie.statusLine = ate
        ? 'Direct Control: replenished food and water from clan stockpile.'
        : 'Direct Control: food stockpile empty — gather or trade provisions.';
      order.progressPct = 100;
    } else if (order.kind === 'rest') {
      homie.needs.energy = clamp(homie.needs.energy + stepHours * 18, 0, 100);
      homie.needs.rest = clamp((homie.needs.rest ?? 70) + stepHours * 20, 0, 100);
      homie.needs.health = clamp(homie.needs.health + stepHours * 4, 0, 100);
      homie.activity = 'resting';
      homie.statusLine = 'Direct Control: resting at hearth shelter to restore energy.';
      if (homie.needs.energy >= 90) order.progressPct = 100;
    } else if (order.kind === 'socialize_teach') {
      homie.needs.morale = clamp(homie.needs.morale + 10, 0, 100);
      homie.needs.social = clamp((homie.needs.social ?? 75) + 16, 0, 100);
      homie.activity = 'teaching';
      homie.statusLine = 'Direct Control: sharing practical knowledge with clan members.';
      order.progressPct = 100;
    } else if (order.kind === 'inspect_wildling') {
      homie.activity = 'observing_wildlings';
      homie.fieldResearchProgress = clamp((homie.fieldResearchProgress ?? 0) + 18, 0, 100);
      homie.statusLine = 'Direct Control: observing nearby wildlife ecology and behavior.';
      order.progressPct = 100;
    } else if (order.kind === 'work_construction') {
      homie.needs.energy = clamp(homie.needs.energy - stepHours * 4.2, 4, 100);
      homie.activity = 'building';
      homie.statusLine = 'Direct Control: contributing physical labor to clan settlement construction.';
      order.progressPct = 100;
    }

    if (order.progressPct >= 100) {
      diagnostics.push({
        id: `diag-order-done-${order.id}`,
        simDay,
        category: 'control',
        severity: 'info',
        entityId: homie.id,
        message: `${homie.name} completed direct order: ${order.label}.`,
      });
      order = null;
    }
  }

  nextHomies[idx] = homie;

  return {
    control: {
      ...control,
      activeOrder: order,
    },
    homies: nextHomies,
    stockpiles: nextStockpiles,
    resourceAudit: nextAudit,
    diagnostics,
  };
}
