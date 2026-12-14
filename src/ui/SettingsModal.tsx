import React, { useState } from 'react';
import {
  Check,
  Download,
  RefreshCw,
  Save,
  Sliders,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AudioSettings,
  GraphicsPresetId,
  PlanetGenerationParams,
  SaveData,
  TouchControlSettings,
} from '../types/game';
import { GRAPHICS_PRESET_ORDER, GRAPHICS_PRESETS } from '../systems/graphicsConfig';
import { APP_COMMERCIAL_IDENTITY } from '../platform/androidReadiness';
import type { ViewportDiagnostics } from '../engine/PlanetViewport';
import { DEFAULT_TOUCH_CONTROL_SETTINGS } from '../persistence/saveManager';

interface SettingsModalProps {
  saveData: SaveData;
  diagnostics: ViewportDiagnostics | null;
  showPerfDiagnostics: boolean;
  onTogglePerfDiagnostics: () => void;
  onSelectGraphicsPreset: (preset: GraphicsPresetId) => void;
  onUpdateAudio: (audio: AudioSettings) => void;
  onUpdateTouchControls: (touch: TouchControlSettings) => void;
  onResetCameraView: () => void;
  onTestAudioChime: () => void;
  onManualSave: () => { ok: boolean; savedAtIso?: string; error?: string };
  onExportSaveJson: () => string;
  onImportSaveJson: (raw: string) => { ok: boolean; error?: string };
  onRegenerateGenesis: (nextParams: PlanetGenerationParams) => void;
  onClose: () => void;
}

type SettingsTab = 'graphics' | 'audio' | 'world';

function generateRandomSeed(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const words = ['AURORA', 'SOLSTICE', 'VERDANT', 'HORIZON', 'ZENITH', 'CRADLE', 'MERIDIAN'];
  const word = words[Math.floor(Math.random() * words.length)];
  return `GENESIS-${num}-${word}`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  saveData,
  diagnostics,
  showPerfDiagnostics,
  onTogglePerfDiagnostics,
  onSelectGraphicsPreset,
  onUpdateAudio,
  onUpdateTouchControls,
  onResetCameraView,
  onTestAudioChime,
  onManualSave,
  onExportSaveJson,
  onImportSaveJson,
  onRegenerateGenesis,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('graphics');
  const touchCfg = saveData.touchControls ?? DEFAULT_TOUCH_CONTROL_SETTINGS;
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [exportText, setExportText] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // World seed & generator draft inputs
  const [draftSeed, setDraftSeed] = useState(saveData.genesisParams.seed);
  const [draftOcean, setDraftOcean] = useState(saveData.genesisParams.oceanCoverage);
  const [draftMountain, setDraftMountain] = useState(saveData.genesisParams.mountainFrequency);
  const [draftLandFreq, setDraftLandFreq] = useState(saveData.genesisParams.landmassFrequency);
  const [confirmRegen, setConfirmRegen] = useState(false);

  const activeProfile = GRAPHICS_PRESETS[saveData.graphicsPreset];

  const handleSaveClick = () => {
    const res = onManualSave();
    setSaveNotice(
      res.ok ? `Saved locally at ${new Date(res.savedAtIso ?? Date.now()).toLocaleTimeString()}` : res.error ?? 'Save failed.',
    );
  };

  const handleExportClick = () => {
    const json = onExportSaveJson();
    setExportText(json);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).catch(() => {
        // Clipboard permission optional
      });
    }
    setSaveNotice('Save JSON prepared below (and copied if clipboard access is allowed).');
  };

  const handleImportSubmit = () => {
    setImportError(null);
    if (!importText.trim()) {
      setImportError('Paste a valid Microverse save JSON payload before importing.');
      return;
    }
    const res = onImportSaveJson(importText);
    if (!res.ok) {
      setImportError(res.error ?? 'Import validation failed.');
      return;
    }
    setImportText('');
    setSaveNotice('Save imported and validated. World state updated.');
  };

  const handleApplyWorldParams = () => {
    const cleanedSeed = draftSeed.trim();
    if (!cleanedSeed) {
      setSaveNotice('Planet seed cannot be empty.');
      return;
    }
    if (!confirmRegen && saveData.discoveries.length > 0) {
      setConfirmRegen(true);
      return;
    }
    onRegenerateGenesis({
      ...saveData.genesisParams,
      seed: cleanedSeed,
      oceanCoverage: draftOcean,
      mountainFrequency: draftMountain,
      landmassFrequency: draftLandFreq,
    });
    setConfirmRegen(false);
    setSaveNotice(`Genesis rebuilt with seed ${cleanedSeed}.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings and Save Management"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-[#02050c]/82"
    >
      <div className="w-full max-w-3xl max-h-[88vh] rounded-xl bg-[#0a1324] border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-white">
              Settings & World Management
            </h2>
            <div className="text-xs text-slate-400 font-mono-data">
              {APP_COMMERCIAL_IDENTITY.appName} · {APP_COMMERCIAL_IDENTITY.androidPackageId} · v
              {APP_COMMERCIAL_IDENTITY.versionName}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-3 border-b border-slate-800/80 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('graphics')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium min-h-[38px] whitespace-nowrap cursor-pointer ${
              tab === 'graphics'
                ? 'bg-[#1a3354] text-white border border-sky-400/60'
                : 'bg-[#0f1a2d] text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Graphics</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('audio')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium min-h-[38px] whitespace-nowrap cursor-pointer ${
              tab === 'audio'
                ? 'bg-[#1a3354] text-white border border-sky-400/60'
                : 'bg-[#0f1a2d] text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Audio</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('world')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium min-h-[38px] whitespace-nowrap cursor-pointer ${
              tab === 'world'
                ? 'bg-[#1a3354] text-white border border-sky-400/60'
                : 'bg-[#0f1a2d] text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>World & Saves</span>
          </button>
        </div>

        {/* Tab Panels */}
        <div className="flex-1 overflow-y-auto mv-scroll p-5 space-y-5">
          {tab === 'graphics' && (
            <>
              <div>
                <h3 className="text-sm font-semibold text-white">Mobile Graphics Quality Preset</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Scales surface maps, world-space detail shaders, flora &amp; mineral density, dual cloud layers, shadows, and selective bloom without altering world simulation.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3.5">
                  {GRAPHICS_PRESET_ORDER.map((presetId) => {
                    const preset = GRAPHICS_PRESETS[presetId];
                    const selected = saveData.graphicsPreset === presetId;
                    return (
                      <button
                        key={presetId}
                        type="button"
                        onClick={() => onSelectGraphicsPreset(presetId)}
                        className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#142a47] border-sky-400 text-white'
                            : 'bg-[#0e192d] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold">
                            {preset.label}
                          </span>
                          {selected && <Check className="w-4 h-4 text-sky-300" />}
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {preset.description}
                        </p>
                        <div className="mt-2 text-[11px] font-mono-data text-slate-400">
                          {preset.terrainMapWidth}px Maps · {preset.maxFloraInstances} Flora ·{' '}
                          {preset.bloomEnabled ? 'Bloom' : preset.shadowsEnabled ? 'Shadows' : 'Fast PBR'} ·{' '}
                          DPR {preset.maxPixelRatio}x
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg bg-[#0d182b] border border-slate-800 p-4">
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Active Renderer Profile
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-data">
                  <div>
                    <div className="text-slate-500">Preset</div>
                    <div className="text-slate-200 mt-0.5">{activeProfile.label}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Pixel Ratio</div>
                    <div className="text-slate-200 mt-0.5">
                      {diagnostics ? `${diagnostics.pixelRatio.toFixed(2)}x` : `${activeProfile.maxPixelRatio}x`}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Triangles / Calls</div>
                    <div className="text-slate-200 mt-0.5">
                      {diagnostics
                        ? `${diagnostics.triangleCount.toLocaleString()} / ${diagnostics.drawCalls}`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Detail / Bloom</div>
                    <div className="text-slate-200 mt-0.5">
                      {activeProfile.useProceduralDetailShader ? 'Shader' : 'Maps'} ·{' '}
                      {diagnostics?.bloomActive ? 'Bloom On' : activeProfile.bloomEnabled ? 'GPU Ready' : 'Off'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-[#0d182b] border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Touch &amp; Planetary Camera Controls
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      1-finger drag rotates with momentum · 2-finger pinch zooms · 2-finger drag pans smoothly.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetCameraView();
                        setSaveNotice('Orbital camera centered on Genesis.');
                      }}
                      className="px-3 py-1.5 rounded-md text-xs font-medium text-sky-200 bg-[#142a47] border border-sky-500/45 hover:border-sky-300 min-h-[34px] cursor-pointer"
                    >
                      Reset View
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateTouchControls({ ...DEFAULT_TOUCH_CONTROL_SETTINGS })}
                      className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 hover:border-slate-500 min-h-[34px] cursor-pointer"
                    >
                      Defaults
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Rotate Sensitivity</span>
                      <span className="font-mono-data">{Math.round(touchCfg.rotateSensitivity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.1}
                      value={touchCfg.rotateSensitivity}
                      onChange={(e) =>
                        onUpdateTouchControls({ ...touchCfg, rotateSensitivity: Number(e.target.value) })
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Pinch Zoom Speed</span>
                      <span className="font-mono-data">{Math.round(touchCfg.zoomSensitivity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.1}
                      value={touchCfg.zoomSensitivity}
                      onChange={(e) =>
                        onUpdateTouchControls({ ...touchCfg, zoomSensitivity: Number(e.target.value) })
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Two-Finger Pan</span>
                      <span className="font-mono-data">{Math.round(touchCfg.panSensitivity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.1}
                      value={touchCfg.panSensitivity}
                      onChange={(e) =>
                        onUpdateTouchControls({ ...touchCfg, panSensitivity: Number(e.target.value) })
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-300">Smooth Inertial Glide on Release</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTouchControls({ ...touchCfg, inertiaEnabled: !touchCfg.inertiaEnabled })
                    }
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold min-h-[34px] cursor-pointer ${
                      touchCfg.inertiaEnabled
                        ? 'bg-emerald-300 text-[#04101f]'
                        : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {touchCfg.inertiaEnabled ? 'Inertia On' : 'Inertia Off'}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg bg-[#0d182b] border border-slate-800 p-4">
                <div>
                  <div className="text-xs font-semibold text-slate-200">
                    Developer Performance Diagnostics
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Optional compact live telemetry (FPS, frame times, CPU/GPU, LOD counts, draw calls). Off by default · Shortcut: P
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="toggle-perf-diagnostics-btn"
                  onClick={onTogglePerfDiagnostics}
                  className={`shrink-0 px-3.5 py-2 rounded-md text-xs font-semibold min-h-[38px] cursor-pointer ${
                    showPerfDiagnostics
                      ? 'bg-[#7dd3fc] text-[#04101f]'
                      : 'bg-slate-800 text-slate-300 border border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {showPerfDiagnostics ? 'Overlay On' : 'Off'}
                </button>
              </div>
            </>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-lg bg-[#0e1a2f] border border-slate-800 p-4">
                <div>
                  <div className="text-sm font-semibold text-white">Procedural Orbital Audio</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Real-time Web Audio synthesizer for planetary ambience, scanning pulses, and discovery chimes.
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onTestAudioChime}
                    className="px-3 py-2 rounded-md text-xs font-medium text-sky-200 bg-[#142a47] border border-sky-500/50 hover:border-sky-300 min-h-[38px] cursor-pointer"
                  >
                    Test Sound
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudio({ ...saveData.audio, muted: !saveData.audio.muted })
                    }
                    className={`px-3.5 py-2 rounded-md text-xs font-semibold min-h-[38px] cursor-pointer ${
                      saveData.audio.muted
                        ? 'bg-slate-800 text-slate-300 border border-slate-700'
                        : 'bg-[#7dd3fc] text-[#04101f]'
                    }`}
                  >
                    {saveData.audio.muted ? 'Muted' : 'Sound On'}
                  </button>
                </div>
              </div>

              <div className="space-y-3.5 rounded-lg bg-[#0e1a2f] border border-slate-800 p-4">
                <label className="block">
                  <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                    <span>Master Volume</span>
                    <span className="font-mono-data">{Math.round(saveData.audio.masterVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={saveData.audio.masterVolume}
                    onChange={(e) =>
                      onUpdateAudio({ ...saveData.audio, masterVolume: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                    <span>Planet Ambience</span>
                    <span className="font-mono-data">{Math.round(saveData.audio.ambienceVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={saveData.audio.ambienceVolume}
                    onChange={(e) =>
                      onUpdateAudio({ ...saveData.audio, ambienceVolume: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                    <span>Scanner & Interface Effects</span>
                    <span className="font-mono-data">{Math.round(saveData.audio.sfxVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={saveData.audio.sfxVolume}
                    onChange={(e) =>
                      onUpdateAudio({ ...saveData.audio, sfxVolume: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'world' && (
            <div className="space-y-5">
              {saveNotice && (
                <div
                  role="status"
                  className="rounded-lg bg-[#10263f] border border-sky-400/50 px-3.5 py-2.5 text-xs text-sky-200"
                >
                  {saveNotice}
                </div>
              )}

              {/* Persistent Save Slot & Backup Actions */}
              <div className="rounded-lg bg-[#0e1a2f] border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">Versioned Local Save</div>
                    <div className="text-xs text-slate-400 font-mono-data mt-0.5">
                      ID: {saveData.saveId} · Schema v{saveData.schemaVersion} ·{' '}
                      {saveData.discoveries.length} discoveries
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveClick}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold text-[#04101f] bg-[#7dd3fc] hover:bg-[#bae6fd] min-h-[38px] cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportClick}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium text-slate-200 bg-[#14253e] border border-slate-700 hover:border-sky-400/60 min-h-[38px] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export JSON</span>
                    </button>
                  </div>
                </div>

                {exportText && (
                  <textarea
                    readOnly
                    value={exportText}
                    aria-label="Exported Save JSON"
                    rows={4}
                    className="w-full rounded-md bg-[#070e1c] border border-slate-700 p-2.5 text-[11px] font-mono-data text-slate-300"
                  />
                )}

                <div className="pt-2 border-t border-slate-800/80 space-y-2">
                  <label className="block text-xs font-medium text-slate-300" htmlFor="mv-import-json">
                    Import Save JSON
                  </label>
                  <textarea
                    id="mv-import-json"
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder="Paste exported Microverse save JSON here..."
                    rows={3}
                    className="w-full rounded-md bg-[#070e1c] border border-slate-700 p-2.5 text-xs font-mono-data text-slate-200 placeholder:text-slate-500"
                  />
                  {importError && <div className="text-xs text-rose-300">{importError}</div>}
                  <button
                    type="button"
                    onClick={handleImportSubmit}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium text-slate-100 bg-[#14253e] border border-slate-700 hover:border-sky-400/60 min-h-[36px] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Validate & Import</span>
                  </button>
                </div>
              </div>

              {/* Procedural Genesis Generator Controls */}
              <div className="rounded-lg bg-[#0e1a2f] border border-slate-800 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">Genesis Procedural Parameters</div>
                    <div className="text-xs text-slate-400">
                      Same seed and settings deterministically recreate the exact same planet.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSeed(generateRandomSeed());
                      setConfirmRegen(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-200 bg-[#14253e] border border-slate-700 hover:border-sky-400/60 min-h-[36px] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Random Seed</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1" htmlFor="mv-seed-input">
                    Planet Seed
                  </label>
                  <input
                    id="mv-seed-input"
                    type="text"
                    value={draftSeed}
                    onChange={(e) => {
                      setDraftSeed(e.target.value);
                      setConfirmRegen(false);
                    }}
                    className="w-full rounded-md bg-[#070e1c] border border-slate-700 px-3 py-2 text-xs font-mono-data text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Ocean Level</span>
                      <span className="font-mono-data">{draftOcean.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-0.16}
                      max={0.22}
                      step={0.02}
                      value={draftOcean}
                      onChange={(e) => setDraftOcean(Number(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Continent Scale</span>
                      <span className="font-mono-data">{draftLandFreq.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.85}
                      max={1.9}
                      step={0.05}
                      value={draftLandFreq}
                      onChange={(e) => setDraftLandFreq(Number(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-xs text-slate-300 mb-1">
                      <span>Mountain Ridges</span>
                      <span className="font-mono-data">{draftMountain.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.65}
                      step={0.05}
                      value={draftMountain}
                      onChange={(e) => setDraftMountain(Number(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {confirmRegen ? (
                    <span className="text-xs text-amber-300">
                      Regenerating clears discoveries tied to the previous seed. Click again to confirm.
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Rebuilds continents, coastlines, clouds, and anomaly placements live.
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleApplyWorldParams}
                    className={`px-4 py-2 rounded-md text-xs font-semibold min-h-[38px] cursor-pointer ${
                      confirmRegen
                        ? 'bg-amber-400 text-[#091222] hover:bg-amber-300'
                        : 'bg-[#1a3354] text-white border border-sky-400/60 hover:bg-[#22426c]'
                    }`}
                  >
                    {confirmRegen ? 'Confirm Regenerate World' : 'Apply & Regenerate'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
