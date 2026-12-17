import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Crown,
  Hammer,
  Scale,
  ScrollText,
  ShieldAlert,
  TrendingDown,
  Users,
} from 'lucide-react';
import type { GeoCoordinates } from '../types/game';
import type {
  DirectOrderKind,
  LivingUniverseState,
  ResourceItemKey,
  TaxCategoryId,
} from '../types/livingUniverse';
import {
  ALL_TAX_CATEGORIES,
  computeAverageEffectiveTaxRate,
  getEffectiveTaxRatePct,
} from '../simulation/royalDynasty';
import { RESOURCE_LABELS } from '../simulation/homieEconomy';
import { formatLifeStageLabel } from '../simulation/homieGenetics';

interface KingdomPanelProps {
  state: LivingUniverseState;
  selectedRegionCoords?: GeoCoordinates | null;
  onSelectHomie: (homieId: string) => void;
  onFocusCoordinates?: (coords: GeoCoordinates, label: string, distance?: number) => void;
  onSetGlobalTaxRate: (ratePct: number) => void;
  onSetCategoryTaxOverride: (category: TaxCategoryId, ratePct: number | null) => void;
  onToggleRoyalLaw: (lawId: string) => void;
  onSpendRoyalTreasury: (
    purpose: 'construction_support' | 'community_aid' | 'public_project',
    amount: number,
    projectId?: string,
  ) => void;
  onToggleSovereignControl?: (mode: 'autonomous' | 'direct') => void;
  onIssueSovereignOrder?: (
    kind: DirectOrderKind,
    options?: { targetCoords?: GeoCoordinates; targetResource?: ResourceItemKey },
  ) => void;
}

const TAX_PRESETS = [1, 5, 10, 25, 50, 75, 99, 100];

const REBELLION_LABEL: Record<string, { label: string; color: string }> = {
  calm: { label: 'Calm & Cooperative', color: 'text-emerald-300 border-emerald-500/35 bg-emerald-950/30' },
  grumbling: { label: 'Tax Grumbling', color: 'text-sky-300 border-sky-500/35 bg-sky-950/30' },
  protests: { label: 'Public Protests', color: 'text-amber-300 border-amber-500/40 bg-amber-950/30' },
  tax_strike: { label: 'Tax Strike & Evasion', color: 'text-orange-300 border-orange-500/45 bg-orange-950/35' },
  open_rebellion: { label: 'Open Rebellion', color: 'text-rose-300 border-rose-500/50 bg-rose-950/40' },
  overthrown: { label: 'Tax Authority Overthrown', color: 'text-rose-200 border-rose-400/70 bg-rose-950/70' },
};

export const KingdomPanel: React.FC<KingdomPanelProps> = ({
  state,
  selectedRegionCoords,
  onSelectHomie,
  onFocusCoordinates,
  onSetGlobalTaxRate,
  onSetCategoryTaxOverride,
  onToggleRoyalLaw,
  onSpendRoyalTreasury,
  onToggleSovereignControl,
  onIssueSovereignOrder,
}) => {
  const dynasty = state.royalDynasty;
  const treasury = state.royalTreasury;
  const taxPolicy = state.taxPolicy;
  const sentiment = state.kingdomSentiment;
  const archive = state.genealogyArchive;
  const playerControl = state.playerControl;
  const clans = state.clans ?? [];

  const activeProjects = (state.constructionProjects ?? []).filter((p) => p.stage !== 'completed');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(activeProjects[0]?.id ?? '');

  const currentRuler = dynasty?.currentRulerId
    ? state.homies.find((h) => h.id === dynasty.currentRulerId) ?? null
    : null;
  const currentConsort = dynasty?.currentConsortId
    ? state.homies.find((h) => h.id === dynasty.currentConsortId) ?? null
    : null;
  const avgTax = taxPolicy ? computeAverageEffectiveTaxRate(taxPolicy) : 10;
  const riskMeta = REBELLION_LABEL[sentiment?.rebellionRisk ?? 'calm'] ?? REBELLION_LABEL.calm;

  return (
    <div className="space-y-4">
      {/* Sovereign & Dynasty Header */}
      <div className="rounded-xl border border-amber-400/35 bg-[#121626]/90 p-3.5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-300">
              <Crown className="h-3.5 w-3.5" />
              <span>{dynasty?.dynastyName ?? 'Community Stewardship'}</span>
            </div>
            <h3 className="mt-0.5 text-base font-bold text-white">
              {dynasty?.kingdomName ?? `${state.settlement.name} Commonwealth`}
            </h3>
            <p className="text-[11px] text-slate-400">
              {dynasty
                ? dynasty.inInterregnum
                  ? 'Honest Interregnum — no living biological royal descendant holds the crown.'
                  : `Legitimate Biological Primogeniture · Founded Year ${dynasty.foundedYear}`
                : 'Migrated pre-v8 world preserved without adding synthetic royalty; taxation & treasury remain active.'}
            </p>
          </div>
          <div className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${riskMeta.color}`}>
            {riskMeta.label}
          </div>
        </div>

        {/* Ruler & Consort Cards */}
        {dynasty && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-700/80 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-amber-300">
                Current Sovereign
              </div>
              {currentRuler ? (
                <div className="mt-1 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {currentRuler.royalTitle ?? dynasty.currentRulerTitle} {currentRuler.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-data tabular-nums">
                      Age {currentRuler.ageYears.toFixed(1)}y · {formatLifeStageLabel(currentRuler.lifeStage ?? 'adult')} · Gen {currentRuler.familyFoundation?.generation ?? 1}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Net Worth {Math.round(currentRuler.economicProfile?.netWorth ?? 0)} · Children {currentRuler.childIds?.length ?? 0}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectHomie(currentRuler.id)}
                    className="shrink-0 rounded border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Inspect
                  </button>
                </div>
              ) : (
                <div className="mt-1 text-xs text-amber-200/90">
                  {dynasty.interregnumNote ?? 'Throne currently vacant (Interregnum).'}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-700/80 bg-slate-950/70 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-sky-300">
                Royal Consort
              </div>
              {currentConsort ? (
                <div className="mt-1 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {currentConsort.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-data tabular-nums">
                      Age {currentConsort.ageYears.toFixed(1)}y · {formatLifeStageLabel(currentConsort.lifeStage ?? 'adult')} · {currentConsort.specialty}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Autonomous · Net Worth {Math.round(currentConsort.economicProfile?.netWorth ?? 0)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectHomie(currentConsort.id)}
                    className="shrink-0 rounded border border-sky-400/45 bg-sky-500/15 px-2.5 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                  >
                    Inspect
                  </button>
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-400">No living Royal Consort</div>
              )}
            </div>
          </div>
        )}

        {/* Legitimate Succession Line & Reign History */}
        {dynasty && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                Legitimate Succession Line ({dynasty.heirLineIds.length})
              </div>
              {dynasty.heirLineIds.length > 0 ? (
                <ol className="mt-1.5 space-y-1">
                  {dynasty.heirLineIds.slice(0, 5).map((hid, idx) => {
                    const h = state.homies.find((item) => item.id === hid);
                    if (!h) return null;
                    return (
                      <li key={hid} className="flex items-center justify-between gap-2 text-slate-300">
                        <span>
                          {idx + 1}. <strong className="text-white">{h.name}</strong> ({h.sex === 'male' ? '♂' : '♀'}, Age {h.ageYears.toFixed(1)}y, Gen {h.familyFoundation?.generation ?? 2})
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectHomie(h.id)}
                          className="text-[10px] text-sky-300 hover:underline cursor-pointer"
                        >
                          View
                        </button>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="mt-1 text-slate-400">
                  No living biological royal descendants yet. Only true descendants of {dynasty.dynastyName} can inherit the throne.
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                <ScrollText className="h-3.5 w-3.5 text-amber-300" />
                Dynastic Reign Chronicle ({dynasty.rulerHistory.length})
              </div>
              <div className="mt-1.5 space-y-1 max-h-24 overflow-y-auto mv-scroll">
                {dynasty.rulerHistory.map((r, idx) => (
                  <div key={`${r.homieId}-${idx}`} className="text-[10px] text-slate-300">
                    <strong className="text-white">
                      {r.title} {r.name}
                    </strong>{' '}
                    (Gen {r.generation}) · Year {r.reignStartYear}
                    {r.reignEndYear !== null ? `–${r.reignEndYear} (${r.causeOfEnd ?? 'Ended'})` : '–Present'}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sovereign Direct Control / Autonomous AI Switch + Physical Orders */}
      {currentRuler && (
        <div
          data-testid="sovereign-control-card"
          className="rounded-xl border border-sky-400/35 bg-[#0b1628]/95 p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                Sovereign Control — {currentRuler.royalTitle ?? 'King'} {currentRuler.name}
              </div>
              <div className="text-[11px] text-slate-400">
                {playerControl?.mode === 'direct'
                  ? 'Direct Control Active — physical needs, aging & mortality remain 100% real.'
                  : 'Autonomous AI Active — sovereign makes independent survival, family & civic choices.'}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="sovereign-mode-autonomous"
                onClick={() => onToggleSovereignControl?.('autonomous')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  (playerControl?.mode ?? 'autonomous') === 'autonomous'
                    ? 'bg-emerald-300 text-slate-950 border-emerald-200'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                }`}
              >
                Autonomous AI
              </button>
              <button
                type="button"
                data-testid="sovereign-mode-direct"
                onClick={() => onToggleSovereignControl?.('direct')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  playerControl?.mode === 'direct'
                    ? 'bg-amber-300 text-slate-950 border-amber-200'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                }`}
              >
                Direct Control
              </button>
            </div>
          </div>

          {playerControl?.activeOrder && (
            <div className="rounded-lg border border-amber-400/35 bg-amber-950/25 px-2.5 py-1.5 text-xs text-amber-100 flex items-center justify-between gap-2">
              <span>
                Active Order: <strong>{playerControl.activeOrder.label}</strong> ({playerControl.activeOrder.statusNote})
              </span>
              <span className="font-mono-data text-amber-300">{playerControl.activeOrder.progressPct}%</span>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {selectedRegionCoords && (
              <button
                type="button"
                onClick={() =>
                  onIssueSovereignOrder?.('move_to', { targetCoords: selectedRegionCoords })
                }
                className="rounded-lg border border-sky-400/45 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1.5 font-medium text-sky-200 cursor-pointer"
              >
                Walk to Selected Point
              </button>
            )}
            <button
              type="button"
              onClick={() => onIssueSovereignOrder?.('gather', { targetResource: 'timber' })}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-400 px-2.5 py-1.5 text-slate-200 cursor-pointer"
            >
              Gather Timber
            </button>
            <button
              type="button"
              onClick={() => onIssueSovereignOrder?.('gather', { targetResource: 'food' })}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-400 px-2.5 py-1.5 text-slate-200 cursor-pointer"
            >
              Forage Food
            </button>
            <button
              type="button"
              onClick={() => onIssueSovereignOrder?.('store_stockpile')}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-400 px-2.5 py-1.5 text-slate-200 cursor-pointer"
            >
              Store in Stockpile
            </button>
            <button
              type="button"
              onClick={() => onIssueSovereignOrder?.('eat_drink')}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:border-sky-400 px-2.5 py-1.5 text-slate-200 cursor-pointer"
            >
              Eat &amp; Drink
            </button>
            <button
              type="button"
              onClick={() => onIssueSovereignOrder?.('rest')}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:border-sky-400 px-2.5 py-1.5 text-slate-200 cursor-pointer"
            >
              Rest at Hearth
            </button>
            <button
              type="button"
              onClick={() => onIssueSovereignOrder?.('socialize_teach')}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-400 px-2.5 py-1.5 text-slate-200 cursor-pointer"
            >
              Teach Clan
            </button>
            <button
              type="button"
              onClick={() => onIssueSovereignOrder?.('inspect_wildling')}
              className="rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-400 px-2.5 py-1.5 text-slate-200 cursor-pointer"
            >
              Observe Wildlife
            </button>
            {onFocusCoordinates && (
              <button
                type="button"
                onClick={() =>
                  onFocusCoordinates(currentRuler.coords, `${currentRuler.name}`, 3.4)
                }
                className="rounded-lg border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1.5 font-medium text-amber-200 cursor-pointer"
              >
                Locate {currentRuler.name}
              </button>
            )}
          </div>
          {currentRuler.carriedLoad && (
            <div className="text-[11px] font-mono-data text-emerald-300">
              Carrying: {currentRuler.carriedLoad.amount.toFixed(1)}{' '}
              {currentRuler.carriedLoad.resourceKey.replace(/_/g, ' ')}
            </div>
          )}
        </div>
      )}

      {/* Six Founding Clans Quick-Locate Bar */}
      {clans.length > 0 && onFocusCoordinates && (
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Locate All {clans.length} Founding Clans
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {clans.map((clan) => (
              <button
                key={clan.id}
                type="button"
                onClick={() => onFocusCoordinates(clan.homeCoords, clan.name, 4.0)}
                className="text-left rounded-lg border border-slate-800 bg-slate-950/70 hover:border-sky-400/60 px-2.5 py-1.5 text-[11px] cursor-pointer"
              >
                <div className="font-semibold text-white truncate flex items-center gap-1">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: clan.bannerColorHex }}
                  />
                  <span className="truncate">{clan.name}</span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono-data truncate">
                  {clan.livingCount} living · {clan.regionLabel}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Kingdom Sentiment & Economic Consequences */}
      {sentiment && (
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <TrendingDown className="h-3.5 w-3.5 text-sky-400" /> Public Loyalty &amp; Economic Impact
            </h4>
            <span className="font-mono-data text-[11px] text-amber-300 tabular-nums">
              Avg Effective Tax: {avgTax}%
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center font-mono-data tabular-nums">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-[10px] text-slate-400">Loyalty</div>
              <div className={`text-sm font-bold ${sentiment.loyaltyScore >= 60 ? 'text-emerald-300' : sentiment.loyaltyScore >= 30 ? 'text-amber-300' : 'text-rose-300'}`}>
                {sentiment.loyaltyScore}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-[10px] text-slate-400">Unrest</div>
              <div className={`text-sm font-bold ${sentiment.unrestScore <= 25 ? 'text-emerald-300' : sentiment.unrestScore <= 60 ? 'text-amber-300' : 'text-rose-300'}`}>
                {sentiment.unrestScore}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-[10px] text-slate-400">Productivity</div>
              <div className="text-sm font-bold text-white">
                {Math.round(sentiment.productivityMultiplier * 100)}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-[10px] text-slate-400">Trade Flow</div>
              <div className="text-sm font-bold text-white">
                {Math.round(sentiment.tradeActivityMultiplier * 100)}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2 col-span-2 sm:col-span-1">
              <div className="text-[10px] text-slate-400">Savings Drive</div>
              <div className="text-sm font-bold text-white">
                {Math.round(sentiment.savingsIncentiveMultiplier * 100)}%
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-300">{sentiment.recentConsequenceNote}</p>
          {sentiment.overthrown && (
            <div className="rounded-lg border border-rose-400/60 bg-rose-950/50 p-2.5 text-xs text-rose-200 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Royal tax collection is suspended due to citizen overthrow. Lower global taxation to 45% or below to restore constitutional governance.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Taxation Policy (1% - 100% Global + 8 Independent Categories) */}
      {taxPolicy && (
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 text-amber-400" /> Royal Taxation Policy (1%–100%)
            </h4>
            <span className="text-[10px] text-slate-400">
              Single-point flow taxation · Stored wealth is never double-taxed
            </span>
          </div>

          {/* Global Rate Slider & Quick Presets */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <label htmlFor="global-tax-slider" className="text-xs font-semibold text-white">
                Global Royal Tax Rate
              </label>
              <span className="font-mono-data text-base font-bold text-amber-300 tabular-nums">
                {taxPolicy.globalRatePct}%
              </span>
            </div>
            <input
              id="global-tax-slider"
              type="range"
              min={1}
              max={100}
              value={taxPolicy.globalRatePct}
              onChange={(e) => onSetGlobalTaxRate(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
            <div className="flex flex-wrap gap-1.5">
              {TAX_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => onSetGlobalTaxRate(pct)}
                  className={`px-2 py-1 rounded text-[11px] font-mono-data tabular-nums border cursor-pointer ${
                    taxPolicy.globalRatePct === pct
                      ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                      : pct >= 75
                        ? 'bg-rose-950/40 text-rose-200 border-rose-500/35 hover:border-rose-400'
                        : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-sky-400'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            {taxPolicy.globalRatePct >= 75 && (
              <div className="flex items-center gap-1.5 text-[11px] text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Extreme taxation ({taxPolicy.globalRatePct}%) severely reduces productivity, trade, and loyalty, risking tax strikes or rebellion.
                </span>
              </div>
            )}
          </div>

          {/* 8 Independent Tax Category Overrides */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">
              Independent Category Tax Overrides
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_TAX_CATEGORIES.map((cat) => {
                const effective = getEffectiveTaxRatePct(taxPolicy, cat.id);
                const hasOverride = typeof taxPolicy.categoryOverrides[cat.id] === 'number';
                return (
                  <div
                    key={cat.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/65 p-2 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-white truncate">
                        {cat.label}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono-data text-[11px] font-bold tabular-nums ${
                            hasOverride ? 'text-sky-300' : 'text-slate-300'
                          }`}
                        >
                          {effective}%
                        </span>
                        {hasOverride && (
                          <button
                            type="button"
                            onClick={() => onSetCategoryTaxOverride(cat.id, null)}
                            className="text-[10px] text-slate-400 hover:text-white underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      aria-label={`${cat.label} tax rate`}
                      type="range"
                      min={1}
                      max={100}
                      value={effective}
                      onChange={(e) => onSetCategoryTaxOverride(cat.id, Number(e.target.value))}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Separated Royal Treasury & Real Spending Actions */}
      {treasury && (
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5 text-emerald-400" /> Royal Treasury (Separate from Private Wealth)
            </h4>
            <span className="font-mono-data text-sm font-bold text-emerald-300 tabular-nums">
              {treasury.currency.toFixed(1)} {state.economy.currencyName}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-data tabular-nums">
            <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2">
              <div className="text-[10px] text-slate-400">Tax Currency Collected</div>
              <div className="text-white font-semibold">{treasury.totalTaxCurrencyCollected.toFixed(1)}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2">
              <div className="text-[10px] text-slate-400">Tax Resources Collected</div>
              <div className="text-white font-semibold">{treasury.totalTaxResourcesCollected.toFixed(1)}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2">
              <div className="text-[10px] text-slate-400">Total Spent</div>
              <div className="text-white font-semibold">{treasury.totalSpentCurrency.toFixed(1)}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2">
              <div className="text-[10px] text-slate-400">Royal Bloodline Living</div>
              <div className="text-white font-semibold">
                {archive?.bloodlines.find((b) => b.id === dynasty?.royalBloodlineId)?.livingCount ?? 0}
              </div>
            </div>
          </div>

          {/* Collected Resource Reserves */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
            {(Object.keys(treasury.resources) as ResourceItemKey[]).map((key) => (
              <div
                key={key}
                className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/55 px-2 py-1"
              >
                <span className="text-slate-400 truncate">{RESOURCE_LABELS[key]}</span>
                <span className="font-mono-data font-semibold text-slate-100 tabular-nums">
                  {(treasury.resources[key] ?? 0).toFixed(1)}
                </span>
              </div>
            ))}
          </div>

          {/* Real Royal Treasury Spending Controls */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-2">
            <div className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <Hammer className="h-3.5 w-3.5 text-amber-300" /> Spend Royal Treasury
            </div>
            {activeProjects.length > 0 && (
              <select
                aria-label="Target Construction Project for Treasury Support"
                value={selectedProjectId || activeProjects[0].id}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              >
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.stage.replace(/_/g, ' ')} · {p.regionName})
                  </option>
                ))}
              </select>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={treasury.currency < 45 || activeProjects.length === 0}
                onClick={() =>
                  onSpendRoyalTreasury(
                    'construction_support',
                    45,
                    selectedProjectId || activeProjects[0]?.id,
                  )
                }
                className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/30 disabled:opacity-40 cursor-pointer"
              >
                Fund Construction (45)
              </button>
              <button
                type="button"
                disabled={treasury.currency < 40}
                onClick={() => onSpendRoyalTreasury('community_aid', 40)}
                className="rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-40 cursor-pointer"
              >
                Household Relief Aid (40)
              </button>
              <button
                type="button"
                disabled={treasury.currency < 35}
                onClick={() => onSpendRoyalTreasury('public_project', 35)}
                className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/30 disabled:opacity-40 cursor-pointer"
              >
                Public Maintenance (35)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Royal Laws */}
      {taxPolicy && taxPolicy.laws.length > 0 && (
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" /> Royal Laws &amp; Decrees
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {taxPolicy.laws.map((law) => (
              <div
                key={law.id}
                className="rounded-lg border border-slate-800 bg-slate-950/65 p-2.5 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{law.name}</span>
                    <span
                      className={`text-[10px] font-mono-data ${
                        law.enacted ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {law.enacted ? 'Enacted' : 'Inactive'}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-400 leading-relaxed">{law.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleRoyalLaw(law.id)}
                  className={`self-start rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    law.enacted
                      ? 'border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                      : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  }`}
                >
                  {law.enacted ? 'Repeal Law' : 'Enact Law'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Tax Collection Ledger */}
      {treasury && treasury.taxLedger.length > 0 && (
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Audited Royal Tax Ledger (Latest {Math.min(14, treasury.taxLedger.length)})
          </h4>
          <div className="space-y-1 max-h-44 overflow-y-auto mv-scroll text-[10px] font-mono-data tabular-nums">
            {treasury.taxLedger.slice(0, 14).map((rec) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800/80 bg-slate-950/60 px-2 py-1"
              >
                <span className="text-slate-200">
                  Y{rec.simYear} D{rec.simDay} · {rec.homieName} ({rec.category.replace(/_/g, ' ')})
                </span>
                <span className="text-amber-300">
                  {rec.ratePct}% → +{rec.amountCollected} {rec.unit} (kept {rec.amountRemaining})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
