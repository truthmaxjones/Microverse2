import React, { useMemo, useState } from 'react';
import { Compass, Dna, FlaskConical, Shield, Snowflake, Users } from 'lucide-react';
import type { GeoCoordinates } from '../types/game';
import type { FunctionalSpeciesId, LivingUniverseState } from '../types/livingUniverse';
import { formatCoordinates } from '../procedural/planetGenerator';

interface GenealogyPanelProps {
  state: LivingUniverseState;
  onFocusCoordinates: (coords: GeoCoordinates, label: string, distance?: number) => void;
  onSelectHomie: (homieId: string) => void;
  onStudySpeciesCompatibility: (speciesId: FunctionalSpeciesId) => void;
}

const COMPAT_BADGE: Record<string, string> = {
  fully_compatible: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  compatible_with_limitations: 'bg-teal-500/20 text-teal-200 border-teal-400/40',
  rare_limited: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  incompatible: 'bg-rose-500/15 text-rose-200 border-rose-400/35',
  unknown_pending_discovery: 'bg-slate-700/60 text-slate-300 border-slate-500/40',
};

export const GenealogyPanel: React.FC<GenealogyPanelProps> = ({
  state,
  onFocusCoordinates,
  onSelectHomie,
  onStudySpeciesCompatibility,
}) => {
  const archive = state.genealogyArchive;
  const regions = state.regionalCommunities ?? [];
  const matrix = state.hybridCompatibilityMatrix ?? [];
  const [selectedBloodlineId, setSelectedBloodlineId] = useState<string>('all');

  const individuals = useMemo(() => {
    if (!archive?.individuals) return [];
    const list = Object.values(archive.individuals);
    const filtered =
      selectedBloodlineId === 'all'
        ? list
        : list.filter((ind) => ind.bloodlineId === selectedBloodlineId);
    return filtered.sort((a, b) => a.generation - b.generation || a.id.localeCompare(b.id));
  }, [archive, selectedBloodlineId]);

  const livingCount = state.homies.length;
  const maleCount = state.homies.filter((h) => h.sex === 'male').length;
  const femaleCount = state.homies.filter((h) => h.sex === 'female').length;
  const coldAdaptedCount = state.homies.filter((h) => h.phenotype?.coldAdapted).length;

  return (
    <div className="space-y-4">
      {/* Top Living Population Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Living Homies</div>
          <div className="mt-0.5 text-lg font-bold text-white">{livingCount}</div>
          <div className="text-[10px] text-slate-400">
            {maleCount}M / {femaleCount}F · Gen {archive?.maxGeneration ?? 1}
          </div>
        </div>
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-sky-300 flex items-center gap-1">
            <Snowflake className="w-3 h-3" /> Cold-Adapted
          </div>
          <div className="mt-0.5 text-lg font-bold text-sky-100">{coldAdaptedCount}</div>
          <div className="text-[10px] text-sky-200/70">Active cold lineages</div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-emerald-300">Archive Records</div>
          <div className="mt-0.5 text-lg font-bold text-emerald-100">
            {archive ? Object.keys(archive.individuals).length : livingCount}
          </div>
          <div className="text-[10px] text-emerald-200/70">
            {archive?.totalBirths ?? 0} births · {archive?.totalDeaths ?? 0} passed
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/25 p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-amber-300">Founding Regions</div>
          <div className="mt-0.5 text-lg font-bold text-amber-100">{regions.length}</div>
          <div className="text-[10px] text-amber-200/70">
            {archive?.totalHybridBirths ?? 0} documented hybrids
          </div>
        </div>
      </div>

      {/* Regional Communities & Transport Landings */}
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-sky-400" /> Regional Founding Communities ({regions.length})
          </h4>
          <span className="text-[10px] text-slate-400">Deterministic seed landings</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {regions.map((reg) => (
            <div
              key={reg.id}
              className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-2.5 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">{reg.name}</span>
                  {reg.coldClimate && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/30 shrink-0">
                      Cold Region
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {formatCoordinates(reg.coords)} · {reg.temperatureC}°C · {reg.memberIds.length} living
                </div>
                <div className="text-[10px] text-slate-300 mt-1">{reg.specialization}</div>
                <div className="text-[10px] text-slate-400 mt-1 italic">
                  {reg.transportArrival.vehicleName}: {reg.transportArrival.history}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onFocusCoordinates(reg.coords, reg.name, 4.1)}
                className="self-start px-2.5 py-1 rounded-md border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-[11px] font-medium text-sky-200 cursor-pointer"
              >
                Fly to Region
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Founder Bloodlines & Permanent World Genealogy Tree */}
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-400" /> World Genealogy Archive &amp; Bloodlines
          </h4>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setSelectedBloodlineId('all')}
              className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer ${
                selectedBloodlineId === 'all'
                  ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100'
                  : 'bg-slate-800/70 border-slate-700 text-slate-300'
              }`}
            >
              All ({archive?.bloodlines.length ?? 0})
            </button>
            {(archive?.bloodlines ?? []).map((bl) => (
              <button
                key={bl.id}
                type="button"
                onClick={() => setSelectedBloodlineId(bl.id)}
                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer ${
                  selectedBloodlineId === bl.id
                    ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300'
                }`}
              >
                {bl.name.replace(' Lineage', '')} ({bl.livingCount})
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1 mv-scroll">
          {individuals.map((rec) => {
            const parentNames = rec.parentIds
              .map((pid) => archive?.individuals[pid]?.name ?? pid)
              .join(' + ');
            const partnerNames = rec.partnerIds
              .map((pid) => archive?.individuals[pid]?.name ?? pid)
              .join(', ');
            const isLiving = state.homies.some((h) => h.id === rec.id);
            return (
              <div
                key={rec.id}
                className={`rounded-lg border p-2 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  rec.alive
                    ? 'border-slate-700/70 bg-slate-950/65'
                    : 'border-slate-800 bg-slate-950/40 opacity-75'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-white">{rec.name}</span>
                    <span className="font-mono text-[10px] text-slate-400">{rec.id}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
                      Gen {rec.generation} · {rec.sex === 'male' ? '♂' : '♀'}
                    </span>
                    {rec.founderRole === 'royal_founder_player' || rec.founderRole === 'royal_founder_spouse' ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 border border-amber-400/50">
                        {rec.royalTitle ?? 'Royal Founder'}
                      </span>
                    ) : rec.isRoyalLine ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/35">
                        {rec.royalTitle ?? 'Royal Line'}
                      </span>
                    ) : rec.founderRole === 'special_origin_male' ||
                      rec.founderRole === 'special_origin_female' ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                        Primary Origin Founder
                      </span>
                    ) : rec.founderRole.startsWith('regional_founder') ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-200 border border-emerald-400/30">
                        Regional Founder
                      </span>
                    ) : null}
                    {rec.coldAdapted && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200">
                        Cold-Adapted
                      </span>
                    )}
                    {rec.ancestryKind === 'homie_wildling_hybrid' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-400/35">
                        Hybrid ({rec.hybridSpeciesId})
                      </span>
                    )}
                    {!rec.alive && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        Passed {rec.deathDate ? rec.deathDate.formatted : `Day ${rec.deathDay}`}
                        {typeof rec.ageAtDeathYears === 'number' ? ` · Age ${rec.ageAtDeathYears.toFixed(1)}y` : ''}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Born: {rec.birthDate ? rec.birthDate.formatted : `Day ${rec.birthDay}`} · Parents: {parentNames || 'Original Founder'} · Partner: {partnerNames || 'None'} · Children: {rec.childIds.length}
                  </div>
                  {!rec.alive && (rec.causeOfDeath || rec.inheritanceSummary) && (
                    <div className="text-[10px] text-slate-300 space-y-0.5">
                      {rec.causeOfDeath && (
                        <div>
                          Cause: {rec.causeOfDeath}
                          {typeof rec.lifetimeEarnings === 'number'
                            ? ` · Earned ${Math.round(rec.lifetimeEarnings)} · Taxes ${Math.round(rec.lifetimeTaxesPaid ?? 0)} · Final Net Worth ${Math.round(rec.finalNetWorth ?? 0)}`
                            : ''}
                        </div>
                      )}
                      {rec.inheritanceSummary && (
                        <div className="text-emerald-300/90">{rec.inheritanceSummary}</div>
                      )}
                    </div>
                  )}
                  {rec.mutationNotes.length > 0 && (
                    <div className="text-[10px] text-fuchsia-300/90">
                      Mutations: {rec.mutationNotes.join('; ')}
                    </div>
                  )}
                </div>
                {isLiving && (
                  <button
                    type="button"
                    onClick={() => onSelectHomie(rec.id)}
                    className="self-start sm:self-center px-2.5 py-1 rounded border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-[10px] font-medium text-emerald-200 shrink-0 cursor-pointer"
                  >
                    Inspect Individual
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Homie-Wildling Hybrid Compatibility Matrix */}
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Dna className="w-3.5 h-3.5 text-teal-400" /> Homie–Wildling Biological Compatibility
          </h4>
          <span className="text-[10px] text-slate-400 flex items-center gap-1">
            <Shield className="w-3 h-3" /> Biologically constrained
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {matrix.map((entry) => (
            <div
              key={entry.speciesId}
              className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  {entry.speciesName}{' '}
                  <span className="text-[10px] font-normal text-slate-400">({entry.taxonomicClass})</span>
                </span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded border ${
                    COMPAT_BADGE[entry.compatibility] ?? 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {entry.knownToHomies ? entry.compatibility.replace(/_/g, ' ') : 'unstudied'}
                </span>
              </div>
              <p className="text-[10px] text-slate-300 leading-relaxed">
                {entry.knownToHomies
                  ? entry.biologicalRationale
                  : 'Pending Homie field biology study to document genetic compatibility and reproductive barriers.'}
              </p>
              {entry.knownToHomies && entry.compatibility !== 'incompatible' && (
                <div className="text-[10px] text-amber-200/90">
                  Limits: {entry.fertilityImpact}
                </div>
              )}
              {!entry.knownToHomies && (
                <button
                  type="button"
                  onClick={() => onStudySpeciesCompatibility(entry.speciesId)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-teal-400/40 bg-teal-500/15 hover:bg-teal-500/25 text-[10px] font-medium text-teal-200 cursor-pointer"
                >
                  <FlaskConical className="w-3 h-3" /> Conduct Biological Study
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
