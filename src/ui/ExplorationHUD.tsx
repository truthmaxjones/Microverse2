import React from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Globe,
  Hammer,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Radar,
  RotateCcw,
  Settings,
  Sprout,
  Sun,
  Volume2,
  VolumeX,
  Video,
  Waves,
  X,
} from 'lucide-react';
import type {
  DiscoverableFeature,
  DiscoveryRecord,
  EnvironmentControlsState,
  GeoCoordinates,
  SelectedRegionInfo,
} from '../types/game';
import type {
  HabitatSculptToolId,
  LivingUniverseState,
  SimulationSpeed,
  WildlingIndividual,
} from '../types/livingUniverse';
import type { PlanetOverlayMode } from '../types/planetary';
import type { ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import {
  biomeDisplayName,
  categoryDisplayName,
  formatCoordinates,
} from '../procedural/planetGenerator';
import { inspectLocalEarthRegion } from '../planetary/planetaryIntegration';
import type { ScaleTelemetryUpdate } from '../engine/PlanetViewport';
import { HabitatSculptBar } from './HabitatSculptBar';
import { SIMULATION_SPEEDS, formatCalendarDate } from '../simulation/simulationClock';

export interface AutosaveIndicatorState {
  status: 'idle' | 'saving' | 'saved' | 'error';
  timeLabel?: string;
  error?: string;
}

interface ExplorationHUDProps {
  planetName: string;
  seed: string;
  solarTimeHours: number;
  discoveredCount: number;
  totalFeatures: number;
  selectedRegion: SelectedRegionInfo | null;
  isScanning: boolean;
  scanProgress: number;
  scanStatusMessage: string | null;
  recentDiscovery: DiscoveryRecord | null;
  discoveredFeatureIds: ReadonlySet<string>;
  envState: EnvironmentControlsState;
  muted: boolean;
  hudHidden: boolean;
  dockExpanded: boolean;
  isFullscreen: boolean;
  nextUndiscoveredFeature: DiscoverableFeature | null;
  livingUniverse: LivingUniverseState;
  followedWildling: WildlingIndividual | null;
  generator: ProceduralPlanetGenerator;
  sculptModeActive: boolean;
  selectedSculptTool: HabitatSculptToolId;
  sculptFeedback: string | null;
  onToggleSculptMode: () => void;
  onSelectSculptTool: (tool: HabitatSculptToolId) => void;
  onApplySculpt: (tool: HabitatSculptToolId) => void;
  onUndoSculpt: () => void;
  onStartScan: () => void;
  onClearSelection: () => void;
  onFocusNextSignal: () => void;
  onFocusHaven: () => void;
  onStopFollowing: () => void;
  onInspectFollowedWildling: () => void;
  onDismissRecentDiscovery: () => void;
  onOpenUniverse: () => void;
  onOpenLivingWorld: () => void;
  onOpenJournal: () => void;
  onOpenSettings: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onToggleHudHidden: () => void;
  onToggleDockExpanded: () => void;
  onUpdateEnv: (patch: Partial<EnvironmentControlsState>) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetCamera: () => void;
  scaleTelemetry: ScaleTelemetryUpdate;
  onOpenPlanetScience: () => void;
  onSetOverlayMode: (mode: PlanetOverlayMode) => void;
  onToggleCutaway: () => void;
  onDiveUnderwater: (coords: GeoCoordinates) => void;
  onExitUnderwater: () => void;
  onSetSimulationSpeed: (speed: SimulationSpeed) => void;
  autosaveStatus: AutosaveIndicatorState;
  onToggleSovereignControl?: () => void;
  onOpenFamilyTree?: () => void;
}

function formatSolarClock(hours: number): string {
  const normalized = ((hours % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const ExplorationHUD: React.FC<ExplorationHUDProps> = ({
  planetName,
  seed,
  solarTimeHours,
  discoveredCount,
  totalFeatures,
  selectedRegion,
  isScanning,
  scanProgress,
  scanStatusMessage,
  recentDiscovery,
  discoveredFeatureIds,
  envState,
  muted,
  hudHidden,
  dockExpanded,
  isFullscreen,
  nextUndiscoveredFeature,
  livingUniverse,
  followedWildling,
  generator,
  sculptModeActive,
  selectedSculptTool,
  sculptFeedback,
  onToggleSculptMode,
  onSelectSculptTool,
  onApplySculpt,
  onUndoSculpt,
  onStartScan,
  onClearSelection,
  onFocusNextSignal,
  onFocusHaven,
  onStopFollowing,
  onInspectFollowedWildling,
  onDismissRecentDiscovery,
  onOpenUniverse,
  onOpenLivingWorld,
  onOpenJournal,
  onOpenSettings,
  onToggleMute,
  onToggleFullscreen,
  onToggleHudHidden,
  onToggleDockExpanded,
  onUpdateEnv,
  onZoomIn,
  onZoomOut,
  onResetCamera,
  scaleTelemetry,
  onOpenPlanetScience,
  onSetOverlayMode,
  onToggleCutaway,
  onDiveUnderwater,
  onExitUnderwater,
  onSetSimulationSpeed,
  autosaveStatus,
  onToggleSovereignControl,
  onOpenFamilyTree,
}) => {
  const nearbyFeature = selectedRegion?.nearbyFeature ?? null;
  const nearbyAlreadyDiscovered = nearbyFeature ? discoveredFeatureIds.has(nearbyFeature.id) : false;
  const activeSpeciesCount = new Set(livingUniverse.wildlings.map((w) => w.speciesId)).size;
  const localEarthInspect = React.useMemo(() => {
    if (!selectedRegion) return null;
    return inspectLocalEarthRegion(
      generator,
      selectedRegion.coords,
      livingUniverse.earthState,
      livingUniverse.settlement.coords,
      livingUniverse.environment.simDay,
    );
  }, [
    selectedRegion,
    generator,
    livingUniverse.earthState,
    livingUniverse.settlement.coords,
    livingUniverse.environment.simDay,
  ]);

  const scaleBadgeText = scaleTelemetry.underwaterActive
    ? `Submerged · ${Math.round(Math.abs(scaleTelemetry.altitudeKm) * 1000).toLocaleString()}m`
    : `${scaleTelemetry.scaleTier.charAt(0).toUpperCase()}${scaleTelemetry.scaleTier.slice(1)} · ${Math.round(scaleTelemetry.altitudeKm).toLocaleString()} km`;

  if (hudHidden) {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none flex items-start justify-end safe-pad-top safe-pad-x">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleHudHidden();
          }}
          aria-label="Show Interface"
          className="pointer-events-auto inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-[#091222]/90 border border-slate-700/70 hover:border-sky-400/70 min-h-[40px] cursor-pointer"
        >
          <Eye className="w-4 h-4" />
          <span>Show HUD</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-pad-top safe-pad-bottom safe-pad-x">
      {/* TOP PERIMETER BAR: Compact Left Planet Identity + Compact Right Utility Icons */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Top-Left Compact World Readout + Universal Clock + Speed Strip */}
        <div className="pointer-events-auto rounded-lg bg-[#091222]/92 border border-slate-700/75 px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-lg min-w-0 max-w-[66vw] sm:max-w-[540px] overflow-hidden">
          <div className="flex items-baseline gap-1.5 sm:gap-2 whitespace-nowrap">
            <h1 className="font-display text-sm sm:text-base font-semibold text-white leading-none shrink-0">
              {planetName}
            </h1>
            <span className="text-[10px] sm:text-xs text-emerald-300 font-mono-data tabular-nums truncate">
              {formatCalendarDate(
                livingUniverse.simulationClock?.totalSimHours ??
                  (Math.max(1, livingUniverse.environment.simDay) - 1) * 24 +
                    livingUniverse.environment.simHour,
              ).formatted}
            </span>
            <span
              data-testid="autosave-status-indicator"
              className={`ml-auto text-[10px] font-mono-data shrink-0 tabular-nums ${
                autosaveStatus.status === 'error'
                  ? 'text-rose-300'
                  : autosaveStatus.status === 'saving'
                    ? 'text-amber-300'
                    : 'text-slate-400'
              }`}
              title={autosaveStatus.error ?? 'Local world autosave status'}
            >
              {autosaveStatus.status === 'saving'
                ? 'Saving…'
                : autosaveStatus.status === 'error'
                  ? 'Save Error'
                  : autosaveStatus.status === 'saved' && autosaveStatus.timeLabel
                    ? `Saved ${autosaveStatus.timeLabel}`
                    : formatSolarClock(solarTimeHours)}
            </span>
          </div>

          <div className="mt-0.5 flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] text-slate-400 font-mono-data whitespace-nowrap overflow-hidden tabular-nums">
            <span className="text-sky-300 shrink-0">
              {discoveredCount}/{totalFeatures}
            </span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="text-emerald-300 truncate">
              {livingUniverse.wildlings.length} Wildlings · {activeSpeciesCount} Sp · {livingUniverse.homies.length} Homies
            </span>
            {livingUniverse.royalTreasury && (
              <>
                <span aria-hidden="true" className="hidden md:inline shrink-0">·</span>
                <span className="hidden md:inline text-amber-300 shrink-0">
                  Treasury {Math.round(livingUniverse.royalTreasury.currency)}
                </span>
              </>
            )}
            <span aria-hidden="true" className="hidden xl:inline shrink-0">·</span>
            <span className="hidden xl:inline text-sky-200 shrink-0">
              {scaleBadgeText}
            </span>
            <span aria-hidden="true" className="hidden 2xl:inline shrink-0">·</span>
            <span className="hidden 2xl:inline truncate max-w-[120px]">{seed}</span>
          </div>

          {/* Operation 11: Single-line Authoritative Simulation Speed Strip (PAUSE | 1x..100x) */}
          <div
            role="group"
            aria-label="Simulation Speed Controls"
            className="mt-1.5 flex items-center gap-0.5 overflow-x-auto no-scrollbar"
          >
            {SIMULATION_SPEEDS.map((spd) => {
              const activeSpeed = livingUniverse.paused
                ? 0
                : (livingUniverse.simulationClock?.speed ?? livingUniverse.timeScale);
              const isActive = activeSpeed === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  tabIndex={-1}
                  data-testid={`speed-btn-${spd}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSetSimulationSpeed(spd);
                  }}
                  aria-pressed={isActive}
                  className={`px-1.5 sm:px-2 py-0.5 rounded text-[10px] font-mono-data tabular-nums border transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? spd === 0
                        ? 'bg-amber-300 text-slate-950 border-amber-200 font-bold'
                        : 'bg-sky-300 text-slate-950 border-sky-200 font-bold'
                      : 'bg-slate-900/80 text-slate-300 border-slate-700/70 hover:border-sky-400/60 hover:text-white'
                  }`}
                >
                  {spd === 0 ? 'PAUSE' : `${spd}×`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top-Right Compact Utility Cluster */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          {onToggleSovereignControl && livingUniverse.playerControl?.controlledHomieId && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-sovereign-control-toggle"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSovereignControl();
              }}
              title="Toggle Sovereign between Direct Control and Autonomous AI"
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-2 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] sm:min-h-[40px] whitespace-nowrap cursor-pointer ${
                livingUniverse.playerControl.mode === 'direct'
                  ? 'bg-amber-300 text-[#091222] border-amber-200'
                  : 'bg-[#091222]/90 border-amber-400/50 text-amber-200 hover:border-amber-300'
              }`}
            >
              <span>
                {livingUniverse.playerControl.mode === 'direct'
                  ? `Direct: ${livingUniverse.playerCharacterConfig?.name ?? 'Cam'}`
                  : `Auto: ${livingUniverse.playerCharacterConfig?.name ?? 'Cam'}`}
              </span>
            </button>
          )}

          {onOpenFamilyTree && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-family-tree-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenFamilyTree();
              }}
              title="Open Dedicated Family Tree"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-2 rounded-lg text-xs font-semibold border bg-[#091222]/90 border-emerald-400/50 text-emerald-200 hover:border-emerald-300 transition-colors min-h-[36px] sm:min-h-[40px] whitespace-nowrap cursor-pointer"
            >
              <span>Family Tree</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenLivingWorld();
            }}
            aria-label="Open Living World Observatory"
            title="Living World Observatory"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs font-semibold text-[#04101f] bg-emerald-300 hover:bg-emerald-200 transition-colors min-h-[36px] sm:min-h-[40px] whitespace-nowrap cursor-pointer"
          >
            <Sprout className="w-4 h-4" />
            <span>Living World</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="open-planet-science-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenPlanetScience();
            }}
            aria-label="Open Planet Science and Earth Realism"
            title="Planet Science, Tectonics, Hydrology & Cutaway"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] sm:min-h-[40px] whitespace-nowrap cursor-pointer ${
              scaleTelemetry.overlayMode !== 'natural' ||
              scaleTelemetry.cutawayActive ||
              scaleTelemetry.underwaterActive
                ? 'bg-sky-300 text-[#04101f] border-sky-200'
                : 'bg-[#091222]/90 border-sky-400/50 text-sky-200 hover:border-sky-300'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span className="hidden sm:inline">Earth</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="toggle-sculpt-mode-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSculptMode();
            }}
            aria-pressed={sculptModeActive}
            aria-label="Toggle Local Habitat Sculpting"
            title="Local Habitat Sculpting"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] sm:min-h-[40px] whitespace-nowrap cursor-pointer ${
              sculptModeActive
                ? 'bg-amber-300 text-[#091222] border-amber-200'
                : 'bg-[#091222]/90 border-slate-700/70 text-emerald-200 hover:border-emerald-400/70'
            }`}
          >
            <Hammer className="w-4 h-4" />
            <span className="hidden sm:inline">Sculpt</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenUniverse();
            }}
            aria-label="Universe Overview"
            title="Universe Overview"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs font-medium text-slate-200 bg-[#091222]/90 border border-slate-700/70 hover:border-sky-400/70 hover:text-white transition-colors min-h-[36px] sm:min-h-[40px] whitespace-nowrap cursor-pointer"
          >
            <Compass className="w-4 h-4 text-sky-300" />
            <span className="hidden lg:inline">Universe</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenJournal();
            }}
            aria-label="Open Discovery Journal"
            title="Discovery Journal"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs font-medium text-slate-200 bg-[#091222]/90 border border-slate-700/70 hover:border-sky-400/70 hover:text-white transition-colors min-h-[36px] sm:min-h-[40px] whitespace-nowrap cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-amber-300" />
            <span className="hidden lg:inline">Journal</span>
            <span className="font-mono-data text-sky-300">
              {discoveredCount}/{totalFeatures}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            aria-label="Open Settings"
            title="Settings"
            className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg text-slate-200 bg-[#091222]/90 border border-slate-700/70 hover:border-sky-400/70 hover:text-white transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            title={muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
            className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg text-slate-200 bg-[#091222]/90 border border-slate-700/70 hover:border-sky-400/70 hover:text-white transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen Landscape'}
            title={isFullscreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen Landscape (F)'}
            className={`inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg border transition-colors cursor-pointer ${
              isFullscreen
                ? 'bg-[#17304d] border-sky-400/70 text-sky-200'
                : 'bg-[#091222]/90 border-slate-700/70 text-slate-200 hover:border-sky-400/70 hover:text-white'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHudHidden();
            }}
            aria-label="Hide Interface"
            title="Hide HUD (H)"
            className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg text-slate-200 bg-[#091222]/90 border border-slate-700/70 hover:border-sky-400/70 hover:text-white transition-colors cursor-pointer"
          >
            <EyeOff className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ACTIVE PLANETARY VIEW MODE BAR (UNDERWATER / 3D CUTAWAY / SCIENCE OVERLAY) */}
      {scaleTelemetry.underwaterActive && scaleTelemetry.underwaterInfo && (
        <div
          role="status"
          aria-live="polite"
          data-testid="underwater-status-bar"
          className="pointer-events-auto mx-auto mt-2 flex flex-wrap items-center justify-between gap-2.5 rounded-lg bg-[#041424]/95 border border-sky-400/60 px-3 py-1.5 shadow-xl max-w-2xl"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-xs">
            <Waves className="w-4 h-4 text-sky-300 shrink-0" />
            <span className="font-display font-semibold text-white">
              {scaleTelemetry.underwaterInfo.zoneName}
            </span>
            <span className="font-mono-data text-[11px] text-sky-200 tabular-nums">
              Depth -{scaleTelemetry.underwaterInfo.depthMeters.toLocaleString()}m ·{' '}
              {scaleTelemetry.underwaterInfo.waterTempC}°C ·{' '}
              {scaleTelemetry.underwaterInfo.pressureAtm} atm ·{' '}
              {scaleTelemetry.underwaterInfo.bedrock.replace(/_/g, ' ')}
              {scaleTelemetry.underwaterInfo.hasVents
                ? ' · Active Hydrothermal Vents'
                : scaleTelemetry.underwaterInfo.hasReef
                  ? ' · Photic Coral Shelf'
                  : ''}
            </span>
          </div>
          <button
            type="button"
            data-testid="exit-underwater-btn"
            onClick={onExitUnderwater}
            className="px-2.5 py-1 rounded text-[11px] font-semibold text-[#04101f] bg-sky-300 hover:bg-sky-200 shrink-0 cursor-pointer"
          >
            Return to Surface
          </button>
        </div>
      )}

      {!scaleTelemetry.underwaterActive && scaleTelemetry.cutawayActive && (
        <div
          role="status"
          aria-live="polite"
          data-testid="cutaway-status-bar"
          className="pointer-events-auto mx-auto mt-2 flex flex-wrap items-center justify-between gap-2.5 rounded-lg bg-[#161019]/95 border border-amber-400/60 px-3 py-1.5 shadow-xl max-w-2xl"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Layers className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="font-display font-semibold text-white">3D Planetary Cutaway</span>
            <span className="font-mono-data text-[11px] text-amber-200">
              Inner Core (5,400°C) · Outer Core (Dynamo) · Lower/Upper Mantle · Crust
            </span>
          </div>
          <button
            type="button"
            data-testid="exit-cutaway-btn"
            onClick={onToggleCutaway}
            className="px-2.5 py-1 rounded text-[11px] font-semibold text-[#091222] bg-amber-300 hover:bg-amber-200 shrink-0 cursor-pointer"
          >
            Exit Cutaway
          </button>
        </div>
      )}

      {!scaleTelemetry.underwaterActive &&
        !scaleTelemetry.cutawayActive &&
        scaleTelemetry.overlayMode !== 'natural' && (
          <div
            role="status"
            aria-live="polite"
            data-testid="overlay-status-bar"
            className="pointer-events-auto mx-auto mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#091426]/95 border border-sky-400/55 px-3 py-1.5 shadow-xl max-w-2xl"
          >
            <div className="flex items-center gap-1.5 text-xs">
              <Globe className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="font-semibold text-white uppercase tracking-wide text-[11px]">
                {scaleTelemetry.overlayMode} Overlay
              </span>
            </div>
            <div className="flex items-center gap-1">
              {(['tectonics', 'climate', 'hydrology', 'resources'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSetOverlayMode(m)}
                  className={`px-2 py-0.5 rounded text-[11px] capitalize cursor-pointer ${
                    scaleTelemetry.overlayMode === m
                      ? 'bg-sky-300 text-[#04101f] font-semibold'
                      : 'bg-[#12223a] text-slate-300 hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onSetOverlayMode('natural')}
                className="px-2 py-0.5 rounded text-[11px] font-medium text-slate-200 bg-[#12223a] border border-slate-700 hover:border-slate-500 cursor-pointer"
              >
                Natural
              </button>
            </div>
          </div>
        )}

      {/* LIVE WILDLING FOLLOW CAMERA BAR */}
      {followedWildling && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto mx-auto mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#091426]/95 border border-emerald-400/55 px-3 py-1.5 shadow-xl max-w-xl"
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Video className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span className="font-display font-semibold text-white truncate">
              {followedWildling.name}
            </span>
            <span className="text-slate-300 font-mono-data truncate">
              {followedWildling.speciesName} · {followedWildling.activity} · {followedWildling.locomotion.medium}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onInspectFollowedWildling}
              className="px-2.5 py-1 rounded text-[11px] font-semibold text-[#04101f] bg-emerald-300 hover:bg-emerald-200 cursor-pointer"
            >
              Inspect
            </button>
            <button
              type="button"
              onClick={onStopFollowing}
              className="px-2 py-1 rounded text-[11px] font-medium text-slate-200 bg-[#12223a] border border-slate-700 hover:border-slate-500 cursor-pointer"
            >
              Stop
            </button>
          </div>
        </div>
      )}

      {/* TOP-CENTER DISCOVERY UNLOCK NOTIFICATION (when a real landmark is newly registered) */}
      {recentDiscovery && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto mx-auto mt-2 w-full max-w-lg rounded-xl bg-[#0b1a2d]/95 border border-emerald-400/55 px-4 py-3 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-emerald-300">
                Discovery Registered · {categoryDisplayName(recentDiscovery.category)}
              </div>
              <div className="font-display text-base font-semibold text-white truncate">
                {recentDiscovery.name}
              </div>
              <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">
                {recentDiscovery.summary}
              </p>
              <div className="mt-1.5 text-[11px] font-mono-data text-slate-400">
                ID: {recentDiscovery.id} · {formatCoordinates(recentDiscovery.coords)}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenJournal}
                className="px-3 py-1.5 rounded-md text-xs font-semibold text-[#04101f] bg-emerald-300 hover:bg-emerald-200 transition-colors min-h-[34px] whitespace-nowrap cursor-pointer"
              >
                View Entry
              </button>
              <button
                type="button"
                onClick={onDismissRecentDiscovery}
                aria-label="Dismiss Discovery Notice"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNIFIED COLLAPSIBLE BOTTOM CONTROL DOCK (Center viewport remains 100% unobstructed) */}
      <div className="mt-auto flex flex-col items-center w-full">
        {sculptModeActive ? (
          <HabitatSculptBar
            selectedRegion={selectedRegion}
            selectedTool={selectedSculptTool}
            edits={livingUniverse.foodWeb.habitatSculptEdits ?? []}
            generator={generator}
            feedback={sculptFeedback}
            onSelectTool={onSelectSculptTool}
            onApplySculpt={onApplySculpt}
            onUndoSculpt={onUndoSculpt}
            onClose={onToggleSculptMode}
          />
        ) : (
          <>
            {/* Collapse/Expand Handle */}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleDockExpanded();
              }}
              aria-expanded={dockExpanded}
              aria-label={dockExpanded ? 'Collapse Control Dock' : 'Expand Control Dock'}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg text-[11px] font-medium text-slate-300 bg-[#091222]/92 border border-b-0 border-slate-700/75 hover:text-white cursor-pointer"
            >
              {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{dockExpanded ? 'Hide Controls' : 'Show Controls'}</span>
            </button>

            {dockExpanded && (
              <div className="pointer-events-auto w-full max-w-[960px] rounded-xl bg-[#091222]/94 border border-slate-700/80 px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
              {/* Left Zone: Selected Region Readout OR Prompt to Select / Locate Next Anomaly */}
              <div className="flex-1 min-w-0">
                {selectedRegion ? (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Crosshair className="w-4 h-4 text-sky-300 shrink-0" />
                        <span className="font-display text-sm sm:text-base font-semibold text-white truncate">
                          {selectedRegion.regionLabel}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onClearSelection}
                        aria-label="Clear Region Selection"
                        className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300 font-mono-data">
                      <span>{formatCoordinates(selectedRegion.coords)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{biomeDisplayName(selectedRegion.sample.biome)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {selectedRegion.elevationMeters >= 0 ? '+' : ''}
                        {selectedRegion.elevationMeters}m
                      </span>
                      <span aria-hidden="true" className="hidden md:inline">·</span>
                      <span className="hidden md:inline">{selectedRegion.sample.temperatureC}°C</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-300">
                        Habitability {selectedRegion.sample.habitabilityIndex}
                      </span>
                    </div>
                    {localEarthInspect && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-sky-200/90 font-mono-data">
                        <span>{localEarthInspect.plateName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{localEarthInspect.bedrock.replace(/_/g, ' ')}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {localEarthInspect.isLand
                            ? localEarthInspect.soil.label
                            : `${localEarthInspect.climateZone.replace(/_/g, ' ')}`}
                        </span>
                        <span aria-hidden="true" className="hidden md:inline">·</span>
                        <span className="hidden md:inline">
                          {localEarthInspect.annualPrecipMm} mm/yr · Day{' '}
                          {localEarthInspect.dayLengthHours.toFixed(1)}h
                        </span>
                      </div>
                    )}
                    {nearbyFeature && (
                      <div className="mt-0.5 text-[11px] text-amber-300 truncate">
                        {nearbyAlreadyDiscovered
                          ? `Cataloged landmark: ${nearbyFeature.name}`
                          : `Uncharted anomaly in range · Scan to register`}
                      </div>
                    )}
                    {scanStatusMessage && !isScanning && (
                      <div className="mt-0.5 text-[11px] text-sky-300 truncate">{scanStatusMessage}</div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">
                        Orbital Surface Scanner Ready
                      </div>
                      <div className="hidden lg:block text-[11px] text-slate-400 truncate">
                        Tap any continent, ocean, or golden anomaly beacon on Genesis to inspect and scan.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={onFocusHaven}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-200 bg-[#122a27] border border-emerald-400/45 hover:border-emerald-300 transition-colors min-h-[36px] whitespace-nowrap cursor-pointer"
                      >
                        <Sprout className="w-3.5 h-3.5" />
                        <span>Haven</span>
                      </button>
                      {nextUndiscoveredFeature && (
                        <button
                          type="button"
                          onClick={onFocusNextSignal}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-amber-200 bg-[#172338] border border-amber-400/45 hover:border-amber-300 transition-colors min-h-[36px] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>Locate Signal</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Center Zone: Primary Orbital Scan Trigger & Underwater Dive (for ocean coordinates) */}
              {selectedRegion && (
                <div className="flex items-center gap-2 shrink-0">
                  {!selectedRegion.sample.isLand && !scaleTelemetry.underwaterActive && (
                    <button
                      type="button"
                      data-testid="dive-underwater-btn"
                      onClick={() => onDiveUnderwater(selectedRegion.coords)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold min-h-[38px] whitespace-nowrap bg-[#0f2e47] text-sky-200 border border-sky-400/60 hover:bg-[#174163] transition-colors cursor-pointer"
                    >
                      <Waves className="w-3.5 h-3.5" />
                      <span>Dive Seafloor</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={onStartScan}
                    className={`relative overflow-hidden inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold min-h-[38px] min-w-[132px] whitespace-nowrap transition-colors cursor-pointer ${
                      isScanning
                        ? 'bg-[#122b45] text-sky-200 border border-sky-400/70 cursor-wait'
                        : nearbyFeature && !nearbyAlreadyDiscovered
                          ? 'bg-[#f5b942] text-[#091222] hover:bg-[#fcd34d]'
                          : 'bg-[#7dd3fc] text-[#04101f] hover:bg-[#bae6fd]'
                    }`}
                  >
                    {isScanning && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-sky-400/30 transition-[width] duration-75"
                        style={{ width: `${Math.round(scanProgress * 100)}%` }}
                      />
                    )}
                    <Radar className="w-4 h-4 relative z-10" />
                    <span className="relative z-10 font-mono-data">
                      {isScanning
                        ? `Scanning ${Math.round(scanProgress * 100)}%`
                        : nearbyFeature && !nearbyAlreadyDiscovered
                          ? 'Scan Anomaly'
                          : 'Scan Region'}
                    </span>
                  </button>
                </div>
              )}

              {/* Right Zone: Compact Environment & Camera Utility Strip */}
              <div className="flex items-center flex-wrap gap-1 shrink-0 border-t sm:border-t-0 sm:border-l border-slate-800 pt-1.5 sm:pt-0 sm:pl-2.5">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUpdateEnv({ dayNightPaused: !envState.dayNightPaused });
                  }}
                  aria-label={envState.dayNightPaused ? 'Resume Day-Night Cycle' : 'Pause Day-Night Cycle'}
                  title={envState.dayNightPaused ? 'Resume Sunlight' : 'Pause Sunlight'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-200 bg-[#101c31] border border-slate-700/70 hover:border-sky-400/60 cursor-pointer"
                >
                  {envState.dayNightPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUpdateEnv({ showClouds: !envState.showClouds });
                  }}
                  aria-pressed={envState.showClouds}
                  aria-label="Toggle Clouds"
                  title="Toggle Cloud Layer"
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-md border transition-colors cursor-pointer ${
                    envState.showClouds
                      ? 'bg-[#17304d] border-sky-400/60 text-sky-200'
                      : 'bg-[#101c31] border-slate-700/70 text-slate-500'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUpdateEnv({ showAtmosphere: !envState.showAtmosphere });
                  }}
                  aria-pressed={envState.showAtmosphere}
                  aria-label="Toggle Atmosphere"
                  title="Toggle Atmosphere Glow"
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-md border transition-colors cursor-pointer ${
                    envState.showAtmosphere
                      ? 'bg-[#17304d] border-sky-400/60 text-sky-200'
                      : 'bg-[#101c31] border-slate-700/70 text-slate-500'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUpdateEnv({ showMarkers: !envState.showMarkers });
                  }}
                  aria-pressed={envState.showMarkers}
                  aria-label="Toggle Anomaly Beacons"
                  title="Toggle Surface Beacons"
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-md border transition-colors cursor-pointer ${
                    envState.showMarkers
                      ? 'bg-[#2a2515] border-amber-400/60 text-amber-200'
                      : 'bg-[#101c31] border-slate-700/70 text-slate-500'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                </button>

                <div className="h-5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onZoomOut();
                  }}
                  aria-label="Zoom Out"
                  title="Zoom Out"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-200 bg-[#101c31] border border-slate-700/70 hover:border-sky-400/60 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onZoomIn();
                  }}
                  aria-label="Zoom In"
                  title="Zoom In"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-200 bg-[#101c31] border border-slate-700/70 hover:border-sky-400/60 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onResetCamera();
                  }}
                  aria-label="Reset Orbital Camera"
                  title="Reset Camera"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-200 bg-[#101c31] border border-slate-700/70 hover:border-sky-400/60 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
