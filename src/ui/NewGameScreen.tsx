import React, { useEffect, useState } from 'react';
import { ArrowLeft, Rocket, Sparkles, MapPin, RefreshCw } from 'lucide-react';
import { DEFAULT_GENESIS_PARAMS, ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { generateStartingRegionCandidates } from '../procedural/startingRegions';

interface NewGameScreenProps {
  onStart: (name: string, seed: string, startingCoords: { lat: number; lon: number }) => void;
  onBack: () => void;
}

function createRandomSeed(): string {
  return `MICROVERSE-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export const NewGameScreen: React.FC<NewGameScreenProps> = ({ onStart, onBack }) => {
  const [name, setName] = useState('Genesis');
  const [seed, setSeed] = useState(createRandomSeed);
  const [debouncedSeed, setDebouncedSeed] = useState(seed);

  useEffect(() => {
    const normalized = seed.trim() || DEFAULT_GENESIS_PARAMS.seed;
    if (normalized === debouncedSeed) return;
    const timer = window.setTimeout(() => {
      setDebouncedSeed(normalized);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [seed, debouncedSeed]);

  const candidates = React.useMemo(() => {
    const params = { ...DEFAULT_GENESIS_PARAMS, seed: debouncedSeed || DEFAULT_GENESIS_PARAMS.seed };
    return generateStartingRegionCandidates(new ProceduralPlanetGenerator(params), 6);
  }, [debouncedSeed]);

  const [regionId, setRegionId] = useState('');
  const selectedRegion = candidates.find((region) => region.id === regionId) ?? candidates[0];
  const isEvaluatingSeed = (seed.trim() || DEFAULT_GENESIS_PARAMS.seed) !== debouncedSeed;

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto mv-scroll bg-[#040813]/95 text-white safe-pad-top safe-pad-bottom safe-pad-x">
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center py-8">
        <button
          type="button"
          onClick={onBack}
          className="mb-8 inline-flex min-h-[44px] w-fit items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-4 text-sm text-slate-200 hover:border-sky-400 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div className="mb-7 flex items-center gap-3">
          <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3">
            <Rocket className="h-7 w-7 text-sky-300" />
          </div>
          <div>
            <p className="text-xs tracking-[0.22em] text-sky-300">GENESIS PROTOCOL</p>
            <h1 className="text-3xl font-semibold">Create a New World</h1>
          </div>
        </div>
        <p className="mb-8 max-w-2xl text-slate-300">
          A temperate, Earth-like starting world. Microverse will generate the founding crew and ecosystem from your world seed.
        </p>
        <div className="grid gap-5 rounded-2xl border border-slate-700 bg-[#0b1526]/90 p-5 sm:p-7">
          <label className="grid gap-2 text-sm font-medium text-slate-200">
            Planet name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              className="min-h-[48px] rounded-lg border border-slate-600 bg-[#050c18] px-4 text-base text-white outline-none focus:border-sky-400"
            />
          </label>
          <div className="grid gap-2 text-sm font-medium text-slate-200">
            <label htmlFor="new-game-seed-input">World generation seed</label>
            <div className="flex gap-2">
              <input
                id="new-game-seed-input"
                value={seed}
                onChange={(e) => setSeed(e.target.value.toUpperCase())}
                maxLength={40}
                className="min-h-[48px] flex-1 rounded-lg border border-slate-600 bg-[#050c18] px-4 font-mono text-base text-white outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => {
                  const next = createRandomSeed();
                  setSeed(next);
                  setDebouncedSeed(next);
                  setRegionId('');
                }}
                aria-label="Randomize Seed"
                title="Randomize Seed"
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3.5 text-xs font-medium text-slate-200 hover:border-sky-400 hover:text-white cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                <span className="hidden sm:inline">Randomize</span>
              </button>
            </div>
          </div>
          <div className="grid gap-3 border-t border-slate-700 pt-5 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-900/80 p-4">
              <p className="text-xs tracking-wider text-slate-400">STARTING WORLD</p>
              <p className="mt-1 font-semibold">Temperate Genesis</p>
              <p className="mt-1 text-sm text-slate-400">Balanced land, oceans, climate, and freshwater potential.</p>
            </div>
            <div className="rounded-lg bg-slate-900/80 p-4">
              <p className="text-xs tracking-wider text-slate-400">FOUNDING POPULATION</p>
              <p className="mt-1 font-semibold">10 Original Founders · 5M / 5F</p>
              <p className="mt-1 text-sm text-slate-400">
                1 primary pair at your chosen site + 4 couples across 4 distinct habitable regions (including cold-adapted lineages).
              </p>
            </div>
            <div className="rounded-lg bg-slate-900/80 p-4 sm:col-span-2">
              <p className="flex items-center gap-2 text-xs tracking-wider text-slate-400">
                <MapPin className="h-4 w-4" /> CHOOSE LANDING REGION
                {isEvaluatingSeed && <span className="text-sky-300">(Updating…)</span>}
              </p>
              <select
                value={selectedRegion?.id ?? ''}
                onChange={(e) => setRegionId(e.target.value)}
                className="mt-2 min-h-[48px] w-full rounded-lg border border-slate-600 bg-[#050c18] px-3 text-white"
              >
                {candidates.map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.label} ({Math.abs(region.coords.lat).toFixed(0)}°, {Math.abs(region.coords.lon).toFixed(0)}°) · {region.habitabilityIndex}% · {region.temperatureC.toFixed(1)}°C
                  </option>
                ))}
              </select>
              <p className="mt-2 text-sm text-slate-400">
                Microverse evaluates the generated terrain and offers seed-specific temperate land sites.{' '}
                {selectedRegion
                  ? `Selected: ${Math.abs(selectedRegion.coords.lat).toFixed(1)}°${selectedRegion.coords.lat >= 0 ? 'N' : 'S'}, ${Math.abs(selectedRegion.coords.lon).toFixed(1)}°${selectedRegion.coords.lon >= 0 ? 'E' : 'W'}.`
                  : 'No suitable land candidate was found for this seed.'}
              </p>
            </div>
            <div className="rounded-lg bg-slate-900/80 p-4 sm:col-span-2">
              <p className="text-xs tracking-wider text-slate-400">ARRIVAL METHOD</p>
              <p className="mt-1 font-semibold">Multi-Region Transport Landings</p>
              <p className="mt-1 text-sm text-slate-400">
                Pioneer Pod Aurora-1 lands your primary founders here while four expedition shuttles establish companion hearths across the globe.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!name.trim() || !seed.trim() || !selectedRegion || isEvaluatingSeed}
            onClick={() => selectedRegion && onStart(name.trim(), seed.trim(), selectedRegion.coords)}
            className="mt-2 inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-sky-300 px-6 text-base font-bold text-slate-950 transition hover:bg-sky-200 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <Sparkles className="h-5 w-5" /> Generate World &amp; Begin
          </button>
        </div>
        <p className="mt-5 text-xs text-slate-500">
          Creating a new game replaces the active local save on this device. Existing exported backups are not modified.
        </p>
      </div>
    </div>
  );
};
