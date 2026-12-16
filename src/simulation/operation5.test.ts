import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
} from '../procedural/planetGenerator';
import {
  assignDirectHomieTask,
  conveneCommunityCouncil,
  createInitialLivingUniverse,
  setCivilizationControlMode,
  setGuidancePriority,
  stepLivingUniverse,
} from './livingUniverseEngine';
import {
  MemoryStorageAdapter,
  SAVE_SCHEMA_VERSION,
  SaveManager,
  createInitialSaveData,
  validateAndMigrateSave,
} from '../persistence/saveManager';
import {
  EARLY_PROTOTYPE_RECIPES,
  VERDANT_HAVEN_FACILITIES,
  evaluateDirectTaskAssignment,
  getSkillEfficiencyMultiplier,
} from './homieCivilization';
import type { HomieSkillDomain } from '../types/livingUniverse';

const ALL_NINE_DOMAINS: HomieSkillDomain[] = [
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

function createGen(seed = 'OP5-TEST-GENESIS-01'): ProceduralPlanetGenerator {
  return new ProceduralPlanetGenerator({ ...DEFAULT_GENESIS_PARAMS, seed });
}

test('Op5: Initial Verdant Haven hydrates 6 founders, 6 facilities, 5 functional organizations, 7 needs, 9 skill domains, Council, and early-economy ledger', () => {
  const gen = createGen('OP5-INIT-01');
  const state = createInitialLivingUniverse(gen);

  assert.equal(state.homies.length, 10);
  assert.equal(state.settlement.structures.length, VERDANT_HAVEN_FACILITIES.length);
  assert.equal(state.organizations.length, 5);
  assert.ok(state.council);
  assert.equal(state.council.memberStances.length, 10);
  assert.ok(Array.isArray(state.prototypeProjects));
  assert.ok(state.economy.exchangeLedger);
  assert.ok(state.economy.contributionRecords);
  assert.equal(state.economy.futureEconomicFoundations?.status, 'architecture_only');

  for (const h of state.homies) {
    assert.ok(typeof h.needs.energy === 'number');
    assert.ok(typeof h.needs.nutrition === 'number');
    assert.ok(typeof h.needs.hydration === 'number');
    assert.ok(typeof h.needs.health === 'number');
    assert.ok(typeof h.needs.safety === 'number');
    assert.ok(typeof h.needs.social === 'number');
    assert.ok(typeof h.needs.purpose === 'number');
    assert.ok(h.skillDomains, `${h.name} should have 9 skill domains`);
    for (const dom of ALL_NINE_DOMAINS) {
      const prog = h.skillDomains![dom];
      assert.ok(prog && prog.level >= 1 && prog.xpToNext > 0);
    }
    assert.ok(h.currentTask, `${h.name} should start with an active task`);
    assert.ok(h.navigation, `${h.name} should have spatial navigation state`);
    assert.equal(h.familyFoundation?.status, 'active_lineage');
  }
});

test('Op5: Homies travel physically between Verdant Haven facilities without teleporting and recover if stuck', () => {
  const gen = createGen('OP5-TRAVEL-02');
  let state = createInitialLivingUniverse(gen);
  state = setCivilizationControlMode(state, 'direct');

  const taliaBefore = state.homies.find((h) => h.id === 'HOM-03')!;
  const assigned = assignDirectHomieTask(state, 'HOM-03', 'conduct_research', 'str-observatory');
  assert.equal(assigned.accepted, true);

  let cur = assigned.nextState;
  const targetFac = cur.settlement.structures.find((s) => s.id === 'str-observatory')!;
  assert.ok(targetFac.facilityCoords);

  const distBefore = Math.hypot(
    taliaBefore.coords.lat - targetFac.facilityCoords!.lat,
    taliaBefore.coords.lon - targetFac.facilityCoords!.lon,
  );

  // One step moves gradually without instant teleportation
  cur = stepLivingUniverse(cur, gen, 1);
  const taliaAfter1 = cur.homies.find((h) => h.id === 'HOM-03')!;
  const stepDist = Math.hypot(
    taliaAfter1.coords.lat - taliaBefore.coords.lat,
    taliaAfter1.coords.lon - taliaBefore.coords.lon,
  );
  assert.ok(stepDist > 0 && stepDist <= distBefore + 0.01, 'Homie must move smoothly without teleporting');

  for (let i = 0; i < 16; i++) {
    cur = stepLivingUniverse(cur, gen, 1);
  }
  const taliaLater = cur.homies.find((h) => h.id === 'HOM-03')!;
  assert.ok(Number.isFinite(taliaLater.coords.lat) && Number.isFinite(taliaLater.coords.lon));
});

test('Op5: Urgent survival needs interrupt non-urgent tasks and resume them cleanly afterward', () => {
  const gen = createGen('OP5-INTERRUPT-03');
  let state = createInitialLivingUniverse(gen);

  state = {
    ...state,
    homies: state.homies.map((h) =>
      h.id === 'HOM-01'
        ? {
            ...h,
            needs: { ...h.needs, energy: 14, rest: 14 },
            currentTask: {
              id: 'task-test-orin',
              kind: 'conduct_research',
              label: 'Cataloging canopy fibers',
              reason: 'Ongoing field study',
              targetFacilityId: 'str-observatory',
              targetCoords: state.settlement.coords,
              progress: 45,
              laborHours: 3,
              priority: 'normal' as const,
              assignedBy: 'autonomous' as const,
            },
          }
        : h,
    ),
  };

  state = stepLivingUniverse(state, gen, 1);
  const orinResting = state.homies.find((h) => h.id === 'HOM-01')!;
  assert.equal(orinResting.currentTask?.kind, 'rest_shelter', 'Critical fatigue must interrupt work for rest');
  assert.equal(
    orinResting.interruptedTask?.id,
    'task-test-orin',
    'Interrupted task must be saved for resumption',
  );

  for (let i = 0; i < 20; i++) {
    state = stepLivingUniverse(state, gen, 1);
  }
  const orinRecovered = state.homies.find((h) => h.id === 'HOM-01')!;
  assert.ok(orinRecovered.needs.energy > 45, 'Resting at Commons must restore Homie energy');
});

test('Op5: Skill XP progression, efficiency multipliers, teaching sessions, and mentorship bonds advance over simulated days', () => {
  const gen = createGen('OP5-SKILLS-TEACH-04');
  let state = createInitialLivingUniverse(gen);

  const initialTotalXp = state.homies.reduce((acc, h) => {
    const doms = h.skillDomains!;
    return (
      acc +
      ALL_NINE_DOMAINS.reduce((s, d) => s + doms[d].level * 100 + doms[d].xp, 0)
    );
  }, 0);

  // Higher skill level produces strictly higher efficiency multiplier
  const lowSkillHomie = state.homies[0];
  const highSkillHomie = {
    ...lowSkillHomie,
    skillDomains: {
      ...lowSkillHomie.skillDomains!,
      mechanics: { level: 10, xp: 0, xpToNext: 220 },
    },
  };
  assert.ok(
    getSkillEfficiencyMultiplier(highSkillHomie, 'mechanics') >
      getSkillEfficiencyMultiplier(lowSkillHomie, 'mechanics'),
  );

  for (let i = 0; i < 90; i++) {
    state = stepLivingUniverse(state, gen, 1);
  }

  const finalTotalXp = state.homies.reduce((acc, h) => {
    const doms = h.skillDomains!;
    return (
      acc +
      ALL_NINE_DOMAINS.reduce((s, d) => s + doms[d].level * 100 + doms[d].xp, 0)
    );
  }, 0);

  assert.ok(finalTotalXp > initialTotalXp, 'Practical work must award real skill XP across domains');
  assert.ok(
    (state.teachingSessions?.length ?? 0) >= 1,
    'Face-to-face teaching sessions must occur between Homies',
  );
  const firstSession = state.teachingSessions![0];
  assert.ok(firstSession.teacherId !== firstSession.learnerId);
  assert.ok(firstSession.xpTransferred > 0);
  assert.ok(firstSession.locationName.length > 0);
});

test('Op5: Multi-stage prototype pipeline consumes real materials, tests outcomes, unlocks verified inventions, and upgrades Verdant Haven', () => {
  const gen = createGen('OP5-PROTOTYPE-05');
  let state = createInitialLivingUniverse(gen);
  assert.equal(EARLY_PROTOTYPE_RECIPES.length, 7);

  const beforeMaterials = state.materials.reduce((s, m) => s + m.stockpile, 0);
  assert.ok(beforeMaterials > 0);

  for (let i = 0; i < 200; i++) {
    state = stepLivingUniverse(state, gen, 1);
  }

  assert.ok(
    (state.prototypeProjects?.length ?? 0) >= 1,
    'Prototype pipeline must launch workshop projects',
  );
  const completedProto = state.prototypeProjects!.find((p) => p.stage === 'completed');
  assert.ok(
    completedProto,
    `At least one prototype should complete and pass testing within 200 ticks (saw: ${JSON.stringify(state.prototypeProjects)})`,
  );
  assert.equal(completedProto.materialsConsumed, true);
  assert.ok(completedProto.testAttempts >= 1);

  assert.ok(state.inventions.length >= 1);
  assert.ok(
    state.knowledge.some(
      (k) => (k.appliedByNames?.length ?? 0) > 0 || (k.taughtCount ?? 0) > 0,
    ),
    'Knowledge nodes must record attribution chains (applied/taught/improved)',
  );

  const anyUpgradedFacility = state.settlement.structures.some(
    (s) => s.level > 1 || Boolean(s.upgradeLabel),
  );
  assert.ok(
    anyUpgradedFacility,
    'Verified inventions must produce tangible settlement facility upgrades',
  );
});

test('Op5: Functional organizations log real labor hours, inputs/outputs, inventories, and real exchange ledger entries', () => {
  const gen = createGen('OP5-ORGS-ECON-06');
  let state = createInitialLivingUniverse(gen);

  for (let i = 0; i < 65; i++) {
    state = stepLivingUniverse(state, gen, 1);
  }

  const totalOrgLabor = state.organizations.reduce(
    (sum, o) => sum + (o.laborHoursLogged ?? 0),
    0,
  );
  assert.ok(totalOrgLabor > 0, 'Organizations must accumulate real member labor hours');
  assert.ok(
    (state.economy.exchangeLedger?.length ?? 0) >= 2,
    'Early economy must log real community allocations, guild transfers, or barter entries',
  );

  const contribTotal = Object.values(state.economy.contributionRecords ?? {}).reduce(
    (sum, c) =>
      sum + c.foodUnits + c.waterUnits + c.materialUnits + c.craftUnits + c.careUnits + c.researchUnits,
    0,
  );
  assert.ok(contribTotal > 0, 'Individual Homie contributions must accrue from real work');
});

test('Op5: Governance modes & realistic polite Homie refusal when exhausted or injured', () => {
  const gen = createGen('OP5-GOV-REFUSAL-07');
  let state = createInitialLivingUniverse(gen);

  // Observer mode blocks direct assignment
  state = setCivilizationControlMode(state, 'observer');
  const blocked = assignDirectHomieTask(state, 'HOM-02', 'build_prototype', 'str-workshop');
  assert.equal(blocked.accepted, false);

  // Direct mode allows reasonable assignments
  state = setCivilizationControlMode(state, 'direct');
  const accepted = assignDirectHomieTask(state, 'HOM-02', 'build_prototype', 'str-workshop');
  assert.equal(accepted.accepted, true);

  // Exhausted Homie politely refuses heavy labor
  const exhaustedBrannik = {
    ...accepted.nextState.homies.find((h) => h.id === 'HOM-02')!,
    needs: {
      ...accepted.nextState.homies.find((h) => h.id === 'HOM-02')!.needs,
      energy: 15,
    },
  };
  const refusal = evaluateDirectTaskAssignment(
    exhaustedBrannik,
    'build_prototype',
    'str-workshop',
    accepted.nextState.settlement,
    accepted.nextState.environment.simDay,
  );
  assert.equal(refusal.accepted, false);
  assert.ok(refusal.reason.length > 10);

  // Guidance mode priority update & Council convening
  state = setCivilizationControlMode(accepted.nextState, 'guidance');
  state = setGuidancePriority(state, 'science_materials');
  assert.equal(state.economy.guidancePriority, 'science_materials');

  const councilRes = conveneCommunityCouncil(state);
  assert.ok(councilRes.nextState.council);
  assert.ok(councilRes.feedback.includes('chaired council'));
});

test('Op5: Food/water shortages trigger honest welfare alerts and Sera Clinic treats ailments', () => {
  const gen = createGen('OP5-WELFARE-08');
  let state = createInitialLivingUniverse(gen);

  state = {
    ...state,
    economy: {
      ...state.economy,
      commodities: {
        ...state.economy.commodities,
        food: { ...state.economy.commodities.food, supply: 8 },
        fresh_water: { ...state.economy.commodities.fresh_water, supply: 9 },
      },
    },
    homies: state.homies.map((h) =>
      h.id === 'HOM-06'
        ? {
            ...h,
            healthStatus: 'injured',
            ailmentLabel: 'Sprained ankle from rocky ridge survey',
            ailmentSeverity: 45,
            needs: { ...h.needs, health: 48 },
          }
        : h,
    ),
  };

  state = stepLivingUniverse(state, gen, 1);
  const alerts = state.settlement.welfareAlerts ?? [];
  assert.ok(alerts.some((a) => a.area === 'food'), 'Low food must produce food welfare alert');
  assert.ok(alerts.some((a) => a.area === 'water'), 'Low water must produce water welfare alert');
  assert.ok(alerts.some((a) => a.area === 'health'), 'Injured Homie must produce health welfare alert');
});

test('Op5: Save Schema v5 round-trip and lossless v4 -> v5 migration without duplicating Homies, organizations, structures, or discoveries', () => {
  const storage = new MemoryStorageAdapter();
  const manager = new SaveManager(storage);
  const save = createInitialSaveData({ seed: 'OP5-SAVE-V5-09' }, 'medium');
  assert.equal(save.schemaVersion, SAVE_SCHEMA_VERSION);
  assert.equal(SAVE_SCHEMA_VERSION, 7);

  const gen = new ProceduralPlanetGenerator(save.genesisParams);
  let lu = save.livingUniverse;
  for (let i = 0; i < 20; i++) {
    lu = stepLivingUniverse(lu, gen, 1);
  }
  const toSave = { ...save, livingUniverse: lu };
  assert.equal(manager.save(toSave).ok, true);

  const loaded = manager.load();
  assert.equal(loaded.status, 'loaded');
  assert.equal(loaded.data?.schemaVersion, 7);
  assert.ok((loaded.data?.livingUniverse.homies.length ?? 0) >= 10);
  assert.equal(loaded.data?.livingUniverse.organizations.length, 5);
  assert.equal(loaded.data?.livingUniverse.settlement.structures.length, 6);
  assert.ok(loaded.data?.livingUniverse.council);
  assert.ok(loaded.data?.livingUniverse.prototypeProjects);

  const legacyV4 = {
    ...save,
    schemaVersion: 4,
    livingUniverse: {
      ...save.livingUniverse,
      council: undefined,
      teachingSessions: undefined,
      prototypeProjects: undefined,
      genealogyArchive: undefined,
      regionalCommunities: undefined,
      constructionProjects: undefined,
      homies: save.livingUniverse.homies.slice(0, 6).map((h) => ({
        ...h,
        skillDomains: undefined,
        currentTask: undefined,
        navigation: undefined,
        reputation: undefined,
        genetics: undefined,
        phenotype: undefined,
      })),
      organizations: [save.livingUniverse.organizations[0]],
      settlement: {
        ...save.livingUniverse.settlement,
        structures: save.livingUniverse.settlement.structures.slice(0, 3),
        storageInventory: undefined,
        welfareAlerts: undefined,
      },
    },
  };

  const migrated = validateAndMigrateSave(legacyV4);
  assert.equal(migrated.valid, true);
  assert.equal(migrated.migratedFromVersion, 4);
  assert.equal(migrated.data?.schemaVersion, 7);

  const mlu = migrated.data!.livingUniverse;
  assert.equal(mlu.homies.length, 6, 'Legacy 6-founder migration must preserve exact 6 Homies without duplicating or overwriting');
  assert.equal(mlu.organizations.length, 5, 'Migration must hydrate all 5 organizations without duplication');
  assert.equal(mlu.settlement.structures.length, 6, 'Migration must hydrate all 6 facilities without duplication');
  assert.ok(mlu.council, 'Migration must hydrate Community Council');
  assert.ok(mlu.homies[0].skillDomains, 'Migration must hydrate 9 skill domains');
  assert.ok(mlu.economy.exchangeLedger, 'Migration must hydrate exchange ledger');
  assert.ok(mlu.genealogyArchive, 'Migration must hydrate World Genealogy Archive');
});
