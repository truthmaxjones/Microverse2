import type { GeoCoordinates } from '../types/game';
import type {
  BedrockType,
  GeologicalResourceDeposit,
  GeologicalSetting,
  MaterialPhysicsSpec,
  RegionalEarthCell,
} from '../types/planetary';
import { createSeededRng } from '../procedural/noise';
import type { GlobalEarthGeography } from './hydrologyAndClimate';

export const MATERIAL_PHYSICS_LIBRARY: Record<string, MaterialPhysicsSpec> = {
  'mat-silicate-ore': {
    densityKgM3: 4850,
    hardnessMohs: 5.8,
    compressiveStrengthMpa: 320,
    tensileStrengthMpa: 185,
    toughness: 84,
    flexibility: 42,
    thermalResistanceC: 1420,
    conductivity: 68,
    weatheringResistance: 74,
    porosity: 8,
    permeability: 6,
    workability: 70,
    geologicalOrigin: 'Hydrothermal arc & banded metamorphic iron-silicate veins',
  },
  'mat-basalt-ceramic': {
    densityKgM3: 2880,
    hardnessMohs: 6.1,
    compressiveStrengthMpa: 245,
    tensileStrengthMpa: 22,
    toughness: 74,
    flexibility: 16,
    thermalResistanceC: 1260,
    conductivity: 22,
    weatheringResistance: 88,
    porosity: 12,
    permeability: 10,
    workability: 76,
    geologicalOrigin: 'Cooled rift basalt siltstone & river-terrace refractory clay',
  },
  'mat-timber': {
    densityKgM3: 740,
    hardnessMohs: 1.8,
    compressiveStrengthMpa: 58,
    tensileStrengthMpa: 92,
    toughness: 78,
    flexibility: 82,
    thermalResistanceC: 240,
    conductivity: 10,
    weatheringResistance: 54,
    porosity: 46,
    permeability: 34,
    workability: 92,
    geologicalOrigin: 'Temperate forest podzol & alluvial woodland canopy stands',
  },
  'mat-stalker-fiber': {
    densityKgM3: 480,
    hardnessMohs: 1.4,
    compressiveStrengthMpa: 22,
    tensileStrengthMpa: 134,
    toughness: 82,
    flexibility: 96,
    thermalResistanceC: 290,
    conductivity: 9,
    weatheringResistance: 78,
    porosity: 58,
    permeability: 52,
    workability: 94,
    geologicalOrigin: 'Naturally molted mammalian hydrophobic undercoat from temperate canopies',
  },
  'mat-quartz-crystal': {
    densityKgM3: 2650,
    hardnessMohs: 7.0,
    compressiveStrengthMpa: 285,
    tensileStrengthMpa: 48,
    toughness: 62,
    flexibility: 12,
    thermalResistanceC: 1650,
    conductivity: 72,
    weatheringResistance: 96,
    porosity: 4,
    permeability: 2,
    workability: 58,
    geologicalOrigin: 'Metamorphic hydrothermal quartz veins & sorted evaporite basins',
  },
  'mat-copper-alloy': {
    densityKgM3: 8740,
    hardnessMohs: 3.4,
    compressiveStrengthMpa: 215,
    tensileStrengthMpa: 240,
    toughness: 86,
    flexibility: 68,
    thermalResistanceC: 1085,
    conductivity: 94,
    weatheringResistance: 82,
    porosity: 4,
    permeability: 3,
    workability: 88,
    geologicalOrigin: 'Subduction arc porphyry copper & tin-bearing metamorphic veins',
  },
  'mat-bio-composite': {
    densityKgM3: 1380,
    hardnessMohs: 3.8,
    compressiveStrengthMpa: 165,
    tensileStrengthMpa: 210,
    toughness: 90,
    flexibility: 78,
    thermalResistanceC: 420,
    conductivity: 24,
    weatheringResistance: 91,
    porosity: 14,
    permeability: 8,
    workability: 84,
    geologicalOrigin: 'Laminated wildling bio-fiber bonded with polymerized canopy resin',
  },
  'mat-aeroglass': {
    densityKgM3: 2480,
    hardnessMohs: 6.2,
    compressiveStrengthMpa: 240,
    tensileStrengthMpa: 44,
    toughness: 46,
    flexibility: 18,
    thermalResistanceC: 940,
    conductivity: 16,
    weatheringResistance: 95,
    porosity: 2,
    permeability: 1,
    workability: 62,
    geologicalOrigin: 'High-purity shoreline silica sand & quenched caldera obsidian glass',
  },
  'mat-obsidian-scute': {
    densityKgM3: 3120,
    hardnessMohs: 6.8,
    compressiveStrengthMpa: 310,
    tensileStrengthMpa: 76,
    toughness: 88,
    flexibility: 18,
    thermalResistanceC: 1120,
    conductivity: 24,
    weatheringResistance: 94,
    porosity: 6,
    permeability: 4,
    workability: 52,
    geologicalOrigin: 'Biomineralized highland basalt scutes shed by Obsidian Shellbacks',
  },
  'mat-runner-scale': {
    densityKgM3: 1240,
    hardnessMohs: 3.5,
    compressiveStrengthMpa: 94,
    tensileStrengthMpa: 148,
    toughness: 80,
    flexibility: 88,
    thermalResistanceC: 360,
    conductivity: 12,
    weatheringResistance: 84,
    porosity: 18,
    permeability: 12,
    workability: 86,
    geologicalOrigin: 'Shed micro-lamellar reptilian keratin from sunlit plains & ridges',
  },
  'mat-prismwing-plume': {
    densityKgM3: 340,
    hardnessMohs: 1.5,
    compressiveStrengthMpa: 18,
    tensileStrengthMpa: 118,
    toughness: 70,
    flexibility: 96,
    thermalResistanceC: 220,
    conductivity: 14,
    weatheringResistance: 82,
    porosity: 72,
    permeability: 64,
    workability: 92,
    geologicalOrigin: 'Naturally molted aerodynamic feathers from forest canopy gliders',
  },
  'mat-dewhopper-biogel': {
    densityKgM3: 1080,
    hardnessMohs: 1.0,
    compressiveStrengthMpa: 12,
    tensileStrengthMpa: 28,
    toughness: 58,
    flexibility: 98,
    thermalResistanceC: 165,
    conductivity: 22,
    weatheringResistance: 86,
    porosity: 34,
    permeability: 28,
    workability: 98,
    geologicalOrigin: 'Antimicrobial hydrogel harvested harmlessly from wetland reed beds',
  },
};

interface DepositBlueprint {
  id: string;
  name: string;
  resourceKind: GeologicalResourceDeposit['resourceKind'];
  linkedMaterialId: string;
  linkedCommodityId: GeologicalResourceDeposit['linkedCommodityId'];
  setting: GeologicalSetting;
  preferredBedrocks: BedrockType[];
  preferNearHaven?: boolean;
  preferRiver?: boolean;
  preferArid?: boolean;
  baseTonnes: number;
  baseGradePct: number;
  baseDepthM: number;
  provenanceNote: string;
}

const DEPOSIT_BLUEPRINTS: DepositBlueprint[] = [
  {
    id: 'dep-iron-1',
    name: 'Haven Ridge Iron-Silicate Seam',
    resourceKind: 'iron_silicate_ore',
    linkedMaterialId: 'mat-silicate-ore',
    linkedCommodityId: 'silicate_ore',
    setting: 'metamorphic_belt',
    preferredBedrocks: ['metamorphic_belt', 'granite_shield', 'sedimentary_basin'],
    preferNearHaven: true,
    baseTonnes: 4200,
    baseGradePct: 54,
    baseDepthM: 18,
    provenanceNote: 'Metamorphic banded iron-silicate seam accessible from Verdant Haven workshops.',
  },
  {
    id: 'dep-clay-1',
    name: 'Alluvial Riverbank Clay Terrace',
    resourceKind: 'clay_alluvium',
    linkedMaterialId: 'mat-basalt-ceramic',
    linkedCommodityId: 'silicate_ore',
    setting: 'placer_alluvial',
    preferredBedrocks: ['sedimentary_basin', 'limestone_shelf'],
    preferNearHaven: true,
    preferRiver: true,
    baseTonnes: 6400,
    baseGradePct: 78,
    baseDepthM: 4,
    provenanceNote: 'Fine silicate clay deposited along low-gradient river terraces for kilns and ceramics.',
  },
  {
    id: 'dep-copper-1',
    name: 'Subduction Arc Porphyry Copper Vein',
    resourceKind: 'copper_vein',
    linkedMaterialId: 'mat-copper-alloy',
    linkedCommodityId: 'silicate_ore',
    setting: 'hydrothermal_arc',
    preferredBedrocks: ['volcanic_arc', 'metamorphic_belt'],
    baseTonnes: 2800,
    baseGradePct: 38,
    baseDepthM: 42,
    provenanceNote: 'Hydrothermal fluids rising along a convergent volcanic arc concentrated native copper.',
  },
  {
    id: 'dep-basalt-1',
    name: 'Rift Columnar Basalt Quarry',
    resourceKind: 'basalt_quarry',
    linkedMaterialId: 'mat-basalt-ceramic',
    linkedCommodityId: 'silicate_ore',
    setting: 'rift_volcanic',
    preferredBedrocks: ['rift_basalt', 'volcanic_arc', 'basalt_oceanic'],
    baseTonnes: 9500,
    baseGradePct: 86,
    baseDepthM: 9,
    provenanceNote: 'Dense mafic columnar basalt ideal for masonry foundations and high-heat hearths.',
  },
  {
    id: 'dep-granite-1',
    name: 'Craton Plutonic Granite Massif',
    resourceKind: 'granite_massif',
    linkedMaterialId: 'mat-silicate-ore',
    linkedCommodityId: 'silicate_ore',
    setting: 'igneous_intrusion',
    preferredBedrocks: ['granite_shield', 'metamorphic_belt'],
    baseTonnes: 11200,
    baseGradePct: 91,
    baseDepthM: 12,
    provenanceNote: 'Ancient slow-cooled continental shield granite prized for load-bearing architecture.',
  },
  {
    id: 'dep-obsidian-1',
    name: 'Caldera Rim Obsidian Flow',
    resourceKind: 'obsidian_flow',
    linkedMaterialId: 'mat-aeroglass',
    linkedCommodityId: 'crafted_tools',
    setting: 'hydrothermal_arc',
    preferredBedrocks: ['volcanic_arc', 'rift_basalt'],
    baseTonnes: 1450,
    baseGradePct: 72,
    baseDepthM: 7,
    provenanceNote: 'Rapidly quenched volcanic glass yielding razor-sharp blades and optical prisms.',
  },
  {
    id: 'dep-limestone-1',
    name: 'Uplifted Karst Limestone Shelf',
    resourceKind: 'limestone_karst',
    linkedMaterialId: 'mat-basalt-ceramic',
    linkedCommodityId: 'silicate_ore',
    setting: 'sedimentary_basin',
    preferredBedrocks: ['limestone_shelf', 'sedimentary_basin'],
    baseTonnes: 8400,
    baseGradePct: 82,
    baseDepthM: 11,
    provenanceNote: 'Fossil-rich marine carbonate strata yielding mortar lime and soil pH buffer.',
  },
  {
    id: 'dep-salt-1',
    name: 'Endorheic Basin Evaporite Salt Flat',
    resourceKind: 'evaporite_salt',
    linkedMaterialId: 'mat-quartz-crystal',
    linkedCommodityId: 'food',
    setting: 'sedimentary_basin',
    preferredBedrocks: ['sedimentary_basin', 'limestone_shelf'],
    preferArid: true,
    baseTonnes: 5100,
    baseGradePct: 88,
    baseDepthM: 2,
    provenanceNote: 'Rain-shadow closed-basin evaporation concentrated mineral salts for food preservation.',
  },
  {
    id: 'dep-silica-1',
    name: 'Deltaic High-Purity Silica Sandbar',
    resourceKind: 'silica_sand',
    linkedMaterialId: 'mat-aeroglass',
    linkedCommodityId: 'silicate_ore',
    setting: 'placer_alluvial',
    preferredBedrocks: ['sedimentary_basin', 'granite_shield'],
    preferRiver: true,
    baseTonnes: 7300,
    baseGradePct: 84,
    baseDepthM: 3,
    provenanceNote: 'Mechanically sorted quartz sands ideal for glassmaking and observatory lenses.',
  },
  {
    id: 'dep-slate-1',
    name: 'Orogenic Metamorphic Slate Belt',
    resourceKind: 'metamorphic_slate',
    linkedMaterialId: 'mat-silicate-ore',
    linkedCommodityId: 'silicate_ore',
    setting: 'metamorphic_belt',
    preferredBedrocks: ['metamorphic_belt', 'granite_shield'],
    baseTonnes: 6900,
    baseGradePct: 79,
    baseDepthM: 16,
    provenanceNote: 'Tectonically compressed shale forming weather-tight roofing and writing tablets.',
  },
  {
    id: 'dep-quartz-1',
    name: 'Deep Crystalline Quartz Vein',
    resourceKind: 'rare_quartz_vein',
    linkedMaterialId: 'mat-quartz-crystal',
    linkedCommodityId: 'crafted_tools',
    setting: 'hydrothermal_arc',
    preferredBedrocks: ['metamorphic_belt', 'volcanic_arc', 'granite_shield'],
    baseTonnes: 980,
    baseGradePct: 64,
    baseDepthM: 58,
    provenanceNote: 'High-pressure hydrothermal quartz crystals used in precision chronometers and sensors.',
  },
];

function scoreCellForDeposit(
  cell: RegionalEarthCell,
  bp: DepositBlueprint,
  havenCoords: GeoCoordinates,
): number {
  if (!cell.isLand) return -1000;
  let score = bp.preferredBedrocks.includes(cell.bedrock) ? 45 : 8;
  const distToHaven = Math.hypot(cell.coords.lat - havenCoords.lat, cell.coords.lon - havenCoords.lon);
  if (bp.preferNearHaven) {
    score += Math.max(0, 65 - distToHaven * 2.2);
  } else {
    score += Math.min(24, distToHaven * 0.45);
  }
  if (bp.preferRiver && (cell.isRiver || cell.isWetland)) score += 32;
  if (bp.preferArid && (cell.climateZone === 'subtropical_desert' || cell.climateZone === 'arid_steppe')) {
    score += 36;
  }
  if (bp.setting === 'hydrothermal_arc' && cell.boundaryKind === 'convergent_subduction') score += 30;
  if (bp.setting === 'metamorphic_belt' && cell.boundaryKind === 'convergent_orogeny') score += 28;
  if (bp.setting === 'rift_volcanic' && cell.boundaryKind === 'divergent_rift') score += 30;
  return score;
}

export function generateGeologicalDeposits(
  geo: GlobalEarthGeography,
  havenCoords: GeoCoordinates,
  discoveredIds?: ReadonlyArray<string>,
  extractedMap?: Record<string, number>,
): GeologicalResourceDeposit[] {
  const rng = createSeededRng(`${geo.planetId}:${geo.seed}:deposits-v6`);
  const landCells = geo.cells.filter((c) => c.isLand);
  const usedIndices = new Set<number>();
  const discoveredSet = new Set(discoveredIds ?? []);

  return DEPOSIT_BLUEPRINTS.map((bp, idx) => {
    let bestCell: RegionalEarthCell = landCells[0] ?? geo.cells[0];
    let bestScore = -Infinity;

    for (const c of landCells) {
      if (usedIndices.has(c.index)) continue;
      const s = scoreCellForDeposit(c, bp, havenCoords) + rng() * 6;
      if (s > bestScore) {
        bestScore = s;
        bestCell = c;
      }
    }
    usedIndices.add(bestCell.index);

    const estimatedTonnes = Math.round(bp.baseTonnes * (0.85 + rng() * 0.35));
    const extracted = Math.max(0, extractedMap?.[bp.id] ?? 0);
    const remainingTonnes = Math.max(0, estimatedTonnes - extracted);
    const starterDiscovered = idx < 2;
    const discovered = discoveredIds ? discoveredSet.has(bp.id) : starterDiscovered;
    const accessibilityScore = Math.round(
      Math.max(18, Math.min(96, 86 - bestCell.slope * 42 - bp.baseDepthM * 0.45)),
    );

    return {
      id: bp.id,
      name: bp.name,
      resourceKind: bp.resourceKind,
      linkedMaterialId: bp.linkedMaterialId,
      linkedCommodityId: bp.linkedCommodityId,
      provinceName: `${bestCell.bedrock.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())} Province`,
      setting: bp.setting,
      hostBedrock: bestCell.bedrock,
      coords: bestCell.coords,
      elevationMeters: Math.round(bestCell.elevationMeters),
      depthMeters: bp.baseDepthM,
      gradePct: Math.min(95, Math.max(12, Math.round(bp.baseGradePct + (rng() - 0.5) * 10))),
      estimatedTonnes,
      remainingTonnes,
      accessibilityScore,
      discovered,
      discoveredDay: discovered ? 1 : null,
      discoveredBy: discovered ? 'Verdant Haven Geologists' : null,
      provenanceNote: bp.provenanceNote,
    };
  });
}

export function getGeologicalDepositsForWorld(
  geo: GlobalEarthGeography,
  havenCoords: GeoCoordinates,
  discoveredIds?: ReadonlyArray<string>,
  extractedMap?: Record<string, number>,
): GeologicalResourceDeposit[] {
  return generateGeologicalDeposits(geo, havenCoords, discoveredIds, extractedMap);
}
