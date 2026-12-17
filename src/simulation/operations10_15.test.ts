import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
} from '../procedural/planetGenerator';
import {
  createInitialLivingUniverse,
  runWorldOfflineCatchUp,
  setCategoryTaxOverrideAction,
  setGlobalTaxRateAction,
  setSimulationSpeedAction,
  spendRoyalTreasuryAction,
  stepLivingUniverse,
  toggleRoyalLawAction,
  toggleSimulationPauseAction,
} from './livingUniverseEngine';
import {
  DAYS_PER_YEAR,
  HOURS_PER_DAY,
  HOURS_PER_YEAR,
  REAL_SECONDS_PER_SIM_HOUR_AT_1X,
  SIMULATION_SPEEDS,
  calculateOfflineElapsedHours,
  formatCalendarDate,
  realSecondsToSimHours,
} from './simulationClock';
import {
  ALL_TAX_CATEGORIES,
  ROYAL_BLOODLINE_ID,
  ROYAL_PLAYER_ID,
  ROYAL_SPOUSE_ID,
  collectTaxOnFlow,
  computeAverageEffectiveTaxRate,
  computeLegitimateHeirLine,
  createInitialRoyalTreasury,
  createInitialTaxPolicy,
  evaluateKingdomSentiment,
  generateRoyalSpousePreview,
  getEffectiveTaxRatePct,
  resolveRoyalSuccession,
} from './royalDynasty';
import {
  MAX_HOMIE_AGE_YEARS,
  getHomieLifeStage,
  stepHomiePopulationAndGenetics,
} from './homieGenetics';
import {
  processHomieEstateInheritance,
  stepLivingEconomyAndTaxation,
} from './homieEconomy';
import {
  MemoryStorageAdapter,
  SAVE_SCHEMA_VERSION,
  SaveManager,
  createInitialSaveData,
  validateAndMigrateSave,
} from '../persistence/saveManager';

function createGen(seed = 'OPS-10-15-SUITE-SEED'): ProceduralPlanetGenerator {
  return new ProceduralPlanetGenerator({ ...DEFAULT_GENESIS_PARAMS, seed });
}

// ============================================================================
// OPERATION 11: UNIVERSAL CLOCK, REAL SPEED SCALING & OFFLINE CATCH-UP
// ============================================================================

test('Op11: Universal clock supports PAUSE and 1x/2x/5x/10x/25x/50x/100x with exact real-to-sim scaling and unified calendar', () => {
  assert.deepEqual([...SIMULATION_SPEEDS], [0, 1, 2, 5, 10, 25, 50, 100]);
  assert.equal(DAYS_PER_YEAR, 60);
  assert.equal(HOURS_PER_YEAR, 60 * 24);

  // Exact mathematical scaling: 4 real seconds = 1 sim hour at 1x
  assert.equal(realSecondsToSimHours(REAL_SECONDS_PER_SIM_HOUR_AT_1X, 0), 0);
  assert.equal(realSecondsToSimHours(4, 1), 1);
  assert.equal(realSecondsToSimHours(4, 2), 2);
  assert.equal(realSecondsToSimHours(4, 5), 5);
  assert.equal(realSecondsToSimHours(4, 10), 10);
  assert.equal(realSecondsToSimHours(4, 25), 25);
  assert.equal(realSecondsToSimHours(4, 50), 50);
  assert.equal(realSecondsToSimHours(4, 100), 100);

  // Calendar rolls cleanly over 4 seasons x 15 days = 60 days = 1 year
  const y1s1 = formatCalendarDate(0);
  assert.equal(y1s1.year, 1);
  assert.equal(y1s1.season, 'Spring');
  assert.equal(y1s1.dayOfSeason, 1);

  const y1Summer = formatCalendarDate(15 * HOURS_PER_DAY);
  assert.equal(y1Summer.year, 1);
  assert.equal(y1Summer.season, 'Summer');
  assert.equal(y1Summer.dayOfSeason, 1);

  const y2Spring = formatCalendarDate(HOURS_PER_YEAR);
  assert.equal(y2Spring.year, 2);
  assert.equal(y2Spring.season, 'Spring');
  assert.equal(y2Spring.dayOfSeason, 1);

  // Engine pause freezes simulation completely, while speed toggles restore last active speed
  const gen = createGen('OP11-CLOCK-01');
  let state = createInitialLivingUniverse(gen);
  state = setSimulationSpeedAction(state, 25);
  assert.equal(state.simulationClock?.speed, 25);
  assert.equal(state.paused, false);

  state = toggleSimulationPauseAction(state);
  assert.equal(state.paused, true);
  assert.equal(state.simulationClock?.speed, 0);
  assert.equal(state.simulationClock?.pausedByUser, true);
  const frozenHours = state.simulationClock!.totalSimHours;
  const afterPausedStep = stepLivingUniverse(state, gen, 12);
  assert.equal(afterPausedStep.simulationClock?.totalSimHours, frozenHours, 'Paused world must not advance');

  state = toggleSimulationPauseAction(state);
  assert.equal(state.paused, false);
  assert.equal(state.simulationClock?.speed, 25, 'Resuming pause must restore previous active speed');
});

test('Op11: Offline progression advances deterministically on resume, NEVER advances intentionally paused saves, and does not duplicate events across reloads', () => {
  const gen = createGen('OP11-OFFLINE-02');
  const baseUtc = Date.UTC(2026, 6, 1, 12, 0, 0);
  let state = createInitialLivingUniverse(gen);
  state = setSimulationSpeedAction(state, 10);
  state = {
    ...state,
    simulationClock: {
      ...state.simulationClock!,
      lastSavedUtcMs: baseUtc,
    },
  };

  // 1. Short absence (120 real seconds at 10x = 300 sim hours = 12.5 in-game days)
  const resumeUtc = baseUtc + 120_000;
  const calc = calculateOfflineElapsedHours(state.simulationClock!, resumeUtc);
  assert.equal(calc.wasPaused, false);
  assert.equal(calc.simHoursToSimulate, 300);

  const checkpoints: number[] = [];
  const caughtUp = runWorldOfflineCatchUp(state, gen, {
    nowUtcMs: resumeUtc,
    onCheckpoint: (s) => checkpoints.push(s.simulationClock!.lastProcessedCheckpointHours),
  });
  assert.equal(caughtUp.didAdvance, true);
  assert.equal(caughtUp.remainingSimHours, 0);
  assert.ok(caughtUp.summary.simHoursSimulated >= 299.9);
  assert.ok(checkpoints.length >= 1);
  assert.ok(
    caughtUp.nextState.environment.simDay >= 13,
    'Offline catch-up must genuinely advance calendar days & simulation systems',
  );
  assert.ok(
    (caughtUp.nextState.royalTreasury?.totalTaxCurrencyCollected ?? 0) +
      (caughtUp.nextState.royalTreasury?.totalTaxResourcesCollected ?? 0) >
      0,
    'Offline progression must genuinely run economy & tax collection',
  );

  // 2. Re-running offline catch-up at the same UTC timestamp must be a no-op (no duplicate births/taxes/ticks!)
  const taxBeforeRepeat = caughtUp.nextState.royalTreasury!.totalTaxCurrencyCollected;
  const repeat = runWorldOfflineCatchUp(caughtUp.nextState, gen, { nowUtcMs: resumeUtc });
  assert.equal(repeat.didAdvance, false);
  assert.equal(repeat.nextState.royalTreasury!.totalTaxCurrencyCollected, taxBeforeRepeat);

  // 3. Intentionally paused save MUST NOT advance even after 10 real hours offline
  const pausedState = {
    ...toggleSimulationPauseAction(state),
    simulationClock: {
      ...toggleSimulationPauseAction(state).simulationClock!,
      lastSavedUtcMs: baseUtc,
    },
  };
  const pausedResume = runWorldOfflineCatchUp(pausedState, gen, {
    nowUtcMs: baseUtc + 10 * 3600 * 1000,
  });
  assert.equal(pausedResume.didAdvance, false);
  assert.equal(pausedResume.summary.wasPaused, true);
  assert.equal(
    pausedResume.nextState.simulationClock!.totalSimHours,
    pausedState.simulationClock!.totalSimHours,
    'Paused world must never simulate offline',
  );
});

// ============================================================================
// OPERATION 13: CREATE YOUR HOMIE + 12 STARTING HOMIES (10 FOUNDERS PRESERVED!)
// ============================================================================

test('Op13: Create Your Homie creates Male->King / Female->Queen + opposite-sex spouse while preserving ALL 10 original founders (12 starting Homies total)', () => {
  const gen = createGen('OP13-CREATE-03');

  // Female -> Queen + Male spouse
  const queenWorld = createInitialLivingUniverse(gen, undefined, {
    name: 'Lyra',
    sex: 'female',
    spouseSeed: 'SPOUSE-A',
    kingdomName: 'Realm of Dawn',
  });
  assert.equal(queenWorld.homies.length, 12, 'New Game must start with exactly 12 Homies (10 original founders + royal couple)');
  assert.equal(queenWorld.genealogyArchive?.originalFounderIds.length, 10, 'All 10 original founders must be preserved');

  for (let i = 1; i <= 10; i++) {
    const id = `HOM-${String(i).padStart(2, '0')}`;
    assert.ok(
      queenWorld.homies.some((h) => h.id === id),
      `Original founder ${id} must remain in starting population`,
    );
  }

  const queen = queenWorld.homies.find((h) => h.id === ROYAL_PLAYER_ID)!;
  const maleSpouse = queenWorld.homies.find((h) => h.id === ROYAL_SPOUSE_ID)!;
  assert.equal(queen.name, 'Lyra');
  assert.equal(queen.sex, 'female');
  assert.equal(queen.royalTitle, 'Queen');
  assert.equal(queen.isPlayerCharacter, true);
  assert.equal(maleSpouse.sex, 'male', 'Spouse of Female player must be Male');
  assert.equal(maleSpouse.royalTitle, 'Royal Consort');
  assert.equal(maleSpouse.isRoyalSpouse, true);
  assert.equal(queen.partnerId, maleSpouse.id);
  assert.equal(maleSpouse.partnerId, queen.id);
  assert.equal(queenWorld.royalDynasty?.kingdomName, 'Realm of Dawn');
  assert.equal(queenWorld.royalDynasty?.currentRulerTitle, 'Queen');

  // Male -> King + Female spouse
  const kingWorld = createInitialLivingUniverse(gen, undefined, {
    name: 'Alaric',
    sex: 'male',
    spouseSeed: 'SPOUSE-B',
  });
  const king = kingWorld.homies.find((h) => h.id === ROYAL_PLAYER_ID)!;
  const femaleSpouse = kingWorld.homies.find((h) => h.id === ROYAL_SPOUSE_ID)!;
  assert.equal(kingWorld.homies.length, 12);
  assert.equal(king.royalTitle, 'King');
  assert.equal(femaleSpouse.sex, 'female', 'Spouse of Male player must be Female');

  // Reroll spouse produces distinct deterministic adult spouse preview
  const preview1 = generateRoyalSpousePreview('OP13-CREATE-03', 'male', 'Alaric', 'REROLL-1');
  const preview2 = generateRoyalSpousePreview('OP13-CREATE-03', 'male', 'Alaric', 'REROLL-2');
  const preview1Again = generateRoyalSpousePreview('OP13-CREATE-03', 'male', 'Alaric', 'REROLL-1');
  assert.deepEqual(preview1, preview1Again);
  assert.equal(preview1.sex, 'female');
  assert.ok(preview1.ageYears >= 21 && preview1.ageYears <= 35);
  assert.notEqual(
    `${preview1.name}:${preview1.specialty}:${preview1.startingCurrency}`,
    `${preview2.name}:${preview2.specialty}:${preview2.startingCurrency}`,
  );
});

// ============================================================================
// OPERATION 12 & 10: INDIVIDUAL WEALTH, HOUSEHOLDS, BUSINESSES & INHERITANCE
// ============================================================================

test('Op12 & Op10: Individual Homie wealth, distinct Households, autonomous Businesses, double-entry ledger, and conservation-preserving estate inheritance', () => {
  const gen = createGen('OP12-ECONOMY-04');
  let state = createInitialLivingUniverse(gen);

  assert.ok((state.households?.length ?? 0) >= 5, 'Distinct Households must be initialized');
  assert.ok((state.businesses?.length ?? 0) >= 3, 'Autonomous Homie businesses must be initialized');

  for (const h of state.homies) {
    assert.ok(h.economicProfile, `${h.name} must have an individual HomieEconomicProfile`);
    assert.ok(h.householdId, `${h.name} must belong to a distinct household`);
    assert.ok(h.economicProfile!.netWorth > 0);
  }

  // Run several simulated days and verify real economic flows & double-entry ledger entries
  for (let i = 0; i < 12; i++) {
    state = stepLivingUniverse(state, gen, 6);
  }
  assert.ok((state.auditedLedger?.length ?? 0) >= 10, 'Audited double-entry ledger must record real transactions');
  assert.ok(
    state.businesses!.some((b) => b.lifetimeExpenses > 0 || b.lifetimeRevenue > 0),
    'Autonomous businesses must pay wages or execute sales',
  );

  // Test estate inheritance with debt settlement & zero asset duplication
  const testator = {
    ...state.homies.find((h) => h.id === 'HOM-01')!,
    economicProfile: {
      ...state.homies.find((h) => h.id === 'HOM-01')!.economicProfile!,
      currency: 100,
      savings: 50,
      debts: 30, // Net liquid estate = 100 + 50 - 30 = 120
      inventory: {
        food: 10,
        fresh_water: 5,
        timber: 8,
        stone_minerals: 0,
        crafted_goods: 2,
        clothing: 1,
        bio_fiber: 0,
        medicinal_herbs: 0,
      },
      propertyIds: ['prop-test-homestead'],
      toolsOwned: ['Heirloom Compass'],
    },
  };
  const heirBefore = state.homies.find((h) => h.id === testator.partnerId)!;
  const heirCurrencyBefore = heirBefore.economicProfile!.currency;
  const heirTimberBefore = heirBefore.economicProfile!.inventory.timber;

  const inheritRes = processHomieEstateInheritance({
    deceased: testator,
    deathDate: formatCalendarDate(state.simulationClock!.totalSimHours),
    livingHomies: state.homies.filter((h) => h.id !== testator.id),
    households: state.households!,
    businesses: state.businesses!,
    constructionProjects: state.constructionProjects!,
    archive: state.genealogyArchive!,
    auditedLedger: state.auditedLedger!,
    economy: state.economy,
  });

  const heirAfter = inheritRes.livingHomies.find((h) => h.id === heirBefore.id)!;
  assert.equal(
    Math.round((heirAfter.economicProfile!.currency - heirCurrencyBefore) * 100) / 100,
    120,
    'Exact net estate after debt settlement (100 + 50 - 30 = 120) must transfer to heir without duplication',
  );
  assert.equal(
    Math.round((heirAfter.economicProfile!.inventory.timber - heirTimberBefore) * 100) / 100,
    8,
    'Tangible inventory must transfer cleanly to primary heir',
  );
  assert.ok(heirAfter.economicProfile!.propertyIds.includes('prop-test-homestead'));
  assert.ok(heirAfter.economicProfile!.toolsOwned.includes('Heirloom Compass'));
  assert.ok(
    inheritRes.archive.individuals[testator.id]?.inheritanceSummary?.includes('120'),
    'Genealogy Archive must permanently record estate inheritance summary',
  );
});

// ============================================================================
// OPERATION 14: TAXATION 1%–100%, CATEGORY OVERRIDES, TREASURY & CONSEQUENCES
// ============================================================================

test('Op14: Taxation works across 1%–100% with 8 independent categories, zero double-taxation, separated Royal Treasury spending, and realistic economic/unrest consequences', () => {
  const gen = createGen('OP14-TAX-05');
  let state = createInitialLivingUniverse(gen);

  assert.equal(ALL_TAX_CATEGORIES.length, 8);

  // Exact single-point conservation across all key tax rates: 1, 5, 10, 25, 50, 75, 99, 100
  const rates = [1, 5, 10, 25, 50, 75, 99, 100];
  for (const rate of rates) {
    const policy = { ...createInitialTaxPolicy(), globalRatePct: rate };
    const treasury = createInitialRoyalTreasury();
    const startCur = treasury.currency;
    const res = collectTaxOnFlow({
      policy,
      treasury,
      homieId: 'HOM-01',
      homieName: 'Orin',
      householdId: 'hh-fam-01',
      category: 'currency_income',
      unit: 'currency',
      taxableAmount: 100,
      simDay: 5,
      simYear: 1,
    });
    assert.equal(res.collected, rate);
    assert.equal(res.remaining, 100 - rate);
    assert.equal(Math.round((res.collected + res.remaining) * 100) / 100, 100, 'Tax + remainder must conserve exact taxable amount');
    assert.equal(treasury.currency, startCur + rate, 'Royal Treasury must receive exact tax collected');
  }

  // Category overrides work independently from global rate
  state = setGlobalTaxRateAction(state, 10).nextState;
  state = setCategoryTaxOverrideAction(state, 'agriculture', 25).nextState;
  state = setCategoryTaxOverrideAction(state, 'trade_business', 5).nextState;
  assert.equal(getEffectiveTaxRatePct(state.taxPolicy!, 'agriculture'), 25);
  assert.equal(getEffectiveTaxRatePct(state.taxPolicy!, 'trade_business'), 5);
  assert.equal(getEffectiveTaxRatePct(state.taxPolicy!, 'timber_plants'), 10);
  assert.ok(computeAverageEffectiveTaxRate(state.taxPolicy!) > 10);

  // Compare 5% low-tax vs 100% confiscatory tax consequences
  let lowTaxSent = state.kingdomSentiment;
  const lowPolicy = { ...createInitialTaxPolicy(), globalRatePct: 5 };
  for (let i = 0; i < 20; i++) {
    lowTaxSent = evaluateKingdomSentiment(lowPolicy, state.homies, lowTaxSent, 24);
  }
  assert.ok(lowTaxSent!.loyaltyScore >= 80, 'Low 5% tax should maintain high loyalty');
  assert.ok(lowTaxSent!.productivityMultiplier > 1.0, 'Low 5% tax should boost productivity');
  assert.equal(lowTaxSent!.rebellionRisk, 'calm');

  let extremeSent = state.kingdomSentiment;
  const extremePolicy = { ...createInitialTaxPolicy(), globalRatePct: 100 };
  for (let i = 0; i < 35; i++) {
    extremeSent = evaluateKingdomSentiment(extremePolicy, state.homies, extremeSent, 24);
  }
  assert.ok(extremeSent!.loyaltyScore <= 15, `100% tax must collapse loyalty (got ${extremeSent!.loyaltyScore})`);
  assert.ok(extremeSent!.unrestScore >= 85, `100% tax must drive extreme unrest (got ${extremeSent!.unrestScore})`);
  assert.ok(
    extremeSent!.productivityMultiplier < 0.55,
    `100% tax must severely cut productivity (got ${extremeSent!.productivityMultiplier})`,
  );
  assert.ok(
    extremeSent!.rebellionRisk === 'open_rebellion' || extremeSent!.rebellionRisk === 'overthrown',
    `100% tax must trigger open rebellion or overthrow (got ${extremeSent!.rebellionRisk})`,
  );

  // Royal Treasury is strictly separate from personal player currency & real expenditures deduct and credit recipients
  const playerBefore = state.homies.find((h) => h.id === ROYAL_PLAYER_ID)!.economicProfile!.currency;
  const treasuryBefore = state.royalTreasury!.currency;
  const hhSumBefore = state.households!.reduce((acc, hh) => acc + hh.sharedCurrency, 0);
  const spendRes = spendRoyalTreasuryAction(state, 'community_aid', 40);
  assert.equal(spendRes.ok, true);
  assert.equal(spendRes.nextState.royalTreasury!.currency, treasuryBefore - 40);
  assert.equal(
    spendRes.nextState.homies.find((h) => h.id === ROYAL_PLAYER_ID)!.economicProfile!.currency,
    playerBefore,
    'Spending Royal Treasury must NOT mutate player personal currency',
  );
  const hhSumAfter = spendRes.nextState.households!.reduce((acc, hh) => acc + hh.sharedCurrency, 0);
  assert.ok(
    Math.abs(hhSumAfter - (hhSumBefore + 40)) < 0.2,
    'Community aid expenditure must transfer real currency to households',
  );

  // Royal law toggle works cleanly
  const lawRes = toggleRoyalLawAction(spendRes.nextState, 'law-guild-charter');
  assert.equal(
    lawRes.nextState.taxPolicy?.laws.find((l) => l.id === 'law-guild-charter')?.enacted,
    true,
  );
});

// ============================================================================
// OPERATION 15: 9-STAGE LIFE CYCLES, HARD 120-YEAR CAP & LEGITIMATE SUCCESSION
// ============================================================================

test('Op15: Complete 9-stage Homie life cycle (birth to 120), strict 120-year hard cap, and legitimate biological-descendant-only Royal Succession (honest Interregnum)', () => {
  // 1. All 9 explicit life stages
  assert.equal(MAX_HOMIE_AGE_YEARS, 120);
  assert.equal(getHomieLifeStage(0.2, true), 'newborn');
  assert.equal(getHomieLifeStage(1.8, true), 'infant');
  assert.equal(getHomieLifeStage(8, true), 'child');
  assert.equal(getHomieLifeStage(15, true), 'adolescent');
  assert.equal(getHomieLifeStage(22, true), 'young_adult');
  assert.equal(getHomieLifeStage(38, true), 'adult');
  assert.equal(getHomieLifeStage(56, true), 'mature_adult');
  assert.equal(getHomieLifeStage(78, true), 'elder');
  assert.equal(getHomieLifeStage(45, false), 'deceased');

  // 2. Hard 120-year ceiling enforcement: NO Homie can ever exceed 120.0 years
  const gen = createGen('OP15-LIFECYCLE-06');
  const lu = createInitialLivingUniverse(gen);
  const agedHomies = lu.homies.map((h) =>
    h.id === 'HOM-09' ? { ...h, ageYears: 119.98, needs: { ...h.needs, health: 100 } } : h,
  );
  const popRes = stepHomiePopulationAndGenetics({
    homies: agedHomies,
    regionalCommunities: lu.regionalCommunities!,
    genealogyArchive: lu.genealogyArchive!,
    hybridCompatibilityMatrix: lu.hybridCompatibilityMatrix!,
    wildlings: lu.wildlings,
    simDay: 400,
    simHour: 12,
    totalSimHours: 400 * 24,
    seasonTempOffsetC: 0,
    stepHours: 48, // +2 days => crosses 120.0 years
    seed: lu.seed,
    housingCapacity: 30,
    foodReserve: 95,
  });
  assert.equal(
    popRes.homies.some((h) => h.id === 'HOM-09'),
    false,
    'Homie reaching 120.0 years MUST die naturally and never exceed 120',
  );
  assert.ok(
    popRes.homies.every((h) => h.ageYears <= MAX_HOMIE_AGE_YEARS),
    'No living Homie may ever exceed 120.0 years',
  );
  const rec = popRes.genealogyArchive.individuals['HOM-09'];
  assert.equal(rec.alive, false);
  assert.equal(rec.ageAtDeathYears, 120);
  assert.ok(rec.deathDate !== null);

  // 3. Royal Succession with NO biological royal child -> honest Interregnum (never crowns unrelated founder!)
  const noHeirRes = resolveRoyalSuccession({
    dynasty: lu.royalDynasty!,
    archive: lu.genealogyArchive!,
    livingHomies: lu.homies.filter((h) => h.id !== ROYAL_PLAYER_ID),
    totalSimHours: 1000,
    causeOfEnd: 'Natural passing',
  });
  assert.equal(noHeirRes.dynasty.inInterregnum, true, 'Must enter honest Interregnum when no biological royal descendant lives');
  assert.equal(noHeirRes.dynasty.currentRulerId, null);
  assert.equal(noHeirRes.dynasty.currentRulerTitle, 'Interregnum');

  // 4. Royal Succession WITH legitimate biological royal child -> eldest child ascends as King/Queen
  const royalChildId = 'HOM-GEN2-ROYAL-1';
  const royalChild = {
    ...lu.homies[0],
    id: royalChildId,
    name: 'Aurelius II',
    sex: 'male' as const,
    ageYears: 19,
    lifeStage: 'young_adult' as const,
    bloodlineId: ROYAL_BLOODLINE_ID,
    parentIds: [ROYAL_PLAYER_ID, ROYAL_SPOUSE_ID],
    familyFoundation: { lineageId: ROYAL_BLOODLINE_ID, generation: 2, status: 'active_lineage' as const },
  };
  const archiveWithChild = {
    ...lu.genealogyArchive!,
    individuals: {
      ...lu.genealogyArchive!.individuals,
      [ROYAL_PLAYER_ID]: {
        ...lu.genealogyArchive!.individuals[ROYAL_PLAYER_ID],
        childIds: [royalChildId],
      },
      [royalChildId]: {
        id: royalChildId,
        name: 'Aurelius II',
        sex: 'male' as const,
        founderRole: 'descendant' as const,
        bloodlineId: ROYAL_BLOODLINE_ID,
        generation: 2,
        birthDay: 10,
        birthDate: formatCalendarDate(240),
        deathDay: null,
        deathDate: null,
        ageAtDeathYears: null,
        causeOfDeath: null,
        alive: true,
        parentIds: [ROYAL_PLAYER_ID, ROYAL_SPOUSE_ID],
        childIds: [],
        partnerIds: [],
        originRegionId: 'reg-origin-01',
        currentRegionId: 'reg-origin-01',
        ancestryKind: 'homie' as const,
        hybridSpeciesId: null,
        hybridLimitations: [],
        coldAdapted: false,
        isRoyalLine: true,
        royalTitle: 'Crown Heir' as const,
        mutationNotes: [],
        migrations: [],
        notableEvents: [],
      },
    },
  };

  const livingAfterDeath = [...lu.homies.filter((h) => h.id !== ROYAL_PLAYER_ID), royalChild];
  const heirLine = computeLegitimateHeirLine(lu.royalDynasty!, archiveWithChild, livingAfterDeath);
  assert.deepEqual(heirLine, [royalChildId]);

  const succRes = resolveRoyalSuccession({
    dynasty: lu.royalDynasty!,
    archive: archiveWithChild,
    livingHomies: livingAfterDeath,
    totalSimHours: 2400,
    causeOfEnd: 'Passed at age 84',
  });
  assert.equal(succRes.dynasty.inInterregnum, false);
  assert.equal(succRes.dynasty.currentRulerId, royalChildId);
  assert.equal(succRes.dynasty.currentRulerTitle, 'King');
  assert.equal(succRes.dynasty.rulerHistory.length, 2);
  assert.equal(
    succRes.homies.find((h) => h.id === royalChildId)?.royalTitle,
    'King',
  );
});

// ============================================================================
// SAVE SCHEMA v8: MIGRATION v7 -> v8 (10 FOUNDERS PRESERVED) & ROUND-TRIP
// ============================================================================

test('Save Schema v8: Fresh save stamps UTC clock, persists all Ops 10-15 state, and migrates legacy v7 (10 founders) cleanly without duplicating Homies', () => {
  assert.equal(SAVE_SCHEMA_VERSION, 9);
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);

  const fresh = createInitialSaveData(
    { seed: 'SAVE-V8-TEST-07' },
    'medium',
    undefined,
    { name: 'Soren', sex: 'male', spouseSeed: 'V8-SPOUSE', kingdomName: 'Solar Crown' },
  );
  assert.equal(fresh.schemaVersion, 9);
  assert.equal(fresh.livingUniverse.homies.length, 12);
  assert.equal(fresh.livingUniverse.genealogyArchive?.originalFounderIds.length, 10);

  const saveRes = manager.save(fresh);
  assert.equal(saveRes.ok, true);

  const loaded = manager.load();
  assert.equal(loaded.status, 'loaded');
  assert.equal(loaded.data?.schemaVersion, 9);
  assert.equal(loaded.data?.livingUniverse.royalDynasty?.kingdomName, 'Solar Crown');
  assert.ok((loaded.data?.livingUniverse.simulationClock?.lastSavedUtcMs ?? 0) > 0);

  // Legacy v7 save (exactly 10 original founders, no royal couple yet) migrates cleanly to v9 WITHOUT duplicating or overwriting Homies
  const legacyV7 = {
    ...fresh,
    schemaVersion: 7,
    livingUniverse: {
      ...fresh.livingUniverse,
      homies: fresh.livingUniverse.homies.filter((h) => !h.isPlayerCharacter && !h.isRoyalSpouse),
      simulationClock: undefined,
      royalDynasty: undefined,
      royalTreasury: undefined,
      taxPolicy: undefined,
      kingdomSentiment: undefined,
      households: undefined,
      businesses: undefined,
      auditedLedger: undefined,
    },
  };
  assert.equal(legacyV7.livingUniverse.homies.length, 10);

  const migrated = validateAndMigrateSave(legacyV7);
  assert.equal(migrated.valid, true);
  assert.equal(migrated.migratedFromVersion, 7);
  assert.equal(migrated.data?.schemaVersion, 9);
  assert.equal(
    migrated.data?.livingUniverse.homies.length,
    10,
    'Legacy v7 10-founder save must preserve exact 10 Homies on v9 migration without injecting or duplicating Homies',
  );
  assert.ok(migrated.data?.livingUniverse.simulationClock);
  assert.ok((migrated.data?.livingUniverse.households?.length ?? 0) >= 1);
  assert.ok(migrated.data?.livingUniverse.taxPolicy);
  assert.ok(migrated.data?.livingUniverse.royalTreasury);

  // Idempotent second pass produces identical Homie count and schemaVersion 9
  const migratedAgain = validateAndMigrateSave(migrated.data);
  assert.equal(migratedAgain.valid, true);
  assert.equal(migratedAgain.data?.livingUniverse.homies.length, 10);
});
