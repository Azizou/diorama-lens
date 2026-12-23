import { describe, expect, it, vi } from 'vitest';
import {
  CAMERA_CONSTRAINTS,
  clampViewingAngles,
  computeBoxDimensions,
  computeFocusObjectTransform,
  computeParallaxLoopPose,
  computeSidePanelTransform,
  createCurvedDioramaGeometry,
  createFrameSurfaceTexture,
  FRAME_STYLE_LIST,
  FRAME_STYLES,
  getCameraConstraints,
  getSideFocusPose,
  kelvinToHex,
  MULTI_SIDE_CAMERA_CONSTRAINTS,
} from './dioramaGeometry';

describe('dioramaGeometry utilities', () => {
  describe('kelvinToHex', () => {
    it('returns warm amber tones at 2700K and cooler daylight at 6500K+', () => {
      const warm = kelvinToHex(2700);
      const neutral = kelvinToHex(4800);
      const cool = kelvinToHex(7200);

      expect(warm).toMatch(/^#[0-9a-f]{6}$/);
      expect(neutral).toMatch(/^#[0-9a-f]{6}$/);
      expect(cool).toMatch(/^#[0-9a-f]{6}$/);

      // Warm tungsten has much higher red than blue
      const warmR = parseInt(warm.slice(1, 3), 16);
      const warmB = parseInt(warm.slice(5, 7), 16);
      expect(warmR).toBeGreaterThan(warmB + 70);

      // Cool high-Kelvin light has max blue
      const coolB = parseInt(cool.slice(5, 7), 16);
      expect(coolB).toBe(255);
    });

    it('clamps out-of-range Kelvin inputs cleanly', () => {
      expect(kelvinToHex(500)).toBe(kelvinToHex(2000));
      expect(kelvinToHex(15000)).toBe(kelvinToHex(8000));
    });
  });

  describe('computeBoxDimensions & multi-side panel transforms', () => {
    it('fits landscape, portrait, square, and invalid aspect ratios safely', () => {
      const landscape = computeBoxDimensions(16 / 9);
      expect(landscape.photoWidth).toBeCloseTo(3.8, 3);
      expect(landscape.photoHeight).toBeLessThan(landscape.photoWidth);
      expect(landscape.glassZ).toBeGreaterThan(landscape.photoBaseZ);
      expect(landscape.photoBaseZ).toBeGreaterThan(landscape.backWallZ);

      const portrait = computeBoxDimensions(3 / 4);
      expect(portrait.photoHeight).toBeCloseTo(2.85, 3);
      expect(portrait.photoWidth).toBeLessThan(portrait.photoHeight);

      const fallback = computeBoxDimensions(Number.NaN);
      expect(fallback.photoWidth / fallback.photoHeight).toBeCloseTo(4 / 3, 2);

      const deepBox = computeBoxDimensions(4 / 3, 3.8, 2.85, true);
      expect(deepBox.boxDepth).toBeGreaterThan(landscape.boxDepth);
      expect(deepBox.interiorDepth).toBeGreaterThan(1.2);
      // Max cyclorama recession at curvature=0.45 is 0.45 * 0.35 = 0.1575
      expect(landscape.photoBaseZ - landscape.backWallZ).toBeGreaterThan(0.16);
      expect(deepBox.photoBaseZ - deepBox.backWallZ).toBeGreaterThan(0.25);
    });

    it('computes inward-facing transforms for all five diorama sides', () => {
      const dims = computeBoxDimensions(4 / 3, 3.8, 2.85, true);
      const backSingle = computeSidePanelTransform('back', dims, false);
      const backMulti = computeSidePanelTransform('back', dims, true);
      const left = computeSidePanelTransform('left', dims, true);
      const right = computeSidePanelTransform('right', dims, true);
      const floor = computeSidePanelTransform('floor', dims, true);
      const ceiling = computeSidePanelTransform('ceiling', dims, true);

      expect(backSingle.curvatureFactor).toBe(1);
      expect(backMulti.curvatureFactor).toBeLessThan(1);
      expect(left.position[0]).toBeLessThan(0);
      expect(left.rotation[1]).toBeCloseTo(Math.PI / 2, 5);
      expect(right.position[0]).toBeGreaterThan(0);
      expect(right.rotation[1]).toBeCloseTo(-Math.PI / 2, 5);
      expect(floor.position[1]).toBeLessThan(0);
      expect(floor.rotation[0]).toBeCloseTo(-Math.PI / 2, 5);
      expect(ceiling.position[1]).toBeGreaterThan(0);
      expect(ceiling.rotation[0]).toBeCloseTo(Math.PI / 2, 5);
    });

    it('provides expanded camera constraints and per-side focus poses for multi-side boxes', () => {
      expect(getCameraConstraints(false)).toEqual(CAMERA_CONSTRAINTS);
      expect(getCameraConstraints(true)).toEqual(MULTI_SIDE_CAMERA_CONSTRAINTS);
      expect(MULTI_SIDE_CAMERA_CONSTRAINTS.maxAzimuthAngle).toBeGreaterThan(
        CAMERA_CONSTRAINTS.maxAzimuthAngle,
      );

      expect(getSideFocusPose('left').x).toBeGreaterThan(1);
      expect(getSideFocusPose('right').x).toBeLessThan(-1);
      expect(getSideFocusPose('floor').y).toBeGreaterThan(1);
      expect(getSideFocusPose('ceiling').y).toBeLessThan(-1);
      expect(Math.abs(getSideFocusPose('back').x)).toBeCloseTo(0, 5);
    });

    it('places focus objects in foreground Z space between backdrop and display glass', () => {
      const dims = computeBoxDimensions(4 / 3, 3.8, 2.85, true);
      const portraitObj = computeFocusObjectTransform(0.7, dims, {
        scale: 0.7,
        offsetX: 0.2,
        offsetY: -0.1,
        stageDepth: 0.5,
      });
      const wideObj = computeFocusObjectTransform(2.5, dims, { scale: 1.0, stageDepth: 0.8 });

      expect(portraitObj.position[2]).toBeGreaterThan(dims.photoBaseZ);
      expect(portraitObj.position[2]).toBeLessThan(dims.glassZ);
      expect(wideObj.width).toBeLessThanOrEqual(dims.photoWidth);
      expect(wideObj.position[2]).toBeGreaterThan(portraitObj.position[2]);
    });
  });

  describe('createCurvedDioramaGeometry', () => {
    it('curves outer left/right edges forward relative to center alcove', () => {
      const geom = createCurvedDioramaGeometry(4, 3, 10, 10, 0.25);
      const pos = geom.attributes.position;

      let centerZ = 0;
      let edgeZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) {
          centerZ = z;
        }
        if (Math.abs(Math.abs(x) - 2) < 0.01 && Math.abs(y) < 0.01) {
          edgeZ = Math.max(edgeZ, z);
        }
      }

      expect(edgeZ).toBeGreaterThan(centerZ);
      expect(geom.attributes.normal).toBeDefined();
      geom.dispose();
    });

    it('produces a flat plane when curvature is 0', () => {
      const geom = createCurvedDioramaGeometry(2, 2, 4, 4, 0);
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        expect(pos.getZ(i)).toBeCloseTo(0, 6);
      }
      geom.dispose();
    });
  });

  describe('clampViewingAngles & computeParallaxLoopPose', () => {
    it('clamps viewing angles inside realistic front-of-glass cone', () => {
      const extremeLow = clampViewingAngles(-5, 0);
      expect(extremeLow.azimuth).toBe(CAMERA_CONSTRAINTS.minAzimuthAngle);
      expect(extremeLow.polar).toBe(CAMERA_CONSTRAINTS.minPolarAngle);

      const extremeHigh = clampViewingAngles(5, Math.PI);
      expect(extremeHigh.azimuth).toBe(CAMERA_CONSTRAINTS.maxAzimuthAngle);
      expect(extremeHigh.polar).toBe(CAMERA_CONSTRAINTS.maxPolarAngle);

      const mid = clampViewingAngles(0.1, Math.PI / 2);
      expect(mid.azimuth).toBe(0.1);
      expect(mid.polar).toBe(Math.PI / 2);
    });

    it('forms a seamless closed figure-8 loop where progress 0 equals progress 1', () => {
      const start = computeParallaxLoopPose(0, 5.0);
      const end = computeParallaxLoopPose(1, 5.0);
      const quarter = computeParallaxLoopPose(0.25, 5.0);

      expect(start.x).toBeCloseTo(end.x, 5);
      expect(start.y).toBeCloseTo(end.y, 5);
      expect(start.z).toBeCloseTo(end.z, 5);

      // Quarter-way into loop has significant horizontal shift
      expect(Math.abs(quarter.x)).toBeGreaterThan(1.2);
      // Maintains constant orbital distance
      const dist = Math.hypot(quarter.x, quarter.y, quarter.z);
      expect(dist).toBeCloseTo(5.0, 4);
    });
  });

  describe('createFrameSurfaceTexture', () => {
    it('generates procedural textures for both wood and brushed metal styles', () => {
      expect(FRAME_STYLE_LIST.length).toBe(4);
      const woodTex = createFrameSurfaceTexture(FRAME_STYLES.walnut);
      const metalTex = createFrameSurfaceTexture(FRAME_STYLES.brass);

      expect(woodTex).not.toBeNull();
      expect(metalTex).not.toBeNull();
      woodTex?.dispose();
      metalTex?.dispose();
    });

    it('returns null when 2D canvas context is unavailable', () => {
      const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null);
      expect(createFrameSurfaceTexture(FRAME_STYLES.ebony)).toBeNull();
      spy.mockRestore();
    });
  });
});
