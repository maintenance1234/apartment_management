/**
 * Previews opened inside another app's sandboxed frame (a file preview) may not allow forms to submit:
 * the browser blocks the submission before the page's own handler runs, so buttons look dead.
 * The site never sends forms anywhere (every form is handled in script), so in previews that run
 * without a real web address we hand the submit straight to the page's handler instead.
 */
export function routeFormsInSandbox() {
  if (window.origin !== 'null' && window.location.protocol !== 'about:') return;
  const submit = (form: HTMLFormElement, submitter: HTMLElement | null) => {
    const ev = typeof SubmitEvent === 'function'
      ? new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter })
      : new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(ev);
  };
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest('button, input[type=submit]') as HTMLButtonElement | HTMLInputElement | null;
    if (!btn || btn.disabled || !btn.form || btn.type !== 'submit') return;
    e.preventDefault();
    submit(btn.form, btn);
  }, true);
  document.addEventListener('keydown', (e) => {
    const el = e.target as HTMLInputElement | null;
    if (e.key !== 'Enter' || !el || el.tagName !== 'INPUT' || !el.form || e.isComposing) return;
    if (/^(button|submit|checkbox|radio|file)$/.test(el.type)) return;
    e.preventDefault();
    submit(el.form, null);
  }, true);
}
