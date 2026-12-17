import React, { useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Cpu, Database, Package, X } from 'lucide-react';
import type { GraphicsPresetId } from '../types/game';
import type { LivingUniverseState } from '../types/livingUniverse';
import type { PerformanceTelemetrySnapshot } from '../systems/performanceMonitor';
import type { AutosaveIndicatorState } from './ExplorationHUD';
import { SAVE_SCHEMA_VERSION } from '../persistence/saveManager';
import { formatCalendarDate } from '../simulation/simulationClock';

type DiagTab = 'perf' | 'sim' | 'resources' | 'logs';

interface PerformanceDiagnosticsOverlayProps {
  visible?: boolean;
  snapshot: PerformanceTelemetrySnapshot | null;
  preset?: GraphicsPresetId;
  livingUniverse?: LivingUniverseState;
  autosaveStatus?: AutosaveIndicatorState;
  onClose: () => void;
}

export const PerformanceDiagnosticsOverlay: React.FC<PerformanceDiagnosticsOverlayProps> = ({
  visible = true,
  snapshot,
  preset,
  livingUniverse,
  autosaveStatus,
  onClose,
}) => {
  const [tab, setTab] = useState<DiagTab>('perf');

  // Zero overhead when closed or before first telemetry frame
  if (!visible || !snapshot) return null;
  const activePreset = preset ?? snapshot.graphicsPreset;

  const fpsColor =
    snapshot.fps >= 45
      ? 'text-emerald-300'
      : snapshot.fps >= 28
        ? 'text-amber-300'
        : 'text-rose-300';

  const livingHomies = livingUniverse?.homies.length ?? 0;
  const archiveCount = livingUniverse?.genealogyArchive
    ? Object.keys(livingUniverse.genealogyArchive.individuals).length
    : livingHomies;
  const deceasedHomies = Math.max(0, archiveCount - livingHomies);
  const wildlingsCount = livingUniverse?.wildlings.length ?? 0;
  const activeSpeciesCount = livingUniverse
    ? new Set(livingUniverse.wildlings.map((w) => w.speciesId)).size
    : 0;
  const clansCount = livingUniverse?.clans?.length ?? 0;
  const householdsCount = livingUniverse?.households?.length ?? 0;
  const activeJobsCount = (livingUniverse?.constructionProjects ?? []).filter(
    (p) => p.stage !== 'completed',
  ).length;
  const audit = livingUniverse?.resourceAudit;
  const stockpiles = livingUniverse?.physicalStockpiles ?? [];
  const totalStored = stockpiles.reduce((acc, s) => acc + s.quantity, 0);
  const totalCap = stockpiles.reduce((acc, s) => acc + s.capacity, 0);
  const learning = livingUniverse?.learningTelemetry;
  const simCal = livingUniverse
    ? formatCalendarDate(
        livingUniverse.simulationClock?.totalSimHours ??
          (Math.max(1, livingUniverse.environment.simDay) - 1) * 24 +
            livingUniverse.environment.simHour,
      )
    : null;

  const jsHeapMb =
    typeof performance !== 'undefined' &&
    'memory' in performance &&
    (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
      ? Math.round(
          ((performance as unknown as { memory: { usedJSHeapSize: number } }).memory
            .usedJSHeapSize /
            (1024 * 1024)) *
            10,
        ) / 10
      : null;

  return (
    <div
      role="status"
      aria-label="Developer Diagnostics Panel"
      data-testid="dev-diagnostics-panel"
      className="fixed top-20 left-3 z-40 pointer-events-auto w-[340px] max-w-[92vw] rounded-xl bg-[#07101f]/95 border border-sky-400/40 px-3 py-2.5 shadow-2xl text-[11px] font-mono-data text-slate-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
        <div className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-sky-300" />
          <span className="font-sans font-semibold text-xs text-white">Developer Diagnostics</span>
          <span className="text-[10px] text-slate-400 uppercase">v{SAVE_SCHEMA_VERSION}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Developer Diagnostics"
          className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Section Tabs */}
      <div className="mt-1.5 grid grid-cols-4 gap-1">
        {(
          [
            { id: 'perf', label: 'Perf' },
            { id: 'sim', label: 'Sim/AI' },
            { id: 'resources', label: 'Stock' },
            { id: 'logs', label: `Log (${livingUniverse?.diagnosticLog?.length ?? 0})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded py-1 text-[10px] border transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-sky-400/20 border-sky-400/60 text-sky-100 font-semibold'
                : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PERFORMANCE, RENDERER & SAVE HEALTH */}
      {tab === 'perf' && (
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
            <div className="text-slate-400">FPS / Frame</div>
            <div className={`text-right font-semibold ${fpsColor}`}>
              {snapshot.fps} ({snapshot.avgFrameMs.toFixed(1)} ms)
            </div>
            <div className="text-slate-400">Preset / Scale</div>
            <div className="text-right text-sky-300 uppercase">
              {activePreset} · {(snapshot.renderScale * 100).toFixed(0)}%
            </div>
            <div className="text-slate-400">Draw Calls</div>
            <div className="text-right text-white">{snapshot.drawCalls}</div>
            <div className="text-slate-400">Triangles</div>
            <div className="text-right text-white">{snapshot.triangles.toLocaleString()}</div>
            <div className="text-slate-400">Sim Step / Rate</div>
            <div className="text-right text-slate-300">
              {snapshot.simStepMs.toFixed(1)} ms · {snapshot.simRateHz} Hz
            </div>
            <div className="text-slate-400">JS Heap</div>
            <div className="text-right text-slate-300">
              {snapshot.jsHeapMb !== null
                ? `${snapshot.jsHeapMb} MB`
                : jsHeapMb !== null
                  ? `${jsHeapMb} MB`
                  : 'n/a'}
            </div>
            <div className="text-slate-400">Entities</div>
            <div className="text-right text-emerald-300">
              {livingHomies}H ({deceasedHomies}†) · {wildlingsCount}W ({activeSpeciesCount}sp)
            </div>
            <div className="text-slate-400">Clans / Homes</div>
            <div className="text-right text-amber-200">
              {clansCount} Clans · {householdsCount} HH
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between text-[10px]">
            <span className="text-slate-400 flex items-center gap-1">
              <Database className="w-3 h-3 text-sky-400" />
              Save Schema v{SAVE_SCHEMA_VERSION}
            </span>
            <span
              className={
                autosaveStatus?.status === 'error' ? 'text-rose-300' : 'text-emerald-300'
              }
            >
              {autosaveStatus?.status === 'saving'
                ? 'Saving…'
                : autosaveStatus?.status === 'error'
                  ? 'Error'
                  : autosaveStatus?.timeLabel
                    ? `OK ${autosaveStatus.timeLabel}`
                    : 'Ready'}
            </span>
          </div>
        </div>
      )}

      {/* TAB 2: SIMULATION, AI & LEARNING */}
      {tab === 'sim' && (
        <div className="mt-2 space-y-2 tabular-nums">
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <div className="text-slate-400">Sim Date</div>
            <div className="text-right text-emerald-300 truncate">{simCal?.formatted ?? '—'}</div>
            <div className="text-slate-400">Speed / Tick</div>
            <div className="text-right text-white">
              {livingUniverse?.paused ? 'PAUSED' : `${livingUniverse?.simulationClock?.speed ?? livingUniverse?.timeScale ?? 1}×`} · #
              {livingUniverse?.simTelemetry?.tickCount ?? 0}
            </div>
            <div className="text-slate-400">Sim Step CPU</div>
            <div className="text-right text-sky-300">
              {(livingUniverse?.simTelemetry?.lastStepCpuMs ?? 0).toFixed(2)} ms
            </div>
            <div className="text-slate-400">Control Mode</div>
            <div className="text-right text-amber-300 uppercase">
              {livingUniverse?.playerControl?.mode ?? 'autonomous'}
            </div>
            <div className="text-slate-400">AI Decisions</div>
            <div className="text-right text-white">{audit?.aiDecisionsLastTick ?? livingHomies}/tick</div>
            <div className="text-slate-400">Stuck / Failed</div>
            <div className="text-right text-slate-200">
              {audit?.stuckAgentCount ?? 0} stuck · {audit?.failedActionsCount ?? 0} refused
            </div>
            <div className="text-slate-400">Active Builds</div>
            <div className="text-right text-white">{activeJobsCount} jobs</div>
            <div className="text-slate-400">3-Layer Learn</div>
            <div className="text-right text-emerald-300">
              {learning?.personalBreakthroughsTotal ?? 0} exp · {learning?.socialTeachingSuccesses ?? 0} taught
            </div>
            <div className="text-slate-400">Wildlife Enc.</div>
            <div className="text-right text-sky-300">
              {livingUniverse?.homieWildlingEncounters?.length ?? 0} logged
            </div>
          </div>
          <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-400 flex items-center gap-1">
            <Cpu className="w-3 h-3 text-sky-400" />
            <span>
              LOD: {livingUniverse?.simTelemetry?.nearbyCount ?? 0} near ·{' '}
              {livingUniverse?.simTelemetry?.distantCount ?? 0} mid ·{' '}
              {livingUniverse?.simTelemetry?.remoteCount ?? 0} far
            </span>
          </div>
        </div>
      )}

      {/* TAB 3: PHYSICAL RESOURCES, CONSERVATION & SPOILAGE */}
      {tab === 'resources' && (
        <div className="mt-2 space-y-2 tabular-nums">
          <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/70 px-2 py-1">
            <span className="text-slate-300 flex items-center gap-1">
              <Package className="w-3 h-3 text-amber-300" /> Conservation Check
            </span>
            {audit?.conservationOk !== false ? (
              <span className="text-emerald-300 flex items-center gap-1 font-semibold">
                <CheckCircle2 className="w-3 h-3" /> OK
              </span>
            ) : (
              <span className="text-rose-300 flex items-center gap-1 font-semibold">
                <AlertTriangle className="w-3 h-3" /> {audit?.negativeClampFixes} clamped
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <div className="text-slate-400">Stockpiles</div>
            <div className="text-right text-white">
              {stockpiles.length} sites ({Math.round(totalStored)}/{Math.round(totalCap)})
            </div>
            <div className="text-slate-400">Created</div>
            <div className="text-right text-emerald-300">+{(audit?.totalCreated ?? 0).toFixed(1)}</div>
            <div className="text-slate-400">Transferred</div>
            <div className="text-right text-sky-300">{(audit?.totalTransferred ?? 0).toFixed(1)}</div>
            <div className="text-slate-400">Consumed</div>
            <div className="text-right text-slate-200">-{(audit?.totalConsumed ?? 0).toFixed(1)}</div>
            <div className="text-slate-400">Food Spoiled</div>
            <div className="text-right text-amber-300">-{(audit?.totalSpoiled ?? 0).toFixed(1)}</div>
          </div>
        </div>
      )}

      {/* TAB 4: STRUCTURED EVENT & ERROR LOG */}
      {tab === 'logs' && (
        <div className="mt-2 max-h-48 overflow-y-auto space-y-1 pr-0.5">
          {(livingUniverse?.diagnosticLog ?? []).slice(0, 24).map((entry) => (
            <div
              key={entry.id}
              className={`rounded border px-2 py-1 text-[10px] leading-snug ${
                entry.severity === 'error'
                  ? 'border-rose-500/40 bg-rose-950/35 text-rose-200'
                  : entry.severity === 'warn'
                    ? 'border-amber-500/35 bg-amber-950/30 text-amber-200'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300'
              }`}
            >
              <span className="text-slate-500">D{entry.simDay} [{entry.category}]</span>{' '}
              {entry.message}
            </div>
          ))}
          {(livingUniverse?.diagnosticLog?.length ?? 0) === 0 && (
            <div className="text-slate-500 text-center py-4">No diagnostic events yet.</div>
          )}
        </div>
      )}
    </div>
  );
};
