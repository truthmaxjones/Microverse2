import type {
  ChronicleEvent,
  ConstructionProjectRecord,
  CulturalTradition,
  EconomyState,
  HomieIndividual,
  HomieMemoryEntry,
  HomieSkillDomain,
  KnowledgeNode,
  RegionalCommunityRecord,
  WeatherCondition,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import { grantSkillXp, syncLegacySkillsFromDomains } from './homieCivilization';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

// ============================================================================
// CULTURAL INHERITANCE (TRACKED SEPARATELY FROM GENETIC INHERITANCE)
// ============================================================================

export function createInitialCulturalTraditions(
  regionalCommunities: RegionalCommunityRecord[],
  homies: HomieIndividual[],
): CulturalTradition[] {
  const templates: Array<{
    id: string;
    name: string;
    domain: CulturalTradition['domain'];
    description: string;
    practicalBonus: string;
  }> = [
    {
      id: 'trad-haven-herbalism',
      name: 'Verdant Hearth Botanical Care',
      domain: 'medicine',
      description: 'Structured botanical infusion prep, maternity care, and field ecological notebooks.',
      practicalBonus: '+8% medicine & field ecology learning efficiency',
    },
    {
      id: 'trad-frosthearth-masonry',
      name: 'Frosthearth Thermal Joinery',
      domain: 'climate_adaptation',
      description: 'Double-walled timber-stone insulation and heat-banking hearths for cold uplands.',
      practicalBonus: '+10% cold-climate shelter building & thermal retention',
    },
    {
      id: 'trad-meridian-cartography',
      name: 'Meridian Ridge Wayfinding',
      domain: 'ecology',
      description: 'Triangulated landmark sketching, mineral assay notes, and safe overland route marking.',
      practicalBonus: '+10% exploration & material science observation gain',
    },
    {
      id: 'trad-tidewell-timbercraft',
      name: 'Tidewell Timber & Cistern Craft',
      domain: 'architecture',
      description: 'Pegged heartwood framing and sloped catchment troughs suited to coastal rain.',
      practicalBonus: '+10% construction framing & water-works efficiency',
    },
    {
      id: 'trad-northcrest-curing',
      name: 'Northcrest Frost-Larder Preservation',
      domain: 'craft',
      description: 'Cold-air drying racks and root-cellar storage techniques for lean winter seasons.',
      practicalBonus: '+8% gathering & seasonal food preservation reliability',
    },
  ];

  const traditions: CulturalTradition[] = [];
  for (let i = 0; i < regionalCommunities.length; i++) {
    const reg = regionalCommunities[i];
    const tpl = templates[i % templates.length];
    const regMembers = homies.filter((h) => (h.regionId ?? 'reg-origin-01') === reg.id);
    const originator = regMembers[0] ?? homies[0];
    if (!originator) continue;

    const id = i < templates.length ? tpl.id : `trad-region-${i + 1}`;
    traditions.push({
      id,
      name: tpl.name,
      regionId: reg.id,
      regionName: reg.regionLabel,
      domain: tpl.domain,
      description: tpl.description,
      originDay: 1,
      originatorId: originator.id,
      originatorName: originator.name,
      adopterIds: regMembers.map((m) => m.id),
      passedGenerations: 1,
      practicalBonus: tpl.practicalBonus,
    });
  }

  return traditions;
}

export function recordHomieMemory(
  homie: HomieIndividual,
  entry: Omit<HomieMemoryEntry, 'id'>,
): void {
  const id = `mem-${homie.id}-d${entry.day}-${(homie.shortTermMemories?.length ?? 0) + (homie.longTermMemories?.length ?? 0)}`;
  const fullEntry: HomieMemoryEntry = { ...entry, id };

  const st = Array.isArray(homie.shortTermMemories) ? [...homie.shortTermMemories] : [];
  if (!st.some((m) => m.summary === entry.summary)) {
    st.push({ ...fullEntry, kind: 'short_term' });
    homie.shortTermMemories = st.slice(-12);
  }

  if (entry.kind === 'long_term' || entry.salience >= 80) {
    const lt = Array.isArray(homie.longTermMemories) ? [...homie.longTermMemories] : [];
    if (!lt.some((m) => m.summary === entry.summary)) {
      lt.push({ ...fullEntry, kind: 'long_term' });
      homie.longTermMemories = lt.slice(-18);
    }
  }

  // Keep legacy string memories array synchronized cleanly
  if (!homie.memories.includes(entry.summary)) {
    homie.memories = [entry.summary, ...homie.memories].slice(0, 12);
  }
}

// ============================================================================
// UTILITY / GOAP DECISION EVALUATOR (NEEDS, PERSONALITY, ENVIRONMENT & GOALS)
// ============================================================================

export interface UtilityDecisionOutput {
  chosenPriority:
    | 'urgent_survival'
    | 'cold_shelter'
    | 'family_nurture'
    | 'construction_team'
    | 'experiment_research'
    | 'cultural_mentoring'
    | 'resource_stewardship';
  reason: string;
  targetSkillDomain: HomieSkillDomain;
  goalLabel: string;
}

export function evaluateHomieUtilityDecision(params: {
  homie: HomieIndividual;
  localTempC: number;
  weather: WeatherCondition;
  economy: EconomyState;
  activeProjects: ConstructionProjectRecord[];
}): UtilityDecisionOutput {
  const { homie, localTempC, weather, economy, activeProjects } = params;
  const stage = homie.lifeStage ?? 'adult';
  const traits = homie.genetics?.traits;
  const coldComfort = homie.coldComfortIndex ?? 85;

  if (stage === 'newborn' || stage === 'infant') {
    return {
      chosenPriority: 'family_nurture',
      reason:
        stage === 'newborn'
          ? 'Newborn stage: resting warmly in family care with continuous parental bonding.'
          : 'Infancy stage: prioritizing safe warmth, nourishment, and parental bonding.',
      targetSkillDomain: 'gathering',
      goalLabel: 'Grow safely under family care',
    };
  }

  if (stage === 'child') {
    return {
      chosenPriority: 'cultural_mentoring',
      reason: 'Childhood learning phase: observing elders and absorbing regional cultural practices.',
      targetSkillDomain: traits && traits.intelligence > traits.strength ? 'research' : 'gathering',
      goalLabel: 'Learn community crafts & survival traditions',
    };
  }

  // 1. Urgent physiological needs override everything
  if (
    homie.needs.hydration < 34 ||
    homie.needs.nutrition < 34 ||
    homie.needs.energy < 28 ||
    homie.needs.health < 45
  ) {
    const lowest =
      homie.needs.health < 45
        ? 'health recovery'
        : homie.needs.hydration < 34
          ? 'clean water'
          : homie.needs.nutrition < 34
            ? 'food replenishment'
            : 'rest and warmth';
    return {
      chosenPriority: 'urgent_survival',
      reason: `Urgent biological need: prioritizing ${lowest} before resuming work.`,
      targetSkillDomain: homie.needs.health < 45 ? 'medicine' : 'gathering',
      goalLabel: `Attend to ${lowest}`,
    };
  }

  // 2. Weather & cold-adaptation safety check
  if ((weather === 'storm' || localTempC < 4) && coldComfort < 58) {
    return {
      chosenPriority: 'cold_shelter',
      reason: `Low thermal comfort (${coldComfort}%) at ${Math.round(localTempC)}°C; seeking insulated shelter.`,
      targetSkillDomain: 'construction',
      goalLabel: 'Take shelter from harsh weather',
    };
  }

  // 3. Score competing autonomous goals using utility weights (genetics + personality + community need)
  const foodLow = (economy.commodities.food?.supply ?? 40) < 26;
  const waterLow = (economy.commodities.fresh_water?.supply ?? 40) < 26;
  const regionalProject = activeProjects.find(
    (p) =>
      p.stage !== 'completed' &&
      p.stage !== 'halted' &&
      (p.regionId === homie.regionId || p.assignedWorkers.some((w) => w.homieId === homie.id)),
  );

  const scores: Record<UtilityDecisionOutput['chosenPriority'], number> = {
    urgent_survival: 0,
    cold_shelter: weather === 'storm' ? 54 : 10,
    family_nurture:
      homie.gestation
        ? 68
        : (homie.childIds?.length ?? 0) > 0 && (homie.needs.social ?? 65) < 72
          ? 56
          : 18,
    construction_team:
      regionalProject
        ? 58 +
          ((traits?.strength ?? 60) + (traits?.problemSolving ?? 60)) * 0.18 +
          (homie.activeConstructionProjectId === regionalProject.id ? 18 : 0)
        : 12,
    experiment_research:
      42 +
      ((traits?.curiosity ?? homie.personality.curiosity) * 0.25 +
        (traits?.creativity ?? 65) * 0.22 +
        (homie.specialty === 'scientist' || homie.specialty === 'naturalist' ? 14 : 0)),
    cultural_mentoring:
      36 +
      ((traits?.socialIntelligence ?? 68) * 0.22 +
        (traits?.leadership ?? 65) * 0.18 +
        (stage === 'elder' ? 22 : 0)),
    resource_stewardship:
      48 +
      (foodLow || waterLow ? 28 : 0) +
      ((traits?.endurance ?? 65) * 0.18 +
        (homie.specialty === 'farmer' || homie.specialty === 'explorer' ? 12 : 0)),
  };

  let best: UtilityDecisionOutput['chosenPriority'] = 'resource_stewardship';
  let bestScore = -1;
  for (const key of Object.keys(scores) as Array<UtilityDecisionOutput['chosenPriority']>) {
    if (scores[key] > bestScore) {
      bestScore = scores[key];
      best = key;
    }
  }

  if (best === 'construction_team' && regionalProject) {
    return {
      chosenPriority: 'construction_team',
      reason: `Coordinating on "${regionalProject.name}" (${regionalProject.stage.replace(/_/g, ' ')}) using practical strength and engineering skill.`,
      targetSkillDomain: regionalProject.requiredSkillDomain,
      goalLabel: `Build ${regionalProject.name}`,
    };
  }
  if (best === 'experiment_research') {
    return {
      chosenPriority: 'experiment_research',
      reason: `High curiosity (${Math.round(traits?.curiosity ?? homie.personality.curiosity)}) driving hands-on material and ecology experiments.`,
      targetSkillDomain: homie.specialty === 'engineer' ? 'mechanics' : 'research',
      goalLabel: 'Run field experiments & refine techniques',
    };
  }
  if (best === 'cultural_mentoring') {
    return {
      chosenPriority: 'cultural_mentoring',
      reason: `Strong social stewardship motivating teaching and passing regional traditions to peers and youth.`,
      targetSkillDomain: homie.specialty === 'medic' ? 'medicine' : 'crafting',
      goalLabel: 'Mentor community members & pass traditions',
    };
  }
  if (best === 'family_nurture') {
    return {
      chosenPriority: 'family_nurture',
      reason: homie.gestation
        ? 'Conserving strength during gestation and preparing family shelter.'
        : 'Caring for family members and sharing hearth traditions.',
      targetSkillDomain: 'medicine',
      goalLabel: 'Care for family hearth',
    };
  }

  return {
    chosenPriority: 'resource_stewardship',
    reason: foodLow || waterLow
      ? 'Community food/water reserves need reinforcement — gathering and tending harvests.'
      : 'Maintaining steady regional harvests, timber stores, and water catchment.',
    targetSkillDomain: homie.specialty === 'farmer' ? 'agriculture' : 'gathering',
    goalLabel: foodLow ? 'Replenish community food stores' : 'Steward regional resources',
  };
}

// ============================================================================
// SCALABLE AUTONOMOUS AI, LEARNING, CULTURE & DISCOVERY PIPELINE STEP
// ============================================================================

export function stepHomieAutonomousIntelligence(params: {
  homies: HomieIndividual[];
  regionalCommunities: RegionalCommunityRecord[];
  culturalTraditions: CulturalTradition[];
  knowledge: KnowledgeNode[];
  constructionProjects: ConstructionProjectRecord[];
  economy: EconomyState;
  weather: WeatherCondition;
  seasonTempOffsetC: number;
  simDay: number;
  simHour: number;
  stepHours: number;
  seed: string;
}): {
  homies: HomieIndividual[];
  culturalTraditions: CulturalTradition[];
  knowledge: KnowledgeNode[];
  chronicleAdditions: ChronicleEvent[];
  aiSchedulerStats: {
    lastTickUpdatedAgents: number;
    totalLivingHomies: number;
    schedulerTierStride: number;
    lastTickCpuMs: number;
  };
} {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const {
    regionalCommunities,
    constructionProjects,
    economy,
    weather,
    seasonTempOffsetC,
    simDay,
    simHour,
    stepHours,
    seed,
  } = params;

  const rng = createSeededRng(`${seed}:op9-ai:${simDay}:${Math.floor(simHour * 10)}`);
  const regionMap = new Map(regionalCommunities.map((r) => [r.id, r]));

  const homies = params.homies.map((h) => ({
    ...h,
    culturalTraditionIds: [...(h.culturalTraditionIds ?? [])],
    knownKnowledgeIds: [...h.knownKnowledgeIds],
    shortTermMemories: [...(h.shortTermMemories ?? [])],
    longTermMemories: [...(h.longTermMemories ?? [])],
    goals: [...h.goals],
  }));
  const traditions = params.culturalTraditions.map((t) => ({
    ...t,
    adopterIds: [...t.adopterIds],
  }));
  const knowledge = params.knowledge.map((k) => ({
    ...k,
    learnerIds: [...(k.learnerIds ?? k.contributorIds)],
    adoptingRegionIds: [...(k.adoptingRegionIds ?? ['reg-origin-01'])],
    derivativeIds: [...(k.derivativeIds ?? [])],
    experimentLog: [...(k.experimentLog ?? [])],
  }));
  const chronicleAdditions: ChronicleEvent[] = [];

  // Scalable staggered scheduler for large populations (60+ agents stay sub-2ms on mobile)
  const total = homies.length;
  const stride = total > 24 ? Math.ceil(total / 20) : 1;
  const bucket = Math.floor(simDay * 24 + simHour) % stride;
  let updatedCount = 0;

  for (let idx = 0; idx < homies.length; idx++) {
    const h = homies[idx];
    const urgent =
      h.needs.energy < 28 ||
      h.needs.nutrition < 34 ||
      h.needs.hydration < 34 ||
      h.needs.health < 45;

    if (stride > 1 && !urgent && idx % stride !== bucket) {
      continue;
    }
    updatedCount += 1;

    const reg = regionMap.get(h.regionId ?? 'reg-origin-01') ?? regionalCommunities[0];
    const localTempC = (reg?.temperatureC ?? 17) + seasonTempOffsetC;

    const decision = evaluateHomieUtilityDecision({
      homie: h,
      localTempC,
      weather,
      economy,
      activeProjects: constructionProjects,
    });
    h.utilityDecisionReason = decision.reason;
    if (h.goals[0] !== decision.goalLabel) {
      h.goals = [decision.goalLabel, ...h.goals.filter((g) => g !== decision.goalLabel)].slice(0, 4);
    }

    // Practice-driven learning (scaled by genetic learningAptitude + cultural practice bonus; NO instant mastery)
    const stage = h.lifeStage ?? 'adult';
    if (stage !== 'newborn' && stage !== 'infant' && stage !== 'deceased' && h.skillDomains) {
      const aptitudeMult = 0.78 + ((h.genetics?.traits.learningAptitude ?? 70) / 100) * 0.48;
      const culturalBonus = (h.culturalTraditionIds?.length ?? 0) > 0 ? 1.08 : 1.0;
      const practiceXp = Math.max(1, Math.round(3.2 * stepHours * aptitudeMult * culturalBonus));
      const { leveledUp, newLevel } = grantSkillXp(h.skillDomains, decision.targetSkillDomain, practiceXp);
      h.skills = syncLegacySkillsFromDomains(h.skillDomains, h.skills);
      if (leveledUp) {
        recordHomieMemory(h, {
          day: simDay,
          kind: 'long_term',
          category: 'discovery',
          summary: `Reached ${decision.targetSkillDomain.replace(/_/g, ' ')} Level ${newLevel} through sustained practice.`,
          salience: 82,
          relatedIds: [h.id],
        });
      }
    }

    // Cultural inheritance transmission: parents/elders/mentors teach children & newcomers in same region
    const regTraditions = traditions.filter((t) => t.regionId === (h.regionId ?? 'reg-origin-01'));
    for (const trad of regTraditions) {
      if (
        !h.culturalTraditionIds?.includes(trad.id) &&
        stage !== 'newborn' &&
        stage !== 'infant' &&
        stage !== 'deceased'
      ) {
        // Youth & newcomers adopt regional culture through observation/teaching (not automatically at birth)
        const mentorPresent = homies.some(
          (m) =>
            m.id !== h.id &&
            m.regionId === h.regionId &&
            m.culturalTraditionIds?.includes(trad.id),
        );
        if (mentorPresent && rng() < 0.22 * stepHours) {
          h.culturalTraditionIds = [...(h.culturalTraditionIds ?? []), trad.id];
          if (!trad.adopterIds.includes(h.id)) {
            trad.adopterIds.push(h.id);
          }
          const gen = h.familyFoundation?.generation ?? 1;
          trad.passedGenerations = Math.max(trad.passedGenerations, gen);
          recordHomieMemory(h, {
            day: simDay,
            kind: 'long_term',
            category: 'social',
            summary: `Learned regional cultural tradition "${trad.name}" through community mentoring.`,
            salience: 84,
            relatedIds: [trad.id],
          });
        }
      }
    }

    // Emergent experimentation & knowledge adoption across regions
    if (decision.chosenPriority === 'experiment_research' && stage !== 'infant' && stage !== 'child') {
      const unlearned = knowledge.find((k) => !h.knownKnowledgeIds.includes(k.id));
      if (unlearned && rng() < 0.16 * stepHours) {
        const creativity = h.genetics?.traits.creativity ?? 68;
        const problemSolving = h.genetics?.traits.problemSolving ?? 70;
        const successProb = clamp(0.42 + (creativity + problemSolving - 110) * 0.004, 0.25, 0.85);
        const succeeded = rng() < successProb;
        unlearned.experimentAttempts += 1;
        if (!succeeded) {
          unlearned.failedAttempts += 1;
          unlearned.experimentLog = [
            ...(unlearned.experimentLog ?? []).slice(-12),
            {
              day: simDay,
              homieId: h.id,
              homieName: h.name,
              succeeded: false,
              note: `Trial replication of ${unlearned.title} yielded partial data; adjusting method.`,
            },
          ];
          recordHomieMemory(h, {
            day: simDay,
            kind: 'short_term',
            category: 'discovery',
            summary: `Experiment on "${unlearned.title}" failed — logged observations for next iteration.`,
            salience: 64,
            relatedIds: [unlearned.id],
          });
        } else {
          h.knownKnowledgeIds.push(unlearned.id);
          unlearned.evidenceCount = (unlearned.evidenceCount ?? 2) + 1;
          unlearned.confidence = clamp((unlearned.confidence ?? 70) + 4, 0, 100);
          if (!unlearned.learnerIds?.includes(h.id)) {
            unlearned.learnerIds = [...(unlearned.learnerIds ?? []), h.id];
          }
          if (h.regionId && !unlearned.adoptingRegionIds?.includes(h.regionId)) {
            unlearned.adoptingRegionIds = [...(unlearned.adoptingRegionIds ?? []), h.regionId];
          }
          unlearned.experimentLog = [
            ...(unlearned.experimentLog ?? []).slice(-12),
            {
              day: simDay,
              homieId: h.id,
              homieName: h.name,
              succeeded: true,
              note: `Verified and adopted "${unlearned.title}" for ${reg?.regionLabel ?? 'Verdant Haven'}.`,
            },
          ];
          recordHomieMemory(h, {
            day: simDay,
            kind: 'long_term',
            category: 'discovery',
            summary: `Mastered "${unlearned.title}" through hands-on experimentation.`,
            salience: 86,
            relatedIds: [unlearned.id],
          });
        }
      }
    }

    // Track cold-weather comfort memories when enduring chilly snaps
    if (localTempC < 7 && rng() < 0.05 * stepHours) {
      const adapted = Boolean(h.phenotype?.coldAdapted);
      recordHomieMemory(h, {
        day: simDay,
        kind: 'short_term',
        category: 'climate',
        summary: adapted
          ? `Endured ${Math.round(localTempC)}°C cold weather steadily thanks to cold-adapted heritage.`
          : `Felt chill stress at ${Math.round(localTempC)}°C; prioritized warm hearths and insulation.`,
        salience: adapted ? 58 : 74,
        relatedIds: [h.regionId ?? 'reg-origin-01'],
      });
    }
  }

  // Emergent derivative cultural tradition if a region develops strong multi-knowledge practice
  if (simDay >= 10 && traditions.length < regionalCommunities.length + 3) {
    for (const reg of regionalCommunities) {
      const alreadyHasSecond = traditions.filter((t) => t.regionId === reg.id).length >= 2;
      if (alreadyHasSecond) continue;
      const innovator = homies.find(
        (h) =>
          h.regionId === reg.id &&
          (h.genetics?.traits.creativity ?? 0) >= 75 &&
          h.knownKnowledgeIds.length >= 2,
      );
      if (innovator && rng() < 0.015 * stepHours) {
        const newTrad: CulturalTradition = {
          id: `trad-emergent-${reg.id}-d${simDay}`,
          name: `${reg.regionLabel.split(' ')[0]} Collaborative Guildcraft`,
          regionId: reg.id,
          regionName: reg.regionLabel,
          domain: reg.coldClimate ? 'climate_adaptation' : 'craft',
          description: `Emergent regional tradition founded by ${innovator.name} combining practical field science and cooperative teaching.`,
          originDay: simDay,
          originatorId: innovator.id,
          originatorName: innovator.name,
          adopterIds: [innovator.id],
          passedGenerations: innovator.familyFoundation?.generation ?? 1,
          practicalBonus: '+10% cross-domain apprenticeship efficiency in region',
        };
        traditions.push(newTrad);
        innovator.culturalTraditionIds = [...(innovator.culturalTraditionIds ?? []), newTrad.id];
        chronicleAdditions.push({
          id: `chr-trad-${newTrad.id}`,
          day: simDay,
          hour: Math.floor(simHour),
          season: 'Spring',
          category: 'society',
          title: `New Regional Tradition: ${newTrad.name}`,
          detail: `${innovator.name} established "${newTrad.name}" at ${reg.regionLabel}, passing practical craft knowledge across community peers.`,
          actors: [innovator.name],
        });
      }
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    homies,
    culturalTraditions: traditions,
    knowledge,
    chronicleAdditions,
    aiSchedulerStats: {
      lastTickUpdatedAgents: updatedCount,
      totalLivingHomies: total,
      schedulerTierStride: stride,
      lastTickCpuMs: Math.round((endMs - startMs) * 100) / 100,
    },
  };
}
