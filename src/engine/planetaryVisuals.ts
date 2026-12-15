import * as THREE from 'three';
import type { GeoCoordinates } from '../types/game';
import type { BedrockType, PlanetOverlayMode } from '../types/planetary';
import type { GraphicsQualityProfile } from '../systems/graphicsConfig';
import {
  latLonToDirection,
  type ProceduralPlanetGenerator,
} from '../procedural/planetGenerator';
import { createSeededRng } from '../procedural/noise';
import {
  computeOblateRadiusFactor,
  getPlanetaryTectonicModel,
} from '../planetary/earthModel';
import { getGlobalEarthGeography } from '../planetary/hydrologyAndClimate';
import { getGeologicalDepositsForWorld } from '../planetary/resourceGeology';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Exact inverse of Three.js SphereGeometry UV mapping:
 * SphereGeometry vertex direction for (u, v) where phi = u * 2*PI, theta = v * PI:
 *   nx = -cos(phi) * sin(theta)
 *   ny =  cos(theta)
 *   nz =  sin(phi) * sin(theta)
 * Note: Three.js CanvasTexture flips Y by default (flipY = true), so canvas py = 0 is the North Pole (v = 0, ny = +1).
 */
export function latLonToSphereCanvasXY(
  lat: number,
  lon: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const [dx, dy, dz] = latLonToDirection(lat, lon);
  const theta = Math.acos(clamp(dy, -1, 1));
  const phi = Math.atan2(dz, -dx);
  const u = ((phi / (Math.PI * 2)) % 1 + 1) % 1;
  const v = theta / Math.PI;
  return {
    x: u * width,
    y: v * height,
  };
}

function hexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [128, 128, 128, Math.round(alpha * 255)];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, Math.round(clamp(alpha, 0, 1) * 255)];
}

/**
 * Draws a polyline on an equirectangular canvas, safely breaking across the UV seam.
 */
function drawWrappedPolyline(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<{ x: number; y: number }>,
  width: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  if (points.length < 2) return;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (Math.abs(curr.x - prev.x) > width * 0.42) {
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(curr.x, curr.y);
    } else {
      ctx.lineTo(curr.x, curr.y);
    }
  }
  ctx.stroke();
}

/**
 * Generates an equirectangular CanvasTexture for 3D planetary science overlays:
 * tectonics | climate | hydrology | soils | resources.
 */
export function createPlanetaryOverlayTexture(
  generator: ProceduralPlanetGenerator,
  mode: Exclude<PlanetOverlayMode, 'natural'>,
  havenCoords: GeoCoordinates,
  discoveredDepositIds: ReadonlyArray<string>,
  width = 768,
): THREE.CanvasTexture {
  const height = Math.floor(width / 2);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(width, height);
    const data = img.data;
    const tectonics = getPlanetaryTectonicModel(generator.params.planetId, generator.params.seed);
    const geo = getGlobalEarthGeography(generator);

    const plateRgbs = tectonics.plates.map((p) => hexToRgba(p.colorHex, 0.42));

    for (let py = 0; py < height; py++) {
      const theta = ((py + 0.5) / height) * Math.PI;
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);
      const latDeg = (Math.asin(clamp(cosTheta, -1, 1)) * 180) / Math.PI;

      for (let px = 0; px < width; px++) {
        const phi = ((px + 0.5) / width) * Math.PI * 2;
        const nx = -Math.cos(phi) * sinTheta;
        const ny = cosTheta;
        const nz = Math.sin(phi) * sinTheta;
        const lonDeg = (Math.atan2(nx, nz) * 180) / Math.PI;
        const idx = (py * width + px) * 4;

        if (mode === 'tectonics') {
          const tec = tectonics.sampleDirection(nx, ny, nz);
          const plateIdx = tectonics.plates.findIndex((p) => p.id === tec.plateId);
          const base = plateRgbs[plateIdx >= 0 ? plateIdx : 0];
          let r = base[0];
          let g = base[1];
          let b = base[2];
          let a = 112;

          if (tec.boundaryProximity > 0.34) {
            if (tec.boundaryKind === 'convergent_orogeny') {
              r = 251;
              g = 146;
              b = 60;
              a = 236;
            } else if (tec.boundaryKind === 'convergent_subduction') {
              r = 244;
              g = 63;
              b = 94;
              a = 242;
            } else if (tec.boundaryKind === 'divergent_ridge' || tec.boundaryKind === 'divergent_rift') {
              r = 56;
              g = 189;
              b = 248;
              a = 232;
            } else if (tec.boundaryKind === 'transform_fault') {
              r = 250;
              g = 204;
              b = 21;
              a = 228;
            }
          }
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = a;
        } else if (mode === 'climate') {
          const cell = geo.getCellAtLatLon(latDeg, lonDeg);
          const tNorm = clamp((cell.baseTempC + 28) / 62, 0, 1);
          // Smooth thermal gradient: polar cyan-blue -> temperate emerald -> tropical amber/coral
          let r = 0;
          let g = 0;
          let b = 0;
          if (tNorm < 0.35) {
            const k = tNorm / 0.35;
            r = Math.round(40 + k * 24);
            g = Math.round(130 + k * 75);
            b = Math.round(235 - k * 25);
          } else if (tNorm < 0.68) {
            const k = (tNorm - 0.35) / 0.33;
            r = Math.round(64 + k * 145);
            g = Math.round(205 + k * 12);
            b = Math.round(210 - k * 135);
          } else {
            const k = (tNorm - 0.68) / 0.32;
            r = Math.round(209 + k * 42);
            g = Math.round(217 - k * 132);
            b = Math.round(75 - k * 35);
          }
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = cell.isLand ? 168 : 112;
        } else if (mode === 'hydrology') {
          const cell = geo.getCellAtLatLon(latDeg, lonDeg);
          if (!cell.isLand) {
            const depthNorm = clamp(-cell.elevationMeters / 7000, 0, 1);
            data[idx] = Math.round(18 + (1 - depthNorm) * 24);
            data[idx + 1] = Math.round(88 + (1 - depthNorm) * 85);
            data[idx + 2] = Math.round(170 + (1 - depthNorm) * 58);
            data[idx + 3] = 115;
          } else {
            const aq = clamp(cell.aquiferLevel / 100, 0, 1);
            const pNorm = clamp(cell.annualPrecipMm / 2400, 0, 1);
            data[idx] = Math.round(35 + (1 - pNorm) * 145);
            data[idx + 1] = Math.round(115 + aq * 105);
            data[idx + 2] = Math.round(90 + pNorm * 155);
            data[idx + 3] = cell.isWetland ? 210 : 150;
          }
        } else {
          // resources mode: geological bedrock & tectonic mineral richness heat base
          const cell = geo.getCellAtLatLon(latDeg, lonDeg);
          const tec = tectonics.sampleDirection(nx, ny, nz);
          const stress = tec.boundaryProximity;
          if (!cell.isLand) {
            data[idx] = Math.round(25 + stress * 95);
            data[idx + 1] = Math.round(45 + stress * 45);
            data[idx + 2] = Math.round(84 + stress * 30);
            data[idx + 3] = 92;
          } else {
            data[idx] = Math.round(78 + stress * 120);
            data[idx + 1] = Math.round(72 + stress * 62);
            data[idx + 2] = Math.round(58 + (1 - stress) * 30);
            data[idx + 3] = 132;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Vector cartographic overlays drawn crisply on top of raster data
    if (mode === 'tectonics') {
      // Mantle hotspots
      for (const hs of tectonics.hotspots) {
        const pt = latLonToSphereCanvasXY(hs.coords.lat, hs.coords.lon, width, height);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(4, width * 0.008), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 113, 133, 0.92)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#fff1f2';
        ctx.stroke();
      }
      // Plate motion vectors at centroids
      for (const plate of tectonics.plates) {
        const pt = latLonToSphereCanvasXY(plate.seedCoords.lat, plate.seedCoords.lon, width, height);
        const [sx, sy, sz] = plate.seedDir;
        const [mx, my, mz] = plate.motionVec;
        // Project motion vector into local East / North tangent directions
        const eastX = sz;
        const eastZ = -sx;
        const eastLen = Math.hypot(eastX, eastZ) || 1;
        const eastComp = (mx * (eastX / eastLen) + mz * (eastZ / eastLen));
        const northComp = my;
        const headingRad = Math.atan2(eastComp, northComp);
        const arrowLen = Math.max(12, width * 0.022) * clamp(plate.speedCmPerYear / 5, 0.65, 1.45);
        const ex = pt.x + Math.sin(headingRad) * arrowLen;
        const ey = pt.y - Math.cos(headingRad) * arrowLen;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mode === 'hydrology') {
      // Draw named rivers from headwaters to deltas
      for (const river of geo.rivers) {
        const pts = river.nodes.map((n) =>
          latLonToSphereCanvasXY(n.coords.lat, n.coords.lon, width, height),
        );
        drawWrappedPolyline(ctx, pts, width, 'rgba(125, 211, 252, 0.95)', Math.max(2, width * 0.0038));
        drawWrappedPolyline(ctx, pts, width, 'rgba(224, 242, 254, 0.95)', Math.max(1, width * 0.0018));
      }
      // Draw inland lakes
      for (const lake of geo.lakes) {
        const pt = latLonToSphereCanvasXY(lake.coords.lat, lake.coords.lon, width, height);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(3.5, width * 0.006), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      // Ocean currents
      for (const cur of geo.oceanCurrents) {
        const pt = latLonToSphereCanvasXY(cur.centerCoords.lat, cur.centerCoords.lon, width, height);
        const rad = (cur.flowBearingDeg * Math.PI) / 180;
        const len = Math.max(16, width * 0.032);
        const col =
          cur.thermalType === 'warm'
            ? 'rgba(251, 146, 60, 0.85)'
            : cur.thermalType === 'cold'
              ? 'rgba(147, 197, 253, 0.88)'
              : 'rgba(103, 232, 249, 0.82)';
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(2, width * 0.003);
        ctx.beginPath();
        ctx.moveTo(pt.x - Math.sin(rad) * len * 0.5, pt.y + Math.cos(rad) * len * 0.5);
        ctx.lineTo(pt.x + Math.sin(rad) * len * 0.5, pt.y - Math.cos(rad) * len * 0.5);
        ctx.stroke();
      }
    } else if (mode === 'climate') {
      // Ocean boundary current ribbons
      for (const cur of geo.oceanCurrents) {
        const pt = latLonToSphereCanvasXY(cur.centerCoords.lat, cur.centerCoords.lon, width, height);
        const rad = (cur.flowBearingDeg * Math.PI) / 180;
        const len = Math.max(18, width * 0.036);
        const col =
          cur.thermalType === 'warm'
            ? 'rgba(253, 186, 116, 0.9)'
            : cur.thermalType === 'cold'
              ? 'rgba(125, 211, 252, 0.9)'
              : 'rgba(103, 232, 249, 0.85)';
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(2.2, width * 0.0034);
        ctx.beginPath();
        ctx.moveTo(pt.x - Math.sin(rad) * len * 0.5, pt.y + Math.cos(rad) * len * 0.5);
        ctx.lineTo(pt.x + Math.sin(rad) * len * 0.5, pt.y - Math.cos(rad) * len * 0.5);
        ctx.stroke();
      }
    } else if (mode === 'resources') {
      const deposits = getGeologicalDepositsForWorld(geo, havenCoords, discoveredDepositIds);
      for (const dep of deposits) {
        const pt = latLonToSphereCanvasXY(dep.coords.lat, dep.coords.lon, width, height);
        const rad = Math.max(4.5, width * 0.0085);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fillStyle = dep.discovered ? 'rgba(52, 211, 153, 0.95)' : 'rgba(251, 191, 36, 0.95)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();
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
 * Generates a radial cross-section CanvasTexture showing all 8 internal planetary layers
 * (Inner Core -> Outer Core -> Lower Mantle -> Upper Mantle -> Asthenosphere -> Lithosphere -> Crust)
 * for the two exposed cutaway wedge planes.
 */
function createCutawayCrossSectionTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Semicircle centered at (0, height/2) with radius = width = height/2
    // Maps 1:1 to UV u = px/R in [0,1] and v = (py/R)*0.5 + 0.5 in [0,1]
    const cx = 0;
    const cy = height / 2;
    const maxR = width;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
    grad.addColorStop(0.0, '#fffbeb'); // Inner Core center (5,700 K)
    grad.addColorStop(0.188, '#fef08a');
    grad.addColorStop(0.196, '#fb923c'); // Outer Core (molten Fe-Ni)
    grad.addColorStop(0.542, '#ea580c');
    grad.addColorStop(0.552, '#dc2626'); // Lower Mantle (bridgmanite)
    grad.addColorStop(0.892, '#7f1d1d');
    grad.addColorStop(0.902, '#b45309'); // Upper Mantle
    grad.addColorStop(0.945, '#991b1b');
    grad.addColorStop(0.955, '#ef4444'); // Asthenosphere (ductile magma seam)
    grad.addColorStop(0.975, '#57534e'); // Lithosphere (rigid tectonic slab)
    grad.addColorStop(0.99, '#94a3b8'); // Continental / Oceanic Crust rim
    grad.addColorStop(1.0, '#1e3a5f');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle convective plume rays across outer core & mantle
    ctx.save();
    for (let i = 0; i < 22; i++) {
      const ang = -Math.PI * 0.46 + (i / 21) * Math.PI * 0.92;
      const r0 = maxR * 0.21;
      const r1 = maxR * (0.88 + (i % 3) * 0.02);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang + 0.04) * r1, cy + Math.sin(ang + 0.04) * r1);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 237, 213, 0.14)' : 'rgba(69, 10, 10, 0.18)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();

    // Crisp seismic discontinuity rings (Lehmann, Gutenberg, 660km, LAB, Moho)
    for (const [frac, alpha, lineW] of [
      [0.192, 0.72, 2.5],
      [0.546, 0.65, 2.5],
      [0.895, 0.55, 2.0],
      [0.95, 0.45, 1.5],
      [0.985, 0.7, 2.0],
    ] as const) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * frac, -Math.PI / 2, Math.PI / 2);
      ctx.strokeStyle = `rgba(255, 251, 235, ${alpha})`;
      ctx.lineWidth = lineW;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the toggleable 3D Planetary Interior Cutaway Group (270° oblate crust shell,
 * protruding glowing 3D Inner Core sphere, and two oblate 8-layer cross-section slice planes).
 * Hidden by default (`group.visible = false`).
 */
export function buildPlanetaryCutawayGroup(
  generator: ProceduralPlanetGenerator,
  albedoTex: THREE.Texture,
  profile: GraphicsQualityProfile,
): { group: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const group = new THREE.Group();
  group.name = 'planet-cutaway-group';
  group.visible = false;
  const disposables: Array<{ dispose: () => void }> = [];

  const R = generator.params.radius;
  const flattening = generator.getPhysicsProfile().flattening;
  const segW = profile.id === 'low' ? 40 : 64;
  const segH = profile.id === 'low' ? 28 : 44;

  // 1. 270-degree oblate exterior crust & ocean shell (leaves 90-degree (-X, -Z) wedge open)
  const crustGeo = new THREE.SphereGeometry(R * 1.006, segW, segH, 0, Math.PI * 1.5, 0, Math.PI);
  const cPos = crustGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const z = cPos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const ny = y / len;
    const f = computeOblateRadiusFactor(ny, flattening);
    cPos.setXYZ(i, x * f, y * f, z * f);
  }
  crustGeo.computeVertexNormals();
  const crustMat = new THREE.MeshStandardMaterial({
    map: albedoTex,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const crustMesh = new THREE.Mesh(crustGeo, crustMat);
  crustMesh.name = 'cutaway-crust';
  group.add(crustMesh);
  disposables.push(crustGeo, crustMat);

  // 2. Protruding solid 3D glowing Inner Core sphere at the intersection of the two cut faces
  const innerCoreGeo = new THREE.SphereGeometry(
    R * 0.198,
    Math.max(24, Math.floor(segW * 0.6)),
    Math.max(18, Math.floor(segH * 0.6)),
  );
  const innerCoreMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 1.65,
    roughness: 0.22,
    metalness: 0.68,
  });
  const innerCoreMesh = new THREE.Mesh(innerCoreGeo, innerCoreMat);
  innerCoreMesh.name = 'cutaway-inner-core';
  group.add(innerCoreMesh);
  disposables.push(innerCoreGeo, innerCoreMat);

  // 3. Two semicircular oblate cross-section wedge slice planes closing the 270° opening cleanly
  // SphereGeometry phi=0 lies along -X; phi=1.5*PI lies along -Z.
  const sliceTex = createCutawayCrossSectionTexture();
  const sliceRadius = R * 1.005;
  const sliceGeo = new THREE.CircleGeometry(sliceRadius, 56, -Math.PI / 2, Math.PI);
  const uvAttr = sliceGeo.attributes.uv as THREE.BufferAttribute;
  const sPos = sliceGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const px = sPos.getX(i);
    const py = sPos.getY(i);
    // Assign radial UV BEFORE oblate scaling so circular gradient rings stay concentric
    uvAttr.setXY(
      i,
      clamp(px / sliceRadius, 0, 1),
      clamp((py / sliceRadius) * 0.5 + 0.5, 0, 1),
    );
    const len = Math.hypot(px, py);
    if (len > 1e-5) {
      const f = computeOblateRadiusFactor(py / len, flattening);
      sPos.setXY(i, px * f, py * f);
    }
  }
  uvAttr.needsUpdate = true;
  sPos.needsUpdate = true;

  const sliceMat = new THREE.MeshStandardMaterial({
    map: sliceTex,
    emissiveMap: sliceTex,
    emissive: new THREE.Color('#fff7ed'),
    emissiveIntensity: 0.72,
    roughness: 0.55,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });

  // Plane A at phi = 0 (extends along -X, Y)
  const sliceA = new THREE.Mesh(sliceGeo, sliceMat);
  sliceA.rotation.y = Math.PI;
  sliceA.name = 'cutaway-slice-a';
  group.add(sliceA);

  // Plane B at phi = 1.5*PI (extends along -Z, Y)
  const sliceB = new THREE.Mesh(sliceGeo, sliceMat);
  sliceB.rotation.y = Math.PI / 2;
  sliceB.name = 'cutaway-slice-b';
  group.add(sliceB);

  // Warm interior core point light illuminating the open cutaway cavity
  const coreGlowLight = new THREE.PointLight('#fb923c', 2.4, R * 3.2, 1.5);
  coreGlowLight.position.set(-R * 0.45, R * 0.2, -R * 0.45);
  group.add(coreGlowLight);

  disposables.push(sliceTex, sliceGeo, sliceMat);

  return { group, disposables };
}

export interface UnderwaterStageArtifacts {
  group: THREE.Group;
  backgroundColor: THREE.Color;
  fog: THREE.FogExp2;
  disposables: Array<{ dispose: () => void }>;
  update: (elapsedSec: number, dt: number) => void;
  info: {
    coords: GeoCoordinates;
    depthMeters: number;
    zoneName: string;
    bedrock: BedrockType;
    hasVents: boolean;
    hasReef: boolean;
    waterTempC: number;
    pressureAtm: number;
  };
}

// Pre-allocated scratch helpers for underwater fish animation (zero per-frame GC)
const _uwPos = new THREE.Vector3();

function buildUnderwaterOpalfinMesh(
  bodyMat: THREE.MeshStandardMaterial,
  finMat: THREE.MeshStandardMaterial,
  eyeMat: THREE.MeshStandardMaterial,
  scale: number,
): { root: THREE.Group; tailPivot: THREE.Group } {
  const root = new THREE.Group();

  const torsoGeo = new THREE.SphereGeometry(0.14, 12, 10);
  torsoGeo.scale(0.55, 0.72, 1.85);
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  root.add(torso);

  const dorsalGeo = new THREE.ConeGeometry(0.06, 0.19, 5);
  dorsalGeo.scale(0.35, 1.0, 1.35);
  const dorsal = new THREE.Mesh(dorsalGeo, finMat);
  dorsal.position.set(0, 0.11, -0.02);
  dorsal.rotation.x = -0.35;
  root.add(dorsal);

  const pecGeo = new THREE.ConeGeometry(0.055, 0.16, 4);
  pecGeo.scale(0.28, 1, 0.85);
  const leftPec = new THREE.Mesh(pecGeo, finMat);
  leftPec.position.set(-0.08, -0.02, 0.05);
  leftPec.rotation.set(0.35, 0.25, 1.15);
  root.add(leftPec);

  const rightPec = new THREE.Mesh(pecGeo, finMat);
  rightPec.position.set(0.08, -0.02, 0.05);
  rightPec.rotation.set(0.35, -0.25, -1.15);
  root.add(rightPec);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.24);
  const tailGeo = new THREE.ConeGeometry(0.11, 0.22, 4);
  tailGeo.scale(0.25, 1.1, 1.0);
  const tail = new THREE.Mesh(tailGeo, finMat);
  tail.rotation.x = -Math.PI / 2;
  tail.position.set(0, 0, -0.08);
  tailPivot.add(tail);
  root.add(tailPivot);

  const eyeGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.052, 0.028, 0.16);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.052, 0.028, 0.16);
  root.add(leftEye, rightEye);

  root.scale.setScalar(scale);
  return { root, tailPivot };
}

/**
 * Builds an inspectable 3D Underwater Seafloor stage calibrated to the real local bathymetry,
 * tectonic bedrock, light absorption zone, reefs or hydrothermal vents, and swimming Opalfins.
 */
export function buildUnderwaterStage(
  generator: ProceduralPlanetGenerator,
  coords: GeoCoordinates,
  profile: GraphicsQualityProfile,
): UnderwaterStageArtifacts {
  const group = new THREE.Group();
  group.name = 'underwater-seafloor-stage';
  const disposables: Array<{ dispose: () => void }> = [];

  const [dx, dy, dz] = latLonToDirection(coords.lat, coords.lon);
  const sample = generator.sampleDirection(dx, dy, dz);
  const tectonics = getPlanetaryTectonicModel(generator.params.planetId, generator.params.seed);
  const tec = tectonics.sampleDirection(dx, dy, dz);

  const rawDepthM = sample.isLand ? 38 : Math.max(18, Math.abs(generator.elevationToMeters(sample.elevation)));
  const depthMeters = Math.round(rawDepthM);

  const isShallowShelf = depthMeters < 260;
  const isBathyal = depthMeters >= 260 && depthMeters < 2400;
  const isTrench = depthMeters >= 2400;

  const zoneName = isShallowShelf
    ? 'Epipelagic Sunlit Shelf'
    : isBathyal
      ? 'Mesopelagic Continental Slope'
      : 'Abyssal / Hadal Trench Floor';

  const hasReef = isShallowShelf && Math.abs(coords.lat) < 48;
  const hasVents =
    isTrench ||
    tec.boundaryKind === 'divergent_ridge' ||
    tec.boundaryKind === 'convergent_subduction';

  const waterTempC =
    Math.round(
      clamp(
        isShallowShelf
          ? sample.temperatureC * 0.72 + 5.5
          : isBathyal
            ? 4.2 + (1 - depthMeters / 2600) * 6.5
            : 1.6 + (hasVents ? 2.4 : 0),
        0.5,
        29.5,
      ) * 10,
    ) / 10;
  const pressureAtm = Math.round((1 + depthMeters / 10) * 10) / 10;

  // Water optical absorption shifts from luminous turquoise shelf to cobalt bathyal to indigo abyss
  const bgHex = isShallowShelf ? '#0c4f6e' : isBathyal ? '#082744' : '#041124';
  const backgroundColor = new THREE.Color(bgHex);
  const fogDensity = isShallowShelf ? 0.045 : isBathyal ? 0.068 : 0.088;
  const fog = new THREE.FogExp2(bgHex, fogDensity);

  // Lighting rig tailored to underwater depth
  const hemi = new THREE.HemisphereLight(
    isShallowShelf ? '#67e8f9' : isBathyal ? '#38bdf8' : '#1e3a5f',
    '#082032',
    isShallowShelf ? 1.45 : isBathyal ? 0.95 : 0.52,
  );
  group.add(hemi);

  const causticSun = new THREE.DirectionalLight(
    isShallowShelf ? '#a5f3fc' : '#60a5fa',
    isShallowShelf ? 2.1 : isBathyal ? 1.05 : 0.35,
  );
  causticSun.position.set(6, 14, 5);
  group.add(causticSun);

  const rng = createSeededRng(`${generator.params.seed}:uw:${coords.lat.toFixed(1)}:${coords.lon.toFixed(1)}`);

  // 1. Displaced continuous seabed extending cleanly into horizon fog (zero boxed walls)
  const floorSegs = profile.id === 'low' ? 40 : 64;
  const floorGeo = new THREE.PlaneGeometry(36, 36, floorSegs, floorSegs);
  floorGeo.rotateX(-Math.PI / 2);
  const fPos = floorGeo.attributes.position as THREE.BufferAttribute;
  const floorHeightAt = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    const basin = isTrench ? -Math.exp(-Math.pow(x * 0.24, 2)) * 1.45 : 0;
    const ripple =
      Math.sin(x * 0.55 + z * 0.32) * 0.28 +
      Math.cos(x * 0.28 - z * 0.48) * 0.32 +
      Math.sin(x * 1.4 + z * 1.2) * 0.06;
    const ridgeEdge = smoothstep(5.5, 16.5, r) * 1.4;
    return -1.45 + basin + ripple + ridgeEdge;
  };
  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i);
    const z = fPos.getZ(i);
    fPos.setY(i, floorHeightAt(x, z));
  }
  floorGeo.computeVertexNormals();

  const floorColor = isShallowShelf
    ? '#82998e'
    : tec.bedrockType === 'basalt_oceanic' || tec.bedrockType === 'rift_basalt'
      ? '#273445'
      : '#3b4a59';
  const floorMat = new THREE.MeshStandardMaterial({
    color: floorColor,
    roughness: 0.88,
    metalness: 0.06,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.name = 'underwater-seafloor';
  group.add(floorMesh);
  disposables.push(floorGeo, floorMat);

  // 2. Layered geological rock outcrops grounded flush on the seabed
  const rockMat = new THREE.MeshStandardMaterial({
    color: isTrench ? '#1e293b' : '#475569',
    roughness: 0.84,
    metalness: 0.14,
    flatShading: true,
  });
  const rockBaseGeo = new THREE.DodecahedronGeometry(0.65, 1);
  disposables.push(rockMat, rockBaseGeo);

  const rockCount = profile.id === 'low' ? 14 : 24;
  for (let i = 0; i < rockCount; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 1.8 + rng() * 9.5;
    const rx = Math.cos(ang) * dist;
    const rz = Math.sin(ang) * dist;
    const ry = floorHeightAt(rx, rz);
    const rock = new THREE.Mesh(rockBaseGeo, rockMat);
    const sx = 0.65 + rng() * 1.4;
    const sy = 0.45 + rng() * 1.35;
    const sz = 0.65 + rng() * 1.4;
    rock.scale.set(sx, sy, sz);
    rock.position.set(rx, ry + sy * 0.25, rz);
    rock.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
    group.add(rock);
  }

  // 3. Sunlit coral reef domes & kelp fronds OR deep-sea hydrothermal chimney vents
  const ventPlumeAnchors: THREE.Vector3[] = [];
  const kelpFronds: THREE.Mesh[] = [];

  if (hasReef) {
    const coralPalette = ['#f472b6', '#fb923c', '#2dd4bf', '#a78bfa', '#facc15'];
    const coralGeo = new THREE.IcosahedronGeometry(0.32, 1);
    const branchGeo = new THREE.ConeGeometry(0.11, 0.58, 6);
    const kelpGeo = new THREE.PlaneGeometry(0.18, 1.55, 2, 6);
    kelpGeo.translate(0, 0.77, 0);
    const kelpMat = new THREE.MeshStandardMaterial({
      color: '#15803d',
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    disposables.push(coralGeo, branchGeo, kelpGeo, kelpMat);

    const coralMats = coralPalette.map((hex) => {
      const m = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.64,
        metalness: 0.04,
      });
      disposables.push(m);
      return m;
    });

    const clusterCount = profile.id === 'low' ? 10 : 18;
    for (let i = 0; i < clusterCount; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 1.2 + rng() * 6.4;
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      const cy = floorHeightAt(cx, cz);

      const cluster = new THREE.Group();
      cluster.position.set(cx, cy, cz);
      const mat = coralMats[i % coralMats.length];

      const dome = new THREE.Mesh(coralGeo, mat);
      dome.scale.set(1.1 + rng() * 0.6, 0.6 + rng() * 0.5, 1.1 + rng() * 0.6);
      dome.position.y = 0.14;
      cluster.add(dome);

      for (let b = 0; b < 3; b++) {
        const br = new THREE.Mesh(branchGeo, coralMats[(i + b + 1) % coralMats.length]);
        br.position.set((rng() - 0.5) * 0.34, 0.28 + rng() * 0.16, (rng() - 0.5) * 0.34);
        br.rotation.set((rng() - 0.5) * 0.45, rng() * Math.PI, (rng() - 0.5) * 0.45);
        cluster.add(br);
      }
      group.add(cluster);

      if (i % 2 === 0) {
        const kelp = new THREE.Mesh(kelpGeo, kelpMat);
        kelp.position.set(cx + (rng() - 0.5) * 0.8, cy, cz + (rng() - 0.5) * 0.8);
        kelp.rotation.y = rng() * Math.PI;
        kelp.userData.phase = rng() * Math.PI * 2;
        group.add(kelp);
        kelpFronds.push(kelp);
      }
    }
  }

  if (hasVents) {
    const chimneyGeo = new THREE.CylinderGeometry(0.14, 0.42, 1.65, 8);
    const chimneyMat = new THREE.MeshStandardMaterial({
      color: '#1f2937',
      roughness: 0.9,
      metalness: 0.22,
      flatShading: true,
    });
    const ventCoreGeo = new THREE.SphereGeometry(0.12, 10, 8);
    const ventCoreMat = new THREE.MeshStandardMaterial({
      color: '#fb923c',
      emissive: '#f97316',
      emissiveIntensity: 1.9,
      roughness: 0.3,
    });
    disposables.push(chimneyGeo, chimneyMat, ventCoreGeo, ventCoreMat);

    const ventCount = 4;
    for (let i = 0; i < ventCount; i++) {
      const ang = (i / ventCount) * Math.PI * 2 + 0.4;
      const dist = 1.6 + rng() * 2.8;
      const vx = Math.cos(ang) * dist;
      const vz = Math.sin(ang) * dist;
      const vy = floorHeightAt(vx, vz);

      const hScale = 0.85 + rng() * 0.65;
      const chimney = new THREE.Mesh(chimneyGeo, chimneyMat);
      chimney.scale.set(1, hScale, 1);
      chimney.position.set(vx, vy + 0.78 * hScale, vz);
      group.add(chimney);

      const core = new THREE.Mesh(ventCoreGeo, ventCoreMat);
      core.position.set(vx, vy + 1.56 * hScale, vz);
      group.add(core);
      ventPlumeAnchors.push(new THREE.Vector3(vx, vy + 1.6 * hScale, vz));
    }

    const ventLight = new THREE.PointLight('#fb923c', 3.2, 9.5, 1.5);
    ventLight.position.set(0, 0.5, 0);
    group.add(ventLight);
  }

  // 4. Sunlit surface shimmer canopy (visible when looking upward in shallow/mid water)
  if (!isTrench) {
    const surfGeo = new THREE.CircleGeometry(18, 36);
    surfGeo.rotateX(Math.PI / 2);
    const surfMat = new THREE.MeshBasicMaterial({
      color: isShallowShelf ? '#67e8f9' : '#1d4ed8',
      transparent: true,
      opacity: isShallowShelf ? 0.26 : 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const surfMesh = new THREE.Mesh(surfGeo, surfMat);
    surfMesh.position.y = 6.2;
    group.add(surfMesh);
    disposables.push(surfGeo, surfMat);
  }

  // 5. Swimming school of composite multi-part Opalfin aquatic Wildlings
  const fishBodyMat = new THREE.MeshStandardMaterial({
    color: isTrench ? '#38bdf8' : '#2dd4bf',
    emissive: isTrench ? '#0ea5e9' : '#0f766e',
    emissiveIntensity: isTrench ? 0.85 : 0.22,
    roughness: 0.28,
    metalness: 0.32,
  });
  const fishFinMat = new THREE.MeshStandardMaterial({
    color: isTrench ? '#a5f3fc' : '#67e8f9',
    emissive: '#38bdf8',
    emissiveIntensity: isTrench ? 0.65 : 0.18,
    roughness: 0.35,
    metalness: 0.15,
    transparent: true,
    opacity: 0.86,
  });
  const fishEyeMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#facc15',
    emissiveIntensity: 0.6,
    roughness: 0.15,
  });
  disposables.push(fishBodyMat, fishFinMat, fishEyeMat);

  const fishCount = profile.id === 'low' ? 6 : 11;
  const swimmers: Array<{
    root: THREE.Group;
    tailPivot: THREE.Group;
    orbitRadius: number;
    baseY: number;
    speed: number;
    phase: number;
    centerOffsetX: number;
    centerOffsetZ: number;
  }> = [];

  for (let i = 0; i < fishCount; i++) {
    const built = buildUnderwaterOpalfinMesh(
      fishBodyMat,
      fishFinMat,
      fishEyeMat,
      0.85 + rng() * 0.45,
    );
    group.add(built.root);
    // Register child geometries once for disposal
    built.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        disposables.push(obj.geometry);
      }
    });
    swimmers.push({
      root: built.root,
      tailPivot: built.tailPivot,
      orbitRadius: 1.8 + rng() * 3.8,
      baseY: 0.1 + rng() * 2.2,
      speed: 0.34 + rng() * 0.28,
      phase: rng() * Math.PI * 2,
      centerOffsetX: (rng() - 0.5) * 1.8,
      centerOffsetZ: (rng() - 0.5) * 1.8,
    });
  }

  // 6. Floating marine snow / hydrothermal mineral plume particles
  const particleCount = profile.id === 'low' ? 90 : 180;
  const pPositions = new Float32Array(particleCount * 3);
  const pSpeeds = new Float32Array(particleCount);
  for (let i = 0; i < particleCount; i++) {
    if (hasVents && i < Math.floor(particleCount * 0.45) && ventPlumeAnchors.length > 0) {
      const anchor = ventPlumeAnchors[i % ventPlumeAnchors.length];
      pPositions[i * 3] = anchor.x + (rng() - 0.5) * 0.45;
      pPositions[i * 3 + 1] = anchor.y + rng() * 3.8;
      pPositions[i * 3 + 2] = anchor.z + (rng() - 0.5) * 0.45;
      pSpeeds[i] = 0.55 + rng() * 0.45;
    } else {
      pPositions[i * 3] = (rng() - 0.5) * 16;
      pPositions[i * 3 + 1] = -0.8 + rng() * 6.2;
      pPositions[i * 3 + 2] = (rng() - 0.5) * 16;
      pSpeeds[i] = 0.08 + rng() * 0.14;
    }
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  const pMat = new THREE.PointsMaterial({
    color: hasVents ? '#cbd5e1' : '#bae6fd',
    size: 0.075,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  group.add(particles);
  disposables.push(pGeo, pMat);

  const update = (elapsedSec: number, dt: number): void => {
    // Animate swimming Opalfin school smoothly along curved orbital paths
    for (let i = 0; i < swimmers.length; i++) {
      const s = swimmers[i];
      const ang = s.phase + elapsedSec * s.speed;
      const x = s.centerOffsetX + Math.cos(ang) * s.orbitRadius;
      const z = s.centerOffsetZ + Math.sin(ang) * s.orbitRadius;
      const y = s.baseY + Math.sin(elapsedSec * 1.2 + s.phase) * 0.24;
      s.root.position.set(x, y, z);

      const nextAng = ang + 0.05;
      _uwPos.set(
        s.centerOffsetX + Math.cos(nextAng) * s.orbitRadius,
        y,
        s.centerOffsetZ + Math.sin(nextAng) * s.orbitRadius,
      );
      s.root.lookAt(_uwPos);
      s.tailPivot.rotation.y = Math.sin(elapsedSec * 7.5 + s.phase * 3) * 0.42;
    }

    // Sway shallow kelp fronds gently in coastal current
    for (let i = 0; i < kelpFronds.length; i++) {
      const k = kelpFronds[i];
      const ph = (k.userData.phase as number) || 0;
      k.rotation.z = Math.sin(elapsedSec * 1.45 + ph) * 0.18;
    }

    // Drift hydrothermal vent plumes upward & marine snow gently
    const posAttr = pGeo.attributes.position as THREE.BufferAttribute;
    const ventCut = hasVents && ventPlumeAnchors.length > 0 ? Math.floor(particleCount * 0.45) : 0;
    for (let i = 0; i < particleCount; i++) {
      let y = posAttr.getY(i) + pSpeeds[i] * dt;
      if (i < ventCut) {
        const anchor = ventPlumeAnchors[i % ventPlumeAnchors.length];
        if (y > anchor.y + 4.2) {
          y = anchor.y;
        }
        posAttr.setY(i, y);
      } else {
        if (y > 5.4) y = -0.8;
        posAttr.setY(i, y);
      }
    }
    posAttr.needsUpdate = true;
  };

  return {
    group,
    backgroundColor,
    fog,
    disposables,
    update,
    info: {
      coords,
      depthMeters,
      zoneName,
      bedrock: tec.bedrockType,
      hasVents,
      hasReef,
      waterTempC,
      pressureAtm,
    },
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
