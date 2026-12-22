import { describe, expect, it, vi } from 'vitest';
import {
  applyBoxBlur,
  applyEdgeClamping,
  buildDioramaDepthMapUrl,
  depthArrayToDataUrl,
  depthToGrayscaleRgba,
  generateHeuristicDepthMap,
  normalizeDepthValues,
} from './depthProcessing';

describe('depthProcessing utilities', () => {
  describe('normalizeDepthValues', () => {
    it('normalizes raw values into [0, 1] range', () => {
      const result = normalizeDepthValues([10, 20, 30, 50], 2, 2);
      expect(Array.from(result)).toEqual([0, 0.25, 0.5, 1]);
    });

    it('supports inversion and contrast gamma', () => {
      const result = normalizeDepthValues([0, 50, 100, 100], 2, 2, {
        invert: true,
        contrastGamma: 2,
      });
      expect(result[0]).toBeCloseTo(1, 5);
      expect(result[1]).toBeCloseTo(0.25, 5);
      expect(result[2]).toBeCloseTo(0, 5);
    });

    it('fills flat depth maps with 0.5 instead of NaN', () => {
      const result = normalizeDepthValues([42, 42, 42, 42], 2, 2);
      expect(Array.from(result)).toEqual([0.5, 0.5, 0.5, 0.5]);
    });

    it('handles non-finite and empty inputs gracefully', () => {
      expect(normalizeDepthValues([], 0, 0).length).toBe(0);
      const nanOnly = normalizeDepthValues([Number.NaN, Number.POSITIVE_INFINITY], 2, 1);
      expect(Array.from(nanOnly)).toEqual([0.5, 0.5]);

      const mixed = normalizeDepthValues([Number.NaN, 10, 20, 30], 2, 2);
      expect(mixed[0]).toBe(0);
      expect(mixed[3]).toBe(1);
    });
  });

  describe('applyBoxBlur', () => {
    it('smooths a single-pixel center spike', () => {
      const input = new Float32Array(9);
      input[4] = 1; // 3x3 center spike
      const blurred = applyBoxBlur(input, 3, 3, 1);
      expect(blurred[4]).toBeCloseTo(1 / 9, 4);
      expect(blurred[0]).toBeGreaterThan(0);
    });

    it('returns an unchanged copy when radius <= 0 or dimensions empty', () => {
      const input = new Float32Array([0.1, 0.9]);
      const copy = applyBoxBlur(input, 2, 1, 0);
      expect(Array.from(copy)).toEqual(Array.from(input));
      expect(copy).not.toBe(input);
    });
  });

  describe('applyEdgeClamping', () => {
    it('clamps outer perimeter pixels to 0 while keeping interior relief intact', () => {
      const width = 20;
      const height = 20;
      const flat = new Float32Array(width * height).fill(1);
      const clamped = applyEdgeClamping(flat, width, height, 0.15);

      // Perimeter edges must be 0
      expect(clamped[0]).toBe(0);
      expect(clamped[width - 1]).toBe(0);
      expect(clamped[(height - 1) * width]).toBe(0);
      expect(clamped[width * height - 1]).toBe(0);

      // Center remains 1.0
      const centerIdx = Math.floor(height / 2) * width + Math.floor(width / 2);
      expect(clamped[centerIdx]).toBeCloseTo(1, 5);
    });

    it('handles tiny 1x1 buffers cleanly', () => {
      const single = new Float32Array([0.8]);
      const out = applyEdgeClamping(single, 1, 1);
      expect(out[0]).toBeCloseTo(0.8, 5);
    });
  });

  describe('depthToGrayscaleRgba & encoding', () => {
    it('converts normalized floats to grayscale RGBA bytes', () => {
      const rgba = depthToGrayscaleRgba(new Float32Array([0, 0.5, 1, 1.5]), 2, 2);
      expect(Array.from(rgba.slice(0, 4))).toEqual([0, 0, 0, 255]);
      expect(Array.from(rgba.slice(4, 8))).toEqual([128, 128, 128, 255]);
      expect(Array.from(rgba.slice(8, 12))).toEqual([255, 255, 255, 255]);
      expect(Array.from(rgba.slice(12, 16))).toEqual([255, 255, 255, 255]);
    });

    it('encodes depth arrays to PNG data URLs and runs full build pipeline', () => {
      const url = buildDioramaDepthMapUrl([0, 10, 20, 30, 40, 50, 60, 70, 80], 3, 3);
      expect(url).toMatch(/^data:image\/png;base64,/);
    });

    it('throws a clear error if 2D canvas context is unavailable', () => {
      const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
      expect(() => depthArrayToDataUrl(new Float32Array([0.5]), 1, 1)).toThrow(
        /Unable to acquire 2D canvas context/,
      );
      spy.mockRestore();
    });
  });

  describe('generateHeuristicDepthMap', () => {
    it('produces stronger foreground values near bottom-center than top corners', () => {
      const width = 16;
      const height = 16;
      const rgba = new Uint8ClampedArray(width * height * 4).fill(180);
      const depth = generateHeuristicDepthMap(rgba, width, height);

      expect(depth.length).toBe(width * height);
      const topCorner = depth[0];
      const lowerCenter = depth[Math.floor(height * 0.72) * width + Math.floor(width / 2)];
      expect(topCorner).toBe(0); // edge-clamped
      expect(lowerCenter).toBeGreaterThan(0.5);
    });

    it('handles empty dimensions safely', () => {
      expect(generateHeuristicDepthMap(new Uint8ClampedArray(0), 0, 0).length).toBe(0);
    });
  });
});
