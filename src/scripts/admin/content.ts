import type { Lesson, Module } from '../../server/admin.ts';
import { badge, iconBtn, iconBtnDanger } from '../../components/admin/classes.ts';
import { thumbnailUrl } from '../../util/youtube.ts';
import { openBulkDialog } from './bulk-dialog.ts';
import { openLessonDialog } from './lesson-dialog.ts';
import { courseUrl, enqueue, lessonFiles, notify, onChange, reload, state } from './state.ts';
import { api, byId, clear, confirmDialog, errorMessage, h, icon, promptDialog, toast } from './ui.ts';

const tree = byId('tree');
const emptyBox = byId('tree-empty');
const orderStatus = byId('order-status');
let focusKey: string | null = null;

// ---- order: local change first, then one PUT with the whole structure ---------------------------

const renumber = () =>
  state.modules.forEach((module, mi) => {
    module.position = mi + 1;
    module.lessons.forEach((lesson, li) => {
      lesson.position = li + 1;
      lesson.moduleId = module.id;
    });
  });

const persistOrder = () => {
  orderStatus.textContent = 'Guardando ordenâ€¦';
  void enqueue(async () => {
    try {
      await api(courseUrl('/order'), {
        method: 'PUT',
        body: { modules: state.modules.map((module) => ({ id: module.id, lessonIds: module.lessons.map((lesson) => lesson.id) })) },
      });
      orderStatus.textContent = 'Orden guardado.';
    } catch (error) {
      orderStatus.textContent = '';
      toast(`No se pudo guardar el orden: ${errorMessage(error)}`, 'error');
      await reload(false).catch(() => undefined); // called from inside the queue: must not wait for it
    }
  });
};

const commitOrder = (key: string | null) => {
  renumber();
  focusKey = key;
  notify();
  persistOrder();
};

// toIndex is relative to the list once the moved item has been taken out.
const moveModule = (id: number, toIndex: number, key: string | null = null) => {
  const from = state.modules.findIndex((module) => module.id === id);
  if (from < 0) return;
  const [moved] = state.modules.splice(from, 1);
  state.modules.splice(toIndex, 0, moved);
  commitOrder(key);
};

const moveLesson = (id: number, toModuleId: number, toIndex: number, key: string | null = null) => {
  const source = state.modules.find((module) => module.lessons.some((lesson) => lesson.id === id));
  const target = state.modules.find((module) => module.id === toModuleId);
  if (!source || !target) return;
  const [moved] = source.lessons.splice(source.lessons.findIndex((lesson) => lesson.id === id), 1);
  target.lessons.splice(toIndex, 0, moved);
  commitOrder(key);
};

// ---- rendering -----------------------------------------------------------------------------------

const lessonMeta = (lesson: Lesson): HTMLElement => {
  const parts: (HTMLElement | string)[] = [];
  parts.push(lesson.youtubeId ? h('span', { class: badge.info }, 'YouTube') : lesson.videoUrl ? h('span', { class: badge.muted }, 'Enlace externo') : h('span', { class: badge.warn }, 'Sin video'));
  if (lesson.durationMinutes !== null && lesson.durationMinutes !== undefined) parts.push(h('span', { class: 'text-xs text-gray-400' }, `${lesson.durationMinutes} min`));
  const files = lessonFiles(lesson.id).length;
  if (files > 0) parts.push(h('span', { class: 'text-xs text-gray-400' }, `${files} ${files === 1 ? 'archivo' : 'archivos'}`));
  return h('div', { class: 'mt-1 flex flex-wrap items-center gap-2' }, ...parts);
};

const actionButton = (key: string, label: string, name: Parameters<typeof icon>[0], onClick: () => void, disabled = false, danger = false) => {
  const button = h('button', { type: 'button', class: danger ? iconBtnDanger : iconBtn, 'aria-label': label, title: label, 'data-key': key, disabled });
  button.append(icon(name));
  button.addEventListener('click', onClick);
  return button;
};

const lessonItem = (module: Module, lesson: Lesson, mi: number, li: number): HTMLElement => {
  const first = mi === 0 && li === 0;
  const last = mi === state.modules.length - 1 && li === module.lessons.length - 1;
  const up = () => {
    if (li > 0) moveLesson(lesson.id, module.id, li - 1, `l${lesson.id}-up`);
    else if (mi > 0) moveLesson(lesson.id, state.modules[mi - 1].id, state.modules[mi - 1].lessons.length, `l${lesson.id}-up`);
  };
  const down = () => {
    if (li < module.lessons.length - 1) moveLesson(lesson.id, module.id, li + 1, `l${lesson.id}-down`);
    else if (mi < state.modules.length - 1) moveLesson(lesson.id, state.modules[mi + 1].id, 0, `l${lesson.id}-down`);
  };
  const title = h('button', { type: 'button', class: 'block min-w-0 truncate text-left font-semibold text-white hover:text-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500' }, lesson.title);
  title.addEventListener('click', () => openLessonDialog({ lesson }));
  const thumb = lesson.youtubeId
    ? h('img', { src: thumbnailUrl(lesson.youtubeId), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', class: 'hidden h-10 w-16 shrink-0 rounded-lg object-cover sm:block' })
    : h('span', { class: 'hidden h-10 w-16 shrink-0 items-center justify-center rounded-lg bg-white/5 text-gray-400 sm:flex' }, icon('play', 18));
  const item = h(
    'li',
    { class: 'flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:flex-row sm:items-center', draggable: 'true', 'data-lesson-id': lesson.id },
    h(
      'div',
      { class: 'flex min-w-0 flex-1 items-center gap-3' },
      h('span', { class: 'cursor-grab text-gray-400', 'aria-hidden': 'true', title: 'Arrastra para reordenar' }, icon('grip', 18)),
      h('span', { class: 'w-6 shrink-0 text-center text-sm tabular-nums text-gray-400' }, li + 1),
      thumb,
      h('div', { class: 'min-w-0 flex-1' }, title, lessonMeta(lesson)),
    ),
    h(
      'div',
      { class: 'flex flex-wrap gap-1' },
      actionButton(`l${lesson.id}-up`, `Subir la lecciÃ³n Â«${lesson.title}Â»`, 'up', up, first),
      actionButton(`l${lesson.id}-down`, `Bajar la lecciÃ³n Â«${lesson.title}Â»`, 'down', down, last),
      actionButton(`l${lesson.id}-edit`, `Editar la lecciÃ³n Â«${lesson.title}Â»`, 'pencil', () => openLessonDialog({ lesson })),
      actionButton(`l${lesson.id}-del`, `Borrar la lecciÃ³n Â«${lesson.title}Â»`, 'trash', () => deleteLesson(lesson), false, true),
    ),
  );
  item.addEventListener('dragstart', (event) => {
    event.stopPropagation();
    startDrag(event, 'lesson', lesson.id, item);
  });
  return item;
};

const moduleItem = (module: Module, mi: number): HTMLElement => {
  const grip = h('span', { class: 'cursor-grab text-gray-400', 'aria-hidden': 'true', title: 'Arrastra para reordenar el mÃ³dulo' }, icon('grip', 18));
  const header = h(
    'div',
    { class: 'flex flex-col gap-2 p-4 sm:flex-row sm:items-center', draggable: 'true' },
    h(
      'div',
      { class: 'flex min-w-0 flex-1 items-center gap-3' },
      grip,
      h('div', { class: 'min-w-0' }, h('h3', { class: 'truncate text-base font-bold' }, `${mi + 1}. ${module.title}`), h('p', { class: 'text-xs text-gray-400' }, `${module.lessons.length} ${module.lessons.length === 1 ? 'lecciÃ³n' : 'lecciones'}`)),
    ),
    h(
      'div',
      { class: 'flex flex-wrap gap-1' },
      actionButton(`m${module.id}-up`, `Subir el mÃ³dulo Â«${module.title}Â»`, 'up', () => moveModule(module.id, mi - 1, `m${module.id}-up`), mi === 0),
      actionButton(`m${module.id}-down`, `Bajar el mÃ³dulo Â«${module.title}Â»`, 'down', () => moveModule(module.id, mi + 1, `m${module.id}-down`), mi === state.modules.length - 1),
      actionButton(`m${module.id}-add`, `AÃ±adir lecciÃ³n al mÃ³dulo Â«${module.title}Â»`, 'plus', () => openLessonDialog({ moduleId: module.id })),
      actionButton(`m${module.id}-rename`, `Renombrar el mÃ³dulo Â«${module.title}Â»`, 'pencil', () => renameModule(module)),
      actionButton(`m${module.id}-del`, `Borrar el mÃ³dulo Â«${module.title}Â»`, 'trash', () => deleteModule(module), false, true),
    ),
  );
  const list = h('ul', { class: 'space-y-2 px-3 pb-4 sm:px-4', 'data-lessons': module.id, 'aria-label': `Lecciones de ${module.title}` });
  if (module.lessons.length === 0) list.append(h('li', { class: 'rounded-2xl border border-dashed border-white/15 p-4 text-center text-sm text-gray-400' }, 'Sin lecciones. AÃ±ade una o arrastra una aquÃ­.'));
  module.lessons.forEach((lesson, li) => list.append(lessonItem(module, lesson, mi, li)));
  const item = h('li', { class: 'rounded-3xl border border-white/10 bg-white/[0.04]', 'data-module-id': module.id }, header, list);
  header.addEventListener('dragstart', (event) => {
    event.stopPropagation();
    startDrag(event, 'module', module.id, item);
  });
  return item;
};

const render = () => {
  clear(tree);
  emptyBox.classList.toggle('hidden', state.modules.length > 0);
  state.modules.forEach((module, mi) => tree.append(moduleItem(module, mi)));
  if (focusKey) {
    const target = document.querySelector<HTMLElement>(`[data-key="${focusKey}"]`);
    if (target && !(target as HTMLButtonElement).disabled) target.focus();
    else if (target) target.closest('li')?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
    focusKey = null;
  }
};

// ---- drag and drop (HTML5) -----------------------------------------------------------------------

type Drag = { type: 'module' | 'lesson'; id: number };
type Drop = { moduleId: number; index: number };
let drag: Drag | null = null;
let drop: Drop | null = null;
const marker = h('li', { class: 'h-1 list-none rounded-full bg-orange-500', 'aria-hidden': 'true' });

const startDrag = (event: DragEvent, type: Drag['type'], id: number, element: HTMLElement) => {
  drag = { type, id };
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(id));
    event.dataTransfer.setDragImage(element, 16, 16);
  }
  setTimeout(() => element.classList.add('opacity-40', 'is-dragged'), 0);
};

const endDrag = () => {
  marker.remove();
  tree.querySelectorAll('.is-dragged').forEach((node) => node.classList.remove('opacity-40', 'is-dragged'));
  drag = null;
  drop = null;
};

// Where would the pointer drop among the container's direct items (the dragged one excluded)?
const place = (container: HTMLElement, selector: string, y: number): number => {
  const items = [...container.querySelectorAll<HTMLElement>(`:scope > ${selector}`)].filter((node) => !node.classList.contains('is-dragged'));
  let index = 0;
  for (const node of items) {
    const rect = node.getBoundingClientRect();
    if (y > rect.top + rect.height / 2) index++;
    else break;
  }
  container.insertBefore(marker, items[index] ?? null);
  return index;
};

tree.addEventListener('dragover', (event) => {
  if (!drag) return;
  if (drag.type === 'module') {
    event.preventDefault();
    drop = { moduleId: 0, index: place(tree, 'li[data-module-id]', event.clientY) };
  } else {
    const list = (event.target as Element).closest('li[data-module-id]')?.querySelector<HTMLElement>(':scope > ul[data-lessons]');
    if (!list) return;
    event.preventDefault();
    drop = { moduleId: Number(list.dataset.lessons), index: place(list, 'li[data-lesson-id]', event.clientY) };
  }
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
});

tree.addEventListener('dragleave', (event) => {
  if (!tree.contains(event.relatedTarget as Node | null)) {
    marker.remove();
    drop = null;
  }
});

tree.addEventListener('drop', (event) => {
  event.preventDefault();
  const current = drag;
  const target = drop;
  endDrag();
  if (!current || !target) return;
  if (current.type === 'module') moveModule(current.id, target.index);
  else moveLesson(current.id, target.moduleId, target.index);
});

tree.addEventListener('dragend', endDrag);

// ---- module / lesson actions ---------------------------------------------------------------------

const renameModule = async (module: Module) => {
  const title = await promptDialog({ title: 'Renombrar mÃ³dulo', label: 'TÃ­tulo del mÃ³dulo', value: module.title, confirmLabel: 'Renombrar' });
  if (!title || title === module.title) return;
  const previous = module.title;
  module.title = title;
  focusKey = `m${module.id}-rename`;
  notify();
  try {
    await api(courseUrl(`/modules/${module.id}`), { method: 'PUT', body: { title } });
    toast('MÃ³dulo renombrado.');
  } catch (error) {
    module.title = previous;
    notify();
    toast(errorMessage(error), 'error');
  }
};

const deleteModule = async (module: Module) => {
  const count = module.lessons.length;
  const ok = await confirmDialog({
    title: 'Borrar mÃ³dulo',
    message: count > 0 ? `Se borrarÃ¡ Â«${module.title}Â» con sus ${count} ${count === 1 ? 'lecciÃ³n' : 'lecciones'}, sus archivos y el progreso de los alumnos. No se puede deshacer.` : `Se borrarÃ¡ el mÃ³dulo Â«${module.title}Â».`,
    confirmLabel: 'Borrar mÃ³dulo',
    danger: true,
  });
  if (!ok) return;
  try {
    await api(courseUrl(`/modules/${module.id}`), { method: 'DELETE' });
    const gone = new Set(module.lessons.map((lesson) => lesson.id));
    state.modules = state.modules.filter((item) => item.id !== module.id);
    state.files = state.files.filter((file) => file.lessonId === null || !gone.has(file.lessonId));
    renumber();
    notify();
    toast('MÃ³dulo borrado.');
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
};

const deleteLesson = async (lesson: Lesson) => {
  const ok = await confirmDialog({ title: 'Borrar lecciÃ³n', message: `Se borrarÃ¡ Â«${lesson.title}Â», sus archivos y el progreso asociado. No se puede deshacer.`, confirmLabel: 'Borrar lecciÃ³n', danger: true });
  if (!ok) return;
  try {
    await api(courseUrl(`/lessons/${lesson.id}`), { method: 'DELETE' });
    for (const module of state.modules) module.lessons = module.lessons.filter((item) => item.id !== lesson.id);
    state.files = state.files.filter((file) => file.lessonId !== lesson.id);
    renumber();
    notify();
    toast('LecciÃ³n borrada.');
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
};

const moduleForm = byId<HTMLFormElement>('module-form');
const moduleInput = byId<HTMLInputElement>('module-title');
moduleForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = moduleInput.value.trim();
  if (title.length < 2) {
    toast('El tÃ­tulo del mÃ³dulo necesita al menos 2 caracteres.', 'error');
    moduleInput.focus();
    return;
  }
  const button = moduleForm.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (button) button.disabled = true;
  try {
    const created = await api<Module>(courseUrl('/modules'), { method: 'POST', body: { title } });
    state.modules.push({ ...created, lessons: created.lessons ?? [] });
    renumber();
    moduleInput.value = '';
    notify();
    toast('MÃ³dulo creado.');
  } catch (error) {
    toast(errorMessage(error), 'error');
  } finally {
    if (button) button.disabled = false;
    moduleInput.focus();
  }
});

const needModule = (open: () => void) => () => {
  if (state.modules.length === 0) {
    toast('Crea primero un mÃ³dulo.', 'error');
    moduleInput.focus();
    return;
  }
  open();
};
byId('add-lesson-btn').addEventListener('click', needModule(() => openLessonDialog({})));
byId('bulk-btn').addEventListener('click', needModule(() => openBulkDialog()));

onChange(render);
