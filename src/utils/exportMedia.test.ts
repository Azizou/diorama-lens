import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  exportCanvasSnapshot,
  recordParallaxVideo,
  selectSupportedVideoMimeType,
} from './exportMedia';

describe('exportMedia utilities', () => {
  const originalMediaRecorder = globalThis.MediaRecorder;

  afterEach(() => {
    globalThis.MediaRecorder = originalMediaRecorder;
    vi.restoreAllMocks();
  });

  describe('selectSupportedVideoMimeType', () => {
    it('returns null when MediaRecorder is unavailable', () => {
      // @ts-expect-error testing missing API
      globalThis.MediaRecorder = undefined;
      expect(selectSupportedVideoMimeType()).toBeNull();
    });

    it('picks the first supported preferred MIME type', () => {
      globalThis.MediaRecorder = {
        isTypeSupported: (mime: string) => mime === 'video/mp4',
      } as unknown as typeof MediaRecorder;

      expect(selectSupportedVideoMimeType()).toBe('video/mp4');
    });

    it('returns webm fallback when MediaRecorder.isTypeSupported is absent', () => {
      globalThis.MediaRecorder = {} as unknown as typeof MediaRecorder;
      expect(selectSupportedVideoMimeType()).toBe('video/webm');
    });

    it('returns empty string when no preferred codec matches', () => {
      globalThis.MediaRecorder = {
        isTypeSupported: () => false,
      } as unknown as typeof MediaRecorder;

      expect(selectSupportedVideoMimeType()).toBe('');
    });
  });

  describe('exportCanvasSnapshot', () => {
    it('exports a PNG data URL and clicks a download anchor', () => {
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const canvas = document.createElement('canvas');

      const dataUrl = exportCanvasSnapshot(canvas, 'test-plate.png');
      expect(dataUrl).toMatch(/^data:image\/png;base64,/);
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('recordParallaxVideo', () => {
    it('records a looping parallax video and cleans up camera pose and tracks', async () => {
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const stopTrack = vi.fn();

      class MockMediaRecorder {
        public static isTypeSupported = (m: string) => m === 'video/webm;codecs=vp9';
        public state: 'inactive' | 'recording' = 'inactive';
        public mimeType = 'video/webm;codecs=vp9';
        public ondataavailable: ((ev: { data: Blob }) => void) | null = null;
        public onstop: (() => void) | null = null;
        public onerror: (() => void) | null = null;

        public start() {
          this.state = 'recording';
          this.ondataavailable?.({ data: new Blob(['frame'], { type: this.mimeType }) });
        }

        public stop() {
          this.state = 'inactive';
          this.onstop?.();
        }
      }

      globalThis.MediaRecorder = MockMediaRecorder as unknown as typeof MediaRecorder;

      let time = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => time);
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        time += 50;
        setTimeout(() => cb(time), 0);
        return 1;
      });

      const canvas = document.createElement('canvas');
      canvas.captureStream = vi.fn(
        () =>
          ({
            getTracks: () => [{ stop: stopTrack }],
          }) as unknown as MediaStream,
      );

      const poses: Array<number | null> = [];
      const progressValues: number[] = [];

      const result = await recordParallaxVideo({
        canvas,
        durationMs: 100,
        fps: 30,
        onFramePose: (t) => poses.push(t),
        onProgress: (p) => progressValues.push(p),
      });

      expect(result.mimeType).toBe('video/webm;codecs=vp9');
      expect(result.filename).toMatch(/\.webm$/);
      expect(poses[0]).toBe(0);
      expect(poses[poses.length - 1]).toBeNull();
      expect(progressValues[progressValues.length - 1]).toBe(100);
      expect(stopTrack).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });

    it('uses .mp4 extension when mp4 is the selected MIME type', async () => {
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      class Mp4Recorder {
        public static isTypeSupported = (m: string) => m === 'video/mp4';
        public state: 'inactive' | 'recording' = 'inactive';
        public mimeType = 'video/mp4';
        public ondataavailable: ((ev: { data: Blob }) => void) | null = null;
        public onstop: (() => void) | null = null;
        public onerror: (() => void) | null = null;
        public start() {
          this.state = 'recording';
        }
        public stop() {
          this.state = 'inactive';
          this.onstop?.();
        }
      }
      globalThis.MediaRecorder = Mp4Recorder as unknown as typeof MediaRecorder;
      let t = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => t);
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        t += 120;
        setTimeout(() => cb(t), 0);
        return 2;
      });
      const canvas = document.createElement('canvas');
      canvas.captureStream = vi.fn(
        () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream,
      );
      const res = await recordParallaxVideo({ canvas, durationMs: 100 });
      expect(res.filename).toMatch(/\.mp4$/);
    });

    it('rejects when MediaRecorder or captureStream is unsupported', async () => {
      // @ts-expect-error testing missing API
      globalThis.MediaRecorder = undefined;
      const canvas = document.createElement('canvas');
      await expect(recordParallaxVideo({ canvas })).rejects.toThrow(/not supported/);
    });

    it('rejects cleanly when MediaRecorder emits an error event', async () => {
      const stopTrack = vi.fn();
      class ErrorMediaRecorder {
        public static isTypeSupported = () => true;
        public state: 'inactive' | 'recording' = 'inactive';
        public mimeType = 'video/webm';
        public ondataavailable: ((ev: { data: Blob }) => void) | null = null;
        public onstop: (() => void) | null = null;
        public onerror: (() => void) | null = null;

        public start() {
          this.state = 'recording';
          setTimeout(() => this.onerror?.(), 0);
        }
        public stop() {
          this.state = 'inactive';
        }
      }

      globalThis.MediaRecorder = ErrorMediaRecorder as unknown as typeof MediaRecorder;
      const canvas = document.createElement('canvas');
      canvas.captureStream = vi.fn(
        () => ({ getTracks: () => [{ stop: stopTrack }] }) as unknown as MediaStream,
      );

      await expect(recordParallaxVideo({ canvas, durationMs: 5000 })).rejects.toThrow(
        /Failed to encode/,
      );
      expect(stopTrack).toHaveBeenCalled();
    });
  });
});
