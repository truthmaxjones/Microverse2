import { SeededRNG } from '../procedural/noise';
import type { BiomeType } from '../types/game';
import type {
  BreedingCompatibilityCategory,
  FunctionalSpeciesId,
  GeneticAllelePair,
  RegionalClimateSample,
  SpeciesTraitTrendSnapshot,
  WildlingBodyFamily,
  WildlingCovering,
  WildlingGenome,
  WildlingIndividual,
  WildlingLifeStage,
  WildlingPersonality,
} from '../types/livingUniverse';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export interface AlleleLocusSpec {
  locus: string;
  dominantCode: string;
  dominantLabel: string;
  recessiveCode: string;
  recessiveLabel: string;
  /** Optional third allele enabling realistic multi-allele dominance hierarchies */
  altAlleleCode?: string;
  altAlleleLabel?: string;
  codominantLabel?: string;
}

export interface SpeciesGeneticSpec {
  speciesId: FunctionalSpeciesId;
  speciesName: string;
  bodyFamily: WildlingBodyFamily;
  covering: WildlingCovering;
  reproductiveMode:
    | 'live_birth'
    | 'canopy_clutch'
    | 'aquatic_spawn'
    | 'wetland_clutch'
    | 'sun_warmed_clutch'
    | 'metamorphic_brood';
  juvenileMaxDays: number;
  elderMinDays: number;
  palettes: Array<{ primary: string; secondary: string; accent: string; eye: string }>;
  alleleLoci: AlleleLocusSpec[];
  namePool: string[];
}

export const SPECIES_GENETIC_SPECS: Record<FunctionalSpeciesId, SpeciesGeneticSpec> = {
  forest_stalker: {
    speciesId: 'forest_stalker',
    speciesName: 'Forest Stalker',
    bodyFamily: 'mammalian',
    covering: 'fur',
    reproductiveMode: 'live_birth',
    juvenileMaxDays: 22,
    elderMinDays: 145,
    palettes: [
      { primary: '#6f4b32', secondary: '#a57c55', accent: '#e3b256', eye: '#f4c752' },
      { primary: '#56473b', secondary: '#8b7765', accent: '#d9a44b', eye: '#72dc96' },
      { primary: '#834b31', secondary: '#be8359', accent: '#f0c56b', eye: '#f2b84b' },
      { primary: '#49514a', secondary: '#7f8c7c', accent: '#c9d49d', eye: '#8be0b8' },
      { primary: '#684237', secondary: '#9a6b58', accent: '#dfad64', eye: '#f7cf6c' },
    ],
    alleleLoci: [
      {
        locus: 'Coat Pattern',
        dominantCode: 'G',
        dominantLabel: 'Golden Dorsal Markings',
        altAlleleCode: 'Gs',
        altAlleleLabel: 'Russet-Stripe Woodland Coat',
        recessiveCode: 'g',
        recessiveLabel: 'Shadow-Brindle Camouflage',
      },
      {
        locus: 'Stride Musculature',
        dominantCode: 'S',
        dominantLabel: 'Lithe Ambush Sprinter',
        recessiveCode: 's',
        recessiveLabel: 'Heavy Endurance Tracker',
        codominantLabel: 'Balanced Pack Stalker',
      },
      {
        locus: 'Tapetum Optics',
        dominantCode: 'N',
        dominantLabel: 'High-Gain Twilight Vision',
        recessiveCode: 'n',
        recessiveLabel: 'Daylight Acuity',
      },
    ],
    namePool: ['Kael', 'Vira', 'Toren', 'Nyx', 'Sable', 'Bramble', 'Riven', 'Oakhart', 'Marrow', 'Larkspur', 'Thorn'],
  },
  prismwing: {
    speciesId: 'prismwing',
    speciesName: 'Prismwing',
    bodyFamily: 'avian',
    covering: 'feathers',
    reproductiveMode: 'canopy_clutch',
    juvenileMaxDays: 16,
    elderMinDays: 110,
    palettes: [
      { primary: '#1f8a70', secondary: '#6de3d0', accent: '#f3d37a', eye: '#ffd966' },
      { primary: '#1a6e82', secondary: '#76e8e0', accent: '#e7f5a3', eye: '#7af0ff' },
      { primary: '#2d936c', secondary: '#8cf2c5', accent: '#f2b866', eye: '#ffe07d' },
      { primary: '#255f85', secondary: '#7bd1f5', accent: '#98f5d1', eye: '#ffd166' },
      { primary: '#238268', secondary: '#9ce6d4', accent: '#e4c2ff', eye: '#fff08c' },
    ],
    alleleLoci: [
      {
        locus: 'Plumage Iridescence',
        dominantCode: 'P',
        dominantLabel: 'Opal-Emerald Sheen',
        altAlleleCode: 'Pa',
        altAlleleLabel: 'Azure-Gold Canopy Sheen',
        recessiveCode: 'p',
        recessiveLabel: 'Canopy-Jade Matte',
      },
      {
        locus: 'Wing Aspect Ratio',
        dominantCode: 'W',
        dominantLabel: 'Broad Thermal Glider',
        recessiveCode: 'w',
        recessiveLabel: 'Agile Canopy Flapper',
        codominantLabel: 'Versatile Soarer',
      },
      {
        locus: 'Crown Crest',
        dominantCode: 'C',
        dominantLabel: 'Radiant Plume Crest',
        recessiveCode: 'c',
        recessiveLabel: 'Streamlined Crown',
      },
    ],
    namePool: ['Aurelia', 'Zephyr', 'Opalis', 'Sylph', 'Vesper', 'Calyx', 'Iridia', 'Plume', 'Solis', 'Beryl', 'Lumen'],
  },
  opalfin: {
    speciesId: 'opalfin',
    speciesName: 'Opalfin',
    bodyFamily: 'aquatic',
    covering: 'scales',
    reproductiveMode: 'aquatic_spawn',
    juvenileMaxDays: 14,
    elderMinDays: 120,
    palettes: [
      { primary: '#1d6f9e', secondary: '#79e4f2', accent: '#c9f9ff', eye: '#ffde7d' },
      { primary: '#17878f', secondary: '#8cf0df', accent: '#e3f9c6', eye: '#ffd166' },
      { primary: '#24589c', secondary: '#78c2ff', accent: '#b7f5f0', eye: '#ffe699' },
      { primary: '#1d7d8a', secondary: '#68d8e8', accent: '#f5d491', eye: '#9ef5ff' },
      { primary: '#266894', secondary: '#98e9f7', accent: '#d8c8ff', eye: '#ffd97a' },
    ],
    alleleLoci: [
      {
        locus: 'Scale Iridescence',
        dominantCode: 'I',
        dominantLabel: 'Prismatic Opal Scales',
        altAlleleCode: 'Ic',
        altAlleleLabel: 'Coral-Mist Reef Shimmer',
        recessiveCode: 'i',
        recessiveLabel: 'Deep Pelagic Silver',
      },
      {
        locus: 'Caudal Fin Sweep',
        dominantCode: 'F',
        dominantLabel: 'Ribboned Veil Fins',
        recessiveCode: 'f',
        recessiveLabel: 'High-Thrust Lunate Tail',
        codominantLabel: 'Balanced Reef Swimmer',
      },
      {
        locus: 'Thermal Gill Tolerance',
        dominantCode: 'T',
        dominantLabel: 'Wide-Current Adapted',
        recessiveCode: 't',
        recessiveLabel: 'Warm-Shelf Specialist',
      },
    ],
    namePool: ['Neris', 'Corallia', 'Thalassa', 'Mirel', 'Pelagia', 'Riptide', 'Caspian', 'Siren', 'Ondine', 'Koral', 'Brine'],
  },
  dewhopper: {
    speciesId: 'dewhopper',
    speciesName: 'Dewhopper',
    bodyFamily: 'amphibious',
    covering: 'membrane',
    reproductiveMode: 'wetland_clutch',
    juvenileMaxDays: 12,
    elderMinDays: 95,
    palettes: [
      { primary: '#38855b', secondary: '#7fd19a', accent: '#62f2e8', eye: '#f7c948' },
      { primary: '#2f7a6c', secondary: '#6ec4b0', accent: '#98f576', eye: '#ffd15c' },
      { primary: '#498249', secondary: '#99cf7e', accent: '#75f0d1', eye: '#ffba42' },
      { primary: '#316e73', secondary: '#7ac2c4', accent: '#a8f79c', eye: '#ffe066' },
      { primary: '#447a52', secondary: '#89c48d', accent: '#66e6ff', eye: '#f5c242' },
    ],
    alleleLoci: [
      {
        locus: 'Dermal Bioluminescence',
        dominantCode: 'B',
        dominantLabel: 'Luminous Dew Nodes',
        altAlleleCode: 'Bt',
        altAlleleLabel: 'Turquoise Mist Speckles',
        recessiveCode: 'b',
        recessiveLabel: 'Moss-Mottled Camouflage',
      },
      {
        locus: 'Hind-Limb Tendons',
        dominantCode: 'L',
        dominantLabel: 'Spring-Loaded Leaper',
        recessiveCode: 'l',
        recessiveLabel: 'Webbed Marsh Swimmer',
        codominantLabel: 'Dual-Terrain Bounder',
      },
      {
        locus: 'Dermal Moisture Retention',
        dominantCode: 'M',
        dominantLabel: 'Resilient Hydro-Membrane',
        recessiveCode: 'm',
        recessiveLabel: 'High-Humidity Dependent',
      },
    ],
    namePool: ['Pip', 'Mossi', 'Rivulet', 'Fenn', 'Lichen', 'Bogs', 'Dewdrop', 'Sedge', 'Reed', 'Puddle', 'Mire'],
  },
  emerald_runner: {
    speciesId: 'emerald_runner',
    speciesName: 'Emerald Runner',
    bodyFamily: 'reptilian',
    covering: 'scales',
    reproductiveMode: 'sun_warmed_clutch',
    juvenileMaxDays: 15,
    elderMinDays: 118,
    palettes: [
      { primary: '#1f8a4c', secondary: '#76d97e', accent: '#f2c84b', eye: '#ffbc42' },
      { primary: '#267858', secondary: '#67c7a2', accent: '#d9b54a', eye: '#ffd166' },
      { primary: '#3a8c3c', secondary: '#9be06c', accent: '#e89f43', eye: '#ffb703' },
      { primary: '#1d6e5e', secondary: '#59bfa9', accent: '#f4d35e', eye: '#ffe066' },
      { primary: '#2f7a42', secondary: '#8bd173', accent: '#e08e45', eye: '#f4a261' },
    ],
    alleleLoci: [
      {
        locus: 'Dorsal Scale Pigment',
        dominantCode: 'E',
        dominantLabel: 'Viridian Sun-Crest Scales',
        altAlleleCode: 'Ea',
        altAlleleLabel: 'Amber-Banded Canopy Scales',
        recessiveCode: 'e',
        recessiveLabel: 'Olive Bark Camouflage',
      },
      {
        locus: 'Toe Lamellae Grip',
        dominantCode: 'K',
        dominantLabel: 'High-Friction Cliff Climber',
        recessiveCode: 'k',
        recessiveLabel: 'Open-Ground Dash Sprinter',
        codominantLabel: 'All-Terrain Arboreal Runner',
      },
      {
        locus: 'Ectotherm Solar Absorption',
        dominantCode: 'H',
        dominantLabel: 'Rapid Solar Warm-Up',
        recessiveCode: 'h',
        recessiveLabel: 'Shade-Tolerant Slow Metabolism',
      },
    ],
    namePool: ['Vex', 'Sola', 'Skink', 'Jade', 'Scurry', 'Bask', 'Tali', 'Fern', 'Kip', 'Ledge', 'Cinder'],
  },
  obsidian_shellback: {
    speciesId: 'obsidian_shellback',
    speciesName: 'Obsidian Shellback',
    bodyFamily: 'reptilian',
    covering: 'scales',
    reproductiveMode: 'sun_warmed_clutch',
    juvenileMaxDays: 26,
    elderMinDays: 185,
    palettes: [
      { primary: '#2c3038', secondary: '#555c68', accent: '#d48c46', eye: '#f2a65a' },
      { primary: '#252b2e', secondary: '#4d5b5e', accent: '#c9a252', eye: '#e9c46a' },
      { primary: '#363230', secondary: '#6b6058', accent: '#d97a41', eye: '#f4a261' },
      { primary: '#242733', secondary: '#4b5269', accent: '#8db596', eye: '#ffd166' },
      { primary: '#2f2d2a', secondary: '#5c574f', accent: '#e09f3e', eye: '#ffb703' },
    ],
    alleleLoci: [
      {
        locus: 'Carapace Mineralization',
        dominantCode: 'O',
        dominantLabel: 'Volcanic Basalt Scutes',
        altAlleleCode: 'Om',
        altAlleleLabel: 'Moss-Veined Granite Dome',
        recessiveCode: 'o',
        recessiveLabel: 'Lightweight Horned Plates',
      },
      {
        locus: 'Limb Architecture',
        dominantCode: 'A',
        dominantLabel: 'Pillar-Brace Fortress Stance',
        recessiveCode: 'a',
        recessiveLabel: 'Long-Range Highland Strider',
        codominantLabel: 'Balanced Armored Grazer',
      },
      {
        locus: 'Thermal Shell Retention',
        dominantCode: 'R',
        dominantLabel: 'Deep Heat-Sink Carapace',
        recessiveCode: 'r',
        recessiveLabel: 'Ventilated Ridge Scutes',
      },
    ],
    namePool: ['Basalt', 'Cairn', 'Tufa', 'Onyx', 'Slate', 'Bolder', 'Crag', 'Pumice', 'Anvil', 'Flint', 'Krag'],
  },
  jewelback: {
    speciesId: 'jewelback',
    speciesName: 'Jewelback',
    bodyFamily: 'insectoid',
    covering: 'chitin',
    reproductiveMode: 'metamorphic_brood',
    juvenileMaxDays: 10,
    elderMinDays: 78,
    palettes: [
      { primary: '#1b6d6b', secondary: '#34b399', accent: '#e8b948', eye: '#1a1a1d' },
      { primary: '#24528a', secondary: '#4da6d6', accent: '#7ce8c3', eye: '#1e1b24' },
      { primary: '#2d7a4a', secondary: '#69c97a', accent: '#f2c14e', eye: '#1b1d1c' },
      { primary: '#493d82', secondary: '#6c8cd5', accent: '#56e3b8', eye: '#1a1826' },
      { primary: '#1f5e73', secondary: '#45b8a8', accent: '#d99b43', eye: '#181c1f' },
    ],
    alleleLoci: [
      {
        locus: 'Elytra Structural Color',
        dominantCode: 'J',
        dominantLabel: 'Emerald-Gold Interference Sheen',
        altAlleleCode: 'Js',
        altAlleleLabel: 'Sapphire-Teal Prism Shell',
        recessiveCode: 'j',
        recessiveLabel: 'Bronze-Bark Forest Chitin',
      },
      {
        locus: 'Mandible Morphology',
        dominantCode: 'D',
        dominantLabel: 'Timber-Boring Detritivore Jaws',
        recessiveCode: 'd',
        recessiveLabel: 'Pollen-Brush Nectar Mandibles',
        codominantLabel: 'Dual Decomposer-Pollinator',
      },
      {
        locus: 'Hexapod Tarsal Claws',
        dominantCode: 'X',
        dominantLabel: 'Bark-Locking Tripod Grip',
        recessiveCode: 'x',
        recessiveLabel: 'Leaf-Litter Runner',
      },
    ],
    namePool: ['Scarab', 'Luster', 'Chitin', 'Gild', 'Beryl', 'Tarsus', 'Pebble', 'Gleam', 'Nectar', 'Spore', 'Moss'],
  },
  glimmerdart: {
    speciesId: 'glimmerdart',
    speciesName: 'Glimmerdart',
    bodyFamily: 'insectoid',
    covering: 'chitin',
    reproductiveMode: 'metamorphic_brood',
    juvenileMaxDays: 9,
    elderMinDays: 68,
    palettes: [
      { primary: '#1b85a6', secondary: '#6ee7f5', accent: '#f5d76e', eye: '#4ce0b3' },
      { primary: '#289476', secondary: '#80f5cf', accent: '#a3e4ff', eye: '#ffd166' },
      { primary: '#3968b0', secondary: '#8cb8ff', accent: '#75f5d9', eye: '#80ffdb' },
      { primary: '#23828f', secondary: '#7ae8e8', accent: '#d9f781', eye: '#ffde7d' },
      { primary: '#2b7d94', secondary: '#9ce6f2', accent: '#c9b3ff', eye: '#72efdd' },
    ],
    alleleLoci: [
      {
        locus: 'Wing Venation Iridescence',
        dominantCode: 'V',
        dominantLabel: 'Prismatic Glass-Vein Wings',
        altAlleleCode: 'Vg',
        altAlleleLabel: 'Sun-Gold Amber Membrane',
        recessiveCode: 'v',
        recessiveLabel: 'Clear Mist-Veil Wings',
      },
      {
        locus: 'Thoracic Flight Muscles',
        dominantCode: 'Q',
        dominantLabel: 'High-Frequency Hover Interceptor',
        recessiveCode: 'q',
        recessiveLabel: 'Long-Glide Wetland Patroller',
        codominantLabel: 'Agile Dart-and-Hover Hunter',
      },
      {
        locus: 'Compound Optic Facets',
        dominantCode: 'U',
        dominantLabel: 'Panoramic Motion Tracking',
        recessiveCode: 'u',
        recessiveLabel: 'Twilight Marsh Sensitivity',
      },
    ],
    namePool: ['Zing', 'Darter', 'Prism', 'Skim', 'Shimmer', 'Reedwing', 'Gossamer', 'Flash', 'Spindle', 'Glint', 'Mote'],
  },
};

export const SPECIES_PREFIX_MAP: Record<FunctionalSpeciesId, string> = {
  forest_stalker: 'FS',
  prismwing: 'PW',
  opalfin: 'OF',
  dewhopper: 'DH',
  emerald_runner: 'ER',
  obsidian_shellback: 'OS',
  jewelback: 'JB',
  glimmerdart: 'GD',
};

export function computeLifeStage(speciesId: FunctionalSpeciesId, ageDays: number): WildlingLifeStage {
  const spec = SPECIES_GENETIC_SPECS[speciesId];
  if (ageDays < spec.juvenileMaxDays) return 'juvenile';
  if (ageDays >= spec.elderMinDays) return 'elder';
  return 'adult';
}

function expressAllelePair(
  specLocus: AlleleLocusSpec,
  alleleA: string,
  alleleB: string,
): GeneticAllelePair {
  const isADom = alleleA === specLocus.dominantCode;
  const isBDom = alleleB === specLocus.dominantCode;
  const isAAlt = Boolean(specLocus.altAlleleCode && alleleA === specLocus.altAlleleCode);
  const isBAlt = Boolean(specLocus.altAlleleCode && alleleB === specLocus.altAlleleCode);

  if (isADom && isBDom) {
    return {
      locus: specLocus.locus,
      alleleA,
      alleleB,
      dominantAllele: specLocus.dominantCode,
      expressedPhenotype: specLocus.dominantLabel,
      dominance: 'dominant',
    };
  }
  if ((isADom && isBAlt) || (isBDom && isAAlt)) {
    return {
      locus: specLocus.locus,
      alleleA,
      alleleB,
      dominantAllele: specLocus.dominantCode,
      expressedPhenotype: `${specLocus.dominantLabel} × ${specLocus.altAlleleLabel}`,
      dominance: 'codominant',
    };
  }
  if (isAAlt || isBAlt) {
    return {
      locus: specLocus.locus,
      alleleA,
      alleleB,
      dominantAllele: specLocus.altAlleleCode ?? specLocus.dominantCode,
      expressedPhenotype: specLocus.altAlleleLabel ?? specLocus.dominantLabel,
      dominance: isAAlt && isBAlt ? 'dominant' : 'codominant',
    };
  }
  if (!isADom && !isBDom) {
    return {
      locus: specLocus.locus,
      alleleA,
      alleleB,
      dominantAllele: specLocus.dominantCode,
      expressedPhenotype: specLocus.recessiveLabel,
      dominance: 'recessive',
    };
  }
  if (specLocus.codominantLabel) {
    return {
      locus: specLocus.locus,
      alleleA,
      alleleB,
      dominantAllele: specLocus.dominantCode,
      expressedPhenotype: specLocus.codominantLabel,
      dominance: 'codominant',
    };
  }
  return {
    locus: specLocus.locus,
    alleleA,
    alleleB,
    dominantAllele: specLocus.dominantCode,
    expressedPhenotype: specLocus.dominantLabel,
    dominance: 'dominant',
  };
}

function summarizeTradeoffs(
  speciesId: FunctionalSpeciesId,
  genome: Pick<
    WildlingGenome,
    | 'bodyMass'
    | 'wingspan'
    | 'wingStrength'
    | 'finSpan'
    | 'hydroSlimness'
    | 'hindLegPower'
    | 'bioluminescence'
    | 'muscleMass'
    | 'armorThickness'
    | 'climbingGrip'
    | 'inbreedingCoeff'
    | 'isRareCross'
  >,
): string {
  const inbreedingNote =
    (genome.inbreedingCoeff ?? 0) >= 0.2
      ? ' Elevated relatedness lowers disease resilience and stamina.'
      : genome.isRareCross
        ? ' Rare close-lineage cross carries lower fertility and higher metabolic cost.'
        : '';

  if (speciesId === 'prismwing') {
    if (genome.wingspan > 1.12 && genome.bodyMass < 1.04) {
      return `Broad wings & light frame maximize thermal gliding, with modest takeoff burst speed.${inbreedingNote}`;
    }
    if (genome.wingStrength > 1.1) {
      return `High wing-muscle power enables rapid canopy takeoff at elevated flight energy cost.${inbreedingNote}`;
    }
    return `Balanced wing loading supports nimble forest perching and steady ridge gliding.${inbreedingNote}`;
  }
  if (speciesId === 'opalfin') {
    if (genome.hydroSlimness > 1.1) {
      return `Streamlined pelagic hull excels at predator evasion with lower cold-water fat reserve.${inbreedingNote}`;
    }
    if (genome.finSpan > 1.12) {
      return `Expanded translucent fins improve maneuvering in reefs while increasing drag in surges.${inbreedingNote}`;
    }
    return `Balanced scale armor and fin sweep support open-water schooling and steady foraging.${inbreedingNote}`;
  }
  if (speciesId === 'dewhopper') {
    if (genome.hindLegPower > 1.12) {
      return `Powerful hind tendons enable explosive shoreline leaps at higher hydration burn.${inbreedingNote}`;
    }
    if (genome.bioluminescence > 0.62) {
      return `Vibrant twilight bioluminescence strengthens mate signaling but demands cautious hiding.${inbreedingNote}`;
    }
    return `Moisture-retentive membrane trades peak leap range for resilient shoreline endurance.${inbreedingNote}`;
  }
  if (speciesId === 'emerald_runner') {
    if ((genome.climbingGrip ?? 1) > 1.12) {
      return `Specialized toe lamellae excel on sheer rock and tree bark, trading a bit of flat-ground endurance.${inbreedingNote}`;
    }
    if (genome.bodyMass < 0.94) {
      return `Ultra-lean ectotherm frame warms up quickly in morning sun and darts rapidly, but chills faster at night.${inbreedingNote}`;
    }
    return `Agile basking reptile balancing vertical climbing grip, insect sprint speed, and solar thermoregulation.${inbreedingNote}`;
  }
  if (speciesId === 'obsidian_shellback') {
    if ((genome.armorThickness ?? 1) > 1.15) {
      return `Heavy basalt-mineralized scutes strongly deter predators, at the cost of slower travel and higher food demand.${inbreedingNote}`;
    }
    return `Domed volcanic carapace balances defensive brace resilience against steady rocky-highland foraging pace.${inbreedingNote}`;
  }
  if (speciesId === 'jewelback') {
    if ((genome.armorThickness ?? 0.9) > 1.05) {
      return `Thick iridescent elytra resist dry spells and nipping predators while keeping terrestrial speed modest.${inbreedingNote}`;
    }
    return `Six-legged tripod chassis excels at log climbing, detritus breakdown, and blossom pollen transfer.${inbreedingNote}`;
  }
  if (speciesId === 'glimmerdart') {
    if (genome.wingStrength > 1.1) {
      return `High-frequency four-wing hover muscles enable razor-sharp midair turns at rapid flight stamina burn.${inbreedingNote}`;
    }
    return `Slender four-winged interceptor trades armor for agile wetland darting and frequent perch recovery.${inbreedingNote}`;
  }
  if (genome.bodyMass > 1.12) {
    return `Dense musculature strengthens hunting and cold tolerance with higher daily caloric need.${inbreedingNote}`;
  }
  if (genome.muscleMass < 0.92) {
    return `Lean stalking frame lowers hunger burn and boosts agility at reduced thermal insulation.${inbreedingNote}`;
  }
  return `Balanced stride musculature supports pack tracking, stealth, and multi-biome endurance.${inbreedingNote}`;
}

export function generateSpeciesGenome(
  speciesId: FunctionalSpeciesId,
  seed: string,
  index: number,
  generation = 1,
  parentIds: [string, string] | null = null,
): WildlingGenome {
  const spec = SPECIES_GENETIC_SPECS[speciesId];
  const rng = new SeededRNG(`${seed}-genome-${speciesId}-g${generation}-${index}`);
  const palette = spec.palettes[Math.floor(rng.next() * spec.palettes.length)];

  const alleles: GeneticAllelePair[] = spec.alleleLoci.map((locus) => {
    const pickAllele = () => {
      const r = rng.next();
      if (locus.altAlleleCode) {
        if (r < 0.44) return locus.dominantCode;
        if (r < 0.72) return locus.altAlleleCode;
        return locus.recessiveCode;
      }
      return r < 0.54 ? locus.dominantCode : locus.recessiveCode;
    };
    return expressAllelePair(locus, pickAllele(), pickAllele());
  });

  const bodyScale = round2(rng.range(0.84, 1.2));
  const bodyLength = round2(rng.range(0.88, 1.2));
  const legLength = round2(rng.range(0.86, 1.2));
  const tailLength = round2(
    speciesId === 'emerald_runner' ? rng.range(1.02, 1.35) : rng.range(0.82, 1.28),
  );
  const earSize = round2(rng.range(0.84, 1.24));
  const muscleMass = round2(
    speciesId === 'obsidian_shellback' ? rng.range(0.96, 1.28) : rng.range(0.8, 1.22),
  );
  const clawProminence = round2(rng.range(0.7, 1.24));

  const wingspan =
    speciesId === 'prismwing' || speciesId === 'glimmerdart'
      ? round2(rng.range(0.88, 1.32) + (alleles[1]?.dominance === 'dominant' ? 0.06 : 0))
      : 1.0;
  const wingArea =
    speciesId === 'prismwing' || speciesId === 'glimmerdart'
      ? round2(clamp(wingspan * rng.range(0.92, 1.08), 0.78, 1.34))
      : 1.0;
  const wingStrength =
    speciesId === 'prismwing' || speciesId === 'glimmerdart' ? round2(rng.range(0.82, 1.26)) : 1.0;
  const crestProminence =
    speciesId === 'prismwing' || speciesId === 'emerald_runner'
      ? round2(alleles[2]?.dominance === 'dominant' ? rng.range(1.02, 1.35) : rng.range(0.74, 0.98))
      : 1.0;

  const finSpan =
    speciesId === 'opalfin'
      ? round2(alleles[1]?.dominance === 'dominant' ? rng.range(1.04, 1.34) : rng.range(0.82, 1.12))
      : 1.0;
  const hydroSlimness = speciesId === 'opalfin' ? round2(rng.range(0.86, 1.24)) : 1.0;

  const hindLegPower =
    speciesId === 'dewhopper'
      ? round2(alleles[1]?.dominance === 'dominant' ? rng.range(1.06, 1.34) : rng.range(0.84, 1.12))
      : 1.0;
  const bioluminescence =
    speciesId === 'dewhopper'
      ? round2(alleles[0]?.dominance === 'dominant' ? rng.range(0.55, 0.95) : rng.range(0.12, 0.42))
      : speciesId === 'opalfin' || speciesId === 'glimmerdart'
        ? round2(alleles[0]?.dominance === 'dominant' ? rng.range(0.35, 0.72) : rng.range(0.12, 0.34))
        : 0.0;

  const armorThickness =
    speciesId === 'obsidian_shellback'
      ? round2(alleles[0]?.dominance === 'dominant' ? rng.range(1.08, 1.38) : rng.range(0.86, 1.14))
      : speciesId === 'jewelback'
        ? round2(rng.range(0.78, 1.18))
        : 0.25;

  const climbingGrip =
    speciesId === 'emerald_runner'
      ? round2(alleles[1]?.dominance === 'dominant' ? rng.range(1.06, 1.36) : rng.range(0.84, 1.14))
      : speciesId === 'jewelback'
        ? round2(rng.range(0.88, 1.24))
        : 0.65;

  const iridescence =
    speciesId === 'jewelback' || speciesId === 'glimmerdart'
      ? round2(alleles[0]?.dominance === 'dominant' ? rng.range(0.68, 0.98) : rng.range(0.38, 0.72))
      : speciesId === 'emerald_runner' || speciesId === 'prismwing'
        ? round2(rng.range(0.45, 0.82))
        : 0.25;

  const antennaLength =
    speciesId === 'jewelback' || speciesId === 'glimmerdart' ? round2(rng.range(0.82, 1.28)) : 0.7;

  const bodyMass = round2(
    clamp(
      bodyScale * 0.58 +
        muscleMass * 0.34 +
        (speciesId === 'obsidian_shellback' ? armorThickness * 0.14 : 0),
      0.76,
      1.36,
    ),
  );
  const hasGoldenMarkings = alleles[0]?.dominance === 'dominant';

  const massAgilityPenalty = Math.round((bodyMass - 1.0) * 18);
  const massColdBonus = Math.round((bodyMass - 1.0) * 20);
  const armorSpeedPenalty =
    speciesId === 'obsidian_shellback' ? Math.round((armorThickness - 0.85) * 28) : 0;

  const traits = {
    tracking: Math.round(
      clamp(
        rng.range(
          speciesId === 'forest_stalker' || speciesId === 'glimmerdart' ? 68 : 44,
          speciesId === 'obsidian_shellback' ? 76 : 96,
        ),
        20,
        99,
      ),
    ),
    olfaction: Math.round(
      clamp(rng.range(speciesId === 'forest_stalker' || speciesId === 'jewelback' ? 66 : 46, 95), 20, 99),
    ),
    nightVision: Math.round(
      clamp(
        rng.range(50, 90) +
          (speciesId === 'forest_stalker' && alleles[2]?.dominance === 'dominant' ? 8 : 0),
        20,
        99,
      ),
    ),
    agility: Math.round(
      clamp(
        rng.range(
          speciesId === 'obsidian_shellback' ? 36 : speciesId === 'emerald_runner' || speciesId === 'glimmerdart' ? 72 : 60,
          speciesId === 'obsidian_shellback' ? 62 : 96,
        ) -
          massAgilityPenalty -
          armorSpeedPenalty +
          (speciesId === 'prismwing' ? 6 : speciesId === 'dewhopper' ? Math.round((hindLegPower - 1) * 18) : 0),
        22,
        99,
      ),
    ),
    coldTolerance: Math.round(
      clamp(
        rng.range(
          speciesId === 'dewhopper' || speciesId === 'emerald_runner' ? 34 : 50,
          speciesId === 'emerald_runner' ? 68 : 90,
        ) + massColdBonus,
        20,
        99,
      ),
    ),
    socialRecognition: Math.round(
      clamp(rng.range(speciesId === 'opalfin' || speciesId === 'prismwing' ? 62 : 48, 94), 25, 99),
    ),
    endurance: Math.round(
      clamp(
        rng.range(speciesId === 'obsidian_shellback' ? 68 : 52, 94) +
          (wingStrength - 1) * 14 +
          (speciesId === 'obsidian_shellback' ? Math.round((armorThickness - 1) * 16) : 0),
        25,
        99,
      ),
    ),
    sensoryAcuity: Math.round(
      clamp(rng.range(speciesId === 'glimmerdart' || speciesId === 'emerald_runner' ? 68 : 56, 96), 25, 99),
    ),
    heatTolerance: Math.round(
      clamp(
        rng.range(
          speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback' ? 66 : 48,
          speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback' ? 96 : 88,
        ) - Math.round((bodyMass - 1.0) * 10),
        20,
        99,
      ),
    ),
    moistureEfficiency: Math.round(
      clamp(
        rng.range(
          speciesId === 'emerald_runner' || speciesId === 'obsidian_shellback' || speciesId === 'jewelback'
            ? 64
            : speciesId === 'dewhopper'
              ? 52
              : 58,
          95,
        ) + (speciesId === 'dewhopper' && alleles[2]?.dominance === 'dominant' ? 12 : 0),
        25,
        99,
      ),
    ),
    diseaseResistance: Math.round(clamp(rng.range(56, 94), 25, 99)),
  };

  const genomeId = `GEN-${SPECIES_PREFIX_MAP[speciesId]}-${generation}-${100 + index}`;

  const partialGenome = {
    bodyMass,
    wingspan,
    wingStrength,
    finSpan,
    hydroSlimness,
    hindLegPower,
    bioluminescence,
    muscleMass,
    armorThickness,
    climbingGrip,
    inbreedingCoeff: 0,
    isRareCross: false,
  };

  return {
    genomeId,
    geneticSeed: Math.floor(rng.next() * 1_000_000),
    speciesId,
    bodyFamily: spec.bodyFamily,
    generation,
    parentIds,
    grandparentIds: [],
    lineageRootId: genomeId,
    inbreedingCoeff: 0,
    isRareCross: false,
    environmentalModulation: 'Wild founder acclimated to native Genesis habitat.',
    covering: spec.covering,
    bodyScale,
    bodyLength,
    legLength,
    tailLength,
    earSize,
    muscleMass,
    clawProminence,
    wingspan,
    wingArea,
    wingStrength,
    crestProminence,
    finSpan,
    hydroSlimness,
    hindLegPower,
    bioluminescence,
    armorThickness,
    climbingGrip,
    iridescence,
    antennaLength,
    bodyMass,
    primaryColorHex: palette.primary,
    secondaryColorHex: palette.secondary,
    accentColorHex: palette.accent,
    eyeColorHex: palette.eye,
    hasGoldenMarkings,
    traits,
    alleles,
    mutations: [],
    tradeoffSummary: summarizeTradeoffs(speciesId, partialGenome),
  };
}

/**
 * Closely related subfamily pairs that may exhibit rare, limited compatibility
 * with explicit fertility & viability tradeoffs (strictly within same biological family).
 */
const CLOSE_LINEAGE_PAIRS = new Set<string>([
  'emerald_runner:obsidian_shellback',
  'obsidian_shellback:emerald_runner',
  'jewelback:glimmerdart',
  'glimmerdart:jewelback',
]);

export function areCloselyRelatedSubfamilySpecies(
  a: FunctionalSpeciesId,
  b: FunctionalSpeciesId,
): boolean {
  if (a === b) return false;
  return CLOSE_LINEAGE_PAIRS.has(`${a}:${b}`);
}

/**
 * Estimates inbreeding coefficient F in [0, 0.5] from shared parents, grandparents, or lineage roots.
 */
export function estimatePairRelatedness(a: WildlingIndividual, b: WildlingIndividual): number {
  if (a.id === b.id) return 1.0;
  const parentsA = new Set(a.genome.parentIds ?? []);
  const parentsB = new Set(b.genome.parentIds ?? []);

  // Direct parent-offspring
  if (parentsA.has(b.id) || parentsB.has(a.id)) return 0.5;

  // Full or half siblings
  let sharedParents = 0;
  for (const pid of parentsA) {
    if (parentsB.has(pid)) sharedParents++;
  }
  if (sharedParents >= 2) return 0.35;
  if (sharedParents === 1) return 0.2;

  // Shared grandparents (cousins)
  const gpA = new Set(a.genome.grandparentIds ?? []);
  const gpB = new Set(b.genome.grandparentIds ?? []);
  let sharedGP = 0;
  for (const gid of gpA) {
    if (gpB.has(gid)) sharedGP++;
  }
  if (sharedGP > 0) return round2(Math.min(0.18, sharedGP * 0.075));

  // Shared distant lineage root across later generations
  if (
    a.genome.lineageRootId &&
    b.genome.lineageRootId &&
    a.genome.lineageRootId === b.genome.lineageRootId &&
    a.genome.generation > 1 &&
    b.genome.generation > 1
  ) {
    return 0.08;
  }

  return 0;
}

export interface BreedingCompatibilityAssessment {
  compatible: boolean;
  category: BreedingCompatibilityCategory;
  fertilityModifier: number; // 0..1
  viabilityModifier: number; // 0..1
  inbreedingCoeff: number; // 0..1
  isRareCloseCross: boolean;
  reason: string;
}

/**
 * Biologically grounded compatibility evaluation across all 8 species & 6 families.
 * Enforces strict cross-family barriers and explicit fertility/viability tradeoffs for
 * related pairs or rare close-subfamily pairs.
 */
export function assessBreedingCompatibility(
  a: WildlingIndividual,
  b: WildlingIndividual,
): BreedingCompatibilityAssessment {
  if (!a || !b) {
    return {
      compatible: false,
      category: 'unknown',
      fertilityModifier: 0,
      viabilityModifier: 0,
      inbreedingCoeff: 0,
      isRareCloseCross: false,
      reason: 'Insufficient genetic sample data to determine compatibility.',
    };
  }
  if (a.id === b.id) {
    return {
      compatible: false,
      category: 'incompatible',
      fertilityModifier: 0,
      viabilityModifier: 0,
      inbreedingCoeff: 1,
      isRareCloseCross: false,
      reason: 'Cannot reproduce with self.',
    };
  }

  // Strict cross-family and unrelated species barriers
  if (a.speciesId !== b.speciesId) {
    if (areCloselyRelatedSubfamilySpecies(a.speciesId, b.speciesId)) {
      if (
        !a.reproduction.mature ||
        !b.reproduction.mature ||
        a.lifeStage === 'juvenile' ||
        b.lifeStage === 'juvenile'
      ) {
        return {
          compatible: false,
          category: 'incompatible',
          fertilityModifier: 0,
          viabilityModifier: 0,
          inbreedingCoeff: 0,
          isRareCloseCross: true,
          reason: `Close ${a.genome.bodyFamily} lineages require mature adults even for rare cross-compatibility.`,
        };
      }
      if (
        a.reproduction.cooldownHours > 0 ||
        b.reproduction.cooldownHours > 0 ||
        a.reproduction.gestationOrEggHours > 0 ||
        b.reproduction.gestationOrEggHours > 0 ||
        a.needs.health < 72 ||
        b.needs.health < 72 ||
        a.needs.energy < 60 ||
        b.needs.energy < 60
      ) {
        return {
          compatible: false,
          category: 'limited_rare_compatibility',
          fertilityModifier: 0.08,
          viabilityModifier: 0.62,
          inbreedingCoeff: 0,
          isRareCloseCross: true,
          reason: `Limited rare compatibility (${a.speciesName} × ${b.speciesName}): low natural fertility and reduced viability; both individuals need peak health & no cooldown.`,
        };
      }
      return {
        compatible: true,
        category: 'limited_rare_compatibility',
        fertilityModifier: 0.12,
        viabilityModifier: 0.65,
        inbreedingCoeff: 0,
        isRareCloseCross: true,
        reason: `Limited rare ${a.genome.bodyFamily} compatibility (${a.speciesName} × ${b.speciesName}): very low natural conception chance with reduced offspring fertility & stamina tradeoffs.`,
      };
    }

    return {
      compatible: false,
      category: 'incompatible',
      fertilityModifier: 0,
      viabilityModifier: 0,
      inbreedingCoeff: 0,
      isRareCloseCross: false,
      reason: `Biologically incompatible lineages (${a.speciesName} [${a.genome.bodyFamily}] vs ${b.speciesName} [${b.genome.bodyFamily}]).`,
    };
  }

  // Same species checks
  if (!a.reproduction.mature || !b.reproduction.mature || a.lifeStage === 'juvenile' || b.lifeStage === 'juvenile') {
    return {
      compatible: false,
      category: 'incompatible',
      fertilityModifier: 0,
      viabilityModifier: 0,
      inbreedingCoeff: estimatePairRelatedness(a, b),
      isRareCloseCross: false,
      reason: 'Both individuals must be biologically mature.',
    };
  }
  if (a.reproduction.cooldownHours > 0 || b.reproduction.cooldownHours > 0) {
    return {
      compatible: false,
      category: 'compatible_with_limitations',
      fertilityModifier: 0,
      viabilityModifier: 0.9,
      inbreedingCoeff: estimatePairRelatedness(a, b),
      isRareCloseCross: false,
      reason: 'Same species, but one individual is in reproductive recovery cooldown.',
    };
  }
  if (a.reproduction.gestationOrEggHours > 0 || b.reproduction.gestationOrEggHours > 0) {
    return {
      compatible: false,
      category: 'compatible_with_limitations',
      fertilityModifier: 0,
      viabilityModifier: 0.9,
      inbreedingCoeff: estimatePairRelatedness(a, b),
      isRareCloseCross: false,
      reason: 'One individual is already tending offspring or gestation.',
    };
  }
  if (a.needs.health < 58 || b.needs.health < 58 || a.needs.energy < 45 || b.needs.energy < 45) {
    return {
      compatible: false,
      category: 'compatible_with_limitations',
      fertilityModifier: 0.25,
      viabilityModifier: 0.72,
      inbreedingCoeff: estimatePairRelatedness(a, b),
      isRareCloseCross: false,
      reason: 'Insufficient health or energy reserves for reproduction.',
    };
  }

  const relatedness = estimatePairRelatedness(a, b);
  if (relatedness >= 0.45) {
    return {
      compatible: false,
      category: 'incompatible',
      fertilityModifier: 0,
      viabilityModifier: 0.45,
      inbreedingCoeff: relatedness,
      isRareCloseCross: false,
      reason: 'Direct parent-offspring mating avoided to prevent severe inbreeding depression.',
    };
  }

  const eitherElder = a.lifeStage === 'elder' || b.lifeStage === 'elder';
  const eitherRareCross = Boolean(a.genome.isRareCross || b.genome.isRareCross);
  if (relatedness >= 0.15 || eitherElder || eitherRareCross) {
    const fertility = round2(
      clamp(1.0 - relatedness * 1.1 - (eitherElder ? 0.28 : 0) - (eitherRareCross ? 0.45 : 0), 0.18, 0.75),
    );
    const viability = round2(clamp(1.0 - relatedness * 0.75 - (eitherRareCross ? 0.18 : 0), 0.55, 0.88));
    const why = eitherRareCross
      ? 'Rare-cross ancestry lowers fertility.'
      : relatedness >= 0.15
        ? `Shared ancestry (F=${relatedness.toFixed(2)}) risks mild inbreeding depression.`
        : 'Elder age reduces reproductive vigor.';
    return {
      compatible: true,
      category: 'compatible_with_limitations',
      fertilityModifier: fertility,
      viabilityModifier: viability,
      inbreedingCoeff: relatedness,
      isRareCloseCross: false,
      reason: `Compatible with limitations: ${why}`,
    };
  }

  return {
    compatible: true,
    category: 'fully_compatible',
    fertilityModifier: 1.0,
    viabilityModifier: 1.0,
    inbreedingCoeff: relatedness,
    isRareCloseCross: false,
    reason: `Fully compatible outbred ${a.speciesName} pair with strong genetic diversity.`,
  };
}

/**
 * Backward-compatible wrapper preserving Operation 3 signature while exposing Operation 4 details.
 */
export function checkReproductiveCompatibility(
  a: WildlingIndividual,
  b: WildlingIndividual,
): {
  compatible: boolean;
  reason: string;
  category: BreedingCompatibilityCategory;
  inbreedingCoeff: number;
  fertilityModifier: number;
} {
  const res = assessBreedingCompatibility(a, b);
  // Keep default autonomous check strict on same-species unless caller explicitly opts into rare cross
  if (a.speciesId !== b.speciesId) {
    return {
      compatible: false,
      reason: res.reason,
      category: res.category,
      inbreedingCoeff: res.inbreedingCoeff,
      fertilityModifier: res.fertilityModifier,
    };
  }
  return {
    compatible: res.compatible,
    reason: res.reason,
    category: res.category,
    inbreedingCoeff: res.inbreedingCoeff,
    fertilityModifier: res.fertilityModifier,
  };
}

/**
 * Recombine two compatible parent genomes using Mendelian allele segregation,
 * polygenic trait blending, inbreeding tradeoffs, bounded natural mutations,
 * grandparent lineage tracking, and environmental phenotypic plasticity.
 */
export function recombineSpeciesGenomes(
  parentA: WildlingIndividual,
  parentB: WildlingIndividual,
  rng: SeededRNG,
  offspringIndex: number,
  climate?: RegionalClimateSample,
): WildlingGenome {
  const isRareCloseCross =
    parentA.speciesId !== parentB.speciesId &&
    areCloselyRelatedSubfamilySpecies(parentA.speciesId, parentB.speciesId);

  if (parentA.speciesId !== parentB.speciesId && !isRareCloseCross) {
    throw new Error(
      `Biological barrier violated: cannot recombine ${parentA.speciesId} with ${parentB.speciesId}`,
    );
  }

  const speciesId = parentA.speciesId;
  const spec = SPECIES_GENETIC_SPECS[speciesId];
  const gA = parentA.genome;
  const gB = parentB.genome;
  const generation = Math.max(gA.generation, gB.generation) + 1;
  const inbreedingCoeff = estimatePairRelatedness(parentA, parentB);

  // Collect up to 4 unique grandparents
  const gpSet = new Set<string>();
  for (const id of gA.parentIds ?? []) gpSet.add(id);
  for (const id of gB.parentIds ?? []) gpSet.add(id);
  const grandparentIds = Array.from(gpSet).slice(0, 4);
  const lineageRootId = gA.lineageRootId ?? gA.genomeId;

  // 1. Mendelian segregation across multi-allele loci
  const alleles: GeneticAllelePair[] = spec.alleleLoci.map((locusSpec, i) => {
    const pairA = gA.alleles[i];
    const pairB = isRareCloseCross ? undefined : gB.alleles[i];
    const fromA = pairA
      ? rng.next() < 0.5
        ? pairA.alleleA
        : pairA.alleleB
      : locusSpec.dominantCode;
    const fromB = pairB
      ? rng.next() < 0.5
        ? pairB.alleleA
        : pairB.alleleB
      : locusSpec.altAlleleCode && rng.next() < 0.5
        ? locusSpec.altAlleleCode
        : locusSpec.recessiveCode;
    return expressAllelePair(locusSpec, fromA, fromB);
  });

  // 2. Polygenic continuous trait recombination with bounded variance
  const blend = (a: number, b: number, min: number, max: number, jitter = 0.05) =>
    round2(clamp((a + b) * 0.5 + rng.range(-jitter, jitter), min, max));

  // Inbreeding depression or rare-cross physiological cost (rarity != guaranteed strength!)
  const depressionPenalty =
    inbreedingCoeff >= 0.2 ? Math.round(inbreedingCoeff * 24) : isRareCloseCross ? 6 : 0;
  const outbredBonus = inbreedingCoeff === 0 && !isRareCloseCross ? 2 : 0;

  const blendStat = (a: number, b: number, envShift = 0) =>
    Math.round(clamp((a + b) * 0.5 + rng.range(-5, 5) + envShift - Math.round(depressionPenalty * 0.4), 20, 99));

  let bodyScale = blend(gA.bodyScale, gB.bodyScale, 0.78, 1.28);
  const bodyLength = blend(gA.bodyLength, gB.bodyLength, 0.82, 1.28);
  const legLength = blend(gA.legLength, gB.legLength, 0.8, 1.25);
  const tailLength = blend(gA.tailLength, gB.tailLength, 0.74, 1.36);
  const earSize = blend(gA.earSize, gB.earSize, 0.78, 1.32);
  let muscleMass = blend(gA.muscleMass, gB.muscleMass, 0.72, 1.3);
  const clawProminence = blend(gA.clawProminence, gB.clawProminence, 0.6, 1.3);

  let wingspan =
    speciesId === 'prismwing' || speciesId === 'glimmerdart'
      ? blend(gA.wingspan, gB.wingspan, 0.78, 1.36, 0.06)
      : 1.0;
  let wingArea =
    speciesId === 'prismwing' || speciesId === 'glimmerdart'
      ? blend(gA.wingArea, gB.wingArea, 0.76, 1.34, 0.05)
      : 1.0;
  const wingStrength =
    speciesId === 'prismwing' || speciesId === 'glimmerdart'
      ? blend(gA.wingStrength, gB.wingStrength, 0.76, 1.32, 0.05)
      : 1.0;
  const crestProminence =
    speciesId === 'prismwing' || speciesId === 'emerald_runner'
      ? blend(gA.crestProminence, gB.crestProminence, 0.72, 1.38, 0.06)
      : 1.0;
  let finSpan = speciesId === 'opalfin' ? blend(gA.finSpan, gB.finSpan, 0.78, 1.36, 0.06) : 1.0;
  const hydroSlimness = speciesId === 'opalfin' ? blend(gA.hydroSlimness, gB.hydroSlimness, 0.8, 1.28, 0.05) : 1.0;
  let hindLegPower = speciesId === 'dewhopper' ? blend(gA.hindLegPower, gB.hindLegPower, 0.8, 1.36, 0.06) : 1.0;
  let bioluminescence =
    speciesId === 'dewhopper' || speciesId === 'opalfin' || speciesId === 'glimmerdart'
      ? blend(gA.bioluminescence, gB.bioluminescence, 0.05, 0.98, 0.08)
      : 0.0;
  let armorThickness = blend(gA.armorThickness ?? 0.5, gB.armorThickness ?? 0.5, 0.2, 1.4, 0.06);
  let climbingGrip = blend(gA.climbingGrip ?? 0.7, gB.climbingGrip ?? 0.7, 0.5, 1.4, 0.06);
  const iridescence = blend(gA.iridescence ?? 0.4, gB.iridescence ?? 0.4, 0.2, 1.0, 0.06);
  const antennaLength = blend(gA.antennaLength ?? 0.8, gB.antennaLength ?? 0.8, 0.6, 1.38, 0.06);

  // 3. Environment-influenced phenotypic plasticity
  const coldEnvShift = climate && climate.effectiveTempC < 11 ? 5 : 0;
  const warmEnvShift = climate && climate.effectiveTempC > 24 ? 5 : 0;
  const dryEnvShift = climate && climate.effectiveMoisture < 0.42 ? 5 : 0;
  const moistEnvShift = climate && climate.effectiveMoisture > 0.68 ? 4 : 0;

  let environmentalModulation = 'Balanced temperate developmental expression.';
  if (coldEnvShift > 0) {
    environmentalModulation = 'Cool-climate acclimation (+Cold Tolerance, denser metabolic reserve).';
  } else if (warmEnvShift > 0) {
    environmentalModulation = 'Sun-warmed developmental expression (+Heat Tolerance, brisk ectotherm activity).';
  } else if (dryEnvShift > 0) {
    environmentalModulation = 'Arid-season water-conserving expression (+Moisture Efficiency).';
  } else if (moistEnvShift > 0) {
    environmentalModulation = 'Humid-habitat vigor (+Dermal/Chitin hydration resilience).';
  }

  // 4. Controlled spontaneous natural mutations (~20% chance; always balanced with real tradeoffs)
  const mutations: string[] = [];
  if (rng.next() < 0.2) {
    const roll = rng.next();
    if (speciesId === 'prismwing' && roll < 0.5) {
      wingspan = round2(clamp(wingspan + 0.08, 0.8, 1.36));
      wingArea = round2(clamp(wingArea + 0.06, 0.78, 1.34));
      mutations.push('Extended Thermal Pinions (+Glide, +Takeoff Cost)');
    } else if (speciesId === 'opalfin' && roll < 0.5) {
      finSpan = round2(clamp(finSpan + 0.08, 0.8, 1.36));
      mutations.push('Veil-Fin Iridescence (+Maneuver, +Current Drag)');
    } else if (speciesId === 'dewhopper' && roll < 0.5) {
      hindLegPower = round2(clamp(hindLegPower + 0.08, 0.82, 1.36));
      bioluminescence = round2(clamp(bioluminescence + 0.12, 0.1, 0.98));
      mutations.push('Luminous Spring Tendons (+Leap, +Hydration Burn)');
    } else if (speciesId === 'emerald_runner' && roll < 0.55) {
      climbingGrip = round2(clamp(climbingGrip + 0.1, 0.6, 1.4));
      mutations.push('Micro-Setal Toe Pads (+Climbing Grip, -Flat Sprint)');
    } else if (speciesId === 'obsidian_shellback' && roll < 0.55) {
      armorThickness = round2(clamp(armorThickness + 0.1, 0.7, 1.4));
      mutations.push('Thickened Basalt Scutes (+Defense, -Travel Speed)');
    } else if (speciesId === 'jewelback' && roll < 0.55) {
      armorThickness = round2(clamp(armorThickness + 0.08, 0.6, 1.3));
      mutations.push('Reinforced Prism Elytra (+Chitin Shield, +Weight)');
    } else if (speciesId === 'glimmerdart' && roll < 0.55) {
      wingspan = round2(clamp(wingspan + 0.08, 0.82, 1.36));
      mutations.push('Serrated Hover Venation (+Agility, +Stamina Burn)');
    } else if (roll < 0.8) {
      muscleMass = round2(clamp(muscleMass + 0.07, 0.74, 1.32));
      mutations.push('Dense Myofiber Expression (+Strength, +Calorie Need)');
    } else {
      bodyScale = round2(clamp(bodyScale - 0.06, 0.78, 1.24));
      mutations.push('Compact Agile Frame (+Agility, -Cold Reserve)');
    }
  }

  if (isRareCloseCross) {
    mutations.push(`Rare ${spec.bodyFamily} lineage cross (-Fertility, hybrid morphology)`);
  }

  const bodyMass = round2(
    clamp(
      bodyScale * 0.58 +
        muscleMass * 0.34 +
        (speciesId === 'obsidian_shellback' ? armorThickness * 0.14 : 0),
      0.76,
      1.36,
    ),
  );
  const inheritColorFromA = rng.next() < 0.5;
  const inheritAccentFromA = rng.next() < 0.5;

  const traits = {
    tracking: blendStat(gA.traits.tracking, gB.traits.tracking),
    olfaction: blendStat(gA.traits.olfaction, gB.traits.olfaction),
    nightVision: blendStat(gA.traits.nightVision, gB.traits.nightVision),
    agility: blendStat(
      gA.traits.agility,
      gB.traits.agility,
      Math.round((1 - bodyMass) * 8) - (speciesId === 'obsidian_shellback' ? Math.round((armorThickness - 1) * 14) : 0),
    ),
    coldTolerance: blendStat(gA.traits.coldTolerance, gB.traits.coldTolerance, coldEnvShift),
    socialRecognition: blendStat(gA.traits.socialRecognition, gB.traits.socialRecognition),
    endurance: blendStat(gA.traits.endurance, gB.traits.endurance, isRareCloseCross ? -8 : 0),
    sensoryAcuity: blendStat(gA.traits.sensoryAcuity, gB.traits.sensoryAcuity),
    heatTolerance: blendStat(gA.traits.heatTolerance, gB.traits.heatTolerance, warmEnvShift),
    moistureEfficiency: blendStat(
      gA.traits.moistureEfficiency,
      gB.traits.moistureEfficiency,
      dryEnvShift + moistEnvShift,
    ),
    diseaseResistance: blendStat(
      gA.traits.diseaseResistance,
      gB.traits.diseaseResistance,
      outbredBonus - depressionPenalty,
    ),
  };

  return {
    genomeId: `GEN-${SPECIES_PREFIX_MAP[speciesId]}-${generation}-${200 + offspringIndex}`,
    geneticSeed: Math.floor(rng.next() * 1_000_000),
    speciesId,
    bodyFamily: spec.bodyFamily,
    generation,
    parentIds: [parentA.id, parentB.id],
    grandparentIds,
    lineageRootId,
    inbreedingCoeff,
    isRareCross: isRareCloseCross,
    environmentalModulation,
    covering: spec.covering,
    bodyScale,
    bodyLength,
    legLength,
    tailLength,
    earSize,
    muscleMass,
    clawProminence,
    wingspan,
    wingArea,
    wingStrength,
    crestProminence,
    finSpan,
    hydroSlimness,
    hindLegPower,
    bioluminescence,
    armorThickness,
    climbingGrip,
    iridescence,
    antennaLength,
    bodyMass,
    primaryColorHex: inheritColorFromA ? gA.primaryColorHex : gB.primaryColorHex,
    secondaryColorHex: inheritColorFromA ? gB.secondaryColorHex : gA.secondaryColorHex,
    accentColorHex: inheritAccentFromA ? gA.accentColorHex : gB.accentColorHex,
    eyeColorHex: rng.next() < 0.5 ? gA.eyeColorHex : gB.eyeColorHex,
    hasGoldenMarkings: alleles[0]?.dominance === 'dominant',
    traits,
    alleles,
    mutations,
    tradeoffSummary: summarizeTradeoffs(speciesId, {
      bodyMass,
      wingspan,
      wingStrength,
      finSpan,
      hydroSlimness,
      hindLegPower,
      bioluminescence,
      muscleMass,
      armorThickness,
      climbingGrip,
      inbreedingCoeff,
      isRareCross: isRareCloseCross,
    }),
  };
}

/**
 * Computes population genetic diversity index [0..100] from allelic heterozygosity,
 * distinct allele richness, and continuous trait variance for a species cohort.
 */
export function computePopulationGeneticDiversity(
  wildlings: readonly WildlingIndividual[],
  speciesId: FunctionalSpeciesId,
): number {
  const cohort = wildlings.filter((w) => w.speciesId === speciesId);
  if (cohort.length === 0) return 0;
  if (cohort.length === 1) return 32;

  let heteroPairs = 0;
  let totalPairs = 0;
  const uniqueAlleleCodes = new Set<string>();
  const uniqueRoots = new Set<string>();
  let inbreedingSum = 0;

  for (const ind of cohort) {
    uniqueRoots.add(ind.genome.lineageRootId ?? ind.genome.genomeId);
    inbreedingSum += ind.genome.inbreedingCoeff ?? 0;
    for (const pair of ind.genome.alleles) {
      totalPairs++;
      uniqueAlleleCodes.add(`${pair.locus}:${pair.alleleA}`);
      uniqueAlleleCodes.add(`${pair.locus}:${pair.alleleB}`);
      if (pair.alleleA !== pair.alleleB) heteroPairs++;
    }
  }

  const heteroRate = totalPairs > 0 ? heteroPairs / totalPairs : 0.45;
  const alleleRichness = clamp(uniqueAlleleCodes.size / 8, 0.25, 1.0);
  const lineageSpread = clamp(uniqueRoots.size / Math.max(2, cohort.length), 0.3, 1.0);
  const avgInbreeding = inbreedingSum / cohort.length;

  // Phenotypic variance across agility + heatTolerance + bodyScale
  const meanAg = cohort.reduce((s, w) => s + w.genome.traits.agility, 0) / cohort.length;
  const varAg =
    cohort.reduce((s, w) => s + (w.genome.traits.agility - meanAg) ** 2, 0) / cohort.length;
  const traitSpread = clamp(Math.sqrt(varAg) / 14, 0.15, 1.0);

  const raw =
    (heteroRate * 34 + alleleRichness * 28 + lineageSpread * 22 + traitSpread * 16) -
    avgInbreeding * 38;
  return Math.round(clamp(raw, 15, 99));
}

export function buildSpeciesTraitTrendSnapshot(
  wildlings: readonly WildlingIndividual[],
  speciesId: FunctionalSpeciesId,
  day: number,
): SpeciesTraitTrendSnapshot {
  const cohort = wildlings.filter((w) => w.speciesId === speciesId);
  const n = Math.max(1, cohort.length);
  const avgGeneration =
    cohort.length > 0
      ? round2(cohort.reduce((s, w) => s + w.genome.generation, 0) / n)
      : 1;
  const avgAgility = Math.round(cohort.reduce((s, w) => s + w.genome.traits.agility, 0) / n);
  const avgEndurance = Math.round(cohort.reduce((s, w) => s + w.genome.traits.endurance, 0) / n);
  const avgHeatTolerance = Math.round(cohort.reduce((s, w) => s + w.genome.traits.heatTolerance, 0) / n);
  const avgColdTolerance = Math.round(cohort.reduce((s, w) => s + w.genome.traits.coldTolerance, 0) / n);
  const avgBodyScale = round2(cohort.reduce((s, w) => s + w.genome.bodyScale, 0) / n);

  // Most common expressed phenotype at locus 0
  const morphCounts = new Map<string, number>();
  for (const ind of cohort) {
    const label = ind.genome.alleles[0]?.expressedPhenotype ?? 'Wild Type';
    morphCounts.set(label, (morphCounts.get(label) ?? 0) + 1);
  }
  let dominantMorphLabel = 'Wild Type';
  let topCount = 0;
  for (const [label, count] of morphCounts.entries()) {
    if (count > topCount) {
      topCount = count;
      dominantMorphLabel = label;
    }
  }

  return {
    day,
    speciesId,
    avgGeneration,
    populationCount: cohort.length,
    geneticDiversity: computePopulationGeneticDiversity(wildlings, speciesId),
    avgAgility,
    avgEndurance,
    avgHeatTolerance,
    avgColdTolerance,
    avgBodyScale,
    dominantMorphLabel,
  };
}

export function generatePersonality(
  speciesId: FunctionalSpeciesId,
  rng: SeededRNG,
  parentA?: WildlingPersonality,
  parentB?: WildlingPersonality,
): WildlingPersonality {
  const blendOrRange = (a: number | undefined, b: number | undefined, min: number, max: number) =>
    a !== undefined && b !== undefined
      ? Math.round(clamp((a + b) * 0.5 + rng.range(-12, 12), 10, 96))
      : Math.round(rng.range(min, max));

  const curiosity = blendOrRange(
    parentA?.curiosity,
    parentB?.curiosity,
    speciesId === 'prismwing' || speciesId === 'emerald_runner' || speciesId === 'glimmerdart' ? 54 : 35,
    92,
  );
  const caution = blendOrRange(
    parentA?.caution,
    parentB?.caution,
    speciesId === 'dewhopper' || speciesId === 'emerald_runner' ? 46 : speciesId === 'obsidian_shellback' ? 24 : 26,
    88,
  );
  const sociability = blendOrRange(
    parentA?.sociability,
    parentB?.sociability,
    speciesId === 'opalfin' || speciesId === 'prismwing' ? 56 : speciesId === 'obsidian_shellback' ? 24 : 34,
    94,
  );
  const territoriality = blendOrRange(
    parentA?.territoriality,
    parentB?.territoriality,
    speciesId === 'forest_stalker' || speciesId === 'glimmerdart' ? 38 : 16,
    speciesId === 'forest_stalker' ? 84 : 66,
  );
  const playfulness = blendOrRange(parentA?.playfulness, parentB?.playfulness, 24, 90);
  const boldness = blendOrRange(
    parentA?.boldness,
    parentB?.boldness,
    speciesId === 'obsidian_shellback' ? 48 : 22,
    88,
  );
  const protectiveness = blendOrRange(parentA?.protectiveness, parentB?.protectiveness, 35, 92);
  const solitaryBias = Math.round(clamp(100 - sociability + rng.range(-12, 12), 8, 92));

  let temperament: WildlingPersonality['temperament'] = 'inquisitive';
  if (territoriality > 68 && boldness > 58) temperament = 'territorial';
  else if (protectiveness > 74 && sociability > 58) temperament = 'protective';
  else if (caution > 68) temperament = 'wary';
  else if (playfulness > 70 && curiosity > 62) temperament = 'playful';
  else if (boldness > 70) temperament = 'bold';
  else if (sociability > 68 && caution < 55) temperament = 'gentle';

  return {
    curiosity,
    caution,
    sociability,
    territoriality,
    playfulness,
    boldness,
    protectiveness,
    solitaryBias,
    temperament,
  };
}

export function createDefaultNavigationState(
  seedKey: string,
  currentGoal: WildlingIndividual['currentGoal'] = 'explore',
): NonNullable<WildlingIndividual['navigation']> {
  const rng = new SeededRNG(`nav-${seedKey}`);
  return {
    destination: null,
    destinationLabel: null,
    waypoints: [],
    goalCommitHours: 0,
    travelCooldownHours: round2(rng.range(0, 0.35)),
    stuckTicks: 0,
    lastProgressCoords: null,
    totalDistanceTraveledDeg: 0,
    currentSpeedDegPerHour: 0,
    idleBehavior: 'none',
    schedulePhaseOffset: round2(rng.range(0, 24)),
    accumulatedSimHours: 0,
    lastDecisionGoal: currentGoal,
  };
}

export function hydrateWildlingNavigation(
  rawNav: unknown,
  seedKey: string,
  currentGoal: WildlingIndividual['currentGoal'],
): NonNullable<WildlingIndividual['navigation']> {
  const fallback = createDefaultNavigationState(seedKey, currentGoal);
  if (!rawNav || typeof rawNav !== 'object') return fallback;
  const n = rawNav as Record<string, unknown>;
  const parseCoords = (v: unknown): { lat: number; lon: number } | null => {
    if (!v || typeof v !== 'object') return null;
    const c = v as Record<string, unknown>;
    if (
      typeof c.lat === 'number' &&
      Number.isFinite(c.lat) &&
      typeof c.lon === 'number' &&
      Number.isFinite(c.lon)
    ) {
      return { lat: clamp(c.lat, -84, 84), lon: c.lon };
    }
    return null;
  };
  const validWaypoints: Array<{ lat: number; lon: number }> = [];
  if (Array.isArray(n.waypoints)) {
    for (const wp of n.waypoints) {
      const parsed = parseCoords(wp);
      if (parsed) validWaypoints.push(parsed);
    }
  }
  const validIdles = new Set([
    'none',
    'scanning',
    'sniffing',
    'grooming',
    'stretching',
    'calling',
    'watching',
  ]);
  return {
    destination: parseCoords(n.destination),
    destinationLabel: typeof n.destinationLabel === 'string' ? n.destinationLabel : null,
    waypoints: validWaypoints.slice(0, 8),
    goalCommitHours:
      typeof n.goalCommitHours === 'number' && Number.isFinite(n.goalCommitHours)
        ? clamp(n.goalCommitHours, 0, 12)
        : 0,
    travelCooldownHours:
      typeof n.travelCooldownHours === 'number' && Number.isFinite(n.travelCooldownHours)
        ? clamp(n.travelCooldownHours, 0, 6)
        : 0,
    stuckTicks:
      typeof n.stuckTicks === 'number' && Number.isFinite(n.stuckTicks)
        ? Math.max(0, Math.floor(n.stuckTicks))
        : 0,
    lastProgressCoords: parseCoords(n.lastProgressCoords),
    totalDistanceTraveledDeg:
      typeof n.totalDistanceTraveledDeg === 'number' && Number.isFinite(n.totalDistanceTraveledDeg)
        ? Math.max(0, n.totalDistanceTraveledDeg)
        : 0,
    currentSpeedDegPerHour:
      typeof n.currentSpeedDegPerHour === 'number' && Number.isFinite(n.currentSpeedDegPerHour)
        ? Math.max(0, n.currentSpeedDegPerHour)
        : 0,
    idleBehavior:
      typeof n.idleBehavior === 'string' && validIdles.has(n.idleBehavior)
        ? (n.idleBehavior as NonNullable<WildlingIndividual['navigation']>['idleBehavior'])
        : 'none',
    schedulePhaseOffset:
      typeof n.schedulePhaseOffset === 'number' && Number.isFinite(n.schedulePhaseOffset)
        ? clamp(n.schedulePhaseOffset, 0, 24)
        : fallback.schedulePhaseOffset,
    accumulatedSimHours: 0,
    lastDecisionGoal:
      typeof n.lastDecisionGoal === 'string'
        ? (n.lastDecisionGoal as WildlingIndividual['currentGoal'])
        : currentGoal,
  };
}

const VALID_SPECIES_IDS: ReadonlySet<string> = new Set<FunctionalSpeciesId>([
  'forest_stalker',
  'prismwing',
  'opalfin',
  'dewhopper',
  'emerald_runner',
  'obsidian_shellback',
  'jewelback',
  'glimmerdart',
]);

export function hydrateLegacyWildling(
  raw: Record<string, unknown>,
  seed: string,
  index: number,
  preferredBiomesFallback: BiomeType[],
): WildlingIndividual {
  const speciesId = (
    VALID_SPECIES_IDS.has(String(raw.speciesId)) ? raw.speciesId : 'forest_stalker'
  ) as FunctionalSpeciesId;
  const spec = SPECIES_GENETIC_SPECS[speciesId];
  const fallbackGenome = generateSpeciesGenome(speciesId, seed, index);
  const rawGenome = (raw.genome ?? {}) as Record<string, unknown>;
  const rawTraits = (rawGenome.traits ?? {}) as Record<string, number>;

  const bodyScale = typeof rawGenome.bodyScale === 'number' ? rawGenome.bodyScale : fallbackGenome.bodyScale;
  const muscleMass = typeof rawGenome.muscleMass === 'number' ? rawGenome.muscleMass : fallbackGenome.muscleMass;
  const bodyMass =
    typeof rawGenome.bodyMass === 'number'
      ? rawGenome.bodyMass
      : round2(clamp(bodyScale * 0.62 + muscleMass * 0.38, 0.76, 1.36));

  const genome: WildlingGenome = {
    ...fallbackGenome,
    ...(rawGenome as Partial<WildlingGenome>),
    speciesId,
    bodyFamily: spec.bodyFamily,
    covering: spec.covering,
    bodyScale,
    muscleMass,
    bodyMass,
    grandparentIds: Array.isArray(rawGenome.grandparentIds)
      ? (rawGenome.grandparentIds as string[])
      : [],
    lineageRootId:
      typeof rawGenome.lineageRootId === 'string'
        ? rawGenome.lineageRootId
        : typeof rawGenome.genomeId === 'string'
          ? rawGenome.genomeId
          : fallbackGenome.genomeId,
    inbreedingCoeff:
      typeof rawGenome.inbreedingCoeff === 'number' ? rawGenome.inbreedingCoeff : 0,
    isRareCross: Boolean(rawGenome.isRareCross),
    environmentalModulation:
      typeof rawGenome.environmentalModulation === 'string'
        ? rawGenome.environmentalModulation
        : fallbackGenome.environmentalModulation,
    traits: {
      ...fallbackGenome.traits,
      ...rawTraits,
    },
    alleles:
      Array.isArray(rawGenome.alleles) && rawGenome.alleles.length > 0
        ? (rawGenome.alleles as GeneticAllelePair[])
        : fallbackGenome.alleles,
    mutations: Array.isArray(rawGenome.mutations) ? (rawGenome.mutations as string[]) : [],
    tradeoffSummary:
      typeof rawGenome.tradeoffSummary === 'string' && rawGenome.tradeoffSummary.length > 0
        ? rawGenome.tradeoffSummary
        : fallbackGenome.tradeoffSummary,
  };

  const ageDays = typeof raw.ageDays === 'number' ? raw.ageDays : 32;
  const lifeStage =
    raw.lifeStage === 'juvenile' || raw.lifeStage === 'adult' || raw.lifeStage === 'elder'
      ? raw.lifeStage
      : computeLifeStage(speciesId, ageDays);

  const rawNeeds = (raw.needs ?? {}) as Record<string, number>;
  const rawPers = (raw.personality ?? {}) as Record<string, unknown>;
  const rng = new SeededRNG(`${seed}-hydrate-${String(raw.id ?? index)}`);
  const fallbackPers = generatePersonality(speciesId, rng);

  const defaultMedium =
    speciesId === 'opalfin'
      ? 'water'
      : speciesId === 'prismwing' || speciesId === 'glimmerdart'
        ? 'perch'
        : 'land';

  const id = typeof raw.id === 'string' ? raw.id : `wild-${speciesId}-${index + 1}`;
  const currentGoal = (
    typeof raw.currentGoal === 'string' ? raw.currentGoal : 'explore'
  ) as WildlingIndividual['currentGoal'];

  const lodTier: WildlingIndividual['lodTier'] =
    raw.lodTier === 'nearby' || raw.lodTier === 'distant' || raw.lodTier === 'remote'
      ? raw.lodTier
      : 'nearby';

  return {
    id,
    speciesId,
    speciesName: typeof raw.speciesName === 'string' ? raw.speciesName : spec.speciesName,
    name: typeof raw.name === 'string' ? raw.name : spec.namePool[index % spec.namePool.length],
    discoveredByPlayer: Boolean(raw.discoveredByPlayer),
    ageDays,
    lifeStage,
    lineageLabel:
      typeof raw.lineageLabel === 'string'
        ? raw.lineageLabel
        : `Gen ${genome.generation} · Wild Founder`,
    genome,
    needs: {
      energy: typeof rawNeeds.energy === 'number' ? rawNeeds.energy : 80,
      hunger: typeof rawNeeds.hunger === 'number' ? rawNeeds.hunger : 78,
      hydration: typeof rawNeeds.hydration === 'number' ? rawNeeds.hydration : 80,
      rest: typeof rawNeeds.rest === 'number' ? rawNeeds.rest : 82,
      health: typeof rawNeeds.health === 'number' ? rawNeeds.health : 92,
      comfort: typeof rawNeeds.comfort === 'number' ? rawNeeds.comfort : 82,
      moisture: typeof rawNeeds.moisture === 'number' ? rawNeeds.moisture : 82,
    },
    personality: {
      ...fallbackPers,
      ...(rawPers as Partial<WildlingPersonality>),
    },
    preferredBiomes: Array.isArray(raw.preferredBiomes)
      ? (raw.preferredBiomes as BiomeType[])
      : preferredBiomesFallback,
    coords: (raw.coords as { lat: number; lon: number }) ?? { lat: 0, lon: 0 },
    homeCoords: (raw.homeCoords as { lat: number; lon: number }) ?? { lat: 0, lon: 0 },
    headingRad: typeof raw.headingRad === 'number' ? raw.headingRad : 0,
    activity: (typeof raw.activity === 'string' ? raw.activity : 'exploring') as WildlingIndividual['activity'],
    currentGoal,
    locomotion: (raw.locomotion as WildlingIndividual['locomotion']) ?? {
      medium: defaultMedium,
      altitudeOffset: speciesId === 'opalfin' ? -0.012 : 0,
      flightStamina: 85,
      isGliding: false,
      hopEnergy: 0,
    },
    navigation: hydrateWildlingNavigation(raw.navigation, `${seed}-${id}`, currentGoal),
    socialBonds: Array.isArray(raw.socialBonds) ? (raw.socialBonds as WildlingIndividual['socialBonds']) : [],
    reproduction: (raw.reproduction as WildlingIndividual['reproduction']) ?? {
      mature: lifeStage !== 'juvenile',
      reproductiveMode: spec.reproductiveMode,
      gestationOrEggHours: 0,
      mateId: null,
      offspringIds: [],
      cooldownHours: 0,
    },
    statusNote: typeof raw.statusNote === 'string' ? raw.statusNote : 'Exploring native habitat.',
    trustPlayer: typeof raw.trustPlayer === 'number' ? raw.trustPlayer : 20,
    trustHomies: typeof raw.trustHomies === 'number' ? raw.trustHomies : 25,
    recentMemories: Array.isArray(raw.recentMemories)
      ? (raw.recentMemories as string[])
      : ['Adapted to Genesis ecosystem.'],
    shedBioFiberReady: Boolean(raw.shedBioFiberReady),
    lodTier,
  };
}
