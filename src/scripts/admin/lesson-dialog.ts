import type { FileItem, Lesson, Module } from '../../server/admin.ts';
import { btnDanger } from '../../components/admin/classes.ts';
import { embedUrl, extractYoutubeId, thumbnailUrl } from '../../util/youtube.ts';
import { courseUrl, findModule, lessonFiles, notify, reload, state, uploadFile } from './state.ts';
import { api, byId, clear, closeOnBackdrop, confirmDialog, debounce, errorMessage, formatBytes, h, icon, toast } from './ui.ts';

const dialog = byId<HTMLDialogElement>('lesson-dialog');
const form = byId<HTMLFormElement>('lesson-form');
const heading = byId('lesson-heading');
const moduleSelect = byId<HTMLSelectElement>('lesson-module');
const urlInput = byId<HTMLInputElement>('lesson-url');
const urlHint = byId('lesson-url-hint');
const preview = byId('lesson-preview');
const titleInput = byId<HTMLInputElement>('lesson-title');
const durationInput = byId<HTMLInputElement>('lesson-duration');
const bodyInput = byId<HTMLTextAreaElement>('lesson-body');
const fileInput = byId<HTMLInputElement>('lesson-file');
const filesList = byId('lesson-files');
const errorBox = byId('lesson-error');
const submit = byId<HTMLButtonElement>('lesson-submit');

const DEFAULT_HINT = 'Pega un enlace de YouTube: se autocompleta el título.';
let editing: Lesson | null = null;
let ticket = 0;

const showError = (message: string | null) => {
  errorBox.textContent = message ?? '';
  errorBox.classList.toggle('hidden', !message);
};

const setHint = (text: string, bad = false) => {
  urlHint.textContent = text;
  urlHint.classList.toggle('text-red-300', bad);
  urlHint.classList.toggle('text-gray-400', !bad);
};

const showPreview = (id: string) => {
  clear(preview);
  preview.classList.remove('hidden');
  const play = h(
    'button',
    { type: 'button', class: 'group relative block aspect-video w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500', 'aria-label': 'Ver vista previa del video' },
    h('img', { src: thumbnailUrl(id), alt: '', class: 'h-full w-full object-cover', loading: 'lazy', referrerpolicy: 'no-referrer' }),
    h('span', { class: 'absolute inset-0 flex items-center justify-center bg-black/30 text-white motion-safe:transition group-hover:bg-black/10' }, h('span', { class: 'flex h-14 w-14 items-center justify-center rounded-full bg-orange-500 text-white' }, icon('play', 26))),
  );
  play.addEventListener('click', () => {
    clear(preview);
    preview.append(
      h('iframe', {
        src: embedUrl(id),
        title: 'Vista previa del video',
        class: 'aspect-video w-full',
        loading: 'lazy',
        allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
        allowfullscreen: true,
        referrerpolicy: 'strict-origin-when-cross-origin',
      }),
    );
  });
  preview.append(play);
};

const updatePreview = async () => {
  const mine = ++ticket;
  const raw = urlInput.value.trim();
  clear(preview);
  preview.classList.add('hidden');
  if (!raw) return setHint(DEFAULT_HINT);
  const id = extractYoutubeId(raw);
  if (!id) {
    return /^https?:\/\//i.test(raw) ? setHint('Enlace externo: se mostrará como «Ver video» (no se incrusta).') : setHint('El enlace debe empezar por https://', true);
  }
  showPreview(id);
  setHint('Enlace de YouTube válido. Buscando el título…');
  try {
    const info = await api<{ title: string | null }>(`/admin/youtube?url=${encodeURIComponent(raw)}`);
    if (mine !== ticket) return;
    if (info.title && !titleInput.value.trim()) titleInput.value = info.title.slice(0, 140);
    setHint(info.title ? `YouTube · ${info.title}` : 'Enlace de YouTube válido.');
  } catch {
    if (mine === ticket) setHint('Enlace de YouTube válido (no se pudo leer el título).');
  }
};

const renderFiles = () => {
  clear(filesList);
  const files = editing ? lessonFiles(editing.id) : [];
  if (files.length === 0) {
    filesList.append(h('li', { class: 'text-sm text-gray-400' }, 'Sin archivos adjuntos.'));
    return;
  }
  for (const file of files) {
    const remove = h('button', { type: 'button', class: `${btnDanger} !min-h-9 px-3`, 'aria-label': `Borrar ${file.originalName}` }, 'Borrar');
    remove.addEventListener('click', () => removeFile(file));
    filesList.append(
      h(
        'li',
        { class: 'flex flex-wrap items-center justify-between gap-2 text-sm' },
        h('a', { href: `/api/files/${encodeURIComponent(file.id)}`, class: 'min-w-0 break-all text-orange-300 underline' }, `${file.originalName} `, h('span', { class: 'text-gray-400' }, `(${formatBytes(file.size)})`)),
        remove,
      ),
    );
  }
};

const removeFile = async (file: FileItem) => {
  const ok = await confirmDialog({ title: 'Borrar archivo', message: `¿Borrar «${file.originalName}»? No se puede deshacer.`, confirmLabel: 'Borrar', danger: true });
  if (!ok) return;
  try {
    await api(courseUrl(`/files/${encodeURIComponent(file.id)}`), { method: 'DELETE' });
    state.files = state.files.filter((item) => item.id !== file.id);
    renderFiles();
    notify();
    toast('Archivo borrado.');
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
};

export const openLessonDialog = (target: { lesson: Lesson } | { moduleId?: number }) => {
  editing = 'lesson' in target ? target.lesson : null;
  showError(null);
  form.reset();
  clear(moduleSelect);
  const current = editing ? state.modules.find((module) => module.lessons.some((lesson) => lesson.id === editing!.id)) : findModule('moduleId' in target && target.moduleId ? target.moduleId : (state.modules.at(-1)?.id ?? 0));
  for (const module of state.modules) moduleSelect.append(h('option', { value: module.id, selected: module.id === current?.id }, module.title));
  moduleSelect.disabled = editing !== null;
  heading.textContent = editing ? 'Editar lección' : 'Nueva lección';
  submit.textContent = editing ? 'Guardar cambios' : 'Crear lección';
  urlInput.value = editing?.videoUrl ?? '';
  titleInput.value = editing?.title ?? '';
  durationInput.value = editing?.durationMinutes === null || editing?.durationMinutes === undefined ? '' : String(editing.durationMinutes);
  bodyInput.value = editing?.body ?? '';
  renderFiles();
  setHint(DEFAULT_HINT);
  clear(preview);
  preview.classList.add('hidden');
  const id = extractYoutubeId(urlInput.value);
  if (id) {
    showPreview(id);
    setHint('Enlace de YouTube válido.');
  } else if (urlInput.value) void updatePreview();
  dialog.showModal();
  (editing ? titleInput : urlInput).focus();
};

const saveLesson = async (): Promise<Lesson> => {
  const title = titleInput.value.trim();
  const url = urlInput.value.trim();
  const rawDuration = durationInput.value.trim();
  if (title.length < 2 || title.length > 140) throw new Error('El título debe tener entre 2 y 140 caracteres.');
  if (url && !/^https?:\/\//i.test(url)) throw new Error('El enlace del video debe empezar por http:// o https://');
  let durationMinutes: number | null = null;
  if (rawDuration !== '') {
    durationMinutes = Number(rawDuration);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 0 || durationMinutes > 1000) throw new Error('La duración debe ser un número entero de 0 a 1000 minutos.');
  }
  const body = { title, body: bodyInput.value, videoUrl: url || null, durationMinutes };
  if (editing) {
    const updated = await api<Lesson>(courseUrl(`/lessons/${editing.id}`), { method: 'PUT', body });
    for (const module of state.modules) {
      const index = module.lessons.findIndex((lesson) => lesson.id === updated.id);
      if (index >= 0) module.lessons[index] = { ...module.lessons[index], ...updated, moduleId: module.id };
    }
    return updated;
  }
  const module = findModule(Number(moduleSelect.value)) as Module | undefined;
  if (!module) throw new Error('Crea primero un módulo.');
  const created = await api<Lesson>(courseUrl(`/modules/${module.id}/lessons`), { method: 'POST', body });
  module.lessons.push({ ...created, moduleId: module.id });
  return created;
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError(null);
  submit.disabled = true;
  const wasEditing = editing !== null;
  try {
    const lesson = await saveLesson();
    notify();
    const file = fileInput.files?.[0];
    if (file) {
      try {
        await uploadFile(file, 'resource', lesson.id);
        await reload();
      } catch (error) {
        toast(`Lección guardada, pero el archivo falló: ${errorMessage(error)}`, 'error');
      }
    }
    dialog.close();
    toast(wasEditing ? 'Lección actualizada.' : 'Lección creada.');
  } catch (error) {
    showError(errorMessage(error));
  } finally {
    submit.disabled = false;
  }
});

urlInput.addEventListener('input', debounce(() => void updatePreview(), 400));
urlInput.addEventListener('paste', () => setTimeout(() => void updatePreview(), 0));
byId('lesson-close').addEventListener('click', () => dialog.close());
byId('lesson-cancel').addEventListener('click', () => dialog.close());
closeOnBackdrop(dialog);
dialog.addEventListener('close', () => {
  ticket++;
  clear(preview); // stops a playing preview
});
