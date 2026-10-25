/** Try selection copy synchronously in the tap gesture for embedded mobile WebViews.
 * Clipboard API is a fallback when the legacy command reports failure.
 * Neither path reports success unless its browser API succeeds.
 */
export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (!text.trim()) return false;

  const previous = document.activeElement;
  const editor = previous instanceof HTMLTextAreaElement || previous instanceof HTMLInputElement ? previous : null;
  const selectionStart = editor?.selectionStart;
  const selectionEnd = editor?.selectionEnd;
  const target = document.createElement("textarea");
  target.value = text;
  target.readOnly = true;
  target.setAttribute("aria-hidden", "true");
  target.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;";
  document.body.appendChild(target);

  let copied = false;
  try {
    target.focus({ preventScroll: true });
    target.select();
    target.setSelectionRange(0, text.length);
    copied = document.execCommand("copy") === true;
  } catch {
    // Continue to Clipboard API if the embedded browser blocks legacy copy.
  } finally {
    target.remove();
    try {
      if (previous instanceof HTMLElement && document.contains(previous)) {
        previous.focus({ preventScroll: true });
        if (editor && typeof selectionStart === "number" && typeof selectionEnd === "number") {
          editor.setSelectionRange(selectionStart, selectionEnd);
        }
      }
    } catch {
      // Focus restoration must not overwrite the actual copy result.
    }
  }

  if (copied) return true;
  try {
    if (typeof navigator.clipboard?.writeText !== "function") return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
