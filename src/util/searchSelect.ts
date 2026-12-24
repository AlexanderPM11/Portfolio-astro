// Accessible searchable select. A native <select> stays inside the form as the source of truth
// (so forms, reset and URL logic keep working); this adds a nicer trigger and a panel with search.
const norm = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const setup = (root: HTMLElement) => {
  if (root.dataset.ready === 'true') return;
  root.dataset.ready = 'true';

  const select = root.querySelector<HTMLSelectElement>('select')!;
  const trigger = root.querySelector<HTMLButtonElement>('[data-ss-trigger]')!;
  const valueEl = root.querySelector<HTMLElement>('[data-ss-value]')!;
  const panel = root.querySelector<HTMLElement>('[data-ss-panel]')!;
  const search = root.querySelector<HTMLInputElement>('[data-ss-search]')!;
  const empty = root.querySelector<HTMLElement>('[data-ss-empty]')!;
  const items = [...root.querySelectorAll<HTMLElement>('[role="option"]')];

  const visible = () => items.filter((item) => !item.hidden);

  const setActive = (item: HTMLElement | null) => {
    items.forEach((other) => other.toggleAttribute('data-active', other === item));
    search.setAttribute('aria-activedescendant', item?.id ?? '');
    item?.scrollIntoView({ block: 'nearest' });
  };

  const sync = () => {
    items.forEach((item) => item.setAttribute('aria-selected', String(item.dataset.value === select.value)));
    const current = items.find((item) => item.dataset.value === select.value) ?? items[0];
    valueEl.textContent = current.dataset.label ?? '';
    root.toggleAttribute('data-filtered', select.value !== '');
  };

  const filter = (query: string) => {
    const q = norm(query);
    items.forEach((item) => (item.hidden = !norm(item.dataset.label ?? '').includes(q)));
    empty.hidden = visible().length > 0;
    setActive(visible()[0] ?? null);
  };

  const close = (restoreFocus: boolean) => {
    if (panel.hidden) return;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  };

  const open = () => {
    // Only one panel open at a time.
    document.querySelectorAll<HTMLElement>('[data-search-select]').forEach((other) => {
      if (other !== root) other.querySelector<HTMLButtonElement>('[data-ss-trigger][aria-expanded="true"]')?.click();
    });
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    search.value = '';
    filter('');
    setActive(items.find((item) => item.dataset.value === select.value && !item.hidden) ?? visible()[0] ?? null);
    search.focus();
  };

  const choose = (item: HTMLElement) => {
    select.value = item.dataset.value ?? '';
    // Non-bubbling first so the widget state is right, then the real change for the form.
    sync();
    select.dispatchEvent(new Event('change', { bubbles: true }));
    close(true);
  };

  trigger.addEventListener('click', () => (panel.hidden ? open() : close(true)));
  trigger.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && panel.hidden) {
      event.preventDefault();
      open();
    }
  });

  search.addEventListener('input', () => filter(search.value));
  search.addEventListener('keydown', (event) => {
    const list = visible();
    const index = list.findIndex((item) => item.hasAttribute('data-active'));
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(list[Math.min(index + 1, list.length - 1)] ?? null);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(list[Math.max(index - 1, 0)] ?? null);
    } else if (event.key === 'Home' && list.length) {
      event.preventDefault();
      setActive(list[0]);
    } else if (event.key === 'End' && list.length) {
      event.preventDefault();
      setActive(list[list.length - 1]);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const active = list[index];
      if (active) choose(active);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      close(false);
    }
  });

  items.forEach((item) => {
    item.addEventListener('click', () => choose(item));
    item.addEventListener('pointermove', () => setActive(item));
  });

  document.addEventListener('click', (event) => {
    if (!root.contains(event.target as Node)) close(false);
  });

  // Form reset, or code changing the native value: refresh the widget.
  select.addEventListener('change', sync);
  // The browser resets the controls after the reset event, so wait for the next task.
  select.form?.addEventListener('reset', () => setTimeout(sync, 0));
  sync();
};

export const initSearchSelects = () =>
  document.querySelectorAll<HTMLElement>('[data-search-select]').forEach(setup);
