import type { Lesson } from '../../server/admin.ts';
import { extractYoutubeId } from '../../util/youtube.ts';
import { courseUrl, findModule, notify, state } from './state.ts';
import { api, byId, clear, closeOnBackdrop, errorMessage, h, toast } from './ui.ts';

const dialog = byId<HTMLDialogElement>('bulk-dialog');
const form = byId<HTMLFormElement>('bulk-form');
const moduleSelect = byId<HTMLSelectElement>('bulk-module');
const links = byId<HTMLTextAreaElement>('bulk-links');
const status = byId('bulk-status');
const submit = byId<HTMLButtonElement>('bulk-submit');

const say = (text: string, bad = false) => {
  status.textContent = text;
  status.classList.toggle('hidden', !text);
  status.classList.toggle('text-red-300', bad);
  status.classList.toggle('text-gray-300', !bad);
};

export const openBulkDialog = (moduleId?: number) => {
  clear(moduleSelect);
  const target = moduleId ?? state.modules.at(-1)?.id;
  for (const module of state.modules) moduleSelect.append(h('option', { value: module.id, selected: module.id === target }, module.title));
  links.value = '';
  say('');
  dialog.showModal();
  links.focus();
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const module = findModule(Number(moduleSelect.value));
  const lines = links.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!module) return say('Crea primero un módulo.', true);
  if (lines.length === 0) return say('Pega al menos un enlace.', true);
  submit.disabled = true;
  links.readOnly = true;
  const skipped: number[] = [];
  const failed: string[] = [];
  let created = 0;
  for (const [index, line] of lines.entries()) {
    if (!extractYoutubeId(line)) {
      skipped.push(index + 1);
      continue;
    }
    say(`Creando lección ${index + 1} de ${lines.length}…`);
    const fallback = `Lección ${module.lessons.length + 1}`;
    let title = fallback;
    try {
      const info = await api<{ title: string | null }>(`/admin/youtube?url=${encodeURIComponent(line)}`);
      const candidate = info.title?.trim().slice(0, 140) ?? '';
      if (candidate.length >= 2) title = candidate;
    } catch {
      // best effort: keep "Lección N"
    }
    try {
      const lesson = await api<Lesson>(courseUrl(`/modules/${module.id}/lessons`), { method: 'POST', body: { title, videoUrl: line } });
      module.lessons.push({ ...lesson, moduleId: module.id });
      created++;
      notify();
    } catch (error) {
      failed.push(`línea ${index + 1}: ${errorMessage(error)}`);
    }
  }
  submit.disabled = false;
  links.readOnly = false;
  const problems = [skipped.length ? `no son enlaces de YouTube (líneas ${skipped.join(', ')})` : '', ...failed].filter(Boolean);
  if (problems.length === 0) {
    dialog.close();
    toast(`${created} ${created === 1 ? 'lección creada' : 'lecciones creadas'}.`);
    return;
  }
  // Keep the dialog open with only the lines that were not created, so the user can fix them.
  links.value = lines.filter((line, index) => skipped.includes(index + 1) || failed.some((item) => item.startsWith(`línea ${index + 1}:`))).join('\n');
  say(`${created} creadas. Revisa: ${problems.join('; ')}.`, true);
  if (created > 0) toast(`${created} ${created === 1 ? 'lección creada' : 'lecciones creadas'}.`);
});

byId('bulk-cancel').addEventListener('click', () => dialog.close());
closeOnBackdrop(dialog);
