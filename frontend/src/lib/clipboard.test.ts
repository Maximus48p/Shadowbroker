import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { copyText } from '@/lib/clipboard';

/**
 * `navigator.clipboard` only exists in a secure context (HTTPS or localhost). Shadowbroker's own
 * `make up-lan` tells operators to open the dashboard at `http://<LAN_IP>:3000`, which is neither,
 * so every copy button in the app throws `TypeError: Cannot read properties of undefined` there.
 * These tests pin the fallback that keeps copy working on a plain-HTTP LAN origin.
 */

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', {
    value,
    configurable: true,
    writable: true,
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else setClipboard(undefined);
});

describe('copyText', () => {
  it('uses the async Clipboard API when it is available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    await expect(copyText('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('falls back to execCommand when navigator.clipboard is missing', async () => {
    // The insecure-context case: the property does not exist at all.
    setClipboard(undefined);
    const exec = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;

    await expect(copyText('lan copy')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
  });

  it('falls back when writeText rejects', async () => {
    // Secure context, but the permission was denied or the document was not focused.
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    const exec = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;

    await expect(copyText('retry')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
  });

  it('reports failure instead of throwing when no method works', async () => {
    setClipboard(undefined);
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn().mockReturnValue(false);

    // Callers show "copied!" on true; they must never see an unhandled TypeError.
    await expect(copyText('nope')).resolves.toBe(false);
  });

  it('survives execCommand throwing', async () => {
    setClipboard(undefined);
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => {
      throw new Error('not supported');
    });

    await expect(copyText('boom')).resolves.toBe(false);
  });

  it('leaves no scratch element behind', async () => {
    setClipboard(undefined);
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn().mockReturnValue(true);

    await copyText('tidy');

    expect(document.querySelectorAll('textarea')).toHaveLength(0);
  });

  it('copies the exact text, including newlines', async () => {
    // The agent snippets this is used for are multi-line shell commands.
    setClipboard(undefined);
    let captured = '';
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => {
      captured = (document.querySelector('textarea') as HTMLTextAreaElement)?.value ?? '';
      return true;
    });

    await copyText('line one\nline two');

    expect(captured).toBe('line one\nline two');
  });

  it('treats empty input as a no-op success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    await expect(copyText('')).resolves.toBe(true);
    expect(writeText).not.toHaveBeenCalled();
  });
});
