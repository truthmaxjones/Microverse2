import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Dices,
  Globe,
  MapPin,
  RefreshCw,
  Rocket,
  Shield,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import type { GeoCoordinates, GraphicsPresetId, PlanetGenerationParams } from '../types/game';
import type { PlayerCharacterCreationConfig } from '../types/livingUniverse';
import {
  DEFAULT_GENESIS_PARAMS,
  ProceduralPlanetGenerator,
  biomeDisplayName,
  formatCoordinates,
} from '../procedural/planetGenerator';
import {
  generateStartingRegionCandidates,
  type StartingRegionCandidate,
} from '../procedural/startingRegions';
import {
  DEFAULT_PLAYER_CREATION_CONFIG,
  generateRoyalSpousePreview,
} from '../simulation/royalDynasty';
import { resolveHabitableAnchor } from '../simulation/livingUniverseEngine';
import { previewSixClanSpawns, ROYAL_CLAN_ID } from '../simulation/clansAndControl';

interface NewGameScreenProps {
  hasExistingSave: boolean;
  defaultGraphics: GraphicsPresetId;
  onBack: () => void;
  onStartWorld: (
    params: PlanetGenerationParams,
    startingCoords: GeoCoordinates,
    graphicsPreset: GraphicsPresetId,
    playerConfig: PlayerCharacterCreationConfig,
  ) => void;
}

const RANDOM_SEED_PREFIXES = ['GENESIS', 'AURORA', 'SOLIS', 'VERDANT', 'HORIZON', 'ECLIPSE'];

function createRandomSeed(): string {
  const prefix = RANDOM_SEED_PREFIXES[Math.floor(Math.random() * RANDOM_SEED_PREFIXES.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}

function latLonToSvg(coords: GeoCoordinates): { x: number; y: number } {
  const x = ((coords.lon + 180) / 360) * 360;
  const y = ((90 - coords.lat) / 180) * 180;
  return { x, y };
}

export const NewGameScreen: React.FC<NewGameScreenProps> = ({
  hasExistingSave,
  defaultGraphics,
  onBack,
  onStartWorld,
}) => {
  const [worldName, setWorldName] = useState('Genesis');
  const [seed, setSeed] = useState(DEFAULT_GENESIS_PARAMS.seed);
  const [playerName, setPlayerName] = useState(DEFAULT_PLAYER_CREATION_CONFIG.name);
  const [playerSex, setPlayerSex] = useState<'male' | 'female'>(DEFAULT_PLAYER_CREATION_CONFIG.sex);
  const [kingdomName, setKingdomName] = useState('');
  const [spouseRerollCount, setSpouseRerollCount] = useState(1);
  const [selectedRegionId, setSelectedRegionId] = useState<string>('');
  const [selectedClanPreviewId, setSelectedClanPreviewId] = useState<string>(ROYAL_CLAN_ID);
  const [graphicsPreset, setGraphicsPreset] = useState<GraphicsPresetId>(defaultGraphics);

  const params = useMemo<PlanetGenerationParams>(
    () => ({
      ...DEFAULT_GENESIS_PARAMS,
      name: worldName.trim() || 'Genesis',
      seed: seed.trim() || DEFAULT_GENESIS_PARAMS.seed,
    }),
    [worldName, seed],
  );

  const generator = useMemo(() => new ProceduralPlanetGenerator(params), [params]);

  const candidates = useMemo<StartingRegionCandidate[]>(() => {
    return generateStartingRegionCandidates(generator, 8);
  }, [generator]);

  const activeRegion = useMemo<StartingRegionCandidate | null>(() => {
    if (candidates.length === 0) return null;
    return candidates.find((c) => c.id === selectedRegionId) ?? candidates[0];
  }, [candidates, selectedRegionId]);

  const cleanPlayerName = playerName.trim() || DEFAULT_PLAYER_CREATION_CONFIG.name;
  const effectiveKingdomName = kingdomName.trim() || `Kingdom of ${cleanPlayerName}`;
  const spouseSeed = `ROYAL-SPOUSE-${spouseRerollCount}`;
  const playerTitle = playerSex === 'male' ? 'King' : 'Queen';
  const consortTitle = playerSex === 'male' ? 'Queen Consort' : 'King Consort';

  const spousePreview = useMemo(
    () => generateRoyalSpousePreview(params.seed, playerSex, cleanPlayerName, spouseSeed),
    [params.seed, playerSex, cleanPlayerName, spouseSeed],
  );

  // Sample lightweight equirectangular land/ocean grid for the interactive 6-Clan Planet Spawn Map
  const mapLandCells = useMemo(() => {
    const cells: Array<{ x: number; y: number; fill: string }> = [];
    const cols = 48;
    const rows = 24;
    for (let r = 0; r < rows; r++) {
      const lat = 84 - (r / (rows - 1)) * 168;
      for (let c = 0; c < cols; c++) {
        const lon = -176 + (c / (cols - 1)) * 352;
        const sample = generator.sampleAtLatLon(lat, lon);
        if (!sample.isLand) continue;
        const fill =
          sample.biome === 'polar_ice' || sample.biome === 'snow_peak'
            ? '#cbd5e1'
            : sample.biome === 'arid_basin'
              ? '#b48a5a'
              : sample.biome === 'highland_steppe' || sample.biome === 'alpine_mountain'
                ? '#64748b'
                : '#1e5b4f';
        cells.push({
          x: (c / cols) * 360,
          y: (r / rows) * 180,
          fill,
        });
      }
    }
    return cells;
  }, [generator]);

  // Exact deterministic preview of ALL 6 Founding Clans (1 Royal Clan + 5 Original Clans)
  const sixClanSpawns = useMemo(() => {
    const primaryAnchor = resolveHabitableAnchor(generator);
    return previewSixClanSpawns(
      generator,
      {
        name: cleanPlayerName,
        sex: playerSex,
        spouseSeed,
        kingdomName: effectiveKingdomName,
      },
      primaryAnchor,
      activeRegion?.coords ?? null,
    );
  }, [generator, cleanPlayerName, playerSex, spouseSeed, effectiveKingdomName, activeRegion]);

  const inspectedClan =
    sixClanSpawns.find((c) => c.clanId === selectedClanPreviewId) ?? sixClanSpawns[0];

  const handleLaunch = () => {
    const royalEntry = sixClanSpawns.find((c) => c.isRoyalClan);
    const coords = royalEntry?.coords ?? activeRegion?.coords ?? { lat: 14, lon: 22 };
    onStartWorld(params, coords, graphicsPreset, {
      name: cleanPlayerName,
      sex: playerSex,
      spouseSeed,
      kingdomName: effectiveKingdomName,
    });
  };

  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-[#030712]/95 backdrop-blur-md text-slate-100 safe-pad-top safe-pad-bottom safe-pad-x">
      <div className="mx-auto max-w-6xl py-4 sm:py-6 px-3 sm:px-6 space-y-4">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/70 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <div>
              <div className="text-[11px] font-mono-data uppercase tracking-widest text-amber-300">
                Create Sovereign &amp; Six Founding Clans
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
                Found Your Living World &amp; Royal Clan
              </h1>
            </div>
          </div>

          <button
            type="button"
            data-testid="launch-new-world-btn"
            onClick={handleLaunch}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-300 hover:bg-emerald-200 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
          >
            <Rocket className="h-4 w-4" />
            <span>Launch {params.name} (6 Clans · 12 Homies)</span>
          </button>
        </div>

        {hasExistingSave && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/35 px-3.5 py-2 text-xs text-amber-200">
            Starting a new world creates a fresh timeline for {playerTitle} {cleanPlayerName} &amp;{' '}
            {spousePreview.name} alongside all 5 original founding clans (10 original founders preserved).
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* LEFT: Sovereign Character Creation + Royal Consort */}
          <div className="lg:col-span-5 space-y-4">
            {/* Step 1: Create Your Sovereign */}
            <div className="rounded-2xl border border-amber-400/35 bg-[#0a1324]/95 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                  <Crown className="h-4 w-4" />
                  <span>1. Sovereign Character</span>
                </div>
                <span className="text-[11px] font-mono-data text-amber-200">
                  {playerTitle} · House of {cleanPlayerName}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="player-homie-name"
                    className="block text-[11px] font-medium text-slate-300 mb-1"
                  >
                    Sovereign Name
                  </label>
                  <input
                    id="player-homie-name"
                    data-testid="player-homie-name-input"
                    type="text"
                    maxLength={24}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Cam"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Biological Sex &amp; Title
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="select-sex-male"
                      onClick={() => setPlayerSex('male')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        playerSex === 'male'
                          ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                          : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      <User className="h-3.5 w-3.5" />
                      <span>Male · King</span>
                    </button>
                    <button
                      type="button"
                      data-testid="select-sex-female"
                      onClick={() => setPlayerSex('female')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        playerSex === 'female'
                          ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                          : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-white'
                      }`}
                    >
                      <User className="h-3.5 w-3.5" />
                      <span>Female · Queen</span>
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="kingdom-name-input"
                  className="block text-[11px] font-medium text-slate-300 mb-1"
                >
                  Kingdom Name (optional)
                </label>
                <input
                  id="kingdom-name-input"
                  type="text"
                  maxLength={32}
                  value={kingdomName}
                  onChange={(e) => setKingdomName(e.target.value)}
                  placeholder={`Kingdom of ${cleanPlayerName}`}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] text-slate-300 space-y-1">
                <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                  <Shield className="h-3.5 w-3.5" />
                  <span>Direct Control + Autonomous AI Toggle Ready</span>
                </div>
                <p className="text-slate-400">
                  Play directly as {playerTitle} {cleanPlayerName} or release them to autonomous AI at any time. Needs, aging, and mortality remain fully real.
                </p>
              </div>
            </div>

            {/* Step 2: Generated Adult Royal Spouse + Reroll */}
            <div className="rounded-2xl border border-sky-400/35 bg-[#0a1324]/95 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                  <Sparkles className="h-4 w-4" />
                  <span>2. {consortTitle}</span>
                </div>
                <button
                  type="button"
                  data-testid="reroll-spouse-btn"
                  onClick={() => setSpouseRerollCount((c) => c + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 text-xs font-semibold text-sky-200 transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reroll Spouse</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-bold text-white" data-testid="spouse-preview-name">
                      {spousePreview.name}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-data">
                      {spousePreview.sex === 'male' ? 'Male · King Consort' : 'Female · Queen Consort'} · Age{' '}
                      {spousePreview.ageYears}y · {spousePreview.specialty}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono-data text-emerald-300">
                    {spousePreview.startingCurrency} Wealth
                  </span>
                </div>

                <p className="text-xs text-slate-300">{spousePreview.temperamentSummary}</p>
                <p className="text-[11px] text-slate-400">{spousePreview.appearanceSummary}</p>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-2">
                    <div className="text-[10px] uppercase tracking-wider text-emerald-300">Strengths</div>
                    <ul className="mt-0.5 text-slate-200 space-y-0.5">
                      {spousePreview.strengths.map((s) => (
                        <li key={s}>• {s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-amber-500/25 bg-amber-950/20 p-2">
                    <div className="text-[10px] uppercase tracking-wider text-amber-300">Traits to Balance</div>
                    <ul className="mt-0.5 text-slate-200 space-y-0.5">
                      {spousePreview.weaknesses.map((w) => (
                        <li key={w}>• {w}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: World Seed + Interactive 6-Clan Planet Spawn Map + Royal Landing Region */}
          <div className="lg:col-span-7 space-y-4">
            {/* World Seed & Graphics */}
            <div className="rounded-2xl border border-slate-700/80 bg-[#0a1324]/95 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <Globe className="h-4 w-4" />
                <span>3. Planet &amp; Six-Clan Spawn Map</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="world-name-input" className="block text-[11px] text-slate-300 mb-1">
                    Planet Name
                  </label>
                  <input
                    id="world-name-input"
                    type="text"
                    maxLength={24}
                    value={worldName}
                    onChange={(e) => setWorldName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="world-seed-input" className="block text-[11px] text-slate-300 mb-1">
                    World Seed
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="world-seed-input"
                      type="text"
                      maxLength={28}
                      value={seed}
                      onChange={(e) => {
                        setSeed(e.target.value);
                        setSelectedRegionId('');
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 text-xs font-mono-data text-white focus:border-emerald-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSeed(createRandomSeed());
                        setSelectedRegionId('');
                      }}
                      title="Random Seed"
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:border-sky-400 cursor-pointer"
                    >
                      <Dices className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="graphics-preset-select" className="block text-[11px] text-slate-300 mb-1">
                    Graphics Quality
                  </label>
                  <select
                    id="graphics-preset-select"
                    value={graphicsPreset}
                    onChange={(e) => setGraphicsPreset(e.target.value as GraphicsPresetId)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="low">Low (Battery Saver)</option>
                    <option value="medium">Medium (Balanced)</option>
                    <option value="high">High (Detailed)</option>
                    <option value="ultra">Ultra (Max Fidelity)</option>
                  </select>
                </div>
              </div>

              {/* Interactive Equirectangular 6-Clan Planet Spawn Map */}
              <div
                data-testid="six-clan-spawn-map"
                className="rounded-xl border border-slate-700/80 bg-[#05101f] p-2.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-amber-300" />
                    All 6 Founding Clans · 6 Verified Non-Overlapping Habitable Spawns
                  </span>
                  <span className="text-slate-400 font-mono-data">
                    ★ Gold = Royal Clan · ● Circles = 5 Original Founding Clans
                  </span>
                </div>

                <div className="relative w-full overflow-hidden rounded-lg border border-slate-800 bg-[#06182d]">
                  <svg
                    viewBox="0 0 360 180"
                    className="w-full h-auto block select-none"
                    role="img"
                    aria-label="Planet Spawn Map showing all six founding clan coordinates"
                  >
                    {/* Subtle latitude/longitude grid */}
                    <line x1="0" y1="90" x2="360" y2="90" stroke="#1e3a5f" strokeWidth="0.6" strokeDasharray="3 3" />
                    <line x1="180" y1="0" x2="180" y2="180" stroke="#1e3a5f" strokeWidth="0.6" strokeDasharray="3 3" />
                    <line x1="0" y1="45" x2="360" y2="45" stroke="#132a46" strokeWidth="0.4" />
                    <line x1="0" y1="135" x2="360" y2="135" stroke="#132a46" strokeWidth="0.4" />

                    {/* Procedural landmass silhouette */}
                    {mapLandCells.map((cell, idx) => (
                      <rect
                        key={idx}
                        x={cell.x}
                        y={cell.y}
                        width="8"
                        height="8"
                        rx="1.5"
                        fill={cell.fill}
                        opacity="0.78"
                      />
                    ))}

                    {/* 6 Founding Clan Spawn Pins */}
                    {sixClanSpawns.map((entry, idx) => {
                      const pos = latLonToSvg(entry.coords);
                      const isSelected = inspectedClan?.clanId === entry.clanId;
                      return (
                        <g
                          key={entry.clanId}
                          transform={`translate(${pos.x}, ${pos.y})`}
                          onClick={() => setSelectedClanPreviewId(entry.clanId)}
                          className="cursor-pointer"
                        >
                          {isSelected && (
                            <circle
                              r={entry.isRoyalClan ? 12 : 9.5}
                              fill="none"
                              stroke={entry.isRoyalClan ? '#fde047' : '#7dd3fc'}
                              strokeWidth="1.4"
                              opacity="0.9"
                            />
                          )}
                          <circle
                            r={entry.isRoyalClan ? 6.5 : 5}
                            fill={entry.bannerColorHex}
                            stroke={entry.isRoyalClan ? '#fef08a' : '#e2e8f0'}
                            strokeWidth={entry.isRoyalClan ? 1.8 : 1.1}
                          />
                          <text
                            y="2.6"
                            textAnchor="middle"
                            fontSize={entry.isRoyalClan ? '7' : '6'}
                            fontWeight="bold"
                            fill="#ffffff"
                          >
                            {entry.isRoyalClan ? '★' : String(idx)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Inspected Clan Callout + 6-Clan Quick Table */}
                {inspectedClan && (
                  <div className="rounded-lg border border-slate-700/80 bg-slate-900/90 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-white flex items-center gap-1.5">
                        {inspectedClan.isRoyalClan && <Crown className="w-3.5 h-3.5 text-amber-300" />}
                        <span>{inspectedClan.clanName}</span>
                        <span className="text-[11px] font-normal text-sky-300">
                          — {inspectedClan.coupleNames.join(' & ')} ({inspectedClan.coupleRoles})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-data tabular-nums mt-0.5">
                        {inspectedClan.regionLabel} · {biomeDisplayName(inspectedClan.biome)} ·{' '}
                        {formatCoordinates(inspectedClan.coords)} · {inspectedClan.temperatureC}°C · Hab{' '}
                        {inspectedClan.habitabilityIndex}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono-data text-emerald-300">
                      {inspectedClan.vehicleName}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {sixClanSpawns.map((entry) => {
                    const selected = inspectedClan?.clanId === entry.clanId;
                    return (
                      <button
                        key={entry.clanId}
                        type="button"
                        onClick={() => setSelectedClanPreviewId(entry.clanId)}
                        className={`text-left rounded-lg border px-2 py-1.5 text-[11px] transition-colors cursor-pointer ${
                          selected
                            ? entry.isRoyalClan
                              ? 'border-amber-400 bg-amber-950/40'
                              : 'border-sky-400 bg-sky-950/35'
                            : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-semibold text-white truncate flex items-center gap-1">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: entry.bannerColorHex }}
                          />
                          <span className="truncate">{entry.clanName}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {entry.coupleNames.join(' & ')}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Royal Clan Landing Region Selector */}
            <div className="rounded-2xl border border-slate-700/80 bg-[#0a1324]/95 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                  <MapPin className="h-4 w-4" />
                  <span>4. Choose {cleanPlayerName}&apos;s Royal Clan Landing Site</span>
                </div>
                <span className="text-[11px] text-slate-400">5 original clans auto-space around you</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-1">
                {candidates.map((cand) => {
                  const selected = activeRegion?.id === cand.id;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        setSelectedRegionId(cand.id);
                        setSelectedClanPreviewId(ROYAL_CLAN_ID);
                      }}
                      className={`text-left rounded-xl border p-2.5 transition-colors cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-950/30'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">{cand.label}</span>
                        {selected && <CheckCircle2 className="h-3.5 w-3.5 text-amber-300 shrink-0" />}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400 font-mono-data tabular-nums">
                        {biomeDisplayName(cand.biome)} · {cand.temperatureC}°C · Hab {cand.habitabilityIndex}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 font-mono-data">
                        {formatCoordinates(cand.coords)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
