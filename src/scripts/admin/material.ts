import { btnDanger } from '../../components/admin/classes.ts';
import { courseFiles, courseUrl, notify, onChange, reload, state, uploadFile } from './state.ts';
import { api, busy, byId, clear, confirmDialog, errorMessage, formatBytes, h, toast } from './ui.ts';

const list = byId('material-list');
const empty = byId('material-empty');
const input = byId<HTMLInputElement>('material-file');
const button = byId<HTMLButtonElement>('material-upload');

const render = () => {
  clear(list);
  const files = courseFiles();
  empty.classList.toggle('hidden', files.length > 0);
  for (const file of files) {
    const remove = h('button', { type: 'button', class: btnDanger, 'aria-label': `Borrar ${file.originalName}` }, 'Borrar');
    remove.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Borrar material', message: `¿Borrar «${file.originalName}»? No se puede deshacer.`, confirmLabel: 'Borrar', danger: true });
      if (!ok) return;
      try {
        await api(courseUrl(`/files/${encodeURIComponent(file.id)}`), { method: 'DELETE' });
        state.files = state.files.filter((item) => item.id !== file.id);
        notify();
        toast('Archivo borrado.');
      } catch (error) {
        toast(errorMessage(error), 'error');
      }
    });
    list.append(
      h(
        'li',
        { class: 'flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3' },
        h('a', { href: `/api/files/${encodeURIComponent(file.id)}`, class: 'min-w-0 break-all text-orange-300 underline' }, file.originalName, h('span', { class: 'ml-2 text-xs text-gray-400' }, formatBytes(file.size))),
        remove,
      ),
    );
  }
};

byId<HTMLFormElement>('material-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const files = [...(input.files ?? [])];
  if (files.length === 0) {
    toast('Elige uno o más archivos.', 'error');
    input.focus();
    return;
  }
  await busy(button, 'Subiendo…', async () => {
    let ok = 0;
    for (const file of files) {
      try {
        await uploadFile(file, 'resource');
        ok++;
      } catch (error) {
        toast(`${file.name}: ${errorMessage(error)}`, 'error');
      }
    }
    if (ok > 0) {
      await reload().catch((error) => toast(errorMessage(error), 'error'));
      toast(`${ok} ${ok === 1 ? 'archivo subido' : 'archivos subidos'}.`);
    }
    input.value = '';
  });
});

onChange(render);
