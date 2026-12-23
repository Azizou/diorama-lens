import { env, pipeline } from '@huggingface/transformers';
import {
  type DepthProgress,
  type DioramaAsset,
  type DioramaFocusObjectAsset,
  type DioramaSide,
  type DioramaSideAsset,
  type FocusObjectJobInput,
  type InferenceBackend,
  SIDE_METADATA,
  type SideImageInput,
} from '../types/diorama';
import {
  applyContourCutoutToBuffer,
  buildMaskedFocusDepthMapUrl,
  rgbaBufferToPngDataUrl,
} from '../utils/contourMask';
import {
  buildDioramaDepthMapUrl,
  depthArrayToDataUrl,
  generateHeuristicDepthMap,
} from '../utils/depthProcessing';

export const PRIMARY_MODEL_ID = 'depth-anything/Depth-Anything-V2-Small-hf';
export const ONNX_FALLBACK_MODEL_ID = 'onnx-community/depth-anything-v2-small';
const MAX_TEXTURE_DIMENSION = 1280;

export interface RawDepthOutput {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

export interface ProgressEventPayload {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

export type DepthPipelineFn = (input: string) => Promise<unknown>;

export type PipelineLoaderFn = (
  modelId: string,
  options: {
    device: 'webgpu' | 'wasm';
    dtype?: 'fp32' | 'fp16' | 'q8';
    progress_callback?: (event: ProgressEventPayload) => void;
  },
) => Promise<DepthPipelineFn>;

export interface LoadedImageBuffer {
  dataUrl: string;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export interface DepthEstimatorDependencies {
  detectBackend?: () => Promise<'webgpu' | 'wasm'>;
  pipelineLoader?: PipelineLoaderFn;
  loadImageBuffer?: (source: File | string) => Promise<LoadedImageBuffer>;
}

/**
 * Checks whether the current browser has an operational WebGPU adapter.
 * Falls back cleanly to WASM when WebGPU is absent or adapter acquisition fails.
 */
export async function detectPreferredBackend(): Promise<'webgpu' | 'wasm'> {
  if (typeof navigator === 'undefined') {
    return 'wasm';
  }
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } })
    .gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') {
    return 'wasm';
  }
  try {
    const adapter = await gpu.requestAdapter();
    return adapter ? 'webgpu' : 'wasm';
  } catch {
    return 'wasm';
  }
}

/**
 * Aggregates per-file Transformers.js download progress percentages into a smooth 0..100 figure.
 */
export function aggregateDownloadProgress(fileProgress: Record<string, number>): number {
  const values = Object.values(fileProgress).filter((v) => Number.isFinite(v));
  if (values.length === 0) {
    return 0;
  }
  const sum = values.reduce((acc, v) => acc + Math.max(0, Math.min(100, v)), 0);
  return Math.round(sum / values.length);
}

/**
 * Extracts raw 2D depth values from the varied output structures returned by
 * Transformers.js depth-estimation pipelines (`predicted_depth` Tensor or `depth` RawImage).
 */
export function extractDepthTensorData(result: unknown): RawDepthOutput {
  const entry = Array.isArray(result) ? result[0] : result;
  if (!entry || typeof entry !== 'object') {
    throw new Error('Unexpected empty output from depth estimation model.');
  }

  const record = entry as Record<string, unknown>;

  // Preferred high-precision float tensor (`predicted_depth`)
  const predicted = record.predicted_depth as
    | { data?: ArrayLike<number>; dims?: number[] }
    | undefined;
  if (predicted && predicted.data && Array.isArray(predicted.dims) && predicted.dims.length >= 2) {
    const dims = predicted.dims;
    const height = dims[dims.length - 2];
    const width = dims[dims.length - 1];
    if (width > 0 && height > 0) {
      return { data: predicted.data, width, height };
    }
  }

  // Fallback to 8-bit RawImage (`depth`)
  const depthImage = record.depth as
    | { data?: ArrayLike<number>; width?: number; height?: number; channels?: number }
    | undefined;
  if (depthImage && depthImage.data && depthImage.width && depthImage.height) {
    const { data, width, height, channels = 1 } = depthImage;
    if (channels <= 1) {
      return { data, width, height };
    }
    const singleChannel = new Float32Array(width * height);
    for (let i = 0; i < width * height; i++) {
      singleChannel[i] = data[i * channels] ?? 0;
    }
    return { data: singleChannel, width, height };
  }

  throw new Error('Depth estimation output did not contain predicted_depth or depth image data.');
}

/**
 * Decodes a File or image URL into a bounded-resolution canvas buffer so textures
 * remain crisp while staying memory-safe on mobile devices.
 */
export async function defaultLoadImageBuffer(source: File | string): Promise<LoadedImageBuffer> {
  const objectUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
  const shouldRevoke = typeof source !== 'string';

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.crossOrigin = 'anonymous';
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Failed to decode the selected photograph.'));
      element.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width || 640;
    const naturalHeight = img.naturalHeight || img.height || 480;
    const scale = Math.min(1, MAX_TEXTURE_DIMENSION / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(16, Math.round(naturalWidth * scale));
    const height = Math.max(16, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to acquire 2D canvas context while preparing image.');
    }

    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

    return {
      dataUrl,
      width,
      height,
      rgba: imageData.data,
    };
  } finally {
    if (shouldRevoke) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

async function defaultPipelineLoader(
  modelId: string,
  options: {
    device: 'webgpu' | 'wasm';
    dtype?: 'fp32' | 'fp16' | 'q8';
    progress_callback?: (event: ProgressEventPayload) => void;
  },
): Promise<DepthPipelineFn> {
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  const instance = await pipeline('depth-estimation', modelId, {
    device: options.device,
    dtype: options.dtype,
    progress_callback: options.progress_callback as never,
  });

  return (input: string) => (instance as unknown as DepthPipelineFn)(input);
}

interface ActivePipelineState {
  fn: DepthPipelineFn;
  backend: 'webgpu' | 'wasm';
  modelId: string;
}

function buildCombinedAsset(
  title: string,
  sides: Partial<Record<DioramaSide, DioramaSideAsset>>,
): DioramaAsset {
  const primary = sides.back ?? Object.values(sides)[0];
  if (!primary) {
    throw new Error('At least one side image is required to build a diorama.');
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    imageUrl: primary.imageUrl,
    depthMapUrl: primary.depthMapUrl,
    width: primary.width,
    height: primary.height,
    aspectRatio: primary.aspectRatio,
    backend: primary.backend,
    modelId: primary.modelId,
    sides,
  };
}

export class DepthEstimatorService {
  private readonly detectBackend: () => Promise<'webgpu' | 'wasm'>;
  private readonly pipelineLoader: PipelineLoaderFn;
  private readonly loadImageBuffer: (source: File | string) => Promise<LoadedImageBuffer>;
  private activePipeline: ActivePipelineState | null = null;
  private loadingPromise: Promise<ActivePipelineState> | null = null;

  constructor(deps: DepthEstimatorDependencies = {}) {
    this.detectBackend = deps.detectBackend ?? detectPreferredBackend;
    this.pipelineLoader = deps.pipelineLoader ?? defaultPipelineLoader;
    this.loadImageBuffer = deps.loadImageBuffer ?? defaultLoadImageBuffer;
  }

  public getStatus(): { loaded: boolean; backend?: 'webgpu' | 'wasm'; modelId?: string } {
    if (!this.activePipeline) {
      return { loaded: false };
    }
    return {
      loaded: true,
      backend: this.activePipeline.backend,
      modelId: this.activePipeline.modelId,
    };
  }

  public reset(): void {
    this.activePipeline = null;
    this.loadingPromise = null;
  }

  private async ensurePipeline(
    onProgress?: (progress: DepthProgress) => void,
    totalSides = 1,
  ): Promise<ActivePipelineState> {
    if (this.activePipeline) {
      return this.activePipeline;
    }
    if (this.loadingPromise) {
      return this.loadingPromise;
    }

    this.loadingPromise = this.initializePipelineWithFallbacks(onProgress, totalSides)
      .then((state) => {
        this.activePipeline = state;
        return state;
      })
      .finally(() => {
        this.loadingPromise = null;
      });

    return this.loadingPromise;
  }

  private async initializePipelineWithFallbacks(
    onProgress?: (progress: DepthProgress) => void,
    totalSides = 1,
  ): Promise<ActivePipelineState> {
    const preferredBackend = await this.detectBackend();
    const attempts: Array<{ modelId: string; device: 'webgpu' | 'wasm'; dtype: 'fp32' | 'q8' }> =
      preferredBackend === 'webgpu'
        ? [
            { modelId: PRIMARY_MODEL_ID, device: 'webgpu', dtype: 'fp32' },
            { modelId: ONNX_FALLBACK_MODEL_ID, device: 'webgpu', dtype: 'fp32' },
            { modelId: PRIMARY_MODEL_ID, device: 'wasm', dtype: 'q8' },
            { modelId: ONNX_FALLBACK_MODEL_ID, device: 'wasm', dtype: 'q8' },
          ]
        : [
            { modelId: PRIMARY_MODEL_ID, device: 'wasm', dtype: 'q8' },
            { modelId: ONNX_FALLBACK_MODEL_ID, device: 'wasm', dtype: 'q8' },
          ];

    let lastError: unknown = null;
    const modelBudget = totalSides > 1 ? 58 : 74;

    for (const attempt of attempts) {
      const fileProgress: Record<string, number> = {};
      onProgress?.({
        stage: 'loading-model',
        progress: 6,
        backend: attempt.device,
        modelId: attempt.modelId,
        completedSides: 0,
        totalSides,
        message: `Loading Depth Anything V2 (${attempt.device.toUpperCase()})…`,
      });

      try {
        const fn = await this.pipelineLoader(attempt.modelId, {
          device: attempt.device,
          dtype: attempt.dtype,
          progress_callback: (event) => {
            if (event.file && typeof event.progress === 'number') {
              fileProgress[event.file] = event.progress;
              const aggregate = aggregateDownloadProgress(fileProgress);
              onProgress?.({
                stage: 'loading-model',
                progress: Math.max(8, Math.min(8 + modelBudget, Math.round(8 + (aggregate / 100) * modelBudget))),
                backend: attempt.device,
                modelId: attempt.modelId,
                completedSides: 0,
                totalSides,
                message: `Caching model weights (${attempt.device.toUpperCase()}) · ${aggregate}%`,
              });
            } else if (event.status === 'ready') {
              onProgress?.({
                stage: 'loading-model',
                progress: 8 + modelBudget,
                backend: attempt.device,
                modelId: attempt.modelId,
                completedSides: 0,
                totalSides,
                message: `Depth Anything V2 ready on ${attempt.device.toUpperCase()}`,
              });
            }
          },
        });

        return {
          fn,
          backend: attempt.device,
          modelId: attempt.modelId,
        };
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to load Depth Anything V2 model weights.');
  }

  public async estimateDepth(
    source: File | string,
    title: string,
    onProgress?: (progress: DepthProgress) => void,
  ): Promise<DioramaAsset> {
    return this.estimateMultiSideDepth([{ side: 'back', source, title }], title, onProgress);
  }

  /**
   * Generates normalized, edge-clamped 3D depth relief maps for one or more shadowbox sides
   * (Back, Left, Right, Floor, Ceiling) using a shared cached Depth Anything V2 pipeline.
   */
  public async estimateMultiSideDepth(
    inputs: SideImageInput[],
    title: string,
    onProgress?: (progress: DepthProgress) => void,
  ): Promise<DioramaAsset> {
    if (inputs.length === 0) {
      throw new Error('Please assign at least one photograph to a diorama side.');
    }

    const totalSides = inputs.length;
    const pipelineState = await this.ensurePipeline(onProgress, totalSides);
    const sides: Partial<Record<DioramaSide, DioramaSideAsset>> = {};
    const baseProgress = totalSides > 1 ? 66 : 82;
    const span = 98 - baseProgress;

    for (let i = 0; i < inputs.length; i++) {
      const item = inputs[i];
      const sideLabel = SIDE_METADATA[item.side].label;
      const sidePrefix = totalSides > 1 ? `Side ${i + 1} of ${totalSides} (${sideLabel}): ` : '';

      const buffer = await this.loadImageBuffer(item.source);

      onProgress?.({
        stage: 'inferring',
        progress: Math.round(baseProgress + (i / totalSides) * span),
        backend: pipelineState.backend,
        modelId: pipelineState.modelId,
        currentSide: item.side,
        completedSides: i,
        totalSides,
        message: `${sidePrefix}Estimating depth via ${pipelineState.backend.toUpperCase()}…`,
      });

      const rawResult = await pipelineState.fn(buffer.dataUrl);
      const extracted = extractDepthTensorData(rawResult);

      onProgress?.({
        stage: 'processing',
        progress: Math.round(baseProgress + ((i + 0.72) / totalSides) * span),
        backend: pipelineState.backend,
        modelId: pipelineState.modelId,
        currentSide: item.side,
        completedSides: i,
        totalSides,
        message: `${sidePrefix}Sculpting edge-clamped shadowbox relief…`,
      });

      const depthMapUrl = buildDioramaDepthMapUrl(
        extracted.data,
        extracted.width,
        extracted.height,
      );

      sides[item.side] = {
        side: item.side,
        title: item.title,
        imageUrl: buffer.dataUrl,
        depthMapUrl,
        width: buffer.width,
        height: buffer.height,
        aspectRatio: buffer.width / buffer.height,
        backend: pipelineState.backend,
        modelId: pipelineState.modelId,
      };
    }

    const asset = buildCombinedAsset(title, sides);

    onProgress?.({
      stage: 'ready',
      progress: 100,
      backend: pipelineState.backend,
      modelId: pipelineState.modelId,
      completedSides: totalSides,
      totalSides,
      message: totalSides > 1 ? `Multi-side diorama ready (${totalSides} sides)` : 'Diorama ready',
    });

    return asset;
  }

  /**
   * Builds a single-side diorama using the local heuristic depth estimator if offline.
   */
  public async estimateHeuristicFallback(
    source: File | string,
    title: string,
    onProgress?: (progress: DepthProgress) => void,
  ): Promise<DioramaAsset> {
    return this.estimateMultiSideHeuristicFallback(
      [{ side: 'back', source, title }],
      title,
      onProgress,
    );
  }

  /**
   * Builds a multi-side diorama using the offline perceptual depth fallback.
   */
  public async estimateMultiSideHeuristicFallback(
    inputs: SideImageInput[],
    title: string,
    onProgress?: (progress: DepthProgress) => void,
  ): Promise<DioramaAsset> {
    if (inputs.length === 0) {
      throw new Error('Please assign at least one photograph to a diorama side.');
    }

    const backend: InferenceBackend = 'heuristic';
    const sides: Partial<Record<DioramaSide, DioramaSideAsset>> = {};
    const totalSides = inputs.length;

    for (let i = 0; i < inputs.length; i++) {
      const item = inputs[i];
      const buffer = await this.loadImageBuffer(item.source);
      const sideLabel = SIDE_METADATA[item.side].label;

      onProgress?.({
        stage: 'processing',
        progress: Math.round(25 + ((i + 0.6) / totalSides) * 70),
        backend,
        modelId: 'offline-perceptual-fallback',
        currentSide: item.side,
        completedSides: i,
        totalSides,
        message:
          totalSides > 1
            ? `Generating offline relief · Side ${i + 1}/${totalSides} (${sideLabel})…`
            : 'Generating offline perceptual relief preview…',
      });

      const depth = generateHeuristicDepthMap(buffer.rgba, buffer.width, buffer.height);
      const depthMapUrl = depthArrayToDataUrl(depth, buffer.width, buffer.height);

      sides[item.side] = {
        side: item.side,
        title: item.title,
        imageUrl: buffer.dataUrl,
        depthMapUrl,
        width: buffer.width,
        height: buffer.height,
        aspectRatio: buffer.width / buffer.height,
        backend,
        modelId: 'offline-perceptual-fallback',
      };
    }

    const asset = buildCombinedAsset(title, sides);

    onProgress?.({
      stage: 'ready',
      progress: 100,
      backend,
      modelId: asset.modelId,
      completedSides: totalSides,
      totalSides,
      message: 'Offline preview ready',
    });

    return asset;
  }

  /**
   * Generates a layered museum diorama combining a depth-sculpted background photograph
   * with a foreground focus object isolated via user contour selection.
   */
  public async estimateFocusObjectDiorama(
    job: FocusObjectJobInput,
    onProgress?: (progress: DepthProgress) => void,
  ): Promise<DioramaAsset> {
    const pipelineState = await this.ensurePipeline(onProgress, 2);

    // 1. Background backdrop depth estimation
    const bgBuffer = await this.loadImageBuffer(job.backgroundSource);
    onProgress?.({
      stage: 'inferring',
      progress: 68,
      backend: pipelineState.backend,
      modelId: pipelineState.modelId,
      completedSides: 0,
      totalSides: 2,
      message: `Layer 1 of 2 (Background): Estimating depth via ${pipelineState.backend.toUpperCase()}…`,
    });

    const bgRaw = await pipelineState.fn(bgBuffer.dataUrl);
    const bgExtracted = extractDepthTensorData(bgRaw);
    const bgDepthUrl = buildDioramaDepthMapUrl(
      bgExtracted.data,
      bgExtracted.width,
      bgExtracted.height,
    );

    const backSide: DioramaSideAsset = {
      side: 'back',
      title: job.backgroundTitle,
      imageUrl: bgBuffer.dataUrl,
      depthMapUrl: bgDepthUrl,
      width: bgBuffer.width,
      height: bgBuffer.height,
      aspectRatio: bgBuffer.width / bgBuffer.height,
      backend: pipelineState.backend,
      modelId: pipelineState.modelId,
    };

    // 2. Focus object depth estimation on full context + contour cutout masking
    const objBuffer = await this.loadImageBuffer(job.objectSource);
    onProgress?.({
      stage: 'inferring',
      progress: 82,
      backend: pipelineState.backend,
      modelId: pipelineState.modelId,
      completedSides: 1,
      totalSides: 2,
      message: `Layer 2 of 2 (Focus Object): Estimating 3D relief via ${pipelineState.backend.toUpperCase()}…`,
    });

    const objRaw = await pipelineState.fn(objBuffer.dataUrl);
    const objExtracted = extractDepthTensorData(objRaw);

    onProgress?.({
      stage: 'processing',
      progress: 93,
      backend: pipelineState.backend,
      modelId: pipelineState.modelId,
      completedSides: 1,
      totalSides: 2,
      message: 'Isolating focus contour & stripping background artifacts…',
    });

    const cutout = applyContourCutoutToBuffer(
      objBuffer.rgba,
      objBuffer.width,
      objBuffer.height,
      job.contour,
    );
    const cutoutImageUrl = rgbaBufferToPngDataUrl(
      cutout.rgba,
      cutout.bounds.cropWidth,
      cutout.bounds.cropHeight,
    );
    const cutoutDepthUrl = buildMaskedFocusDepthMapUrl(
      objExtracted.data,
      objExtracted.width,
      objExtracted.height,
      objBuffer.width,
      objBuffer.height,
      cutout,
    );

    const focusObject: DioramaFocusObjectAsset = {
      title: job.objectTitle,
      imageUrl: cutoutImageUrl,
      depthMapUrl: cutoutDepthUrl,
      width: cutout.bounds.cropWidth,
      height: cutout.bounds.cropHeight,
      aspectRatio: cutout.aspectRatio,
      hasContourMask: cutout.hasContourMask,
    };

    const asset: DioramaAsset = {
      ...buildCombinedAsset(job.title, { back: backSide }),
      focusObject,
    };

    onProgress?.({
      stage: 'ready',
      progress: 100,
      backend: pipelineState.backend,
      modelId: pipelineState.modelId,
      completedSides: 2,
      totalSides: 2,
      message: 'Focus object diorama ready',
    });

    return asset;
  }

  /**
   * Offline perceptual depth fallback for Focus Object mode when Hugging Face cannot be reached.
   */
  public async estimateFocusObjectHeuristicFallback(
    job: FocusObjectJobInput,
    onProgress?: (progress: DepthProgress) => void,
  ): Promise<DioramaAsset> {
    const backend: InferenceBackend = 'heuristic';
    const bgBuffer = await this.loadImageBuffer(job.backgroundSource);
    onProgress?.({
      stage: 'processing',
      progress: 45,
      backend,
      modelId: 'offline-perceptual-fallback',
      completedSides: 0,
      totalSides: 2,
      message: 'Generating offline relief for background…',
    });

    const bgDepth = generateHeuristicDepthMap(bgBuffer.rgba, bgBuffer.width, bgBuffer.height);
    const bgDepthUrl = depthArrayToDataUrl(bgDepth, bgBuffer.width, bgBuffer.height);

    const backSide: DioramaSideAsset = {
      side: 'back',
      title: job.backgroundTitle,
      imageUrl: bgBuffer.dataUrl,
      depthMapUrl: bgDepthUrl,
      width: bgBuffer.width,
      height: bgBuffer.height,
      aspectRatio: bgBuffer.width / bgBuffer.height,
      backend,
      modelId: 'offline-perceptual-fallback',
    };

    const objBuffer = await this.loadImageBuffer(job.objectSource);
    onProgress?.({
      stage: 'processing',
      progress: 82,
      backend,
      modelId: 'offline-perceptual-fallback',
      completedSides: 1,
      totalSides: 2,
      message: 'Applying contour cutout to focus object…',
    });

    const objDepth = generateHeuristicDepthMap(objBuffer.rgba, objBuffer.width, objBuffer.height);
    const cutout = applyContourCutoutToBuffer(
      objBuffer.rgba,
      objBuffer.width,
      objBuffer.height,
      job.contour,
    );
    const cutoutImageUrl = rgbaBufferToPngDataUrl(
      cutout.rgba,
      cutout.bounds.cropWidth,
      cutout.bounds.cropHeight,
    );
    const cutoutDepthUrl = buildMaskedFocusDepthMapUrl(
      objDepth,
      objBuffer.width,
      objBuffer.height,
      objBuffer.width,
      objBuffer.height,
      cutout,
    );

    const asset: DioramaAsset = {
      ...buildCombinedAsset(job.title, { back: backSide }),
      focusObject: {
        title: job.objectTitle,
        imageUrl: cutoutImageUrl,
        depthMapUrl: cutoutDepthUrl,
        width: cutout.bounds.cropWidth,
        height: cutout.bounds.cropHeight,
        aspectRatio: cutout.aspectRatio,
        hasContourMask: cutout.hasContourMask,
      },
    };

    onProgress?.({
      stage: 'ready',
      progress: 100,
      backend,
      modelId: asset.modelId,
      completedSides: 2,
      totalSides: 2,
      message: 'Offline focus diorama ready',
    });

    return asset;
  }
}

export const depthEstimatorService = new DepthEstimatorService();
