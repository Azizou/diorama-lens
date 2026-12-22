export interface NormalizeDepthOptions {
  invert?: boolean;
  contrastGamma?: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x < edge0 ? 0 : 1;
  }
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Normalizes a raw monocular depth map into the [0, 1] range where
 * 1.0 represents the closest foreground relief and 0.0 represents the deepest backdrop.
 */
export function normalizeDepthValues(
  raw: ArrayLike<number>,
  width: number,
  height: number,
  options: NormalizeDepthOptions = {},
): Float32Array {
  const total = Math.max(0, width * height);
  const result = new Float32Array(total);
  if (total === 0 || raw.length === 0) {
    return result;
  }

  const count = Math.min(total, raw.length);
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let i = 0; i < count; i++) {
    const v = raw[i];
    if (Number.isFinite(v)) {
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    result.fill(0.5);
    return result;
  }

  const range = maxVal - minVal;
  const { invert = false, contrastGamma = 1 } = options;

  if (range < 1e-7) {
    result.fill(0.5);
    return result;
  }

  for (let i = 0; i < count; i++) {
    const v = Number.isFinite(raw[i]) ? raw[i] : minVal;
    let normalized = (v - minVal) / range;
    if (invert) {
      normalized = 1 - normalized;
    }
    if (contrastGamma !== 1 && contrastGamma > 0) {
      normalized = Math.pow(Math.max(0, Math.min(1, normalized)), contrastGamma);
    }
    result[i] = Math.max(0, Math.min(1, normalized));
  }

  return result;
}

/**
 * Applies a fast separable two-pass box blur to soften noisy single-pixel depth spikes
 * while preserving broad museum diorama relief contours.
 */
export function applyBoxBlur(
  data: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const safeRadius = Math.floor(radius);
  if (safeRadius <= 0 || width <= 0 || height <= 0 || data.length === 0) {
    return new Float32Array(data);
  }

  const temp = new Float32Array(data.length);
  const out = new Float32Array(data.length);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      const startX = Math.max(0, x - safeRadius);
      const endX = Math.min(width - 1, x + safeRadius);
      for (let kx = startX; kx <= endX; kx++) {
        sum += data[rowOffset + kx];
        count++;
      }
      temp[rowOffset + x] = count > 0 ? sum / count : data[rowOffset + x];
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    const startY = Math.max(0, y - safeRadius);
    const endY = Math.min(height - 1, y + safeRadius);
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let ky = startY; ky <= endY; ky++) {
        sum += temp[ky * width + x];
        count++;
      }
      out[y * width + x] = count > 0 ? sum / count : temp[y * width + x];
    }
  }

  return out;
}

/**
 * Smoothly clamps the outer perimeter of the depth map toward 0 so the displaced
 * photograph seals cleanly into the recessed museum shadowbox walls without edge tears.
 */
export function applyEdgeClamping(
  data: Float32Array,
  width: number,
  height: number,
  marginRatio = 0.055,
): Float32Array {
  const clamped = new Float32Array(data.length);
  if (width <= 1 || height <= 1 || data.length === 0) {
    clamped.set(data);
    return clamped;
  }

  const safeMargin = Math.max(0.001, Math.min(0.45, marginRatio));

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    const distY = Math.min(v, 1 - v);
    const weightY = smoothstep(0, safeMargin, distY);

    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const distX = Math.min(u, 1 - u);
      const weightX = smoothstep(0, safeMargin, distX);

      const idx = y * width + x;
      clamped[idx] = data[idx] * weightX * weightY;
    }
  }

  return clamped;
}

/**
 * Converts a normalized [0, 1] depth array into an RGBA Uint8ClampedArray for canvas/texture output.
 */
export function depthToGrayscaleRgba(
  normalized: Float32Array,
  width: number,
  height: number,
): Uint8ClampedArray {
  const total = Math.max(0, width * height);
  const rgba = new Uint8ClampedArray(total * 4);
  const count = Math.min(total, normalized.length);

  for (let i = 0; i < count; i++) {
    const byte = Math.round(Math.max(0, Math.min(1, normalized[i])) * 255);
    const offset = i * 4;
    rgba[offset] = byte;
    rgba[offset + 1] = byte;
    rgba[offset + 2] = byte;
    rgba[offset + 3] = 255;
  }

  return rgba;
}

/**
 * Generates an offline perceptual heuristic depth map when the neural network cannot be
 * reached on first run, combining vertical perspective cues, center prominence, and micro-relief.
 */
export function generateHeuristicDepthMap(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array {
  const total = Math.max(0, width * height);
  const raw = new Float32Array(total);
  if (total === 0) {
    return raw;
  }

  for (let y = 0; y < height; y++) {
    const v = height > 1 ? y / (height - 1) : 0.5;
    // Ground plane at bottom tends to be closer than sky at top
    const verticalPrior = Math.pow(v, 1.25) * 0.58;

    for (let x = 0; x < width; x++) {
      const u = width > 1 ? x / (width - 1) : 0.5;
      const dx = (u - 0.5) * 1.4;
      const dy = (v - 0.58) * 1.5;
      const centerSubject = Math.exp(-(dx * dx + dy * dy) * 1.35) * 0.28;

      const idx = y * width + x;
      const offset = idx * 4;
      const r = (rgba[offset] ?? 0) / 255;
      const g = (rgba[offset + 1] ?? 0) / 255;
      const b = (rgba[offset + 2] ?? 0) / 255;
      const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
      const warmChroma = Math.max(0, r - b) * 0.12;

      raw[idx] = verticalPrior + centerSubject + luminance * 0.14 + warmChroma;
    }
  }

  const normalized = normalizeDepthValues(raw, width, height);
  const smoothed = applyBoxBlur(normalized, width, height, 2);
  return applyEdgeClamping(smoothed, width, height, 0.055);
}

/**
 * Renders a normalized [0, 1] depth buffer to a PNG data URL for Three.js displacementMap usage.
 */
export function depthArrayToDataUrl(
  normalized: Float32Array,
  width: number,
  height: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for depth map encoding.');
  }
  const rgba = depthToGrayscaleRgba(normalized, width, height);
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
 * Full post-processing pipeline for monocular depth inference output:
 * normalize -> subtle bilateral-style box smooth -> museum shadowbox edge-clamping -> PNG data URL.
 */
export function buildDioramaDepthMapUrl(
  raw: ArrayLike<number>,
  width: number,
  height: number,
  options: { blurRadius?: number; edgeMarginRatio?: number; contrastGamma?: number } = {},
): string {
  const { blurRadius = 2, edgeMarginRatio = 0.055, contrastGamma = 1.05 } = options;
  const normalized = normalizeDepthValues(raw, width, height, { contrastGamma });
  const smoothed = applyBoxBlur(normalized, width, height, blurRadius);
  const clamped = applyEdgeClamping(smoothed, width, height, edgeMarginRatio);
  return depthArrayToDataUrl(clamped, width, height);
}
