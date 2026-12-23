import type { ContourPoint, FocusContourConfig } from '../types/diorama';
import { applyBoxBlur, depthArrayToDataUrl } from './depthProcessing';

export interface ContourPixelBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cropWidth: number;
  cropHeight: number;
}

export interface CutoutBufferResult {
  rgba: Uint8ClampedArray;
  alphaMask: Float32Array;
  bounds: ContourPixelBounds;
  aspectRatio: number;
  hasContourMask: boolean;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/**
 * Creates a smooth elliptical contour in normalized [0, 1] coordinates—useful as
 * an instant starting mask around centered focus subjects.
 */
export function createEllipseContour(
  cx = 0.5,
  cy = 0.5,
  rx = 0.32,
  ry = 0.38,
  steps = 28,
): ContourPoint[] {
  const safeSteps = Math.max(6, Math.round(steps));
  const points: ContourPoint[] = [];
  for (let i = 0; i < safeSteps; i++) {
    const angle = (i / safeSteps) * Math.PI * 2;
    points.push({
      x: clamp01(cx + Math.cos(angle) * rx),
      y: clamp01(cy + Math.sin(angle) * ry),
    });
  }
  return points;
}

/**
 * Thins out densely sampled freehand pointer strokes while preserving contour corners.
 */
export function simplifyContourPoints(
  points: ContourPoint[],
  minDistance = 0.014,
): ContourPoint[] {
  if (points.length <= 2) {
    return points.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) }));
  }

  const minSq = minDistance * minDistance;
  const result: ContourPoint[] = [{ x: clamp01(points[0].x), y: clamp01(points[0].y) }];

  for (let i = 1; i < points.length; i++) {
    const prev = result[result.length - 1];
    const curr = { x: clamp01(points[i].x), y: clamp01(points[i].y) };
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    if (dx * dx + dy * dy >= minSq) {
      result.push(curr);
    }
  }

  return result;
}

/**
 * Standard ray-casting point-in-polygon test in pixel or normalized coordinates.
 */
export function isPointInPolygon(px: number, py: number, polygon: ContourPoint[]): boolean {
  if (polygon.length < 3) {
    return true;
  }

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Computes minimum Euclidean distance from point (px, py) to any edge of a closed polygon.
 */
export function distanceToPolygonEdges(px: number, py: number, polygon: ContourPoint[]): number {
  if (polygon.length < 2) {
    return 0;
  }

  let minDistSq = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const ax = polygon[j].x;
    const ay = polygon[j].y;
    const bx = polygon[i].x;
    const by = polygon[i].y;

    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    const t = lenSq > 1e-12 ? clamp01(((px - ax) * abx + (py - ay) * aby) / lenSq) : 0;
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const dx = px - cx;
    const dy = py - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq < minDistSq) {
      minDistSq = distSq;
    }
  }

  return Math.sqrt(minDistSq);
}

/**
 * Computes pixel bounding box of a normalized contour polygon with subtle margin for feathering.
 */
export function computeContourPixelBounds(
  polygon: ContourPoint[],
  width: number,
  height: number,
  padPx = 6,
): ContourPixelBounds {
  if (polygon.length < 3 || width <= 0 || height <= 0) {
    return {
      minX: 0,
      minY: 0,
      maxX: Math.max(0, width - 1),
      maxY: Math.max(0, height - 1),
      cropWidth: Math.max(1, width),
      cropHeight: Math.max(1, height),
    };
  }

  let minX = width - 1;
  let minY = height - 1;
  let maxX = 0;
  let maxY = 0;

  for (const pt of polygon) {
    const px = clamp01(pt.x) * (width - 1);
    const py = clamp01(pt.y) * (height - 1);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  const safePad = Math.max(0, Math.round(padPx));
  const clampedMinX = Math.max(0, Math.floor(minX) - safePad);
  const clampedMinY = Math.max(0, Math.floor(minY) - safePad);
  const clampedMaxX = Math.min(width - 1, Math.ceil(maxX) + safePad);
  const clampedMaxY = Math.min(height - 1, Math.ceil(maxY) + safePad);

  return {
    minX: clampedMinX,
    minY: clampedMinY,
    maxX: clampedMaxX,
    maxY: clampedMaxY,
    cropWidth: Math.max(1, clampedMaxX - clampedMinX + 1),
    cropHeight: Math.max(1, clampedMaxY - clampedMinY + 1),
  };
}

/**
 * Computes a smooth anti-aliased alpha matte over the cropped bounding box.
 * `trimPx` shifts the contour slightly inward to strip bright background fringe halos,
 * and `featherPx` creates a smooth transition at the cutout boundary.
 */
export function computeContourAlphaMask(
  bounds: ContourPixelBounds,
  fullWidth: number,
  fullHeight: number,
  contour: FocusContourConfig,
): Float32Array {
  const { cropWidth, cropHeight, minX, minY } = bounds;
  const total = cropWidth * cropHeight;
  const mask = new Float32Array(total);

  if (contour.points.length < 3) {
    mask.fill(1);
    return mask;
  }

  const pixelPolygon: ContourPoint[] = contour.points.map((pt) => ({
    x: clamp01(pt.x) * (fullWidth - 1),
    y: clamp01(pt.y) * (fullHeight - 1),
  }));

  const trim = Math.max(0, contour.trimPx);
  const feather = Math.max(1, contour.featherPx);
  const halfFeather = feather * 0.5;

  for (let cy = 0; cy < cropHeight; cy++) {
    const py = minY + cy;
    const rowOffset = cy * cropWidth;
    for (let cx = 0; cx < cropWidth; cx++) {
      const px = minX + cx;
      const inside = isPointInPolygon(px, py, pixelPolygon);
      const edgeDist = distanceToPolygonEdges(px, py, pixelPolygon);
      // Signed distance: positive inside contour, shifted inward by `trim` to strip edge halos
      const signedDist = (inside ? edgeDist : -edgeDist) - trim;

      if (signedDist >= halfFeather) {
        mask[rowOffset + cx] = 1;
      } else if (signedDist <= -halfFeather) {
        mask[rowOffset + cx] = 0;
      } else {
        mask[rowOffset + cx] = smoothstep01((signedDist + halfFeather) / feather);
      }
    }
  }

  return mask;
}

/**
 * Applies a contour cutout to an RGBA image buffer, cropping tightly around the selected
 * object and applying feathered edge-trimmed transparency so background artifacts vanish.
 */
export function applyContourCutoutToBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  contour: FocusContourConfig,
): CutoutBufferResult {
  const hasContourMask = contour.points.length >= 3;
  const bounds = hasContourMask
    ? computeContourPixelBounds(contour.points, width, height, Math.ceil(contour.featherPx * 0.5) + 4)
    : computeContourPixelBounds([], width, height, 0);

  const alphaMask = computeContourAlphaMask(bounds, width, height, contour);
  const { cropWidth, cropHeight, minX, minY } = bounds;
  const outRgba = new Uint8ClampedArray(cropWidth * cropHeight * 4);

  for (let cy = 0; cy < cropHeight; cy++) {
    const srcY = minY + cy;
    for (let cx = 0; cx < cropWidth; cx++) {
      const srcX = minX + cx;
      const srcIdx = (srcY * width + srcX) * 4;
      const dstPixel = cy * cropWidth + cx;
      const dstIdx = dstPixel * 4;

      const alpha = alphaMask[dstPixel];
      const srcAlpha = (rgba[srcIdx + 3] ?? 255) / 255;

      outRgba[dstIdx] = rgba[srcIdx] ?? 0;
      outRgba[dstIdx + 1] = rgba[srcIdx + 1] ?? 0;
      outRgba[dstIdx + 2] = rgba[srcIdx + 2] ?? 0;
      outRgba[dstIdx + 3] = Math.round(clamp01(alpha * srcAlpha) * 255);
    }
  }

  return {
    rgba: outRgba,
    alphaMask,
    bounds,
    aspectRatio: cropWidth / Math.max(1, cropHeight),
    hasContourMask,
  };
}

/**
 * Encodes a transparent RGBA cutout buffer to a PNG data URL.
 */
export function rgbaBufferToPngDataUrl(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for cutout PNG encoding.');
  }
  const imageData =
    typeof ImageData !== 'undefined'
      ? new ImageData(new Uint8ClampedArray(rgba), width, height)
      : (() => {
          const created = ctx.createImageData(width, height);
          created.data.set(rgba);
          return created;
        })();
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Samples and normalizes a raw monocular depth map strictly within the selected contour mask,
 * then tapers depth smoothly to 0 along the cutout perimeter so the isolated 3D object has
 * sculptural foreground relief with zero stretched background spikes.
 */
export function buildMaskedFocusDepthMapUrl(
  rawDepth: ArrayLike<number>,
  depthWidth: number,
  depthHeight: number,
  imageWidth: number,
  imageHeight: number,
  cutout: CutoutBufferResult,
): string {
  const { cropWidth, cropHeight, minX, minY } = cutout.bounds;
  const total = cropWidth * cropHeight;
  const sampled = new Float32Array(total);

  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let cy = 0; cy < cropHeight; cy++) {
    const v = imageHeight > 1 ? (minY + cy) / (imageHeight - 1) : 0;
    const dy = Math.min(depthHeight - 1, Math.max(0, Math.round(v * (depthHeight - 1))));
    const rowOffset = cy * cropWidth;

    for (let cx = 0; cx < cropWidth; cx++) {
      const u = imageWidth > 1 ? (minX + cx) / (imageWidth - 1) : 0;
      const dx = Math.min(depthWidth - 1, Math.max(0, Math.round(u * (depthWidth - 1))));
      const val = rawDepth[dy * depthWidth + dx] ?? 0;
      const idx = rowOffset + cx;
      sampled[idx] = val;

      // Normalize exclusively using pixels inside the focus object contour
      if (cutout.alphaMask[idx] >= 0.25 && Number.isFinite(val)) {
        if (val < minVal) minVal = val;
        if (val > maxVal) maxVal = val;
      }
    }
  }

  const normalized = new Float32Array(total);
  const valid = new Uint8Array(total);
  const range = maxVal - minVal;
  let interiorSum = 0;
  let interiorCount = 0;

  for (let i = 0; i < total; i++) {
    if (cutout.alphaMask[i] >= 0.25) {
      const rel =
        Number.isFinite(minVal) && range > 1e-6
          ? clamp01((sampled[i] - minVal) / range)
          : 0.5;
      normalized[i] = rel;
      valid[i] = 1;
      interiorSum += rel;
      interiorCount++;
    }
  }

  const fallbackDepth = interiorCount > 0 ? interiorSum / interiorCount : 0.5;

  // Dilate interior edge depth outward across transparent margin pixels so
  // Three.js displacementMap never creates a steep vertical cliff along the cutout rim.
  let currentVals = normalized;
  let currentValid = valid;
  const dilationPasses = Math.max(4, Math.min(18, Math.ceil(Math.max(cropWidth, cropHeight) * 0.04)));

  for (let pass = 0; pass < dilationPasses; pass++) {
    const nextVals = new Float32Array(currentVals);
    const nextValid = new Uint8Array(currentValid);
    let changed = false;

    for (let y = 0; y < cropHeight; y++) {
      const row = y * cropWidth;
      for (let x = 0; x < cropWidth; x++) {
        const idx = row + x;
        if (currentValid[idx]) continue;

        let sum = 0;
        let count = 0;
        if (x > 0 && currentValid[idx - 1]) {
          sum += currentVals[idx - 1];
          count++;
        }
        if (x + 1 < cropWidth && currentValid[idx + 1]) {
          sum += currentVals[idx + 1];
          count++;
        }
        if (y > 0 && currentValid[idx - cropWidth]) {
          sum += currentVals[idx - cropWidth];
          count++;
        }
        if (y + 1 < cropHeight && currentValid[idx + cropWidth]) {
          sum += currentVals[idx + cropWidth];
          count++;
        }

        if (count > 0) {
          nextVals[idx] = sum / count;
          nextValid[idx] = 1;
          changed = true;
        }
      }
    }

    currentVals = nextVals;
    currentValid = nextValid;
    if (!changed) break;
  }

  for (let i = 0; i < total; i++) {
    if (!currentValid[i]) {
      currentVals[i] = fallbackDepth;
    }
  }

  const smoothed = applyBoxBlur(currentVals, cropWidth, cropHeight, 2);
  return depthArrayToDataUrl(smoothed, cropWidth, cropHeight);
}
