import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Hammer,
  Undo2,
  X,
} from 'lucide-react';
import type { SelectedRegionInfo } from '../types/game';
import type { HabitatSculptEdit, HabitatSculptToolId } from '../types/livingUniverse';
import type { ProceduralPlanetGenerator } from '../procedural/planetGenerator';
import { formatCoordinates } from '../procedural/planetGenerator';
import {
  HABITAT_SCULPT_TOOLS,
  HABITAT_SCULPT_TOOL_LIST,
  previewHabitatSculptImpact,
} from '../simulation/habitatSculpting';
import { ALL_FUNCTIONAL_SPECIES, evaluateHabitatSuitability } from '../simulation/ecosystemWeb';
import { SPECIES_GENETIC_SPECS } from '../simulation/geneticsEngine';

interface HabitatSculptBarProps {
  selectedRegion: SelectedRegionInfo | null;
  selectedTool: HabitatSculptToolId;
  edits: ReadonlyArray<HabitatSculptEdit>;
  generator: ProceduralPlanetGenerator;
  feedback: string | null;
  onSelectTool: (tool: HabitatSculptToolId) => void;
  onApplySculpt: (tool: HabitatSculptToolId) => void;
  onUndoSculpt: () => void;
  onClose: () => void;
}

export const HabitatSculptBar: React.FC<HabitatSculptBarProps> = ({
  selectedRegion,
  selectedTool,
  edits,
  generator,
  feedback,
  onSelectTool,
  onApplySculpt,
  onUndoSculpt,
  onClose,
}) => {
  const [confirmDestructive, setConfirmDestructive] = useState(false);

  const activeSpec = HABITAT_SCULPT_TOOLS[selectedTool] ?? HABITAT_SCULPT_TOOL_LIST[0];

  const impactPreview = useMemo(() => {
    if (!selectedRegion) return null;
    return previewHabitatSculptImpact({
      planet: generator,
      coords: selectedRegion.coords,
      tool: selectedTool,
      interventions: [],
      existingEdits: [...edits],
      speciesList: ALL_FUNCTIONAL_SPECIES,
      evaluateFn: evaluateHabitatSuitability,
    });
  }, [selectedTool, selectedRegion, generator, edits]);

  const topSpeciesImpacts = useMemo(() => {
    if (!impactPreview) return [];
    const sorted = [...impactPreview].sort(
      (a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.afterScore - a.afterScore,
    );
    return sorted.slice(0, 4);
  }, [impactPreview]);

  const handleApplyClick = () => {
    if (!selectedRegion || selectedTool === 'inspect_suitability') return;
    if (activeSpec.destructive && !confirmDestructive) {
      setConfirmDestructive(true);
      return;
    }
    setConfirmDestructive(false);
    onApplySculpt(selectedTool);
  };

  return (
    <div
      data-testid="habitat-sculpt-bar"
      className="pointer-events-auto w-full max-w-[960px] rounded-xl bg-[#091525]/96 border border-emerald-400/50 px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-2xl"
    >
      {/* Top Row: Title + Selected Tool Summary + Undo/Close */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Hammer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300 shrink-0" />
          <span className="font-display text-xs sm:text-sm font-semibold text-white whitespace-nowrap">
            Habitat Sculpt
          </span>
          <span className="text-[10px] sm:text-[11px] font-mono-data text-slate-300 truncate">
            {selectedRegion
              ? `${selectedRegion.regionLabel} (${formatCoordinates(selectedRegion.coords)})`
              : 'Tap any land or shoreline spot on Genesis'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={edits.length === 0}
            onClick={() => {
              setConfirmDestructive(false);
              onUndoSculpt();
            }}
            aria-label="Undo Last Habitat Sculpt"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] sm:text-xs font-medium text-slate-200 bg-[#122238] border border-slate-700 hover:border-sky-400/60 disabled:opacity-45 disabled:cursor-not-allowed min-h-[30px] sm:min-h-[34px] cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo ({edits.length})</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Habitat Sculpting Mode"
            className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable 11-Tool Strip */}
      <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto mv-scroll-x pb-0.5">
        {HABITAT_SCULPT_TOOL_LIST.map((tool) => {
          const active = tool.id === selectedTool;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => {
                onSelectTool(tool.id);
                setConfirmDestructive(false);
              }}
              className={`shrink-0 px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors min-h-[30px] sm:min-h-[34px] whitespace-nowrap cursor-pointer ${
                active
                  ? tool.destructive
                    ? 'bg-amber-400 text-[#091222] border-amber-300 font-semibold'
                    : 'bg-emerald-300 text-[#04101f] border-emerald-200 font-semibold'
                  : 'bg-[#0e1b30] text-slate-300 border-slate-700/80 hover:border-slate-500'
              }`}
            >
              {tool.label}
            </button>
          );
        })}
      </div>

      {/* Bottom Row: Live Ecological Suitability Preview + Action Button */}
      <div className="mt-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-[11px] text-slate-300 truncate">
            <span className="font-semibold text-white">{activeSpec.label}:</span>{' '}
            {activeSpec.description}
          </div>
          {impactPreview && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono-data">
              {topSpeciesImpacts.map((sp) => {
                const name = SPECIES_GENETIC_SPECS[sp.speciesId].speciesName;
                const deltaStr = sp.delta > 0 ? `+${sp.delta}` : `${sp.delta}`;
                const colorClass =
                  sp.delta > 0
                    ? 'text-emerald-300'
                    : sp.delta < 0
                      ? 'text-amber-300'
                      : 'text-slate-400';
                return (
                  <span key={sp.speciesId} className={colorClass}>
                    {name}: {sp.afterScore}% ({deltaStr})
                  </span>
                );
              })}
            </div>
          )}
          {feedback && (
            <div className="text-[11px] text-sky-300 truncate" role="status">
              {feedback}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {confirmDestructive && activeSpec.destructive && (
            <div className="inline-flex items-center gap-1 text-[11px] text-amber-300 mr-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Confirm edit?</span>
            </div>
          )}
          {selectedTool !== 'inspect_suitability' && (
            <button
              type="button"
              data-testid="apply-sculpt-btn"
              disabled={!selectedRegion}
              onClick={handleApplyClick}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                confirmDestructive
                  ? 'bg-amber-400 text-[#091222] hover:bg-amber-300'
                  : 'bg-emerald-300 text-[#04101f] hover:bg-emerald-200'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {confirmDestructive
                  ? `Confirm ${activeSpec.label}`
                  : `Apply ${activeSpec.label}`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
