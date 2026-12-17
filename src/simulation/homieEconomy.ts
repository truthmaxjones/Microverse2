import type {
  BusinessKind,
  ChronicleEvent,
  ConstructionProjectRecord,
  EconomicTransactionRecord,
  EconomyState,
  GenealogyArchive,
  HomieBusinessRecord,
  HomieEconomicProfile,
  HomieIndividual,
  HouseholdRecord,
  KingdomSentimentState,
  MaterialRecord,
  RegionalCommunityRecord,
  ResourceItemKey,
  RoyalTreasuryState,
  TaxCategoryId,
  TaxPolicyState,
  WorldCalendarDate,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import {
  ROYAL_HOUSEHOLD_ID,
  ROYAL_PLAYER_ID,
  ROYAL_SPOUSE_ID,
  collectTaxOnFlow,
  createEmptyResourceRecord,
} from './royalDynasty';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export const RESOURCE_BASE_PRICES: Record<ResourceItemKey, number> = {
  food: 9.5,
  fresh_water: 5.5,
  timber: 11.5,
  stone_minerals: 16.0,
  crafted_goods: 28.0,
  clothing: 22.0,
  bio_fiber: 30.0,
  medicinal_herbs: 17.5,
};

export const RESOURCE_LABELS: Record<ResourceItemKey, string> = {
  food: 'Food Provisions',
  fresh_water: 'Fresh Water',
  timber: 'Timber',
  stone_minerals: 'Stone & Minerals',
  crafted_goods: 'Crafted Goods',
  clothing: 'Clothing & Cloaks',
  bio_fiber: 'Bio-Fiber',
  medicinal_herbs: 'Medicinal Herbs',
};

/** Maps construction material IDs cleanly to individual Homie/Treasury resource keys */
export function materialIdToResourceKey(materialId: string): ResourceItemKey {
  switch (materialId) {
    case 'mat-timber':
      return 'timber';
    case 'mat-clay':
    case 'mat-basalt':
    case 'mat-silicate-ore':
    case 'mat-obsidian':
      return 'stone_minerals';
    case 'mat-bio-fiber':
      return 'bio_fiber';
    case 'mat-medicinal-herbs':
      return 'medicinal_herbs';
    default:
      return 'crafted_goods';
  }
}

export function resourceKeyToTaxCategory(key: ResourceItemKey): TaxCategoryId {
  switch (key) {
    case 'food':
      return 'food_production';
    case 'fresh_water':
      return 'agriculture';
    case 'timber':
      return 'timber_plants';
    case 'stone_minerals':
      return 'stone_minerals';
    case 'crafted_goods':
    case 'clothing':
      return 'crafted_goods';
    case 'bio_fiber':
    case 'medicinal_herbs':
      return 'other_resources';
  }
}

export function getLiveResourcePrices(economy: EconomyState): Record<ResourceItemKey, number> {
  const c = economy.commodities;
  return {
    food: c.food?.currentPrice ?? RESOURCE_BASE_PRICES.food,
    fresh_water: c.fresh_water?.currentPrice ?? RESOURCE_BASE_PRICES.fresh_water,
    timber: c.timber?.currentPrice ?? RESOURCE_BASE_PRICES.timber,
    stone_minerals: c.silicate_ore?.currentPrice ?? RESOURCE_BASE_PRICES.stone_minerals,
    crafted_goods: c.crafted_tools?.currentPrice ?? RESOURCE_BASE_PRICES.crafted_goods,
    clothing: round2(((c.bio_fiber?.currentPrice ?? 26) + (c.crafted_tools?.currentPrice ?? 24)) * 0.42),
    bio_fiber: c.bio_fiber?.currentPrice ?? RESOURCE_BASE_PRICES.bio_fiber,
    medicinal_herbs: c.medicinal_herbs?.currentPrice ?? RESOURCE_BASE_PRICES.medicinal_herbs,
  };
}

export function computeHomieNetWorth(
  profile: HomieEconomicProfile,
  prices: Record<ResourceItemKey, number>,
  ownedPropertyCount = profile.propertyIds.length,
  ownedBusinessCapital = 0,
): number {
  let invValue = 0;
  for (const key of Object.keys(profile.inventory) as ResourceItemKey[]) {
    invValue += (profile.inventory[key] ?? 0) * (prices[key] ?? RESOURCE_BASE_PRICES[key]);
  }
  const toolValue = profile.toolsOwned.length * 24;
  const propertyValue = ownedPropertyCount * 120;
  return round2(
    profile.currency +
      profile.savings +
      invValue +
      toolValue +
      propertyValue +
      ownedBusinessCapital -
      profile.debts,
  );
}

export function createInitialHomieEconomicProfile(
  homie: HomieIndividual,
  seed: string,
): HomieEconomicProfile {
  const rng = createSeededRng(`${seed}:econ-init:${homie.id}`);
  const isChild =
    homie.lifeStage === 'newborn' ||
    homie.lifeStage === 'infant' ||
    homie.lifeStage === 'child';
  const isRoyal = Boolean(homie.isPlayerCharacter || homie.isRoyalSpouse);

  const inventory = createEmptyResourceRecord();
  if (!isChild) {
    inventory.food = round2(5 + rng() * 6);
    inventory.fresh_water = round2(6 + rng() * 5);
    inventory.clothing = homie.phenotype?.coldAdapted ? 3 : 2;
    if (homie.specialty === 'farmer') {
      inventory.food = round2(inventory.food + 8);
    } else if (homie.specialty === 'engineer') {
      inventory.timber = round2(5 + rng() * 4);
      inventory.stone_minerals = round2(4 + rng() * 4);
      inventory.crafted_goods = 2;
    } else if (homie.specialty === 'medic') {
      inventory.medicinal_herbs = round2(5 + rng() * 4);
    } else if (homie.specialty === 'naturalist') {
      inventory.timber = round2(4 + rng() * 3);
      inventory.bio_fiber = round2(2 + rng() * 2);
    } else if (homie.specialty === 'explorer') {
      inventory.stone_minerals = round2(4 + rng() * 3);
      inventory.timber = round2(3 + rng() * 3);
    } else {
      inventory.crafted_goods = 2;
      inventory.medicinal_herbs = 2;
    }
  }

  const toolsBySpecialty: Record<string, string[]> = {
    engineer: ['Basalt Hammer', 'Timber Square'],
    farmer: ['Terrace Hoe', 'Seed Satchel'],
    medic: ['Herbal Mortar', 'Field Poultice Kit'],
    naturalist: ['Field Compass', 'Specimen Press'],
    scientist: ['Survey Astrolabe', 'Mineral Loupe'],
    explorer: ['Ridge Pack', 'Flint Striker'],
  };

  const occupationBySpecialty: Record<string, string> = {
    engineer: 'Master Builder & Artisan',
    farmer: 'Terrace Agriculturalist',
    medic: 'Healer & Apothecary',
    naturalist: 'Forest Gatherer & Ecologist',
    scientist: 'Surveyor & Researcher',
    explorer: 'Regional Trader & Scout',
  };

  const currency = isChild
    ? 0
    : isRoyal
      ? round2(115 + rng() * 55)
      : round2(38 + rng() * 44);
  const savings = isChild
    ? 0
    : isRoyal
      ? round2(75 + rng() * 45)
      : round2(18 + rng() * 32);

  const profile: HomieEconomicProfile = {
    currency,
    savings,
    inventory,
    toolsOwned: isChild ? [] : [...(toolsBySpecialty[homie.specialty] ?? ['Multi-Tool'])],
    propertyIds: [],
    businessIds: [],
    debts: 0,
    incomeTotal: round2(currency + savings),
    expensesTotal: 0,
    taxesPaidTotal: 0,
    inheritedWealthTotal: 0,
    netWorth: 0,
    occupation: homie.royalTitle
      ? `${homie.royalTitle} · ${occupationBySpecialty[homie.specialty] ?? 'Steward'}`
      : isChild
        ? 'Dependent Youth'
        : (occupationBySpecialty[homie.specialty] ?? 'Settler'),
    employerBusinessId: null,
    recentTransactions: [],
  };

  profile.netWorth = computeHomieNetWorth(profile, RESOURCE_BASE_PRICES, 0, 0);
  return profile;
}

/**
 * Initializes individual wealth profiles, distinct Households, autonomous Businesses,
 * and Construction ownership links idempotently for New Games or migrated legacy saves.
 */
export function initializeEconomyEntities(params: {
  homies: HomieIndividual[];
  regionalCommunities: RegionalCommunityRecord[];
  constructionProjects: ConstructionProjectRecord[];
  economy: EconomyState;
  simDay: number;
  seed: string;
  existingHouseholds?: HouseholdRecord[];
  existingBusinesses?: HomieBusinessRecord[];
}): {
  homies: HomieIndividual[];
  households: HouseholdRecord[];
  businesses: HomieBusinessRecord[];
  constructionProjects: ConstructionProjectRecord[];
} {
  const {
    regionalCommunities,
    economy,
    simDay,
    seed,
  } = params;
  const prices = getLiveResourcePrices(economy);

  const homies = params.homies.map((h) => ({
    ...h,
    economicProfile: h.economicProfile
      ? {
          ...h.economicProfile,
          inventory: { ...createEmptyResourceRecord(), ...h.economicProfile.inventory },
          toolsOwned: [...h.economicProfile.toolsOwned],
          propertyIds: [...h.economicProfile.propertyIds],
          businessIds: [...h.economicProfile.businessIds],
          recentTransactions: [...h.economicProfile.recentTransactions],
        }
      : createInitialHomieEconomicProfile(h, seed),
  }));

  // Build or hydrate Households (distinguishing household shared pools from individual private wealth)
  let households: HouseholdRecord[] =
    Array.isArray(params.existingHouseholds) && params.existingHouseholds.length > 0
      ? params.existingHouseholds.map((hh) => ({
          ...hh,
          memberIds: [...hh.memberIds],
          sharedInventory: { ...createEmptyResourceRecord(), ...hh.sharedInventory },
          sharedPropertyIds: [...hh.sharedPropertyIds],
        }))
      : [];

  if (households.length === 0) {
    const assigned = new Set<string>();

    // Royal Household first if royal founders exist
    const royalMembers = homies.filter(
      (h) => h.id === ROYAL_PLAYER_ID || h.id === ROYAL_SPOUSE_ID || h.householdId === ROYAL_HOUSEHOLD_ID,
    );
    if (royalMembers.length > 0) {
      const head = royalMembers.find((h) => h.isPlayerCharacter) ?? royalMembers[0];
      const inv = createEmptyResourceRecord();
      inv.food = 14;
      inv.fresh_water = 14;
      inv.timber = 8;
      inv.clothing = 4;
      households.push({
        id: ROYAL_HOUSEHOLD_ID,
        name: `Royal Household of ${head.name}`,
        regionId: head.regionId ?? 'reg-origin-01',
        headHomieId: head.id,
        memberIds: royalMembers.map((m) => m.id),
        accessRule: 'royal_household',
        sharedCurrency: 120,
        sharedInventory: inv,
        sharedPropertyIds: ['prop-royal-hall'],
        monthlyIncomeEstimate: 85,
        monthlyExpenseEstimate: 38,
        isRoyalHousehold: true,
      });
      for (const m of royalMembers) {
        m.householdId = ROYAL_HOUSEHOLD_ID;
        assigned.add(m.id);
      }
    }

    // Group remaining Homies by partner pair or bloodline+region
    let hhIndex = 1;
    for (const h of homies) {
      if (assigned.has(h.id)) continue;
      const partner = h.partnerId ? homies.find((p) => p.id === h.partnerId && !assigned.has(p.id)) : undefined;
      const members = partner ? [h, partner] : [h];
      const hhId = `hh-fam-${String(hhIndex++).padStart(2, '0')}`;
      const inv = createEmptyResourceRecord();
      inv.food = 8;
      inv.fresh_water = 8;
      inv.timber = 4;
      const reg = regionalCommunities.find((r) => r.id === (h.regionId ?? 'reg-origin-01'));
      households.push({
        id: hhId,
        name: partner ? `${h.name} & ${partner.name} Household` : `${h.name} Household`,
        regionId: h.regionId ?? 'reg-origin-01',
        headHomieId: h.id,
        memberIds: members.map((m) => m.id),
        accessRule: 'equal_adult_access',
        sharedCurrency: 36,
        sharedInventory: inv,
        sharedPropertyIds: [`prop-hearth-${hhId}`],
        monthlyIncomeEstimate: 42,
        monthlyExpenseEstimate: 24,
        isRoyalHousehold: false,
      });
      for (const m of members) {
        m.householdId = hhId;
        if (!m.economicProfile!.propertyIds.includes(`prop-hearth-${hhId}`)) {
          m.economicProfile!.propertyIds.push(`prop-hearth-${hhId}`);
        }
        assigned.add(m.id);
      }
      if (!reg) continue;
    }
  } else {
    // Ensure every living Homie has a valid householdId
    const hhMap = new Map(households.map((hh) => [hh.id, hh]));
    for (const h of homies) {
      if (!h.householdId || !hhMap.has(h.householdId)) {
        const parentHh = h.parentIds
          ?.map((pid) => homies.find((p) => p.id === pid)?.householdId)
          .find((id) => id && hhMap.has(id));
        const fallback = parentHh ? hhMap.get(parentHh)! : households[0];
        if (fallback) {
          h.householdId = fallback.id;
          if (!fallback.memberIds.includes(h.id)) fallback.memberIds.push(h.id);
        }
      }
    }
  }

  // Build or hydrate autonomous Homie Businesses
  let businesses: HomieBusinessRecord[] =
    Array.isArray(params.existingBusinesses) && params.existingBusinesses.length > 0
      ? params.existingBusinesses.map((b) => ({
          ...b,
          employeeIds: [...b.employeeIds],
          inventory: { ...b.inventory },
        }))
      : [];

  if (businesses.length === 0) {
    const businessSpecs: Array<{
      id: string;
      name: string;
      kind: BusinessKind;
      specialty: HomieIndividual['specialty'];
      outputResource: ResourceItemKey;
      wagePerDay: number;
    }> = [
      {
        id: 'biz-haven-smithy',
        name: 'Haven Basalt & Timber Works',
        kind: 'craft_smithy',
        specialty: 'engineer',
        outputResource: 'crafted_goods',
        wagePerDay: 9,
      },
      {
        id: 'biz-terrace-farm',
        name: 'Sunridge Terrace Farmstead',
        kind: 'farmstead',
        specialty: 'farmer',
        outputResource: 'food',
        wagePerDay: 7.5,
      },
      {
        id: 'biz-canopy-apothecary',
        name: 'Verdant Botanical Apothecary',
        kind: 'apothecary',
        specialty: 'medic',
        outputResource: 'medicinal_herbs',
        wagePerDay: 8,
      },
      {
        id: 'biz-timber-mill',
        name: 'Highland Timber & Fiber Mill',
        kind: 'timber_mill',
        specialty: 'naturalist',
        outputResource: 'timber',
        wagePerDay: 7.5,
      },
      {
        id: 'biz-stone-quarry',
        name: 'Meridian Silicate Quarry',
        kind: 'stone_quarry',
        specialty: 'explorer',
        outputResource: 'stone_minerals',
        wagePerDay: 8.5,
      },
    ];

    const usedOwners = new Set<string>();
    for (const spec of businessSpecs) {
      const owner =
        homies.find(
          (h) =>
            !h.isPlayerCharacter &&
            !usedOwners.has(h.id) &&
            h.specialty === spec.specialty &&
            h.ageYears >= 18,
        ) ??
        homies.find((h) => !h.isPlayerCharacter && !usedOwners.has(h.id) && h.ageYears >= 18);
      if (!owner) continue;
      usedOwners.add(owner.id);

      const employee = homies.find(
        (h) =>
          h.id !== owner.id &&
          !h.isPlayerCharacter &&
          h.ageYears >= 18 &&
          (h.regionId === owner.regionId || h.partnerId === owner.id) &&
          !h.economicProfile?.employerBusinessId,
      );

      const biz: HomieBusinessRecord = {
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        regionId: owner.regionId ?? 'reg-origin-01',
        ownerId: owner.id,
        ownerName: owner.name,
        employeeIds: employee ? [employee.id] : [],
        wagePerDay: spec.wagePerDay,
        operatingCapital: 68,
        inventory: { [spec.outputResource]: 6 },
        outputResource: spec.outputResource,
        lifetimeRevenue: 0,
        lifetimeExpenses: 0,
        lifetimeTaxesPaid: 0,
        status: 'active',
        foundedDay: simDay,
      };
      businesses.push(biz);
      owner.economicProfile!.businessIds.push(biz.id);
      owner.economicProfile!.occupation = `Owner · ${biz.name}`;
      if (employee) {
        employee.economicProfile!.employerBusinessId = biz.id;
      }
    }
  }

  // Hydrate Construction Project Ownership & Material Contributors cleanly (Operation 10 Integration)
  const constructionProjects = params.constructionProjects.map((proj) => {
    if (proj.ownerType && proj.ownerName && Array.isArray(proj.materialContributors)) {
      return proj;
    }
    const proposer = homies.find((h) => h.id === proj.proposedById);
    const isCommunityCivic =
      proj.kind === 'water_works' ||
      proj.kind === 'road' ||
      proj.kind === 'bridge' ||
      proj.kind === 'gathering_hall' ||
      proj.kind === 'defense_wall';
    const ownerType: ConstructionProjectRecord['ownerType'] = isCommunityCivic
      ? 'community'
      : proposer?.isPlayerCharacter
        ? 'royal'
        : proposer?.householdId
          ? 'household'
          : 'individual';
    const ownerId =
      ownerType === 'community'
        ? proj.regionId
        : ownerType === 'household'
          ? proposer!.householdId!
          : (proposer?.id ?? proj.regionId);
    const hh = households.find((x) => x.id === ownerId);
    const ownerName =
      ownerType === 'community'
        ? `${proj.regionName} Community`
        : ownerType === 'household'
          ? (hh?.name ?? `${proposer?.name ?? 'Settler'} Household`)
          : (proposer?.name ?? proj.regionName);

    if (ownerType === 'individual' && proposer && !proposer.economicProfile!.propertyIds.includes(proj.id)) {
      proposer.economicProfile!.propertyIds.push(proj.id);
    } else if (ownerType === 'household' && hh && !hh.sharedPropertyIds.includes(proj.id)) {
      hh.sharedPropertyIds.push(proj.id);
    }

    return {
      ...proj,
      ownerType,
      ownerId,
      ownerName,
      materialContributors: Array.isArray(proj.materialContributors) ? proj.materialContributors : [],
      treasuryFundedCurrency: proj.treasuryFundedCurrency ?? 0,
    };
  });

  // Recompute accurate net worths for all Homies
  for (const h of homies) {
    const ownedBizCap = businesses
      .filter((b) => b.ownerId === h.id)
      .reduce((acc, b) => acc + b.operatingCapital, 0);
    h.economicProfile!.netWorth = computeHomieNetWorth(
      h.economicProfile!,
      prices,
      h.economicProfile!.propertyIds.length,
      ownedBizCap,
    );
  }

  return { homies, households, businesses, constructionProjects };
}

function recordTransaction(
  ledger: EconomicTransactionRecord[],
  tx: EconomicTransactionRecord,
  homieMap: Map<string, HomieIndividual>,
): void {
  ledger.unshift(tx);
  const fromH = homieMap.get(tx.fromEntityId);
  if (fromH?.economicProfile) {
    fromH.economicProfile.recentTransactions = [
      tx,
      ...fromH.economicProfile.recentTransactions,
    ].slice(0, 16);
  }
  const toH = homieMap.get(tx.toEntityId);
  if (toH?.economicProfile && tx.toEntityId !== tx.fromEntityId) {
    toH.economicProfile.recentTransactions = [
      tx,
      ...toH.economicProfile.recentTransactions,
    ].slice(0, 16);
  }
}

/**
 * Operation 10 & 12 & 14 Integrated Economic Tick:
 * - Production -> single-point taxation -> personal/business inventory
 * - Business wages -> single-point currency income tax -> savings/spending
 * - Balanced double-entry purchases & barter (no phantom money or duplicated goods)
 * - Construction material transfers from Homie/household pools & property maintenance
 * - Realistic Homie memories & loyalty responses to taxation
 */
export function stepLivingEconomyAndTaxation(params: {
  homies: HomieIndividual[];
  households: HouseholdRecord[];
  businesses: HomieBusinessRecord[];
  constructionProjects: ConstructionProjectRecord[];
  materials: MaterialRecord[];
  economy: EconomyState;
  taxPolicy: TaxPolicyState;
  royalTreasury: RoyalTreasuryState;
  kingdomSentiment: KingdomSentimentState;
  auditedLedger: EconomicTransactionRecord[];
  simDay: number;
  simYear: number;
  stepHours: number;
  seed: string;
}): {
  homies: HomieIndividual[];
  households: HouseholdRecord[];
  businesses: HomieBusinessRecord[];
  constructionProjects: ConstructionProjectRecord[];
  royalTreasury: RoyalTreasuryState;
  auditedLedger: EconomicTransactionRecord[];
} {
  const {
    economy,
    taxPolicy,
    kingdomSentiment,
    simDay,
    simYear,
    stepHours,
    seed,
  } = params;

  const dayFrac = clamp(stepHours / 24, 0.01, 2.5);
  const prices = getLiveResourcePrices(economy);
  const rng = createSeededRng(`${seed}:econ-step:${simDay}:${Math.round(stepHours * 10)}`);

  const homies = params.homies.map((h) => ({
    ...h,
    economicProfile: h.economicProfile
      ? {
          ...h.economicProfile,
          inventory: { ...createEmptyResourceRecord(), ...h.economicProfile.inventory },
          toolsOwned: [...h.economicProfile.toolsOwned],
          propertyIds: [...h.economicProfile.propertyIds],
          businessIds: [...h.economicProfile.businessIds],
          recentTransactions: [...h.economicProfile.recentTransactions],
        }
      : createInitialHomieEconomicProfile(h, seed),
  }));

  const households = params.households.map((hh) => ({
    ...hh,
    memberIds: [...hh.memberIds],
    sharedInventory: { ...createEmptyResourceRecord(), ...hh.sharedInventory },
    sharedPropertyIds: [...hh.sharedPropertyIds],
  }));

  const businesses = params.businesses.map((b) => ({
    ...b,
    employeeIds: [...b.employeeIds],
    inventory: { ...b.inventory },
  }));

  const constructionProjects = params.constructionProjects.map((p) => ({
    ...p,
    materials: p.materials.map((m) => ({ ...m })),
    materialContributors: [...(p.materialContributors ?? [])],
  }));

  const royalTreasury: RoyalTreasuryState = {
    ...params.royalTreasury,
    resources: { ...createEmptyResourceRecord(), ...params.royalTreasury.resources },
    taxLedger: [...params.royalTreasury.taxLedger],
    expenditureLedger: [...params.royalTreasury.expenditureLedger],
  };

  const auditedLedger = [...params.auditedLedger];
  const homieMap = new Map(homies.map((h) => [h.id, h]));
  const householdMap = new Map(households.map((hh) => [hh.id, hh]));
  let txSeq = auditedLedger.length + 1;

  const prodMult = kingdomSentiment.productivityMultiplier;
  const tradeMult = kingdomSentiment.tradeActivityMultiplier;
  const saveMult = kingdomSentiment.savingsIncentiveMultiplier;

  // 1. INDIVIDUAL AUTONOMOUS RESOURCE PRODUCTION (taxed once at harvest/creation)
  for (const h of homies) {
    const prof = h.economicProfile!;
    // Children / newborns / infants do not work for production wages
    if (
      h.lifeStage === 'newborn' ||
      h.lifeStage === 'infant' ||
      h.lifeStage === 'child'
    ) {
      continue;
    }

    const energyFactor = clamp(h.needs.energy / 80, 0.35, 1.15);
    const skillLevel =
      h.specialty === 'farmer'
        ? (h.skillDomains?.agriculture?.level ?? 1)
        : h.specialty === 'engineer'
          ? (h.skillDomains?.crafting?.level ?? 1)
          : h.specialty === 'medic'
            ? (h.skillDomains?.medicine?.level ?? 1)
            : (h.skillDomains?.gathering?.level ?? 1);
    const producedResource: ResourceItemKey =
      h.specialty === 'farmer'
        ? 'food'
        : h.specialty === 'engineer'
          ? 'crafted_goods'
          : h.specialty === 'medic'
            ? 'medicinal_herbs'
            : h.specialty === 'naturalist'
              ? 'timber'
              : h.specialty === 'explorer'
                ? 'stone_minerals'
                : 'fresh_water';

    const rawUnits = round2((0.95 + skillLevel * 0.28) * energyFactor * prodMult * dayFrac);
    if (rawUnits >= 0.05) {
      const taxCat = resourceKeyToTaxCategory(producedResource);
      // Royal sovereign's own household production is exempt from self-taxation; citizens & businesses pay honestly
      const taxRes = h.isPlayerCharacter
        ? { collected: 0, remaining: rawUnits, record: null }
        : collectTaxOnFlow({
            policy: taxPolicy,
            treasury: royalTreasury,
            homieId: h.id,
            homieName: h.name,
            householdId: h.householdId ?? 'community',
            category: taxCat,
            unit: producedResource,
            taxableAmount: rawUnits,
            simDay,
            simYear,
            overthrown: kingdomSentiment.overthrown,
          });

      prof.inventory[producedResource] = round2(
        (prof.inventory[producedResource] ?? 0) + taxRes.remaining,
      );
      const unitVal = prices[producedResource] ?? RESOURCE_BASE_PRICES[producedResource];
      prof.incomeTotal = round2(prof.incomeTotal + rawUnits * unitVal);
      if (taxRes.collected > 0) {
        prof.taxesPaidTotal = round2(prof.taxesPaidTotal + taxRes.collected * unitVal);
      }

      recordTransaction(
        auditedLedger,
        {
          id: `tx-${simDay}-${txSeq++}`,
          simDay,
          simYear,
          kind: 'production',
          fromEntityId: 'world-nature',
          fromLabel: 'World Resources',
          toEntityId: h.id,
          toLabel: h.name,
          currencyAmount: 0,
          resourceKey: producedResource,
          resourceAmount: taxRes.remaining,
          unitPrice: unitVal,
          taxWithheld: taxRes.collected,
          note: `Produced ${rawUnits} ${RESOURCE_LABELS[producedResource]} (${taxRes.collected} taxed to Royal Treasury, ${taxRes.remaining} retained).`,
        },
        homieMap,
      );
    }

    // Household shared contribution (15% of surplus food/water shared with household pool; no double tax!)
    const hh = h.householdId ? householdMap.get(h.householdId) : undefined;
    if (hh && prof.inventory.food > 8) {
      const shareFood = round2(Math.min(1.5 * dayFrac, prof.inventory.food - 6));
      if (shareFood > 0.05) {
        prof.inventory.food = round2(prof.inventory.food - shareFood);
        hh.sharedInventory.food = round2(hh.sharedInventory.food + shareFood);
      }
    }

    // Individual ruler opinion & loyalty update based on active tax pressure
    if (!h.isPlayerCharacter && !h.isRoyalSpouse) {
      const prevLoyalty = h.loyaltyToCrown ?? 78;
      const personalTarget = clamp(
        kingdomSentiment.loyaltyScore + (h.personality.cooperation - 65) * 0.25,
        0,
        100,
      );
      h.loyaltyToCrown = Math.round(prevLoyalty + (personalTarget - prevLoyalty) * clamp(dayFrac * 0.35, 0.05, 0.6));
      if (taxPolicy.globalRatePct >= 75) {
        h.rulerMemorySummary = `Resents crushing ${taxPolicy.globalRatePct}% taxation draining livelihood and savings.`;
      } else if (taxPolicy.globalRatePct >= 45) {
        h.rulerMemorySummary = `Strained by heavy ${taxPolicy.globalRatePct}% royal levies.`;
      } else if (taxPolicy.globalRatePct <= 15) {
        h.rulerMemorySummary = `Appreciates fair ${taxPolicy.globalRatePct}% taxation allowing private savings.`;
      } else {
        h.rulerMemorySummary = `Accepts moderate ${taxPolicy.globalRatePct}% kingdom taxes.`;
      }
    }
  }

  // 2. AUTONOMOUS BUSINESSES: WAGES, COMMERCIAL OUTPUT & MARKET TRADE
  for (const biz of businesses) {
    const owner = homieMap.get(biz.ownerId);
    if (!owner?.economicProfile) {
      biz.status = 'closed';
      continue;
    }

    // Produce commercial goods into business inventory (single-point production tax)
    const activeEmployees = biz.employeeIds
      .map((eid) => homieMap.get(eid))
      .filter((e): e is NonNullable<typeof e> => Boolean(e && e.economicProfile));
    const laborPower = 1 + activeEmployees.length * 0.75;
    const outputUnits = round2(1.4 * laborPower * prodMult * dayFrac);
    const outRes = biz.outputResource;
    const outPrice = prices[outRes] ?? RESOURCE_BASE_PRICES[outRes];

    if (outputUnits > 0.05) {
      const prodTax = collectTaxOnFlow({
        policy: taxPolicy,
        treasury: royalTreasury,
        homieId: owner.id,
        homieName: biz.name,
        householdId: owner.householdId ?? 'community',
        category: resourceKeyToTaxCategory(outRes),
        unit: outRes,
        taxableAmount: outputUnits,
        simDay,
        simYear,
        overthrown: kingdomSentiment.overthrown,
      });
      biz.inventory[outRes] = round2((biz.inventory[outRes] ?? 0) + prodTax.remaining);
      biz.lifetimeTaxesPaid = round2(biz.lifetimeTaxesPaid + prodTax.collected * outPrice);
    }

    // Pay real wages from business operatingCapital to employees (taxed once as currency_income)
    for (const emp of activeEmployees) {
      const grossWage = round2(biz.wagePerDay * dayFrac);
      const affordableWage = round2(Math.min(grossWage, Math.max(0, biz.operatingCapital)));
      if (affordableWage >= 0.1) {
        biz.operatingCapital = round2(biz.operatingCapital - affordableWage);
        biz.lifetimeExpenses = round2(biz.lifetimeExpenses + affordableWage);

        const wageTax = collectTaxOnFlow({
          policy: taxPolicy,
          treasury: royalTreasury,
          homieId: emp.id,
          homieName: emp.name,
          householdId: emp.householdId ?? 'community',
          category: 'currency_income',
          unit: 'currency',
          taxableAmount: affordableWage,
          simDay,
          simYear,
          overthrown: kingdomSentiment.overthrown,
        });

        const toSavings = round2(wageTax.remaining * clamp(0.28 * saveMult, 0.04, 0.45));
        const toCash = round2(wageTax.remaining - toSavings);
        emp.economicProfile!.currency = round2(emp.economicProfile!.currency + toCash);
        emp.economicProfile!.savings = round2(emp.economicProfile!.savings + toSavings);
        emp.economicProfile!.incomeTotal = round2(emp.economicProfile!.incomeTotal + affordableWage);
        emp.economicProfile!.taxesPaidTotal = round2(
          emp.economicProfile!.taxesPaidTotal + wageTax.collected,
        );

        recordTransaction(
          auditedLedger,
          {
            id: `tx-${simDay}-${txSeq++}`,
            simDay,
            simYear,
            kind: 'wage',
            fromEntityId: biz.id,
            fromLabel: biz.name,
            toEntityId: emp.id,
            toLabel: emp.name,
            currencyAmount: wageTax.remaining,
            taxWithheld: wageTax.collected,
            note: `Wage payment (${affordableWage} gross, ${wageTax.collected} income tax, ${wageTax.remaining} net).`,
          },
          homieMap,
        );
      } else {
        biz.status = 'strained';
      }
    }

    // Balanced autonomous sales from business inventory to Homies who need supplies
    const stock = biz.inventory[outRes] ?? 0;
    if (stock >= 0.8 && tradeMult > 0.2) {
      const buyer = homies.find(
        (cand) =>
          cand.id !== owner.id &&
          cand.economicProfile &&
          cand.economicProfile.currency >= outPrice * 0.6 &&
          (cand.economicProfile.inventory[outRes] ?? 0) < (outRes === 'food' ? 9 : 4),
      );
      if (buyer && rng() < clamp(0.55 * tradeMult * dayFrac, 0.08, 0.92)) {
        const qty = round2(Math.min(stock, 1.0 * tradeMult));
        const grossCost = round2(qty * outPrice);
        if (buyer.economicProfile!.currency >= grossCost && qty > 0.1) {
          // Strict double-entry conservation: buyer pays grossCost, receives qty; business loses qty, gets net after trade_business tax
          buyer.economicProfile!.currency = round2(buyer.economicProfile!.currency - grossCost);
          buyer.economicProfile!.expensesTotal = round2(buyer.economicProfile!.expensesTotal + grossCost);
          buyer.economicProfile!.inventory[outRes] = round2(
            (buyer.economicProfile!.inventory[outRes] ?? 0) + qty,
          );
          biz.inventory[outRes] = round2(Math.max(0, stock - qty));

          const tradeTax = collectTaxOnFlow({
            policy: taxPolicy,
            treasury: royalTreasury,
            homieId: owner.id,
            homieName: owner.name,
            householdId: owner.householdId ?? 'community',
            category: 'trade_business',
            unit: 'currency',
            taxableAmount: grossCost,
            simDay,
            simYear,
            overthrown: kingdomSentiment.overthrown,
          });

          const ownerDraw = round2(tradeTax.remaining * 0.35);
          const bizRetained = round2(tradeTax.remaining - ownerDraw);
          biz.operatingCapital = round2(biz.operatingCapital + bizRetained);
          biz.lifetimeRevenue = round2(biz.lifetimeRevenue + grossCost);
          biz.lifetimeTaxesPaid = round2(biz.lifetimeTaxesPaid + tradeTax.collected);

          owner.economicProfile!.currency = round2(owner.economicProfile!.currency + ownerDraw);
          owner.economicProfile!.incomeTotal = round2(owner.economicProfile!.incomeTotal + ownerDraw);
          owner.economicProfile!.taxesPaidTotal = round2(
            owner.economicProfile!.taxesPaidTotal + tradeTax.collected,
          );

          recordTransaction(
            auditedLedger,
            {
              id: `tx-${simDay}-${txSeq++}`,
              simDay,
              simYear,
              kind: 'trade',
              fromEntityId: buyer.id,
              fromLabel: buyer.name,
              toEntityId: biz.id,
              toLabel: biz.name,
              currencyAmount: grossCost,
              resourceKey: outRes,
              resourceAmount: qty,
              unitPrice: outPrice,
              taxWithheld: tradeTax.collected,
              note: `${buyer.name} bought ${qty} ${RESOURCE_LABELS[outRes]} from ${biz.name} (${tradeTax.collected} trade tax).`,
            },
            homieMap,
          );
        }
      }
    }

    biz.status =
      biz.operatingCapital < 15
        ? 'strained'
        : biz.operatingCapital > 95 && biz.lifetimeRevenue > 60
          ? 'thriving'
          : 'active';
  }

  // 3. DAILY CONSUMPTION, BARTER & DEBT OBLIGATIONS (no infinite food or money!)
  for (const h of homies) {
    const prof = h.economicProfile!;
    const foodNeeded = round2(0.55 * dayFrac);
    if (prof.inventory.food >= foodNeeded) {
      prof.inventory.food = round2(prof.inventory.food - foodNeeded);
    } else {
      // Draw from household shared pool if available (explicit household access rule!)
      const hh = h.householdId ? householdMap.get(h.householdId) : undefined;
      if (hh && hh.sharedInventory.food >= foodNeeded) {
        hh.sharedInventory.food = round2(hh.sharedInventory.food - foodNeeded);
      } else if (prof.currency >= prices.food * foodNeeded) {
        // Emergency purchase from community stores
        const spend = round2(prices.food * foodNeeded);
        prof.currency = round2(prof.currency - spend);
        prof.expensesTotal = round2(prof.expensesTotal + spend);
      } else {
        // Explicit debt obligation for emergency rations if insolvent
        const deficitCost = round2(prices.food * foodNeeded);
        prof.debts = round2(prof.debts + deficitCost);
        prof.expensesTotal = round2(prof.expensesTotal + deficitCost);
      }
    }

    // Repay debt automatically when Homie accumulates surplus currency
    if (prof.debts > 0.5 && prof.currency > 18) {
      const payment = round2(Math.min(prof.debts, (prof.currency - 12) * 0.5));
      if (payment >= 0.25) {
        prof.currency = round2(prof.currency - payment);
        prof.debts = round2(Math.max(0, prof.debts - payment));
        recordTransaction(
          auditedLedger,
          {
            id: `tx-${simDay}-${txSeq++}`,
            simDay,
            simYear,
            kind: 'debt_payment',
            fromEntityId: h.id,
            fromLabel: h.name,
            toEntityId: 'community-credit',
            toLabel: 'Community Stores',
            currencyAmount: payment,
            note: `${h.name} repaid ${payment} toward personal debt obligations.`,
          },
          homieMap,
        );
      }
    }
  }

  // 4. OPERATION 10 INTEGRATION: HOMIES SUPPLY REAL MATERIALS TO ACTIVE CONSTRUCTION PROJECTS
  for (const proj of constructionProjects) {
    if (proj.stage !== 'gathering_materials' && proj.stage !== 'site_prep') continue;
    for (const line of proj.materials) {
      const needed = round2(line.required - line.delivered);
      if (needed <= 0.05) continue;
      const resKey = materialIdToResourceKey(line.materialId);
      const contributor = homies.find(
        (h) =>
          (h.regionId === proj.regionId || proj.assignedWorkers.some((w) => w.homieId === h.id)) &&
          (h.economicProfile?.inventory[resKey] ?? 0) >= 1.5,
      );
      if (contributor?.economicProfile) {
        const give = round2(Math.min(needed, 1.2 * dayFrac, contributor.economicProfile.inventory[resKey] - 0.5));
        if (give >= 0.2) {
          contributor.economicProfile.inventory[resKey] = round2(
            contributor.economicProfile.inventory[resKey] - give,
          );
          line.delivered = round2(Math.min(line.required, line.delivered + give));
          const existingContrib = proj.materialContributors!.find(
            (c) => c.homieId === contributor.id && c.materialId === line.materialId,
          );
          if (existingContrib) {
            existingContrib.amount = round2(existingContrib.amount + give);
          } else {
            proj.materialContributors!.push({
              homieId: contributor.id,
              homieName: contributor.name,
              materialId: line.materialId,
              amount: give,
            });
          }
          recordTransaction(
            auditedLedger,
            {
              id: `tx-${simDay}-${txSeq++}`,
              simDay,
              simYear,
              kind: 'construction_material',
              fromEntityId: contributor.id,
              fromLabel: contributor.name,
              toEntityId: proj.id,
              toLabel: proj.name,
              currencyAmount: 0,
              resourceKey: resKey,
              resourceAmount: give,
              note: `${contributor.name} delivered ${give} ${line.materialName} to ${proj.name}.`,
            },
            homieMap,
          );
        }
      }
    }
  }

  // 5. ENACTED ROYAL LAW DAILY TREASURY UPKEEP
  const lawUpkeep = round2(
    taxPolicy.laws
      .filter((l) => l.enacted && l.treasuryUpkeepPerDay > 0)
      .reduce((acc, l) => acc + l.treasuryUpkeepPerDay, 0) * dayFrac,
  );
  if (lawUpkeep > 0 && royalTreasury.currency >= lawUpkeep) {
    royalTreasury.currency = round2(royalTreasury.currency - lawUpkeep);
    royalTreasury.totalSpentCurrency = round2(royalTreasury.totalSpentCurrency + lawUpkeep);
  }

  // 6. RECOMPUTE ALL HOMIE NET WORTHS & HOUSEHOLD SUMMARIES
  for (const h of homies) {
    const ownedBizCap = businesses
      .filter((b) => b.ownerId === h.id)
      .reduce((acc, b) => acc + b.operatingCapital, 0);
    h.economicProfile!.netWorth = computeHomieNetWorth(
      h.economicProfile!,
      prices,
      h.economicProfile!.propertyIds.length,
      ownedBizCap,
    );
  }

  for (const hh of households) {
    hh.memberIds = homies.filter((h) => h.householdId === hh.id).map((h) => h.id);
    if (!hh.memberIds.includes(hh.headHomieId) && hh.memberIds.length > 0) {
      hh.headHomieId = hh.memberIds[0];
    }
  }

  return {
    homies,
    households,
    businesses,
    constructionProjects,
    royalTreasury,
    auditedLedger: auditedLedger.slice(0, 140),
  };
}

/**
 * Processes exact, conservation-preserving inheritance when a Homie dies:
 * - Settles debts from liquid estate first.
 * - Transfers remaining currency, savings, inventory, tools, properties, and businesses
 *   to living spouse and/or biological children (or household members if childless/unpartnered).
 * - Preserves full inheritance summary & heirIds in permanent GenealogyArchive.
 */
export function processHomieEstateInheritance(params: {
  deceased: HomieIndividual;
  deathDate: WorldCalendarDate;
  livingHomies: HomieIndividual[];
  households: HouseholdRecord[];
  businesses: HomieBusinessRecord[];
  constructionProjects: ConstructionProjectRecord[];
  archive: GenealogyArchive;
  auditedLedger: EconomicTransactionRecord[];
  economy: EconomyState;
}): {
  livingHomies: HomieIndividual[];
  households: HouseholdRecord[];
  businesses: HomieBusinessRecord[];
  constructionProjects: ConstructionProjectRecord[];
  archive: GenealogyArchive;
  auditedLedger: EconomicTransactionRecord[];
  chronicleEvent: ChronicleEvent | null;
} {
  const { deceased, deathDate, economy } = params;
  const prof = deceased.economicProfile;
  if (!prof) {
    return {
      livingHomies: params.livingHomies,
      households: params.households,
      businesses: params.businesses,
      constructionProjects: params.constructionProjects,
      archive: params.archive,
      auditedLedger: params.auditedLedger,
      chronicleEvent: null,
    };
  }

  const prices = getLiveResourcePrices(economy);
  const livingHomies = params.livingHomies.map((h) => ({
    ...h,
    economicProfile: h.economicProfile
      ? {
          ...h.economicProfile,
          inventory: { ...createEmptyResourceRecord(), ...h.economicProfile.inventory },
          toolsOwned: [...h.economicProfile.toolsOwned],
          propertyIds: [...h.economicProfile.propertyIds],
          businessIds: [...h.economicProfile.businessIds],
          recentTransactions: [...h.economicProfile.recentTransactions],
        }
      : undefined,
  }));
  const households = params.households.map((hh) => ({
    ...hh,
    memberIds: hh.memberIds.filter((id) => id !== deceased.id),
    sharedInventory: { ...createEmptyResourceRecord(), ...hh.sharedInventory },
    sharedPropertyIds: [...hh.sharedPropertyIds],
  }));
  const businesses = params.businesses.map((b) => ({
    ...b,
    employeeIds: b.employeeIds.filter((id) => id !== deceased.id),
  }));
  const constructionProjects = params.constructionProjects.map((p) => ({ ...p }));
  const archive: GenealogyArchive = {
    ...params.archive,
    individuals: { ...params.archive.individuals },
  };
  const auditedLedger = [...params.auditedLedger];
  const homieMap = new Map(livingHomies.map((h) => [h.id, h]));

  // Identify legitimate heirs: living spouse + living biological children (fallback: household members)
  const heirs: HomieIndividual[] = [];
  if (deceased.partnerId && homieMap.has(deceased.partnerId)) {
    heirs.push(homieMap.get(deceased.partnerId)!);
  }
  for (const cid of deceased.childIds ?? []) {
    const child = homieMap.get(cid);
    if (child && !heirs.some((e) => e.id === child.id)) {
      heirs.push(child);
    }
  }
  if (heirs.length === 0 && deceased.householdId) {
    for (const member of livingHomies) {
      if (member.householdId === deceased.householdId) heirs.push(member);
    }
  }

  // Settle debts honestly from liquid estate before distribution
  const grossLiquid = round2(prof.currency + prof.savings);
  const debtSettled = round2(Math.min(grossLiquid, prof.debts));
  const netLiquid = round2(Math.max(0, grossLiquid - debtSettled));

  let summaryText: string;
  const heirIds = heirs.map((h) => h.id);

  if (heirs.length > 0) {
    const primaryHeir = heirs[0];
    const shareCurrency = round2(netLiquid / heirs.length);

    for (const heir of heirs) {
      if (!heir.economicProfile) continue;
      heir.economicProfile.currency = round2(heir.economicProfile.currency + shareCurrency);
      heir.economicProfile.inheritedWealthTotal = round2(
        heir.economicProfile.inheritedWealthTotal + shareCurrency,
      );

      recordTransaction(
        auditedLedger,
        {
          id: `tx-inherit-${deathDate.simDay}-${deceased.id}-${heir.id}`,
          simDay: deathDate.simDay,
          simYear: deathDate.year,
          kind: 'inheritance',
          fromEntityId: deceased.id,
          fromLabel: `${deceased.name} Estate`,
          toEntityId: heir.id,
          toLabel: heir.name,
          currencyAmount: shareCurrency,
          note: `Inherited ${shareCurrency} currency from ${deceased.name}'s estate.`,
        },
        homieMap,
      );
    }

    // Transfer tangible inventory, tools, properties & businesses cleanly to primary heir (zero duplication!)
    if (primaryHeir.economicProfile) {
      for (const key of Object.keys(prof.inventory) as ResourceItemKey[]) {
        const amt = prof.inventory[key] ?? 0;
        if (amt > 0) {
          primaryHeir.economicProfile.inventory[key] = round2(
            (primaryHeir.economicProfile.inventory[key] ?? 0) + amt,
          );
        }
      }
      for (const tool of prof.toolsOwned) {
        if (!primaryHeir.economicProfile.toolsOwned.includes(tool)) {
          primaryHeir.economicProfile.toolsOwned.push(tool);
        }
      }
      for (const propId of prof.propertyIds) {
        if (!primaryHeir.economicProfile.propertyIds.includes(propId)) {
          primaryHeir.economicProfile.propertyIds.push(propId);
        }
      }
      for (const biz of businesses) {
        if (biz.ownerId === deceased.id) {
          biz.ownerId = primaryHeir.id;
          biz.ownerName = primaryHeir.name;
          if (!primaryHeir.economicProfile.businessIds.includes(biz.id)) {
            primaryHeir.economicProfile.businessIds.push(biz.id);
          }
        }
      }
      for (const proj of constructionProjects) {
        if (proj.ownerType === 'individual' && proj.ownerId === deceased.id) {
          proj.ownerId = primaryHeir.id;
          proj.ownerName = primaryHeir.name;
        }
      }
    }

    summaryText = `Estate (${netLiquid} currency, ${prof.propertyIds.length} properties, ${prof.businessIds.length} businesses) passed to ${heirs.map((e) => e.name).join(', ')}.`;
  } else {
    // No living heirs: liquid estate transfers honestly to the deceased's household or first community household
    const targetHh = households.find((hh) => hh.id === deceased.householdId) ?? households[0];
    if (targetHh) {
      targetHh.sharedCurrency = round2(targetHh.sharedCurrency + netLiquid);
      for (const key of Object.keys(prof.inventory) as ResourceItemKey[]) {
        const amt = prof.inventory[key] ?? 0;
        if (amt > 0) {
          targetHh.sharedInventory[key] = round2((targetHh.sharedInventory[key] ?? 0) + amt);
        }
      }
    }
    summaryText = `No living family heirs; net estate (${netLiquid} currency) transferred to community household stewardship.`;
  }

  // Permanently store lifetime economic & inheritance record in GenealogyArchive
  const rec = archive.individuals[deceased.id];
  if (rec) {
    archive.individuals[deceased.id] = {
      ...rec,
      lifetimeEarnings: prof.incomeTotal,
      lifetimeTaxesPaid: prof.taxesPaidTotal,
      finalNetWorth: prof.netWorth,
      heirIds,
      inheritanceSummary: summaryText,
    };
  }

  // Recompute heirs' net worth
  for (const heir of heirs) {
    if (!heir.economicProfile) continue;
    const ownedBizCap = businesses
      .filter((b) => b.ownerId === heir.id)
      .reduce((acc, b) => acc + b.operatingCapital, 0);
    heir.economicProfile.netWorth = computeHomieNetWorth(
      heir.economicProfile,
      prices,
      heir.economicProfile.propertyIds.length,
      ownedBizCap,
    );
  }

  return {
    livingHomies,
    households,
    businesses,
    constructionProjects,
    archive,
    auditedLedger: auditedLedger.slice(0, 140),
    chronicleEvent: {
      id: `chr-inherit-${deceased.id}-${deathDate.simDay}`,
      day: deathDate.simDay,
      hour: deathDate.simHour,
      season: deathDate.season,
      category: 'society',
      title: `Estate Inheritance: ${deceased.name}`,
      detail: summaryText,
      actors: [deceased.name, ...heirs.map((h) => h.name)],
    },
  };
}
