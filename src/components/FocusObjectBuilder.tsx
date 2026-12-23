import { Check, ImagePlus, Scissors, Sparkles, Upload, X } from 'lucide-react';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import type {
  FocusContourConfig,
  FocusObjectJobInput,
  SamplePhoto,
} from '../types/diorama';
import { createEllipseContour } from '../utils/contourMask';
import { ContourSelector } from './ContourSelector';

export interface FocusObjectBuilderProps {
  samples: SamplePhoto[];
  onGenerate: (job: FocusObjectJobInput) => void;
  onValidationError?: (message: string | null) => void;
}

interface SelectedLayer {
  source: File | string;
  title: string;
  previewUrl: string;
  isBlob: boolean;
  sampleId?: string;
}

export function FocusObjectBuilder({
  samples,
  onGenerate,
  onValidationError,
}: FocusObjectBuilderProps) {
  const defaultBgSample = samples[1] ?? samples[0];
  const defaultObjectSample = samples[0];

  const [background, setBackground] = useState<SelectedLayer | null>(() =>
    defaultBgSample
      ? {
          source: defaultBgSample.url,
          title: defaultBgSample.title,
          previewUrl: defaultBgSample.url,
          isBlob: false,
          sampleId: defaultBgSample.id,
        }
      : null,
  );
  const [focusObj, setFocusObj] = useState<SelectedLayer | null>(null);
  const [contour, setContour] = useState<FocusContourConfig>({
    points: [],
    featherPx: 8,
    trimPx: 3,
  });
  const [exhibitTitle, setExhibitTitle] = useState('');

  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const objInputRef = useRef<HTMLInputElement | null>(null);
  const bgRef = useRef(background);
  const objRef = useRef(focusObj);

  useEffect(() => {
    bgRef.current = background;
  }, [background]);

  useEffect(() => {
    objRef.current = focusObj;
  }, [focusObj]);

  useEffect(() => {
    return () => {
      if (bgRef.current?.isBlob) {
        URL.revokeObjectURL(bgRef.current.previewUrl);
      }
      if (objRef.current?.isBlob) {
        URL.revokeObjectURL(objRef.current.previewUrl);
      }
    };
  }, []);

  const handleSelectExistingBg = (sample: SamplePhoto) => {
    if (background?.isBlob) {
      URL.revokeObjectURL(background.previewUrl);
    }
    onValidationError?.(null);
    setBackground({
      source: sample.url,
      title: sample.title,
      previewUrl: sample.url,
      isBlob: false,
      sampleId: sample.id,
    });
  };

  const handleUploadBackground = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onValidationError?.('Please select an image file for the background backdrop.');
      return;
    }
    if (background?.isBlob) {
      URL.revokeObjectURL(background.previewUrl);
    }
    onValidationError?.(null);
    setBackground({
      source: file,
      title: file.name.replace(/\.[^.]+$/, '') || 'Custom Background',
      previewUrl: URL.createObjectURL(file),
      isBlob: true,
    });
  };

  const handleUploadObject = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onValidationError?.('Please select an image file for the focus object.');
      return;
    }
    if (focusObj?.isBlob) {
      URL.revokeObjectURL(focusObj.previewUrl);
    }
    onValidationError?.(null);
    setFocusObj({
      source: file,
      title: file.name.replace(/\.[^.]+$/, '') || 'Focus Object',
      previewUrl: URL.createObjectURL(file),
      isBlob: true,
    });
    setContour({ points: [], featherPx: 8, trimPx: 3 });
  };

  const handleUseSampleObject = () => {
    if (!defaultObjectSample) return;
    if (focusObj?.isBlob) {
      URL.revokeObjectURL(focusObj.previewUrl);
    }
    onValidationError?.(null);
    setFocusObj({
      source: defaultObjectSample.url,
      title: defaultObjectSample.title,
      previewUrl: defaultObjectSample.url,
      isBlob: false,
      sampleId: defaultObjectSample.id,
    });
    // Pre-seed a clean oval contour around the stag specimen on the right-center ridge
    setContour({
      points: createEllipseContour(0.67, 0.48, 0.21, 0.31, 24),
      featherPx: 10,
      trimPx: 3,
    });
  };

  const handleClearObject = () => {
    if (focusObj?.isBlob) {
      URL.revokeObjectURL(focusObj.previewUrl);
    }
    setFocusObj(null);
    setContour({ points: [], featherPx: 8, trimPx: 3 });
  };

  const handleSubmit = () => {
    if (!background || !focusObj) return;
    const resolvedTitle =
      exhibitTitle.trim() || `${focusObj.title} in ${background.title}`;
    onGenerate({
      backgroundSource: background.source,
      backgroundTitle: background.title,
      backgroundPreviewUrl: background.previewUrl,
      objectSource: focusObj.source,
      objectTitle: focusObj.title,
      objectPreviewUrl: focusObj.previewUrl,
      contour,
      title: resolvedTitle,
    });
  };

  return (
    <div data-testid="focus-object-builder" className="space-y-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Step 1: Background Selection */}
        <div className="space-y-3 rounded-xl border border-[#d6c198]/16 bg-[#13110e] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] tracking-[0.16em] text-[#c9a461] uppercase">
                Step 1 · Backdrop
              </span>
              <h3 className="text-sm font-semibold text-[#f3ede2]">
                Choose or Upload Background
              </h3>
            </div>
            <button
              id="focus-upload-bg-btn"
              type="button"
              onClick={() => bgInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#c9a461]/40 bg-[#c9a461]/12 px-3 py-1.5 text-xs font-medium text-[#edd19b] transition hover:bg-[#c9a461]/22"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload Own
            </button>
          </div>

          {background && (
            <div className="relative overflow-hidden rounded-lg border border-[#c9a461]/40 bg-[#0d0c0a]">
              <img
                src={background.previewUrl}
                alt={`Selected background: ${background.title}`}
                className="h-36 w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded bg-[#0d0c0a]/80 px-2 py-0.5 text-[11px] font-medium text-[#f2ece1]">
                Active Background: {background.title}
              </span>
            </div>
          )}

          <div>
            <span className="mb-2 block text-[11px] text-[#9b9181]">
              Or pick an existing museum background:
            </span>
            <div className="grid grid-cols-3 gap-2">
              {samples.map((sample) => {
                const isSelected = background?.sampleId === sample.id;
                return (
                  <button
                    key={sample.id}
                    id={`focus-bg-preset-${sample.id}`}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectExistingBg(sample)}
                    className={`group relative cursor-pointer overflow-hidden rounded-lg border text-left transition ${
                      isSelected
                        ? 'border-[#c9a461] ring-1 ring-[#c9a461]/50'
                        : 'border-[#d6c198]/16 hover:border-[#d6c198]/40'
                    }`}
                  >
                    <img
                      src={sample.url}
                      alt={sample.title}
                      className="aspect-[4/3] w-full object-cover"
                    />
                    {isSelected && (
                      <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#c9a461] text-[#12100d]">
                        <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      </span>
                    )}
                    <span className="block truncate bg-[#151310] px-1.5 py-1 text-[10px] font-medium text-[#ded5c6]">
                      {sample.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Step 2: Focus Object & Interactive Contour */}
        <div className="space-y-3 rounded-xl border border-[#d6c198]/16 bg-[#13110e] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] tracking-[0.16em] text-[#c9a461] uppercase">
                Step 2 · Foreground Subject
              </span>
              <h3 className="text-sm font-semibold text-[#f3ede2]">
                Focus Object &amp; Contour Cutout
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                id="focus-upload-object-btn"
                type="button"
                onClick={() => objInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#c9a461]/40 bg-[#c9a461]/12 px-3 py-1.5 text-xs font-medium text-[#edd19b] transition hover:bg-[#c9a461]/22"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                {focusObj ? 'Replace Object' : 'Upload Object'}
              </button>
              {focusObj && (
                <button
                  id="focus-clear-object-btn"
                  type="button"
                  onClick={handleClearObject}
                  aria-label="Remove focus object"
                  className="cursor-pointer rounded-lg border border-[#d6c198]/18 bg-[#181512] p-1.5 text-[#a99f8f] transition hover:border-amber-500/45 hover:text-amber-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {focusObj ? (
            <ContourSelector
              imageUrl={focusObj.previewUrl}
              imageAlt={focusObj.title}
              contour={contour}
              onChange={setContour}
            />
          ) : (
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-[#d6c198]/22 bg-[#0f0d0b] px-5 py-7 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#c9a461]/30 bg-[#1b1712] text-[#c9a461]">
                <Scissors className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-medium text-[#f2ece1]">
                Upload a photograph with your focus object
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#92887a]">
                After uploading, trace a contour around the object to remove its original
                background cleanly before placing it in 3D foreground depth.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  id="focus-pick-object-empty-btn"
                  type="button"
                  onClick={() => objInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#c9a461] px-4 py-2 text-xs font-semibold text-[#12100d] transition hover:bg-[#d8b676]"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Select Object Photo
                </button>
                {defaultObjectSample && (
                  <button
                    id="focus-use-sample-object-btn"
                    type="button"
                    onClick={handleUseSampleObject}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#d6c198]/22 bg-[#1a1713] px-3.5 py-2 text-xs font-medium text-[#e8e0d2] transition hover:border-[#c9a461]/50"
                  >
                    Try Sample Subject
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Exhibit Title & Generate CTA */}
      <div className="flex flex-col items-stretch justify-between gap-3 border-t border-[#d6c198]/12 pt-4 sm:flex-row sm:items-center">
        <div className="flex-1">
          <label htmlFor="focus-exhibit-title-input" className="sr-only">
            Focus diorama title
          </label>
          <input
            id="focus-exhibit-title-input"
            type="text"
            value={exhibitTitle}
            onChange={(e) => setExhibitTitle(e.target.value)}
            placeholder="Exhibit title (optional, e.g. Stag in the Glasshouse)"
            className="w-full rounded-lg border border-[#d6c198]/18 bg-[#12100d] px-3.5 py-2 text-xs text-[#f2ece1] placeholder-[#7a7265] focus:border-[#c9a461] focus:outline-none"
          />
        </div>

        <button
          id="generate-focus-diorama-btn"
          type="button"
          disabled={!background || !focusObj}
          onClick={handleSubmit}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#c9a461] px-5 py-2.5 text-sm font-semibold text-[#12100d] shadow-md transition hover:bg-[#d8b676] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Generate Focus Diorama
        </button>
      </div>

      <input
        ref={bgInputRef}
        id="focus-bg-file-input"
        data-testid="focus-bg-file-input"
        type="file"
        accept="image/*"
        onChange={handleUploadBackground}
        className="sr-only"
        aria-label="Upload custom background image"
      />
      <input
        ref={objInputRef}
        id="focus-object-file-input"
        data-testid="focus-object-file-input"
        type="file"
        accept="image/*"
        onChange={handleUploadObject}
        className="sr-only"
        aria-label="Upload focus object image"
      />
    </div>
  );
}
