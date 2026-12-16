import React from 'react';
import { Compass, Globe, Maximize2, Minimize2, Settings } from 'lucide-react';

interface TitleScreenProps {
  planetName?: string;
  hasSavedProgress: boolean;
  discoveredCount: number;
  totalFeatures: number;
  seed: string;
  isFullscreen: boolean;
  onEnterUniverse: () => void;
  onNewGame: () => void;
  onEnterGenesis: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  planetName = 'Genesis',
  hasSavedProgress,
  discoveredCount,
  totalFeatures,
  seed,
  isFullscreen,
  onEnterUniverse,
  onNewGame,
  onEnterGenesis,
  onOpenSettings,
  onToggleFullscreen,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-pad-top safe-pad-bottom safe-pad-x">
      {/* Subtle left-side scrim for crisp typography contrast over the live starfield */}
      <div
        aria-hidden="true"
        className="fixed inset-y-0 left-0 w-full sm:w-[54%] max-w-2xl pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(4, 8, 19, 0.88) 0%, rgba(4, 8, 19, 0.56) 62%, rgba(4, 8, 19, 0) 100%)',
        }}
      />

      <div className="relative z-10 flex items-center justify-between pt-2">
        <div className="text-xs tracking-[0.18em] text-slate-400 font-medium">
          LIVING UNIVERSE · LANDSCAPE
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-sky-200 bg-[#0c1424]/90 border border-sky-500/45 hover:border-sky-400 hover:text-white transition-colors min-h-[40px] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="whitespace-nowrap">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            aria-label="Open Settings"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 bg-[#0c1424]/90 border border-slate-700/70 hover:border-sky-400/60 hover:text-white transition-colors min-h-[40px] cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span className="whitespace-nowrap">Settings</span>
          </button>
        </div>
      </div>

      {/* Left-third negative-space title lockup & primary actions */}
      <main className="relative z-10 max-w-md my-auto py-4">
        <div className="mb-5">
          {/* Bespoke inline SVG Microverse Emblem */}
          <svg
            viewBox="0 0 280 76"
            className="w-64 sm:w-72 h-auto overflow-visible"
            role="img"
            aria-label="Microverse Living Worlds"
          >
            <g transform="translate(26, 38)">
              <circle cx="0" cy="0" r="21" fill="none" stroke="#60a5fa" strokeWidth="1.2" strokeOpacity="0.45" />
              <ellipse
                cx="0"
                cy="0"
                rx="25"
                ry="8.5"
                transform="rotate(-24)"
                fill="none"
                stroke="#f5c26b"
                strokeWidth="1.4"
                strokeOpacity="0.85"
              />
              <circle cx="0" cy="0" r="13.5" fill="#143a63" stroke="#93c5fd" strokeWidth="1.3" />
              <path
                d="M-8 -3 C-4 -8, 3 -7, 7 -2 C9 1, 5 6, 0 5 C-5 4, -10 1, -8 -3 Z"
                fill="#4ea86d"
                fillOpacity="0.85"
              />
              <circle cx="21" cy="-9" r="2.6" fill="#fde68a" />
            </g>
            <text
              x="64"
              y="36"
              fill="#f4f8ff"
              fontFamily="Outfit, sans-serif"
              fontWeight="700"
              fontSize="26"
              letterSpacing="4.2"
            >
              MICROVERSE
            </text>
            <line x1="64" y1="45" x2="254" y2="45" stroke="#60a5fa" strokeOpacity="0.35" strokeWidth="1" />
            <text
              x="65"
              y="60"
              fill="#9bb5d6"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="500"
              fontSize="11.5"
              letterSpacing="3.4"
            >
              LIVING WORLDS
            </text>
          </svg>
        </div>

        <p className="text-sm sm:text-[15px] leading-relaxed text-slate-300 max-w-sm mb-6">
          Shape living worlds, survey uncharted continents, and prepare Genesis for the ecosystems to come.
        </p>

        {/* Primary & Secondary CTAs */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onEnterGenesis();
            }}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg text-sm font-semibold text-[#04101f] bg-[#7dd3fc] hover:bg-[#bae6fd] active:scale-[0.99] transition-all shadow-lg shadow-sky-950/50 min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>{hasSavedProgress ? `Continue ${planetName}` : `Explore ${planetName}`}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onNewGame();
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold text-white bg-indigo-600/90 border border-indigo-400/60 hover:bg-indigo-500 transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            <span>＋</span>
            <span>NEW GAME</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onEnterUniverse();
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-medium text-slate-100 bg-[#0d1729]/90 border border-slate-600/70 hover:border-sky-400/70 hover:bg-[#13223b] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            <Compass className="w-4 h-4 text-sky-300" />
            <span>Universe Overview</span>
          </button>
        </div>

        {/* Clean unboxed metadata line (zero pills) */}
        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono-data">
          <span>World 01: {planetName}</span>
          <span aria-hidden="true">·</span>
          <span>Seed {seed}</span>
          <span aria-hidden="true">·</span>
          <span>
            {discoveredCount}/{totalFeatures} Discovered
          </span>
        </div>
      </main>

      {/* Flat borderless bottom control hint */}
      <footer className="relative z-10 flex items-center justify-between text-xs text-slate-400/90 pb-1">
        <span>Drag to Rotate · Pinch or Scroll to Zoom · Tap Surface to Scan</span>
        <span className="hidden sm:inline text-slate-500">Enter or Space to Start</span>
      </footer>
    </div>
  );
};
