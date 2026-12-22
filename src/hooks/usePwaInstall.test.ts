import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type BeforeInstallPromptEvent, usePwaInstall } from './usePwaInstall';

describe('usePwaInstall hook', () => {
  it('captures beforeinstallprompt and resolves accepted installation', async () => {
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.canInstall).toBe(false);

    // Calling promptInstall with no deferred prompt returns false
    await act(async () => {
      expect(await result.current.promptInstall()).toBe(false);
    });

    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt') as BeforeInstallPromptEvent;
    event.prompt = promptSpy;
    event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });

    act(() => {
      window.dispatchEvent(event);
    });
    expect(result.current.canInstall).toBe(true);

    await act(async () => {
      const accepted = await result.current.promptInstall();
      expect(accepted).toBe(true);
    });

    expect(promptSpy).toHaveBeenCalledTimes(1);
    expect(result.current.isInstalled).toBe(true);
    expect(result.current.canInstall).toBe(false);
  });

  it('handles dismissed prompt and external appinstalled event', async () => {
    const { result } = renderHook(() => usePwaInstall());

    const event = new Event('beforeinstallprompt') as BeforeInstallPromptEvent;
    event.prompt = vi.fn().mockResolvedValue(undefined);
    event.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' });

    act(() => {
      window.dispatchEvent(event);
    });

    await act(async () => {
      expect(await result.current.promptInstall()).toBe(false);
    });
    expect(result.current.isInstalled).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current.isInstalled).toBe(true);
  });
});
