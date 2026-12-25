import type { AdminEnrollment } from '../../server/admin.ts';
import { badge, btnDanger, btnPrimary } from '../../components/admin/classes.ts';
import { courseUrl, notify, onChange, reload, state } from './state.ts';
import { api, busy, byId, clear, confirmDialog, errorMessage, formatDate, h, timeAgo, toast } from './ui.ts';

const list = byId('enroll-list');
const empty = byId('enroll-empty');

const progressBar = (row: AdminEnrollment) => {
  const percent = Math.max(0, Math.min(100, Math.round(row.progress?.percent ?? 0)));
  return h(
    'div',
    { class: 'w-full min-w-40' },
    h(
      'div',
      { class: 'h-2 overflow-hidden rounded-full bg-white/10', role: 'progressbar', 'aria-label': `Progreso de ${row.name}`, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent },
      h('div', { class: 'h-full rounded-full bg-orange-500', style: `width:${percent}%` }),
    ),
    h('p', { class: 'mt-1 text-xs text-gray-400' }, `${row.progress?.completed ?? 0}/${row.progress?.total ?? 0} lecciones · ${percent}%`),
  );
};

const setStatus = async (row: AdminEnrollment, status: 'active' | 'none') => {
  if (status === 'none') {
    const ok = await confirmDialog({ title: 'Quitar acceso', message: `${row.name} dejará de ver el curso. Su progreso se conserva por si vuelve.`, confirmLabel: 'Quitar acceso', danger: true });
    if (!ok) return;
  }
  const previous = state.enrollments;
  state.enrollments = status === 'none' ? previous.filter((item) => item.userId !== row.userId) : previous.map((item) => (item.userId === row.userId ? { ...item, status: 'active' as const } : item));
  notify();
  try {
    await api(courseUrl('/enrollments'), { method: 'PUT', body: { userId: row.userId, status } });
    toast(status === 'active' ? `${row.name} ya tiene acceso.` : 'Acceso retirado.');
  } catch (error) {
    state.enrollments = previous;
    notify();
    toast(errorMessage(error), 'error');
  }
};

const render = () => {
  clear(list);
  empty.classList.toggle('hidden', state.enrollments.length > 0);
  for (const row of state.enrollments) {
    const actions = h('div', { class: 'flex flex-wrap gap-2' });
    if (row.status === 'pending') {
      const approve = h('button', { type: 'button', class: btnPrimary, 'aria-label': `Aprobar a ${row.name}` }, 'Aprobar');
      approve.addEventListener('click', () => setStatus(row, 'active'));
      actions.append(approve);
    }
    const revoke = h('button', { type: 'button', class: btnDanger, 'aria-label': `${row.status === 'pending' ? 'Rechazar' : 'Quitar acceso a'} ${row.name}` }, row.status === 'pending' ? 'Rechazar' : 'Quitar acceso');
    revoke.addEventListener('click', () => setStatus(row, 'none'));
    actions.append(revoke);
    list.append(
      h(
        'li',
        { class: 'grid gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_auto] md:items-center' },
        h('div', { class: 'min-w-0' }, h('p', { class: 'font-semibold text-white' }, row.name, ' ', h('span', { class: row.status === 'active' ? badge.ok : badge.warn }, row.status === 'active' ? 'Activo' : 'Pendiente')), h('p', { class: 'break-all text-sm text-gray-400' }, row.email), h('p', { class: 'text-xs text-gray-400' }, `Solicitó el ${formatDate(row.createdAt)}`)),
        h('div', {}, progressBar(row), h('p', { class: 'mt-1 text-xs text-gray-400' }, `Última actividad: ${timeAgo(row.lastActiveAt)}`)),
        actions,
      ),
    );
  }
};

const form = byId<HTMLFormElement>('enroll-form');
const email = byId<HTMLInputElement>('enroll-email');
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const value = email.value.trim().toLowerCase();
  if (!value) return;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  try {
    await busy(button, 'Dando acceso…', async () => {
      await api(courseUrl('/enrollments'), { method: 'PUT', body: { email: value, status: 'active' } });
      await reload();
    });
    email.value = '';
    toast('Acceso concedido.');
  } catch (error) {
    toast(`${errorMessage(error)} Revisa que el correo corresponda a una cuenta creada.`, 'error');
    email.focus();
  }
});

onChange(render);
