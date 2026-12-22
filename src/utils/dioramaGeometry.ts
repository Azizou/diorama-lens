import * as THREE from 'three';
import type { FrameStyleConfig, FrameStyleId } from '../types/diorama';

export const FRAME_STYLES: Record<FrameStyleId, FrameStyleConfig> = {
  walnut: {
    id: 'walnut',
    name: 'Dark Walnut',
    subtitle: 'Natural History Cabinet',
    swatchHex: '#3e2719',
    outerColor: '#3a2416',
    grainColor: '#21130b',
    innerMatColor: '#181512',
    bevelAccentColor: '#9c7c46',
    roughness: 0.62,
    metalness: 0.08,
    grainPattern: 'wood',
  },
  ebony: {
    id: 'ebony',
    name: 'Ebonized Oak',
    subtitle: 'Modern Archive Box',
    swatchHex: '#1c1b1a',
    outerColor: '#1c1b1a',
    grainColor: '#0e0d0c',
    innerMatColor: '#121110',
    bevelAccentColor: '#696256',
    roughness: 0.56,
    metalness: 0.14,
    grainPattern: 'wood',
  },
  brass: {
    id: 'brass',
    name: 'Museum Brass',
    subtitle: 'Gilded Vitrine Case',
    swatchHex: '#9d7d43',
    outerColor: '#8d6f3b',
    grainColor: '#5c4620',
    innerMatColor: '#1a1714',
    bevelAccentColor: '#d1b274',
    roughness: 0.34,
    metalness: 0.78,
    grainPattern: 'brushed-metal',
  },
  ash: {
    id: 'ash',
    name: 'Gallery Ash',
    subtitle: 'Nordic Daylight Frame',
    swatchHex: '#8d7b66',
    outerColor: '#877560',
    grainColor: '#5e503f',
    innerMatColor: '#201e1a',
    bevelAccentColor: '#b9a68b',
    roughness: 0.68,
    metalness: 0.05,
    grainPattern: 'wood',
  },
};

export const FRAME_STYLE_LIST: FrameStyleConfig[] = [
  FRAME_STYLES.walnut,
  FRAME_STYLES.ebony,
  FRAME_STYLES.brass,
  FRAME_STYLES.ash,
];

export interface BoxDimensions {
  photoWidth: number;
  photoHeight: number;
  frameThickness: number;
  boxDepth: number;
  outerWidth: number;
  outerHeight: number;
  glassZ: number;
  photoBaseZ: number;
  backWallZ: number;
}

export interface CameraConstraints {
  minAzimuthAngle: number;
  maxAzimuthAngle: number;
  minPolarAngle: number;
  maxPolarAngle: number;
  minDistance: number;
  maxDistance: number;
  defaultDistance: number;
}

export const CAMERA_CONSTRAINTS: CameraConstraints = {
  minAzimuthAngle: -0.58, // ~ -33 deg
  maxAzimuthAngle: 0.58, // ~ +33 deg
  minPolarAngle: Math.PI / 2 - 0.42, // ~ 66 deg from top
  maxPolarAngle: Math.PI / 2 + 0.38, // ~ 112 deg from top
  minDistance: 3.2,
  maxDistance: 8.2,
  defaultDistance: 5.85,
};

/**
 * Converts a color temperature in Kelvin (2200K–7500K) to a hex color string
 * using Tanner Helland's blackbody approximation, calibrated for museum gallery spotlighting.
 */
export function kelvinToHex(kelvin: number): string {
  const clamped = Math.max(2000, Math.min(8000, kelvin));
  const temp = clamped / 100;

  let red: number;
  let green: number;
  let blue: number;

  if (temp <= 66) {
    red = 255;
    green = 99.4708025861 * Math.log(temp) - 161.1195681661;
    blue = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    red = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    green = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    blue = 255;
  }

  const toHex = (value: number): string =>
    Math.round(Math.max(0, Math.min(255, value)))
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

/**
 * Computes physical 3D shadowbox display case proportions for any photo aspect ratio.
 */
export function computeBoxDimensions(
  aspectRatio: number,
  maxWidth = 3.8,
  maxHeight = 2.85,
): BoxDimensions {
  const safeRatio = Number.isFinite(aspectRatio) && aspectRatio > 0 ? Math.max(0.45, Math.min(2.4, aspectRatio)) : 4 / 3;

  let photoWidth = maxWidth;
  let photoHeight = photoWidth / safeRatio;

  if (photoHeight > maxHeight) {
    photoHeight = maxHeight;
    photoWidth = photoHeight * safeRatio;
  }

  const frameThickness = 0.22;
  const boxDepth = 1.12;
  const outerWidth = photoWidth + frameThickness * 2;
  const outerHeight = photoHeight + frameThickness * 2;
  const glassZ = boxDepth * 0.44;
  const photoBaseZ = -boxDepth * 0.34;
  const backWallZ = -boxDepth * 0.48;

  return {
    photoWidth,
    photoHeight,
    frameThickness,
    boxDepth,
    outerWidth,
    outerHeight,
    glassZ,
    photoBaseZ,
    backWallZ,
  };
}

/**
 * Constructs a high-resolution PlaneGeometry with subtle concave cyclorama curvature
 * mimicking the forced-perspective curved backdrop of a natural history museum diorama.
 */
export function createCurvedDioramaGeometry(
  width: number,
  height: number,
  segmentsX = 180,
  segmentsY = 140,
  curvature = 0.18,
): THREE.PlaneGeometry {
  const safeSegX = Math.max(2, Math.round(segmentsX));
  const safeSegY = Math.max(2, Math.round(segmentsY));
  const safeCurvature = Math.max(0, Math.min(0.6, curvature));

  const geometry = new THREE.PlaneGeometry(width, height, safeSegX, safeSegY);
  const pos = geometry.attributes.position;
  const halfW = width / 2 || 1;
  const halfH = height / 2 || 1;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / halfW; // [-1, 1]
    const ny = y / halfH; // [-1, 1]

    // Concave alcove: center recedes slightly backward, side walls curve gently forward
    const curveZ = safeCurvature * (nx * nx * 0.82 + ny * ny * 0.18 - 0.35);
    pos.setZ(i, curveZ);
  }

  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Clamps azimuth and polar angles within realistic viewing angles in front of the display glass.
 */
export function clampViewingAngles(
  azimuth: number,
  polar: number,
  constraints: CameraConstraints = CAMERA_CONSTRAINTS,
): { azimuth: number; polar: number } {
  return {
    azimuth: Math.max(constraints.minAzimuthAngle, Math.min(constraints.maxAzimuthAngle, azimuth)),
    polar: Math.max(constraints.minPolarAngle, Math.min(constraints.maxPolarAngle, polar)),
  };
}

/**
 * Computes a seamless closed figure-8 parallax camera position for progress t in [0, 1].
 * Guarantees pose(0) === pose(1) for jitter-free looping video exports and Auto-Parallax mode.
 */
export function computeParallaxLoopPose(
  progress: number,
  baseDistance = CAMERA_CONSTRAINTS.defaultDistance,
): { x: number; y: number; z: number } {
  const theta = progress * Math.PI * 2;
  const azimuth = Math.sin(theta) * 0.34;
  const elevation = Math.sin(theta * 2) * 0.11;

  const horizontalRadius = baseDistance * Math.cos(elevation);
  const x = Math.sin(azimuth) * horizontalRadius;
  const y = Math.sin(elevation) * baseDistance;
  const z = Math.cos(azimuth) * horizontalRadius;

  return { x, y, z };
}

/**
 * Creates a procedural tactile wood-grain or brushed-brass CanvasTexture so the
 * museum frame has organic surface richness without external texture dependencies.
 */
export function createFrameSurfaceTexture(style: FrameStyleConfig): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.fillStyle = style.outerColor;
  ctx.fillRect(0, 0, 256, 256);

  if (style.grainPattern === 'wood') {
    for (let i = 0; i < 64; i++) {
      const y = (i / 64) * 256;
      const alpha = 0.08 + ((i * 19) % 10) * 0.015;
      ctx.strokeStyle = style.grainColor;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 256; x += 32) {
        const wave = Math.sin(x * 0.025 + i * 0.65) * 4.5;
        ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
  } else {
    // Fine brushed metal grain
    for (let i = 0; i < 140; i++) {
      const y = (i / 140) * 256;
      ctx.strokeStyle = i % 2 === 0 ? style.bevelAccentColor : style.grainColor;
      ctx.globalAlpha = 0.09 + (i % 5) * 0.015;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
