import React from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

interface OrientationOverlayProps {
  onRequestFullscreenLandscape: () => void;
  onDismiss: () => void;
}

export const OrientationOverlay: React.FC<OrientationOverlayProps> = ({
  onRequestFullscreenLandscape,
  onDismiss,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Landscape Fullscreen Recommended"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040813]/95 p-5"
    >
      <div className="w-full max-w-sm rounded-xl bg-[#0a1527] border border-slate-700/80 p-6 text-center shadow-2xl space-y-4">
        <div className="mx-auto flex items-center justify-center w-14 h-14 rounded-xl bg-[#122640] border border-sky-400/40 text-sky-300">
          <Smartphone className="w-7 h-7 rotate-90" />
        </div>

        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Landscape Fullscreen Mode
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            MICROVERSE: Living Worlds is built for edge-to-edge landscape exploration. Rotate your device or tap below to launch fullscreen landscape.
          </p>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            onClick={onRequestFullscreenLandscape}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold text-[#04101f] bg-[#7dd3fc] hover:bg-[#bae6fd] min-h-[44px] cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>Enter Fullscreen Landscape</span>
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="w-full px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 min-h-[38px] cursor-pointer"
          >
            Continue in Portrait
          </button>
        </div>
      </div>
    </div>
  );
};
