import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DIORAMA_SETTINGS, type DioramaAsset } from '../types/diorama';

const frameCallbacks: Array<(state: unknown, delta: number) => void> = [];
let shouldThrowInCanvas = false;

const mockCamera = new THREE.PerspectiveCamera(38, 1.33, 0.1, 40);
mockCamera.position.set(0, 0.05, 5.1);

vi.mock('@react-three/fiber', () => ({
  Canvas: ({
    children,
    onCreated,
  }: {
    children: ReactNode;
    onCreated?: (ctx: { gl: { domElement: HTMLCanvasElement } }) => void;
  }) => {
    if (shouldThrowInCanvas) {
      throw new Error('WebGL context unavailable');
    }
    const canvas = document.createElement('canvas');
    onCreated?.({ gl: { domElement: canvas } });
    return <div data-testid="mock-r3f-canvas">{children}</div>;
  },
  useThree: () => ({ camera: mockCamera }),
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    frameCallbacks.push(cb);
  },
}));

vi.mock('@react-three/drei', () => ({
  OrbitControls: () => <div data-testid="mock-orbit-controls" />,
}));

import { DioramaScene } from './DioramaScene';

const sampleAsset: DioramaAsset = {
  id: 'plate-1',
  title: 'Highland Stag',
  imageUrl: 'data:image/jpeg;base64,PHOTO',
  depthMapUrl: 'data:image/png;base64,DEPTH',
  width: 1200,
  height: 900,
  aspectRatio: 4 / 3,
  backend: 'webgpu',
  modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
  sides: {
    back: {
      side: 'back',
      title: 'Highland Stag',
      imageUrl: 'data:image/jpeg;base64,PHOTO',
      depthMapUrl: 'data:image/png;base64,DEPTH',
      width: 1200,
      height: 900,
      aspectRatio: 4 / 3,
      backend: 'webgpu',
      modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
    },
  },
};

describe('DioramaScene component', () => {
  afterEach(() => {
    frameCallbacks.length = 0;
    shouldThrowInCanvas = false;
    vi.restoreAllMocks();
  });

  it('renders shadowbox scene, notifies canvas readiness, and drives export/auto/gyro frames', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, 'load')
      .mockImplementation((_url, onLoad) => {
        const tex = new THREE.Texture();
        onLoad?.(tex);
        return tex;
      });

    const onCanvasReady = vi.fn();
    const exportPoseRef: { current: number | null } = { current: null };

    const { rerender, unmount } = render(
      <DioramaScene
        asset={sampleAsset}
        settings={{ ...DEFAULT_DIORAMA_SETTINGS, autoParallax: true }}
        gyroEnabled={false}
        gyroTilt={{ x: 0, y: 0 }}
        resetSignal={0}
        exportPoseProgressRef={exportPoseRef}
        onCanvasReady={onCanvasReady}
      />,
    );

    expect(screen.getByTestId('diorama-viewport')).toBeInTheDocument();
    expect(screen.getByTestId('mock-r3f-canvas')).toBeInTheDocument();
    expect(onCanvasReady).toHaveBeenCalledWith(expect.any(HTMLCanvasElement));

    // Drive auto-parallax frame tick
    const latestFrame = frameCallbacks[frameCallbacks.length - 1];
    expect(latestFrame).toBeDefined();
    latestFrame({}, 0.05);

    // Drive video export pose tick
    exportPoseRef.current = 0.25;
    latestFrame({}, 0.016);
    expect(Math.abs(mockCamera.position.x)).toBeGreaterThan(1);

    // Drive gyroscope parallax tick + depth map preview mode + zero glass
    exportPoseRef.current = null;
    rerender(
      <DioramaScene
        asset={sampleAsset}
        settings={{
          ...DEFAULT_DIORAMA_SETTINGS,
          autoParallax: false,
          showDepthMap: true,
          glassReflection: 0,
        }}
        gyroEnabled={true}
        gyroTilt={{ x: 0.5, y: -0.25 }}
        resetSignal={1}
        exportPoseProgressRef={exportPoseRef}
        onCanvasReady={onCanvasReady}
      />,
    );

    const gyroFrame = frameCallbacks[frameCallbacks.length - 1];
    gyroFrame({}, 0.1);
    expect(mockCamera.position.x).toBeGreaterThan(0);

    unmount();
    expect(onCanvasReady).toHaveBeenLastCalledWith(null);
    loadSpy.mockRestore();
    consoleErr.mockRestore();
  });

  it('shows flat archival preview via ErrorBoundary if WebGL fails', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    shouldThrowInCanvas = true;

    render(
      <DioramaScene
        asset={sampleAsset}
        settings={DEFAULT_DIORAMA_SETTINGS}
        gyroEnabled={false}
        gyroTilt={{ x: 0, y: 0 }}
        resetSignal={0}
        exportPoseProgressRef={{ current: null }}
      />,
    );

    expect(screen.getByText(/WebGL 3D rendering is unavailable/i)).toBeInTheDocument();
    expect(screen.getByAltText('Highland Stag')).toBeInTheDocument();
    consoleErr.mockRestore();
  });

  it('handles texture load failure and late async disposal cleanly', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pendingLoads: Array<() => void> = [];
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, 'load')
      .mockImplementation((_url, onLoad, _onProgress, onError) => {
        const tex = new THREE.Texture();
        if (pendingLoads.length === 0) {
          onError?.(new Error('404'));
        } else {
          pendingLoads.push(() => onLoad?.(tex));
        }
        return tex;
      });

    const { unmount } = render(
      <DioramaScene
        asset={sampleAsset}
        settings={DEFAULT_DIORAMA_SETTINGS}
        gyroEnabled={false}
        gyroTilt={{ x: 0, y: 0 }}
        resetSignal={0}
        exportPoseProgressRef={{ current: null }}
      />,
    );

    unmount();
    for (const cb of pendingLoads) {
      cb();
    }
    loadSpy.mockRestore();
    consoleErr.mockRestore();
  });

  it('transitions relief material from placeholder to textured state when async image texture loads', async () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pendingCallbacks: Array<() => void> = [];
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, 'load')
      .mockImplementation((_url, onLoad) => {
        const tex = new THREE.Texture();
        pendingCallbacks.push(() => onLoad?.(tex));
        return tex;
      });

    const { container } = render(
      <DioramaScene
        asset={{
          ...sampleAsset,
          imageUrl: 'https://example.com/photo.jpg',
          sides: {},
        }}
        settings={DEFAULT_DIORAMA_SETTINGS}
        gyroEnabled={false}
        gyroTilt={{ x: 0, y: 0 }}
        resetSignal={0}
        exportPoseProgressRef={{ current: null }}
      />,
    );

    const reliefMesh = container.querySelector('[name="diorama-relief-mesh"]');
    const initialMat = reliefMesh?.querySelector('meshstandardmaterial');
    expect(initialMat?.getAttribute('color')).toBe('#181512');

    // Resolve all async texture loads (photo + depth + depth preview)
    const { act } = await import('@testing-library/react');
    act(() => {
      for (const cb of pendingCallbacks) {
        cb();
      }
    });

    const loadedMat = reliefMesh?.querySelector('meshstandardmaterial');
    expect(loadedMat?.getAttribute('color')).toBe('#ffffff');
    loadSpy.mockRestore();
    consoleErr.mockRestore();
  });

  it('renders multiple side wall meshes and updates camera for focusSideRequest', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, 'load')
      .mockImplementation((_url, onLoad) => {
        const tex = new THREE.Texture();
        onLoad?.(tex);
        return tex;
      });

    const multiAsset: DioramaAsset = {
      ...sampleAsset,
      sides: {
        back: sampleAsset.sides.back!,
        left: { ...sampleAsset.sides.back!, side: 'left', title: 'Left Wall' },
        right: { ...sampleAsset.sides.back!, side: 'right', title: 'Right Wall' },
        floor: { ...sampleAsset.sides.back!, side: 'floor', title: 'Floor' },
        ceiling: { ...sampleAsset.sides.back!, side: 'ceiling', title: 'Ceiling' },
      },
    };

    const { container } = render(
      <DioramaScene
        asset={multiAsset}
        settings={DEFAULT_DIORAMA_SETTINGS}
        gyroEnabled={false}
        gyroTilt={{ x: 0, y: 0 }}
        resetSignal={0}
        focusSideRequest={{ side: 'left', seq: 1 }}
        exportPoseProgressRef={{ current: null }}
      />,
    );

    expect(container.querySelector('[name="diorama-relief-mesh"]')).toBeInTheDocument();
    expect(container.querySelector('[name="diorama-relief-mesh-left"]')).toBeInTheDocument();
    expect(container.querySelector('[name="diorama-relief-mesh-right"]')).toBeInTheDocument();
    expect(container.querySelector('[name="diorama-relief-mesh-floor"]')).toBeInTheDocument();
    expect(container.querySelector('[name="diorama-relief-mesh-ceiling"]')).toBeInTheDocument();
    expect(mockCamera.position.x).toBeGreaterThan(1);

    loadSpy.mockRestore();
    consoleErr.mockRestore();
  });

  it('renders foreground FocusObjectMesh when asset.focusObject is provided', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, 'load')
      .mockImplementation((_url, onLoad) => {
        const tex = new THREE.Texture();
        onLoad?.(tex);
        return tex;
      });

    const focusAsset: DioramaAsset = {
      ...sampleAsset,
      focusObject: {
        title: 'Sculpture',
        imageUrl: 'data:image/png;base64,CUTOUT',
        depthMapUrl: 'data:image/png;base64,OBJDEPTH',
        width: 400,
        height: 500,
        aspectRatio: 0.8,
        hasContourMask: true,
      },
    };

    const { container, rerender } = render(
      <DioramaScene
        asset={focusAsset}
        settings={DEFAULT_DIORAMA_SETTINGS}
        gyroEnabled={false}
        gyroTilt={{ x: 0, y: 0 }}
        resetSignal={0}
        exportPoseProgressRef={{ current: null }}
      />,
    );

    expect(container.querySelector('[name="diorama-focus-object-mesh"]')).toBeInTheDocument();

    rerender(
      <DioramaScene
        asset={focusAsset}
        settings={{ ...DEFAULT_DIORAMA_SETTINGS, showDepthMap: true }}
        gyroEnabled={false}
        gyroTilt={{ x: 0, y: 0 }}
        resetSignal={0}
        exportPoseProgressRef={{ current: null }}
      />,
    );
    expect(container.querySelector('[name="diorama-focus-object-mesh"]')).toBeInTheDocument();

    loadSpy.mockRestore();
    consoleErr.mockRestore();
  });
});
