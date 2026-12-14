import type { GraphicsPresetId } from '../types/game';

export interface GraphicsQualityProfile {
  id: GraphicsPresetId;
  label: string;
  description: string;
  /** Terrain sphere detail driver (scales width/height tessellation) */
  terrainDetail: number;
  /** Procedural equirectangular albedo/normal/roughness map width */
  terrainMapWidth: number;
  /** Ocean sphere segments */
  oceanSegments: number;
  /** Cloud sphere segments */
  cloudSegments: number;
  /** Cloud procedural texture size (width x height) */
  cloudTextureWidth: number;
  /** Enable secondary high-altitude cirrus cloud deck */
  dualCloudLayer: boolean;
  /** Surface micro-detail bump/roughness canvas size */
  surfaceTextureSize: number;
  /** Enable world-space procedural close-up terrain detail shader */
  useProceduralDetailShader: boolean;
  /** Enable PBR normal/roughness maps across materials */
  useNormalMaps: boolean;
  /** Enable MeshPhysicalMaterial clearcoat/iridescence on crystals, obsidian & water accents */
  usePhysicalMaterials: boolean;
  /** Enable GPU vertex wind-sway animation on flora */
  useWindAnimation: boolean;
  /** Enable controlled filmic bloom on hardware GPUs (skipped automatically on software WebGL) */
  bloomEnabled: boolean;
  /** Controlled bloom strength when bloomEnabled */
  bloomStrength: number;
  /** Max pixel ratio on hardware GPUs (software WebGL always caps to 1.0) */
  maxPixelRatio: number;
  /** Number of deep-space stars */
  starCount: number;
  /** Enable real-time shadow mapping when hardware GPU is present */
  shadowsEnabled: boolean;
  /** Shadow map resolution */
  shadowMapSize: number;
  /** Ocean wave normal complexity & amplitude */
  oceanWaveDetail: number;
  /** Enable atmospheric rim halo */
  atmosphereEnabled: boolean;
  /** Future population rendering LOD cap (Wildlings / Homies) */
  futureMaxActiveActors: number;
  /** Max instanced primary flora clusters (trees, pines, shrubs, fungi, reeds) */
  maxFloraInstances: number;
  /** Max close-range ground cover instances (grass tufts, ferns, wildflowers, moss stones) */
  maxGroundCoverInstances: number;
  /** Max instanced geological props & crystal formations */
  maxGeoPropInstances: number;
  /** Visual rain/storm filament density */
  maxStormParticles: number;
  /** Ambient floating pollen/spore/mist particle count */
  ambientParticleCount: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsPresetId, GraphicsQualityProfile> = {
  low: {
    id: 'low',
    label: 'Low',
    description:
      'Battery saver for entry-level Android devices. Lightweight geometry, 1x resolution, simplified shaders, and reduced flora density.',
    terrainDetail: 34,
    terrainMapWidth: 768,
    oceanSegments: 56,
    cloudSegments: 32,
    cloudTextureWidth: 512,
    dualCloudLayer: false,
    surfaceTextureSize: 256,
    useProceduralDetailShader: false,
    useNormalMaps: false,
    usePhysicalMaterials: false,
    useWindAnimation: false,
    bloomEnabled: false,
    bloomStrength: 0,
    maxPixelRatio: 1.0,
    starCount: 900,
    shadowsEnabled: false,
    shadowMapSize: 512,
    oceanWaveDetail: 0.6,
    atmosphereEnabled: true,
    futureMaxActiveActors: 48,
    maxFloraInstances: 150,
    maxGroundCoverInstances: 110,
    maxGeoPropInstances: 54,
    maxStormParticles: 40,
    ambientParticleCount: 0,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    description:
      'Android baseline. Crisp normal-mapped terrain, world-space close-up detail, branching trees, rich creature materials, and smooth shadows.',
    terrainDetail: 50,
    terrainMapWidth: 1024,
    oceanSegments: 72,
    cloudSegments: 44,
    cloudTextureWidth: 768,
    dualCloudLayer: true,
    surfaceTextureSize: 384,
    useProceduralDetailShader: true,
    useNormalMaps: true,
    usePhysicalMaterials: true,
    useWindAnimation: true,
    bloomEnabled: false,
    bloomStrength: 0,
    maxPixelRatio: 1.5,
    starCount: 1600,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    oceanWaveDetail: 1.05,
    atmosphereEnabled: true,
    futureMaxActiveActors: 140,
    maxFloraInstances: 320,
    maxGroundCoverInstances: 340,
    maxGeoPropInstances: 105,
    maxStormParticles: 76,
    ambientParticleCount: 120,
  },
  high: {
    id: 'high',
    label: 'High',
    description:
      'High-definition relief, dense layered forests, faceted crystals, dual cloud strata, sharper reflections, and subtle emissive bloom.',
    terrainDetail: 66,
    terrainMapWidth: 1536,
    oceanSegments: 92,
    cloudSegments: 52,
    cloudTextureWidth: 1024,
    dualCloudLayer: true,
    surfaceTextureSize: 512,
    useProceduralDetailShader: true,
    useNormalMaps: true,
    usePhysicalMaterials: true,
    useWindAnimation: true,
    bloomEnabled: true,
    bloomStrength: 0.26,
    maxPixelRatio: 1.85,
    starCount: 2500,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    oceanWaveDetail: 1.4,
    atmosphereEnabled: true,
    futureMaxActiveActors: 280,
    maxFloraInstances: 520,
    maxGroundCoverInstances: 620,
    maxGeoPropInstances: 160,
    maxStormParticles: 112,
    ambientParticleCount: 240,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    description:
      'Maximum planetary tessellation, 2K terrain maps, maximum lush vegetation and ground cover, 2048px soft shadows, and flagship atmospheric fidelity.',
    terrainDetail: 82,
    terrainMapWidth: 2048,
    oceanSegments: 112,
    cloudSegments: 60,
    cloudTextureWidth: 1536,
    dualCloudLayer: true,
    surfaceTextureSize: 512,
    useProceduralDetailShader: true,
    useNormalMaps: true,
    usePhysicalMaterials: true,
    useWindAnimation: true,
    bloomEnabled: true,
    bloomStrength: 0.34,
    maxPixelRatio: 2.0,
    starCount: 3600,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    oceanWaveDetail: 1.8,
    atmosphereEnabled: true,
    futureMaxActiveActors: 520,
    maxFloraInstances: 740,
    maxGroundCoverInstances: 960,
    maxGeoPropInstances: 215,
    maxStormParticles: 156,
    ambientParticleCount: 380,
  },
};

export const GRAPHICS_PRESET_ORDER: ReadonlyArray<GraphicsPresetId> = [
  'low',
  'medium',
  'high',
  'ultra',
];

export function getGraphicsProfile(preset: GraphicsPresetId): GraphicsQualityProfile {
  return GRAPHICS_PRESETS[preset] ?? GRAPHICS_PRESETS.medium;
}
