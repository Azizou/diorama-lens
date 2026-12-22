import { useCallback, useEffect, useRef, useState } from 'react';

export type GyroPermissionState = 'unsupported' | 'prompt' | 'granted' | 'denied';

export interface TiltVector {
  x: number;
  y: number;
}

export interface DeviceOrientationState {
  supported: boolean;
  requiresPermissionPrompt: boolean;
  permissionState: GyroPermissionState;
  enabled: boolean;
  tilt: TiltVector;
  enableGyroscope: () => Promise<boolean>;
  disableGyroscope: () => void;
  recalibrate: () => void;
}

interface IOSDeviceOrientationEventConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const MAX_TILT_DEGREES = 26;
const SMOOTHING_ALPHA = 0.22;

export function clampNormalizedTilt(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

export function getDeviceOrientationCtor(): IOSDeviceOrientationEventConstructor | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return (window as Window & { DeviceOrientationEvent?: IOSDeviceOrientationEventConstructor })
    .DeviceOrientationEvent;
}

/**
 * Manages mobile gyroscope/accelerometer tilt parallax via DeviceOrientationEvent,
 * including iOS 13+ permission prompts, neutral-angle calibration, and smooth filtering.
 */
export function useDeviceOrientation(): DeviceOrientationState {
  const ctor = getDeviceOrientationCtor();
  const supported = Boolean(ctor);
  const requiresPermissionPrompt = Boolean(ctor && typeof ctor.requestPermission === 'function');

  const [permissionState, setPermissionState] = useState<GyroPermissionState>(() => {
    if (!supported) return 'unsupported';
    return requiresPermissionPrompt ? 'prompt' : 'granted';
  });
  const [enabled, setEnabled] = useState(false);
  const [tilt, setTilt] = useState<TiltVector>({ x: 0, y: 0 });

  const baselineRef = useRef<{ beta: number; gamma: number } | null>(null);
  const smoothRef = useRef<TiltVector>({ x: 0, y: 0 });

  const recalibrate = useCallback(() => {
    baselineRef.current = null;
    smoothRef.current = { x: 0, y: 0 };
    setTilt({ x: 0, y: 0 });
  }, []);

  const disableGyroscope = useCallback(() => {
    setEnabled(false);
    baselineRef.current = null;
    smoothRef.current = { x: 0, y: 0 };
    setTilt({ x: 0, y: 0 });
  }, []);

  const enableGyroscope = useCallback(async (): Promise<boolean> => {
    const orientationCtor = getDeviceOrientationCtor();
    if (!orientationCtor) {
      setPermissionState('unsupported');
      return false;
    }

    if (typeof orientationCtor.requestPermission === 'function') {
      try {
        const result = await orientationCtor.requestPermission();
        if (result === 'granted') {
          setPermissionState('granted');
          baselineRef.current = null;
          setEnabled(true);
          return true;
        }
        setPermissionState('denied');
        setEnabled(false);
        return false;
      } catch {
        setPermissionState('denied');
        setEnabled(false);
        return false;
      }
    }

    setPermissionState('granted');
    baselineRef.current = null;
    setEnabled(true);
    return true;
  }, []);

  useEffect(() => {
    if (!enabled || !supported) {
      return;
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (typeof event.beta !== 'number' || typeof event.gamma !== 'number') {
        return;
      }

      if (!baselineRef.current) {
        baselineRef.current = { beta: event.beta, gamma: event.gamma };
      }

      const deltaGamma = event.gamma - baselineRef.current.gamma;
      const deltaBeta = event.beta - baselineRef.current.beta;

      const targetX = clampNormalizedTilt(deltaGamma / MAX_TILT_DEGREES);
      const targetY = clampNormalizedTilt(deltaBeta / MAX_TILT_DEGREES);

      const nextX = smoothRef.current.x + (targetX - smoothRef.current.x) * SMOOTHING_ALPHA;
      const nextY = smoothRef.current.y + (targetY - smoothRef.current.y) * SMOOTHING_ALPHA;
      smoothRef.current = { x: nextX, y: nextY };
      setTilt({ x: nextX, y: nextY });
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [enabled, supported]);

  return {
    supported,
    requiresPermissionPrompt,
    permissionState,
    enabled,
    tilt,
    enableGyroscope,
    disableGyroscope,
    recalibrate,
  };
}
