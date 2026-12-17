import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type {
  AppScreen,
  DiscoverableFeature,
  EnvironmentControlsState,
  GeoCoordinates,
  GraphicsPresetId,
  PlanetGenerationParams,
  SelectedRegionInfo,
  TouchControlSettings,
} from '../types/game';
import {
  ProceduralPlanetGenerator,
  directionToLatLon,
  generateRegionName,
  latLonToDirection,
} from '../procedural/planetGenerator';
import { getGraphicsProfile } from '../systems/graphicsConfig';
import {
  PerformanceMonitor,
  type AdaptiveQualityState,
  type PerformanceTelemetrySnapshot,
} from '../systems/performanceMonitor';
import {
  applyLocalSculptToPlanetMesh,
  buildDeepSpaceField,
  buildProceduralPlanet,
  computeOblateBaseRadius,
  computeTerrainRadialOffset,
  type PlanetBuildArtifacts,
} from './planetMeshBuilder';
import {
  buildUnderwaterStage,
  createPlanetaryOverlayTexture,
  type UnderwaterStageArtifacts,
} from './planetaryVisuals';
import { TouchCameraController } from './touchCameraController';
import {
  cameraDistanceToAltitudeKm,
  classifyScaleTier,
} from '../planetary/earthModel';
import { computeSolarDeclinationDeg } from '../planetary/hydrologyAndClimate';
import type { PlanetOverlayMode, PlanetScaleTier } from '../types/planetary';

import type { HabitatSculptEdit, LivingUniverseState } from '../types/livingUniverse';
import {
  buildLivingWorldLayer,
  invalidateActorHeightsNear,
  syncLivingWorldActors,
  type LivingActorSelection,
  type LivingWorldBuildArtifacts,
} from './livingSurfaceBuilder';

export interface ScaleTelemetryUpdate {
  altitudeKm: number;
  scaleTier: PlanetScaleTier;
  overlayMode: PlanetOverlayMode;
  cutawayActive: boolean;
  underwaterActive: boolean;
  underwaterInfo: UnderwaterStageArtifacts['info'] | null;
}

export interface PlanetViewportCallbacks {
  onSelectRegion: (info: SelectedRegionInfo) => void;
  onSelectLivingActor?: (selection: LivingActorSelection) => void;
  onStopFollowing?: () => void;
  onSolarTimeUpdate?: (hours: number) => void;
  onScaleTelemetryUpdate?: (telemetry: ScaleTelemetryUpdate) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export interface ViewportDiagnostics {
  isSoftwareGl: boolean;
  gpuRenderer: string;
  triangleCount: number;
  drawCalls: number;
  pixelRatio: number;
  bloomActive: boolean;
}

function detectSoftwareGl(): { isSoftwareGl: boolean; gpuRenderer: string } {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return { isSoftwareGl: true, gpuRenderer: 'Unavailable' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? 'Unknown');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { isSoftwareGl: isSoftware, gpuRenderer: gpu };
  } catch {
    return { isSoftwareGl: true, gpuRenderer: 'Fallback' };
  }
}

function createSolarCoronaTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 252, 238, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 232, 184, 0.72)');
    grad.addColorStop(0.55, 'rgba(246, 190, 118, 0.22)');
    grad.addColorStop(1.0, 'rgba(246, 190, 118, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Pre-allocated scratch math helpers (zero per-frame GC allocations)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _cameraLocalDir = new THREE.Vector3();
const _flyTarget = new THREE.Vector3();
const _flyAxis = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _invQuat = new THREE.Quaternion();
const _pointerNdc = new THREE.Vector2();
const _sunWarmColor = new THREE.Color('#ffd4a3');
const _sunDayColor = new THREE.Color('#fff5e4');
const _sunColorTmp = new THREE.Color();

export class PlanetViewport {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraController: TouchCameraController;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunVisualMesh: THREE.Mesh;
  private readonly sunCoronaTexture: THREE.CanvasTexture;
  private readonly sunCoronaMaterial: THREE.SpriteMaterial;
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;

  private readonly isSoftwareGl: boolean;
  private readonly gpuRenderer: string;
  private readonly perfMonitor: PerformanceMonitor;

  private callbacks: PlanetViewportCallbacks;
  private generator: ProceduralPlanetGenerator;
  private features: DiscoverableFeature[] = [];
  private discoveredIds = new Set<string>();
  private graphicsPreset: GraphicsPresetId;
  private screenMode: AppScreen = 'title';

  private planetArtifacts: PlanetBuildArtifacts | null = null;
  private cachedBeaconAnimRefs: Array<{ crystal: THREE.Object3D | null; gyro: THREE.Object3D | null }> = [];
  private cachedReticleOuter: THREE.Object3D | null = null;
  private livingArtifacts: LivingWorldBuildArtifacts | null = null;
  private livingState: LivingUniverseState | null = null;
  private foundingTransportGroup: THREE.Group | null = null;
  private foundingTransportHitTarget: THREE.Mesh | null = null;
  private starFieldGroup: THREE.Group | null = null;
  private starDisposables: Array<{ dispose: () => void }> = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private envState: EnvironmentControlsState = {
    dayNightPaused: false,
    dayNightSpeed: 1.0,
    solarTimeHours: 10.5,
    showClouds: true,
    showAtmosphere: true,
    showMarkers: true,
  };

  private scanProgress = 0;
  private isScanning = false;
  private lastTimeMs = 0;
  private smoothedDt = 1 / 60;
  private elapsedSeconds = 0;
  private frameCounter = 0;
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private solarEmitAccum = 0;
  private adaptiveRenderScale = 1.0;
  private adaptiveQualityState: AdaptiveQualityState = 'nominal';
  private adaptiveSlowWindows = 0;
  private adaptiveFastWindows = 0;

  private cameraFlyTarget: THREE.Vector3 | null = null;
  private cameraFlyLocalDir: THREE.Vector3 | null = null;
  private cameraFlyDistance = 4.15;
  private followWildlingId: string | null = null;
  private lookAtTarget = new THREE.Vector3(-1.35, -0.05, 0);
  private desiredLookAt = new THREE.Vector3(-1.35, -0.05, 0);
  private lastViewportW = 0;
  private lastViewportH = 0;
  private hydratedSculptSignature = '';
  private sculptModeEnabled = false;
  private activeOverlayMode: PlanetOverlayMode = 'natural';
  private activeOverlayTex: THREE.CanvasTexture | null = null;
  private cutawayActive = false;
  private underwaterStage: UnderwaterStageArtifacts | null = null;
  private savedOrbitalCameraPos = new THREE.Vector3(0.85, 1.5, 7.3);
  private scaleTelemetryAccum = 0;
  private lastScaleTelemetrySig = '';
  private lastSolarBucket = -1;

  private keysHeld = new Set<string>();

  constructor(
    container: HTMLElement,
    initialParams: PlanetGenerationParams,
    initialPreset: GraphicsPresetId,
    initialDiscoveredIds: ReadonlyArray<string>,
    callbacks: PlanetViewportCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.graphicsPreset = initialPreset;
    this.discoveredIds = new Set(initialDiscoveredIds);
    this.generator = new ProceduralPlanetGenerator(initialParams);
    this.features = this.generator.generateDiscoverableFeatures();

    const probe = detectSoftwareGl();
    this.isSoftwareGl = probe.isSoftwareGl;
    this.gpuRenderer = probe.gpuRenderer;
    this.perfMonitor = new PerformanceMonitor();
    this.perfMonitor.setEnvironmentInfo(this.gpuRenderer, this.isSoftwareGl, initialPreset);

    const profile = getGraphicsProfile(initialPreset);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && profile.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, rect.width || window.innerWidth);
    const height = Math.max(1, rect.height || window.innerHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.setAttribute('data-testid', 'planet-webgl-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#030712');

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.52;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.14, 220);
    this.camera.position.set(0.3, 1.05, 7.6);

    this.sunLight = new THREE.DirectionalLight('#fff4e2', 3.05);
    this.sunLight.castShadow = !this.isSoftwareGl && profile.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 36;
    this.sunLight.shadow.camera.left = -3.3;
    this.sunLight.shadow.camera.right = 3.3;
    this.sunLight.shadow.camera.top = 3.3;
    this.sunLight.shadow.camera.bottom = -3.3;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.045;
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight('#8bc5ff', '#172033', 0.48);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#6eb4ff', 0.62);
    this.rimLight.position.set(-8, -3, -7);
    this.scene.add(this.rimLight);

    const sunGeo = new THREE.SphereGeometry(0.7, 20, 16);
    const sunMat = new THREE.MeshBasicMaterial({ color: '#fff9e6' });
    this.sunVisualMesh = new THREE.Mesh(sunGeo, sunMat);
    this.sunCoronaTexture = createSolarCoronaTexture();
    this.sunCoronaMaterial = new THREE.SpriteMaterial({
      map: this.sunCoronaTexture,
      color: '#ffdfaa',
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coronaSprite = new THREE.Sprite(this.sunCoronaMaterial);
    coronaSprite.scale.set(9.5, 9.5, 1);
    this.sunVisualMesh.add(coronaSprite);
    this.scene.add(this.sunVisualMesh);

    this.cameraController = new TouchCameraController(
      {
        minDistance: 2.36,
        maxDistance: 11.5,
        minPolar: 0.16,
        maxPolar: Math.PI - 0.16,
        maxPanOffset: 0.85,
      },
      {
        inertiaEnabled: !this.isSoftwareGl,
      },
      () => {
        this.cameraFlyTarget = null;
        this.cameraFlyLocalDir = null;
        if (this.followWildlingId) {
          this.followWildlingId = null;
          this.callbacks.onStopFollowing?.();
        }
      },
    );
    this.cameraController.setViewportSize(width, height);
    this.cameraController.enabled = false;
    this.cameraController.syncFromCartesian(this.camera.position, this.lookAtTarget);

    this.rebuildPostProcessing(width, height);
    this.rebuildStarField();
    this.rebuildPlanet();
    this.updateSunPosition(0);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Expose read-only diagnostics handle for automated profiling and dev inspection
    (window as unknown as Record<string, unknown>).__MV_PERF__ = () => this.getPerformanceSnapshot();

    this.lastTimeMs = performance.now();
    this.tick();
  }

  public setCallbacks(callbacks: PlanetViewportCallbacks): void {
    this.callbacks = callbacks;
  }

  public getDiagnostics(): ViewportDiagnostics {
    return {
      isSoftwareGl: this.isSoftwareGl,
      gpuRenderer: this.gpuRenderer,
      triangleCount: this.renderer.info.render.triangles,
      drawCalls: this.renderer.info.render.calls,
      pixelRatio: this.renderer.getPixelRatio(),
      bloomActive: Boolean(this.composer),
    };
  }

  public getPerformanceSnapshot(): PerformanceTelemetrySnapshot {
    return this.perfMonitor.getSnapshot();
  }

  public recordSimMetrics(
    simStepMs: number,
    nearbyCount: number,
    distantCount: number,
    remoteCount: number,
  ): void {
    this.perfMonitor.recordSimMetrics({
      simStepMs,
      simRateHz: 1,
      activeWildlings: this.livingState ? this.livingState.wildlings.length : 0,
      activeHomies: this.livingState ? this.livingState.homies.length : 0,
      nearbyWildlings: nearbyCount,
      distantWildlings: distantCount,
      remoteWildlings: remoteCount,
    });
  }

  /**
   * Returns planetary geographic coordinates directly facing the camera
   * so tiered simulation scheduling can prioritize visible nearby ecosystems.
   */
  public getCameraFocusCoords(): GeoCoordinates | null {
    if (!this.planetArtifacts) return null;
    _invQuat.copy(this.planetArtifacts.rootGroup.quaternion).invert();
    _cameraLocalDir.copy(this.camera.position).applyQuaternion(_invQuat).normalize();
    return directionToLatLon(_cameraLocalDir.x, _cameraLocalDir.y, _cameraLocalDir.z);
  }

  public setScreenMode(mode: AppScreen): void {
    this.screenMode = mode;
    this.cameraFlyLocalDir = null;
    this.cameraController.cancelAll();
    if (mode === 'title' || mode === 'new_game') {
      this.desiredLookAt.set(-1.45, -0.05, 0);
      this.cameraFlyTarget = new THREE.Vector3(0.3, 1.05, 7.6);
      this.cameraController.enabled = false;
    } else if (mode === 'universe') {
      this.desiredLookAt.set(-2.05, 0.0, 0);
      this.cameraFlyTarget = new THREE.Vector3(-0.7, 1.75, 8.7);
      this.cameraController.enabled = false;
    } else {
      this.desiredLookAt.set(0, 0, 0);
      this.cameraController.resetTargetOffset();
      this.cameraFlyTarget = new THREE.Vector3(0.85, 1.5, 7.3);
      this.cameraController.enabled = true;
    }
  }

  public setTouchControls(settings: TouchControlSettings): void {
    this.cameraController.setSettings({
      ...settings,
      inertiaEnabled: this.isSoftwareGl ? false : settings.inertiaEnabled,
    });
  }

  public updatePlanet(
    params: PlanetGenerationParams,
    discoveredIds: ReadonlyArray<string>,
    nextLivingState?: LivingUniverseState,
  ): void {
    if (nextLivingState) {
      this.livingState = nextLivingState;
    }
    this.generator = new ProceduralPlanetGenerator(params);
    const edits = this.livingState?.foodWeb.habitatSculptEdits ?? [];
    if (edits.length) {
      this.generator.setHabitatSculptEdits(edits);
    }
    this.hydratedSculptSignature = edits.map((e) => e.id).join('|');
    this.features = this.generator.generateDiscoverableFeatures();
    this.discoveredIds = new Set(discoveredIds);
    this.rebuildPlanet();
  }

  public setLivingUniverseState(state: LivingUniverseState): void {
    const seedChanged = !this.livingState || this.livingState.seed !== state.seed;
    const needsInitialBuild = !this.livingArtifacts;
    const edits = state.foodWeb.habitatSculptEdits ?? [];
    const sculptSig = edits.map((e) => e.id).join('|');
    const needsInitialSculptBake =
      (seedChanged || needsInitialBuild) && edits.length > 0 && sculptSig !== this.hydratedSculptSignature;

    this.livingState = state;
    this.generator.setHabitatSculptEdits(edits);

    if (needsInitialSculptBake) {
      this.hydratedSculptSignature = sculptSig;
      this.rebuildPlanet();
      return;
    }
    if (seedChanged || needsInitialBuild) {
      this.hydratedSculptSignature = sculptSig;
      this.rebuildLivingLayer();
    } else {
      this.syncFoundingTransport();
    }
  }

  /**
   * Operation 4: Incrementally deforms ONLY the local terrain mesh vertices/normals
   * affected by a habitat sculpt or undo, and re-seats nearby actors & props without
   * regenerating the planet.
   */
  public applyLocalTerrainSculpt(
    coords: GeoCoordinates,
    radiusDeg: number,
    edits: ReadonlyArray<HabitatSculptEdit>,
  ): void {
    this.generator.setHabitatSculptEdits(edits);
    this.hydratedSculptSignature = edits.map((e) => e.id).join('|');
    if (this.planetArtifacts) {
      applyLocalSculptToPlanetMesh(this.planetArtifacts, this.generator, coords, radiusDeg);
    }
    if (this.livingArtifacts) {
      invalidateActorHeightsNear(this.livingArtifacts, this.generator, coords, radiusDeg);
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  public setSculptMode(active: boolean): void {
    this.sculptModeEnabled = active;
  }

  public setFollowedWildling(wildlingId: string | null): void {
    this.followWildlingId = wildlingId;
    if (!wildlingId) {
      this.cameraFlyLocalDir = null;
      return;
    }
    const target = this.livingState?.wildlings.find((w) => w.id === wildlingId);
    if (target) {
      this.desiredLookAt.set(0, 0, 0);
      this.cameraController.resetTargetOffset();
      this.cameraFlyTarget = null;
      const localDir = latLonToDirection(target.coords.lat, target.coords.lon);
      this.cameraFlyLocalDir = new THREE.Vector3(localDir[0], localDir[1], localDir[2]).normalize();
      this.cameraFlyDistance = 3.12;
      this.setSelectionMarker(localDir);
    }
  }

  public updateDiscoveredIds(discoveredIds: ReadonlyArray<string>): void {
    this.discoveredIds = new Set(discoveredIds);
    if (!this.planetArtifacts) return;

    for (const [featureId, entry] of this.planetArtifacts.beaconMeshes.entries()) {
      const isDiscovered = this.discoveredIds.has(featureId);
      const hex = isDiscovered ? '#34d399' : '#f5b942';
      entry.coreMat.color.set(hex);
      entry.coreMat.emissive.set(hex);
      entry.coreMat.emissiveIntensity = isDiscovered ? 0.65 : 1.05;
      entry.ringMat.color.set(hex);
      entry.ringMat.opacity = isDiscovered ? 0.55 : 0.85;
    }
  }

  public setGraphicsPreset(preset: GraphicsPresetId): void {
    if (this.graphicsPreset === preset) return;
    this.graphicsPreset = preset;
    this.perfMonitor.setGraphicsPreset(preset);
    this.perfMonitor.resetWindow();
    const profile = getGraphicsProfile(preset);

    this.adaptiveRenderScale = 1.0;
    this.adaptiveQualityState = 'nominal';
    this.adaptiveSlowWindows = 0;
    this.adaptiveFastWindows = 0;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && profile.shadowsEnabled;
    this.sunLight.castShadow = !this.isSoftwareGl && profile.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }

    const rect = this.container.getBoundingClientRect();
    this.rebuildPostProcessing(
      Math.max(1, rect.width || window.innerWidth),
      Math.max(1, rect.height || window.innerHeight),
    );
    this.rebuildStarField();
    this.rebuildPlanet();
    this.renderer.shadowMap.needsUpdate = true;
  }

  public setEnvironmentState(next: Partial<EnvironmentControlsState>): void {
    const { solarTimeHours, ...rest } = next;
    this.envState = {
      ...this.envState,
      ...rest,
      ...(solarTimeHours !== undefined ? { solarTimeHours } : {}),
    };
    if (this.planetArtifacts) {
      this.planetArtifacts.cloudMesh.visible = !this.cutawayActive && this.envState.showClouds;
      if (this.planetArtifacts.cirrusCloudMesh) {
        this.planetArtifacts.cirrusCloudMesh.visible = !this.cutawayActive && this.envState.showClouds;
      }
      this.planetArtifacts.atmosphereOuterMesh.visible = this.envState.showAtmosphere;
      this.planetArtifacts.atmosphereInnerMesh.visible = this.envState.showAtmosphere;
      this.planetArtifacts.beaconGroup.visible = !this.cutawayActive && this.envState.showMarkers;
    }
    if (this.livingArtifacts) {
      this.livingArtifacts.weatherGroup.visible = this.envState.showClouds;
    }
  }

  public setScanState(active: boolean, progress: number): void {
    this.isScanning = active;
    this.scanProgress = progress;
    if (this.planetArtifacts) {
      this.planetArtifacts.scanSweepMesh.visible = active;
      this.planetArtifacts.scanSweepMat.uniforms.uProgress.value = progress;
    }
  }

  public setSelectionMarker(direction: [number, number, number] | null): void {
    if (!this.planetArtifacts) return;
    const reticle = this.planetArtifacts.selectionReticle;
    if (!direction) {
      reticle.visible = false;
      return;
    }

    const sample = this.generator.sampleDirection(direction[0], direction[1], direction[2]);
    const flattening = this.generator.getPhysicsProfile().flattening;
    const baseR = computeOblateBaseRadius(sample.ny, this.generator.params, flattening);
    const surfOffset = sample.isLand
      ? computeTerrainRadialOffset(sample, this.generator.params) + 0.005
      : 0.01;

    _v1.set(direction[0], direction[1], direction[2]).normalize();
    reticle.position.copy(_v1).multiplyScalar(baseR + surfOffset);
    reticle.quaternion.setFromUnitVectors(_up, _v1);
    reticle.visible = true;
  }

  public setPlanetOverlayMode(mode: PlanetOverlayMode): void {
    this.activeOverlayMode = mode;
    if (!this.planetArtifacts) return;
    if (this.activeOverlayTex) {
      this.activeOverlayTex.dispose();
      this.activeOverlayTex = null;
    }
    if (mode === 'natural') {
      this.planetArtifacts.overlayMaterial.map = null;
      this.planetArtifacts.overlayMaterial.needsUpdate = true;
      this.planetArtifacts.overlayMesh.visible = false;
    } else {
      const havenCoords = this.livingState?.settlement.coords ?? { lat: 14, lon: 22 };
      const discoveredDeposits = this.livingState?.earthState?.discoveredDepositIds ?? [];
      const width = this.graphicsPreset === 'low' ? 512 : this.graphicsPreset === 'ultra' ? 1024 : 768;
      const tex = createPlanetaryOverlayTexture(
        this.generator,
        mode,
        havenCoords,
        discoveredDeposits,
        width,
      );
      this.activeOverlayTex = tex;
      this.planetArtifacts.overlayMaterial.map = tex;
      this.planetArtifacts.overlayMaterial.needsUpdate = true;
      this.planetArtifacts.overlayMesh.visible = !this.cutawayActive && !this.underwaterStage;
    }
    this.emitScaleTelemetryNow();
  }

  public setCutawayMode(active: boolean): void {
    if (this.underwaterStage && active) {
      this.exitUnderwaterView();
    }
    this.cutawayActive = active;
    if (!this.planetArtifacts) return;

    this.planetArtifacts.cutawayGroup.visible = active;
    this.planetArtifacts.terrainMesh.visible = !active;
    this.planetArtifacts.oceanMesh.visible = !active;
    this.planetArtifacts.cloudMesh.visible = !active && this.envState.showClouds;
    if (this.planetArtifacts.cirrusCloudMesh) {
      this.planetArtifacts.cirrusCloudMesh.visible = !active && this.envState.showClouds;
    }
    this.planetArtifacts.beaconGroup.visible = !active && this.envState.showMarkers;
    this.planetArtifacts.overlayMesh.visible = !active && this.activeOverlayMode !== 'natural';
    if (this.livingArtifacts) {
      this.livingArtifacts.rootGroup.visible = !active;
    }

    if (active) {
      // Position camera cleanly facing the open 90° interior octant wedge
      this.cameraFlyLocalDir = null;
      this.followWildlingId = null;
      this.desiredLookAt.set(0, 0, 0);
      this.cameraController.resetTargetOffset();
      // Rotate planet smoothly to orient cutaway facing the viewer
      this.planetArtifacts.rootGroup.rotation.y = Math.PI / 2;
      this.cameraFlyTarget = new THREE.Vector3(-4.1, 2.3, 4.4);
    }
    this.emitScaleTelemetryNow();
  }

  public enterUnderwaterView(coords: GeoCoordinates): UnderwaterStageArtifacts['info'] {
    if (this.cutawayActive) {
      this.setCutawayMode(false);
    }
    if (!this.underwaterStage) {
      this.savedOrbitalCameraPos.copy(this.camera.position);
    } else {
      this.disposeUnderwaterStageOnly();
    }

    const profile = getGraphicsProfile(this.graphicsPreset);
    const stage = buildUnderwaterStage(this.generator, coords, profile);
    this.underwaterStage = stage;
    this.scene.add(stage.group);

    // Swap scene lighting, fog, and visibility into underwater seafloor diorama
    if (this.planetArtifacts) this.planetArtifacts.rootGroup.visible = false;
    if (this.starFieldGroup) this.starFieldGroup.visible = false;
    this.sunVisualMesh.visible = false;
    this.sunLight.visible = false;
    this.rimLight.visible = false;
    this.hemiLight.visible = false;

    this.scene.background = stage.backgroundColor;
    this.scene.fog = stage.fog;

    this.cameraFlyLocalDir = null;
    this.cameraFlyTarget = null;
    this.followWildlingId = null;
    this.cameraController.cancelAll();
    this.cameraController.resetTargetOffset();
    this.desiredLookAt.set(0, 0.2, 0);
    this.lookAtTarget.set(0, 0.2, 0);
    this.camera.position.set(0.4, 2.4, 6.2);
    this.camera.lookAt(this.lookAtTarget);
    this.cameraController.syncFromCartesian(this.camera.position, this.lookAtTarget);

    this.emitScaleTelemetryNow();
    return stage.info;
  }

  public exitUnderwaterView(): void {
    if (!this.underwaterStage) return;
    this.disposeUnderwaterStageOnly();

    if (this.planetArtifacts) this.planetArtifacts.rootGroup.visible = true;
    if (this.starFieldGroup) this.starFieldGroup.visible = true;
    this.sunVisualMesh.visible = true;
    this.sunLight.visible = true;
    this.rimLight.visible = true;
    this.hemiLight.visible = true;

    this.scene.background = new THREE.Color('#030712');
    this.scene.fog = null;

    this.cameraController.cancelAll();
    this.cameraController.resetTargetOffset();
    this.desiredLookAt.set(0, 0, 0);
    this.lookAtTarget.set(0, 0, 0);
    this.camera.position.copy(this.savedOrbitalCameraPos);
    this.camera.lookAt(this.lookAtTarget);
    this.cameraController.syncFromCartesian(this.camera.position, this.lookAtTarget);
    this.emitScaleTelemetryNow();
  }

  private disposeUnderwaterStageOnly(): void {
    if (!this.underwaterStage) return;
    this.scene.remove(this.underwaterStage.group);
    for (const d of this.underwaterStage.disposables) d.dispose();
    this.underwaterStage = null;
  }

  public getScaleTelemetry(): ScaleTelemetryUpdate {
    const physics = this.generator.getPhysicsProfile();
    const dist = this.camera.position.length();
    const underwaterActive = Boolean(this.underwaterStage);
    const altitudeKm = underwaterActive
      ? -Math.abs(this.underwaterStage!.info.depthMeters) / 1000
      : cameraDistanceToAltitudeKm(dist, physics);
    const scaleTier = classifyScaleTier(dist, physics, underwaterActive);
    return {
      altitudeKm,
      scaleTier,
      overlayMode: this.activeOverlayMode,
      cutawayActive: this.cutawayActive,
      underwaterActive,
      underwaterInfo: this.underwaterStage?.info ?? null,
    };
  }

  private emitScaleTelemetryNow(): void {
    this.callbacks.onScaleTelemetryUpdate?.(this.getScaleTelemetry());
  }

  public zoomBy(deltaFactor: number): void {
    if (this.screenMode !== 'explore') return;
    this.cameraFlyTarget = null;
    this.cameraFlyLocalDir = null;
    this.cameraController.zoomByFactor(deltaFactor);
  }

  public resetCamera(): void {
    if (this.underwaterStage) {
      this.exitUnderwaterView();
    }
    if (this.cutawayActive) {
      this.setCutawayMode(false);
    }
    this.cameraFlyLocalDir = null;
    this.cameraController.cancelAll();
    this.cameraController.resetTargetOffset();
    if (this.followWildlingId) {
      this.followWildlingId = null;
      this.callbacks.onStopFollowing?.();
    }
    this.desiredLookAt.set(0, 0, 0);
    this.cameraFlyTarget = new THREE.Vector3(0.85, 1.5, 7.3);
  }

  public selectFeatureById(featureId: string): SelectedRegionInfo | null {
    const feat = this.features.find((f) => f.id === featureId);
    if (!feat) return null;
    this.flyToCoordinates(feat.coords, 4.15);
    return this.selectDirection(feat.direction, feat);
  }

  public flyToCoordinates(coords: GeoCoordinates, distance = 4.15): void {
    if (this.underwaterStage) {
      this.exitUnderwaterView();
    }
    if (this.cutawayActive) {
      this.setCutawayMode(false);
    }
    if (!this.planetArtifacts) return;
    this.cameraController.stopInertia();
    this.cameraController.resetTargetOffset();
    if (this.followWildlingId) {
      this.followWildlingId = null;
      this.callbacks.onStopFollowing?.();
    }
    const localDir = latLonToDirection(coords.lat, coords.lon);
    this.desiredLookAt.set(0, 0, 0);
    this.cameraFlyTarget = null;
    this.cameraFlyLocalDir = new THREE.Vector3(localDir[0], localDir[1], localDir[2]).normalize();
    this.cameraFlyDistance = Math.max(2.58, distance);
    this.setSelectionMarker(localDir);
  }

  private disposePostProcessing(): void {
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
  }

  private rebuildPostProcessing(width: number, height: number): void {
    this.disposePostProcessing();
    const profile = getGraphicsProfile(this.graphicsPreset);
    // Controlled selective bloom only on hardware GPU High/Ultra presets
    if (this.isSoftwareGl || !profile.bloomEnabled) return;

    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      profile.bloomStrength,
      0.42,
      0.88,
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    this.composer = composer;
    this.bloomPass = bloomPass;
  }

  private rebuildStarField(): void {
    if (this.starFieldGroup) {
      this.scene.remove(this.starFieldGroup);
      this.starFieldGroup = null;
    }
    for (const d of this.starDisposables) d.dispose();
    this.starDisposables = [];

    const profile = getGraphicsProfile(this.graphicsPreset);
    const built = buildDeepSpaceField(profile, this.generator.params.seed);
    this.starFieldGroup = built.group;
    this.starDisposables = built.disposables;
    this.scene.add(this.starFieldGroup);
  }

  private disposeLivingLayer(): void {
    if (!this.livingArtifacts) return;
    if (this.planetArtifacts) {
      this.planetArtifacts.rootGroup.remove(this.livingArtifacts.rootGroup);
    }
    for (const d of this.livingArtifacts.disposables) d.dispose();
    this.livingArtifacts = null;
  }

  private rebuildLivingLayer(): void {
    this.disposeLivingLayer();
    if (!this.planetArtifacts || !this.livingState) return;
    const profile = getGraphicsProfile(this.graphicsPreset);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const built = buildLivingWorldLayer(this.generator, profile, this.livingState, maxAniso);
    built.weatherGroup.visible = this.envState.showClouds;
    this.planetArtifacts.rootGroup.add(built.rootGroup);
    this.livingArtifacts = built;
    this.syncFoundingTransport();
    syncLivingWorldActors(
      built,
      this.generator,
      this.livingState,
      this.elapsedSeconds,
      this.camera.position.length(),
      0.016,
      undefined,
      this.envState.solarTimeHours,
    );
  }

  private disposeFoundingTransport(): void {
    if (this.foundingTransportGroup) {
      this.foundingTransportGroup.parent?.remove(this.foundingTransportGroup);
      const uniqueMaterials = new Set<THREE.Material>();
      this.foundingTransportGroup.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            uniqueMaterials.add(material);
          }
        }
      });
      for (const material of uniqueMaterials) {
        material.dispose();
      }
    }
    if (this.foundingTransportHitTarget && this.livingArtifacts) {
      this.livingArtifacts.actorHitTargets = this.livingArtifacts.actorHitTargets.filter(
        (target) => target !== this.foundingTransportHitTarget,
      );
    }
    this.foundingTransportGroup = null;
    this.foundingTransportHitTarget = null;
  }

  /** Adds the founders' landing craft as a persistent, visible world object. */
  private syncFoundingTransport(): void {
    const arrival = this.livingState?.foundingArrival;
    const root = this.planetArtifacts?.rootGroup;
    if (!arrival || !root) {
      this.disposeFoundingTransport();
      return;
    }
    const signature = `${arrival.coords.lat.toFixed(3)}:${arrival.coords.lon.toFixed(3)}:${arrival.vehicleName}`;
    if (this.foundingTransportGroup?.userData.signature === signature && this.foundingTransportGroup.parent === root) {
      if (this.foundingTransportHitTarget && this.livingArtifacts && !this.livingArtifacts.actorHitTargets.includes(this.foundingTransportHitTarget)) {
        this.livingArtifacts.actorHitTargets.push(this.foundingTransportHitTarget);
      }
      return;
    }
    this.disposeFoundingTransport();

    const group = new THREE.Group();
    group.name = 'founders-landing-craft';
    group.userData.signature = signature;
    group.userData.entityType = 'transport_vehicle';
    const hull = new THREE.MeshStandardMaterial({ color: '#536779', metalness: 0.82, roughness: 0.28 });
    const pale = new THREE.MeshStandardMaterial({ color: '#b8cbd4', metalness: 0.72, roughness: 0.24 });
    const dark = new THREE.MeshStandardMaterial({ color: '#172b3b', metalness: 0.68, roughness: 0.34 });
    const glow = new THREE.MeshStandardMaterial({ color: '#55d9ff', emissive: '#168bc4', emissiveIntensity: 1.8, metalness: 0.25, roughness: 0.2 });
    const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, position: [number, number, number], scale?: [number, number, number]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      if (scale) mesh.scale.set(...scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };

    // Compact reusable shuttle silhouette: armored fuselage, swept wings, engine nacelles and landing gear.
    addMesh(new THREE.SphereGeometry(1, 18, 12), hull, [0, 0.035, 0], [0.047, 0.036, 0.17]);
    const nose = addMesh(new THREE.ConeGeometry(0.043, 0.105, 12), pale, [0, 0.035, 0.132]);
    nose.rotation.x = Math.PI / 2;
    addMesh(new THREE.BoxGeometry(0.31, 0.012, 0.085), pale, [0, 0.012, -0.012]);
    addMesh(new THREE.BoxGeometry(0.105, 0.012, 0.07), hull, [0, 0.012, -0.135]);
    for (const side of [-1, 1]) {
      addMesh(new THREE.CylinderGeometry(0.023, 0.026, 0.115, 10), dark, [side * 0.075, 0.018, -0.065], [1, 1, 1]).rotation.x = Math.PI / 2;
      addMesh(new THREE.SphereGeometry(0.012, 8, 6), glow, [side * 0.075, 0.018, -0.125]);
      const leg = addMesh(new THREE.CylinderGeometry(0.004, 0.004, 0.055, 6), dark, [side * 0.035, -0.025, 0.045]);
      leg.rotation.z = side * -0.22;
      addMesh(new THREE.SphereGeometry(0.012, 8, 6), dark, [side * 0.035, -0.052, 0.045]);
    }
    addMesh(new THREE.SphereGeometry(1, 12, 8), glow, [0, 0.044, 0.012], [0.026, 0.014, 0.032]);
    const hitTarget = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 10, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hitTarget.name = 'founders-landing-craft-hit-target';
    hitTarget.userData.entityType = 'transport';
    hitTarget.userData.entityId = 'founders-landing-craft';
    group.add(hitTarget);
    this.foundingTransportHitTarget = hitTarget;
    const direction = latLonToDirection(arrival.coords.lat, arrival.coords.lon);
    const sample = this.generator.sampleDirection(direction[0], direction[1], direction[2]);
    const baseRadius = computeOblateBaseRadius(sample.ny, this.generator.params, this.generator.getPhysicsProfile().flattening);
    const terrainOffset = sample.isLand ? computeTerrainRadialOffset(sample, this.generator.params) : 0.004;
    const up = new THREE.Vector3(direction[0], direction[1], direction[2]).normalize();
    group.position.copy(up).multiplyScalar(baseRadius + terrainOffset + 0.018);
    group.quaternion.setFromUnitVectors(_up, up);
    group.rotateY(0.65);
    group.scale.setScalar(1.0);
    root.add(group);
    this.foundingTransportGroup = group;
    if (this.livingArtifacts) this.livingArtifacts.actorHitTargets.push(hitTarget);
    this.renderer.shadowMap.needsUpdate = true;
  }

  private rebuildPlanet(): void {
    const prevRotY = this.planetArtifacts ? this.planetArtifacts.rootGroup.rotation.y : 2.65;
    this.disposeLivingLayer();
    if (this.planetArtifacts) {
      this.disposeFoundingTransport();
      this.scene.remove(this.planetArtifacts.rootGroup);
      for (const d of this.planetArtifacts.disposables) d.dispose();
      this.planetArtifacts = null;
    }

    const profile = getGraphicsProfile(this.graphicsPreset);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const built = buildProceduralPlanet(
      this.generator,
      profile,
      this.features,
      this.discoveredIds,
      maxAniso,
    );
    built.rootGroup.rotation.y = prevRotY;
    built.cloudMesh.visible = this.envState.showClouds;
    if (built.cirrusCloudMesh) {
      built.cirrusCloudMesh.visible = this.envState.showClouds;
    }
    built.atmosphereOuterMesh.visible = this.envState.showAtmosphere;
    built.atmosphereInnerMesh.visible = this.envState.showAtmosphere;
    built.beaconGroup.visible = this.envState.showMarkers;
    this.planetArtifacts = built;

    // Cache beacon & reticle child handles once on planet build (zero getObjectByName in tick)
    this.cachedBeaconAnimRefs = [];
    for (const entry of built.beaconMeshes.values()) {
      this.cachedBeaconAnimRefs.push({
        crystal: entry.group.getObjectByName('beacon-crystal') ?? null,
        gyro: entry.group.getObjectByName('beacon-gyro') ?? null,
      });
    }
    this.cachedReticleOuter = built.selectionReticle.getObjectByName('reticle-outer') ?? null;

    this.scene.add(built.rootGroup);
    this.rebuildLivingLayer();
    // Reapply active Science Overlay & Cutaway state seamlessly after planet rebuild
    if (this.activeOverlayMode !== 'natural') {
      this.setPlanetOverlayMode(this.activeOverlayMode);
    }
    if (this.cutawayActive) {
      this.setCutawayMode(true);
    }
    if (this.underwaterStage) {
      built.rootGroup.visible = false;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  private updateSunPosition(dt: number): void {
    if (!this.envState.dayNightPaused) {
      const deltaHours = dt * 0.25 * this.envState.dayNightSpeed;
      this.envState.solarTimeHours = (this.envState.solarTimeHours + deltaHours) % 24;
      this.solarEmitAccum += dt;
      if (this.solarEmitAccum >= 1.0) {
        this.solarEmitAccum = 0;
        const solarBucket = Math.floor(this.envState.solarTimeHours * 12);
        if (solarBucket !== this.lastSolarBucket) {
          this.lastSolarBucket = solarBucket;
          this.callbacks.onSolarTimeUpdate?.(this.envState.solarTimeHours);
        }
      }
    }

    const angle = (this.envState.solarTimeHours / 24) * Math.PI * 2 - Math.PI * 0.35;
    const sunDist = 18;
    const physics = this.generator.getPhysicsProfile();
    const simDay = this.livingState?.environment.simDay ?? 1;
    const declDeg = computeSolarDeclinationDeg(simDay, physics.axialTiltDeg, physics.simDaysPerYear);
    const declRad = THREE.MathUtils.degToRad(declDeg);
    const sx = Math.cos(angle) * Math.cos(declRad) * sunDist;
    const sy = Math.sin(declRad) * sunDist + Math.sin(angle * 0.5) * 1.4 + 1.8;
    const sz = Math.sin(angle) * Math.cos(declRad) * sunDist;

    this.sunLight.position.set(sx, sy, sz);
    this.sunVisualMesh.position.set(sx * 4.5, sy * 4.5, sz * 4.5);

    // Warm golden color temperature near dawn/dusk, crisp sunlit white near zenith
    const solarElev = THREE.MathUtils.clamp((sy - 1.5) / 6.0, 0, 1);
    _sunColorTmp.copy(_sunWarmColor).lerp(_sunDayColor, solarElev);
    this.sunLight.color.copy(_sunColorTmp);
    this.sunLight.intensity = 2.7 + solarElev * 0.48;

    _v1.set(sx, sy, sz).normalize();
    if (this.planetArtifacts) {
      this.planetArtifacts.oceanMaterial.uniforms.uSunDir.value.copy(_v1);
      this.planetArtifacts.cloudMaterial.uniforms.uSunDir.value.copy(_v1);
      this.planetArtifacts.atmosphereOuterMat.uniforms.uSunDir.value.copy(_v1);
      this.planetArtifacts.atmosphereInnerMat.uniforms.uSunDir.value.copy(_v1);
      this.planetArtifacts.terrainUniforms.uSunDir.value.copy(_v1);
    }
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onWebglContextLost);
    dom.addEventListener('webglcontextrestored', this.onWebglContextRestored);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  private readonly onWebglContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.keysHeld.clear();
    this.cameraController.cancelAll();
    this.callbacks.onContextLost?.();
  };

  private readonly onWebglContextRestored = (): void => {
    if (this.disposed) return;
    try {
      if (this.envRenderTarget) {
        this.envRenderTarget.dispose();
        this.envRenderTarget = null;
      }
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
      roomEnv.dispose();
      this.scene.environment = this.envRenderTarget.texture;
      pmrem.dispose();

      const rect = this.container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width || window.innerWidth));
      const height = Math.max(1, Math.round(rect.height || window.innerHeight));
      this.rebuildPostProcessing(width, height);
      this.rebuildStarField();
      this.rebuildPlanet();
      this.renderer.shadowMap.needsUpdate = true;
    } catch (err) {
      console.error('Error restoring WebGL scene after context loss:', err);
    }
    this.contextLost = false;
    this.lastTimeMs = performance.now();
    this.callbacks.onContextRestored?.();
    this.tick();
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.renderer.domElement) {
      e.preventDefault();
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (e.target !== this.renderer.domElement || this.screenMode !== 'explore') return;
    e.preventDefault();
    this.cameraController.handleWheelZoom(e.deltaY);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    // Strict UI input protection: only accept pointers originating directly on the WebGL canvas
    if (e.target !== this.renderer.domElement || this.screenMode !== 'explore') return;
    const accepted = this.cameraController.handlePointerDown({
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      pointerType: e.pointerType,
      button: e.button,
      timeMs: performance.now(),
    });
    if (accepted) {
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or detached pointers may not support capture
      }
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.screenMode !== 'explore' || !this.cameraController.isInteracting()) return;
    this.cameraController.handlePointerMove({
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      pointerType: e.pointerType,
      button: e.button,
      timeMs: performance.now(),
    });
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors
    }
    this.cameraController.handlePointerCancel(e.pointerId);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors
    }

    const tap = this.cameraController.handlePointerUp({
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      pointerType: e.pointerType,
      button: e.button,
      timeMs: performance.now(),
    });

    if (!tap || this.screenMode !== 'explore' || !this.planetArtifacts) {
      return;
    }

    this.handleCanvasTap(tap.clientX, tap.clientY);
  };

  private handleCanvasTap(clientX: number, clientY: number): void {
    if (!this.planetArtifacts || this.underwaterStage || this.cutawayActive) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(_pointerNdc, this.camera);

    if (!this.sculptModeEnabled && this.livingArtifacts && this.livingArtifacts.actorHitTargets.length > 0) {
      const actorHits = this.raycaster.intersectObjects(
        this.livingArtifacts.actorHitTargets,
        false,
      );
      if (actorHits.length > 0) {
        const ud = actorHits[0].object.userData as Partial<LivingActorSelection>;
        if (ud.entityType && ud.entityId) {
          this.callbacks.onSelectLivingActor?.({
            entityType: ud.entityType,
            entityId: ud.entityId,
          });
          return;
        }
      }
    }

    if (!this.sculptModeEnabled && this.envState.showMarkers) {
      const beaconHits = this.raycaster.intersectObjects(
        this.planetArtifacts.beaconHitTargets,
        false,
      );
      if (beaconHits.length > 0) {
        const hit = beaconHits[0].object;
        const featId = hit.userData.featureId as string | undefined;
        const feat = this.features.find((f) => f.id === featId) ?? null;
        if (feat) {
          this.selectDirection(feat.direction, feat);
          return;
        }
      }
    }

    const surfaceHits = this.raycaster.intersectObjects(
      [this.planetArtifacts.terrainMesh, this.planetArtifacts.oceanMesh],
      false,
    );
    if (surfaceHits.length > 0) {
      const worldPoint = surfaceHits[0].point;
      _invQuat.copy(this.planetArtifacts.rootGroup.quaternion).invert();
      _v2.copy(worldPoint).applyQuaternion(_invQuat).normalize();
      const dir: [number, number, number] = [_v2.x, _v2.y, _v2.z];
      const nearby = this.generator.findNearbyFeature(dir, 0.24);
      this.selectDirection(dir, nearby);
    }
  }

  private selectDirection(
    direction: [number, number, number],
    nearbyFeature: DiscoverableFeature | null,
  ): SelectedRegionInfo {
    const sample = this.generator.sampleDirection(direction[0], direction[1], direction[2]);
    this.setSelectionMarker(direction);

    const info: SelectedRegionInfo = {
      coords: sample.coords,
      direction,
      sample,
      elevationMeters: this.generator.elevationToMeters(sample.elevation),
      nearbyFeature,
      regionLabel: nearbyFeature ? nearbyFeature.name : generateRegionName(sample),
    };
    this.callbacks.onSelectRegion(info);
    return info;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    this.keysHeld.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private readonly onWindowBlur = (): void => {
    this.keysHeld.clear();
    this.cameraController.cancelAll();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      this.cameraController.cancelAll();
    }
  };

  private readonly onFullscreenChange = (): void => {
    this.cameraController.cancelAll();
    this.handleResize();
  };

  private applyKeyboardOrbit(dt: number): void {
    if (this.screenMode !== 'explore' || this.keysHeld.size === 0) return;

    const rotSpeed = 1.15 * dt;
    let dYaw = 0;
    let dPitch = 0;
    let dZoom = 1;

    if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) dYaw -= rotSpeed;
    if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) dYaw += rotSpeed;
    if (this.keysHeld.has('ArrowUp') || this.keysHeld.has('KeyW')) dPitch -= rotSpeed;
    if (this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS')) dPitch += rotSpeed;
    if (this.keysHeld.has('Equal') || this.keysHeld.has('NumpadAdd')) dZoom = 1 - 0.85 * dt;
    if (this.keysHeld.has('Minus') || this.keysHeld.has('NumpadSubtract')) dZoom = 1 + 0.85 * dt;

    if (dYaw === 0 && dPitch === 0 && dZoom === 1) return;

    this.cameraFlyTarget = null;
    this.cameraFlyLocalDir = null;
    if (this.followWildlingId) {
      this.followWildlingId = null;
      this.callbacks.onStopFollowing?.();
    }
    this.cameraController.applyKeyboardDelta(dYaw, dPitch, dZoom);
  }

  private handleResize(): void {
    if (this.disposed || this.contextLost) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || window.innerWidth));
    const height = Math.max(1, Math.round(rect.height || window.innerHeight));
    if (width < 2 || height < 2) return;
    if (width === this.lastViewportW && height === this.lastViewportH) return;
    this.lastViewportW = width;
    this.lastViewportH = height;
    this.cameraController.setViewportSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 4);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 16);
        }
      };
      this.frameId = window.setTimeout(poll, 4);
    } else {
      this.frameId = window.setTimeout(cb, 24);
    }
  }

  private readonly tick = (): void => {
    if (this.disposed || this.contextLost) return;

    const now = performance.now();
    const rawFrameMs = Math.max(0.5, now - this.lastTimeMs);
    const rawDt = rawFrameMs / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.smoothedDt += (dt - this.smoothedDt) * 0.25;
    const motionDt = this.isSoftwareGl ? dt : this.smoothedDt;
    this.elapsedSeconds += motionDt;
    this.frameCounter = (this.frameCounter + 1) & 0x7fffffff;

    const cameraDist = this.camera.position.length();
    let activeAnimations = 0;
    let visibleActors = 0;
    let activeParticles = 0;
    let animCpuMs = 0;

    try {
      if (this.underwaterStage) {
        this.underwaterStage.update(this.elapsedSeconds, motionDt);
      }

    if (this.planetArtifacts && !this.underwaterStage) {
      // Hold planet rock-steady while touching/dragging, gliding on inertia, flying to a target, following a Wildling, in cutaway, or inspecting up close
      const isHoldingOrFlying =
        this.cutawayActive ||
        this.cameraController.isInteracting() ||
        this.cameraController.hasActiveInertia() ||
        this.cameraFlyLocalDir !== null ||
        this.followWildlingId !== null;
      const closeFactor = THREE.MathUtils.smoothstep(cameraDist, 4.5, 6.4);
      const spinRate = isHoldingOrFlying
        ? 0
        : this.screenMode === 'explore'
          ? 0.006 * closeFactor
          : 0.036;
      this.planetArtifacts.rootGroup.rotation.y += motionDt * spinRate;
      this.planetArtifacts.cloudMesh.rotation.y += motionDt * 0.014;
      if (this.planetArtifacts.cirrusCloudMesh) {
        this.planetArtifacts.cirrusCloudMesh.rotation.y += motionDt * 0.021;
      }

      this.planetArtifacts.oceanMaterial.uniforms.uTime.value = this.elapsedSeconds;
      this.planetArtifacts.oceanMaterial.uniforms.uCameraDist.value = cameraDist;
      this.planetArtifacts.cloudMaterial.uniforms.uCameraDist.value = cameraDist;
      if (this.planetArtifacts.cirrusCloudMesh) {
        const cMat = this.planetArtifacts.cirrusCloudMesh.material as THREE.MeshStandardMaterial;
        const closeFade = THREE.MathUtils.smoothstep(cameraDist, 2.95, 4.2);
        cMat.opacity = 0.04 + closeFade * 0.34;
      }
      this.planetArtifacts.terrainUniforms.uTime.value = this.elapsedSeconds;
      this.planetArtifacts.terrainUniforms.uCameraDist.value = cameraDist;
      this.planetArtifacts.terrainUniforms.uCloudRotY.value =
        this.planetArtifacts.cloudMesh.rotation.y;

      for (let idx = 0; idx < this.cachedBeaconAnimRefs.length; idx++) {
        const ref = this.cachedBeaconAnimRefs[idx];
        if (ref.crystal) {
          ref.crystal.rotation.y = this.elapsedSeconds * 1.15 + idx;
          ref.crystal.position.y = 0.155 + Math.sin(this.elapsedSeconds * 2.2 + idx * 0.9) * 0.011;
        }
        if (ref.gyro) {
          ref.gyro.rotation.y = -this.elapsedSeconds * 0.95 + idx;
          ref.gyro.rotation.x = Math.PI / 2.2 + Math.sin(this.elapsedSeconds * 1.4 + idx) * 0.18;
        }
      }

      if (this.livingArtifacts && this.livingState) {
        const animStart = performance.now();
        _invQuat.copy(this.planetArtifacts.rootGroup.quaternion).invert();
        _cameraLocalDir.copy(this.camera.position).applyQuaternion(_invQuat).normalize();
        const syncRes = syncLivingWorldActors(
          this.livingArtifacts,
          this.generator,
          this.livingState,
          this.elapsedSeconds,
          cameraDist,
          dt,
          _cameraLocalDir,
          this.envState.solarTimeHours,
        );
        animCpuMs = Math.max(0, performance.now() - animStart);
        activeAnimations = syncRes.activeAnimations;
        visibleActors = syncRes.visibleActors;
        activeParticles = syncRes.activeParticles;
      }

      if (this.planetArtifacts.selectionReticle.visible) {
        if (this.cachedReticleOuter) {
          this.cachedReticleOuter.rotation.z = this.elapsedSeconds * 0.6;
        }
        if (this.isScanning) {
          this.planetArtifacts.scanSweepMat.uniforms.uProgress.value = this.scanProgress;
        }
      }
    }

    this.updateSunPosition(dt);
    this.applyKeyboardOrbit(dt);

    const flyDt = this.isSoftwareGl ? Math.min(Math.max(rawDt, 0.04), 0.25) : dt;
    const dampAlpha = 1 - Math.exp(-6.2 * flyDt);

    // If actively following a living Wildling, update target direction smoothly every frame
    if (this.followWildlingId && this.livingArtifacts && this.planetArtifacts) {
      const rig = this.livingArtifacts.wildlingRigs.get(this.followWildlingId);
      if (rig) {
        if (!this.cameraFlyLocalDir) this.cameraFlyLocalDir = new THREE.Vector3();
        this.cameraFlyLocalDir.copy(rig.group.position).normalize();
        this.cameraFlyDistance = 3.12;
      }
    }

    // Resolve either rotating-planet local target or static world-space target into dedicated _flyTarget
    let hasActiveFlight = false;
    if (this.cameraFlyLocalDir && this.planetArtifacts) {
      _flyTarget
        .copy(this.cameraFlyLocalDir)
        .applyQuaternion(this.planetArtifacts.rootGroup.quaternion)
        .normalize()
        .multiplyScalar(this.cameraFlyDistance);
      hasActiveFlight = true;
    } else if (this.cameraFlyTarget) {
      _flyTarget.copy(this.cameraFlyTarget);
      hasActiveFlight = true;
    }

    if (hasActiveFlight) {
      if (this.lookAtTarget.distanceToSquared(this.desiredLookAt) > 1e-6) {
        this.lookAtTarget.lerp(this.desiredLookAt, dampAlpha);
      } else {
        this.lookAtTarget.copy(this.desiredLookAt);
      }

      // Great-circle spherical arc using non-aliased _flyAxis so camera glides smoothly and always settles cleanly
      _v1.copy(this.camera.position);
      const curRadius = Math.max(2.36, _v1.length());
      _v1.normalize();
      _v3.copy(_flyTarget);
      const targetRadius = Math.max(2.36, _v3.length());
      _v3.normalize();

      const dot = THREE.MathUtils.clamp(_v1.dot(_v3), -1, 1);
      const angle = Math.acos(dot);
      if (angle > 0.002) {
        let axisX = _v1.y * _v3.z - _v1.z * _v3.y;
        let axisY = _v1.z * _v3.x - _v1.x * _v3.z;
        let axisZ = _v1.x * _v3.y - _v1.y * _v3.x;
        const axisLen = Math.hypot(axisX, axisY, axisZ);
        if (axisLen < 0.08) {
          axisX = 0;
          axisY = 1;
          axisZ = 0;
        } else {
          axisX /= axisLen;
          axisY /= axisLen;
          axisZ /= axisLen;
        }
        const stepAngle = angle * dampAlpha;
        _invQuat.setFromAxisAngle(_flyAxis.set(axisX, axisY, axisZ), stepAngle);
        _v1.applyQuaternion(_invQuat).normalize();
      } else {
        _v1.copy(_v3);
      }

      const nextRadius = THREE.MathUtils.lerp(curRadius, targetRadius, dampAlpha);
      this.camera.position.copy(_v1).multiplyScalar(nextRadius);
      this.camera.lookAt(this.lookAtTarget);
      this.cameraController.syncFromCartesian(this.camera.position, this.lookAtTarget);

      if (!this.followWildlingId && this.camera.position.distanceTo(_flyTarget) < 0.03) {
        this.camera.position.copy(_flyTarget);
        this.lookAtTarget.copy(this.desiredLookAt);
        this.camera.lookAt(this.lookAtTarget);
        this.cameraController.syncFromCartesian(this.camera.position, this.lookAtTarget);
        this.cameraFlyTarget = null;
        this.cameraFlyLocalDir = null;
      }
    } else if (this.screenMode === 'explore') {
      // Fluid unified multi-touch & desktop camera control (zero OrbitControls fighting)
      this.cameraController.step(motionDt);
      const off = this.cameraController.targetOffset;
      this.lookAtTarget.set(off.x, off.y, off.z);
      this.cameraController.computeCameraPosition(_v1);
      this.camera.position.copy(_v1);
      this.camera.lookAt(this.lookAtTarget);
    } else {
      if (this.lookAtTarget.distanceToSquared(this.desiredLookAt) > 1e-6) {
        this.lookAtTarget.lerp(this.desiredLookAt, dampAlpha);
      }
      this.camera.lookAt(this.lookAtTarget);
    }

    const renderStart = performance.now();
    const cpuUpdateMs = Math.max(0, renderStart - now);

    // Controlled shadow-map cadence: refresh every 4th frame on hardware GPUs
    if (this.renderer.shadowMap.enabled && (this.frameCounter & 3) === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    try {
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    } catch (err) {
      console.error('Recovered from transient WebGL frame render error:', err);
    }

    const frameEnd = performance.now();
    const renderPassMs = Math.max(0, frameEnd - renderStart);

    // Gentle measured-frame-pacing adaptive render-scale protection on hardware GPUs (every 120 frames)
    if (!this.isSoftwareGl && this.frameCounter > 120 && this.frameCounter % 120 === 0) {
      const snap = this.perfMonitor.getSnapshot();
      const profile = getGraphicsProfile(this.graphicsPreset);
      const baseRatio = Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
      if (snap.p95FrameMs > 46 && this.adaptiveRenderScale > 0.8) {
        this.adaptiveSlowWindows++;
        this.adaptiveFastWindows = 0;
        if (this.adaptiveSlowWindows >= 2) {
          this.adaptiveRenderScale = Math.max(0.8, Number((this.adaptiveRenderScale - 0.1).toFixed(2)));
          this.adaptiveQualityState = 'scaled';
          this.renderer.setPixelRatio(Math.max(0.75, baseRatio * this.adaptiveRenderScale));
          if (this.composer) this.composer.setPixelRatio(this.renderer.getPixelRatio());
          this.adaptiveSlowWindows = 0;
        } else {
          this.adaptiveQualityState = 'scaling_down';
        }
      } else if (snap.p95FrameMs > 0 && snap.p95FrameMs < 24 && this.adaptiveRenderScale < 1.0) {
        this.adaptiveFastWindows++;
        this.adaptiveSlowWindows = 0;
        if (this.adaptiveFastWindows >= 3) {
          this.adaptiveRenderScale = Math.min(1.0, Number((this.adaptiveRenderScale + 0.1).toFixed(2)));
          this.adaptiveQualityState = this.adaptiveRenderScale >= 0.99 ? 'nominal' : 'scaled';
          this.renderer.setPixelRatio(Math.max(0.75, baseRatio * this.adaptiveRenderScale));
          if (this.composer) this.composer.setPixelRatio(this.renderer.getPixelRatio());
          this.adaptiveFastWindows = 0;
        }
      } else {
        this.adaptiveSlowWindows = 0;
      }
    }

      const scaleTelem = this.getScaleTelemetry();
      this.scaleTelemetryAccum += dt;
      if (this.scaleTelemetryAccum >= 0.35) {
        this.scaleTelemetryAccum = 0;
        const altBucket = scaleTelem.underwaterActive
          ? Math.round(scaleTelem.altitudeKm * 100)
          : Math.round(scaleTelem.altitudeKm / 10) * 10;
        const nextSig = `${altBucket}|${scaleTelem.scaleTier}|${scaleTelem.overlayMode}|${scaleTelem.cutawayActive ? 1 : 0}|${scaleTelem.underwaterActive ? 1 : 0}|${scaleTelem.underwaterInfo?.zoneName ?? ''}`;
        if (nextSig !== this.lastScaleTelemetrySig) {
          this.lastScaleTelemetrySig = nextSig;
          this.callbacks.onScaleTelemetryUpdate?.(scaleTelem);
        }
      }

      this.perfMonitor.recordRenderedFrame({
        nowMs: frameEnd,
        cpuUpdateMs,
        animCpuMs,
        renderPassMs,
        activeAnimations,
        visibleActors,
        activeParticles,
        activeHomies: this.livingState ? this.livingState.homies.length : 0,
        renderScale: this.renderer.getPixelRatio(),
        adaptiveQualityState: this.adaptiveQualityState,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        altitudeKm: scaleTelem.altitudeKm,
        scaleTier: scaleTelem.scaleTier,
        overlayMode: scaleTelem.overlayMode,
        cutawayActive: scaleTelem.cutawayActive,
        underwaterActive: scaleTelem.underwaterActive,
      });
    } catch (err) {
      console.error('Recovered from transient PlanetViewport frame tick error:', err);
    }

    if (!this.disposed && !this.contextLost) {
      if (this.isSoftwareGl) {
        this.afterDraw(this.tick);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
    }
  };

  public dispose(): void {
    this.disposed = true;
    delete (window as unknown as Record<string, unknown>).__MV_PERF__;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerCancel);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onWebglContextLost);
    dom.removeEventListener('webglcontextrestored', this.onWebglContextRestored);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);

    this.cameraController.cancelAll();
    this.disposePostProcessing();

    this.disposeUnderwaterStageOnly();
    if (this.activeOverlayTex) {
      this.activeOverlayTex.dispose();
      this.activeOverlayTex = null;
    }
    this.disposeFoundingTransport();
    this.disposeLivingLayer();
    if (this.planetArtifacts) {
      for (const d of this.planetArtifacts.disposables) d.dispose();
    }
    for (const d of this.starDisposables) d.dispose();
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.sunVisualMesh.geometry.dispose();
    (this.sunVisualMesh.material as THREE.Material).dispose();
    this.sunCoronaMaterial.dispose();
    this.sunCoronaTexture.dispose();

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
