import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MutableRefObject } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DepthEstimatorService } from '../services/depthEstimator';
import {
  DEFAULT_DIORAMA_SETTINGS,
  type DepthProgress,
  type DioramaAsset,
  type SamplePhoto,
} from '../types/diorama';
import * as exportMedia from '../utils/exportMedia';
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
        <button
          type="button"
          onClick={() => onCanvasReady?.(document.createElement('canvas'))}
        >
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

describe('UploadStage component', () => {
  it('handles file selection, drag-and-drop, non-image validation, samples, and PWA install', async () => {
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

    // PWA install button
    await user.click(screen.getByRole('button', { name: /Install App/i }));
    expect(onInstallPwa).toHaveBeenCalledTimes(1);

    // Sample plate selection
    await user.click(screen.getByRole('button', { name: /Highland Stag/i }));
    expect(onSampleSelected).toHaveBeenCalledWith(mockSamples[0]);

    // Reject non-image file
    const fileInput = screen.getByTestId('photo-file-input');
    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [txtFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Please select a photograph/i);
    expect(onFileSelected).not.toHaveBeenCalled();

    // Accept valid image via file input
    const imgFile = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [imgFile] } });
    expect(onFileSelected).toHaveBeenCalledWith(imgFile);

    // Also click Choose Photograph and Use Camera buttons
    await user.click(screen.getByRole('button', { name: /Choose Photograph/i }));
    await user.click(screen.getByRole('button', { name: /Use Camera/i }));

    // Drag and drop flow
    const dropzone = screen.getByTestId('upload-dropzone');
    fireEvent.dragOver(dropzone);
    expect(screen.getByText(/Release to frame your photograph/i)).toBeInTheDocument();
    fireEvent.dragLeave(dropzone);
    expect(screen.getByText(/Drop a photograph here/i)).toBeInTheDocument();
    fireEvent.drop(dropzone, { dataTransfer: { files: [imgFile] } });
    expect(onFileSelected).toHaveBeenCalledTimes(2);
  });
});

describe('InferenceOverlay component', () => {
  it('renders progress state and error recovery actions', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onFallback = vi.fn();
    const onCancel = vi.fn();

    const loadingProgress: DepthProgress = {
      stage: 'loading-model',
      progress: 48,
      backend: 'webgpu',
      modelId: 'depth-anything/Depth-Anything-V2-Small-hf',
      message: 'Caching model weights (WEBGPU) · 48%',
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

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '48');
    expect(screen.getByText('webgpu')).toBeInTheDocument();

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
  it('collapses, expands, adjusts sliders, selects frame styles, toggles modes, and exports', async () => {
    const user = userEvent.setup();
    const onToggleOpen = vi.fn();
    const onUpdateSettings = vi.fn();
    const onResetSettings = vi.fn();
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

    // Non-iOS gyro label state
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

    // Active gyro + recording + denied notice state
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

  it('renders TopBar badges and triggers actions', async () => {
    const user = userEvent.setup();
    const onNewPhoto = vi.fn();
    const onResetView = vi.fn();
    const onToggleGyro = vi.fn();
    const onInstallPwa = vi.fn();

    render(
      <TopBar
        title="Highland Stag"
        backend="wasm"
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
  };

  it('transitions from UploadStage to Diorama viewer, adjusts settings, toggles gyro, exports, and returns home', async () => {
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: function MockGyro() {},
    });

    const user = userEvent.setup();
    const estimator = {
      estimateDepth: vi.fn(async (_src, _title, onProgress) => {
        onProgress?.({
          stage: 'inferring',
          progress: 85,
          backend: 'webgpu',
          message: 'Estimating…',
        });
        return mockAsset;
      }),
      estimateHeuristicFallback: vi.fn().mockResolvedValue({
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

    // Select a sample museum plate
    await user.click(screen.getByRole('button', { name: /Highland Stag/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-diorama-scene')).toBeInTheDocument();
    });

    // Attempting snapshot/video before canvas attached shows toast gracefully
    await user.click(screen.getByRole('button', { name: /Export High-Res Snapshot/i }));
    await user.click(screen.getByRole('button', { name: /Export Looping Parallax Video/i }));
    expect(screen.getByText(/3D viewport is still initializing/i)).toBeInTheDocument();

    // Update settings, reset controls, reset view, toggle gyro on and off
    await user.click(screen.getByRole('button', { name: /Museum Brass/i }));
    await user.click(screen.getByRole('button', { name: /Reset controls/i }));
    await user.click(screen.getByRole('button', { name: /Reset View/i }));
    await user.click(screen.getByRole('button', { name: /Enable Tilt Parallax/i }));
    expect(screen.getByText(/Gyroscope tilt parallax enabled/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Gyroscope Active/i }));
    expect(screen.getByText(/Tilt parallax disabled/i)).toBeInTheDocument();

    // Attach mock WebGL canvas and trigger exports (success + error)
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

    // Collapse drawer and navigate back to UploadStage
    await user.click(screen.getByRole('button', { name: /Collapse control drawer/i }));
    expect(screen.getByRole('button', { name: /Curate & Export/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /New Photo/i }));
    expect(screen.getByTestId('upload-dropzone')).toBeInTheDocument();
  });

  it('supports retry, cancel, and offline perceptual fallback after model error', async () => {
    const user = userEvent.setup();
    const estimator = {
      estimateDepth: vi.fn().mockRejectedValue(new Error('Offline')),
      estimateHeuristicFallback: vi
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

    // Retry once
    await user.click(screen.getByRole('button', { name: /Retry AI Depth/i }));
    await waitFor(() => {
      expect(estimator.estimateDepth).toHaveBeenCalledTimes(2);
    });

    // First fallback fails, second succeeds
    await user.click(screen.getByRole('button', { name: /Offline Preview/i }));
    await waitFor(() => {
      expect(screen.getByText(/Fallback failed/i)).toBeInTheDocument();
    });

    // Cancel overlay
    await user.click(screen.getByRole('button', { name: /Cancel processing/i }));
    expect(screen.queryByTestId('inference-overlay')).not.toBeInTheDocument();

    // Trigger again and succeed with offline fallback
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
