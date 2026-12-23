import {
  Box,
  Camera,
  Download,
  ImagePlus,
  Layers,
  Plus,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import {
  DIORAMA_SIDES,
  type DioramaSide,
  type FocusObjectJobInput,
  type MultiSideSamplePreset,
  type SamplePhoto,
  SIDE_METADATA,
  type SideImageInput,
} from '../types/diorama';
import {
  assignFilesToSides,
  reassignEntrySide,
  type StagedSideEntry,
} from '../utils/sideAssignment';
import { FocusObjectBuilder } from './FocusObjectBuilder';

export interface UploadStageProps {
  samples: SamplePhoto[];
  multiSidePreset?: MultiSideSamplePreset;
  onFileSelected: (file: File) => void;
  onMultiSideGenerate?: (inputs: SideImageInput[], title: string) => void;
  onFocusObjectGenerate?: (job: FocusObjectJobInput) => void;
  onSampleSelected: (sample: SamplePhoto) => void;
  onMultiSidePresetSelected?: (preset: MultiSideSamplePreset) => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
}

type UploadMode = 'single' | 'multi' | 'focus';

export function UploadStage({
  samples,
  multiSidePreset,
  onFileSelected,
  onMultiSideGenerate,
  onFocusObjectGenerate,
  onSampleSelected,
  onMultiSidePresetSelected,
  canInstallPwa = false,
  onInstallPwa,
}: UploadStageProps) {
  const [mode, setMode] = useState<UploadMode>('single');
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [stagedSides, setStagedSides] = useState<Partial<Record<DioramaSide, StagedSideEntry>>>({});
  const [exhibitTitle, setExhibitTitle] = useState('');
  const [activeTargetSide, setActiveTargetSide] = useState<DioramaSide | undefined>(undefined);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const sideFileInputRef = useRef<HTMLInputElement | null>(null);
  const stagedRef = useRef(stagedSides);

  useEffect(() => {
    stagedRef.current = stagedSides;
  }, [stagedSides]);

  // Clean up preview blob URLs on unmount
  useEffect(() => {
    return () => {
      for (const entry of Object.values(stagedRef.current)) {
        if (entry?.previewUrl) {
          URL.revokeObjectURL(entry.previewUrl);
        }
      }
    };
  }, []);

  const assignedEntries = DIORAMA_SIDES.map((s) => stagedSides[s]).filter(
    (entry): entry is StagedSideEntry => Boolean(entry),
  );

  const stageIncomingFiles = (incoming: File[], preferredSide?: DioramaSide) => {
    if (incoming.length === 0) return;

    const imageFiles = incoming.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setValidationError('Please select photograph files (JPEG, PNG, WebP, or AVIF).');
      return;
    }

    setValidationError(null);

    // Single-photo mode with a single file launches immediately for zero friction
    if (mode === 'single' && !preferredSide && imageFiles.length === 1) {
      onFileSelected(imageFiles[0]);
      return;
    }

    // Multiple files dropped/picked or already in Multi-Side mode stages them with side selectors
    setMode('multi');
    setStagedSides((prev) => assignFilesToSides(prev, imageFiles, preferredSide));
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    stageIncomingFiles(files);
    event.target.value = '';
  };

  const handleSideFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    stageIncomingFiles(files, activeTargetSide);
    setActiveTargetSide(undefined);
    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const files = event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    stageIncomingFiles(files);
  };

  const handleSlotPick = (side: DioramaSide) => {
    setActiveTargetSide(side);
    sideFileInputRef.current?.click();
  };

  const handleRemoveSide = (side: DioramaSide) => {
    setStagedSides((prev) => {
      const target = prev[side];
      if (!target) return prev;
      URL.revokeObjectURL(target.previewUrl);
      const next = { ...prev };
      delete next[side];
      return next;
    });
  };

  const handleClearAllSides = () => {
    for (const entry of Object.values(stagedSides)) {
      if (entry?.previewUrl) {
        URL.revokeObjectURL(entry.previewUrl);
      }
    }
    setStagedSides({});
    setExhibitTitle('');
  };

  const handleChangeEntrySide = (fromSide: DioramaSide, toSide: DioramaSide) => {
    setStagedSides((prev) => reassignEntrySide(prev, fromSide, toSide));
  };

  const handleGenerateMultiSide = () => {
    if (assignedEntries.length === 0) return;

    const inputs: SideImageInput[] = assignedEntries.map((entry) => ({
      side: entry.side,
      source: entry.file,
      title: entry.title,
      previewUrl: entry.previewUrl,
    }));

    const resolvedTitle =
      exhibitTitle.trim() ||
      stagedSides.back?.title ||
      (assignedEntries.length > 1
        ? `Multi-Side Exhibit (${assignedEntries.length} Sides)`
        : assignedEntries[0].title);

    if (onMultiSideGenerate) {
      onMultiSideGenerate(inputs, resolvedTitle);
    } else if (assignedEntries.length === 1) {
      onFileSelected(assignedEntries[0].file);
    }
  };

  return (
    <div className="gallery-backdrop relative flex min-h-full w-full flex-col">
      {/* Top quiet header */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 pt-7 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c9a461]/30 bg-[#1c1814] shadow-inner">
            <Layers className="h-4.5 w-4.5 text-[#c9a461]" aria-hidden="true" />
          </div>
          <div>
            <span className="font-display block text-xl leading-none font-semibold tracking-wide text-[#f4efe6]">
              DioramaLens
            </span>
            <span className="mt-0.5 block text-[11px] tracking-[0.18em] text-[#9b9181] uppercase">
              Shadowbox Studio
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-xs text-[#9b9181] sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-[#c9a461]" aria-hidden="true" />
            On-device AI · Private
          </span>
          {canInstallPwa && onInstallPwa && (
            <button
              id="install-pwa-landing-btn"
              type="button"
              onClick={onInstallPwa}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#c9a461]/35 bg-[#c9a461]/10 px-3.5 py-1.5 text-xs font-medium text-[#e6c98e] transition hover:bg-[#c9a461]/20"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Install App
            </button>
          )}
        </div>
      </header>

      {/* Main Studio Entrance */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-start px-6 pt-5 pb-14 sm:pt-8 sm:pb-16">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-[#f6f1e8] sm:text-5xl md:text-[3.3rem]">
            Frame any photograph in sculptural museum depth.
          </h1>
          <p className="mx-auto mt-3.5 max-w-xl text-sm leading-relaxed text-[#a89f90] sm:text-base">
            Upload a single photograph or combine multiple perspectives—Back, Left, Right, Floor,
            and Ceiling—to construct a full 3D shadowbox diorama in your browser.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="mx-auto mt-6 inline-flex flex-wrap justify-center rounded-full border border-[#d6c198]/18 bg-[#14120f] p-1">
          <button
            id="mode-single-btn"
            type="button"
            aria-pressed={mode === 'single'}
            onClick={() => setMode('single')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              mode === 'single'
                ? 'bg-[#c9a461] text-[#12100d] shadow-sm'
                : 'text-[#afa595] hover:text-[#f2ece1]'
            }`}
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            Single Photo
          </button>
          <button
            id="mode-multi-btn"
            type="button"
            aria-pressed={mode === 'multi'}
            onClick={() => setMode('multi')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              mode === 'multi'
                ? 'bg-[#c9a461] text-[#12100d] shadow-sm'
                : 'text-[#afa595] hover:text-[#f2ece1]'
            }`}
          >
            <Box className="h-3.5 w-3.5" aria-hidden="true" />
            Multi-Side Diorama
            {assignedEntries.length > 0 && (
              <span
                className={`ml-0.5 rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                  mode === 'multi'
                    ? 'bg-[#12100d]/20 text-[#12100d]'
                    : 'bg-[#c9a461]/20 text-[#dfc082]'
                }`}
              >
                {assignedEntries.length}
              </span>
            )}
          </button>
          <button
            id="mode-focus-btn"
            type="button"
            aria-pressed={mode === 'focus'}
            onClick={() => setMode('focus')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              mode === 'focus'
                ? 'bg-[#c9a461] text-[#12100d] shadow-sm'
                : 'text-[#afa595] hover:text-[#f2ece1]'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
            Focus Object
          </button>
        </div>

        {/* Upload Workspace */}
        <section
          aria-label="Upload photograph"
          className={`mx-auto mt-5 w-full ${mode === 'single' ? 'max-w-2xl' : 'max-w-4xl'}`}
        >
          <div
            id="upload-dropzone"
            data-testid="upload-dropzone"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`museum-panel relative rounded-2xl p-5 transition-all duration-200 sm:p-7 ${
              isDragging
                ? 'border-[#c9a461] bg-[#211d17] ring-1 ring-[#c9a461]/50'
                : 'hover:border-[#d6c198]/30'
            }`}
          >
            {mode === 'focus' ? (
              <FocusObjectBuilder
                samples={samples}
                onGenerate={(job) => onFocusObjectGenerate?.(job)}
                onValidationError={setValidationError}
              />
            ) : mode === 'single' ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#d6c198]/22 bg-[#110f0d]/70 px-6 py-8 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#c9a461]/25 bg-[#1b1712] text-[#c9a461]">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </div>

                <p className="mt-4 text-base font-medium text-[#f2ece1]">
                  {isDragging
                    ? 'Release to frame your photograph'
                    : 'Drop one or multiple photographs here to begin'}
                </p>
                <p className="mt-1.5 text-xs text-[#948b7c]">
                  Drop 1 photo for instant relief, or drop multiple views to map each shadowbox side
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    id="choose-photo-btn"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#c9a461] px-5 py-2.5 text-sm font-semibold text-[#12100d] shadow-md transition hover:bg-[#d8b676] active:scale-[0.99]"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    Choose Photograph
                  </button>

                  <button
                    id="capture-camera-btn"
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#d6c198]/24 bg-[#1c1915] px-4 py-2.5 text-sm font-medium text-[#efe8dc] transition hover:border-[#c9a461]/50 hover:bg-[#24201a]"
                  >
                    <Camera className="h-4 w-4 text-[#c9a461]" aria-hidden="true" />
                    Use Camera
                  </button>
                </div>
              </div>
            ) : (
              <div data-testid="multi-side-builder" className="space-y-5">
                {/* Multi-side header & bulk upload bar */}
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-dashed border-[#d6c198]/22 bg-[#110f0d]/70 p-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-[#f3ede2]">
                      {isDragging
                        ? 'Release photographs to assign shadowbox sides'
                        : 'Assign photographs to each shadowbox side'}
                    </p>
                    <p className="mt-0.5 text-xs text-[#948b7c]">
                      Upload up to 5 views (Back, Left, Right, Floor, Ceiling) and choose which
                      side each photo belongs to.
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      id="multi-add-photos-btn"
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#c9a461]/40 bg-[#c9a461]/12 px-3.5 py-2 text-xs font-semibold text-[#ecd099] transition hover:bg-[#c9a461]/22"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Multiple Photos
                    </button>
                    {assignedEntries.length > 0 && (
                      <button
                        id="clear-all-sides-btn"
                        type="button"
                        onClick={handleClearAllSides}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#d6c198]/18 bg-[#181512] px-3 py-2 text-xs text-[#b5ab9b] transition hover:border-amber-500/40 hover:text-amber-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* 5-Side Shadowbox Slot Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {DIORAMA_SIDES.map((side) => {
                    const meta = SIDE_METADATA[side];
                    const entry = stagedSides[side];

                    return (
                      <div
                        key={side}
                        data-testid={`side-slot-${side}`}
                        className={`flex flex-col overflow-hidden rounded-xl border transition ${
                          entry
                            ? 'border-[#c9a461]/45 bg-[#191612]'
                            : 'border-[#d6c198]/16 bg-[#13110e] hover:border-[#d6c198]/32'
                        }`}
                      >
                        {entry ? (
                          <>
                            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0e0c0a]">
                              <img
                                src={entry.previewUrl}
                                alt={`${meta.label}: ${entry.title}`}
                                className="h-full w-full object-cover"
                              />
                              <button
                                id={`remove-side-${side}`}
                                type="button"
                                onClick={() => handleRemoveSide(side)}
                                aria-label={`Remove ${meta.label} photograph`}
                                className="absolute top-1.5 right-1.5 cursor-pointer rounded-full bg-[#0d0c0a]/80 p-1 text-[#e8e0d2] transition hover:bg-amber-950 hover:text-amber-200"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <span className="absolute bottom-1.5 left-1.5 rounded bg-[#0d0c0a]/80 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#e2c488] uppercase">
                                {meta.shortLabel}
                              </span>
                            </div>

                            <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                              <p className="truncate text-xs font-medium text-[#efe8dc]" title={entry.title}>
                                {entry.title}
                              </p>

                              <div>
                                <label
                                  htmlFor={`side-select-${side}`}
                                  className="mb-1 block text-[10px] tracking-wider text-[#8f8678] uppercase"
                                >
                                  Assigned Side
                                </label>
                                <select
                                  id={`side-select-${side}`}
                                  aria-label={`Assigned side for ${entry.title}`}
                                  value={entry.side}
                                  onChange={(e) =>
                                    handleChangeEntrySide(side, e.target.value as DioramaSide)
                                  }
                                  className="w-full cursor-pointer rounded-md border border-[#d6c198]/22 bg-[#110f0d] px-2 py-1 text-xs text-[#f2ece1] focus:border-[#c9a461] focus:outline-none"
                                >
                                  {DIORAMA_SIDES.map((optionSide) => (
                                    <option key={optionSide} value={optionSide}>
                                      {SIDE_METADATA[optionSide].label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </>
                        ) : (
                          <button
                            id={`add-side-${side}`}
                            type="button"
                            onClick={() => handleSlotPick(side)}
                            className="flex h-full min-h-[156px] w-full cursor-pointer flex-col items-center justify-center gap-2 p-3 text-center transition hover:bg-[#1a1713]"
                          >
                            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-[#c9a461]/35 bg-[#1b1712] text-[#c9a461]">
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </div>
                            <div>
                              <span className="block text-xs font-semibold text-[#ece5d8]">
                                {meta.label}
                              </span>
                              <span className="mt-0.5 block text-[10px] leading-snug text-[#8b8274]">
                                {meta.description}
                              </span>
                            </div>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Title & Generate CTA */}
                <div className="flex flex-col items-stretch justify-between gap-3 border-t border-[#d6c198]/12 pt-4 sm:flex-row sm:items-center">
                  <div className="flex-1">
                    <label htmlFor="exhibit-title-input" className="sr-only">
                      Diorama exhibit title
                    </label>
                    <input
                      id="exhibit-title-input"
                      type="text"
                      value={exhibitTitle}
                      onChange={(e) => setExhibitTitle(e.target.value)}
                      placeholder="Exhibit title (optional, e.g. Alpine Courtyard)"
                      className="w-full rounded-lg border border-[#d6c198]/18 bg-[#12100d] px-3.5 py-2 text-xs text-[#f2ece1] placeholder-[#7a7265] focus:border-[#c9a461] focus:outline-none"
                    />
                  </div>

                  <button
                    id="generate-multi-side-btn"
                    type="button"
                    disabled={assignedEntries.length === 0}
                    onClick={handleGenerateMultiSide}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#c9a461] px-5 py-2.5 text-sm font-semibold text-[#12100d] shadow-md transition hover:bg-[#d8b676] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    {assignedEntries.length > 0
                      ? `Generate Diorama (${assignedEntries.length} ${assignedEntries.length === 1 ? 'Side' : 'Sides'})`
                      : 'Add Photos to Generate'}
                  </button>
                </div>
              </div>
            )}

            {/* Shared hidden file inputs */}
            <input
              ref={fileInputRef}
              id="photo-file-input"
              data-testid="photo-file-input"
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Choose photograph from device"
            />

            <input
              ref={sideFileInputRef}
              id="side-photo-file-input"
              data-testid="side-photo-file-input"
              type="file"
              accept="image/*"
              onChange={handleSideFileChange}
              className="sr-only"
              aria-label="Choose photograph for selected diorama side"
            />

            <input
              ref={cameraInputRef}
              id="camera-file-input"
              data-testid="camera-file-input"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Capture photograph with camera"
            />

            {validationError && (
              <p
                role="alert"
                className="mt-4 rounded-md border border-amber-500/30 bg-amber-950/40 px-3 py-1.5 text-center text-xs text-amber-200"
              >
                {validationError}
              </p>
            )}
          </div>
        </section>

        {/* Curated Archival Plates */}
        <section aria-label="Curated sample photographs" className="mx-auto mt-9 w-full max-w-4xl pb-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold tracking-[0.18em] text-[#9b9181] uppercase">
              Or inspect a curated museum plate
            </h2>

            {multiSidePreset && onMultiSidePresetSelected && (
              <button
                id="sample-multi-side-preset-btn"
                type="button"
                onClick={() => onMultiSidePresetSelected(multiSidePreset)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#c9a461]/35 bg-[#c9a461]/10 px-3.5 py-1 text-xs font-medium text-[#e5c78a] transition hover:bg-[#c9a461]/20"
              >
                <Box className="h-3.5 w-3.5" aria-hidden="true" />
                Try 3-Side Alcove Demo (Back · Left · Right)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {samples.map((sample) => (
              <button
                key={sample.id}
                id={`sample-plate-${sample.id}`}
                type="button"
                onClick={() => onSampleSelected(sample)}
                className="group cursor-pointer overflow-hidden rounded-xl border border-[#d6c198]/14 bg-[#151310] text-left transition duration-200 hover:-translate-y-0.5 hover:border-[#c9a461]/45 hover:shadow-xl"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0e0d0b]">
                  <img
                    src={sample.url}
                    alt={sample.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d0c0a]/80 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-3 text-[10px] font-medium tracking-[0.16em] text-[#dec28b] uppercase">
                    {sample.subtitle}
                  </span>
                </div>
                <div className="p-3.5">
                  <p className="font-display text-lg font-semibold text-[#f3ede2] transition group-hover:text-[#e3c68a]">
                    {sample.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#928879]">
                    {sample.caption}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
