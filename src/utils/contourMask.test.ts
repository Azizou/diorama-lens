import { describe, expect, it, vi } from 'vitest';
import {
  applyContourCutoutToBuffer,
  buildMaskedFocusDepthMapUrl,
  computeContourAlphaMask,
  computeContourPixelBounds,
  createEllipseContour,
  distanceToPolygonEdges,
  isPointInPolygon,
  rgbaBufferToPngDataUrl,
  simplifyContourPoints,
} from './contourMask';

describe('contourMask utilities', () => {
  it('generates clamped ellipse contours and simplifies dense freehand strokes', () => {
    const oval = createEllipseContour(0.5, 0.5, 0.3, 0.35, 16);
    expect(oval).toHaveLength(16);
    for (const pt of oval) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(1);
      expect(pt.y).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(1);
    }

    const tiny = simplifyContourPoints([
      { x: 0.1, y: 0.1 },
      { x: 0.101, y: 0.101 },
      { x: 0.5, y: 0.5 },
      { x: 0.502, y: 0.501 },
      { x: 0.8, y: 0.2 },
    ]);
    expect(tiny).toHaveLength(3);
    expect(simplifyContourPoints([{ x: 0.2, y: 0.3 }])).toHaveLength(1);
  });

  it('evaluates point-in-polygon and edge distance accurately', () => {
    const square = [
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      { x: 30, y: 30 },
      { x: 10, y: 30 },
    ];
    expect(isPointInPolygon(20, 20, square)).toBe(true);
    expect(isPointInPolygon(5, 5, square)).toBe(false);
    expect(isPointInPolygon(20, 20, [{ x: 0, y: 0 }])).toBe(true);

    expect(distanceToPolygonEdges(20, 10, square)).toBeCloseTo(0, 4);
    expect(distanceToPolygonEdges(20, 15, square)).toBeCloseTo(5, 4);
    expect(distanceToPolygonEdges(5, 5, [{ x: 0, y: 0 }])).toBe(0);
  });

  it('computes cropped pixel bounds, feathered alpha matte, and inward trim', () => {
    const squareNorm = [
      { x: 0.25, y: 0.25 },
      { x: 0.75, y: 0.25 },
      { x: 0.75, y: 0.75 },
      { x: 0.25, y: 0.75 },
    ];
    const bounds = computeContourPixelBounds(squareNorm, 40, 40, 2);
    expect(bounds.cropWidth).toBeLessThan(40);
    expect(bounds.cropHeight).toBeLessThan(40);

    const mask = computeContourAlphaMask(bounds, 40, 40, {
      points: squareNorm,
      featherPx: 4,
      trimPx: 2,
    });
    // Corner pixel of cropped box is outside the trimmed polygon
    expect(mask[0]).toBe(0);
    // Center pixel is fully opaque inside
    const centerIdx =
      Math.floor(bounds.cropHeight / 2) * bounds.cropWidth + Math.floor(bounds.cropWidth / 2);
    expect(mask[centerIdx]).toBe(1);

    // Unmasked fallback keeps full frame opaque
    const fullBounds = computeContourPixelBounds([], 10, 10, 0);
    const fullMask = computeContourAlphaMask(fullBounds, 10, 10, {
      points: [],
      featherPx: 4,
      trimPx: 0,
    });
    expect(fullMask[0]).toBe(1);
  });

  it('crops RGBA buffer with contour transparency and normalizes depth strictly inside mask', () => {
    const width = 64;
    const height = 64;
    const rgba = new Uint8ClampedArray(width * height * 4).fill(220);
    const contour = {
      points: createEllipseContour(0.5, 0.5, 0.25, 0.25, 16),
      featherPx: 3,
      trimPx: 1,
    };

    const cutout = applyContourCutoutToBuffer(rgba, width, height, contour);
    expect(cutout.hasContourMask).toBe(true);
    expect(cutout.bounds.cropWidth).toBeLessThan(width);
    // Corner alpha is 0 (transparent background)
    expect(cutout.rgba[3]).toBe(0);

    const pngUrl = rgbaBufferToPngDataUrl(
      cutout.rgba,
      cutout.bounds.cropWidth,
      cutout.bounds.cropHeight,
    );
    expect(pngUrl).toMatch(/^data:image\/png;base64,/);

    // Raw depth has huge background spike (9999) outside contour — should be ignored
    const rawDepth = new Float32Array(width * height).fill(9999);
    for (let y = 16; y <= 48; y++) {
      for (let x = 16; x <= 48; x++) {
        rawDepth[y * width + x] = x + y;
      }
    }

    const depthUrl = buildMaskedFocusDepthMapUrl(rawDepth, width, height, width, height, cutout);
    expect(depthUrl).toMatch(/^data:image\/png;base64,/);

    // Flat depth inside contour also handled cleanly
    const flatDepth = new Float32Array(width * height).fill(5);
    const flatUrl = buildMaskedFocusDepthMapUrl(flatDepth, width, height, width, height, cutout);
    expect(flatUrl).toMatch(/^data:image\/png;base64,/);

    // Unmasked full image pass-through
    const unmasked = applyContourCutoutToBuffer(rgba, width, height, {
      points: [],
      featherPx: 0,
      trimPx: 0,
    });
    expect(unmasked.hasContourMask).toBe(false);
    expect(unmasked.bounds.cropWidth).toBe(width);

    const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
    expect(() => rgbaBufferToPngDataUrl(unmasked.rgba, width, height)).toThrow(
      /Unable to acquire 2D canvas context/,
    );
    ctxSpy.mockRestore();
  });
});
