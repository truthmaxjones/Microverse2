import type { GeoCoordinates, SurfaceSample } from '../types/game';
import type {
  BloodlineRecord,
  ChronicleEvent,
  FunctionalSpeciesId,
  GenealogyArchive,
  GenealogyIndividualRecord,
  HomieAllelePair,
  HomieFounderRole,
  HomieGeneticTraits,
  HomieGenome,
  HomieIndividual,
  HomieLifeStage,
  HomiePhenotype,
  HomieSpecialty,
  HomieWildlingCompatibilityRecord,
  RegionalCommunityRecord,
  SettlementState,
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
  createInitialSkillDomains,
  resolveFacilityCoords,
  syncLegacySkillsFromDomains,
} from './homieCivilization';
import { SPECIES_GENETIC_SPECS } from './geneticsEngine';
import {
  DAYS_PER_YEAR,
  HOURS_PER_DAY,
  INITIAL_SIM_HOURS,
  createBirthDateFromAge,
  formatCalendarDate,
} from './simulationClock';
import type { WorldCalendarDate } from '../types/livingUniverse';

export const MAX_HOMIE_AGE_YEARS = 120;

const DEFAULT_BASE_SKILLS: Record<HomieSpecialty, number> = {
  naturalist: 30,
  engineer: 30,
  farmer: 30,
  medic: 30,
  scientist: 30,
  explorer: 30,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function angularDistanceDeg(a: GeoCoordinates, b: GeoCoordinates): number {
  const [ax, ay, az] = latLonToDirection(a.lat, a.lon);
  const [bx, by, bz] = latLonToDirection(b.lat, b.lon);
  const dot = clamp(ax * bx + ay * by + az * bz, -1, 1);
  return (Math.acos(dot) * 180) / Math.PI;
}

function wrapLon(lon: number): number {
  let x = lon;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const k = clamp(t, 0, 1);
  const a = parseInt(hexA.replace('#', ''), 16);
  const b = parseInt(hexB.replace('#', ''), 16);
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

// ============================================================================
// GENETIC LOCI, PHENOTYPE EXPRESSION & RECOMBINATION
// ============================================================================

export function getHomieLifeStage(ageYears: number, alive = true): HomieLifeStage {
  if (!alive) return 'deceased';
  if (ageYears < 0.5) return 'newborn';
  if (ageYears < 2.5) return 'infant';
  if (ageYears < 12) return 'child';
  if (ageYears < 18) return 'adolescent';
  if (ageYears < 30) return 'young_adult';
  if (ageYears < 52) return 'adult';
  if (ageYears < 72) return 'mature_adult';
  return 'elder';
}

export function formatLifeStageLabel(stage: HomieLifeStage): string {
  switch (stage) {
    case 'newborn':
      return 'Newborn';
    case 'infant':
      return 'Infant';
    case 'child':
      return 'Child';
    case 'adolescent':
      return 'Adolescent';
    case 'young_adult':
      return 'Young Adult';
    case 'adult':
      return 'Adult';
    case 'mature_adult':
      return 'Mature Adult';
    case 'elder':
      return 'Elder';
    case 'deceased':
      return 'Deceased';
  }
}

function expressAllelePair(
  locus: string,
  label: string,
  alleleA: string,
  alleleB: string,
  dominantAllele: string,
  expressionMode: HomieAllelePair['expressionMode'],
  domLabel: string,
  hetLabel: string,
  recLabel: string,
): HomieAllelePair {
  const hasDomA = alleleA === dominantAllele;
  const hasDomB = alleleB === dominantAllele;
  let expressedLabel: string;
  if (expressionMode === 'dominant_recessive') {
    expressedLabel = hasDomA || hasDomB ? domLabel : recLabel;
  } else {
    expressedLabel =
      hasDomA && hasDomB ? domLabel : hasDomA || hasDomB ? hetLabel : recLabel;
  }
  return {
    locus,
    label,
    alleleA,
    alleleB,
    dominantAllele,
    expressionMode,
    expressedLabel,
  };
}

export function createHomieGenomeFromTraits(
  traits: HomieGeneticTraits,
  alleleOverrides?: Partial<Record<string, [string, string]>>,
  hybridDonorSpeciesId: FunctionalSpeciesId | null = null,
): HomieGenome {
  const ctPair: [string, string] =
    alleleOverrides?.CT ??
    (traits.coldTolerance >= 76
      ? ['C', 'C']
      : traits.coldTolerance >= 58
        ? ['C', 't']
        : ['t', 't']);
  const stPair: [string, string] =
    alleleOverrides?.ST ??
    (traits.height >= 66 ? ['T', 'T'] : traits.height >= 46 ? ['T', 's'] : ['s', 's']);
  const crPair: [string, string] =
    alleleOverrides?.CR ??
    (traits.creativity >= 70 ? ['I', 'I'] : traits.creativity >= 50 ? ['I', 'p'] : ['p', 'p']);
  const imPair: [string, string] =
    alleleOverrides?.IM ??
    (traits.diseaseResistance >= 68
      ? ['R', 'R']
      : traits.diseaseResistance >= 48
        ? ['R', 'r']
        : ['r', 'r']);
  const pgPair: [string, string] =
    alleleOverrides?.PG ??
    (traits.skinPigment >= 65
      ? ['D', 'D']
      : traits.skinPigment >= 38
        ? ['D', 'l']
        : ['l', 'l']);
  const eyPair: [string, string] =
    alleleOverrides?.EY ??
    (traits.eyePigment >= 60 ? ['B', 'B'] : traits.eyePigment >= 35 ? ['B', 'g'] : ['g', 'g']);

  const alleles: HomieAllelePair[] = [
    expressAllelePair(
      'CT',
      'Cold Thermogenesis',
      ctPair[0],
      ctPair[1],
      'C',
      'codominant',
      'Strong Cold-Adapted',
      'Cool-Resilient Carrier',
      'Temperate Baseline',
    ),
    expressAllelePair(
      'ST',
      'Skeletal Stature',
      stPair[0],
      stPair[1],
      'T',
      'polygenic',
      'Tall Frame',
      'Medium Stature',
      'Compact Frame',
    ),
    expressAllelePair(
      'CR',
      'Divergent Cognition',
      crPair[0],
      crPair[1],
      'I',
      'codominant',
      'High Inventive Drive',
      'Balanced Analytical',
      'Practical Steady',
    ),
    expressAllelePair(
      'IM',
      'Immune Resilience',
      imPair[0],
      imPair[1],
      'R',
      'dominant_recessive',
      'Robust Immunity',
      'Robust Immunity',
      'Sensitive Immunity',
    ),
    expressAllelePair(
      'PG',
      'Melanin Complexion',
      pgPair[0],
      pgPair[1],
      'D',
      'codominant',
      'Deep Warm Tone',
      'Medium Amber Tone',
      'Fair Cool Tone',
    ),
    expressAllelePair(
      'EY',
      'Iris Pigmentation',
      eyPair[0],
      eyPair[1],
      'B',
      'dominant_recessive',
      'Dark Amber / Chestnut',
      'Dark Amber / Chestnut',
      'Slate / Sea-Green',
    ),
  ];

  return {
    alleles,
    traits: { ...traits },
    mutationCount: 0,
    mutationNotes: [],
    hybridDonorSpeciesId,
  };
}

export function deriveHomiePhenotype(
  genome: HomieGenome,
  ageYears: number,
  sex: 'male' | 'female',
  localTempC = 17,
  nutritionPct = 82,
  isHybrid = false,
): HomiePhenotype {
  const t = genome.traits;
  const stage = getHomieLifeStage(ageYears);

  const stageHeightFactor =
    stage === 'newborn'
      ? 0.46
      : stage === 'infant'
        ? 0.56
        : stage === 'child'
          ? 0.72
          : stage === 'adolescent'
            ? 0.89
            : stage === 'elder'
              ? 0.95
              : 1.0;

  const sexHeightBias = sex === 'male' ? 1.02 : 0.98;
  const geneticHeight = 0.88 + (t.height / 100) * 0.24;
  const heightScale = round1(clamp(geneticHeight * stageHeightFactor * sexHeightBias, 0.44, 1.16) * 10) / 10;

  const geneticBuild = 0.84 + (t.bodyProportions / 100) * 0.28 + (t.strength / 100) * 0.06;
  const buildScale = round1(
    clamp(geneticBuild * (stage === 'newborn' || stage === 'infant' ? 0.84 : 1), 0.76, 1.2) * 10,
  ) / 10;

  // Skin, hair, and eye coloration from genetic pigment scores
  const skinHex =
    t.skinPigment < 50
      ? lerpHex('#f1cfb6', '#c68d66', t.skinPigment / 50)
      : lerpHex('#c68d66', '#6b422b', (t.skinPigment - 50) / 50);

  const baseHairHex =
    t.hairPigment < 35
      ? lerpHex('#d8b878', '#8d5530', t.hairPigment / 35)
      : lerpHex('#8d5530', '#1f1a18', (t.hairPigment - 35) / 65);
  const hairHex =
    stage === 'elder'
      ? lerpHex(baseHairHex, '#cbd5e1', 0.68)
      : stage === 'mature_adult'
        ? lerpHex(baseHairHex, '#94a3b8', 0.28)
        : baseHairHex;

  const eyeAllele = genome.alleles.find((a) => a.locus === 'EY');
  const recessiveLightEye = eyeAllele && eyeAllele.alleleA === 'g' && eyeAllele.alleleB === 'g';
  const eyeHex = recessiveLightEye
    ? lerpHex('#5ea89b', '#6088b8', t.eyePigment / 100)
    : lerpHex('#6b4423', '#231710', t.eyePigment / 100);

  // Cold adaptation blends polygenic coldTolerance + CT locus alleles
  const ctAllele = genome.alleles.find((a) => a.locus === 'CT');
  const ctBonus =
    ctAllele
      ? (ctAllele.alleleA === 'C' ? 8 : 0) + (ctAllele.alleleB === 'C' ? 8 : 0)
      : 0;
  const coldAdaptationRating = Math.round(clamp(t.coldTolerance * 0.86 + ctBonus, 10, 100));
  const coldAdapted = coldAdaptationRating >= 70;
  const coldEnergyRetentionBonus = round1(clamp((coldAdaptationRating - 35) / 170, 0, 0.38));

  // Age + nutrition modifiers on effective capabilities across all 9 life stages
  const nutritionMult = 0.78 + clamp(nutritionPct, 20, 100) * 0.0024;
  const physicalAgeMult =
    stage === 'newborn'
      ? 0.14
      : stage === 'infant'
        ? 0.25
        : stage === 'child'
          ? 0.52
          : stage === 'adolescent'
            ? 0.84
            : stage === 'young_adult'
              ? 1.02
              : stage === 'adult'
                ? 1.0
                : stage === 'mature_adult'
                  ? 0.9
                  : 0.72;
  const cognitiveAgeMult =
    stage === 'newborn'
      ? 0.18
      : stage === 'infant'
        ? 0.3
        : stage === 'child'
          ? 0.65
          : stage === 'adolescent'
            ? 0.9
            : stage === 'young_adult'
              ? 0.98
              : stage === 'adult'
                ? 1.02
                : stage === 'mature_adult'
                  ? 1.06
                  : 1.04;

  // Realistic expected lifespan capped strictly below the 120-year version maximum
  const expectedLifespanYears = Math.round(
    clamp(
      (t.lifespanPotential * 1.12) * (isHybrid ? 0.92 : 1.0) +
        (t.baselineHealth - 55) * 0.18 +
        (t.diseaseResistance - 55) * 0.14,
      58,
      118,
    ),
  );

  const fertilityWindowActive =
    (stage === 'young_adult' || stage === 'adult' || (sex === 'male' && stage === 'mature_adult')) &&
    ageYears >= 18 &&
    (sex === 'female' ? ageYears <= 48 : ageYears <= 68) &&
    t.fertility >= (isHybrid ? 22 : 15);

  return {
    heightScale: Math.round(heightScale * 100) / 100,
    buildScale: Math.round(buildScale * 100) / 100,
    skinHex,
    hairHex,
    eyeHex,
    coldAdapted,
    coldAdaptationRating,
    coldEnergyRetentionBonus,
    effectiveStrength: Math.round(clamp(t.strength * physicalAgeMult * nutritionMult, 8, 100)),
    effectiveEndurance: Math.round(clamp(t.endurance * physicalAgeMult * nutritionMult, 10, 100)),
    effectiveIntelligence: Math.round(clamp(t.intelligence * cognitiveAgeMult, 12, 100)),
    effectiveCreativity: Math.round(clamp(t.creativity * cognitiveAgeMult, 12, 100)),
    effectiveLeadership: Math.round(
      clamp((t.leadership * 0.6 + t.socialIntelligence * 0.4) * cognitiveAgeMult, 10, 100),
    ),
    expectedLifespanYears,
    fertilityWindowActive,
    coldCloakRecommended: coldAdapted || localTempC < 10,
  };
}

export function computeColdComfortIndex(
  homie: HomieIndividual,
  localTempC: number,
  isInShelter = false,
): number {
  const coldTol = homie.phenotype?.coldAdaptationRating ?? homie.genetics?.traits.coldTolerance ?? 50;
  const heatTol = homie.genetics?.traits.heatTolerance ?? 55;
  const shelterBonus = isInShelter ? 18 : 0;

  if (localTempC < 12) {
    // Cold stress scales down strongly with coldTolerance
    const chillSeverity = (12 - localTempC) * 2.7;
    const protection = (coldTol / 100) * 32 + shelterBonus;
    return Math.round(clamp(92 - Math.max(0, chillSeverity - protection), 18, 100));
  }
  if (localTempC > 29) {
    const heatSeverity = (localTempC - 29) * 2.8;
    const protection = (heatTol / 100) * 24 + shelterBonus * 0.6;
    return Math.round(clamp(92 - Math.max(0, heatSeverity - protection), 22, 100));
  }
  return Math.round(clamp(90 + shelterBonus * 0.3, 75, 100));
}

export function recombineHomieGenomes(
  parentA: HomieGenome,
  parentB: HomieGenome,
  rng: () => number,
  envStressFactor = 0,
): HomieGenome {
  const mutationNotes: string[] = [];
  let mutationCount = 0;

  const childAlleles: HomieAllelePair[] = parentA.alleles.map((locusA, idx) => {
    const locusB = parentB.alleles[idx] ?? locusA;
    let fromA = rng() < 0.5 ? locusA.alleleA : locusA.alleleB;
    let fromB = rng() < 0.5 ? locusB.alleleA : locusB.alleleB;

    // Rare bounded mutation (4.5% per locus)
    if (rng() < 0.045) {
      mutationCount += 1;
      const alt = fromA === locusA.dominantAllele ? locusA.alleleB : locusA.dominantAllele;
      if (alt !== fromA) {
        fromA = alt;
        mutationNotes.push(`Spontaneous allele shift at ${locusA.label} (${locusA.locus})`);
      } else {
        fromB = fromB === locusB.dominantAllele ? locusB.alleleB : locusB.dominantAllele;
        mutationNotes.push(`Minor regulatory shift at ${locusA.label} (${locusA.locus})`);
      }
    }

    const dom = locusA.dominantAllele;
    const hasDomA = fromA === dom;
    const hasDomB = fromB === dom;
    const expressedLabel =
      locusA.expressionMode === 'dominant_recessive'
        ? hasDomA || hasDomB
          ? locusA.expressedLabel
          : `Recessive ${locusA.label}`
        : hasDomA && hasDomB
          ? `Enhanced ${locusA.label}`
          : hasDomA || hasDomB
            ? `Balanced ${locusA.label}`
            : `Baseline ${locusA.label}`;

    return {
      ...locusA,
      alleleA: fromA,
      alleleB: fromB,
      expressedLabel,
    };
  });

  const keys = Object.keys(parentA.traits) as Array<keyof HomieGeneticTraits>;
  const childTraits = { ...parentA.traits };

  for (const key of keys) {
    const aVal = parentA.traits[key];
    const bVal = parentB.traits[key];
    // Polygenic recombination with Mendelian segregation spread around mid-parent value
    const blendWeight = 0.35 + rng() * 0.3;
    const mid = aVal * blendWeight + bVal * (1 - blendWeight);
    const segregationNoise = (rng() - 0.5) * 14;
    let mutationShift = 0;
    if (rng() < 0.03) {
      mutationCount += 1;
      mutationShift = (rng() < 0.5 ? -1 : 1) * (5 + rng() * 7);
      if (mutationNotes.length < 4) {
        mutationNotes.push(
          `${mutationShift > 0 ? 'Elevated' : 'Tempered'} ${key.replace(/([A-Z])/g, ' $1').toLowerCase()} variant`,
        );
      }
    }
    const envShift =
      key === 'baselineHealth' || key === 'endurance' ? -envStressFactor * 4 : 0;
    const minBound = key === 'lifespanPotential' ? 58 : 12;
    const maxBound = key === 'lifespanPotential' ? 98 : 98;
    childTraits[key] = Math.round(clamp(mid + segregationNoise + mutationShift + envShift, minBound, maxBound));
  }

  return {
    alleles: childAlleles,
    traits: childTraits,
    mutationCount,
    mutationNotes,
    hybridDonorSpeciesId:
      parentA.hybridDonorSpeciesId ?? parentB.hybridDonorSpeciesId ?? null,
  };
}

// ============================================================================
// HOMIE–WILDLING HYBRID COMPATIBILITY FRAMEWORK
// ============================================================================

export function createInitialHybridCompatibilityMatrix(): HomieWildlingCompatibilityRecord[] {
  return [
    {
      speciesId: 'forest_stalker',
      speciesName: SPECIES_GENETIC_SPECS.forest_stalker.speciesName,
      taxonomicClass: 'mammal',
      compatibility: 'rare_limited',
      knownToHomies: false,
      fertilityImpact: 'Markedly reduced fertility (~35% baseline) with partial chromosomal pairing.',
      vigorNotes:
        'Viable hybrids display heightened agility, sensory acuity, and cool-forest stamina alongside elevated caloric demand.',
      biologicalRationale:
        'Shared mammalian homeothermic physiology permits rare viable hybridization under high coexistence trust, though chromosomal divergence imposes fertility limits.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
    {
      speciesId: 'prismwing',
      speciesName: SPECIES_GENETIC_SPECS.prismwing.speciesName,
      taxonomicClass: 'bird',
      compatibility: 'incompatible',
      knownToHomies: false,
      fertilityImpact: 'No viable conception possible.',
      vigorNotes: 'N/A — incompatible.',
      biologicalRationale:
        'Avian oviparous anatomy and hollow-bone skeletal development are biologically incompatible with Homie placental reproduction.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
    {
      speciesId: 'opalfin',
      speciesName: SPECIES_GENETIC_SPECS.opalfin.speciesName,
      taxonomicClass: 'fish',
      compatibility: 'incompatible',
      knownToHomies: false,
      fertilityImpact: 'No viable conception possible.',
      vigorNotes: 'N/A — incompatible.',
      biologicalRationale:
        'Aquatic gill-breathing teleost reproduction and external spawning prevent genetic compatibility.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
    {
      speciesId: 'dewhopper',
      speciesName: SPECIES_GENETIC_SPECS.dewhopper.speciesName,
      taxonomicClass: 'amphibian',
      compatibility: 'incompatible',
      knownToHomies: false,
      fertilityImpact: 'No viable conception possible.',
      vigorNotes: 'N/A — incompatible.',
      biologicalRationale:
        'Amphibian larval metamorphosis and ectothermic gamete biology cannot pair with Homie genomes.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
    {
      speciesId: 'emerald_runner',
      speciesName: SPECIES_GENETIC_SPECS.emerald_runner.speciesName,
      taxonomicClass: 'reptile',
      compatibility: 'incompatible',
      knownToHomies: false,
      fertilityImpact: 'No viable conception possible.',
      vigorNotes: 'N/A — incompatible.',
      biologicalRationale:
        'Diapsid reptilian reproduction and thermoregulatory genome architecture are incompatible with Homie biology.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
    {
      speciesId: 'obsidian_shellback',
      speciesName: SPECIES_GENETIC_SPECS.obsidian_shellback.speciesName,
      taxonomicClass: 'reptile',
      compatibility: 'incompatible',
      knownToHomies: false,
      fertilityImpact: 'No viable conception possible.',
      vigorNotes: 'N/A — incompatible.',
      biologicalRationale:
        'Armored reptilian carapace genetics and oviparous development have zero reproductive compatibility.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
    {
      speciesId: 'jewelback',
      speciesName: SPECIES_GENETIC_SPECS.jewelback.speciesName,
      taxonomicClass: 'insectoid',
      compatibility: 'unknown_pending_discovery',
      knownToHomies: false,
      fertilityImpact: 'Pending biological study; chitinous arthropod divergence strongly indicates incompatibility.',
      vigorNotes: 'Requires field dissection and taxonomic documentation before assessment.',
      biologicalRationale:
        'Social burrowing insectoid colony genetics remain unstudied at founding; field study reveals fundamental exoskeleton/arthropod reproductive separation.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
    {
      speciesId: 'glimmerdart',
      speciesName: SPECIES_GENETIC_SPECS.glimmerdart.speciesName,
      taxonomicClass: 'insectoid',
      compatibility: 'incompatible',
      knownToHomies: false,
      fertilityImpact: 'No viable conception possible.',
      vigorNotes: 'N/A — incompatible.',
      biologicalRationale:
        'Aerial insectoid chitin physiology and arthropod reproductive organs are fundamentally incompatible.',
      studiedByHomieIds: [],
      documentedHybridCount: 0,
    },
  ];
}

export function studyWildlingHybridCompatibility(
  matrix: HomieWildlingCompatibilityRecord[],
  speciesId: FunctionalSpeciesId,
  homieId: string,
): HomieWildlingCompatibilityRecord[] {
  return matrix.map((rec) => {
    if (rec.speciesId !== speciesId) return rec;
    const studied = rec.studiedByHomieIds.includes(homieId)
      ? rec.studiedByHomieIds
      : [...rec.studiedByHomieIds, homieId];
    // Once Jewelback is studied by a Homie naturalist/scientist, its unknown status resolves honestly to incompatible
    const resolvedCompatibility =
      rec.compatibility === 'unknown_pending_discovery' ? 'incompatible' : rec.compatibility;
    return {
      ...rec,
      knownToHomies: true,
      compatibility: resolvedCompatibility,
      studiedByHomieIds: studied,
    };
  });
}

export function attemptHomieWildlingHybridBirth(params: {
  homieParent: HomieIndividual;
  wildlingParent: WildlingIndividual;
  matrix: HomieWildlingCompatibilityRecord[];
  archive: GenealogyArchive;
  simDay: number;
  seed: string;
  localTempC: number;
}): {
  allowed: boolean;
  reason: string;
  offspring?: HomieIndividual;
  updatedArchive?: GenealogyArchive;
  updatedMatrix?: HomieWildlingCompatibilityRecord[];
} {
  const { homieParent, wildlingParent, matrix, archive, simDay, seed, localTempC } = params;
  const compat = matrix.find((m) => m.speciesId === wildlingParent.speciesId);

  if (!compat) {
    return { allowed: false, reason: `No compatibility record found for species ${wildlingParent.speciesId}.` };
  }
  if (
    compat.compatibility === 'incompatible' ||
    compat.compatibility === 'unknown_pending_discovery'
  ) {
    return {
      allowed: false,
      reason: `${compat.speciesName} is biologically ${compat.compatibility.replace(/_/g, ' ')} with Homies: ${compat.biologicalRationale}`,
    };
  }

  const rng = createSeededRng(`${seed}:hybrid:${homieParent.id}:${wildlingParent.id}:${simDay}`);
  const sex: 'male' | 'female' = rng() < 0.5 ? 'male' : 'female';
  const baseGenome = homieParent.genetics ?? createFallbackHomieGenome(homieParent.id, seed, false);

  // Translate Wildling genetic traits into compatible Homie polygenic dimensions
  const wTraits = wildlingParent.genome.traits;
  const hybridTraits: HomieGeneticTraits = {
    ...baseGenome.traits,
    agility: Math.round(clamp(baseGenome.traits.agility * 0.55 + wTraits.agility * 0.45 + 6, 30, 98)),
    endurance: Math.round(clamp(baseGenome.traits.endurance * 0.6 + wTraits.endurance * 0.35 + 4, 30, 96)),
    coldTolerance: Math.round(
      clamp(baseGenome.traits.coldTolerance * 0.6 + wTraits.coldTolerance * 0.45, 25, 96),
    ),
    curiosity: Math.round(clamp(baseGenome.traits.curiosity * 0.6 + wTraits.sensoryAcuity * 0.4, 25, 96)),
    courage: Math.round(clamp(baseGenome.traits.courage * 0.6 + wTraits.tracking * 0.4, 25, 95)),
    metabolism: Math.round(clamp(baseGenome.traits.metabolism + 12, 40, 96)),
    // Realistic biological limitation: reduced fertility on rare_limited hybrids
    fertility:
      compat.compatibility === 'rare_limited'
        ? Math.round(clamp(baseGenome.traits.fertility * 0.38, 12, 36))
        : Math.round(clamp(baseGenome.traits.fertility * 0.65, 22, 62)),
    lifespanPotential: Math.round(clamp(baseGenome.traits.lifespanPotential * 0.92, 54, 86)),
  };

  const hybridGenome = createHomieGenomeFromTraits(hybridTraits, undefined, wildlingParent.speciesId);
  hybridGenome.mutationCount = 1;
  hybridGenome.mutationNotes = [
    `Dual-lineage Homie–${compat.speciesName} genetic integration`,
  ];

  const hybridLimitations = [
    compat.fertilityImpact,
    'Elevated caloric metabolism (+12% nutrition demand)',
    `Retains dual ${compat.speciesName} sensory-agility inheritance`,
  ];

  const nextNum = Object.keys(archive.individuals).length + 1;
  const childId = `HOM-${String(nextNum).padStart(2, '0')}`;
  const childName = pickDescendantName(sex, rng, Object.values(archive.individuals).map((i) => i.name));
  const generation = (homieParent.familyFoundation?.generation ?? 1) + 1;
  const bloodlineId = homieParent.bloodlineId ?? homieParent.familyFoundation?.lineageId ?? 'BL-ORIGIN-01';
  const regionId = homieParent.regionId ?? 'reg-origin-01';

  const phenotype = deriveHomiePhenotype(hybridGenome, 0.2, sex, localTempC, 86, true);
  const skillDomains = createInitialSkillDomains(homieParent.specialty, DEFAULT_BASE_SKILLS);
  // Newborns start at level 1 across all domains (zero instant mastery)
  for (const dom of Object.keys(skillDomains) as Array<keyof typeof skillDomains>) {
    skillDomains[dom] = { level: 1, xp: 0, xpToNext: 100 };
  }

  const offspring: HomieIndividual = {
    id: childId,
    sex,
    name: childName,
    specialty: homieParent.specialty,
    ageYears: 0.2,
    tunicColorHex: homieParent.tunicColorHex,
    accentColorHex: '#5eead4',
    coords: { ...homieParent.coords },
    homeCoords: { ...homieParent.homeCoords },
    headingRad: homieParent.headingRad,
    needs: {
      energy: 86,
      nutrition: 84,
      hydration: 88,
      health: 92,
      morale: 85,
      rest: 86,
      safety: 86,
      social: 88,
      purpose: 60,
    },
    personality: {
      curiosity: hybridTraits.curiosity,
      cooperation: hybridTraits.cooperation,
      diligence: Math.round((hybridTraits.endurance + hybridTraits.learningAptitude) / 2),
      boldness: hybridTraits.courage,
    },
    skills: syncLegacySkillsFromDomains(skillDomains, DEFAULT_BASE_SKILLS),
    skillDomains,
    workStyle: homieParent.workStyle ?? 'collaborative',
    reputation: 45,
    schedulePhase: 'night_rest',
    healthStatus: 'healthy',
    ailmentLabel: null,
    ailmentSeverity: 0,
    currentTask: null,
    interruptedTask: null,
    navigation: {
      destinationCoords: { ...homieParent.homeCoords },
      state: 'idle',
      stuckTicks: 0,
      speedDegPerHour: 0.55,
      totalDistanceTraveledDeg: 0,
    },
    carryingItem: null,
    mentorId: homieParent.id,
    menteeId: null,
    contributionScore: 0,
    lastRefusalNote: null,
    familyFoundation: {
      lineageId: bloodlineId,
      generation,
      status: 'active_lineage',
    },
    founderRole: 'hybrid_descendant',
    bloodlineId,
    regionId,
    lifeStage: 'infant',
    genetics: hybridGenome,
    phenotype,
    gestation: null,
    parentIds: [homieParent.id, wildlingParent.id],
    childIds: [],
    partnerId: null,
    ancestryKind: 'homie_wildling_hybrid',
    hybridSpeciesId: wildlingParent.speciesId,
    hybridLimitations,
    coldComfortIndex: computeColdComfortIndex({ genetics: hybridGenome, phenotype } as HomieIndividual, localTempC, true),
    shortTermMemories: [
      {
        id: `mem-${childId}-birth`,
        day: simDay,
        kind: 'long_term',
        category: 'family',
        summary: `Born to ${homieParent.name} and ${wildlingParent.name} (${compat.speciesName}) with dual-bloodline ancestry.`,
        salience: 95,
        relatedIds: [homieParent.id, wildlingParent.id],
      },
    ],
    longTermMemories: [
      {
        id: `mem-${childId}-birth-lt`,
        day: simDay,
        kind: 'long_term',
        category: 'family',
        summary: `Rare Homie–${compat.speciesName} hybrid birth recorded in the World Genealogy Archive.`,
        salience: 98,
        relatedIds: [homieParent.id, wildlingParent.id],
      },
    ],
    culturalTraditionIds: [...(homieParent.culturalTraditionIds ?? [])],
    utilityDecisionReason: 'Nurtured under family protection during infancy.',
    lifeHistory: [{ day: simDay, event: `Born as a rare Homie–${compat.speciesName} hybrid descendant.` }],
    activity: 'resting',
    statusLine: 'Infant resting beside family hearth.',
    knownKnowledgeIds: [],
    goals: ['Grow safely and learn from parents'],
    memories: [`Born on Day ${simDay} to ${homieParent.name} and ${wildlingParent.name}.`],
    relationships: [
      {
        targetId: homieParent.id,
        targetType: 'homie',
        affinity: 95,
        trust: 95,
        label: 'trusted_bond',
      },
    ],
    organizationId: homieParent.organizationId,
    activeObservationTargetId: null,
    activeObservationCoords: null,
    fieldResearchProgress: 0,
    observedSpeciesIds: [wildlingParent.speciesId],
    fieldNotes: [],
  };

  const updatedIndividuals: Record<string, GenealogyIndividualRecord> = {
    ...archive.individuals,
    [childId]: {
      id: childId,
      name: childName,
      sex,
      founderRole: 'hybrid_descendant',
      bloodlineId,
      generation,
      birthDay: simDay,
      deathDay: null,
      causeOfDeath: null,
      alive: true,
      parentIds: [homieParent.id, wildlingParent.id],
      childIds: [],
      partnerIds: [],
      originRegionId: regionId,
      currentRegionId: regionId,
      ancestryKind: 'homie_wildling_hybrid',
      hybridSpeciesId: wildlingParent.speciesId,
      hybridLimitations,
      coldAdapted: phenotype.coldAdapted,
      mutationNotes: [...hybridGenome.mutationNotes],
      migrations: [],
      notableEvents: [`Day ${simDay}: Rare Homie–${compat.speciesName} hybrid birth.`],
    },
  };

  if (updatedIndividuals[homieParent.id]) {
    updatedIndividuals[homieParent.id] = {
      ...updatedIndividuals[homieParent.id],
      childIds: [...updatedIndividuals[homieParent.id].childIds, childId],
    };
  }

  const updatedBloodlines = archive.bloodlines.map((bl) =>
    bl.id === bloodlineId
      ? {
          ...bl,
          livingCount: bl.livingCount + 1,
          totalBornCount: bl.totalBornCount + 1,
          maxGeneration: Math.max(bl.maxGeneration, generation),
          hybridSpeciesIds: bl.hybridSpeciesIds.includes(wildlingParent.speciesId)
            ? bl.hybridSpeciesIds
            : [...bl.hybridSpeciesIds, wildlingParent.speciesId],
        }
      : bl,
  );

  const updatedMatrix = matrix.map((m) =>
    m.speciesId === wildlingParent.speciesId
      ? { ...m, knownToHomies: true, documentedHybridCount: m.documentedHybridCount + 1 }
      : m,
  );

  const updatedArchive: GenealogyArchive = {
    ...archive,
    bloodlines: updatedBloodlines,
    individuals: updatedIndividuals,
    totalBirths: archive.totalBirths + 1,
    totalHybridBirths: archive.totalHybridBirths + 1,
    maxGeneration: Math.max(archive.maxGeneration, generation),
  };

  return {
    allowed: true,
    reason: `Viable rare Homie–${compat.speciesName} hybrid born with realistic fertility and metabolic constraints.`,
    offspring,
    updatedArchive,
    updatedMatrix,
  };
}

// ============================================================================
// 10 ORIGINAL FOUNDERS & 5 DETERMINISTIC HABITABLE FOUNDING REGIONS
// ============================================================================

interface FounderTemplate {
  id: string;
  name: string;
  sex: 'male' | 'female';
  founderRole: HomieFounderRole;
  regionIndex: number; // 0..4
  bloodlineId: string;
  bloodlineName: string;
  partnerId: string;
  specialty: HomieSpecialty;
  ageYears: number;
  tunicColorHex: string;
  accentColorHex: string;
  coldAdapted: boolean;
  knownKnowledgeIds: string[];
  goals: string[];
  memory: string;
  traits: HomieGeneticTraits;
}

const TEN_FOUNDER_TEMPLATES: ReadonlyArray<FounderTemplate> = [
  // REGION 0 — Primary Starting Region (Special Original Pair: 1M + 1F)
  {
    id: 'HOM-01',
    name: 'Orin',
    sex: 'male',
    founderRole: 'special_origin_male',
    regionIndex: 0,
    bloodlineId: 'BL-ORIGIN-01',
    bloodlineName: 'First Dawn Lineage',
    partnerId: 'HOM-04',
    specialty: 'naturalist',
    ageYears: 27,
    tunicColorHex: '#2f855a',
    accentColorHex: '#d69e2e',
    coldAdapted: false,
    knownKnowledgeIds: ['kn-stalker-fiber-insulation', 'kn-basalt-heat-retention'],
    goals: ['Map regional ecosystems and wildling habitats', 'Steward the primary founding haven'],
    memory: 'Stepped first from Pioneer Pod Aurora-1 to establish the primary founding bloodline.',
    traits: {
      height: 62, bodyProportions: 54, strength: 60, endurance: 72, agility: 68,
      intelligence: 78, memory: 80, learningAptitude: 76, curiosity: 90, creativity: 74,
      problemSolving: 76, socialIntelligence: 78, temperament: 42, courage: 72,
      cooperation: 84, leadership: 78, coldTolerance: 56, heatTolerance: 62,
      diseaseResistance: 74, baselineHealth: 82, metabolism: 60, fertility: 78,
      lifespanPotential: 86, skinPigment: 48, hairPigment: 62, eyePigment: 34,
    },
  },
  {
    id: 'HOM-04',
    name: 'Sera',
    sex: 'female',
    founderRole: 'special_origin_female',
    regionIndex: 0,
    bloodlineId: 'BL-ORIGIN-01',
    bloodlineName: 'First Dawn Lineage',
    partnerId: 'HOM-01',
    specialty: 'medic',
    ageYears: 26,
    tunicColorHex: '#b83280',
    accentColorHex: '#fbd38d',
    coldAdapted: false,
    knownKnowledgeIds: ['kn-stalker-fiber-insulation', 'kn-basalt-heat-retention'],
    goals: ['Safeguard community health and maternity care', 'Document medicinal plants and hybrid biology'],
    memory: 'Co-founded the primary haven alongside Orin aboard Pioneer Pod Aurora-1.',
    traits: {
      height: 55, bodyProportions: 48, strength: 52, endurance: 68, agility: 64,
      intelligence: 82, memory: 84, learningAptitude: 82, curiosity: 76, creativity: 72,
      problemSolving: 80, socialIntelligence: 88, temperament: 38, courage: 66,
      cooperation: 92, leadership: 80, coldTolerance: 54, heatTolerance: 64,
      diseaseResistance: 84, baselineHealth: 86, metabolism: 58, fertility: 82,
      lifespanPotential: 90, skinPigment: 42, hairPigment: 72, eyePigment: 28,
    },
  },
  // REGION 1 — Cold-Adapted Couple 1 (Frosthearth Lineage)
  {
    id: 'HOM-02',
    name: 'Brannik',
    sex: 'male',
    founderRole: 'regional_founder_male',
    regionIndex: 1,
    bloodlineId: 'BL-FROST-02',
    bloodlineName: 'Frosthearth Lineage',
    partnerId: 'HOM-03',
    specialty: 'engineer',
    ageYears: 30,
    tunicColorHex: '#2b6cb0',
    accentColorHex: '#ed8936',
    coldAdapted: true,
    knownKnowledgeIds: ['kn-basalt-heat-retention'],
    goals: ['Construct insulated stone-timber shelters for cool seasons', 'Forge durable highland tools'],
    memory: 'Led Shuttle Borealis-2 into the cool uplands with cold-adapted endurance.',
    traits: {
      height: 70, bodyProportions: 74, strength: 82, endurance: 84, agility: 52,
      intelligence: 74, memory: 68, learningAptitude: 72, curiosity: 68, creativity: 80,
      problemSolving: 84, socialIntelligence: 64, temperament: 48, courage: 76,
      cooperation: 78, leadership: 72, coldTolerance: 86, heatTolerance: 42,
      diseaseResistance: 78, baselineHealth: 84, metabolism: 66, fertility: 74,
      lifespanPotential: 84, skinPigment: 26, hairPigment: 44, eyePigment: 24,
    },
  },
  {
    id: 'HOM-03',
    name: 'Talia',
    sex: 'female',
    founderRole: 'regional_founder_female',
    regionIndex: 1,
    bloodlineId: 'BL-FROST-02',
    bloodlineName: 'Frosthearth Lineage',
    partnerId: 'HOM-02',
    specialty: 'farmer',
    ageYears: 28,
    tunicColorHex: '#975a16',
    accentColorHex: '#68d391',
    coldAdapted: true,
    knownKnowledgeIds: ['kn-stalker-fiber-insulation'],
    goals: ['Cultivate frost-hardy grain terraces', 'Teach cold-season food preservation'],
    memory: 'Established cold-hardy seed beds beside Shuttle Borealis-2 with Brannik.',
    traits: {
      height: 58, bodyProportions: 62, strength: 66, endurance: 80, agility: 58,
      intelligence: 72, memory: 76, learningAptitude: 76, curiosity: 66, creativity: 68,
      problemSolving: 72, socialIntelligence: 82, temperament: 36, courage: 64,
      cooperation: 90, leadership: 74, coldTolerance: 82, heatTolerance: 46,
      diseaseResistance: 80, baselineHealth: 85, metabolism: 62, fertility: 80,
      lifespanPotential: 88, skinPigment: 30, hairPigment: 32, eyePigment: 30,
    },
  },
  // REGION 2 — Science & Discovery Couple (Meridian Lineage)
  {
    id: 'HOM-05',
    name: 'Kaelen',
    sex: 'male',
    founderRole: 'regional_founder_male',
    regionIndex: 2,
    bloodlineId: 'BL-MERIDIAN-03',
    bloodlineName: 'Meridian Lineage',
    partnerId: 'HOM-06',
    specialty: 'scientist',
    ageYears: 25,
    tunicColorHex: '#6b46c1',
    accentColorHex: '#81e6d9',
    coldAdapted: false,
    knownKnowledgeIds: ['kn-basalt-heat-retention'],
    goals: ['Catalog regional minerals and crystal strata', 'Synthesize new practical engineering methods'],
    memory: 'Calibrated Shuttle Meridian-3 atmospheric sensors on arrival.',
    traits: {
      height: 60, bodyProportions: 44, strength: 48, endurance: 62, agility: 66,
      intelligence: 92, memory: 90, learningAptitude: 88, curiosity: 94, creativity: 86,
      problemSolving: 90, socialIntelligence: 66, temperament: 52, courage: 62,
      cooperation: 72, leadership: 64, coldTolerance: 50, heatTolerance: 68,
      diseaseResistance: 68, baselineHealth: 76, metabolism: 58, fertility: 72,
      lifespanPotential: 84, skinPigment: 58, hairPigment: 80, eyePigment: 68,
    },
  },
  {
    id: 'HOM-06',
    name: 'Lyra',
    sex: 'female',
    founderRole: 'regional_founder_female',
    regionIndex: 2,
    bloodlineId: 'BL-MERIDIAN-03',
    bloodlineName: 'Meridian Lineage',
    partnerId: 'HOM-05',
    specialty: 'explorer',
    ageYears: 24,
    tunicColorHex: '#0987a0',
    accentColorHex: '#f6e05e',
    coldAdapted: false,
    knownKnowledgeIds: ['kn-stalker-fiber-insulation'],
    goals: ['Chart safe overland passages between founding camps', 'Survey river crossings and stone quarries'],
    memory: 'Mapped the surrounding river basin immediately after Shuttle Meridian-3 touched down.',
    traits: {
      height: 64, bodyProportions: 46, strength: 62, endurance: 82, agility: 86,
      intelligence: 74, memory: 76, learningAptitude: 78, curiosity: 88, creativity: 70,
      problemSolving: 74, socialIntelligence: 74, temperament: 56, courage: 88,
      cooperation: 76, leadership: 76, coldTolerance: 58, heatTolerance: 72,
      diseaseResistance: 76, baselineHealth: 82, metabolism: 68, fertility: 76,
      lifespanPotential: 85, skinPigment: 64, hairPigment: 76, eyePigment: 62,
    },
  },
  // REGION 3 — Maritime / Valley Builders Couple (Tidewell Lineage)
  {
    id: 'HOM-07',
    name: 'Darian',
    sex: 'male',
    founderRole: 'regional_founder_male',
    regionIndex: 3,
    bloodlineId: 'BL-TIDEWELL-04',
    bloodlineName: 'Tidewell Lineage',
    partnerId: 'HOM-08',
    specialty: 'engineer',
    ageYears: 29,
    tunicColorHex: '#0f766e',
    accentColorHex: '#fbbf24',
    coldAdapted: false,
    knownKnowledgeIds: ['kn-basalt-heat-retention'],
    goals: ['Build water-harvesting cisterns and timber storehouses', 'Connect coastal timber groves to workshops'],
    memory: 'Anchored Shuttle Halcyon-4 along a fertile coastal terrace.',
    traits: {
      height: 68, bodyProportions: 66, strength: 78, endurance: 76, agility: 60,
      intelligence: 72, memory: 70, learningAptitude: 74, curiosity: 70, creativity: 76,
      problemSolving: 78, socialIntelligence: 72, temperament: 44, courage: 74,
      cooperation: 84, leadership: 76, coldTolerance: 48, heatTolerance: 78,
      diseaseResistance: 72, baselineHealth: 80, metabolism: 64, fertility: 76,
      lifespanPotential: 83, skinPigment: 74, hairPigment: 84, eyePigment: 76,
    },
  },
  {
    id: 'HOM-08',
    name: 'Nadia',
    sex: 'female',
    founderRole: 'regional_founder_female',
    regionIndex: 3,
    bloodlineId: 'BL-TIDEWELL-04',
    bloodlineName: 'Tidewell Lineage',
    partnerId: 'HOM-07',
    specialty: 'naturalist',
    ageYears: 27,
    tunicColorHex: '#15803d',
    accentColorHex: '#f472b6',
    coldAdapted: false,
    knownKnowledgeIds: ['kn-stalker-fiber-insulation'],
    goals: ['Study coastal flora and fiber harvesting', 'Share sustainable foraging traditions'],
    memory: 'Cataloged reed groves and fruit canopies around Shuttle Halcyon-4.',
    traits: {
      height: 56, bodyProportions: 52, strength: 56, endurance: 72, agility: 72,
      intelligence: 78, memory: 80, learningAptitude: 80, curiosity: 84, creativity: 78,
      problemSolving: 74, socialIntelligence: 84, temperament: 40, courage: 68,
      cooperation: 88, leadership: 74, coldTolerance: 46, heatTolerance: 80,
      diseaseResistance: 78, baselineHealth: 82, metabolism: 60, fertility: 80,
      lifespanPotential: 87, skinPigment: 70, hairPigment: 82, eyePigment: 72,
    },
  },
  // REGION 4 — Cold-Adapted Couple 2 (Northcrest Lineage)
  {
    id: 'HOM-09',
    name: 'Torin',
    sex: 'male',
    founderRole: 'regional_founder_male',
    regionIndex: 4,
    bloodlineId: 'BL-CREST-05',
    bloodlineName: 'Northcrest Lineage',
    partnerId: 'HOM-10',
    specialty: 'explorer',
    ageYears: 31,
    tunicColorHex: '#334155',
    accentColorHex: '#38bdf8',
    coldAdapted: true,
    knownKnowledgeIds: ['kn-stalker-fiber-insulation'],
    goals: ['Chart cool highland passes and stone outcrops', 'Build windbreak shelters for winter survival'],
    memory: 'Guided Shuttle Solis-5 down onto a crisp highland plateau.',
    traits: {
      height: 72, bodyProportions: 70, strength: 76, endurance: 88, agility: 70,
      intelligence: 70, memory: 74, learningAptitude: 72, curiosity: 80, creativity: 66,
      problemSolving: 74, socialIntelligence: 68, temperament: 46, courage: 86,
      cooperation: 78, leadership: 80, coldTolerance: 88, heatTolerance: 38,
      diseaseResistance: 82, baselineHealth: 86, metabolism: 68, fertility: 76,
      lifespanPotential: 86, skinPigment: 22, hairPigment: 28, eyePigment: 20,
    },
  },
  {
    id: 'HOM-10',
    name: 'Maren',
    sex: 'female',
    founderRole: 'regional_founder_female',
    regionIndex: 4,
    bloodlineId: 'BL-CREST-05',
    bloodlineName: 'Northcrest Lineage',
    partnerId: 'HOM-09',
    specialty: 'farmer',
    ageYears: 29,
    tunicColorHex: '#4338ca',
    accentColorHex: '#a5f3fc',
    coldAdapted: true,
    knownKnowledgeIds: ['kn-basalt-heat-retention'],
    goals: ['Adapt cold-climate root crops and insulated granaries', 'Mentor future generations in winter preparedness'],
    memory: 'Packed heirloom frost-root tubers aboard Shuttle Solis-5.',
    traits: {
      height: 60, bodyProportions: 58, strength: 62, endurance: 78, agility: 64,
      intelligence: 78, memory: 82, learningAptitude: 80, curiosity: 74, creativity: 76,
      problemSolving: 78, socialIntelligence: 82, temperament: 38, courage: 72,
      cooperation: 86, leadership: 78, coldTolerance: 79, heatTolerance: 44,
      diseaseResistance: 84, baselineHealth: 84, metabolism: 64, fertility: 82,
      lifespanPotential: 89, skinPigment: 24, hairPigment: 36, eyePigment: 26,
    },
  },
];

const EXPEDITION_META: ReadonlyArray<{
  id: string;
  campSuffix: string;
  vehicleName: string;
  specialization: string;
  preferCool: boolean;
}> = [
  {
    id: 'reg-origin-01',
    campSuffix: 'Verdant Haven',
    vehicleName: 'Pioneer Pod Aurora-1',
    specialization: 'Primary Origin Haven — Ecology & Medicine',
    preferCool: false,
  },
  {
    id: 'reg-expedition-02',
    campSuffix: 'Frosthearth Outpost',
    vehicleName: 'Shuttle Borealis-2',
    specialization: 'Cold-Adapted Engineering & Hardy Agriculture',
    preferCool: true,
  },
  {
    id: 'reg-expedition-03',
    campSuffix: 'Meridian Field Camp',
    vehicleName: 'Shuttle Meridian-3',
    specialization: 'Mineral Science & Overland Cartography',
    preferCool: false,
  },
  {
    id: 'reg-expedition-04',
    campSuffix: 'Tidewell Landing',
    vehicleName: 'Shuttle Halcyon-4',
    specialization: 'Timber Construction & Coastal Foraging',
    preferCool: false,
  },
  {
    id: 'reg-expedition-05',
    campSuffix: 'Northcrest Hearth',
    vehicleName: 'Shuttle Solis-5',
    specialization: 'Cold-Adapted Scouting & Highland Storage',
    preferCool: true,
  },
];

/**
 * Selects 5 distinct, deterministic, verified habitable land regions on the planet:
 * - Slot 0 is the primary starting anchor (player-chosen or default habitable anchor).
 * - Slots 1..4 are 4 distinct habitable regions spread across the globe, prioritizing
 *   cooler habitable regions for the cold-adapted founding couples (Slots 1 and 4).
 */
export function selectFiveFoundingRegions(
  generator: ProceduralPlanetGenerator,
  primaryAnchor: GeoCoordinates,
): RegionalCommunityRecord[] {
  const primarySample = generator.sampleAtLatLon(primaryAnchor.lat, primaryAnchor.lon);
  const candidates = generateStartingRegionCandidates(generator, 18);

  // Also sample a deterministic cool-habitable pool so cold-adapted couples reliably get cool habitable regions
  const rng = createSeededRng(`${generator.params.seed}:five-founding-regions`);
  const extraPool: SurfaceSample[] = [];
  for (let i = 0; i < 360; i++) {
    const y = 1 - (i / 359) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * Math.PI * (3 - Math.sqrt(5)) + rng() * 0.25;
    const sample = generator.sampleDirection(Math.cos(theta) * r, y, Math.sin(theta) * r);
    if (!sample.isLand || sample.elevation < 0.02 || sample.elevation > 0.34) continue;
    if (sample.biome === 'polar_ice' || sample.biome === 'snow_peak') continue;
    extraPool.push(sample);
  }

  const chosenCoords: Array<{ coords: GeoCoordinates; sample: SurfaceSample; label: string }> = [
    {
      coords: primaryAnchor,
      sample: primarySample,
      label: generateRegionName(primarySample),
    },
  ];

  const pickDistinctRegion = (preferCool: boolean, minSepDeg: number): { coords: GeoCoordinates; sample: SurfaceSample; label: string } => {
    const scoredCandidates: Array<{ coords: GeoCoordinates; sample: SurfaceSample; label: string; score: number }> = [];

    for (const c of candidates) {
      if (chosenCoords.some((ex) => angularDistanceDeg(ex.coords, c.coords) < minSepDeg)) continue;
      const sample = generator.sampleAtLatLon(c.coords.lat, c.coords.lon);
      if (!sample.isLand) continue;
      const coolBonus = preferCool ? clamp(22 - Math.abs(sample.temperatureC - 6.5) * 1.4, -10, 22) : 0;
      const warmBonus = !preferCool ? clamp(16 - Math.abs(sample.temperatureC - 18) * 0.9, -8, 16) : 0;
      scoredCandidates.push({
        coords: c.coords,
        sample,
        label: c.label,
        score: sample.habitabilityIndex * 0.65 + sample.moisture * 18 + coolBonus + warmBonus,
      });
    }

    for (const sample of extraPool) {
      if (chosenCoords.some((ex) => angularDistanceDeg(ex.coords, sample.coords) < minSepDeg)) continue;
      const coolBonus = preferCool ? clamp(26 - Math.abs(sample.temperatureC - 5.5) * 1.5, -12, 26) : 0;
      const warmBonus = !preferCool ? clamp(14 - Math.abs(sample.temperatureC - 18) * 1.0, -8, 14) : 0;
      scoredCandidates.push({
        coords: sample.coords,
        sample,
        label: generateRegionName(sample),
        score: sample.habitabilityIndex * 0.58 + sample.moisture * 15 + coolBonus + warmBonus,
      });
    }

    scoredCandidates.sort((a, b) => b.score - a.score);
    if (scoredCandidates.length > 0) {
      const best = scoredCandidates[0];
      return { coords: best.coords, sample: best.sample, label: best.label };
    }

    // Fallback with relaxed separation if planet has tiny land fraction
    if (minSepDeg > 8) {
      return pickDistinctRegion(preferCool, 6);
    }

    // Guaranteed deterministic offset on land if extreme waterworld
    const fallbackCoord: GeoCoordinates = {
      lat: clamp(primaryAnchor.lat + (chosenCoords.length % 2 === 0 ? 12 : -12), -55, 55),
      lon: wrapLon(primaryAnchor.lon + chosenCoords.length * 42),
    };
    const fbSample = generator.sampleAtLatLon(fallbackCoord.lat, fallbackCoord.lon);
    return {
      coords: fallbackCoord,
      sample: fbSample,
      label: generateRegionName(fbSample),
    };
  };

  for (let i = 1; i < 5; i++) {
    const picked = pickDistinctRegion(EXPEDITION_META[i].preferCool, 22);
    chosenCoords.push(picked);
  }

  return EXPEDITION_META.map((meta, idx) => {
    const picked = chosenCoords[idx];
    const founderTemplates = TEN_FOUNDER_TEMPLATES.filter((t) => t.regionIndex === idx);
    const founderIds = founderTemplates.map((t) => t.id);
    const isPrimary = idx === 0;
    return {
      id: meta.id,
      name: isPrimary ? 'Verdant Haven' : `${meta.campSuffix} (${picked.label})`,
      regionLabel: picked.label,
      biome: picked.sample.biome,
      coords: picked.coords,
      temperatureC: round1(picked.sample.temperatureC),
      habitabilityIndex: picked.sample.habitabilityIndex,
      isPrimaryHaven: isPrimary,
      coldClimate: picked.sample.temperatureC <= 11 || meta.preferCool,
      founderIds,
      memberIds: [...founderIds],
      traditionIds: [],
      specialization: meta.specialization,
      transportArrival: {
        vehicleName: meta.vehicleName,
        landedDay: 1,
        status: 'landed',
        coords: {
          lat: clamp(picked.coords.lat - 0.55, -75, 75),
          lon: wrapLon(picked.coords.lon + 0.65),
        },
        history: isPrimary
          ? `Day 1: ${meta.vehicleName} delivered the primary original founders (${founderTemplates.map((f) => f.name).join(' & ')}) to ${picked.label}.`
          : `Day 1: ${meta.vehicleName} landed ${founderTemplates.map((f) => f.name).join(' & ')} at ${picked.label} to establish a distinct regional hearth.`,
      },
    };
  });
}

export function createTenFoundersAndGenealogy(
  generator: ProceduralPlanetGenerator,
  primaryAnchor: GeoCoordinates,
  settlement: SettlementState,
): {
  homies: HomieIndividual[];
  regionalCommunities: RegionalCommunityRecord[];
  genealogyArchive: GenealogyArchive;
  hybridCompatibilityMatrix: HomieWildlingCompatibilityRecord[];
} {
  const regionalCommunities = selectFiveFoundingRegions(generator, primaryAnchor);
  const hybridCompatibilityMatrix = createInitialHybridCompatibilityMatrix();
  const homies: HomieIndividual[] = [];
  const individuals: Record<string, GenealogyIndividualRecord> = {};
  const bloodlineMap = new Map<string, BloodlineRecord>();

  for (let i = 0; i < TEN_FOUNDER_TEMPLATES.length; i++) {
    const tpl = TEN_FOUNDER_TEMPLATES[i];
    const region = regionalCommunities[tpl.regionIndex];
    const localOffsetLat = tpl.sex === 'male' ? -0.18 : 0.18;
    const localOffsetLon = tpl.sex === 'male' ? -0.22 : 0.22;
    const coords: GeoCoordinates = {
      lat: clamp(region.coords.lat + localOffsetLat, -78, 78),
      lon: wrapLon(region.coords.lon + localOffsetLon),
    };

    const genome = createHomieGenomeFromTraits(tpl.traits);
    const phenotype = deriveHomiePhenotype(genome, tpl.ageYears, tpl.sex, region.temperatureC, 86, false);
    const seedSkills: Record<HomieSpecialty, number> = {
      ...DEFAULT_BASE_SKILLS,
      [tpl.specialty]: 64,
    };
    const skillDomains = createInitialSkillDomains(tpl.specialty, seedSkills);
    if (tpl.id === 'HOM-01') {
      skillDomains.crafting = { level: 2, xp: 20, xpToNext: 190 };
      skillDomains.material_science = { level: 2, xp: 20, xpToNext: 190 };
    }
    const skills = syncLegacySkillsFromDomains(skillDomains, seedSkills);

    const partnerTpl = TEN_FOUNDER_TEMPLATES.find((p) => p.id === tpl.partnerId);

    const homeCoords = { ...region.coords };
    const homie: HomieIndividual = {
      id: tpl.id,
      sex: tpl.sex,
      name: tpl.name,
      specialty: tpl.specialty,
      ageYears: tpl.ageYears,
      tunicColorHex: tpl.tunicColorHex,
      accentColorHex: tpl.accentColorHex,
      coords,
      homeCoords,
      headingRad: (i * 0.9) % (Math.PI * 2),
      needs: {
        energy: 86,
        nutrition: 84,
        hydration: 88,
        health: 94,
        morale: 84,
        rest: 86,
        safety: 86,
        social: 82,
        purpose: 86,
      },
      personality: {
        curiosity: tpl.traits.curiosity,
        cooperation: tpl.traits.cooperation,
        diligence: Math.round((tpl.traits.endurance + tpl.traits.learningAptitude) / 2),
        boldness: tpl.traits.courage,
      },
      skills,
      skillDomains,
      workStyle:
        tpl.specialty === 'engineer'
          ? 'pragmatic'
          : tpl.specialty === 'farmer'
            ? 'nurturing'
            : tpl.specialty === 'medic'
              ? 'collaborative'
              : tpl.specialty === 'scientist'
                ? 'analytical'
                : tpl.specialty === 'explorer'
                  ? 'pioneering'
                  : 'methodical',
      reputation: 64,
      schedulePhase: 'midday_work',
      healthStatus: 'healthy',
      ailmentLabel: null,
      ailmentSeverity: 0,
      currentTask: null,
      interruptedTask: null,
      navigation: {
        destinationCoords: { ...homeCoords },
        state: 'idle',
        stuckTicks: 0,
        speedDegPerHour: tpl.specialty === 'explorer' ? 1.05 : 0.85,
        totalDistanceTraveledDeg: 0,
      },
      carryingItem: null,
      mentorId: null,
      menteeId: null,
      contributionScore: 0,
      lastRefusalNote: null,
      familyFoundation: {
        lineageId: tpl.bloodlineId,
        generation: 1,
        status: 'active_lineage',
      },
      founderRole: tpl.founderRole,
      bloodlineId: tpl.bloodlineId,
      regionId: region.id,
      lifeStage: getHomieLifeStage(tpl.ageYears),
      genetics: genome,
      phenotype,
      gestation: null,
      parentIds: [],
      childIds: [],
      partnerId: tpl.partnerId,
      ancestryKind: 'homie',
      hybridSpeciesId: null,
      hybridLimitations: [],
      coldComfortIndex: computeColdComfortIndex({ genetics: genome, phenotype } as HomieIndividual, region.temperatureC, false),
      shortTermMemories: [
        {
          id: `mem-${tpl.id}-land`,
          day: 1,
          kind: 'short_term',
          category: 'migration',
          summary: `Arrived at ${region.regionLabel} aboard ${region.transportArrival.vehicleName}.`,
          salience: 88,
          relatedIds: [region.id, tpl.partnerId],
        },
      ],
      longTermMemories: [
        {
          id: `mem-${tpl.id}-origin`,
          day: 1,
          kind: 'long_term',
          category: 'family',
          summary: tpl.memory,
          salience: 96,
          relatedIds: [tpl.partnerId, tpl.bloodlineId],
        },
      ],
      culturalTraditionIds: [],
      utilityDecisionReason: `Establishing ${region.regionLabel} survival needs and ${tpl.specialty} work.`,
      lifeHistory: [
        {
          day: 1,
          event: `Landed at ${region.regionLabel} aboard ${region.transportArrival.vehicleName} (${tpl.bloodlineName}).`,
        },
      ],
      activity: 'planning',
      statusLine: `Surveying ${region.regionLabel} near ${region.transportArrival.vehicleName}.`,
      knownKnowledgeIds: [...tpl.knownKnowledgeIds],
      goals: [...tpl.goals],
      memories: [tpl.memory],
      relationships: partnerTpl
        ? [
            {
              targetId: partnerTpl.id,
              targetType: 'homie',
              affinity: 88,
              trust: 90,
              label: 'trusted_bond',
            },
          ]
        : [],
      organizationId: null,
      activeObservationTargetId: null,
      activeObservationCoords: null,
      fieldResearchProgress: 16,
      observedSpeciesIds: [],
      fieldNotes: [],
    };

    // Assign initial task anchored appropriately for primary haven or regional camp
    const initKind =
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
    const initFac =
      homie.specialty === 'farmer'
        ? 'str-farm'
        : homie.specialty === 'engineer'
          ? 'str-workshop'
          : homie.specialty === 'medic'
            ? 'str-clinic'
            : homie.specialty === 'explorer'
              ? 'str-market'
              : 'str-observatory';
    homie.currentTask = {
      id: `task-init-${homie.id}`,
      kind: initKind,
      label: `Founding ${homie.specialty} work at ${region.regionLabel}`,
      reason: `Establishing regional camp at ${region.regionLabel}`,
      targetFacilityId: initFac,
      targetCoords: tpl.regionIndex === 0 ? resolveFacilityCoords(settlement, initFac) : { ...region.coords },
      progress: 15,
      laborHours: 1.5,
      priority: 'normal',
      assignedBy: 'autonomous',
    };

    const founderBirthDate = createBirthDateFromAge(INITIAL_SIM_HOURS, tpl.ageYears);
    homie.birthDate = founderBirthDate;
    homies.push(homie);

    individuals[tpl.id] = {
      id: tpl.id,
      name: tpl.name,
      sex: tpl.sex,
      founderRole: tpl.founderRole,
      bloodlineId: tpl.bloodlineId,
      generation: 1,
      birthDay: founderBirthDate.simDay,
      birthDate: founderBirthDate,
      deathDay: null,
      deathDate: null,
      ageAtDeathYears: null,
      causeOfDeath: null,
      alive: true,
      parentIds: [],
      childIds: [],
      partnerIds: [tpl.partnerId],
      originRegionId: region.id,
      currentRegionId: region.id,
      ancestryKind: 'homie',
      hybridSpeciesId: null,
      hybridLimitations: [],
      coldAdapted: phenotype.coldAdapted,
      mutationNotes: [],
      migrations: [],
      notableEvents: [
        `Day 1: Original founder arrival at ${region.regionLabel} aboard ${region.transportArrival.vehicleName}.`,
      ],
    };

    const existingBl = bloodlineMap.get(tpl.bloodlineId);
    if (!existingBl) {
      bloodlineMap.set(tpl.bloodlineId, {
        id: tpl.bloodlineId,
        name: tpl.bloodlineName,
        founderIds: [tpl.id],
        founderNames: [tpl.name],
        originRegionId: region.id,
        originRegionName: region.regionLabel,
        isPrimaryOriginLine: tpl.regionIndex === 0,
        coldAdaptedOrigin: tpl.coldAdapted,
        foundedDay: 1,
        livingCount: 1,
        totalBornCount: 1,
        maxGeneration: 1,
        hybridSpeciesIds: [],
      });
    } else {
      existingBl.founderIds.push(tpl.id);
      existingBl.founderNames.push(tpl.name);
      existingBl.livingCount += 1;
      existingBl.totalBornCount += 1;
      existingBl.coldAdaptedOrigin = existingBl.coldAdaptedOrigin || tpl.coldAdapted;
    }
  }

  // Link primary haven founders with each other and give cross-expedition acquaintance
  for (const h of homies) {
    for (const peer of homies) {
      if (peer.id === h.id) continue;
      if (h.relationships.some((r) => r.targetId === peer.id)) continue;
      const sameRegion = h.regionId === peer.regionId;
      h.relationships.push({
        targetId: peer.id,
        targetType: 'homie',
        affinity: sameRegion ? 78 : 54,
        trust: sameRegion ? 80 : 60,
        label: sameRegion ? 'friend' : 'colleague',
      });
    }
  }

  const genealogyArchive: GenealogyArchive = {
    originalFounderIds: TEN_FOUNDER_TEMPLATES.map((t) => t.id),
    bloodlines: Array.from(bloodlineMap.values()),
    individuals,
    totalBirths: 0,
    totalDeaths: 0,
    totalHybridBirths: 0,
    maxGeneration: 1,
    populationHistory: [
      {
        day: 1,
        livingCount: homies.length,
        birthsCumulative: 0,
        deathsCumulative: 0,
        maxGeneration: 1,
      },
    ],
  };

  return {
    homies,
    regionalCommunities,
    genealogyArchive,
    hybridCompatibilityMatrix,
  };
}

// ============================================================================
// LIVING POPULATION LIFECYCLE: AGING, COLD ADAPTATION, REPRODUCTION & ARCHIVE
// ============================================================================

const MALE_DESCENDANT_NAMES = [
  'Alden', 'Caelum', 'Rowan', 'Soren', 'Bram', 'Evander', 'Oren', 'Kieran',
  'Linden', 'Tomas', 'Vael', 'Milo', 'Cedric', 'Arlo', 'Joran', 'Silas',
];
const FEMALE_DESCENDANT_NAMES = [
  'Elara', 'Linnea', 'Freya', 'Mireille', 'Anya', 'Sylvi', 'Cora', 'Nora',
  'Vesper', 'Tessa', 'Kestrel', 'Dahlia', 'Yara', 'Astrid', 'Mina', 'Sable',
];

function pickDescendantName(
  sex: 'male' | 'female',
  rng: () => number,
  usedNames: string[],
): string {
  const pool = sex === 'male' ? MALE_DESCENDANT_NAMES : FEMALE_DESCENDANT_NAMES;
  const used = new Set(usedNames);
  const start = Math.floor(rng() * pool.length);
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(start + i) % pool.length];
    if (!used.has(candidate)) return candidate;
  }
  const base = pool[start];
  let suffix = 2;
  while (used.has(`${base} ${suffix}`)) suffix += 1;
  return `${base} ${suffix}`;
}

export function createFallbackHomieGenome(
  homieId: string,
  seed: string,
  coldAdaptedHint: boolean,
): HomieGenome {
  const rng = createSeededRng(`${seed}:fallback-genome:${homieId}`);
  const r = (min: number, max: number) => Math.round(min + rng() * (max - min));
  const traits: HomieGeneticTraits = {
    height: r(44, 74),
    bodyProportions: r(42, 74),
    strength: r(48, 78),
    endurance: r(56, 84),
    agility: r(50, 80),
    intelligence: r(60, 88),
    memory: r(60, 86),
    learningAptitude: r(60, 86),
    curiosity: r(58, 90),
    creativity: r(56, 84),
    problemSolving: r(58, 86),
    socialIntelligence: r(58, 86),
    temperament: r(34, 62),
    courage: r(54, 84),
    cooperation: r(64, 90),
    leadership: r(56, 82),
    coldTolerance: coldAdaptedHint ? r(76, 90) : r(42, 64),
    heatTolerance: coldAdaptedHint ? r(38, 56) : r(54, 78),
    diseaseResistance: r(60, 84),
    baselineHealth: r(68, 88),
    metabolism: r(52, 72),
    fertility: r(66, 86),
    lifespanPotential: r(76, 92),
    skinPigment: r(24, 76),
    hairPigment: r(24, 84),
    eyePigment: r(20, 78),
  };
  return createHomieGenomeFromTraits(traits);
}

/**
 * Hydrates legacy v1-v6 saves cleanly WITHOUT wiping or replacing existing 6-founder populations.
 */
export function hydrateOp8StateForLegacySave(params: {
  homies: HomieIndividual[];
  settlement: SettlementState;
  generator: ProceduralPlanetGenerator;
  seed: string;
  simDay: number;
  existingArchive?: GenealogyArchive;
  existingRegions?: RegionalCommunityRecord[];
  existingMatrix?: HomieWildlingCompatibilityRecord[];
  foundingArrival?: {
    vehicleName: string;
    landedDay: number;
    status: 'landed' | 'operational' | 'decommissioned';
    coords: GeoCoordinates;
    history: string;
  };
}): {
  homies: HomieIndividual[];
  regionalCommunities: RegionalCommunityRecord[];
  genealogyArchive: GenealogyArchive;
  hybridCompatibilityMatrix: HomieWildlingCompatibilityRecord[];
} {
  const {
    homies,
    settlement,
    generator,
    seed,
    simDay,
    existingArchive,
    existingRegions,
    existingMatrix,
    foundingArrival,
  } = params;

  const anchorSample = generator.sampleAtLatLon(settlement.coords.lat, settlement.coords.lon);
  const regionalCommunities: RegionalCommunityRecord[] =
    Array.isArray(existingRegions) && existingRegions.length > 0
      ? existingRegions.map((r) => ({ ...r, memberIds: [...r.memberIds], founderIds: [...r.founderIds] }))
      : [
          {
            id: 'reg-origin-01',
            name: settlement.name || 'Verdant Haven',
            regionLabel: generateRegionName(anchorSample),
            biome: settlement.biome,
            coords: { ...settlement.coords },
            temperatureC: round1(anchorSample.temperatureC),
            habitabilityIndex: anchorSample.habitabilityIndex,
            isPrimaryHaven: true,
            coldClimate: anchorSample.temperatureC <= 11,
            founderIds: homies.map((h) => h.id),
            memberIds: homies.map((h) => h.id),
            traditionIds: [],
            specialization: 'Preserved Legacy Founding Settlement',
            transportArrival: foundingArrival
              ? { ...foundingArrival }
              : {
                  vehicleName: 'Pioneer Pod Aurora-1',
                  landedDay: 1,
                  status: 'landed',
                  coords: { ...settlement.coords },
                  history: 'Preserved founding settlement from legacy save migration.',
                },
          },
        ];

  const primaryRegion = regionalCommunities[0];
  const hydratedHomies: HomieIndividual[] = homies.map((h, idx) => {
    const sex: 'male' | 'female' = h.sex ?? (idx % 2 === 0 ? 'male' : 'female');
    // Ensure at least 2 founders carry cold-adaptation even in migrated legacy saves
    const coldHint = idx === 1 || idx === 2 || (h.genetics?.traits.coldTolerance ?? 0) >= 70;
    const genetics = h.genetics ?? createFallbackHomieGenome(h.id, seed, coldHint);
    const regionId = h.regionId ?? primaryRegion.id;
    const region = regionalCommunities.find((r) => r.id === regionId) ?? primaryRegion;
    const phenotype =
      h.phenotype ??
      deriveHomiePhenotype(
        genetics,
        h.ageYears,
        sex,
        region.temperatureC,
        h.needs.nutrition,
        h.ancestryKind === 'homie_wildling_hybrid',
      );
    const bloodlineId = h.bloodlineId ?? h.familyFoundation?.lineageId ?? `BL-LEGACY-${Math.floor(idx / 2) + 1}`;
    return {
      ...h,
      sex,
      founderRole: h.founderRole ?? 'legacy_founder',
      bloodlineId,
      regionId,
      lifeStage: h.lifeStage ?? getHomieLifeStage(h.ageYears),
      genetics,
      phenotype,
      gestation: h.gestation ?? null,
      parentIds: Array.isArray(h.parentIds) ? h.parentIds : [],
      childIds: Array.isArray(h.childIds) ? h.childIds : [],
      partnerId: h.partnerId ?? null,
      ancestryKind: h.ancestryKind ?? 'homie',
      hybridSpeciesId: h.hybridSpeciesId ?? null,
      hybridLimitations: Array.isArray(h.hybridLimitations) ? h.hybridLimitations : [],
      coldComfortIndex:
        typeof h.coldComfortIndex === 'number'
          ? h.coldComfortIndex
          : computeColdComfortIndex({ genetics, phenotype } as HomieIndividual, region.temperatureC, false),
      shortTermMemories: Array.isArray(h.shortTermMemories) ? h.shortTermMemories : [],
      longTermMemories: Array.isArray(h.longTermMemories) ? h.longTermMemories : [],
      culturalTraditionIds: Array.isArray(h.culturalTraditionIds) ? h.culturalTraditionIds : [],
      utilityDecisionReason: h.utilityDecisionReason ?? h.statusLine,
      lifeHistory: Array.isArray(h.lifeHistory)
        ? h.lifeHistory
        : [{ day: 1, event: `Legacy founder record preserved in ${region.name}.` }],
      familyFoundation: {
        lineageId: bloodlineId,
        generation: h.familyFoundation?.generation ?? 1,
        status: 'active_lineage',
      },
    };
  });

  let genealogyArchive: GenealogyArchive;
  if (existingArchive && existingArchive.individuals && Object.keys(existingArchive.individuals).length > 0) {
    genealogyArchive = existingArchive;
  } else {
    const individuals: Record<string, GenealogyIndividualRecord> = {};
    const bloodlineMap = new Map<string, BloodlineRecord>();
    for (const h of hydratedHomies) {
      const blId = h.bloodlineId ?? 'BL-LEGACY-1';
      individuals[h.id] = {
        id: h.id,
        name: h.name,
        sex: h.sex ?? 'male',
        founderRole: h.founderRole ?? 'legacy_founder',
        bloodlineId: blId,
        generation: h.familyFoundation?.generation ?? 1,
        birthDay: 1 - Math.round(h.ageYears * 16),
        deathDay: null,
        causeOfDeath: null,
        alive: true,
        parentIds: [...(h.parentIds ?? [])],
        childIds: [...(h.childIds ?? [])],
        partnerIds: h.partnerId ? [h.partnerId] : [],
        originRegionId: h.regionId ?? primaryRegion.id,
        currentRegionId: h.regionId ?? primaryRegion.id,
        ancestryKind: h.ancestryKind ?? 'homie',
        hybridSpeciesId: h.hybridSpeciesId ?? null,
        hybridLimitations: [...(h.hybridLimitations ?? [])],
        coldAdapted: Boolean(h.phenotype?.coldAdapted),
        mutationNotes: [...(h.genetics?.mutationNotes ?? [])],
        migrations: [],
        notableEvents: [`Day ${simDay}: Preserved in World Genealogy Archive during v7 upgrade.`],
      };

      const bl = bloodlineMap.get(blId);
      if (!bl) {
        bloodlineMap.set(blId, {
          id: blId,
          name: `Lineage ${blId.replace(/^BL-/, '')}`,
          founderIds: [h.id],
          founderNames: [h.name],
          originRegionId: h.regionId ?? primaryRegion.id,
          originRegionName: primaryRegion.regionLabel,
          isPrimaryOriginLine: blId === (hydratedHomies[0]?.bloodlineId ?? 'BL-LEGACY-1'),
          coldAdaptedOrigin: Boolean(h.phenotype?.coldAdapted),
          foundedDay: 1,
          livingCount: 1,
          totalBornCount: 1,
          maxGeneration: h.familyFoundation?.generation ?? 1,
          hybridSpeciesIds: [],
        });
      } else {
        bl.founderIds.push(h.id);
        bl.founderNames.push(h.name);
        bl.livingCount += 1;
        bl.totalBornCount += 1;
        bl.coldAdaptedOrigin = bl.coldAdaptedOrigin || Boolean(h.phenotype?.coldAdapted);
      }
    }

    genealogyArchive = {
      originalFounderIds: hydratedHomies.map((h) => h.id),
      bloodlines: Array.from(bloodlineMap.values()),
      individuals,
      totalBirths: 0,
      totalDeaths: 0,
      totalHybridBirths: 0,
      maxGeneration: Math.max(1, ...hydratedHomies.map((h) => h.familyFoundation?.generation ?? 1)),
      populationHistory: [
        {
          day: simDay,
          livingCount: hydratedHomies.length,
          birthsCumulative: 0,
          deathsCumulative: 0,
          maxGeneration: 1,
        },
      ],
    };
  }

  const hybridCompatibilityMatrix =
    Array.isArray(existingMatrix) && existingMatrix.length >= 8
      ? existingMatrix
      : createInitialHybridCompatibilityMatrix();

  return {
    homies: hydratedHomies,
    regionalCommunities,
    genealogyArchive,
    hybridCompatibilityMatrix,
  };
}

/**
 * Advances living Homie biology every simulation tick:
 * - Biological aging & life-stage transitions (infant -> child -> adolescent -> adult -> elder)
 * - Cold-weather adaptation impact on energy drain, comfort, and seasonal resilience
 * - Autonomous partnering, gestation progress, and multi-generation genetic births
 * - Natural elder mortality with permanent preservation inside GenealogyArchive
 * - Wildling hybrid compatibility study progression
 */
export function stepHomiePopulationAndGenetics(params: {
  homies: HomieIndividual[];
  regionalCommunities: RegionalCommunityRecord[];
  genealogyArchive: GenealogyArchive;
  hybridCompatibilityMatrix: HomieWildlingCompatibilityRecord[];
  wildlings: WildlingIndividual[];
  simDay: number;
  simHour: number;
  seasonTempOffsetC: number;
  stepHours: number;
  seed: string;
  housingCapacity: number;
  foodReserve: number;
  /** Optional biological aging years per sim-day (defaults to exact calendar 1 / DAYS_PER_YEAR) */
  yearsPerSimDay?: number;
  /** Optional total sim hours from the authoritative universal clock for exact birth/death dates */
  totalSimHours?: number;
}): {
  homies: HomieIndividual[];
  regionalCommunities: RegionalCommunityRecord[];
  genealogyArchive: GenealogyArchive;
  hybridCompatibilityMatrix: HomieWildlingCompatibilityRecord[];
  chronicleAdditions: ChronicleEvent[];
  newlyBornIds: string[];
  newlyDeceased: Array<{ homie: HomieIndividual; cause: string; deathDate: WorldCalendarDate }>;
} {
  const {
    regionalCommunities,
    wildlings,
    simDay,
    simHour,
    seasonTempOffsetC,
    stepHours,
    seed,
    housingCapacity,
    foodReserve,
    yearsPerSimDay = 1 / DAYS_PER_YEAR,
  } = params;

  const currentTotalHours =
    params.totalSimHours ?? (Math.max(1, simDay) - 1) * HOURS_PER_DAY + Math.max(0, simHour);
  const currentCalDate = formatCalendarDate(currentTotalHours);
  const rng = createSeededRng(`${seed}:pop-step:${simDay}:${Math.floor(simHour * 10)}`);
  const ageDeltaYears = (stepHours / 24) * yearsPerSimDay;

  let archive: GenealogyArchive = {
    ...params.genealogyArchive,
    bloodlines: params.genealogyArchive.bloodlines.map((b) => ({ ...b })),
    individuals: { ...params.genealogyArchive.individuals },
    populationHistory: [...params.genealogyArchive.populationHistory],
  };
  let matrix = params.hybridCompatibilityMatrix.map((m) => ({ ...m }));
  const chronicleAdditions: ChronicleEvent[] = [];

  const regionMap = new Map(regionalCommunities.map((r) => [r.id, r]));
  const workingHomies = params.homies.map((h) => ({
    ...h,
    needs: { ...h.needs },
    childIds: [...(h.childIds ?? [])],
    parentIds: [...(h.parentIds ?? [])],
    lifeHistory: [...(h.lifeHistory ?? [])],
    shortTermMemories: [...(h.shortTermMemories ?? [])],
    longTermMemories: [...(h.longTermMemories ?? [])],
    birthDate: h.birthDate ?? createBirthDateFromAge(currentTotalHours, h.ageYears),
  }));

  const newborns: HomieIndividual[] = [];
  const newlyBornIds: string[] = [];
  const deceasedIds = new Set<string>();
  const newlyDeceased: Array<{ homie: HomieIndividual; cause: string; deathDate: WorldCalendarDate }> = [];

  for (const h of workingHomies) {
    const region = regionMap.get(h.regionId ?? 'reg-origin-01') ?? regionalCommunities[0];
    const localTempC = (region?.temperatureC ?? 17) + seasonTempOffsetC;
    const prevStage = h.lifeStage ?? getHomieLifeStage(h.ageYears);
    h.ageYears = Math.min(
      MAX_HOMIE_AGE_YEARS,
      Math.round((h.ageYears + ageDeltaYears) * 1000) / 1000,
    );
    const nextStage = getHomieLifeStage(h.ageYears, true);
    h.lifeStage = nextStage;

    const genome = h.genetics ?? createFallbackHomieGenome(h.id, seed, false);
    h.genetics = genome;
    h.phenotype = deriveHomiePhenotype(
      genome,
      h.ageYears,
      h.sex ?? 'male',
      localTempC,
      h.needs.nutrition,
      h.ancestryKind === 'homie_wildling_hybrid',
    );

    if (prevStage !== nextStage) {
      const milestone = `Entered ${formatLifeStageLabel(nextStage)} stage at age ${Math.floor(h.ageYears)} (${currentCalDate.formatted}).`;
      h.lifeHistory = [...(h.lifeHistory ?? []).slice(-18), { day: simDay, event: milestone }];
      const rec = archive.individuals[h.id];
      if (rec) {
        archive.individuals[h.id] = {
          ...rec,
          notableEvents: [...rec.notableEvents.slice(-14), `Year ${currentCalDate.year}: ${milestone}`],
        };
      }
    }

    // Cold-weather adaptation effects on comfort, energy expenditure, and winter resilience
    const inShelter = h.activity === 'resting' || h.currentTask?.kind === 'rest_shelter';
    const comfort = computeColdComfortIndex(h, localTempC, inShelter);
    h.coldComfortIndex = comfort;
    if (localTempC < 10 && !inShelter) {
      const baseColdDrain = (10 - localTempC) * 0.12 * stepHours;
      const retained = h.phenotype.coldEnergyRetentionBonus;
      const effectiveDrain = baseColdDrain * (1 - retained);
      h.needs.energy = clamp(h.needs.energy - effectiveDrain, 5, 100);
      if (comfort < 45) {
        h.needs.morale = clamp(h.needs.morale - 0.18 * stepHours, 10, 100);
      }
    }

    // Study Wildling hybrid compatibility when observing species in the field
    if (h.observedSpeciesIds && h.observedSpeciesIds.length > 0 && h.specialty !== 'farmer') {
      for (const spId of h.observedSpeciesIds) {
        const entry = matrix.find((m) => m.speciesId === spId);
        if (entry && !entry.studiedByHomieIds.includes(h.id)) {
          matrix = studyWildlingHybridCompatibility(matrix, spId, h.id);
        }
      }
    }

    // Gestation progression & birth
    if (h.gestation) {
      const totalDuration = Math.max(8, h.gestation.expectedBirthDay - h.gestation.conceptionDay);
      const pct = clamp(((simDay - h.gestation.conceptionDay) / totalDuration) * 100, 0, 100);
      h.gestation = { ...h.gestation, progressPct: Math.round(pct) };

      if (simDay >= h.gestation.expectedBirthDay) {
        const partner = workingHomies.find((p) => p.id === h.gestation?.partnerId);
        const partnerGenome = partner?.genetics ?? genome;
        const envStress = h.needs.nutrition < 45 || h.needs.health < 55 ? 0.6 : 0;
        const childGenome = recombineHomieGenomes(genome, partnerGenome, rng, envStress);
        const childSex: 'male' | 'female' = rng() < 0.5 ? 'male' : 'female';
        const usedNames = Object.values(archive.individuals).map((i) => i.name);
        const childName = pickDescendantName(childSex, rng, usedNames);
        const nextIdx = Object.keys(archive.individuals).length + newborns.length + 1;
        const childId = `HOM-${String(nextIdx).padStart(2, '0')}`;
        const childGen = Math.max(h.familyFoundation?.generation ?? 1, partner?.familyFoundation?.generation ?? 1) + 1;
        const isRoyalBirth =
          Boolean(h.royalTitle || partner?.royalTitle || h.bloodlineId === 'BL-ROYAL-01' || partner?.bloodlineId === 'BL-ROYAL-01');
        const bloodlineId = isRoyalBirth
          ? 'BL-ROYAL-01'
          : (h.bloodlineId ?? partner?.bloodlineId ?? 'BL-ORIGIN-01');
        const regionId = h.regionId ?? 'reg-origin-01';
        const childPhenotype = deriveHomiePhenotype(childGenome, 0.0, childSex, localTempC, 88, false);

        // Choose child's latent aptitude specialty from inherited cognitive/physical profile
        const ct = childGenome.traits;
        const specialty: HomieSpecialty =
          ct.intelligence >= 80 && ct.curiosity >= 76
            ? 'scientist'
            : ct.strength >= 72 && ct.problemSolving >= 72
              ? 'engineer'
              : ct.socialIntelligence >= 78 && ct.cooperation >= 78
                ? 'medic'
                : ct.agility >= 72 && ct.courage >= 72
                  ? 'explorer'
                  : ct.endurance >= 72
                    ? 'farmer'
                    : 'naturalist';

        const childDomains = createInitialSkillDomains(specialty, DEFAULT_BASE_SKILLS);
        for (const dom of Object.keys(childDomains) as Array<keyof typeof childDomains>) {
          childDomains[dom] = { level: 1, xp: 0, xpToNext: 100 };
        }

        const parentIds = partner ? [h.id, partner.id] : [h.id];
        const inheritedTraditions = Array.from(
          new Set([...(h.culturalTraditionIds ?? []), ...(partner?.culturalTraditionIds ?? [])]),
        ).slice(0, 3);

        const baby: HomieIndividual = {
          id: childId,
          sex: childSex,
          name: childName,
          specialty,
          ageYears: 0.0,
          birthDate: currentCalDate,
          royalTitle: isRoyalBirth ? 'Royal Scion' : null,
          householdId: h.householdId ?? partner?.householdId,
          loyaltyToCrown: isRoyalBirth ? 95 : 74,
          tunicColorHex: h.tunicColorHex,
          accentColorHex: partner?.accentColorHex ?? h.accentColorHex,
          coords: { ...h.coords },
          homeCoords: { ...h.homeCoords },
          headingRad: h.headingRad,
          needs: {
            energy: 88,
            nutrition: 88,
            hydration: 90,
            health: Math.round(clamp(childGenome.traits.baselineHealth + 8, 70, 98)),
            morale: 88,
            rest: 88,
            safety: 88,
            social: 90,
            purpose: 55,
          },
          personality: {
            curiosity: ct.curiosity,
            cooperation: ct.cooperation,
            diligence: Math.round((ct.endurance + ct.learningAptitude) / 2),
            boldness: ct.courage,
          },
          skills: syncLegacySkillsFromDomains(childDomains, DEFAULT_BASE_SKILLS),
          skillDomains: childDomains,
          workStyle: h.workStyle ?? 'collaborative',
          reputation: 42,
          schedulePhase: 'night_rest',
          healthStatus: 'healthy',
          ailmentLabel: null,
          ailmentSeverity: 0,
          currentTask: null,
          interruptedTask: null,
          navigation: {
            destinationCoords: { ...h.homeCoords },
            state: 'idle',
            stuckTicks: 0,
            speedDegPerHour: 0.55,
            totalDistanceTraveledDeg: 0,
          },
          carryingItem: null,
          mentorId: h.id,
          menteeId: null,
          contributionScore: 0,
          lastRefusalNote: null,
          familyFoundation: {
            lineageId: bloodlineId,
            generation: childGen,
            status: 'active_lineage',
          },
          founderRole: 'descendant',
          bloodlineId,
          regionId,
          lifeStage: 'newborn',
          genetics: childGenome,
          phenotype: childPhenotype,
          gestation: null,
          parentIds,
          childIds: [],
          partnerId: null,
          ancestryKind: 'homie',
          hybridSpeciesId: null,
          hybridLimitations: [],
          coldComfortIndex: computeColdComfortIndex(
            { genetics: childGenome, phenotype: childPhenotype } as HomieIndividual,
            localTempC,
            true,
          ),
          shortTermMemories: [
            {
              id: `mem-${childId}-birth`,
              day: simDay,
              kind: 'short_term',
              category: 'family',
              summary: `Born at ${region?.regionLabel ?? 'home camp'} to ${h.name}${partner ? ` & ${partner.name}` : ''}.`,
              salience: 92,
              relatedIds: parentIds,
            },
          ],
          longTermMemories: [
            {
              id: `mem-${childId}-lineage`,
              day: simDay,
              kind: 'long_term',
              category: 'family',
              summary: `Generation ${childGen} child of ${h.name}${partner ? ` and ${partner.name}` : ''}.`,
              salience: 96,
              relatedIds: [...parentIds, bloodlineId],
            },
          ],
          culturalTraditionIds: inheritedTraditions,
          utilityDecisionReason: 'Resting safely under parental care during early infancy.',
          lifeHistory: [
            {
              day: simDay,
              event: `Born at ${region?.regionLabel ?? 'Verdant Haven'} (Gen ${childGen}, ${bloodlineId}).`,
            },
          ],
          activity: 'resting',
          statusLine: `Newborn resting beside ${h.name}.`,
          knownKnowledgeIds: [],
          goals: ['Grow safely and learn regional traditions'],
          memories: [`Born on Day ${simDay} to ${h.name}${partner ? ` and ${partner.name}` : ''}.`],
          relationships: parentIds.map((pid) => ({
            targetId: pid,
            targetType: 'homie' as const,
            affinity: 95,
            trust: 95,
            label: 'trusted_bond' as const,
          })),
          organizationId: h.organizationId,
          activeObservationTargetId: null,
          activeObservationCoords: null,
          fieldResearchProgress: 0,
          observedSpeciesIds: [],
          fieldNotes: [],
        };

        newborns.push(baby);
        newlyBornIds.push(childId);
        h.childIds = [...(h.childIds ?? []), childId];
        h.gestation = null;
        h.lifeHistory = [
          ...(h.lifeHistory ?? []).slice(-18),
          { day: simDay, event: `Gave birth to ${childName} (${childId}, Gen ${childGen}, ${currentCalDate.formatted}).` },
        ];
        if (partner) {
          partner.childIds = [...(partner.childIds ?? []), childId];
          partner.lifeHistory = [
            ...(partner.lifeHistory ?? []).slice(-18),
            { day: simDay, event: `Welcomed child ${childName} (${childId}, Gen ${childGen}, ${currentCalDate.formatted}).` },
          ];
        }

        // Update permanent Genealogy Archive with full birth calendar metadata & royal status
        archive.individuals[childId] = {
          id: childId,
          name: childName,
          sex: childSex,
          founderRole: 'descendant',
          bloodlineId,
          generation: childGen,
          birthDay: simDay,
          birthDate: currentCalDate,
          deathDay: null,
          deathDate: null,
          ageAtDeathYears: null,
          causeOfDeath: null,
          alive: true,
          parentIds,
          childIds: [],
          partnerIds: [],
          originRegionId: regionId,
          currentRegionId: regionId,
          ancestryKind: 'homie',
          hybridSpeciesId: null,
          hybridLimitations: [],
          coldAdapted: childPhenotype.coldAdapted,
          isRoyalLine: isRoyalBirth,
          royalTitle: isRoyalBirth ? 'Royal Scion' : null,
          mutationNotes: [...childGenome.mutationNotes],
          migrations: [],
          notableEvents: [
            `Year ${currentCalDate.year} (${currentCalDate.season} ${currentCalDate.dayOfSeason}): Born to ${h.name}${partner ? ` & ${partner.name}` : ''} at ${region?.regionLabel ?? 'Verdant Haven'}.`,
          ],
        };
        for (const pid of parentIds) {
          const pRec = archive.individuals[pid];
          if (pRec && !pRec.childIds.includes(childId)) {
            archive.individuals[pid] = {
              ...pRec,
              childIds: [...pRec.childIds, childId],
            };
          }
        }
        archive.bloodlines = archive.bloodlines.map((b) =>
          b.id === bloodlineId
            ? {
                ...b,
                livingCount: b.livingCount + 1,
                totalBornCount: b.totalBornCount + 1,
                maxGeneration: Math.max(b.maxGeneration, childGen),
              }
            : b,
        );
        archive.totalBirths += 1;
        archive.maxGeneration = Math.max(archive.maxGeneration, childGen);

        chronicleAdditions.push({
          id: `chr-birth-${childId}-${simDay}`,
          day: simDay,
          hour: Math.floor(simHour),
          season: 'Spring',
          category: 'life',
          title: `New Generation Born: ${childName}`,
          detail: `${h.name}${partner ? ` and ${partner.name}` : ''} welcomed ${childName} (Gen ${childGen}${childPhenotype.coldAdapted ? ', cold-adapted lineage' : ''}) at ${region?.regionLabel ?? 'Verdant Haven'}.`,
          actors: partner ? [h.name, partner.name, childName] : [h.name, childName],
        });
      }
    } else if (
      // Autonomous conception for partnered healthy fertile adults when housing & food support growth
      h.sex === 'female' &&
      h.phenotype.fertilityWindowActive &&
      h.partnerId &&
      h.needs.health >= 65 &&
      h.needs.nutrition >= 55 &&
      foodReserve >= 18 &&
      workingHomies.length + newborns.length < Math.min(48, Math.max(16, housingCapacity))
    ) {
      const partner = workingHomies.find(
        (p) =>
          p.id === h.partnerId &&
          p.sex === 'male' &&
          p.phenotype?.fertilityWindowActive &&
          !deceasedIds.has(p.id),
      );
      if (partner && (h.childIds?.length ?? 0) < 4) {
        const fertilityRate =
          ((h.genetics.traits.fertility + (partner.genetics?.traits.fertility ?? 70)) / 200) *
          0.022 *
          stepHours;
        if (rng() < fertilityRate) {
          h.gestation = {
            partnerId: partner.id,
            partnerName: partner.name,
            conceptionDay: simDay,
            expectedBirthDay: simDay + 14,
            progressPct: 0,
            isHybrid: false,
            hybridSpeciesId: null,
            note: `Expecting Generation ${(h.familyFoundation?.generation ?? 1) + 1} child with ${partner.name}.`,
          };
        }
      }
    }

    // Autonomous partnering for unpartnered adults within same region (avoids siblings/parents)
    const isPartnerableStage =
      h.lifeStage === 'young_adult' || h.lifeStage === 'adult' || h.lifeStage === 'mature_adult';
    if (!h.partnerId && isPartnerableStage && h.ageYears >= 19) {
      const candidate = workingHomies.find(
        (other) =>
          other.id !== h.id &&
          !other.partnerId &&
          other.sex !== h.sex &&
          (other.lifeStage === 'young_adult' ||
            other.lifeStage === 'adult' ||
            other.lifeStage === 'mature_adult') &&
          other.ageYears >= 19 &&
          other.regionId === h.regionId &&
          !h.parentIds?.includes(other.id) &&
          !other.parentIds?.includes(h.id) &&
          !(h.parentIds?.length && other.parentIds?.some((p) => h.parentIds?.includes(p))),
      );
      if (candidate && rng() < 0.08 * stepHours) {
        h.partnerId = candidate.id;
        candidate.partnerId = h.id;
        const recA = archive.individuals[h.id];
        const recB = archive.individuals[candidate.id];
        if (recA && !recA.partnerIds.includes(candidate.id)) {
          archive.individuals[h.id] = { ...recA, partnerIds: [...recA.partnerIds, candidate.id] };
        }
        if (recB && !recB.partnerIds.includes(h.id)) {
          archive.individuals[candidate.id] = { ...recB, partnerIds: [...recB.partnerIds, h.id] };
        }
      }
    }

    // Operation 15 — Realistic Multi-Factor Mortality with HARD 120-Year Maximum Lifespan
    const livingRemaining = workingHomies.length - deceasedIds.size + newborns.length;
    const dayFrac = stepHours / 24;
    let mortalityCause: string | null = null;

    if (h.ageYears >= MAX_HOMIE_AGE_YEARS) {
      // Absolute biological ceiling: no Homie ever exceeds 120 years
      h.ageYears = MAX_HOMIE_AGE_YEARS;
      mortalityCause = `Natural passing at maximum lifespan (age ${MAX_HOMIE_AGE_YEARS})`;
    } else if (livingRemaining > 2) {
      if (h.needs.nutrition < 18 && h.needs.health < 25 && rng() < 0.09 * dayFrac) {
        mortalityCause = `Severe malnutrition and exhaustion at age ${Math.floor(h.ageYears)}`;
      } else if (
        (h.healthStatus === 'ill' || h.healthStatus === 'injured') &&
        h.needs.health < 28 &&
        rng() < 0.08 * dayFrac
      ) {
        mortalityCause = `${h.ailmentLabel ?? 'Untreated illness'} complications at age ${Math.floor(h.ageYears)}`;
      } else if (
        (h.coldComfortIndex ?? 70) < 22 &&
        localTempC < -4 &&
        h.needs.health < 40 &&
        rng() < 0.06 * dayFrac
      ) {
        mortalityCause = `Severe cold exposure at age ${Math.floor(h.ageYears)}`;
      } else if (h.ageYears >= h.phenotype.expectedLifespanYears) {
        const overYears = h.ageYears - h.phenotype.expectedLifespanYears;
        const healthBuffer = clamp((h.needs.health - 55) * 0.0008, -0.02, 0.025);
        const hazard = clamp((0.038 + overYears * 0.026 - healthBuffer) * dayFrac, 0.005, 0.95);
        if (rng() < hazard) {
          mortalityCause = `Natural age-related passing at age ${Math.floor(h.ageYears)}`;
        }
      } else if (h.ageYears >= 64 && h.needs.health < 48) {
        const frailHazard = clamp(0.015 * ((h.ageYears - 60) / 30) * dayFrac, 0, 0.12);
        if (rng() < frailHazard) {
          mortalityCause = `Declining elder health at age ${Math.floor(h.ageYears)}`;
        }
      }
    }

    if (mortalityCause) {
      deceasedIds.add(h.id);
      h.lifeStage = 'deceased';
      newlyDeceased.push({ homie: h, cause: mortalityCause, deathDate: currentCalDate });
      const rec = archive.individuals[h.id];
      if (rec) {
        archive.individuals[h.id] = {
          ...rec,
          alive: false,
          deathDay: simDay,
          deathDate: currentCalDate,
          ageAtDeathYears: Math.round(h.ageYears * 10) / 10,
          causeOfDeath: mortalityCause,
          lifetimeEarnings: h.economicProfile?.incomeTotal ?? rec.lifetimeEarnings ?? 0,
          lifetimeTaxesPaid: h.economicProfile?.taxesPaidTotal ?? rec.lifetimeTaxesPaid ?? 0,
          finalNetWorth: h.economicProfile?.netWorth ?? rec.finalNetWorth ?? 0,
          notableEvents: [
            ...rec.notableEvents.slice(-14),
            `Year ${currentCalDate.year} (${currentCalDate.season} ${currentCalDate.dayOfSeason}): ${mortalityCause}.`,
          ],
        };
      }
      archive.bloodlines = archive.bloodlines.map((b) =>
        b.id === h.bloodlineId ? { ...b, livingCount: Math.max(0, b.livingCount - 1) } : b,
      );
      archive.totalDeaths += 1;
      chronicleAdditions.push({
        id: `chr-death-${h.id}-${simDay}`,
        day: simDay,
        hour: Math.floor(simHour),
        season: currentCalDate.season,
        category: 'life',
        title: `Remembering ${h.royalTitle ? `${h.royalTitle} ` : ''}${h.name}`,
        detail: `${h.name} died (${mortalityCause}) on ${currentCalDate.formatted}. Their complete genealogy, family ties, and economic history remain permanently preserved.`,
        actors: [h.name],
      });
    }
  }

  // Rare autonomous Homie-Wildling hybrid study discovery check for high-trust Forest Stalkers
  if (wildlings.length > 0) {
    const trustedStalker = wildlings.find(
      (w) => w.speciesId === 'forest_stalker' && w.trustPlayer >= 75,
    );
    if (trustedStalker) {
      const stalkerCompat = matrix.find((m) => m.speciesId === 'forest_stalker');
      if (stalkerCompat && !stalkerCompat.knownToHomies) {
        const naturalist = workingHomies.find((h) => h.specialty === 'naturalist' || h.specialty === 'medic');
        if (naturalist) {
          matrix = studyWildlingHybridCompatibility(matrix, 'forest_stalker', naturalist.id);
        }
      }
    }
  }

  const survivingHomies = [
    ...workingHomies.filter((h) => !deceasedIds.has(h.id)),
    ...newborns,
  ];

  // Keep regional community member rosters synchronized
  const updatedRegions = regionalCommunities.map((reg) => ({
    ...reg,
    memberIds: survivingHomies.filter((h) => (h.regionId ?? 'reg-origin-01') === reg.id).map((h) => h.id),
  }));

  // Record population history snapshot every 5 sim-days or whenever births/deaths occur
  const lastSnap = archive.populationHistory[archive.populationHistory.length - 1];
  if (
    !lastSnap ||
    simDay - lastSnap.day >= 5 ||
    lastSnap.livingCount !== survivingHomies.length
  ) {
    archive.populationHistory = [
      ...archive.populationHistory.slice(-48),
      {
        day: simDay,
        livingCount: survivingHomies.length,
        birthsCumulative: archive.totalBirths,
        deathsCumulative: archive.totalDeaths,
        maxGeneration: archive.maxGeneration,
      },
    ];
  }

  return {
    homies: survivingHomies,
    regionalCommunities: updatedRegions,
    genealogyArchive: archive,
    hybridCompatibilityMatrix: matrix,
    chronicleAdditions,
    newlyBornIds,
    newlyDeceased,
  };
}
