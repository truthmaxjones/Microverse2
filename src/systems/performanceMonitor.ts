import type { GraphicsPresetId } from '../types/game';

export type AdaptiveQualityState = 'nominal' | 'scaling_down' | 'scaled';

export interface PerformanceTelemetrySnapshot {
  fps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  maxSpikeMs: number;
  longFramesCount: number;
  cpuUpdateMs: number;
  animCpuMs: number;
  renderPassMs: number;
  simStepMs: number;
  simRateHz: number;
  activeWildlings: number;
  activeHomies: number;
  visibleActors: number;
  activeParticles: number;
  nearbyWildlings: number;
  distantWildlings: number;
  remoteWildlings: number;
  activeAnimations: number;
  drawCalls: number;
  triangles: number;
  renderScale: number;
  adaptiveQualityState: AdaptiveQualityState;
  graphicsPreset: GraphicsPresetId;
  rendererLabel: string;
  isSoftwareWebGL: boolean;
  jsHeapMb: number | null;
  totalFramesSampled: number;
  /** Operation 6 multiscale Earth telemetry */
  altitudeKm: number;
  scaleTier: 'orbital' | 'regional' | 'local' | 'underwater';
  overlayMode: string;
  cutawayActive: boolean;
  underwaterActive: boolean;
}

const RING_SIZE = 96;

/**
 * Zero-allocation ring-buffer performance monitor for real rendered frames,
 * CPU simulation/animation cost, LOD counts, adaptive render scale, and WebGL draw-call telemetry.
 */
export class PerformanceMonitor {
  private readonly frameIntervals = new Float32Array(RING_SIZE);
  private readonly cpuSamples = new Float32Array(RING_SIZE);
  private readonly animSamples = new Float32Array(RING_SIZE);
  private readonly renderSamples = new Float32Array(RING_SIZE);
  private readonly sortedScratch = new Float32Array(RING_SIZE);

  private writeIdx = 0;
  private sampleCount = 0;
  private totalFrames = 0;
  private lastFrameTimestamp = 0;

  private simStepMs = 0;
  private simRateHz = 1;
  private activeWildlings = 0;
  private activeHomies = 0;
  private visibleActors = 0;
  private activeParticles = 0;
  private nearbyWildlings = 0;
  private distantWildlings = 0;
  private remoteWildlings = 0;
  private activeAnimations = 0;
  private drawCalls = 0;
  private triangles = 0;
  private renderScale = 1;
  private adaptiveQualityState: AdaptiveQualityState = 'nominal';
  private graphicsPreset: GraphicsPresetId = 'medium';
  private rendererLabel = 'WebGL';
  private isSoftwareWebGL = false;
  private altitudeKm = 14800;
  private scaleTier: 'orbital' | 'regional' | 'local' | 'underwater' = 'orbital';
  private overlayMode = 'natural';
  private cutawayActive = false;
  private underwaterActive = false;

  public setEnvironmentInfo(
    rendererLabel: string,
    isSoftwareWebGL: boolean,
    graphicsPreset: GraphicsPresetId,
  ): void {
    this.rendererLabel = rendererLabel;
    this.isSoftwareWebGL = isSoftwareWebGL;
    this.graphicsPreset = graphicsPreset;
  }

  public setGraphicsPreset(preset: GraphicsPresetId): void {
    this.graphicsPreset = preset;
  }

  public recordSimMetrics(params: {
    simStepMs: number;
    simRateHz: number;
    activeWildlings: number;
    activeHomies?: number;
    nearbyWildlings: number;
    distantWildlings: number;
    remoteWildlings: number;
  }): void {
    this.simStepMs = params.simStepMs;
    this.simRateHz = params.simRateHz;
    this.activeWildlings = params.activeWildlings;
    if (params.activeHomies !== undefined) {
      this.activeHomies = params.activeHomies;
    }
    this.nearbyWildlings = params.nearbyWildlings;
    this.distantWildlings = params.distantWildlings;
    this.remoteWildlings = params.remoteWildlings;
  }

  public recordRenderedFrame(params: {
    nowMs: number;
    cpuUpdateMs: number;
    animCpuMs?: number;
    renderPassMs: number;
    drawCalls: number;
    triangles: number;
    activeAnimations: number;
    visibleActors?: number;
    activeParticles?: number;
    activeHomies?: number;
    renderScale?: number;
    adaptiveQualityState?: AdaptiveQualityState;
    altitudeKm?: number;
    scaleTier?: 'orbital' | 'regional' | 'local' | 'underwater';
    overlayMode?: string;
    cutawayActive?: boolean;
    underwaterActive?: boolean;
  }): void {
    const dtMs =
      this.lastFrameTimestamp > 0
        ? Math.min(250, Math.max(1, params.nowMs - this.lastFrameTimestamp))
        : 16.67;
    this.lastFrameTimestamp = params.nowMs;

    this.frameIntervals[this.writeIdx] = dtMs;
    this.cpuSamples[this.writeIdx] = params.cpuUpdateMs;
    this.animSamples[this.writeIdx] = params.animCpuMs ?? 0;
    this.renderSamples[this.writeIdx] = params.renderPassMs;

    this.writeIdx = (this.writeIdx + 1) % RING_SIZE;
    if (this.sampleCount < RING_SIZE) {
      this.sampleCount += 1;
    }
    this.totalFrames += 1;

    this.drawCalls = params.drawCalls;
    this.triangles = params.triangles;
    this.activeAnimations = params.activeAnimations;
    if (params.visibleActors !== undefined) this.visibleActors = params.visibleActors;
    if (params.activeParticles !== undefined) this.activeParticles = params.activeParticles;
    if (params.activeHomies !== undefined) this.activeHomies = params.activeHomies;
    if (params.renderScale !== undefined) this.renderScale = params.renderScale;
    if (params.adaptiveQualityState !== undefined) {
      this.adaptiveQualityState = params.adaptiveQualityState;
    }
    if (params.altitudeKm !== undefined) this.altitudeKm = params.altitudeKm;
    if (params.scaleTier !== undefined) this.scaleTier = params.scaleTier;
    if (params.overlayMode !== undefined) this.overlayMode = params.overlayMode;
    if (params.cutawayActive !== undefined) this.cutawayActive = params.cutawayActive;
    if (params.underwaterActive !== undefined) this.underwaterActive = params.underwaterActive;
  }

  public resetWindow(): void {
    this.writeIdx = 0;
    this.sampleCount = 0;
    this.lastFrameTimestamp = 0;
  }

  public getSnapshot(): PerformanceTelemetrySnapshot {
    const n = this.sampleCount;
    if (n === 0) {
      return {
        fps: 0,
        avgFrameMs: 0,
        p95FrameMs: 0,
        maxSpikeMs: 0,
        longFramesCount: 0,
        cpuUpdateMs: 0,
        animCpuMs: 0,
        renderPassMs: 0,
        simStepMs: Number(this.simStepMs.toFixed(2)),
        simRateHz: this.simRateHz,
        activeWildlings: this.activeWildlings,
        activeHomies: this.activeHomies,
        visibleActors: this.visibleActors,
        activeParticles: this.activeParticles,
        nearbyWildlings: this.nearbyWildlings,
        distantWildlings: this.distantWildlings,
        remoteWildlings: this.remoteWildlings,
        activeAnimations: this.activeAnimations,
        drawCalls: this.drawCalls,
        triangles: this.triangles,
        renderScale: Number(this.renderScale.toFixed(2)),
        adaptiveQualityState: this.adaptiveQualityState,
        graphicsPreset: this.graphicsPreset,
        rendererLabel: this.rendererLabel,
        isSoftwareWebGL: this.isSoftwareWebGL,
        jsHeapMb: readJsHeapMb(),
        totalFramesSampled: this.totalFrames,
        altitudeKm: this.altitudeKm,
        scaleTier: this.scaleTier,
        overlayMode: this.overlayMode,
        cutawayActive: this.cutawayActive,
        underwaterActive: this.underwaterActive,
      };
    }

    let sumFrame = 0;
    let sumCpu = 0;
    let sumAnim = 0;
    let sumRender = 0;
    let maxSpike = 0;
    let longFrames = 0;

    for (let i = 0; i < n; i++) {
      const f = this.frameIntervals[i];
      this.sortedScratch[i] = f;
      sumFrame += f;
      sumCpu += this.cpuSamples[i];
      sumAnim += this.animSamples[i];
      sumRender += this.renderSamples[i];
      if (f > maxSpike) maxSpike = f;
      if (f > 50) longFrames += 1;
    }

    // Insertion sort on small fixed slice [0..n) to avoid Array allocation
    for (let i = 1; i < n; i++) {
      const key = this.sortedScratch[i];
      let j = i - 1;
      while (j >= 0 && this.sortedScratch[j] > key) {
        this.sortedScratch[j + 1] = this.sortedScratch[j];
        j -= 1;
      }
      this.sortedScratch[j + 1] = key;
    }

    const avgFrameMs = sumFrame / n;
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    const p95FrameMs = this.sortedScratch[p95Idx];
    const fps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;

    return {
      fps: Number(fps.toFixed(1)),
      avgFrameMs: Number(avgFrameMs.toFixed(1)),
      p95FrameMs: Number(p95FrameMs.toFixed(1)),
      maxSpikeMs: Number(maxSpike.toFixed(1)),
      longFramesCount: longFrames,
      cpuUpdateMs: Number((sumCpu / n).toFixed(2)),
      animCpuMs: Number((sumAnim / n).toFixed(2)),
      renderPassMs: Number((sumRender / n).toFixed(2)),
      simStepMs: Number(this.simStepMs.toFixed(2)),
      simRateHz: this.simRateHz,
      activeWildlings: this.activeWildlings,
      activeHomies: this.activeHomies,
      visibleActors: this.visibleActors,
      activeParticles: this.activeParticles,
      nearbyWildlings: this.nearbyWildlings,
      distantWildlings: this.distantWildlings,
      remoteWildlings: this.remoteWildlings,
      activeAnimations: this.activeAnimations,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      renderScale: Number(this.renderScale.toFixed(2)),
      adaptiveQualityState: this.adaptiveQualityState,
      graphicsPreset: this.graphicsPreset,
      rendererLabel: this.rendererLabel,
      isSoftwareWebGL: this.isSoftwareWebGL,
      jsHeapMb: readJsHeapMb(),
      totalFramesSampled: this.totalFrames,
      altitudeKm: this.altitudeKm,
      scaleTier: this.scaleTier,
      overlayMode: this.overlayMode,
      cutawayActive: this.cutawayActive,
      underwaterActive: this.underwaterActive,
    };
  }
}

function readJsHeapMb(): number | null {
  if (typeof performance === 'undefined') return null;
  const perf = performance as Performance & {
    memory?: { usedJSHeapSize?: number };
  };
  if (!perf.memory || typeof perf.memory.usedJSHeapSize !== 'number') {
    return null;
  }
  return Math.round(perf.memory.usedJSHeapSize / 1048576);
}
