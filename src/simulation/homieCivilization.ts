import type { GeoCoordinates } from '../types/game';
import type {
  CivilizationControlMode,
  CommodityId,
  CommunityCouncilState,
  EarlyEconomyLedgerEntry,
  EconomyState,
  FutureEconomicFoundationSpec,
  GuidancePriority,
  HomieActivity,
  HomieContributionSummary,
  HomieIndividual,
  HomieRelationship,
  HomieSchedulePhase,
  HomieSkillDomain,
  HomieSkillProgress,
  HomieSpecialty,
  HomieTaskKind,
  HomieTaskState,
  HomieWorkStyle,
  InventionRecord,
  KnowledgeNode,
  MaterialRecord,
  OrganizationRecord,
  PlayerDirectDirective,
  PrototypeProjectRecord,
  PrototypeTestOutcome,
  RegionalClimateSample,
  SettlementState,
  SettlementStructure,
  SettlementWelfareAlert,
  TeachingSessionRecord,
  WildlingIndividual,
} from '../types/livingUniverse';
import {
  ProceduralPlanetGenerator,
  directionToLatLon,
  latLonToDirection,
} from '../procedural/planetGenerator';
import { createSeededRng } from '../procedural/noise';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapLongitude(lon: number): number {
  let x = lon;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

export const ALL_SKILL_DOMAINS: ReadonlyArray<HomieSkillDomain> = [
  'agriculture',
  'gathering',
  'construction',
  'crafting',
  'medicine',
  'material_science',
  'mechanics',
  'research',
  'exploration',
];

export const SKILL_DOMAIN_LABELS: Record<HomieSkillDomain, string> = {
  agriculture: 'Agriculture',
  gathering: 'Gathering',
  construction: 'Construction',
  crafting: 'Crafting',
  medicine: 'Medicine',
  material_science: 'Material Science',
  mechanics: 'Mechanics',
  research: 'Research',
  exploration: 'Exploration',
};

const SPECIALTY_PRIMARY_DOMAINS: Record<HomieSpecialty, [HomieSkillDomain, HomieSkillDomain]> = {
  naturalist: ['gathering', 'research'],
  engineer: ['mechanics', 'crafting'],
  farmer: ['agriculture', 'gathering'],
  medic: ['medicine', 'research'],
  scientist: ['research', 'material_science'],
  explorer: ['exploration', 'construction'],
};

const SPECIALTY_WORK_STYLE: Record<HomieSpecialty, HomieWorkStyle> = {
  naturalist: 'methodical',
  engineer: 'pragmatic',
  farmer: 'nurturing',
  medic: 'collaborative',
  scientist: 'analytical',
  explorer: 'pioneering',
};

/**
 * Spatial layout of Verdant Haven's 6 real facilities relative to the settlement anchor.
 * Both simulation coordinates (degrees on Genesis) and 3D local offsets (world units) stay aligned.
 */
export interface FacilityBlueprint {
  id: string;
  name: string;
  kind: SettlementStructure['kind'];
  latOffsetDeg: number;
  lonOffsetDeg: number;
  localOffset: [number, number];
  roleSummary: string;
  defaultOrgId: string;
}

export const VERDANT_HAVEN_FACILITIES: ReadonlyArray<FacilityBlueprint> = [
  {
    id: 'str-habitat',
    name: 'Timber-Clay Commons',
    kind: 'habitat',
    latOffsetDeg: 0.0,
    lonOffsetDeg: 0.0,
    localOffset: [0, 0],
    roleSummary: 'Rest, hearth meals, storm shelter, and community council plaza.',
    defaultOrgId: 'org-storage-steward',
  },
  {
    id: 'str-farm',
    name: 'Contour Terrace Plots',
    kind: 'farm',
    latOffsetDeg: 1.25,
    lonOffsetDeg: -1.15,
    localOffset: [-0.056, 0.078],
    roleSummary: 'Terraced food crops, soil composting, and gravity irrigation.',
    defaultOrgId: 'org-growers-coop',
  },
  {
    id: 'str-workshop',
    name: 'Basalt Kiln Workshop',
    kind: 'workshop',
    latOffsetDeg: -0.65,
    lonOffsetDeg: 1.45,
    localOffset: [0.074, 0.028],
    roleSummary: 'Ceramic kiln, toolsmithing bench, and engineering prototyping.',
    defaultOrgId: 'org-haven-workshop',
  },
  {
    id: 'str-observatory',
    name: 'Meridian Brass Observatory',
    kind: 'observatory',
    latOffsetDeg: -1.15,
    lonOffsetDeg: -1.35,
    localOffset: [-0.068, -0.042],
    roleSummary: 'Research archive, sky cartography, and teaching courtyard.',
    defaultOrgId: 'org-knowledge-circle',
  },
  {
    id: 'str-clinic',
    name: 'Botanical Apothecary Clinic',
    kind: 'clinic',
    latOffsetDeg: 0.45,
    lonOffsetDeg: -1.65,
    localOffset: [-0.082, 0.024],
    roleSummary: 'Herbal infusions, patient care, water testing, and sanitation.',
    defaultOrgId: 'org-care-guild',
  },
  {
    id: 'str-market',
    name: 'Haven Storage & Exchange Pavilion',
    kind: 'market',
    latOffsetDeg: 0.95,
    lonOffsetDeg: 1.15,
    localOffset: [0.058, -0.056],
    roleSummary: 'Sealed food/material granary, cistern tap, and barter exchange.',
    defaultOrgId: 'org-storage-steward',
  },
];

export interface PrototypeRecipeSpec {
  inventionId: string;
  name: string;
  discipline: InventionRecord['discipline'];
  requiredKnowledgeIds: string[];
  requiredMaterials: Array<{ materialId: string; amount: number }>;
  requiredSkillDomain: HomieSkillDomain;
  minSkillLevel: number;
  facilityId: string;
  requiredLaborHours: number;
  worldUpgradeKey: string;
  description: string;
  productionMethod: string;
  capabilities: string[];
  limitations: string[];
  practicalUses: string[];
  tangibleOutputs: string[];
  effect: InventionRecord['effect'];
}

/**
 * Coherent early-civilization engineering technologies grounded in real material properties
 * (strength, hardness, flexibility, density, thermalResistance, conductivity) and knowledge prerequisites.
 */
export const EARLY_PROTOTYPE_RECIPES: ReadonlyArray<PrototypeRecipeSpec> = [
  {
    inventionId: 'inv-improved-hand-tools',
    name: 'Tempered Basalt-Timber Hand Tools',
    discipline: 'manufacturing',
    requiredKnowledgeIds: ['kn-basalt-heat-retention'],
    requiredMaterials: [
      { materialId: 'mat-timber', amount: 4 },
      { materialId: 'mat-silicate-ore', amount: 3 },
    ],
    requiredSkillDomain: 'crafting',
    minSkillLevel: 2,
    facilityId: 'str-workshop',
    requiredLaborHours: 4.5,
    worldUpgradeKey: 'workshop_tools',
    description:
      'Heat-hardened silicate adzes, spades, and chisels hafted to seasoned heartwood shafts using kiln-tempered wedges.',
    productionMethod: 'Kiln-annealed ferric edge blades fitted into oiled timber sockets.',
    capabilities: ['Raises crafting and building speed by 18%', 'Improves terrace tilling yield by 12%'],
    limitations: ['Requires periodic honing at Basalt Kiln Workshop'],
    practicalUses: ['Terrace farming', 'Timber joinery', 'Stone dressing'],
    tangibleOutputs: ['6 tempered field toolsets', 'Workshop sharpening wheel'],
    effect: { craftSpeedBonus: 18, foodOutputBonus: 12 },
  },
  {
    inventionId: 'inv-sealed-storage-vessels',
    name: 'Glazed Basalt Storage Vessels',
    discipline: 'structural',
    requiredKnowledgeIds: ['kn-basalt-heat-retention'],
    requiredMaterials: [
      { materialId: 'mat-basalt-ceramic', amount: 4 },
      { materialId: 'mat-stalker-fiber', amount: 2 },
    ],
    requiredSkillDomain: 'material_science',
    minSkillLevel: 2,
    facilityId: 'str-workshop',
    requiredLaborHours: 4.0,
    worldUpgradeKey: 'sealed_granary',
    description:
      'Thick-walled kiln-fired basalt amphorae sealed with waxed bio-fiber gaskets to preserve grain, herbs, and clean drinking water.',
    productionMethod: 'Coil-built ceramic jars fired in high-thermal clay kilns with braided fiber lids.',
    capabilities: ['Expands community food & water shelf life', 'Adds +25 storage reserve capacity'],
    limitations: ['Heavy to haul over steep ridges'],
    practicalUses: ['Granary reserves', 'Clean water storage', 'Herb preservation'],
    tangibleOutputs: ['12 sealed amphorae', 'Upgraded Haven Storage Pavilion'],
    effect: { storageCapacityBonus: 25, foodOutputBonus: 10 },
  },
  {
    inventionId: 'inv-insulated-thermal-boiler',
    name: 'Bio-Insulated Geothermal Boiler',
    discipline: 'energy_storage',
    requiredKnowledgeIds: ['kn-stalker-fiber-insulation', 'kn-basalt-heat-retention'],
    requiredMaterials: [
      { materialId: 'mat-stalker-fiber', amount: 3 },
      { materialId: 'mat-basalt-ceramic', amount: 4 },
    ],
    requiredSkillDomain: 'mechanics',
    minSkillLevel: 2,
    facilityId: 'str-workshop',
    requiredLaborHours: 5.5,
    worldUpgradeKey: 'thermal_boiler',
    description:
      'Combines kiln-fired basalt thermal cores with woven Forest Stalker bio-fiber jacketing to retain clean steam heat overnight.',
    productionMethod: 'Kiln-cast ceramic chamber wrapped in braided bio-fiber sleeves.',
    capabilities: ['Sustains habitat warmth in storms', 'Adds +24 settlement energy capacity'],
    limitations: ['Requires periodic bio-fiber re-weaves', 'Moderate pressure ceiling'],
    practicalUses: ['Commons heating', 'Clean water boiling', 'Workshop curing'],
    tangibleOutputs: ['Insulated ceramic boiler core', 'Warm bath & drying manifold'],
    effect: { energyCapacityBonus: 24, healthBonus: 6 },
  },
  {
    inventionId: 'inv-hydro-filtration-mill',
    name: 'Gravity Terrace Irrigation & Botanical Filter',
    discipline: 'agricultural',
    requiredKnowledgeIds: ['kn-terrace-irrigation', 'kn-botanical-antiseptic'],
    requiredMaterials: [
      { materialId: 'mat-timber', amount: 4 },
      { materialId: 'mat-basalt-ceramic', amount: 3 },
    ],
    requiredSkillDomain: 'agriculture',
    minSkillLevel: 2,
    facilityId: 'str-farm',
    requiredLaborHours: 5.0,
    worldUpgradeKey: 'terrace_irrigation',
    description:
      'Gravity-fed ceramic cistern channels paired with charcoal and fern-alkaloid gravel filters deliver clean drinking and terrace water.',
    productionMethod: 'Segmented clay sluices and layered sand-charcoal-botanical settling beds.',
    capabilities: ['Raises water safety & drought resilience', 'Boosts crop output by 22%'],
    limitations: ['Needs sediment flushing after heavy storms'],
    practicalUses: ['Settlement drinking cistern', 'Contour terrace watering'],
    tangibleOutputs: ['Terrace sluice channels', 'Sand-botanical cistern filter'],
    effect: { foodOutputBonus: 22, healthBonus: 12, waterEfficiencyBonus: 20 },
  },
  {
    inventionId: 'inv-reinforced-timber-beams',
    name: 'Mortised Timber-Stone Structural Beams',
    discipline: 'structural',
    requiredKnowledgeIds: ['kn-terrace-irrigation'],
    requiredMaterials: [
      { materialId: 'mat-timber', amount: 5 },
      { materialId: 'mat-silicate-ore', amount: 3 },
    ],
    requiredSkillDomain: 'construction',
    minSkillLevel: 2,
    facilityId: 'str-habitat',
    requiredLaborHours: 5.0,
    worldUpgradeKey: 'reinforced_timber_hall',
    description:
      'Interlocking heartwood trusses anchored to dressed stone plinths resist gale winds and expand shaded workspaces.',
    productionMethod: 'Mortise-and-tenon joinery pinned with ferric dowels onto leveled stone pads.',
    capabilities: ['Improves storm safety and housing quality', 'Extends facility structural durability'],
    limitations: ['Requires seasoned heartwood timber'],
    practicalUses: ['Commons expansion', 'Workshop roof framing', 'Storage shelters'],
    tangibleOutputs: ['Reinforced roof trusses', 'Expanded Commons veranda'],
    effect: { healthBonus: 8, storageCapacityBonus: 15 },
  },
  {
    inventionId: 'inv-pulley-hoist-rig',
    name: 'Counterweighted Lever & Pulley Hoist',
    discipline: 'mechanical',
    requiredKnowledgeIds: ['kn-mechanical-expansion'],
    requiredMaterials: [
      { materialId: 'mat-timber', amount: 4 },
      { materialId: 'mat-stalker-fiber', amount: 3 },
      { materialId: 'mat-silicate-ore', amount: 3 },
    ],
    requiredSkillDomain: 'mechanics',
    minSkillLevel: 3,
    facilityId: 'str-workshop',
    requiredLaborHours: 6.0,
    worldUpgradeKey: 'pulley_hoist',
    description:
      'A-frame timber crane with grooved ceramic sheaves and braided bio-fiber rope lifts heavy stone blocks and ore loads safely.',
    productionMethod: 'Turned hardwood axles mounted in ferric bearings with dual-sheave block.',
    capabilities: ['Multiplies construction & workshop output', 'Reduces lifting strain injuries'],
    limitations: ['Fiber rope requires tension checks in damp weather'],
    practicalUses: ['Facility upgrades', 'Kiln loading', 'Heavy stone transport'],
    tangibleOutputs: ['Workshop hoist crane', 'Modular pulley blocks'],
    effect: { craftSpeedBonus: 22, energyCapacityBonus: 18 },
  },
  {
    inventionId: 'inv-sterile-bio-clinic',
    name: 'Steam-Sterilized Apothecary & Sanitation Basin',
    discipline: 'medical',
    requiredKnowledgeIds: ['kn-botanical-antiseptic', 'kn-microbial-sterilization'],
    requiredMaterials: [
      { materialId: 'mat-basalt-ceramic', amount: 4 },
      { materialId: 'mat-stalker-fiber', amount: 3 },
    ],
    requiredSkillDomain: 'medicine',
    minSkillLevel: 3,
    facilityId: 'str-clinic',
    requiredLaborHours: 5.5,
    worldUpgradeKey: 'sterile_clinic',
    description:
      'Pressurized ceramic steam sterilizer and breathable bio-fiber dressings dramatically speed injury and illness recovery.',
    productionMethod: 'Clamped basalt autoclave paired with washed drainage trough.',
    capabilities: ['Raises community healthcare and sanitation', 'Cuts illness recovery time in half'],
    limitations: ['Depends on regular botanical herb harvests'],
    practicalUses: ['Preventive hygiene', 'Expedition medical kits', 'Clinic care'],
    tangibleOutputs: ['Clinic autoclave', 'Sanitation washbasin'],
    effect: { healthBonus: 24, waterEfficiencyBonus: 10 },
  },
];

export function createFutureEconomicFoundations(): FutureEconomicFoundationSpec {
  return {
    status: 'architecture_only',
    plannedModules: [
      {
        id: 'future-wages',
        name: 'Labor Contracts & Wages',
        status: 'architecture_only',
        summary: 'Planned for multi-settlement towns once population scales beyond the founding cooperative.',
      },
      {
        id: 'future-currency',
        name: 'Minted Currency & Price Discovery',
        status: 'architecture_only',
        summary: 'Current settlement operates on real inventory allocation and barter; minted coinage awaits inter-settlement trade.',
      },
      {
        id: 'future-banking',
        name: 'Community Banking & Credit',
        status: 'architecture_only',
        summary: 'Deferred until regional trade guilds and specialized capital ventures emerge.',
      },
      {
        id: 'future-taxation',
        name: 'Public Taxation & Civic Budgets',
        status: 'architecture_only',
        summary: 'Founding Homies contribute directly through cooperative labor and shared granary reserves.',
      },
    ],
  };
}

export function getSkillEfficiencyMultiplier(
  homie: HomieIndividual,
  domain: HomieSkillDomain,
): number {
  const prog = homie.skillDomains?.[domain];
  const level = prog ? prog.level : 1;
  return 1 + (level - 1) * 0.14;
}

export function grantSkillXp(
  domains: Record<HomieSkillDomain, HomieSkillProgress>,
  domain: HomieSkillDomain,
  xpGain: number,
): { leveledUp: boolean; newLevel: number } {
  const cur = domains[domain];
  if (!cur) return { leveledUp: false, newLevel: 1 };
  let level = cur.level;
  let xp = cur.xp + Math.max(0, xpGain);
  let xpToNext = cur.xpToNext;
  let leveledUp = false;

  while (xp >= xpToNext && level < 20) {
    xp -= xpToNext;
    level += 1;
    xpToNext = 100 + level * 45;
    leveledUp = true;
  }

  domains[domain] = {
    level,
    xp: Math.round(xp * 10) / 10,
    xpToNext,
  };
  return { leveledUp, newLevel: level };
}

export function createInitialSkillDomains(
  specialty: HomieSpecialty,
  legacySkills: Record<HomieSpecialty, number>,
): Record<HomieSkillDomain, HomieSkillProgress> {
  const domains = {} as Record<HomieSkillDomain, HomieSkillProgress>;
  const [primaryA, primaryB] = SPECIALTY_PRIMARY_DOMAINS[specialty];

  for (const domain of ALL_SKILL_DOMAINS) {
    let baseLevel = 1;
    if (domain === primaryA) baseLevel = 4;
    else if (domain === primaryB) baseLevel = 3;
    else if (domain === 'agriculture' && legacySkills.farmer > 55) baseLevel = 3;
    else if (domain === 'mechanics' && legacySkills.engineer > 55) baseLevel = 3;
    else if (domain === 'medicine' && legacySkills.medic > 55) baseLevel = 3;
    else if (domain === 'exploration' && legacySkills.explorer > 55) baseLevel = 3;
    else if (domain === 'research' && legacySkills.scientist > 55) baseLevel = 3;
    else if (domain === 'construction' && (specialty === 'engineer' || specialty === 'farmer')) baseLevel = 2;
    else if (domain === 'material_science' && (specialty === 'engineer' || specialty === 'naturalist')) baseLevel = 2;

    domains[domain] = {
      level: baseLevel,
      xp: baseLevel >= 3 ? 35 : 15,
      xpToNext: 100 + baseLevel * 45,
    };
  }

  return domains;
}

export function syncLegacySkillsFromDomains(
  domains: Record<HomieSkillDomain, HomieSkillProgress>,
  prev: Record<HomieSpecialty, number>,
): Record<HomieSpecialty, number> {
  const toScore = (lvl: number, xp: number, next: number) =>
    clamp(Math.round(18 + lvl * 11 + (xp / Math.max(1, next)) * 10), 20, 100);
  return {
    naturalist: Math.max(prev.naturalist, toScore(domains.gathering.level, domains.gathering.xp, domains.gathering.xpToNext)),
    engineer: Math.max(prev.engineer, toScore(domains.mechanics.level, domains.mechanics.xp, domains.mechanics.xpToNext)),
    farmer: Math.max(prev.farmer, toScore(domains.agriculture.level, domains.agriculture.xp, domains.agriculture.xpToNext)),
    medic: Math.max(prev.medic, toScore(domains.medicine.level, domains.medicine.xp, domains.medicine.xpToNext)),
    scientist: Math.max(prev.scientist, toScore(domains.research.level, domains.research.xp, domains.research.xpToNext)),
    explorer: Math.max(prev.explorer, toScore(domains.exploration.level, domains.exploration.xp, domains.exploration.xpToNext)),
  };
}

export function getSchedulePhase(simHour: number): HomieSchedulePhase {
  if (simHour >= 5.5 && simHour < 8.5) return 'morning';
  if (simHour >= 8.5 && simHour < 13.5) return 'midday_work';
  if (simHour >= 13.5 && simHour < 18.0) return 'afternoon_craft';
  if (simHour >= 18.0 && simHour < 21.2) return 'evening_social';
  return 'night_rest';
}

export function resolveFacilityCoords(
  settlement: SettlementState,
  facilityId: string,
): GeoCoordinates {
  const found = settlement.structures.find((s) => s.id === facilityId);
  if (found?.facilityCoords) return found.facilityCoords;
  const bp = VERDANT_HAVEN_FACILITIES.find((f) => f.id === facilityId);
  if (bp) {
    return {
      lat: clamp(settlement.coords.lat + bp.latOffsetDeg, -62, 62),
      lon: wrapLongitude(settlement.coords.lon + bp.lonOffsetDeg),
    };
  }
  return settlement.coords;
}

export function hydrateSettlementForOp5(settlement: SettlementState): SettlementState {
  const existingById = new Map<string, SettlementStructure>();
  for (const s of settlement.structures) {
    existingById.set(s.id, s);
  }

  const structures: SettlementStructure[] = VERDANT_HAVEN_FACILITIES.map((bp) => {
    const prev = existingById.get(bp.id);
    const facilityCoords: GeoCoordinates = prev?.facilityCoords ?? {
      lat: clamp(settlement.coords.lat + bp.latOffsetDeg, -62, 62),
      lon: wrapLongitude(settlement.coords.lon + bp.lonOffsetDeg),
    };
    return {
      id: bp.id,
      name: prev?.name ?? bp.name,
      kind: prev?.kind ?? bp.kind,
      level: prev?.level ?? 1,
      condition: prev?.condition ?? 90,
      facilityCoords,
      localOffset: prev?.localOffset ?? [...bp.localOffset],
      roleSummary: prev?.roleSummary ?? bp.roleSummary,
      assignedOrgId: prev?.assignedOrgId ?? bp.defaultOrgId,
      upgradeLabel: prev?.upgradeLabel,
    };
  });

  // Preserve any custom structures beyond the 6 canonical facilities without duplication
  for (const s of settlement.structures) {
    if (!VERDANT_HAVEN_FACILITIES.some((bp) => bp.id === s.id)) {
      structures.push({ ...s });
    }
  }

  const storageInventory: Record<string, number> = {
    food: 72,
    fresh_water: 80,
    timber: 36,
    basalt_ceramic: 20,
    silicate_ore: 16,
    bio_fiber: 12,
    medicinal_herbs: 28,
    crafted_tools: 14,
    ...(settlement.storageInventory ?? {}),
  };

  return {
    ...settlement,
    structures,
    storageInventory,
    welfareAlerts: Array.isArray(settlement.welfareAlerts) ? settlement.welfareAlerts : [],
    recentMilestoneDay: settlement.recentMilestoneDay ?? 1,
    recentMilestoneTitle: settlement.recentMilestoneTitle ?? null,
  };
}

export function hydrateHomieForOp5(
  homie: HomieIndividual,
  settlement: SettlementState,
  allHomies: ReadonlyArray<HomieIndividual>,
): HomieIndividual {
  const skillDomains = homie.skillDomains
    ? { ...homie.skillDomains }
    : createInitialSkillDomains(homie.specialty, homie.skills);

  // Ensure every domain exists
  for (const domain of ALL_SKILL_DOMAINS) {
    if (!skillDomains[domain]) {
      skillDomains[domain] = { level: 1, xp: 10, xpToNext: 145 };
    }
  }

  // Ensure relationships cover peers cleanly with Op5 trust/mentorship/disagreement fields
  const existingRelMap = new Map<string, HomieRelationship>();
  for (const rel of homie.relationships) {
    existingRelMap.set(rel.targetId, {
      ...rel,
      trust: rel.trust ?? clamp(rel.affinity + 4, 25, 95),
      mentorship: rel.mentorship ?? (rel.label === 'mentor' ? 68 : 24),
      disagreement: rel.disagreement ?? 8,
      cooperationCount: rel.cooperationCount ?? 2,
    });
  }
  for (const peer of allHomies) {
    if (peer.id === homie.id || existingRelMap.has(peer.id)) continue;
    existingRelMap.set(peer.id, {
      targetId: peer.id,
      targetType: 'homie',
      affinity: 56,
      label: 'colleague',
      trust: 58,
      mentorship: 20,
      disagreement: 6,
      cooperationCount: 1,
    });
  }

  const defaultFacilityId =
    homie.specialty === 'farmer'
      ? 'str-farm'
      : homie.specialty === 'engineer'
        ? 'str-workshop'
        : homie.specialty === 'medic'
          ? 'str-clinic'
          : homie.specialty === 'scientist'
            ? 'str-observatory'
            : homie.specialty === 'explorer'
              ? 'str-market'
              : 'str-observatory';

  const defaultTaskKind: HomieTaskKind =
    homie.specialty === 'farmer'
      ? 'tend_crops'
      : homie.specialty === 'engineer'
        ? 'craft_tools'
        : homie.specialty === 'medic'
          ? 'treat_patient'
          : homie.specialty === 'scientist'
            ? 'conduct_research'
            : homie.specialty === 'explorer'
              ? 'gather_materials'
              : 'observe_ecosystem';

  const currentTask: HomieTaskState = homie.currentTask ?? {
    id: `task-${homie.id}-init`,
    kind: defaultTaskKind,
    label:
      defaultTaskKind === 'tend_crops'
        ? 'Tend Contour Terrace Crops'
        : defaultTaskKind === 'craft_tools'
          ? 'Forge Hand Tools at Kiln'
          : defaultTaskKind === 'treat_patient'
            ? 'Prepare Botanical Remedies'
            : defaultTaskKind === 'conduct_research'
              ? 'Log Observatory Measurements'
              : defaultTaskKind === 'gather_materials'
                ? 'Gather Timber & Silicate Ore'
                : 'Observe Wildling Habitats',
    reason: 'Routine community stewardship matched to specialty.',
    targetFacilityId: defaultFacilityId,
    targetCoords: resolveFacilityCoords(settlement, defaultFacilityId),
    progress: 18,
    laborHours: 0.5,
    carryingItem: null,
    partnerId: null,
    prototypeId: null,
    priority: 'normal',
    assignedBy: 'autonomous',
  };

  return {
    ...homie,
    needs: {
      ...homie.needs,
      rest: homie.needs.rest ?? homie.needs.energy,
      safety: homie.needs.safety ?? 84,
      social: homie.needs.social ?? 74,
      purpose: homie.needs.purpose ?? 78,
    },
    skills: syncLegacySkillsFromDomains(skillDomains, homie.skills),
    skillDomains,
    workStyle: homie.workStyle ?? SPECIALTY_WORK_STYLE[homie.specialty],
    reputation: homie.reputation ?? 64,
    schedulePhase: homie.schedulePhase ?? 'midday_work',
    healthStatus: homie.healthStatus ?? 'healthy',
    ailmentLabel: homie.ailmentLabel ?? null,
    ailmentSeverity: homie.ailmentSeverity ?? 0,
    currentTask,
    interruptedTask: homie.interruptedTask ?? null,
    navigation: homie.navigation ?? {
      destinationCoords: currentTask.targetCoords,
      state: 'traveling',
      stuckTicks: 0,
      speedDegPerHour: 1.45,
      totalDistanceTraveledDeg: 0,
    },
    carryingItem: homie.carryingItem ?? null,
    mentorId: homie.mentorId ?? null,
    menteeId: homie.menteeId ?? null,
    contributionScore: homie.contributionScore ?? 12,
    lastRefusalNote: homie.lastRefusalNote ?? null,
    familyFoundation: homie.familyFoundation ?? {
      lineageId: `LIN-${homie.id}`,
      generation: 1,
      status: 'architecture_only_founder',
    },
    relationships: Array.from(existingRelMap.values()),
  };
}

export function createInitialOrganizationsOp5(
  homies: ReadonlyArray<HomieIndividual>,
  settlement: SettlementState,
  simDay = 1,
): OrganizationRecord[] {
  const bySpec = (spec: HomieSpecialty) =>
    homies.find((h) => h.specialty === spec) ?? homies[0];
  const talia = bySpec('farmer');
  const brannik = bySpec('engineer');
  const kaelen = bySpec('scientist');
  const orin = bySpec('naturalist');
  const sera = bySpec('medic');
  const lyra = bySpec('explorer');

  const facName = (id: string) =>
    settlement.structures.find((s) => s.id === id)?.name ?? id;

  return [
    {
      id: 'org-growers-coop',
      name: "Verdant Growers' Cooperative",
      type: 'naturalist_society',
      foundedDay: simDay,
      founderName: talia.name,
      memberIds: [talia.id, orin.id],
      focusDiscipline: 'agriculture',
      activeProject: 'Contour Terrace Soil & Irrigation Cycle',
      projectProgress: 24,
      treasury: 90,
      purpose: 'Produce steady seasonal crops, compost soil, and sustain clean terrace irrigation.',
      coordinatorId: talia.id,
      coordinatorName: talia.name,
      facilityId: 'str-farm',
      facilityName: facName('str-farm'),
      goals: ['Keep food reserves above 60', 'Expand drought-hardy terrace yields'],
      inputs: ['Purified Water', 'Compost Humus', 'Hand Tools'],
      outputs: ['Terrace Provisions', 'Medicinal Herbs'],
      inventory: { food: 26, medicinal_herbs: 10 },
      laborHoursLogged: 6,
      operatingStatus: 'active',
      performanceScore: 78,
      contributions: [{ homieId: talia.id, homieName: talia.name, units: 14, note: 'Planted spring terrace beds' }],
    },
    {
      id: 'org-haven-workshop',
      name: "Makers' Workshop Guild",
      type: 'engineering_workshop',
      foundedDay: simDay,
      founderName: brannik.name,
      memberIds: [brannik.id, lyra.id],
      focusDiscipline: 'materials',
      activeProject: 'Tempered Hand Tools & Kiln Vessel Fabrication',
      projectProgress: 28,
      treasury: 110,
      purpose: 'Refine ceramics, forge durable hand tools, and build verified engineering prototypes.',
      coordinatorId: brannik.id,
      coordinatorName: brannik.name,
      facilityId: 'str-workshop',
      facilityName: facName('str-workshop'),
      goals: ['Build tempered field toolsets', 'Prototype thermal & structural upgrades'],
      inputs: ['Heartwood Timber', 'Ferric Silicate Ore', 'Basalt Ceramic', 'Stalker Bio-Fiber'],
      outputs: ['Kiln & Ferric Tools', 'Sealed Vessels', 'Facility Upgrades'],
      inventory: { crafted_tools: 10, basalt_ceramic: 12 },
      laborHoursLogged: 7,
      operatingStatus: 'active',
      performanceScore: 81,
      contributions: [{ homieId: brannik.id, homieName: brannik.name, units: 12, note: 'Fired initial basalt kiln batch' }],
    },
    {
      id: 'org-knowledge-circle',
      name: 'Living Knowledge Circle',
      type: 'research_institute',
      foundedDay: simDay,
      founderName: kaelen.name,
      memberIds: [kaelen.id, orin.id],
      focusDiscipline: 'ecology',
      activeProject: 'Genesis Ecology Archive & Peer Mentorship',
      projectProgress: 22,
      treasury: 95,
      purpose: 'Document Wildling ecosystems, test material properties, and teach skills across the community.',
      coordinatorId: kaelen.id,
      coordinatorName: kaelen.name,
      facilityId: 'str-observatory',
      facilityName: facName('str-observatory'),
      goals: ['Share every individual discovery with 2+ Homies', 'Host weekly teaching sessions'],
      inputs: ['Field Observations', 'Material Samples', 'Sky Charts'],
      outputs: ['Verified Knowledge Nodes', 'Mentorship XP', 'Prototype Designs'],
      inventory: { archived_notes: 8 },
      laborHoursLogged: 5,
      operatingStatus: 'active',
      performanceScore: 76,
      contributions: [{ homieId: kaelen.id, homieName: kaelen.name, units: 9, note: 'Established Meridian archive' }],
    },
    {
      id: 'org-care-guild',
      name: 'Sanctuary Care Guild',
      type: 'medical_guild',
      foundedDay: simDay,
      founderName: sera.name,
      memberIds: [sera.id],
      focusDiscipline: 'medicine',
      activeProject: 'Botanical Water Testing & Clinic Triage',
      projectProgress: 30,
      treasury: 85,
      purpose: 'Maintain clean drinking water, brew botanical antiseptics, and treat fatigued or injured Homies.',
      coordinatorId: sera.id,
      coordinatorName: sera.name,
      facilityId: 'str-clinic',
      facilityName: facName('str-clinic'),
      goals: ['Keep water safety above 80%', 'Treat any minor injury or chill promptly'],
      inputs: ['Canopy Botanicals', 'Purified Water', 'Bio-Fiber Dressings'],
      outputs: ['Antiseptic Remedies', 'Water Purity Checks', 'Recovered Health'],
      inventory: { medicinal_herbs: 14, fresh_water: 18 },
      laborHoursLogged: 5,
      operatingStatus: 'active',
      performanceScore: 84,
      contributions: [{ homieId: sera.id, homieName: sera.name, units: 11, note: 'Stocked apothecary infusions' }],
    },
    {
      id: 'org-storage-steward',
      name: 'Haven Storage & Exchange',
      type: 'trade_cooperative',
      foundedDay: simDay,
      founderName: lyra.name,
      memberIds: [lyra.id, talia.id],
      focusDiscipline: 'materials',
      activeProject: 'Fair Ration Allocation & Highland Supply Routes',
      projectProgress: 20,
      treasury: 100,
      purpose: 'Track granary reserves, coordinate raw material gathering, and record barter/community allocations.',
      coordinatorId: lyra.id,
      coordinatorName: lyra.name,
      facilityId: 'str-market',
      facilityName: facName('str-market'),
      goals: ['Prevent resource bottlenecks', 'Maintain transparent exchange ledger'],
      inputs: ['Gathered Timber & Ore', 'Terrace Surpluses', 'Workshop Tools'],
      outputs: ['Community Allocations', 'Barter Exchanges', 'Supply Alerts'],
      inventory: { food: 22, fresh_water: 24, timber: 16 },
      laborHoursLogged: 4,
      operatingStatus: 'active',
      performanceScore: 75,
      contributions: [{ homieId: lyra.id, homieName: lyra.name, units: 10, note: 'Surveyed ridge timber & ore trails' }],
    },
  ];
}

export function hydrateOrganizationsForOp5(
  existing: ReadonlyArray<OrganizationRecord>,
  homies: ReadonlyArray<HomieIndividual>,
  settlement: SettlementState,
  simDay: number,
): OrganizationRecord[] {
  const defaults = createInitialOrganizationsOp5(homies, settlement, simDay);
  if (existing.length === 0) return defaults;

  const byId = new Map<string, OrganizationRecord>();
  for (const org of existing) {
    const template = defaults.find((d) => d.id === org.id);
    byId.set(org.id, {
      ...(template ?? {}),
      ...org,
      memberIds: [...new Set(org.memberIds)],
      purpose: org.purpose ?? template?.purpose ?? `Advance ${org.focusDiscipline} for Verdant Haven.`,
      coordinatorId: org.coordinatorId ?? template?.coordinatorId ?? org.memberIds[0] ?? homies[0]?.id,
      coordinatorName: org.coordinatorName ?? template?.coordinatorName ?? org.founderName,
      facilityId: org.facilityId ?? template?.facilityId ?? 'str-workshop',
      facilityName: org.facilityName ?? template?.facilityName ?? 'Verdant Haven Commons',
      goals: org.goals ?? template?.goals ?? ['Sustain reliable community output'],
      inputs: org.inputs ?? template?.inputs ?? ['Community Labor', 'Local Materials'],
      outputs: org.outputs ?? template?.outputs ?? ['Shared Services'],
      inventory: org.inventory ?? template?.inventory ?? {},
      laborHoursLogged: org.laborHoursLogged ?? template?.laborHoursLogged ?? 4,
      operatingStatus: org.operatingStatus ?? 'active',
      performanceScore: org.performanceScore ?? 76,
      contributions: org.contributions ?? template?.contributions ?? [],
    });
  }

  for (const def of defaults) {
    if (!byId.has(def.id)) {
      byId.set(def.id, def);
    }
  }

  return Array.from(byId.values());
}

export function electCommunityCouncil(
  homies: ReadonlyArray<HomieIndividual>,
  settlement: SettlementState,
  economy: EconomyState,
  simDay: number,
  prevCouncil?: CommunityCouncilState,
): CommunityCouncilState {
  // Explainable transparent selection rule: highest weighted score of reputation (45%), cooperation (35%), diligence (20%)
  let chosen = homies[0];
  let bestScore = -1;
  for (const h of homies) {
    const score =
      (h.reputation ?? 60) * 0.45 +
      h.personality.cooperation * 0.35 +
      h.personality.diligence * 0.2;
    if (score > bestScore) {
      bestScore = score;
      chosen = h;
    }
  }

  // Evaluate most pressing community condition
  const foodSupply = economy.commodities.food.supply;
  const waterSupply = economy.commodities.fresh_water.supply;
  const unwellCount = homies.filter((h) => h.healthStatus && h.healthStatus !== 'healthy').length;
  const lowMaterials =
    economy.commodities.timber.supply < 36 || economy.commodities.silicate_ore.supply < 26;

  let activeProblem = 'Steady surplus — opportunity to teach skills and prototype new tools.';
  let activeDecision = 'Coordinate peer teaching sessions and advance Workshop prototyping.';
  let recommendedPriority: GuidancePriority = 'science_materials';

  if (foodSupply < 42 || waterSupply < 44) {
    activeProblem =
      foodSupply < waterSupply
        ? `Food reserves tightened (${Math.round(foodSupply)} units); terrace harvests need extra hands.`
        : `Clean water reserves dipped (${Math.round(waterSupply)} units); cistern hauling prioritized.`;
    activeDecision = 'Shift flexible hands to Growers’ Cooperative and cistern replenishment until reserves exceed 60.';
    recommendedPriority = 'ecology_food';
  } else if (unwellCount > 0 || settlement.livingStandards.healthcare < 72) {
    activeProblem =
      unwellCount > 0
        ? `${unwellCount} community member(s) need rest or apothecary treatment.`
        : 'Clinic herbal stocks and sanitation need proactive reinforcement.';
    activeDecision = 'Support Sanctuary Care Guild with fresh herbs and lighten workload for recovering Homies.';
    recommendedPriority = 'health_infrastructure';
  } else if (lowMaterials) {
    activeProblem = 'Timber or silicate ore reserves are tight for upcoming prototypes.';
    activeDecision = 'Organize ridge gathering runs and kiln batching at Makers’ Workshop Guild.';
    recommendedPriority = 'trade_prosperity';
  }

  const memberStances = homies.map((h) => {
    const coop = h.personality.cooperation;
    const bold = h.personality.boldness;
    const aligned =
      (recommendedPriority === 'ecology_food' && (h.specialty === 'farmer' || h.specialty === 'naturalist')) ||
      (recommendedPriority === 'health_infrastructure' && h.specialty === 'medic') ||
      (recommendedPriority === 'science_materials' && (h.specialty === 'scientist' || h.specialty === 'engineer')) ||
      (recommendedPriority === 'trade_prosperity' && (h.specialty === 'explorer' || h.specialty === 'engineer'));

    if (aligned || coop >= 72) {
      return {
        homieId: h.id,
        homieName: h.name,
        stance: 'support' as const,
        note: aligned ? 'Actively championing this community focus.' : 'Willing to lend cooperative support.',
      };
    }
    if (bold >= 74 && coop < 68) {
      return {
        homieId: h.id,
        homieName: h.name,
        stance: 'independent' as const,
        note: 'Prefers continuing personal specialty studies while honoring shared needs.',
      };
    }
    return {
      homieId: h.id,
      homieName: h.name,
      stance: 'caution' as const,
      note: 'Advises pacing labor carefully to avoid fatigue.',
    };
  });

  const history = [...(prevCouncil?.decisionHistory ?? [])];
  if (!prevCouncil || prevCouncil.activeDecision !== activeDecision || simDay - prevCouncil.lastSessionDay >= 3) {
    history.unshift({
      day: simDay,
      topic: activeProblem,
      resolution: activeDecision,
      coordinatorName: chosen?.name ?? 'Orin',
    });
  }

  return {
    coordinatorId: chosen?.id ?? 'HOM-01',
    coordinatorName: chosen?.name ?? 'Orin',
    selectionRule: 'Weighted community trust: 45% reputation + 35% cooperation + 20% diligence.',
    lastSessionDay: simDay,
    activeProblem,
    activeDecision,
    recommendedPriority,
    memberStances,
    decisionHistory: history.slice(0, 8),
  };
}

export function createInitialContributionRecords(
  homies: ReadonlyArray<HomieIndividual>,
): Record<string, HomieContributionSummary> {
  const rec: Record<string, HomieContributionSummary> = {};
  for (const h of homies) {
    rec[h.id] = {
      homieName: h.name,
      foodUnits: h.specialty === 'farmer' ? 12 : 2,
      waterUnits: h.specialty === 'medic' || h.specialty === 'farmer' ? 10 : 3,
      materialUnits: h.specialty === 'explorer' || h.specialty === 'naturalist' ? 10 : 2,
      craftUnits: h.specialty === 'engineer' ? 10 : 1,
      careUnits: h.specialty === 'medic' ? 8 : 1,
      researchUnits: h.specialty === 'scientist' || h.specialty === 'naturalist' ? 8 : 2,
    };
  }
  return rec;
}

export function createInitialExchangeLedger(): EarlyEconomyLedgerEntry[] {
  return [
    {
      id: 'ex-init-1',
      day: 1,
      fromLabel: "Verdant Growers' Cooperative",
      toLabel: 'Timber-Clay Commons',
      itemLabel: 'Terrace Provisions',
      quantity: 14,
      mode: 'community_allocation',
      note: 'Founding shared pantry ration for all 6 Homies.',
    },
    {
      id: 'ex-init-2',
      day: 1,
      fromLabel: "Makers' Workshop Guild",
      toLabel: "Verdant Growers' Cooperative",
      itemLabel: 'Hand Trowels & Ceramic Pitchers',
      quantity: 4,
      mode: 'barter',
      note: 'Exchanged kiln tools for spring terrace produce.',
    },
  ];
}

function taskKindToActivity(kind: HomieTaskKind): HomieActivity {
  switch (kind) {
    case 'tend_crops':
      return 'farming';
    case 'fetch_water':
      return 'carrying';
    case 'gather_materials':
      return 'foraging_materials';
    case 'craft_tools':
      return 'crafting';
    case 'build_prototype':
      return 'building';
    case 'maintain_facility':
      return 'building';
    case 'conduct_research':
      return 'researching';
    case 'observe_ecosystem':
      return 'observing_wildlings';
    case 'teach_session':
      return 'teaching';
    case 'treat_patient':
      return 'healing';
    case 'eat_meal':
      return 'eating';
    case 'drink_water':
      return 'drinking';
    case 'rest_shelter':
      return 'resting';
    case 'socialize_plaza':
      return 'socializing';
    case 'council_planning':
      return 'planning';
  }
}

function taskKindToSkillDomain(kind: HomieTaskKind): HomieSkillDomain {
  switch (kind) {
    case 'tend_crops':
      return 'agriculture';
    case 'fetch_water':
    case 'gather_materials':
      return 'gathering';
    case 'craft_tools':
      return 'crafting';
    case 'build_prototype':
      return 'mechanics';
    case 'maintain_facility':
      return 'construction';
    case 'conduct_research':
    case 'teach_session':
    case 'council_planning':
      return 'research';
    case 'observe_ecosystem':
      return 'exploration';
    case 'treat_patient':
      return 'medicine';
    default:
      return 'gathering';
  }
}

export interface DirectTaskAssignmentResult {
  accepted: boolean;
  homie: HomieIndividual;
  reason: string;
}

/**
 * Evaluates a player's direct task directive in Direct Mode while preserving Homie autonomy:
 * exhausted, injured/ill, starving, or severely mismatched low-cooperation Homies politely decline.
 */
export function evaluateDirectTaskAssignment(
  homie: HomieIndividual,
  taskKind: HomieTaskKind,
  facilityId: string,
  settlement: SettlementState,
  simDay: number,
): DirectTaskAssignmentResult {
  const isCareOrRest =
    taskKind === 'rest_shelter' || taskKind === 'eat_meal' || taskKind === 'drink_water';

  if (!isCareOrRest) {
    if (homie.healthStatus === 'injured' || homie.healthStatus === 'ill') {
      const reason = `${homie.name} politely declined — currently ${homie.healthStatus} (${homie.ailmentLabel ?? 'recovering'}) and needs Clinic care first.`;
      return { accepted: false, homie: { ...homie, lastRefusalNote: reason }, reason };
    }
    if (homie.needs.energy < 28) {
      const reason = `${homie.name} respectfully paused — too fatigued (${homie.needs.energy}% energy) and needs rest in Timber-Clay Commons.`;
      return { accepted: false, homie: { ...homie, lastRefusalNote: reason }, reason };
    }
    if (homie.needs.hydration < 26 || homie.needs.nutrition < 26) {
      const reason = `${homie.name} asked to eat and drink first before taking on new work.`;
      return { accepted: false, homie: { ...homie, lastRefusalNote: reason }, reason };
    }

    const reqDomain = taskKindToSkillDomain(taskKind);
    const domainLvl = homie.skillDomains?.[reqDomain]?.level ?? 1;
    if (taskKind === 'treat_patient' && domainLvl < 2 && homie.personality.cooperation < 75) {
      const reason = `${homie.name} declined medical triage — defers to trained apothecaries like Sera (Medicine Lv.${domainLvl}).`;
      return { accepted: false, homie: { ...homie, lastRefusalNote: reason }, reason };
    }
  }

  const targetCoords = resolveFacilityCoords(settlement, facilityId);
  const facName = settlement.structures.find((s) => s.id === facilityId)?.name ?? 'Verdant Haven';
  const task: HomieTaskState = {
    id: `task-dir-${homie.id}-${simDay}-${taskKind}`,
    kind: taskKind,
    label: `${taskKind.replace(/_/g, ' ')} at ${facName}`,
    reason: 'Accepted player direct coordination request.',
    targetFacilityId: facilityId,
    targetCoords,
    progress: 0,
    laborHours: 0,
    carryingItem: taskKind === 'fetch_water' ? 'Water Vessel' : null,
    priority: 'high',
    assignedBy: 'player',
  };

  return {
    accepted: true,
    homie: {
      ...homie,
      interruptedTask: homie.currentTask ?? homie.interruptedTask ?? null,
      currentTask: task,
      activity: taskKindToActivity(taskKind),
      statusLine: `${homie.name} accepted direct assignment: ${task.label}.`,
      lastRefusalNote: null,
      navigation: {
        ...(homie.navigation ?? {
          destinationCoords: targetCoords,
          state: 'traveling',
          stuckTicks: 0,
          speedDegPerHour: 1.5,
          totalDistanceTraveledDeg: 0,
        }),
        destinationCoords: targetCoords,
        state: 'traveling',
      },
    },
    reason: `${homie.name} accepted assignment to ${task.label}.`,
  };
}

export interface Operation5StepParams {
  homies: HomieIndividual[];
  knowledge: KnowledgeNode[];
  materials: MaterialRecord[];
  inventions: InventionRecord[];
  organizations: OrganizationRecord[];
  settlement: SettlementState;
  economy: EconomyState;
  council?: CommunityCouncilState;
  teachingSessions?: TeachingSessionRecord[];
  prototypeProjects?: PrototypeProjectRecord[];
  directDirectives?: PlayerDirectDirective[];
  wildlings: WildlingIndividual[];
  generator: ProceduralPlanetGenerator;
  settlementClimate: RegionalClimateSample;
  simDay: number;
  simHour: number;
  controlMode: CivilizationControlMode;
  guidancePriority: GuidancePriority;
  deltaSimHours: number;
  rng: () => number;
}

export interface Operation5StepResult {
  homies: HomieIndividual[];
  knowledge: KnowledgeNode[];
  materials: MaterialRecord[];
  inventions: InventionRecord[];
  organizations: OrganizationRecord[];
  settlement: SettlementState;
  economy: EconomyState;
  council: CommunityCouncilState;
  teachingSessions: TeachingSessionRecord[];
  prototypeProjects: PrototypeProjectRecord[];
  directDirectives: PlayerDirectDirective[];
  events: Array<{
    category: 'science' | 'society' | 'life';
    title: string;
    detail: string;
    actors: string[];
  }>;
}

/**
 * Advances Operation 5 living civilization systems:
 * - Real daily routines, 7 human-like needs, task interruption/resumption, spatial travel + stuck recovery
 * - 9 skill domains with XP & practical output multipliers
 * - Spatially grounded teaching sessions & multi-Homie knowledge attribution chains
 * - Multi-stage engineering prototype pipeline consuming real materials & testing with outcomes
 * - Functional organizations with inputs/outputs/labor/inventories
 * - Food/water/sanitation/health/clinic care & readable welfare alerts
 * - Real early-economy resource flows, contributions & exchange ledger
 */
export function stepOperation5Civilization(
  params: Operation5StepParams,
): Operation5StepResult {
  const {
    generator,
    settlementClimate,
    simDay,
    simHour,
    controlMode,
    guidancePriority,
    deltaSimHours,
    rng,
    wildlings,
  } = params;

  const settlement = hydrateSettlementForOp5(params.settlement);
  const storage = { ...(settlement.storageInventory ?? {}) };
  const knowledge = params.knowledge.map((k) => ({
    ...k,
    contributorIds: [...k.contributorIds],
    materialsInvolved: [...k.materialsInvolved],
    appliedByNames: [...(k.appliedByNames ?? [])],
    improvedByNames: [...(k.improvedByNames ?? [])],
    confidence: k.confidence ?? 68,
    evidenceCount: k.evidenceCount ?? Math.max(2, k.experimentAttempts),
    taughtCount: k.taughtCount ?? Math.max(0, k.contributorIds.length - 1),
  }));
  const materials = params.materials.map((m) => ({ ...m, properties: { ...m.properties } }));
  const inventions = [...params.inventions];
  const homies = params.homies.map((h) => hydrateHomieForOp5(h, settlement, params.homies));
  const organizations = hydrateOrganizationsForOp5(params.organizations, homies, settlement, simDay);
  const teachingSessions: TeachingSessionRecord[] = [...(params.teachingSessions ?? [])];
  const prototypeProjects: PrototypeProjectRecord[] = (params.prototypeProjects ?? []).map((p) => ({
    ...p,
    requiredKnowledgeIds: [...p.requiredKnowledgeIds],
    requiredMaterials: p.requiredMaterials.map((rm) => ({ ...rm })),
    helperIds: [...p.helperIds],
  }));
  let directDirectives: PlayerDirectDirective[] = [...(params.directDirectives ?? [])];

  const exchangeLedger: EarlyEconomyLedgerEntry[] = [
    ...(params.economy.exchangeLedger ?? createInitialExchangeLedger()),
  ];
  const contributionRecords: Record<string, HomieContributionSummary> = {
    ...createInitialContributionRecords(homies),
    ...(params.economy.contributionRecords ?? {}),
  };
  for (const h of homies) {
    if (!contributionRecords[h.id]) {
      contributionRecords[h.id] = {
        homieName: h.name,
        foodUnits: 0,
        waterUnits: 0,
        materialUnits: 0,
        craftUnits: 0,
        careUnits: 0,
        researchUnits: 0,
      };
    } else {
      contributionRecords[h.id] = { ...contributionRecords[h.id] };
    }
  }

  const commodities: Record<CommodityId, EconomyState['commodities'][CommodityId]> = {
    food: { ...params.economy.commodities.food },
    fresh_water: { ...params.economy.commodities.fresh_water },
    timber: { ...params.economy.commodities.timber },
    silicate_ore: { ...params.economy.commodities.silicate_ore },
    bio_fiber: { ...params.economy.commodities.bio_fiber },
    medicinal_herbs: { ...params.economy.commodities.medicinal_herbs },
    crafted_tools: { ...params.economy.commodities.crafted_tools },
  };

  const events: Operation5StepResult['events'] = [];

  // 1. Update Community Council periodically (and sync organization membership)
  const council = electCommunityCouncil(
    homies,
    settlement,
    { ...params.economy, commodities },
    simDay,
    params.council,
  );

  for (const h of homies) {
    if (!h.organizationId) {
      const org = organizations.find((o) => o.memberIds.includes(h.id));
      if (org) h.organizationId = org.id;
    }
  }

  // 2. Effective priority combines player guidance (in guidance/direct) or council autonomy (in observer/autonomous)
  const effectivePriority: GuidancePriority =
    controlMode === 'guidance' || controlMode === 'direct'
      ? guidancePriority
      : council.recommendedPriority;

  // 3. Invention bonuses active right now
  const craftSpeedMult =
    1 +
    inventions.reduce((acc, inv) => acc + (inv.effect.craftSpeedBonus ?? 0), 0) / 100;
  const waterEffMult =
    1 +
    inventions.reduce((acc, inv) => acc + (inv.effect.waterEfficiencyBonus ?? 0), 0) / 100;
  const foodBonusMult =
    1 +
    inventions.reduce((acc, inv) => acc + (inv.effect.foodOutputBonus ?? 0), 0) / 100;
  const storageCapBonus = inventions.reduce(
    (acc, inv) => acc + (inv.effect.storageCapacityBonus ?? 0),
    0,
  );
  const maxStorageCap = 120 + storageCapBonus;

  // 4. Launch an eligible early Prototype Project if none active and prerequisites exist
  const activePrototype = prototypeProjects.find(
    (p) => p.stage !== 'completed',
  );
  if (!activePrototype) {
    for (const recipe of EARLY_PROTOTYPE_RECIPES) {
      if (inventions.some((inv) => inv.id === recipe.inventionId)) continue;
      const hasKnowledge = recipe.requiredKnowledgeIds.every((kid) =>
        knowledge.some((k) => k.id === kid),
      );
      if (!hasKnowledge) continue;

      // Pick best skilled lead Homie, preferring residents of Verdant Haven where the workshop sits
      const havenResidents = homies.filter((h) => !h.regionId || h.regionId === 'reg-origin-01');
      const leadPool = havenResidents.length > 0 ? havenResidents : homies;
      const sortedLeads = [...leadPool].sort(
        (a, b) =>
          (b.skillDomains?.[recipe.requiredSkillDomain]?.level ?? 1) -
          (a.skillDomains?.[recipe.requiredSkillDomain]?.level ?? 1),
      );
      const lead = sortedLeads[0];
      if (!lead) continue;
      const helper = sortedLeads[1];

      const proj: PrototypeProjectRecord = {
        id: `proto-${recipe.inventionId}-${simDay}`,
        inventionId: recipe.inventionId,
        name: recipe.name,
        discipline: recipe.discipline,
        stage: 'designing',
        requiredKnowledgeIds: [...recipe.requiredKnowledgeIds],
        requiredMaterials: recipe.requiredMaterials.map((rm) => ({ ...rm })),
        materialsConsumed: false,
        facilityId: recipe.facilityId,
        leadHomieId: lead.id,
        leadHomieName: lead.name,
        helperIds: helper ? [helper.id] : [],
        progress: 8,
        laborHoursSpent: 0,
        requiredLaborHours: recipe.requiredLaborHours,
        testAttempts: 0,
        lastTestOutcome: 'pending',
        lastTestNote: `${lead.name} drafted material specs for ${recipe.name}.`,
        startedDay: simDay,
      };
      prototypeProjects.unshift(proj);
      events.push({
        category: 'science',
        title: `Prototype Initiated: ${recipe.name}`,
        detail: `${lead.name} opened a prototype build at ${settlement.structures.find((s) => s.id === recipe.facilityId)?.name ?? 'Workshop'} using ${recipe.requiredMaterials.map((m) => `${m.amount}× ${m.materialId.replace('mat-', '')}`).join(', ')}.`,
        actors: helper ? [lead.name, helper.name] : [lead.name],
      });
      break;
    }
  }

  const currentProto = prototypeProjects.find((p) => p.stage !== 'completed') ?? null;

  // 5. Schedule phase & climate
  const schedulePhase = getSchedulePhase(simHour);
  const severeStorm = settlementClimate.condition === 'storm' && settlementClimate.windSpeedKmh > 52;
  const unwellHomie = homies.find(
    (h) => h.healthStatus === 'injured' || h.healthStatus === 'ill',
  );

  // Pair an active spatially grounded Teaching Session in afternoon/evening when knowledge or skill gap exists
  let activeTeachPair: {
    teacherId: string;
    learnerId: string;
    domain: HomieSkillDomain;
    knowledgeId: string | null;
  } | null = null;

  if (
    !severeStorm &&
    (schedulePhase === 'afternoon_craft' || schedulePhase === 'evening_social') &&
    rng() < Math.min(0.65, deltaSimHours * 0.6)
  ) {
    const teacher = homies.find(
      (h) =>
        h.knownKnowledgeIds.length > 0 &&
        h.needs.energy > 42 &&
        h.healthStatus === 'healthy',
    );
    if (teacher) {
      const learner = homies.find(
        (h) =>
          h.id !== teacher.id &&
          h.needs.energy > 38 &&
          h.healthStatus === 'healthy' &&
          teacher.knownKnowledgeIds.some((kid) => !h.knownKnowledgeIds.includes(kid)),
      );
      if (learner) {
        const shareKid =
          teacher.knownKnowledgeIds.find((kid) => !learner.knownKnowledgeIds.includes(kid)) ?? null;
        const domain = SPECIALTY_PRIMARY_DOMAINS[teacher.specialty][0];
        activeTeachPair = {
          teacherId: teacher.id,
          learnerId: learner.id,
          domain,
          knowledgeId: shareKid,
        };
      }
    }
  }

  // 6. Step each Homie: needs, health/ailments, task selection/interruption/resumption, spatial movement, and real production/consumption
  const pushLedger = (entry: Omit<EarlyEconomyLedgerEntry, 'id' | 'day'>) => {
    exchangeLedger.unshift({
      id: `ex-${simDay}-${Math.round(simHour * 10)}-${exchangeLedger.length + 1}`,
      day: simDay,
      ...entry,
    });
    if (exchangeLedger.length > 24) exchangeLedger.length = 24;
  };

  for (let i = 0; i < homies.length; i++) {
    const h = homies[i];
    h.schedulePhase = schedulePhase;
    const domains = h.skillDomains!;

    // Real need decay
    const isRestingNow = h.activity === 'resting' || h.activity === 'sheltering';
    h.needs.energy = clamp(
      h.needs.energy - deltaSimHours * (isRestingNow ? 0.3 : 2.3),
      8,
      100,
    );
    h.needs.rest = h.needs.energy;
    h.needs.nutrition = clamp(h.needs.nutrition - deltaSimHours * 1.9, 10, 100);
    h.needs.hydration = clamp(h.needs.hydration - deltaSimHours * 2.3, 10, 100);
    h.needs.social = clamp((h.needs.social ?? 72) - deltaSimHours * 1.15, 15, 100);
    h.needs.purpose = clamp((h.needs.purpose ?? 76) - deltaSimHours * 0.7, 20, 100);
    h.needs.safety = clamp(
      severeStorm
        ? (h.needs.safety ?? 82) - deltaSimHours * 3.5
        : (h.needs.safety ?? 82) + deltaSimHours * 1.2,
      25,
      100,
    );

    // Bounded, non-punitive minor fatigue/ailment check (recoverable via Sera's clinic or rest)
    if (
      h.healthStatus === 'healthy' &&
      (h.needs.energy < 22 || (severeStorm && h.activity !== 'sheltering') || commodities.fresh_water.supply < 22) &&
      rng() < deltaSimHours * 0.08
    ) {
      if (commodities.fresh_water.supply < 22) {
        h.healthStatus = 'ill';
        h.ailmentLabel = 'Waterborne Chill';
        h.ailmentSeverity = 36;
      } else if (h.activity === 'foraging_materials' || h.activity === 'building') {
        h.healthStatus = 'injured';
        h.ailmentLabel = 'Minor Work Strain';
        h.ailmentSeverity = 32;
      } else {
        h.healthStatus = 'fatigued';
        h.ailmentLabel = 'Overwork Fatigue';
        h.ailmentSeverity = 28;
      }
      h.needs.health = clamp(h.needs.health - 10, 45, 100);
      h.memories.unshift(`Day ${simDay}: Developed ${h.ailmentLabel} — headed for care and rest.`);
    }

    // Apply any pending direct player directive for this Homie (only in direct mode)
    const pendingDirIdx = directDirectives.findIndex((d) => d.homieId === h.id);
    if (pendingDirIdx !== -1 && controlMode === 'direct') {
      const dir = directDirectives[pendingDirIdx];
      const evalRes = evaluateDirectTaskAssignment(h, dir.taskKind, dir.facilityId, settlement, simDay);
      Object.assign(h, evalRes.homie);
      directDirectives.splice(pendingDirIdx, 1);
    }

    // Determine desired task respecting Priority + Interruption + Resumption
    const curTask = h.currentTask;
    const isCurCritical = curTask?.priority === 'critical';

    const interruptAndSet = (nextTask: HomieTaskState) => {
      if (
        curTask &&
        curTask.kind !== nextTask.kind &&
        curTask.priority !== 'critical' &&
        curTask.progress > 5 &&
        curTask.progress < 98
      ) {
        h.interruptedTask = { ...curTask };
      }
      h.currentTask = nextTask;
    };

    if (severeStorm && curTask?.kind !== 'rest_shelter') {
      interruptAndSet({
        id: `task-storm-${h.id}-${simDay}`,
        kind: 'rest_shelter',
        label: 'Shelter in Timber-Clay Commons',
        reason: 'Severe storm winds — taking shelter for safety.',
        targetFacilityId: 'str-habitat',
        targetCoords: resolveFacilityCoords(settlement, 'str-habitat'),
        progress: 0,
        laborHours: 0,
        priority: 'critical',
        assignedBy: 'autonomous',
      });
    } else if (
      (h.healthStatus === 'injured' || h.healthStatus === 'ill') &&
      curTask?.kind !== 'treat_patient'
    ) {
      interruptAndSet({
        id: `task-care-${h.id}-${simDay}`,
        kind: 'treat_patient',
        label: `Recover at Botanical Apothecary (${h.ailmentLabel ?? 'Care'})`,
        reason: `Seeking clinic care for ${h.ailmentLabel ?? 'ailment'}.`,
        targetFacilityId: 'str-clinic',
        targetCoords: resolveFacilityCoords(settlement, 'str-clinic'),
        progress: 0,
        laborHours: 0,
        priority: 'critical',
        assignedBy: 'autonomous',
      });
    } else if (h.needs.hydration < 34 && !isCurCritical && curTask?.kind !== 'drink_water') {
      interruptAndSet({
        id: `task-drink-${h.id}-${simDay}`,
        kind: 'drink_water',
        label: 'Drink Clean Water at Cistern',
        reason: `Hydration low (${Math.round(h.needs.hydration)}%).`,
        targetFacilityId: 'str-market',
        targetCoords: resolveFacilityCoords(settlement, 'str-market'),
        progress: 0,
        laborHours: 0,
        priority: 'critical',
        assignedBy: 'autonomous',
      });
    } else if (h.needs.nutrition < 36 && !isCurCritical && curTask?.kind !== 'eat_meal') {
      interruptAndSet({
        id: `task-eat-${h.id}-${simDay}`,
        kind: 'eat_meal',
        label: 'Share Warm Meal at Commons',
        reason: `Nutrition low (${Math.round(h.needs.nutrition)}%).`,
        targetFacilityId: 'str-habitat',
        targetCoords: resolveFacilityCoords(settlement, 'str-habitat'),
        progress: 0,
        laborHours: 0,
        priority: 'critical',
        assignedBy: 'autonomous',
      });
    } else if (
      (schedulePhase === 'night_rest' || h.needs.energy < 28 || h.healthStatus === 'fatigued') &&
      !isCurCritical &&
      curTask?.kind !== 'rest_shelter'
    ) {
      interruptAndSet({
        id: `task-rest-${h.id}-${simDay}`,
        kind: 'rest_shelter',
        label: 'Rest in Timber-Clay Commons',
        reason:
          schedulePhase === 'night_rest'
            ? 'Nighttime rest cycle.'
            : `Energy low (${Math.round(h.needs.energy)}%).`,
        targetFacilityId: 'str-habitat',
        targetCoords: resolveFacilityCoords(settlement, 'str-habitat'),
        progress: 0,
        laborHours: 0,
        priority: 'critical',
        assignedBy: 'autonomous',
      });
    } else if (!curTask || curTask.progress >= 100) {
      // Resume interrupted task first if needs are now healthy!
      if (h.interruptedTask && h.needs.energy >= 45 && h.needs.nutrition >= 45 && h.needs.hydration >= 45) {
        h.currentTask = { ...h.interruptedTask };
        h.interruptedTask = null;
      } else {
        // Choose next autonomous / council / guidance-weighted task
        let nextKind: HomieTaskKind = 'conduct_research';
        let nextFac = 'str-observatory';
        let nextLabel = 'Log Field Measurements';
        let nextReason = 'Daily specialty routine.';
        let carrying: string | null = null;
        let partnerId: string | null = null;
        let protoId: string | null = null;
        let assignedBy: HomieTaskState['assignedBy'] = 'autonomous';

        if (unwellHomie && h.specialty === 'medic' && unwellHomie.id !== h.id) {
          nextKind = 'treat_patient';
          nextFac = 'str-clinic';
          nextLabel = `Treat ${unwellHomie.name} (${unwellHomie.ailmentLabel ?? 'Care'})`;
          nextReason = 'Community healthcare priority.';
          partnerId = unwellHomie.id;
        } else if (
          activeTeachPair &&
          (activeTeachPair.teacherId === h.id || activeTeachPair.learnerId === h.id)
        ) {
          const isTeacher = activeTeachPair.teacherId === h.id;
          const peer = homies.find(
            (p) => p.id === (isTeacher ? activeTeachPair!.learnerId : activeTeachPair!.teacherId),
          );
          nextKind = 'teach_session';
          nextFac = 'str-observatory';
          nextLabel = isTeacher
            ? `Teach ${SKILL_DOMAIN_LABELS[activeTeachPair.domain]} to ${peer?.name ?? 'Peer'}`
            : `Study ${SKILL_DOMAIN_LABELS[activeTeachPair.domain]} with ${peer?.name ?? 'Mentor'}`;
          nextReason = 'Peer mentorship & knowledge transfer at Meridian Courtyard.';
          partnerId = peer?.id ?? null;
        } else if (
          currentProto &&
          (currentProto.leadHomieId === h.id || currentProto.helperIds.includes(h.id)) &&
          (schedulePhase === 'midday_work' || schedulePhase === 'afternoon_craft')
        ) {
          nextKind = 'build_prototype';
          nextFac = currentProto.facilityId;
          nextLabel = `Prototype: ${currentProto.name} (${currentProto.stage})`;
          nextReason = 'Advancing active community engineering prototype.';
          protoId = currentProto.id;
          carrying = currentProto.stage === 'gathering' ? 'Prototype Materials' : null;
        } else if (schedulePhase === 'evening_social' && (h.needs.social ?? 70) < 82) {
          nextKind = 'socialize_plaza';
          nextFac = 'str-habitat';
          nextLabel = 'Share Evening Hearth Meal & Stories';
          nextReason = 'Evening community bonding and mentorship.';
        } else if (commodities.food.supply < 42 && (h.specialty === 'farmer' || effectivePriority === 'ecology_food')) {
          nextKind = 'tend_crops';
          nextFac = 'str-farm';
          nextLabel = 'Harvest & Irrigate Contour Terraces';
          nextReason = 'Replenishing low community food reserves.';
          assignedBy = controlMode === 'guidance' ? 'council' : 'autonomous';
        } else if (commodities.fresh_water.supply < 44 && (h.specialty === 'farmer' || h.specialty === 'medic' || h.specialty === 'explorer')) {
          nextKind = 'fetch_water';
          nextFac = 'str-market';
          nextLabel = 'Haul & Filter Spring Cistern Water';
          nextReason = 'Replenishing community freshwater reserves.';
          carrying = 'Water Vessel';
        } else if (h.specialty === 'farmer') {
          nextKind = 'tend_crops';
          nextFac = 'str-farm';
          nextLabel = 'Tend Contour Terrace Crops';
          nextReason = "Verdant Growers' Cooperative daily harvest.";
        } else if (h.specialty === 'engineer') {
          const lowCondFac = settlement.structures.find((s) => s.condition < 82);
          if (lowCondFac) {
            nextKind = 'maintain_facility';
            nextFac = lowCondFac.id;
            nextLabel = `Reinforce ${lowCondFac.name}`;
            nextReason = 'Preventive structural maintenance.';
          } else {
            nextKind = 'craft_tools';
            nextFac = 'str-workshop';
            nextLabel = 'Craft Kiln & Ferric Hand Tools';
            nextReason = "Makers' Workshop Guild tool production.";
          }
        } else if (h.specialty === 'medic') {
          nextKind = 'treat_patient';
          nextFac = 'str-clinic';
          nextLabel = 'Brew Botanical Antiseptics & Test Water';
          nextReason = 'Sanctuary Care Guild preventive health.';
        } else if (h.specialty === 'explorer') {
          nextKind = 'gather_materials';
          nextFac = 'str-market';
          nextLabel = 'Gather Heartwood Timber & Silicate Ore';
          nextReason = 'Supplying Makers’ Workshop and Storage Pavilion.';
          carrying = 'Timber & Ore Bundle';
        } else if (h.specialty === 'naturalist') {
          nextKind = 'observe_ecosystem';
          nextFac = 'str-observatory';
          nextLabel = 'Observe Wildling Ecology & Collect Shed Bio-Fiber';
          nextReason = 'Living Knowledge Circle field survey.';
        } else {
          nextKind = 'conduct_research';
          nextFac = 'str-observatory';
          nextLabel = 'Analyze Material Properties & Sky Charts';
          nextReason = 'Living Knowledge Circle experimentation.';
        }

        const isRegionalCamp = Boolean(h.regionId && h.regionId !== 'reg-origin-01');
        const targetCoords =
          nextKind === 'observe_ecosystem' && wildlings.length > 0 && h.activeObservationCoords && !isRegionalCamp
            ? h.activeObservationCoords
            : isRegionalCamp
              ? {
                  lat: clamp(
                    h.homeCoords.lat + ((nextFac.charCodeAt(4) % 5) - 2) * 0.28,
                    -78,
                    78,
                  ),
                  lon: wrapLongitude(
                    h.homeCoords.lon + ((nextKind.charCodeAt(0) % 5) - 2) * 0.32,
                  ),
                }
              : resolveFacilityCoords(settlement, nextFac);

        h.currentTask = {
          id: `task-${h.id}-${simDay}-${Math.round(simHour * 10)}-${nextKind}`,
          kind: nextKind,
          label: nextLabel,
          reason: nextReason,
          targetFacilityId: nextFac,
          targetCoords,
          progress: 0,
          laborHours: 0,
          carryingItem: carrying,
          partnerId,
          prototypeId: protoId,
          priority: 'normal',
          assignedBy,
        };
      }
    }

    // Spatial movement toward currentTask.targetCoords (real non-teleporting travel + obstacle/stuck recovery)
    const task = h.currentTask!;
    const nav = h.navigation!;
    nav.destinationCoords = task.targetCoords;
    const dLat = task.targetCoords.lat - h.coords.lat;
    const dLon = task.targetCoords.lon - h.coords.lon;
    const distDeg = Math.hypot(dLat, dLon);

    const arrivalThreshold = 0.28;
    if (distDeg > arrivalThreshold) {
      const stepDeg = Math.min(distDeg, nav.speedDegPerHour * deltaSimHours);
      let angle = Math.atan2(dLon, dLat);

      // Gentle neighbor separation so Homies don't stack on top of each other unless teaching/socializing
      for (let j = 0; j < homies.length; j++) {
        if (i === j) continue;
        const other = homies[j];
        const sLat = h.coords.lat - other.coords.lat;
        const sLon = h.coords.lon - other.coords.lon;
        const sepDist = Math.hypot(sLat, sLon);
        if (sepDist > 0.001 && sepDist < 0.22 && task.partnerId !== other.id) {
          angle += 0.35 * (i < j ? 1 : -1);
        }
      }

      if (nav.stuckTicks >= 2) {
        // Detour laterally around coastline/cliff
        angle += (nav.stuckTicks % 2 === 0 ? 1 : -1) * 1.15;
        nav.state = 'recovering';
      } else {
        nav.state = 'traveling';
      }

      const candLat = clamp(h.coords.lat + Math.cos(angle) * stepDeg, -62, 62);
      const candLon = wrapLongitude(h.coords.lon + Math.sin(angle) * stepDeg);
      const dir = latLonToDirection(candLat, candLon);
      const sample = generator.sampleDirection(dir[0], dir[1], dir[2]);
      if (sample.isLand && sample.elevation > 0.006) {
        h.coords = directionToLatLon(dir[0], dir[1], dir[2]);
        h.headingRad = angle;
        nav.totalDistanceTraveledDeg = Math.round((nav.totalDistanceTraveledDeg + stepDeg) * 100) / 100;
        nav.stuckTicks = 0;
      } else {
        nav.stuckTicks += 1;
        if (nav.stuckTicks >= 4) {
          // Recover smoothly toward dry settlement center step by step (never teleport!)
          const homeAngle = Math.atan2(
            settlement.coords.lon - h.coords.lon,
            settlement.coords.lat - h.coords.lat,
          );
          const recLat = clamp(h.coords.lat + Math.cos(homeAngle) * stepDeg, -62, 62);
          const recLon = wrapLongitude(h.coords.lon + Math.sin(homeAngle) * stepDeg);
          h.coords = { lat: recLat, lon: recLon };
          h.headingRad = homeAngle;
          nav.stuckTicks = 0;
        }
      }
      h.carryingItem = task.carryingItem ?? null;
      h.activity = task.carryingItem ? 'carrying' : taskKindToActivity(task.kind);
      h.statusLine = `${h.name} is walking to ${settlement.structures.find((s) => s.id === task.targetFacilityId)?.name ?? 'Verdant Haven'} (${task.label}).`;
    } else {
      // Arrived at facility — execute real task labor, resource flows, skill XP, and needs recovery!
      nav.state = 'arrived';
      nav.stuckTicks = 0;
      h.carryingItem = task.carryingItem ?? null;
      h.activity = severeStorm && task.kind === 'rest_shelter' ? 'sheltering' : taskKindToActivity(task.kind);

      const skillDomain = taskKindToSkillDomain(task.kind);
      const skillMult = getSkillEfficiencyMultiplier(h, skillDomain);
      const progressDelta = deltaSimHours * 28 * skillMult;
      task.progress = clamp(task.progress + progressDelta, 0, 100);
      task.laborHours = Math.round((task.laborHours + deltaSimHours) * 100) / 100;

      // Track organization labor hours
      const myOrg = organizations.find((o) => o.id === h.organizationId || o.facilityId === task.targetFacilityId);
      if (myOrg && task.priority !== 'critical') {
        myOrg.laborHoursLogged = Math.round(((myOrg.laborHoursLogged ?? 0) + deltaSimHours) * 10) / 10;
      }

      // Real task execution effects
      if (task.kind === 'eat_meal') {
        const mealDraw = Math.min(storage.food ?? 0, deltaSimHours * 2.2);
        storage.food = Math.max(0, (storage.food ?? 0) - mealDraw);
        commodities.food.supply = clamp(commodities.food.supply - mealDraw * 0.45, 6, maxStorageCap);
        h.needs.nutrition = clamp(h.needs.nutrition + deltaSimHours * (mealDraw > 0.1 ? 36 : 12), 10, 100);
        h.needs.morale = clamp(h.needs.morale + deltaSimHours * 4, 0, 100);
        h.statusLine = `${h.name} is enjoying warm terrace provisions at Timber-Clay Commons.`;
        if (h.needs.nutrition >= 86) task.progress = 100;
      } else if (task.kind === 'drink_water') {
        const waterDraw = Math.min(storage.fresh_water ?? 0, deltaSimHours * 2.4);
        storage.fresh_water = Math.max(0, (storage.fresh_water ?? 0) - waterDraw);
        commodities.fresh_water.supply = clamp(
          commodities.fresh_water.supply - waterDraw * 0.4,
          6,
          maxStorageCap,
        );
        h.needs.hydration = clamp(h.needs.hydration + deltaSimHours * (waterDraw > 0.1 ? 42 : 16), 10, 100);
        h.statusLine = `${h.name} is drinking filtered cistern water at Haven Storage Pavilion.`;
        if (h.needs.hydration >= 88) task.progress = 100;
      } else if (task.kind === 'rest_shelter') {
        h.needs.energy = clamp(h.needs.energy + deltaSimHours * 16.5, 0, 100);
        h.needs.rest = h.needs.energy;
        h.needs.safety = clamp((h.needs.safety ?? 80) + deltaSimHours * 8, 0, 100);
        if (h.healthStatus === 'fatigued' && h.needs.energy >= 72) {
          h.healthStatus = 'healthy';
          h.ailmentLabel = null;
          h.ailmentSeverity = 0;
        }
        h.statusLine = severeStorm
          ? `${h.name} is safely sheltered inside Timber-Clay Commons during the storm.`
          : `${h.name} is resting in Timber-Clay Commons to recover strength.`;
        if (!severeStorm && schedulePhase !== 'night_rest' && h.needs.energy >= 82) {
          task.progress = 100;
        }
      } else if (task.kind === 'treat_patient') {
        if (h.healthStatus === 'injured' || h.healthStatus === 'ill') {
          const herbUse = Math.min(storage.medicinal_herbs ?? 0, deltaSimHours * 0.8);
          storage.medicinal_herbs = Math.max(0, (storage.medicinal_herbs ?? 0) - herbUse);
          const clinicHealRate = 24 * (herbUse > 0 ? 1.35 : 0.9);
          h.ailmentSeverity = Math.max(0, (h.ailmentSeverity ?? 30) - deltaSimHours * clinicHealRate);
          h.needs.health = clamp(h.needs.health + deltaSimHours * 14, 0, 100);
          h.statusLine = `${h.name} is receiving herbal care at Botanical Apothecary Clinic.`;
          if ((h.ailmentSeverity ?? 0) <= 0) {
            h.healthStatus = 'healthy';
            h.ailmentLabel = null;
            task.progress = 100;
            h.memories.unshift(`Day ${simDay}: Fully recovered at Botanical Apothecary Clinic.`);
          }
        } else {
          // Medic brewing remedies & treating clinic patients
          const xpRes = grantSkillXp(domains, 'medicine', deltaSimHours * 14);
          const careUnits = deltaSimHours * 2.2 * skillMult;
          storage.medicinal_herbs = clamp((storage.medicinal_herbs ?? 0) + careUnits, 0, maxStorageCap);
          commodities.medicinal_herbs.supply = clamp(
            commodities.medicinal_herbs.supply + careUnits * 0.65,
            8,
            maxStorageCap,
          );
          contributionRecords[h.id].careUnits = Math.round((contributionRecords[h.id].careUnits + careUnits) * 10) / 10;
          h.contributionScore = Math.round((h.contributionScore ?? 10) + careUnits);
          h.needs.purpose = clamp((h.needs.purpose ?? 75) + deltaSimHours * 5, 0, 100);
          if (unwellHomie) {
            unwellHomie.ailmentSeverity = Math.max(0, (unwellHomie.ailmentSeverity ?? 25) - deltaSimHours * 22 * skillMult);
            unwellHomie.needs.health = clamp(unwellHomie.needs.health + deltaSimHours * 12, 0, 100);
            h.statusLine = `${h.name} is treating ${unwellHomie.name} with antiseptic botanical infusions.`;
          } else {
            h.statusLine = `${h.name} is preparing clean herbal infusions and checking clinic sanitation.`;
          }
          if (xpRes.leveledUp) {
            h.memories.unshift(`Day ${simDay}: Reached Medicine Level ${xpRes.newLevel}.`);
          }
        }
      } else if (task.kind === 'tend_crops') {
        const xpRes = grantSkillXp(domains, 'agriculture', deltaSimHours * 14);
        const yieldUnits = deltaSimHours * 3.4 * skillMult * foodBonusMult;
        storage.food = clamp((storage.food ?? 0) + yieldUnits, 0, maxStorageCap);
        commodities.food.supply = clamp(commodities.food.supply + yieldUnits * 0.55, 8, maxStorageCap);
        contributionRecords[h.id].foodUnits = Math.round((contributionRecords[h.id].foodUnits + yieldUnits) * 10) / 10;
        h.contributionScore = Math.round((h.contributionScore ?? 10) + yieldUnits);
        h.needs.purpose = clamp((h.needs.purpose ?? 75) + deltaSimHours * 4.5, 0, 100);
        h.statusLine = `${h.name} is tending terrace crops and harvesting fresh provisions (+${yieldUnits.toFixed(1)}).`;
        if (task.progress >= 100) {
          pushLedger({
            fromLabel: "Verdant Growers' Cooperative",
            toLabel: 'Haven Storage Pavilion',
            itemLabel: 'Terrace Provisions',
            quantity: Math.max(2, Math.round(yieldUnits * 3)),
            mode: 'community_allocation',
            note: `${h.name} deposited freshly harvested produce.`,
          });
        }
        if (xpRes.leveledUp) {
          h.memories.unshift(`Day ${simDay}: Reached Agriculture Level ${xpRes.newLevel}.`);
        }
      } else if (task.kind === 'fetch_water') {
        const xpRes = grantSkillXp(domains, 'gathering', deltaSimHours * 11);
        const waterUnits = deltaSimHours * 4.2 * skillMult * waterEffMult;
        storage.fresh_water = clamp((storage.fresh_water ?? 0) + waterUnits, 0, maxStorageCap);
        commodities.fresh_water.supply = clamp(
          commodities.fresh_water.supply + waterUnits * 0.58,
          8,
          maxStorageCap,
        );
        contributionRecords[h.id].waterUnits = Math.round((contributionRecords[h.id].waterUnits + waterUnits) * 10) / 10;
        h.contributionScore = Math.round((h.contributionScore ?? 10) + waterUnits);
        h.statusLine = `${h.name} is hauling and filtering freshwater into the community cistern.`;
        if (xpRes.leveledUp) {
          h.memories.unshift(`Day ${simDay}: Reached Gathering Level ${xpRes.newLevel}.`);
        }
      } else if (task.kind === 'gather_materials') {
        const xpRes = grantSkillXp(domains, 'exploration', deltaSimHours * 12);
        grantSkillXp(domains, 'gathering', deltaSimHours * 9);
        const gathered = deltaSimHours * 2.4 * skillMult;
        const timberMat = materials.find((m) => m.id === 'mat-timber');
        const oreMat = materials.find((m) => m.id === 'mat-silicate-ore');
        const ceramicMat = materials.find((m) => m.id === 'mat-basalt-ceramic');
        if (timberMat) timberMat.stockpile = Math.min(99, Math.round((timberMat.stockpile + gathered * 0.7) * 10) / 10);
        if (oreMat) oreMat.stockpile = Math.min(99, Math.round((oreMat.stockpile + gathered * 0.5) * 10) / 10);
        if (ceramicMat) ceramicMat.stockpile = Math.min(99, Math.round((ceramicMat.stockpile + gathered * 0.4) * 10) / 10);
        storage.timber = clamp((storage.timber ?? 0) + gathered * 0.7, 0, maxStorageCap);
        storage.silicate_ore = clamp((storage.silicate_ore ?? 0) + gathered * 0.5, 0, maxStorageCap);
        commodities.timber.supply = clamp(commodities.timber.supply + gathered * 0.45, 8, maxStorageCap);
        commodities.silicate_ore.supply = clamp(commodities.silicate_ore.supply + gathered * 0.35, 8, maxStorageCap);
        contributionRecords[h.id].materialUnits =
          Math.round((contributionRecords[h.id].materialUnits + gathered) * 10) / 10;
        h.contributionScore = Math.round((h.contributionScore ?? 10) + gathered);
        h.statusLine = `${h.name} is hauling seasoned timber and ferric silicate ore to Haven Storage.`;
        if (task.progress >= 100) {
          pushLedger({
            fromLabel: 'Haven Storage & Exchange',
            toLabel: "Makers' Workshop Guild",
            itemLabel: 'Timber & Silicate Ore',
            quantity: Math.max(2, Math.round(gathered * 3)),
            mode: 'guild_transfer',
            note: `${h.name} supplied raw material stock for workshop crafting.`,
          });
        }
        if (xpRes.leveledUp) {
          h.memories.unshift(`Day ${simDay}: Reached Exploration Level ${xpRes.newLevel}.`);
        }
      } else if (task.kind === 'craft_tools') {
        const xpRes = grantSkillXp(domains, 'crafting', deltaSimHours * 14);
        grantSkillXp(domains, 'material_science', deltaSimHours * 6);
        // Consume real raw materials when available to craft tools
        const timberMat = materials.find((m) => m.id === 'mat-timber');
        const hasInput = (timberMat?.stockpile ?? 0) >= 1;
        if (timberMat && hasInput) {
          timberMat.stockpile = Math.max(0, Math.round((timberMat.stockpile - deltaSimHours * 0.45) * 10) / 10);
        }
        const craftUnits = deltaSimHours * (hasInput ? 2.1 : 0.8) * skillMult * craftSpeedMult;
        storage.crafted_tools = clamp((storage.crafted_tools ?? 0) + craftUnits, 0, maxStorageCap);
        commodities.crafted_tools.supply = clamp(
          commodities.crafted_tools.supply + craftUnits * 0.5,
          6,
          maxStorageCap,
        );
        contributionRecords[h.id].craftUnits =
          Math.round((contributionRecords[h.id].craftUnits + craftUnits) * 10) / 10;
        h.contributionScore = Math.round((h.contributionScore ?? 10) + craftUnits);
        h.needs.purpose = clamp((h.needs.purpose ?? 75) + deltaSimHours * 5, 0, 100);
        h.statusLine = hasInput
          ? `${h.name} is shaping kiln ceramics and hafting tools at Basalt Kiln Workshop.`
          : `${h.name} is maintaining workshop tools while awaiting fresh timber stock.`;
        if (task.progress >= 100 && hasInput) {
          pushLedger({
            fromLabel: "Makers' Workshop Guild",
            toLabel: "Verdant Growers' Cooperative",
            itemLabel: 'Tempered Field Tools',
            quantity: Math.max(1, Math.round(craftUnits * 2)),
            mode: 'barter',
            note: `${h.name} traded newly forged tools for terrace food shares.`,
          });
        }
        if (xpRes.leveledUp) {
          h.memories.unshift(`Day ${simDay}: Reached Crafting Level ${xpRes.newLevel}.`);
        }
      } else if (task.kind === 'maintain_facility') {
        grantSkillXp(domains, 'construction', deltaSimHours * 14);
        const fac = settlement.structures.find((s) => s.id === task.targetFacilityId);
        if (fac) {
          fac.condition = clamp(Math.round(fac.condition + deltaSimHours * 12 * skillMult), 50, 100);
          h.statusLine = `${h.name} is repairing stonework and timber rafters at ${fac.name}.`;
        }
      } else if (task.kind === 'build_prototype' && currentProto) {
        const recipe = EARLY_PROTOTYPE_RECIPES.find((r) => r.inventionId === currentProto.inventionId);
        grantSkillXp(domains, 'mechanics', deltaSimHours * 13);
        grantSkillXp(domains, 'material_science', deltaSimHours * 10);
        h.needs.purpose = clamp((h.needs.purpose ?? 75) + deltaSimHours * 6, 0, 100);
        h.reputation = clamp((h.reputation ?? 64) + deltaSimHours * 0.9, 0, 100);

        if (currentProto.stage === 'designing') {
          currentProto.progress = clamp(currentProto.progress + deltaSimHours * 18 * skillMult, 0, 100);
          h.statusLine = `${h.name} is drafting blueprints for ${currentProto.name}.`;
          if (currentProto.progress >= 25) {
            currentProto.stage = 'gathering';
          }
        } else if (currentProto.stage === 'gathering') {
          // Verify and consume real materials from stockpiles!
          const allAvailable = currentProto.requiredMaterials.every((req) => {
            const mat = materials.find((m) => m.id === req.materialId);
            return mat && mat.stockpile >= req.amount;
          });
          if (allAvailable && !currentProto.materialsConsumed) {
            for (const req of currentProto.requiredMaterials) {
              const mat = materials.find((m) => m.id === req.materialId);
              if (mat) {
                mat.stockpile = Math.max(0, Math.round((mat.stockpile - req.amount) * 10) / 10);
              }
            }
            currentProto.materialsConsumed = true;
            currentProto.stage = 'prototyping';
            currentProto.progress = Math.max(currentProto.progress, 32);
            currentProto.lastTestNote = `Materials allocated from Haven stockpiles; fabrication started.`;
            pushLedger({
              fromLabel: 'Haven Storage & Exchange',
              toLabel: `${currentProto.name} Prototype`,
              itemLabel: currentProto.requiredMaterials
                .map((m) => `${m.amount}× ${m.materialId.replace('mat-', '')}`)
                .join(', '),
              quantity: currentProto.requiredMaterials.reduce((a, b) => a + b.amount, 0),
              mode: 'community_allocation',
              note: `Allocated raw materials for ${h.name}'s engineering build.`,
            });
          } else if (currentProto.materialsConsumed) {
            currentProto.stage = 'prototyping';
          } else {
            // Gently forage missing stock so prototypes don't deadlock forever
            for (const req of currentProto.requiredMaterials) {
              const mat = materials.find((m) => m.id === req.materialId);
              if (mat && mat.stockpile < req.amount) {
                mat.stockpile = Math.round((mat.stockpile + deltaSimHours * 0.85) * 10) / 10;
              }
            }
            h.statusLine = `${h.name} is gathering raw materials for ${currentProto.name}.`;
          }
        } else if (currentProto.stage === 'prototyping' || currentProto.stage === 'failed_with_evidence') {
          currentProto.stage = 'prototyping';
          const laborAdded = deltaSimHours * skillMult * craftSpeedMult;
          currentProto.laborHoursSpent = Math.round((currentProto.laborHoursSpent + laborAdded) * 100) / 100;
          const buildFrac = clamp(currentProto.laborHoursSpent / Math.max(1, currentProto.requiredLaborHours), 0, 1);
          currentProto.progress = Math.round(32 + buildFrac * 56);
          contributionRecords[h.id].craftUnits =
            Math.round((contributionRecords[h.id].craftUnits + laborAdded * 1.4) * 10) / 10;
          h.statusLine = `${h.name} is assembling ${currentProto.name} (${currentProto.progress}%).`;
          if (buildFrac >= 1) {
            currentProto.stage = 'testing';
            currentProto.progress = 90;
          }
        } else if (currentProto.stage === 'testing' && recipe) {
          currentProto.testAttempts += 1;
          const skillScore =
            (domains[recipe.requiredSkillDomain]?.level ?? 1) * 14 +
            (domains.material_science?.level ?? 1) * 8 +
            currentProto.testAttempts * 18;
          const testRoll = rng() * 100;

          let outcome: PrototypeTestOutcome;
          if (skillScore >= 82 && testRoll < 32) {
            outcome = 'improved_design';
          } else if (testRoll < Math.min(88, 42 + skillScore * 0.55)) {
            outcome = 'success';
          } else if (testRoll < 94) {
            outcome = 'partial_success';
          } else {
            outcome = 'failed_with_evidence';
          }

          currentProto.lastTestOutcome = outcome;

          // Update prerequisite knowledge nodes with real attribution & evidence!
          for (const kid of currentProto.requiredKnowledgeIds) {
            const kn = knowledge.find((k) => k.id === kid);
            if (kn) {
              kn.evidenceCount = (kn.evidenceCount ?? 2) + 1;
              kn.confidence = clamp((kn.confidence ?? 68) + (outcome === 'failed_with_evidence' ? 4 : 9), 0, 100);
              if (!kn.appliedByNames?.includes(h.name)) {
                kn.appliedByNames = [...(kn.appliedByNames ?? []), h.name];
              }
              if (outcome === 'improved_design' && !kn.improvedByNames?.includes(h.name)) {
                kn.improvedByNames = [...(kn.improvedByNames ?? []), h.name];
              }
            }
          }

          if (outcome === 'failed_with_evidence') {
            currentProto.stage = 'failed_with_evidence';
            currentProto.progress = 62;
            currentProto.laborHoursSpent = currentProto.requiredLaborHours * 0.58;
            currentProto.lastTestNote = `Trial #${currentProto.testAttempts} revealed joint stress — logged evidence and revising tolerances.`;
            h.memories.unshift(`Day ${simDay}: Prototype test for ${currentProto.name} yielded valuable failure evidence.`);
          } else {
            currentProto.stage = 'completed';
            currentProto.progress = 100;
            currentProto.completedDay = simDay;
            currentProto.lastTestNote =
              outcome === 'improved_design'
                ? `Trial #${currentProto.testAttempts} exceeded specs — ${h.name} refined tolerances (+15% bonus)!`
                : outcome === 'partial_success'
                  ? `Trial #${currentProto.testAttempts} passed field tests with minor maintenance notes.`
                  : `Trial #${currentProto.testAttempts} verified reliable operation in Verdant Haven.`;

            if (!inventions.some((inv) => inv.id === recipe.inventionId)) {
              const effMult = outcome === 'improved_design' ? 1.15 : outcome === 'partial_success' ? 0.9 : 1.0;
              const scaledEffect: InventionRecord['effect'] = {};
              if (recipe.effect.foodOutputBonus)
                scaledEffect.foodOutputBonus = Math.round(recipe.effect.foodOutputBonus * effMult);
              if (recipe.effect.healthBonus)
                scaledEffect.healthBonus = Math.round(recipe.effect.healthBonus * effMult);
              if (recipe.effect.researchSpeedBonus)
                scaledEffect.researchSpeedBonus = Math.round(recipe.effect.researchSpeedBonus * effMult);
              if (recipe.effect.energyCapacityBonus)
                scaledEffect.energyCapacityBonus = Math.round(recipe.effect.energyCapacityBonus * effMult);
              if (recipe.effect.spaceReadinessBonus)
                scaledEffect.spaceReadinessBonus = Math.round(recipe.effect.spaceReadinessBonus * effMult);
              if (recipe.effect.waterEfficiencyBonus)
                scaledEffect.waterEfficiencyBonus = Math.round(recipe.effect.waterEfficiencyBonus * effMult);
              if (recipe.effect.craftSpeedBonus)
                scaledEffect.craftSpeedBonus = Math.round(recipe.effect.craftSpeedBonus * effMult);
              if (recipe.effect.storageCapacityBonus)
                scaledEffect.storageCapacityBonus = Math.round(recipe.effect.storageCapacityBonus * effMult);

              const helpers = currentProto.helperIds
                .map((hid) => homies.find((hm) => hm.id === hid)?.name)
                .filter((n): n is string => Boolean(n));
              const collaborators = Array.from(new Set([h.name, ...helpers]));

              const invRec: InventionRecord = {
                id: recipe.inventionId,
                name: recipe.name,
                discipline: recipe.discipline,
                description: recipe.description,
                inventedDay: simDay,
                leadInventorName: h.name,
                collaboratorNames: collaborators,
                requiredMaterialIds: recipe.requiredMaterials.map((rm) => rm.materialId),
                sourceKnowledgeIds: [...recipe.requiredKnowledgeIds],
                productionMethod: recipe.productionMethod,
                capabilities: [...recipe.capabilities],
                limitations: [...recipe.limitations],
                practicalUses: [...recipe.practicalUses],
                tangibleOutputs: [...recipe.tangibleOutputs],
                worldUpgradeKey: recipe.worldUpgradeKey,
                testOutcome: outcome,
                improvedByNames: outcome === 'improved_design' ? [h.name] : [],
                effect: scaledEffect,
              };
              inventions.push(invRec);

              if (scaledEffect.energyCapacityBonus) {
                settlement.energyCapacity += scaledEffect.energyCapacityBonus;
              }
              const targetFac = settlement.structures.find((s) => s.id === recipe.facilityId);
              if (targetFac) {
                targetFac.level = Math.min(5, targetFac.level + 1);
                targetFac.condition = 100;
                targetFac.upgradeLabel = recipe.name;
              }
              settlement.recentMilestoneDay = simDay;
              settlement.recentMilestoneTitle = recipe.name;
              h.reputation = clamp((h.reputation ?? 64) + 8, 0, 100);
              h.needs.morale = clamp(h.needs.morale + 14, 0, 100);
              h.memories.unshift(`Day ${simDay}: Completed working prototype "${recipe.name}" (${outcome.replace(/_/g, ' ')}).`);
              task.progress = 100;

              events.push({
                category: 'science',
                title: `Verified Invention: ${recipe.name}`,
                detail: `${collaborators.join(' & ')} built and tested ${recipe.name} (${outcome.replace(/_/g, ' ')}), delivering ${recipe.tangibleOutputs.join(' & ')}.`,
                actors: collaborators,
              });
            }
          }
        }
      } else if (task.kind === 'teach_session') {
        const peer = homies.find((p) => p.id === task.partnerId);
        const domain = SPECIALTY_PRIMARY_DOMAINS[h.specialty][0];
        grantSkillXp(domains, 'research', deltaSimHours * 8);
        h.needs.social = clamp((h.needs.social ?? 70) + deltaSimHours * 12, 0, 100);
        h.needs.purpose = clamp((h.needs.purpose ?? 75) + deltaSimHours * 6, 0, 100);

        if (peer && task.progress >= 95) {
          const shareKid = h.knownKnowledgeIds.find((kid) => !peer.knownKnowledgeIds.includes(kid)) ?? null;
          const xpTransferred = Math.round(28 + (domains[domain]?.level ?? 1) * 6);
          if (peer.skillDomains) {
            grantSkillXp(peer.skillDomains, domain, xpTransferred);
            peer.skills = syncLegacySkillsFromDomains(peer.skillDomains, peer.skills);
          }
          let knowledgeTitle: string | null = null;
          if (shareKid) {
            peer.knownKnowledgeIds.push(shareKid);
            const kn = knowledge.find((k) => k.id === shareKid);
            if (kn) {
              knowledgeTitle = kn.title;
              if (!kn.contributorIds.includes(peer.id)) kn.contributorIds.push(peer.id);
              kn.taughtCount = (kn.taughtCount ?? 0) + 1;
              const holders = homies.filter((hm) => hm.knownKnowledgeIds.includes(kn.id)).length;
              if (holders >= 5) kn.tier = 'civilization';
              else if (holders >= 3) kn.tier = 'community';
              else if (holders >= 2) kn.tier = 'shared';
            }
          }
          // Strengthen mentorship bond
          h.menteeId = peer.id;
          peer.mentorId = h.id;
          const relA = h.relationships.find((r) => r.targetId === peer.id);
          if (relA) {
            relA.affinity = clamp(relA.affinity + 4, 0, 100);
            relA.trust = clamp((relA.trust ?? 60) + 5, 0, 100);
            relA.mentorship = clamp((relA.mentorship ?? 25) + 14, 0, 100);
            relA.label = (relA.mentorship ?? 0) >= 60 ? 'mentor' : 'friend';
            relA.lastInteractionDay = simDay;
            relA.lastInteractionNote = `Taught ${knowledgeTitle ?? SKILL_DOMAIN_LABELS[domain]}`;
          }

          teachingSessions.unshift({
            id: `teach-${simDay}-${h.id}-${peer.id}-${teachingSessions.length + 1}`,
            day: simDay,
            hour: Math.round(simHour * 10) / 10,
            teacherId: h.id,
            teacherName: h.name,
            learnerId: peer.id,
            learnerName: peer.name,
            subjectDomain: domain,
            knowledgeId: shareKid,
            knowledgeTitle,
            facilityId: task.targetFacilityId,
            locationName:
              settlement.structures.find((s) => s.id === task.targetFacilityId)?.name ??
              'Meridian Courtyard',
            xpTransferred,
            completed: true,
          });
          if (teachingSessions.length > 16) teachingSessions.length = 16;

          events.push({
            category: 'society',
            title: `Teaching Session: ${h.name} → ${peer.name}`,
            detail: `${h.name} mentored ${peer.name} in ${SKILL_DOMAIN_LABELS[domain]} (+${xpTransferred} XP)${knowledgeTitle ? ` and passed on "${knowledgeTitle}"` : ''}.`,
            actors: [h.name, peer.name],
          });
        }
        h.statusLine = peer
          ? `${h.name} is sharing practical notes with ${peer.name} at Meridian Courtyard.`
          : `${h.name} is organizing study sketches at Meridian Observatory.`;
      } else if (task.kind === 'socialize_plaza') {
        h.needs.social = clamp((h.needs.social ?? 70) + deltaSimHours * 18, 0, 100);
        h.needs.morale = clamp(h.needs.morale + deltaSimHours * 9, 0, 100);
        // Update social relationships with another Homie in plaza (cooperation or bounded disagreement resolved peacefully)
        const peer = homies[(i + 1) % homies.length];
        if (peer && peer.id !== h.id) {
          const rel = h.relationships.find((r) => r.targetId === peer.id);
          if (rel) {
            if ((rel.disagreement ?? 0) > 22) {
              // Peaceful dialogue resolves disagreement
              rel.disagreement = Math.max(2, (rel.disagreement ?? 0) - 12);
              rel.trust = clamp((rel.trust ?? 60) + 3, 0, 100);
              rel.lastInteractionNote = 'Talked through schedule priorities peacefully at the hearth.';
            } else if (rng() < 0.08 && Math.abs(h.personality.boldness - peer.personality.boldness) > 20) {
              rel.disagreement = clamp((rel.disagreement ?? 6) + 10, 0, 45);
              rel.lastInteractionNote = 'Debated workshop vs. field research pacing.';
            } else {
              rel.affinity = clamp(rel.affinity + 1.5, 0, 100);
              rel.trust = clamp((rel.trust ?? 60) + 1.5, 0, 100);
              rel.cooperationCount = (rel.cooperationCount ?? 1) + 1;
              rel.lastInteractionNote = 'Shared evening meal & stories at Timber-Clay Commons.';
            }
            rel.lastInteractionDay = simDay;
          }
        }
        h.statusLine = `${h.name} is sharing warm food, stories, and plans around the Commons hearth.`;
      } else {
        // conduct_research / observe_ecosystem / council_planning
        const xpRes = grantSkillXp(domains, 'research', deltaSimHours * 12);
        contributionRecords[h.id].researchUnits =
          Math.round((contributionRecords[h.id].researchUnits + deltaSimHours * 1.5 * skillMult) * 10) / 10;
        h.needs.purpose = clamp((h.needs.purpose ?? 75) + deltaSimHours * 4.5, 0, 100);
        h.statusLine =
          task.kind === 'observe_ecosystem'
            ? `${h.name} is studying Genesis Wildlings and logging habitat notes.`
            : `${h.name} is testing material samples and charting Meridian measurements.`;
        if (xpRes.leveledUp) {
          h.memories.unshift(`Day ${simDay}: Reached Research Level ${xpRes.newLevel}.`);
        }
      }
    }

    // Keep legacy skills and morale aligned with expanded needs
    h.skills = syncLegacySkillsFromDomains(domains, h.skills);
    const avgNeed =
      (h.needs.energy +
        h.needs.nutrition +
        h.needs.hydration +
        (h.needs.safety ?? 80) +
        (h.needs.social ?? 72) +
        (h.needs.purpose ?? 75)) /
      6;
    h.needs.morale = Math.round(clamp(h.needs.morale * 0.85 + avgNeed * 0.15, 25, 100));
    h.needs.energy = Math.round(h.needs.energy);
    h.needs.rest = h.needs.energy;
    h.needs.nutrition = Math.round(h.needs.nutrition);
    h.needs.hydration = Math.round(h.needs.hydration);
    h.needs.health = Math.round(h.needs.health);
    h.needs.safety = Math.round(h.needs.safety ?? 82);
    h.needs.social = Math.round(h.needs.social ?? 72);
    h.needs.purpose = Math.round(h.needs.purpose ?? 76);
    h.reputation = Math.round(h.reputation ?? 64);
    h.memories = h.memories.slice(0, 8);
  }

  // 7. Update Organization real performance, inventories, and operating status
  for (const org of organizations) {
    const activeMembers = homies.filter((h) => org.memberIds.includes(h.id));
    const avgEnergy =
      activeMembers.length > 0
        ? activeMembers.reduce((a, b) => a + b.needs.energy, 0) / activeMembers.length
        : 75;
    const fac = settlement.structures.find((s) => s.id === org.facilityId);
    const facCond = fac?.condition ?? 88;
    const perf = clamp(Math.round(avgEnergy * 0.45 + facCond * 0.45 + (org.laborHoursLogged ?? 4) * 0.35), 40, 99);
    org.performanceScore = perf;
    org.projectProgress = Math.min(100, Math.round(org.projectProgress + deltaSimHours * 1.1));
    org.operatingStatus =
      perf >= 84 ? 'thriving' : perf >= 62 ? 'active' : 'strained';
    if (org.id === 'org-growers-coop') {
      org.inventory = { food: Math.round(storage.food ?? 60), medicinal_herbs: Math.round(storage.medicinal_herbs ?? 20) };
    } else if (org.id === 'org-haven-workshop') {
      org.inventory = {
        crafted_tools: Math.round(storage.crafted_tools ?? 14),
        basalt_ceramic: Math.round(materials.find((m) => m.id === 'mat-basalt-ceramic')?.stockpile ?? 12),
      };
    } else if (org.id === 'org-care-guild') {
      org.inventory = {
        medicinal_herbs: Math.round(storage.medicinal_herbs ?? 20),
        fresh_water: Math.round(storage.fresh_water ?? 70),
      };
    } else if (org.id === 'org-storage-steward') {
      org.inventory = {
        food: Math.round(storage.food ?? 60),
        fresh_water: Math.round(storage.fresh_water ?? 70),
        timber: Math.round(storage.timber ?? 30),
      };
    }
  }

  // 8. Build readable, non-punitive Community Welfare Alerts
  const welfareAlerts: SettlementWelfareAlert[] = [];
  if (commodities.food.supply < 40) {
    welfareAlerts.push({
      id: 'alert-food',
      severity: 'warning',
      area: 'food',
      message: `Food reserve is low (${Math.round(commodities.food.supply)} units) — Growers' Cooperative prioritizing harvest.`,
    });
  }
  if (commodities.fresh_water.supply < 40) {
    welfareAlerts.push({
      id: 'alert-water',
      severity: 'warning',
      area: 'water',
      message: `Clean water reserve is low (${Math.round(commodities.fresh_water.supply)} units) — hauling & filtering prioritized.`,
    });
  }
  const unwellList = homies.filter((h) => h.healthStatus && h.healthStatus !== 'healthy');
  if (unwellList.length > 0) {
    welfareAlerts.push({
      id: 'alert-health',
      severity: 'info',
      area: 'health',
      message: `${unwellList.map((u) => `${u.name} (${u.ailmentLabel ?? u.healthStatus})`).join(', ')} resting or under clinic care.`,
    });
  }
  if (severeStorm) {
    welfareAlerts.push({
      id: 'alert-storm',
      severity: 'info',
      area: 'shelter',
      message: 'Severe storm passing over Verdant Haven — Homies sheltered inside Timber-Clay Commons.',
    });
  }

  settlement.storageInventory = storage;
  settlement.welfareAlerts = welfareAlerts;

  const nextEconomy: EconomyState = {
    ...params.economy,
    commodities,
    exchangeLedger,
    contributionRecords,
    futureEconomicFoundations:
      params.economy.futureEconomicFoundations ?? createFutureEconomicFoundations(),
  };

  return {
    homies,
    knowledge,
    materials,
    inventions,
    organizations,
    settlement,
    economy: nextEconomy,
    council,
    teachingSessions,
    prototypeProjects,
    directDirectives,
    events,
  };
}
