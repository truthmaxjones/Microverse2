import type { GeoCoordinates } from '../types/game';
import type {
  ClanRecord,
  DiagnosticLogEntry,
  EconomyState,
  FoodPreservationMethod,
  HomieIndividual,
  PhysicalStockpileRecord,
  ResourceAuditTelemetry,
  ResourceItemKey,
  StockpileKind,
  WeatherCondition,
} from '../types/livingUniverse';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function wrapLon(lon: number): number {
  let l = lon;
  while (l > 180) l -= 360;
  while (l < -180) l += 360;
  return Math.round(l * 100) / 100;
}

interface StockpileBlueprint {
  kind: StockpileKind;
  labelSuffix: string;
  resourceKey: ResourceItemKey;
  capacity: number;
  initialRatio: number;
  offsetLat: number;
  offsetLon: number;
}

const CLAN_STOCKPILE_BLUEPRINTS: ReadonlyArray<StockpileBlueprint> = [
  {
    kind: 'food_granary',
    labelSuffix: 'Food Granary',
    resourceKey: 'food',
    capacity: 60,
    initialRatio: 0.45,
    offsetLat: 0.34,
    offsetLon: -0.28,
  },
  {
    kind: 'water_cistern',
    labelSuffix: 'Water Cistern',
    resourceKey: 'fresh_water',
    capacity: 60,
    initialRatio: 0.55,
    offsetLat: 0.32,
    offsetLon: 0.30,
  },
  {
    kind: 'timber_yard',
    labelSuffix: 'Timber Stack',
    resourceKey: 'timber',
    capacity: 65,
    initialRatio: 0.40,
    offsetLat: -0.34,
    offsetLon: -0.30,
  },
  {
    kind: 'stone_quarry_pile',
    labelSuffix: 'Stone & Ore Pile',
    resourceKey: 'stone_minerals',
    capacity: 55,
    initialRatio: 0.32,
    offsetLat: -0.34,
    offsetLon: 0.32,
  },
  {
    kind: 'workshop_rack',
    labelSuffix: 'Craft & Tool Rack',
    resourceKey: 'crafted_goods',
    capacity: 35,
    initialRatio: 0.25,
    offsetLat: 0.02,
    offsetLon: 0.44,
  },
];

export const PRESERVATION_SPOILAGE_MULTIPLIER: Record<FoodPreservationMethod, number> = {
  raw: 1.0,
  dried: 0.62,
  smoked: 0.48,
  salted: 0.42,
  cold_cellar: 0.32,
};

export function createInitialResourceAudit(): ResourceAuditTelemetry {
  return {
    totalCreated: 0,
    totalConsumed: 0,
    totalTransferred: 0,
    totalSpoiled: 0,
    negativeClampFixes: 0,
    conservationOk: true,
    lastReconciledDay: 1,
    stuckAgentCount: 0,
    aiDecisionsLastTick: 0,
    failedActionsCount: 0,
  };
}

/**
 * Builds authoritative physical stockpiles for every founding clan, placed around each clan's
 * home settlement coordinates so 3D visuals directly mirror stored quantities.
 */
export function createInitialPhysicalStockpiles(
  clans: ClanRecord[],
  simDay = 1,
): PhysicalStockpileRecord[] {
  const piles: PhysicalStockpileRecord[] = [];

  for (const clan of clans) {
    const tierBoost = clan.isRoyalClan || clan.regionId === 'reg-origin-01' ? 1.15 : 1.0;
    for (const bp of CLAN_STOCKPILE_BLUEPRINTS) {
      const capacity = Math.round(bp.capacity * tierBoost);
      const quantity = round2(capacity * bp.initialRatio);
      const coords: GeoCoordinates = {
        lat: clamp(round2(clan.homeCoords.lat + bp.offsetLat), -78, 78),
        lon: wrapLon(clan.homeCoords.lon + bp.offsetLon),
      };
      piles.push({
        id: `sp-${clan.id}-${bp.kind}`,
        clanId: clan.id,
        regionId: clan.regionId,
        label: `${clan.name} ${bp.labelSuffix}`,
        kind: bp.kind,
        resourceKey: bp.resourceKey,
        coords,
        quantity,
        capacity,
        visualFillRatio: clamp(quantity / Math.max(1, capacity), 0, 1),
        freshnessPct: bp.resourceKey === 'food' ? 92 : 100,
        preservationMethod: bp.resourceKey === 'food' ? clan.activePreservationMethod : 'raw',
        spoiledTotal: 0,
        lastUpdatedDay: simDay,
      });
    }
  }

  return piles;
}

export function hydratePhysicalStockpiles(
  existing: PhysicalStockpileRecord[] | undefined,
  clans: ClanRecord[],
  simDay: number,
): PhysicalStockpileRecord[] {
  if (!Array.isArray(existing) || existing.length === 0) {
    return createInitialPhysicalStockpiles(clans, simDay);
  }

  const normalized = existing.map((sp) => {
    const safeQty = Number.isFinite(sp.quantity) ? Math.max(0, round2(sp.quantity)) : 0;
    const safeCap = Math.max(10, Number.isFinite(sp.capacity) ? sp.capacity : 50);
    return {
      ...sp,
      quantity: Math.min(safeCap, safeQty),
      capacity: safeCap,
      visualFillRatio: clamp(safeQty / safeCap, 0, 1),
      freshnessPct: clamp(Number.isFinite(sp.freshnessPct) ? sp.freshnessPct : 100, 0, 100),
      spoiledTotal: Math.max(0, Number.isFinite(sp.spoiledTotal) ? sp.spoiledTotal : 0),
    };
  });

  // Ensure any newly created clan also has stockpiles without duplicating existing ones
  const existingKeys = new Set(normalized.map((s) => `${s.clanId}:${s.kind}`));
  for (const clan of clans) {
    for (const bp of CLAN_STOCKPILE_BLUEPRINTS) {
      if (existingKeys.has(`${clan.id}:${bp.kind}`)) continue;
      const quantity = round2(bp.capacity * bp.initialRatio);
      normalized.push({
        id: `sp-${clan.id}-${bp.kind}`,
        clanId: clan.id,
        regionId: clan.regionId,
        label: `${clan.name} ${bp.labelSuffix}`,
        kind: bp.kind,
        resourceKey: bp.resourceKey,
        coords: {
          lat: clamp(round2(clan.homeCoords.lat + bp.offsetLat), -78, 78),
          lon: wrapLon(clan.homeCoords.lon + bp.offsetLon),
        },
        quantity,
        capacity: bp.capacity,
        visualFillRatio: clamp(quantity / bp.capacity, 0, 1),
        freshnessPct: bp.resourceKey === 'food' ? 92 : 100,
        preservationMethod: bp.resourceKey === 'food' ? clan.activePreservationMethod : 'raw',
        spoiledTotal: 0,
        lastUpdatedDay: simDay,
      });
    }
  }

  return normalized;
}

/**
 * Conserved transfer between two stockpiles (e.g., inter-clan trade).
 * Guarantees sourceDelta === -targetDelta, zero duplication, and zero negative balances.
 */
export function transferBetweenStockpilesConserved(params: {
  stockpiles: PhysicalStockpileRecord[];
  fromStockpileId: string;
  toStockpileId: string;
  requestedAmount: number;
  simDay: number;
  audit: ResourceAuditTelemetry;
}): {
  stockpiles: PhysicalStockpileRecord[];
  transferred: number;
  audit: ResourceAuditTelemetry;
} {
  const { stockpiles, fromStockpileId, toStockpileId, requestedAmount, simDay, audit } = params;
  if (requestedAmount <= 0 || !Number.isFinite(requestedAmount) || fromStockpileId === toStockpileId) {
    return { stockpiles, transferred: 0, audit };
  }

  const next = stockpiles.map((s) => ({ ...s }));
  const from = next.find((s) => s.id === fromStockpileId);
  const to = next.find((s) => s.id === toStockpileId);
  if (!from || !to || from.resourceKey !== to.resourceKey) {
    return { stockpiles, transferred: 0, audit };
  }

  const available = Math.max(0, from.quantity);
  const room = Math.max(0, to.capacity - to.quantity);
  const actual = round2(Math.min(requestedAmount, available, room));
  if (actual <= 0) {
    return { stockpiles, transferred: 0, audit };
  }

  from.quantity = round2(from.quantity - actual);
  to.quantity = round2(to.quantity + actual);
  from.visualFillRatio = clamp(from.quantity / Math.max(1, from.capacity), 0, 1);
  to.visualFillRatio = clamp(to.quantity / Math.max(1, to.capacity), 0, 1);
  from.lastUpdatedDay = simDay;
  to.lastUpdatedDay = simDay;

  return {
    stockpiles: next,
    transferred: actual,
    audit: {
      ...audit,
      totalTransferred: round2(audit.totalTransferred + actual),
    },
  };
}

/**
 * Advances real physical stockpiles each simulation tick:
 * - Autonomous Homies gather physical resources into carried loads and deposit them into their clan's visible stockpiles
 * - Living Homies consume real food & water from their clan's stockpiles (never going negative)
 * - Food spoils realistically based on temperature, weather moisture, storage tier, and clan preservation technique
 * - Runs conservation reconciliation & tracks stuck agents for Developer Diagnostics
 */
export function stepPhysicalStockpilesAndSpoilage(params: {
  stockpiles: PhysicalStockpileRecord[];
  clans: ClanRecord[];
  homies: HomieIndividual[];
  economy: EconomyState;
  weather: WeatherCondition;
  seasonTempOffsetC: number;
  simDay: number;
  stepHours: number;
  prevAudit?: ResourceAuditTelemetry;
  directControlledHomieId?: string | null;
}): {
  stockpiles: PhysicalStockpileRecord[];
  homies: HomieIndividual[];
  audit: ResourceAuditTelemetry;
  diagnostics: DiagnosticLogEntry[];
} {
  const {
    stockpiles,
    clans,
    homies,
    weather,
    seasonTempOffsetC,
    simDay,
    stepHours,
    prevAudit,
    directControlledHomieId,
  } = params;

  const dayFraction = Math.max(0.01, stepHours / 24);
  const nextStockpiles = stockpiles.map((s) => ({ ...s }));
  const nextHomies = homies.map((h) => ({ ...h }));
  const audit: ResourceAuditTelemetry = { ...(prevAudit ?? createInitialResourceAudit()) };
  const diagnostics: DiagnosticLogEntry[] = [];

  const clanMap = new Map(clans.map((c) => [c.id, c]));

  // 1. Conserved physical gathering -> carrying -> stockpile deposit for autonomous Homies
  for (let i = 0; i < nextHomies.length; i++) {
    const h = nextHomies[i];
    if (directControlledHomieId && h.id === directControlledHomieId) continue;
    const clanId = h.clanId ?? clans[0]?.id;
    if (!clanId) continue;
    const stage = h.lifeStage ?? 'adult';
    if (stage === 'newborn' || stage === 'infant' || stage === 'child') continue;

    // If Homie is carrying something, deposit to matching clan stockpile
    if (h.carriedLoad && h.carriedLoad.amount > 0.05) {
      const targetSp = nextStockpiles.find(
        (s) => s.clanId === clanId && s.resourceKey === h.carriedLoad!.resourceKey,
      );
      if (targetSp) {
        const room = Math.max(0, targetSp.capacity - targetSp.quantity);
        const deposited = round2(Math.min(h.carriedLoad.amount, room));
        if (deposited > 0) {
          targetSp.quantity = round2(targetSp.quantity + deposited);
          targetSp.visualFillRatio = clamp(targetSp.quantity / Math.max(1, targetSp.capacity), 0, 1);
          targetSp.lastUpdatedDay = simDay;
          if (targetSp.resourceKey === 'food') {
            targetSp.freshnessPct = clamp(Math.round(targetSp.freshnessPct * 0.85 + 96 * 0.15), 10, 100);
          }
          audit.totalTransferred = round2(audit.totalTransferred + deposited);
          const remaining = round2(h.carriedLoad.amount - deposited);
          h.carriedLoad = remaining > 0.05 ? { ...h.carriedLoad, amount: remaining } : null;
          h.carryingItem = h.carriedLoad
            ? `${h.carriedLoad.amount.toFixed(1)} ${h.carriedLoad.resourceKey.replace(/_/g, ' ')}`
            : null;
        }
      }
      continue;
    }

    // Otherwise, active working Homies physically harvest resources based on their real activity
    let producedKey: ResourceItemKey | null = null;
    let baseRatePerDay = 0;
    if (h.activity === 'farming') {
      producedKey = 'food';
      baseRatePerDay = 3.6;
    } else if (h.activity === 'foraging_materials') {
      producedKey = h.specialty === 'engineer' ? 'stone_minerals' : 'timber';
      baseRatePerDay = 3.2;
    } else if (h.activity === 'crafting') {
      producedKey = 'crafted_goods';
      baseRatePerDay = 1.6;
    } else if (h.activity === 'carrying' || h.activity === 'building') {
      producedKey = 'fresh_water';
      baseRatePerDay = 3.4;
    }

    if (producedKey && baseRatePerDay > 0) {
      const masteryBonus = 1 + (h.personalKnowledge?.practiceMasteryBonusPct ?? 0) / 100;
      const produced = round2(clamp(baseRatePerDay * dayFraction * masteryBonus, 0.08, 4.0));
      h.carriedLoad = {
        resourceKey: producedKey,
        amount: produced,
        freshnessPct: producedKey === 'food' ? 98 : 100,
      };
      h.carryingItem = `${produced.toFixed(1)} ${producedKey.replace(/_/g, ' ')}`;
      audit.totalCreated = round2(audit.totalCreated + produced);
    }
  }

  // 2. Clan-level physical consumption & realistic temperature/preservation-driven Food Spoilage
  for (const sp of nextStockpiles) {
    const clan = clanMap.get(sp.clanId);
    const livingMembers = clan?.livingCount ?? 0;

    // Expand stockpile capacity gently as clan settlement advances
    const tierCapMult =
      clan?.settlementTier === 'town'
        ? 1.75
        : clan?.settlementTier === 'village'
          ? 1.45
          : clan?.settlementTier === 'hamlet'
            ? 1.25
            : clan?.settlementTier === 'hearth'
              ? 1.1
              : 1.0;
    const baseCap =
      CLAN_STOCKPILE_BLUEPRINTS.find((b) => b.kind === sp.kind)?.capacity ?? 55;
    sp.capacity = Math.round(baseCap * tierCapMult);

    // Living population consumes real food & water from clan stockpiles
    if (livingMembers > 0 && (sp.resourceKey === 'food' || sp.resourceKey === 'fresh_water')) {
      const perPersonDaily = sp.resourceKey === 'food' ? 0.55 : 0.65;
      const needed = round2(livingMembers * perPersonDaily * dayFraction);
      const consumed = round2(Math.min(sp.quantity, needed));
      if (consumed > 0) {
        sp.quantity = round2(sp.quantity - consumed);
        audit.totalConsumed = round2(audit.totalConsumed + consumed);
      }
    }

    // Food Quality & Spoilage Physics
    if (sp.resourceKey === 'food') {
      const activeMethod = clan?.activePreservationMethod ?? sp.preservationMethod;
      sp.preservationMethod = activeMethod;

      if (sp.quantity > 0) {
        const localTempC = (clan?.temperatureC ?? 18) + seasonTempOffsetC;
        // Heat accelerates spoilage; cold slows it; humidity/rain slightly accelerates rot unless preserved
        const tempFactor = clamp(0.45 + Math.max(0, localTempC + 4) / 22, 0.25, 2.25);
        const weatherFactor = weather === 'rain' || weather === 'storm' ? 1.15 : weather === 'drought' ? 1.08 : 1.0;
        const presMult = PRESERVATION_SPOILAGE_MULTIPLIER[activeMethod];
        const storageFactor = clan?.settlementTier === 'camp' ? 1.2 : clan?.settlementTier === 'hearth' ? 1.0 : 0.82;

        // Daily spoilage fraction (e.g. raw at 22C in camp ~ 8%/day; cold_cellar at 8C ~ 1.4%/day)
        const dailySpoilFraction = clamp(0.055 * tempFactor * weatherFactor * presMult * storageFactor, 0.008, 0.18);
        const spoiledAmt = round2(Math.min(sp.quantity, sp.quantity * dailySpoilFraction * dayFraction));

        if (spoiledAmt > 0.01) {
          sp.quantity = round2(Math.max(0, sp.quantity - spoiledAmt));
          sp.spoiledTotal = round2(sp.spoiledTotal + spoiledAmt);
          audit.totalSpoiled = round2(audit.totalSpoiled + spoiledAmt);
        }

        const freshnessDecay = clamp(dailySpoilFraction * 65 * dayFraction, 0.2, 8);
        sp.freshnessPct = clamp(Math.round((sp.freshnessPct - freshnessDecay) * 10) / 10, 15, 100);

        if (sp.freshnessPct < 45 && sp.quantity > 2 && simDay !== sp.lastUpdatedDay) {
          diagnostics.push({
            id: `diag-spoil-${sp.id}-${simDay}`,
            simDay,
            category: 'spoilage',
            severity: 'warn',
            entityId: sp.id,
            message: `${sp.label} freshness fell to ${Math.round(sp.freshnessPct)}% (${activeMethod} at ${Math.round(localTempC)}°C).`,
          });
        }
      } else {
        sp.freshnessPct = 100;
      }
    }

    // Strict non-negative & capacity invariant enforcement
    if (!Number.isFinite(sp.quantity) || sp.quantity < 0) {
      sp.quantity = 0;
      audit.negativeClampFixes += 1;
    }
    if (sp.quantity > sp.capacity) {
      sp.quantity = sp.capacity;
    }
    sp.visualFillRatio = clamp(sp.quantity / Math.max(1, sp.capacity), 0, 1);
    sp.lastUpdatedDay = simDay;
  }

  // 3. Reconcile invariants & stuck-agent count for Developer Diagnostics
  let stuckAgents = 0;
  let failedActions = 0;
  for (const h of nextHomies) {
    if ((h.navigation?.stuckTicks ?? 0) >= 3) stuckAgents += 1;
    if (h.lastRefusalNote) failedActions += 1;
  }
  const allNonNegative = nextStockpiles.every((s) => Number.isFinite(s.quantity) && s.quantity >= 0);
  audit.conservationOk = allNonNegative && audit.negativeClampFixes === 0;
  audit.lastReconciledDay = simDay;
  audit.stuckAgentCount = stuckAgents;
  audit.aiDecisionsLastTick = nextHomies.length;
  audit.failedActionsCount = failedActions;

  return {
    stockpiles: nextStockpiles,
    homies: nextHomies,
    audit,
    diagnostics,
  };
}
