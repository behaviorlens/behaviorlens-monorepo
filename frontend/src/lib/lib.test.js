import { renderHook } from '@testing-library/react';
import {
  afterEach, describe, expect, it, vi
} from 'vitest';
import { getLocalStorage, getUrlParameter } from './storage';
import { useMessageBus } from './useMessageBus';
import { useVisibleInterval } from './useVisibleInterval';

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
};

describe('storage helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns localStorage when it works', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    expect(getLocalStorage()).toBe(storage);
  });

  it('returns null when storage access throws', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('blocked');
      }
    });
    expect(getLocalStorage()).toBeNull();
  });

  it('reads a query parameter', () => {
    expect(getUrlParameter('replayCanvas', '?replayCanvas=1')).toBe('1');
    expect(getUrlParameter('missing', '?a=1')).toBeNull();
  });
});

describe('useMessageBus', () => {
  it('dispatches messages from allowed origins by type and ignores others', () => {
    const onSeek = vi.fn();
    renderHook(() => useMessageBus({ allowedOrigins: ['https://allowed.test'], on: { 'bl:seek': onSeek } }));

    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.test', data: { type: 'bl:seek', seconds: 4 } }));
    expect(onSeek).not.toHaveBeenCalled();

    window.dispatchEvent(new MessageEvent('message', { origin: 'https://allowed.test', data: { type: 'bl:seek', seconds: 4 } }));
    expect(onSeek).toHaveBeenCalledWith({ type: 'bl:seek', seconds: 4 }, expect.any(MessageEvent));
  });
});

describe('useVisibleInterval', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('calls the latest callback on each interval, only while the tab is visible', () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = renderHook(({ callback }) => useVisibleInterval(callback, 30000), {
      initialProps: { callback: first }
    });

    vi.advanceTimersByTime(29999);
    expect(first).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(first).toHaveBeenCalledTimes(1);

    rerender({ callback: second });
    visibility.mockReturnValue('hidden');
    vi.advanceTimersByTime(30000);
    expect(second).not.toHaveBeenCalled();

    // Coming back to the tab refreshes at once.
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(second).toHaveBeenCalledTimes(1);

    unmount();
    vi.advanceTimersByTime(60000);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does nothing while disabled', () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const callback = vi.fn();
    renderHook(() => useVisibleInterval(callback, 1000, { enabled: false }));
    vi.advanceTimersByTime(5000);
    expect(callback).not.toHaveBeenCalled();
  });
});
