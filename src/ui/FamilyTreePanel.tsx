import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Crown,
  Dna,
  FlaskConical,
  GitBranch,
  Globe,
  Heart,
  MapPin,
  Search,
  Shield,
  Skull,
  Sparkles,
  Users,
} from 'lucide-react';
import type { GeoCoordinates } from '../types/game';
import type {
  ClanRecord,
  FunctionalSpeciesId,
  GenealogyIndividualRecord,
  LivingUniverseState,
} from '../types/livingUniverse';
import { formatCoordinates } from '../procedural/planetGenerator';
import { formatLifeStageLabel } from '../simulation/homieGenetics';
import { ROYAL_CLAN_ID } from '../simulation/clansAndControl';

type FamilyTreeViewMode = 'individual' | 'clan' | 'humanity';

interface FamilyTreePanelProps {
  state: LivingUniverseState;
  initialSelectedPersonId?: string | null;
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

const DIPLOMACY_TONE: Record<string, string> = {
  allied: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/35',
  trade_partners: 'text-sky-300 border-sky-500/40 bg-sky-950/35',
  friendly: 'text-teal-300 border-teal-500/35 bg-teal-950/30',
  neutral: 'text-slate-300 border-slate-600/50 bg-slate-900/50',
  tense: 'text-amber-300 border-amber-500/40 bg-amber-950/30',
  rival: 'text-rose-300 border-rose-500/40 bg-rose-950/35',
};

function collectDescendants(
  rootId: string,
  individuals: Record<string, GenealogyIndividualRecord>,
): GenealogyIndividualRecord[] {
  const result: GenealogyIndividualRecord[] = [];
  const visited = new Set<string>([rootId]);
  const queue = [...(individuals[rootId]?.childIds ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const rec = individuals[id];
    if (!rec) continue;
    result.push(rec);
    for (const cid of rec.childIds) {
      if (!visited.has(cid)) queue.push(cid);
    }
  }
  return result.sort((a, b) => a.generation - b.generation || a.birthDay - b.birthDay);
}

export const FamilyTreePanel: React.FC<FamilyTreePanelProps> = ({
  state,
  initialSelectedPersonId,
  onFocusCoordinates,
  onSelectHomie,
  onStudySpeciesCompatibility,
}) => {
  const archive = state.genealogyArchive;
  const clans = state.clans ?? [];
  const matrix = state.hybridCompatibilityMatrix ?? [];

  const sovereignId =
    state.royalDynasty?.playerFounderId ??
    state.homies.find((h) => h.isPlayerCharacter)?.id ??
    state.homies[0]?.id ??
    '';

  const [viewMode, setViewMode] = useState<FamilyTreeViewMode>('clan');
  const [selectedPersonId, setSelectedPersonId] = useState<string>(
    initialSelectedPersonId || sovereignId,
  );
  const [selectedClanId, setSelectedClanId] = useState<string>(
    clans.find((c) => c.isRoyalClan)?.id ?? clans[0]?.id ?? 'all',
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'living' | 'deceased'>('all');
  const [clanFilter, setClanFilter] = useState<string>('all');
  const [generationFilter, setGenerationFilter] = useState<number | 'all'>('all');

  const individualsMap = useMemo(
    () => archive?.individuals ?? {},
    [archive],
  );
  const allIndividuals = useMemo(
    () => Object.values(individualsMap),
    [individualsMap],
  );
  const liveHomieMap = useMemo(
    () => new Map(state.homies.map((h) => [h.id, h])),
    [state.homies],
  );
  const clanById = useMemo(
    () => new Map(clans.map((c) => [c.id, c])),
    [clans],
  );

  const resolvePersonClan = (rec: GenealogyIndividualRecord): ClanRecord | undefined => {
    const live = liveHomieMap.get(rec.id);
    const cid = rec.clanId ?? live?.clanId;
    if (cid && clanById.has(cid)) return clanById.get(cid);
    return clans.find((c) => c.bloodlineId === rec.bloodlineId || c.regionId === rec.originRegionId);
  };

  const generations = useMemo(() => {
    const set = new Set<number>(allIndividuals.map((i) => i.generation));
    return Array.from(set).sort((a, b) => a - b);
  }, [allIndividuals]);

  const filteredIndividuals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allIndividuals
      .filter((ind) => {
        if (q && !ind.name.toLowerCase().includes(q)) return false;
        if (statusFilter === 'living' && !ind.alive) return false;
        if (statusFilter === 'deceased' && ind.alive) return false;
        if (generationFilter !== 'all' && ind.generation !== generationFilter) return false;
        if (clanFilter !== 'all') {
          const clan = resolvePersonClan(ind);
          if (clan?.id !== clanFilter) return false;
        }
        return true;
      })
      .sort((a, b) => a.generation - b.generation || (a.alive === b.alive ? a.name.localeCompare(b.name) : a.alive ? -1 : 1));
  }, [allIndividuals, searchQuery, statusFilter, generationFilter, clanFilter, clans]);

  const activePerson =
    individualsMap[selectedPersonId] ??
    individualsMap[sovereignId] ??
    allIndividuals[0] ??
    null;
  const activeLiveHomie = activePerson ? liveHomieMap.get(activePerson.id) ?? null : null;
  const activePersonClan = activePerson ? resolvePersonClan(activePerson) : undefined;

  const personParents = useMemo(
    () =>
      (activePerson?.parentIds ?? [])
        .map((id) => individualsMap[id])
        .filter((x): x is GenealogyIndividualRecord => Boolean(x)),
    [activePerson, individualsMap],
  );

  const personPartners = useMemo(
    () =>
      (activePerson?.partnerIds ?? [])
        .map((id) => individualsMap[id])
        .filter((x): x is GenealogyIndividualRecord => Boolean(x)),
    [activePerson, individualsMap],
  );

  const personChildren = useMemo(
    () =>
      (activePerson?.childIds ?? [])
        .map((id) => individualsMap[id])
        .filter((x): x is GenealogyIndividualRecord => Boolean(x)),
    [activePerson, individualsMap],
  );

  const personSiblings = useMemo(() => {
    if (!activePerson || activePerson.parentIds.length === 0) return [];
    const parentSet = new Set(activePerson.parentIds);
    return allIndividuals.filter(
      (ind) =>
        ind.id !== activePerson.id &&
        ind.parentIds.some((pid) => parentSet.has(pid)),
    );
  }, [activePerson, allIndividuals]);

  const personDescendants = useMemo(
    () => (activePerson ? collectDescendants(activePerson.id, individualsMap) : []),
    [activePerson, individualsMap],
  );

  const activeClan =
    clans.find((c) => c.id === selectedClanId) ??
    clans[0] ??
    null;

  const activeClanMembersByGen = useMemo(() => {
    if (!activeClan) return [];
    const members = allIndividuals.filter((ind) => {
      const c = resolvePersonClan(ind);
      return c?.id === activeClan.id;
    });
    const byGen = new Map<number, GenealogyIndividualRecord[]>();
    for (const m of members) {
      const arr = byGen.get(m.generation) ?? [];
      arr.push(m);
      byGen.set(m.generation, arr);
    }
    return Array.from(byGen.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([gen, list]) => ({
        gen,
        list: list.sort((a, b) => (a.alive === b.alive ? a.name.localeCompare(b.name) : a.alive ? -1 : 1)),
      }));
  }, [activeClan, allIndividuals, clans]);

  const openPerson = (id: string) => {
    setSelectedPersonId(id);
    setViewMode('individual');
  };

  const handleFollowSovereignLineage = () => {
    if (sovereignId) {
      setSelectedPersonId(sovereignId);
      setSelectedClanId(ROYAL_CLAN_ID);
      setViewMode('individual');
    }
  };

  const livingCount = state.homies.length;
  const deceasedCount = Math.max(0, allIndividuals.length - livingCount);

  return (
    <div className="space-y-3.5" data-testid="family-tree-panel">
      {/* Top Mode Switcher + Sovereign Lineage Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/75 bg-slate-900/80 p-2.5">
        <div role="tablist" aria-label="Family Tree Views" className="flex items-center gap-1">
          {(
            [
              { id: 'individual', label: 'Individual', icon: <Users className="w-3.5 h-3.5" /> },
              { id: 'clan', label: `Clans (${clans.length})`, icon: <GitBranch className="w-3.5 h-3.5" /> },
              { id: 'humanity', label: 'Humanity', icon: <Globe className="w-3.5 h-3.5" /> },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={viewMode === tab.id}
              data-testid={`family-tree-mode-${tab.id}`}
              onClick={() => setViewMode(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                viewMode === tab.id
                  ? 'bg-emerald-300 text-slate-950 border-emerald-200'
                  : 'bg-slate-950/70 text-slate-300 border-slate-700/70 hover:text-white hover:border-slate-500'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleFollowSovereignLineage}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Follow {state.playerCharacterConfig?.name ?? 'Cam'}&apos;s Lineage</span>
        </button>
      </div>

      {/* Shared Search & Filters Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
        <div className="relative sm:col-span-2">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Homie by name..."
            aria-label="Search Family Tree by Name"
            className="w-full rounded-lg border border-slate-700/80 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by Clan"
          value={clanFilter}
          onChange={(e) => setClanFilter(e.target.value)}
          className="rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
        >
          <option value="all">All Clans ({clans.length})</option>
          {clans.map((c) => (
            <option key={c.id} value={c.id}>
              {c.isRoyalClan ? '★ ' : ''}
              {c.name} ({c.livingCount})
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1">
          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'living' | 'deceased')}
            className="flex-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            <option value="all">All ({allIndividuals.length})</option>
            <option value="living">Living ({livingCount})</option>
            <option value="deceased">Deceased ({deceasedCount})</option>
          </select>
          <select
            aria-label="Filter by Generation"
            value={generationFilter === 'all' ? 'all' : String(generationFilter)}
            onChange={(e) =>
              setGenerationFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="w-20 rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            <option value="all">All Gen</option>
            {generations.map((g) => (
              <option key={g} value={g}>
                Gen {g}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* VIEW 1: INDIVIDUAL FAMILY TREE VIEW                                  */}
      {/* ==================================================================== */}
      {viewMode === 'individual' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Left Directory List */}
          <div className="rounded-xl border border-slate-700/75 bg-slate-900/75 p-2.5 space-y-1.5 max-h-[460px] overflow-y-auto">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 px-1">
              <span>Lineage Directory</span>
              <span className="font-mono-data text-slate-400">{filteredIndividuals.length}</span>
            </div>
            {filteredIndividuals.map((ind) => {
              const clan = resolvePersonClan(ind);
              const selected = activePerson?.id === ind.id;
              return (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => setSelectedPersonId(ind.id)}
                  className={`w-full text-left rounded-lg border p-2 transition-colors cursor-pointer ${
                    selected
                      ? 'border-emerald-400/70 bg-emerald-950/40'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: ind.tunicColorHex ?? clan?.bannerColorHex ?? '#38bdf8' }}
                      />
                      <span className="text-xs font-semibold text-white truncate">
                        {ind.royalTitle ? `${ind.royalTitle} ` : ''}
                        {ind.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono-data text-slate-400 shrink-0">
                      Gen {ind.generation} · {ind.sex === 'male' ? '♂' : '♀'}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="truncate">{clan?.name ?? ind.bloodlineId}</span>
                    <span className={ind.alive ? 'text-emerald-300' : 'text-rose-300'}>
                      {ind.alive ? 'Living' : `Passed Day ${ind.deathDay ?? '?'}`}
                    </span>
                  </div>
                </button>
              );
            })}
            {filteredIndividuals.length === 0 && (
              <div className="text-xs text-slate-400 p-3 text-center">
                No matching individuals in the Family Tree.
              </div>
            )}
          </div>

          {/* Right Detailed Individual Pedigree Card */}
          {activePerson ? (
            <div className="lg:col-span-2 rounded-xl border border-slate-700/75 bg-slate-900/75 p-3.5 space-y-3.5">
              {/* Header + Appearance Swatch */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-2 shrink-0">
                    <div
                      className="w-9 h-9 rounded-full border-2 border-white/25 flex items-center justify-center text-xs font-bold text-white"
                      style={{
                        backgroundColor:
                          activeLiveHomie?.tunicColorHex ??
                          activePerson.tunicColorHex ??
                          activePersonClan?.bannerColorHex ??
                          '#2563eb',
                      }}
                    >
                      {activePerson.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex items-center gap-1" title="Skin · Hair · Eye Phenotype Swatches">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/20"
                        style={{
                          backgroundColor:
                            activeLiveHomie?.phenotype?.skinHex ?? activePerson.skinHex ?? '#d8b498',
                        }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/20"
                        style={{
                          backgroundColor:
                            activeLiveHomie?.phenotype?.hairHex ?? activePerson.hairHex ?? '#3b2c20',
                        }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/20"
                        style={{
                          backgroundColor:
                            activeLiveHomie?.phenotype?.eyeHex ?? activePerson.eyeHex ?? '#38bdf8',
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-base font-bold text-white">
                        {activePerson.royalTitle ? `${activePerson.royalTitle} ` : ''}
                        {activePerson.name}
                      </h3>
                      <span className="text-xs font-mono-data text-slate-400">
                        ({activePerson.sex === 'male' ? 'Male' : 'Female'} · Gen {activePerson.generation})
                      </span>
                      {!activePerson.alive && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-300">
                          <Skull className="w-3 h-3" /> Deceased
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-300 font-mono-data tabular-nums">
                      {activeLiveHomie
                        ? `Age ${activeLiveHomie.ageYears.toFixed(1)}y · ${formatLifeStageLabel(activeLiveHomie.lifeStage ?? 'adult')}`
                        : `Age at death: ${activePerson.ageAtDeathYears?.toFixed(1) ?? '?'}y`}
                      {activePerson.birthDate ? ` · Born ${activePerson.birthDate.formatted}` : ` · Born Day ${activePerson.birthDay}`}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-sky-300">
                        Clan: <strong>{activePersonClan?.name ?? activePerson.bloodlineId}</strong>
                      </span>
                      {activePerson.coldAdapted && (
                        <span className="text-cyan-300">· Cold-Adapted Lineage</span>
                      )}
                      {activePerson.ancestryKind === 'homie_wildling_hybrid' && (
                        <span className="text-amber-300">· Rare Hybrid Ancestry</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {activeLiveHomie && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onFocusCoordinates(activeLiveHomie.coords, activeLiveHomie.name, 4.0)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/45 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Locate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectHomie(activeLiveHomie.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                      >
                        <span>Inspect Homie</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Family Connections Grid (Parents, Partners, Siblings, Children & Descendants) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Parents ({personParents.length})
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {personParents.length > 0 ? (
                      personParents.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => openPerson(p.id)}
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-sky-200 hover:border-sky-400 cursor-pointer"
                        >
                          {p.name} {p.alive ? '' : '(†)'}
                        </button>
                      ))
                    ) : (
                      <span className="text-[11px] text-slate-500">Original Founding Generation</span>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
                    <Heart className="w-3 h-3 text-rose-400" /> Spouse &amp; Partners ({personPartners.length})
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {personPartners.length > 0 ? (
                      personPartners.map((p) => {
                        const pClan = resolvePersonClan(p);
                        const isCrossClan = pClan && activePersonClan && pClan.id !== activePersonClan.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => openPerson(p.id)}
                            className="rounded border border-rose-500/35 bg-rose-950/30 px-2 py-1 text-[11px] text-rose-100 hover:border-rose-400 cursor-pointer"
                          >
                            {p.name}
                            {isCrossClan ? ` (${pClan.name})` : ''}
                            {p.alive ? '' : ' (†)'}
                          </button>
                        );
                      })
                    ) : (
                      <span className="text-[11px] text-slate-500">No recorded spouse or partner</span>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Siblings ({personSiblings.length})
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {personSiblings.length > 0 ? (
                      personSiblings.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => openPerson(s.id)}
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:border-sky-400 cursor-pointer"
                        >
                          {s.name} {s.alive ? '' : '(†)'}
                        </button>
                      ))
                    ) : (
                      <span className="text-[11px] text-slate-500">None recorded</span>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Children ({personChildren.length}) · Descendants ({personDescendants.length})
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {personChildren.length > 0 ? (
                      personChildren.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => openPerson(c.id)}
                          className="rounded border border-emerald-500/35 bg-emerald-950/30 px-2 py-1 text-[11px] text-emerald-100 hover:border-emerald-400 cursor-pointer"
                        >
                          {c.name} (Gen {c.generation}) {c.alive ? '' : '(†)'}
                        </button>
                      ))
                    ) : (
                      <span className="text-[11px] text-slate-500">No children born yet</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Genetic Inheritance vs Learned Skills & Cultural Knowledge (Strictly Separated) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-sky-500/30 bg-sky-950/20 p-2.5 space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-sky-300 font-semibold flex items-center gap-1">
                    <Dna className="w-3.5 h-3.5" /> Genetic Traits (Inherited DNA)
                  </div>
                  {activeLiveHomie?.genetics ? (
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono-data tabular-nums text-slate-200">
                      <span>Strength: {Math.round(activeLiveHomie.genetics.traits.strength)}</span>
                      <span>Endurance: {Math.round(activeLiveHomie.genetics.traits.endurance)}</span>
                      <span>Intelligence: {Math.round(activeLiveHomie.genetics.traits.intelligence)}</span>
                      <span>Learning: {Math.round(activeLiveHomie.genetics.traits.learningAptitude)}</span>
                      <span>Cold Tol: {Math.round(activeLiveHomie.genetics.traits.coldTolerance)}</span>
                      <span>Health Base: {Math.round(activeLiveHomie.genetics.traits.baselineHealth)}</span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      Cold-adapted: {activePerson.coldAdapted ? 'Yes' : 'Temperate'} · Mutations:{' '}
                      {activePerson.mutationNotes.length > 0 ? activePerson.mutationNotes.join(', ') : 'None'}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-2.5 space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5" /> Learned Skills &amp; Cultural Knowledge
                  </div>
                  {activeLiveHomie ? (
                    <div className="space-y-1 text-[11px] text-slate-200">
                      <div>
                        Specialty: <strong className="capitalize">{activeLiveHomie.specialty}</strong> · Practice Mastery{' '}
                        <span className="font-mono-data text-emerald-300">
                          +{(activeLiveHomie.personalKnowledge?.practiceMasteryBonusPct ?? 0).toFixed(1)}%
                        </span>
                      </div>
                      <div className="text-slate-400">
                        Experiments: {activeLiveHomie.personalKnowledge?.experimentCount ?? 0} (
                        {activeLiveHomie.personalKnowledge?.successfulDiscoveries ?? 0} breakthroughs)
                      </div>
                      <div className="text-slate-300">
                        Clan Cultural Practices:{' '}
                        {(activePersonClan?.culturalKnowledge ?? []).map((ck) => ck.title).join(', ') || 'Developing'}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      Cultural knowledge passed to living clan members.
                    </div>
                  )}
                </div>
              </div>

              {/* Major Life Events, Death & Estate Inheritance */}
              <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-2.5 space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Life Events, Death &amp; Inheritance History
                </div>
                {!activePerson.alive && (
                  <div className="rounded border border-rose-500/35 bg-rose-950/25 px-2.5 py-1.5 text-[11px] text-rose-200">
                    Passed on Day {activePerson.deathDay ?? '?'} ({activePerson.causeOfDeath ?? 'Natural causes'}).
                    {activePerson.inheritanceSummary ? ` ${activePerson.inheritanceSummary}` : ''}
                  </div>
                )}
                <ul className="space-y-1 text-[11px] text-slate-300 max-h-32 overflow-y-auto">
                  {(activePerson.notableEvents ?? []).slice(0, 8).map((ev, idx) => (
                    <li key={idx} className="leading-snug">
                      • {ev}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
              Select an individual to view their full family tree profile.
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: CLAN FAMILY TREE VIEW (ALL 6 FOUNDING CLANS)                 */}
      {/* ==================================================================== */}
      {viewMode === 'clan' && (
        <div className="space-y-3">
          {/* 6-Clan Selector Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {clans.map((clan) => {
              const selected = activeClan?.id === clan.id;
              return (
                <button
                  key={clan.id}
                  type="button"
                  onClick={() => setSelectedClanId(clan.id)}
                  className={`text-left rounded-xl border p-2.5 transition-colors cursor-pointer ${
                    selected
                      ? clan.isRoyalClan
                        ? 'border-amber-400 bg-amber-950/35'
                        : 'border-emerald-400 bg-emerald-950/30'
                      : 'border-slate-700/75 bg-slate-900/70 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-white truncate flex items-center gap-1">
                      {clan.isRoyalClan && <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                      {clan.name}
                    </span>
                    <span className="text-[10px] font-mono-data text-slate-300 capitalize">
                      {clan.extinct ? 'Extinct' : clan.settlementTier}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                    Founders: {clan.founderNames.join(' & ')}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-mono-data tabular-nums text-slate-300">
                    <span>{clan.livingCount} living · {clan.historicalTotalCount} total</span>
                    <span className="text-sky-300">{clan.regionLabel}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Clan Deep Tree & History */}
          {activeClan && (
            <div className="rounded-xl border border-slate-700/75 bg-slate-900/80 p-3.5 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/30"
                      style={{ backgroundColor: activeClan.bannerColorHex }}
                    />
                    <h3 className="text-base font-bold text-white">{activeClan.name}</h3>
                    {activeClan.isRoyalClan && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                        Royal Founding Clan
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-300">
                    Founding Couple: <strong>{activeClan.founderNames.join(' & ')}</strong> · Founded Day {activeClan.foundedDay} · {activeClan.arrivalVehicleName}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 font-mono-data tabular-nums">
                    {activeClan.regionLabel} ({formatCoordinates(activeClan.homeCoords)}) · {activeClan.temperatureC}°C · Preservation: {activeClan.activePreservationMethod.replace(/_/g, ' ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onFocusCoordinates(activeClan.homeCoords, activeClan.name, 4.1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Locate Clan on Planet</span>
                </button>
              </div>

              {/* Clan Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono-data tabular-nums">
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                  <div className="text-[10px] text-slate-400 uppercase">Living</div>
                  <div className="text-base font-bold text-emerald-300">{activeClan.livingCount}</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                  <div className="text-[10px] text-slate-400 uppercase">Births</div>
                  <div className="text-base font-bold text-sky-300">{activeClan.birthsCount}</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                  <div className="text-[10px] text-slate-400 uppercase">Deaths</div>
                  <div className="text-base font-bold text-rose-300">{activeClan.deathsCount}</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                  <div className="text-[10px] text-slate-400 uppercase">Tier</div>
                  <div className="text-base font-bold text-amber-200 capitalize">{activeClan.settlementTier}</div>
                </div>
              </div>

              {/* Generation-by-Generation Family Tree Branches */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
                  Family Branches by Generation
                </div>
                {activeClanMembersByGen.map(({ gen, list }) => (
                  <div key={gen} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                    <div className="text-[10px] font-mono-data uppercase tracking-wider text-slate-400 mb-1.5">
                      Generation {gen} ({list.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {list.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => openPerson(m.id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs cursor-pointer transition-colors ${
                            m.alive
                              ? 'border-slate-700 bg-slate-900 text-white hover:border-emerald-400'
                              : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-600'
                          }`}
                        >
                          <span>
                            {m.royalTitle ? `${m.royalTitle} ` : ''}
                            {m.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {m.sex === 'male' ? '♂' : '♀'}
                            {m.alive ? '' : ' †'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Clan Cultural Knowledge & Diplomacy */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Cultural Knowledge ({activeClan.culturalKnowledge.length})
                  </div>
                  {activeClan.culturalKnowledge.map((ck) => (
                    <div key={ck.id} className="rounded border border-slate-800 bg-slate-900/70 p-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">{ck.title}</span>
                        <span className="font-mono-data text-[10px] text-emerald-300">
                          {Math.round(ck.strengthPct)}%
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{ck.practicalEffect}</div>
                    </div>
                  ))}
                  {activeClan.culturalKnowledge.length === 0 && (
                    <div className="text-[11px] text-slate-500">No active cultural techniques recorded.</div>
                  )}
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-sky-300 font-semibold">
                    Inter-Clan Diplomacy &amp; Cross-Clan Ties
                  </div>
                  {Object.values(activeClan.diplomacy).map((link) => {
                    const other = clanById.get(link.targetClanId);
                    if (!other) return null;
                    return (
                      <div
                        key={link.targetClanId}
                        className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/70 px-2 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-white truncate">{other.name}</div>
                          <div className="text-[10px] text-slate-400">
                            Trades: {link.tradeCount} · Unions: {link.crossClanMarriages}
                          </div>
                        </div>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] capitalize shrink-0 ${
                            DIPLOMACY_TONE[link.status] ?? DIPLOMACY_TONE.neutral
                          }`}
                        >
                          {link.status.replace(/_/g, ' ')} ({Math.round(link.trustScore)})
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 3: HUMANITY OVERVIEW & TIMELINE                                 */}
      {/* ==================================================================== */}
      {viewMode === 'humanity' && (
        <div className="space-y-3">
          {/* Global Humanity Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-data tabular-nums">
            <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-2.5">
              <div className="text-[10px] uppercase text-slate-400">Living Humanity</div>
              <div className="text-lg font-bold text-white">{livingCount}</div>
              <div className="text-[10px] text-slate-400">
                {allIndividuals.length} total recorded
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-2.5">
              <div className="text-[10px] uppercase text-emerald-300">Active Clans</div>
              <div className="text-lg font-bold text-emerald-100">
                {clans.filter((c) => !c.extinct).length}/{clans.length}
              </div>
              <div className="text-[10px] text-emerald-200/70">
                {clans.filter((c) => c.extinct).length} extinct preserved
              </div>
            </div>
            <div className="rounded-xl border border-sky-500/30 bg-sky-950/25 p-2.5">
              <div className="text-[10px] uppercase text-sky-300">Max Generation</div>
              <div className="text-lg font-bold text-sky-100">Gen {archive?.maxGeneration ?? 1}</div>
              <div className="text-[10px] text-sky-200/70">
                {archive?.totalBirths ?? 0} births · {archive?.totalDeaths ?? 0} passed
              </div>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/25 p-2.5">
              <div className="text-[10px] uppercase text-amber-300">Social Learning</div>
              <div className="text-lg font-bold text-amber-100">
                {state.learningTelemetry?.socialTeachingSuccesses ?? 0}
              </div>
              <div className="text-[10px] text-amber-200/70">
                {state.learningTelemetry?.personalBreakthroughsTotal ?? 0} breakthroughs
              </div>
            </div>
          </div>

          {/* All 6 Founding Bloodlines Comparison */}
          <div className="rounded-xl border border-slate-700/75 bg-slate-900/75 p-3 space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-sky-400" /> All Founding Clans &amp; Bloodlines
            </h4>
            <div className="space-y-1.5">
              {clans.map((clan) => {
                const sharePct =
                  livingCount > 0 ? Math.round((clan.livingCount / livingCount) * 100) : 0;
                return (
                  <div
                    key={clan.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: clan.bannerColorHex }}
                        />
                        <span>{clan.name}</span>
                        {clan.isRoyalClan && <Crown className="w-3 h-3 text-amber-300" />}
                        <span className="text-[10px] text-slate-400 font-normal">
                          · {clan.founderNames.join(' & ')} · {clan.regionLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400 font-mono-data tabular-nums">
                        {clan.livingCount} living ({sharePct}% of humanity) · {clan.birthsCount} births ·{' '}
                        {clan.deathsCount} deaths · {clan.culturalKnowledge.length} cultural practices
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClanId(clan.id);
                          setViewMode('clan');
                        }}
                        className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                      >
                        Open Tree
                      </button>
                      <button
                        type="button"
                        onClick={() => onFocusCoordinates(clan.homeCoords, clan.name, 4.1)}
                        className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                      >
                        Locate
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Species Genetic Compatibility Research Archive (Preserved from Operation 8) */}
          {matrix.length > 0 && (
            <div className="rounded-xl border border-slate-700/75 bg-slate-900/75 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-amber-300" /> Cross-Species Biological Compatibility
                </h4>
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Shield className="w-3 h-3" /> Discovered via field study
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {matrix.map((entry) => (
                  <div
                    key={entry.speciesId}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{entry.speciesName}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border ${
                            entry.knownToHomies
                              ? COMPAT_BADGE[entry.compatibility]
                              : COMPAT_BADGE.unknown_pending_discovery
                          }`}
                        >
                          {entry.knownToHomies ? entry.compatibility.replace(/_/g, ' ') : 'Unstudied'}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1">
                        {entry.knownToHomies
                          ? entry.biologicalRationale
                          : 'Homies must observe this species before assessing biological compatibility.'}
                      </p>
                    </div>
                    {!entry.knownToHomies && (
                      <button
                        type="button"
                        onClick={() => onStudySpeciesCompatibility(entry.speciesId)}
                        className="self-start rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                      >
                        Dispatch Field Study
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
