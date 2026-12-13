import {
  afterEach, describe, expect, it, vi
} from 'vitest';
import { copyToClipboard } from './clipboard';

const stubClipboard = writeText => vi.stubGlobal('navigator', { clipboard: { writeText } });

describe('copyToClipboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.execCommand;
  });

  it('copies through the Clipboard API when the browser allows it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    await expect(copyToClipboard('abc')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('abc');
  });

  it('falls back to a selection copy when the Clipboard API is refused', async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    document.execCommand = vi.fn().mockReturnValue(true);
    await expect(copyToClipboard('abc')).resolves.toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('reports failure when the browser blocks both', async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    document.execCommand = vi.fn().mockReturnValue(false);
    await expect(copyToClipboard('abc')).resolves.toBe(false);
  });
});
