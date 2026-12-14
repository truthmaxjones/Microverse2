import React from 'react';
import { Activity, X } from 'lucide-react';
import type { PerformanceTelemetrySnapshot } from '../systems/performanceMonitor';

interface PerformanceDiagnosticsOverlayProps {
  snapshot: PerformanceTelemetrySnapshot | null;
  onClose: () => void;
}

export const PerformanceDiagnosticsOverlay: React.FC<PerformanceDiagnosticsOverlayProps> = ({
  snapshot,
  onClose,
}) => {
  if (!snapshot) return null;

  const fpsTone =
    snapshot.fps >= 50
      ? 'text-emerald-300'
      : snapshot.fps >= 28
        ? 'text-amber-300'
        : 'text-rose-300';

  return (
    <aside
      data-testid="perf-diagnostics-overlay"
      aria-label="Developer Performance Diagnostics"
      className="pointer-events-auto fixed bottom-16 right-3 z-20 w-[284px] rounded-xl border border-slate-700/80 bg-slate-950/92 p-3 font-mono text-[11px] text-slate-200 shadow-2xl"
    >
      <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
        <div className="flex items-center gap-1.5 font-sans text-[11px] font-semibold tracking-wide text-sky-300 uppercase">
          <Activity className="h-3.5 w-3.5" />
          Perf Diagnostics
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
            {snapshot.graphicsPreset} · {snapshot.renderScale.toFixed(2)}x
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Performance Diagnostics"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        <div className="flex justify-between">
          <span className="text-slate-400">FPS</span>
          <span className={`font-semibold ${fpsTone}`}>{snapshot.fps.toFixed(1)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Avg ms</span>
          <span>{snapshot.avgFrameMs.toFixed(1)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">P95 ms</span>
          <span>{snapshot.p95FrameMs.toFixed(1)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Max ms</span>
          <span>{snapshot.maxSpikeMs.toFixed(1)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Sim ms</span>
          <span>{snapshot.simStepMs.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Anim ms</span>
          <span>{snapshot.animCpuMs.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">CPU/GPU</span>
          <span>
            {snapshot.cpuUpdateMs.toFixed(1)}/{snapshot.renderPassMs.toFixed(1)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Long &gt;50</span>
          <span>{snapshot.longFramesCount}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Draws</span>
          <span className="text-emerald-300">{snapshot.drawCalls}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Tris</span>
          <span>{(snapshot.triangles / 1000).toFixed(1)}k</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Vis/Act</span>
          <span>
            {snapshot.visibleActors}/{snapshot.activeWildlings + snapshot.activeHomies}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Anim LOD</span>
          <span>{snapshot.activeAnimations}</span>
        </div>
      </div>

      <div className="mt-2 border-t border-slate-800 pt-1.5 text-[10px] text-slate-400">
        <div className="flex justify-between">
          <span>Wild / Homie / Ptcl</span>
          <span className="text-slate-200">
            {snapshot.activeWildlings} / {snapshot.activeHomies} / {snapshot.activeParticles}
          </span>
        </div>
        <div className="mt-0.5 flex justify-between">
          <span>Sim LOD N/D/R</span>
          <span className="text-slate-200">
            {snapshot.nearbyWildlings}/{snapshot.distantWildlings}/{snapshot.remoteWildlings} · {snapshot.adaptiveQualityState}
          </span>
        </div>
        <div className="mt-0.5 flex justify-between">
          <span>Scale / Alt</span>
          <span className="text-sky-300 uppercase">
            {snapshot.scaleTier} ·{' '}
            {snapshot.underwaterActive
              ? `${Math.round(Math.abs(snapshot.altitudeKm) * 1000)}m`
              : `${snapshot.altitudeKm.toLocaleString()} km`}
          </span>
        </div>
        <div className="mt-0.5 flex justify-between">
          <span>JS Heap</span>
          <span className="text-slate-200">
            {snapshot.jsHeapMb !== null ? `${snapshot.jsHeapMb.toFixed(1)} MB` : 'Unavailable'}
          </span>
        </div>
        <div className="mt-1 truncate text-[9px] text-slate-500" title={snapshot.rendererLabel}>
          {snapshot.isSoftwareWebGL ? 'SW WebGL · ' : 'GPU · '}
          {snapshot.rendererLabel}
        </div>
      </div>
    </aside>
  );
};
