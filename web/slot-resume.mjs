// The form DOM is kept alive during a normal Android task switch. Keep a
// snapshot of the last real selection, not the collapsed selection on blur.
export function trackSlotTextSelection(form) {
  const doc = form.ownerDocument;
  let saved;
  const remember = () => {
    const field = doc.activeElement;
    if (doc.visibilityState !== 'visible' || !doc.hasFocus() ||
        !field?.matches?.('.form-grid input[type="text"]') || field.closest('form') !== form) return;
    if (field.selectionStart == null || field.selectionEnd == null) return;
    saved = {field, value:field.value, from:field.selectionStart, to:field.selectionEnd,
      direction:field.selectionDirection};
  };
  form.addEventListener('focusin', remember);
  form.addEventListener('input', remember);
  // selectionchange bubbles on inputs in recent WebViews; select also covers
  // older WebViews and excludes native selection collapse after window blur.
  form.addEventListener('select', remember);
  doc.addEventListener('selectionchange', remember);
  return {
    restore() {
      if (!saved || !form.isConnected) return false;
      const {field, value, from, to, direction} = saved;
      if (field.disabled || field.value !== value || field.closest('form') !== form ||
          (doc.activeElement !== field && doc.activeElement !== doc.body)) return false;
      if (doc.activeElement !== field) field.focus({preventScroll:true});
      if (doc.activeElement !== field) return false;
      field.setSelectionRange(from, to, direction);
      return true;
    },
    dispose() {
      doc.removeEventListener('selectionchange', remember);
    }
  };
}
