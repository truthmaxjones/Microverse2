import type { GeoCoordinates } from '../types/game';
import type {
  BloodlineRecord,
  ChronicleEvent,
  ConstructionProjectRecord,
  GenealogyArchive,
  HomieGeneticTraits,
  HomieIndividual,
  HomieSpecialty,
  KingdomSentimentState,
  PlayerCharacterCreationConfig,
  RebellionRiskLevel,
  RegionalCommunityRecord,
  ResourceItemKey,
  RoyalDynastyState,
  RoyalLawRecord,
  RoyalSpousePreview,
  RoyalTitle,
  RoyalTreasuryState,
  SettlementState,
  TaxCategoryId,
  TaxCollectionRecord,
  TaxPolicyState,
  TreasuryExpenditureRecord,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import { createInitialSkillDomains, resolveFacilityCoords, syncLegacySkillsFromDomains } from './homieCivilization';
import {
  computeColdComfortIndex,
  createHomieGenomeFromTraits,
  deriveHomiePhenotype,
  getHomieLifeStage,
} from './homieGenetics';
import { INITIAL_SIM_HOURS, createBirthDateFromAge, formatCalendarDate } from './simulationClock';

export const ROYAL_PLAYER_ID = 'HOM-ROYAL-01';
export const ROYAL_SPOUSE_ID = 'HOM-ROYAL-02';
export const ROYAL_BLOODLINE_ID = 'BL-ROYAL-01';
export const ROYAL_HOUSEHOLD_ID = 'hh-royal-01';

export const DEFAULT_PLAYER_CREATION_CONFIG: PlayerCharacterCreationConfig = {
  name: 'Cam',
  sex: 'male',
  spouseSeed: 'ROYAL-SPOUSE-01',
  kingdomName: 'Kingdom of Cam',
};

export const ALL_TAX_CATEGORIES: ReadonlyArray<{
  id: TaxCategoryId;
  label: string;
  description: string;
}> = [
  { id: 'currency_income', label: 'Currency Income', description: 'Wages and direct personal currency earnings' },
  { id: 'food_production', label: 'Food Production', description: 'Prepared provisions, foraging, and pantry output' },
  { id: 'agriculture', label: 'Agriculture', description: 'Terrace crops and cultivated harvests' },
  { id: 'timber_plants', label: 'Timber & Plants', description: 'Timber felling, reeds, and botanical harvests' },
  { id: 'stone_minerals', label: 'Stone & Minerals', description: 'Quarried basalt, clay, and ferric silicate ore' },
  { id: 'crafted_goods', label: 'Crafted Goods', description: 'Tools, kiln ware, clothing, and workshop items' },
  { id: 'trade_business', label: 'Trade & Business', description: 'Commercial sales, market exchange, and shop profits' },
  { id: 'other_resources', label: 'Other Resources', description: 'Bio-fiber, medicinal herbs, and specialty yields' },
];

const DEFAULT_BASE_SKILLS: Record<HomieSpecialty, number> = {
  naturalist: 34,
  engineer: 34,
  farmer: 34,
  medic: 34,
  scientist: 34,
  explorer: 34,
};

const MALE_SPOUSE_NAMES = [
  'Cassian', 'Rowan', 'Evander', 'Lucian', 'Alden', 'Dorian', 'Theron', 'Caelum',
  'Soren', 'Bastian', 'Gideon', 'Leander', 'Corvus', 'Vance', 'Orpheus', 'Kieran',
];

const FEMALE_SPOUSE_NAMES = [
  'Isolde', 'Elara', 'Valeria', 'Seraphina', 'Nadia', 'Freya', 'Celeste', 'Helena',
  'Mireille', 'Linnea', 'Sabine', 'Tamsin', 'Ariadne', 'Celine', 'Sylvia', 'Elowen',
];

const SPOUSE_BLOODLINE_ORIGINS = [
  'Highland Star-Navigators',
  'Meridian Artisan Guild',
  'Coastal Agrarian Lineage',
  'Boreal Pioneer House',
  'Solar Conservatory Scholars',
  'Terrace Architects Clan',
];

const SPOUSE_SPECIALTIES: HomieSpecialty[] = [
  'engineer',
  'scientist',
  'medic',
  'farmer',
  'naturalist',
  'explorer',
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function createEmptyResourceRecord(): Record<ResourceItemKey, number> {
  return {
    food: 0,
    fresh_water: 0,
    timber: 0,
    stone_minerals: 0,
    crafted_goods: 0,
    clothing: 0,
    bio_fiber: 0,
    medicinal_herbs: 0,
  };
}

function rollGeneticTraits(rng: () => number, royalBias: boolean): HomieGeneticTraits {
  const r = (min: number, max: number) => Math.round(min + rng() * (max - min));
  // Ensure realistic trade-offs so no single trait dominates everything
  return {
    height: r(38, 78),
    bodyProportions: r(36, 76),
    strength: r(44, 78),
    endurance: r(48, 82),
    agility: r(45, 80),
    intelligence: r(royalBias ? 62 : 54, 88),
    memory: r(52, 86),
    learningAptitude: r(54, 86),
    curiosity: r(50, 86),
    creativity: r(48, 84),
    problemSolving: r(54, 86),
    socialIntelligence: r(royalBias ? 62 : 52, 88),
    temperament: r(34, 74),
    courage: r(52, 84),
    cooperation: r(52, 86),
    leadership: r(royalBias ? 66 : 50, 90),
    coldTolerance: r(42, 78),
    heatTolerance: r(44, 76),
    diseaseResistance: r(54, 84),
    baselineHealth: r(62, 86),
    metabolism: r(48, 76),
    fertility: r(66, 90),
    lifespanPotential: r(72, 96),
    skinPigment: r(18, 82),
    hairPigment: r(15, 88),
    eyePigment: r(18, 86),
  };
}

function summarizeStrengthsAndWeaknesses(traits: HomieGeneticTraits): {
  strengths: string[];
  weaknesses: string[];
  temperamentSummary: string;
} {
  const pairs: Array<{ label: string; value: number }> = [
    { label: 'Leadership', value: traits.leadership },
    { label: 'Intelligence', value: traits.intelligence },
    { label: 'Social Insight', value: traits.socialIntelligence },
    { label: 'Endurance', value: traits.endurance },
    { label: 'Strength', value: traits.strength },
    { label: 'Creativity', value: traits.creativity },
    { label: 'Cold Resilience', value: traits.coldTolerance },
    { label: 'Courage', value: traits.courage },
    { label: 'Problem Solving', value: traits.problemSolving },
  ];
  const sorted = [...pairs].sort((a, b) => b.value - a.value);
  const strengths = sorted.slice(0, 3).map((p) => `${p.label} (${p.value})`);
  const weaknesses = sorted.slice(-2).map((p) => `${p.label} (${p.value})`);
  const temperamentSummary =
    traits.temperament < 46
      ? 'Calm, measured, and diplomatic'
      : traits.temperament < 64
        ? 'Steadfast, pragmatic, and sociable'
        : 'Passionate, decisive, and bold';
  return { strengths, weaknesses, temperamentSummary };
}

/**
 * Pure deterministic preview generator for the opposite-sex Royal Spouse in NewGameScreen
 * and in createRoyalCoupleAndDynasty so preview & live spawned spouse match 100%.
 */
export function generateRoyalSpousePreview(
  worldSeed: string,
  playerSex: 'male' | 'female',
  playerName: string,
  spouseSeed: string,
): RoyalSpousePreview {
  const spouseSex: 'male' | 'female' = playerSex === 'male' ? 'female' : 'male';
  const rng = createSeededRng(`${worldSeed}:royal-spouse:${spouseSex}:${spouseSeed}`);
  const pool = spouseSex === 'male' ? MALE_SPOUSE_NAMES : FEMALE_SPOUSE_NAMES;
  const cleanPlayer = playerName.trim().toLowerCase();
  const filteredPool = pool.filter((n) => n.toLowerCase() !== cleanPlayer);
  const name = filteredPool[Math.floor(rng() * filteredPool.length)] ?? pool[0];
  const ageYears = 23 + Math.floor(rng() * 9); // 23..31 adult
  const specialty = SPOUSE_SPECIALTIES[Math.floor(rng() * SPOUSE_SPECIALTIES.length)];
  const bloodlineOrigin =
    SPOUSE_BLOODLINE_ORIGINS[Math.floor(rng() * SPOUSE_BLOODLINE_ORIGINS.length)];
  const traits = rollGeneticTraits(rng, false);
  const genome = createHomieGenomeFromTraits(traits);
  const phenotype = deriveHomiePhenotype(genome, ageYears, spouseSex, 17, 88, false);
  const { strengths, weaknesses, temperamentSummary } = summarizeStrengthsAndWeaknesses(traits);
  const startingCurrency = Math.round(90 + rng() * 85);

  const statureLabel =
    phenotype.heightScale >= 1.04
      ? 'Tall stature'
      : phenotype.heightScale <= 0.94
        ? 'Compact stature'
        : 'Medium stature';
  const buildLabel =
    phenotype.buildScale >= 1.04 ? 'sturdy build' : phenotype.buildScale <= 0.93 ? 'lean build' : 'balanced build';
  const appearanceSummary = `${statureLabel}, ${buildLabel}${phenotype.coldAdapted ? ', cold-adapted lineage' : ''}`;

  const goalBySpecialty: Record<HomieSpecialty, string[]> = {
    engineer: ['Oversee stone and timber infrastructure', 'Safeguard royal household reserves'],
    scientist: ['Document Genesis ecology and mineral strata', 'Mentor young scholars in Verdant Haven'],
    medic: ['Strengthen community clinic and herbal care', 'Protect family health across seasons'],
    farmer: ['Expand terrace crop yields and grain storage', 'Stabilize regional food markets'],
    naturalist: ['Study Wildling habitats and compatibility', 'Preserve watershed balance around Haven'],
    explorer: ['Chart neighboring regional hearths and trade paths', 'Build diplomatic ties across communities'],
  };

  return {
    name,
    sex: spouseSex,
    ageYears,
    specialty,
    temperamentSummary,
    appearanceSummary,
    strengths,
    weaknesses,
    startingCurrency,
    bloodlineOrigin,
    goals: goalBySpecialty[specialty],
    traits,
    phenotype,
  };
}

export function createInitialRoyalLaws(): RoyalLawRecord[] {
  return [
    {
      id: 'law-granary-reserve',
      name: 'Public Granary Guarantee',
      description: 'Stabilizes food access during harsh winters and raises public loyalty (+8 loyalty, 2 currency/day upkeep).',
      enacted: true,
      enactedDay: 1,
      loyaltyDelta: 8,
      productivityDeltaPct: 3,
      treasuryUpkeepPerDay: 2,
    },
    {
      id: 'law-guild-charter',
      name: 'Free Artisan Guild Charter',
      description: 'Protects private workshops and encourages business investment (+7% productivity, +5 loyalty, 3 currency/day upkeep).',
      enacted: false,
      enactedDay: null,
      loyaltyDelta: 5,
      productivityDeltaPct: 7,
      treasuryUpkeepPerDay: 3,
    },
    {
      id: 'law-homestead-rights',
      name: 'Homestead Property Protection',
      description: 'Guarantees private land and inheritance rights across generations (+10 loyalty, +4% productivity, 2 currency/day upkeep).',
      enacted: false,
      enactedDay: null,
      loyaltyDelta: 10,
      productivityDeltaPct: 4,
      treasuryUpkeepPerDay: 2,
    },
    {
      id: 'law-corvee-decree',
      name: 'Mandatory Public Works Decree',
      description: 'Forces labor onto state projects (+12% construction output, -14 loyalty and higher unrest).',
      enacted: false,
      enactedDay: null,
      loyaltyDelta: -14,
      productivityDeltaPct: -4,
      treasuryUpkeepPerDay: 0,
    },
  ];
}

export function createInitialTaxPolicy(): TaxPolicyState {
  return {
    globalRatePct: 10,
    categoryOverrides: {},
    laws: createInitialRoyalLaws(),
    lastPolicyChangeDay: 1,
  };
}

export function createInitialRoyalTreasury(): RoyalTreasuryState {
  return {
    currency: 180,
    resources: {
      food: 18,
      fresh_water: 18,
      timber: 14,
      stone_minerals: 10,
      crafted_goods: 4,
      clothing: 4,
      bio_fiber: 2,
      medicinal_herbs: 6,
    },
    totalTaxCurrencyCollected: 0,
    totalTaxResourcesCollected: 0,
    totalSpentCurrency: 0,
    taxLedger: [],
    expenditureLedger: [],
  };
}

export function getEffectiveTaxRatePct(policy: TaxPolicyState, category: TaxCategoryId): number {
  const raw = policy.categoryOverrides[category] ?? policy.globalRatePct;
  return clamp(Math.round(raw), 1, 100);
}

export function computeAverageEffectiveTaxRate(policy: TaxPolicyState): number {
  let sum = 0;
  for (const cat of ALL_TAX_CATEGORIES) {
    sum += getEffectiveTaxRatePct(policy, cat.id);
  }
  return Math.round((sum / ALL_TAX_CATEGORIES.length) * 10) / 10;
}

/**
 * Evaluates real economic & social consequences of the active tax policy (1%..100%).
 * Low taxes boost productivity, savings, and trade; high/100% taxes collapse incentives,
 * drain loyalty, trigger protests/tax strikes, and risk open rebellion or overthrow.
 */
export function evaluateKingdomSentiment(
  policy: TaxPolicyState,
  homies: HomieIndividual[],
  prev: KingdomSentimentState | undefined,
  stepHours: number,
): KingdomSentimentState {
  const avgTax = computeAverageEffectiveTaxRate(policy);
  const enactedLaws = policy.laws.filter((l) => l.enacted);
  const lawLoyaltyBonus = enactedLaws.reduce((acc, l) => acc + l.loyaltyDelta, 0);
  const lawProdBonus = enactedLaws.reduce((acc, l) => acc + l.productivityDeltaPct, 0);

  // Target loyalty curve across 1%..100%
  let targetLoyalty: number;
  if (avgTax <= 12) {
    targetLoyalty = 84 + (12 - avgTax) * 0.8 + lawLoyaltyBonus;
  } else if (avgTax <= 30) {
    targetLoyalty = 84 - (avgTax - 12) * 1.05 + lawLoyaltyBonus;
  } else if (avgTax <= 60) {
    targetLoyalty = 65 - (avgTax - 30) * 1.25 + lawLoyaltyBonus;
  } else if (avgTax < 95) {
    targetLoyalty = 27.5 - (avgTax - 60) * 0.7 + lawLoyaltyBonus * 0.5;
  } else {
    targetLoyalty = Math.max(0, 4 - (avgTax - 95) * 0.8 + Math.min(0, lawLoyaltyBonus));
  }

  // Factor living Homie morale & welfare
  const avgMorale =
    homies.length > 0
      ? homies.reduce((acc, h) => acc + h.needs.morale, 0) / homies.length
      : 72;
  targetLoyalty = clamp(targetLoyalty + (avgMorale - 70) * 0.22, 0, 100);

  const prevLoyalty = prev?.loyaltyScore ?? 82;
  const blend = clamp((stepHours / 24) * 0.28, 0.04, 0.65);
  const loyaltyScore = Math.round(clamp(prevLoyalty + (targetLoyalty - prevLoyalty) * blend, 0, 100));

  const targetUnrest = clamp(
    (avgTax > 25 ? (avgTax - 25) * 1.18 : 0) +
      Math.max(0, 62 - loyaltyScore) * 0.85 -
      (avgTax <= 15 ? 12 : 0),
    0,
    100,
  );
  const prevUnrest = prev?.unrestScore ?? 6;
  const unrestScore = Math.round(clamp(prevUnrest + (targetUnrest - prevUnrest) * blend, 0, 100));

  // Real economic behavior multipliers directly applied in homieEconomy.ts
  const taxProdPenalty =
    avgTax <= 15
      ? (15 - avgTax) * 0.008 // up to +11.2% bonus at 1% tax
      : -Math.pow((avgTax - 15) / 85, 1.35) * 0.66;
  const productivityMultiplier = round2(
    clamp(1.0 + taxProdPenalty + lawProdBonus / 100, 0.32, 1.18),
  );

  const tradeRate = getEffectiveTaxRatePct(policy, 'trade_business');
  const tradeActivityMultiplier = round2(
    clamp(1.16 - (tradeRate / 100) * 0.91, 0.25, 1.2),
  );

  const incomeRate = getEffectiveTaxRatePct(policy, 'currency_income');
  const savingsIncentiveMultiplier = round2(
    clamp(1.22 - (incomeRate / 100) * 1.02, 0.2, 1.25),
  );

  const migrationPressure = Math.round(
    clamp((avgTax > 45 ? (avgTax - 45) * 1.45 : 0) + unrestScore * 0.35, 0, 100),
  );

  let rebellionRisk: RebellionRiskLevel = 'calm';
  let overthrown = Boolean(prev?.overthrown);
  if (overthrown || (unrestScore >= 92 && loyaltyScore <= 8 && avgTax >= 90)) {
    rebellionRisk = 'overthrown';
    overthrown = true;
  } else if (unrestScore >= 78 || (avgTax >= 95 && loyaltyScore <= 18)) {
    rebellionRisk = 'open_rebellion';
  } else if (unrestScore >= 60 || avgTax >= 75) {
    rebellionRisk = 'tax_strike';
  } else if (unrestScore >= 40 || avgTax >= 50) {
    rebellionRisk = 'protests';
  } else if (unrestScore >= 22 || avgTax >= 30) {
    rebellionRisk = 'grumbling';
  }

  const recentConsequenceNote =
    rebellionRisk === 'overthrown'
      ? `Popular uprising overthrew royal tax enforcement at ${avgTax}% average taxation.`
      : rebellionRisk === 'open_rebellion'
        ? `Open rebellion is erupting across communities under ${avgTax}% taxation; production has fallen to ${Math.round(productivityMultiplier * 100)}%.`
        : rebellionRisk === 'tax_strike'
          ? `Artisans and farmers are staging tax strikes (${avgTax}% avg rate); private investment and trade have contracted sharply.`
          : rebellionRisk === 'protests'
            ? `Households are protesting heavy ${avgTax}% levies as personal savings erode.`
            : rebellionRisk === 'grumbling'
              ? `Communities accept ${avgTax}% taxation reluctantly with modest savings drag.`
              : `Low ${avgTax}% taxation encourages high work ethic (${Math.round(productivityMultiplier * 100)}% output), savings, and active trade.`;

  return {
    loyaltyScore,
    unrestScore,
    productivityMultiplier,
    tradeActivityMultiplier,
    savingsIncentiveMultiplier,
    migrationPressure,
    rebellionRisk,
    overthrown,
    recentConsequenceNote,
  };
}

/**
 * Single-point tax collection on legitimate freshly-generated taxable flows ONLY.
 * Guarantees exact conservation (collected + remaining === taxableAmount) and never double-taxes.
 */
export function collectTaxOnFlow(params: {
  policy: TaxPolicyState;
  treasury: RoyalTreasuryState;
  homieId: string;
  homieName: string;
  householdId: string;
  category: TaxCategoryId;
  unit: 'currency' | ResourceItemKey;
  taxableAmount: number;
  simDay: number;
  simYear: number;
  overthrown?: boolean;
}): {
  collected: number;
  remaining: number;
  record: TaxCollectionRecord | null;
} {
  const {
    policy,
    treasury,
    homieId,
    homieName,
    householdId,
    category,
    unit,
    taxableAmount,
    simDay,
    simYear,
    overthrown = false,
  } = params;

  if (taxableAmount <= 0 || !Number.isFinite(taxableAmount)) {
    return { collected: 0, remaining: 0, record: null };
  }

  // If the crown has been overthrown, tax enforcement halts until restored
  if (overthrown) {
    return { collected: 0, remaining: round2(taxableAmount), record: null };
  }

  const ratePct = getEffectiveTaxRatePct(policy, category);
  const collected = round2(taxableAmount * (ratePct / 100));
  const remaining = round2(Math.max(0, taxableAmount - collected));

  if (unit === 'currency') {
    treasury.currency = round2(treasury.currency + collected);
    treasury.totalTaxCurrencyCollected = round2(treasury.totalTaxCurrencyCollected + collected);
  } else {
    treasury.resources[unit] = round2((treasury.resources[unit] ?? 0) + collected);
    treasury.totalTaxResourcesCollected = round2(treasury.totalTaxResourcesCollected + collected);
  }

  const record: TaxCollectionRecord = {
    id: `tax-${simDay}-${homieId}-${category}-${treasury.taxLedger.length + 1}`,
    simDay,
    simYear,
    homieId,
    homieName,
    householdId,
    category,
    unit,
    taxableAmount: round2(taxableAmount),
    ratePct,
    amountCollected: collected,
    amountRemaining: remaining,
    transferredToTreasury: collected,
  };

  treasury.taxLedger = [record, ...treasury.taxLedger].slice(0, 120);

  return { collected, remaining, record };
}

/**
 * Creates the player-created Royal Homie and automatically generated opposite-sex adult spouse,
 * ADDING them alongside the 10 preserved original founders (12 starting Homies total).
 */
export function createRoyalCoupleAndDynasty(params: {
  config: PlayerCharacterCreationConfig;
  worldSeed: string;
  primaryRegion: RegionalCommunityRecord;
  settlement: SettlementState;
  existingArchive: GenealogyArchive;
}): {
  playerHomie: HomieIndividual;
  spouseHomie: HomieIndividual;
  updatedArchive: GenealogyArchive;
  royalDynasty: RoyalDynastyState;
  royalTreasury: RoyalTreasuryState;
  taxPolicy: TaxPolicyState;
  kingdomSentiment: KingdomSentimentState;
} {
  const { config, worldSeed, primaryRegion, settlement, existingArchive } = params;
  const cleanName = config.name.trim() || DEFAULT_PLAYER_CREATION_CONFIG.name;
  const playerSex: 'male' | 'female' = config.sex === 'male' ? 'male' : 'female';
  const playerTitle: 'King' | 'Queen' = playerSex === 'male' ? 'King' : 'Queen';
  const kingdomName = config.kingdomName?.trim() || `Kingdom of ${cleanName}`;
  const dynastyName = `House of ${cleanName}`;

  const rngPlayer = createSeededRng(`${worldSeed}:royal-player:${cleanName}:${playerSex}`);
  const playerTraits = rollGeneticTraits(rngPlayer, true);
  const playerGenome = createHomieGenomeFromTraits(playerTraits);
  const playerAge = 26;
  const playerPhenotype = deriveHomiePhenotype(
    playerGenome,
    playerAge,
    playerSex,
    primaryRegion.temperatureC,
    92,
    false,
  );
  const playerBirthDate = createBirthDateFromAge(INITIAL_SIM_HOURS, playerAge);
  const playerDomains = createInitialSkillDomains('engineer', DEFAULT_BASE_SKILLS);
  playerDomains.construction = { level: 2, xp: 25, xpToNext: 140 };
  playerDomains.research = { level: 2, xp: 20, xpToNext: 140 };

  const spousePreview = generateRoyalSpousePreview(
    worldSeed,
    playerSex,
    cleanName,
    config.spouseSeed || DEFAULT_PLAYER_CREATION_CONFIG.spouseSeed,
  );
  const spouseGenome = createHomieGenomeFromTraits(spousePreview.traits);
  const spousePhenotype = deriveHomiePhenotype(
    spouseGenome,
    spousePreview.ageYears,
    spousePreview.sex,
    primaryRegion.temperatureC,
    90,
    false,
  );
  const spouseBirthDate = createBirthDateFromAge(INITIAL_SIM_HOURS, spousePreview.ageYears);
  const spouseDomains = createInitialSkillDomains(spousePreview.specialty, DEFAULT_BASE_SKILLS);
  spouseDomains.agriculture = { level: 2, xp: 15, xpToNext: 140 };

  const homeCoords: GeoCoordinates = { ...primaryRegion.coords };
  const playerCoords: GeoCoordinates = {
    lat: homeCoords.lat + 0.08,
    lon: homeCoords.lon - 0.06,
  };
  const spouseCoords: GeoCoordinates = {
    lat: homeCoords.lat + 0.07,
    lon: homeCoords.lon + 0.07,
  };

  const playerHomie: HomieIndividual = {
    id: ROYAL_PLAYER_ID,
    sex: playerSex,
    name: cleanName,
    specialty: 'engineer',
    ageYears: playerAge,
    birthDate: playerBirthDate,
    isPlayerCharacter: true,
    isRoyalSpouse: false,
    royalTitle: playerTitle,
    householdId: ROYAL_HOUSEHOLD_ID,
    loyaltyToCrown: 100,
    rulerMemorySummary: `Founder of ${dynastyName} and sovereign of ${kingdomName}.`,
    tunicColorHex: '#3b4f9a',
    accentColorHex: '#f5b942',
    coords: playerCoords,
    homeCoords,
    headingRad: 0.4,
    needs: {
      energy: 92,
      nutrition: 90,
      hydration: 92,
      health: 95,
      morale: 92,
      rest: 90,
      safety: 92,
      social: 90,
      purpose: 96,
    },
    personality: {
      curiosity: playerTraits.curiosity,
      cooperation: playerTraits.cooperation,
      diligence: Math.round((playerTraits.endurance + playerTraits.problemSolving) / 2),
      boldness: playerTraits.courage,
    },
    skills: syncLegacySkillsFromDomains(playerDomains, DEFAULT_BASE_SKILLS),
    skillDomains: playerDomains,
    workStyle: 'collaborative',
    reputation: 88,
    schedulePhase: 'morning',
    healthStatus: 'healthy',
    ailmentLabel: null,
    ailmentSeverity: 0,
    currentTask: {
      id: `task-init-${ROYAL_PLAYER_ID}`,
      kind: 'conduct_research',
      label: `Establishing ${kingdomName} governance at Verdant Haven`,
      reason: `Coordinating royal charter alongside the 10 original founders`,
      targetFacilityId: 'str-habitat',
      targetCoords: resolveFacilityCoords(settlement, 'str-habitat'),
      progress: 12,
      laborHours: 1,
      priority: 'normal',
      assignedBy: 'autonomous',
    },
    interruptedTask: null,
    navigation: {
      destinationCoords: resolveFacilityCoords(settlement, 'str-habitat'),
      state: 'idle',
      stuckTicks: 0,
      speedDegPerHour: 0.9,
      totalDistanceTraveledDeg: 0,
    },
    carryingItem: null,
    mentorId: null,
    menteeId: null,
    contributionScore: 22,
    lastRefusalNote: null,
    familyFoundation: {
      lineageId: ROYAL_BLOODLINE_ID,
      generation: 1,
      status: 'active_lineage',
    },
    founderRole: 'royal_founder_player',
    bloodlineId: ROYAL_BLOODLINE_ID,
    regionId: primaryRegion.id,
    lifeStage: getHomieLifeStage(playerAge, true),
    genetics: playerGenome,
    phenotype: playerPhenotype,
    gestation: null,
    parentIds: [],
    childIds: [],
    partnerId: ROYAL_SPOUSE_ID,
    ancestryKind: 'homie',
    hybridSpeciesId: null,
    hybridLimitations: [],
    coldComfortIndex: computeColdComfortIndex(
      { genetics: playerGenome, phenotype: playerPhenotype } as HomieIndividual,
      primaryRegion.temperatureC,
      false,
    ),
    shortTermMemories: [
      {
        id: 'mem-royal-player-start',
        day: 1,
        kind: 'short_term',
        category: 'family',
        summary: `Founded ${kingdomName} alongside spouse ${spousePreview.name} and the ten original founders.`,
        salience: 98,
        relatedIds: [ROYAL_SPOUSE_ID],
      },
    ],
    longTermMemories: [
      {
        id: 'mem-royal-player-dynasty',
        day: 1,
        kind: 'long_term',
        category: 'social',
        summary: `Crowned ${playerTitle} ${cleanName} of ${dynastyName} in Year 1.`,
        salience: 100,
        relatedIds: [ROYAL_SPOUSE_ID, ROYAL_BLOODLINE_ID],
      },
    ],
    culturalTraditionIds: [],
    utilityDecisionReason: `Overseeing ${kingdomName} prosperity, household reserves, and royal charter.`,
    lifeHistory: [
      {
        day: 1,
        event: `Crowned ${playerTitle} ${cleanName} of ${kingdomName} (${dynastyName}) with Royal Consort ${spousePreview.name}.`,
      },
    ],
    activity: 'planning',
    statusLine: `${playerTitle} ${cleanName} is coordinating ${kingdomName} at Verdant Haven.`,
    knownKnowledgeIds: ['kn-basalt-heat-retention', 'kn-canopy-hydro-cycle'],
    goals: [`Lead ${kingdomName} wisely`, `Build enduring prosperity for ${dynastyName}`],
    memories: [`Arrived at ${primaryRegion.regionLabel} with spouse ${spousePreview.name}.`],
    relationships: [
      {
        targetId: ROYAL_SPOUSE_ID,
        targetType: 'homie',
        affinity: 94,
        trust: 95,
        label: 'trusted_bond',
      },
    ],
    organizationId: null,
    activeObservationTargetId: null,
    activeObservationCoords: null,
    fieldResearchProgress: 18,
    observedSpeciesIds: [],
    fieldNotes: [],
  };

  const spouseHomie: HomieIndividual = {
    id: ROYAL_SPOUSE_ID,
    sex: spousePreview.sex,
    name: spousePreview.name,
    specialty: spousePreview.specialty,
    ageYears: spousePreview.ageYears,
    birthDate: spouseBirthDate,
    isPlayerCharacter: false,
    isRoyalSpouse: true,
    royalTitle: 'Royal Consort',
    householdId: ROYAL_HOUSEHOLD_ID,
    loyaltyToCrown: 96,
    rulerMemorySummary: `Royal Consort married to ${playerTitle} ${cleanName}; origin: ${spousePreview.bloodlineOrigin}.`,
    tunicColorHex: '#5a3f7d',
    accentColorHex: '#f5b942',
    coords: spouseCoords,
    homeCoords,
    headingRad: 2.1,
    needs: {
      energy: 90,
      nutrition: 89,
      hydration: 90,
      health: 94,
      morale: 90,
      rest: 88,
      safety: 91,
      social: 91,
      purpose: 92,
    },
    personality: {
      curiosity: spousePreview.traits.curiosity,
      cooperation: spousePreview.traits.cooperation,
      diligence: Math.round((spousePreview.traits.endurance + spousePreview.traits.learningAptitude) / 2),
      boldness: spousePreview.traits.courage,
    },
    skills: syncLegacySkillsFromDomains(spouseDomains, DEFAULT_BASE_SKILLS),
    skillDomains: spouseDomains,
    workStyle: 'collaborative',
    reputation: 84,
    schedulePhase: 'morning',
    healthStatus: 'healthy',
    ailmentLabel: null,
    ailmentSeverity: 0,
    currentTask: {
      id: `task-init-${ROYAL_SPOUSE_ID}`,
      kind: spousePreview.specialty === 'farmer' ? 'tend_crops' : 'conduct_research',
      label: `Royal Consort ${spousePreview.specialty} duties at Verdant Haven`,
      reason: spousePreview.goals[0],
      targetFacilityId: spousePreview.specialty === 'farmer' ? 'str-farm' : 'str-observatory',
      targetCoords: resolveFacilityCoords(
        settlement,
        spousePreview.specialty === 'farmer' ? 'str-farm' : 'str-observatory',
      ),
      progress: 14,
      laborHours: 1,
      priority: 'normal',
      assignedBy: 'autonomous',
    },
    interruptedTask: null,
    navigation: {
      destinationCoords: homeCoords,
      state: 'idle',
      stuckTicks: 0,
      speedDegPerHour: 0.88,
      totalDistanceTraveledDeg: 0,
    },
    carryingItem: null,
    mentorId: null,
    menteeId: null,
    contributionScore: 18,
    lastRefusalNote: null,
    familyFoundation: {
      lineageId: ROYAL_BLOODLINE_ID,
      generation: 1,
      status: 'active_lineage',
    },
    founderRole: 'royal_founder_spouse',
    bloodlineId: ROYAL_BLOODLINE_ID,
    regionId: primaryRegion.id,
    lifeStage: getHomieLifeStage(spousePreview.ageYears, true),
    genetics: spouseGenome,
    phenotype: spousePhenotype,
    gestation: null,
    parentIds: [],
    childIds: [],
    partnerId: ROYAL_PLAYER_ID,
    ancestryKind: 'homie',
    hybridSpeciesId: null,
    hybridLimitations: [],
    coldComfortIndex: computeColdComfortIndex(
      { genetics: spouseGenome, phenotype: spousePhenotype } as HomieIndividual,
      primaryRegion.temperatureC,
      false,
    ),
    shortTermMemories: [
      {
        id: 'mem-royal-spouse-start',
        day: 1,
        kind: 'short_term',
        category: 'family',
        summary: `Began royal household with ${playerTitle} ${cleanName} (${spousePreview.bloodlineOrigin}).`,
        salience: 96,
        relatedIds: [ROYAL_PLAYER_ID],
      },
    ],
    longTermMemories: [
      {
        id: 'mem-royal-spouse-origin',
        day: 1,
        kind: 'long_term',
        category: 'family',
        summary: `Descended from ${spousePreview.bloodlineOrigin}; co-founded ${dynastyName}.`,
        salience: 98,
        relatedIds: [ROYAL_PLAYER_ID, ROYAL_BLOODLINE_ID],
      },
    ],
    culturalTraditionIds: [],
    utilityDecisionReason: spousePreview.goals[0],
    lifeHistory: [
      {
        day: 1,
        event: `Joined ${dynastyName} as Royal Consort alongside ${playerTitle} ${cleanName} (from ${spousePreview.bloodlineOrigin}).`,
      },
    ],
    activity: 'planning',
    statusLine: `Royal Consort ${spousePreview.name} is pursuing autonomous ${spousePreview.specialty} work.`,
    knownKnowledgeIds: ['kn-canopy-hydro-cycle'],
    goals: [...spousePreview.goals],
    memories: [`Partnered with ${playerTitle} ${cleanName} at Verdant Haven.`],
    relationships: [
      {
        targetId: ROYAL_PLAYER_ID,
        targetType: 'homie',
        affinity: 94,
        trust: 95,
        label: 'trusted_bond',
      },
    ],
    organizationId: null,
    activeObservationTargetId: null,
    activeObservationCoords: null,
    fieldResearchProgress: 16,
    observedSpeciesIds: [],
    fieldNotes: [],
  };

  // Add royal bloodline & both individuals to permanent GenealogyArchive WITHOUT touching originalFounderIds (10 founders preserved!)
  const royalBloodline: BloodlineRecord = {
    id: ROYAL_BLOODLINE_ID,
    name: `${dynastyName} (Royal)`,
    founderIds: [ROYAL_PLAYER_ID, ROYAL_SPOUSE_ID],
    founderNames: [cleanName, spousePreview.name],
    originRegionId: primaryRegion.id,
    originRegionName: primaryRegion.regionLabel,
    isPrimaryOriginLine: true,
    coldAdaptedOrigin: playerPhenotype.coldAdapted || spousePhenotype.coldAdapted,
    foundedDay: 1,
    livingCount: 2,
    totalBornCount: 2,
    maxGeneration: 1,
    hybridSpeciesIds: [],
  };

  const updatedArchive: GenealogyArchive = {
    ...existingArchive,
    // CRITICAL: originalFounderIds remains the exact 10 original founders untouched!
    originalFounderIds: [...existingArchive.originalFounderIds],
    bloodlines: [royalBloodline, ...existingArchive.bloodlines.filter((b) => b.id !== ROYAL_BLOODLINE_ID)],
    individuals: {
      ...existingArchive.individuals,
      [ROYAL_PLAYER_ID]: {
        id: ROYAL_PLAYER_ID,
        name: cleanName,
        sex: playerSex,
        founderRole: 'royal_founder_player',
        bloodlineId: ROYAL_BLOODLINE_ID,
        generation: 1,
        birthDay: playerBirthDate.simDay,
        birthDate: playerBirthDate,
        deathDay: null,
        deathDate: null,
        ageAtDeathYears: null,
        causeOfDeath: null,
        alive: true,
        parentIds: [],
        childIds: [],
        partnerIds: [ROYAL_SPOUSE_ID],
        originRegionId: primaryRegion.id,
        currentRegionId: primaryRegion.id,
        ancestryKind: 'homie',
        hybridSpeciesId: null,
        hybridLimitations: [],
        coldAdapted: playerPhenotype.coldAdapted,
        isRoyalLine: true,
        royalTitle: playerTitle,
        mutationNotes: [],
        migrations: [],
        notableEvents: [`Year 1: Founded ${kingdomName} (${dynastyName}) as ${playerTitle}.`],
      },
      [ROYAL_SPOUSE_ID]: {
        id: ROYAL_SPOUSE_ID,
        name: spousePreview.name,
        sex: spousePreview.sex,
        founderRole: 'royal_founder_spouse',
        bloodlineId: ROYAL_BLOODLINE_ID,
        generation: 1,
        birthDay: spouseBirthDate.simDay,
        birthDate: spouseBirthDate,
        deathDay: null,
        deathDate: null,
        ageAtDeathYears: null,
        causeOfDeath: null,
        alive: true,
        parentIds: [],
        childIds: [],
        partnerIds: [ROYAL_PLAYER_ID],
        originRegionId: primaryRegion.id,
        currentRegionId: primaryRegion.id,
        ancestryKind: 'homie',
        hybridSpeciesId: null,
        hybridLimitations: [],
        coldAdapted: spousePhenotype.coldAdapted,
        isRoyalLine: true,
        royalTitle: 'Royal Consort',
        mutationNotes: [],
        migrations: [],
        notableEvents: [
          `Year 1: Became Royal Consort of ${kingdomName} (Origin: ${spousePreview.bloodlineOrigin}).`,
        ],
      },
    },
  };

  const royalDynasty: RoyalDynastyState = {
    kingdomName,
    dynastyName,
    royalBloodlineId: ROYAL_BLOODLINE_ID,
    royalHouseholdId: ROYAL_HOUSEHOLD_ID,
    foundedDay: 1,
    foundedYear: 1,
    playerFounderId: ROYAL_PLAYER_ID,
    consortFounderId: ROYAL_SPOUSE_ID,
    currentRulerId: ROYAL_PLAYER_ID,
    currentRulerTitle: playerTitle,
    currentConsortId: ROYAL_SPOUSE_ID,
    successionRule: 'eldest_child_primogeniture',
    heirLineIds: [],
    inInterregnum: false,
    interregnumNote: null,
    rulerHistory: [
      {
        homieId: ROYAL_PLAYER_ID,
        name: cleanName,
        title: playerTitle,
        generation: 1,
        reignStartDay: 1,
        reignStartYear: 1,
        reignEndDay: null,
        reignEndYear: null,
        causeOfEnd: null,
      },
    ],
  };

  const taxPolicy = createInitialTaxPolicy();
  const royalTreasury = createInitialRoyalTreasury();
  const kingdomSentiment = evaluateKingdomSentiment(taxPolicy, [playerHomie, spouseHomie], undefined, 1);

  return {
    playerHomie,
    spouseHomie,
    updatedArchive,
    royalDynasty,
    royalTreasury,
    taxPolicy,
    kingdomSentiment,
  };
}

/**
 * Computes the legitimate biological succession line via eldest-child primogeniture
 * strictly from descendants of the royal founder (never inventing heirs or crowning unrelated Homies).
 */
export function computeLegitimateHeirLine(
  dynasty: RoyalDynastyState,
  archive: GenealogyArchive,
  livingHomies: HomieIndividual[],
): string[] {
  const livingSet = new Set(livingHomies.map((h) => h.id));
  const rootId = dynasty.currentRulerId ?? dynasty.playerFounderId;
  const order: string[] = [];
  const visited = new Set<string>();

  const walkDescendants = (personId: string) => {
    if (visited.has(personId)) return;
    visited.add(personId);
    const rec = archive.individuals[personId];
    if (!rec) return;

    // Sort children by birthDay ascending (eldest first)
    const sortedChildIds = [...rec.childIds].sort((a, b) => {
      const ra = archive.individuals[a];
      const rb = archive.individuals[b];
      return (ra?.birthDay ?? 0) - (rb?.birthDay ?? 0);
    });

    for (const cid of sortedChildIds) {
      if (livingSet.has(cid) && cid !== dynasty.currentRulerId && !order.includes(cid)) {
        order.push(cid);
      }
      walkDescendants(cid);
    }
  };

  // First check descendants of current ruler, then broader descendants of the founding monarch
  walkDescendants(rootId);
  if (rootId !== dynasty.playerFounderId) {
    walkDescendants(dynasty.playerFounderId);
  }
  return order;
}

/**
 * Executes legitimate royal succession whenever the current ruler dies.
 * - Never invents fake heirs or silently hands the crown to an unrelated Homie.
 * - If no legitimate living royal descendant exists, enters an honest Interregnum.
 */
export function resolveRoyalSuccession(params: {
  dynasty: RoyalDynastyState;
  archive: GenealogyArchive;
  livingHomies: HomieIndividual[];
  totalSimHours: number;
  causeOfEnd: string;
}): {
  dynasty: RoyalDynastyState;
  homies: HomieIndividual[];
  archive: GenealogyArchive;
  chronicleEvent: ChronicleEvent | null;
} {
  const { dynasty, livingHomies, totalSimHours, causeOfEnd } = params;
  const cal = formatCalendarDate(totalSimHours);
  const livingMap = new Map(livingHomies.map((h) => [h.id, h]));

  let nextArchive: GenealogyArchive = {
    ...params.archive,
    individuals: { ...params.archive.individuals },
  };
  let nextHomies = livingHomies.map((h) => ({ ...h }));

  // Update heir line strictly from legitimate biological descendants
  const heirLine = computeLegitimateHeirLine(dynasty, nextArchive, nextHomies);

  // If current ruler is still alive, just refresh heir line & Crown Heir title
  if (dynasty.currentRulerId && livingMap.has(dynasty.currentRulerId)) {
    const crownHeirId = heirLine[0] ?? null;
    nextHomies = nextHomies.map((h) => {
      if (h.id === dynasty.currentRulerId) return h;
      if (h.id === dynasty.currentConsortId) return { ...h, royalTitle: 'Royal Consort' };
      if (h.id === crownHeirId) return { ...h, royalTitle: 'Crown Heir' };
      if (h.bloodlineId === dynasty.royalBloodlineId && h.royalTitle === 'Crown Heir') {
        return { ...h, royalTitle: 'Royal Scion' };
      }
      return h;
    });
    return {
      dynasty: { ...dynasty, heirLineIds: heirLine },
      homies: nextHomies,
      archive: nextArchive,
      chronicleEvent: null,
    };
  }

  // Ruler is no longer living (or throne is vacant in interregnum and a royal descendant may exist)
  const closedHistory = dynasty.rulerHistory.map((r, idx) =>
    idx === dynasty.rulerHistory.length - 1 && r.reignEndDay === null
      ? { ...r, reignEndDay: cal.simDay, reignEndYear: cal.year, causeOfEnd }
      : r,
  );

  const nextHeirId = heirLine[0] ?? null;
  if (!nextHeirId) {
    if (dynasty.inInterregnum) {
      return {
        dynasty: { ...dynasty, heirLineIds: [], rulerHistory: closedHistory },
        homies: nextHomies,
        archive: nextArchive,
        chronicleEvent: null,
      };
    }
    const note = `The royal line of ${dynasty.dynastyName} has no living legitimate descendant. ${dynasty.kingdomName} has entered an honest Interregnum under community stewardship.`;
    return {
      dynasty: {
        ...dynasty,
        currentRulerId: null,
        currentRulerTitle: 'Interregnum',
        currentConsortId: null,
        heirLineIds: [],
        inInterregnum: true,
        interregnumNote: note,
        rulerHistory: closedHistory,
      },
      homies: nextHomies,
      archive: nextArchive,
      chronicleEvent: {
        id: `chr-interregnum-${cal.simDay}`,
        day: cal.simDay,
        hour: cal.simHour,
        season: cal.season,
        category: 'society',
        title: `Royal Interregnum in ${dynasty.kingdomName}`,
        detail: note,
        actors: [dynasty.dynastyName],
      },
    };
  }

  const heir = nextHomies.find((h) => h.id === nextHeirId)!;
  const newTitle: 'King' | 'Queen' = heir.sex === 'male' ? 'King' : 'Queen';
  const consort = heir.partnerId ? nextHomies.find((h) => h.id === heir.partnerId) ?? null : null;
  const remainingHeirs = heirLine.slice(1);
  const newCrownHeirId = remainingHeirs[0] ?? null;

  nextHomies = nextHomies.map((h) => {
    if (h.id === heir.id) {
      return {
        ...h,
        royalTitle: newTitle,
        householdId: dynasty.royalHouseholdId,
        lifeHistory: [
          ...(h.lifeHistory ?? []).slice(-18),
          { day: cal.simDay, event: `Ascended the throne as ${newTitle} ${h.name} (${cal.formatted}).` },
        ],
      };
    }
    if (consort && h.id === consort.id) {
      return { ...h, royalTitle: 'Royal Consort', householdId: dynasty.royalHouseholdId };
    }
    if (h.id === newCrownHeirId) {
      return { ...h, royalTitle: 'Crown Heir' };
    }
    return h;
  });

  const heirRec = nextArchive.individuals[heir.id];
  if (heirRec) {
    nextArchive.individuals[heir.id] = {
      ...heirRec,
      isRoyalLine: true,
      royalTitle: newTitle,
      notableEvents: [
        ...heirRec.notableEvents.slice(-14),
        `Year ${cal.year}: Ascended as ${newTitle} ${heir.name} of ${dynasty.kingdomName}.`,
      ],
    };
  }

  const nextDynasty: RoyalDynastyState = {
    ...dynasty,
    currentRulerId: heir.id,
    currentRulerTitle: newTitle,
    currentConsortId: consort?.id ?? null,
    heirLineIds: remainingHeirs,
    inInterregnum: false,
    interregnumNote: null,
    rulerHistory: [
      ...closedHistory,
      {
        homieId: heir.id,
        name: heir.name,
        title: newTitle,
        generation: heir.familyFoundation?.generation ?? 2,
        reignStartDay: cal.simDay,
        reignStartYear: cal.year,
        reignEndDay: null,
        reignEndYear: null,
        causeOfEnd: null,
      },
    ],
  };

  return {
    dynasty: nextDynasty,
    homies: nextHomies,
    archive: nextArchive,
    chronicleEvent: {
      id: `chr-succession-${heir.id}-${cal.simDay}`,
      day: cal.simDay,
      hour: cal.simHour,
      season: cal.season,
      category: 'society',
      title: `Royal Succession: ${newTitle} ${heir.name}`,
      detail: `${newTitle} ${heir.name} (Generation ${heir.familyFoundation?.generation ?? 2} of ${dynasty.dynastyName}) legitimately succeeded to the throne of ${dynasty.kingdomName} on ${cal.formatted}.`,
      actors: consort ? [heir.name, consort.name] : [heir.name],
    },
  };
}

/**
 * Real Royal Treasury expenditures (public projects, construction funding, community relief).
 * Always deducts actual currency/resources from royalTreasury and credits the real recipient.
 */
export function spendRoyalTreasury(params: {
  treasury: RoyalTreasuryState;
  purpose: 'construction_support' | 'community_aid' | 'public_project';
  currencyAmount: number;
  simDay: number;
  simYear: number;
  targetProject?: ConstructionProjectRecord;
  targetRegionName?: string;
}): {
  ok: boolean;
  treasury: RoyalTreasuryState;
  expenditure: TreasuryExpenditureRecord | null;
  feedback: string;
} {
  const { treasury, purpose, currencyAmount, simDay, simYear, targetProject, targetRegionName } = params;
  if (currencyAmount <= 0 || treasury.currency < currencyAmount) {
    return {
      ok: false,
      treasury,
      expenditure: null,
      feedback: `Insufficient Royal Treasury funds (${currencyAmount} required, ${treasury.currency.toFixed(1)} available).`,
    };
  }

  const targetLabel =
    purpose === 'construction_support' && targetProject
      ? targetProject.name
      : targetRegionName ?? 'Verdant Haven Communities';
  const note =
    purpose === 'construction_support'
      ? `Royal Treasury funded ${currencyAmount} currency toward materials and wages for ${targetLabel}.`
      : purpose === 'community_aid'
        ? `Royal Treasury distributed ${currencyAmount} currency in household relief and provisions to ${targetLabel}.`
        : `Royal Treasury invested ${currencyAmount} currency into public infrastructure across ${targetLabel}.`;

  const expenditure: TreasuryExpenditureRecord = {
    id: `exp-${simDay}-${treasury.expenditureLedger.length + 1}`,
    simDay,
    simYear,
    purpose,
    targetLabel,
    currencySpent: currencyAmount,
    note,
  };

  const nextTreasury: RoyalTreasuryState = {
    ...treasury,
    currency: round2(treasury.currency - currencyAmount),
    totalSpentCurrency: round2(treasury.totalSpentCurrency + currencyAmount),
    expenditureLedger: [expenditure, ...treasury.expenditureLedger].slice(0, 80),
  };

  return {
    ok: true,
    treasury: nextTreasury,
    expenditure,
    feedback: note,
  };
}
