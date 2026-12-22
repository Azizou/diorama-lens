import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MutableRefObject } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DepthEstimatorService } from '../services/depthEstimator';
import {
  DEFAULT_DIORAMA_SETTINGS,
  type DepthProgress,
  type DioramaAsset,
  type MultiSideSamplePreset,
  type SamplePhoto,
} from '../types/diorama';
import * as exportMedia from '../utils/exportMedia';
import { assignFilesToSides, reassignEntrySide } from '../utils/sideAssignment';
import { ControlDrawer } from './ControlDrawer';
import { InferenceOverlay } from './InferenceOverlay';
import { TopBar } from './TopBar';
import { UploadStage } from './UploadStage';

// Mock DioramaScene inside App integration tests so we test App state transitions cleanly
vi.mock('./DioramaScene', () => ({
  DioramaScene: ({
    asset,
    onCanvasReady,
  }: {
    asset: DioramaAsset;
    exportPoseProgressRef: MutableRefObject<number | null>;
    onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  }) => {
    return (
      <div data-testid="mock-diorama-scene">
        <span>{asset.title}</span>
        <button type="button" onClick={() => onCanvasReady?.(document.createElement('canvas'))}>
          Attach Mock Canvas
        </button>
      </div>
    );
  },
}));

import { App } from '../App';

const mockSamples: SamplePhoto[] = [
  {
    id: 'alpine-stag',
    title: 'Highland Stag',
    subtitle: 'Natural History Plate I',
    url: '/samples/alpine-stag.jpg',
    caption: 'Alpine valley scene',
  },
];

const mockMultiPreset: MultiSideSamplePreset = {
  id: 'tri-wall-alcove',
  title: 'Three-Wall Museum Alcove',
  subtitle: 'Multi-Side Exhibit',
  caption: 'Back, Left, and Right panels',
  sides: [
    { side: 'back', title: 'Back', url: '/samples/botanical-conservatory.jpg' },
    { side: 'left', title: 'Left', url: '/samples/lantern-shrine.jpg' },
    { side: 'right', title: 'Right', url: '/samples/alpine-stag.jpg' },
  ],
};

describe('UploadStage component & multi-side helpers', () => {
  it('assigns and swaps sides cleanly via helper functions', () => {
    const f1 = new File(['1'], 'back.jpg', { type: 'image/jpeg' });
    const f2 = new File(['2'], 'left.jpg', { type: 'image/jpeg' });
    const f3 = new File(['3'], 'right.jpg', { type: 'image/jpeg' });

    const staged = assignFilesToSides({}, [f1, f2]);
    expect(staged.back?.title).toBe('back');
    expect(staged.left?.title).toBe('left');

    // Swapping two occupied sides swaps both cleanly
    const swapped = reassignEntrySide(staged, 'back', 'left');
    expect(swapped.back?.title).toBe('left');
    expect(swapped.left?.title).toBe('back');

    // Moving to an unoccupied side removes original slot
    const moved = reassignEntrySide(swapped, 'left', 'floor');
    expect(moved.floor?.title).toBe('back');
    expect(moved.left).toBeUndefined();

    // No-op when fromSide === toSide or empty
    expect(reassignEntrySide(moved, 'floor', 'floor')).toBe(moved);

    // Replacing an existing preferred side revokes old preview
    const replaced = assignFilesToSides(moved, [f3], 'back');
    expect(replaced.back?.title).toBe('right');
  });

  it('handles single file selection, drag-and-drop, non-image validation, samples, and PWA install', async () => {
    const user = userEvent.setup();
    const onFileSelected = vi.fn();
    const onSampleSelected = vi.fn();
    const onInstallPwa = vi.fn();

    render(
      <UploadStage
        samples={mockSamples}
        onFileSelected={onFileSelected}
        onSampleSelected={onSampleSelected}
        canInstallPwa={true}
        onInstallPwa={onInstallPwa}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Install App/i }));
    expect(onInstallPwa).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Highland Stag/i }));
    expect(onSampleSelected).toHaveBeenCalledWith(mockSamples[0]);

    const fileInput = screen.getByTestId('photo-file-input');
    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [txtFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Please select photograph files/i);
    expect(onFileSelected).not.toHaveBeenCalled();

    const imgFile = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [imgFile] } });
    expect(onFileSelected).toHaveBeenCalledWith(imgFile);

    await user.click(screen.getByRole('button', { name: /Choose Photograph/i }));
    await user.click(screen.getByRole('button', { name: /Use Camera/i }));

    const dropzone = screen.getByTestId('upload-dropzone');
    fireEvent.dragOver(dropzone);
    expect(screen.getByText(/Release to frame your photograph/i)).toBeInTheDocument();
    fireEvent.dragLeave(dropzone);
    expect(screen.getByText(/Drop one or multiple photographs/i)).toBeInTheDocument();
    fireEvent.drop(dropzone, { dataTransfer: { files: [imgFile] } });
    expect(onFileSelected).toHaveBeenCalledTimes(2);
  });

  it('supports uploading multiple images, assigning/reordering sides, removing, and generating', async () => {
    const user = userEvent.setup();
    const onFileSelected = vi.fn();
    const onMultiSideGenerate = vi.fn();
    const onMultiSidePresetSelected = vi.fn();

    render(
      <UploadStage
        samples={mockSamples}
        multiSidePreset={mockMultiPreset}
        onFileSelected={onFileSelected}
        onMultiSideGenerate={onMultiSideGenerate}
        onSampleSelected={vi.fn()}
        onMultiSidePresetSelected={onMultiSidePresetSelected}
      />,
    );

    // Switch explicitly between Multi-Side and Single Photo mode
    await user.click(screen.getByRole('button', { name: /Multi-Side Diorama/i }));
    expect(screen.getByTestId('multi-side-builder')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Add Multiple Photos/i }));
    await user.click(screen.getByRole('button', { name: /Single Photo/i }));

    // Dropping multiple files switches automatically into Multi-Side mode
    const f1 = new File(['a'], 'rear-view.jpg', { type: 'image/jpeg' });
    const f2 = new File(['b'], 'side-wall.jpg', { type: 'image/jpeg' });
    const f3 = new File(['c'], 'ground.jpg', { type: 'image/jpeg' });

    fireEvent.drop(screen.getByTestId('upload-dropzone'), {
      dataTransfer: { files: [f1, f2] },
    });

    expect(screen.getByTestId('multi-side-builder')).toBeInTheDocument();
    expect(screen.getByText('rear-view')).toBeInTheDocument();
    expect(screen.getByText('side-wall')).toBeInTheDocument();

    // Reassign left wall to right wall using dropdown
    const leftSelect = screen.getByLabelText(/Assigned side for side-wall/i);
    fireEvent.change(leftSelect, { target: { value: 'right' } });
    expect(screen.getByTestId('side-slot-right')).toHaveTextContent('side-wall');

    // Add a photo specifically to the Floor slot
    await user.click(screen.getByRole('button', { name: /Floor Ground/i }));
    fireEvent.change(screen.getByTestId('side-photo-file-input'), {
      target: { files: [f3] },
    });
    expect(screen.getByTestId('side-slot-floor')).toHaveTextContent('ground');

    // Type custom exhibit title and generate
    await user.type(screen.getByLabelText(/Diorama exhibit title/i), 'Alpine Cloister');
    await user.click(screen.getByRole('button', { name: /Generate Diorama \(3 Sides\)/i }));

    expect(onMultiSideGenerate).toHaveBeenCalledTimes(1);
    const [inputs, title] = onMultiSideGenerate.mock.calls[0];
    expect(title).toBe('Alpine Cloister');
    expect(inputs.map((i: { side: string }) => i.side)).toEqual(['back', 'right', 'floor']);

    // Remove one side and then clear all
    await user.click(screen.getByRole('button', { name: /Remove Floor Ground photograph/i }));
    expect(screen.getByRole('button', { name: /Generate Diorama \(2 Sides\)/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clear/i }));
    expect(screen.getByRole('button', { name: /Add Photos to Generate/i })).toBeDisabled();

    // Verify 6 files gracefully cap at 5 shadowbox sides
    const sixFiles = Array.from(
      { length: 6 },
      (_, idx) => new File([String(idx)], `side-${idx}.jpg`, { type: 'image/jpeg' }),
    );
    const capped = assignFilesToSides({}, sixFiles);
    expect(Object.keys(capped)).toHaveLength(5);

    // Try 3-side curated museum preset
    await user.click(screen.getByRole('button', { name: /Try 3-Side Alcove Demo/i }));
    expect(onMultiSidePresetSelected).toHaveBeenCalledWith(mockMultiPreset);
  });
});

describe('InferenceOverlay component', () => {
  it('renders single-side and multi-side progress states plus error recovery actions', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onFallback = vi.fn();
    const onCancel = vi.fn();

    const loadingProgress: DepthProgress = {
      stage: 'inferring',
      progress: 72,
      backend: 'webgpu',
      modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
      currentSide: 'left',
      completedSides: 1,
      totalSides: 3,
      message: 'Side 2 of 3 (Left Wall): Estimating depth…',
    };

    const { rerender } = render(
      <InferenceOverlay
        progress={loadingProgress}
        previewImageUrl="data:image/jpeg;base64,TEST"
        onRetry={onRetry}
        onUseHeuristicFallback={onFallback}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByText(/Sculpting Multi-Side Diorama/i)).toBeInTheDocument();
    expect(screen.getByText(/Active Panel: Left Wall \(2\/3\)/i)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '72');

    rerender(
      <InferenceOverlay
        progress={{
          stage: 'error',
          progress: 0,
          message: 'Failed',
          errorDetail: 'Network unreachable',
        }}
        onRetry={onRetry}
        onUseHeuristicFallback={onFallback}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByText(/Model Download Interrupted/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retry AI Depth/i }));
    await user.click(screen.getByRole('button', { name: /Offline Preview/i }));
    await user.click(screen.getByRole('button', { name: /Cancel processing/i }));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onFallback).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('ControlDrawer & TopBar components', () => {
  it('collapses, expands, inspects multi-side perspectives, adjusts sliders, and exports', async () => {
    const user = userEvent.setup();
    const onToggleOpen = vi.fn();
    const onUpdateSettings = vi.fn();
    const onResetSettings = vi.fn();
    const onFocusSide = vi.fn();
    const onToggleGyro = vi.fn();
    const onRecalibrateGyro = vi.fn();
    const onExportSnapshot = vi.fn();
    const onExportVideo = vi.fn();

    const { rerender } = render(
      <ControlDrawer
        open={false}
        onToggleOpen={onToggleOpen}
        settings={DEFAULT_DIORAMA_SETTINGS}
        onUpdateSettings={onUpdateSettings}
        onResetSettings={onResetSettings}
        gyroSupported={true}
        gyroRequiresPrompt={true}
        gyroPermissionState="prompt"
        gyroEnabled={false}
        onToggleGyro={onToggleGyro}
        onRecalibrateGyro={onRecalibrateGyro}
        onExportSnapshot={onExportSnapshot}
        onExportVideo={onExportVideo}
        isRecordingVideo={false}
        videoProgress={0}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Curate & Export/i }));
    expect(onToggleOpen).toHaveBeenCalledTimes(1);

    rerender(
      <ControlDrawer
        open={true}
        onToggleOpen={onToggleOpen}
        settings={DEFAULT_DIORAMA_SETTINGS}
        onUpdateSettings={onUpdateSettings}
        onResetSettings={onResetSettings}
        populatedSides={['back', 'left', 'right']}
        onFocusSide={onFocusSide}
        gyroSupported={true}
        gyroRequiresPrompt={true}
        gyroPermissionState="prompt"
        gyroEnabled={false}
        onToggleGyro={onToggleGyro}
        onRecalibrateGyro={onRecalibrateGyro}
        onExportSnapshot={onExportSnapshot}
        onExportVideo={onExportVideo}
        isRecordingVideo={false}
        videoProgress={0}
      />,
    );

    // Click multi-side camera focus button
    await user.click(screen.getByRole('button', { name: 'Left' }));
    expect(onFocusSide).toHaveBeenCalledWith('left');

    fireEvent.change(screen.getByLabelText(/Depth Relief Intensity/i), { target: { value: '0.9' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ depthIntensity: 0.9 });

    fireEvent.change(screen.getByLabelText(/Spotlight Warmth/i), { target: { value: '5000' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ lightingWarmth: 5000 });

    fireEvent.change(screen.getByLabelText(/Glass Reflection Opacity/i), {
      target: { value: '0.6' },
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({ glassReflection: 0.6 });

    fireEvent.change(screen.getByLabelText(/Cyclorama Curvature/i), { target: { value: '0.3' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ backdropCurvature: 0.3 });

    await user.click(screen.getByRole('button', { name: /Museum Brass/i }));
    expect(onUpdateSettings).toHaveBeenCalledWith({ frameStyle: 'brass' });

    await user.click(screen.getByRole('button', { name: /Auto-Orbit/i }));
    await user.click(screen.getByRole('button', { name: /Depth Map/i }));
    await user.click(screen.getByRole('button', { name: /Allow iOS Motion Tilt/i }));
    await user.click(screen.getByRole('button', { name: /Export High-Res Snapshot/i }));
    await user.click(screen.getByRole('button', { name: /Export Looping Parallax Video/i }));
    await user.click(screen.getByRole('button', { name: /Reset controls/i }));

    expect(onToggleGyro).toHaveBeenCalledTimes(1);
    expect(onExportSnapshot).toHaveBeenCalledTimes(1);
    expect(onExportVideo).toHaveBeenCalledTimes(1);
    expect(onResetSettings).toHaveBeenCalledTimes(1);

    rerender(
      <ControlDrawer
        open={true}
        onToggleOpen={onToggleOpen}
        settings={{ ...DEFAULT_DIORAMA_SETTINGS, autoParallax: true, showDepthMap: true }}
        onUpdateSettings={onUpdateSettings}
        onResetSettings={onResetSettings}
        gyroSupported={true}
        gyroRequiresPrompt={false}
        gyroPermissionState="granted"
        gyroEnabled={false}
        onToggleGyro={onToggleGyro}
        onRecalibrateGyro={onRecalibrateGyro}
        onExportSnapshot={onExportSnapshot}
        onExportVideo={onExportVideo}
        isRecordingVideo={false}
        videoProgress={0}
      />,
    );
    expect(screen.getByRole('button', { name: /Enable Tilt Parallax/i })).toBeInTheDocument();

    rerender(
      <ControlDrawer
        open={true}
        onToggleOpen={onToggleOpen}
        settings={DEFAULT_DIORAMA_SETTINGS}
        onUpdateSettings={onUpdateSettings}
        onResetSettings={onResetSettings}
        gyroSupported={true}
        gyroRequiresPrompt={false}
        gyroPermissionState="denied"
        gyroEnabled={true}
        onToggleGyro={onToggleGyro}
        onRecalibrateGyro={onRecalibrateGyro}
        onExportSnapshot={onExportSnapshot}
        onExportVideo={onExportVideo}
        isRecordingVideo={true}
        videoProgress={64}
      />,
    );

    expect(screen.getByText(/Recording Loop · 64%/i)).toBeInTheDocument();
    expect(screen.getByText(/Motion sensor permission was declined/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Center/i }));
    expect(onRecalibrateGyro).toHaveBeenCalledTimes(1);
  });

  it('renders TopBar badges including multi-side count and triggers actions', async () => {
    const user = userEvent.setup();
    const onNewPhoto = vi.fn();
    const onResetView = vi.fn();
    const onToggleGyro = vi.fn();
    const onInstallPwa = vi.fn();

    render(
      <TopBar
        title="Three-Wall Alcove"
        backend="wasm"
        sideCount={3}
        onNewPhoto={onNewPhoto}
        onResetView={onResetView}
        gyroSupported={true}
        gyroEnabled={true}
        onToggleGyro={onToggleGyro}
        canInstallPwa={true}
        onInstallPwa={onInstallPwa}
      />,
    );

    expect(screen.getByTestId('backend-badge')).toHaveTextContent('WASM');
    expect(screen.getByTestId('side-count-badge')).toHaveTextContent('3 Sides');
    await user.click(screen.getByRole('button', { name: /New Photo/i }));
    await user.click(screen.getByRole('button', { name: /Reset View/i }));
    await user.click(screen.getByRole('button', { name: /Tilt On/i }));
    await user.click(screen.getByRole('button', { name: /Install/i }));

    expect(onNewPhoto).toHaveBeenCalledTimes(1);
    expect(onResetView).toHaveBeenCalledTimes(1);
    expect(onToggleGyro).toHaveBeenCalledTimes(1);
    expect(onInstallPwa).toHaveBeenCalledTimes(1);
  });
});

describe('App end-to-end orchestration', () => {
  const originalOrientation = (window as Window & { DeviceOrientationEvent?: unknown })
    .DeviceOrientationEvent;

  afterEach(() => {
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: originalOrientation,
    });
    vi.restoreAllMocks();
  });

  const mockSide = {
    side: 'back' as const,
    title: 'Highland Stag',
    imageUrl: 'data:image/jpeg;base64,PHOTO',
    depthMapUrl: 'data:image/png;base64,DEPTH',
    width: 1200,
    height: 900,
    aspectRatio: 4 / 3,
    backend: 'webgpu' as const,
    modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
  };

  const mockAsset: DioramaAsset = {
    id: 'asset-1',
    title: 'Highland Stag',
    imageUrl: 'data:image/jpeg;base64,PHOTO',
    depthMapUrl: 'data:image/png;base64,DEPTH',
    width: 1200,
    height: 900,
    aspectRatio: 4 / 3,
    backend: 'webgpu',
    modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
    sides: { back: mockSide },
  };

  it('transitions from UploadStage to Diorama viewer, adjusts settings, toggles gyro, exports, and returns home', async () => {
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: function MockGyro() {},
    });

    const user = userEvent.setup();
    const estimator = {
      estimateMultiSideDepth: vi.fn(async (_inputs, _title, onProgress) => {
        onProgress?.({
          stage: 'inferring',
          progress: 85,
          backend: 'webgpu',
          message: 'Estimating…',
        });
        return mockAsset;
      }),
      estimateMultiSideHeuristicFallback: vi.fn().mockResolvedValue({
        ...mockAsset,
        backend: 'heuristic',
      }),
    } as unknown as DepthEstimatorService;

    const snapSpy = vi.spyOn(exportMedia, 'exportCanvasSnapshot').mockReturnValue('data:image/png');
    const videoSpy = vi
      .spyOn(exportMedia, 'recordParallaxVideo')
      .mockImplementationOnce(async (opts) => {
        opts.onFramePose?.(0.5);
        opts.onProgress?.(100);
        return {
          blob: new Blob(['vid'], { type: 'video/webm' }),
          filename: 'loop.webm',
          mimeType: 'video/webm',
        };
      })
      .mockRejectedValueOnce(new Error('Unsupported codec'));

    render(<App estimator={estimator} />);

    expect(screen.getByTestId('app-shell')).toHaveClass('overflow-y-auto');

    await user.click(screen.getByRole('button', { name: /Highland Stag/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-diorama-scene')).toBeInTheDocument();
    });

    expect(screen.getByTestId('app-shell')).toHaveClass('overflow-hidden');

    await user.click(screen.getByRole('button', { name: /Export High-Res Snapshot/i }));
    await user.click(screen.getByRole('button', { name: /Export Looping Parallax Video/i }));
    expect(screen.getByText(/3D viewport is still initializing/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Museum Brass/i }));
    await user.click(screen.getByRole('button', { name: /Reset controls/i }));
    await user.click(screen.getByRole('button', { name: /Reset View/i }));
    await user.click(screen.getByRole('button', { name: /Enable Tilt Parallax/i }));
    expect(screen.getByText(/Gyroscope tilt parallax enabled/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Gyroscope Active/i }));
    expect(screen.getByText(/Tilt parallax disabled/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Attach Mock Canvas/i }));
    await user.click(screen.getByRole('button', { name: /Export High-Res Snapshot/i }));
    expect(snapSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Export Looping Parallax Video/i }));
    await waitFor(() => {
      expect(videoSpy).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole('button', { name: /Export Looping Parallax Video/i }));
    await waitFor(() => {
      expect(screen.getByText(/Unsupported codec/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Collapse control drawer/i }));
    expect(screen.getByRole('button', { name: /Curate & Export/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /New Photo/i }));
    expect(screen.getByTestId('upload-dropzone')).toBeInTheDocument();
  });

  it('launches multi-side diorama generation from preset and focuses individual box sides', async () => {
    const user = userEvent.setup();
    const multiAsset: DioramaAsset = {
      ...mockAsset,
      title: 'Three-Wall Museum Alcove',
      sides: {
        back: mockSide,
        left: { ...mockSide, side: 'left', title: 'Left Wall' },
        right: { ...mockSide, side: 'right', title: 'Right Wall' },
      },
    };

    const estimator = {
      estimateMultiSideDepth: vi.fn().mockResolvedValue(multiAsset),
      estimateMultiSideHeuristicFallback: vi.fn().mockResolvedValue(multiAsset),
    } as unknown as DepthEstimatorService;

    render(<App estimator={estimator} />);

    await user.click(screen.getByRole('button', { name: /Try 3-Side Alcove Demo/i }));

    await waitFor(() => {
      expect(screen.getByTestId('side-count-badge')).toHaveTextContent('3 Sides');
    });

    await user.click(screen.getByRole('button', { name: 'Left' }));
    await user.click(screen.getByRole('button', { name: 'Right' }));
    await user.click(screen.getByRole('button', { name: /New Photo/i }));

    // Custom multi-file drop -> Generate Diorama end-to-end in App
    const f1 = new File(['1'], 'back-custom.jpg', { type: 'image/jpeg' });
    const f2 = new File(['2'], 'left-custom.jpg', { type: 'image/jpeg' });
    fireEvent.drop(screen.getByTestId('upload-dropzone'), {
      dataTransfer: { files: [f1, f2] },
    });
    await user.click(screen.getByRole('button', { name: /Generate Diorama \(2 Sides\)/i }));
    await waitFor(() => {
      expect(estimator.estimateMultiSideDepth).toHaveBeenCalledTimes(2);
    });
  });

  it('supports retry, cancel, and offline perceptual fallback after model error', async () => {
    const user = userEvent.setup();
    const estimator = {
      estimateMultiSideDepth: vi.fn().mockRejectedValue(new Error('Offline')),
      estimateMultiSideHeuristicFallback: vi
        .fn()
        .mockRejectedValueOnce(new Error('Fallback failed'))
        .mockResolvedValueOnce({
          ...mockAsset,
          title: 'Uploaded Scene',
          backend: 'heuristic',
        }),
    } as unknown as DepthEstimatorService;

    render(<App estimator={estimator} />);

    const fileInput = screen.getByTestId('photo-file-input');
    const imgFile = new File(['bytes'], 'Uploaded Scene.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [imgFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Model Download Interrupted/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Retry AI Depth/i }));
    await waitFor(() => {
      expect(estimator.estimateMultiSideDepth).toHaveBeenCalledTimes(2);
    });

    await user.click(screen.getByRole('button', { name: /Offline Preview/i }));
    await waitFor(() => {
      expect(screen.getByText(/Fallback failed/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Cancel processing/i }));
    expect(screen.queryByTestId('inference-overlay')).not.toBeInTheDocument();

    fireEvent.change(fileInput, { target: { files: [imgFile] } });
    await waitFor(() => {
      expect(screen.getByText(/Model Download Interrupted/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Offline Preview/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-diorama-scene')).toBeInTheDocument();
      expect(screen.getByTestId('backend-badge')).toHaveTextContent('Offline Preview');
    });
  });
});
