import React from 'react';
import { Clock, Crown, Hammer, HeartPulse, Coins, Sparkles, X } from 'lucide-react';
import type { OfflineProgressSummary } from '../types/livingUniverse';

interface OfflineProgressModalProps {
  summary: OfflineProgressSummary;
  onClose: () => void;
}

function formatRealElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ${seconds % 60}s`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

export const OfflineProgressModal: React.FC<OfflineProgressModalProps> = ({
  summary,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-progress-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl max-h-[88vh] overflow-y-auto mv-scroll rounded-2xl border border-sky-400/45 bg-[#091426] p-5 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl border border-sky-400/40 bg-sky-500/15 p-2">
              <Clock className="h-5 w-5 text-sky-300" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-sky-300">
                While You Were Away
              </p>
              <h2 id="offline-progress-title" className="text-lg font-semibold text-white">
                Offline World Progression Summary
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Offline Summary"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Elapsed Time & Calendar Range */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
            <span>
              Real time away:{' '}
              <strong className="font-mono-data text-white tabular-nums">
                {formatRealElapsed(summary.realSecondsElapsed)}
              </strong>{' '}
              at{' '}
              <strong className="font-mono-data text-sky-300">{summary.savedSpeed}×</strong> speed
            </span>
            <span className="font-mono-data text-emerald-300 tabular-nums">
              +{summary.simDaysSimulated} days ({summary.simYearsSimulated} yrs)
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 font-mono-data text-[11px] text-slate-400">
            <span>{summary.startDate.formatted}</span>
            <span aria-hidden="true">→</span>
            <span className="text-white">{summary.endDate.formatted}</span>
          </div>
          {summary.cappedBySafetyLimit && (
            <p className="mt-2 text-[11px] text-amber-300">
              Capped at the mobile-safe catch-up window (12 in-game years per resume) to preserve device responsiveness.
            </p>
          )}
        </div>

        {/* Core Outcomes */}
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
              <HeartPulse className="h-3 w-3 text-emerald-400" /> Life Cycle
            </div>
            <div className="mt-1 font-mono-data text-sm font-semibold text-white tabular-nums">
              +{summary.birthsCount} / -{summary.deathsCount}
            </div>
            <div className="text-[10px] text-slate-400">Births / Passed</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
              <Hammer className="h-3 w-3 text-amber-400" /> Completed
            </div>
            <div className="mt-1 font-mono-data text-sm font-semibold text-white tabular-nums">
              {summary.constructionsCompleted}
            </div>
            <div className="text-[10px] text-slate-400">Structures built</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
              <Coins className="h-3 w-3 text-sky-400" /> Taxes Collected
            </div>
            <div className="mt-1 font-mono-data text-sm font-semibold text-white tabular-nums">
              {summary.taxesCollectedCurrency.toFixed(1)}
            </div>
            <div className="text-[10px] text-slate-400">Currency levy</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
              <Crown className="h-3 w-3 text-amber-300" /> Treasury Delta
            </div>
            <div
              className={`mt-1 font-mono-data text-sm font-semibold tabular-nums ${
                summary.treasuryDeltaCurrency >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {summary.treasuryDeltaCurrency >= 0 ? '+' : ''}
              {summary.treasuryDeltaCurrency.toFixed(1)}
            </div>
            <div className="text-[10px] text-slate-400">Net royal reserve</div>
          </div>
        </div>

        {/* Succession Events */}
        {summary.successionEvents.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-950/25 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
              <Crown className="h-3.5 w-3.5" /> Royal Dynasty Succession
            </div>
            <ul className="mt-1.5 space-y-1 text-xs text-amber-100/90">
              {summary.successionEvents.map((ev, idx) => (
                <li key={idx}>{ev}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Chronicle Highlights */}
        {summary.notableHighlights.length > 0 && (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Sparkles className="h-3.5 w-3.5 text-sky-300" /> Notable Chronicle Events
            </div>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-300">
              {summary.notableHighlights.map((item, idx) => (
                <li key={idx} className="truncate">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-sky-300 px-5 text-sm font-semibold text-slate-950 hover:bg-sky-200 cursor-pointer"
          >
            Return to World
          </button>
        </div>
      </div>
    </div>
  );
};
