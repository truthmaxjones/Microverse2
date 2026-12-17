import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppScreen,
  AudioSettings,
  DiscoverableFeature,
  DiscoveryRecord,
  EnvironmentControlsState,
  GeoCoordinates,
  GraphicsPresetId,
  PlanetGenerationParams,
  SaveData,
  SelectedRegionInfo,
  TouchControlSettings,
} from './types/game';
import type {
  CivilizationControlMode,
  ConstructionBuildingKind,
  DirectOrderKind,
  FunctionalSpeciesId,
  GuidancePriority,
  HabitatInterventionKind,
  HabitatSculptToolId,
  HomieTaskKind,
  OfflineProgressSummary,
  PlayerCharacterCreationConfig,
  ResourceItemKey,
  SimulationSpeed,
  TaxCategoryId,
} from './types/livingUniverse';
import type { PlanetOverlayMode } from './types/planetary';
import { ProceduralPlanetGenerator } from './procedural/planetGenerator';
import {
  DEFAULT_TOUCH_CONTROL_SETTINGS,
  SaveManager,
  createInitialSaveData,
} from './persistence/saveManager';
import {
  applyHabitatSculptTool,
  applyPlayerHabitatInfluence,
  assignDirectHomieTask,
  conveneCommunityCouncil,
  createInitialLivingUniverse,
  dispatchDepositSurveyOrExtract,
  encourageHomieCollaboration,
  executeDirectAllocation,
  interactWithWildling,
  introduceCompatibleSpecies,
  issueDirectSovereignOrderAction,
  proposeRegionalConstructionAction,
  runWorldOfflineCatchUp,
  setCategoryTaxOverrideAction,
  setCivilizationControlMode,
  setGlobalTaxRateAction,
  setGuidancePriority,
  setPlanetOverlayPreference,
  setSimulationSpeedAction,
  spendRoyalTreasuryAction,
  stepLivingUniverse,
  studyWildlingCompatibilityAction,
  toggleGeologicalAlerts,
  toggleRoyalLawAction,
  toggleSimulationPauseAction,
  toggleSovereignControlModeAction,
  undoLastHabitatSculpt,
} from './simulation/livingUniverseEngine';
import {
  MIN_REAL_SECONDS_FOR_OFFLINE_MODAL,
  realSecondsToSimHours,
} from './simulation/simulationClock';
import { audioManager } from './audio/audioManager';
import {
  PlanetViewport,
  type ScaleTelemetryUpdate,
  type ViewportDiagnostics,
} from './engine/PlanetViewport';
import { TitleScreen } from './ui/TitleScreen';
import { NewGameScreen } from './ui/NewGameScreen';
import { UniverseOverview } from './ui/UniverseOverview';
import { ExplorationHUD, type AutosaveIndicatorState } from './ui/ExplorationHUD';
import { DiscoveryJournal } from './ui/DiscoveryJournal';
import { SettingsModal } from './ui/SettingsModal';
import { LivingWorldDrawer, type LivingWorldTab } from './ui/LivingWorldDrawer';
import { PlanetScienceModal } from './ui/PlanetScienceModal';
import { OfflineProgressModal } from './ui/OfflineProgressModal';
import { OrientationOverlay } from './ui/OrientationOverlay';
import { PerformanceDiagnosticsOverlay } from './ui/PerformanceDiagnosticsOverlay';
import type { PerformanceTelemetrySnapshot } from './systems/performanceMonitor';
import {
  exitFullscreenLandscape,
  getDisplayState,
  requestFullscreenLandscape,
  subscribeDisplayState,
  type DisplayState,
} from './platform/displayController';

const saveManager = new SaveManager();

function loadInitialState(): { saveData: SaveData; hasExistingSave: boolean } {
  const outcome = saveManager.load();
  if ((outcome.status === 'loaded' || outcome.status === 'recovered_backup') && outcome.data) {
    return { saveData: outcome.data, hasExistingSave: true };
  }
  return { saveData: createInitialSaveData(), hasExistingSave: false };
}

const SESSION_SCREEN_KEY = 'microverse_active_session_screen_v1';
const PERSISTENT_ACTIVE_SESSION_KEY = 'microverse_active_session_persistent_v1';
const ACTIVE_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

function readInitialScreen(hasExistingSave: boolean): AppScreen {
  if (shouldAutostart()) return 'explore';
  if (typeof window !== 'undefined' && hasExistingSave) {
    try {
      if (window.sessionStorage.getItem(SESSION_SCREEN_KEY) === 'explore') {
        return 'explore';
      }
    } catch {
      // Ignore restricted sessionStorage contexts
    }
    try {
      const rawPersistent = window.localStorage.getItem(PERSISTENT_ACTIVE_SESSION_KEY);
      if (rawPersistent) {
        const parsed = JSON.parse(rawPersistent) as { screen?: string; updatedAtMs?: number };
        if (
          parsed?.screen === 'explore' &&
          typeof parsed.updatedAtMs === 'number' &&
          Date.now() - parsed.updatedAtMs <= ACTIVE_SESSION_MAX_AGE_MS
        ) {
          return 'explore';
        }
      }
    } catch {
      // Ignore restricted localStorage contexts
    }
  }
  return 'title';
}

function persistSessionScreen(next: AppScreen): void {
  if (typeof window === 'undefined') return;
  try {
    if (next === 'explore') {
      window.sessionStorage.setItem(SESSION_SCREEN_KEY, 'explore');
    } else if (next === 'title') {
      window.sessionStorage.removeItem(SESSION_SCREEN_KEY);
    }
  } catch {
    // Ignore restricted sessionStorage contexts
  }
  try {
    if (next === 'explore') {
      window.localStorage.setItem(
        PERSISTENT_ACTIVE_SESSION_KEY,
        JSON.stringify({ screen: 'explore', updatedAtMs: Date.now() }),
      );
    } else if (next === 'title') {
      window.localStorage.removeItem(PERSISTENT_ACTIVE_SESSION_KEY);
    }
  } catch {
    // Ignore restricted localStorage contexts
  }
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const [saveData, setSaveData] = useState<SaveData>(initial.saveData);
  const [hasExistingSave, setHasExistingSave] = useState<boolean>(initial.hasExistingSave);
  const [screen, setScreen] = useState<AppScreen>(() => readInitialScreen(initial.hasExistingSave));
  const [journalOpen, setJournalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [livingDrawerOpen, setLivingDrawerOpen] = useState(false);
  const [livingDrawerTab, setLivingDrawerTab] = useState<LivingWorldTab>('ecosystem');
  const [livingSelectedWildlingId, setLivingSelectedWildlingId] = useState<string | null>(null);
  const [livingSelectedHomieId, setLivingSelectedHomieId] = useState<string | null>(null);
  const [followedWildlingId, setFollowedWildlingId] = useState<string | null>(null);
  const [livingActionFeedback, setLivingActionFeedback] = useState<string | null>(null);
  const [hudHidden, setHudHidden] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [webglLost, setWebglLost] = useState(false);
  const [displayState, setDisplayState] = useState<DisplayState>(() => getDisplayState());
  const [portraitDismissed, setPortraitDismissed] = useState(false);

  const [envState, setEnvState] = useState<EnvironmentControlsState>({
    dayNightPaused: false,
    dayNightSpeed: 1.0,
    solarTimeHours: 10.5,
    showClouds: true,
    showAtmosphere: true,
    showMarkers: true,
  });
  const [solarTimeDisplay, setSolarTimeDisplay] = useState<number>(10.5);

  const [selectedRegion, setSelectedRegion] = useState<SelectedRegionInfo | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatusMessage, setScanStatusMessage] = useState<string | null>(null);
  const [recentDiscovery, setRecentDiscovery] = useState<DiscoveryRecord | null>(null);
  const [diagnostics, setDiagnostics] = useState<ViewportDiagnostics | null>(null);
  const [perfPanelOpen, setPerfPanelOpen] = useState(false);
  const [perfSnapshot, setPerfSnapshot] = useState<PerformanceTelemetrySnapshot | null>(null);
  const [sculptModeActive, setSculptModeActive] = useState(false);
  const [selectedSculptTool, setSelectedSculptTool] =
    useState<HabitatSculptToolId>('create_pool');
  const [sculptFeedback, setSculptFeedback] = useState<string | null>(null);
  const [planetScienceOpen, setPlanetScienceOpen] = useState(false);
  const [earthActionFeedback, setEarthActionFeedback] = useState<string | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveIndicatorState>({ status: 'idle' });
  const [offlineSummary, setOfflineSummary] = useState<OfflineProgressSummary | null>(null);
  const offlineCheckedOnBootRef = useRef(false);
  const offlineCatchUpRunningRef = useRef(false);
  const [scaleTelemetry, setScaleTelemetry] = useState<ScaleTelemetryUpdate>({
    altitudeKm: 14800,
    scaleTier: 'orbital',
    overlayMode: initial.saveData.livingUniverse.earthState?.activeOverlayMode ?? 'natural',
    cutawayActive: false,
    underwaterActive: false,
    underwaterInfo: null,
  });

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<PlanetViewport | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const simTickCounterRef = useRef<number>(0);
  const followedWildlingIdRef = useRef<string | null>(followedWildlingId);
  followedWildlingIdRef.current = followedWildlingId;
  const saveDataRef = useRef<SaveData>(saveData);
  saveDataRef.current = saveData;

  const generator = useMemo(() => {
    const gen = new ProceduralPlanetGenerator(saveData.genesisParams);
    gen.setHabitatSculptEdits(saveData.livingUniverse.foodWeb.habitatSculptEdits ?? []);
    return gen;
  }, [saveData.genesisParams]);
  const generatorRef = useRef<ProceduralPlanetGenerator>(generator);
  generatorRef.current = generator;
  const allFeatures = useMemo(() => generator.generateDiscoverableFeatures(), [generator]);
  const genesisMetrics = useMemo(() => generator.computePlanetaryMetrics(), [generator]);

  const discoveredFeatureIds = useMemo(
    () => new Set(saveData.discoveries.map((d) => d.featureId)),
    [saveData.discoveries],
  );

  const nextUndiscoveredFeature = useMemo(
    () => allFeatures.find((f) => !discoveredFeatureIds.has(f.id)) ?? null,
    [allFeatures, discoveredFeatureIds],
  );

  const followedWildling = useMemo(
    () =>
      followedWildlingId
        ? saveData.livingUniverse.wildlings.find((w) => w.id === followedWildlingId) ?? null
        : null,
    [followedWildlingId, saveData.livingUniverse.wildlings],
  );

  // Sync game state to document.body.dataset.state & sessionStorage so mobile tab reloads resume cleanly
  useEffect(() => {
    const bodyState =
      screen === 'title' ? 'title' : screen === 'universe' ? 'universe' : 'playing';
    document.body.dataset.state = bodyState;
    persistSessionScreen(screen);
  }, [screen]);

  // Honest save persistence helper: ONLY displays "Saved" after storage write returns ok: true
  const commitSave = useCallback((next: SaveData) => {
    setAutosaveStatus({ status: 'saving' });
    const res = saveManager.save(next);
    if (res.ok) {
      setHasExistingSave(true);
      const dt = res.savedAtIso ? new Date(res.savedAtIso) : new Date();
      const timeLabel = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      setAutosaveStatus({ status: 'saved', timeLabel });
    } else {
      setAutosaveStatus({ status: 'error', error: res.error ?? 'Save failed' });
    }
    return res;
  }, []);

  // Deterministic offline progression catch-up (respects paused saves, guarded against re-entrancy and errors)
  const runOfflineCatchUpIfNeeded = useCallback(() => {
    if (offlineCatchUpRunningRef.current) return;
    offlineCatchUpRunningRef.current = true;
    try {
      const current = saveDataRef.current;
      const gen = generatorRef.current;
      const result = runWorldOfflineCatchUp(current.livingUniverse, gen, {
        nowUtcMs: Date.now(),
        onCheckpoint: (intermediateLu) => {
          try {
            saveManager.save({ ...current, livingUniverse: intermediateLu });
          } catch {
            // Non-fatal checkpoint write failure
          }
        },
      });
      if (result.didAdvance) {
        const updatedSave: SaveData = {
          ...current,
          livingUniverse: result.nextState,
        };
        setSaveData(updatedSave);
        viewportRef.current?.setLivingUniverseState(result.nextState);
        commitSave(updatedSave);
        if (result.summary.realSecondsElapsed >= MIN_REAL_SECONDS_FOR_OFFLINE_MODAL) {
          setOfflineSummary(result.summary);
        }
      }
    } catch (err) {
      console.error('Recovered from transient offline progression catch-up error:', err);
    } finally {
      offlineCatchUpRunningRef.current = false;
    }
  }, [commitSave]);

  // Flush save immediately on backgrounding/pagehide AND catch up offline progress when returning
  useEffect(() => {
    const flushSave = () => {
      try {
        if (screen === 'explore') {
          persistSessionScreen('explore');
        }
        commitSave(saveDataRef.current);
      } catch {
        // Avoid throwing during pagehide/visibility transitions
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        flushSave();
      } else if (screen === 'explore') {
        persistSessionScreen('explore');
        runOfflineCatchUpIfNeeded();
      }
    };
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [commitSave, runOfflineCatchUpIfNeeded, screen]);

  // Trigger offline catch-up once when entering explore on a loaded existing save
  useEffect(() => {
    if (screen === 'explore' && hasExistingSave && !offlineCheckedOnBootRef.current) {
      offlineCheckedOnBootRef.current = true;
      runOfflineCatchUpIfNeeded();
    }
  }, [screen, hasExistingSave, runOfflineCatchUpIfNeeded]);

  // Track native fullscreen and mobile orientation state
  useEffect(() => {
    return subscribeDisplayState((next) => {
      setDisplayState(next);
      if (!next.isPortraitMobile) {
        setPortraitDismissed(false);
      }
    });
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    audioManager.playUiTap(1.06);
    if (displayState.isFullscreen) {
      void exitFullscreenLandscape();
    } else {
      void requestFullscreenLandscape();
    }
  }, [displayState.isFullscreen]);

  // Apply persisted audio settings on boot
  useEffect(() => {
    audioManager.applySettings(saveData.audio);
  }, [saveData.audio]);

  // Persist save state helper (never silently destroys existing data)
  const persistState = useCallback(
    (next: SaveData) => {
      setSaveData(next);
      return commitSave(next);
    },
    [commitSave],
  );

  // Mount Three.js PlanetViewport ONCE inside an isolated ref container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const initialSave = saveDataRef.current;
    let viewport: PlanetViewport;
    try {
      viewport = new PlanetViewport(
        container,
        initialSave.genesisParams,
        initialSave.graphicsPreset,
        initialSave.discoveries.map((d) => d.featureId),
        {
          onSelectRegion: (info) => {
            audioManager.playRegionSelect();
            setSelectedRegion(info);
            setScanStatusMessage(null);
            setDockExpanded(true);
            setSaveData((prev) => {
              const updated: SaveData = {
                ...prev,
                progress: {
                  ...prev.progress,
                  totalRegionsInspected: prev.progress.totalRegionsInspected + 1,
                },
              };
              return updated;
            });
          },
          onSelectLivingActor: (sel) => {
            audioManager.playRegionSelect();
            const lu = saveDataRef.current.livingUniverse;
            if (sel.entityType === 'wildling') {
              const w = lu.wildlings.find((item) => item.id === sel.entityId);
              if (w) {
                viewport.flyToCoordinates(w.coords, 3.05);
                setLivingSelectedWildlingId(w.id);
                setLivingDrawerTab('wildlings');
                setLivingActionFeedback(`Inspecting ${w.speciesName} ${w.name}.`);
                setLivingDrawerOpen(true);
              }
            } else if (sel.entityType === 'homie') {
              const h = lu.homies.find((item) => item.id === sel.entityId);
              if (h) {
                viewport.flyToCoordinates(h.coords, 3.05);
                setLivingSelectedHomieId(h.id);
                setLivingDrawerTab('homies');
                setLivingActionFeedback(`Inspecting ${h.name} (${h.specialty}).`);
                setLivingDrawerOpen(true);
              }
            } else if (sel.entityType === 'transport' && lu.foundingArrival) {
              viewport.flyToCoordinates(lu.foundingArrival.coords, 3.05);
              setLivingDrawerTab('overview');
              setLivingActionFeedback(`${lu.foundingArrival.vehicleName}: landed on Day ${lu.foundingArrival.landedDay}. The craft remains available as the founders’ shelter and first workshop.`);
              setLivingDrawerOpen(true);
            } else {
              viewport.flyToCoordinates(lu.settlement.coords, 3.25);
              setLivingDrawerTab('overview');
              setLivingActionFeedback(`Focused on ${lu.settlement.name}.`);
              setLivingDrawerOpen(true);
            }
          },
          onStopFollowing: () => {
            setFollowedWildlingId(null);
          },
          onSolarTimeUpdate: (hours) => {
            setSolarTimeDisplay(hours);
          },
          onScaleTelemetryUpdate: (telemetry) => {
            setScaleTelemetry(telemetry);
          },
          onContextLost: () => setWebglLost(true),
          onContextRestored: () => setWebglLost(false),
        },
      );
    } catch (err) {
      console.error('Failed to initialize WebGL PlanetViewport:', err);
      setWebglLost(true);
      return;
    }

    viewportRef.current = viewport;
    viewport.setTouchControls(initialSave.touchControls ?? DEFAULT_TOUCH_CONTROL_SETTINGS);
    viewport.setLivingUniverseState(initialSave.livingUniverse);
    const savedOverlay = initialSave.livingUniverse.earthState?.activeOverlayMode ?? 'natural';
    if (savedOverlay !== 'natural') {
      viewport.setPlanetOverlayMode(savedOverlay);
    }
    viewport.setScreenMode(readInitialScreen(initial.hasExistingSave));
    setScaleTelemetry(viewport.getScaleTelemetry());
    setDiagnostics(viewport.getDiagnostics());

    return () => {
      if (scanTimerRef.current !== null) {
        window.clearInterval(scanTimerRef.current);
      }
      viewport.dispose();
      viewportRef.current = null;
      audioManager.stopOrbitalAmbience();
    };
  }, []);

  // Keep generator & viewport synchronized with persisted touch controls
  useEffect(() => {
    viewportRef.current?.setTouchControls(saveData.touchControls ?? DEFAULT_TOUCH_CONTROL_SETTINGS);
  }, [saveData.touchControls]);

  useEffect(() => {
    generatorRef.current.setHabitatSculptEdits(
      saveData.livingUniverse.foodWeb.habitatSculptEdits ?? [],
    );
  }, [saveData.livingUniverse.foodWeb.habitatSculptEdits]);

  useEffect(() => {
    viewportRef.current?.setSculptMode(sculptModeActive);
  }, [sculptModeActive]);

  // Sync Living Universe actors & weather to 3D viewport whenever simulation updates
  useEffect(() => {
    viewportRef.current?.setLivingUniverseState(saveData.livingUniverse);
    if (
      followedWildlingIdRef.current &&
      !saveData.livingUniverse.wildlings.some((w) => w.id === followedWildlingIdRef.current)
    ) {
      setFollowedWildlingId(null);
      viewportRef.current?.setFollowedWildling(null);
    }
  }, [saveData.livingUniverse]);

  // Authoritative Universal Clock 1 Hz heartbeat (PAUSE | 1x | 2x | 5x | 10x | 25x | 50x | 100x)
  useEffect(() => {
    if (screen !== 'explore') return;
    const timer = window.setInterval(() => {
      const current = saveDataRef.current;
      const lu = current.livingUniverse;
      const activeSpeed = lu.paused ? 0 : (lu.simulationClock?.speed ?? lu.timeScale);
      const deltaHours = realSecondsToSimHours(1, activeSpeed === 3 ? 2 : (activeSpeed as SimulationSpeed));
      if (lu.paused || deltaHours <= 0) return;

      try {
        const gen = generatorRef.current;
        const focusCoords = viewportRef.current?.getCameraFocusCoords() ?? null;
        const simStart = performance.now();
        const nextLiving = stepLivingUniverse(lu, gen, deltaHours, {
          focusCoords,
          followedWildlingId: followedWildlingIdRef.current,
          fastAggregate: activeSpeed >= 10,
        });
        const simMs = Math.max(0, performance.now() - simStart);
        const tel = nextLiving.simTelemetry;
        viewportRef.current?.recordSimMetrics(
          simMs,
          tel?.nearbyCount ?? nextLiving.wildlings.length,
          tel?.distantCount ?? 0,
          tel?.remoteCount ?? 0,
        );
        const nextSave: SaveData = {
          ...current,
          livingUniverse: nextLiving,
          progress: {
            ...current.progress,
            playtimeSeconds: current.progress.playtimeSeconds + 1,
          },
        };
        setSaveData(nextSave);
        simTickCounterRef.current += 1;
        if (simTickCounterRef.current % 15 === 0) {
          persistSessionScreen('explore');
          commitSave(nextSave);
        }
      } catch (err) {
        console.error('Recovered from transient Living Universe simulation tick error:', err);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [screen, commitSave]);

  // Poll performance snapshot at 2 Hz ONLY while optional developer panel is open
  useEffect(() => {
    if (!perfPanelOpen) {
      setPerfSnapshot(null);
      return;
    }
    const readNow = () => {
      const snap = viewportRef.current?.getPerformanceSnapshot() ?? null;
      setPerfSnapshot(snap);
    };
    readNow();
    const timer = window.setInterval(readNow, 500);
    return () => window.clearInterval(timer);
  }, [perfPanelOpen]);

  // Sync camera choreography when app screen changes
  useEffect(() => {
    viewportRef.current?.setScreenMode(screen);
  }, [screen]);

  // Sync discovered marker colors when discoveries update
  useEffect(() => {
    viewportRef.current?.updateDiscoveredIds(saveData.discoveries.map((d) => d.featureId));
  }, [saveData.discoveries]);

  // Sync environment toggles (excluding live solarTimeHours so viewport sun never snaps backward)
  useEffect(() => {
    viewportRef.current?.setEnvironmentState({
      dayNightPaused: envState.dayNightPaused,
      dayNightSpeed: envState.dayNightSpeed,
      showClouds: envState.showClouds,
      showAtmosphere: envState.showAtmosphere,
      showMarkers: envState.showMarkers,
    });
  }, [
    envState.dayNightPaused,
    envState.dayNightSpeed,
    envState.showClouds,
    envState.showAtmosphere,
    envState.showMarkers,
  ]);

  // Guard accidental Android edge-swipe / browser Back button from booting the player out of active play
  const uiOverlayStateRef = useRef({
    screen,
    planetScienceOpen,
    livingDrawerOpen,
    journalOpen,
    settingsOpen,
    sculptModeActive,
    underwaterActive: scaleTelemetry.underwaterActive,
    cutawayActive: scaleTelemetry.cutawayActive,
  });
  uiOverlayStateRef.current = {
    screen,
    planetScienceOpen,
    livingDrawerOpen,
    journalOpen,
    settingsOpen,
    sculptModeActive,
    underwaterActive: scaleTelemetry.underwaterActive,
    cutawayActive: scaleTelemetry.cutawayActive,
  };

  useEffect(() => {
    if (screen === 'title') return;
    try {
      if (window.history.state?.mvGuardScreen !== screen) {
        window.history.pushState({ mvGuard: true, mvGuardScreen: screen }, '');
      }
    } catch {
      // Ignore restricted iframe history policies
    }

    const onPopState = () => {
      const s = uiOverlayStateRef.current;
      let consumed = false;
      if (s.planetScienceOpen) {
        setPlanetScienceOpen(false);
        consumed = true;
      } else if (s.livingDrawerOpen) {
        setLivingDrawerOpen(false);
        consumed = true;
      } else if (s.journalOpen) {
        setJournalOpen(false);
        consumed = true;
      } else if (s.settingsOpen) {
        setSettingsOpen(false);
        consumed = true;
      } else if (s.sculptModeActive) {
        setSculptModeActive(false);
        consumed = true;
      } else if (s.underwaterActive) {
        viewportRef.current?.exitUnderwaterView();
        consumed = true;
      } else if (s.cutawayActive) {
        viewportRef.current?.setCutawayMode(false);
        consumed = true;
      } else if (s.screen === 'new_game' || s.screen === 'universe') {
        setScreen('title');
        return;
      } else if (s.screen === 'explore') {
        // Absorb accidental edge-swipe back while orbiting the 3D globe so player isn't booted to Home
        consumed = true;
      }
      if (consumed) {
        try {
          window.history.pushState({ mvGuard: true, mvGuardScreen: s.screen }, '');
        } catch {
          // Ignore restricted iframe history policies
        }
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [screen]);

  const openNewGame = useCallback(() => {
    audioManager.playUiTap(1.08);
    setScreen('new_game');
  }, []);

  const startNewGame = useCallback(
    (
      params: PlanetGenerationParams,
      startingCoords: GeoCoordinates,
      graphicsPreset: GraphicsPresetId,
      playerConfig: PlayerCharacterCreationConfig,
    ) => {
      const next = createInitialSaveData(
        params,
        graphicsPreset,
        startingCoords,
        playerConfig,
      );
      viewportRef.current?.setGraphicsPreset(graphicsPreset);
      offlineCheckedOnBootRef.current = true;
      setOfflineSummary(null);
      setSelectedRegion(null);
      setRecentDiscovery(null);
      setScanStatusMessage(null);
      setFollowedWildlingId(null);
      setSculptModeActive(false);
      setLivingDrawerOpen(false);
      setPlanetScienceOpen(false);
      setJournalOpen(false);
      setSettingsOpen(false);
      if (viewportRef.current) {
        viewportRef.current.exitUnderwaterView();
        viewportRef.current.setCutawayMode(false);
        viewportRef.current.setFollowedWildling(null);
        viewportRef.current.setSelectionMarker(null);
        viewportRef.current.setPlanetOverlayMode('natural');
        viewportRef.current.updatePlanet(next.genesisParams, [], next.livingUniverse);
        setDiagnostics(viewportRef.current.getDiagnostics());
      }
      persistState(next);
      setScreen('explore');
      // Fly camera smoothly toward the Royal Clan landing site (or primary settlement)
      const royalClanCoords =
        next.livingUniverse.clans?.find((c) => c.isRoyalClan)?.homeCoords ??
        next.livingUniverse.settlement.coords;
      window.setTimeout(() => {
        viewportRef.current?.flyToCoordinates(royalClanCoords, 4.4);
      }, 60);
      audioManager.startOrbitalAmbience();
      audioManager.playUiTap(1.12);
      if (window.innerWidth <= 1024 || 'ontouchstart' in window) void requestFullscreenLandscape();
    },
    [persistState],
  );

  const handleSetSimulationSpeed = useCallback(
    (speed: SimulationSpeed) => {
      audioManager.playUiTap(speed === 0 ? 0.88 : 1.05);
      const current = saveDataRef.current;
      const nextLu = setSimulationSpeedAction(current.livingUniverse, speed);
      persistState({ ...current, livingUniverse: nextLu });
    },
    [persistState],
  );

  const handleToggleSimulationPause = useCallback(() => {
    audioManager.playUiTap(0.96);
    const current = saveDataRef.current;
    const nextLu = toggleSimulationPauseAction(current.livingUniverse);
    persistState({ ...current, livingUniverse: nextLu });
  }, [persistState]);

  const handleSetGlobalTaxRate = useCallback(
    (ratePct: number) => {
      const current = saveDataRef.current;
      const res = setGlobalTaxRateAction(current.livingUniverse, ratePct);
      persistState({ ...current, livingUniverse: res.nextState });
      setLivingActionFeedback(res.feedback);
    },
    [persistState],
  );

  const handleSetCategoryTaxOverride = useCallback(
    (category: TaxCategoryId, ratePct: number | null) => {
      const current = saveDataRef.current;
      const res = setCategoryTaxOverrideAction(current.livingUniverse, category, ratePct);
      persistState({ ...current, livingUniverse: res.nextState });
      setLivingActionFeedback(res.feedback);
    },
    [persistState],
  );

  const handleToggleRoyalLaw = useCallback(
    (lawId: string) => {
      audioManager.playUiTap(1.04);
      const current = saveDataRef.current;
      const res = toggleRoyalLawAction(current.livingUniverse, lawId);
      persistState({ ...current, livingUniverse: res.nextState });
      setLivingActionFeedback(res.feedback);
    },
    [persistState],
  );

  const handleSpendRoyalTreasury = useCallback(
    (
      purpose: 'construction_support' | 'community_aid' | 'public_project',
      amount: number,
      projectId?: string,
    ) => {
      audioManager.playUiTap(1.08);
      const current = saveDataRef.current;
      const res = spendRoyalTreasuryAction(current.livingUniverse, purpose, amount, projectId);
      if (res.ok) {
        persistState({ ...current, livingUniverse: res.nextState });
      }
      setLivingActionFeedback(res.feedback);
    },
    [persistState],
  );

  const handleToggleSovereignControl = useCallback(
    (explicitMode?: 'autonomous' | 'direct') => {
      audioManager.playUiTap(1.06);
      const current = saveDataRef.current;
      const currentMode = current.livingUniverse.playerControl?.mode ?? 'autonomous';
      const nextMode = explicitMode ?? (currentMode === 'direct' ? 'autonomous' : 'direct');
      const res = toggleSovereignControlModeAction(current.livingUniverse, nextMode);
      if (res.ok) {
        persistState({ ...current, livingUniverse: res.nextState });
      }
      setLivingActionFeedback(res.feedback);
    },
    [persistState],
  );

  const handleIssueSovereignOrder = useCallback(
    (
      kind: DirectOrderKind,
      options?: { targetCoords?: GeoCoordinates; targetResource?: ResourceItemKey },
    ) => {
      audioManager.playUiTap(1.08);
      const current = saveDataRef.current;
      const res = issueDirectSovereignOrderAction(current.livingUniverse, kind, options);
      if (res.ok) {
        persistState({ ...current, livingUniverse: res.nextState });
      }
      setLivingActionFeedback(res.feedback);
    },
    [persistState],
  );

  const enterGenesis = useCallback(() => {
    audioManager.startOrbitalAmbience();
    audioManager.playUiTap(1.08);
    if (window.innerWidth <= 1024 || 'ontouchstart' in window) {
      void requestFullscreenLandscape();
    }
    setScreen('explore');
  }, []);

  const enterUniverse = useCallback(() => {
    audioManager.startOrbitalAmbience();
    audioManager.playUiTap(0.95);
    setScreen('universe');
  }, []);

  // Global keyboard shortcuts (Enter/Space on Title, M mute, H hide HUD, Escape close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Escape') {
        if (planetScienceOpen) {
          setPlanetScienceOpen(false);
          return;
        }
        if (livingDrawerOpen) {
          setLivingDrawerOpen(false);
          return;
        }
        if (journalOpen) {
          setJournalOpen(false);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (scaleTelemetry.underwaterActive) {
          viewportRef.current?.exitUnderwaterView();
          return;
        }
        if (scaleTelemetry.cutawayActive) {
          viewportRef.current?.setCutawayMode(false);
          return;
        }
      }

      if (screen === 'title' && !settingsOpen && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        enterGenesis();
        return;
      }

      const anyModalOpen = journalOpen || settingsOpen || livingDrawerOpen || planetScienceOpen;
      if (screen === 'explore' && !anyModalOpen) {
        if (e.code === 'KeyM') {
          const nextAudio: AudioSettings = {
            ...saveDataRef.current.audio,
            muted: !saveDataRef.current.audio.muted,
          };
          persistState({ ...saveDataRef.current, audio: nextAudio });
        } else if (e.code === 'KeyH') {
          setHudHidden((prev) => !prev);
        } else if (e.code === 'KeyF') {
          e.preventDefault();
          handleToggleFullscreen();
        } else if (e.code === 'KeyP') {
          setPerfPanelOpen((prev) => !prev);
        }
      } else if (e.code === 'KeyF' && !anyModalOpen) {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (e.code === 'KeyP' && !anyModalOpen) {
        setPerfPanelOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    journalOpen,
    settingsOpen,
    livingDrawerOpen,
    planetScienceOpen,
    scaleTelemetry.underwaterActive,
    scaleTelemetry.cutawayActive,
    enterGenesis,
    persistState,
    handleToggleFullscreen,
  ]);

  // Real playable orbital scanning sequence with 3D sweep shader, audio pulses & persistent registration
  const handleStartScan = useCallback(() => {
    if (!selectedRegion || isScanning) return;
    audioManager.startOrbitalAmbience();
    audioManager.playScanPulse();

    setIsScanning(true);
    setScanProgress(0.02);
    setScanStatusMessage(null);
    viewportRef.current?.setScanState(true, 0.02);

    const startMs = performance.now();
    const durationMs = 1500;
    const regionSnapshot = selectedRegion;
    let secondPulsePlayed = false;

    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
    }

    scanTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startMs;
      const progress = Math.min(1, elapsed / durationMs);
      setScanProgress(progress);
      viewportRef.current?.setScanState(true, progress);

      if (progress > 0.52 && !secondPulsePlayed) {
        secondPulsePlayed = true;
        audioManager.playScanPulse();
      }

      if (progress >= 1) {
        if (scanTimerRef.current !== null) {
          window.clearInterval(scanTimerRef.current);
          scanTimerRef.current = null;
        }
        setIsScanning(false);
        setScanProgress(0);
        viewportRef.current?.setScanState(false, 0);

        const currentSave = saveDataRef.current;
        const feature = regionSnapshot.nearbyFeature;

        if (feature) {
          const alreadyExists = currentSave.discoveries.some((d) => d.featureId === feature.id);
          if (!alreadyExists) {
            const record: DiscoveryRecord = {
              id: feature.id,
              featureId: feature.id,
              slotKey: feature.slotKey,
              planetId: feature.planetId,
              seed: currentSave.genesisParams.seed,
              name: feature.name,
              category: feature.category,
              summary: feature.summary,
              fieldNotes: feature.fieldNotes,
              futureEcologyNote: feature.futureEcologyNote,
              coords: feature.coords,
              biome: feature.biome,
              elevationMeters: feature.elevationMeters,
              habitabilityIndex: feature.habitabilityIndex,
              mineralIndex: feature.mineralIndex,
              temperatureC: feature.temperatureC,
              rarity: feature.rarity,
              discoveredAtIso: new Date().toISOString(),
            };
            const nextSave: SaveData = {
              ...currentSave,
              discoveries: [record, ...currentSave.discoveries],
              progress: {
                ...currentSave.progress,
                totalScansCompleted: currentSave.progress.totalScansCompleted + 1,
              },
            };
            persistState(nextSave);
            setRecentDiscovery(record);
            setScanStatusMessage(`Logged "${feature.name}" to Discovery Journal.`);
            audioManager.playDiscoveryChime();
          } else {
            const nextSave: SaveData = {
              ...currentSave,
              progress: {
                ...currentSave.progress,
                totalScansCompleted: currentSave.progress.totalScansCompleted + 1,
              },
            };
            persistState(nextSave);
            setScanStatusMessage(`Confirmed existing landmark: ${feature.name}.`);
            audioManager.playUiTap(1.15);
          }
        } else {
          const nextSave: SaveData = {
            ...currentSave,
            progress: {
              ...currentSave.progress,
              totalScansCompleted: currentSave.progress.totalScansCompleted + 1,
            },
          };
          persistState(nextSave);
          setScanStatusMessage(
            `Survey complete: Habitability ${regionSnapshot.sample.habitabilityIndex}/100 · Minerals ${regionSnapshot.sample.mineralIndex}. No unique anomaly at these coordinates.`,
          );
          audioManager.playUiTap(0.92);
        }
      }
    }, 50);
  }, [selectedRegion, isScanning, persistState]);

  const handleFocusNextSignal = useCallback(() => {
    if (!nextUndiscoveredFeature || !viewportRef.current) return;
    audioManager.playUiTap(1.05);
    viewportRef.current.selectFeatureById(nextUndiscoveredFeature.id);
  }, [nextUndiscoveredFeature]);

  const handleSelectGraphicsPreset = useCallback(
    (preset: GraphicsPresetId) => {
      audioManager.playUiTap(1.0);
      viewportRef.current?.setGraphicsPreset(preset);
      if (viewportRef.current) {
        setDiagnostics(viewportRef.current.getDiagnostics());
        window.setTimeout(() => {
          if (viewportRef.current) {
            setDiagnostics(viewportRef.current.getDiagnostics());
          }
        }, 180);
      }
      persistState({ ...saveDataRef.current, graphicsPreset: preset });
    },
    [persistState],
  );

  const handleUpdateAudio = useCallback(
    (audio: AudioSettings) => {
      audioManager.applySettings(audio);
      persistState({ ...saveDataRef.current, audio });
    },
    [persistState],
  );

  const handleUpdateTouchControls = useCallback(
    (touchControls: TouchControlSettings) => {
      viewportRef.current?.setTouchControls(touchControls);
      persistState({ ...saveDataRef.current, touchControls });
    },
    [persistState],
  );

  const handleApplySculpt = useCallback(
    (tool: HabitatSculptToolId) => {
      if (!selectedRegion) {
        setSculptFeedback('Tap a land or coastal region on Genesis first.');
        return;
      }
      const current = saveDataRef.current;
      const res = applyHabitatSculptTool(
        current.livingUniverse,
        generatorRef.current,
        tool,
        selectedRegion.coords,
      );
      audioManager.playUiTap(res.ok ? 1.12 : 0.84);
      setSculptFeedback(res.feedback);
      if (res.ok) {
        const edits = res.nextState.foodWeb.habitatSculptEdits ?? [];
        if (res.affectedCoords && res.affectedRadiusDeg) {
          viewportRef.current?.applyLocalTerrainSculpt(
            res.affectedCoords,
            res.affectedRadiusDeg,
            edits,
          );
        }
        persistState({ ...current, livingUniverse: res.nextState });
      }
    },
    [selectedRegion, persistState],
  );

  const handleUndoSculpt = useCallback(() => {
    const current = saveDataRef.current;
    const res = undoLastHabitatSculpt(current.livingUniverse, generatorRef.current);
    audioManager.playUiTap(res.ok ? 0.96 : 0.84);
    setSculptFeedback(res.feedback);
    if (res.ok) {
      const edits = res.nextState.foodWeb.habitatSculptEdits ?? [];
      if (res.affectedCoords && res.affectedRadiusDeg) {
        viewportRef.current?.applyLocalTerrainSculpt(
          res.affectedCoords,
          res.affectedRadiusDeg,
          edits,
        );
      }
      persistState({ ...current, livingUniverse: res.nextState });
    }
  }, [persistState]);

  const handleRegenerateGenesis = useCallback(
    (nextParams: PlanetGenerationParams) => {
      audioManager.playDiscoveryChime();
      setSelectedRegion(null);
      setRecentDiscovery(null);
      setScanStatusMessage(null);
      setFollowedWildlingId(null);
      viewportRef.current?.setFollowedWildling(null);
      const nextGen = new ProceduralPlanetGenerator(nextParams);
      const nextLiving = createInitialLivingUniverse(nextGen);
      viewportRef.current?.setSelectionMarker(null);
      viewportRef.current?.updatePlanet(nextParams, [], nextLiving);
      if (viewportRef.current) {
        setDiagnostics(viewportRef.current.getDiagnostics());
      }
      persistState({
        ...saveDataRef.current,
        genesisParams: nextParams,
        discoveries: [],
        livingUniverse: nextLiving,
      });
    },
    [persistState],
  );

  const handleImportSaveJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      const result = saveManager.importJson(raw);
      if (!result.valid || !result.data) {
        return { ok: false, error: result.error };
      }
      const imported = result.data;
      setFollowedWildlingId(null);
      viewportRef.current?.setFollowedWildling(null);
      viewportRef.current?.setGraphicsPreset(imported.graphicsPreset);
      viewportRef.current?.updatePlanet(
        imported.genesisParams,
        imported.discoveries.map((d) => d.featureId),
        imported.livingUniverse,
      );
      viewportRef.current?.setPlanetOverlayMode(
        imported.livingUniverse.earthState?.activeOverlayMode ?? 'natural',
      );
      viewportRef.current?.setTouchControls(
        imported.touchControls ?? DEFAULT_TOUCH_CONTROL_SETTINGS,
      );
      audioManager.applySettings(imported.audio);
      setSelectedRegion(null);
      setRecentDiscovery(null);
      persistState(imported);
      return { ok: true };
    },
    [persistState],
  );

  const handleLocateDiscovery = useCallback((record: DiscoveryRecord) => {
    setJournalOpen(false);
    setScreen('explore');
    audioManager.playUiTap(1.08);
    viewportRef.current?.selectFeatureById(record.featureId);
  }, []);

  const handleLocateUnchartedSignal = useCallback((feature: DiscoverableFeature) => {
    setJournalOpen(false);
    setScreen('explore');
    audioManager.playUiTap(1.02);
    viewportRef.current?.selectFeatureById(feature.id);
  }, []);

  const handleWildlingAction = useCallback(
    (wildlingId: string, action: 'observe' | 'feed' | 'shelter') => {
      audioManager.playUiTap(action === 'feed' ? 1.15 : 1.04);
      const current = saveDataRef.current;
      const { nextState, feedback } = interactWithWildling(current.livingUniverse, wildlingId, action);
      setLivingActionFeedback(feedback);
      persistState({ ...current, livingUniverse: nextState });
    },
    [persistState],
  );

  const handleFollowWildling = useCallback((wildlingId: string) => {
    audioManager.playUiTap(1.08);
    setFollowedWildlingId(wildlingId);
    setLivingSelectedWildlingId(wildlingId);
    setLivingDrawerOpen(false);
    setScreen('explore');
    viewportRef.current?.setFollowedWildling(wildlingId);
  }, []);

  const handleStopFollowing = useCallback(() => {
    audioManager.playUiTap(0.95);
    setFollowedWildlingId(null);
    viewportRef.current?.setFollowedWildling(null);
  }, []);

  const handleApplyHabitatInfluence = useCallback(
    (kind: HabitatInterventionKind, coords: GeoCoordinates) => {
      const current = saveDataRef.current;
      const res = applyPlayerHabitatInfluence(
        current.livingUniverse,
        generatorRef.current,
        kind,
        coords,
      );
      audioManager.playUiTap(res.ok ? 1.12 : 0.85);
      setLivingActionFeedback(res.feedback);
      if (res.ok) {
        persistState({ ...current, livingUniverse: res.nextState });
      }
    },
    [persistState],
  );

  const handleIntroduceSpecies = useCallback(
    (speciesId: FunctionalSpeciesId, coords: GeoCoordinates) => {
      const current = saveDataRef.current;
      const res = introduceCompatibleSpecies(
        current.livingUniverse,
        generatorRef.current,
        speciesId,
        coords,
      );
      if (res.ok) {
        audioManager.playDiscoveryChime();
        persistState({ ...current, livingUniverse: res.nextState });
      } else {
        audioManager.playUiTap(0.85);
      }
      setLivingActionFeedback(res.feedback);
    },
    [persistState],
  );

  const handleEncourageCollaboration = useCallback(() => {
    audioManager.playDiscoveryChime();
    const current = saveDataRef.current;
    const { nextState, feedback } = encourageHomieCollaboration(current.livingUniverse);
    setLivingActionFeedback(feedback);
    persistState({ ...current, livingUniverse: nextState });
  }, [persistState]);

  const handleSetControlMode = useCallback(
    (mode: CivilizationControlMode) => {
      audioManager.playUiTap(1.0);
      const current = saveDataRef.current;
      const nextLiving = setCivilizationControlMode(current.livingUniverse, mode);
      setLivingActionFeedback(`Switched governance to ${mode} mode.`);
      persistState({ ...current, livingUniverse: nextLiving });
    },
    [persistState],
  );

  const handleSetGuidancePriority = useCallback(
    (priority: GuidancePriority) => {
      audioManager.playUiTap(1.02);
      const current = saveDataRef.current;
      const nextLiving = setGuidancePriority(current.livingUniverse, priority);
      setLivingActionFeedback(`Settlement priority set to ${priority.replace(/_/g, ' ')}.`);
      persistState({ ...current, livingUniverse: nextLiving });
    },
    [persistState],
  );

  const handleDirectAllocation = useCallback(
    (target: 'food_water' | 'ore_tools' | 'research_grant') => {
      audioManager.playUiTap(1.1);
      const current = saveDataRef.current;
      const { nextState, feedback } = executeDirectAllocation(current.livingUniverse, target);
      setLivingActionFeedback(feedback);
      persistState({ ...current, livingUniverse: nextState });
    },
    [persistState],
  );

  const handleAssignDirectTask = useCallback(
    (homieId: string, taskKind: HomieTaskKind, facilityId: string) => {
      const current = saveDataRef.current;
      const res = assignDirectHomieTask(current.livingUniverse, homieId, taskKind, facilityId);
      audioManager.playUiTap(res.accepted ? 1.12 : 0.84);
      setLivingActionFeedback(res.feedback);
      persistState({ ...current, livingUniverse: res.nextState });
    },
    [persistState],
  );

  const handleConveneCouncil = useCallback(() => {
    audioManager.playUiTap(1.08);
    const current = saveDataRef.current;
    const { nextState, feedback } = conveneCommunityCouncil(current.livingUniverse);
    setLivingActionFeedback(feedback);
    persistState({ ...current, livingUniverse: nextState });
  }, [persistState]);

  const handleProposeConstruction = useCallback(
    (kind: ConstructionBuildingKind, regionId: string) => {
      audioManager.playUiTap(1.08);
      const current = saveDataRef.current;
      const res = proposeRegionalConstructionAction(
        current.livingUniverse,
        generatorRef.current,
        kind,
        regionId,
      );
      setLivingActionFeedback(res.feedback);
      persistState({ ...current, livingUniverse: res.nextState });
    },
    [persistState],
  );

  const handleStudySpeciesCompatibility = useCallback(
    (speciesId: FunctionalSpeciesId) => {
      audioManager.playUiTap(1.04);
      const current = saveDataRef.current;
      const res = studyWildlingCompatibilityAction(current.livingUniverse, speciesId);
      setLivingActionFeedback(res.feedback);
      persistState({ ...current, livingUniverse: res.nextState });
    },
    [persistState],
  );

  const handleSetOverlayMode = useCallback(
    (mode: PlanetOverlayMode) => {
      audioManager.playUiTap(1.04);
      viewportRef.current?.setPlanetOverlayMode(mode);
      const current = saveDataRef.current;
      const nextLiving = setPlanetOverlayPreference(
        current.livingUniverse,
        generatorRef.current,
        mode,
      );
      setEarthActionFeedback(
        mode === 'natural'
          ? 'Returned planetary globe to natural PBR relief.'
          : `Activated 3D ${mode} planetary overlay.`,
      );
      persistState({ ...current, livingUniverse: nextLiving });
    },
    [persistState],
  );

  const handleToggleCutaway = useCallback(() => {
    audioManager.playUiTap(1.06);
    const nextActive = !scaleTelemetry.cutawayActive;
    viewportRef.current?.setCutawayMode(nextActive);
    setEarthActionFeedback(
      nextActive
        ? '3D Planetary Cutaway active: inspecting Inner Core, Outer Core, Mantle & Crust.'
        : 'Closed 3D Planetary Cutaway.',
    );
  }, [scaleTelemetry.cutawayActive]);

  const handleDiveUnderwater = useCallback((coords: GeoCoordinates) => {
    audioManager.playUiTap(0.92);
    setFollowedWildlingId(null);
    viewportRef.current?.setFollowedWildling(null);
    setScreen('explore');
    const info = viewportRef.current?.enterUnderwaterView(coords);
    if (info) {
      setEarthActionFeedback(
        `Submerged into ${info.zoneName} (-${info.depthMeters}m, ${info.waterTempC}°C).`,
      );
    }
  }, []);

  const handleExitUnderwater = useCallback(() => {
    audioManager.playUiTap(1.08);
    viewportRef.current?.exitUnderwaterView();
  }, []);

  const handleSurveyOrExtractDeposit = useCallback(
    (depositId: string) => {
      const current = saveDataRef.current;
      const res = dispatchDepositSurveyOrExtract(
        current.livingUniverse,
        generatorRef.current,
        depositId,
      );
      audioManager.playUiTap(res.ok ? 1.12 : 0.85);
      setEarthActionFeedback(res.feedback);
      if (res.ok) {
        persistState({ ...current, livingUniverse: res.nextState });
      }
    },
    [persistState],
  );

  const handleToggleGeoAlerts = useCallback(() => {
    audioManager.playUiTap(1.0);
    const current = saveDataRef.current;
    const nextLiving = toggleGeologicalAlerts(current.livingUniverse, generatorRef.current);
    const enabled = nextLiving.earthState?.geologicalAlertsEnabled ?? true;
    setEarthActionFeedback(
      enabled
        ? 'Geological & seismic event notifications enabled.'
        : 'Geological & seismic event notifications muted.',
    );
    persistState({ ...current, livingUniverse: nextLiving });
  }, [persistState]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#040813]">
      {/* Dedicated isolated WebGL canvas host — never torn down on HUD state updates */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 z-0 w-full h-full"
        aria-label="Interactive 3D Planet Genesis Viewport"
      />

      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040813]/95 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-slate-700 bg-[#0b1526] p-6">
            <h2 className="font-display text-lg font-semibold text-white">
              Graphics Context Paused
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              WebGL rendering was interrupted by the device. Restoring Genesis automatically when available.
            </p>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <TitleScreen
          planetName={saveData.genesisParams.name}
          hasSavedProgress={hasExistingSave}
          discoveredCount={saveData.discoveries.length}
          totalFeatures={allFeatures.length}
          seed={saveData.genesisParams.seed}
          isFullscreen={displayState.isFullscreen}
          onEnterUniverse={enterUniverse}
          onNewGame={openNewGame}
          onEnterGenesis={enterGenesis}
          onToggleFullscreen={handleToggleFullscreen}
          onOpenSettings={() => {
            audioManager.playUiTap();
            setSettingsOpen(true);
          }}
        />
      )}

      {screen === 'new_game' && (
        <NewGameScreen
          hasExistingSave={hasExistingSave}
          defaultGraphics={saveData.graphicsPreset}
          onStartWorld={startNewGame}
          onBack={() => setScreen('title')}
        />
      )}

      {screen === 'universe' && (
        <UniverseOverview
          genesisParams={saveData.genesisParams}
          genesisMetrics={genesisMetrics}
          discoveredCount={saveData.discoveries.length}
          totalFeatures={allFeatures.length}
          isFullscreen={displayState.isFullscreen}
          onEnterGenesis={enterGenesis}
          onToggleFullscreen={handleToggleFullscreen}
          onBackToTitle={() => {
            audioManager.playUiTap(0.92);
            setScreen('title');
          }}
          onOpenSettings={() => {
            audioManager.playUiTap();
            setSettingsOpen(true);
          }}
        />
      )}

      {screen === 'explore' && (
        <ExplorationHUD
          planetName={saveData.genesisParams.name}
          seed={saveData.genesisParams.seed}
          solarTimeHours={solarTimeDisplay}
          discoveredCount={saveData.discoveries.length}
          totalFeatures={allFeatures.length}
          selectedRegion={selectedRegion}
          isScanning={isScanning}
          scanProgress={scanProgress}
          scanStatusMessage={scanStatusMessage}
          recentDiscovery={recentDiscovery}
          discoveredFeatureIds={discoveredFeatureIds}
          envState={envState}
          muted={saveData.audio.muted}
          hudHidden={hudHidden}
          dockExpanded={dockExpanded}
          isFullscreen={displayState.isFullscreen}
          nextUndiscoveredFeature={nextUndiscoveredFeature}
          livingUniverse={saveData.livingUniverse}
          followedWildling={followedWildling}
          generator={generator}
          sculptModeActive={sculptModeActive}
          selectedSculptTool={selectedSculptTool}
          sculptFeedback={sculptFeedback}
          onToggleSculptMode={() => {
            audioManager.playUiTap(1.04);
            setSculptFeedback(null);
            setSculptModeActive((prev) => !prev);
          }}
          onSelectSculptTool={(tool) => {
            audioManager.playUiTap(1.0);
            setSelectedSculptTool(tool);
            setSculptFeedback(null);
          }}
          onApplySculpt={handleApplySculpt}
          onUndoSculpt={handleUndoSculpt}
          onStartScan={handleStartScan}
          onClearSelection={() => {
            setSelectedRegion(null);
            setScanStatusMessage(null);
            viewportRef.current?.setSelectionMarker(null);
          }}
          onFocusNextSignal={handleFocusNextSignal}
          onFocusHaven={() => {
            audioManager.playUiTap(1.06);
            setFollowedWildlingId(null);
            viewportRef.current?.setFollowedWildling(null);
            viewportRef.current?.flyToCoordinates(saveData.livingUniverse.settlement.coords, 3.25);
          }}
          onStopFollowing={handleStopFollowing}
          onInspectFollowedWildling={() => {
            if (!followedWildling) return;
            audioManager.playUiTap(1.04);
            setLivingSelectedWildlingId(followedWildling.id);
            setLivingDrawerTab('wildlings');
            setLivingActionFeedback(`Inspecting ${followedWildling.speciesName} ${followedWildling.name}.`);
            setLivingDrawerOpen(true);
          }}
          onDismissRecentDiscovery={() => setRecentDiscovery(null)}
          onOpenUniverse={enterUniverse}
          onOpenLivingWorld={() => {
            audioManager.playUiTap(1.06);
            setLivingActionFeedback(null);
            setLivingDrawerOpen(true);
          }}
          onOpenJournal={() => {
            audioManager.playUiTap();
            setJournalOpen(true);
          }}
          onOpenSettings={() => {
            audioManager.playUiTap();
            setSettingsOpen(true);
          }}
          onToggleMute={() =>
            handleUpdateAudio({ ...saveData.audio, muted: !saveData.audio.muted })
          }
          onToggleFullscreen={handleToggleFullscreen}
          onToggleHudHidden={() => setHudHidden((prev) => !prev)}
          onToggleDockExpanded={() => setDockExpanded((prev) => !prev)}
          onUpdateEnv={(patch) => setEnvState((prev) => ({ ...prev, ...patch }))}
          onZoomIn={() => viewportRef.current?.zoomBy(0.84)}
          onZoomOut={() => viewportRef.current?.zoomBy(1.18)}
          onResetCamera={() => {
            audioManager.playUiTap(0.95);
            setFollowedWildlingId(null);
            viewportRef.current?.setFollowedWildling(null);
            viewportRef.current?.resetCamera();
          }}
          scaleTelemetry={scaleTelemetry}
          onOpenPlanetScience={() => {
            audioManager.playUiTap(1.06);
            setEarthActionFeedback(null);
            setPlanetScienceOpen(true);
          }}
          onSetOverlayMode={handleSetOverlayMode}
          onToggleCutaway={handleToggleCutaway}
          onDiveUnderwater={handleDiveUnderwater}
          onExitUnderwater={handleExitUnderwater}
          onSetSimulationSpeed={handleSetSimulationSpeed}
          autosaveStatus={autosaveStatus}
          onToggleSovereignControl={() => handleToggleSovereignControl()}
          onOpenFamilyTree={() => {
            audioManager.playUiTap(1.06);
            setLivingDrawerTab('genealogy');
            setLivingActionFeedback(null);
            setLivingDrawerOpen(true);
          }}
        />
      )}

      {livingDrawerOpen && (
        <LivingWorldDrawer
          state={saveData.livingUniverse}
          initialTab={livingDrawerTab}
          initialSelectedWildlingId={livingSelectedWildlingId}
          initialSelectedHomieId={livingSelectedHomieId}
          selectedRegionCoords={selectedRegion?.coords ?? null}
          followedWildlingId={followedWildlingId}
          actionFeedback={livingActionFeedback}
          onClose={() => setLivingDrawerOpen(false)}
          onTogglePause={handleToggleSimulationPause}
          onSetTimeScale={handleSetSimulationSpeed}
          onFocusCoordinates={(coords, _label, distance = 3.25) => {
            audioManager.playUiTap(1.06);
            setFollowedWildlingId(null);
            viewportRef.current?.setFollowedWildling(null);
            setLivingDrawerOpen(false);
            setScreen('explore');
            viewportRef.current?.flyToCoordinates(coords, Math.max(2.95, distance));
          }}
          onFollowWildling={handleFollowWildling}
          onWildlingAction={handleWildlingAction}
          onApplyHabitatInfluence={handleApplyHabitatInfluence}
          onIntroduceSpecies={handleIntroduceSpecies}
          onEncourageCollaboration={handleEncourageCollaboration}
          onSetControlMode={handleSetControlMode}
          onSetGuidancePriority={handleSetGuidancePriority}
          onDirectAllocation={handleDirectAllocation}
          onAssignDirectTask={handleAssignDirectTask}
          onConveneCouncil={handleConveneCouncil}
          onProposeConstruction={handleProposeConstruction}
          onStudySpeciesCompatibility={handleStudySpeciesCompatibility}
          onSetGlobalTaxRate={handleSetGlobalTaxRate}
          onSetCategoryTaxOverride={handleSetCategoryTaxOverride}
          onToggleRoyalLaw={handleToggleRoyalLaw}
          onSpendRoyalTreasury={handleSpendRoyalTreasury}
          onToggleSovereignControl={handleToggleSovereignControl}
          onIssueSovereignOrder={handleIssueSovereignOrder}
        />
      )}

      {offlineSummary && (
        <OfflineProgressModal
          summary={offlineSummary}
          onClose={() => setOfflineSummary(null)}
        />
      )}

      {planetScienceOpen && (
        <PlanetScienceModal
          generator={generator}
          livingUniverse={saveData.livingUniverse}
          scaleTelemetry={scaleTelemetry}
          actionFeedback={earthActionFeedback}
          onClose={() => setPlanetScienceOpen(false)}
          onSetOverlayMode={handleSetOverlayMode}
          onToggleCutaway={handleToggleCutaway}
          onToggleGeoAlerts={handleToggleGeoAlerts}
          onSurveyOrExtractDeposit={handleSurveyOrExtractDeposit}
          onFlyToCoords={(coords, distance = 4.2) => {
            audioManager.playUiTap(1.05);
            setFollowedWildlingId(null);
            viewportRef.current?.setFollowedWildling(null);
            setScreen('explore');
            viewportRef.current?.flyToCoordinates(coords, distance);
          }}
          onDiveUnderwater={handleDiveUnderwater}
        />
      )}

      {journalOpen && (
        <DiscoveryJournal
          discoveries={saveData.discoveries}
          allFeatures={allFeatures}
          seed={saveData.genesisParams.seed}
          onLocateDiscovery={handleLocateDiscovery}
          onLocateUnchartedSignal={handleLocateUnchartedSignal}
          onClose={() => setJournalOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          saveData={saveData}
          diagnostics={diagnostics}
          showPerfDiagnostics={perfPanelOpen}
          onTogglePerfDiagnostics={() => {
            audioManager.playUiTap(1.02);
            setPerfPanelOpen((prev) => !prev);
          }}
          onSelectGraphicsPreset={handleSelectGraphicsPreset}
          onUpdateAudio={handleUpdateAudio}
          onUpdateTouchControls={handleUpdateTouchControls}
          onResetCameraView={() => {
            audioManager.playUiTap(0.95);
            setFollowedWildlingId(null);
            viewportRef.current?.setFollowedWildling(null);
            viewportRef.current?.resetCamera();
          }}
          onTestAudioChime={() => {
            audioManager.startOrbitalAmbience();
            audioManager.playDiscoveryChime();
          }}
          onManualSave={() => saveManager.save(saveDataRef.current)}
          onExportSaveJson={() => saveManager.exportJson(saveDataRef.current)}
          onImportSaveJson={handleImportSaveJson}
          onRegenerateGenesis={handleRegenerateGenesis}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {perfPanelOpen && (
        <PerformanceDiagnosticsOverlay
          snapshot={perfSnapshot}
          preset={saveData.graphicsPreset}
          livingUniverse={saveData.livingUniverse}
          autosaveStatus={autosaveStatus}
          onClose={() => setPerfPanelOpen(false)}
        />
      )}

      {displayState.isPortraitMobile && !portraitDismissed && (
        <OrientationOverlay
          onRequestFullscreenLandscape={() => {
            audioManager.playUiTap(1.08);
            void requestFullscreenLandscape();
          }}
          onDismiss={() => setPortraitDismissed(true)}
        />
      )}
    </div>
  );
}
