import { Camera, Download, ImagePlus, Layers, ShieldCheck, Upload } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react';
import type { SamplePhoto } from '../types/diorama';

export interface UploadStageProps {
  samples: SamplePhoto[];
  onFileSelected: (file: File) => void;
  onSampleSelected: (sample: SamplePhoto) => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
}

export function UploadStage({
  samples,
  onFileSelected,
  onSampleSelected,
  canInstallPwa = false,
  onInstallPwa,
}: UploadStageProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const handleIncomingFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setValidationError('Please select a photograph (JPEG, PNG, WebP, or AVIF).');
      return;
    }
    setValidationError(null);
    onFileSelected(file);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleIncomingFile(event.target.files?.[0]);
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
    handleIncomingFile(event.dataTransfer.files?.[0]);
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
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-6 sm:py-10">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-[#f6f1e8] sm:text-5xl md:text-[3.4rem]">
            Frame any photograph in sculptural museum depth.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[#a89f90] sm:text-base">
            Upload a photograph or capture a scene. Depth Anything V2 runs directly in your browser
            to construct a curved, spotlighted 3D shadowbox diorama behind reflective glass.
          </p>
        </div>

        {/* Drag-and-Drop Museum Frame */}
        <section aria-label="Upload photograph" className="mx-auto mt-8 w-full max-w-2xl">
          <div
            id="upload-dropzone"
            data-testid="upload-dropzone"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`museum-panel relative rounded-2xl p-6 transition-all duration-200 sm:p-9 ${
              isDragging
                ? 'border-[#c9a461] bg-[#211d17] ring-1 ring-[#c9a461]/50'
                : 'hover:border-[#d6c198]/30'
            }`}
          >
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#d6c198]/22 bg-[#110f0d]/70 px-6 py-9 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#c9a461]/25 bg-[#1b1712] text-[#c9a461]">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>

              <p className="mt-4 text-base font-medium text-[#f2ece1]">
                {isDragging ? 'Release to frame your photograph' : 'Drop a photograph here to begin'}
              </p>
              <p className="mt-1.5 text-xs text-[#948b7c]">
                JPEG, PNG, or WebP · Processed locally via WebGPU or WebAssembly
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

              <input
                ref={fileInputRef}
                id="photo-file-input"
                data-testid="photo-file-input"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Choose photograph from device"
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
                  className="mt-4 rounded-md border border-amber-500/30 bg-amber-950/40 px-3 py-1.5 text-xs text-amber-200"
                >
                  {validationError}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Curated Archival Plates */}
        <section aria-label="Curated sample photographs" className="mx-auto mt-10 w-full max-w-4xl pb-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-[0.18em] text-[#9b9181] uppercase">
              Or inspect a curated museum plate
            </h2>
            <span className="text-xs text-[#787064]">Instant 3D relief demo</span>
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
