import type {
  ActiveSimulationSpeed,
  LivingUniverseState,
  OfflineProgressSummary,
  SeasonName,
  SimulationClockState,
  SimulationSpeed,
  WorldCalendarDate,
} from '../types/livingUniverse';

// ============================================================================
// EXPLICIT UNIVERSAL TIME CONVERSION CONSTANTS (OPERATION 11)
// ============================================================================

export const SIMULATION_SPEEDS: ReadonlyArray<SimulationSpeed> = [0, 1, 2, 5, 10, 25, 50, 100];
export const ACTIVE_SIMULATION_SPEEDS: ReadonlyArray<ActiveSimulationSpeed> = [
  1, 2, 5, 10, 25, 50, 100,
];

/** 4 real seconds = 1 in-game hour at 1x speed (0.25 in-game hours per real second). */
export const REAL_SECONDS_PER_SIM_HOUR_AT_1X = 4;
export const HOURS_PER_DAY = 24;
export const DAYS_PER_SEASON = 15;
export const SEASONS_PER_YEAR = 4;
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS_PER_YEAR; // 60 in-game days = 1 year
export const HOURS_PER_YEAR = HOURS_PER_DAY * DAYS_PER_YEAR; // 1,440 sim hours = 1 year
export const INITIAL_SIM_HOURS = 10.5; // Year 1 · Spring 1 · 10:30

/**
 * Mobile-safe maximum simulated hours in a single catch-up resume pass (12 in-game years = 17,280h).
 * Prevents main-thread freeze on extreme multi-month absences while reporting any cap honestly.
 */
export const MAX_OFFLINE_CATCHUP_SIM_HOURS = HOURS_PER_YEAR * 12;

/** Minimum real-world elapsed seconds before showing an Offline Progress Summary modal */
export const MIN_REAL_SECONDS_FOR_OFFLINE_MODAL = 12;

const SEASONS: ReadonlyArray<SeasonName> = ['Spring', 'Summer', 'Autumn', 'Winter'];

export function isValidSimulationSpeed(v: unknown): v is SimulationSpeed {
  return (
    v === 0 ||
    v === 1 ||
    v === 2 ||
    v === 5 ||
    v === 10 ||
    v === 25 ||
    v === 50 ||
    v === 100
  );
}

export function normalizeSimulationSpeed(raw: unknown): SimulationSpeed {
  if (isValidSimulationSpeed(raw)) return raw;
  if (raw === 3) return 2; // Smooth migration for legacy 3x saves
  return 1;
}

export function formatCalendarDate(totalSimHours: number): WorldCalendarDate {
  const safeHours = Math.max(0, Number.isFinite(totalSimHours) ? totalSimHours : INITIAL_SIM_HOURS);
  const zeroBasedDay = Math.floor(safeHours / HOURS_PER_DAY);
  const simDay = zeroBasedDay + 1;
  const hourFloat = safeHours - zeroBasedDay * HOURS_PER_DAY;
  const simHour = Math.min(23, Math.max(0, Math.floor(hourFloat)));
  const simMinute = Math.min(59, Math.max(0, Math.floor((hourFloat - simHour) * 60)));

  const year = Math.floor(zeroBasedDay / DAYS_PER_YEAR) + 1;
  const dayOfYear = (zeroBasedDay % DAYS_PER_YEAR) + 1;
  const seasonIdx = Math.floor((dayOfYear - 1) / DAYS_PER_SEASON) % SEASONS_PER_YEAR;
  const season = SEASONS[seasonIdx];
  const dayOfSeason = ((dayOfYear - 1) % DAYS_PER_SEASON) + 1;

  const hh = String(simHour).padStart(2, '0');
  const mm = String(simMinute).padStart(2, '0');
  return {
    year,
    season,
    dayOfSeason,
    dayOfYear,
    simDay,
    simHour,
    simMinute,
    formatted: `Year ${year} · ${season} ${dayOfSeason} · ${hh}:${mm}`,
  };
}

export function createBirthDateFromAge(
  currentTotalSimHours: number,
  ageYears: number,
): WorldCalendarDate {
  const birthHours = currentTotalSimHours - ageYears * HOURS_PER_YEAR;
  if (birthHours >= 0) {
    return formatCalendarDate(birthHours);
  }
  // Founders born prior to Genesis landing Year 1 (negative pre-landing years displayed cleanly as Pre-Landing Y-N)
  const yearsBeforeLanding = Math.ceil(Math.abs(birthHours) / HOURS_PER_YEAR);
  const remHours = ((birthHours % HOURS_PER_YEAR) + HOURS_PER_YEAR) % HOURS_PER_YEAR;
  const d = formatCalendarDate(remHours);
  const preYear = 1 - yearsBeforeLanding;
  return {
    ...d,
    year: preYear,
    simDay: Math.floor(birthHours / HOURS_PER_DAY) + 1,
    formatted: `Year ${preYear} · ${d.season} ${d.dayOfSeason}`,
  };
}

export function createInitialSimulationClock(
  nowUtcMs: number = Date.now(),
  initialSimHours: number = INITIAL_SIM_HOURS,
): SimulationClockState {
  return {
    totalSimHours: initialSimHours,
    speed: 1,
    lastActiveSpeed: 1,
    pausedByUser: false,
    lastSavedUtcMs: nowUtcMs,
    lastProcessedCheckpointHours: initialSimHours,
    realSecondsPerSimHourAt1x: REAL_SECONDS_PER_SIM_HOUR_AT_1X,
    daysPerYear: DAYS_PER_YEAR,
    processedEventKeys: [],
    totalOfflineSimHoursProcessed: 0,
  };
}

export function hydrateSimulationClock(
  existing: SimulationClockState | undefined,
  envSimDay: number,
  envSimHour: number,
  paused: boolean,
  legacyTimeScale: number,
  updatedAtIso?: string,
): SimulationClockState {
  const fallbackHours = Math.max(0, (Math.max(1, envSimDay) - 1) * HOURS_PER_DAY + Math.max(0, envSimHour));
  const parsedUpdatedMs = updatedAtIso ? Date.parse(updatedAtIso) : NaN;
  const fallbackUtcMs = Number.isFinite(parsedUpdatedMs) ? parsedUpdatedMs : Date.now();

  if (!existing || typeof existing !== 'object') {
    const normalized = normalizeSimulationSpeed(legacyTimeScale);
    const activeSpeed: ActiveSimulationSpeed = normalized === 0 ? 1 : normalized;
    return {
      totalSimHours: fallbackHours,
      speed: paused ? 0 : activeSpeed,
      lastActiveSpeed: activeSpeed,
      pausedByUser: paused,
      lastSavedUtcMs: fallbackUtcMs,
      lastProcessedCheckpointHours: fallbackHours,
      realSecondsPerSimHourAt1x: REAL_SECONDS_PER_SIM_HOUR_AT_1X,
      daysPerYear: DAYS_PER_YEAR,
      processedEventKeys: [],
      totalOfflineSimHoursProcessed: 0,
    };
  }

  const speed = normalizeSimulationSpeed(existing.speed);
  const rawLastActive: unknown = existing.lastActiveSpeed;
  const lastActiveSpeed: ActiveSimulationSpeed =
    isValidSimulationSpeed(rawLastActive) && rawLastActive !== 0
      ? rawLastActive
      : speed !== 0
        ? speed
        : 1;
  const totalSimHours =
    typeof existing.totalSimHours === 'number' && Number.isFinite(existing.totalSimHours)
      ? Math.max(0, existing.totalSimHours)
      : fallbackHours;
  const checkpoint =
    typeof existing.lastProcessedCheckpointHours === 'number' &&
    Number.isFinite(existing.lastProcessedCheckpointHours)
      ? Math.max(totalSimHours, existing.lastProcessedCheckpointHours)
      : totalSimHours;

  return {
    totalSimHours,
    speed: existing.pausedByUser ? 0 : speed,
    lastActiveSpeed,
    pausedByUser: Boolean(existing.pausedByUser || speed === 0),
    lastSavedUtcMs:
      typeof existing.lastSavedUtcMs === 'number' && Number.isFinite(existing.lastSavedUtcMs)
        ? existing.lastSavedUtcMs
        : fallbackUtcMs,
    lastProcessedCheckpointHours: checkpoint,
    realSecondsPerSimHourAt1x: REAL_SECONDS_PER_SIM_HOUR_AT_1X,
    daysPerYear: DAYS_PER_YEAR,
    processedEventKeys: Array.isArray(existing.processedEventKeys)
      ? existing.processedEventKeys.slice(-240)
      : [],
    totalOfflineSimHoursProcessed:
      typeof existing.totalOfflineSimHoursProcessed === 'number' &&
      Number.isFinite(existing.totalOfflineSimHoursProcessed)
        ? existing.totalOfflineSimHoursProcessed
        : 0,
  };
}

export function setClockSpeed(
  clock: SimulationClockState,
  nextSpeed: SimulationSpeed,
): SimulationClockState {
  if (nextSpeed === 0) {
    return {
      ...clock,
      speed: 0,
      pausedByUser: true,
    };
  }
  return {
    ...clock,
    speed: nextSpeed,
    lastActiveSpeed: nextSpeed,
    pausedByUser: false,
  };
}

export function toggleClockPause(clock: SimulationClockState): SimulationClockState {
  if (clock.pausedByUser || clock.speed === 0) {
    return {
      ...clock,
      speed: clock.lastActiveSpeed || 1,
      pausedByUser: false,
    };
  }
  return {
    ...clock,
    speed: 0,
    pausedByUser: true,
  };
}

/**
 * Pure mathematically exact conversion from real elapsed seconds at a given speed to in-game hours.
 */
export function realSecondsToSimHours(realSeconds: number, speed: SimulationSpeed): number {
  if (speed === 0 || realSeconds <= 0 || !Number.isFinite(realSeconds)) return 0;
  return (realSeconds / REAL_SECONDS_PER_SIM_HOUR_AT_1X) * speed;
}

/**
 * Calculates offline elapsed simulation hours since the last successful save timestamp.
 * Explicitly respects paused saves (pausedByUser || speed === 0 => 0 hours simulated).
 */
export function calculateOfflineElapsedHours(
  clock: SimulationClockState,
  nowUtcMs: number,
): {
  realSecondsElapsed: number;
  simHoursToSimulate: number;
  cappedBySafetyLimit: boolean;
  wasPaused: boolean;
} {
  const realSecondsElapsed = Math.max(0, (nowUtcMs - clock.lastSavedUtcMs) / 1000);
  if (clock.pausedByUser || clock.speed === 0) {
    return {
      realSecondsElapsed,
      simHoursToSimulate: 0,
      cappedBySafetyLimit: false,
      wasPaused: true,
    };
  }

  const rawSimHours = realSecondsToSimHours(realSecondsElapsed, clock.speed);
  if (rawSimHours > MAX_OFFLINE_CATCHUP_SIM_HOURS) {
    return {
      realSecondsElapsed,
      simHoursToSimulate: MAX_OFFLINE_CATCHUP_SIM_HOURS,
      cappedBySafetyLimit: true,
      wasPaused: false,
    };
  }
  return {
    realSecondsElapsed,
    simHoursToSimulate: rawSimHours,
    cappedBySafetyLimit: false,
    wasPaused: false,
  };
}

/**
 * Records an idempotency key on the clock so births, deaths, taxes, or construction completions
 * can never be duplicated across catch-up checkpoints or reloads.
 */
export function hasProcessedEventKey(clock: SimulationClockState, key: string): boolean {
  return clock.processedEventKeys.includes(key);
}

export function appendProcessedEventKey(
  clock: SimulationClockState,
  key: string,
): SimulationClockState {
  if (clock.processedEventKeys.includes(key)) return clock;
  return {
    ...clock,
    processedEventKeys: [...clock.processedEventKeys.slice(-239), key],
  };
}

export interface OfflineCatchUpOptions {
  nowUtcMs?: number;
  maxChunksThisCall?: number;
  onCheckpoint?: (intermediateState: LivingUniverseState) => void;
}

export interface OfflineCatchUpResult {
  nextState: LivingUniverseState;
  summary: OfflineProgressSummary;
  didAdvance: boolean;
  remainingSimHours: number;
}

/**
 * Deterministic chunked offline progression processor.
 * - Never advances an intentionally paused world.
 * - Advances in bounded deterministic chunks (6h -> 24h) using fast-aggregate mode for high totals.
 * - Updates lastProcessedCheckpointHours after each chunk and calls onCheckpoint periodically
 *   so an interrupted catch-up resumes from the exact checkpoint without duplicating events.
 */
export function processOfflineCatchUp(
  initialState: LivingUniverseState,
  stepFn: (
    state: LivingUniverseState,
    deltaSimHours: number,
    opts: { fastAggregate: boolean; isOfflineCatchUp: boolean },
  ) => LivingUniverseState,
  options?: OfflineCatchUpOptions,
): OfflineCatchUpResult {
  const nowUtcMs = options?.nowUtcMs ?? Date.now();
  const clock = hydrateSimulationClock(
    initialState.simulationClock,
    initialState.environment.simDay,
    initialState.environment.simHour,
    initialState.paused,
    initialState.timeScale,
  );

  const calc = calculateOfflineElapsedHours(clock, nowUtcMs);
  const startDate = formatCalendarDate(clock.totalSimHours);

  if (calc.wasPaused || calc.simHoursToSimulate < 0.25) {
    const updatedClock: SimulationClockState = {
      ...clock,
      lastSavedUtcMs: nowUtcMs,
    };
    return {
      nextState: {
        ...initialState,
        simulationClock: updatedClock,
      },
      summary: {
        realSecondsElapsed: Math.round(calc.realSecondsElapsed),
        savedSpeed: clock.speed,
        wasPaused: calc.wasPaused,
        simHoursSimulated: 0,
        simDaysSimulated: 0,
        simYearsSimulated: 0,
        cappedBySafetyLimit: false,
        startDate,
        endDate: startDate,
        birthsCount: 0,
        deathsCount: 0,
        constructionsCompleted: 0,
        taxesCollectedCurrency: 0,
        treasuryDeltaCurrency: 0,
        successionEvents: [],
        notableHighlights: [],
      },
      didAdvance: false,
      remainingSimHours: 0,
    };
  }

  // Baseline counters before catch-up for accurate summary diffing
  const startBirths = initialState.genealogyArchive?.totalBirths ?? 0;
  const startDeaths = initialState.genealogyArchive?.totalDeaths ?? 0;
  const startCompletedBuilds = (initialState.constructionProjects ?? []).filter(
    (p) => p.stage === 'completed',
  ).length;
  const startTaxCollected = initialState.royalTreasury?.totalTaxCurrencyCollected ?? 0;
  const startTreasuryCurrency = initialState.royalTreasury?.currency ?? 0;
  const startReigns = initialState.royalDynasty?.rulerHistory.length ?? 0;
  const startChronicleIds = new Set(initialState.chronicle.map((c) => c.id));

  // Choose deterministic chunk size so long absences stay fast & bounded on mobile
  const totalTargetHours = calc.simHoursToSimulate;
  const chunkHours =
    totalTargetHours <= 24
      ? 2
      : totalTargetHours <= 240
        ? 6
        : totalTargetHours <= 1440
          ? 12
          : 24;

  const maxChunks = options?.maxChunksThisCall ?? 750;
  let state: LivingUniverseState = {
    ...initialState,
    paused: false,
    simulationClock: clock,
  };

  let simulatedHours = 0;
  let chunksExecuted = 0;

  while (simulatedHours < totalTargetHours - 1e-6 && chunksExecuted < maxChunks) {
    const stepH = Math.min(chunkHours, totalTargetHours - simulatedHours);
    const prevCheckpoint = state.simulationClock?.lastProcessedCheckpointHours ?? clock.totalSimHours;

    state = stepFn(state, stepH, {
      fastAggregate: stepH >= 4,
      isOfflineCatchUp: true,
    });

    simulatedHours += stepH;
    chunksExecuted += 1;

    const nextTotalHours = Math.max(
      prevCheckpoint + stepH,
      state.simulationClock?.totalSimHours ?? prevCheckpoint + stepH,
    );
    state = {
      ...state,
      simulationClock: {
        ...(state.simulationClock ?? clock),
        totalSimHours: nextTotalHours,
        lastProcessedCheckpointHours: nextTotalHours,
        totalOfflineSimHoursProcessed:
          (state.simulationClock?.totalOfflineSimHoursProcessed ?? 0) + stepH,
        lastSavedUtcMs: nowUtcMs,
      },
    };

    if (options?.onCheckpoint && chunksExecuted % 20 === 0) {
      options.onCheckpoint(state);
    }
  }

  const remainingSimHours = Math.max(0, totalTargetHours - simulatedHours);
  if (options?.onCheckpoint) {
    options.onCheckpoint(state);
  }

  const endDate = formatCalendarDate(state.simulationClock?.totalSimHours ?? clock.totalSimHours + simulatedHours);
  const endBirths = state.genealogyArchive?.totalBirths ?? startBirths;
  const endDeaths = state.genealogyArchive?.totalDeaths ?? startDeaths;
  const endCompletedBuilds = (state.constructionProjects ?? []).filter(
    (p) => p.stage === 'completed',
  ).length;
  const endTaxCollected = state.royalTreasury?.totalTaxCurrencyCollected ?? startTaxCollected;
  const endTreasuryCurrency = state.royalTreasury?.currency ?? startTreasuryCurrency;

  const newReigns = (state.royalDynasty?.rulerHistory ?? []).slice(startReigns);
  const successionEvents = newReigns.map(
    (r) => `${r.title} ${r.name} (Gen ${r.generation}) ascended the throne in Year ${r.reignStartYear}.`,
  );

  const newChronicleEntries = state.chronicle
    .filter((c) => !startChronicleIds.has(c.id))
    .slice(0, 6)
    .map((c) => `Day ${c.day}: ${c.title}`);

  return {
    nextState: state,
    summary: {
      realSecondsElapsed: Math.round(calc.realSecondsElapsed),
      savedSpeed: clock.speed,
      wasPaused: false,
      simHoursSimulated: Math.round(simulatedHours * 10) / 10,
      simDaysSimulated: Math.round((simulatedHours / HOURS_PER_DAY) * 10) / 10,
      simYearsSimulated: Math.round((simulatedHours / HOURS_PER_YEAR) * 100) / 100,
      cappedBySafetyLimit: calc.cappedBySafetyLimit,
      startDate,
      endDate,
      birthsCount: Math.max(0, endBirths - startBirths),
      deathsCount: Math.max(0, endDeaths - startDeaths),
      constructionsCompleted: Math.max(0, endCompletedBuilds - startCompletedBuilds),
      taxesCollectedCurrency: Math.round((endTaxCollected - startTaxCollected) * 10) / 10,
      treasuryDeltaCurrency: Math.round((endTreasuryCurrency - startTreasuryCurrency) * 10) / 10,
      successionEvents,
      notableHighlights: newChronicleEntries,
    },
    didAdvance: simulatedHours > 0,
    remainingSimHours,
  };
}
