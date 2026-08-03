/**
 * Copy text to the clipboard, in every context the dashboard actually runs in.
 *
 * `navigator.clipboard` is only defined in a **secure context** — HTTPS, or localhost. Shadowbroker
 * is routinely reached over plain HTTP by LAN address: `make up-lan` binds 0.0.0.0 and prints
 * `http://<LAN_IP>:3000` for other devices, and self-hosted installs behind a reverse proxy are
 * often plain HTTP internally. In those contexts `navigator.clipboard` is `undefined`, so calling
 * `navigator.clipboard.writeText(...)` directly throws
 * `TypeError: Cannot read properties of undefined (reading 'writeText')` and the click appears to
 * do nothing.
 *
 * This helper prefers the async Clipboard API and falls back to a hidden `<textarea>` plus
 * `document.execCommand('copy')`, which still works on insecure origins. It never throws — callers
 * get a boolean so they can decide whether to show "copied".
 */

/** Returns true when the text reached the clipboard. */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return true;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Secure context, but the write was refused — the document may not have been focused, or
      // the permission was denied. The legacy path often still succeeds, so fall through.
    }
  }

  return legacyCopy(text);
}

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;

  const textarea = document.createElement('textarea');
  textarea.value = text;
  // Keep it out of sight and out of the layout, but still selectable: `display: none` and
  // `visibility: hidden` both make the selection — and therefore the copy — fail.
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';

  const previouslyFocused = document.activeElement as HTMLElement | null;

  try {
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    // Returning focus keeps keyboard navigation where the operator left it.
    previouslyFocused?.focus?.();
  }
}
