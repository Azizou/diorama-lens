import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clampNormalizedTilt, useDeviceOrientation } from './useDeviceOrientation';

describe('useDeviceOrientation hook', () => {
  const originalOrientation = (window as Window & { DeviceOrientationEvent?: unknown })
    .DeviceOrientationEvent;

  afterEach(() => {
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: originalOrientation,
    });
    vi.restoreAllMocks();
  });

  it('clamps normalized tilt vectors cleanly', () => {
    expect(clampNormalizedTilt(-2)).toBe(-1);
    expect(clampNormalizedTilt(2)).toBe(1);
    expect(clampNormalizedTilt(0.45)).toBe(0.45);
  });

  it('reports unsupported when DeviceOrientationEvent is unavailable', async () => {
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: undefined,
    });

    const { result } = renderHook(() => useDeviceOrientation());
    expect(result.current.supported).toBe(false);
    expect(result.current.permissionState).toBe('unsupported');

    let enabled = false;
    await act(async () => {
      enabled = await result.current.enableGyroscope();
    });
    expect(enabled).toBe(false);
  });

  it('enables directly on non-iOS browsers and smooths relative device tilt', async () => {
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: function MockOrientationEvent() {},
    });

    const { result } = renderHook(() => useDeviceOrientation());
    expect(result.current.supported).toBe(true);
    expect(result.current.requiresPermissionPrompt).toBe(false);

    await act(async () => {
      const ok = await result.current.enableGyroscope();
      expect(ok).toBe(true);
    });
    expect(result.current.enabled).toBe(true);

    // First event establishes neutral holding baseline
    act(() => {
      const ev1 = new Event('deviceorientation') as DeviceOrientationEvent;
      Object.defineProperty(ev1, 'beta', { value: 45 });
      Object.defineProperty(ev1, 'gamma', { value: 0 });
      window.dispatchEvent(ev1);
    });
    expect(result.current.tilt).toEqual({ x: 0, y: 0 });

    // Tilting phone right & forward shifts normalized tilt vector smoothly
    act(() => {
      const ev2 = new Event('deviceorientation') as DeviceOrientationEvent;
      Object.defineProperty(ev2, 'beta', { value: 58 });
      Object.defineProperty(ev2, 'gamma', { value: 13 });
      window.dispatchEvent(ev2);
    });
    expect(result.current.tilt.x).toBeGreaterThan(0);
    expect(result.current.tilt.y).toBeGreaterThan(0);

    // Recalibrate resets tilt back to neutral
    act(() => {
      result.current.recalibrate();
    });
    expect(result.current.tilt).toEqual({ x: 0, y: 0 });

    act(() => {
      result.current.disableGyroscope();
    });
    expect(result.current.enabled).toBe(false);
  });

  it('handles iOS requestPermission granted, denied, and rejected states', async () => {
    const requestPermission = vi
      .fn<() => Promise<'granted' | 'denied'>>()
      .mockResolvedValueOnce('granted')
      .mockResolvedValueOnce('denied')
      .mockRejectedValueOnce(new Error('Not allowed'));

    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: { requestPermission },
    });

    const { result } = renderHook(() => useDeviceOrientation());
    expect(result.current.requiresPermissionPrompt).toBe(true);
    expect(result.current.permissionState).toBe('prompt');

    await act(async () => {
      expect(await result.current.enableGyroscope()).toBe(true);
    });
    expect(result.current.permissionState).toBe('granted');
    expect(result.current.enabled).toBe(true);

    await act(async () => {
      expect(await result.current.enableGyroscope()).toBe(false);
    });
    expect(result.current.permissionState).toBe('denied');
    expect(result.current.enabled).toBe(false);

    await act(async () => {
      expect(await result.current.enableGyroscope()).toBe(false);
    });
    expect(result.current.permissionState).toBe('denied');
  });
});
