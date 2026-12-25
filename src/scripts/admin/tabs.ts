// Accessible tabs (WAI-ARIA tablist pattern) synced with location.hash.

export const initTabs = (list: HTMLElement) => {
  const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panelOf = (tab: HTMLElement) => document.getElementById(tab.getAttribute('aria-controls') ?? '');

  const select = (tab: HTMLButtonElement, { focus = false, hash = true } = {}) => {
    for (const other of tabs) {
      const active = other === tab;
      other.setAttribute('aria-selected', String(active));
      other.tabIndex = active ? 0 : -1;
      const panel = panelOf(other);
      if (panel) panel.hidden = !active;
    }
    if (focus) tab.focus();
    if (hash && tab.dataset.tab) history.replaceState(null, '', `#${tab.dataset.tab}`);
  };

  const fromHash = () => {
    const name = location.hash.slice(1);
    return tabs.find((tab) => tab.dataset.tab === name);
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      const last = tabs.length - 1;
      const target =
        event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
        : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
        : event.key === 'Home' ? 0
        : event.key === 'End' ? last
        : -1;
      if (target < 0) return;
      event.preventDefault();
      select(tabs[target], { focus: true });
    });
  });

  window.addEventListener('hashchange', () => {
    const tab = fromHash();
    if (tab) select(tab, { hash: false });
  });

  select(fromHash() ?? tabs[0], { hash: false });
};
