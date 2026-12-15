import * as THREE from 'three';
import type { DiscoverableFeature, GeoCoordinates, PlanetGenerationParams, SurfaceSample } from '../types/game';
import type { GraphicsQualityProfile } from '../systems/graphicsConfig';
import { ProceduralPlanetGenerator, latLonToDirection } from '../procedural/planetGenerator';
import { createSeededRng, SeededNoise3D } from '../procedural/noise';
import { computeOblateRadiusFactor } from '../planetary/earthModel';
import { getGlobalEarthGeography } from '../planetary/hydrologyAndClimate';
import { buildPlanetaryCutawayGroup, latLonToSphereCanvasXY } from './planetaryVisuals';

export interface PlanetBuildArtifacts {
  rootGroup: THREE.Group;
  terrainMesh: THREE.Mesh;
  terrainUniforms: {
    uTime: { value: number };
    uCameraDist: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uCloudRotY: { value: number };
  };
  oceanMesh: THREE.Mesh;
  oceanMaterial: THREE.ShaderMaterial;
  overlayMesh: THREE.Mesh;
  overlayMaterial: THREE.MeshBasicMaterial;
  cutawayGroup: THREE.Group;
  cloudMesh: THREE.Mesh;
  cloudMaterial: THREE.ShaderMaterial;
  cirrusCloudMesh: THREE.Mesh | null;
  atmosphereOuterMesh: THREE.Mesh;
  atmosphereInnerMesh: THREE.Mesh;
  atmosphereOuterMat: THREE.ShaderMaterial;
  atmosphereInnerMat: THREE.ShaderMaterial;
  beaconGroup: THREE.Group;
  beaconMeshes: Map<
    string,
    { group: THREE.Group; coreMat: THREE.MeshStandardMaterial; ringMat: THREE.MeshBasicMaterial }
  >;
  beaconHitTargets: THREE.Object3D[];
  selectionReticle: THREE.Group;
  scanSweepMesh: THREE.Mesh;
  scanSweepMat: THREE.ShaderMaterial;
  disposables: Array<{ dispose: () => void }>;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Mean-radius-preserving oblate spheroid base radius at unit-sphere height ny = sin(lat).
 */
export function computeOblateBaseRadius(
  ny: number,
  params: Pick<PlanetGenerationParams, 'radius'>,
  flattening = 0.003353,
): number {
  return params.radius * computeOblateRadiusFactor(ny, flattening);
}

/**
 * Shared exact radial displacement helper used by terrain vertices, anomaly beacons,
 * flora, geological props, settlements, Wildlings, and Homies so every object sits flush on the surface.
 */
export function computeTerrainRadialOffset(
  sample: Pick<SurfaceSample, 'isLand' | 'elevation' | 'ridgeFactor'>,
  params: Pick<PlanetGenerationParams, 'radius' | 'elevationAmplitude'>,
): number {
  if (!sample.isLand) {
    return sample.elevation * params.elevationAmplitude * 0.48 * params.radius;
  }
  const baseLift = Math.pow(Math.max(0, sample.elevation), 0.92);
  // Subtle alpine ridge sharpening for crisp mountain silhouettes without altering sea level
  const ridgeAccent = sample.ridgeFactor * smoothstep(0.18, 0.56, sample.elevation) * 0.095;
  return (baseLift + ridgeAccent) * params.elevationAmplitude * params.radius;
}

/**
 * Generates paired equirectangular terrain Albedo, Tangent-Space Normal, and Roughness/AO maps
 * directly from the deterministic procedural planet elevation, slope, erosion, and biome model.
 */
function createPlanetSurfaceMaps(
  generator: ProceduralPlanetGenerator,
  profile: GraphicsQualityProfile,
  maxAnisotropy: number,
): {
  albedoTex: THREE.CanvasTexture;
  normalTex: THREE.CanvasTexture | null;
  roughnessTex: THREE.CanvasTexture;
} {
  // Keep CPU texture bake crisp and mobile-fast while GPU world-space detail shader adds infinite close-up sharpness
  const width =
    profile.id === 'low' ? 640 : profile.id === 'medium' ? 896 : profile.id === 'high' ? 1024 : 1280;
  const height = Math.floor(width / 2);

  const elevGrid = new Float32Array(width * height);
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext('2d');

  const albedoImg = albedoCtx ? albedoCtx.createImageData(width, height) : null;
  const roughImg = roughCtx ? roughCtx.createImageData(width, height) : null;

  const rockColor: [number, number, number] = [0.39, 0.41, 0.46];
  const wetSandColor: [number, number, number] = [0.64, 0.58, 0.44];
  const richSoilColor: [number, number, number] = [0.27, 0.24, 0.18];
  const snowBright: [number, number, number] = [0.94, 0.97, 1.0];

  // Pass 1: Sample deterministic biome, elevation, moisture, and mineral field
  const biomes = new Uint8Array(width * height);
  const ridges = new Float32Array(width * height);
  const moistures = new Float32Array(width * height);
  const minerals = new Float32Array(width * height);

  for (let py = 0; py < height; py++) {
    const theta = ((py + 0.5) / height) * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    for (let px = 0; px < width; px++) {
      const phi = ((px + 0.5) / width) * Math.PI * 2;
      const nx = -Math.cos(phi) * sinTheta;
      const ny = cosTheta;
      const nz = Math.sin(phi) * sinTheta;
      const sample = generator.sampleDirection(nx, ny, nz);

      const cell = py * width + px;
      elevGrid[cell] = sample.elevation;
      ridges[cell] = sample.ridgeFactor;
      moistures[cell] = sample.moisture;
      minerals[cell] = sample.mineralIndex / 100;

      // Compact biome code for slope & roughness modulation
      let bCode = 0;
      if (!sample.isLand) bCode = 1;
      else if (sample.biome === 'shoreline') bCode = 2;
      else if (sample.biome === 'snow_peak' || sample.biome === 'polar_ice') bCode = 3;
      else if (sample.biome === 'alpine_mountain') bCode = 4;
      else if (sample.biome === 'arid_basin') bCode = 5;
      else if (sample.biome === 'lush_forest') bCode = 6;
      biomes[cell] = bCode;

      if (albedoImg) {
        const p = cell * 4;
        albedoImg.data[p] = Math.round(sample.color[0] * 255);
        albedoImg.data[p + 1] = Math.round(sample.color[1] * 255);
        albedoImg.data[p + 2] = Math.round(sample.color[2] * 255);
        albedoImg.data[p + 3] = 255;
      }
    }
  }

  // Pass 2: Compute finite-difference slopes, valley ambient occlusion, cliff rock exposure,
  // biome roughness differentiation, and tangent-space normal map
  const normalCanvas = profile.useNormalMaps ? document.createElement('canvas') : null;
  if (normalCanvas) {
    normalCanvas.width = width;
    normalCanvas.height = height;
  }
  const normalCtx = normalCanvas ? normalCanvas.getContext('2d') : null;
  const normalImg = normalCtx ? normalCtx.createImageData(width, height) : null;

  const slopeScale = profile.id === 'ultra' ? 28.0 : profile.id === 'high' ? 25.0 : 22.0;

  for (let py = 0; py < height; py++) {
    const ym = Math.max(0, py - 1);
    const yp = Math.min(height - 1, py + 1);
    const sinLat = Math.max(0.22, Math.sin(((py + 0.5) / height) * Math.PI));

    for (let px = 0; px < width; px++) {
      const xm = (px - 1 + width) % width;
      const xp = (px + 1) % width;
      const cell = py * width + px;

      const eC = elevGrid[cell];
      const eL = elevGrid[py * width + xm];
      const eR = elevGrid[py * width + xp];
      const eU = elevGrid[ym * width + px];
      const eD = elevGrid[yp * width + px];

      const dX = ((eR - eL) / sinLat) * slopeScale;
      const dY = (eD - eU) * slopeScale;
      const slope = Math.min(1, Math.hypot(dX, dY) * 0.42);

      // Local concavity / erosion gully darkening (ambient occlusion in valleys & canyons)
      const laplacian = (eL + eR + eU + eD) * 0.25 - eC;
      const valleyCavity = clamp(laplacian * 32.0, 0, 0.42);
      const ridgeHighlight = clamp(-laplacian * 24.0, 0, 0.24);

      const bCode = biomes[cell];
      const p = cell * 4;

      if (albedoImg) {
        let r = albedoImg.data[p] / 255;
        let g = albedoImg.data[p + 1] / 255;
        let b = albedoImg.data[p + 2] / 255;

        if (bCode !== 1) {
          // Expose stratified granite/basalt cliff faces on steep slopes
          const cliffMask = smoothstep(0.24, 0.68, slope) * (bCode === 3 ? 0.55 : 0.85);
          r = r + (rockColor[0] - r) * cliffMask;
          g = g + (rockColor[1] - g) * cliffMask;
          b = b + (rockColor[2] - b) * cliffMask;

          // Wet darkened coastal strand right along sea level
          if (bCode === 2 && eC < 0.015) {
            const wet = 1 - smoothstep(0.0, 0.015, eC);
            r = r + (wetSandColor[0] - r) * wet * 0.55;
            g = g + (wetSandColor[1] - g) * wet * 0.55;
            b = b + (wetSandColor[2] - b) * wet * 0.55;
          }

          // Rich dark valley soil & erosion gullies in moist lowlands
          if (valleyCavity > 0.04 && moistures[cell] > 0.42) {
            const gully = valleyCavity * 0.72;
            r = r + (richSoilColor[0] - r) * gully;
            g = g + (richSoilColor[1] - g) * gully;
            b = b + (richSoilColor[2] - b) * gully;
          }

          // Subtle copper/mineral glints in high-mineral arid/mountain zones
          if (minerals[cell] > 0.72 && (bCode === 4 || bCode === 5)) {
            const vein = smoothstep(0.72, 0.94, minerals[cell]) * 0.22;
            r = clamp(r + vein * 0.28, 0, 1);
            g = clamp(g + vein * 0.16, 0, 1);
          }

          // Crisp sunlit alpine snow crests on high ridges
          if (bCode === 3 || (bCode === 4 && eC > 0.38)) {
            const crest = ridgeHighlight * 0.55;
            r = r + (snowBright[0] - r) * crest;
            g = g + (snowBright[1] - g) * crest;
            b = b + (snowBright[2] - b) * crest;
          }

          // Apply soft cavity AO & subtle ridge lift
          const shade = clamp(1.0 - valleyCavity * 0.55 + ridgeHighlight * 0.28, 0.62, 1.14);
          albedoImg.data[p] = Math.round(clamp(r * shade, 0, 1) * 255);
          albedoImg.data[p + 1] = Math.round(clamp(g * shade, 0, 1) * 255);
          albedoImg.data[p + 2] = Math.round(clamp(b * shade, 0, 1) * 255);
        }
      }

      // Biome-calibrated physical roughness (ice & wet shore reflect light; forests & arid sand stay velvety matte)
      if (roughImg) {
        let rough = 0.84;
        if (bCode === 1) rough = 0.35; // seabed / shallow shelf
        else if (bCode === 2) rough = eC < 0.012 ? 0.34 : 0.76; // wet shoreline to dry sand
        else if (bCode === 3) rough = 0.36; // glacial snow/ice sheen
        else if (bCode === 4) rough = 0.74 - ridges[cell] * 0.14; // exposed craggy stone
        else if (bCode === 5) rough = 0.88 - minerals[cell] * 0.18; // arid mineral basins
        else if (bCode === 6) rough = 0.91; // lush forest canopy floor
        else rough = 0.85; // temperate plains & steppe

        // Exposed cliffs are slightly crisper than soft meadows
        rough = clamp(rough - slope * 0.1 + valleyCavity * 0.12, 0.24, 0.96);
        const rByte = Math.round(rough * 255);
        roughImg.data[p] = rByte;
        roughImg.data[p + 1] = rByte;
        roughImg.data[p + 2] = rByte;
        roughImg.data[p + 3] = 255;
      }

      if (normalImg) {
        const nx = -dX * (bCode === 1 ? 0.35 : 1.0);
        const ny = dY * (bCode === 1 ? 0.35 : 1.0);
        const nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        normalImg.data[p] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        normalImg.data[p + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        normalImg.data[p + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        normalImg.data[p + 3] = 255;
      }
    }
  }

  // Pass 3: Soft 3x3 cross-filter on land albedo to eliminate hard 1-texel biome staircases on macro zoom
  if (albedoImg) {
    const src = new Uint8ClampedArray(albedoImg.data);
    const dst = albedoImg.data;
    for (let py = 1; py < height - 1; py++) {
      for (let px = 0; px < width; px++) {
        const xm = (px - 1 + width) % width;
        const xp = (px + 1) % width;
        const c = (py * width + px) * 4;
        const l = (py * width + xm) * 4;
        const r = (py * width + xp) * 4;
        const u = ((py - 1) * width + px) * 4;
        const d = ((py + 1) * width + px) * 4;
        for (let k = 0; k < 3; k++) {
          dst[c + k] = Math.round((src[c + k] * 4 + src[l + k] + src[r + k] + src[u + k] + src[d + k]) / 8);
        }
      }
    }
  }

  if (albedoCtx && albedoImg) {
    albedoCtx.putImageData(albedoImg, 0, 0);

    // Operation 6: Bake coherent deterministic D8 rivers and inland lakes onto natural planet albedo
    const geo = getGlobalEarthGeography(generator);
    albedoCtx.save();
    albedoCtx.lineCap = 'round';
    albedoCtx.lineJoin = 'round';
    for (const river of geo.rivers) {
      if (river.nodes.length < 2) continue;
      const pts = river.nodes.map((n) =>
        latLonToSphereCanvasXY(n.coords.lat, n.coords.lon, width, height),
      );
      // Soft fertile riparian greenery border
      albedoCtx.strokeStyle = 'rgba(42, 114, 72, 0.35)';
      albedoCtx.lineWidth = Math.max(2.4, width * 0.0046);
      albedoCtx.beginPath();
      albedoCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i].x - pts[i - 1].x) > width * 0.42) {
          albedoCtx.stroke();
          albedoCtx.beginPath();
          albedoCtx.moveTo(pts[i].x, pts[i].y);
        } else {
          albedoCtx.lineTo(pts[i].x, pts[i].y);
        }
      }
      albedoCtx.stroke();

      // River channel ribbon
      albedoCtx.strokeStyle = 'rgba(34, 134, 178, 0.82)';
      albedoCtx.lineWidth = Math.max(1.2, width * 0.0022);
      albedoCtx.beginPath();
      albedoCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i].x - pts[i - 1].x) > width * 0.42) {
          albedoCtx.stroke();
          albedoCtx.beginPath();
          albedoCtx.moveTo(pts[i].x, pts[i].y);
        } else {
          albedoCtx.lineTo(pts[i].x, pts[i].y);
        }
      }
      albedoCtx.stroke();
    }
    for (const lake of geo.lakes) {
      const pt = latLonToSphereCanvasXY(lake.coords.lat, lake.coords.lon, width, height);
      albedoCtx.fillStyle = 'rgba(28, 126, 168, 0.88)';
      albedoCtx.beginPath();
      albedoCtx.ellipse(pt.x, pt.y, Math.max(2.2, width * 0.0038), Math.max(1.6, width * 0.0028), 0, 0, Math.PI * 2);
      albedoCtx.fill();
    }
    albedoCtx.restore();
  }
  if (roughCtx && roughImg) roughCtx.putImageData(roughImg, 0, 0);
  if (normalCtx && normalImg) normalCtx.putImageData(normalImg, 0, 0);

  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.wrapS = THREE.RepeatWrapping;
  albedoTex.wrapT = THREE.ClampToEdgeWrapping;
  albedoTex.anisotropy = Math.min(8, maxAnisotropy);
  albedoTex.needsUpdate = true;

  const roughnessTex = new THREE.CanvasTexture(roughCanvas);
  roughnessTex.colorSpace = THREE.NoColorSpace;
  roughnessTex.wrapS = THREE.RepeatWrapping;
  roughnessTex.wrapT = THREE.ClampToEdgeWrapping;
  roughnessTex.anisotropy = Math.min(4, maxAnisotropy);
  roughnessTex.needsUpdate = true;

  let normalTex: THREE.CanvasTexture | null = null;
  if (normalCanvas) {
    normalTex = new THREE.CanvasTexture(normalCanvas);
    normalTex.colorSpace = THREE.NoColorSpace;
    normalTex.wrapS = THREE.RepeatWrapping;
    normalTex.wrapT = THREE.ClampToEdgeWrapping;
    normalTex.anisotropy = Math.min(8, maxAnisotropy);
    normalTex.needsUpdate = true;
  }

  return { albedoTex, normalTex, roughnessTex };
}

/**
 * Generates seamless spherical cloud layer alpha/density texture using 3D noise projected on the unit sphere.
 */
function createProceduralCloudTexture(
  width: number,
  seed: string,
  cloudTintHex: string,
  layer: 'cumulus' | 'cirrus',
): THREE.CanvasTexture {
  const height = Math.max(128, Math.floor(width / 2));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const noise = new SeededNoise3D(`${seed}:clouds:${layer}`);
  const swirl = new SeededNoise3D(`${seed}:cloud_swirl:${layer}`);
  const tint = new THREE.Color(cloudTintHex);
  const rBase = Math.round(tint.r * 255);
  const gBase = Math.round(tint.g * 255);
  const bBase = Math.round(tint.b * 255);

  if (ctx) {
    const img = ctx.createImageData(width, height);
    const data = img.data;

    for (let py = 0; py < height; py++) {
      const v = (py + 0.5) / height;
      const theta = v * Math.PI;
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);

      for (let px = 0; px < width; px++) {
        const u = (px + 0.5) / width;
        const phi = u * Math.PI * 2;
        const nx = sinTheta * Math.cos(phi);
        const ny = cosTheta;
        const nz = sinTheta * Math.sin(phi);

        let smoothAlpha = 0;
        if (layer === 'cumulus') {
          const s = swirl.fbm3D(nx * 2.3, ny * 2.3, nz * 2.3, 3) * 0.45;
          const tradeBand = Math.sin(ny * 7.2 + s * 4.2) * 0.085;
          const billow =
            noise.fbm3D(nx * 2.9 + s, ny * 3.5 - s * 0.55, nz * 2.9 + s, 5, 2.18, 0.54) * 0.5 +
            0.5 +
            tradeBand;
          const finePuff = noise.noise3D(nx * 14.0, ny * 14.0, nz * 14.0) * 0.06;
          const alphaNorm = clamp((billow + finePuff - 0.52) / 0.28, 0, 1);
          smoothAlpha = alphaNorm * alphaNorm * (3 - 2 * alphaNorm);
        } else {
          // Delicate swept high-altitude cirrus ribbons
          const streak = swirl.fbm3D(nx * 1.8, ny * 5.2, nz * 1.8, 3) * 0.65;
          const wisp =
            noise.fbm3D(nx * 2.4 + streak, ny * 7.5, nz * 2.4 - streak, 4, 2.2, 0.5) * 0.5 + 0.5;
          const alphaNorm = clamp((wisp - 0.58) / 0.24, 0, 1);
          smoothAlpha = alphaNorm * alphaNorm * 0.55;
        }

        const idx = (py * width + px) * 4;
        const shade = 0.84 + smoothAlpha * 0.16;
        data[idx] = Math.min(255, Math.round(rBase * shade));
        data[idx + 1] = Math.min(255, Math.round(gBase * shade));
        data[idx + 2] = Math.min(255, Math.round(bBase * shade));
        data[idx + 3] = Math.round(smoothAlpha * (layer === 'cumulus' ? 238 : 165));
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft radial star sprite texture for deep-space stars.
 */
function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.2, 'rgba(240,248,255,0.9)');
    grad.addColorStop(0.5, 'rgba(175,210,255,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildDeepSpaceField(
  profile: GraphicsQualityProfile,
  seed: string,
): { group: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = createSeededRng(`${seed}:stars`);

  const count = profile.starCount;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const starPalette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#cfe4ff'),
    new THREE.Color('#ffe8c8'),
    new THREE.Color('#b8d4ff'),
    new THREE.Color('#ffd4a6'),
    new THREE.Color('#e4d4ff'),
  ];

  for (let i = 0; i < count; i++) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const radius = 52 + rng() * 68;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    const c = starPalette[Math.floor(rng() * starPalette.length)];
    const brightness = 0.4 + Math.pow(rng(), 1.9) * 0.6;
    colors[i * 3] = c.r * brightness;
    colors[i * 3 + 1] = c.g * brightness;
    colors[i * 3 + 2] = c.b * brightness;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const spriteTex = createStarSpriteTexture();
  const starMat = new THREE.PointsMaterial({
    size: 0.66,
    map: spriteTex,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);
  disposables.push(starGeo, starMat, spriteTex);

  // Bright navigational beacon stars
  const heroStarCount = Math.max(32, Math.floor(count * 0.045));
  const heroPos = new Float32Array(heroStarCount * 3);
  const heroCol = new Float32Array(heroStarCount * 3);
  for (let i = 0; i < heroStarCount; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = 64 + rng() * 48;
    heroPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    heroPos[i * 3 + 1] = r * Math.cos(phi);
    heroPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const c = starPalette[i % starPalette.length];
    heroCol[i * 3] = c.r;
    heroCol[i * 3 + 1] = c.g;
    heroCol[i * 3 + 2] = c.b;
  }
  const heroGeo = new THREE.BufferGeometry();
  heroGeo.setAttribute('position', new THREE.BufferAttribute(heroPos, 3));
  heroGeo.setAttribute('color', new THREE.BufferAttribute(heroCol, 3));
  const heroMat = new THREE.PointsMaterial({
    size: 1.55,
    map: spriteTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  group.add(new THREE.Points(heroGeo, heroMat));
  disposables.push(heroGeo, heroMat);

  // Deep cosmic nebula skybox with subtle galactic dust & teal-indigo starlight band
  const skyGeo = new THREE.SphereGeometry(140, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uVoidColor: { value: new THREE.Color('#03060f') },
      uBandColor: { value: new THREE.Color('#0b1a34') },
      uTealNebula: { value: new THREE.Color('#0f293d') },
      uWarmDust: { value: new THREE.Color('#1d172c') },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uVoidColor;
      uniform vec3 uBandColor;
      uniform vec3 uTealNebula;
      uniform vec3 uWarmDust;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float galacticPlane = exp(-pow(d.y * 2.1 + d.x * 0.62, 2.0) * 3.6);
        float w1 = 0.5 + 0.5 * sin(d.x * 4.2 + d.z * 3.4) * cos(d.y * 4.8 - d.z * 2.7);
        float w2 = 0.5 + 0.5 * cos(d.x * 7.5 - d.y * 5.2 + d.z * 6.1);
        vec3 col = mix(uVoidColor, uBandColor, galacticPlane * 0.8);
        col = mix(col, uTealNebula, galacticPlane * w1 * 0.45);
        col = mix(col, uWarmDust, galacticPlane * w2 * 0.38);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  return { group, disposables };
}

/**
 * Builds the upgraded Stylized-Realism 3D Procedural Planet:
 * - High-tessellation smoothly displaced terrain with paired Albedo, Tangent Normal, and Roughness maps
 * - World-space 3D procedural micro-terrain fragment detail shader (infinite close-up crispness, zero blurry zoom!)
 * - Multi-octave animated Ocean Shader with shelf caustics, shoreline surf foam, Fresnel sky reflections & twilight glow
 * - Sun-shaded volumetric-feel Cumulus + high-altitude Cirrus dual cloud strata
 * - Rayleigh/Mie atmospheric scattering halo
 * - 6-part ancient surveyor anomaly beacons & scanning reticle
 */
export function buildProceduralPlanet(
  generator: ProceduralPlanetGenerator,
  profile: GraphicsQualityProfile,
  features: DiscoverableFeature[],
  discoveredFeatureIds: ReadonlySet<string>,
  maxAnisotropy: number,
): PlanetBuildArtifacts {
  const params: PlanetGenerationParams = generator.params;
  const radius = params.radius;
  const flattening = generator.getPhysicsProfile().flattening;
  const rootGroup = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Spin around the planet's own tilted polar axis (ZXY = Rz(tilt) * Rx(0) * Ry(spin)) with zero precession wobble
  rootGroup.rotation.order = 'ZXY';
  rootGroup.rotation.z = THREE.MathUtils.degToRad(params.axialTiltDeg);

  // 1. TRUE 3D DISPLACED OBLATE TERRAIN SPHERE + PAIRED ALBEDO / NORMAL / ROUGHNESS MAPS + WORLD-SPACE DETAIL SHADER
  const widthSegs = Math.max(72, Math.min(176, profile.terrainDetail * 2 + 8));
  const heightSegs = Math.max(48, Math.min(112, Math.round(profile.terrainDetail * 1.35)));
  const terrainGeo = new THREE.SphereGeometry(radius, widthSegs, heightSegs);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const vertexCount = posAttr.count;

  for (let i = 0; i < vertexCount; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const sample = generator.sampleDirection(vx, vy, vz);
    const oblateR = computeOblateBaseRadius(sample.ny, params, flattening);
    const disp = computeTerrainRadialOffset(sample, params);
    const r = oblateR + disp;
    posAttr.setXYZ(i, sample.nx * r, sample.ny * r, sample.nz * r);
  }

  terrainGeo.computeVertexNormals();
  // Weld longitude seam normals so shading wraps seamlessly 360 degrees
  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;
  const rowStride = widthSegs + 1;
  for (let iy = 0; iy <= heightSegs; iy++) {
    const first = iy * rowStride;
    const last = first + widthSegs;
    const nx = (normAttr.getX(first) + normAttr.getX(last)) * 0.5;
    const ny = (normAttr.getY(first) + normAttr.getY(last)) * 0.5;
    const nz = (normAttr.getZ(first) + normAttr.getZ(last)) * 0.5;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    normAttr.setXYZ(first, nx / nLen, ny / nLen, nz / nLen);
    normAttr.setXYZ(last, nx / nLen, ny / nLen, nz / nLen);
  }
  normAttr.needsUpdate = true;
  terrainGeo.computeBoundingSphere();
  terrainGeo.userData.widthSegs = widthSegs;
  terrainGeo.userData.heightSegs = heightSegs;

  const surfaceMaps = createPlanetSurfaceMaps(generator, profile, maxAnisotropy);
  disposables.push(surfaceMaps.albedoTex, surfaceMaps.roughnessTex);
  if (surfaceMaps.normalTex) disposables.push(surfaceMaps.normalTex);

  const terrainUniforms = {
    uTime: { value: 0 },
    uCameraDist: { value: 7.3 },
    uSunDir: { value: new THREE.Vector3(1, 0.3, 0.5).normalize() },
    uCloudRotY: { value: 0 },
  };

  const terrainMatParams: THREE.MeshStandardMaterialParameters = {
    color: 0xffffff,
    map: surfaceMaps.albedoTex,
    roughness: 1.0,
    roughnessMap: surfaceMaps.roughnessTex,
    metalness: 0.04,
    envMapIntensity: 0.72,
  };
  if (surfaceMaps.normalTex) {
    terrainMatParams.normalMap = surfaceMaps.normalTex;
    terrainMatParams.normalScale = new THREE.Vector2(1.15, 1.15);
  }
  const terrainMat = new THREE.MeshStandardMaterial(terrainMatParams);

  if (profile.useProceduralDetailShader) {
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uMvTime = terrainUniforms.uTime;
      shader.uniforms.uMvCamDist = terrainUniforms.uCameraDist;
      shader.uniforms.uMvCloudRotY = terrainUniforms.uCloudRotY;
      shader.uniforms.uMvPlanetRadius = { value: radius };

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMvLocalPos;
        varying vec3 vMvLocalNormal;`,
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMvLocalPos = position;
        vMvLocalNormal = normal;`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uMvTime;
        uniform float uMvCamDist;
        uniform float uMvCloudRotY;
        uniform float uMvPlanetRadius;
        varying vec3 vMvLocalPos;
        varying vec3 vMvLocalNormal;

        float mvHash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float mvNoise3(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(mvHash(i + vec3(0,0,0)), mvHash(i + vec3(1,0,0)), f.x),
                mix(mvHash(i + vec3(0,1,0)), mvHash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(mvHash(i + vec3(0,0,1)), mvHash(i + vec3(1,0,1)), f.x),
                mix(mvHash(i + vec3(0,1,1)), mvHash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        float mvFbm3(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * mvNoise3(p);
            p = p * 2.13 + vec3(13.7, -7.1, 5.3);
            a *= 0.5;
          }
          return v;
        }`,
      );

      // Inject crisp world-space micro-terrain grain, cliff strata, organic grass/soil & snow drifts, and drifting cloud shadows
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 mvDir = normalize(vMvLocalPos);
        float mvAlt = length(vMvLocalPos) - uMvPlanetRadius;
        float mvSlope = clamp(1.0 - dot(normalize(vMvLocalNormal), mvDir), 0.0, 1.0);
        // Distance-based LOD fades prevent sub-pixel Nyquist shimmering at orbital distances
        // while keeping infinite world-space micro-detail razor sharp when zoomed into habitats
        float mvMidFade = 1.0 - smoothstep(3.5, 5.4, uMvCamDist);
        float mvClose = 1.0 - smoothstep(2.65, 4.15, uMvCamDist);

        // Smooth orbital macro grain + distance-gated mid & micro surface synthesis
        float mvMacroGrain = mvNoise3(mvDir * 24.0) * 0.65 + mvNoise3(mvDir * 48.0) * 0.35;
        float mvMidGrain = mvMidFade > 0.01 ? mvFbm3(mvDir * 84.0) : 0.5;
        float mvMicroGrain = mvClose > 0.01 ? mvFbm3(mvDir * 210.0) : 0.5;
        float mvBladeGrain = mvClose > 0.01 ? mvNoise3(mvDir * 440.0) : 0.5;

        // Distance-gated micro-relief shading so sunlight catches ridges & pebbles up close without orbital buzzing
        float mvMicroRelief = 1.0;
        if (mvMidFade > 0.01) {
          float mvReliefDx = mvMidGrain - mvFbm3((mvDir + vec3(0.0024, 0.0, 0.0)) * 84.0);
          mvMicroRelief = clamp(1.0 + mvReliefDx * (mvMidFade * 1.1 + mvClose * 1.6), 0.82, 1.20);
        }

        // Stratified rock bands along slopes and mountain ridges (faded softly from orbit)
        float mvStrata = sin(mvAlt * 190.0 + mvMacroGrain * 4.2) * 0.5 + 0.5;
        float mvRockMask = smoothstep(0.032, 0.145, mvSlope) * step(0.002, mvAlt);

        // Rich painterly grass/meadow dapple + fine turf blades when zoomed into habitats
        float mvOrbitalMod = mix(0.95, 1.05, mvMacroGrain);
        float mvMidMod = mix(0.91, 1.09, mvMacroGrain * 0.45 + mvMidGrain * 0.55);
        float mvCloseDetail = mix(0.86, 1.14, mvMicroGrain * 0.62 + mvBladeGrain * 0.38);
        float mvBaseShade = mix(mvOrbitalMod, mvMidMod, mvMidFade);
        float mvCombinedShade = mix(mvBaseShade, mvBaseShade * mvCloseDetail, mvClose * 0.88) * mvMicroRelief;

        // Break up any macro-texture snow edges with natural wind-sculpted 3D snow drifts
        float mvSnowLine = smoothstep(0.145 + (mvMacroGrain - 0.5) * 0.04, 0.205 + (mvMacroGrain - 0.5) * 0.03, mvAlt);
        vec3 mvCliffCol = mix(vec3(0.31, 0.34, 0.40), vec3(0.52, 0.49, 0.44), mix(0.5, mvStrata, mvMidFade));
        vec3 mvSurface = mix(
          diffuseColor.rgb * mvCombinedShade,
          mvCliffCol * mix(1.0, mvCloseDetail, mvClose) * mvMicroRelief,
          mvRockMask * (0.28 + mvClose * 0.40)
        );

        // Sunlit alpine snow drifts & fine crystalline sparkle (close-up only)
        vec3 mvSnowCol = vec3(0.92, 0.96, 1.0) * mix(0.96, 1.03, mix(mvMacroGrain, mvMicroGrain, mvClose));
        mvSurface = mix(mvSurface, mvSnowCol, mvSnowLine * (1.0 - mvRockMask * 0.65) * 0.48);
        float mvSparkle = smoothstep(0.80, 0.96, mvBladeGrain) * mvSnowLine * mvClose;
        mvSurface += vec3(0.14, 0.18, 0.24) * mvSparkle;

        // Subtle animated drifting cloud shadow projection onto continents (faded gently in macro closeup)
        float cs = cos(-uMvCloudRotY);
        float sn = sin(-uMvCloudRotY);
        vec3 mvCloudPos = vec3(mvDir.x * cs - mvDir.z * sn, mvDir.y, mvDir.x * sn + mvDir.z * cs);
        float mvCloudShade = smoothstep(0.56, 0.82, mvFbm3(mvCloudPos * 3.4));
        diffuseColor.rgb = mvSurface * (1.0 - mvCloudShade * 0.12 * (1.0 - mvClose * 0.5));`,
      );
    };
    terrainMat.customProgramCacheKey = () => `mv_terrain_triplanar_${profile.id}`;
  }

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'planet-terrain';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  rootGroup.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // 2. MULTI-OCTAVE ANIMATED OBLATE OCEAN SHADER (Caustics, Shoreline Surf, Sky Fresnel, Crisp Sun Glint)
  const oceanGeo = new THREE.SphereGeometry(
    radius * 1.0012,
    profile.oceanSegments,
    Math.floor(profile.oceanSegments * 0.75),
  );
  const oceanPos = oceanGeo.attributes.position as THREE.BufferAttribute;
  const waterDepth = new Float32Array(oceanPos.count);
  for (let i = 0; i < oceanPos.count; i++) {
    const ox = oceanPos.getX(i);
    const oy = oceanPos.getY(i);
    const oz = oceanPos.getZ(i);
    const s = generator.sampleDirection(ox, oy, oz);
    const oceanR = computeOblateBaseRadius(s.ny, params, flattening) * 1.0012;
    oceanPos.setXYZ(i, s.nx * oceanR, s.ny * oceanR, s.nz * oceanR);
    waterDepth[i] = clamp(-s.elevation / 0.34, 0, 1);
  }
  oceanGeo.computeVertexNormals();
  oceanGeo.setAttribute('aDepth', new THREE.BufferAttribute(waterDepth, 1));

  const oceanMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    uniforms: {
      uTime: { value: 0 },
      uCameraDist: { value: 7.3 },
      uSunDir: { value: new THREE.Vector3(1, 0.3, 0.5).normalize() },
      uDeepColor: { value: new THREE.Color(params.colorIdentity.deepOceanHex) },
      uShallowColor: { value: new THREE.Color(params.colorIdentity.shallowOceanHex) },
      uSunColor: { value: new THREE.Color(params.colorIdentity.sunTintHex) },
      uAtmoColor: { value: new THREE.Color(params.colorIdentity.atmosphereHex) },
      uHorizonColor: { value: new THREE.Color(params.colorIdentity.atmosphereHorizonHex) },
      uWaveDetail: { value: profile.oceanWaveDetail },
    },
    vertexShader: `
      attribute float aDepth;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalDir;
      varying float vDepth;

      void main() {
        vDepth = aDepth;
        vLocalDir = normalize(position);
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCameraDist;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSunColor;
      uniform vec3 uAtmoColor;
      uniform vec3 uHorizonColor;
      uniform float uWaveDetail;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalDir;
      varying float vDepth;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Distance-gated swells & capillary ripples so orbital oceans gleam smoothly without sub-pixel aliasing
        float t = uTime;
        float capFade = 1.0 - smoothstep(3.3, 5.4, uCameraDist);
        float w1 = sin(vLocalDir.x * 34.0 + t * 0.95 + vLocalDir.z * 28.0);
        float w2 = cos(vLocalDir.y * 42.0 - t * 0.80 + vLocalDir.x * 26.0);
        float w3 = capFade > 0.01 ? sin((vLocalDir.z - vLocalDir.x) * 96.0 + t * 1.45 + vLocalDir.y * 64.0) * capFade : 0.0;
        float w4 = capFade > 0.01 ? cos((vLocalDir.x + vLocalDir.y) * 136.0 - t * 1.85 - vLocalDir.z * 82.0) * capFade : 0.0;

        float gradU = w1 * 0.42 + w3 * 0.32 + w4 * 0.20;
        float gradV = w2 * 0.42 - w3 * 0.28 + w4 * 0.22;

        vec3 refAxis = abs(N.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 tangent = normalize(cross(refAxis, N));
        vec3 bitangent = cross(N, tangent);
        float waveAmp = (0.014 + capFade * 0.014) * uWaveDetail;
        vec3 waveN = normalize(N + (tangent * gradU + bitangent * gradV) * waveAmp);

        float ndl = dot(waveN, L);
        float dayFactor = smoothstep(-0.16, 0.24, ndl);
        float twilightBand = exp(-pow((ndl - 0.02) * 6.0, 2.0));

        // Depth-based pelagic absorption + sunlit turquoise coastal lagoons
        float shallowMask = 1.0 - smoothstep(0.0, 0.52, vDepth);
        float veryShallow = 1.0 - smoothstep(0.0, 0.16, vDepth);
        vec3 abyssCol = uDeepColor * 0.62;
        vec3 waterCol = mix(abyssCol, uDeepColor, smoothstep(0.45, 0.95, 1.0 - vDepth));
        waterCol = mix(waterCol, uShallowColor, shallowMask * 0.88);
        waterCol = mix(waterCol, vec3(0.24, 0.78, 0.82), veryShallow * 0.42);

        // Subtle underwater caustic shimmer across sunny shallow shelves (close-up gated)
        float caustic = capFade * pow(max(0.0, sin(vLocalDir.x * 110.0 + t * 1.4) * cos(vLocalDir.z * 110.0 - t * 1.2)), 2.0);
        waterCol += vec3(0.18, 0.45, 0.48) * caustic * veryShallow * dayFactor * 0.5;

        vec3 litWater = waterCol * (0.08 + dayFactor * 0.98);
        litWater += vec3(0.42, 0.20, 0.10) * twilightBand * 0.42;

        // Smooth solar specular reflection (bloom-safe, zero pixel strobing)
        vec3 H = normalize(L + V);
        float specSparkle = pow(max(dot(waveN, H), 0.0), 76.0) * (0.68 + capFade * 0.42);
        float specTight = pow(max(dot(waveN, H), 0.0), 34.0) * 0.44;
        float specBroad = pow(max(dot(waveN, H), 0.0), 11.0) * 0.16;
        vec3 sunTint = mix(uSunColor, vec3(1.0, 0.68, 0.42), twilightBand * 0.65);
        vec3 specular = sunTint * (specSparkle + specTight + specBroad) * dayFactor;

        // Physically motivated Schlick Fresnel sky & horizon reflection
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(waveN, V), 0.0), 4.2);
        vec3 skyReflCol = mix(uAtmoColor, uHorizonColor, 0.45);
        vec3 skyReflect = skyReflCol * fresnel * (0.12 + dayFactor * 0.68);

        // Animated surf foam & gentle breaking shoreline bands
        float surfWave = 0.5 + 0.5 * sin(vDepth * 42.0 - t * 1.6 + w1 * 1.5);
        float foamEdge = smoothstep(0.085, 0.0, vDepth) * (0.45 + 0.55 * surfWave) * dayFactor;
        float crestFoam = smoothstep(0.15, 0.04, vDepth) * smoothstep(0.65, 0.95, surfWave) * dayFactor * 0.30 * (0.35 + 0.65 * capFade);
        vec3 foamCol = vec3(0.92, 0.97, 1.0) * (foamEdge * 0.48 + crestFoam);

        vec3 finalColor = litWater + specular + skyReflect + foamCol;
        float alpha = mix(0.76, 0.98, smoothstep(0.0, 0.28, vDepth));
        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
  });

  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.name = 'planet-ocean';
  oceanMesh.renderOrder = 1;
  rootGroup.add(oceanMesh);
  disposables.push(oceanGeo, oceanMaterial);

  // 2.5. TERRAIN-HUGGING 3D PLANETARY SCIENCE OVERLAY SHELL (tectonics, climate, hydrology, resources)
  // Conforms above BOTH ocean AND high continental mountain ridges so overlays never clip beneath terrain
  const overlayGeo = new THREE.SphereGeometry(radius, 96, 64);
  const oPos = overlayGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < oPos.count; i++) {
    const ox = oPos.getX(i);
    const oy = oPos.getY(i);
    const oz = oPos.getZ(i);
    const s = generator.sampleDirection(ox, oy, oz);
    const oblateR = computeOblateBaseRadius(s.ny, params, flattening);
    const terrainR = oblateR + computeTerrainRadialOffset(s, params);
    const overlayR = Math.max(oblateR + 0.016, terrainR + 0.018);
    oPos.setXYZ(i, s.nx * overlayR, s.ny * overlayR, s.nz * overlayR);
  }
  overlayGeo.computeVertexNormals();
  const overlayMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const overlayMesh = new THREE.Mesh(overlayGeo, overlayMaterial);
  overlayMesh.name = 'planet-science-overlay';
  overlayMesh.renderOrder = 6;
  overlayMesh.visible = false;
  rootGroup.add(overlayMesh);
  disposables.push(overlayGeo, overlayMaterial);

  // 2.6. TOGGLEABLE 3D PLANETARY INTERIOR CUTAWAY GROUP (hidden by default)
  const cutawayBuilt = buildPlanetaryCutawayGroup(generator, surfaceMaps.albedoTex, profile);
  const cutawayGroup = cutawayBuilt.group;
  rootGroup.add(cutawayGroup);
  disposables.push(...cutawayBuilt.disposables);

  // 3. VOLUMETRIC-FEEL SUN-SHADED CUMULUS CLOUDS + HIGH-ALTITUDE CIRRUS LAYER
  const cloudTex = createProceduralCloudTexture(
    profile.cloudTextureWidth,
    params.seed,
    params.colorIdentity.cloudTintHex,
    'cumulus',
  );
  cloudTex.anisotropy = Math.min(4, maxAnisotropy);

  const cloudGeo = new THREE.SphereGeometry(
    radius * 1.032,
    profile.cloudSegments,
    Math.floor(profile.cloudSegments * 0.75),
  );
  const cloudMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uCloudMap: { value: cloudTex },
      uSunDir: { value: new THREE.Vector3(1, 0.3, 0.5).normalize() },
      uOpacity: { value: Math.min(0.82, params.cloudDensity * 1.08) },
      uCameraDist: { value: 7.3 },
      uSunColor: { value: new THREE.Color('#ffffff') },
      uShadowColor: { value: new THREE.Color('#6f8eb5') },
      uTwilightColor: { value: new THREE.Color('#f7a476') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uCloudMap;
      uniform vec3 uSunDir;
      uniform float uOpacity;
      uniform float uCameraDist;
      uniform vec3 uSunColor;
      uniform vec3 uShadowColor;
      uniform vec3 uTwilightColor;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec4 tex = texture2D(uCloudMap, vUv);
        if (tex.a < 0.03) discard;

        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float ndl = dot(N, L);
        float dayLit = smoothstep(-0.24, 0.34, ndl);
        float twilight = exp(-pow((ndl - 0.02) * 5.2, 2.0));
        float thickness = tex.a;
        vec3 litTop = mix(uShadowColor * 0.48, uSunColor, dayLit);
        litTop = mix(litTop, uTwilightColor, twilight * 0.52);
        // Gentle silver-lining scattering & limb fade so clouds never form dark outlines against space
        float viewDot = max(dot(N, V), 0.0);
        float limbFade = smoothstep(0.06, 0.28, viewDot);
        float closeFade = smoothstep(2.85, 4.15, uCameraDist);
        float rim = pow(1.0 - viewDot, 2.6) * dayLit * 0.24;
        vec3 col = tex.rgb * litTop * (0.94 + thickness * 0.16) + uSunColor * rim;

        gl_FragColor = vec4(col, tex.a * uOpacity * limbFade * (0.12 + 0.88 * closeFade));
      }
    `,
  });

  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMaterial);
  cloudMesh.name = 'planet-clouds';
  cloudMesh.renderOrder = 2;
  rootGroup.add(cloudMesh);
  disposables.push(cloudGeo, cloudMaterial, cloudTex);

  let cirrusCloudMesh: THREE.Mesh | null = null;
  if (profile.dualCloudLayer) {
    const cirrusTex = createProceduralCloudTexture(
      Math.max(512, Math.floor(profile.cloudTextureWidth * 0.75)),
      params.seed,
      '#f2f9ff',
      'cirrus',
    );
    const cirrusGeo = new THREE.SphereGeometry(
      radius * 1.044,
      Math.max(28, profile.cloudSegments - 8),
      Math.max(20, Math.floor(profile.cloudSegments * 0.6)),
    );
    const cirrusMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cirrusTex,
      transparent: true,
      opacity: Math.min(0.38, params.cloudDensity * 0.48),
      roughness: 0.94,
      metalness: 0.0,
      depthWrite: false,
    });
    cirrusCloudMesh = new THREE.Mesh(cirrusGeo, cirrusMat);
    cirrusCloudMesh.name = 'planet-clouds-cirrus';
    cirrusCloudMesh.renderOrder = 3;
    rootGroup.add(cirrusCloudMesh);
    disposables.push(cirrusGeo, cirrusMat, cirrusTex);
  }

  // 4. TWO-PART RAYLEIGH / MIE ATMOSPHERIC SCATTERING HALO
  const atmoOuterGeo = new THREE.SphereGeometry(radius * 1.145, 52, 38);
  const atmosphereOuterMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(1, 0.3, 0.5).normalize() },
      uAtmoColor: { value: new THREE.Color(params.colorIdentity.atmosphereHex) },
      uHorizonColor: { value: new THREE.Color(params.colorIdentity.atmosphereHorizonHex) },
      uIntensity: { value: params.atmosphereIntensity },
    },
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uAtmoColor;
      uniform vec3 uHorizonColor;
      uniform float uIntensity;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float inward = clamp(-dot(N, V), 0.0, 1.0);
        float corona = pow(inward, 2.75);
        float sunSide = smoothstep(-0.32, 0.42, dot(N, L));
        float sunsetGlow = exp(-pow((dot(N, L) - 0.01) * 4.4, 2.0));
        float mieForward = pow(max(dot(-V, L), 0.0), 6.0) * 0.25;

        vec3 dayGlow = mix(uAtmoColor, uHorizonColor, 0.44);
        vec3 twilightTint = vec3(1.0, 0.56, 0.32);
        vec3 color = mix(dayGlow, twilightTint, sunsetGlow * 0.45) + vec3(1.0, 0.92, 0.78) * mieForward;

        float alpha = corona * (0.12 + sunSide * 0.88) * uIntensity;
        gl_FragColor = vec4(color * alpha * 1.55, alpha);
      }
    `,
  });

  const atmosphereOuterMesh = new THREE.Mesh(atmoOuterGeo, atmosphereOuterMat);
  atmosphereOuterMesh.name = 'planet-atmosphere-outer';
  atmosphereOuterMesh.renderOrder = 5;
  rootGroup.add(atmosphereOuterMesh);
  disposables.push(atmoOuterGeo, atmosphereOuterMat);

  const atmoInnerGeo = new THREE.SphereGeometry(radius * 1.024, 48, 34);
  const atmosphereInnerMat = new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(1, 0.3, 0.5).normalize() },
      uAtmoColor: { value: new THREE.Color(params.colorIdentity.atmosphereHex) },
      uHorizonColor: { value: new THREE.Color(params.colorIdentity.atmosphereHorizonHex) },
      uIntensity: { value: params.atmosphereIntensity * 0.58 },
    },
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uAtmoColor;
      uniform vec3 uHorizonColor;
      uniform float uIntensity;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        float sunMask = smoothstep(-0.24, 0.38, dot(N, L));
        float sunset = exp(-pow((dot(N, L) - 0.02) * 5.0, 2.0));
        vec3 col = mix(uAtmoColor, uHorizonColor, 0.35);
        col = mix(col, vec3(1.0, 0.62, 0.36), sunset * 0.36);
        float alpha = fresnel * (0.1 + sunMask * 0.66) * uIntensity;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });

  const atmosphereInnerMesh = new THREE.Mesh(atmoInnerGeo, atmosphereInnerMat);
  atmosphereInnerMesh.name = 'planet-atmosphere-inner';
  atmosphereInnerMesh.renderOrder = 4;
  rootGroup.add(atmosphereInnerMesh);
  disposables.push(atmoInnerGeo, atmosphereInnerMat);

  // 5. UPGRADED 6-PART ANCIENT SURVEYOR ANOMALY BEACONS
  const beaconGroup = new THREE.Group();
  beaconGroup.name = 'planet-beacons';
  const beaconMeshes = new Map<
    string,
    { group: THREE.Group; coreMat: THREE.MeshStandardMaterial; ringMat: THREE.MeshBasicMaterial }
  >();
  const beaconHitTargets: THREE.Object3D[] = [];

  const plinthGeo = new THREE.CylinderGeometry(0.036, 0.052, 0.016, 6);
  const baseCollarGeo = new THREE.CylinderGeometry(0.026, 0.036, 0.018, 8);
  const spireGeo = new THREE.CylinderGeometry(0.007, 0.02, 0.095, 6);
  const ringGeo = new THREE.TorusGeometry(0.068, 0.0055, 8, 28);
  const innerGyroGeo = new THREE.TorusGeometry(0.044, 0.0038, 6, 20);
  const crystalGeo = new THREE.OctahedronGeometry(0.026, 0);
  crystalGeo.scale(0.82, 1.38, 0.82);
  const hitSphereGeo = new THREE.SphereGeometry(0.15, 12, 10);

  const plinthStoneMat = new THREE.MeshStandardMaterial({
    color: '#323f52',
    roughness: 0.78,
    metalness: 0.16,
  });
  const baseMetalMat = new THREE.MeshStandardMaterial({
    color: '#52657d',
    roughness: 0.32,
    metalness: 0.86,
  });
  const hitInvisibleMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  disposables.push(
    plinthGeo,
    baseCollarGeo,
    spireGeo,
    ringGeo,
    innerGyroGeo,
    crystalGeo,
    hitSphereGeo,
    plinthStoneMat,
    baseMetalMat,
    hitInvisibleMat,
  );

  const upAxis = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();

  for (const feat of features) {
    const isDiscovered = discoveredFeatureIds.has(feat.id);
    const sample = generator.sampleDirection(feat.direction[0], feat.direction[1], feat.direction[2]);
    const surfOffset = sample.isLand ? computeTerrainRadialOffset(sample, params) : 0.004;
    const anchorRadius = computeOblateBaseRadius(sample.ny, params, flattening) + surfOffset;

    const marker = new THREE.Group();
    normalVec.set(feat.direction[0], feat.direction[1], feat.direction[2]).normalize();
    marker.position.copy(normalVec).multiplyScalar(anchorRadius);
    marker.quaternion.setFromUnitVectors(upAxis, normalVec);

    const accentHex = isDiscovered ? '#34d399' : '#f5b942';
    const coreMat = profile.usePhysicalMaterials
      ? new THREE.MeshPhysicalMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity: isDiscovered ? 0.65 : 1.05,
          roughness: 0.14,
          metalness: 0.18,
          clearcoat: 1.0,
          flatShading: true,
        })
      : new THREE.MeshStandardMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity: isDiscovered ? 0.55 : 0.9,
          roughness: 0.22,
          metalness: 0.35,
          flatShading: true,
        });
    const ringMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: isDiscovered ? 0.55 : 0.85,
      depthWrite: false,
    });
    disposables.push(coreMat, ringMat);

    const plinth = new THREE.Mesh(plinthGeo, plinthStoneMat);
    plinth.position.y = 0.008;
    marker.add(plinth);

    const base = new THREE.Mesh(baseCollarGeo, baseMetalMat);
    base.position.y = 0.022;
    marker.add(base);

    const spire = new THREE.Mesh(spireGeo, baseMetalMat);
    spire.position.y = 0.072;
    marker.add(spire);

    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.036;
    ring.name = 'beacon-ring';
    marker.add(ring);

    const gyro = new THREE.Mesh(innerGyroGeo, baseMetalMat);
    gyro.position.y = 0.145;
    gyro.rotation.x = Math.PI * 0.28;
    gyro.name = 'beacon-gyro';
    marker.add(gyro);

    const crystal = new THREE.Mesh(crystalGeo, coreMat);
    crystal.position.y = 0.145;
    crystal.name = 'beacon-crystal';
    marker.add(crystal);

    const hitMesh = new THREE.Mesh(hitSphereGeo, hitInvisibleMat);
    hitMesh.position.y = 0.08;
    hitMesh.userData.featureId = feat.id;
    hitMesh.userData.direction = feat.direction;
    marker.add(hitMesh);
    beaconHitTargets.push(hitMesh);

    beaconGroup.add(marker);
    beaconMeshes.set(feat.id, { group: marker, coreMat, ringMat });
  }
  rootGroup.add(beaconGroup);

  // 6. 3D SURFACE SELECTION & ORBITAL SCANNING RETICLE
  const selectionReticle = new THREE.Group();
  selectionReticle.visible = false;

  const outerReticleGeo = new THREE.RingGeometry(0.115, 0.132, 48);
  const outerReticleMat = new THREE.MeshBasicMaterial({
    color: '#7dd3fc',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const outerReticle = new THREE.Mesh(outerReticleGeo, outerReticleMat);
  outerReticle.rotation.x = -Math.PI / 2;
  outerReticle.position.y = 0.025;
  outerReticle.name = 'reticle-outer';
  selectionReticle.add(outerReticle);

  const innerReticleGeo = new THREE.RingGeometry(0.055, 0.066, 32);
  const innerReticleMat = new THREE.MeshBasicMaterial({
    color: '#fef08a',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const innerReticle = new THREE.Mesh(innerReticleGeo, innerReticleMat);
  innerReticle.rotation.x = -Math.PI / 2;
  innerReticle.position.y = 0.028;
  selectionReticle.add(innerReticle);

  const scanSweepGeo = new THREE.CircleGeometry(0.32, 48);
  const scanSweepMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color('#38bdf8') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float dist = length(p);
        if (dist > 1.0) discard;

        float waveRadius = fract(uProgress * 2.0);
        float ring = exp(-pow((dist - waveRadius) * 14.0, 2.0));
        float grid = 0.16 * (1.0 - dist) * smoothstep(0.0, 0.15, uProgress);
        float alpha = (ring * 0.85 + grid) * (1.0 - smoothstep(0.85, 1.0, dist));
        gl_FragColor = vec4(uColor * 1.25, alpha);
      }
    `,
  });
  const scanSweepMesh = new THREE.Mesh(scanSweepGeo, scanSweepMat);
  scanSweepMesh.rotation.x = -Math.PI / 2;
  scanSweepMesh.position.y = 0.035;
  scanSweepMesh.visible = false;
  selectionReticle.add(scanSweepMesh);

  rootGroup.add(selectionReticle);
  disposables.push(
    outerReticleGeo,
    outerReticleMat,
    innerReticleGeo,
    innerReticleMat,
    scanSweepGeo,
    scanSweepMat,
  );

  return {
    rootGroup,
    terrainMesh,
    terrainUniforms,
    oceanMesh,
    oceanMaterial,
    overlayMesh,
    overlayMaterial,
    cutawayGroup,
    cloudMesh,
    cloudMaterial,
    cirrusCloudMesh,
    atmosphereOuterMesh,
    atmosphereInnerMesh,
    atmosphereOuterMat,
    atmosphereInnerMat,
    beaconGroup,
    beaconMeshes,
    beaconHitTargets,
    selectionReticle,
    scanSweepMesh,
    scanSweepMat,
    disposables,
  };
}

/**
 * Incrementally updates ONLY local terrain vertices affected by a habitat sculpt edit (or undo)
 * on the existing planet BufferGeometry — never regenerating the planet, textures, or atmosphere.
 */
export function applyLocalSculptToPlanetMesh(
  artifacts: PlanetBuildArtifacts,
  generator: ProceduralPlanetGenerator,
  centerCoords: GeoCoordinates,
  radiusDeg: number,
): number {
  const terrainGeo = artifacts.terrainMesh.geometry;
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute | undefined;
  if (!posAttr) return 0;

  const [cx, cy, cz] = latLonToDirection(centerCoords.lat, centerCoords.lon);
  const cosCutoff = Math.cos(((radiusDeg * 1.48) * Math.PI) / 180);
  const params = generator.params;
  const flattening = generator.getPhysicsProfile().flattening;

  let updatedVertices = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;

    if (nx * cx + ny * cy + nz * cz < cosCutoff) continue;

    const sample = generator.sampleDirection(nx, ny, nz);
    const oblateR = computeOblateBaseRadius(sample.ny, params, flattening);
    const disp = computeTerrainRadialOffset(sample, params);
    const r = oblateR + disp;
    posAttr.setXYZ(i, sample.nx * r, sample.ny * r, sample.nz * r);
    updatedVertices++;
  }

  if (updatedVertices > 0) {
    posAttr.needsUpdate = true;
    terrainGeo.computeVertexNormals();
    const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute | undefined;
    const widthSegs = terrainGeo.userData.widthSegs as number | undefined;
    const heightSegs = terrainGeo.userData.heightSegs as number | undefined;
    if (normAttr && widthSegs && heightSegs) {
      const rowStride = widthSegs + 1;
      for (let iy = 0; iy <= heightSegs; iy++) {
        const first = iy * rowStride;
        const last = first + widthSegs;
        const nx = (normAttr.getX(first) + normAttr.getX(last)) * 0.5;
        const ny = (normAttr.getY(first) + normAttr.getY(last)) * 0.5;
        const nz = (normAttr.getZ(first) + normAttr.getZ(last)) * 0.5;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normAttr.setXYZ(first, nx / nLen, ny / nLen, nz / nLen);
        normAttr.setXYZ(last, nx / nLen, ny / nLen, nz / nLen);
      }
      normAttr.needsUpdate = true;
    }
    terrainGeo.computeBoundingSphere();
  }

  return updatedVertices;
}

