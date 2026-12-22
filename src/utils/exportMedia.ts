export interface RecordParallaxVideoOptions {
  canvas: HTMLCanvasElement;
  durationMs?: number;
  fps?: number;
  filename?: string;
  onProgress?: (progress: number) => void;
  onFramePose?: (loopProgress: number | null) => void;
}

export interface RecordedVideoResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

const PREFERRED_VIDEO_MIMES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/mp4;codecs=h264',
  'video/mp4',
  'video/webm',
];

export function selectSupportedVideoMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') {
    return null;
  }
  if (typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'video/webm';
  }
  for (const mime of PREFERRED_VIDEO_MIMES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function triggerFileDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Exports a high-resolution PNG snapshot of the current 3D museum shadowbox canvas.
 */
export function exportCanvasSnapshot(
  canvas: HTMLCanvasElement,
  filename = `dioramalens-snapshot-${Date.now()}.png`,
): string {
  const dataUrl = canvas.toDataURL('image/png', 1.0);
  triggerFileDownload(dataUrl, filename);
  return dataUrl;
}

/**
 * Captures a smooth, seamlessly looping parallax video from the 3D WebGL canvas
 * while driving the camera along a closed figure-8 trajectory.
 */
export async function recordParallaxVideo(
  options: RecordParallaxVideoOptions,
): Promise<RecordedVideoResult> {
  const {
    canvas,
    durationMs = 4000,
    fps = 30,
    onProgress,
    onFramePose,
  } = options;

  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
    throw new Error('Video recording is not supported in this browser.');
  }

  const mimeType = selectSupportedVideoMimeType();
  if (mimeType === null) {
    throw new Error('MediaRecorder is unavailable in this environment.');
  }

  const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const filename = options.filename ?? `dioramalens-parallax-${Date.now()}.${extension}`;

  const stream = canvas.captureStream(fps);
  const recorderOptions: MediaRecorderOptions = mimeType
    ? { mimeType, videoBitsPerSecond: 6_000_000 }
    : { videoBitsPerSecond: 6_000_000 };

  const recorder = new MediaRecorder(stream, recorderOptions);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  return new Promise<RecordedVideoResult>((resolve, reject) => {
    let rafId = 0;
    let finished = false;
    const startTime = performance.now();

    const cleanup = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      onFramePose?.(null);
      for (const track of stream.getTracks()) {
        track.stop();
      }
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Failed to encode parallax video stream.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: finalMime });
      const blobUrl = URL.createObjectURL(blob);
      triggerFileDownload(blobUrl, filename);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      onProgress?.(100);
      resolve({ blob, filename, mimeType: finalMime });
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      onFramePose?.(progress);
      onProgress?.(Math.round(progress * 100));

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    onFramePose?.(0);
    onProgress?.(0);
    recorder.start(100);
    rafId = requestAnimationFrame(tick);
  });
}
