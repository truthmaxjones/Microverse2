import React, { useState } from 'react';
import { BookOpen, Compass, MapPin, X } from 'lucide-react';
import type { DiscoverableFeature, DiscoveryCategory, DiscoveryRecord } from '../types/game';
import {
  biomeDisplayName,
  categoryDisplayName,
  formatCoordinates,
} from '../procedural/planetGenerator';

interface DiscoveryJournalProps {
  discoveries: DiscoveryRecord[];
  allFeatures: DiscoverableFeature[];
  seed: string;
  onLocateDiscovery: (record: DiscoveryRecord) => void;
  onLocateUnchartedSignal: (feature: DiscoverableFeature) => void;
  onClose: () => void;
}

const CATEGORY_TABS: ReadonlyArray<{ id: 'all' | DiscoveryCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'geological', label: 'Geological' },
  { id: 'proto_habitat', label: 'Proto-Habitat' },
  { id: 'coastline', label: 'Coastline' },
  { id: 'mineral_region', label: 'Mineral' },
  { id: 'ancient_structure', label: 'Ancient' },
];

export const DiscoveryJournal: React.FC<DiscoveryJournalProps> = ({
  discoveries,
  allFeatures,
  seed,
  onLocateDiscovery,
  onLocateUnchartedSignal,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | DiscoveryCategory>('all');
  const discoveredByFeatureId = new Map(discoveries.map((d) => [d.featureId, d]));

  const filteredDiscoveries =
    filter === 'all' ? discoveries : discoveries.filter((d) => d.category === filter);

  const unchartedFeatures = allFeatures.filter(
    (f) => !discoveredByFeatureId.has(f.id) && (filter === 'all' || f.category === filter),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Genesis Discovery Journal"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-[#02050c]/82"
    >
      <div className="w-full max-w-4xl max-h-[88vh] rounded-xl bg-[#0a1324] border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <BookOpen className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-white truncate">
                Genesis Discovery Journal
              </h2>
              <div className="text-xs text-slate-400 font-mono-data">
                {discoveries.length} of {allFeatures.length} features cataloged · Seed {seed}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Discovery Journal"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-5 py-3 border-b border-slate-800/80 flex items-center gap-1.5 overflow-x-auto mv-scroll">
          {CATEGORY_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors min-h-[34px] cursor-pointer ${
                  active
                    ? 'bg-[#1a3354] text-white border border-sky-400/60'
                    : 'bg-[#0f1a2d] text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto mv-scroll p-5 space-y-6">
          {/* Discovered Records */}
          <section aria-label="Cataloged Discoveries">
            <h3 className="text-xs font-semibold text-slate-300 tracking-wide mb-3">
              Cataloged Records ({filteredDiscoveries.length})
            </h3>

            {filteredDiscoveries.length === 0 ? (
              <div className="rounded-lg border border-slate-800 bg-[#0d182b] p-5 text-sm text-slate-400">
                No discoveries logged in this category yet. Select a golden anomaly beacon on Genesis and complete an orbital scan to record it here.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredDiscoveries.map((rec) => (
                  <article
                    key={rec.id}
                    className="rounded-lg bg-[#0e1a2f] border border-slate-700/75 p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-emerald-300 font-medium">
                            {categoryDisplayName(rec.category)} · {rec.rarity}
                          </div>
                          <h4 className="font-display text-base font-semibold text-white mt-0.5">
                            {rec.name}
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => onLocateDiscovery(rec)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-sky-200 bg-[#142a47] border border-sky-500/45 hover:border-sky-300 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5" />
                          <span>Locate</span>
                        </button>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-mono-data">
                        <span>{formatCoordinates(rec.coords)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{biomeDisplayName(rec.biome)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {rec.elevationMeters >= 0 ? '+' : ''}
                          {rec.elevationMeters}m
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                        {rec.fieldNotes}
                      </p>

                      <div className="mt-2.5 pt-2.5 border-t border-slate-800/90 text-xs text-slate-400">
                        <span className="text-sky-300 font-medium">Future Biosphere Potential: </span>
                        {rec.futureEcologyNote}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-data text-slate-500 pt-1">
                      <span>Record {rec.id}</span>
                      <span>
                        Habitability {rec.habitabilityIndex}/100 · Minerals {rec.mineralIndex}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Uncharted Signals (Honest Orbital Signatures remaining to scan) */}
          {unchartedFeatures.length > 0 && (
            <section aria-label="Uncharted Orbital Signals">
              <h3 className="text-xs font-semibold text-slate-400 tracking-wide mb-3">
                Uncharted Orbital Signatures ({unchartedFeatures.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {unchartedFeatures.map((feat) => (
                  <div
                    key={feat.id}
                    className="rounded-lg bg-[#0b1526] border border-slate-800/90 px-3.5 py-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-amber-200/90 truncate">
                        Unidentified {categoryDisplayName(feat.category)}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-data mt-0.5">
                        {formatCoordinates(feat.coords)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLocateUnchartedSignal(feat)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-amber-200 bg-[#1f2119] border border-amber-400/40 hover:border-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Track</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
