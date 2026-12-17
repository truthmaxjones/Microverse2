import type {
  ChronicleEvent,
  ClanCulturalKnowledge,
  ClanRecord,
  DiagnosticLogEntry,
  FoodPreservationMethod,
  FoodWebState,
  FunctionalSpeciesId,
  HomieIndividual,
  HomiePersonalKnowledge,
  HomieWildlingEncounterRecord,
  LearningTelemetryState,
  WildlingIndividual,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import { angularDistanceDeg } from './clansAndControl';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

const SPECIES_NATURE: Record<
  FunctionalSpeciesId,
  {
    attitude: 'useful' | 'caution' | 'hazardous' | 'neutral';
    encounterKind: HomieWildlingEncounterRecord['kind'];
    note: string;
  }
> = {
  forest_stalker: {
    attitude: 'hazardous',
    encounterKind: 'predator_alert',
    note: 'Alerted the clan after spotting a territorial Forest Stalker hunting near camp.',
  },
  prismwing: {
    attitude: 'useful',
    encounterKind: 'pollination_observation',
    note: 'Observed Prismwings pollinating fruiting canopy trees and recorded their beneficial role.',
  },
  opalfin: {
    attitude: 'useful',
    encounterKind: 'waterhole_sighting',
    note: 'Spotted Opalfins schooling in clear water, confirming healthy aquatic habitat.',
  },
  dewhopper: {
    attitude: 'useful',
    encounterKind: 'waterhole_sighting',
    note: 'Noticed Dewhoppers thriving around wetlands, indicating clean freshwater moisture.',
  },
  emerald_runner: {
    attitude: 'caution',
    encounterKind: 'curious_camp_visit',
    note: 'Encountered a swift Emerald Runner investigating camp edges; learned to guard open baskets.',
  },
  obsidian_shellback: {
    attitude: 'neutral',
    encounterKind: 'protective_coexistence',
    note: 'Watched an armored Obsidian Shellback foraging peacefully and recycling fallen foliage.',
  },
  jewelback: {
    attitude: 'useful',
    encounterKind: 'pollination_observation',
    note: 'Observed Jewelbacks enriching compost and garden soil around clan plots.',
  },
  glimmerdart: {
    attitude: 'useful',
    encounterKind: 'pollination_observation',
    note: 'Watched aerial Glimmerdarts controlling pest insects and pollinating blossoms.',
  },
};

const DISCOVERABLE_CULTURAL_TECHNIQUES: ReadonlyArray<{
  id: string;
  title: string;
  domain: ClanCulturalKnowledge['domain'];
  practicalEffect: string;
  preservationUnlock?: FoodPreservationMethod;
}> = [
  {
    id: 'ck-smoke-curing',
    title: 'Hearth Smoke-Curing',
    domain: 'preservation',
    practicalEffect: 'Slows food spoilage by ~50% through controlled hearth smoke drying.',
    preservationUnlock: 'smoked',
  },
  {
    id: 'ck-salt-brine',
    title: 'Mineral Salt Brining',
    domain: 'preservation',
    practicalEffect: 'Cuts food spoilage by ~55% using local mineral salt.',
    preservationUnlock: 'salted',
  },
  {
    id: 'ck-cold-larder',
    title: 'Sub-Surface Cold Cellar',
    domain: 'preservation',
    practicalEffect: 'Keeps clan granaries cool and cuts spoilage by ~65%.',
    preservationUnlock: 'cold_cellar',
  },
  {
    id: 'ck-predator-watch',
    title: 'Predator Warning Calls',
    domain: 'ecology',
    practicalEffect: 'Coordinated calls help clan members avoid hunting predators safely.',
  },
  {
    id: 'ck-rotational-harvest',
    title: 'Sustainable Harvest Rotation',
    domain: 'ecology',
    practicalEffect: 'Restores local flora vitality and reduces wildlife habitat disturbance.',
  },
  {
    id: 'ck-timber-joinery',
    title: 'Interlocking Timber Joinery',
    domain: 'construction',
    practicalEffect: 'Speeds shelter construction and improves structural weather durability.',
  },
];

export function createInitialLearningTelemetry(): LearningTelemetryState {
  return {
    personalExperimentsTotal: 0,
    personalBreakthroughsTotal: 0,
    socialTeachingAttempts: 0,
    socialTeachingSuccesses: 0,
    socialTeachingMisunderstandings: 0,
    culturalTechniquesAdopted: 0,
    culturalTechniquesDecayed: 0,
  };
}

export function createEmptyPersonalKnowledge(): HomiePersonalKnowledge {
  return {
    knownFoodCoords: [],
    knownWaterCoords: [],
    knownHazardCoords: [],
    speciesAwareness: {},
    experimentCount: 0,
    failedExperiments: 0,
    successfulDiscoveries: 0,
    practiceMasteryBonusPct: 0,
  };
}

/**
 * Steps 3-Layer Self-Learning (Personal -> Social -> Cultural, strictly separate from genetics)
 * AND emergent perceptual Homie-Wildling encounters + living ecology feedback.
 */
export function stepLivingEcologyAndLearning(params: {
  homies: HomieIndividual[];
  wildlings: WildlingIndividual[];
  clans: ClanRecord[];
  foodWeb: FoodWebState;
  prevEncounters?: HomieWildlingEncounterRecord[];
  prevTelemetry?: LearningTelemetryState;
  simDay: number;
  simHour: number;
  stepHours: number;
  seed: string;
}): {
  homies: HomieIndividual[];
  wildlings: WildlingIndividual[];
  clans: ClanRecord[];
  foodWeb: FoodWebState;
  encounters: HomieWildlingEncounterRecord[];
  telemetry: LearningTelemetryState;
  chronicleAdditions: Array<Omit<ChronicleEvent, 'id' | 'season'>>;
  diagnostics: DiagnosticLogEntry[];
} {
  const {
    homies,
    wildlings,
    clans,
    foodWeb,
    prevEncounters,
    prevTelemetry,
    simDay,
    simHour,
    stepHours,
    seed,
  } = params;

  const rng = createSeededRng(`${seed}:eco-learn:${simDay}:${Math.round(simHour * 10)}`);
  const nextHomies = homies.map((h) => ({
    ...h,
    personalKnowledge: h.personalKnowledge
      ? {
          ...h.personalKnowledge,
          knownFoodCoords: [...h.personalKnowledge.knownFoodCoords],
          knownWaterCoords: [...h.personalKnowledge.knownWaterCoords],
          knownHazardCoords: [...h.personalKnowledge.knownHazardCoords],
          speciesAwareness: { ...h.personalKnowledge.speciesAwareness },
        }
      : createEmptyPersonalKnowledge(),
  }));
  const nextWildlings = wildlings.map((w) => ({ ...w }));
  const nextClans = clans.map((c) => ({
    ...c,
    culturalKnowledge: c.culturalKnowledge.map((ck) => ({
      ...ck,
      practitionerIds: [...ck.practitionerIds],
    })),
    knownSpeciesAttitudes: { ...c.knownSpeciesAttitudes },
    historyLog: [...c.historyLog],
  }));

  const encounters = [...(prevEncounters ?? [])];
  const telemetry: LearningTelemetryState = {
    ...(prevTelemetry ?? createInitialLearningTelemetry()),
  };
  const chronicleAdditions: Array<Omit<ChronicleEvent, 'id' | 'season'>> = [];
  const diagnostics: DiagnosticLogEntry[] = [];
  let nextFoodWeb = { ...foodWeb };

  const clanMap = new Map(nextClans.map((c) => [c.id, c]));

  // --------------------------------------------------------------------------
  // 1. LAYER 1: PERSONAL PERCEPTION, PRACTICE & EXPERIMENTATION
  // --------------------------------------------------------------------------
  for (const h of nextHomies) {
    const stage = h.lifeStage ?? 'adult';
    if (stage === 'newborn' || stage === 'infant') continue;
    const pk = h.personalKnowledge!;
    const clan = h.clanId ? clanMap.get(h.clanId) : undefined;

    // Personal spatial memory updates (non-omniscient: only learns places they actually visit)
    if (h.activity === 'farming' || h.activity === 'foraging_materials') {
      if (pk.knownFoodCoords.length < 4 && !pk.knownFoodCoords.some((c) => angularDistanceDeg(c, h.coords) < 0.8)) {
        pk.knownFoodCoords.push({ ...h.coords });
      }
    } else if (h.activity === 'drinking' || h.activity === 'carrying') {
      if (pk.knownWaterCoords.length < 4 && !pk.knownWaterCoords.some((c) => angularDistanceDeg(c, h.coords) < 0.8)) {
        pk.knownWaterCoords.push({ ...h.coords });
      }
    }

    // Practice improves personal mastery (separate from genetics)
    if (
      h.activity === 'farming' ||
      h.activity === 'crafting' ||
      h.activity === 'building' ||
      h.activity === 'researching' ||
      h.activity === 'foraging_materials'
    ) {
      const learningRate = (0.45 + (h.genetics?.traits.learningAptitude ?? 60) / 220) * Math.min(3, stepHours);
      pk.practiceMasteryBonusPct = clamp(Math.round((pk.practiceMasteryBonusPct + learningRate * 0.28) * 10) / 10, 0, 35);
    }

    // Personal experimentation (can fail or succeed; breakthroughs can unlock clan cultural knowledge!)
    const experimentChance = clamp(0.015 * Math.min(4, stepHours) * (0.6 + h.personality.curiosity / 100), 0.005, 0.14);
    if (stage !== 'child' && rng() < experimentChance) {
      pk.experimentCount += 1;
      telemetry.personalExperimentsTotal += 1;
      const successProb = clamp(
        0.35 + (h.genetics?.traits.problemSolving ?? 60) / 200 + pk.practiceMasteryBonusPct / 100,
        0.2,
        0.85,
      );
      if (rng() < successProb) {
        pk.successfulDiscoveries += 1;
        pk.practiceMasteryBonusPct = clamp(pk.practiceMasteryBonusPct + 1.5, 0, 35);
        telemetry.personalBreakthroughsTotal += 1;

        // If clan doesn't yet know a cultural technique, adopt it into Layer 3 Cultural Knowledge!
        if (clan) {
          const unknownTech = DISCOVERABLE_CULTURAL_TECHNIQUES.find(
            (t) => !clan.culturalKnowledge.some((ck) => ck.id === t.id),
          );
          if (unknownTech && rng() < 0.35) {
            clan.culturalKnowledge.push({
              id: unknownTech.id,
              title: unknownTech.title,
              domain: unknownTech.domain,
              strengthPct: 54,
              practitionerIds: [h.id],
              discoveredDay: simDay,
              lastPracticedDay: simDay,
              transmissionCount: 0,
              failedTransmissions: 0,
              practicalEffect: unknownTech.practicalEffect,
              preservationUnlock: unknownTech.preservationUnlock,
            });
            telemetry.culturalTechniquesAdopted += 1;
            clan.historyLog.unshift({
              day: simDay,
              event: `${h.name} discovered "${unknownTech.title}" through practical experimentation.`,
            });
            chronicleAdditions.push({
              day: simDay,
              hour: simHour,
              category: 'science',
              title: `${clan.name} Discovers ${unknownTech.title}`,
              detail: `${h.name} refined ${unknownTech.title} through hands-on experimentation. ${unknownTech.practicalEffect}`,
              actors: [h.name, clan.name],
            });
          }
        }
      } else {
        pk.failedExperiments += 1;
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. LAYER 2 & 3: SOCIAL LEARNING (IMPERFECT TRANSMISSION) & CULTURAL RETENTION
  // --------------------------------------------------------------------------
  const livingIds = new Set(nextHomies.map((h) => h.id));
  for (const clan of nextClans) {
    const members = nextHomies.filter((h) => h.clanId === clan.id);

    for (const ck of clan.culturalKnowledge) {
      // Prune deceased practitioners
      ck.practitionerIds = ck.practitionerIds.filter((id) => livingIds.has(id));

      if (ck.practitionerIds.length > 0) {
        // Active practice maintains & slowly strengthens cultural knowledge
        ck.strengthPct = clamp(Math.round((ck.strengthPct + 0.4 * Math.min(3, stepHours)) * 10) / 10, 0, 100);
        ck.lastPracticedDay = simDay;

        // Social teaching attempt from a practitioner to a non-practitioner clan member
        const learner = members.find(
          (m) =>
            !ck.practitionerIds.includes(m.id) &&
            (m.lifeStage === 'child' ||
              m.lifeStage === 'adolescent' ||
              m.lifeStage === 'young_adult' ||
              m.lifeStage === 'adult'),
        );
        if (learner && rng() < 0.08 * Math.min(4, stepHours)) {
          telemetry.socialTeachingAttempts += 1;
          const teachSuccess = clamp(
            0.55 + (learner.genetics?.traits.learningAptitude ?? 60) / 250,
            0.4,
            0.9,
          );
          if (rng() < teachSuccess) {
            ck.practitionerIds.push(learner.id);
            ck.transmissionCount += 1;
            telemetry.socialTeachingSuccesses += 1;
            if (learner.personalKnowledge) {
              learner.personalKnowledge.practiceMasteryBonusPct = clamp(
                learner.personalKnowledge.practiceMasteryBonusPct + 1.2,
                0,
                35,
              );
            }
          } else {
            // Realistic imperfect transmission: misunderstood on first try
            ck.failedTransmissions += 1;
            telemetry.socialTeachingMisunderstandings += 1;
          }
        }
      } else {
        // Unpracticed cultural knowledge gradually decays and can be lost!
        const decay = 1.6 * Math.min(5, stepHours / 6);
        ck.strengthPct = clamp(Math.round((ck.strengthPct - decay) * 10) / 10, 0, 100);
        if (ck.strengthPct <= 0) {
          telemetry.culturalTechniquesDecayed += 1;
          clan.historyLog.unshift({
            day: simDay,
            event: `Unpracticed tradition "${ck.title}" faded from living clan memory.`,
          });
        }
      }
    }

    clan.culturalKnowledge = clan.culturalKnowledge.filter((ck) => ck.strengthPct > 0);
  }

  // --------------------------------------------------------------------------
  // 3. PERCEPTUAL HOMIE–WILDLING ENCOUNTERS & LIVING ECOLOGY FEEDBACK
  // --------------------------------------------------------------------------
  if (nextWildlings.length > 0 && nextHomies.length > 0 && rng() < clamp(0.18 * Math.min(4, stepHours), 0.08, 0.55)) {
    // Sample a Homie and check for nearest perceptible Wildling within 18°
    const observer = nextHomies[Math.floor(rng() * nextHomies.length)];
    let nearestWildling: WildlingIndividual | null = null;
    let bestDist = 18;

    for (const w of nextWildlings) {
      const d = angularDistanceDeg(observer.coords, w.coords);
      if (d < bestDist) {
        bestDist = d;
        nearestWildling = w;
      }
    }

    if (nearestWildling) {
      const meta = SPECIES_NATURE[nearestWildling.speciesId];
      const pk = observer.personalKnowledge!;
      const prevAware = pk.speciesAwareness[nearestWildling.speciesId];
      pk.speciesAwareness[nearestWildling.speciesId] = {
        encounters: (prevAware?.encounters ?? 0) + 1,
        assessment: meta.attitude,
        lastSeenDay: simDay,
      };

      const clan = observer.clanId ? clanMap.get(observer.clanId) : undefined;
      if (clan) {
        clan.knownSpeciesAttitudes[nearestWildling.speciesId] = meta.attitude;
      }

      // Ecological & behavioral reactions
      if (meta.attitude === 'hazardous') {
        if (pk.knownHazardCoords.length < 4) {
          pk.knownHazardCoords.push({ ...nearestWildling.coords });
        }
        observer.needs.safety = clamp((observer.needs.safety ?? 80) - 6, 15, 100);
        // Predator notices human presence and adjusts trust/distance
        nearestWildling.trustHomies = clamp(nearestWildling.trustHomies - 2, 0, 100);
      } else if (meta.attitude === 'useful') {
        observer.needs.morale = clamp(observer.needs.morale + 3, 0, 100);
        nearestWildling.trustHomies = clamp(nearestWildling.trustHomies + 2, 0, 100);
      }

      const enc: HomieWildlingEncounterRecord = {
        id: `enc-${simDay}-${Math.round(simHour * 10)}-${observer.id}-${nearestWildling.id}`,
        day: simDay,
        hour: Math.round(simHour * 10) / 10,
        homieId: observer.id,
        homieName: observer.name,
        clanId: observer.clanId ?? 'clan-origin-01',
        wildlingId: nearestWildling.id,
        wildlingName: nearestWildling.name,
        speciesId: nearestWildling.speciesId,
        kind: meta.encounterKind,
        outcome: `${observer.name} encountered ${nearestWildling.speciesName} ${nearestWildling.name}. ${meta.note}`,
        learnedAttitude: meta.attitude,
      };
      encounters.unshift(enc);

      diagnostics.push({
        id: `diag-${enc.id}`,
        simDay,
        category: 'wildlife',
        severity: meta.attitude === 'hazardous' ? 'warn' : 'info',
        entityId: observer.id,
        message: enc.outcome,
      });
    }
  }

  // 4. Living Ecological Feedback: sustainable harvest traditions restore flora; heavy unmitigated harvesting pressures wildlife
  const sustainableClansCount = nextClans.filter((c) =>
    c.culturalKnowledge.some((ck) => ck.id === 'ck-rotational-harvest' && ck.strengthPct >= 40),
  ).length;
  const activeGatherers = nextHomies.filter((h) => h.activity === 'foraging_materials' || h.activity === 'farming').length;
  const harvestPressure = Math.max(0, activeGatherers - (6 + sustainableClansCount * 3));

  if (harvestPressure > 0) {
    // Overharvesting slightly degrades local flora biomass & pushes remote wildlife migration pressure up
    nextFoodWeb.floraBiomass = clamp(
      Math.round((nextFoodWeb.floraBiomass - harvestPressure * 0.14 * Math.min(2, stepHours / 12)) * 10) / 10,
      18,
      99,
    );
    nextFoodWeb.remotePopulations = nextFoodWeb.remotePopulations.map((rp) => ({
      ...rp,
      migrationPressure: clamp(Math.round(rp.migrationPressure + harvestPressure * 0.8), 0, 100),
    }));
  } else if (sustainableClansCount > 0) {
    // Conservation & sustainable rotation gently restore flora and stabilize ecosystems
    nextFoodWeb.floraBiomass = clamp(
      Math.round((nextFoodWeb.floraBiomass + sustainableClansCount * 0.12 * Math.min(2, stepHours / 12)) * 10) / 10,
      18,
      99,
    );
  }

  return {
    homies: nextHomies,
    wildlings: nextWildlings,
    clans: nextClans,
    foodWeb: nextFoodWeb,
    encounters: encounters.slice(0, 32),
    telemetry,
    chronicleAdditions,
    diagnostics,
  };
}
