import React, { useState } from 'react';
import { ArrowLeft, Globe, Lock, Maximize2, Minimize2, Settings } from 'lucide-react';
import type { PlanetGenerationParams, UniversePlanetSpec } from '../types/game';
import { UNIVERSE_CATALOG } from '../systems/universeCatalog';

interface UniverseOverviewProps {
  genesisParams: PlanetGenerationParams;
  genesisMetrics: {
    landPercent: number;
    oceanPercent: number;
    avgHabitability: number;
    avgTempC: number;
  };
  discoveredCount: number;
  totalFeatures: number;
  isFullscreen: boolean;
  onEnterGenesis: () => void;
  onBackToTitle: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
}

export const UniverseOverview: React.FC<UniverseOverviewProps> = ({
  genesisParams,
  genesisMetrics,
  discoveredCount,
  totalFeatures,
  isFullscreen,
  onEnterGenesis,
  onBackToTitle,
  onOpenSettings,
  onToggleFullscreen,
}) => {
  const [selectedPlanet, setSelectedPlanet] = useState<UniversePlanetSpec>(UNIVERSE_CATALOG[0]);
  const isGenesis = selectedPlanet.id === 'genesis-01';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-pad-top safe-pad-bottom safe-pad-x">
      {/* Subtle left backing scrim so the 12-world constellation stays crisp while Genesis floats live on the right */}
      <div
        aria-hidden="true"
        className="fixed inset-y-0 left-0 w-full md:w-[60%] max-w-3xl pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(4, 8, 19, 0.94) 0%, rgba(4, 8, 19, 0.82) 72%, rgba(4, 8, 19, 0) 100%)',
        }}
      />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between gap-4 pt-1">
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onBackToTitle();
            }}
            aria-label="Back to Title"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-[#0d1628]/90 border border-slate-700/70 hover:border-sky-400/60 transition-colors min-h-[40px] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Title</span>
          </button>
          <div>
            <h1 className="font-display text-lg sm:text-xl font-semibold text-white tracking-wide">
              Microverse Constellation
            </h1>
            <p className="text-xs text-slate-400">
              1 of 12 worlds active · Operation Genesis
            </p>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen Landscape'}
            title={isFullscreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen Landscape (F)'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-sky-200 bg-[#0d1628]/90 border border-sky-500/45 hover:border-sky-400 transition-colors min-h-[40px] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            aria-label="Open Settings"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 bg-[#0d1628]/90 border border-slate-700/70 hover:border-sky-400/60 transition-colors min-h-[40px] cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* Main Landscape Layout: Left = 12-World Roster + Selected Dossier, Right = Open Live 3D Genesis */}
      <div className="relative z-10 my-auto py-3 grid grid-cols-1 md:grid-cols-12 gap-4 items-center max-h-[calc(100vh-116px)]">
        <section
          aria-label="Charted Worlds"
          className="pointer-events-auto md:col-span-7 lg:col-span-6 flex flex-col gap-3 max-h-[calc(100vh-128px)] overflow-y-auto mv-scroll pr-1"
        >
          {/* Selected World Dossier */}
          <div className="rounded-xl bg-[#0a1324]/95 border border-slate-700/75 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs text-slate-400 font-mono-data">
                  World {String(selectedPlanet.order).padStart(2, '0')} · {selectedPlanet.classification}
                </div>
                <h2 className="font-display text-2xl font-semibold text-white mt-0.5">
                  {selectedPlanet.name}
                </h2>
              </div>
              <div
                aria-hidden="true"
                className="w-9 h-9 rounded-full shrink-0 border border-white/20"
                style={{
                  background: `radial-gradient(circle at 32% 32%, ${selectedPlanet.accentHex}, ${selectedPlanet.secondaryHex})`,
                }}
              />
            </div>

            <p className="text-sm text-slate-300 leading-relaxed mt-2.5">
              {selectedPlanet.summary}
            </p>

            {isGenesis ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3.5 border-t border-slate-800/90 text-xs">
                  <div>
                    <div className="text-slate-400">Land / Ocean</div>
                    <div className="font-mono-data text-sm text-slate-100 mt-0.5">
                      {genesisMetrics.landPercent}% / {genesisMetrics.oceanPercent}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Mean Temp</div>
                    <div className="font-mono-data text-sm text-slate-100 mt-0.5">
                      {genesisMetrics.avgTempC > 0 ? '+' : ''}
                      {genesisMetrics.avgTempC}°C
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Habitability</div>
                    <div className="font-mono-data text-sm text-emerald-300 mt-0.5">
                      {genesisMetrics.avgHabitability}/100
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Discoveries</div>
                    <div className="font-mono-data text-sm text-sky-300 mt-0.5">
                      {discoveredCount}/{totalFeatures}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-400 font-mono-data">
                    Seed: {genesisParams.seed}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onEnterGenesis();
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-[#04101f] bg-[#7dd3fc] hover:bg-[#bae6fd] transition-colors min-h-[42px] whitespace-nowrap cursor-pointer"
                  >
                    <Globe className="w-4 h-4" />
                    <span>Enter Genesis</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-4 pt-3.5 border-t border-slate-800/90 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>{selectedPlanet.plannedOperation} · Archetype charted for future release</span>
                </div>
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-500 bg-slate-900/80 border border-slate-800 cursor-not-allowed whitespace-nowrap"
                >
                  Locked
                </button>
              </div>
            )}
          </div>

          {/* 12-World Constellation Selector Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {UNIVERSE_CATALOG.map((planet) => {
              const isSelected = planet.id === selectedPlanet.id;
              return (
                <button
                  key={planet.id}
                  type="button"
                  onClick={() => setSelectedPlanet(planet)}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors min-h-[48px] cursor-pointer ${
                    isSelected
                      ? 'bg-[#12233d]/95 border-sky-400/80 text-white'
                      : planet.unlocked
                        ? 'bg-[#0b1526]/90 border-slate-700/75 text-slate-200 hover:border-sky-500/50'
                        : 'bg-[#080f1d]/85 border-slate-800/80 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-medium truncate">
                      {String(planet.order).padStart(2, '0')}. {planet.name}
                    </span>
                    {planet.unlocked ? (
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: planet.accentHex }}
                      />
                    ) : (
                      <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {planet.classification}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Clean footer guidance */}
      <div className="relative z-10 text-xs text-slate-400">
        Select Genesis to enter orbital exploration, or inspect planned worlds across the 12-planet roadmap.
      </div>
    </div>
  );
};
