import { AlertTriangle, Cpu, RefreshCw, Sparkles, X } from 'lucide-react';
import { type DepthProgress, SIDE_METADATA } from '../types/diorama';

export interface InferenceOverlayProps {
  progress: DepthProgress;
  previewImageUrl?: string;
  onRetry: () => void;
  onUseHeuristicFallback: () => void;
  onCancel: () => void;
}

export function InferenceOverlay({
  progress,
  previewImageUrl,
  onRetry,
  onUseHeuristicFallback,
  onCancel,
}: InferenceOverlayProps) {
  const isError = progress.stage === 'error';
  const clampedPercent = Math.max(0, Math.min(100, Math.round(progress.progress)));
  const isMultiSide = Boolean(progress.totalSides && progress.totalSides > 1);
  const activeSideLabel = progress.currentSide ? SIDE_METADATA[progress.currentSide].label : null;

  return (
    <div
      id="inference-overlay"
      data-testid="inference-overlay"
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d0c0a]/86 p-6 backdrop-blur-md"
    >
      <div className="museum-panel relative w-full max-w-md rounded-2xl p-6 sm:p-7">
        <button
          id="cancel-inference-btn"
          type="button"
          onClick={onCancel}
          aria-label="Cancel processing"
          className="absolute top-4 right-4 cursor-pointer rounded-lg p-1.5 text-[#9a9080] transition hover:bg-[#24201a] hover:text-[#f2ece1]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {previewImageUrl && (
          <div className="mb-5 overflow-hidden rounded-xl border border-[#d6c198]/15 bg-[#0e0c0a]">
            <img
              src={previewImageUrl}
              alt="Photograph being analyzed"
              className="h-36 w-full object-cover opacity-80"
            />
          </div>
        )}

        {isError ? (
          <div>
            <div className="flex items-center gap-2.5 text-amber-300">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-2xl font-semibold text-[#f5efe5]">
                Model Download Interrupted
              </h2>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-[#a89f90]">
              {progress.errorDetail ||
                'Could not fetch Depth Anything V2 weights from Hugging Face. Check your network connection or try the offline perceptual fallback.'}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                id="retry-inference-btn"
                type="button"
                onClick={onRetry}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#c9a461] px-4 py-2.5 text-sm font-semibold text-[#12100d] transition hover:bg-[#d8b676]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry AI Depth
              </button>
              <button
                id="fallback-heuristic-btn"
                type="button"
                onClick={onUseHeuristicFallback}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#d6c198]/24 bg-[#1c1915] px-4 py-2.5 text-sm font-medium text-[#efe8dc] transition hover:border-[#c9a461]/45"
              >
                <Sparkles className="h-4 w-4 text-[#c9a461]" aria-hidden="true" />
                Offline Preview
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold text-[#f5efe5]">
                {isMultiSide ? 'Sculpting Multi-Side Diorama' : 'Sculpting Depth Map'}
              </h2>
              {progress.backend && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#c9a461]/28 bg-[#c9a461]/10 px-2 py-0.5 font-mono text-[11px] font-medium text-[#dfc082] uppercase">
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  {progress.backend}
                </span>
              )}
            </div>

            {isMultiSide && activeSideLabel && (
              <p className="mt-1.5 font-mono text-[11px] text-[#d9ba7c]">
                Active Panel: {activeSideLabel} ({Math.min(progress.totalSides!, (progress.completedSides ?? 0) + 1)}/{progress.totalSides})
              </p>
            )}

            <p className="mt-2 text-sm text-[#ada393]">{progress.message}</p>

            {/* Precision Progress Bar */}
            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-mono text-[#8d8476]">
                  {progress.modelId ?? 'depth-anything/Depth-Anything-V2-Small-hf'}
                </span>
                <span className="font-mono font-semibold text-[#e1c386]">{clampedPercent}%</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={clampedPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 w-full overflow-hidden rounded-full bg-[#2a251f]"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#a88240] to-[#e4c68b] transition-all duration-300"
                  style={{ width: `${clampedPercent}%` }}
                />
              </div>
            </div>

            <p className="mt-4 text-[11px] leading-relaxed text-[#7e7669]">
              Model weights are cached locally in your browser via service worker for instant
              offline reuse.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
