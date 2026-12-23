import {
  Box,
  Camera,
  ChevronRight,
  Compass,
  Eye,
  Film,
  Orbit,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { GyroPermissionState } from '../hooks/useDeviceOrientation';
import {
  type DioramaSettings,
  type DioramaSide,
  type FrameStyleId,
  SIDE_METADATA,
} from '../types/diorama';
import { FRAME_STYLE_LIST } from '../utils/dioramaGeometry';

export interface ControlDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  settings: DioramaSettings;
  onUpdateSettings: (patch: Partial<DioramaSettings>) => void;
  onResetSettings: () => void;
  populatedSides?: DioramaSide[];
  onFocusSide?: (side: DioramaSide) => void;
  hasFocusObject?: boolean;
  gyroSupported: boolean;
  gyroRequiresPrompt: boolean;
  gyroPermissionState: GyroPermissionState;
  gyroEnabled: boolean;
  onToggleGyro: () => void;
  onRecalibrateGyro: () => void;
  onExportSnapshot: () => void;
  onExportVideo: () => void;
  isRecordingVideo: boolean;
  videoProgress: number;
}

export function ControlDrawer({
  open,
  onToggleOpen,
  settings,
  onUpdateSettings,
  onResetSettings,
  populatedSides = [],
  onFocusSide,
  hasFocusObject = false,
  gyroSupported,
  gyroRequiresPrompt,
  gyroPermissionState,
  gyroEnabled,
  onToggleGyro,
  onRecalibrateGyro,
  onExportSnapshot,
  onExportVideo,
  isRecordingVideo,
  videoProgress,
}: ControlDrawerProps) {
  const handleFrameChange = (frameStyle: FrameStyleId) => {
    onUpdateSettings({ frameStyle });
  };

  return (
    <aside
      id="control-drawer-container"
      aria-label="Diorama customization controls"
      className={`fixed right-4 bottom-4 z-30 flex flex-col items-end transition-all duration-300 sm:top-20 sm:bottom-6 ${
        open ? 'left-4 sm:left-auto sm:w-[332px]' : 'w-auto'
      }`}
    >
      {!open ? (
        <button
          id="open-drawer-btn"
          type="button"
          onClick={onToggleOpen}
          aria-expanded={false}
          aria-controls="control-drawer-panel"
          className="museum-panel inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-[#f2ece1] transition hover:border-[#c9a461]/50"
        >
          <SlidersHorizontal className="h-4 w-4 text-[#c9a461]" aria-hidden="true" />
          Curate &amp; Export
        </button>
      ) : (
        <div
          id="control-drawer-panel"
          data-testid="control-drawer-panel"
          className="museum-panel flex max-h-[72vh] w-full flex-col overflow-hidden rounded-2xl sm:max-h-full"
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-[#d6c198]/12 px-4 py-3.5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#c9a461]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-[#f5efe5]">
                Curatorial Controls
              </h2>
            </div>

            <div className="flex items-center gap-1">
              <button
                id="reset-controls-btn"
                type="button"
                onClick={onResetSettings}
                title="Reset all sliders to museum defaults"
                aria-label="Reset controls"
                className="cursor-pointer rounded-lg p-1.5 text-[#9c9282] transition hover:bg-[#24201a] hover:text-[#f2ece1]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                id="collapse-drawer-btn"
                type="button"
                onClick={onToggleOpen}
                aria-expanded={true}
                aria-controls="control-drawer-panel"
                aria-label="Collapse control drawer"
                className="cursor-pointer rounded-lg p-1.5 text-[#9c9282] transition hover:bg-[#24201a] hover:text-[#f2ece1]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="museum-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain touch-pan-y px-4 py-4">
            {/* Multi-Side Quick Camera Perspectives */}
            {populatedSides.length > 1 && onFocusSide && (
              <div className="rounded-xl border border-[#d6c198]/14 bg-[#14120f] p-3">
                <span className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-[#b4a792] uppercase">
                  <Box className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
                  Inspect Box Sides ({populatedSides.length})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {populatedSides.map((side) => (
                    <button
                      key={side}
                      id={`focus-side-${side}-btn`}
                      type="button"
                      onClick={() => onFocusSide(side)}
                      className="cursor-pointer rounded-md border border-[#d6c198]/20 bg-[#1c1915] px-2.5 py-1 text-xs font-medium text-[#e9e1d3] transition hover:border-[#c9a461] hover:text-[#edd29d]"
                    >
                      {SIDE_METADATA[side].shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Focus Object Foreground Staging */}
            {hasFocusObject && (
              <div
                data-testid="focus-staging-controls"
                className="space-y-3 rounded-xl border border-[#c9a461]/24 bg-[#15130f] p-3"
              >
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-[#d9bc80] uppercase">
                  <Scissors className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
                  Focus Object Staging
                </span>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <label htmlFor="focus-scale-slider" className="text-[#d9d0c1]">
                      Object Scale
                    </label>
                    <span className="font-mono text-[#dfc082]">
                      {Math.round(settings.focusScale * 100)}%
                    </span>
                  </div>
                  <input
                    id="focus-scale-slider"
                    type="range"
                    min={0.3}
                    max={1.15}
                    step={0.02}
                    value={settings.focusScale}
                    onChange={(e) => onUpdateSettings({ focusScale: parseFloat(e.target.value) })}
                    className="museum-slider"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <label htmlFor="focus-depth-slider" className="text-[#d9d0c1]">
                      Forward Pop (Stage Z)
                    </label>
                    <span className="font-mono text-[#dfc082]">
                      {Math.round(settings.focusStageDepth * 100)}%
                    </span>
                  </div>
                  <input
                    id="focus-depth-slider"
                    type="range"
                    min={0.1}
                    max={0.88}
                    step={0.02}
                    value={settings.focusStageDepth}
                    onChange={(e) =>
                      onUpdateSettings({ focusStageDepth: parseFloat(e.target.value) })
                    }
                    className="museum-slider"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px]">
                      <label htmlFor="focus-offset-x-slider" className="text-[#bfb5a4]">
                        Shift X
                      </label>
                      <span className="font-mono text-[#dfc082]">
                        {Math.round(settings.focusOffsetX * 100)}%
                      </span>
                    </div>
                    <input
                      id="focus-offset-x-slider"
                      type="range"
                      min={-0.85}
                      max={0.85}
                      step={0.02}
                      value={settings.focusOffsetX}
                      onChange={(e) =>
                        onUpdateSettings({ focusOffsetX: parseFloat(e.target.value) })
                      }
                      className="museum-slider"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px]">
                      <label htmlFor="focus-offset-y-slider" className="text-[#bfb5a4]">
                        Shift Y
                      </label>
                      <span className="font-mono text-[#dfc082]">
                        {Math.round(settings.focusOffsetY * 100)}%
                      </span>
                    </div>
                    <input
                      id="focus-offset-y-slider"
                      type="range"
                      min={-0.65}
                      max={0.65}
                      step={0.02}
                      value={settings.focusOffsetY}
                      onChange={(e) =>
                        onUpdateSettings({ focusOffsetY: parseFloat(e.target.value) })
                      }
                      className="museum-slider"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Depth Intensity */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="depth-intensity-slider"
                  className="text-xs font-medium tracking-wide text-[#d9d0c1]"
                >
                  Depth Relief Intensity
                </label>
                <span className="font-mono text-xs text-[#dfc082]">
                  {Math.round(settings.depthIntensity * 100)}%
                </span>
              </div>
              <input
                id="depth-intensity-slider"
                type="range"
                min={0}
                max={1.2}
                step={0.02}
                value={settings.depthIntensity}
                onChange={(e) => onUpdateSettings({ depthIntensity: parseFloat(e.target.value) })}
                className="museum-slider"
              />
            </div>

            {/* Lighting Warmth */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="lighting-warmth-slider"
                  className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-[#d9d0c1]"
                >
                  <Sun className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
                  Spotlight Warmth
                </label>
                <span className="font-mono text-xs text-[#dfc082]">{settings.lightingWarmth}K</span>
              </div>
              <input
                id="lighting-warmth-slider"
                type="range"
                min={2700}
                max={6000}
                step={50}
                value={settings.lightingWarmth}
                onChange={(e) => onUpdateSettings({ lightingWarmth: parseInt(e.target.value, 10) })}
                className="museum-slider warmth-track"
              />
              <div className="mt-1 flex justify-between text-[10px] text-[#7c7467]">
                <span>2700K Tungsten</span>
                <span>6000K Daylight</span>
              </div>
            </div>

            {/* Glass Reflection Opacity */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="glass-reflection-slider"
                  className="text-xs font-medium tracking-wide text-[#d9d0c1]"
                >
                  Glass Reflection Opacity
                </label>
                <span className="font-mono text-xs text-[#dfc082]">
                  {Math.round(settings.glassReflection * 100)}%
                </span>
              </div>
              <input
                id="glass-reflection-slider"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.glassReflection}
                onChange={(e) => onUpdateSettings({ glassReflection: parseFloat(e.target.value) })}
                className="museum-slider"
              />
            </div>

            {/* Backdrop Curvature */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="backdrop-curvature-slider"
                  className="text-xs font-medium tracking-wide text-[#d9d0c1]"
                >
                  Cyclorama Curvature
                </label>
                <span className="font-mono text-xs text-[#dfc082]">
                  {Math.round((settings.backdropCurvature / 0.45) * 100)}%
                </span>
              </div>
              <input
                id="backdrop-curvature-slider"
                type="range"
                min={0}
                max={0.45}
                step={0.01}
                value={settings.backdropCurvature}
                onChange={(e) =>
                  onUpdateSettings({ backdropCurvature: parseFloat(e.target.value) })
                }
                className="museum-slider"
              />
            </div>

            {/* Frame Style Selector */}
            <div>
              <span className="mb-2.5 block text-xs font-medium tracking-wide text-[#d9d0c1]">
                Display Case Frame
              </span>
              <div className="grid grid-cols-2 gap-2">
                {FRAME_STYLE_LIST.map((style) => {
                  const selected = settings.frameStyle === style.id;
                  return (
                    <button
                      key={style.id}
                      id={`frame-style-${style.id}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleFrameChange(style.id)}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                        selected
                          ? 'border-[#c9a461] bg-[#c9a461]/12 text-[#f7f2e8]'
                          : 'border-[#d6c198]/14 bg-[#14120f] text-[#b4aa9a] hover:border-[#d6c198]/30'
                      }`}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-full border border-white/15 shadow-inner"
                        style={{ backgroundColor: style.swatchHex }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 truncate text-xs font-medium">{style.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Camera & Inspection Modes */}
            <div className="space-y-2 border-t border-[#d6c198]/12 pt-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="toggle-auto-parallax-btn"
                  type="button"
                  aria-pressed={settings.autoParallax}
                  onClick={() => onUpdateSettings({ autoParallax: !settings.autoParallax })}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    settings.autoParallax
                      ? 'border-[#c9a461] bg-[#c9a461]/14 text-[#edd29d]'
                      : 'border-[#d6c198]/16 bg-[#151310] text-[#b5ab9b] hover:border-[#d6c198]/30'
                  }`}
                >
                  <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
                  Auto-Orbit
                </button>

                <button
                  id="toggle-depth-preview-btn"
                  type="button"
                  aria-pressed={settings.showDepthMap}
                  onClick={() => onUpdateSettings({ showDepthMap: !settings.showDepthMap })}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    settings.showDepthMap
                      ? 'border-[#c9a461] bg-[#c9a461]/14 text-[#edd29d]'
                      : 'border-[#d6c198]/16 bg-[#151310] text-[#b5ab9b] hover:border-[#d6c198]/30'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Depth Map
                </button>
              </div>

              {/* Mobile Gyroscope Control with iOS Permission Prompt Support */}
              {gyroSupported && (
                <div className="flex items-center gap-2">
                  <button
                    id="drawer-gyro-btn"
                    type="button"
                    aria-pressed={gyroEnabled}
                    onClick={onToggleGyro}
                    className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      gyroEnabled
                        ? 'border-[#c9a461] bg-[#c9a461]/16 text-[#edd29d]'
                        : 'border-[#d6c198]/16 bg-[#151310] text-[#c7beae] hover:border-[#c9a461]/40'
                    }`}
                  >
                    <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                    {gyroEnabled
                      ? 'Gyroscope Active'
                      : gyroRequiresPrompt && gyroPermissionState === 'prompt'
                        ? 'Allow iOS Motion Tilt'
                        : 'Enable Tilt Parallax'}
                  </button>
                  {gyroEnabled && (
                    <button
                      id="recalibrate-gyro-btn"
                      type="button"
                      onClick={onRecalibrateGyro}
                      className="cursor-pointer rounded-lg border border-[#d6c198]/18 bg-[#181511] px-2.5 py-2 text-xs text-[#cfc6b6] transition hover:border-[#c9a461]/40"
                    >
                      Center
                    </button>
                  )}
                </div>
              )}

              {gyroPermissionState === 'denied' && (
                <p className="text-[11px] text-amber-300/90">
                  Motion sensor permission was declined. Enable motion access in browser settings to
                  use tilt parallax.
                </p>
              )}
            </div>

            {/* Export Actions */}
            <div className="space-y-2 border-t border-[#d6c198]/12 pt-4">
              <span className="block text-[11px] font-semibold tracking-[0.14em] text-[#8f8678] uppercase">
                Archival Export
              </span>
              <div className="grid grid-cols-1 gap-2">
                <button
                  id="export-snapshot-btn"
                  type="button"
                  onClick={onExportSnapshot}
                  disabled={isRecordingVideo}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#d6c198]/22 bg-[#1c1915] px-3.5 py-2.5 text-xs font-semibold text-[#f3ede2] transition hover:border-[#c9a461]/50 hover:bg-[#24201a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Camera className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
                  Export High-Res Snapshot (PNG)
                </button>

                <button
                  id="export-video-btn"
                  type="button"
                  onClick={onExportVideo}
                  disabled={isRecordingVideo}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#c9a461] px-3.5 py-2.5 text-xs font-semibold text-[#12100d] transition hover:bg-[#d8b676] disabled:cursor-not-allowed disabled:opacity-75"
                >
                  {isRecordingVideo ? (
                    <>
                      <Sparkles className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                      Recording Loop · {videoProgress}%
                    </>
                  ) : (
                    <>
                      <Film className="h-3.5 w-3.5" aria-hidden="true" />
                      Export Looping Parallax Video
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
