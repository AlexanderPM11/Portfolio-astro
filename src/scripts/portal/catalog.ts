import { HttpError, request, toast } from './http.ts';

// Dashboard: "Solicitar acceso" buttons update the card in place.
document.querySelectorAll<HTMLButtonElement>('[data-request-slug]').forEach((button) => {
  button.addEventListener('click', async () => {
    const slug = button.dataset.requestSlug ?? '';
    if (!slug || button.disabled) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Enviando…';
    try {
      await request('POST', `/api/portal/courses/${encodeURIComponent(slug)}/request`);
      const done = document.createElement('p');
      done.className = 'inline-flex min-h-11 items-center rounded-xl border border-white/15 px-4 text-sm text-gray-300';
      done.setAttribute('role', 'status');
      done.textContent = 'Solicitud enviada';
      button.replaceWith(done);
      toast('Solicitud enviada. Te daré acceso cuando la revise.', 'ok');
    } catch (error) {
      button.disabled = false;
      button.textContent = label;
      toast(error instanceof HttpError ? error.message : 'No se pudo enviar la solicitud.');
    }
  });
});
