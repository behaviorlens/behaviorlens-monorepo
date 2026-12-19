// Copy text to the clipboard. The Clipboard API is missing or refused in some
// browsers (an insecure origin, a denied permission, a sandboxed frame), so a
// selection copy is tried next. Resolves true when the text was copied and
// false when the browser blocked both, so the caller can say so.
// How long a copy button shows that it copied.
export const COPY_FEEDBACK_MS = 2000;

export const copyToClipboard = async text => {
  const value = String(text ?? '');
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (error) {
      // Fall back to the selection copy below.
    }
  }
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const previousFocus = document.activeElement;
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '0';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand?.('copy') === true;
  } catch (error) {
    copied = false;
  }
  document.body.removeChild(textarea);
  previousFocus?.focus?.({ preventScroll: true });
  return copied;
};
