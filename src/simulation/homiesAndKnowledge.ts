import type { GeoCoordinates } from '../types/game';
import type {
  CivilizationControlMode,
  FunctionalSpeciesId,
  GuidancePriority,
  HabitatSculptEdit,
  HomieActivity,
  HomieFieldObservation,
  HomieIndividual,
  HomieSpecialty,
  InventionRecord,
  KnowledgeNode,
  MaterialRecord,
  OrganizationRecord,
  RegionalClimateSample,
  ResearchDiscipline,
  SettlementState,
  WildlingIndividual,
} from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';
import { ProceduralPlanetGenerator, directionToLatLon, latLonToDirection } from '../procedural/planetGenerator';
import { wrapLongitude } from './weatherAndSurface';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function createInitialMaterials(): MaterialRecord[] {
  return [
    {
      id: 'mat-timber',
      name: 'Heartwood Timber',
      family: 'fiber',
      discovered: true,
      discoveredByHomieId: 'HOM-03',
      sourceBiome: 'lush_forest',
      properties: {
        strength: 54,
        hardness: 42,
        density: 44,
        flexibility: 68,
        conductivity: 8,
        thermalResistance: 58,
        corrosionResistance: 46,
        biocompatibility: 92,
      },
      scarcity: 22,
      stockpile: 42,
      description: 'Dense elastic woodland timber harvested sustainably from temperate forests.',
    },
    {
      id: 'mat-basalt-ceramic',
      name: 'Kilned Basalt Clay',
      family: 'ceramic',
      discovered: true,
      discoveredByHomieId: 'HOM-02',
      sourceBiome: 'highland_steppe',
      properties: {
        strength: 62,
        hardness: 74,
        density: 68,
        flexibility: 16,
        conductivity: 12,
        thermalResistance: 84,
        corrosionResistance: 88,
        biocompatibility: 76,
      },
      scarcity: 35,
      stockpile: 28,
      description: 'Volcanic siltstone fired into heat-retaining tiles and crucible liners.',
    },
    {
      id: 'mat-silicate-ore',
      name: 'Ferric Silicate Ore',
      family: 'metal',
      discovered: true,
      discoveredByHomieId: 'HOM-06',
      sourceBiome: 'alpine_mountain',
      properties: {
        strength: 82,
        hardness: 78,
        density: 84,
        flexibility: 38,
        conductivity: 66,
        thermalResistance: 76,
        corrosionResistance: 52,
        biocompatibility: 34,
      },
      scarcity: 56,
      stockpile: 16,
      description: 'Iron-bearing highland ore smeltable into structural pins, axles, and springs.',
    },
    {
      id: 'mat-stalker-fiber',
      name: 'Stalker Shed Bio-Fiber',
      family: 'biological',
      discovered: true,
      discoveredByHomieId: 'HOM-01',
      sourceBiome: 'lush_forest',
      properties: {
        strength: 66,
        hardness: 24,
        density: 22,
        flexibility: 94,
        conductivity: 10,
        thermalResistance: 90,
        corrosionResistance: 78,
        biocompatibility: 98,
      },
      scarcity: 64,
      stockpile: 9,
      description:
        'Hollow hydrophobic undercoat naturally molted by Forest Stalkers; superior thermal insulation and suture weave.',
    },
    {
      id: 'mat-quartz-crystal',
      name: 'Resonant Silica Crystal',
      family: 'crystal',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'arid_basin',
      properties: {
        strength: 58,
        hardness: 88,
        density: 56,
        flexibility: 12,
        conductivity: 72,
        thermalResistance: 86,
        corrosionResistance: 96,
        biocompatibility: 60,
      },
      scarcity: 78,
      stockpile: 0,
      description: 'Clear piezoelectric prism lattice suited for optical lenses and timing oscillators.',
    },
    {
      id: 'mat-copper-alloy',
      name: 'Conductive Bronze-Alloy',
      family: 'alloy',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'highland_steppe',
      properties: {
        strength: 76,
        hardness: 68,
        density: 82,
        flexibility: 54,
        conductivity: 92,
        thermalResistance: 78,
        corrosionResistance: 80,
        biocompatibility: 48,
      },
      scarcity: 72,
      stockpile: 0,
      description: 'Smelted copper-tin alloy drawing cleanly into coils, conduits, and precision bearings.',
    },
    {
      id: 'mat-bio-composite',
      name: 'Lumen-Resin Composite',
      family: 'composite',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'lush_forest',
      properties: {
        strength: 86,
        hardness: 72,
        density: 36,
        flexibility: 78,
        conductivity: 34,
        thermalResistance: 88,
        corrosionResistance: 92,
        biocompatibility: 90,
      },
      scarcity: 84,
      stockpile: 0,
      description:
        'Lightweight laminate bonding Forest Stalker bio-fiber with polymerized canopy fungus resin.',
    },
    {
      id: 'mat-aeroglass',
      name: 'Tempered Optical Glass',
      family: 'glass',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'shoreline',
      properties: {
        strength: 64,
        hardness: 82,
        density: 54,
        flexibility: 20,
        conductivity: 16,
        thermalResistance: 80,
        corrosionResistance: 95,
        biocompatibility: 84,
      },
      scarcity: 66,
      stockpile: 0,
      description: 'High-clarity fused coastal silica enabling telescopes, greenhouses, and sterile vials.',
    },
    {
      id: 'mat-prismwing-plume',
      name: 'Molted Prismwing Plume',
      family: 'biological',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'lush_forest',
      properties: {
        strength: 52,
        hardness: 20,
        density: 12,
        flexibility: 96,
        conductivity: 14,
        thermalResistance: 74,
        corrosionResistance: 82,
        biocompatibility: 98,
      },
      scarcity: 70,
      stockpile: 0,
      description:
        'Naturally molted iridescent feather barbs whose micro-vane geometry inspires lightweight aerodynamic surfaces.',
    },
    {
      id: 'mat-dewhopper-biogel',
      name: 'Amphibious Dew Bio-Gel',
      family: 'biological',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'shoreline',
      properties: {
        strength: 30,
        hardness: 12,
        density: 42,
        flexibility: 98,
        conductivity: 22,
        thermalResistance: 64,
        corrosionResistance: 86,
        biocompatibility: 99,
      },
      scarcity: 74,
      stockpile: 0,
      description:
        'Moisture-sealing antimicrobial secretion gathered harmlessly from Dewhopper resting reeds for wound salves.',
    },
    {
      id: 'mat-runner-scale',
      name: 'Emerald Runner Molted Keratin',
      family: 'biological',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'temperate_plains',
      properties: {
        strength: 62,
        hardness: 58,
        density: 28,
        flexibility: 88,
        conductivity: 12,
        thermalResistance: 82,
        corrosionResistance: 84,
        biocompatibility: 94,
      },
      scarcity: 68,
      stockpile: 0,
      description:
        'Naturally shed micro-lamellar reptile scales offering high traction, abrasion resistance, and sunlit heat reflection.',
    },
    {
      id: 'mat-obsidian-scute',
      name: 'Obsidian Shellback Mineral Scute',
      family: 'biological',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'highland_steppe',
      properties: {
        strength: 92,
        hardness: 90,
        density: 80,
        flexibility: 18,
        conductivity: 24,
        thermalResistance: 96,
        corrosionResistance: 94,
        biocompatibility: 74,
      },
      scarcity: 82,
      stockpile: 0,
      description:
        'Biomineralized basaltic carapace fragments weathered from ancient Obsidian Shellbacks; ideal for heat shields.',
    },
    {
      id: 'mat-jewel-chitin',
      name: 'Iridescent Jewelback Chitin',
      family: 'biological',
      discovered: false,
      discoveredByHomieId: null,
      sourceBiome: 'lush_forest',
      properties: {
        strength: 74,
        hardness: 72,
        density: 24,
        flexibility: 68,
        conductivity: 18,
        thermalResistance: 70,
        corrosionResistance: 92,
        biocompatibility: 95,
      },
      scarcity: 66,
      stockpile: 0,
      description:
        'Naturally molted photonic beetle exoskeletons whose layered chitin refracts sunlight without pigment fading.',
    },
  ];
}

export function createInitialKnowledge(): KnowledgeNode[] {
  return [
    {
      id: 'kn-stalker-fiber-insulation',
      title: 'Hollow Bio-Fiber Thermal Retention',
      discipline: 'ecology',
      tier: 'individual',
      summary:
        'Microscopic hollow channels in molted Forest Stalker fur trap warm air and repel storm rain.',
      discovererId: 'HOM-01',
      discovererName: 'Orin',
      contributorIds: ['HOM-01'],
      discoveredDay: 1,
      locationLabel: 'Verdant Haven Forest Margin',
      materialsInvolved: ['mat-stalker-fiber'],
      experimentAttempts: 4,
      failedAttempts: 1,
      practicalApplications: ['Insulated shelters', 'Cold-weather field wraps'],
      synthesizedFromIds: [],
    },
    {
      id: 'kn-basalt-heat-retention',
      title: 'Basalt Kiln Thermal Capacitance',
      discipline: 'materials',
      tier: 'individual',
      summary:
        'Kiln-fired highland basalt clay stores solar and hearth heat for hours without fracturing.',
      discovererId: 'HOM-02',
      discovererName: 'Brannik',
      contributorIds: ['HOM-02'],
      discoveredDay: 1,
      locationLabel: 'Haven Smelting Terrace',
      materialsInvolved: ['mat-basalt-ceramic', 'mat-silicate-ore'],
      experimentAttempts: 5,
      failedAttempts: 2,
      practicalApplications: ['Controlled kilns', 'Thermal water boilers'],
      synthesizedFromIds: [],
    },
    {
      id: 'kn-terrace-irrigation',
      title: 'Contour Rainwater Catchments',
      discipline: 'agriculture',
      tier: 'shared',
      summary:
        'Terraced loam channels slow storm runoff and preserve root moisture across dry spells.',
      discovererId: 'HOM-03',
      discovererName: 'Talia',
      contributorIds: ['HOM-03', 'HOM-02'],
      discoveredDay: 1,
      locationLabel: 'Verdant Haven Terraces',
      materialsInvolved: ['mat-timber', 'mat-basalt-ceramic'],
      experimentAttempts: 3,
      failedAttempts: 1,
      practicalApplications: ['Drought-resilient crops', 'Freshwater storage'],
      synthesizedFromIds: [],
    },
    {
      id: 'kn-botanical-antiseptic',
      title: 'Canopy Fern Antiseptic Infusions',
      discipline: 'medicine',
      tier: 'individual',
      summary:
        'Steeped shade-fern alkaloids accelerate wound recovery and purify boiled stream water.',
      discovererId: 'HOM-04',
      discovererName: 'Sera',
      contributorIds: ['HOM-04'],
      discoveredDay: 1,
      locationLabel: 'Haven Apothecary',
      materialsInvolved: ['mat-timber'],
      experimentAttempts: 6,
      failedAttempts: 2,
      practicalApplications: ['Field bandages', 'Water purification'],
      synthesizedFromIds: [],
    },
  ];
}

interface DiscoveryBlueprint {
  id: string;
  title: string;
  discipline: ResearchDiscipline;
  specialtyAffinity: HomieSpecialty;
  summary: string;
  materialsInvolved: string[];
  unlockMaterialId?: string;
  practicalApplications: string[];
}

const DISCOVERY_CATALOG: ReadonlyArray<DiscoveryBlueprint> = [
  {
    id: 'kn-mechanical-expansion',
    title: 'Steam-Piston Mechanical Expansion',
    discipline: 'mechanics',
    specialtyAffinity: 'engineer',
    summary:
      'Pressurized vapor inside sealed ferric cylinders drives repeatable rotary motion.',
    materialsInvolved: ['mat-silicate-ore', 'mat-basalt-ceramic'],
    practicalApplications: ['Rotary pumps', 'Automated grain mills'],
  },
  {
    id: 'kn-optical-refraction',
    title: 'Curved Silica Optical Refraction',
    discipline: 'astronomy',
    specialtyAffinity: 'scientist',
    summary:
      'Polished silica lenses bend starlight cleanly, resolving neighboring moons and orbital bands.',
    materialsInvolved: ['mat-quartz-crystal', 'mat-aeroglass'],
    unlockMaterialId: 'mat-aeroglass',
    practicalApplications: ['Planetary observatories', 'Microscopy'],
  },
  {
    id: 'kn-piezo-resonance',
    title: 'Piezoelectric Crystal Charge',
    discipline: 'energy',
    specialtyAffinity: 'scientist',
    summary:
      'Compressing arid-basin silica crystals generates measurable electrical potential.',
    materialsInvolved: ['mat-quartz-crystal'],
    unlockMaterialId: 'mat-quartz-crystal',
    practicalApplications: ['Precision clocks', 'Weather sensors'],
  },
  {
    id: 'kn-conductive-smelting',
    title: 'Alloyed Conduit Smelting',
    discipline: 'materials',
    specialtyAffinity: 'explorer',
    summary:
      'Blending highland copper veins with tin produces ductile low-resistance metallic wire.',
    materialsInvolved: ['mat-copper-alloy', 'mat-silicate-ore'],
    unlockMaterialId: 'mat-copper-alloy',
    practicalApplications: ['Electrical coils', 'Dynamo windings'],
  },
  {
    id: 'kn-lumen-polymerization',
    title: 'Bio-Resin Composite Curing',
    discipline: 'materials',
    specialtyAffinity: 'naturalist',
    summary:
      'Curing forest fungal exudate around Stalker bio-fiber forms ultra-lightweight structural shells.',
    materialsInvolved: ['mat-stalker-fiber', 'mat-bio-composite'],
    unlockMaterialId: 'mat-bio-composite',
    practicalApplications: ['Glider ribs', 'Weatherproof domes'],
  },
  {
    id: 'kn-microbial-sterilization',
    title: 'Thermal Sterilization & Inoculation',
    discipline: 'medicine',
    specialtyAffinity: 'medic',
    summary:
      'Sustained ceramic steam sterilization eliminates waterborne pathogens and extends lifespan.',
    materialsInvolved: ['mat-basalt-ceramic', 'mat-stalker-fiber'],
    practicalApplications: ['Community clinics', 'Sanitary water grids'],
  },
  {
    id: 'kn-nitrogen-rotation',
    title: 'Symbiotic Soil Nitrogen Cycling',
    discipline: 'agriculture',
    specialtyAffinity: 'farmer',
    summary:
      'Alternating root legumes with canopy mulch doubles seasonal yield without exhausting loam.',
    materialsInvolved: ['mat-timber'],
    practicalApplications: ['Surplus granaries', 'Stable food pricing'],
  },
  {
    id: 'kn-orbital-mechanics',
    title: 'Elliptical Orbital Ephemeris',
    discipline: 'astronomy',
    specialtyAffinity: 'scientist',
    summary:
      'Long-baseline observations map Genesis’s sister worlds and predict launch transfer windows.',
    materialsInvolved: ['mat-aeroglass', 'mat-quartz-crystal'],
    practicalApplications: ['Star charts', 'Interplanetary telemetry'],
  },
  {
    id: 'kn-prismwing-pollination',
    title: 'Prismwing Canopy Pollination Symbiosis',
    discipline: 'ecology',
    specialtyAffinity: 'naturalist',
    summary:
      'Foraging Prismwings transfer pollen across elevated groves, doubling seed dispersal and forest resilience.',
    materialsInvolved: ['mat-prismwing-plume'],
    unlockMaterialId: 'mat-prismwing-plume',
    practicalApplications: ['Orchard pollination', 'Aerodynamic glider vanes'],
  },
  {
    id: 'kn-wildling-genetics',
    title: 'Mendelian Trait Inheritance in Wildlings',
    discipline: 'ecology',
    specialtyAffinity: 'scientist',
    summary:
      'Comparing multi-generation Forest Stalker and Prismwing lineages reveals dominant markings and polygenic endurance.',
    materialsInvolved: ['mat-stalker-fiber', 'mat-prismwing-plume'],
    practicalApplications: ['Selective habitat conservation', 'Ecological forecasting'],
  },
  {
    id: 'kn-amphibious-salve',
    title: 'Dewhopper Dermal Hydro-Antiseptic',
    discipline: 'medicine',
    specialtyAffinity: 'medic',
    summary:
      'Trace bioluminescent peptides in shoreline Dewhopper resting moisture accelerate skin and burn recovery.',
    materialsInvolved: ['mat-dewhopper-biogel'],
    unlockMaterialId: 'mat-dewhopper-biogel',
    practicalApplications: ['Hydro-seal field bandages', 'Drought hydration care'],
  },
  {
    id: 'kn-opalfin-currents',
    title: 'Coastal Shelf Spawning & Plankton Currents',
    discipline: 'ecology',
    specialtyAffinity: 'explorer',
    summary:
      'Opalfin schools track nutrient-rich coastal upwellings and shift depth cleanly before storms arrive.',
    materialsInvolved: ['mat-aeroglass'],
    practicalApplications: ['Storm forecasting', 'Sustainable coastal fisheries'],
  },
  {
    id: 'kn-reptilian-thermoregulation',
    title: 'Reptilian Solar Thermoregulation & Adhesion',
    discipline: 'ecology',
    specialtyAffinity: 'naturalist',
    summary:
      'Emerald Runners bask on sunlit outcrops to power agile sprints and use micro-lamellar claws to scale rock faces.',
    materialsInvolved: ['mat-runner-scale'],
    unlockMaterialId: 'mat-runner-scale',
    practicalApplications: ['Passive solar surfaces', 'High-grip climbing pads'],
  },
  {
    id: 'kn-obsidian-mineral-armor',
    title: 'Volcanic Biomineral Carapace Trade-Offs',
    discipline: 'materials',
    specialtyAffinity: 'explorer',
    summary:
      'Obsidian Shellbacks trade sprint speed for dense silicate-reinforced domes that deter predators and survive highland heat.',
    materialsInvolved: ['mat-obsidian-scute', 'mat-basalt-ceramic'],
    unlockMaterialId: 'mat-obsidian-scute',
    practicalApplications: ['High-heat kiln shields', 'Impact-resistant tiles'],
  },
  {
    id: 'kn-hexapod-decomposer-cycle',
    title: 'Jewelback Detritus Cycling & Soil Fertility',
    discipline: 'agriculture',
    specialtyAffinity: 'farmer',
    summary:
      'Six-legged Jewelback beetles break down fallen leaf litter into rich humus while carrying pollen along forest edges.',
    materialsInvolved: ['mat-jewel-chitin', 'mat-timber'],
    unlockMaterialId: 'mat-jewel-chitin',
    practicalApplications: ['Accelerated composting', 'Photonic weather coatings'],
  },
  {
    id: 'kn-aerial-insect-pollination',
    title: 'Four-Wing Hover Kinematics & Wetland Balance',
    discipline: 'ecology',
    specialtyAffinity: 'scientist',
    summary:
      'Glimmerdarts oscillate independent fore and hind wings to hover over reeds, pollinating blooms while balancing micro-prey.',
    materialsInvolved: ['mat-jewel-chitin', 'mat-prismwing-plume'],
    practicalApplications: ['Wetland health indicators', 'Micro-rotor aerodynamics'],
  },
  {
    id: 'kn-habitat-restoration-ecology',
    title: 'Micro-Habitat Sculpting & Niche Restoration',
    discipline: 'ecology',
    specialtyAffinity: 'naturalist',
    summary:
      'Localized freshwater pools, sunlit basking rocks, and sheltered logs measurably raise species suitability and genetic resilience.',
    materialsInvolved: ['mat-timber', 'mat-basalt-ceramic'],
    practicalApplications: ['Targeted species sanctuaries', 'Watershed stewardship'],
  },
];

interface InventionBlueprint {
  id: string;
  name: string;
  discipline: InventionRecord['discipline'];
  requiredKnowledgeIds: [string, string];
  requiredMaterialIds: string[];
  description: string;
  productionMethod: string;
  capabilities: string[];
  limitations: string[];
  practicalUses: string[];
  effect: InventionRecord['effect'];
}

/**
 * Procedural invention recipes triggered ONLY when Homies actually hold & share the prerequisite knowledge nodes.
 */
const INVENTION_SYNTHESIS_RECIPES: ReadonlyArray<InventionBlueprint> = [
  {
    id: 'inv-insulated-thermal-boiler',
    name: 'Bio-Insulated Geothermal Boiler',
    discipline: 'energy_storage',
    requiredKnowledgeIds: ['kn-stalker-fiber-insulation', 'kn-basalt-heat-retention'],
    requiredMaterialIds: ['mat-stalker-fiber', 'mat-basalt-ceramic'],
    description:
      'Combines kiln-fired basalt thermal cores with woven Forest Stalker bio-fiber jacketing to store clean steam heat overnight.',
    productionMethod: 'Kiln-cast ceramic chamber wrapped in braided bio-fiber sleeves.',
    capabilities: ['Sustains habitat warmth in storms', 'Cuts timber fuel burn by 35%'],
    limitations: ['Requires periodic bio-fiber re-weaves', 'Moderate pressure ceiling'],
    practicalUses: ['Greenhouse heating', 'Clean water boiling', 'Workshop power'],
    effect: { energyCapacityBonus: 24, healthBonus: 6 },
  },
  {
    id: 'inv-hydro-filtration-mill',
    name: 'Antiseptic Terrace Waterworks',
    discipline: 'agricultural',
    requiredKnowledgeIds: ['kn-terrace-irrigation', 'kn-botanical-antiseptic'],
    requiredMaterialIds: ['mat-timber', 'mat-basalt-ceramic'],
    description:
      'Gravity-fed ceramic cisterns infused with botanical sand-filters deliver purified drinking and irrigation water.',
    productionMethod: 'Segmented clay aqueducts packed with charcoal and fern-alkaloid gravel.',
    capabilities: ['Raises water safety above 90%', 'Buffers drought crop losses'],
    limitations: ['Needs manual sediment flushing after storms'],
    practicalUses: ['Settlement drinking supply', 'Terrace crop irrigation'],
    effect: { foodOutputBonus: 22, healthBonus: 12 },
  },
  {
    id: 'inv-rotary-steam-loom',
    name: 'Ferric Steam-Driven Workshop Engine',
    discipline: 'mechanical',
    requiredKnowledgeIds: ['kn-mechanical-expansion', 'kn-basalt-heat-retention'],
    requiredMaterialIds: ['mat-silicate-ore', 'mat-basalt-ceramic'],
    description:
      'Compact vapor-expansion cylinder turning forged ferric flywheels to power saws, looms, and ore crushers.',
    productionMethod: 'Sand-cast ferric cylinder mated to ceramic insulated firebox.',
    capabilities: ['Multiplies tool output by 2x', 'Accelerates structural fabrication'],
    limitations: ['High silicate ore wear on unlubricated pistons'],
    practicalUses: ['Tool manufacturing', 'Water pumping', 'Material refining'],
    effect: { energyCapacityBonus: 32, researchSpeedBonus: 14 },
  },
  {
    id: 'inv-crystalline-dynamo',
    name: 'Alloy-Coil Piezo Micro-Dynamo',
    discipline: 'electrical',
    requiredKnowledgeIds: ['kn-piezo-resonance', 'kn-conductive-smelting'],
    requiredMaterialIds: ['mat-quartz-crystal', 'mat-copper-alloy'],
    description:
      'Wound bronze-alloy coils paired with resonant crystal regulators generate steady low-voltage DC power.',
    productionMethod: 'Drawn alloy wire wound around ferric cores with crystal rectifier.',
    capabilities: ['Powers nocturnal research labs', 'Enables weather telemetry beacons'],
    limitations: ['Crystal supply constrains grid expansion'],
    practicalUses: ['Observatory lighting', 'Electrochemical metallurgy', 'Signal relays'],
    effect: { energyCapacityBonus: 42, researchSpeedBonus: 20, spaceReadinessBonus: 14 },
  },
  {
    id: 'inv-refracting-observatory',
    name: 'Twin-Lens Planetary Observatory',
    discipline: 'aerospace',
    requiredKnowledgeIds: ['kn-optical-refraction', 'kn-orbital-mechanics'],
    requiredMaterialIds: ['mat-aeroglass', 'mat-quartz-crystal'],
    description:
      'Ground tempered-glass doublet telescope mounted on a geared ferric meridian ring to chart neighboring worlds.',
    productionMethod: 'Hand-figured optical glass lenses housed in composite tubes.',
    capabilities: ['Catalogs sister planets in real time', 'Computes orbital launch windows'],
    limitations: ['Obscured during cyclonic storm cover'],
    practicalUses: ['Deep-space cartography', 'Navigation calibration'],
    effect: { researchSpeedBonus: 18, spaceReadinessBonus: 26 },
  },
  {
    id: 'inv-composite-atmospheric-glider',
    name: 'Bio-Composite Stratospheric Probe',
    discipline: 'aerospace',
    requiredKnowledgeIds: ['kn-lumen-polymerization', 'kn-mechanical-expansion'],
    requiredMaterialIds: ['mat-bio-composite', 'mat-stalker-fiber'],
    description:
      'Featherweight lumen-resin airframe lifting barometric sensors above cloud strata to map upper-atmosphere winds.',
    productionMethod: 'Molded fiber-resin spars cured over carved heartwood jigs.',
    capabilities: ['Forecasts storms early', 'Validates aerodynamic flight shells'],
    limitations: ['Uncrewed experimental payload capacity'],
    practicalUses: ['Atmospheric research', 'Aerospace materials testing'],
    effect: { researchSpeedBonus: 14, spaceReadinessBonus: 24 },
  },
  {
    id: 'inv-sterile-bio-clinic',
    name: 'Steam-Sterilized Apothecary Clinic',
    discipline: 'medical',
    requiredKnowledgeIds: ['kn-microbial-sterilization', 'kn-botanical-antiseptic'],
    requiredMaterialIds: ['mat-basalt-ceramic', 'mat-stalker-fiber'],
    description:
      'Pressurized autoclave chambers and breathable bio-fiber dressings drastically reduce infection and boost longevity.',
    productionMethod: 'Sealed ceramic steam vessel with woven sterile filtration drapes.',
    capabilities: ['Raises settlement healthcare index', 'Protects explorers in harsh biomes'],
    limitations: ['Depends on steady medicinal herb harvests'],
    practicalUses: ['Preventive medicine', 'Expedition medical kits'],
    effect: { healthBonus: 24 },
  },
];

export function createInitialSettlementAndHomies(
  generator: ProceduralPlanetGenerator,
  anchorCoords: GeoCoordinates,
  seed: string,
): { settlement: SettlementState; homies: HomieIndividual[] } {
  const anchorDir = latLonToDirection(anchorCoords.lat, anchorCoords.lon);
  const sample = generator.sampleDirection(anchorDir[0], anchorDir[1], anchorDir[2]);
  const rng = createSeededRng(`${seed}:homies_init`);

  const settlement: SettlementState = {
    id: 'SET-VERDANT-HAVEN',
    name: 'Verdant Haven',
    coords: anchorCoords,
    biome: sample.biome,
    foundedDay: 1,
    populationCount: 6,
    structures: [
      { id: 'str-habitat', name: 'Timber-Clay Commons', kind: 'habitat', level: 1, condition: 94 },
      { id: 'str-farm', name: 'Contour Terrace Plots', kind: 'farm', level: 1, condition: 92 },
      { id: 'str-workshop', name: 'Basalt Kiln Workshop', kind: 'workshop', level: 1, condition: 90 },
      { id: 'str-clinic', name: 'Botanical Apothecary', kind: 'clinic', level: 1, condition: 91 },
      { id: 'str-observatory', name: 'Meridian Cairn Lookout', kind: 'observatory', level: 1, condition: 88 },
    ],
    energyCapacity: 28,
    livingStandards: {
      nutrition: 76,
      waterSafety: 78,
      sanitation: 72,
      healthcare: 74,
      housing: 75,
      education: 68,
      environmentalQuality: 86,
    },
  };

  const founders: Array<{
    id: string;
    name: string;
    specialty: HomieSpecialty;
    ageYears: number;
    tunic: string;
    accent: string;
    initialKnowledge: string[];
    goal: string;
    latOff: number;
    lonOff: number;
  }> = [
    {
      id: 'HOM-01',
      name: 'Orin',
      specialty: 'naturalist',
      ageYears: 27,
      tunic: '#2f855a',
      accent: '#a7f3d0',
      initialKnowledge: ['kn-stalker-fiber-insulation'],
      goal: 'Study Forest Stalker behavior and non-lethal bio-fiber ecology.',
      latOff: 1.6,
      lonOff: 1.4,
    },
    {
      id: 'HOM-02',
      name: 'Brannik',
      specialty: 'engineer',
      ageYears: 31,
      tunic: '#c05621',
      accent: '#fbd38d',
      initialKnowledge: ['kn-basalt-heat-retention', 'kn-terrace-irrigation'],
      goal: 'Combine thermal ceramics with rotary mechanical power.',
      latOff: -1.4,
      lonOff: 1.8,
    },
    {
      id: 'HOM-03',
      name: 'Talia',
      specialty: 'farmer',
      ageYears: 25,
      tunic: '#975a16',
      accent: '#fef08a',
      initialKnowledge: ['kn-terrace-irrigation'],
      goal: 'Expand drought-resilient terraces for Verdant Haven.',
      latOff: 1.2,
      lonOff: -1.8,
    },
    {
      id: 'HOM-04',
      name: 'Sera',
      specialty: 'medic',
      ageYears: 29,
      tunic: '#2b6cb0',
      accent: '#bfdbfe',
      initialKnowledge: ['kn-botanical-antiseptic'],
      goal: 'Purify stream water and develop sterile botanical remedies.',
      latOff: -1.7,
      lonOff: -1.3,
    },
    {
      id: 'HOM-05',
      name: 'Kaelen',
      specialty: 'scientist',
      ageYears: 24,
      tunic: '#553c9a',
      accent: '#ddd6fe',
      initialKnowledge: [],
      goal: 'Investigate crystal optics and chart Genesis’s sister planets.',
      latOff: 0.4,
      lonOff: 2.3,
    },
    {
      id: 'HOM-06',
      name: 'Lyra',
      specialty: 'explorer',
      ageYears: 26,
      tunic: '#0f766e',
      accent: '#99f6e4',
      initialKnowledge: [],
      goal: 'Survey highland ore ridges and coastal silica sands.',
      latOff: -0.6,
      lonOff: -2.4,
    },
  ];

  const homies: HomieIndividual[] = founders.map((f, idx) => {
    const baseSkills: Record<HomieSpecialty, number> = {
      naturalist: 26 + Math.floor(rng() * 18),
      engineer: 26 + Math.floor(rng() * 18),
      farmer: 26 + Math.floor(rng() * 18),
      medic: 26 + Math.floor(rng() * 18),
      scientist: 26 + Math.floor(rng() * 18),
      explorer: 26 + Math.floor(rng() * 18),
    };
    baseSkills[f.specialty] = 66 + Math.floor(rng() * 20);

    const coords: GeoCoordinates = {
      lat: clamp(anchorCoords.lat + f.latOff, -62, 62),
      lon: wrapLongitude(anchorCoords.lon + f.lonOff),
    };

    const relationships: HomieIndividual['relationships'] = founders
      .filter((other) => other.id !== f.id)
      .slice(0, 3)
      .map((other, rIdx) => ({
        targetId: other.id,
        targetType: 'homie',
        affinity: 52 + ((idx + rIdx * 7) % 24),
        label: rIdx === 0 ? 'friend' : 'colleague',
      }));

    return {
      id: f.id,
      name: f.name,
      specialty: f.specialty,
      ageYears: f.ageYears,
      tunicColorHex: f.tunic,
      accentColorHex: f.accent,
      coords,
      homeCoords: { ...anchorCoords },
      headingRad: rng() * Math.PI * 2,
      needs: {
        energy: 78 + Math.floor(rng() * 16),
        nutrition: 76 + Math.floor(rng() * 16),
        hydration: 78 + Math.floor(rng() * 16),
        health: 92 + Math.floor(rng() * 8),
        morale: 76 + Math.floor(rng() * 16),
      },
      personality: {
        curiosity: 62 + Math.floor(rng() * 32),
        cooperation: 64 + Math.floor(rng() * 30),
        diligence: 60 + Math.floor(rng() * 32),
        boldness: 48 + Math.floor(rng() * 40),
      },
      skills: baseSkills,
      activity: f.specialty === 'farmer' ? 'farming' : f.specialty === 'naturalist' ? 'observing_wildlings' : 'researching',
      statusLine: `${f.name} is establishing field stations in Verdant Haven.`,
      knownKnowledgeIds: [...f.initialKnowledge],
      goals: [f.goal],
      memories: [`Day 1: Co-founded Verdant Haven in ${sample.biome.replace(/_/g, ' ')}.`],
      relationships,
      organizationId: null,
      activeObservationTargetId: null,
      activeObservationCoords: null,
      fieldResearchProgress: f.specialty === 'naturalist' || f.specialty === 'scientist' ? 22 : 10,
      observedSpeciesIds: [],
      fieldNotes: [],
    };
  });

  return { settlement, homies };
}

export interface HomiesStepResult {
  homies: HomieIndividual[];
  knowledge: KnowledgeNode[];
  materials: MaterialRecord[];
  inventions: InventionRecord[];
  organizations: OrganizationRecord[];
  settlement: SettlementState;
  events: Array<{ category: 'science' | 'society' | 'life'; title: string; detail: string; actors: string[] }>;
}

/**
 * Steps autonomous Homies, individual research, social knowledge propagation, material discoveries,
 * emergent collaborative inventions, and independent research organizations.
 */
export function stepHomiesAndKnowledge(params: {
  homies: HomieIndividual[];
  knowledge: KnowledgeNode[];
  materials: MaterialRecord[];
  inventions: InventionRecord[];
  organizations: OrganizationRecord[];
  settlement: SettlementState;
  wildlings: WildlingIndividual[];
  habitatSculptEdits?: HabitatSculptEdit[];
  generator: ProceduralPlanetGenerator;
  settlementClimate: RegionalClimateSample;
  simDay: number;
  simHour: number;
  controlMode: CivilizationControlMode;
  guidancePriority: GuidancePriority;
  deltaSimHours: number;
  rng: () => number;
}): HomiesStepResult {
  const {
    generator,
    settlementClimate,
    simDay,
    simHour,
    guidancePriority,
    deltaSimHours,
    rng,
    wildlings,
    habitatSculptEdits = [],
  } = params;

  const knowledge = params.knowledge.map((k) => ({
    ...k,
    contributorIds: [...k.contributorIds],
    materialsInvolved: [...k.materialsInvolved],
  }));
  const materials = params.materials.map((m) => ({ ...m, properties: { ...m.properties } }));
  const inventions = [...params.inventions];
  const organizations = params.organizations.map((o) => ({ ...o, memberIds: [...o.memberIds] }));
  const settlement: SettlementState = {
    ...params.settlement,
    structures: params.settlement.structures.map((s) => ({ ...s })),
    livingStandards: { ...params.settlement.livingStandards },
  };
  const events: HomiesStepResult['events'] = [];

  const researchBonusFromInventions = inventions.reduce(
    (acc, inv) => acc + (inv.effect.researchSpeedBonus ?? 0),
    0,
  );
  const orgBonus = organizations.length * 10;
  const sciencePriorityMult = guidancePriority === 'science_materials' ? 1.38 : 1.0;
  const effectiveResearchRate = (1 + (researchBonusFromInventions + orgBonus) / 100) * sciencePriorityMult;

  const isNight = simHour < 5.5 || simHour > 21.2;
  const severeStorm = settlementClimate.condition === 'storm' && settlementClimate.windSpeedKmh > 52;

  const homies = params.homies.map((homie) => {
    const needs = { ...homie.needs };
    const skills = { ...homie.skills };
    const knownIds = [...homie.knownKnowledgeIds];
    const memories = [...homie.memories];
    let activity: HomieActivity = homie.activity;
    let statusLine = homie.statusLine;

    const observedSpeciesIds: FunctionalSpeciesId[] = [...(homie.observedSpeciesIds ?? [])];
    const fieldNotes: HomieFieldObservation[] = [...(homie.fieldNotes ?? [])];
    let fieldResearchProgress = homie.fieldResearchProgress ?? 0;
    let activeObservationTargetId = homie.activeObservationTargetId ?? null;
    let activeObservationCoords = homie.activeObservationCoords ?? null;
    let preferredSpeciesTopicId: FunctionalSpeciesId | null = null;
    let observedSculptSite = false;

    needs.energy = clamp(needs.energy - deltaSimHours * (isNight ? 0.5 : 2.1), 10, 100);
    needs.nutrition = clamp(
      needs.nutrition - deltaSimHours * 1.4 + (settlement.livingStandards.nutrition / 100) * deltaSimHours * 1.35,
      20,
      100,
    );
    needs.hydration = clamp(
      needs.hydration - deltaSimHours * 1.6 + (settlement.livingStandards.waterSafety / 100) * deltaSimHours * 1.55,
      20,
      100,
    );

    if (severeStorm) {
      activity = 'sheltering';
      needs.energy = clamp(needs.energy + deltaSimHours * 4.5, 0, 100);
      statusLine = `${homie.name} is sheltering inside Timber-Clay Commons while sharing notes during the storm.`;
    } else if (isNight || needs.energy < 34) {
      activity = 'resting';
      needs.energy = clamp(needs.energy + deltaSimHours * 10.5, 0, 100);
      needs.health = clamp(needs.health + deltaSimHours * 1.5, 0, 100);
      statusLine = `${homie.name} is resting in Verdant Haven and consolidating daily journals.`;
    } else {
      // Autonomous discipline & priority-weighted daily activity
      const roll = rng();
      const isFieldScientist =
        homie.specialty === 'naturalist' ||
        homie.specialty === 'scientist' ||
        homie.specialty === 'explorer';
      const canStudyEcosystem =
        (homie.specialty === 'naturalist' && roll < 0.62) ||
        (homie.specialty === 'scientist' && roll < 0.44) ||
        (homie.specialty === 'explorer' && roll < 0.36);

      if (homie.specialty === 'farmer' || (guidancePriority === 'ecology_food' && roll < 0.32)) {
        activity = 'farming';
        skills.farmer = clamp(skills.farmer + deltaSimHours * 0.35, 0, 100);
        if (habitatSculptEdits.length > 0 && roll < 0.25) {
          const recentEdit = habitatSculptEdits[habitatSculptEdits.length - 1];
          observedSculptSite = true;
          activeObservationCoords = { ...recentEdit.coords };
          fieldResearchProgress = clamp(fieldResearchProgress + deltaSimHours * 8.5, 0, 100);
          statusLine = `${homie.name} is measuring soil humus and moisture retention around ${recentEdit.label}.`;
        } else {
          statusLine = `${homie.name} is tending contour terrace crops and soil moisture channels.`;
        }
      } else if (canStudyEcosystem) {
        activity = 'observing_wildlings';
        skills[homie.specialty] = clamp(skills[homie.specialty] + deltaSimHours * 0.48, 0, 100);

        // Prefer studying either a recent sculpted habitat or an under-studied Wildling species
        const studySculpt = habitatSculptEdits.length > 0 && rng() < 0.28;
        if (studySculpt) {
          const edit = habitatSculptEdits[Math.floor(rng() * habitatSculptEdits.length)];
          observedSculptSite = true;
          activeObservationTargetId = edit.id;
          activeObservationCoords = { ...edit.coords };
          fieldResearchProgress = clamp(fieldResearchProgress + deltaSimHours * 14, 0, 100);
          statusLine = `${homie.name} is surveying micro-habitat shifts at sculpted ${edit.label}.`;
          if (rng() < Math.min(0.45, deltaSimHours * 0.35)) {
            fieldNotes.unshift({
              id: `obs-${homie.id}-${simDay}-${fieldNotes.length + 1}`,
              day: simDay,
              homieId: homie.id,
              homieName: homie.name,
              speciesId: null,
              topic: 'habitat',
              summary: `Logged ${edit.label} ecological response (${edit.ecologicalSummary}).`,
              coords: { ...edit.coords },
            });
          }
        } else if (wildlings.length > 0) {
          const unobserved = wildlings.filter((w) => !observedSpeciesIds.includes(w.speciesId));
          const candidatePool = unobserved.length > 0 ? unobserved : wildlings;
          const observed = candidatePool[Math.floor(rng() * candidatePool.length)];
          preferredSpeciesTopicId = observed.speciesId;
          activeObservationTargetId = observed.id;
          activeObservationCoords = { ...observed.coords };
          if (!observedSpeciesIds.includes(observed.speciesId)) {
            observedSpeciesIds.push(observed.speciesId);
            memories.unshift(
              `Day ${simDay}: Documented ${observed.speciesName} (${observed.genome.bodyFamily}) in the field.`,
            );
          }
          fieldResearchProgress = clamp(
            fieldResearchProgress + deltaSimHours * (12 + homie.personality.curiosity * 0.08),
            0,
            100,
          );
          statusLine = `${homie.name} is observing ${observed.speciesName} ${observed.name} (${observed.activity.replace(/_/g, ' ')}) and recording field notes.`;

          if (rng() < Math.min(0.55, deltaSimHours * 0.42)) {
            const topicPool: HomieFieldObservation['topic'][] =
              observed.speciesId === 'emerald_runner' || observed.speciesId === 'obsidian_shellback'
                ? ['anatomy', 'behavior', 'material']
                : observed.speciesId === 'jewelback' || observed.speciesId === 'glimmerdart'
                  ? ['food_web', 'behavior', 'genetics']
                  : ['behavior', 'genetics', 'food_web'];
            const topic = topicPool[Math.floor(rng() * topicPool.length)];
            const summaryByTopic: Record<HomieFieldObservation['topic'], string> = {
              anatomy: `Measured ${observed.speciesName} ${observed.name}'s ${observed.genome.bodyScale.toFixed(2)}x frame & specialized ${observed.genome.bodyFamily} morphology.`,
              behavior: `Tracked ${observed.speciesName} ${observed.name} ${observed.activity.replace(/_/g, ' ')} with ${observed.needs.energy}% energy.`,
              habitat: `Verified ${observed.speciesName} micro-habitat preference near ${Math.abs(observed.coords.lat).toFixed(1)}°${observed.coords.lat >= 0 ? 'N' : 'S'}.`,
              food_web: `Documented ${observed.speciesName} trophic role supporting regional pollination & prey balance.`,
              genetics: `Recorded Gen-${observed.genome.generation} lineage (${observed.lineageLabel}) with ${observed.genome.mutations.length} natural mutations.`,
              material: `Collected harmlessly shed ${observed.speciesName} biological sample for material analysis.`,
            };
            fieldNotes.unshift({
              id: `obs-${homie.id}-${simDay}-${fieldNotes.length + 1}`,
              day: simDay,
              homieId: homie.id,
              homieName: homie.name,
              speciesId: observed.speciesId,
              topic,
              summary: summaryByTopic[topic],
              coords: { ...observed.coords },
            });
          }

          // Harmlessly harvest naturally shed biological samples
          const readyStalker = wildlings.find((w) => w.shedBioFiberReady);
          const bioMat = materials.find((m) => m.id === 'mat-stalker-fiber');
          if (readyStalker && bioMat && rng() < 0.25) {
            bioMat.stockpile = Math.min(99, bioMat.stockpile + 2);
          }
          if (observed.speciesId === 'emerald_runner') {
            const mat = materials.find((m) => m.id === 'mat-runner-scale' && m.discovered);
            if (mat && rng() < 0.35) mat.stockpile = Math.min(99, mat.stockpile + 1);
          } else if (observed.speciesId === 'obsidian_shellback') {
            const mat = materials.find((m) => m.id === 'mat-obsidian-scute' && m.discovered);
            if (mat && rng() < 0.3) mat.stockpile = Math.min(99, mat.stockpile + 1);
          } else if (observed.speciesId === 'jewelback') {
            const mat = materials.find((m) => m.id === 'mat-jewel-chitin' && m.discovered);
            if (mat && rng() < 0.35) mat.stockpile = Math.min(99, mat.stockpile + 1);
          }
        } else {
          statusLine = `${homie.name} is cataloging temperate forest flora and fungi.`;
        }
      } else if (homie.specialty === 'medic' && (settlement.livingStandards.healthcare < 82 || roll < 0.45)) {
        activity = 'healing';
        skills.medic = clamp(skills.medic + deltaSimHours * 0.42, 0, 100);
        statusLine = `${homie.name} is brewing fern-alkaloid infusions and testing water clarity.`;
      } else if (homie.specialty === 'explorer' && roll < 0.55) {
        activity = 'foraging_materials';
        skills.explorer = clamp(skills.explorer + deltaSimHours * 0.48, 0, 100);
        const ore = materials.find((m) => m.id === 'mat-silicate-ore');
        if (ore) ore.stockpile = Math.min(99, ore.stockpile + 1);
        statusLine = `${homie.name} is surveying highland outcrops for conductive ore and crystal seams.`;
      } else if (roll < 0.28 && homie.personality.cooperation > 55) {
        activity = knownIds.length > 0 ? 'teaching' : 'socializing';
        needs.morale = clamp(needs.morale + deltaSimHours * 3.0, 0, 100);
        statusLine =
          activity === 'teaching'
            ? `${homie.name} is discussing field sketches and ecosystem notes with fellow Homies.`
            : `${homie.name} is sharing stories and observations at the Haven hearth.`;
      } else if (homie.specialty === 'engineer' && roll < 0.55) {
        activity = 'crafting';
        skills.engineer = clamp(skills.engineer + deltaSimHours * 0.48, 0, 100);
        statusLine = `${homie.name} is testing ceramic kiln tolerances and forged silicate fittings.`;
      } else {
        activity = 'researching';
        skills[homie.specialty] = clamp(skills[homie.specialty] + deltaSimHours * 0.5, 0, 100);
        if (isFieldScientist) {
          fieldResearchProgress = clamp(fieldResearchProgress + deltaSimHours * 6.5, 0, 100);
        }
        statusLine = `${homie.name} is conducting controlled ${homie.specialty} experiments.`;
      }
    }

    // Attempt new individual discovery when researching / foraging / observing OR when fieldResearchProgress hits 100%
    const canDiscover =
      activity === 'researching' ||
      activity === 'foraging_materials' ||
      activity === 'observing_wildlings' ||
      activity === 'crafting' ||
      activity === 'healing';

    const fieldBreakthroughReady = fieldResearchProgress >= 100;
    if (canDiscover || fieldBreakthroughReady) {
      const discoveryChance =
        deltaSimHours * 0.0085 * effectiveResearchRate * (0.65 + homie.personality.curiosity / 150);
      if (fieldBreakthroughReady || rng() < discoveryChance) {
        const undiscovered = DISCOVERY_CATALOG.filter(
          (bp) => !knowledge.some((k) => k.id === bp.id),
        );
        // Match observed species or sculpted habitat directly to relevant ecological breakthroughs when possible
        let matchedBlueprint: DiscoveryBlueprint | undefined;
        if (observedSculptSite) {
          matchedBlueprint = undiscovered.find((bp) => bp.id === 'kn-habitat-restoration-ecology');
        } else if (preferredSpeciesTopicId === 'emerald_runner') {
          matchedBlueprint = undiscovered.find((bp) => bp.id === 'kn-reptilian-thermoregulation');
        } else if (preferredSpeciesTopicId === 'obsidian_shellback') {
          matchedBlueprint = undiscovered.find((bp) => bp.id === 'kn-obsidian-mineral-armor');
        } else if (preferredSpeciesTopicId === 'jewelback') {
          matchedBlueprint = undiscovered.find((bp) => bp.id === 'kn-hexapod-decomposer-cycle');
        } else if (preferredSpeciesTopicId === 'glimmerdart') {
          matchedBlueprint = undiscovered.find((bp) => bp.id === 'kn-aerial-insect-pollination');
        }
        const preferred = undiscovered.filter((bp) => bp.specialtyAffinity === homie.specialty);
        const pool = preferred.length > 0 ? preferred : undiscovered;
        const picked =
          matchedBlueprint ?? (pool.length > 0 ? pool[Math.floor(rng() * pool.length)] : undefined);

        if (picked) {
          if (fieldBreakthroughReady) {
            fieldResearchProgress = 0;
          }
          const node: KnowledgeNode = {
            id: picked.id,
            title: picked.title,
            discipline: picked.discipline,
            tier: 'individual',
            summary: picked.summary,
            discovererId: homie.id,
            discovererName: homie.name,
            contributorIds: [homie.id],
            discoveredDay: simDay,
            locationLabel: `${settlement.name} Field Lab`,
            materialsInvolved: [...picked.materialsInvolved],
            experimentAttempts: 3 + Math.floor(rng() * 5),
            failedAttempts: 1 + Math.floor(rng() * 3),
            practicalApplications: [...picked.practicalApplications],
            synthesizedFromIds: [],
          };
          knowledge.push(node);
          if (!knownIds.includes(node.id)) knownIds.push(node.id);
          memories.unshift(`Day ${simDay}: Discovered "${node.title}".`);
          needs.morale = clamp(needs.morale + 10, 0, 100);

          if (picked.unlockMaterialId) {
            const mat = materials.find((m) => m.id === picked.unlockMaterialId);
            if (mat && !mat.discovered) {
              mat.discovered = true;
              mat.discoveredByHomieId = homie.id;
              mat.stockpile = Math.max(mat.stockpile, 6);
            }
          }

          events.push({
            category: 'science',
            title: `${homie.name} Discovered ${node.title}`,
            detail: `${homie.name} (${homie.specialty}) logged an individual breakthrough in ${node.discipline} after ${node.experimentAttempts} field trials.`,
            actors: [homie.name],
          });
        } else if (fieldBreakthroughReady) {
          fieldResearchProgress = 35;
        }
      }
    }

    // Gentle movement around Verdant Haven on dry land (steering toward active observation target when studying)
    let nextCoords = homie.coords;
    let nextHeading = homie.headingRad;
    if (activity !== 'resting' && activity !== 'sheltering') {
      const roamRadius =
        homie.specialty === 'explorer' || homie.specialty === 'naturalist' || homie.specialty === 'scientist'
          ? 6.2
          : 2.5;
      const stepDeg = Math.min(0.92, deltaSimHours * 0.36);

      let targetLat = settlement.coords.lat;
      let targetLon = settlement.coords.lon;
      let pullWeight = 0.24;
      if (activity === 'observing_wildlings' && activeObservationCoords) {
        const distFromHome = Math.hypot(
          activeObservationCoords.lat - settlement.coords.lat,
          activeObservationCoords.lon - settlement.coords.lon,
        );
        if (distFromHome <= roamRadius + 1.5) {
          targetLat = activeObservationCoords.lat;
          targetLon = activeObservationCoords.lon;
          pullWeight = 0.42;
        }
      }

      nextHeading = homie.headingRad + (rng() - 0.5) * 0.95;
      const pullLat = (targetLat - homie.coords.lat) * pullWeight;
      const pullLon = (targetLon - homie.coords.lon) * pullWeight;
      const candLat = clamp(homie.coords.lat + Math.cos(nextHeading) * stepDeg + pullLat, -62, 62);
      const candLon = wrapLongitude(homie.coords.lon + Math.sin(nextHeading) * stepDeg + pullLon);
      const dLat = candLat - settlement.coords.lat;
      const dLon = candLon - settlement.coords.lon;
      if (Math.hypot(dLat, dLon) <= roamRadius) {
        const dir = latLonToDirection(candLat, candLon);
        const sample = generator.sampleDirection(dir[0], dir[1], dir[2]);
        if (sample.isLand && sample.elevation > 0.01) {
          nextCoords = directionToLatLon(dir[0], dir[1], dir[2]);
        }
      }
    }

    return {
      ...homie,
      coords: nextCoords,
      headingRad: nextHeading,
      needs: {
        energy: Math.round(needs.energy),
        nutrition: Math.round(needs.nutrition),
        hydration: Math.round(needs.hydration),
        health: Math.round(needs.health),
        morale: Math.round(needs.morale),
      },
      skills: {
        naturalist: Math.round(skills.naturalist),
        engineer: Math.round(skills.engineer),
        farmer: Math.round(skills.farmer),
        medic: Math.round(skills.medic),
        scientist: Math.round(skills.scientist),
        explorer: Math.round(skills.explorer),
      },
      activity,
      statusLine,
      knownKnowledgeIds: knownIds,
      memories: memories.slice(0, 6),
      activeObservationTargetId,
      activeObservationCoords,
      fieldResearchProgress: Math.round(fieldResearchProgress),
      observedSpeciesIds,
      fieldNotes: fieldNotes.slice(0, 10),
    };
  });

  // Social knowledge transmission: Homies teach & share discoveries across the network
  if (rng() < deltaSimHours * 0.22 * effectiveResearchRate) {
    const teachers = homies.filter((h) => h.knownKnowledgeIds.length > 0 && h.activity !== 'resting');
    if (teachers.length > 0 && homies.length > 1) {
      const teacher = teachers[Math.floor(rng() * teachers.length)];
      const learners = homies.filter((h) => h.id !== teacher.id);
      const learner = learners[Math.floor(rng() * learners.length)];
      const shareable = teacher.knownKnowledgeIds.find((kid) => !learner.knownKnowledgeIds.includes(kid));
      if (shareable) {
        learner.knownKnowledgeIds.push(shareable);
        const node = knowledge.find((k) => k.id === shareable);
        if (node) {
          if (!node.contributorIds.includes(learner.id)) {
            node.contributorIds.push(learner.id);
          }
          const prevTier = node.tier;
          const holdersCount = homies.filter((h) => h.knownKnowledgeIds.includes(node.id)).length;
          if (holdersCount >= 5) node.tier = 'civilization';
          else if (holdersCount >= 3) node.tier = 'community';
          else if (holdersCount >= 2) node.tier = 'shared';

          learner.memories.unshift(`Day ${simDay}: Learned "${node.title}" from ${teacher.name}.`);
          learner.memories = learner.memories.slice(0, 6);

          if (node.tier !== prevTier && (node.tier === 'community' || node.tier === 'civilization')) {
            events.push({
              category: 'science',
              title: `${node.title} Reached ${node.tier.toUpperCase()} Knowledge`,
              detail: `${teacher.name} shared "${node.title}" with ${learner.name}, elevating it to ${node.tier}-wide practice.`,
              actors: [teacher.name, learner.name],
            });
          }
        }
      }
    }
  }

  // Emergent Procedural Invention Synthesis: combine two held/shared knowledge nodes into a real invention!
  for (const recipe of INVENTION_SYNTHESIS_RECIPES) {
    if (inventions.some((inv) => inv.id === recipe.id)) continue;
    const [reqA, reqB] = recipe.requiredKnowledgeIds;
    const nodeA = knowledge.find((k) => k.id === reqA);
    const nodeB = knowledge.find((k) => k.id === reqB);
    if (!nodeA || !nodeB) continue;

    // Require that at least one of the two concepts is shared beyond a single mind, or both are held across collaborators
    const collabReady =
      nodeA.tier !== 'individual' ||
      nodeB.tier !== 'individual' ||
      nodeA.discovererId !== nodeB.discovererId;
    if (!collabReady) continue;

    const synthChance = deltaSimHours * 0.015 * effectiveResearchRate;
    if (rng() < synthChance) {
      const lead = homies.find((h) => h.id === nodeB.discovererId) ?? homies[0];
      const partner = homies.find((h) => h.id === nodeA.discovererId && h.id !== lead.id) ?? homies[1];
      const newInvention: InventionRecord = {
        id: recipe.id,
        name: recipe.name,
        discipline: recipe.discipline,
        description: recipe.description,
        inventedDay: simDay,
        leadInventorName: lead.name,
        collaboratorNames: partner ? [lead.name, partner.name] : [lead.name],
        requiredMaterialIds: [...recipe.requiredMaterialIds],
        sourceKnowledgeIds: [reqA, reqB],
        productionMethod: recipe.productionMethod,
        capabilities: [...recipe.capabilities],
        limitations: [...recipe.limitations],
        practicalUses: [...recipe.practicalUses],
        effect: { ...recipe.effect },
      };
      inventions.push(newInvention);
      if (recipe.effect.energyCapacityBonus) {
        settlement.energyCapacity += recipe.effect.energyCapacityBonus;
      }
      lead.memories.unshift(`Day ${simDay}: Co-invented "${newInvention.name}".`);
      lead.memories = lead.memories.slice(0, 6);

      events.push({
        category: 'science',
        title: `New Invention: ${newInvention.name}`,
        detail: `${newInvention.collaboratorNames.join(' & ')} synthesized "${nodeA.title}" + "${nodeB.title}" into a working ${recipe.discipline.replace('_', ' ')} prototype.`,
        actors: newInvention.collaboratorNames,
      });
      break; // At most one major invention per step
    }
  }

  // Autonomous Organization Formation once shared knowledge & inventions emerge
  if (organizations.length === 0 && (inventions.length >= 1 || knowledge.filter((k) => k.tier !== 'individual').length >= 2)) {
    const newOrg: OrganizationRecord = {
      id: 'org-haven-workshop',
      name: 'Verdant Naturalists & Artisans Guild',
      type: 'engineering_workshop',
      foundedDay: simDay,
      founderName: 'Brannik',
      memberIds: ['HOM-01', 'HOM-02', 'HOM-05'],
      focusDiscipline: 'materials',
      activeProject: 'Bio-Insulated Kiln & Field Ecology Archive',
      projectProgress: 18,
      treasury: 120,
    };
    organizations.push(newOrg);
    for (const h of homies) {
      if (newOrg.memberIds.includes(h.id)) h.organizationId = newOrg.id;
    }
    events.push({
      category: 'society',
      title: `Founded ${newOrg.name}`,
      detail: `Orin, Brannik, and Kaelen pooled their notebooks to form Genesis's first autonomous research organization.`,
      actors: ['Orin', 'Brannik', 'Kaelen'],
    });
  } else if (organizations.length === 1 && inventions.length >= 3) {
    const academy: OrganizationRecord = {
      id: 'org-meridian-institute',
      name: 'Meridian Astronomical & Medical Institute',
      type: 'research_institute',
      foundedDay: simDay,
      founderName: 'Kaelen',
      memberIds: ['HOM-04', 'HOM-05', 'HOM-06'],
      focusDiscipline: 'astronomy',
      activeProject: 'Sister-World Ephemeris & Sterile Field Medicine',
      projectProgress: 12,
      treasury: 180,
    };
    organizations.push(academy);
    for (const h of homies) {
      if (academy.memberIds.includes(h.id) && !h.organizationId) h.organizationId = academy.id;
    }
    events.push({
      category: 'society',
      title: `Founded ${academy.name}`,
      detail: `Sera, Kaelen, and Lyra established a dedicated institute for orbital astronomy and public healthcare.`,
      actors: ['Sera', 'Kaelen', 'Lyra'],
    });
  }

  // Advance organization project progress
  for (const org of organizations) {
    org.projectProgress = Math.min(100, Math.round(org.projectProgress + deltaSimHours * 1.4));
    org.treasury = Math.round(org.treasury + deltaSimHours * 2.5);
  }

  return {
    homies,
    knowledge,
    materials,
    inventions,
    organizations,
    settlement,
    events,
  };
}

/**
 * Player action: invite two Homies to collaborate on their active knowledge, immediately sharing a node
 * and advancing synthesis if prerequisites are met.
 */
export function triggerHomieCollaboration(params: {
  homies: HomieIndividual[];
  knowledge: KnowledgeNode[];
  inventions: InventionRecord[];
  settlement: SettlementState;
  simDay: number;
}): {
  homies: HomieIndividual[];
  knowledge: KnowledgeNode[];
  inventions: InventionRecord[];
  settlement: SettlementState;
  message: string;
  chronicleEvent: { category: 'science' | 'player'; title: string; detail: string; actors: string[] };
} {
  const homies = params.homies.map((h) => ({
    ...h,
    knownKnowledgeIds: [...h.knownKnowledgeIds],
    memories: [...h.memories],
    needs: { ...h.needs },
  }));
  const knowledge = params.knowledge.map((k) => ({
    ...k,
    contributorIds: [...k.contributorIds],
  }));
  const inventions = [...params.inventions];
  const settlement: SettlementState = {
    ...params.settlement,
    livingStandards: { ...params.settlement.livingStandards },
  };

  // First check if a collaboration can immediately synthesize a ready invention
  for (const recipe of INVENTION_SYNTHESIS_RECIPES) {
    if (inventions.some((i) => i.id === recipe.id)) continue;
    const [reqA, reqB] = recipe.requiredKnowledgeIds;
    const nodeA = knowledge.find((k) => k.id === reqA);
    const nodeB = knowledge.find((k) => k.id === reqB);
    if (nodeA && nodeB) {
      const lead = homies.find((h) => h.id === nodeB.discovererId) ?? homies[0];
      const partner = homies.find((h) => h.id === nodeA.discovererId && h.id !== lead.id) ?? homies[1];
      if (!lead.knownKnowledgeIds.includes(reqA)) lead.knownKnowledgeIds.push(reqA);
      if (partner && !partner.knownKnowledgeIds.includes(reqB)) partner.knownKnowledgeIds.push(reqB);
      if (nodeA.tier === 'individual') nodeA.tier = 'shared';
      if (nodeB.tier === 'individual') nodeB.tier = 'shared';

      const inv: InventionRecord = {
        id: recipe.id,
        name: recipe.name,
        discipline: recipe.discipline,
        description: recipe.description,
        inventedDay: params.simDay,
        leadInventorName: lead.name,
        collaboratorNames: partner ? [lead.name, partner.name] : [lead.name],
        requiredMaterialIds: [...recipe.requiredMaterialIds],
        sourceKnowledgeIds: [reqA, reqB],
        productionMethod: recipe.productionMethod,
        capabilities: [...recipe.capabilities],
        limitations: [...recipe.limitations],
        practicalUses: [...recipe.practicalUses],
        effect: { ...recipe.effect },
      };
      inventions.push(inv);
      if (recipe.effect.energyCapacityBonus) {
        settlement.energyCapacity += recipe.effect.energyCapacityBonus;
      }
      lead.needs.morale = clamp(lead.needs.morale + 12, 0, 100);
      lead.memories.unshift(`Day ${params.simDay}: Synthesized "${inv.name}" in workshop session.`);
      lead.memories = lead.memories.slice(0, 6);

      return {
        homies,
        knowledge,
        inventions,
        settlement,
        message: `Breakthrough! ${inv.collaboratorNames.join(' & ')} invented ${inv.name}.`,
        chronicleEvent: {
          category: 'science',
          title: `Collaborative Invention: ${inv.name}`,
          detail: `${inv.collaboratorNames.join(' & ')} combined "${nodeA.title}" and "${nodeB.title}" into a practical settlement prototype.`,
          actors: inv.collaboratorNames,
        },
      };
    }
  }

  // Otherwise promote an individual knowledge node to shared across Homies
  const individualNode = knowledge.find((k) => k.tier === 'individual') ?? knowledge[0];
  if (individualNode) {
    const learner = homies.find((h) => !h.knownKnowledgeIds.includes(individualNode.id)) ?? homies[0];
    if (!learner.knownKnowledgeIds.includes(individualNode.id)) {
      learner.knownKnowledgeIds.push(individualNode.id);
    }
    if (!individualNode.contributorIds.includes(learner.id)) {
      individualNode.contributorIds.push(learner.id);
    }
    const count = homies.filter((h) => h.knownKnowledgeIds.includes(individualNode.id)).length;
    individualNode.tier = count >= 3 ? 'community' : 'shared';
    learner.needs.morale = clamp(learner.needs.morale + 8, 0, 100);
    learner.memories.unshift(`Day ${params.simDay}: Studied "${individualNode.title}" during symposium.`);
    learner.memories = learner.memories.slice(0, 6);

    return {
      homies,
      knowledge,
      inventions,
      settlement,
      message: `${individualNode.discovererName} shared "${individualNode.title}" with ${learner.name} (${individualNode.tier}).`,
      chronicleEvent: {
        category: 'player',
        title: `Haven Research Symposium`,
        detail: `${individualNode.discovererName} taught "${individualNode.title}" to ${learner.name}, expanding Verdant Haven's collective knowledge.`,
        actors: [individualNode.discovererName, learner.name],
      },
    };
  }

  return {
    homies,
    knowledge,
    inventions,
    settlement,
    message: 'Verdant Haven Homies exchanged field journals and boosted community morale.',
    chronicleEvent: {
      category: 'player',
      title: 'Community Gathering',
      detail: 'Homies met at Timber-Clay Commons to review seasonal observations.',
      actors: homies.map((h) => h.name),
    },
  };
}
