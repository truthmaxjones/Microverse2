import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  CloudRain,
  Coins,
  Compass,
  Crown,
  Dna,
  Droplets,
  Eye,
  FlaskConical,
  GraduationCap,
  Hammer,
  HeartPulse,
  Home,
  Landmark,
  Leaf,
  Pause,
  Play,
  Rocket,
  ScrollText,
  Shield,
  Sparkles,
  Trees,
  Users,
  Utensils,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import type { GeoCoordinates } from '../types/game';
import type {
  ChronicleCategory,
  CivilizationControlMode,
  CommodityId,
  ConstructionBuildingKind,
  DirectOrderKind,
  FunctionalSpeciesId,
  GuidancePriority,
  HabitatInterventionKind,
  HomieSkillDomain,
  HomieTaskKind,
  LivingUniverseState,
  ResourceItemKey,
  SimulationSpeed,
  TaxCategoryId,
} from '../types/livingUniverse';
import { formatCoordinates } from '../procedural/planetGenerator';
import { ALL_FUNCTIONAL_SPECIES } from '../simulation/ecosystemWeb';
import { assessBreedingCompatibility } from '../simulation/geneticsEngine';
import { FUTURE_BIOLOGICAL_FAMILY_CONTRACTS } from '../future/lifeArchitecture';
import { SIMULATION_SPEEDS, formatCalendarDate } from '../simulation/simulationClock';
import { formatLifeStageLabel } from '../simulation/homieGenetics';
import { RESOURCE_LABELS } from '../simulation/homieEconomy';
import { FamilyTreePanel } from './FamilyTreePanel';
import { ConstructionPanel } from './ConstructionPanel';
import { KingdomPanel } from './KingdomPanel';

export type LivingWorldTab =
  | 'ecosystem'
  | 'wildlings'
  | 'genetics'
  | 'overview'
  | 'homies'
  | 'kingdom'
  | 'genealogy'
  | 'construction'
  | 'knowledge'
  | 'economy'
  | 'chronicle';

interface LivingWorldDrawerProps {
  state: LivingUniverseState;
  initialTab: LivingWorldTab;
  initialSelectedWildlingId?: string | null;
  initialSelectedHomieId?: string | null;
  selectedRegionCoords: GeoCoordinates | null;
  followedWildlingId: string | null;
  actionFeedback: string | null;
  onClose: () => void;
  onTogglePause: () => void;
  onSetTimeScale: (scale: SimulationSpeed) => void;
  onFocusCoordinates: (coords: GeoCoordinates, label: string, distance?: number) => void;
  onFollowWildling: (wildlingId: string) => void;
  onWildlingAction: (wildlingId: string, action: 'observe' | 'feed' | 'shelter') => void;
  onApplyHabitatInfluence: (kind: HabitatInterventionKind, coords: GeoCoordinates) => void;
  onIntroduceSpecies: (speciesId: FunctionalSpeciesId, coords: GeoCoordinates) => void;
  onEncourageCollaboration: () => void;
  onSetControlMode: (mode: CivilizationControlMode) => void;
  onSetGuidancePriority: (priority: GuidancePriority) => void;
  onDirectAllocation: (target: 'food_water' | 'ore_tools' | 'research_grant') => void;
  onAssignDirectTask: (homieId: string, taskKind: HomieTaskKind, facilityId: string) => void;
  onConveneCouncil: () => void;
  onProposeConstruction?: (kind: ConstructionBuildingKind, regionId: string) => void;
  onStudySpeciesCompatibility?: (speciesId: FunctionalSpeciesId) => void;
  onSetGlobalTaxRate?: (ratePct: number) => void;
  onSetCategoryTaxOverride?: (category: TaxCategoryId, ratePct: number | null) => void;
  onToggleRoyalLaw?: (lawId: string) => void;
  onSpendRoyalTreasury?: (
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

function MeterBar({
  label,
  value,
  barColor,
}: {
  label: string;
  value: number;
  barColor: string;
}) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const clamped = Math.max(0, Math.min(100, Math.round(safeValue)));
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] text-slate-300">
        <span>{label}</span>
        <span className="font-mono-data text-slate-200">{clamped}</span>
      </div>
      <div className="mt-1 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

const CONTROL_MODE_INFO: ReadonlyArray<{
  id: CivilizationControlMode;
  label: string;
  summary: string;
}> = [
  { id: 'observer', label: 'Observer', summary: 'Watch Homies develop completely hands-off.' },
  { id: 'guidance', label: 'Guidance', summary: 'Set high-level priorities while Homies self-organize.' },
  { id: 'direct', label: 'Direct', summary: 'Allocate community treasury directly to supplies and grants.' },
  { id: 'autonomous', label: 'Autonomous', summary: 'Organizations and markets self-balance independently.' },
];

const GUIDANCE_OPTIONS: ReadonlyArray<{ id: GuidancePriority; label: string }> = [
  { id: 'balanced', label: 'Balanced Growth' },
  { id: 'ecology_food', label: 'Ecology & Food' },
  { id: 'science_materials', label: 'Science & Materials' },
  { id: 'health_infrastructure', label: 'Health & Shelter' },
  { id: 'trade_prosperity', label: 'Trade & Craft' },
];

const SKILL_DOMAIN_LABELS: ReadonlyArray<{ id: HomieSkillDomain; label: string }> = [
  { id: 'agriculture', label: 'Agriculture' },
  { id: 'gathering', label: 'Gathering' },
  { id: 'construction', label: 'Construction' },
  { id: 'crafting', label: 'Crafting' },
  { id: 'medicine', label: 'Medicine' },
  { id: 'material_science', label: 'Materials' },
  { id: 'mechanics', label: 'Mechanics' },
  { id: 'research', label: 'Research' },
  { id: 'exploration', label: 'Exploration' },
];

const DIRECT_TASK_OPTIONS: ReadonlyArray<{
  kind: HomieTaskKind;
  label: string;
  facilityId: string;
}> = [
  { kind: 'tend_crops', label: 'Tend Terrace Farm', facilityId: 'str-farm' },
  { kind: 'fetch_water', label: 'Draw Cistern Water', facilityId: 'str-market' },
  { kind: 'gather_materials', label: 'Gather Timber & Clay', facilityId: 'str-market' },
  { kind: 'craft_tools', label: 'Craft Workshop Tools', facilityId: 'str-workshop' },
  { kind: 'build_prototype', label: 'Build Active Prototype', facilityId: 'str-workshop' },
  { kind: 'conduct_research', label: 'Observatory Research', facilityId: 'str-observatory' },
  { kind: 'treat_patient', label: 'Clinic Care & Herbs', facilityId: 'str-clinic' },
  { kind: 'rest_shelter', label: 'Rest at Commons', facilityId: 'str-habitat' },
];

const SPECIES_LABELS: Record<FunctionalSpeciesId, { name: string; accent: string; family: string }> = {
  forest_stalker: { name: 'Forest Stalker', accent: '#628561', family: 'Mammalian' },
  prismwing: { name: 'Prismwing', accent: '#28c49a', family: 'Avian' },
  opalfin: { name: 'Opalfin', accent: '#36c7d9', family: 'Aquatic' },
  dewhopper: { name: 'Dewhopper', accent: '#6be68a', family: 'Amphibious' },
  emerald_runner: { name: 'Emerald Runner', accent: '#35c759', family: 'Reptilian' },
  obsidian_shellback: { name: 'Obsidian Shellback', accent: '#e07b42', family: 'Reptilian' },
  jewelback: { name: 'Jewelback', accent: '#27c4a8', family: 'Insectoid' },
  glimmerdart: { name: 'Glimmerdart', accent: '#4de2e6', family: 'Insectoid' },
};

const HABITAT_INFLUENCE_ACTIONS: ReadonlyArray<{
  kind: HabitatInterventionKind;
  label: string;
  detail: string;
  icon: React.ReactNode;
}> = [
  {
    kind: 'freshwater_spring',
    label: 'Freshwater Spring',
    detail: 'Boosts hydration, dermal moisture & Dewhopper wetlands',
    icon: <Droplets className="w-3.5 h-3.5 text-sky-300" />,
  },
  {
    kind: 'flowering_grove',
    label: 'Flowering Grove',
    detail: 'Expands nectar, fruit & Prismwing pollination hubs',
    icon: <Trees className="w-3.5 h-3.5 text-emerald-300" />,
  },
  {
    kind: 'habitat_shelter',
    label: 'Habitat Shelter',
    detail: 'Buffers storms and creates safe den & perching cover',
    icon: <Home className="w-3.5 h-3.5 text-amber-300" />,
  },
  {
    kind: 'sanctuary_zone',
    label: 'Sanctuary Zone',
    detail: 'Protects breeding habitats & reduces stress',
    icon: <Shield className="w-3.5 h-3.5 text-teal-300" />,
  },
];

export const LivingWorldDrawer: React.FC<LivingWorldDrawerProps> = ({
  state,
  initialTab,
  initialSelectedWildlingId,
  initialSelectedHomieId,
  selectedRegionCoords,
  followedWildlingId,
  actionFeedback,
  onClose,
  onTogglePause,
  onSetTimeScale,
  onFocusCoordinates,
  onFollowWildling,
  onWildlingAction,
  onApplyHabitatInfluence,
  onIntroduceSpecies,
  onEncourageCollaboration,
  onSetControlMode,
  onSetGuidancePriority,
  onDirectAllocation,
  onAssignDirectTask,
  onConveneCouncil,
  onProposeConstruction,
  onStudySpeciesCompatibility,
  onSetGlobalTaxRate,
  onSetCategoryTaxOverride,
  onToggleRoyalLaw,
  onSpendRoyalTreasury,
  onToggleSovereignControl,
  onIssueSovereignOrder,
}) => {
  const [activeTab, setActiveTab] = useState<LivingWorldTab>(initialTab);
  const [speciesFilter, setSpeciesFilter] = useState<'all' | FunctionalSpeciesId>('all');
  const [selectedWildlingId, setSelectedWildlingId] = useState<string>(
    initialSelectedWildlingId ?? state.wildlings[0]?.id ?? '',
  );
  const [selectedHomieId, setSelectedHomieId] = useState<string>(
    initialSelectedHomieId ?? state.homies[0]?.id ?? '',
  );
  const [directTaskKind, setDirectTaskKind] = useState<HomieTaskKind>('tend_crops');
  const [compareWildlingAId, setCompareWildlingAId] = useState<string>(
    initialSelectedWildlingId ?? state.wildlings[0]?.id ?? '',
  );
  const [compareWildlingBId, setCompareWildlingBId] = useState<string>(
    state.wildlings[1]?.id ?? state.wildlings[0]?.id ?? '',
  );
  const [chronicleFilter, setChronicleFilter] = useState<'all' | ChronicleCategory>('all');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialSelectedWildlingId) {
      setSelectedWildlingId(initialSelectedWildlingId);
      setSpeciesFilter('all');
    }
  }, [initialSelectedWildlingId]);

  useEffect(() => {
    if (initialSelectedHomieId) {
      setSelectedHomieId(initialSelectedHomieId);
    }
  }, [initialSelectedHomieId]);

  const filteredWildlings = useMemo(() => {
    if (speciesFilter === 'all') return state.wildlings;
    return state.wildlings.filter((w) => w.speciesId === speciesFilter);
  }, [state.wildlings, speciesFilter]);

  const selectedWildling = useMemo(
    () =>
      filteredWildlings.find((w) => w.id === selectedWildlingId) ??
      filteredWildlings[0] ??
      state.wildlings[0] ??
      null,
    [filteredWildlings, state.wildlings, selectedWildlingId],
  );

  const selectedHomie = useMemo(
    () => state.homies.find((h) => h.id === selectedHomieId) ?? state.homies[0] ?? null,
    [state.homies, selectedHomieId],
  );

  const filteredChronicle = useMemo(() => {
    if (chronicleFilter === 'all') return state.chronicle;
    return state.chronicle.filter((ev) => ev.category === chronicleFilter);
  }, [state.chronicle, chronicleFilter]);

  const commoditiesList = useMemo(
    () => Object.values(state.economy.commodities) as LivingUniverseState['economy']['commodities'][CommodityId][],
    [state.economy.commodities],
  );

  const targetHabitatCoords = selectedRegionCoords ?? state.settlement.coords;
  const targetCoordsLabel = selectedRegionCoords
    ? `Selected Globe Region (${formatCoordinates(selectedRegionCoords)})`
    : `${state.settlement.name} Basin (${formatCoordinates(state.settlement.coords)})`;

  const compareA = useMemo(
    () => state.wildlings.find((w) => w.id === compareWildlingAId) ?? state.wildlings[0] ?? null,
    [state.wildlings, compareWildlingAId],
  );
  const compareB = useMemo(
    () => state.wildlings.find((w) => w.id === compareWildlingBId) ?? state.wildlings[1] ?? state.wildlings[0] ?? null,
    [state.wildlings, compareWildlingBId],
  );
  const compatibilityResult = useMemo(() => {
    if (!compareA || !compareB) return null;
    return assessBreedingCompatibility(compareA, compareB);
  }, [compareA, compareB]);

  const tabs: ReadonlyArray<{ id: LivingWorldTab; label: string; icon: React.ReactNode }> = [
    { id: 'ecosystem', label: 'Ecosystem', icon: <Leaf className="w-3.5 h-3.5" /> },
    { id: 'wildlings', label: `Wildlings (${state.wildlings.length})`, icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'genetics', label: 'Genetics', icon: <Dna className="w-3.5 h-3.5" /> },
    { id: 'overview', label: 'World', icon: <CloudRain className="w-3.5 h-3.5" /> },
    { id: 'homies', label: `Homies (${state.homies.length})`, icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'kingdom', label: 'Kingdom', icon: <Crown className="w-3.5 h-3.5 text-amber-300" /> },
    { id: 'genealogy', label: `Family Tree (${state.clans?.length ?? 6})`, icon: <BookOpen className="w-3.5 h-3.5 text-emerald-300" /> },
    { id: 'construction', label: `Build (${state.constructionProjects?.length ?? 0})`, icon: <Hammer className="w-3.5 h-3.5" /> },
    { id: 'knowledge', label: `Science (${state.inventions.length})`, icon: <FlaskConical className="w-3.5 h-3.5" /> },
    { id: 'economy', label: 'Economy', icon: <Coins className="w-3.5 h-3.5" /> },
    { id: 'chronicle', label: 'Chronicle', icon: <ScrollText className="w-3.5 h-3.5" /> },
  ];

  const stabilityTextColor =
    state.foodWeb.stabilityLabel === 'Thriving'
      ? 'text-emerald-300'
      : state.foodWeb.stabilityLabel === 'Balanced'
        ? 'text-sky-300'
        : state.foodWeb.stabilityLabel === 'Shifting'
          ? 'text-amber-300'
          : 'text-rose-300';

  const clockCal = formatCalendarDate(
    state.simulationClock?.totalSimHours ??
      (Math.max(1, state.environment.simDay) - 1) * 24 + state.environment.simHour,
  );
  const currentActiveSpeed = state.paused
    ? 0
    : (state.simulationClock?.speed ?? state.timeScale);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Living World Observatory"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#030712]/80 p-2 sm:p-4"
    >
      <div className="w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-xl bg-[#081120] border border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-[#0b172b]">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-semibold text-white leading-tight">
              Living World Observatory · {state.royalDynasty?.kingdomName ?? 'Genesis'}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono-data tabular-nums">
              <span className="text-emerald-300">{clockCal.formatted}</span>
              <span aria-hidden="true">·</span>
              <span className={stabilityTextColor}>
                Ecosystem {state.foodWeb.stabilityLabel} ({state.foodWeb.ecosystemHealthScore}/100)
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-sky-300">
                {state.homies.length} Homies · {state.wildlings.length} Wildlings
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={state.paused ? 'Resume Simulation' : 'Pause Simulation'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-200 bg-[#12223a] border border-slate-700 hover:border-sky-400/60 min-h-[30px] cursor-pointer"
            >
              {state.paused ? <Play className="w-3 h-3 text-emerald-300" /> : <Pause className="w-3 h-3 text-amber-300" />}
              <span>{state.paused ? 'Resume' : 'Pause'}</span>
            </button>

            <div className="flex items-center gap-0.5">
              {SIMULATION_SPEEDS.filter((s) => s > 0).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onSetTimeScale(spd)}
                  className={`px-1.5 py-1 rounded text-[10px] font-mono-data tabular-nums border min-h-[30px] cursor-pointer ${
                    currentActiveSpeed === spd
                      ? 'bg-sky-300 text-slate-950 border-sky-200 font-bold'
                      : 'bg-[#12223a] border-slate-700 text-slate-300 hover:border-sky-400/60'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Living World Observatory"
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Living World Sections"
          className="flex items-center gap-1 px-3 py-2 border-b border-slate-800 bg-[#091325] overflow-x-auto mv-scroll-x shrink-0"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors min-h-[34px] cursor-pointer ${
                  active
                    ? 'bg-[#16314c] text-white border border-sky-400/60'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Action Feedback Banner */}
        {actionFeedback && (
          <div
            role="status"
            aria-live="polite"
            className="px-4 py-2 bg-[#10263b] border-b border-emerald-400/40 text-xs text-emerald-200 flex items-center gap-2 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>{actionFeedback}</span>
          </div>
        )}

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto mv-scroll p-4 space-y-4">
          {/* TAB 0: LIVING ECOSYSTEM, FOOD WEB & HABITAT STEWARDSHIP */}
          {activeTab === 'ecosystem' && (
            <div className="space-y-4">
              {/* Top Ecosystem Summary Strip */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                      Genesis Biosphere & Trophic Balance
                    </h3>
                    <div className="mt-0.5 text-xs text-slate-300 font-mono-data">
                      Status <span className={stabilityTextColor}>{state.foodWeb.stabilityLabel}</span> · Health{' '}
                      {state.foodWeb.ecosystemHealthScore}/100 · Trophic Balance{' '}
                      {state.foodWeb.trophicBalanceScore}/100
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono-data text-slate-300">
                    <span>Births {state.foodWeb.totalBirths}</span>
                    <span aria-hidden="true">·</span>
                    <span>Pollinations {state.foodWeb.totalPollinationEvents}</span>
                    <span aria-hidden="true">·</span>
                    <span>Hunts {state.foodWeb.totalPredationEvents}</span>
                  </div>
                </div>

                {/* Four Live Species Population Breakdown */}
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {ALL_FUNCTIONAL_SPECIES.map((spId) => {
                    const pop = state.foodWeb.speciesPopulations[spId];
                    if (!pop) return null;
                    const meta = SPECIES_LABELS[spId];
                    const trendColor =
                      pop.trend === 'growing'
                        ? 'text-emerald-300'
                        : pop.trend === 'declining'
                          ? 'text-amber-300'
                          : 'text-sky-300';
                    return (
                      <div
                        key={spId}
                        className="rounded-lg bg-[#091324] border border-slate-800 p-3 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                aria-hidden="true"
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: meta.accent }}
                              />
                              <span className="font-display text-xs sm:text-sm font-semibold text-white truncate">
                                {pop.speciesName}
                              </span>
                            </div>
                            <span className={`text-[10px] font-mono-data capitalize ${trendColor}`}>
                              {pop.trend}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400 font-mono-data">
                            {meta.family} · {pop.trophicRole.replace(/_/g, ' ')}
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] font-mono-data text-slate-300">
                            <div>Active: {pop.activeIndividualCount}</div>
                            <div>Total: {pop.totalEstimatedPopulation}/{pop.carryingCapacity}</div>
                            <div>Health: {pop.avgHealth}</div>
                            <div>Comfort: {pop.avgComfort}</div>
                          </div>
                          <div className="mt-1 text-[10px] text-slate-400 font-mono-data">
                            Juv {pop.juvenileCount} · Adult {pop.adultCount} · Elder {pop.elderCount}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSpeciesFilter(spId);
                            const firstOfSpecies = state.wildlings.find((w) => w.speciesId === spId);
                            if (firstOfSpecies) setSelectedWildlingId(firstOfSpecies.id);
                            setActiveTab('wildlings');
                          }}
                          className="w-full py-1.5 rounded-md text-[11px] font-medium text-sky-200 bg-[#122640] border border-sky-400/40 hover:border-sky-300 cursor-pointer"
                        >
                          Inspect {pop.speciesName}s
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Food Web & Nutrient Cycle Metrics */}
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Food Web & Nutrient Cycles
                    </h3>
                    <span className="text-[11px] font-mono-data text-slate-400">
                      Producers · Consumers · Decomposers
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <MeterBar label="Flora Biomass" value={state.foodWeb.floraBiomass} barColor="bg-emerald-400" />
                    <MeterBar label="Canopy Nectar & Fruit" value={state.foodWeb.nectarAndFruitIndex} barColor="bg-amber-400" />
                    <MeterBar label="Insect Prey Biomass" value={state.foodWeb.insectPreyIndex ?? 68} barColor="bg-yellow-400" />
                    <MeterBar label="Aquatic Plankton" value={state.foodWeb.aquaticPlanktonIndex} barColor="bg-cyan-400" />
                    <MeterBar label="Pollination Rate" value={state.foodWeb.pollinationRate} barColor="bg-lime-400" />
                    <MeterBar label="Decomposer Nutrients" value={state.foodWeb.detritusAndSoilNutrients} barColor="bg-orange-400" />
                    <MeterBar label="Water Quality" value={state.foodWeb.waterQualityIndex} barColor="bg-sky-400" />
                    <MeterBar label="Predator-Prey Pressure" value={state.foodWeb.predatorPreyPressure} barColor="bg-rose-400" />
                  </div>

                  <div className="pt-2 border-t border-slate-800">
                    <div className="text-xs font-semibold text-slate-200 mb-1.5">
                      Recent Ecological Events ({state.foodWeb.recentEcologicalEvents.length})
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {state.foodWeb.recentEcologicalEvents.slice(0, 8).map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-md bg-[#091324] border border-slate-800 px-2.5 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white truncate">{ev.title}</span>
                            <span className="text-[10px] font-mono-data text-slate-400 shrink-0">
                              Day {ev.day} · {ev.season}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">{ev.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Indirect Habitat Influence & Ecologically Validated Species Stewardship */}
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-white">
                      Habitat Influence & Stewardship
                    </h3>
                    <div className="mt-0.5 text-[11px] font-mono-data text-sky-300">
                      Target Site: {targetCoordsLabel}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Shape conditions indirectly—Wildlings remain autonomous and respond naturally to water, flora, shelter, and biome suitability.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {HABITAT_INFLUENCE_ACTIONS.map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => onApplyHabitatInfluence(item.kind, targetHabitatCoords)}
                        className="text-left rounded-lg bg-[#091324] border border-slate-700/80 hover:border-emerald-400/70 p-2.5 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          {item.icon}
                          <span>{item.label}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 leading-snug">{item.detail}</div>
                      </button>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-slate-200">
                      Introduce Compatible Species (Habitat-Validated)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ALL_FUNCTIONAL_SPECIES.map((spId) => (
                        <button
                          key={spId}
                          type="button"
                          onClick={() => onIntroduceSpecies(spId, targetHabitatCoords)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium text-slate-200 bg-[#12223a] border border-slate-700 hover:border-sky-400/60 cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-sm shrink-0"
                            style={{ backgroundColor: SPECIES_LABELS[spId].accent }}
                          />
                          <span>Introduce {SPECIES_LABELS[spId].name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {state.foodWeb.habitatInterventions.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <div className="text-xs font-semibold text-slate-200">
                        Active Habitat Structures ({state.foodWeb.habitatInterventions.length})
                      </div>
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                        {state.foodWeb.habitatInterventions.map((h) => (
                          <div
                            key={h.id}
                            className="flex items-center justify-between gap-2 rounded-md bg-[#091324] border border-slate-800 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="text-slate-100 font-medium truncate">{h.name}</div>
                              <div className="text-slate-400 font-mono-data">
                                {formatCoordinates(h.coords)} · Vitality {Math.round(h.vitality)}%
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onFocusCoordinates(h.coords, h.name, 3.15)}
                              className="px-2 py-1 rounded text-[11px] text-sky-200 bg-[#142a44] border border-sky-400/40 hover:border-sky-300 shrink-0 cursor-pointer"
                            >
                              Locate
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                    <span className="text-slate-300 font-medium">Future Taxonomy Roadmap (Architecture-Only):</span>{' '}
                    {Object.values(FUTURE_BIOLOGICAL_FAMILY_CONTRACTS)
                      .map((c) => c.family.charAt(0).toUpperCase() + c.family.slice(1))
                      .join(' · ')}
                    .
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW & WEATHER */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Planetary Ecosystem & Active Weather Cells */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Planetary Climate & Ecosystem
                  </h3>
                  <span className="text-xs font-mono-data text-sky-300">
                    {state.environment.season} · Year {state.environment.year}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <MeterBar
                    label="Global Moisture"
                    value={state.environment.globalMoistureIndex}
                    barColor="bg-sky-400"
                  />
                  <MeterBar
                    label="Flora Vitality"
                    value={state.environment.globalFloraVitality}
                    barColor="bg-emerald-400"
                  />
                  <MeterBar
                    label="Prey Population"
                    value={state.ecosystem.preyPopulationIndex}
                    barColor="bg-amber-400"
                  />
                  <MeterBar
                    label="Biodiversity Index"
                    value={state.ecosystem.biodiversityIndex}
                    barColor="bg-teal-400"
                  />
                </div>

                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-200">
                    Active Regional Weather Cells ({state.environment.weatherCells.length})
                  </div>
                  <div className="space-y-1.5">
                    {state.environment.weatherCells.map((cell) => (
                      <div
                        key={cell.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#091324] border border-slate-800 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-white truncate">
                            {cell.name}{' '}
                            <span className="uppercase text-[10px] font-mono-data text-sky-300">
                              [{cell.condition}]
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono-data">
                            {formatCoordinates(cell.coords)} · Wind {cell.windSpeedKmh} km/h ·{' '}
                            {cell.tempDeltaC >= 0 ? '+' : ''}
                            {cell.tempDeltaC}°C
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onFocusCoordinates(cell.coords, cell.name, 4.7)
                          }
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium text-sky-200 bg-[#142a44] border border-sky-400/40 hover:border-sky-300 shrink-0 cursor-pointer"
                        >
                          Locate
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Verdant Haven Settlement & Living Standards */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-white">
                      {state.settlement.name} Settlement
                    </h3>
                    <div className="text-[11px] text-slate-400 font-mono-data">
                      {formatCoordinates(state.settlement.coords)} · Pop {state.settlement.populationCount} · Energy{' '}
                      {state.settlement.energyCapacity} kW
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onFocusCoordinates(state.settlement.coords, state.settlement.name, 3.25)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#04101f] bg-amber-300 hover:bg-amber-200 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Focus Haven</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <MeterBar label="Nutrition" value={state.settlement.livingStandards.nutrition} barColor="bg-emerald-400" />
                  <MeterBar label="Water Safety" value={state.settlement.livingStandards.waterSafety} barColor="bg-sky-400" />
                  <MeterBar label="Healthcare" value={state.settlement.livingStandards.healthcare} barColor="bg-rose-400" />
                  <MeterBar label="Sanitation" value={state.settlement.livingStandards.sanitation} barColor="bg-cyan-400" />
                  <MeterBar label="Housing" value={state.settlement.livingStandards.housing} barColor="bg-amber-400" />
                  <MeterBar label="Education" value={state.settlement.livingStandards.education} barColor="bg-violet-400" />
                </div>

                <div className="pt-2 border-t border-slate-800">
                  <div className="text-xs font-semibold text-slate-200 mb-1.5">
                    Settlement Infrastructure ({state.settlement.structures.length})
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {state.settlement.structures.map((str) => (
                      <div
                        key={str.id}
                        className="rounded-md bg-[#091324] border border-slate-800 px-2.5 py-1.5 text-[11px] flex items-center justify-between"
                      >
                        <span className="text-slate-200 truncate">{str.name}</span>
                        <span className="font-mono-data text-emerald-300 ml-2">Lv.{str.level}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MULTI-SPECIES WILDLINGS & BIOLOGICAL INSPECTOR */}
          {activeTab === 'wildlings' && (
            <div className="space-y-3">
              {/* Species Filter Strip */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSpeciesFilter('all')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                    speciesFilter === 'all'
                      ? 'bg-[#16314c] border-sky-400/70 text-white'
                      : 'bg-[#0d1a2f] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  All Species ({state.wildlings.length})
                </button>
                {ALL_FUNCTIONAL_SPECIES.map((spId) => {
                  const count = state.wildlings.filter((w) => w.speciesId === spId).length;
                  const active = speciesFilter === spId;
                  return (
                    <button
                      key={spId}
                      type="button"
                      onClick={() => {
                        setSpeciesFilter(spId);
                        const match = state.wildlings.find((w) => w.speciesId === spId);
                        if (match) setSelectedWildlingId(match.id);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        active
                          ? 'bg-[#16314c] border-emerald-400/70 text-white'
                          : 'bg-[#0d1a2f] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-sm shrink-0"
                        style={{ backgroundColor: SPECIES_LABELS[spId].accent }}
                      />
                      <span>
                        {SPECIES_LABELS[spId].name} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Selector List */}
                <div className="space-y-2 max-h-[56dvh] overflow-y-auto pr-1">
                  {filteredWildlings.map((w) => {
                    const selected = selectedWildling?.id === w.id;
                    const isFollowed = followedWildlingId === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setSelectedWildlingId(w.id)}
                        className={`w-full text-left rounded-lg p-2.5 border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#13293f] border-emerald-400/70'
                            : 'bg-[#0d1a2f] border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-sm border border-white/30 shrink-0"
                              style={{ backgroundColor: w.genome.primaryColorHex }}
                            />
                            <span className="font-display text-sm font-semibold text-white truncate">
                              {w.name}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono-data text-emerald-300 capitalize shrink-0">
                            {w.activity}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400 font-mono-data">
                          <span className="truncate">
                            {w.speciesName} · {w.lifeStage}
                          </span>
                          <span>{isFollowed ? 'Following' : `Trust ${w.trustPlayer}`}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Individual Biological Inspector */}
                {selectedWildling && (
                  <div className="md:col-span-2 rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono-data text-emerald-300">
                          {selectedWildling.speciesName} · {selectedWildling.genome.bodyFamily} ·{' '}
                          {selectedWildling.genome.genomeId} · Gen {selectedWildling.genome.generation}
                        </div>
                        <h3 className="font-display text-lg font-semibold text-white">
                          {selectedWildling.name}{' '}
                          <span className="text-xs font-mono-data text-slate-400 font-normal capitalize">
                            ({selectedWildling.lifeStage} · {selectedWildling.ageDays.toFixed(1)}d ·{' '}
                            {selectedWildling.lineageLabel})
                          </span>
                        </h3>
                        <p className="text-xs text-slate-300 mt-0.5">{selectedWildling.statusNote}</p>
                        <div className="mt-1 text-[11px] font-mono-data text-sky-300">
                          Goal: {selectedWildling.currentGoal.replace(/_/g, ' ')} · Medium:{' '}
                          {selectedWildling.locomotion.medium} · {formatCoordinates(selectedWildling.coords)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onFollowWildling(selectedWildling.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#04101f] bg-emerald-300 hover:bg-emerald-200 cursor-pointer shrink-0"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>
                          {followedWildlingId === selectedWildling.id
                            ? 'Following Live'
                            : 'Follow Live on Globe'}
                        </span>
                      </button>
                    </div>

                    {/* Direct Player Interactions */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onWildlingAction(selectedWildling.id, 'observe')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-sky-200 bg-[#122640] border border-sky-400/50 hover:border-sky-300 min-h-[36px] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Observe Calmly</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onWildlingAction(selectedWildling.id, 'feed')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-amber-200 bg-[#272214] border border-amber-400/50 hover:border-amber-300 min-h-[36px] cursor-pointer"
                      >
                        <Utensils className="w-3.5 h-3.5" />
                        <span>Offer Food</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onWildlingAction(selectedWildling.id, 'shelter')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-emerald-200 bg-[#112922] border border-emerald-400/50 hover:border-emerald-300 min-h-[36px] cursor-pointer"
                      >
                        <Home className="w-3.5 h-3.5" />
                        <span>Provide Shelter</span>
                      </button>
                    </div>

                    {/* Needs + Genetic Morphology */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-200">Physiological Needs</div>
                        <MeterBar label="Health" value={selectedWildling.needs.health} barColor="bg-emerald-400" />
                        <MeterBar label="Satiety (Food)" value={selectedWildling.needs.hunger} barColor="bg-amber-400" />
                        <MeterBar label="Hydration" value={selectedWildling.needs.hydration} barColor="bg-sky-400" />
                        <MeterBar label="Energy" value={selectedWildling.needs.energy} barColor="bg-teal-400" />
                        <MeterBar label="Habitat Comfort" value={selectedWildling.needs.comfort} barColor="bg-cyan-400" />
                        {selectedWildling.speciesId === 'prismwing' ? (
                          <MeterBar
                            label="Flight Stamina"
                            value={selectedWildling.locomotion.flightStamina}
                            barColor="bg-lime-400"
                          />
                        ) : (
                          <MeterBar
                            label={
                              selectedWildling.speciesId === 'dewhopper'
                                ? 'Dermal Moisture'
                                : selectedWildling.speciesId === 'opalfin'
                                  ? 'Water Vitality'
                                  : 'Player Trust'
                            }
                            value={
                              selectedWildling.speciesId === 'forest_stalker'
                                ? selectedWildling.trustPlayer
                                : selectedWildling.needs.moisture
                            }
                            barColor="bg-violet-400"
                          />
                        )}
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-200">
                          Genetics, Morphology & Tradeoffs
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-data">
                          <div className="rounded bg-[#091324] px-2 py-1 text-slate-300">
                            Scale: {selectedWildling.genome.bodyScale}x
                          </div>
                          <div className="rounded bg-[#091324] px-2 py-1 text-slate-300">
                            Mass: {selectedWildling.genome.bodyMass}x
                          </div>
                          {selectedWildling.speciesId === 'prismwing' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-emerald-300">
                                Wingspan: {selectedWildling.genome.wingspan}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-sky-300">
                                Wing Area: {selectedWildling.genome.wingArea}x
                              </div>
                            </>
                          )}
                          {selectedWildling.speciesId === 'opalfin' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-cyan-300">
                                Fin Span: {selectedWildling.genome.finSpan}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-sky-300">
                                Hydro Slim: {selectedWildling.genome.hydroSlimness}x
                              </div>
                            </>
                          )}
                          {selectedWildling.speciesId === 'dewhopper' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-emerald-300">
                                Hind Power: {selectedWildling.genome.hindLegPower}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-lime-300">
                                Biolumen: {Math.round(selectedWildling.genome.bioluminescence * 100)}%
                              </div>
                            </>
                          )}
                          {selectedWildling.speciesId === 'forest_stalker' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-slate-300">
                                Limbs: {selectedWildling.genome.legLength}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-slate-300">
                                Muscle: {selectedWildling.genome.muscleMass}x
                              </div>
                            </>
                          )}
                          {selectedWildling.speciesId === 'emerald_runner' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-emerald-300">
                                Climb Grip: {(selectedWildling.genome.climbingGrip ?? 1.0).toFixed(2)}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-amber-300">
                                Heat Tol: {selectedWildling.genome.traits.heatTolerance}
                              </div>
                            </>
                          )}
                          {selectedWildling.speciesId === 'obsidian_shellback' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-orange-300">
                                Armor: {(selectedWildling.genome.armorThickness ?? 1.15).toFixed(2)}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-amber-300">
                                Heat Tol: {selectedWildling.genome.traits.heatTolerance}
                              </div>
                            </>
                          )}
                          {selectedWildling.speciesId === 'jewelback' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-teal-300">
                                Chitin: {(selectedWildling.genome.armorThickness ?? 0.95).toFixed(2)}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-cyan-300">
                                Iridescence: {Math.round((selectedWildling.genome.iridescence ?? 0.78) * 100)}%
                              </div>
                            </>
                          )}
                          {selectedWildling.speciesId === 'glimmerdart' && (
                            <>
                              <div className="rounded bg-[#091324] px-2 py-1 text-cyan-300">
                                4-Wing Span: {selectedWildling.genome.wingspan}x
                              </div>
                              <div className="rounded bg-[#091324] px-2 py-1 text-lime-300">
                                Flight Stamina: {Math.round(selectedWildling.locomotion.flightStamina)}%
                              </div>
                            </>
                          )}
                          <div className="rounded bg-[#091324] px-2 py-1 text-amber-300">
                            Agility {selectedWildling.genome.traits.agility}
                          </div>
                          <div className="rounded bg-[#091324] px-2 py-1 text-sky-300">
                            Endurance {selectedWildling.genome.traits.endurance}
                          </div>
                        </div>

                        <div className="rounded bg-[#091324] border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300">
                          {selectedWildling.genome.tradeoffSummary}
                        </div>

                        <div className="text-[11px] text-slate-400">
                          Personality:{' '}
                          <span className="text-slate-200 capitalize">
                            {selectedWildling.personality.temperament}
                          </span>{' '}
                          · Curiosity {selectedWildling.personality.curiosity} · Boldness{' '}
                          {selectedWildling.personality.boldness} · Trust {selectedWildling.trustPlayer}
                        </div>
                      </div>
                    </div>

                    {/* Mendelian Allele Loci & Mutations */}
                    {selectedWildling.genome.alleles.length > 0 && (
                      <div className="pt-2 border-t border-slate-800 space-y-1.5">
                        <div className="text-xs font-semibold text-slate-200">
                          Mendelian Alleles & Heritable Loci
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                          {selectedWildling.genome.alleles.map((al) => (
                            <div
                              key={al.locus}
                              className="rounded-md bg-[#091324] border border-slate-800 px-2.5 py-1.5"
                            >
                              <div className="text-slate-400 font-mono-data uppercase text-[10px]">
                                {al.locus.replace(/_/g, ' ')} ({al.alleleA}/{al.alleleB})
                              </div>
                              <div className="text-slate-100 font-medium truncate">
                                {al.expressedPhenotype}
                              </div>
                            </div>
                          ))}
                        </div>
                        {selectedWildling.genome.mutations.length > 0 && (
                          <div className="text-[11px] text-amber-300 font-mono-data">
                            Mutations: {selectedWildling.genome.mutations.join(' · ')}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Social Bonds & Memories */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                      <div>
                        <div className="text-xs font-semibold text-slate-200 mb-1">
                          Family & Social Bonds ({selectedWildling.socialBonds.length})
                        </div>
                        {selectedWildling.socialBonds.length === 0 ? (
                          <div className="text-xs text-slate-400">Solitary wanderer so far.</div>
                        ) : (
                          <div className="space-y-1">
                            {selectedWildling.socialBonds.slice(0, 4).map((b) => (
                              <div
                                key={`${b.targetId}-${b.kind}`}
                                className="flex items-center justify-between text-xs text-slate-300 bg-[#091324] rounded px-2 py-1"
                              >
                                <span className="truncate">
                                  {b.targetName} ·{' '}
                                  <span className="text-slate-400 capitalize">
                                    {b.kind.replace(/_/g, ' ')}
                                  </span>
                                </span>
                                <span className="font-mono-data text-emerald-300 ml-2">{b.affinity}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-slate-200 mb-1">Individual Memories</div>
                        <ul className="space-y-1 text-xs text-slate-300">
                          {selectedWildling.recentMemories.slice(0, 4).map((m, idx) => (
                            <li key={idx} className="truncate">
                              · {m}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2B: GENETICS, LINEAGES, BREEDING COMPATIBILITY & EVOLUTION TRENDS */}
          {activeTab === 'genetics' && (
            <div className="space-y-4">
              {/* Interactive Breeding Compatibility Checker */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                <div>
                  <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                    Breeding Compatibility &amp; Lineage Analyzer
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Evaluates cross-family barriers, relatedness &amp; inbreeding tradeoffs, maturity, and rare close-subfamily compatibility.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs text-slate-300">
                    <span className="block mb-1 font-medium">Individual A</span>
                    <select
                      aria-label="Select Individual A for Compatibility Check"
                      value={compareA?.id ?? ''}
                      onChange={(e) => setCompareWildlingAId(e.target.value)}
                      className="w-full rounded-lg bg-[#091324] border border-slate-700 px-2.5 py-2 text-xs text-white"
                    >
                      {state.wildlings.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} — {w.speciesName} (Gen {w.genome.generation})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs text-slate-300">
                    <span className="block mb-1 font-medium">Individual B</span>
                    <select
                      aria-label="Select Individual B for Compatibility Check"
                      value={compareB?.id ?? ''}
                      onChange={(e) => setCompareWildlingBId(e.target.value)}
                      className="w-full rounded-lg bg-[#091324] border border-slate-700 px-2.5 py-2 text-xs text-white"
                    >
                      {state.wildlings.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} — {w.speciesName} (Gen {w.genome.generation})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {compatibilityResult && (
                  <div
                    data-testid="compatibility-result-card"
                    className="rounded-lg bg-[#091324] border border-slate-700/80 p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold uppercase font-mono-data ${
                          compatibilityResult.category === 'fully_compatible'
                            ? 'text-emerald-300'
                            : compatibilityResult.category === 'compatible_with_limitations'
                              ? 'text-sky-300'
                              : compatibilityResult.category === 'limited_rare_compatibility'
                                ? 'text-amber-300'
                                : 'text-rose-300'
                        }`}
                      >
                        {compatibilityResult.category.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[11px] font-mono-data text-slate-300">
                        Fertility {Math.round(compatibilityResult.fertilityModifier * 100)}% · Viability{' '}
                        {Math.round(compatibilityResult.viabilityModifier * 100)}% · Relatedness{' '}
                        {Math.round(compatibilityResult.inbreedingCoeff * 100)}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {compatibilityResult.reason}
                    </p>
                  </div>
                )}
              </div>

              {/* Selected Individual Deep Genome & Ancestry Inspector */}
              {selectedWildling && (
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-white">
                        Genome &amp; Ancestry: {selectedWildling.name} ({selectedWildling.speciesName})
                      </h3>
                      <div className="text-[11px] font-mono-data text-slate-400 mt-0.5">
                        Root: {selectedWildling.genome.lineageRootId ?? selectedWildling.genome.genomeId} · Gen{' '}
                        {selectedWildling.genome.generation} · Inbreeding F=
                        {((selectedWildling.genome.inbreedingCoeff ?? 0) * 100).toFixed(0)}%
                        {selectedWildling.genome.isRareCross ? ' · Rare Close Cross' : ''}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono-data text-sky-300">
                      Parents:{' '}
                      {selectedWildling.genome.parentIds
                        ? selectedWildling.genome.parentIds.join(' × ')
                        : 'Wild Founder'}
                    </div>
                  </div>

                  {selectedWildling.genome.grandparentIds &&
                    selectedWildling.genome.grandparentIds.length > 0 && (
                      <div className="text-[11px] font-mono-data text-slate-400">
                        Grandparents: {selectedWildling.genome.grandparentIds.join(', ')}
                      </div>
                    )}

                  {selectedWildling.genome.environmentalModulation && (
                    <div className="rounded-md bg-[#091324] border border-emerald-500/30 px-2.5 py-1.5 text-xs text-emerald-200">
                      Phenotypic Plasticity: {selectedWildling.genome.environmentalModulation}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {selectedWildling.genome.alleles.map((al) => (
                      <div
                        key={al.locus}
                        className="rounded-md bg-[#091324] border border-slate-800 px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono-data text-slate-400">
                          <span className="uppercase">{al.locus.replace(/_/g, ' ')}</span>
                          <span className="text-sky-300">{al.dominance}</span>
                        </div>
                        <div className="text-slate-100 font-medium mt-0.5">{al.expressedPhenotype}</div>
                        <div className="text-[10px] font-mono-data text-slate-400 mt-0.5">
                          Alleles: {al.alleleA} / {al.alleleB}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Population Genetic Diversity & Autonomous Evolution Trends */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Population Diversity &amp; Autonomous Evolution
                  </h3>
                  <span className="text-[11px] font-mono-data text-slate-400">
                    Snapshots Logged: {(state.foodWeb.evolutionHistory ?? []).length}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {ALL_FUNCTIONAL_SPECIES.map((spId) => {
                    const pop = state.foodWeb.speciesPopulations[spId];
                    if (!pop) return null;
                    const diversity = pop.geneticDiversityIndex ?? 64;
                    return (
                      <div
                        key={spId}
                        className="rounded-lg bg-[#091324] border border-slate-800 p-2.5 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-white truncate">{pop.speciesName}</span>
                          <span className="font-mono-data text-[10px] text-sky-300">
                            Gen {(pop.avgGeneration ?? 1).toFixed(1)}
                          </span>
                        </div>
                        <MeterBar
                          label="Genetic Diversity"
                          value={diversity}
                          barColor={diversity >= 55 ? 'bg-emerald-400' : 'bg-amber-400'}
                        />
                        <div className="text-[10px] font-mono-data text-slate-400">
                          Mutations: {pop.mutationCount ?? 0} · Active: {pop.activeIndividualCount}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: HOMIES, COUNCIL, FACILITIES & FUNCTIONAL ORGANIZATIONS */}
          {activeTab === 'homies' && (
            <div className="space-y-4">
              {/* Top Community Command Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0d1a2f] border border-slate-800 px-4 py-3">
                <div>
                  <div className="text-sm font-display font-semibold text-white">
                    Verdant Haven Autonomous Community ({state.homies.length} Founders)
                  </div>
                  <div className="text-xs text-slate-300">
                    Autonomous needs, 9 skill domains, real facility travel, mentorship teaching, community council, and working guilds.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="convene-council-btn"
                    onClick={onConveneCouncil}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-amber-100 bg-[#182c44] border border-amber-400/50 hover:bg-[#1e3754] min-h-[36px] cursor-pointer"
                  >
                    <Landmark className="w-3.5 h-3.5 text-amber-300" />
                    <span>Convene Council</span>
                  </button>
                  <button
                    type="button"
                    onClick={onEncourageCollaboration}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#04101f] bg-sky-300 hover:bg-sky-200 min-h-[36px] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Encourage Collaboration</span>
                  </button>
                </div>
              </div>

              {/* Active Welfare Alerts Banner */}
              {state.settlement.welfareAlerts && state.settlement.welfareAlerts.length > 0 && (
                <div
                  data-testid="welfare-alerts-banner"
                  className="rounded-xl bg-[#241812] border border-amber-500/45 px-3.5 py-2.5 space-y-1"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Community Welfare Notices ({state.settlement.welfareAlerts.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-amber-100/90">
                    {state.settlement.welfareAlerts.map((alert) => (
                      <div key={alert.id} className="truncate">
                        <span className="font-mono-data uppercase text-[10px] text-amber-300 mr-1.5">
                          [{alert.area}]
                        </span>
                        {alert.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Community Council & Leadership Card */}
              {state.council && (
                <div
                  data-testid="community-council-card"
                  className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Landmark className="w-4 h-4 text-amber-300" />
                      <h3 className="font-display text-sm font-semibold text-white">
                        Community Council · Coordinator: {state.council.coordinatorName}
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono-data text-sky-300">
                      Session Day {state.council.lastSessionDay} · Priority:{' '}
                      {state.council.recommendedPriority.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5">
                      <div className="text-[10px] font-mono-data uppercase text-slate-400">
                        Active Issue &amp; Resolution
                      </div>
                      <div className="text-slate-100 font-medium mt-0.5">{state.council.activeProblem}</div>
                      <div className="text-emerald-200/90 mt-1">{state.council.activeDecision}</div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        Rule: {state.council.selectionRule}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5">
                      <div className="text-[10px] font-mono-data uppercase text-slate-400 mb-1">
                        Member Perspectives
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                        {state.council.memberStances.map((ms) => (
                          <div key={ms.homieId} className="truncate text-slate-300" title={ms.note}>
                            <span className="font-semibold text-white">{ms.homieName}</span>{' '}
                            <span
                              className={`font-mono-data text-[10px] uppercase ${
                                ms.stance === 'support'
                                  ? 'text-emerald-300'
                                  : ms.stance === 'caution'
                                    ? 'text-amber-300'
                                    : 'text-sky-300'
                              }`}
                            >
                              [{ms.stance}]
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Individual Homie Roster + Deep Inspector */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  {state.homies.map((h) => {
                    const selected = selectedHomie?.id === h.id;
                    const healthTag = h.healthStatus && h.healthStatus !== 'healthy' ? h.healthStatus : null;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        data-testid={`homie-card-${h.id}`}
                        onClick={() => setSelectedHomieId(h.id)}
                        className={`w-full text-left rounded-lg p-3 border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#13293f] border-sky-400/70'
                            : 'bg-[#0d1a2f] border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-sm shrink-0"
                              style={{ backgroundColor: h.tunicColorHex }}
                            />
                            <span className="font-display text-sm font-semibold text-white truncate">
                              {h.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono-data text-sky-300 capitalize shrink-0">
                            {h.specialty}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-300 truncate">
                          {h.currentTask?.label ?? h.activity.replace(/_/g, ' ')}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] font-mono-data text-slate-400">
                          <span>
                            {h.navigation?.state === 'traveling'
                              ? `Walking → ${(h.currentTask?.targetFacilityId ?? 'haven').replace('str-', '')}`
                              : (h.schedulePhase ?? 'active')}
                          </span>
                          <span className={healthTag ? 'text-amber-300 uppercase' : 'text-emerald-300'}>
                            {healthTag ?? `Rep ${Math.round(h.reputation ?? 60)}`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedHomie && (
                  <div
                    data-testid="homie-inspector"
                    className="md:col-span-2 rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-data text-sky-300 capitalize">
                          <span>
                            {selectedHomie.specialty} · Age {selectedHomie.ageYears}
                          </span>
                          {selectedHomie.workStyle && (
                            <span className="text-slate-400">· {selectedHomie.workStyle}</span>
                          )}
                          {selectedHomie.healthStatus && (
                            <span
                              className={`uppercase ${
                                selectedHomie.healthStatus === 'healthy'
                                  ? 'text-emerald-300'
                                  : 'text-amber-300'
                              }`}
                            >
                              · {selectedHomie.healthStatus}
                              {selectedHomie.ailmentLabel ? ` (${selectedHomie.ailmentLabel})` : ''}
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-lg font-semibold text-white">
                          {selectedHomie.name}
                        </h3>
                        <p className="text-xs text-slate-300 mt-0.5">{selectedHomie.statusLine}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onFocusCoordinates(selectedHomie.coords, selectedHomie.name, 3.05)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#04101f] bg-amber-300 hover:bg-amber-200 cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>Locate {selectedHomie.name}</span>
                      </button>
                    </div>

                    {/* 7 Human-Like Needs Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <MeterBar label="Energy / Rest" value={selectedHomie.needs.energy} barColor="bg-sky-400" />
                      <MeterBar label="Nutrition" value={selectedHomie.needs.nutrition} barColor="bg-emerald-400" />
                      <MeterBar label="Hydration" value={selectedHomie.needs.hydration} barColor="bg-cyan-400" />
                      <MeterBar label="Health" value={selectedHomie.needs.health} barColor="bg-rose-400" />
                      <MeterBar label="Safety" value={selectedHomie.needs.safety ?? 82} barColor="bg-teal-400" />
                      <MeterBar label="Social" value={selectedHomie.needs.social ?? 72} barColor="bg-amber-400" />
                      <MeterBar label="Purpose" value={selectedHomie.needs.purpose ?? 78} barColor="bg-violet-400" />
                      <MeterBar
                        label="Field Research"
                        value={selectedHomie.fieldResearchProgress ?? 0}
                        barColor="bg-indigo-400"
                      />
                    </div>

                    {/* Active Task, Travel State & Resumable Interrupted Task */}
                    {selectedHomie.currentTask && (
                      <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white">
                            Task: {selectedHomie.currentTask.label}
                          </span>
                          <span className="font-mono-data text-[10px] text-sky-300">
                            {selectedHomie.navigation?.state === 'traveling'
                              ? `Traveling to ${selectedHomie.currentTask.targetFacilityId.replace('str-', '')}`
                              : `At ${selectedHomie.currentTask.targetFacilityId.replace('str-', '')}`}
                            {selectedHomie.carryingItem ? ` · Carrying ${selectedHomie.carryingItem}` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Why: {selectedHomie.currentTask.reason}
                        </div>
                        <MeterBar
                          label={`Progress (${selectedHomie.currentTask.laborHours.toFixed(1)}h logged)`}
                          value={selectedHomie.currentTask.progress}
                          barColor="bg-sky-400"
                        />
                        {selectedHomie.interruptedTask && (
                          <div className="text-[11px] text-amber-300 font-mono-data">
                            Paused Task (will resume): {selectedHomie.interruptedTask.label} (
                            {Math.round(selectedHomie.interruptedTask.progress)}%)
                          </div>
                        )}
                      </div>
                    )}

                    {/* Direct Governance Task Assignment (with realistic polite refusal support) */}
                    <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-200">
                          Direct Task Directive
                        </span>
                        <span className="text-[10px] font-mono-data text-slate-400">
                          Mode: <span className="uppercase text-sky-300">{state.economy.controlMode}</span>
                          {state.economy.controlMode !== 'direct' ? ' (switch in Economy tab)' : ' · Homies may politely decline if exhausted/injured'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Direct Task Selection"
                          data-testid="direct-task-select"
                          value={directTaskKind}
                          onChange={(e) => setDirectTaskKind(e.target.value as HomieTaskKind)}
                          className="flex-1 min-w-[165px] rounded-md bg-[#0d1a2f] border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                        >
                          {DIRECT_TASK_OPTIONS.map((opt) => (
                            <option key={opt.kind} value={opt.kind}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          data-testid="assign-direct-task-btn"
                          onClick={() => {
                            const match =
                              DIRECT_TASK_OPTIONS.find((o) => o.kind === directTaskKind) ??
                              DIRECT_TASK_OPTIONS[0];
                            onAssignDirectTask(selectedHomie.id, match.kind, match.facilityId);
                          }}
                          className="px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-300 hover:bg-emerald-200 text-[#04101f] cursor-pointer"
                        >
                          Assign to {selectedHomie.name}
                        </button>
                      </div>
                      {selectedHomie.lastRefusalNote && (
                        <div className="text-[11px] text-amber-300">
                          Recent Response: {selectedHomie.lastRefusalNote}
                        </div>
                      )}
                    </div>

                    {/* 9 Skill Domains Progression Grid */}
                    {selectedHomie.skillDomains && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-200">
                          9 Practical Skill Domains (XP &amp; Efficiency Multipliers)
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {SKILL_DOMAIN_LABELS.map((dom) => {
                            const prog = selectedHomie.skillDomains?.[dom.id];
                            if (!prog) return null;
                            const pct = Math.min(100, Math.round((prog.xp / Math.max(1, prog.xpToNext)) * 100));
                            return (
                              <div
                                key={dom.id}
                                className="rounded bg-[#091324] border border-slate-800 px-2 py-1.5 text-[10px]"
                              >
                                <div className="flex items-center justify-between text-slate-200">
                                  <span className="truncate">{dom.label}</span>
                                  <span className="font-mono-data text-sky-300">Lv.{prog.level}</span>
                                </div>
                                <div className="mt-1 h-1 w-full rounded bg-slate-800 overflow-hidden">
                                  <div className="h-full bg-emerald-400" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Operation 8 & 9: Genetics, Lineage, Cold Adaptation, Autonomous Decision & Cultural Inheritance */}
                    {selectedHomie.genetics && selectedHomie.phenotype && (
                      <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5 space-y-2 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-emerald-200">
                            Genetics, Lineage &amp; Cultural Profile
                          </span>
                          <div className="flex flex-wrap gap-1.5 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-mono-data tabular-nums">
                              {selectedHomie.sex === 'female' ? '♀ Female' : '♂ Male'} · Age {selectedHomie.ageYears.toFixed(1)}y / 120y · {formatLifeStageLabel(selectedHomie.lifeStage ?? 'adult')} · Gen{' '}
                              {selectedHomie.familyFoundation?.generation ?? 1}
                            </span>
                            {selectedHomie.royalTitle && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/45">
                                {selectedHomie.royalTitle}
                              </span>
                            )}
                            {selectedHomie.phenotype.coldAdapted && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/35">
                                Cold-Adapted ({selectedHomie.phenotype.coldAdaptationRating})
                              </span>
                            )}
                            {selectedHomie.ancestryKind === 'homie_wildling_hybrid' && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-400/35">
                                Hybrid ({selectedHomie.hybridSpeciesId})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
                          <div className="rounded bg-slate-900/70 px-2 py-1">
                            <span className="text-slate-400">Strength / Endur:</span>{' '}
                            <span className="text-white font-mono-data">
                              {selectedHomie.phenotype.effectiveStrength} / {selectedHomie.phenotype.effectiveEndurance}
                            </span>
                          </div>
                          <div className="rounded bg-slate-900/70 px-2 py-1">
                            <span className="text-slate-400">Intel / Creat:</span>{' '}
                            <span className="text-white font-mono-data">
                              {selectedHomie.phenotype.effectiveIntelligence} / {selectedHomie.phenotype.effectiveCreativity}
                            </span>
                          </div>
                          <div className="rounded bg-slate-900/70 px-2 py-1">
                            <span className="text-slate-400">Birth Date:</span>{' '}
                            <span className="text-sky-200 font-mono-data">
                              {selectedHomie.birthDate?.formatted ?? `Est. -${Math.round(selectedHomie.ageYears)}y`}
                            </span>
                          </div>
                          <div className="rounded bg-slate-900/70 px-2 py-1">
                            <span className="text-slate-400">Crown Loyalty:</span>{' '}
                            <span className="text-emerald-200 font-mono-data">
                              {Math.round(selectedHomie.loyaltyToCrown ?? 80)}%
                            </span>
                          </div>
                        </div>

                        {selectedHomie.utilityDecisionReason && (
                          <div className="text-[11px] text-sky-200/95">
                            <span className="font-semibold text-slate-300">Decision Rationale:</span>{' '}
                            {selectedHomie.utilityDecisionReason}
                          </div>
                        )}

                        {selectedHomie.gestation && (
                          <div className="text-[11px] text-amber-200">
                            Gestation: {selectedHomie.gestation.progressPct}% ({selectedHomie.gestation.note})
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-800/80 text-[10px]">
                          <div>
                            <div className="font-semibold text-slate-300 mb-0.5">
                              Cultural Traditions (Learned, Separate from Genetics)
                            </div>
                            <div className="text-slate-400">
                              {(selectedHomie.culturalTraditionIds ?? []).length > 0
                                ? (selectedHomie.culturalTraditionIds ?? [])
                                    .map((tid) => state.culturalTraditions?.find((t) => t.id === tid)?.name ?? tid)
                                    .join(' · ')
                                : 'Learning local regional practices'}
                            </div>
                          </div>
                          <div>
                            <div className="font-semibold text-slate-300 mb-0.5">
                              Family &amp; Long-Term Memory
                            </div>
                            <div className="text-slate-400">
                              Parents: {(selectedHomie.parentIds ?? []).length || 'Founder'} · Children:{' '}
                              {(selectedHomie.childIds ?? []).length} · Partner:{' '}
                              {selectedHomie.partnerId
                                ? (state.homies.find((o) => o.id === selectedHomie.partnerId)?.name ??
                                  selectedHomie.partnerId)
                                : 'None'}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Operation 12: Individual Homie Wealth, Inventory, Assets & Household Ownership */}
                    {selectedHomie.economicProfile && (() => {
                      const prof = selectedHomie.economicProfile;
                      const hh = state.households?.find((item) => item.id === selectedHomie.householdId);
                      return (
                        <div className="rounded-lg bg-[#091324] border border-amber-400/25 p-2.5 space-y-2 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                              <Coins className="w-3.5 h-3.5" /> Personal Wealth, Inventory &amp; Assets
                            </span>
                            <span className="font-mono-data text-[11px] text-emerald-300 tabular-nums">
                              Net Worth: {Math.round(prof.netWorth)} · {prof.occupation}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] font-mono-data tabular-nums">
                            <div className="rounded bg-slate-900/70 px-2 py-1">
                              <span className="text-slate-400">Currency / Savings:</span>{' '}
                              <span className="text-white">{prof.currency.toFixed(1)} / {prof.savings.toFixed(1)}</span>
                            </div>
                            <div className="rounded bg-slate-900/70 px-2 py-1">
                              <span className="text-slate-400">Income / Exp:</span>{' '}
                              <span className="text-emerald-300">{Math.round(prof.incomeTotal)}</span> /{' '}
                              <span className="text-slate-300">{Math.round(prof.expensesTotal)}</span>
                            </div>
                            <div className="rounded bg-slate-900/70 px-2 py-1">
                              <span className="text-slate-400">Taxes Paid / Debt:</span>{' '}
                              <span className="text-amber-300">{prof.taxesPaidTotal.toFixed(1)}</span> /{' '}
                              <span className="text-rose-300">{prof.debts.toFixed(1)}</span>
                            </div>
                            <div className="rounded bg-slate-900/70 px-2 py-1">
                              <span className="text-slate-400">Inherited:</span>{' '}
                              <span className="text-sky-300">{prof.inheritedWealthTotal.toFixed(1)}</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 text-[10px]">
                            {(Object.keys(prof.inventory) as ResourceItemKey[]).map((key) => (
                              <div key={key} className="flex justify-between rounded bg-slate-950/70 px-2 py-0.5">
                                <span className="text-slate-400 truncate">{RESOURCE_LABELS[key]}</span>
                                <span className="font-mono-data text-slate-200 tabular-nums">
                                  {(prof.inventory[key] ?? 0).toFixed(1)}
                                </span>
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] text-slate-300 pt-1 border-t border-slate-800/70">
                            <div>
                              <span className="text-slate-400">Tools ({prof.toolsOwned.length}):</span>{' '}
                              {prof.toolsOwned.length > 0 ? prof.toolsOwned.join(', ') : 'None'} ·{' '}
                              <span className="text-slate-400">Properties:</span> {prof.propertyIds.length} ·{' '}
                              <span className="text-slate-400">Businesses:</span> {prof.businessIds.length}
                            </div>
                            <div>
                              <span className="text-slate-400">Household Pool:</span>{' '}
                              {hh
                                ? `${hh.name} (${hh.sharedCurrency.toFixed(1)} shared · ${hh.memberIds.length} members)`
                                : 'Independent'}
                            </div>
                          </div>

                          {prof.recentTransactions.length > 0 && (
                            <div className="pt-1 border-t border-slate-800/70 space-y-0.5 text-[10px] font-mono-data text-slate-400">
                              <div className="font-sans font-semibold text-slate-300">Recent Personal Ledger</div>
                              {prof.recentTransactions.slice(0, 3).map((tx) => (
                                <div key={tx.id} className="truncate">
                                  Y{tx.simYear} D{tx.simDay} [{tx.kind}] {tx.note}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Relationships, Knowledge & Field Notes */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800 text-xs">
                      <div>
                        <div className="font-semibold text-slate-200 mb-1">
                          Social Bonds ({selectedHomie.relationships.length})
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-300">
                          {selectedHomie.relationships.slice(0, 5).map((rel) => {
                            const other = state.homies.find((o) => o.id === rel.targetId);
                            return (
                              <li key={rel.targetId} className="truncate" title={rel.lastInteractionNote}>
                                <span className="text-white font-medium">{other?.name ?? rel.targetId}</span>{' '}
                                <span className="font-mono-data text-[10px] text-emerald-300">
                                  A:{Math.round(rel.affinity)} T:{Math.round(rel.trust ?? rel.affinity)}
                                </span>
                                {(rel.mentorship ?? 0) >= 20 && (
                                  <span className="ml-1 text-[10px] text-sky-300">[mentor]</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>

                      <div>
                        <div className="font-semibold text-slate-200 mb-1">
                          Known Concepts ({selectedHomie.knownKnowledgeIds.length})
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-300">
                          {selectedHomie.knownKnowledgeIds.slice(0, 5).map((kid) => {
                            const node = state.knowledge.find((k) => k.id === kid);
                            return (
                              <li key={kid} className="truncate">
                                · {node ? node.title : kid}
                              </li>
                            );
                          })}
                        </ul>
                      </div>

                      <div>
                        <div className="font-semibold text-slate-200 mb-1">
                          Field Notes &amp; Memories
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-300">
                          {(selectedHomie.longTermMemories && selectedHomie.longTermMemories.length > 0
                            ? selectedHomie.longTermMemories.slice(-4).map((m) => m.summary)
                            : selectedHomie.fieldNotes && selectedHomie.fieldNotes.length > 0
                              ? selectedHomie.fieldNotes.slice(0, 4).map((n) => `[${n.topic}] ${n.summary}`)
                              : selectedHomie.memories.slice(0, 4)
                          ).map((text, idx) => (
                            <li key={idx} className="truncate" title={text}>
                              · {text}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 5 Functional Organizations */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
                    <Award className="w-4 h-4 text-amber-300" />
                    <span>Functional Community Organizations ({state.organizations.length})</span>
                  </div>
                  <span className="text-[11px] font-mono-data text-slate-400">
                    Real inputs, labor hours, outputs &amp; inventories
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {state.organizations.map((org) => {
                    const fac = state.settlement.structures.find((s) => s.id === org.facilityId);
                    const invEntries = Object.entries(org.inventory ?? {}).slice(0, 3);
                    return (
                      <div
                        key={org.id}
                        data-testid={`org-card-${org.id}`}
                        className="rounded-lg bg-[#091324] border border-slate-800 p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-white truncate">
                            {org.name}
                          </span>
                          <span
                            className={`text-[10px] font-mono-data uppercase ${
                              org.operatingStatus === 'thriving'
                                ? 'text-emerald-300'
                                : org.operatingStatus === 'strained'
                                  ? 'text-amber-300'
                                  : 'text-sky-300'
                            }`}
                          >
                            {org.operatingStatus ?? 'active'}
                          </span>
                        </div>
                        {org.purpose && (
                          <p className="text-[11px] text-slate-300 leading-snug">{org.purpose}</p>
                        )}
                        <div className="flex items-center justify-between text-[10px] font-mono-data text-slate-400">
                          <span>Lead: {org.coordinatorName ?? org.founderName}</span>
                          <span>{(org.laborHoursLogged ?? 0).toFixed(1)}h labor</span>
                        </div>
                        <div className="text-[11px] text-slate-300 truncate">
                          Focus: {org.activeProject}
                        </div>
                        {org.inputs && org.outputs && (
                          <div className="text-[10px] font-mono-data text-slate-400 truncate">
                            In: {org.inputs.join(', ')} → Out: {org.outputs.join(', ')}
                          </div>
                        )}
                        {invEntries.length > 0 && (
                          <div className="text-[10px] font-mono-data text-emerald-300/90 truncate">
                            Stock: {invEntries.map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(' · ')}
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="flex-1">
                            <MeterBar
                              label={`Performance ${Math.round(org.performanceScore ?? org.projectProgress)}%`}
                              value={org.performanceScore ?? org.projectProgress}
                              barColor="bg-amber-400"
                            />
                          </div>
                          {fac?.facilityCoords && (
                            <button
                              type="button"
                              onClick={() => onFocusCoordinates(fac.facilityCoords!, fac.name, 3.05)}
                              className="px-2 py-1 rounded bg-[#13293f] border border-slate-700 text-[10px] text-sky-200 hover:border-sky-400 cursor-pointer shrink-0"
                            >
                              Locate
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Verdant Haven 6 Physical Facilities Strip */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
                    <Home className="w-4 h-4 text-emerald-300" />
                    <span>Verdant Haven Facilities ({state.settlement.structures.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onFocusCoordinates(state.settlement.coords, state.settlement.name, 3.05)}
                    className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    Fly to Settlement →
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {state.settlement.structures.map((fac) => (
                    <button
                      key={fac.id}
                      type="button"
                      onClick={() =>
                        onFocusCoordinates(fac.facilityCoords ?? state.settlement.coords, fac.name, 2.98)
                      }
                      className="text-left rounded-lg bg-[#091324] border border-slate-800 hover:border-sky-400/70 p-2.5 space-y-1 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">{fac.name}</div>
                      <div className="text-[10px] font-mono-data text-emerald-300">
                        Lv.{fac.level} · Cond {Math.round(fac.condition)}%
                      </div>
                      {fac.upgradeLabel && (
                        <div className="text-[10px] text-amber-300 truncate">{fac.upgradeLabel}</div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PROTOTYPE PIPELINE, TEACHING, KNOWLEDGE ATTRIBUTION & SPACE */}
          {activeTab === 'knowledge' && (
            <div className="space-y-4">
              {/* Multi-Stage Engineering Prototype Pipeline */}
              <div
                data-testid="prototype-pipeline-panel"
                className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-amber-300" />
                    <div>
                      <h3 className="font-display text-sm font-semibold text-white">
                        Active Prototype &amp; Engineering Pipeline ({state.prototypeProjects?.length ?? 0})
                      </h3>
                      <p className="text-xs text-slate-400">
                        Design → Material Gathering → Workshop Prototyping → Real Testing (including failure evidence &amp; redesign).
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onEncourageCollaboration}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#04101f] bg-emerald-300 hover:bg-emerald-200 cursor-pointer"
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>Host Symposium</span>
                  </button>
                </div>

                {!state.prototypeProjects || state.prototypeProjects.length === 0 ? (
                  <div className="rounded-lg bg-[#091324] border border-slate-800 p-3 text-xs text-slate-300">
                    Homies will start new workshop prototypes automatically as prerequisites and materials accumulate.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {state.prototypeProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="rounded-lg bg-[#091324] border border-slate-800 p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-white">
                            {proj.name}
                          </span>
                          <span
                            className={`text-[10px] font-mono-data uppercase ${
                              proj.stage === 'completed'
                                ? 'text-emerald-300'
                                : proj.stage === 'failed_with_evidence'
                                  ? 'text-amber-300'
                                  : 'text-sky-300'
                            }`}
                          >
                            {proj.stage.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Lead: <span className="text-white">{proj.leadHomieName}</span> · Trials:{' '}
                          {proj.testAttempts} · Outcome:{' '}
                          <span className="font-mono-data text-sky-300">
                            {proj.lastTestOutcome.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-data text-slate-400">
                          Materials ({proj.materialsConsumed ? 'consumed' : 'needed'}):{' '}
                          {proj.requiredMaterials
                            .map((m) => `${m.materialId.replace('mat-', '')} ×${m.amount}`)
                            .join(', ')}
                        </div>
                        <MeterBar
                          label={`Labor ${proj.laborHoursSpent.toFixed(1)} / ${proj.requiredLaborHours}h`}
                          value={proj.progress}
                          barColor={proj.stage === 'completed' ? 'bg-emerald-400' : 'bg-sky-400'}
                        />
                        {proj.lastTestNote && (
                          <p className="text-[11px] text-slate-400 leading-snug">{proj.lastTestNote}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Verified Procedural Inventions */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Hammer className="w-4 h-4 text-emerald-300" />
                  <h3 className="font-display text-sm font-semibold text-white">
                    Verified Inventions &amp; Settlement Upgrades ({state.inventions.length})
                  </h3>
                </div>

                {state.inventions.length === 0 ? (
                  <div className="rounded-lg bg-[#091324] border border-slate-800 p-3 text-xs text-slate-300">
                    Active prototypes are underway at Brannik&apos;s Workshop. Let simulation advance or click{' '}
                    <span className="text-emerald-300 font-semibold">Host Symposium</span> to witness Verdant Haven&apos;s first verified invention.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {state.inventions.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-lg bg-[#091324] border border-emerald-500/35 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-white">
                            {inv.name}
                          </span>
                          <span className="text-[10px] font-mono-data text-emerald-300 uppercase">
                            Day {inv.inventedDay} · {(inv.testOutcome ?? 'success').replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">{inv.description}</p>
                        <div className="text-[11px] text-sky-300">
                          Inventors: {inv.collaboratorNames.join(' & ')}
                        </div>
                        {inv.tangibleOutputs && inv.tangibleOutputs.length > 0 && (
                          <div className="text-[11px] text-emerald-200">
                            Tangible Outputs: {inv.tangibleOutputs.join(' · ')}
                          </div>
                        )}
                        <div className="text-[11px] text-amber-300/90">
                          Limitations: {inv.limitations.join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Spatially Grounded Teaching Sessions & Collective Knowledge Attribution */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-4">
                  {/* Teaching Log */}
                  <div
                    data-testid="teaching-sessions-panel"
                    className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5"
                  >
                    <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
                      <GraduationCap className="w-4 h-4 text-emerald-300" />
                      <span>Recent Teaching Sessions ({state.teachingSessions?.length ?? 0})</span>
                    </div>
                    {!state.teachingSessions || state.teachingSessions.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Experienced Homies mentor peers face-to-face at shared facilities during work and study phases.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {state.teachingSessions.slice(0, 6).map((ts) => (
                          <div
                            key={ts.id}
                            className="rounded-lg bg-[#091324] border border-slate-800 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white font-medium">
                                {ts.teacherName} → {ts.learnerName}
                              </span>
                              <span className="font-mono-data text-[10px] text-emerald-300">
                                +{ts.xpTransferred} XP · Day {ts.day}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-300 mt-0.5">
                              {ts.subjectDomain.replace(/_/g, ' ')} at {ts.locationName}
                              {ts.knowledgeTitle ? ` · Shared "${ts.knowledgeTitle}"` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Knowledge Network with Attribution Chains */}
                  <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
                      <BookOpen className="w-4 h-4 text-sky-300" />
                      <span>Collective Knowledge &amp; Attribution ({state.knowledge.length})</span>
                    </div>
                    <div className="space-y-2">
                      {state.knowledge.map((k) => (
                        <div
                          key={k.id}
                          className="rounded-lg bg-[#091324] border border-slate-800 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white">{k.title}</span>
                            <span className="font-mono-data uppercase text-[10px] text-sky-300">
                              {k.tier} · {Math.round(k.confidence ?? 68)}% conf
                            </span>
                          </div>
                          <p className="text-slate-300 mt-0.5">{k.summary}</p>
                          <div className="mt-1 text-[10px] text-slate-400 font-mono-data">
                            Discovered: {k.discovererName} · Evidence: {k.evidenceCount ?? k.experimentAttempts} · Taught:{' '}
                            {k.taughtCount ?? 0}×
                          </div>
                          {((k.appliedByNames && k.appliedByNames.length > 0) ||
                            (k.improvedByNames && k.improvedByNames.length > 0)) && (
                            <div className="mt-0.5 text-[10px] text-emerald-300 font-mono-data">
                              {k.appliedByNames && k.appliedByNames.length > 0
                                ? `Applied by: ${k.appliedByNames.join(', ')}`
                                : ''}
                              {k.improvedByNames && k.improvedByNames.length > 0
                                ? ` · Improved by: ${k.improvedByNames.join(', ')}`
                                : ''}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Material Science & Space Readiness */}
                <div className="space-y-4">
                  <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Material Science Registry
                    </h3>
                    <div className="space-y-1.5">
                      {state.materials.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-lg border px-3 py-2 text-xs ${
                            m.discovered
                              ? 'bg-[#091324] border-slate-800'
                              : 'bg-[#091324]/50 border-slate-800/60 opacity-65'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white">
                              {m.discovered ? m.name : `Uncharted ${m.family} sample`}
                            </span>
                            <span className="font-mono-data text-[11px] text-emerald-300">
                              {m.discovered ? `Stock ${m.stockpile}` : 'Undiscovered'}
                            </span>
                          </div>
                          {m.discovered && (
                            <div className="mt-0.5 text-[11px] text-slate-400 font-mono-data">
                              Str {m.properties.strength} · Therm {m.properties.thermalResistance} · Cond{' '}
                              {m.properties.conductivity} · Flex {m.properties.flexibility}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
                        <Rocket className="w-4 h-4 text-sky-300" />
                        <span>Interplanetary Space Readiness</span>
                      </div>
                      <span className="font-mono-data text-xs text-sky-300">
                        {state.spaceProgram.readinessScore}/100
                      </span>
                    </div>
                    <MeterBar
                      label={`Sister Worlds Cataloged: ${state.spaceProgram.astronomicalCatalogCount}/12`}
                      value={state.spaceProgram.readinessScore}
                      barColor="bg-sky-400"
                    />
                    <div className="space-y-1 text-[11px]">
                      {state.spaceProgram.milestones.map((ms) => (
                        <div
                          key={ms.id}
                          className={`flex items-center justify-between rounded px-2 py-1 ${
                            ms.unlocked ? 'bg-[#10293d] text-emerald-200' : 'bg-[#091324] text-slate-400'
                          }`}
                        >
                          <span>
                            {ms.order}. {ms.name}
                          </span>
                          <span className="font-mono-data">
                            {ms.unlocked ? 'Unlocked' : `Req ${ms.requiredReadiness}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: EARLY ECONOMY, EXCHANGE LEDGER, CONTRIBUTIONS & GOVERNANCE */}
          {activeTab === 'economy' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Civilization Control Mode */}
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Civilization Governance Mode
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {CONTROL_MODE_INFO.map((m) => {
                      const active = state.economy.controlMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          data-testid={`gov-mode-${m.id}`}
                          onClick={() => onSetControlMode(m.id)}
                          aria-pressed={active}
                          className={`text-left rounded-lg p-2.5 border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#14304a] border-sky-400 text-white'
                              : 'bg-[#091324] border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs font-semibold">{m.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                            {m.summary}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Guidance Priority */}
                  <div className="pt-2 border-t border-slate-800">
                    <div className="text-xs font-semibold text-slate-200 mb-1.5">
                      Settlement Priority Focus
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {GUIDANCE_OPTIONS.map((opt) => {
                        const active = state.economy.guidancePriority === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSetGuidancePriority(opt.id)}
                            aria-pressed={active}
                            className={`px-2.5 py-1.5 rounded-md text-xs border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#19354d] border-emerald-400 text-emerald-200'
                                : 'bg-[#091324] border-slate-800 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Monetary Stage & Direct Treasury Allocations */}
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Early-Economy Reserves &amp; Treasury
                    </h3>
                    <span className="text-xs font-mono-data text-amber-300">
                      Treasury: {state.economy.communityTreasury}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5">
                      <div className="text-[11px] text-slate-400">Exchange Stage</div>
                      <div className="font-semibold text-white capitalize mt-0.5">
                        {state.economy.monetaryStage.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5">
                      <div className="text-[11px] text-slate-400">Unit of Exchange</div>
                      <div className="font-semibold text-sky-200 mt-0.5">
                        {state.economy.currencyName}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5">
                      <div className="text-[11px] text-slate-400">Water Safety / Sanitation</div>
                      <div className="font-mono-data text-emerald-300 mt-0.5">
                        {Math.round(state.settlement.livingStandards.waterSafety)} /{' '}
                        {Math.round(state.settlement.livingStandards.sanitation)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#091324] border border-slate-800 p-2.5">
                      <div className="text-[11px] text-slate-400">Healthcare / Nutrition</div>
                      <div className="font-mono-data text-sky-200 mt-0.5">
                        {Math.round(state.settlement.livingStandards.healthcare)} /{' '}
                        {Math.round(state.settlement.livingStandards.nutrition)}
                      </div>
                    </div>
                  </div>

                  {/* Direct Management Actions */}
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">
                        Direct Treasury Allocations (Cost: 40)
                      </span>
                      {state.economy.controlMode !== 'direct' && (
                        <span className="text-[11px] text-slate-400">
                          Switch to Direct Mode to unlock
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={state.economy.controlMode !== 'direct' || state.economy.communityTreasury < 40}
                        onClick={() => onDirectAllocation('food_water')}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#13293f] border border-emerald-400/50 text-emerald-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Stock Food &amp; Water
                      </button>
                      <button
                        type="button"
                        disabled={state.economy.controlMode !== 'direct' || state.economy.communityTreasury < 40}
                        onClick={() => onDirectAllocation('ore_tools')}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#13293f] border border-amber-400/50 text-amber-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Boost Ore &amp; Tools
                      </button>
                      <button
                        type="button"
                        disabled={state.economy.controlMode !== 'direct' || state.economy.communityTreasury < 40}
                        onClick={() => onDirectAllocation('research_grant')}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#13293f] border border-sky-400/50 text-sky-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Fund Research Grant
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Real Early-Economy Exchange Ledger & Individual Contributions */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div
                  data-testid="exchange-ledger-panel"
                  className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Real Exchange &amp; Allocation Ledger ({state.economy.exchangeLedger?.length ?? 0})
                    </h3>
                    <span className="text-[10px] font-mono-data text-emerald-300 uppercase">Live</span>
                  </div>
                  {!state.economy.exchangeLedger || state.economy.exchangeLedger.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Real community harvests, guild transfers, and barter allocations will log here as Homies work.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {state.economy.exchangeLedger.slice(0, 10).map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-lg bg-[#091324] border border-slate-800 px-2.5 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-white font-medium truncate">
                              {entry.fromLabel} → {entry.toLabel}
                            </span>
                            <span className="font-mono-data text-[10px] text-amber-300 shrink-0">
                              ×{entry.quantity} {entry.itemLabel} · D{entry.day}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">{entry.note}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Per-Homie Contribution Records */}
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <HeartPulse className="w-4 h-4 text-emerald-300" />
                      <h3 className="font-display text-sm font-semibold text-white">
                        Community Contribution Records
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono-data text-slate-400">
                      Food / Water / Mat / Craft / Care / Sci
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {Object.entries(state.economy.contributionRecords ?? {}).map(([hid, rec]) => (
                      <div
                        key={hid}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#091324] border border-slate-800 px-3 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-white">{rec.homieName}</span>
                        <span className="font-mono-data text-[11px] text-slate-300">
                          {rec.foodUnits} / {rec.waterUnits} / {rec.materialUnits} / {rec.craftUnits} /{' '}
                          {rec.careUnits} / {rec.researchUnits}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Operation 12: Households, Autonomous Businesses & Audited Double-Entry Ledger */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Distinct Households ({state.households?.length ?? 0})
                    </h3>
                    <span className="text-[10px] font-mono-data text-slate-400">
                      Separate from private wealth
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto mv-scroll">
                    {(state.households ?? []).map((hh) => (
                      <div
                        key={hh.id}
                        className="rounded-lg bg-[#091324] border border-slate-800 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">{hh.name}</span>
                          <span className="font-mono-data text-emerald-300 tabular-nums">
                            {hh.sharedCurrency.toFixed(1)} shared
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {hh.memberIds.length} members · {hh.sharedPropertyIds.length} properties · Food{' '}
                          {(hh.sharedInventory.food ?? 0).toFixed(1)} · Timber {(hh.sharedInventory.timber ?? 0).toFixed(1)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Autonomous Homie Businesses ({state.businesses?.length ?? 0})
                    </h3>
                    <span className="text-[10px] font-mono-data text-amber-300">
                      Private ownership &amp; payroll
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto mv-scroll">
                    {(state.businesses ?? []).map((biz) => (
                      <div
                        key={biz.id}
                        className="rounded-lg bg-[#091324] border border-slate-800 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white truncate">{biz.name}</span>
                          <span className="font-mono-data text-sky-300 tabular-nums shrink-0">
                            Cap {biz.operatingCapital.toFixed(1)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 font-mono-data tabular-nums">
                          Owner: {biz.ownerName} ({biz.kind.replace(/_/g, ' ')}) · Rev {biz.lifetimeRevenue.toFixed(1)} · Exp {biz.lifetimeExpenses.toFixed(1)} · Tax {biz.lifetimeTaxesPaid.toFixed(1)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {state.auditedLedger && state.auditedLedger.length > 0 && (
                <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Audited Double-Entry Economic Ledger ({state.auditedLedger.length})
                    </h3>
                    <span className="text-[10px] font-mono-data text-emerald-300">
                      Balanced transfers · Zero duplication
                    </span>
                  </div>
                  <div className="space-y-1 max-h-48 overflow-y-auto mv-scroll text-[10px] font-mono-data tabular-nums">
                    {state.auditedLedger.slice(0, 16).map((tx) => (
                      <div
                        key={tx.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#091324] border border-slate-800 px-2.5 py-1"
                      >
                        <span className="text-slate-200 truncate">
                          Y{tx.simYear} D{tx.simDay} [{tx.kind}] {tx.fromLabel} → {tx.toLabel}
                        </span>
                        <span className="text-amber-300 shrink-0">
                          {tx.currencyAmount > 0 ? `${tx.currencyAmount.toFixed(1)} cur` : ''}
                          {tx.resourceKey && tx.resourceAmount
                            ? ` ${tx.resourceAmount.toFixed(1)} ${tx.resourceKey.replace(/_/g, ' ')}`
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dynamic Supply-and-Demand Commodity Table */}
              <div className="rounded-xl bg-[#0d1a2f] border border-slate-800 p-4">
                <h3 className="font-display text-sm font-semibold text-white mb-2">
                  Live Supply &amp; Demand Market
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-mono-data">
                        <th className="py-1.5 pr-3">Commodity</th>
                        <th className="py-1.5 px-2">Supply</th>
                        <th className="py-1.5 px-2">Demand</th>
                        <th className="py-1.5 px-2">Output/Day</th>
                        <th className="py-1.5 px-2">Market Price</th>
                        <th className="py-1.5 pl-2">Trend</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {commoditiesList.map((c) => (
                        <tr key={c.id} className="text-slate-200">
                          <td className="py-2 pr-3 font-medium">{c.name}</td>
                          <td className="py-2 px-2 font-mono-data">{c.supply}</td>
                          <td className="py-2 px-2 font-mono-data">{c.demand}</td>
                          <td className="py-2 px-2 font-mono-data text-emerald-300">
                            +{c.productionPerDay} / -{c.consumptionPerDay}
                          </td>
                          <td className="py-2 px-2 font-mono-data text-white">
                            {c.currentPrice.toFixed(1)}
                          </td>
                          <td
                            className={`py-2 pl-2 font-mono-data capitalize ${
                              c.priceTrend === 'rising'
                                ? 'text-amber-300'
                                : c.priceTrend === 'falling'
                                  ? 'text-emerald-300'
                                  : 'text-slate-400'
                            }`}
                          >
                            {c.priceTrend}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Honest Architecture-Only Future Economic Foundations */}
              {state.economy.futureEconomicFoundations && (
                <div
                  data-testid="future-economy-architecture-card"
                  className="rounded-xl bg-[#091324] border border-slate-800 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-slate-200 uppercase tracking-wide">
                      Future Economic Modules — Architecture Foundations Only
                    </span>
                    <span className="text-[10px] font-mono-data text-slate-400 uppercase">
                      Not Active in Simulation Yet
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                    {state.economy.futureEconomicFoundations.plannedModules.map((mod) => (
                      <div
                        key={mod.id}
                        className="rounded-lg bg-[#0d1a2f]/70 border border-slate-800/80 p-2.5"
                      >
                        <div className="font-semibold text-slate-200">{mod.name}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                          {mod.summary}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* Physical Stockpiles, Food Spoilage & Carrier Loads Inspector (Mirrors 3D World) */}
              {(state.physicalStockpiles?.length ?? 0) > 0 && (
                <div
                  data-testid="physical-stockpiles-inspector"
                  className="rounded-xl bg-[#0b1629] border border-emerald-500/30 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-emerald-200 uppercase tracking-wide">
                      Physical Stockpiles &amp; Food Preservation (Mirrored in 3D)
                    </span>
                    <span className="text-[10px] font-mono-data text-slate-400 tabular-nums">
                      Spoiled Total: {(state.resourceAudit?.totalSpoiled ?? 0).toFixed(1)} · Conservation:{' '}
                      <strong className={state.resourceAudit?.conservationOk !== false ? 'text-emerald-300' : 'text-rose-300'}>
                        {state.resourceAudit?.conservationOk !== false ? 'VERIFIED' : 'CLAMPED'}
                      </strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {(state.clans ?? []).map((clan) => {
                      const clanPiles = (state.physicalStockpiles ?? []).filter(
                        (s) => s.clanId === clan.id,
                      );
                      return (
                        <div
                          key={clan.id}
                          className="rounded-lg bg-[#0d1a2f]/90 border border-slate-800 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1 text-xs">
                            <span className="font-semibold text-white truncate">{clan.name}</span>
                            <span className="text-[10px] font-mono-data text-sky-300 capitalize">
                              {clan.activePreservationMethod.replace(/_/g, ' ')}
                            </span>
                          </div>
                          {clanPiles.map((sp) => {
                            const pct = Math.round(sp.visualFillRatio * 100);
                            return (
                              <div key={sp.id} className="space-y-0.5">
                                <div className="flex items-center justify-between text-[10px] font-mono-data tabular-nums text-slate-300">
                                  <span className="truncate">{sp.resourceKey.replace(/_/g, ' ')}</span>
                                  <span>
                                    {sp.quantity.toFixed(1)}/{sp.capacity} ({pct}%)
                                    {sp.resourceKey === 'food' ? ` · ${Math.round(sp.freshnessPct)}% fresh` : ''}
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      sp.resourceKey === 'food' && sp.freshnessPct < 50
                                        ? 'bg-amber-400'
                                        : 'bg-emerald-400'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Perceptual Homie-Wildling Encounters & 3-Layer Learning Summary */}
              {(state.homieWildlingEncounters?.length ?? 0) > 0 && (
                <div className="rounded-xl bg-[#0b1629] border border-sky-500/25 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-semibold text-sky-200 uppercase tracking-wide">
                      Recent Wildlife Encounters &amp; Ecological Learning
                    </span>
                    <span className="text-[10px] font-mono-data text-slate-400">
                      {state.learningTelemetry?.socialTeachingSuccesses ?? 0} taught ·{' '}
                      {state.learningTelemetry?.personalBreakthroughsTotal ?? 0} breakthroughs
                    </span>
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto text-[11px] text-slate-300">
                    {(state.homieWildlingEncounters ?? []).slice(0, 6).map((enc) => (
                      <div key={enc.id} className="rounded bg-slate-950/60 border border-slate-800 px-2 py-1">
                        <span className="font-mono-data text-[10px] text-sky-300">Day {enc.day} · </span>
                        {enc.outcome}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: WORLD CHRONICLE */}
          {activeTab === 'chronicle' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'life', 'science', 'society', 'weather', 'player'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setChronicleFilter(cat)}
                    className={`px-3 py-1 rounded-md text-xs capitalize border cursor-pointer ${
                      chronicleFilter === cat
                        ? 'bg-[#16314c] border-sky-400 text-white'
                        : 'bg-[#0d1a2f] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                {filteredChronicle.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg bg-[#0d1a2f] border border-slate-800 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-mono-data text-sky-300">
                        <span className="uppercase">{ev.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Day {ev.day} ({ev.season})
                        </span>
                      </div>
                      <div className="font-display text-sm font-semibold text-white mt-0.5">
                        {ev.title}
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">{ev.detail}</p>
                    </div>
                    {ev.actors.length > 0 && (
                      <div className="text-[11px] text-slate-400 shrink-0 font-mono-data">
                        {ev.actors.slice(0, 3).join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'kingdom' && (
            <KingdomPanel
              state={state}
              selectedRegionCoords={selectedRegionCoords}
              onSelectHomie={(hid) => {
                setSelectedHomieId(hid);
                setActiveTab('homies');
              }}
              onFocusCoordinates={onFocusCoordinates}
              onSetGlobalTaxRate={(rate) => onSetGlobalTaxRate?.(rate)}
              onSetCategoryTaxOverride={(cat, rate) => onSetCategoryTaxOverride?.(cat, rate)}
              onToggleRoyalLaw={(lawId) => onToggleRoyalLaw?.(lawId)}
              onSpendRoyalTreasury={(purpose, amount, projectId) =>
                onSpendRoyalTreasury?.(purpose, amount, projectId)
              }
              onToggleSovereignControl={(mode) => onToggleSovereignControl?.(mode)}
              onIssueSovereignOrder={(kind, opts) => onIssueSovereignOrder?.(kind, opts)}
            />
          )}

          {activeTab === 'genealogy' && (
            <FamilyTreePanel
              state={state}
              initialSelectedPersonId={selectedHomieId}
              onFocusCoordinates={onFocusCoordinates}
              onSelectHomie={(hid) => {
                setSelectedHomieId(hid);
                setActiveTab('homies');
              }}
              onStudySpeciesCompatibility={(sp) => onStudySpeciesCompatibility?.(sp)}
            />
          )}

          {activeTab === 'construction' && (
            <ConstructionPanel
              state={state}
              onFocusCoordinates={onFocusCoordinates}
              onProposeConstruction={(kind, regionId) => onProposeConstruction?.(kind, regionId)}
            />
          )}
        </div>
      </div>
    </div>
  );
};
