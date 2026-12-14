import * as THREE from 'three';
import type { GraphicsQualityProfile } from '../systems/graphicsConfig';
import type { WildlingCovering, WildlingGenome } from '../types/livingUniverse';
import { createSeededRng } from '../procedural/noise';

export type WorldMaterialId =
  | 'granite'
  | 'basalt'
  | 'limestone'
  | 'sandstone'
  | 'obsidian'
  | 'quartz_crystal'
  | 'emerald_crystal'
  | 'opal_mineral'
  | 'metallic_ore'
  | 'ancient_lithic'
  | 'aether_crystal'
  | 'bark'
  | 'foliage_broadleaf'
  | 'foliage_conifer'
  | 'foliage_fern'
  | 'foliage_grass'
  | 'foliage_flower'
  | 'lumen_fungi_stalk'
  | 'lumen_fungi_cap'
  | 'wetland_reed'
  | 'oasis_water'
  | 'vent_crust'
  | 'settlement_clay'
  | 'settlement_terracotta'
  | 'settlement_timber'
  | 'settlement_stone'
  | 'settlement_terrace_soil'
  | 'settlement_crop'
  | 'settlement_brass'
  | 'settlement_glass';

export interface WindUniformTarget {
  uTime: { value: number };
  uWindStrength: { value: number };
}

export interface MicroverseMaterialLibrary {
  materials: Record<WorldMaterialId, THREE.Material>;
  windUniforms: WindUniformTarget[];
  contactShadowTex: THREE.CanvasTexture;
  fabricBumpTex: THREE.CanvasTexture;
  furBumpTex: THREE.CanvasTexture;
  createCreatureCoveringMaterial: (
    genome: WildlingGenome,
    role: 'primary' | 'secondary' | 'accent',
  ) => THREE.MeshStandardMaterial;
  createHomieFabricMaterial: (colorHex: string, roughness?: number) => THREE.MeshStandardMaterial;
  createSoftContactShadowMaterial: (opacity?: number) => THREE.MeshBasicMaterial;
  dispose: () => void;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Generates a tileable grayscale height/bump CanvasTexture and a matching tangent-space normal map.
 */
function createProceduralSurfaceMaps(
  seed: string,
  size: number,
  mode: 'rock' | 'strata' | 'bark' | 'leaf' | 'fabric' | 'fur' | 'brushed_metal' | 'tile',
  normalStrength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  generateNormal: boolean,
): { bumpTex: THREE.CanvasTexture; normalTex: THREE.CanvasTexture | null } {
  const rng = createSeededRng(`matlib:${seed}:${mode}`);
  const heights = new Float32Array(size * size);

  const grid = 16;
  const lattice = new Float32Array(grid * grid);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();

  const sampleTileNoise = (u: number, v: number, freqU: number, freqV: number): number => {
    const x = (((u * freqU) % grid) + grid) % grid;
    const y = (((v * freqV) % grid) + grid) % grid;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = (x0 + 1) % grid;
    const y1 = (y0 + 1) % grid;
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = lattice[y0 * grid + x0];
    const b = lattice[y0 * grid + x1];
    const c = lattice[y1 * grid + x0];
    const d = lattice[y1 * grid + x1];
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0.5;
      if (mode === 'rock') {
        const n1 = sampleTileNoise(u, v, 4, 4);
        const n2 = sampleTileNoise(u + 0.13, v + 0.27, 8, 8);
        const n3 = sampleTileNoise(u + 0.41, v + 0.19, 16, 16);
        const crack = Math.abs(n1 * 2 - 1);
        h = crack * 0.55 + n2 * 0.3 + n3 * 0.15;
      } else if (mode === 'strata') {
        const warp = sampleTileNoise(u, v, 4, 4) * 0.16;
        const bands = Math.sin((v + warp) * Math.PI * 14) * 0.5 + 0.5;
        const grain = sampleTileNoise(u, v, 16, 16);
        h = bands * 0.65 + grain * 0.35;
      } else if (mode === 'bark') {
        const furrow = sampleTileNoise(u, v, 14, 3);
        const fine = sampleTileNoise(u, v, 28, 6);
        h = furrow * 0.72 + fine * 0.28;
      } else if (mode === 'leaf') {
        const cluster = sampleTileNoise(u, v, 8, 8);
        const vein = Math.abs(Math.sin((u * 6 + cluster * 1.4) * Math.PI));
        const dapple = sampleTileNoise(u, v, 16, 16);
        h = cluster * 0.5 + vein * 0.2 + dapple * 0.3;
      } else if (mode === 'fabric') {
        const warp = Math.sin(u * Math.PI * 32) * 0.5 + 0.5;
        const weft = Math.sin(v * Math.PI * 32) * 0.5 + 0.5;
        const slub = sampleTileNoise(u, v, 8, 8);
        h = (warp * 0.42 + weft * 0.42) * 0.78 + slub * 0.22;
      } else if (mode === 'fur') {
        const strand = sampleTileNoise(u, v, 24, 6);
        const tuft = sampleTileNoise(u, v, 10, 4);
        h = strand * 0.62 + tuft * 0.38;
      } else if (mode === 'brushed_metal') {
        const streak = sampleTileNoise(u, v, 3, 28);
        const micro = sampleTileNoise(u, v, 12, 16);
        h = streak * 0.75 + micro * 0.25;
      } else {
        // tile (terracotta roof / stonework courses)
        const row = (v * 8) % 1;
        const col = ((u * 8) + Math.floor(v * 8) * 0.5) % 1;
        const seam = row < 0.1 || col < 0.08 ? 0.18 : 0.82;
        const grain = sampleTileNoise(u, v, 12, 12);
        h = seam * 0.74 + grain * 0.26;
      }
      heights[y * size + x] = Math.max(0, Math.min(1, h));
    }
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  if (bCtx) {
    const img = bCtx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < heights.length; i++) {
      const b = clampByte(heights[i] * 255);
      const p = i * 4;
      d[p] = b;
      d[p + 1] = b;
      d[p + 2] = b;
      d[p + 3] = 255;
    }
    bCtx.putImageData(img, 0, 0);
  }
  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(repeatX, repeatY);
  bumpTex.colorSpace = THREE.NoColorSpace;
  bumpTex.anisotropy = Math.min(4, maxAnisotropy);
  bumpTex.needsUpdate = true;

  let normalTex: THREE.CanvasTexture | null = null;
  if (generateNormal) {
    const nCanvas = document.createElement('canvas');
    nCanvas.width = size;
    nCanvas.height = size;
    const nCtx = nCanvas.getContext('2d');
    if (nCtx) {
      const img = nCtx.createImageData(size, size);
      const d = img.data;
      for (let y = 0; y < size; y++) {
        const ym = (y - 1 + size) % size;
        const yp = (y + 1) % size;
        for (let x = 0; x < size; x++) {
          const xm = (x - 1 + size) % size;
          const xp = (x + 1) % size;
          const dx = (heights[y * size + xp] - heights[y * size + xm]) * normalStrength;
          const dy = (heights[yp * size + x] - heights[ym * size + x]) * normalStrength;
          const nx = -dx;
          const ny = -dy;
          const nz = 1.0;
          const inv = 1 / Math.hypot(nx, ny, nz);
          const p = (y * size + x) * 4;
          d[p] = clampByte((nx * inv * 0.5 + 0.5) * 255);
          d[p + 1] = clampByte((ny * inv * 0.5 + 0.5) * 255);
          d[p + 2] = clampByte((nz * inv * 0.5 + 0.5) * 255);
          d[p + 3] = 255;
        }
      }
      nCtx.putImageData(img, 0, 0);
    }
    normalTex = new THREE.CanvasTexture(nCanvas);
    normalTex.wrapS = THREE.RepeatWrapping;
    normalTex.wrapT = THREE.RepeatWrapping;
    normalTex.repeat.set(repeatX, repeatY);
    normalTex.colorSpace = THREE.NoColorSpace;
    normalTex.anisotropy = Math.min(4, maxAnisotropy);
    normalTex.needsUpdate = true;
  }

  return { bumpTex, normalTex };
}

/**
 * Creates a soft radial contact shadow disc texture so creatures, Homies, trees, and structures
 * sit visibly grounded on the planetary terrain without floating.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, size * 0.05, cx, cx, size * 0.48);
    grad.addColorStop(0, 'rgba(3, 8, 16, 0.72)');
    grad.addColorStop(0.55, 'rgba(3, 8, 16, 0.34)');
    grad.addColorStop(1, 'rgba(3, 8, 16, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an individualized procedural pelt/coat CanvasTexture per Wildling driven directly by genome traits.
 */
function createWildlingCoatTexture(
  genome: WildlingGenome,
  covering: WildlingCovering,
): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rng = createSeededRng(`coat:${genome.genomeId}:${genome.geneticSeed}`);
    const base = new THREE.Color(genome.primaryColorHex);
    const sec = new THREE.Color(genome.secondaryColorHex);
    const acc = new THREE.Color(genome.accentColorHex);

    // Base dorsal-to-ventral coat gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `#${sec.getHexString()}`);
    grad.addColorStop(0.42, `#${base.getHexString()}`);
    grad.addColorStop(0.84, `#${base.clone().lerp(acc, 0.35).getHexString()}`);
    grad.addColorStop(1, `#${acc.getHexString()}`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Individualized biological markings (rosettes, dorsal stripes, dappled flecks, or golden chevrons)
    const patternType = genome.geneticSeed % 3;
    if (covering === 'fur' || covering === 'feathers') {
      const stripeCount = 5 + (genome.geneticSeed % 5);
      for (let i = 0; i < stripeCount; i++) {
        const sx = (i + 0.5) * (w / stripeCount) + (rng() - 0.5) * 8;
        ctx.fillStyle =
          genome.hasGoldenMarkings && i % 2 === 0
            ? `rgba(246, 211, 101, ${0.38 + rng() * 0.25})`
            : `rgba(${Math.round(sec.r * 255)}, ${Math.round(sec.g * 255)}, ${Math.round(sec.b * 255)}, ${0.28 + rng() * 0.22})`;
        ctx.beginPath();
        if (patternType === 0) {
          // Organic rosette spots
          ctx.ellipse(sx, 26 + rng() * 58, 7 + rng() * 5, 11 + rng() * 6, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
        } else {
          // Sleek forest stalker dorsal bands
          ctx.ellipse(sx, 36 + rng() * 26, 4 + rng() * 4, 24 + rng() * 14, (rng() - 0.5) * 0.35, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      // Fine hair strokes for stylized fur richness
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 95; i++) {
        const x = rng() * w;
        const y = rng() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 4, y + 4 + rng() * 6);
        ctx.stroke();
      }
    } else if (covering === 'scales' || covering === 'chitin') {
      ctx.strokeStyle = 'rgba(15,23,42,0.22)';
      ctx.lineWidth = 1;
      for (let row = 0; row < 12; row++) {
        for (let col = 0; col < 12; col++) {
          const cx = (col + (row % 2) * 0.5) * (w / 11);
          const cy = row * (h / 11);
          ctx.beginPath();
          ctx.arc(cx, cy, 5.5, 0, Math.PI);
          ctx.stroke();
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects gentle, GPU-efficient wind sway into instanced foliage materials while retaining full PBR lighting & shadows.
 */
function attachWindSwayShader(
  material: THREE.MeshStandardMaterial,
  swayAmplitude: number,
  swaySpeed: number,
  windUniforms: WindUniformTarget[],
): void {
  const uniforms: WindUniformTarget = {
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
  };
  windUniforms.push(uniforms);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uWindTime;
      uniform float uWindStrength;`,
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float mvHeightMask = clamp(position.y * 18.0, 0.0, 1.0);
      float mvPhase = uWindTime * ${swaySpeed.toFixed(2)};
      #ifdef USE_INSTANCING
        mvPhase += instanceMatrix[3].x * 7.5 + instanceMatrix[3].y * 5.3 + instanceMatrix[3].z * 6.9;
      #endif
      float mvSway = sin(mvPhase) * ${swayAmplitude.toFixed(4)} * mvHeightMask * uWindStrength;
      transformed.x += mvSway;
      transformed.z += cos(mvPhase * 0.83) * ${(swayAmplitude * 0.72).toFixed(4)} * mvHeightMask * uWindStrength;`,
    );
  };
  material.customProgramCacheKey = () => `mv_wind_${swayAmplitude.toFixed(4)}_${swaySpeed.toFixed(2)}`;
}

/**
 * Builds the reusable Microverse Stylized-Realism PBR Material Library shared across
 * geological formations, vegetation, crystals, settlements, Wildlings, and Homies.
 */
export function createMicroverseMaterialLibrary(
  seed: string,
  profile: GraphicsQualityProfile,
  maxAnisotropy: number,
): MicroverseMaterialLibrary {
  const disposables: Array<{ dispose: () => void }> = [];
  const windUniforms: WindUniformTarget[] = [];
  const texSize = profile.id === 'low' ? 64 : 128;
  const genNorm = profile.useNormalMaps;
  const usePhys = profile.usePhysicalMaterials;

  const rockMaps = createProceduralSurfaceMaps(seed, texSize, 'rock', 2.4, 2, 2, maxAnisotropy, genNorm);
  const strataMaps = createProceduralSurfaceMaps(seed, texSize, 'strata', 2.2, 2, 2, maxAnisotropy, genNorm);
  const barkMaps = createProceduralSurfaceMaps(seed, texSize, 'bark', 2.5, 1, 2, maxAnisotropy, genNorm);
  const leafMaps = createProceduralSurfaceMaps(seed, texSize, 'leaf', 1.6, 2, 2, maxAnisotropy, genNorm);
  const fabricMaps = createProceduralSurfaceMaps(seed, texSize, 'fabric', 1.5, 2, 2, maxAnisotropy, genNorm);
  const furMaps = createProceduralSurfaceMaps(seed, texSize, 'fur', 1.8, 2, 2, maxAnisotropy, genNorm);
  const metalMaps = createProceduralSurfaceMaps(seed, texSize, 'brushed_metal', 1.4, 2, 2, maxAnisotropy, genNorm);
  const tileMaps = createProceduralSurfaceMaps(seed, texSize, 'tile', 2.0, 2, 2, maxAnisotropy, genNorm);
  const contactShadowTex = createContactShadowTexture();

  for (const m of [rockMaps, strataMaps, barkMaps, leafMaps, fabricMaps, furMaps, metalMaps, tileMaps]) {
    disposables.push(m.bumpTex);
    if (m.normalTex) disposables.push(m.normalTex);
  }
  disposables.push(contactShadowTex);

  const normalProps = (maps: { bumpTex: THREE.CanvasTexture; normalTex: THREE.CanvasTexture | null }, scale: number) =>
    maps.normalTex
      ? { normalMap: maps.normalTex, normalScale: new THREE.Vector2(scale, scale) }
      : { bumpMap: maps.bumpTex, bumpScale: scale * 0.015 };

  // Geological & Mineral Materials (distinct physical signatures!)
  const granite = new THREE.MeshStandardMaterial({
    color: '#8b939e',
    roughness: 0.84,
    metalness: 0.06,
    roughnessMap: rockMaps.bumpTex,
    ...normalProps(rockMaps, 0.85),
  });

  const basalt = new THREE.MeshStandardMaterial({
    color: '#3f4959',
    roughness: 0.78,
    metalness: 0.12,
    roughnessMap: rockMaps.bumpTex,
    ...normalProps(rockMaps, 0.95),
  });

  const limestone = new THREE.MeshStandardMaterial({
    color: '#d4cab6',
    roughness: 0.86,
    metalness: 0.03,
    roughnessMap: strataMaps.bumpTex,
    ...normalProps(strataMaps, 0.75),
  });

  const sandstone = new THREE.MeshStandardMaterial({
    color: '#c98c5b',
    roughness: 0.88,
    metalness: 0.03,
    roughnessMap: strataMaps.bumpTex,
    ...normalProps(strataMaps, 0.85),
  });

  const obsidian = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#191d2b',
        roughness: 0.16,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.09,
        ior: 1.54,
        reflectivity: 0.9,
        ...normalProps(rockMaps, 0.4),
      })
    : new THREE.MeshStandardMaterial({
        color: '#1c2130',
        roughness: 0.22,
        metalness: 0.35,
      });

  const quartz_crystal = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#d8f3ff',
        emissive: '#38bdf8',
        emissiveIntensity: 0.22,
        roughness: 0.12,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        iridescence: 0.55,
        iridescenceIOR: 1.42,
        ior: 1.55,
        flatShading: true,
      })
    : new THREE.MeshStandardMaterial({
        color: '#cfefff',
        emissive: '#38bdf8',
        emissiveIntensity: 0.18,
        roughness: 0.18,
        metalness: 0.2,
        flatShading: true,
      });

  const emerald_crystal = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#34d399',
        emissive: '#059669',
        emissiveIntensity: 0.32,
        roughness: 0.14,
        metalness: 0.1,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        iridescence: 0.38,
        ior: 1.58,
        flatShading: true,
      })
    : new THREE.MeshStandardMaterial({
        color: '#34d399',
        emissive: '#059669',
        emissiveIntensity: 0.24,
        roughness: 0.22,
        metalness: 0.18,
        flatShading: true,
      });

  const opal_mineral = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#e0e7ff',
        emissive: '#818cf8',
        emissiveIntensity: 0.24,
        roughness: 0.16,
        metalness: 0.12,
        clearcoat: 0.95,
        iridescence: 1.0,
        iridescenceIOR: 1.48,
        iridescenceThicknessMinimum: 180,
        iridescenceThicknessMaximum: 520,
        flatShading: true,
      })
    : new THREE.MeshStandardMaterial({
        color: '#c7d2fe',
        emissive: '#6366f1',
        emissiveIntensity: 0.22,
        roughness: 0.2,
        metalness: 0.25,
        flatShading: true,
      });

  const metallic_ore = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#d99b52',
        roughness: 0.26,
        metalness: 0.88,
        anisotropy: 0.65,
        clearcoat: 0.25,
        ...normalProps(metalMaps, 0.55),
      })
    : new THREE.MeshStandardMaterial({
        color: '#d99b52',
        roughness: 0.3,
        metalness: 0.82,
      });

  const ancient_lithic = new THREE.MeshStandardMaterial({
    color: '#384659',
    emissive: '#1e3a5f',
    emissiveIntensity: 0.15,
    roughness: 0.66,
    metalness: 0.28,
    ...normalProps(strataMaps, 0.75),
  });

  const aether_crystal = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#fcd34d',
        emissive: '#f59e0b',
        emissiveIntensity: 0.55,
        roughness: 0.14,
        metalness: 0.15,
        clearcoat: 1.0,
        iridescence: 0.65,
        flatShading: true,
      })
    : new THREE.MeshStandardMaterial({
        color: '#fcd34d',
        emissive: '#f59e0b',
        emissiveIntensity: 0.45,
        roughness: 0.22,
        metalness: 0.25,
        flatShading: true,
      });

  // Vegetation & Organic Materials
  const bark = new THREE.MeshStandardMaterial({
    color: '#5b3f2c',
    roughness: 0.92,
    metalness: 0.0,
    ...normalProps(barkMaps, 0.85),
  });

  const foliage_broadleaf = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.78,
    metalness: 0.02,
    ...normalProps(leafMaps, 0.55),
  });

  const foliage_conifer = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.82,
    metalness: 0.02,
    ...normalProps(leafMaps, 0.65),
  });

  const foliage_fern = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.68,
    metalness: 0.02,
    side: THREE.DoubleSide,
    ...normalProps(leafMaps, 0.45),
  });

  const foliage_grass = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.74,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const foliage_flower = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.58,
    metalness: 0.02,
    emissive: '#fef08a',
    emissiveIntensity: 0.08,
  });

  const lumen_fungi_stalk = new THREE.MeshStandardMaterial({
    color: '#d8efe9',
    roughness: 0.62,
    metalness: 0.02,
  });

  const lumen_fungi_cap = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#5eead4',
        emissive: '#14b8a6',
        emissiveIntensity: 0.82,
        roughness: 0.28,
        metalness: 0.05,
        clearcoat: 0.6,
        clearcoatRoughness: 0.25,
      })
    : new THREE.MeshStandardMaterial({
        color: '#5eead4',
        emissive: '#14b8a6',
        emissiveIntensity: 0.72,
        roughness: 0.36,
        metalness: 0.06,
      });

  const wetland_reed = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const oasis_water = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#22b8cf',
        emissive: '#0c4a6e',
        emissiveIntensity: 0.14,
        roughness: 0.1,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        ior: 1.33,
      })
    : new THREE.MeshStandardMaterial({
        color: '#22b8cf',
        roughness: 0.18,
        metalness: 0.22,
      });

  const vent_crust = new THREE.MeshStandardMaterial({
    color: '#473634',
    emissive: '#ea580c',
    emissiveIntensity: 0.75,
    roughness: 0.76,
    metalness: 0.16,
    ...normalProps(rockMaps, 0.8),
  });

  if (profile.useWindAnimation) {
    attachWindSwayShader(foliage_broadleaf, 0.0022, 1.55, windUniforms);
    attachWindSwayShader(foliage_conifer, 0.0014, 1.35, windUniforms);
    attachWindSwayShader(foliage_fern, 0.0028, 2.05, windUniforms);
    attachWindSwayShader(foliage_grass, 0.0032, 2.4, windUniforms);
    attachWindSwayShader(wetland_reed, 0.0034, 2.25, windUniforms);
  }

  // Settlement Architectural Materials
  const settlement_clay = new THREE.MeshStandardMaterial({
    color: '#dfd0b8',
    roughness: 0.84,
    metalness: 0.02,
    ...normalProps(strataMaps, 0.35),
  });

  const settlement_terracotta = new THREE.MeshStandardMaterial({
    color: '#c25e36',
    roughness: 0.68,
    metalness: 0.05,
    ...normalProps(tileMaps, 0.75),
  });

  const settlement_timber = new THREE.MeshStandardMaterial({
    color: '#63432d',
    roughness: 0.88,
    metalness: 0.02,
    ...normalProps(barkMaps, 0.65),
  });

  const settlement_stone = new THREE.MeshStandardMaterial({
    color: '#7d8590',
    roughness: 0.85,
    metalness: 0.06,
    ...normalProps(tileMaps, 0.7),
  });

  const settlement_terrace_soil = new THREE.MeshStandardMaterial({
    color: '#5a432e',
    roughness: 0.94,
    metalness: 0.0,
    ...normalProps(strataMaps, 0.55),
  });

  const settlement_crop = new THREE.MeshStandardMaterial({
    color: '#6db852',
    roughness: 0.76,
    metalness: 0.02,
  });

  const settlement_brass = usePhys
    ? new THREE.MeshPhysicalMaterial({
        color: '#dca85c',
        roughness: 0.24,
        metalness: 0.88,
        anisotropy: 0.55,
        clearcoat: 0.3,
        ...normalProps(metalMaps, 0.4),
      })
    : new THREE.MeshStandardMaterial({
        color: '#d6a45c',
        roughness: 0.3,
        metalness: 0.82,
      });

  const settlement_glass = new THREE.MeshStandardMaterial({
    color: '#ffebb3',
    emissive: '#f59e0b',
    emissiveIntensity: 1.05,
    roughness: 0.2,
    metalness: 0.1,
  });

  const materials: Record<WorldMaterialId, THREE.Material> = {
    granite,
    basalt,
    limestone,
    sandstone,
    obsidian,
    quartz_crystal,
    emerald_crystal,
    opal_mineral,
    metallic_ore,
    ancient_lithic,
    aether_crystal,
    bark,
    foliage_broadleaf,
    foliage_conifer,
    foliage_fern,
    foliage_grass,
    foliage_flower,
    lumen_fungi_stalk,
    lumen_fungi_cap,
    wetland_reed,
    oasis_water,
    vent_crust,
    settlement_clay,
    settlement_terracotta,
    settlement_timber,
    settlement_stone,
    settlement_terrace_soil,
    settlement_crop,
    settlement_brass,
    settlement_glass,
  };

  for (const mat of Object.values(materials)) {
    disposables.push(mat);
  }

  const createCreatureCoveringMaterial = (
    genome: WildlingGenome,
    role: 'primary' | 'secondary' | 'accent',
  ): THREE.MeshStandardMaterial => {
    const coatTex = role === 'primary' ? createWildlingCoatTexture(genome, genome.covering) : null;
    if (coatTex) disposables.push(coatTex);

    const roughnessByCovering: Record<WildlingCovering, number> = {
      fur: 0.78,
      scales: 0.42,
      feathers: 0.64,
      chitin: 0.32,
      bark: 0.9,
      crystal: 0.16,
      membrane: 0.46,
    };

    const metalByCovering: Record<WildlingCovering, number> = {
      fur: 0.04,
      scales: 0.14,
      feathers: 0.08,
      chitin: 0.22,
      bark: 0.02,
      crystal: 0.2,
      membrane: 0.06,
    };

    const colorHex =
      role === 'primary'
        ? '#ffffff'
        : role === 'secondary'
          ? genome.secondaryColorHex
          : genome.accentColorHex;

    const matParams: THREE.MeshStandardMaterialParameters = {
      color: coatTex ? 0xffffff : colorHex,
      roughness: roughnessByCovering[genome.covering] ?? 0.74,
      metalness:
        role === 'accent' && genome.hasGoldenMarkings
          ? Math.max(0.28, metalByCovering[genome.covering])
          : metalByCovering[genome.covering],
      bumpMap: furMaps.bumpTex,
      bumpScale: genome.covering === 'fur' ? 0.008 : 0.005,
    };
    if (coatTex) {
      matParams.map = coatTex;
    }
    const mat = new THREE.MeshStandardMaterial(matParams);
    disposables.push(mat);
    return mat;
  };

  const createHomieFabricMaterial = (
    colorHex: string,
    roughness = 0.72,
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness,
      metalness: 0.05,
      bumpMap: fabricMaps.bumpTex,
      bumpScale: 0.006,
    });
    disposables.push(mat);
    return mat;
  };

  const createSoftContactShadowMaterial = (opacity = 0.48): THREE.MeshBasicMaterial => {
    const mat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    disposables.push(mat);
    return mat;
  };

  return {
    materials,
    windUniforms,
    contactShadowTex,
    fabricBumpTex: fabricMaps.bumpTex,
    furBumpTex: furMaps.bumpTex,
    createCreatureCoveringMaterial,
    createHomieFabricMaterial,
    createSoftContactShadowMaterial,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
      disposables.length = 0;
    },
  };
}
