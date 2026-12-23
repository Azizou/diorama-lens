import * as THREE from 'three';
import type { DioramaSide, FrameStyleConfig, FrameStyleId } from '../types/diorama';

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
  interiorDepth: number;
  outerWidth: number;
  outerHeight: number;
  glassZ: number;
  photoBaseZ: number;
  backWallZ: number;
  wallCenterZ: number;
}

export interface SidePanelTransform {
  width: number;
  height: number;
  position: [number, number, number];
  rotation: [number, number, number];
  displacementFactor: number;
  curvatureFactor: number;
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

export const MULTI_SIDE_CAMERA_CONSTRAINTS: CameraConstraints = {
  minAzimuthAngle: -0.78, // ~ -45 deg to peer into right wall
  maxAzimuthAngle: 0.78, // ~ +45 deg to peer into left wall
  minPolarAngle: Math.PI / 2 - 0.54, // ~ 59 deg to view floor
  maxPolarAngle: Math.PI / 2 + 0.5, // ~ 118 deg to view ceiling
  minDistance: 3.1,
  maxDistance: 8.8,
  defaultDistance: 6.1,
};

export function getCameraConstraints(isMultiSide: boolean): CameraConstraints {
  return isMultiSide ? MULTI_SIDE_CAMERA_CONSTRAINTS : CAMERA_CONSTRAINTS;
}

/**
 * Returns a camera position aimed comfortably at the specified diorama interior wall
 * while staying safely in front of the museum display glass.
 */
export function getSideFocusPose(
  side: DioramaSide,
  distance = MULTI_SIDE_CAMERA_CONSTRAINTS.defaultDistance,
): { x: number; y: number; z: number } {
  const azimuthBySide: Record<DioramaSide, number> = {
    back: 0,
    left: 0.58, // stand right of center to gaze into the left interior wall
    right: -0.58, // stand left of center to gaze into the right interior wall
    floor: 0,
    ceiling: 0,
  };
  const elevationBySide: Record<DioramaSide, number> = {
    back: 0.01,
    left: 0.04,
    right: 0.04,
    floor: 0.44, // stand higher to gaze down at the floor panel
    ceiling: -0.4, // stand lower to gaze up at the ceiling panel
  };

  const azimuth = azimuthBySide[side];
  const elevation = elevationBySide[side];
  const horiz = distance * Math.cos(elevation);

  return {
    x: Math.sin(azimuth) * horiz,
    y: Math.sin(elevation) * distance,
    z: Math.cos(azimuth) * horiz,
  };
}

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
 * Deepens the display cabinet when multi-side walls (left/right/floor/ceiling) are present.
 */
export function computeBoxDimensions(
  aspectRatio: number,
  maxWidth = 3.8,
  maxHeight = 2.85,
  multiSide = false,
): BoxDimensions {
  const safeRatio =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? Math.max(0.45, Math.min(2.4, aspectRatio))
      : 4 / 3;

  let photoWidth = maxWidth;
  let photoHeight = photoWidth / safeRatio;

  if (photoHeight > maxHeight) {
    photoHeight = maxHeight;
    photoWidth = photoHeight * safeRatio;
  }

  const frameThickness = 0.22;
  const boxDepth = multiSide ? 1.88 : 1.12;
  const outerWidth = photoWidth + frameThickness * 2;
  const outerHeight = photoHeight + frameThickness * 2;
  const glassZ = boxDepth * 0.44;
  const photoBaseZ = multiSide ? -boxDepth * 0.42 : -boxDepth * 0.34;
  const backWallZ = -boxDepth * 0.48;
  const interiorDepth = Math.max(0.6, glassZ - photoBaseZ - 0.06);
  const wallCenterZ = (photoBaseZ + glassZ - 0.06) / 2;

  return {
    photoWidth,
    photoHeight,
    frameThickness,
    boxDepth,
    interiorDepth,
    outerWidth,
    outerHeight,
    glassZ,
    photoBaseZ,
    backWallZ,
    wallCenterZ,
  };
}

/**
 * Computes 3D transform and panel sizing for each interior diorama side so displaced
 * relief meshes sit flush against the museum box walls and face inward toward the viewer.
 */
export function computeSidePanelTransform(
  side: DioramaSide,
  dims: BoxDimensions,
  hasAdjacentWalls = false,
): SidePanelTransform {
  const wallInset = 0.048;

  switch (side) {
    case 'left':
      return {
        width: dims.interiorDepth,
        height: dims.photoHeight - wallInset * 1.4,
        position: [-(dims.photoWidth / 2 - wallInset), 0, dims.wallCenterZ],
        rotation: [0, Math.PI / 2, 0],
        displacementFactor: 0.52,
        curvatureFactor: 0,
      };
    case 'right':
      return {
        width: dims.interiorDepth,
        height: dims.photoHeight - wallInset * 1.4,
        position: [dims.photoWidth / 2 - wallInset, 0, dims.wallCenterZ],
        rotation: [0, -Math.PI / 2, 0],
        displacementFactor: 0.52,
        curvatureFactor: 0,
      };
    case 'floor':
      return {
        width: dims.photoWidth - wallInset * 1.4,
        height: dims.interiorDepth,
        position: [0, -(dims.photoHeight / 2 - wallInset), dims.wallCenterZ],
        rotation: [-Math.PI / 2, 0, 0],
        displacementFactor: 0.48,
        curvatureFactor: 0,
      };
    case 'ceiling':
      return {
        width: dims.photoWidth - wallInset * 1.4,
        height: dims.interiorDepth,
        position: [0, dims.photoHeight / 2 - wallInset, dims.wallCenterZ],
        rotation: [Math.PI / 2, 0, 0],
        displacementFactor: 0.48,
        curvatureFactor: 0,
      };
    case 'back':
    default:
      return {
        width: dims.photoWidth,
        height: dims.photoHeight,
        position: [0, 0, dims.photoBaseZ],
        rotation: [0, 0, 0],
        displacementFactor: 1,
        curvatureFactor: hasAdjacentWalls ? 0.35 : 1,
      };
  }
}

export interface FocusObjectTransform {
  width: number;
  height: number;
  position: [number, number, number];
  displacementFactor: number;
}

/**
 * Computes 3D size and stage placement for a contour-isolated focus object floating
 * in the foreground plane between the curved backdrop and the front museum glass.
 */
export function computeFocusObjectTransform(
  objectAspectRatio: number,
  dims: BoxDimensions,
  options: {
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    stageDepth?: number;
  } = {},
): FocusObjectTransform {
  const safeAspect =
    Number.isFinite(objectAspectRatio) && objectAspectRatio > 0
      ? Math.max(0.35, Math.min(2.8, objectAspectRatio))
      : 1;
  const scale = Math.max(0.25, Math.min(1.25, options.scale ?? 0.68));
  const offsetX = Math.max(-0.85, Math.min(0.85, options.offsetX ?? 0));
  const offsetY = Math.max(-0.65, Math.min(0.65, options.offsetY ?? -0.08));
  const stageDepth = Math.max(0.1, Math.min(0.88, options.stageDepth ?? 0.5));

  const maxBoxHeight = dims.photoHeight * 0.84 * scale;
  const maxBoxWidth = dims.photoWidth * 0.82 * scale;

  let height = maxBoxHeight;
  let width = height * safeAspect;
  if (width > maxBoxWidth) {
    width = maxBoxWidth;
    height = width / safeAspect;
  }

  // Place cleanly in the open air between backdrop relief and front glass
  const minZ = dims.photoBaseZ + 0.34;
  const maxZ = dims.glassZ - 0.32;
  const z = minZ + (maxZ - minZ) * stageDepth;

  return {
    width,
    height,
    position: [offsetX * (dims.photoWidth * 0.36), offsetY * (dims.photoHeight * 0.34), z],
    displacementFactor: 0.42,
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
