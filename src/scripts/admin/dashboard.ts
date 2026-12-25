import type { AdminCourse, PendingRow } from '../../server/admin.ts';
import { badge, btnAccent, btnPrimary, btnSecondary } from '../../components/admin/classes.ts';
import { areaLabel, filterAndSort, formatPrice, type SortKey, type StatusFilter } from './course-fields.ts';
import { api, byId, clear, debounce, errorMessage, h, levelLabel, publishedBadge, toast } from './ui.ts';

const data = JSON.parse(byId('admin-data').textContent ?? '{}') as { courses: AdminCourse[]; pending: PendingRow[] };
const courses = data.courses;
let pending = data.pending;

const bumpStat = (key: string, delta: number) => {
  const node = document.querySelector<HTMLElement>(`[data-stat="${key}"]`);
  if (node) node.textContent = String(Math.max(0, Number(node.textContent) + delta));
};

// ---- pending requests ----------------------------------------------------------------------------

const pendingList = byId('pending-list');
const pendingEmpty = byId('pending-empty');

const renderPending = () => {
  clear(pendingList);
  byId('pending-count').textContent = String(pending.length);
  pendingEmpty.classList.toggle('hidden', pending.length > 0);
  for (const row of pending) {
    const course = courses.find((item) => item.slug === row.courseSlug);
    const approve = h('button', { type: 'button', class: btnPrimary, 'aria-label': `Aprobar a ${row.name}` }, 'Aprobar');
    const reject = h('button', { type: 'button', class: btnSecondary, 'aria-label': `Rechazar a ${row.name}` }, 'Rechazar');
    approve.addEventListener('click', () => resolve(row, 'active', [approve, reject]));
    reject.addEventListener('click', () => resolve(row, 'none', [approve, reject]));
    pendingList.append(
      h(
        'li',
        { class: 'flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4' },
        h(
          'div',
          { class: 'min-w-0 text-sm' },
          h('p', { class: 'font-semibold text-white' }, row.name),
          h('p', { class: 'break-all text-gray-400' }, row.email),
          h('a', { class: 'text-orange-300 hover:underline', href: `/admin/${encodeURIComponent(row.courseSlug)}#alumnos` }, course?.title ?? row.courseSlug),
        ),
        h('div', { class: 'flex gap-2' }, approve, reject),
      ),
    );
  }
};

const resolve = async (row: PendingRow, status: 'active' | 'none', buttons: HTMLButtonElement[]) => {
  buttons.forEach((button) => (button.disabled = true));
  try {
    await api(`/admin/courses/${encodeURIComponent(row.courseSlug)}/enrollments`, { method: 'PUT', body: { userId: row.userId, status } });
    pending = pending.filter((item) => !(item.userId === row.userId && item.courseSlug === row.courseSlug));
    const course = courses.find((item) => item.slug === row.courseSlug);
    if (course) {
      course.pending = Math.max(0, course.pending - 1);
      if (status === 'active') course.students += 1;
    }
    bumpStat('pendingRequests', -1);
    if (status === 'active') bumpStat('activeEnrollments', 1);
    renderPending();
    renderCourses();
    toast(status === 'active' ? `${row.name} ya tiene acceso.` : 'Solicitud rechazada.');
  } catch (error) {
    buttons.forEach((button) => (button.disabled = false));
    toast(errorMessage(error), 'error');
  }
};

// ---- courses -------------------------------------------------------------------------------------

const list = byId('courses-list');
const empty = byId('courses-empty');
const search = byId<HTMLInputElement>('course-search');
const status = byId('courses-status');
const sortSelect = byId<HTMLSelectElement>('course-sort');
const statusButtons = [...document.querySelectorAll<HTMLButtonElement>('#status-filter [data-status]')];
let statusFilter: StatusFilter = 'all';

const count = (value: number, label: string, tone = '') =>
  h('div', { class: 'rounded-xl bg-white/5 px-2 py-2 text-center' }, h('p', { class: `text-lg font-bold tabular-nums ${tone}` }, value), h('p', { class: 'text-[11px] uppercase tracking-wide text-gray-400' }, label));

const togglePublish = async (course: AdminCourse) => {
  const next = !course.published;
  course.published = next;
  bumpStat('publishedCourses', next ? 1 : -1);
  renderCourses();
  try {
    await api(`/admin/courses/${encodeURIComponent(course.slug)}`, {
      method: 'PUT',
      body: {
        title: course.title,
        summary: course.summary,
        description: course.description,
        level: course.level,
        area: course.area ?? 'backend',
        outcome: course.outcome ?? '',
        audience: course.audience ?? '',
        requirements: course.requirements ?? [],
        price: course.price ?? null,
        published: next,
      },
    });
    toast(next ? 'Curso publicado.' : 'Curso pasado a borrador.');
  } catch (error) {
    course.published = !next;
    bumpStat('publishedCourses', next ? -1 : 1);
    renderCourses();
    toast(errorMessage(error), 'error');
  }
};

const renderCourses = () => {
  const shown = filterAndSort(courses, search.value, statusFilter, sortSelect.value as SortKey);
  clear(list);
  for (const course of shown) {
    const toggle = h('button', { type: 'button', role: 'switch', 'aria-checked': String(course.published), class: btnSecondary, 'aria-label': `Publicado: ${course.title}` }, course.published ? 'Pasar a borrador' : 'Publicar');
    toggle.addEventListener('click', () => togglePublish(course));
    list.append(
      h(
        'li',
        { class: 'flex flex-col gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-5' },
        h(
          'div',
          { class: 'flex flex-wrap items-start justify-between gap-2' },
          h('h3', { class: 'min-w-0 text-lg font-bold' }, h('a', { href: `/admin/${encodeURIComponent(course.slug)}`, class: 'hover:text-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500' }, course.title)),
          h(
            'div',
            { class: 'flex flex-wrap gap-2' },
            h('span', { class: badge.info }, areaLabel(course.area)),
            h('span', { class: badge.muted }, levelLabel(course.level)),
            formatPrice(course.price) ? h('span', { class: badge.warn }, formatPrice(course.price)) : null,
            publishedBadge(course.published),
          ),
        ),
        h('div', { class: 'grid grid-cols-4 gap-2' }, count(course.modules, 'Módulos'), count(course.lessons, 'Lecciones'), count(course.students, 'Alumnos'), count(course.pending, 'Pendientes', course.pending > 0 ? 'text-amber-300' : '')),
        h('div', { class: 'mt-auto flex flex-wrap gap-2' }, h('a', { href: `/admin/${encodeURIComponent(course.slug)}`, class: btnAccent }, 'Editar'), toggle),
      ),
    );
  }
  const none = shown.length === 0;
  empty.classList.toggle('hidden', !none);
  empty.textContent = courses.length === 0 ? 'Aún no has creado cursos. Pulsa «Nuevo curso» para empezar.' : 'Ningún curso coincide con los filtros.';
  status.textContent = `${shown.length} cursos`;
};

search.addEventListener('input', debounce(renderCourses, 120));
sortSelect.addEventListener('change', renderCourses);
for (const button of statusButtons) {
  button.addEventListener('click', () => {
    statusFilter = (button.dataset.status as StatusFilter) ?? 'all';
    statusButtons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    renderCourses();
  });
}

// ---- new course dialog ---------------------------------------------------------------------------

const dialog = byId<HTMLDialogElement>('new-course-dialog');
const form = byId<HTMLFormElement>('new-course-form');
const errorBox = byId('nc-error');
const submit = byId<HTMLButtonElement>('nc-submit');

byId('new-course-btn').addEventListener('click', () => {
  form.reset();
  errorBox.classList.add('hidden');
  dialog.showModal();
  byId('nc-title').focus();
});
byId('nc-cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const values = new FormData(form);
  const title = String(values.get('title') ?? '').trim();
  if (title.length < 3) {
    errorBox.textContent = 'El título necesita al menos 3 caracteres.';
    errorBox.classList.remove('hidden');
    byId('nc-title').focus();
    return;
  }
  submit.disabled = true;
  try {
    const created = await api<{ slug: string }>('/admin/courses', {
      method: 'POST',
      body: { title, summary: String(values.get('summary') ?? '').trim(), level: String(values.get('level') ?? 'inicial'), area: String(values.get('area') ?? 'backend') },
    });
    location.assign(`/admin/${encodeURIComponent(created.slug)}`);
  } catch (error) {
    submit.disabled = false;
    errorBox.textContent = errorMessage(error);
    errorBox.classList.remove('hidden');
  }
});

renderPending();
renderCourses();
