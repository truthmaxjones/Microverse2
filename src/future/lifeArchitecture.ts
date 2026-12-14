import type { BiomeType, GeoCoordinates } from '../types/game';
import type { WildlingBodyFamily, WildlingCovering } from '../types/livingUniverse';

/**
 * Architectural Expansion Contracts for Future Operations (Operation 5+).
 *
 * Operation 4 implements 6 complete live biological families (8 distinct articulated species):
 *   - mammalian (Forest Stalker)
 *   - avian (Prismwing)
 *   - aquatic (Opalfin)
 *   - amphibious (Dewhopper)
 *   - reptilian (Emerald Runner, Obsidian Shellback)
 *   - insectoid (Jewelback, Glimmerdart)
 *
 * The interfaces and registry below define architecture-only expansion contracts
 * for the remaining 6 biological families so future species plug cleanly into the
 * genetics, food web, locomotion, and 3D articulated rig systems without ever
 * misrepresenting unbuilt families as finished live species.
 */

export type LifeCategory = 'wildling' | 'homie';

export type FutureUnbuiltBiologicalFamily =
  | 'serpentine'
  | 'crustacean'
  | 'fungal'
  | 'botanical'
  | 'crystalline'
  | 'exotic';

export interface FutureBiologicalFamilyContract {
  family: FutureUnbuiltBiologicalFamily;
  status: 'architecture_only';
  plannedOperation: string;
  defaultCovering: WildlingCovering;
  locomotionModel: string;
  anatomyHook: string;
  preferredBiomes: BiomeType[];
  plannedEcologicalRole: string;
  reproductiveMode: string;
}

export const FUTURE_BIOLOGICAL_FAMILY_CONTRACTS: Record<
  FutureUnbuiltBiologicalFamily,
  FutureBiologicalFamilyContract
> = {
  serpentine: {
    family: 'serpentine',
    status: 'architecture_only',
    plannedOperation: 'Operation 5 — Arid & Canopy Ambush Fauna',
    defaultCovering: 'scales',
    locomotionModel: 'lateral_undulation_spline',
    anatomyHook: 'multi_vertebra_chain_hinged_jaw',
    preferredBiomes: ['lush_forest', 'arid_basin', 'shoreline'],
    plannedEcologicalRole: 'ambush_predator',
    reproductiveMode: 'sheltered_egg_clutch',
  },
  crustacean: {
    family: 'crustacean',
    status: 'architecture_only',
    plannedOperation: 'Operation 4 — Reef & Benthic Trenches',
    defaultCovering: 'chitin',
    locomotionModel: 'benthic_lateral_walker',
    anatomyHook: 'armored_carapace_paired_chelae_stalk_eyes',
    preferredBiomes: ['coastal_shelf', 'shoreline', 'deep_ocean'],
    plannedEcologicalRole: 'benthic_detritivore',
    reproductiveMode: 'planktonic_larval_release',
  },
  fungal: {
    family: 'fungal',
    status: 'architecture_only',
    plannedOperation: 'Operation 5 — Symbiotic & Exotic Worlds',
    defaultCovering: 'membrane',
    locomotionModel: 'mycelial_drift_and_pulse',
    anatomyHook: 'bioluminescent_cap_tendril_stipe',
    preferredBiomes: ['lush_forest', 'alpine_mountain'],
    plannedEcologicalRole: 'nutrient_cycler_symbiont',
    reproductiveMode: 'windborne_spore_bloom',
  },
  botanical: {
    family: 'botanical',
    status: 'architecture_only',
    plannedOperation: 'Operation 5 — Symbiotic & Exotic Worlds',
    defaultCovering: 'bark',
    locomotionModel: 'rooted_rootwalker_photosynthetic',
    anatomyHook: 'bark_core_canopy_fronds_root_tendrils',
    preferredBiomes: ['lush_forest', 'temperate_plains'],
    plannedEcologicalRole: 'mobile_primary_producer',
    reproductiveMode: 'seeded_pod_dispersal',
  },
  crystalline: {
    family: 'crystalline',
    status: 'architecture_only',
    plannedOperation: 'Operation 5 — Mineral & Crystalline Worlds',
    defaultCovering: 'crystal',
    locomotionModel: 'piezoelectric_resonant_glide',
    anatomyHook: 'faceted_mineral_lattice_resonance_core',
    preferredBiomes: ['alpine_mountain', 'highland_steppe'],
    plannedEcologicalRole: 'lithotrophic_mineral_cycler',
    reproductiveMode: 'harmonic_crystal_budding',
  },
  exotic: {
    family: 'exotic',
    status: 'architecture_only',
    plannedOperation: 'Operation 6 — Deep-Space Exoplanets',
    defaultCovering: 'membrane',
    locomotionModel: 'buoyant_atmospheric_undulation',
    anatomyHook: 'radial_symbiotic_membrane_organelles',
    preferredBiomes: ['highland_steppe', 'deep_ocean'],
    plannedEcologicalRole: 'atmospheric_filter_symbiont',
    reproductiveMode: 'budding_or_fission',
  },
};

export interface GeneticTraitGene {
  locusId: string;
  alleleA: number;
  alleleB: number;
  dominance: number;
  mutationRate: number;
}

export interface GeneticGenome {
  genomeId: string;
  speciesId: string;
  generation: number;
  parentIds: [string, string] | null;
  genes: Record<string, GeneticTraitGene>;
  /** Deterministic phenotype seed derived from genome hash */
  appearanceSeed: number;
}

export interface AnatomyMorphProfile {
  bodyScale: number;
  limbProportions: [number, number, number];
  cranialIndex: number;
  coatOrSkinPrimaryHex: string;
  coatOrSkinAccentHex: string;
  locomotionMode: 'quadruped' | 'biped' | 'avian' | 'aquatic' | 'amphibious' | WildlingBodyFamily;
}

export interface PersonalityProfile {
  curiosity: number;
  sociability: number;
  courage: number;
  industriousness: number;
  temperament: 'calm' | 'playful' | 'territorial' | 'inquisitive' | 'cooperative';
}

/**
 * WILDLINGS: Independently living fauna and extraordinary procedural organisms.
 */
export interface WildlingEntityContract {
  id: string;
  category: 'wildling';
  planetId: string;
  speciesId: string;
  name: string;
  genome: GeneticGenome;
  anatomy: AnatomyMorphProfile;
  personality: PersonalityProfile;
  preferredBiomes: BiomeType[];
  coords: GeoCoordinates;
  ageTicks: number;
  energy: number;
  health: number;
}

export interface HomieRelationshipEdge {
  targetHomieId: string;
  affinity: number;
  bondType: 'family' | 'friend' | 'mentor' | 'rival' | 'partner';
}

/**
 * HOMIES: Intelligent humanoid inhabitants who form families, settlements, and civilizations.
 */
export interface HomieEntityContract {
  id: string;
  category: 'homie';
  planetId: string;
  settlementId: string | null;
  fullName: string;
  genome: GeneticGenome;
  anatomy: AnatomyMorphProfile;
  personality: PersonalityProfile;
  assignedRole: 'forager' | 'builder' | 'explorer' | 'artisan' | 'scholar' | 'caretaker';
  coords: GeoCoordinates;
  relationships: HomieRelationshipEdge[];
  lifeHistoryIds: string[];
}

export interface SettlementContract {
  id: string;
  planetId: string;
  name: string;
  foundedAtIso: string;
  coords: GeoCoordinates;
  biome: BiomeType;
  populationIds: string[];
  techTier: number;
}

/**
 * Mobile-safe population LOD strategy so thousands of simulated organisms
 * can exist in lightweight statistical/regional cohorts while only nearby or
 * inspected individuals instantiate full 3D rigged meshes.
 */
export interface PopulationSimulationContract {
  maxRenderedMeshes: number;
  stepEcosystem(deltaSimHours: number): void;
  queryBiomeCarryingCapacity(planetId: string, biome: BiomeType): number;
}
