import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Compass,
  Droplets,
  Flame,
  Globe,
  Layers,
  MapPin,
  Mountain,
  Pickaxe,
  Thermometer,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import type { GeoCoordinates } from '../types/game';
import type { LivingUniverseState } from '../types/livingUniverse';
import type {
  PlanetOverlayMode,
  PlanetaryAnatomyLayer,
} from '../types/planetary';
import type { ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { formatCoordinates } from '../procedural/planetGenerator';
import {
  buildPlanetaryAnatomyLayers,
  getPlanetaryTectonicModel,
} from '../planetary/earthModel';
import { getGlobalEarthGeography } from '../planetary/hydrologyAndClimate';
import {
  getGeologicalDepositsForWorld,
  MATERIAL_PHYSICS_LIBRARY,
} from '../planetary/resourceGeology';
import { hydratePlanetaryEarthState } from '../planetary/planetaryIntegration';
import type { ScaleTelemetryUpdate } from '../engine/PlanetViewport';

export type PlanetScienceTab =
  | 'profile'
  | 'anatomy'
  | 'tectonics'
  | 'hydrology'
  | 'climate'
  | 'resources'
  | 'atlas';

interface PlanetScienceModalProps {
  generator: ProceduralPlanetGenerator;
  livingUniverse: LivingUniverseState;
  scaleTelemetry: ScaleTelemetryUpdate;
  actionFeedback: string | null;
  onClose: () => void;
  onSetOverlayMode: (mode: PlanetOverlayMode) => void;
  onToggleCutaway: () => void;
  onToggleGeoAlerts: () => void;
  onSurveyOrExtractDeposit: (depositId: string) => void;
  onFlyToCoords: (coords: GeoCoordinates, distance?: number) => void;
  onDiveUnderwater: (coords: GeoCoordinates) => void;
}

const OVERLAY_MODES: Array<{ id: PlanetOverlayMode; label: string; desc: string }> = [
  { id: 'natural', label: 'Natural', desc: 'True PBR relief & baked rivers' },
  { id: 'tectonics', label: 'Tectonics', desc: '12 plates, trenches & volcanic arcs' },
  { id: 'climate', label: 'Climate', desc: 'Köppen thermal & moisture zones' },
  { id: 'hydrology', label: 'Hydrology', desc: 'Watersheds, drainage & aquifers' },
  { id: 'resources', label: 'Resources', desc: 'Tectonic & bedrock mineral provinces' },
];

const TABS: Array<{ id: PlanetScienceTab; label: string; icon: React.ReactNode }> = [
  { id: 'profile', label: 'Profile', icon: <Globe className="w-3.5 h-3.5" /> },
  { id: 'anatomy', label: 'Anatomy', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'tectonics', label: 'Tectonics', icon: <Flame className="w-3.5 h-3.5" /> },
  { id: 'hydrology', label: 'Hydrology', icon: <Droplets className="w-3.5 h-3.5" /> },
  { id: 'climate', label: 'Climate & Soils', icon: <Wind className="w-3.5 h-3.5" /> },
  { id: 'resources', label: 'Resources', icon: <Pickaxe className="w-3.5 h-3.5" /> },
  { id: 'atlas', label: 'Atlas', icon: <Compass className="w-3.5 h-3.5" /> },
];

function formatMassSci(kg: number): string {
  const exp = Math.floor(Math.log10(kg));
  const mant = kg / Math.pow(10, exp);
  return `${mant.toFixed(3)} × 10^${exp} kg`;
}

function prettyEnum(val: string): string {
  return val
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export const PlanetScienceModal: React.FC<PlanetScienceModalProps> = ({
  generator,
  livingUniverse,
  scaleTelemetry,
  actionFeedback,
  onClose,
  onSetOverlayMode,
  onToggleCutaway,
  onToggleGeoAlerts,
  onSurveyOrExtractDeposit,
  onFlyToCoords,
  onDiveUnderwater,
}) => {
  const [activeTab, setActiveTab] = useState<PlanetScienceTab>('profile');
  const [selectedLayerId, setSelectedLayerId] =
    useState<PlanetaryAnatomyLayer['id']>('outer_core');

  const earthState = useMemo(
    () =>
      hydratePlanetaryEarthState(
        livingUniverse.earthState,
        generator,
        livingUniverse.settlement.coords,
        livingUniverse.environment.simDay,
      ),
    [
      livingUniverse.earthState,
      generator,
      livingUniverse.settlement.coords,
      livingUniverse.environment.simDay,
    ],
  );

  const physics = earthState.physicsProfile;
  const anatomyLayers = useMemo(() => buildPlanetaryAnatomyLayers(physics), [physics]);
  const tectonics = useMemo(
    () => getPlanetaryTectonicModel(generator.params.planetId, generator.params.seed),
    [generator],
  );
  const geo = useMemo(() => getGlobalEarthGeography(generator), [generator]);
  const deposits = useMemo(
    () =>
      getGeologicalDepositsForWorld(
        geo,
        livingUniverse.settlement.coords,
        earthState.discoveredDepositIds,
        earthState.extractedTonnesByDeposit,
      ),
    [geo, livingUniverse.settlement.coords, earthState.discoveredDepositIds, earthState.extractedTonnesByDeposit],
  );

  const selectedLayer =
    anatomyLayers.find((l) => l.id === selectedLayerId) ?? anatomyLayers[1];
  const havenCell = useMemo(
    () =>
      geo.getCellAtLatLon(
        livingUniverse.settlement.coords.lat,
        livingUniverse.settlement.coords.lon,
      ),
    [geo, livingUniverse.settlement.coords.lat, livingUniverse.settlement.coords.lon],
  );

  const materialPhysicsRows = useMemo(
    () =>
      Object.entries(MATERIAL_PHYSICS_LIBRARY).map(([id, spec]) => {
        const liveMat = livingUniverse.materials.find((m) => m.id === id);
        return {
          id,
          name: liveMat?.name ?? prettyEnum(id),
          stockpile: liveMat?.stockpile ?? 0,
          spec,
        };
      }),
    [livingUniverse.materials],
  );

  return (
    <div
      data-testid="planet-science-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#02060f]/82 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Planetary Earth Science & Telemetry"
    >
      <div className="w-full max-w-5xl h-[92vh] max-h-[760px] flex flex-col rounded-xl bg-[#081120] border border-slate-700/85 shadow-2xl overflow-hidden text-slate-100">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#0b172a] border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe className="w-4 h-4 text-sky-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {generator.params.name} — Planetary Earth Science
              </h2>
              <div className="text-[11px] font-mono-data text-slate-400 truncate">
                {physics.presetName} · R={physics.meanRadiusKm.toLocaleString()} km · g=
                {physics.surfaceGravityMs2} m/s² · Tilt {physics.axialTiltDeg}° ·{' '}
                {scaleTelemetry.underwaterActive
                  ? `Submerged ${Math.round(Math.abs(scaleTelemetry.altitudeKm) * 1000)}m`
                  : `${scaleTelemetry.scaleTier.toUpperCase()} (${Math.round(scaleTelemetry.altitudeKm).toLocaleString()} km)`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="toggle-3d-cutaway-btn"
              onClick={onToggleCutaway}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                scaleTelemetry.cutawayActive
                  ? 'bg-amber-300 text-[#091222] border-amber-200'
                  : 'bg-[#102036] text-amber-200 border-amber-400/50 hover:border-amber-300'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{scaleTelemetry.cutawayActive ? 'Exit 3D Cutaway' : '3D Cutaway'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Planetary Science Modal"
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-300 bg-[#101e34] border border-slate-700/80 hover:text-white hover:border-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-3 py-1.5 bg-[#091325] border-b border-slate-800 overflow-x-auto shrink-0">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`science-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-400/18 text-sky-200 border border-sky-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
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
          <div className="px-4 py-1.5 bg-[#0e2236] border-b border-sky-500/35 text-xs text-sky-200 shrink-0">
            {actionFeedback}
          </div>
        )}

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 1: PLANETARY PROFILE */}
          {activeTab === 'profile' && (
            <div className="space-y-4">
              {/* 3D Map Overlay Switcher */}
              <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                      Live 3D Planetary Science Overlays
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Projects deterministic Earth-realism data directly onto the 3D oblate spheroid.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {OVERLAY_MODES.map((ov) => {
                    const active = scaleTelemetry.overlayMode === ov.id;
                    return (
                      <button
                        key={ov.id}
                        type="button"
                        data-testid={`overlay-btn-${ov.id}`}
                        onClick={() => onSetOverlayMode(ov.id)}
                        className={`text-left px-2.5 py-2 rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-400/20 border-sky-300 text-white'
                            : 'bg-[#081120] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-semibold">{ov.label}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                          {ov.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Earth-Reference Planetary Parameters Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                    Geodetic & Orbital Constants
                  </h3>
                  <dl className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-xs">
                    <dt className="text-slate-400">Mean Radius</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {physics.meanRadiusKm.toLocaleString()} km
                    </dd>
                    <dt className="text-slate-400">Equatorial / Polar</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {physics.equatorialRadiusKm.toFixed(1)} / {physics.polarRadiusKm.toFixed(1)} km
                    </dd>
                    <dt className="text-slate-400">Oblate Flattening</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      1 / {Math.round(1 / physics.flattening)} ({physics.flattening.toFixed(6)})
                    </dd>
                    <dt className="text-slate-400">Planetary Mass</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {formatMassSci(physics.massKg)}
                    </dd>
                    <dt className="text-slate-400">Mean Bulk Density</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {physics.meanDensityKgM3.toLocaleString()} kg/m³
                    </dd>
                    <dt className="text-slate-400">Surface Gravity</dt>
                    <dd className="font-mono-data tabular-nums text-right text-emerald-300">
                      {physics.surfaceGravityMs2.toFixed(2)} m/s²
                    </dd>
                    <dt className="text-slate-400">Rotation / Axial Tilt</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {physics.rotationPeriodHours.toFixed(1)} h · {physics.axialTiltDeg.toFixed(2)}°
                    </dd>
                    <dt className="text-slate-400">World Scale Mapping</dt>
                    <dd className="font-mono-data tabular-nums text-right text-sky-300">
                      1 unit = {Math.round(physics.kmPerWorldUnit).toLocaleString()} km
                    </dd>
                  </dl>
                </div>

                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                    Atmosphere & Radiative Budget
                  </h3>
                  <dl className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-xs mb-2.5">
                    <dt className="text-slate-400">Sea-Level Pressure</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {physics.surfacePressureKpa.toFixed(2)} kPa
                    </dd>
                    <dt className="text-slate-400">Solar Constant</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {physics.solarConstantWm2} W/m²
                    </dd>
                    <dt className="text-slate-400">Bond Albedo / Greenhouse</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {(physics.meanAlbedo * 100).toFixed(1)}% · +{physics.greenhouseWarmingC}°C
                    </dd>
                    <dt className="text-slate-400">Scale Height</dt>
                    <dd className="font-mono-data tabular-nums text-right text-white">
                      {physics.atmosphereScaleHeightKm.toFixed(1)} km
                    </dd>
                  </dl>
                  <div className="border-t border-slate-800 pt-2">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                      Atmospheric Gas Composition
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] font-mono-data">
                      {physics.atmosphereComposition.map((g) => (
                        <div
                          key={g.symbol}
                          className="flex items-center justify-between px-2 py-1 rounded bg-[#081120] border border-slate-800/80"
                        >
                          <span className="text-slate-300">
                            {g.gas} ({g.symbol})
                          </span>
                          <span className="text-sky-300 tabular-nums">{g.percent}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Honest Engineering Scope & Approximations Disclosure */}
              <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-2">
                  Simulation Fidelity & Modeling Boundaries
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                  <div className="rounded bg-[#081120] border border-emerald-500/25 p-2.5">
                    <div className="font-semibold text-emerald-300 mb-1">
                      Live Implemented ({earthState.simulationScopeNotes.implemented.length})
                    </div>
                    <ul className="space-y-1 text-slate-300 list-disc pl-3.5">
                      {earthState.simulationScopeNotes.implemented.slice(0, 4).map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded bg-[#081120] border border-amber-500/25 p-2.5">
                    <div className="font-semibold text-amber-300 mb-1">
                      Parameterized / Approximated ({earthState.simulationScopeNotes.approximated.length})
                    </div>
                    <ul className="space-y-1 text-slate-300 list-disc pl-3.5">
                      {earthState.simulationScopeNotes.approximated.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded bg-[#081120] border border-slate-700/70 p-2.5">
                    <div className="font-semibold text-slate-300 mb-1">
                      Deferred / Architecture Only ({earthState.simulationScopeNotes.architectureOnly.length})
                    </div>
                    <ul className="space-y-1 text-slate-400 list-disc pl-3.5">
                      {earthState.simulationScopeNotes.architectureOnly.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: INTERNAL PLANETARY ANATOMY */}
          {activeTab === 'anatomy' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Interactive Cross-Section SVG */}
              <div className="md:col-span-5 rounded-lg bg-[#0c182c] border border-slate-800 p-3 flex flex-col items-center justify-between">
                <div className="w-full flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                    Internal Cross-Section
                  </h3>
                  <button
                    type="button"
                    onClick={onToggleCutaway}
                    className="px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-300 text-[#091222] hover:bg-amber-200 cursor-pointer"
                  >
                    {scaleTelemetry.cutawayActive ? 'Hide 3D Cutaway' : 'View 3D Cutaway'}
                  </button>
                </div>

                <svg
                  viewBox="0 0 260 260"
                  className="w-full max-w-[260px] h-auto"
                  role="img"
                  aria-label="Concentric planetary interior layers diagram"
                >
                  {[...anatomyLayers].reverse().map((layer) => {
                    const r = Math.max(14, (layer.outerRadiusKm / physics.meanRadiusKm) * 116);
                    const isSelected = layer.id === selectedLayer.id;
                    return (
                      <circle
                        key={layer.id}
                        cx={130}
                        cy={130}
                        r={r}
                        fill={layer.colorHex}
                        stroke={isSelected ? '#ffffff' : '#081120'}
                        strokeWidth={isSelected ? 2.5 : 1}
                        className="cursor-pointer transition-opacity"
                        opacity={isSelected ? 1 : 0.88}
                        onClick={() => setSelectedLayerId(layer.id)}
                      />
                    );
                  })}
                  <line x1={130} y1={14} x2={130} y2={130} stroke="#94a3b8" strokeDasharray="3 2" strokeWidth={1} />
                  <text x={134} y={24} fill="#e2e8f0" fontSize="9" fontFamily="monospace">
                    {physics.meanRadiusKm.toLocaleString()} km
                  </text>
                  <text x={134} y={133} fill="#091222" fontSize="8" fontWeight="bold" fontFamily="monospace">
                    0 km
                  </text>
                </svg>

                {/* Selected Layer Inspector Card */}
                <div className="w-full mt-3 rounded-md bg-[#081120] border border-slate-700/80 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{selectedLayer.name}</span>
                    <span className="font-mono-data text-[11px] text-amber-300">
                      {selectedLayer.innerRadiusKm}–{selectedLayer.outerRadiusKm} km
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1 text-[11px] font-mono-data text-slate-300">
                    <span>State: {prettyEnum(selectedLayer.state)}</span>
                    <span>Temp: {selectedLayer.temperatureRangeC}</span>
                    <span>Density: {selectedLayer.densityGCm3}</span>
                    <span>Thickness: {selectedLayer.thicknessKm}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-300 leading-relaxed">
                    <span className="text-sky-300 font-medium">{selectedLayer.composition}:</span>{' '}
                    {selectedLayer.roleSummary}
                  </p>
                </div>
              </div>

              {/* All 8 Layers Structured Table */}
              <div className="md:col-span-7 rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                  8-Layer Planetary Structure (Core to Crust)
                </h3>
                <div className="space-y-1.5">
                  {anatomyLayers.map((layer) => {
                    const active = layer.id === selectedLayer.id;
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() => setSelectedLayerId(layer.id)}
                        className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#122642] border-sky-400/75'
                            : 'bg-[#081120] border-slate-800/90 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-sm shrink-0 border border-white/25"
                              style={{ backgroundColor: layer.colorHex }}
                            />
                            <span className="text-xs font-semibold text-white truncate">
                              {layer.name}
                            </span>
                            <span className="text-[10px] font-mono-data text-slate-400">
                              {prettyEnum(layer.state)}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono-data text-sky-300 shrink-0 tabular-nums">
                            {layer.thicknessKm} · {layer.temperatureRangeC}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                          {layer.composition} — {layer.roleSummary}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PLATE TECTONICS & GEOLOGICAL EVENTS */}
          {activeTab === 'tectonics' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                    {tectonics.plates.length} Active Lithospheric Plates & {tectonics.hotspots.length}{' '}
                    Mantle Plumes
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Convergent boundaries generate alpine orogeny & subduction trenches; divergent ridges spread oceanic basalt.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleGeoAlerts}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
                      earthState.geologicalAlertsEnabled
                        ? 'bg-[#122a27] border-emerald-400/50 text-emerald-200'
                        : 'bg-[#081120] border-slate-700 text-slate-400'
                    }`}
                  >
                    {earthState.geologicalAlertsEnabled ? (
                      <Bell className="w-3.5 h-3.5" />
                    ) : (
                      <BellOff className="w-3.5 h-3.5" />
                    )}
                    <span>Seismic Alerts {earthState.geologicalAlertsEnabled ? 'On' : 'Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetOverlayMode('tectonics')}
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-sky-300 text-[#04101f] hover:bg-sky-200 cursor-pointer"
                  >
                    Show 3D Tectonics
                  </button>
                </div>
              </div>

              <div className="rounded-lg bg-[#0c182c] border border-slate-800 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#091325] text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-3 py-2">Plate</th>
                      <th className="px-3 py-2">Crust</th>
                      <th className="px-3 py-2 text-right">Area</th>
                      <th className="px-3 py-2 text-right">Drift</th>
                      <th className="px-3 py-2 text-right">Age / Thickness</th>
                      <th className="px-3 py-2 text-right">Density</th>
                      <th className="px-3 py-2 text-right">Focus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono-data tabular-nums">
                    {tectonics.plates.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/35">
                        <td className="px-3 py-1.5 font-sans font-medium text-white">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-xs mr-2 align-middle"
                            style={{ backgroundColor: p.colorHex }}
                          />
                          {p.name}
                        </td>
                        <td className="px-3 py-1.5 text-slate-300">{prettyEnum(p.crustType)}</td>
                        <td className="px-3 py-1.5 text-right text-sky-300">
                          {(p.areaFraction * 100).toFixed(1)}%
                        </td>
                        <td className="px-3 py-1.5 text-right text-emerald-300">
                          {p.speedCmPerYear.toFixed(1)} cm/yr
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-300">
                          {p.ageMa} Ma · {p.crustThicknessKm} km
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-300">
                          {p.densityGCm3.toFixed(2)} g/cm³
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              onFlyToCoords(p.seedCoords, 5.2);
                              onClose();
                            }}
                            className="px-2 py-0.5 rounded bg-[#13253e] border border-slate-700 text-sky-200 hover:border-sky-400 text-[11px] font-sans cursor-pointer"
                          >
                            Fly To
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-2">
                    Mantle Plume Hotspots
                  </h4>
                  <div className="space-y-1.5">
                    {tectonics.hotspots.map((hs) => (
                      <div
                        key={hs.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#081120] border border-slate-800 text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">{hs.name}</div>
                          <div className="text-[11px] font-mono-data text-slate-400">
                            {formatCoordinates(hs.coords)} · Intensity {(hs.strength * 100).toFixed(0)}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onFlyToCoords(hs.coords, 4.2);
                            onClose();
                          }}
                          className="px-2 py-1 rounded bg-[#17263d] text-amber-200 border border-amber-400/40 text-[11px] cursor-pointer"
                        >
                          Locate
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                    Recent Geological Event Log
                  </h4>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {earthState.geologicalEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="px-2.5 py-1.5 rounded bg-[#081120] border border-slate-800 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-white">{ev.title}</span>
                          <span className="text-[10px] font-mono-data text-amber-300">
                            Day {ev.day}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{ev.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: HYDROLOGY & WATER CYCLE */}
          {activeTab === 'hydrology' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Global Precip / Evap</div>
                  <div className="font-mono-data text-sm font-semibold text-sky-300 mt-0.5 tabular-nums">
                    {earthState.waterCycle.globalPrecipitationMmYr} /{' '}
                    {earthState.waterCycle.globalEvaporationMmYr} mm/yr
                  </div>
                </div>
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Haven Aquifer Reserve</div>
                  <div className="font-mono-data text-sm font-semibold text-emerald-300 mt-0.5 tabular-nums">
                    {earthState.waterCycle.havenAquiferPct.toFixed(1)}% · WT{' '}
                    {earthState.waterCycle.havenWaterTableM}m
                  </div>
                </div>
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Cryosphere Snow/Ice</div>
                  <div className="font-mono-data text-sm font-semibold text-white mt-0.5 tabular-nums">
                    {earthState.waterCycle.snowIceAreaPct.toFixed(1)}% · ΔSL{' '}
                    {earthState.waterCycle.meanSeaLevelOffsetM >= 0 ? '+' : ''}
                    {earthState.waterCycle.meanSeaLevelOffsetM.toFixed(2)}m
                  </div>
                </div>
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase text-slate-400">River Discharge</div>
                    <div className="font-mono-data text-sm font-semibold text-sky-200 mt-0.5 tabular-nums">
                      {earthState.waterCycle.totalRiverDischargeM3s.toLocaleString()} m³/s
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetOverlayMode('hydrology')}
                    className="px-2 py-1 rounded text-[11px] font-semibold bg-sky-300 text-[#04101f] hover:bg-sky-200 cursor-pointer shrink-0"
                  >
                    3D Map
                  </button>
                </div>
              </div>

              {/* Named Major Rivers */}
              <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                  Major Downhill River Systems ({geo.rivers.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {geo.rivers.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-[#081120] border border-slate-800 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{r.name}</div>
                        <div className="text-[11px] font-mono-data text-slate-400 truncate">
                          {r.lengthKm.toLocaleString()} km · {r.dischargeM3s.toLocaleString()} m³/s ·{' '}
                          {prettyEnum(r.sinkType)}
                        </div>
                        <div className="text-[10px] font-mono-data text-slate-500">
                          Source {formatCoordinates(r.headwaters)} → Mouth {formatCoordinates(r.mouth)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onFlyToCoords(r.mouth, 3.8);
                          onClose();
                        }}
                        className="px-2 py-1 rounded bg-[#13253e] border border-slate-700 text-sky-200 hover:border-sky-400 text-[11px] shrink-0 cursor-pointer"
                      >
                        Fly To
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Lakes & Ocean Currents */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                    Inland Lakes & Basins ({geo.lakes.length})
                  </h4>
                  <div className="space-y-1.5">
                    {geo.lakes.slice(0, 6).map((lk) => (
                      <div
                        key={lk.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#081120] border border-slate-800 text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">{lk.name}</div>
                          <div className="text-[11px] font-mono-data text-slate-400">
                            {lk.areaKm2.toLocaleString()} km² · +{lk.elevationMeters}m ·{' '}
                            {prettyEnum(lk.salinity)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onFlyToCoords(lk.coords, 3.7);
                            onClose();
                          }}
                          className="px-2 py-1 rounded bg-[#13253e] text-sky-200 text-[11px] cursor-pointer"
                        >
                          Locate
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                    Ocean Currents & Upwelling ({geo.oceanCurrents.length})
                  </h4>
                  <div className="space-y-1.5">
                    {geo.oceanCurrents.map((cur) => (
                      <div
                        key={cur.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#081120] border border-slate-800 text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">{cur.name}</div>
                          <div className="text-[11px] font-mono-data text-slate-400">
                            {prettyEnum(cur.thermalType)} · {cur.speedCmPerSec} cm/s
                            {cur.upwellingZone ? ' · Nutrient Upwelling' : ''}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-mono-data px-1.5 py-0.5 rounded border ${
                            cur.thermalType === 'warm'
                              ? 'border-amber-400/50 text-amber-300'
                              : 'border-sky-400/50 text-sky-300'
                          }`}
                        >
                          {cur.flowBearingDeg}°
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: CLIMATE, WINDS & SOILS */}
          {activeTab === 'climate' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                    Seasonal Insolation, Atmospheric Circulation & Pedology
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Solar declination {earthState.waterCycle.solarDeclinationDeg >= 0 ? '+' : ''}
                    {earthState.waterCycle.solarDeclinationDeg.toFixed(1)}° · Polar Day Hemisphere:{' '}
                    {earthState.waterCycle.polarDayHemisphere} · Season:{' '}
                    {livingUniverse.environment.season}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetOverlayMode('climate')}
                  className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-sky-300 text-[#04101f] hover:bg-sky-200 cursor-pointer"
                >
                  Show 3D Climate Zones
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-2 flex items-center gap-1.5">
                    <Thermometer className="w-3.5 h-3.5" />
                    Verdant Haven Soil & Agricultural Coupling
                  </h4>
                  <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
                    <dt className="text-slate-400">Soil Classification</dt>
                    <dd className="text-right font-semibold text-white">{havenCell.soil.label}</dd>
                    <dt className="text-slate-400">Climate Zone</dt>
                    <dd className="text-right font-mono-data text-sky-300">
                      {prettyEnum(havenCell.climateZone)}
                    </dd>
                    <dt className="text-slate-400">Soil Fertility</dt>
                    <dd className="text-right font-mono-data text-emerald-300">
                      {havenCell.soil.fertility} / 100
                    </dd>
                    <dt className="text-slate-400">Crop Suitability</dt>
                    <dd className="text-right font-mono-data text-emerald-300">
                      {earthState.waterCycle.havenCropSuitabilityPct}%
                    </dd>
                    <dt className="text-slate-400">Soil pH / Organic Matter</dt>
                    <dd className="text-right font-mono-data text-white">
                      pH {havenCell.soil.pH.toFixed(1)} · {havenCell.soil.organicMatterPct}% OM
                    </dd>
                    <dt className="text-slate-400">Drainage / Erosion Risk</dt>
                    <dd className="text-right font-mono-data text-white">
                      {havenCell.soil.drainage}% · {havenCell.soil.erosionRisk}% risk
                    </dd>
                    <dt className="text-slate-400">Parent Bedrock</dt>
                    <dd className="text-right font-mono-data text-slate-300">
                      {prettyEnum(havenCell.soil.parentRock)}
                    </dd>
                    <dt className="text-slate-400">Local Prevailing Wind</dt>
                    <dd className="text-right font-mono-data text-white">
                      {havenCell.windSpeedKmh} km/h ({havenCell.windBearingDeg}°)
                    </dd>
                  </dl>
                </div>

                <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2 flex items-center gap-1.5">
                    <Wind className="w-3.5 h-3.5" />
                    Three-Cell Atmospheric Circulation
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="p-2 rounded bg-[#081120] border border-slate-800">
                      <div className="font-semibold text-amber-200">
                        Hadley Cell (0°–30° · Trade Winds)
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Equatorial convection drives heavy rainforest precipitation; descending dry air at 20°–30° creates subtropical desert belts.
                      </p>
                    </div>
                    <div className="p-2 rounded bg-[#081120] border border-slate-800">
                      <div className="font-semibold text-emerald-200">
                        Ferrel Cell (30°–60° · Mid-Latitude Westerlies)
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Moist oceanic westerlies hit continental ranges, creating lush windward slopes and leeward rain-shadow steppes.
                      </p>
                    </div>
                    <div className="p-2 rounded bg-[#081120] border border-slate-800">
                      <div className="font-semibold text-sky-200">
                        Polar Cell (60°–90° · Polar Easterlies & Cryosphere)
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        High-latitude obliquity produces 24-hour polar day in summer and 0-hour polar night in winter, regulating sea-ice extent.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: GEOLOGICAL RESOURCES & MATERIAL PHYSICS */}
          {activeTab === 'resources' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Bedrock-Provenance Geological Deposits ({deposits.filter((d) => d.discovered).length}/
                    {deposits.length} Surveyed)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Finite reserves placed by tectonic & bedrock provenance. Surveying costs provisions; extraction consumes tool durability and logs to the Exchange Ledger.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetOverlayMode('resources')}
                  className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-300 text-[#091222] hover:bg-amber-200 cursor-pointer"
                >
                  Show 3D Resources
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {deposits.map((dep) => {
                  const exhausted = dep.remainingTonnes <= 0;
                  return (
                    <div
                      key={dep.id}
                      className="rounded-lg bg-[#0c182c] border border-slate-800 p-3 text-xs flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-white">{dep.name}</div>
                            <div className="text-[11px] text-slate-400">
                              {dep.provinceName} · {prettyEnum(dep.hostBedrock)}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono-data px-1.5 py-0.5 rounded border shrink-0 ${
                              exhausted
                                ? 'border-rose-500/40 text-rose-300'
                                : dep.discovered
                                  ? 'border-emerald-400/50 text-emerald-300'
                                  : 'border-amber-400/50 text-amber-300'
                            }`}
                          >
                            {exhausted ? 'Exhausted' : dep.discovered ? 'Surveyed' : 'Uncharted'}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono-data text-slate-300">
                          <span>Grade {dep.gradePct}%</span>
                          <span>Depth {dep.depthMeters}m</span>
                          <span>
                            Reserve {dep.remainingTonnes.toLocaleString()}/
                            {dep.estimatedTonnes.toLocaleString()} t
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400 leading-snug">
                          {dep.provenanceNote}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => {
                            onFlyToCoords(dep.coords, 3.8);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#081120] border border-slate-700 text-sky-200 hover:border-sky-400 text-[11px] cursor-pointer"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>Fly To</span>
                        </button>
                        <button
                          type="button"
                          disabled={exhausted}
                          data-testid={`deposit-action-${dep.id}`}
                          onClick={() => onSurveyOrExtractDeposit(dep.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                            exhausted
                              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              : dep.discovered
                                ? 'bg-emerald-300 text-[#04101f] hover:bg-emerald-200'
                                : 'bg-amber-300 text-[#091222] hover:bg-amber-200'
                          }`}
                        >
                          <Pickaxe className="w-3 h-3" />
                          <span>{dep.discovered ? 'Extract Batch' : 'Dispatch Survey'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Operational Material Physics Table */}
              <div className="rounded-lg bg-[#0c182c] border border-slate-800 overflow-x-auto">
                <div className="px-3 py-2 border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Operational Material Physics Specifications
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#091325] text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-3 py-1.5">Material</th>
                      <th className="px-3 py-1.5 text-right">Density</th>
                      <th className="px-3 py-1.5 text-right">Mohs</th>
                      <th className="px-3 py-1.5 text-right">Comp / Tens (MPa)</th>
                      <th className="px-3 py-1.5 text-right">Thermal Limit</th>
                      <th className="px-3 py-1.5 text-right">Workability</th>
                      <th className="px-3 py-1.5 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono-data tabular-nums">
                    {materialPhysicsRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-800/35">
                        <td className="px-3 py-1.5 font-sans font-medium text-white">
                          <div>{row.name}</div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            {row.spec.geologicalOrigin}
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-300">
                          {row.spec.densityKgM3.toLocaleString()} kg/m³
                        </td>
                        <td className="px-3 py-1.5 text-right text-amber-300">
                          {row.spec.hardnessMohs.toFixed(1)}
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-300">
                          {row.spec.compressiveStrengthMpa} / {row.spec.tensileStrengthMpa}
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-300">
                          {row.spec.thermalResistanceC}°C
                        </td>
                        <td className="px-3 py-1.5 text-right text-emerald-300">
                          {row.spec.workability}/100
                        </td>
                        <td className="px-3 py-1.5 text-right text-sky-300">{row.stockpile}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: PLANETARY ATLAS (CONTINENTS & OCEAN BASINS + UNDERWATER DIVE) */}
          {activeTab === 'atlas' && (
            <div className="space-y-4">
              <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-2 flex items-center gap-1.5">
                  <Mountain className="w-3.5 h-3.5" />
                  Named Continents & Highland Massifs ({geo.continents.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {geo.continents.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-[#081120] border border-slate-800 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{c.name}</div>
                        <div className="text-[11px] font-mono-data text-slate-300">
                          {c.areaMillionKm2.toFixed(1)}M km² · Peak +{c.highestPeakMeters.toLocaleString()}m
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {c.majorMountainRange} · {prettyEnum(c.dominantClimate)} ·{' '}
                          {prettyEnum(c.dominantBedrock)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onFlyToCoords(c.centerCoords, 4.4);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-[#13253e] border border-slate-700 text-sky-200 hover:border-sky-400 text-[11px] shrink-0 cursor-pointer"
                      >
                        Fly To
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-[#0c182c] border border-slate-800 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2 flex items-center gap-1.5">
                  <Waves className="w-3.5 h-3.5" />
                  Ocean Basins, Coastal Shelves & Abyssal Trenches ({geo.oceanBasins.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {geo.oceanBasins.map((ob) => (
                    <div
                      key={ob.id}
                      className="px-3 py-2.5 rounded bg-[#081120] border border-slate-800 text-xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-white">{ob.name}</div>
                          <div className="text-[11px] font-mono-data text-sky-300">
                            Mean -{ob.meanDepthMeters.toLocaleString()}m · Max Trench -
                            {ob.maxTrenchDepthMeters.toLocaleString()}m
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Dominant Current: {ob.dominantCurrent}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onFlyToCoords(ob.centerCoords, 4.8);
                            onClose();
                          }}
                          className="px-2 py-1 rounded bg-[#13253e] border border-slate-700 text-sky-200 text-[11px] cursor-pointer"
                        >
                          Orbit
                        </button>
                      </div>
                      <div className="flex items-center gap-2 pt-1.5 border-t border-slate-800/80">
                        <button
                          type="button"
                          data-testid={`dive-reef-${ob.id}`}
                          onClick={() => {
                            onDiveUnderwater(ob.reefShelfCoords);
                            onClose();
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded text-[11px] font-semibold bg-emerald-300 text-[#04101f] hover:bg-emerald-200 cursor-pointer"
                        >
                          Dive Reef Shelf
                        </button>
                        <button
                          type="button"
                          data-testid={`dive-trench-${ob.id}`}
                          onClick={() => {
                            onDiveUnderwater(ob.trenchCoords);
                            onClose();
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded text-[11px] font-semibold bg-sky-300 text-[#04101f] hover:bg-sky-200 cursor-pointer"
                        >
                          Dive Abyssal Trench
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
