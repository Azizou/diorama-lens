import { ArrowLeft, Compass, Download, Layers, RotateCcw } from 'lucide-react';
import type { InferenceBackend } from '../types/diorama';

export interface TopBarProps {
  title: string;
  backend: InferenceBackend;
  sideCount?: number;
  hasFocusObject?: boolean;
  onNewPhoto: () => void;
  onResetView: () => void;
  gyroSupported: boolean;
  gyroEnabled: boolean;
  onToggleGyro: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export function TopBar({
  title,
  backend,
  sideCount = 1,
  hasFocusObject = false,
  onNewPhoto,
  onResetView,
  gyroSupported,
  gyroEnabled,
  onToggleGyro,
  canInstallPwa,
  onInstallPwa,
}: TopBarProps) {
  const backendLabel =
    backend === 'webgpu' ? 'WebGPU' : backend === 'wasm' ? 'WASM' : 'Offline Preview';

  return (
    <header className="pointer-events-none fixed top-0 right-0 left-0 z-20 flex items-center justify-between gap-3 p-4">
      {/* Left: Back & Exhibit Title */}
      <div className="pointer-events-auto flex min-w-0 items-center gap-2.5">
        <button
          id="new-photo-btn"
          type="button"
          onClick={onNewPhoto}
          className="museum-panel inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-[#f2ece1] transition hover:border-[#c9a461]/50"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
          <span className="hidden sm:inline">New Photo</span>
        </button>

        <div className="museum-panel hidden items-center gap-2.5 rounded-full px-4 py-1.5 sm:flex">
          <Layers className="h-3.5 w-3.5 shrink-0 text-[#c9a461]" aria-hidden="true" />
          <span className="font-display max-w-[180px] truncate text-base font-semibold text-[#f5efe5]">
            {title}
          </span>
          {sideCount > 1 && (
            <>
              <span className="h-3.5 w-px bg-[#d6c198]/20" aria-hidden="true" />
              <span
                data-testid="side-count-badge"
                className="font-mono text-[10px] tracking-wider text-[#cfc4b0] uppercase"
              >
                {sideCount} Sides
              </span>
            </>
          )}
          {hasFocusObject && (
            <>
              <span className="h-3.5 w-px bg-[#d6c198]/20" aria-hidden="true" />
              <span
                data-testid="focus-object-badge"
                className="font-mono text-[10px] tracking-wider text-[#e5c88c] uppercase"
              >
                Focus Object
              </span>
            </>
          )}
          <span className="h-3.5 w-px bg-[#d6c198]/20" aria-hidden="true" />
          <span
            data-testid="backend-badge"
            className="font-mono text-[10px] tracking-wider text-[#d9ba7c] uppercase"
          >
            {backendLabel}
          </span>
        </div>
      </div>

      {/* Right: Camera & Install Actions */}
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          id="reset-view-btn"
          type="button"
          onClick={onResetView}
          title="Reset camera perspective"
          className="museum-panel inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-[#efe8dc] transition hover:border-[#c9a461]/50"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
          <span className="hidden md:inline">Reset View</span>
        </button>

        {gyroSupported && (
          <button
            id="topbar-gyro-btn"
            type="button"
            aria-pressed={gyroEnabled}
            onClick={onToggleGyro}
            className={`museum-panel inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition ${
              gyroEnabled
                ? 'border-[#c9a461] text-[#eed39d]'
                : 'text-[#efe8dc] hover:border-[#c9a461]/50'
            }`}
          >
            <Compass className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
            <span className="hidden md:inline">{gyroEnabled ? 'Tilt On' : 'Tilt'}</span>
          </button>
        )}

        {canInstallPwa && (
          <button
            id="install-pwa-viewer-btn"
            type="button"
            onClick={onInstallPwa}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#c9a461]/45 bg-[#c9a461]/16 px-3.5 py-2 text-xs font-medium text-[#eed39d] backdrop-blur-md transition hover:bg-[#c9a461]/25"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Install</span>
          </button>
        )}
      </div>
    </header>
  );
}
