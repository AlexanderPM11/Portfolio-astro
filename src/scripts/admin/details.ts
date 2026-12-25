import type { FileItem } from '../../server/admin.ts';
import { btnDanger } from '../../components/admin/classes.ts';
import { courseUrl, notify, onChange, reload, state, uploadFile } from './state.ts';
import { api, byId, busy, clear, confirmDialog, errorMessage, h, toast } from './ui.ts';

const form = byId<HTMLFormElement>('details-form');
const titleInput = byId<HTMLInputElement>('d-title');
const summaryInput = byId<HTMLTextAreaElement>('d-summary');
const descriptionInput = byId<HTMLTextAreaElement>('d-description');
const levelSelect = byId<HTMLSelectElement>('d-level');
const publishedInput = byId<HTMLInputElement>('d-published');
const saveButton = byId<HTMLButtonElement>('details-save');
const errorBox = byId('details-error');

const savePayload = (overrides: Partial<{ published: boolean }> = {}) => ({
  title: titleInput.value.trim(),
  summary: summaryInput.value.trim(),
  description: descriptionInput.value.trim(),
  level: levelSelect.value,
  published: publishedInput.checked,
  ...overrides,
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.classList.add('hidden');
  const payload = savePayload();
  if (payload.title.length < 3) {
    errorBox.textContent = 'El título necesita al menos 3 caracteres.';
    errorBox.classList.remove('hidden');
    titleInput.focus();
    return;
  }
  try {
    await busy(saveButton, 'Guardando…', async () => {
      const saved = await api<typeof state.course>(courseUrl(), { method: 'PUT', body: payload });
      state.course = { ...state.course, ...payload, ...(saved ?? {}) };
    });
    notify();
    toast('Cambios guardados.');
  } catch (error) {
    errorBox.textContent = errorMessage(error);
    errorBox.classList.remove('hidden');
    toast(errorMessage(error), 'error');
  }
});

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
