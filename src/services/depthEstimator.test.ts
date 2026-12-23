import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DepthProgress } from '../types/diorama';
import {
  aggregateDownloadProgress,
  defaultLoadImageBuffer,
  DepthEstimatorService,
  detectPreferredBackend,
  extractDepthTensorData,
  ONNX_FALLBACK_MODEL_ID,
  PRIMARY_MODEL_ID,
} from './depthEstimator';

const mockLoadedBuffer = async () => ({
  dataUrl: 'data:image/jpeg;base64,TEST_PHOTO',
  width: 8,
  height: 6,
  rgba: new Uint8ClampedArray(8 * 6 * 4).fill(140),
});

describe('depthEstimator service', () => {
  const originalGpu = (navigator as Navigator & { gpu?: unknown }).gpu;

  afterEach(() => {
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: originalGpu,
    });
    vi.restoreAllMocks();
  });

  describe('detectPreferredBackend', () => {
    it('selects webgpu when navigator.gpu returns a valid adapter', async () => {
      Object.defineProperty(navigator, 'gpu', {
        configurable: true,
        value: { requestAdapter: vi.fn().mockResolvedValue({ name: 'MockGPU' }) },
      });
      await expect(detectPreferredBackend()).resolves.toBe('webgpu');
    });

    it('falls back to wasm when gpu is missing, null adapter, or throws', async () => {
      Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined });
      await expect(detectPreferredBackend()).resolves.toBe('wasm');

      Object.defineProperty(navigator, 'gpu', {
        configurable: true,
        value: { requestAdapter: vi.fn().mockResolvedValue(null) },
      });
      await expect(detectPreferredBackend()).resolves.toBe('wasm');

      Object.defineProperty(navigator, 'gpu', {
        configurable: true,
        value: { requestAdapter: vi.fn().mockRejectedValue(new Error('GPU blocked')) },
      });
      await expect(detectPreferredBackend()).resolves.toBe('wasm');
    });
  });

  describe('aggregateDownloadProgress', () => {
    it('averages file progress percentages and clamps bounds', () => {
      expect(aggregateDownloadProgress({})).toBe(0);
      expect(aggregateDownloadProgress({ 'a.onnx': 50, 'b.json': 100 })).toBe(75);
      expect(aggregateDownloadProgress({ 'a.onnx': 150, 'b.json': -10 })).toBe(50);
    });
  });

  describe('extractDepthTensorData', () => {
    it('extracts predicted_depth tensor', () => {
      const out = extractDepthTensorData({
        predicted_depth: { data: new Float32Array([1, 2, 3, 4]), dims: [1, 2, 2] },
      });
      expect(out.width).toBe(2);
      expect(out.height).toBe(2);
      expect(out.data.length).toBe(4);
    });

    it('extracts single-channel and multi-channel RawImage depth outputs', () => {
      const single = extractDepthTensorData([
        { depth: { data: new Uint8Array([10, 20, 30, 40]), width: 2, height: 2, channels: 1 } },
      ]);
      expect(single.width).toBe(2);
      expect(single.data[3]).toBe(40);

      const multi = extractDepthTensorData({
        depth: {
          data: new Uint8Array([10, 0, 0, 20, 0, 0, 30, 0, 0, 40, 0, 0]),
          width: 2,
          height: 2,
          channels: 3,
        },
      });
      expect(Array.from(multi.data)).toEqual([10, 20, 30, 40]);
    });

    it('throws on invalid or empty results', () => {
      expect(() => extractDepthTensorData(null)).toThrow(/Unexpected empty output/);
      expect(() => extractDepthTensorData({})).toThrow(/did not contain predicted_depth/);
    });
  });

  describe('DepthEstimatorService', () => {
    it('runs WebGPU inference with primary model and caches pipeline across calls', async () => {
      const mockInfer = vi.fn().mockResolvedValue({
        predicted_depth: { data: new Float32Array(48).map((_, i) => i), dims: [6, 8] },
      });
      const pipelineLoader = vi.fn(async (_modelId, opts) => {
        opts.progress_callback?.({ file: 'model.onnx', progress: 50 });
        opts.progress_callback?.({ status: 'ready' });
        return mockInfer;
      });

      const service = new DepthEstimatorService({
        detectBackend: async () => 'webgpu',
        pipelineLoader,
        loadImageBuffer: mockLoadedBuffer,
      });

      expect(service.getStatus()).toEqual({ loaded: false });

      const events: DepthProgress[] = [];
      const asset1 = await service.estimateDepth('sample.jpg', 'Highland Stag', (p) =>
        events.push(p),
      );

      expect(asset1.backend).toBe('webgpu');
      expect(asset1.modelId).toBe(PRIMARY_MODEL_ID);
      expect(asset1.aspectRatio).toBeCloseTo(8 / 6, 4);
      expect(asset1.depthMapUrl).toMatch(/^data:image\/png;base64,/);
      expect(events.some((e) => e.stage === 'loading-model')).toBe(true);
      expect(events.some((e) => e.stage === 'inferring')).toBe(true);
      expect(events[events.length - 1].stage).toBe('ready');
      expect(service.getStatus()).toEqual({
        loaded: true,
        backend: 'webgpu',
        modelId: PRIMARY_MODEL_ID,
      });

      // Second call reuses cached pipeline
      await service.estimateDepth('sample2.jpg', 'Plate 2');
      expect(pipelineLoader).toHaveBeenCalledTimes(1);

      service.reset();
      expect(service.getStatus()).toEqual({ loaded: false });
    });

    it('falls back from primary repo to ONNX mirror and from WebGPU to WASM', async () => {
      const calls: Array<{ modelId: string; device: string }> = [];
      const mockInfer = vi.fn().mockResolvedValue({
        depth: { data: new Uint8Array(48).fill(120), width: 8, height: 6, channels: 1 },
      });

      const pipelineLoader = vi.fn(async (modelId, opts) => {
        calls.push({ modelId, device: opts.device });
        if (opts.device === 'webgpu' || modelId === PRIMARY_MODEL_ID) {
          throw new Error('Not available');
        }
        return mockInfer;
      });

      const service = new DepthEstimatorService({
        detectBackend: async () => 'webgpu',
        pipelineLoader,
        loadImageBuffer: mockLoadedBuffer,
      });

      const asset = await service.estimateDepth('photo.jpg', 'Fallback Test');
      expect(asset.backend).toBe('wasm');
      expect(asset.modelId).toBe(ONNX_FALLBACK_MODEL_ID);
      expect(calls).toEqual([
        { modelId: PRIMARY_MODEL_ID, device: 'webgpu' },
        { modelId: ONNX_FALLBACK_MODEL_ID, device: 'webgpu' },
        { modelId: PRIMARY_MODEL_ID, device: 'wasm' },
        { modelId: ONNX_FALLBACK_MODEL_ID, device: 'wasm' },
      ]);
    });

    it('deduplicates concurrent pipeline initialization and throws when all attempts fail', async () => {
      let resolveLoader!: (fn: (input: string) => Promise<unknown>) => void;
      const slowLoader = vi.fn(
        () =>
          new Promise<(input: string) => Promise<unknown>>((resolve) => {
            resolveLoader = resolve;
          }),
      );
      const sharedService = new DepthEstimatorService({
        detectBackend: async () => 'wasm',
        pipelineLoader: slowLoader,
        loadImageBuffer: mockLoadedBuffer,
      });

      const p1 = sharedService.estimateDepth('a.jpg', 'One');
      const p2 = sharedService.estimateDepth('b.jpg', 'Two');
      await new Promise((r) => setTimeout(r, 10));
      resolveLoader(async () => ({
        predicted_depth: { data: new Float32Array(48).fill(1), dims: [6, 8] },
      }));
      await Promise.all([p1, p2]);
      expect(slowLoader).toHaveBeenCalledTimes(1);

      const pipelineLoader = vi.fn().mockRejectedValue('string failure');
      const failService = new DepthEstimatorService({
        detectBackend: async () => 'wasm',
        pipelineLoader,
        loadImageBuffer: mockLoadedBuffer,
      });

      await expect(failService.estimateDepth('a.jpg', 'Fail')).rejects.toThrow(
        /Unable to load Depth Anything V2/,
      );
    });

    it('generates offline perceptual heuristic fallback cleanly', async () => {
      const service = new DepthEstimatorService({
        loadImageBuffer: mockLoadedBuffer,
      });

      const progress: DepthProgress[] = [];
      const asset = await service.estimateHeuristicFallback('a.jpg', 'Offline Plate', (p) =>
        progress.push(p),
      );
      expect(asset.backend).toBe('heuristic');
      expect(asset.sides.back).toBeDefined();
      expect(asset.depthMapUrl).toMatch(/^data:image\/png;base64,/);
      expect(progress[progress.length - 1].stage).toBe('ready');
    });

    it('processes multi-side batch inputs and multi-side offline fallback with per-side progress', async () => {
      const mockInfer = vi.fn().mockResolvedValue({
        predicted_depth: { data: new Float32Array(48).map((_, i) => i), dims: [6, 8] },
      });
      const pipelineLoader = vi.fn(async () => mockInfer);

      const service = new DepthEstimatorService({
        detectBackend: async () => 'wasm',
        pipelineLoader,
        loadImageBuffer: mockLoadedBuffer,
      });

      await expect(service.estimateMultiSideDepth([], 'Empty')).rejects.toThrow(
        /assign at least one photograph/,
      );
      await expect(service.estimateMultiSideHeuristicFallback([], 'Empty')).rejects.toThrow(
        /assign at least one photograph/,
      );

      const updates: DepthProgress[] = [];
      const multiAsset = await service.estimateMultiSideDepth(
        [
          { side: 'back', source: 'back.jpg', title: 'Back View' },
          { side: 'left', source: 'left.jpg', title: 'Left Wall' },
          { side: 'floor', source: 'floor.jpg', title: 'Floor View' },
        ],
        'Courtyard Exhibit',
        (p) => updates.push(p),
      );

      expect(pipelineLoader).toHaveBeenCalledTimes(1);
      expect(mockInfer).toHaveBeenCalledTimes(3);
      expect(Object.keys(multiAsset.sides)).toEqual(['back', 'left', 'floor']);
      expect(updates.some((u) => u.currentSide === 'left' && u.totalSides === 3)).toBe(true);
      expect(updates[updates.length - 1].message).toContain('3 sides');

      const offlineMulti = await service.estimateMultiSideHeuristicFallback(
        [
          { side: 'left', source: 'left.jpg', title: 'Left Only' },
          { side: 'right', source: 'right.jpg', title: 'Right Only' },
        ],
        'Side Corridor',
      );
      expect(offlineMulti.backend).toBe('heuristic');
      expect(Object.keys(offlineMulti.sides)).toEqual(['left', 'right']);
      expect(offlineMulti.imageUrl).toMatch(/^data:image\/jpeg;base64,/);
    });

    it('generates layered focus-object dioramas with contour cutouts (AI + offline fallback)', async () => {
      const mockInfer = vi.fn().mockResolvedValue({
        predicted_depth: { data: new Float32Array(48).map((_, i) => i), dims: [6, 8] },
      });
      const pipelineLoader = vi.fn(async () => mockInfer);
      const service = new DepthEstimatorService({
        detectBackend: async () => 'webgpu',
        pipelineLoader,
        loadImageBuffer: mockLoadedBuffer,
      });

      const job = {
        backgroundSource: 'bg.jpg',
        backgroundTitle: 'Conservatory',
        objectSource: 'stag.jpg',
        objectTitle: 'Highland Stag',
        title: 'Stag in Conservatory',
        contour: {
          points: [
            { x: 0.2, y: 0.2 },
            { x: 0.8, y: 0.2 },
            { x: 0.8, y: 0.8 },
            { x: 0.2, y: 0.8 },
          ],
          featherPx: 4,
          trimPx: 1,
        },
      };

      const progress: DepthProgress[] = [];
      const asset = await service.estimateFocusObjectDiorama(job, (p) => progress.push(p));
      expect(asset.focusObject).toBeDefined();
      expect(asset.focusObject?.hasContourMask).toBe(true);
      expect(asset.focusObject?.imageUrl).toMatch(/^data:image\/png;base64,/);
      expect(asset.focusObject?.depthMapUrl).toMatch(/^data:image\/png;base64,/);
      expect(progress[progress.length - 1].stage).toBe('ready');

      const offlineAsset = await service.estimateFocusObjectHeuristicFallback(job, (p) =>
        progress.push(p),
      );
      expect(offlineAsset.backend).toBe('heuristic');
      expect(offlineAsset.focusObject?.hasContourMask).toBe(true);
    });
  });

  describe('defaultLoadImageBuffer', () => {
    it('loads a File via Image and revokes object URL', async () => {
      const OriginalImage = globalThis.Image;
      class MockImage {
        public crossOrigin = '';
        public naturalWidth = 2560;
        public naturalHeight = 1920;
        public onload: (() => void) | null = null;
        public onerror: (() => void) | null = null;
        set src(_val: string) {
          setTimeout(() => this.onload?.(), 0);
        }
      }
      globalThis.Image = MockImage as unknown as typeof Image;

      const file = new File(['abc'], 'scene.jpg', { type: 'image/jpeg' });
      const buf = await defaultLoadImageBuffer(file);
      expect(buf.width).toBe(1280);
      expect(buf.height).toBe(960);
      expect(buf.dataUrl).toMatch(/^data:image\/jpeg;base64,/);

      const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
      await expect(defaultLoadImageBuffer('ok.jpg')).rejects.toThrow(
        /Unable to acquire 2D canvas context/,
      );
      ctxSpy.mockRestore();

      globalThis.Image = OriginalImage;
    });

    it('rejects cleanly when image fails to decode', async () => {
      const OriginalImage = globalThis.Image;
      class BrokenImage {
        public onload: (() => void) | null = null;
        public onerror: (() => void) | null = null;
        set src(_val: string) {
          setTimeout(() => this.onerror?.(), 0);
        }
      }
      globalThis.Image = BrokenImage as unknown as typeof Image;

      await expect(defaultLoadImageBuffer('bad-url.jpg')).rejects.toThrow(
        /Failed to decode the selected photograph/,
      );

      globalThis.Image = OriginalImage;
    });
  });
});
