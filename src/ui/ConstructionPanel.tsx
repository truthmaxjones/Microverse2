import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Compass, Hammer, Layers, ShieldAlert, Wrench } from 'lucide-react';
import type { GeoCoordinates } from '../types/game';
import type {
  ConstructionBuildingKind,
  ConstructionStage,
  LivingUniverseState,
} from '../types/livingUniverse';
import { CONSTRUCTION_BLUEPRINTS, getCompletedConstructionBonuses } from '../simulation/livingConstruction';

interface ConstructionPanelProps {
  state: LivingUniverseState;
  onFocusCoordinates: (coords: GeoCoordinates, label: string, distance?: number) => void;
  onProposeConstruction: (kind: ConstructionBuildingKind, regionId: string) => void;
}

const STAGE_STYLES: Record<ConstructionStage, string> = {
  proposed: 'bg-slate-700/60 text-slate-200 border-slate-500/40',
  site_prep: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  gathering_materials: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  foundation: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
  framing: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40',
  finishing: 'bg-teal-500/20 text-teal-200 border-teal-400/40',
  completed: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  halted: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
};

const BUILDING_KINDS: ConstructionBuildingKind[] = [
  'shelter',
  'storage',
  'workshop',
  'farm',
  'water_works',
  'road',
  'bridge',
  'gathering_hall',
  'defense_wall',
  'logistics_depot',
];

export const ConstructionPanel: React.FC<ConstructionPanelProps> = ({
  state,
  onFocusCoordinates,
  onProposeConstruction,
}) => {
  const projects = state.constructionProjects ?? [];
  const regions = state.regionalCommunities ?? [];
  const underground = state.undergroundFoundation;
  const bonuses = getCompletedConstructionBonuses(projects);

  const [selectedKind, setSelectedKind] = useState<ConstructionBuildingKind>('shelter');
  const [selectedRegionId, setSelectedRegionId] = useState<string>(regions[0]?.id ?? 'reg-origin-01');

  const activeProjects = projects.filter((p) => p.stage !== 'completed');
  const completedProjects = projects.filter((p) => p.stage === 'completed');
  const selectedBp = CONSTRUCTION_BLUEPRINTS[selectedKind];

  return (
    <div className="space-y-4">
      {/* Summary & Functional Bonuses */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Active Sites</div>
          <div className="mt-0.5 text-lg font-bold text-white">{activeProjects.length}</div>
          <div className="text-[10px] text-slate-400">Real labor &amp; hauling</div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-emerald-300">Completed</div>
          <div className="mt-0.5 text-lg font-bold text-emerald-100">{completedProjects.length}</div>
          <div className="text-[10px] text-emerald-200/70">
            +{bonuses.housingCapacityBonus} housing · +{bonuses.storageCapacityBonus} storage
          </div>
        </div>
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/25 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-sky-300">Output Bonuses</div>
          <div className="mt-0.5 text-sm font-bold text-sky-100">
            +{bonuses.foodOutputBonus}% Food · +{bonuses.waterOutputBonus}% H₂O
          </div>
          <div className="text-[10px] text-sky-200/70">
            +{bonuses.craftSpeedBonus}% craft · +{bonuses.travelSpeedBonus}% travel
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/25 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-amber-300">Stockpiles</div>
          <div className="mt-0.5 text-xs font-semibold text-amber-100">
            Timber {Math.round(state.materials.find((m) => m.id === 'mat-timber')?.stockpile ?? 0)} · Clay{' '}
            {Math.round(state.materials.find((m) => m.id === 'mat-basalt-ceramic')?.stockpile ?? 0)}
          </div>
          <div className="text-[10px] text-amber-200/70">
            Ore {Math.round(state.materials.find((m) => m.id === 'mat-silicate-ore')?.stockpile ?? 0)} · Fiber{' '}
            {Math.round(state.materials.find((m) => m.id === 'mat-stalker-fiber')?.stockpile ?? 0)}
          </div>
        </div>
      </div>

      {/* Propose New Modular Building */}
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Hammer className="w-3.5 h-3.5 text-amber-400" /> Propose Living Construction Project
          </h4>
          <span className="text-[10px] text-slate-400">Requires materials &amp; crew</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            aria-label="Structure Type"
            value={selectedKind}
            onChange={(e) => setSelectedKind(e.target.value as ConstructionBuildingKind)}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-2 text-xs text-white"
          >
            {BUILDING_KINDS.map((k) => (
              <option key={k} value={k}>
                {CONSTRUCTION_BLUEPRINTS[k].defaultName}
              </option>
            ))}
          </select>
          <select
            aria-label="Target Region"
            value={selectedRegionId}
            onChange={(e) => setSelectedRegionId(e.target.value)}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-2 text-xs text-white"
          >
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onProposeConstruction(selectedKind, selectedRegionId)}
            className="px-3 py-2 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-xs font-semibold text-amber-100 cursor-pointer"
          >
            Survey &amp; Propose Site
          </button>
        </div>
        <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{selectedBp.purpose}</span>
          <span className="text-slate-400">
            Bill of Materials:{' '}
            {selectedBp.materials.map((m) => `${m.amount}× ${m.materialId.replace(/^mat-/, '')}`).join(', ')} ·{' '}
            {selectedBp.baseWorkHours}h base labor
          </span>
        </div>
      </div>

      {/* Active & Completed Construction Sites */}
      <div className="space-y-2.5">
        {projects.map((proj) => {
          const pct = Math.min(100, Math.round((proj.completedWorkHours / Math.max(1, proj.totalWorkHours)) * 100));
          const remainingHours = Math.max(0, Math.round((proj.totalWorkHours - proj.completedWorkHours) * 10) / 10);
          return (
            <div
              key={proj.id}
              className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-white">{proj.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${STAGE_STYLES[proj.stage]}`}>
                      {proj.stage.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[10px] text-slate-400">{proj.regionName}</span>
                    {proj.ownerName && (
                      <span className="text-[10px] text-amber-200/90 font-mono-data">
                        Owner: {proj.ownerName} ({proj.ownerType ?? 'community'})
                      </span>
                    )}
                    {(proj.treasuryFundedCurrency ?? 0) > 0 && (
                      <span className="text-[10px] text-emerald-300 font-mono-data">
                        Treasury +{Math.round(proj.treasuryFundedCurrency ?? 0)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">{proj.purpose}</p>
                  {proj.materialContributors && proj.materialContributors.length > 0 && (
                    <div className="text-[10px] text-sky-300/90 mt-0.5">
                      Homie Contributions:{' '}
                      {proj.materialContributors
                        .slice(-3)
                        .map((c) => `${c.homieName} (+${c.amount} ${c.materialId.replace(/^mat-/, '').replace(/-/g, ' ')})`)
                        .join(' · ')}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onFocusCoordinates(proj.coords, proj.name, 4.0)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-[10px] font-medium text-sky-200 cursor-pointer"
                >
                  <Compass className="w-3 h-3" /> Fly to Site
                </button>
              </div>

              {proj.haltReason && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-2.5 py-1.5 text-[11px] text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{proj.haltReason}</span>
                </div>
              )}

              {/* Progress Bar */}
              <div>
                <div className="flex justify-between text-[10px] text-slate-300">
                  <span>
                    Labor: {proj.completedWorkHours}h / {proj.totalWorkHours}h ({pct}%)
                  </span>
                  <span>
                    {proj.stage === 'completed'
                      ? `Durability ${Math.round(proj.durability)}%`
                      : `Est. remaining: ${remainingHours}h`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      proj.stage === 'completed'
                        ? 'bg-emerald-400'
                        : proj.stage === 'halted'
                          ? 'bg-rose-400'
                          : 'bg-sky-400'
                    }`}
                    style={{ width: `${proj.stage === 'completed' ? 100 : pct}%` }}
                  />
                </div>
              </div>

              {/* Materials Accounting */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {proj.materials.map((line) => (
                  <div
                    key={line.materialId}
                    className="rounded-md border border-slate-800 bg-slate-950/65 px-2 py-1.5 text-[10px]"
                  >
                    <div className="font-medium text-slate-200 truncate">{line.materialName}</div>
                    <div className="text-slate-400 mt-0.5">
                      Delivered {line.delivered}/{line.required} · Consumed {line.consumed}
                    </div>
                  </div>
                ))}
              </div>

              {/* Site Evaluation & Crew Roles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] text-slate-300">
                <div className="rounded-md border border-slate-800 bg-slate-950/50 p-2">
                  <div className="font-semibold text-slate-200 flex items-center gap-1">
                    <Wrench className="w-3 h-3 text-sky-400" /> Site Assessment
                  </div>
                  <div className="mt-0.5 text-slate-400">
                    Slope {proj.siteEvaluation.slopeDeg}° · Soil {proj.siteEvaluation.soilStability}% · Drainage{' '}
                    {proj.siteEvaluation.drainageScore}% · Exposure {proj.siteEvaluation.climateExposure}%
                  </div>
                </div>
                <div className="rounded-md border border-slate-800 bg-slate-950/50 p-2">
                  <div className="font-semibold text-slate-200 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Assigned Crew ({proj.assignedWorkers.length})
                  </div>
                  <div className="mt-0.5 text-slate-400">
                    {proj.assignedWorkers.length > 0
                      ? proj.assignedWorkers
                          .map((w) => `${w.homieName} (${w.role}, ${w.laborContributedHours}h)`)
                          .join(' · ')
                      : 'Awaiting regional worker assignment'}
                  </div>
                </div>
              </div>

              {proj.historyLog.length > 0 && (
                <div className="text-[10px] text-slate-400 border-t border-slate-800/80 pt-1.5">
                  Latest: Day {proj.historyLog[proj.historyLog.length - 1].day} —{' '}
                  {proj.historyLog[proj.historyLog.length - 1].actorName}:{' '}
                  {proj.historyLog[proj.historyLog.length - 1].event}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Honest Underground Construction Foundation Card */}
      {underground && (
        <div className="rounded-xl border border-slate-700/70 bg-slate-950/75 p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-400" /> Underground Construction Architecture
            </h4>
            <span className="text-[10px] px-2 py-0.5 rounded border border-indigo-400/40 bg-indigo-500/15 text-indigo-200 flex items-center gap-1">
              <ShieldAlert className="w-3 h-3" /> Prepared Architecture Only
            </span>
          </div>
          <p className="text-[11px] text-slate-400">{underground.summary}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {underground.excavationTaskContracts.map((c) => (
              <span
                key={c.taskType}
                className="text-[10px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300"
              >
                {c.taskType.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
