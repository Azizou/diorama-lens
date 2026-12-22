import { useCallback, useMemo, useRef, useState } from 'react';
import { ControlDrawer } from './components/ControlDrawer';
import { DioramaScene, type FocusSideRequest } from './components/DioramaScene';
import { InferenceOverlay } from './components/InferenceOverlay';
import { TopBar } from './components/TopBar';
import { UploadStage } from './components/UploadStage';
import { getMultiSideSamplePreset, getSamplePhotos } from './data/samples';
import { useDeviceOrientation } from './hooks/useDeviceOrientation';
import { usePwaInstall } from './hooks/usePwaInstall';
import {
  type DepthEstimatorService,
  depthEstimatorService,
} from './services/depthEstimator';
import {
  DEFAULT_DIORAMA_SETTINGS,
  type DepthProgress,
  DIORAMA_SIDES,
  type DioramaAsset,
  type DioramaSettings,
  type DioramaSide,
  type MultiSideSamplePreset,
  type SamplePhoto,
  type SideImageInput,
} from './types/diorama';
import { exportCanvasSnapshot, recordParallaxVideo } from './utils/exportMedia';

export interface AppProps {
  estimator?: DepthEstimatorService;
}

interface PendingJob {
  inputs: SideImageInput[];
  title: string;
  previewUrl?: string;
}

export function App({ estimator = depthEstimatorService }: AppProps) {
  const samples = useMemo(() => getSamplePhotos(), []);
  const multiSidePreset = useMemo(() => getMultiSideSamplePreset(), []);
  const [asset, setAsset] = useState<DioramaAsset | null>(null);
  const [settings, setSettings] = useState<DioramaSettings>(DEFAULT_DIORAMA_SETTINGS);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const [focusSideRequest, setFocusSideRequest] = useState<FocusSideRequest | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | undefined>(undefined);

  const [progress, setProgress] = useState<DepthProgress>({
    stage: 'idle',
    progress: 0,
    message: '',
  });

  const pendingJobRef = useRef<PendingJob | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportPoseProgressRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const gyro = useDeviceOrientation();
  const pwa = usePwaInstall();

  const populatedSides = useMemo<DioramaSide[]>(() => {
    if (!asset) return [];
    const active = DIORAMA_SIDES.filter((side) => Boolean(asset.sides?.[side]));
    return active.length > 0 ? active : ['back'];
  }, [asset]);

  const showToast = useCallback((message: string) => {
    setStatusToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
    }, 3400);
  }, []);

  const clearPreviewUrl = useCallback(() => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
    setPreviewImageUrl(undefined);
  }, []);

  const runEstimationJob = useCallback(
    async (inputs: SideImageInput[], title: string, previewUrl?: string) => {
      pendingJobRef.current = { inputs, title, previewUrl };
      setPreviewImageUrl(previewUrl);
      setProgress({
        stage: 'loading-model',
        progress: 4,
        totalSides: inputs.length,
        completedSides: 0,
        currentSide: inputs[0]?.side,
        message: 'Initializing Depth Anything V2 pipeline…',
      });

      try {
        const result =
          inputs.length === 1 && inputs[0].side === 'back' && !estimator.estimateMultiSideDepth
            ? await estimator.estimateDepth(inputs[0].source, title, (update) => {
                setProgress(update);
              })
            : await estimator.estimateMultiSideDepth(inputs, title, (update) => {
                setProgress(update);
              });

        setAsset(result);
        setSettings((prev) => ({ ...prev, showDepthMap: false }));
        setFocusSideRequest(null);
        setResetSignal((n) => n + 1);
        setProgress({ stage: 'idle', progress: 100, message: '' });
        clearPreviewUrl();
      } catch (err) {
        setProgress({
          stage: 'error',
          progress: 0,
          message: 'Depth estimation failed',
          errorDetail: err instanceof Error ? err.message : 'Unexpected model loading error.',
        });
      }
    },
    [estimator, clearPreviewUrl],
  );

  const handleFileSelected = useCallback(
    (file: File) => {
      clearPreviewUrl();
      const previewUrl =
        typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : undefined;
      if (previewUrl) {
        previewObjectUrlRef.current = previewUrl;
      }
      const cleanTitle = file.name.replace(/\.[^.]+$/, '') || 'Uploaded Photograph';
      void runEstimationJob([{ side: 'back', source: file, title: cleanTitle, previewUrl }], cleanTitle, previewUrl);
    },
    [clearPreviewUrl, runEstimationJob],
  );

  const handleMultiSideGenerate = useCallback(
    (inputs: SideImageInput[], title: string) => {
      clearPreviewUrl();
      const primaryPreview =
        inputs.find((item) => item.side === 'back')?.previewUrl ?? inputs[0]?.previewUrl;
      void runEstimationJob(inputs, title, primaryPreview);
    },
    [clearPreviewUrl, runEstimationJob],
  );

  const handleSampleSelected = useCallback(
    (sample: SamplePhoto) => {
      clearPreviewUrl();
      void runEstimationJob(
        [{ side: 'back', source: sample.url, title: sample.title, previewUrl: sample.url }],
        sample.title,
        sample.url,
      );
    },
    [clearPreviewUrl, runEstimationJob],
  );

  const handleMultiSidePresetSelected = useCallback(
    (preset: MultiSideSamplePreset) => {
      clearPreviewUrl();
      const inputs: SideImageInput[] = preset.sides.map((entry) => ({
        side: entry.side,
        source: entry.url,
        title: entry.title,
        previewUrl: entry.url,
      }));
      const primaryPreview = inputs.find((s) => s.side === 'back')?.previewUrl ?? inputs[0]?.previewUrl;
      void runEstimationJob(inputs, preset.title, primaryPreview);
    },
    [clearPreviewUrl, runEstimationJob],
  );

  const handleRetry = useCallback(() => {
    const job = pendingJobRef.current;
    if (job) {
      void runEstimationJob(job.inputs, job.title, job.previewUrl);
    }
  }, [runEstimationJob]);

  const handleUseHeuristicFallback = useCallback(async () => {
    const job = pendingJobRef.current;
    if (!job) return;
    try {
      const result =
        job.inputs.length === 1 &&
        job.inputs[0].side === 'back' &&
        !estimator.estimateMultiSideHeuristicFallback
          ? await estimator.estimateHeuristicFallback(job.inputs[0].source, job.title, (update) => {
              setProgress(update);
            })
          : await estimator.estimateMultiSideHeuristicFallback(job.inputs, job.title, (update) => {
              setProgress(update);
            });

      setAsset(result);
      setFocusSideRequest(null);
      setResetSignal((n) => n + 1);
      setProgress({ stage: 'idle', progress: 100, message: '' });
      clearPreviewUrl();
      showToast('Loaded offline perceptual depth preview');
    } catch (err) {
      setProgress({
        stage: 'error',
        progress: 0,
        message: 'Fallback failed',
        errorDetail: err instanceof Error ? err.message : 'Unable to generate fallback preview.',
      });
    }
  }, [estimator, clearPreviewUrl, showToast]);

  const handleCancelInference = useCallback(() => {
    clearPreviewUrl();
    setProgress({ stage: 'idle', progress: 0, message: '' });
  }, [clearPreviewUrl]);

  const handleUpdateSettings = useCallback((patch: Partial<DioramaSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetSettings = useCallback(() => {
    setSettings(DEFAULT_DIORAMA_SETTINGS);
    showToast('Restored default museum lighting and relief');
  }, [showToast]);

  const handleFocusSide = useCallback((side: DioramaSide) => {
    setSettings((prev) => (prev.autoParallax ? { ...prev, autoParallax: false } : prev));
    setFocusSideRequest((prev) => ({ side, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleToggleGyro = useCallback(async () => {
    if (gyro.enabled) {
      gyro.disableGyroscope();
      showToast('Tilt parallax disabled');
      return;
    }
    const granted = await gyro.enableGyroscope();
    if (granted) {
      setSettings((prev) => ({ ...prev, autoParallax: false }));
      showToast('Gyroscope tilt parallax enabled');
    } else {
      showToast('Motion sensor permission unavailable');
    }
  }, [gyro, showToast]);

  const handleExportSnapshot = useCallback(() => {
    if (!canvasRef.current) {
      showToast('3D viewport is still initializing');
      return;
    }
    const slug = (asset?.title ?? 'diorama').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    exportCanvasSnapshot(canvasRef.current, `dioramalens-${slug}.png`);
    showToast('Saved high-resolution PNG snapshot');
  }, [asset, showToast]);

  const handleExportVideo = useCallback(async () => {
    if (!canvasRef.current || isRecordingVideo) {
      if (!canvasRef.current) {
        showToast('3D viewport is still initializing');
      }
      return;
    }

    setIsRecordingVideo(true);
    setVideoProgress(0);
    try {
      const slug = (asset?.title ?? 'diorama').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await recordParallaxVideo({
        canvas: canvasRef.current,
        durationMs: 4000,
        fps: 30,
        filename: `dioramalens-${slug}-loop.webm`,
        onProgress: setVideoProgress,
        onFramePose: (t) => {
          exportPoseProgressRef.current = t;
        },
      });
      showToast('Exported seamless looping parallax video');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Video export is not supported in this browser');
    } finally {
      exportPoseProgressRef.current = null;
      setIsRecordingVideo(false);
      setVideoProgress(0);
    }
  }, [asset, isRecordingVideo, showToast]);

  const handleCanvasReady = useCallback((canvas: HTMLCanvasElement | null) => {
    canvasRef.current = canvas;
  }, []);

  const isProcessing =
    progress.stage === 'loading-model' ||
    progress.stage === 'inferring' ||
    progress.stage === 'processing' ||
    progress.stage === 'error';

  return (
    <div
      data-testid="app-shell"
      className={`relative h-full w-full bg-[#0d0c0a] ${
        asset ? 'overflow-hidden' : 'museum-scroll overflow-x-hidden overflow-y-auto'
      }`}
    >
      {!asset ? (
        <UploadStage
          samples={samples}
          multiSidePreset={multiSidePreset}
          onFileSelected={handleFileSelected}
          onMultiSideGenerate={handleMultiSideGenerate}
          onSampleSelected={handleSampleSelected}
          onMultiSidePresetSelected={handleMultiSidePresetSelected}
          canInstallPwa={pwa.canInstall}
          onInstallPwa={() => void pwa.promptInstall()}
        />
      ) : (
        <main className="relative h-full w-full">
          <TopBar
            title={asset.title}
            backend={asset.backend}
            sideCount={populatedSides.length}
            onNewPhoto={() => {
              gyro.disableGyroscope();
              setAsset(null);
            }}
            onResetView={() => {
              setFocusSideRequest(null);
              setResetSignal((n) => n + 1);
            }}
            gyroSupported={gyro.supported}
            gyroEnabled={gyro.enabled}
            onToggleGyro={() => void handleToggleGyro()}
            canInstallPwa={pwa.canInstall}
            onInstallPwa={() => void pwa.promptInstall()}
          />

          <DioramaScene
            asset={asset}
            settings={settings}
            gyroEnabled={gyro.enabled}
            gyroTilt={gyro.tilt}
            resetSignal={resetSignal}
            focusSideRequest={focusSideRequest}
            exportPoseProgressRef={exportPoseProgressRef}
            onCanvasReady={handleCanvasReady}
          />

          {/* Subtle bottom interaction hint */}
          <div className="pointer-events-none fixed bottom-4 left-4 z-10 hidden rounded-full border border-[#d6c198]/12 bg-[#14120f]/80 px-3.5 py-1.5 text-[11px] text-[#9b9181] backdrop-blur-md sm:block">
            Drag to inspect behind glass · Scroll to zoom
          </div>

          <ControlDrawer
            open={drawerOpen}
            onToggleOpen={() => setDrawerOpen((prev) => !prev)}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onResetSettings={handleResetSettings}
            populatedSides={populatedSides}
            onFocusSide={handleFocusSide}
            gyroSupported={gyro.supported}
            gyroRequiresPrompt={gyro.requiresPermissionPrompt}
            gyroPermissionState={gyro.permissionState}
            gyroEnabled={gyro.enabled}
            onToggleGyro={() => void handleToggleGyro()}
            onRecalibrateGyro={gyro.recalibrate}
            onExportSnapshot={handleExportSnapshot}
            onExportVideo={() => void handleExportVideo()}
            isRecordingVideo={isRecordingVideo}
            videoProgress={videoProgress}
          />
        </main>
      )}

      {isProcessing && (
        <InferenceOverlay
          progress={progress}
          previewImageUrl={previewImageUrl}
          onRetry={handleRetry}
          onUseHeuristicFallback={() => void handleUseHeuristicFallback()}
          onCancel={handleCancelInference}
        />
      )}

      {statusToast && (
        <div
          role="status"
          aria-live="polite"
          className="museum-panel fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border-[#c9a461]/40 px-4 py-2 text-xs font-medium text-[#f2ece1]"
        >
          {statusToast}
        </div>
      )}
    </div>
  );
}

export default App;
