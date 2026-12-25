import type { FileItem } from '../../server/admin.ts';
import { btnDanger } from '../../components/admin/classes.ts';
import { badge } from '../../components/admin/classes.ts';
import { areaLabel, formatMinutes, formatPrice, LEVELS, LIMITS, parsePrice, parseRequirements, readiness, validateFields, type FieldErrors } from './course-fields.ts';
import { allLessons, courseUrl, notify, onChange, reload, state, uploadFile } from './state.ts';
import { api, byId, busy, clear, confirmDialog, errorMessage, h, levelLabel, toast } from './ui.ts';

export const FLASH_KEY = 'admin-flash';

const form = byId<HTMLFormElement>('details-form');
form.noValidate = true; // inline messages replace the browser bubbles
const titleInput = byId<HTMLInputElement>('d-title');
const summaryInput = byId<HTMLTextAreaElement>('d-summary');
const descriptionInput = byId<HTMLTextAreaElement>('d-description');
const levelSelect = byId<HTMLSelectElement>('d-level');
const areaSelect = byId<HTMLSelectElement>('d-area');
const outcomeInput = byId<HTMLTextAreaElement>('d-outcome');
const audienceInput = byId<HTMLTextAreaElement>('d-audience');
const requirementsInput = byId<HTMLTextAreaElement>('d-requirements');
const priceInput = byId<HTMLInputElement>('d-price');
const publishedInput = byId<HTMLInputElement>('d-published');
const saveButton = byId<HTMLButtonElement>('details-save');
const dirtyNote = byId('details-dirty');
const errorBox = byId('details-error');

const fieldInputs: Record<keyof FieldErrors, HTMLInputElement | HTMLTextAreaElement> = {
  title: titleInput,
  summary: summaryInput,
  outcome: outcomeInput,
  audience: audienceInput,
  requirements: requirementsInput,
  price: priceInput,
};

const savePayload = (overrides: Partial<{ published: boolean }> = {}) => ({
  title: titleInput.value.trim(),
  summary: summaryInput.value.trim(),
  description: descriptionInput.value.trim(),
  level: levelSelect.value,
  area: areaSelect.value,
  outcome: outcomeInput.value.trim(),
  audience: audienceInput.value.trim(),
  requirements: parseRequirements(requirementsInput.value),
  price: parsePrice(priceInput.value),
  published: publishedInput.checked,
  ...overrides,
});

const fieldValues = () => ({
  title: titleInput.value,
  summary: summaryInput.value,
  outcome: outcomeInput.value,
  audience: audienceInput.value,
  requirements: requirementsInput.value,
  price: priceInput.value,
});

const showErrors = (errors: FieldErrors) => {
  for (const key of Object.keys(fieldInputs) as (keyof FieldErrors)[]) {
    const message = errors[key];
    const field = fieldInputs[key];
    const box = document.getElementById(`d-${key}-error`);
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    if (box) {
      box.textContent = message ?? '';
      box.classList.toggle('hidden', !message);
    }
  }
};

// ---- dirty tracking ------------------------------------------------------------------------------

let snapshot = '';
let leaving = false;
const takeSnapshot = () => (snapshot = JSON.stringify(savePayload()));
const isDirty = () => JSON.stringify(savePayload()) !== snapshot;

const refreshDirty = () => {
  const dirty = isDirty();
  saveButton.disabled = !dirty;
  dirtyNote.classList.toggle('hidden', !dirty);
};

window.addEventListener('beforeunload', (event) => {
  if (leaving || !isDirty()) return;
  event.preventDefault();
  event.returnValue = '';
});

const setCounter = (input: HTMLTextAreaElement, id: string, max: number) => {
  const counter = byId(id);
  const length = input.value.trim().length;
  counter.textContent = `${length}/${max}`;
  counter.classList.toggle('text-red-300', length > max);
};

const onFieldInput = () => {
  setCounter(outcomeInput, 'd-outcome-count', LIMITS.outcome);
  setCounter(audienceInput, 'd-audience-count', LIMITS.audience);
  refreshDirty();
  renderPreview();
};
form.addEventListener('input', onFieldInput);
form.addEventListener('change', onFieldInput);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.classList.add('hidden');
  const errors = validateFields(fieldValues());
  showErrors(errors);
  const first = (Object.keys(errors) as (keyof FieldErrors)[])[0];
  if (first) {
    fieldInputs[first].focus();
    return;
  }
  if (!isDirty()) return;
  const payload = savePayload();
  try {
    await busy(saveButton, 'Guardando…', async () => {
      const saved = await api<typeof state.course>(courseUrl(), { method: 'PUT', body: payload });
      state.course = { ...state.course, ...payload, ...(saved ?? {}) };
    });
    takeSnapshot();
    refreshDirty();
    notify();
    toast('Cambios guardados.');
  } catch (error) {
    refreshDirty();
    errorBox.textContent = errorMessage(error);
    errorBox.classList.remove('hidden');
    toast(errorMessage(error), 'error');
  }
});

// ---- duplicate -----------------------------------------------------------------------------------

const duplicateButton = byId<HTMLButtonElement>('duplicate-btn');
duplicateButton.addEventListener('click', async () => {
  const unsaved = isDirty() ? ' Los cambios sin guardar de este formulario no se copiarán.' : '';
  const ok = await confirmDialog({
    title: 'Duplicar curso',
    message: `Se creará una copia en borrador de «${state.course.title}» con sus módulos y lecciones (enlaces de YouTube y duraciones). No se copian archivos, alumnos ni progreso.${unsaved}`,
    confirmLabel: 'Duplicar',
  });
  if (!ok) return;
  try {
    const copy = await busy(duplicateButton, 'Duplicando…', () => api<{ slug: string }>(courseUrl('/duplicate'), { method: 'POST' }));
    leaving = true;
    try {
      sessionStorage.setItem(FLASH_KEY, 'Curso duplicado. Estás editando la copia (borrador).');
    } catch {
      // storage unavailable: the redirect still works, only the toast is lost
    }
    location.assign(`/admin/${encodeURIComponent(copy.slug)}`);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
});

// ---- catalog preview + readiness -----------------------------------------------------------------

const previewCard = byId('preview-card');
const readinessList = byId('readiness-list');
const catalogLink = byId('catalog-link');

const renderPreview = () => {
  const title = titleInput.value.trim() || 'Sin título';
  const summary = summaryInput.value.trim();
  const lessons = allLessons();
  const minutes = lessons.reduce((sum, lesson) => sum + (lesson.durationMinutes ?? 0), 0);
  const duration = formatMinutes(minutes);
  const price = formatPrice(parsePrice(priceInput.value));
  const cover = state.files.filter((file) => file.kind === 'cover').at(-1);
  const level = LEVELS.find((item) => item.value === levelSelect.value)?.label ?? levelLabel(levelSelect.value);

  clear(previewCard);
  previewCard.append(
    cover
      ? h('img', { src: `/api/files/${encodeURIComponent(cover.id)}`, alt: '', class: 'aspect-video w-full object-cover' })
      : h('div', { class: 'flex aspect-video items-center justify-center bg-white/5 p-4 text-center text-sm text-gray-400' }, 'Sin portada'),
    h(
      'div',
      { class: 'space-y-3 p-4' },
      h('div', { class: 'flex flex-wrap gap-2' }, h('span', { class: badge.info }, areaLabel(areaSelect.value)), h('span', { class: badge.muted }, level)),
      h('h4', { class: 'break-words text-lg font-bold text-white' }, title),
      h('p', { class: 'break-words text-sm text-gray-300' }, summary || 'Sin resumen todavía.'),
      h(
        'div',
        { class: 'flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-sm text-gray-300' },
        h('span', {}, [`${lessons.length} ${lessons.length === 1 ? 'lección' : 'lecciones'}`, duration].filter(Boolean).join(' · ')),
        price ? h('strong', { class: 'text-white' }, price) : null,
      ),
    ),
  );

  clear(readinessList);
  const items = readiness({ summary: summaryInput.value, hasCover: Boolean(cover), lessonCount: lessons.length, outcome: outcomeInput.value, published: publishedInput.checked });
  for (const item of items) {
    const warning = item.warning ?? (!item.ok && item.key !== 'published' ? 'Falta' : '');
    readinessList.append(
      h(
        'li',
        { class: 'flex flex-wrap items-center gap-2' },
        h('span', { class: item.ok ? 'text-green-300' : 'text-amber-300', 'aria-hidden': 'true' }, item.ok ? '✓' : '!'),
        h('span', { class: item.ok ? 'text-gray-200' : 'text-gray-100' }, item.label),
        h('span', { class: 'sr-only' }, item.ok ? ': cumple' : ': pendiente'),
        !item.ok && warning ? h('span', { class: badge.warn }, warning) : null,
      ),
    );
  }
  catalogLink.classList.toggle('hidden', !state.course.published);
};

// Re-fills the form from the saved course (first render and after a reload).
let initialised = false;
const syncFromState = () => {
  if (!initialised) {
    initialised = true;
    onFieldInput();
    takeSnapshot();
    refreshDirty();
  }
  renderPreview();
};

// ---- cover ---------------------------------------------------------------------------------------

const coverBox = byId('cover-box');
const coverFile = byId<HTMLInputElement>('cover-file');
const coverUpload = byId<HTMLButtonElement>('cover-upload');
const coverActions = byId('cover-actions');

const covers = (): FileItem[] => state.files.filter((file) => file.kind === 'cover');

const renderCover = () => {
  const current = covers().at(-1);
  clear(coverBox);
  clear(coverActions);
  if (current) {
    coverBox.append(h('img', { src: `/api/files/${encodeURIComponent(current.id)}`, alt: `Portada de ${state.course.title}`, class: 'aspect-video w-full object-cover' }));
    const remove = h('button', { type: 'button', class: btnDanger }, 'Quitar portada');
    remove.addEventListener('click', removeCover);
    coverActions.append(remove);
  } else {
    coverBox.append(h('p', { class: 'flex aspect-video items-center justify-center p-4 text-center text-sm text-gray-400' }, 'Sin portada todavía.'));
  }
  coverUpload.textContent = current ? 'Reemplazar portada' : 'Subir portada';
};

const removeCover = async () => {
  const ok = await confirmDialog({ title: 'Quitar portada', message: 'Se borrará la imagen de portada del curso.', confirmLabel: 'Quitar', danger: true });
  if (!ok) return;
  try {
    for (const file of covers()) await api(courseUrl(`/files/${encodeURIComponent(file.id)}`), { method: 'DELETE' });
    state.files = state.files.filter((file) => file.kind !== 'cover');
    notify();
    toast('Portada eliminada.');
  } catch (error) {
    toast(errorMessage(error), 'error');
    await reload().catch(() => undefined);
  }
};

byId<HTMLFormElement>('cover-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = coverFile.files?.[0];
  if (!file) {
    toast('Elige una imagen PNG, JPG o WEBP.', 'error');
    coverFile.focus();
    return;
  }
  const previous = new Set(covers().map((item) => item.id));
  try {
    await busy(coverUpload, 'Subiendo…', async () => {
      await uploadFile(file, 'cover');
      await reload();
      // Keep a single cover even if the API stores every upload: drop the older ones (best effort).
      const stale = covers().filter((item) => previous.has(item.id));
      if (stale.length > 0 && covers().length > stale.length) {
        await Promise.all(stale.map((item) => api(courseUrl(`/files/${encodeURIComponent(item.id)}`), { method: 'DELETE' }).catch(() => undefined)));
        await reload();
      }
    });
    coverFile.value = '';
    toast('Portada actualizada.');
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
});

// ---- danger zone ---------------------------------------------------------------------------------

const deleteInput = byId<HTMLInputElement>('delete-confirm');
const deleteButton = byId<HTMLButtonElement>('delete-btn');
deleteInput.addEventListener('input', () => (deleteButton.disabled = deleteInput.value.trim() !== state.slug));
deleteButton.addEventListener('click', async () => {
  if (deleteInput.value.trim() !== state.slug) return;
  const ok = await confirmDialog({
    title: 'Borrar curso',
    message: `Se borrará «${state.course.title}» con sus módulos, lecciones, archivos, inscripciones y progreso. No se puede deshacer.`,
    confirmLabel: 'Borrar definitivamente',
    danger: true,
  });
  if (!ok) return;
  try {
    await busy(deleteButton, 'Borrando…', () => api(courseUrl(), { method: 'DELETE' }));
    location.assign('/admin');
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
});

onChange(renderCover);
onChange(syncFromState);
