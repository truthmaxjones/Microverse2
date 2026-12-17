import type { BiomeType, GeoCoordinates } from './game';
import type { MaterialPhysicsSpec, PlanetaryEarthState } from './planetary';

export type SeasonName = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export type WeatherCondition = 'clear' | 'mist' | 'rain' | 'storm' | 'drought';

export interface WeatherCell {
  id: string;
  name: string;
  condition: WeatherCondition;
  coords: GeoCoordinates;
  /** Angular radius on globe in degrees */
  radiusDeg: number;
  /** Intensity 0..1 */
  intensity: number;
  windSpeedKmh: number;
  moistureDelta: number;
  tempDeltaC: number;
  /** Remaining simulation hours before transitioning */
  remainingHours: number;
  driftLonPerHour: number;
  driftLatPerHour: number;
}

export interface RegionalClimateSample {
  condition: WeatherCondition;
  effectiveTempC: number;
  effectiveMoisture: number;
  windSpeedKmh: number;
  vegetationVitality: number;
  activeCellName: string | null;
}

export interface WorldEnvironmentSimState {
  simDay: number;
  simHour: number;
  season: SeasonName;
  year: number;
  globalMoistureIndex: number;
  globalFloraVitality: number;
  stormDamageEvents: number;
  weatherCells: WeatherCell[];
}

export type FloraClusterKind =
  | 'temperate_tree'
  | 'canopy_fern'
  | 'alpine_pine'
  | 'alien_lumen_fungi'
  | 'meadow_shrub'
  | 'wetland_reed';

export type GeologicalPropKind =
  | 'mineral_outcrop'
  | 'basalt_cliff'
  | 'freshwater_oasis'
  | 'hydrothermal_vent';

export interface SurfaceFloraSite {
  id: string;
  kind: FloraClusterKind;
  biome: BiomeType;
  direction: [number, number, number];
  coords: GeoCoordinates;
  elevation: number;
  suitability: number;
  scale: number;
  colorTintHex: string;
}

export interface SurfaceGeoProp {
  id: string;
  kind: GeologicalPropKind;
  biome: BiomeType;
  direction: [number, number, number];
  coords: GeoCoordinates;
  elevation: number;
  scale: number;
  mineralYield: number;
}

// ============================================================================
// OPERATION 3: MULTI-SPECIES WILDLING BIOLOGY, GENETICS & AUTONOMY
// ============================================================================

export type FunctionalSpeciesId =
  | 'forest_stalker'
  | 'prismwing'
  | 'opalfin'
  | 'dewhopper'
  | 'emerald_runner'
  | 'obsidian_shellback'
  | 'jewelback'
  | 'glimmerdart';

export type WildlingBodyFamily =
  | 'mammalian'
  | 'reptilian'
  | 'avian'
  | 'insectoid'
  | 'amphibious'
  | 'aquatic'
  | 'serpentine'
  | 'crustacean'
  | 'fungal'
  | 'botanical'
  | 'crystalline'
  | 'aerial'
  | 'burrowing'
  | 'multi_limbed'
  | 'colonial'
  | 'exotic';

export type WildlingCovering =
  | 'fur'
  | 'scales'
  | 'feathers'
  | 'chitin'
  | 'bark'
  | 'crystal'
  | 'membrane';

export type WildlingLifeStage = 'juvenile' | 'adult' | 'elder';

export type WildlingActivity =
  | 'exploring'
  | 'foraging'
  | 'hunting'
  | 'drinking'
  | 'resting'
  | 'sheltering'
  | 'investigating'
  | 'socializing'
  | 'gliding'
  | 'perching'
  | 'swimming'
  | 'schooling'
  | 'hopping'
  | 'evading'
  | 'courting'
  | 'nesting'
  | 'pollinating'
  | 'basking'
  | 'climbing'
  | 'defending'
  | 'hovering'
  | 'scavenging';

export type WildlingGoal =
  | 'find_food'
  | 'find_water'
  | 'seek_moisture'
  | 'rest'
  | 'find_shelter'
  | 'explore'
  | 'avoid_danger'
  | 'socialize'
  | 'follow_familiar'
  | 'protect_offspring'
  | 'find_mate'
  | 'return_habitat'
  | 'school_migrate'
  | 'bask_sun'
  | 'climb_perch'
  | 'defend_shell'
  | 'pollinate_flowers'
  | 'scavenge_detritus';

export type TrophicRole =
  | 'predator'
  | 'omnivore_pollinator'
  | 'aquatic_forager'
  | 'amphibious_insectivore'
  | 'agile_reptilian_mesopredator'
  | 'armored_reptilian_forager'
  | 'chitinous_decomposer_pollinator'
  | 'aerial_insect_predator_pollinator';

export type BreedingCompatibilityCategory =
  | 'fully_compatible'
  | 'compatible_with_limitations'
  | 'limited_rare_compatibility'
  | 'incompatible'
  | 'unknown';

export interface GeneticAllelePair {
  locus: string;
  alleleA: string;
  alleleB: string;
  dominantAllele: string;
  expressedPhenotype: string;
  dominance: 'dominant' | 'recessive' | 'codominant';
}

export interface WildlingGenome {
  genomeId: string;
  geneticSeed: number;
  speciesId: FunctionalSpeciesId;
  bodyFamily: WildlingBodyFamily;
  generation: number;
  parentIds: [string, string] | null;
  covering: WildlingCovering;
  /** Physical proportions directly driving procedural 3D mesh geometry */
  bodyScale: number; // 0.78 .. 1.28
  bodyLength: number; // 0.82 .. 1.28
  legLength: number; // 0.80 .. 1.25
  tailLength: number; // 0.72 .. 1.38
  earSize: number; // 0.75 .. 1.35
  muscleMass: number; // 0.70 .. 1.32
  clawProminence: number; // 0.55 .. 1.32
  /** Family-specialized polygenic morphology */
  wingspan: number; // 0.78 .. 1.36 (Avian Prismwing & Insectoid Glimmerdart)
  wingArea: number; // 0.75 .. 1.34 (Avian Prismwing & Insectoid Glimmerdart)
  wingStrength: number; // 0.75 .. 1.32 (Avian Prismwing & Insectoid Glimmerdart)
  crestProminence: number; // 0.70 .. 1.38 (Avian Prismwing & Reptilian Emerald Runner)
  finSpan: number; // 0.78 .. 1.36 (Aquatic Opalfin)
  hydroSlimness: number; // 0.80 .. 1.28 (Aquatic Opalfin)
  hindLegPower: number; // 0.80 .. 1.36 (Amphibious Dewhopper)
  bioluminescence: number; // 0.0 .. 1.0 (Dewhopper / Opalfin / Glimmerdart shimmer)
  /** Operation 4 Reptilian & Insectoid morphology */
  armorThickness?: number; // 0.0 .. 1.4 (Obsidian Shellback / Jewelback carapace)
  climbingGrip?: number; // 0.5 .. 1.4 (Emerald Runner / Jewelback)
  iridescence?: number; // 0.2 .. 1.0 (Jewelback / Glimmerdart / Emerald Runner sheen)
  antennaLength?: number; // 0.6 .. 1.4 (Insectoid antennae)
  /** Tradeoff-bearing mass factor: higher mass aids resilience/strength but raises flight/metabolic cost */
  bodyMass: number; // 0.76 .. 1.36
  /** Coloration morphs */
  primaryColorHex: string;
  secondaryColorHex: string;
  accentColorHex: string;
  eyeColorHex: string;
  hasGoldenMarkings: boolean;
  /** Biological capability traits [0..100] */
  traits: {
    tracking: number;
    olfaction: number;
    nightVision: number;
    agility: number;
    coldTolerance: number;
    socialRecognition: number;
    endurance: number;
    sensoryAcuity: number;
    heatTolerance: number;
    moistureEfficiency: number;
    diseaseResistance: number;
  };
  /** Mendelian dominant/recessive, multiple-allele & codominant loci */
  alleles: GeneticAllelePair[];
  /** Spontaneous mutations accumulated in this lineage */
  mutations: string[];
  /** Operation 4 Lineage & Ancestry tracking */
  grandparentIds?: string[];
  lineageRootId?: string;
  /** Inbreeding coefficient F in [0, 1] (0 = outbred, higher = related parents -> real viability/fertility tradeoff) */
  inbreedingCoeff?: number;
  /** True only when offspring arose from rare closely-related compatible lineage cross (with fertility/viability tradeoffs) */
  isRareCross?: boolean;
  /** Environment-influenced phenotypic plasticity notes (e.g., sun-warmed basking tone, cold-acclimated metabolism) */
  environmentalModulation?: string;
  /** Plain-English summary of this individual's biological tradeoffs */
  tradeoffSummary: string;
}

export interface WildlingNeeds {
  energy: number; // 0..100
  hunger: number; // 0..100 (higher = fuller / satisfied)
  hydration: number; // 0..100
  rest: number; // 0..100
  health: number; // 0..100
  comfort: number; // 0..100 (thermal/weather habitat comfort)
  moisture: number; // 0..100 (critical for amphibious skin & aquatic water quality)
}

export interface WildlingPersonality {
  curiosity: number; // 0..100
  caution: number; // 0..100
  sociability: number; // 0..100
  territoriality: number; // 0..100
  playfulness: number; // 0..100
  boldness: number; // 0..100
  protectiveness: number; // 0..100
  solitaryBias: number; // 0..100
  temperament:
    | 'inquisitive'
    | 'wary'
    | 'gentle'
    | 'bold'
    | 'territorial'
    | 'playful'
    | 'protective';
}

export interface WildlingSocialBond {
  targetId: string;
  targetName: string;
  kind:
    | 'mate'
    | 'parent'
    | 'offspring'
    | 'pack_ally'
    | 'flock_mate'
    | 'school_mate'
    | 'rival';
  affinity: number; // 0..100
}

export interface WildlingLocomotionState {
  medium: 'land' | 'air' | 'water' | 'perch';
  /** Altitude in planet radius units: 0=ground, >0=air/perch, <0=submerged depth below ocean surface */
  altitudeOffset: number;
  flightStamina: number; // 0..100
  isGliding: boolean;
  hopEnergy: number; // 0..1
}

export interface WildlingReproductionState {
  mature: boolean;
  reproductiveMode:
    | 'live_birth'
    | 'canopy_clutch'
    | 'aquatic_spawn'
    | 'wetland_clutch'
    | 'sun_warmed_clutch'
    | 'metamorphic_brood';
  gestationOrEggHours: number;
  mateId: string | null;
  offspringIds: string[];
  cooldownHours: number;
}

export type WildlingIdleBehavior =
  | 'none'
  | 'scanning'
  | 'sniffing'
  | 'grooming'
  | 'stretching'
  | 'calling'
  | 'watching';

export interface WildlingNavigationState {
  destination: GeoCoordinates | null;
  destinationLabel: string | null;
  waypoints: GeoCoordinates[];
  goalCommitHours: number;
  travelCooldownHours: number;
  stuckTicks: number;
  lastProgressCoords: GeoCoordinates | null;
  totalDistanceTraveledDeg: number;
  currentSpeedDegPerHour: number;
  idleBehavior: WildlingIdleBehavior;
  /** Individual biological rhythm offset in hours [0..24) */
  schedulePhaseOffset: number;
  /** Accumulated sim hours between reduced-frequency LOD ticks */
  accumulatedSimHours: number;
  lastDecisionGoal: WildlingGoal;
}

export interface SimulationScheduleTelemetry {
  nearbyCount: number;
  distantCount: number;
  remoteCount: number;
  lastStepCpuMs: number;
  tickCount: number;
}

export interface WildlingIndividual {
  id: string;
  speciesId: FunctionalSpeciesId;
  speciesName: string;
  name: string;
  discoveredByPlayer: boolean;
  ageDays: number;
  lifeStage: WildlingLifeStage;
  lineageLabel: string;
  genome: WildlingGenome;
  needs: WildlingNeeds;
  personality: WildlingPersonality;
  preferredBiomes: BiomeType[];
  coords: GeoCoordinates;
  homeCoords: GeoCoordinates;
  headingRad: number;
  activity: WildlingActivity;
  currentGoal: WildlingGoal;
  locomotion: WildlingLocomotionState;
  navigation?: WildlingNavigationState;
  socialBonds: WildlingSocialBond[];
  reproduction: WildlingReproductionState;
  statusNote: string;
  trustPlayer: number; // 0..100
  trustHomies: number; // 0..100
  recentMemories: string[];
  shedBioFiberReady: boolean;
  /** Simulation LOD tier for mobile performance scaling ('active' preserved for v3 save compatibility) */
  lodTier: 'nearby' | 'distant' | 'remote' | 'active';
}

// ============================================================================
// OPERATION 3: FOOD WEB, ECOLOGICAL INTERACTIONS & HABITAT INFLUENCE
// ============================================================================

export type HabitatInterventionKind =
  | 'freshwater_spring'
  | 'flowering_grove'
  | 'habitat_shelter'
  | 'sanctuary_zone';

export type HabitatSculptToolId =
  | 'inspect_suitability'
  | 'raise_terrain'
  | 'lower_terrain'
  | 'create_pool'
  | 'restore_wetland'
  | 'plant_flora'
  | 'clear_flora'
  | 'place_rock_bask'
  | 'place_log_shelter'
  | 'place_nest_perch'
  | 'create_feeding_zone';

export interface HabitatSculptEdit {
  id: string;
  tool: Exclude<HabitatSculptToolId, 'inspect_suitability'>;
  label: string;
  coords: GeoCoordinates;
  /** Local spherical radius in degrees (bounded 2.0 .. 9.5 deg for safe local edits) */
  radiusDeg: number;
  /** Signed terrain elevation delta (clamped safely to prevent spikes/chasms) */
  elevationDelta: number;
  /** Local moisture shift [-0.35, +0.45] */
  moistureDelta: number;
  /** Local flora density modifier [-0.8, +0.9] */
  floraDelta: number;
  /** Local shelter/basking structural cover bonus [0, 1] */
  shelterBonus: number;
  /** Local thermal basking bonus [0, 1] */
  baskingBonus: number;
  /** Local nectar/pollinator richness bonus [0, 1] */
  pollinatorBonus: number;
  createdDay: number;
  ecologicalSummary: string;
}

export interface HabitatIntervention {
  id: string;
  kind: HabitatInterventionKind;
  name: string;
  coords: GeoCoordinates;
  biome: BiomeType;
  createdDay: number;
  radiusDeg: number;
  /** Remaining structural/ecological vitality 0..100 */
  vitality: number;
  benefitSummary: string;
}

export interface SpeciesPopulationSummary {
  speciesId: FunctionalSpeciesId;
  speciesName: string;
  family: WildlingBodyFamily;
  trophicRole: TrophicRole;
  activeIndividualCount: number;
  remoteRegionalCount: number;
  totalEstimatedPopulation: number;
  carryingCapacity: number;
  juvenileCount: number;
  adultCount: number;
  elderCount: number;
  avgHealth: number;
  avgComfort: number;
  habitatSuitability: number; // 0..100
  trend: 'growing' | 'stable' | 'declining';
  /** Operation 4 population genetics metrics */
  geneticDiversityIndex?: number; // 0..100 (higher = richer allelic & phenotypic variance)
  avgGeneration?: number;
  mutationCount?: number;
}

/**
 * Lightweight statistical population cohort for remote regions outside
 * immediate active-individual focus (Mobile Population LOD).
 */
export interface RemoteRegionalPopulation {
  id: string;
  regionName: string;
  speciesId: FunctionalSpeciesId;
  biome: BiomeType;
  coords: GeoCoordinates;
  estimatedCount: number;
  carryingCapacity: number;
  habitatVitality: number; // 0..100
  migrationPressure: number; // 0..100
}

export type EcologicalEventKind =
  | 'flowering_bloom'
  | 'pollination_surge'
  | 'predation_hunt'
  | 'offspring_born'
  | 'drought_squeeze'
  | 'rainfall_surge'
  | 'habitat_intervention'
  | 'habitat_recovery'
  | 'migration_pulse'
  | 'habitat_sculpted'
  | 'evolutionary_shift'
  | 'shell_defense'
  | 'detritus_recycling';

export interface EcologicalEventRecord {
  id: string;
  day: number;
  hour: number;
  season: SeasonName;
  kind: EcologicalEventKind;
  title: string;
  detail: string;
  speciesInvolved: FunctionalSpeciesId[];
}

export interface SpeciesTraitTrendSnapshot {
  day: number;
  speciesId: FunctionalSpeciesId;
  avgGeneration: number;
  populationCount: number;
  geneticDiversity: number; // 0..100
  avgAgility: number;
  avgEndurance: number;
  avgHeatTolerance: number;
  avgColdTolerance: number;
  avgBodyScale: number;
  dominantMorphLabel: string;
}

export interface FoodWebState {
  floraBiomass: number; // 0..100 (terrestrial producers)
  nectarAndFruitIndex: number; // 0..100 (flowering canopy / avian & insectoid food)
  aquaticPlanktonIndex: number; // 0..100 (marine producers / Opalfin food)
  detritusAndSoilNutrients: number; // 0..100 (nutrient pool cycled by Jewelbacks & Shellbacks)
  decomposerActivity: number; // 0..100 (microbial, fungal & insectoid recycling)
  pollinationRate: number; // 0..100 (boosted by Prismwings, Glimmerdarts & Jewelbacks)
  seedDispersalIndex: number; // 0..100
  predatorPreyPressure: number; // 0..100 (healthy middle band 25..65)
  waterQualityIndex: number; // 0..100
  insectPreyIndex?: number; // 0..100 (micro-arthropod biomass supporting runners, dewhoppers, glimmerdarts)
  trophicBalanceScore: number; // 0..100
  ecosystemHealthScore: number; // 0..100
  stabilityLabel: 'Thriving' | 'Balanced' | 'Shifting' | 'Stressed';
  speciesPopulations: Record<FunctionalSpeciesId, SpeciesPopulationSummary>;
  remotePopulations: RemoteRegionalPopulation[];
  habitatInterventions: HabitatIntervention[];
  /** Operation 4 local habitat sculpting edits persisted with undo support */
  habitatSculptEdits?: HabitatSculptEdit[];
  /** Operation 4 multi-generation autonomous trait trend history */
  evolutionHistory?: SpeciesTraitTrendSnapshot[];
  recentEcologicalEvents: EcologicalEventRecord[];
  totalBirths: number;
  totalPredationEvents: number;
  totalPollinationEvents: number;
  totalScavengingEvents?: number;
}

// ============================================================================
// PHASE 6–10: HOMIES, KNOWLEDGE NETWORK, MATERIALS, INVENTIONS, ORGANIZATIONS, ECONOMY
// ============================================================================

export type HomieSpecialty =
  | 'naturalist'
  | 'engineer'
  | 'farmer'
  | 'medic'
  | 'scientist'
  | 'explorer';

export type HomieSkillDomain =
  | 'agriculture'
  | 'gathering'
  | 'construction'
  | 'crafting'
  | 'medicine'
  | 'material_science'
  | 'mechanics'
  | 'research'
  | 'exploration';

export interface HomieSkillProgress {
  level: number; // 1..20
  xp: number;
  xpToNext: number;
}

export type HomieWorkStyle =
  | 'methodical'
  | 'collaborative'
  | 'pioneering'
  | 'nurturing'
  | 'pragmatic'
  | 'analytical';

export type HomieSchedulePhase =
  | 'morning'
  | 'midday_work'
  | 'afternoon_craft'
  | 'evening_social'
  | 'night_rest';

export type HomieActivity =
  | 'researching'
  | 'foraging_materials'
  | 'farming'
  | 'crafting'
  | 'observing_wildlings'
  | 'socializing'
  | 'teaching'
  | 'healing'
  | 'resting'
  | 'sheltering'
  | 'building'
  | 'carrying'
  | 'eating'
  | 'drinking'
  | 'planning';

export type HomieTaskKind =
  | 'tend_crops'
  | 'fetch_water'
  | 'gather_materials'
  | 'craft_tools'
  | 'build_prototype'
  | 'maintain_facility'
  | 'conduct_research'
  | 'observe_ecosystem'
  | 'teach_session'
  | 'treat_patient'
  | 'eat_meal'
  | 'drink_water'
  | 'rest_shelter'
  | 'socialize_plaza'
  | 'council_planning';

export interface HomieTaskState {
  id: string;
  kind: HomieTaskKind;
  label: string;
  reason: string;
  targetFacilityId: string;
  targetCoords: GeoCoordinates;
  progress: number; // 0..100
  laborHours: number;
  carryingItem?: string | null;
  partnerId?: string | null;
  prototypeId?: string | null;
  priority: 'critical' | 'high' | 'normal' | 'social';
  assignedBy: 'autonomous' | 'council' | 'player';
}

export interface HomieNavigationState {
  destinationCoords: GeoCoordinates | null;
  state: 'idle' | 'traveling' | 'arrived' | 'recovering';
  stuckTicks: number;
  speedDegPerHour: number;
  totalDistanceTraveledDeg: number;
}

export interface HomieRelationship {
  targetId: string;
  targetType: 'homie' | 'wildling';
  affinity: number; // 0..100
  label: 'colleague' | 'friend' | 'mentor' | 'trusted_bond' | 'acquaintance';
  trust?: number; // 0..100
  mentorship?: number; // 0..100
  disagreement?: number; // 0..100 (bounded, peacefully resolved)
  cooperationCount?: number;
  lastInteractionDay?: number;
  lastInteractionNote?: string;
}

export interface HomieFieldObservation {
  id: string;
  day: number;
  homieId: string;
  homieName: string;
  speciesId: FunctionalSpeciesId | null;
  topic: 'anatomy' | 'behavior' | 'habitat' | 'food_web' | 'genetics' | 'material';
  summary: string;
  coords: GeoCoordinates;
}

export interface HomieIndividual {
  id: string;
  /** Founding biological sex; optional for backward compatibility with legacy saves. */
  sex?: 'male' | 'female';
  name: string;
  specialty: HomieSpecialty;
  ageYears: number;
  tunicColorHex: string;
  accentColorHex: string;
  coords: GeoCoordinates;
  homeCoords: GeoCoordinates;
  headingRad: number;
  needs: {
    energy: number;
    nutrition: number;
    hydration: number;
    health: number;
    morale: number;
    /** Operation 5 expanded human-like needs (backward-compatible) */
    rest?: number;
    safety?: number;
    social?: number;
    purpose?: number;
  };
  personality: {
    curiosity: number;
    cooperation: number;
    diligence: number;
    boldness: number;
  };
  skills: Record<HomieSpecialty, number>; // 0..100 (legacy & UI summary synced with skillDomains)
  /** Operation 5 nine-domain skill progression with XP & practical work multipliers */
  skillDomains?: Record<HomieSkillDomain, HomieSkillProgress>;
  workStyle?: HomieWorkStyle;
  reputation?: number; // 0..100
  schedulePhase?: HomieSchedulePhase;
  healthStatus?: 'healthy' | 'fatigued' | 'injured' | 'ill';
  ailmentLabel?: string | null;
  ailmentSeverity?: number; // 0..100
  currentTask?: HomieTaskState | null;
  interruptedTask?: HomieTaskState | null;
  navigation?: HomieNavigationState;
  carryingItem?: string | null;
  mentorId?: string | null;
  menteeId?: string | null;
  contributionScore?: number;
  lastRefusalNote?: string | null;
  /** Family lineage status (upgraded from architecture_only_founder in Operation 8) */
  familyFoundation?: {
    lineageId: string;
    generation: number;
    status: 'architecture_only_founder' | 'active_lineage';
  };
  /** Operation 8 — Living Population, Genetics & Genealogy fields */
  founderRole?: HomieFounderRole;
  bloodlineId?: string;
  regionId?: string;
  lifeStage?: HomieLifeStage;
  genetics?: HomieGenome;
  phenotype?: HomiePhenotype;
  gestation?: HomieGestationState | null;
  parentIds?: string[];
  childIds?: string[];
  partnerId?: string | null;
  ancestryKind?: HomieAncestryKind;
  hybridSpeciesId?: FunctionalSpeciesId | null;
  hybridLimitations?: string[];
  coldComfortIndex?: number; // 0..100 thermal comfort factoring cold tolerance vs local temperature
  /** Operation 9 — Autonomous Intelligence, Memory & Cultural Inheritance */
  shortTermMemories?: HomieMemoryEntry[];
  longTermMemories?: HomieMemoryEntry[];
  culturalTraditionIds?: string[];
  utilityDecisionReason?: string;
  lifeHistory?: Array<{ day: number; event: string }>;
  /** Operation 10 — Active construction project assignment */
  activeConstructionProjectId?: string | null;
  activeConstructionRole?: ConstructionRole | null;
  /** Operations 12–15 — Exact calendar birth date, Individual Economy, Royal Status & Opinion */
  birthDate?: WorldCalendarDate;
  isPlayerCharacter?: boolean;
  isRoyalSpouse?: boolean;
  royalTitle?: RoyalTitle | null;
  householdId?: string;
  economicProfile?: HomieEconomicProfile;
  loyaltyToCrown?: number; // 0..100
  rulerMemorySummary?: string | null;
  activity: HomieActivity;
  statusLine: string;
  knownKnowledgeIds: string[];
  goals: string[];
  memories: string[];
  relationships: HomieRelationship[];
  organizationId: string | null;
  /** Master Evolution — Clan membership, physical carried load & personal perception/learning */
  clanId?: string;
  carriedLoad?: {
    resourceKey: ResourceItemKey;
    amount: number;
    freshnessPct?: number;
  } | null;
  personalKnowledge?: HomiePersonalKnowledge;
  /** Operation 4 Homie Ecosystem Science tracking */
  activeObservationTargetId?: string | null;
  activeObservationCoords?: GeoCoordinates | null;
  fieldResearchProgress?: number; // 0..100 accumulating toward next field breakthrough
  observedSpeciesIds?: FunctionalSpeciesId[];
  fieldNotes?: HomieFieldObservation[];
}

export type KnowledgeTier =
  | 'individual'
  | 'shared'
  | 'community'
  | 'civilization'
  | 'interplanetary';

export type ResearchDiscipline =
  | 'ecology'
  | 'materials'
  | 'mechanics'
  | 'energy'
  | 'medicine'
  | 'agriculture'
  | 'astronomy';

export interface KnowledgeNode {
  id: string;
  title: string;
  discipline: ResearchDiscipline;
  tier: KnowledgeTier;
  summary: string;
  discovererId: string;
  discovererName: string;
  contributorIds: string[];
  discoveredDay: number;
  locationLabel: string;
  materialsInvolved: string[];
  experimentAttempts: number;
  failedAttempts: number;
  practicalApplications: string[];
  /** Optional prerequisite knowledge IDs combined to create this breakthrough */
  synthesizedFromIds: string[];
  /** Operation 5 epistemic confidence, evidence & lineage attribution */
  confidence?: number; // 0..100
  evidenceCount?: number;
  appliedByNames?: string[];
  improvedByNames?: string[];
  taughtCount?: number;
  /** Operation 9 emergent discovery adoption & experiment lineage */
  learnerIds?: string[];
  adoptingRegionIds?: string[];
  derivativeIds?: string[];
  experimentLog?: Array<{
    day: number;
    homieId: string;
    homieName: string;
    succeeded: boolean;
    note: string;
  }>;
}

export interface TeachingSessionRecord {
  id: string;
  day: number;
  hour: number;
  teacherId: string;
  teacherName: string;
  learnerId: string;
  learnerName: string;
  subjectDomain: HomieSkillDomain;
  knowledgeId: string | null;
  knowledgeTitle: string | null;
  facilityId: string;
  locationName: string;
  xpTransferred: number;
  completed: boolean;
}

export type MaterialFamily =
  | 'metal'
  | 'alloy'
  | 'mineral'
  | 'crystal'
  | 'ceramic'
  | 'glass'
  | 'polymer'
  | 'fiber'
  | 'composite'
  | 'biological';

export interface MaterialRecord {
  id: string;
  name: string;
  family: MaterialFamily;
  discovered: boolean;
  discoveredByHomieId: string | null;
  sourceBiome: BiomeType;
  properties: {
    strength: number; // 0..100
    hardness: number;
    density: number;
    flexibility: number;
    conductivity: number;
    thermalResistance: number;
    corrosionResistance: number;
    biocompatibility: number;
  };
  scarcity: number; // 0..100 (higher = rarer)
  stockpile: number;
  description: string;
  /** Operation 6 operational engineering material physics */
  physicsSpec?: MaterialPhysicsSpec;
}

export type EngineeringDiscipline =
  | 'mechanical'
  | 'structural'
  | 'electrical'
  | 'energy_storage'
  | 'manufacturing'
  | 'agricultural'
  | 'medical'
  | 'aerospace';

export type PrototypeStage =
  | 'designing'
  | 'gathering'
  | 'prototyping'
  | 'testing'
  | 'completed'
  | 'failed_with_evidence';

export type PrototypeTestOutcome =
  | 'pending'
  | 'success'
  | 'partial_success'
  | 'failed_with_evidence'
  | 'improved_design';

export interface PrototypeProjectRecord {
  id: string;
  inventionId: string;
  name: string;
  discipline: EngineeringDiscipline;
  stage: PrototypeStage;
  requiredKnowledgeIds: string[];
  requiredMaterials: Array<{ materialId: string; amount: number }>;
  materialsConsumed: boolean;
  facilityId: string;
  leadHomieId: string;
  leadHomieName: string;
  helperIds: string[];
  progress: number; // 0..100
  laborHoursSpent: number;
  requiredLaborHours: number;
  testAttempts: number;
  lastTestOutcome: PrototypeTestOutcome;
  lastTestNote: string;
  startedDay: number;
  completedDay?: number;
}

export interface InventionRecord {
  id: string;
  name: string;
  discipline: EngineeringDiscipline;
  description: string;
  inventedDay: number;
  leadInventorName: string;
  collaboratorNames: string[];
  requiredMaterialIds: string[];
  sourceKnowledgeIds: string[];
  productionMethod: string;
  capabilities: string[];
  limitations: string[];
  practicalUses: string[];
  /** Operation 5 prototype verification & tangible settlement upgrades */
  tangibleOutputs?: string[];
  worldUpgradeKey?: string;
  testOutcome?: PrototypeTestOutcome;
  improvedByNames?: string[];
  /** Live numeric bonus applied to settlement simulation */
  effect: {
    foodOutputBonus?: number;
    healthBonus?: number;
    researchSpeedBonus?: number;
    energyCapacityBonus?: number;
    spaceReadinessBonus?: number;
    waterEfficiencyBonus?: number;
    craftSpeedBonus?: number;
    storageCapacityBonus?: number;
  };
}

export type OrganizationType =
  | 'research_institute'
  | 'engineering_workshop'
  | 'naturalist_society'
  | 'medical_guild'
  | 'trade_cooperative';

export interface OrganizationContributionRecord {
  homieId: string;
  homieName: string;
  units: number;
  note: string;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  type: OrganizationType;
  foundedDay: number;
  founderName: string;
  memberIds: string[];
  focusDiscipline: ResearchDiscipline;
  activeProject: string;
  projectProgress: number; // 0..100
  treasury: number;
  /** Operation 5 real workplace & input/output metrics */
  purpose?: string;
  coordinatorId?: string;
  coordinatorName?: string;
  facilityId?: string;
  facilityName?: string;
  goals?: string[];
  inputs?: string[];
  outputs?: string[];
  inventory?: Record<string, number>;
  laborHoursLogged?: number;
  operatingStatus?: 'forming' | 'active' | 'strained' | 'thriving';
  performanceScore?: number; // 0..100
  contributions?: OrganizationContributionRecord[];
}

export type CivilizationControlMode = 'observer' | 'guidance' | 'direct' | 'autonomous';

export type GuidancePriority =
  | 'balanced'
  | 'ecology_food'
  | 'science_materials'
  | 'health_infrastructure'
  | 'trade_prosperity';

export type MonetaryStage =
  | 'barter'
  | 'commodity_exchange'
  | 'standardized_currency'
  | 'coinage'
  | 'banking_credit';

export type CommodityId =
  | 'food'
  | 'fresh_water'
  | 'timber'
  | 'silicate_ore'
  | 'bio_fiber'
  | 'medicinal_herbs'
  | 'crafted_tools';

export interface MarketCommodity {
  id: CommodityId;
  name: string;
  supply: number;
  demand: number;
  productionPerDay: number;
  consumptionPerDay: number;
  baseValue: number;
  currentPrice: number;
  priceTrend: 'rising' | 'steady' | 'falling';
  quality: number; // 0..100
}

export interface LivingStandards {
  nutrition: number; // 0..100
  waterSafety: number;
  sanitation: number;
  healthcare: number;
  housing: number;
  education: number;
  environmentalQuality: number;
}

export interface SettlementWelfareAlert {
  id: string;
  severity: 'info' | 'warning';
  area: 'food' | 'water' | 'health' | 'materials' | 'shelter';
  message: string;
}

export interface SettlementStructure {
  id: string;
  name: string;
  kind: 'habitat' | 'farm' | 'workshop' | 'observatory' | 'clinic' | 'market';
  level: number;
  condition: number;
  facilityCoords?: GeoCoordinates;
  /** Local settlement-space offset [x, z] in world units for 3D visual alignment */
  localOffset?: [number, number];
  roleSummary?: string;
  assignedOrgId?: string | null;
  upgradeLabel?: string;
}

export interface SettlementState {
  id: string;
  name: string;
  coords: GeoCoordinates;
  biome: BiomeType;
  foundedDay: number;
  populationCount: number;
  structures: SettlementStructure[];
  energyCapacity: number;
  livingStandards: LivingStandards;
  /** Operation 5 real community storage & welfare feedback */
  storageInventory?: Record<string, number>;
  welfareAlerts?: SettlementWelfareAlert[];
  recentMilestoneDay?: number;
  recentMilestoneTitle?: string | null;
}

export interface CommunityCouncilState {
  coordinatorId: string;
  coordinatorName: string;
  selectionRule: string;
  lastSessionDay: number;
  activeProblem: string;
  activeDecision: string;
  recommendedPriority: GuidancePriority;
  memberStances: Array<{
    homieId: string;
    homieName: string;
    stance: 'support' | 'caution' | 'independent';
    note: string;
  }>;
  decisionHistory: Array<{
    day: number;
    topic: string;
    resolution: string;
    coordinatorName: string;
  }>;
}

export interface EarlyEconomyLedgerEntry {
  id: string;
  day: number;
  fromLabel: string;
  toLabel: string;
  itemLabel: string;
  quantity: number;
  mode: 'community_allocation' | 'barter' | 'guild_transfer';
  note: string;
}

export interface HomieContributionSummary {
  homieName: string;
  foodUnits: number;
  waterUnits: number;
  materialUnits: number;
  craftUnits: number;
  careUnits: number;
  researchUnits: number;
}

export interface FutureEconomicFoundationSpec {
  status: 'architecture_only';
  plannedModules: Array<{
    id: string;
    name: string;
    status: 'architecture_only';
    summary: string;
  }>;
}

export interface EconomyState {
  controlMode: CivilizationControlMode;
  guidancePriority: GuidancePriority;
  monetaryStage: MonetaryStage;
  currencyName: string;
  moneySupply: number;
  inflationRatePct: number;
  communityTreasury: number;
  commodities: Record<CommodityId, MarketCommodity>;
  /** Operation 5 real early-economy exchange ledger & contribution records */
  exchangeLedger?: EarlyEconomyLedgerEntry[];
  contributionRecords?: Record<string, HomieContributionSummary>;
  futureEconomicFoundations?: FutureEconomicFoundationSpec;
}

export interface SpaceMilestone {
  id: string;
  order: number;
  name: string;
  description: string;
  requiredReadiness: number;
  unlocked: boolean;
}

export interface SpaceProgramState {
  readinessScore: number; // 0..100
  astronomicalCatalogCount: number;
  milestones: SpaceMilestone[];
}

export type ChronicleCategory = 'life' | 'science' | 'society' | 'weather' | 'player';

export interface ChronicleEvent {
  id: string;
  day: number;
  hour: number;
  season: SeasonName;
  category: ChronicleCategory;
  title: string;
  detail: string;
  actors: string[];
}

export interface EcosystemMetrics {
  regionalFloraBiomass: number; // 0..100
  preyPopulationIndex: number; // 0..100
  wildlingCount: number;
  biodiversityIndex: number; // 0..100
  carryingCapacity: number;
}

export interface PlayerDirectDirective {
  homieId: string;
  taskKind: HomieTaskKind;
  facilityId: string;
  issuedDay: number;
}

export interface LivingUniverseState {
  version: 3;
  /** Persistent founding-arrival record; absent in worlds created before Operation 7. */
  foundingArrival?: { method: 'transport'; vehicleName: string; status: 'landed' | 'operational' | 'decommissioned'; landedDay: number; coords: GeoCoordinates; history: string };
  seed: string;
  paused: boolean;
  timeScale: SimulationSpeed | 3;
  /** Operation 11 — Single Authoritative Universal Simulation Clock & Offline Checkpoints */
  simulationClock?: SimulationClockState;
  environment: WorldEnvironmentSimState;
  ecosystem: EcosystemMetrics;
  foodWeb: FoodWebState;
  settlement: SettlementState;
  wildlings: WildlingIndividual[];
  homies: HomieIndividual[];
  knowledge: KnowledgeNode[];
  materials: MaterialRecord[];
  inventions: InventionRecord[];
  organizations: OrganizationRecord[];
  economy: EconomyState;
  spaceProgram: SpaceProgramState;
  chronicle: ChronicleEvent[];
  /** Operation 5 Homie Civilization systems */
  council?: CommunityCouncilState;
  teachingSessions?: TeachingSessionRecord[];
  prototypeProjects?: PrototypeProjectRecord[];
  directDirectives?: PlayerDirectDirective[];
  simTelemetry?: SimulationScheduleTelemetry;
  /** Operation 6 planetary Earth-realism state (physics, aquifers, deposits, overlays) */
  earthState?: PlanetaryEarthState;
  /** Operation 8 — Living Population, Genetics, Regional Expeditions, Hybrid Compatibility & Genealogy Archive */
  genealogyArchive?: GenealogyArchive;
  regionalCommunities?: RegionalCommunityRecord[];
  hybridCompatibilityMatrix?: HomieWildlingCompatibilityRecord[];
  /** Operation 9 — Distinct Cultural Inheritance Traditions & AI Scheduler Telemetry */
  culturalTraditions?: CulturalTradition[];
  aiSchedulerStats?: {
    lastTickUpdatedAgents: number;
    totalLivingHomies: number;
    schedulerTierStride: number;
    lastTickCpuMs: number;
  };
  /** Operation 10 — Real Resource-Consuming Living Construction & Underground Foundation */
  constructionProjects?: ConstructionProjectRecord[];
  undergroundFoundation?: UndergroundConstructionFoundation;
  /** Operation 12 — Individual Wealth, Households, Autonomous Businesses & Audited Double-Entry Ledger */
  households?: HouseholdRecord[];
  businesses?: HomieBusinessRecord[];
  auditedLedger?: EconomicTransactionRecord[];
  /** Operations 13–14 — Player Royal Character, Kingdom Dynasty, Treasury, Taxation & Succession */
  royalDynasty?: RoyalDynastyState;
  royalTreasury?: RoyalTreasuryState;
  taxPolicy?: TaxPolicyState;
  kingdomSentiment?: KingdomSentimentState;
  playerCharacterConfig?: PlayerCharacterCreationConfig;
  /** Master Evolution — 6 Founding Clans, Physical Stockpiles, Cam Direct Control, 3-Layer Learning, Wildlife Encounters & Diagnostics */
  clans?: ClanRecord[];
  physicalStockpiles?: PhysicalStockpileRecord[];
  playerControl?: PlayerControlState;
  resourceAudit?: ResourceAuditTelemetry;
  homieWildlingEncounters?: HomieWildlingEncounterRecord[];
  learningTelemetry?: LearningTelemetryState;
  diagnosticLog?: DiagnosticLogEntry[];
}

// ============================================================================
// OPERATION 8 & 15 — LIVING POPULATION, GENETICS, LIFE CYCLES (0-120) & GENEALOGY TYPES
// ============================================================================

export type HomieLifeStage =
  | 'newborn'
  | 'infant'
  | 'child'
  | 'adolescent'
  | 'young_adult'
  | 'adult'
  | 'mature_adult'
  | 'elder'
  | 'deceased';

export type HomieFounderRole =
  | 'special_origin_male'
  | 'special_origin_female'
  | 'regional_founder_male'
  | 'regional_founder_female'
  | 'royal_founder_player'
  | 'royal_founder_spouse'
  | 'descendant'
  | 'hybrid_descendant'
  | 'legacy_founder';

export type HomieAncestryKind = 'homie' | 'homie_wildling_hybrid';

export interface HomieAllelePair {
  locus: string;
  label: string;
  alleleA: string;
  alleleB: string;
  dominantAllele: string;
  expressionMode: 'dominant_recessive' | 'codominant' | 'polygenic';
  expressedLabel: string;
}

export interface HomieGeneticTraits {
  height: number; // 0..100
  bodyProportions: number; // 0..100 (lean -> stocky)
  strength: number; // 0..100
  endurance: number; // 0..100
  agility: number; // 0..100
  intelligence: number; // 0..100
  memory: number; // 0..100
  learningAptitude: number; // 0..100
  curiosity: number; // 0..100
  creativity: number; // 0..100
  problemSolving: number; // 0..100
  socialIntelligence: number; // 0..100
  temperament: number; // 0..100 (calm -> intense)
  courage: number; // 0..100
  cooperation: number; // 0..100
  leadership: number; // 0..100
  coldTolerance: number; // 0..100 (>= 70 indicates strong cold-adapted lineage)
  heatTolerance: number; // 0..100
  diseaseResistance: number; // 0..100
  baselineHealth: number; // 0..100
  metabolism: number; // 0..100 (higher = faster recovery, slightly higher calorie need)
  fertility: number; // 0..100
  lifespanPotential: number; // 58..98 years baseline
  skinPigment: number; // 0..100
  hairPigment: number; // 0..100
  eyePigment: number; // 0..100
}

export interface HomieGenome {
  alleles: HomieAllelePair[];
  traits: HomieGeneticTraits;
  mutationCount: number;
  mutationNotes: string[];
  hybridDonorSpeciesId?: FunctionalSpeciesId | null;
}

export interface HomiePhenotype {
  heightScale: number; // 0.62..1.14 (scales with lifeStage + genetic height)
  buildScale: number; // 0.84..1.16
  skinHex: string;
  hairHex: string;
  eyeHex: string;
  coldAdapted: boolean;
  coldAdaptationRating: number; // 0..100
  coldEnergyRetentionBonus: number; // 0..0.38 reduced cold energy loss
  effectiveStrength: number; // 0..100 (genetics + age + nutrition)
  effectiveEndurance: number;
  effectiveIntelligence: number;
  effectiveCreativity: number;
  effectiveLeadership: number;
  expectedLifespanYears: number;
  fertilityWindowActive: boolean;
  coldCloakRecommended: boolean;
}

export interface HomieGestationState {
  partnerId: string;
  partnerName: string;
  conceptionDay: number;
  expectedBirthDay: number;
  progressPct: number; // 0..100
  isHybrid: boolean;
  hybridSpeciesId?: FunctionalSpeciesId | null;
  note: string;
}

export type HybridCompatibilityLevel =
  | 'fully_compatible'
  | 'compatible_with_limitations'
  | 'rare_limited'
  | 'incompatible'
  | 'unknown_pending_discovery';

export interface HomieWildlingCompatibilityRecord {
  speciesId: FunctionalSpeciesId;
  speciesName: string;
  taxonomicClass: 'mammal' | 'bird' | 'fish' | 'amphibian' | 'reptile' | 'insectoid';
  compatibility: HybridCompatibilityLevel;
  knownToHomies: boolean;
  fertilityImpact: string;
  vigorNotes: string;
  biologicalRationale: string;
  studiedByHomieIds: string[];
  documentedHybridCount: number;
}

export interface BloodlineRecord {
  id: string;
  name: string;
  founderIds: string[];
  founderNames: string[];
  originRegionId: string;
  originRegionName: string;
  isPrimaryOriginLine: boolean;
  coldAdaptedOrigin: boolean;
  foundedDay: number;
  livingCount: number;
  totalBornCount: number;
  maxGeneration: number;
  hybridSpeciesIds: FunctionalSpeciesId[];
}

export interface GenealogyIndividualRecord {
  id: string;
  name: string;
  sex: 'male' | 'female';
  founderRole: HomieFounderRole;
  bloodlineId: string;
  generation: number;
  birthDay: number;
  deathDay: number | null;
  causeOfDeath: string | null;
  alive: boolean;
  parentIds: string[];
  childIds: string[];
  partnerIds: string[];
  originRegionId: string;
  currentRegionId: string;
  ancestryKind: HomieAncestryKind;
  hybridSpeciesId: FunctionalSpeciesId | null;
  hybridLimitations: string[];
  coldAdapted: boolean;
  mutationNotes: string[];
  migrations: Array<{ day: number; fromRegionId: string; toRegionId: string; reason: string }>;
  notableEvents: string[];
  /** Operations 12–15 permanent life cycle, royal status & economic estate history */
  birthDate?: WorldCalendarDate;
  deathDate?: WorldCalendarDate | null;
  ageAtDeathYears?: number | null;
  isRoyalLine?: boolean;
  royalTitle?: RoyalTitle | null;
  lifetimeEarnings?: number;
  lifetimeTaxesPaid?: number;
  finalNetWorth?: number;
  heirIds?: string[];
  inheritanceSummary?: string | null;
  /** Master Evolution — Clan attribution & phenotype appearance snapshot for Family Tree */
  clanId?: string;
  skinHex?: string;
  hairHex?: string;
  eyeHex?: string;
  tunicColorHex?: string;
}

export interface GenealogyArchive {
  originalFounderIds: string[];
  bloodlines: BloodlineRecord[];
  individuals: Record<string, GenealogyIndividualRecord>;
  totalBirths: number;
  totalDeaths: number;
  totalHybridBirths: number;
  maxGeneration: number;
  populationHistory: Array<{
    day: number;
    livingCount: number;
    birthsCumulative: number;
    deathsCumulative: number;
    maxGeneration: number;
  }>;
}

export interface RegionalCommunityRecord {
  id: string;
  name: string;
  regionLabel: string;
  biome: BiomeType;
  coords: GeoCoordinates;
  temperatureC: number;
  habitabilityIndex: number;
  isPrimaryHaven: boolean;
  coldClimate: boolean;
  founderIds: string[];
  memberIds: string[];
  traditionIds: string[];
  specialization: string;
  transportArrival: {
    vehicleName: string;
    landedDay: number;
    status: 'landed' | 'operational' | 'decommissioned';
    coords: GeoCoordinates;
    history: string;
  };
}

// ============================================================================
// OPERATION 9 — AUTONOMOUS INTELLIGENCE, MEMORY & CULTURAL INHERITANCE TYPES
// ============================================================================

export interface HomieMemoryEntry {
  id: string;
  day: number;
  kind: 'short_term' | 'long_term';
  category: 'survival' | 'social' | 'discovery' | 'construction' | 'family' | 'migration' | 'climate';
  summary: string;
  salience: number; // 0..100
  relatedIds: string[];
}

export interface CulturalTradition {
  id: string;
  name: string;
  regionId: string;
  regionName: string;
  domain: 'craft' | 'ecology' | 'social' | 'climate_adaptation' | 'architecture' | 'medicine';
  description: string;
  originDay: number;
  originatorId: string;
  originatorName: string;
  adopterIds: string[];
  passedGenerations: number;
  practicalBonus: string;
}

// ============================================================================
// OPERATION 10 — LIVING CONSTRUCTION, MATERIALS & UNDERGROUND FOUNDATION TYPES
// ============================================================================

export type ConstructionBuildingKind =
  | 'shelter'
  | 'storage'
  | 'workshop'
  | 'farm'
  | 'water_works'
  | 'road'
  | 'bridge'
  | 'gathering_hall'
  | 'defense_wall'
  | 'logistics_depot';

export type ConstructionStage =
  | 'proposed'
  | 'site_prep'
  | 'gathering_materials'
  | 'foundation'
  | 'framing'
  | 'finishing'
  | 'completed'
  | 'halted';

export type ConstructionRole =
  | 'gatherer'
  | 'carrier'
  | 'craftsperson'
  | 'builder'
  | 'specialist';

export interface ConstructionMaterialLine {
  materialId: string;
  materialName: string;
  required: number;
  delivered: number;
  consumed: number;
}

export interface ConstructionSiteEvaluation {
  slopeDeg: number;
  soilStability: number; // 0..100
  drainageScore: number; // 0..100
  climateExposure: number; // 0..100 (higher = harsher wind/cold exposure)
  feasibilityScore: number; // 0..100
  engineeringMultiplier: number; // 0.85..1.45 work multiplier from terrain/soil
  notes: string[];
}

export interface ConstructionWorkerAssignment {
  homieId: string;
  homieName: string;
  role: ConstructionRole;
  laborContributedHours: number;
}

export interface ConstructionProjectRecord {
  id: string;
  name: string;
  kind: ConstructionBuildingKind;
  purpose: string;
  regionId: string;
  regionName: string;
  coords: GeoCoordinates;
  stage: ConstructionStage;
  previousActiveStage?: Exclude<ConstructionStage, 'halted' | 'completed'>;
  haltReason: string | null;
  proposedDay: number;
  startedDay: number | null;
  completedDay: number | null;
  proposedById: string;
  proposedByName: string;
  siteEvaluation: ConstructionSiteEvaluation;
  materials: ConstructionMaterialLine[];
  requiredSkillDomain: HomieSkillDomain;
  minSkillLevel: number;
  totalWorkHours: number;
  completedWorkHours: number;
  assignedWorkers: ConstructionWorkerAssignment[];
  durability: number; // 0..100
  maxDurability: number;
  deteriorationRatePerDay: number;
  lastMaintainedDay: number;
  functionalEffects: {
    housingCapacityBonus?: number;
    storageCapacityBonus?: number;
    foodOutputBonus?: number;
    waterOutputBonus?: number;
    craftSpeedBonus?: number;
    travelSpeedBonus?: number;
    shelterSafetyBonus?: number;
    socialMoraleBonus?: number;
  };
  /** Operation 10 strengthened ownership, material attribution & royal treasury funding */
  ownerType?: 'individual' | 'household' | 'community' | 'royal';
  ownerId?: string;
  ownerName?: string;
  materialContributors?: Array<{
    homieId: string;
    homieName: string;
    materialId: string;
    amount: number;
  }>;
  treasuryFundedCurrency?: number;
  historyLog: Array<{
    day: number;
    actorName: string;
    event: string;
  }>;
}

export interface UndergroundConstructionFoundation {
  status: 'prepared_architecture';
  schemaVersion: 1;
  summary: string;
  excavationTaskContracts: Array<{
    taskType: 'shaft_excavation' | 'tunnel_boring' | 'chamber_carving' | 'ventilation_duct' | 'drainage_sump' | 'timber_stone_shoring';
    requiredRockMechanicsFields: string[];
    collapseRiskModel: string;
    status: 'prepared_architecture';
  }>;
  subsurfaceGeometryHooks: {
    supportsMultiLevelChambers: boolean;
    supportsInsectoidBurrowIntegration: boolean;
    supportsVentilationAndDrainageGraphs: boolean;
    supportsLoadBearingSupportColumns: boolean;
  };
}

// ============================================================================
// OPERATION 11 — UNIVERSAL SIMULATION CLOCK, SPEED & OFFLINE PROGRESSION TYPES
// ============================================================================

export type SimulationSpeed = 0 | 1 | 2 | 5 | 10 | 25 | 50 | 100;
export type ActiveSimulationSpeed = Exclude<SimulationSpeed, 0>;

export interface WorldCalendarDate {
  year: number; // 1-indexed
  season: SeasonName;
  dayOfSeason: number; // 1..15
  dayOfYear: number; // 1..60
  simDay: number; // 1-indexed continuous day
  simHour: number; // 0..23
  simMinute: number; // 0..59
  formatted: string; // e.g. "Year 1 · Spring 1 · 10:30"
}

export interface SimulationClockState {
  /** Authoritative monotonic elapsed simulation hours since Year 1 Spring 1 00:00 */
  totalSimHours: number;
  /** Active speed multiplier (0 = paused) */
  speed: SimulationSpeed;
  /** Speed restored when resuming from pause */
  lastActiveSpeed: ActiveSimulationSpeed;
  /** Distinguishes intentionally paused saves from running saves during offline return */
  pausedByUser: boolean;
  /** Real-world UTC timestamp (ms) of the last successful persisted snapshot */
  lastSavedUtcMs: number;
  /** Monotonic checkpoint of totalSimHours already processed (prevents duplicate catch-up events) */
  lastProcessedCheckpointHours: number;
  /** Real seconds per 1 in-game hour at 1x speed (explicit time conversion: 4s = 1 sim hour -> 0.25h/s) */
  realSecondsPerSimHourAt1x: number;
  /** Days per calendar year (4 seasons * 15 days = 60 days/year) */
  daysPerYear: number;
  /** Bounded list of processed idempotency keys preventing duplicate births/deaths/taxes/builds */
  processedEventKeys: string[];
  /** Total offline catch-up hours applied across save lifetime */
  totalOfflineSimHoursProcessed: number;
}

export interface OfflineProgressSummary {
  realSecondsElapsed: number;
  savedSpeed: SimulationSpeed;
  wasPaused: boolean;
  simHoursSimulated: number;
  simDaysSimulated: number;
  simYearsSimulated: number;
  cappedBySafetyLimit: boolean;
  startDate: WorldCalendarDate;
  endDate: WorldCalendarDate;
  birthsCount: number;
  deathsCount: number;
  constructionsCompleted: number;
  taxesCollectedCurrency: number;
  treasuryDeltaCurrency: number;
  successionEvents: string[];
  notableHighlights: string[];
}

// ============================================================================
// OPERATION 12 — INDIVIDUAL HOMIE WEALTH, INVENTORIES, HOUSEHOLDS & ECONOMY
// ============================================================================

export type ResourceItemKey =
  | 'food'
  | 'fresh_water'
  | 'timber'
  | 'stone_minerals'
  | 'crafted_goods'
  | 'clothing'
  | 'bio_fiber'
  | 'medicinal_herbs';

export type EconomicTransactionKind =
  | 'production'
  | 'wage'
  | 'trade'
  | 'barter'
  | 'purchase'
  | 'construction_material'
  | 'maintenance'
  | 'tax_collection'
  | 'treasury_grant'
  | 'inheritance'
  | 'debt_payment';

export interface EconomicTransactionRecord {
  id: string;
  simDay: number;
  simYear: number;
  kind: EconomicTransactionKind;
  fromEntityId: string;
  fromLabel: string;
  toEntityId: string;
  toLabel: string;
  currencyAmount: number;
  resourceKey?: ResourceItemKey;
  resourceAmount?: number;
  unitPrice?: number;
  taxWithheld?: number;
  note: string;
}

export interface HomieEconomicProfile {
  currency: number;
  savings: number;
  inventory: Record<ResourceItemKey, number>;
  toolsOwned: string[];
  propertyIds: string[];
  businessIds: string[];
  debts: number;
  incomeTotal: number;
  expensesTotal: number;
  taxesPaidTotal: number;
  inheritedWealthTotal: number;
  netWorth: number;
  occupation: string;
  employerBusinessId: string | null;
  recentTransactions: EconomicTransactionRecord[];
}

export interface HouseholdRecord {
  id: string;
  name: string;
  regionId: string;
  headHomieId: string;
  memberIds: string[];
  accessRule: 'equal_adult_access' | 'head_managed' | 'royal_household';
  sharedCurrency: number;
  sharedInventory: Record<ResourceItemKey, number>;
  sharedPropertyIds: string[];
  monthlyIncomeEstimate: number;
  monthlyExpenseEstimate: number;
  isRoyalHousehold: boolean;
}

export type BusinessKind =
  | 'farmstead'
  | 'timber_mill'
  | 'stone_quarry'
  | 'craft_smithy'
  | 'apothecary'
  | 'trading_post';

export interface HomieBusinessRecord {
  id: string;
  name: string;
  kind: BusinessKind;
  regionId: string;
  ownerId: string;
  ownerName: string;
  employeeIds: string[];
  wagePerDay: number;
  operatingCapital: number;
  inventory: Partial<Record<ResourceItemKey, number>>;
  outputResource: ResourceItemKey;
  lifetimeRevenue: number;
  lifetimeExpenses: number;
  lifetimeTaxesPaid: number;
  status: 'active' | 'strained' | 'thriving' | 'closed';
  foundedDay: number;
}

// ============================================================================
// OPERATIONS 13 & 14 — CREATE YOUR HOMIE, KINGDOM, ROYAL DYNASTY & TAXATION
// ============================================================================

export type RoyalTitle = 'King' | 'Queen' | 'Royal Consort' | 'Crown Heir' | 'Royal Scion';

export interface PlayerCharacterCreationConfig {
  name: string;
  sex: 'male' | 'female';
  spouseSeed: string;
  kingdomName?: string;
}

export interface RoyalSpousePreview {
  name: string;
  sex: 'male' | 'female';
  ageYears: number;
  specialty: HomieSpecialty;
  temperamentSummary: string;
  appearanceSummary: string;
  strengths: string[];
  weaknesses: string[];
  startingCurrency: number;
  bloodlineOrigin: string;
  goals: string[];
  traits: HomieGeneticTraits;
  phenotype: HomiePhenotype;
}

export type TaxCategoryId =
  | 'currency_income'
  | 'food_production'
  | 'agriculture'
  | 'timber_plants'
  | 'stone_minerals'
  | 'crafted_goods'
  | 'trade_business'
  | 'other_resources';

export interface RoyalLawRecord {
  id: string;
  name: string;
  description: string;
  enacted: boolean;
  enactedDay: number | null;
  loyaltyDelta: number;
  productivityDeltaPct: number;
  treasuryUpkeepPerDay: number;
}

export interface TaxPolicyState {
  /** Global tax rate from 1% to 100% */
  globalRatePct: number;
  /** Optional independent category overrides (1% to 100%) */
  categoryOverrides: Partial<Record<TaxCategoryId, number>>;
  laws: RoyalLawRecord[];
  lastPolicyChangeDay: number;
}

export interface TaxCollectionRecord {
  id: string;
  simDay: number;
  simYear: number;
  homieId: string;
  homieName: string;
  householdId: string;
  category: TaxCategoryId;
  unit: 'currency' | ResourceItemKey;
  taxableAmount: number;
  ratePct: number;
  amountCollected: number;
  amountRemaining: number;
  transferredToTreasury: number;
}

export interface TreasuryExpenditureRecord {
  id: string;
  simDay: number;
  simYear: number;
  purpose: 'public_project' | 'construction_support' | 'community_aid' | 'law_upkeep';
  targetLabel: string;
  currencySpent: number;
  resourceKey?: ResourceItemKey;
  resourceSpent?: number;
  note: string;
}

export interface RoyalTreasuryState {
  currency: number;
  resources: Record<ResourceItemKey, number>;
  totalTaxCurrencyCollected: number;
  totalTaxResourcesCollected: number;
  totalSpentCurrency: number;
  taxLedger: TaxCollectionRecord[];
  expenditureLedger: TreasuryExpenditureRecord[];
}

export type RebellionRiskLevel =
  | 'calm'
  | 'grumbling'
  | 'protests'
  | 'tax_strike'
  | 'open_rebellion'
  | 'overthrown';

export interface KingdomSentimentState {
  loyaltyScore: number; // 0..100
  unrestScore: number; // 0..100
  productivityMultiplier: number; // 0.32..1.18
  tradeActivityMultiplier: number; // 0.25..1.20
  savingsIncentiveMultiplier: number; // 0.20..1.25
  migrationPressure: number; // 0..100
  rebellionRisk: RebellionRiskLevel;
  overthrown: boolean;
  recentConsequenceNote: string;
}

export interface RulerReignRecord {
  homieId: string;
  name: string;
  title: 'King' | 'Queen';
  generation: number;
  reignStartDay: number;
  reignStartYear: number;
  reignEndDay: number | null;
  reignEndYear: number | null;
  causeOfEnd: string | null;
}

export interface RoyalDynastyState {
  kingdomName: string;
  dynastyName: string;
  royalBloodlineId: string;
  royalHouseholdId: string;
  foundedDay: number;
  foundedYear: number;
  playerFounderId: string;
  consortFounderId: string;
  currentRulerId: string | null;
  currentRulerTitle: 'King' | 'Queen' | 'Interregnum';
  currentConsortId: string | null;
  successionRule: 'eldest_child_primogeniture';
  heirLineIds: string[];
  inInterregnum: boolean;
  interregnumNote: string | null;
  rulerHistory: RulerReignRecord[];
}

// ============================================================================
// MASTER EVOLUTION — 6 FOUNDING CLANS, PHYSICAL STOCKPILES, CAM DIRECT CONTROL,
// 3-LAYER SELF-LEARNING, WILDLIFE ENCOUNTERS & DEVELOPER DIAGNOSTICS
// ============================================================================

export type ClanSettlementTier = 'camp' | 'hearth' | 'hamlet' | 'village' | 'town';

export type ClanDiplomacyStatus = 'allied' | 'trade_partners' | 'friendly' | 'neutral' | 'tense' | 'rival';

export type FoodPreservationMethod = 'raw' | 'dried' | 'smoked' | 'salted' | 'cold_cellar';

export type StockpileKind =
  | 'timber_yard'
  | 'stone_quarry_pile'
  | 'food_granary'
  | 'water_cistern'
  | 'ore_depot'
  | 'workshop_rack';

export interface ClanCulturalKnowledge {
  id: string;
  title: string;
  domain: 'preservation' | 'ecology' | 'construction' | 'crafting' | 'medicine' | 'social';
  strengthPct: number; // 0..100 — decays if unpracticed, strengthened by practice/teaching
  practitionerIds: string[];
  discoveredDay: number;
  lastPracticedDay: number;
  transmissionCount: number;
  failedTransmissions: number;
  practicalEffect: string;
  preservationUnlock?: FoodPreservationMethod;
}

export interface ClanDiplomacyLink {
  targetClanId: string;
  status: ClanDiplomacyStatus;
  trustScore: number; // 0..100
  tradeCount: number;
  crossClanMarriages: number;
  lastInteractionDay: number;
  note: string;
}

export interface ClanRecord {
  id: string;
  name: string;
  isRoyalClan: boolean;
  bloodlineId: string;
  regionId: string;
  regionLabel: string;
  biome: BiomeType;
  homeCoords: GeoCoordinates;
  temperatureC: number;
  habitabilityIndex: number;
  founderIds: string[];
  founderNames: string[];
  foundedDay: number;
  arrivalVehicleName: string;
  arrivalSummary: string;
  bannerColorHex: string;
  accentColorHex: string;
  memberIds: string[];
  livingCount: number;
  historicalTotalCount: number;
  birthsCount: number;
  deathsCount: number;
  migrationsIn: number;
  migrationsOut: number;
  settlementTier: ClanSettlementTier;
  territoryRadiusDeg: number;
  activePreservationMethod: FoodPreservationMethod;
  culturalKnowledge: ClanCulturalKnowledge[];
  knownSpeciesAttitudes: Partial<Record<FunctionalSpeciesId, 'useful' | 'caution' | 'hazardous' | 'neutral'>>;
  diplomacy: Record<string, ClanDiplomacyLink>;
  extinct: boolean;
  extinctDay?: number | null;
  splitFromClanId?: string | null;
  historyLog: Array<{ day: number; event: string }>;
}

export interface PhysicalStockpileRecord {
  id: string;
  clanId: string;
  regionId: string;
  label: string;
  kind: StockpileKind;
  resourceKey: ResourceItemKey;
  coords: GeoCoordinates;
  quantity: number;
  capacity: number;
  /** 0..1 ratio directly driving 3D stockpile mesh stack height/fill visuals */
  visualFillRatio: number;
  /** 0..100 freshness (primarily for food; 100 for durable goods) */
  freshnessPct: number;
  preservationMethod: FoodPreservationMethod;
  spoiledTotal: number;
  lastUpdatedDay: number;
}

export type DirectOrderKind =
  | 'move_to'
  | 'gather'
  | 'store_stockpile'
  | 'eat_drink'
  | 'rest'
  | 'socialize_teach'
  | 'inspect_wildling'
  | 'work_construction';

export interface DirectHomieOrder {
  id: string;
  kind: DirectOrderKind;
  label: string;
  targetCoords: GeoCoordinates;
  targetResource?: ResourceItemKey;
  targetEntityId?: string;
  issuedDay: number;
  issuedSimHour: number;
  progressPct: number; // 0..100
  statusNote: string;
}

export interface PlayerControlState {
  controlledHomieId: string | null;
  mode: 'autonomous' | 'direct';
  activeOrder: DirectHomieOrder | null;
  orderHistory: Array<{ day: number; summary: string }>;
}

export interface HomiePersonalKnowledge {
  knownFoodCoords: GeoCoordinates[];
  knownWaterCoords: GeoCoordinates[];
  knownHazardCoords: GeoCoordinates[];
  speciesAwareness: Partial<
    Record<
      FunctionalSpeciesId,
      {
        encounters: number;
        assessment: 'useful' | 'caution' | 'hazardous' | 'neutral';
        lastSeenDay: number;
      }
    >
  >;
  experimentCount: number;
  failedExperiments: number;
  successfulDiscoveries: number;
  practiceMasteryBonusPct: number; // 0..35 earned purely through practice/learning
}

export interface HomieWildlingEncounterRecord {
  id: string;
  day: number;
  hour: number;
  homieId: string;
  homieName: string;
  clanId: string;
  wildlingId: string;
  wildlingName: string;
  speciesId: FunctionalSpeciesId;
  kind:
    | 'waterhole_sighting'
    | 'curious_camp_visit'
    | 'predator_alert'
    | 'pollination_observation'
    | 'habitat_disturbance'
    | 'protective_coexistence';
  outcome: string;
  learnedAttitude: 'useful' | 'caution' | 'hazardous' | 'neutral';
}

export interface LearningTelemetryState {
  personalExperimentsTotal: number;
  personalBreakthroughsTotal: number;
  socialTeachingAttempts: number;
  socialTeachingSuccesses: number;
  socialTeachingMisunderstandings: number;
  culturalTechniquesAdopted: number;
  culturalTechniquesDecayed: number;
}

export interface ResourceAuditTelemetry {
  totalCreated: number;
  totalConsumed: number;
  totalTransferred: number;
  totalSpoiled: number;
  negativeClampFixes: number;
  conservationOk: boolean;
  lastReconciledDay: number;
  stuckAgentCount: number;
  aiDecisionsLastTick: number;
  failedActionsCount: number;
}

export interface DiagnosticLogEntry {
  id: string;
  simDay: number;
  category: 'sim' | 'ai' | 'resource' | 'spoilage' | 'clan' | 'wildlife' | 'control' | 'save' | 'error';
  severity: 'info' | 'warn' | 'error';
  entityId?: string;
  message: string;
}



