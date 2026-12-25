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

// Dashboard: client-side search + level chips over "Mis cursos" and "Catálogo".
(function initFilters(): void {
  const input = document.getElementById('portal-search') as HTMLInputElement | null;
  const count = document.getElementById('portal-count');
  if (!input || !count) return;
  const chips = [...document.querySelectorAll<HTMLButtonElement>('[data-level-chip]')];
  const sections = [...document.querySelectorAll<HTMLElement>('[data-portal-section]')];
  const norm = (value: string) =>
    value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  let level = '';
  let timer = 0;

  const announce = (message: string) => {
    count.textContent = message;
  };

  function apply(): void {
    const terms = norm(input!.value).split(' ').filter(Boolean);
    let visible = 0;
    let total = 0;
    for (const section of sections) {
      const cards = [...section.querySelectorAll<HTMLElement>('[data-course-card]')];
      let shown = 0;
      for (const card of cards) {
        const text = norm(card.dataset.search ?? '');
        const ok = terms.every((term) => text.includes(term)) && (!level || card.dataset.level === level);
        card.hidden = !ok;
        if (ok) shown++;
      }
      total += cards.length;
      visible += shown;
      const empty = section.querySelector<HTMLElement>('[data-section-empty]');
      if (empty) empty.hidden = !(cards.length > 0 && shown === 0);
    }
    const filtering = terms.length > 0 || level !== '';
    if (!filtering) announce('');
    else if (visible === 0) announce('No se encontraron cursos con esos filtros.');
    else announce(`${visible} de ${total} ${total === 1 ? 'curso' : 'cursos'}`);
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(apply, 200);
  });
  for (const chip of chips) {
    chip.addEventListener('click', () => {
      level = chip.dataset.levelChip ?? '';
      for (const other of chips) other.setAttribute('aria-pressed', String(other === chip));
      apply();
    });
  }
})();
