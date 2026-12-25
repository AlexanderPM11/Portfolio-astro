import type { StudentRow } from '../../server/admin.ts';
import { badge } from '../../components/admin/classes.ts';
import { api, byId, clear, debounce, errorMessage, formatDate, h, timeAgo, toast } from './ui.ts';

const data = JSON.parse(byId('admin-data').textContent ?? '{}') as { students: StudentRow[]; search: string };
const body = byId('students-body');
const empty = byId('students-empty');
const status = byId('students-status');
const input = byId<HTMLInputElement>('students-search');
let current = 0;

const render = (students: StudentRow[], term: string) => {
  clear(body);
  for (const student of students) {
    body.append(
      h(
        'tr',
        {},
        h('td', { class: 'px-4 py-3' }, h('p', { class: 'font-semibold text-white' }, student.name), h('p', { class: 'break-all text-xs text-gray-400' }, student.email)),
        h('td', { class: 'px-4 py-3' }, h('span', { class: student.role === 'admin' ? badge.info : badge.muted }, student.role === 'admin' ? 'Admin' : 'Alumno')),
        h('td', { class: 'whitespace-nowrap px-4 py-3 text-gray-300' }, formatDate(student.createdAt)),
        h('td', { class: 'whitespace-nowrap px-4 py-3 text-right tabular-nums text-gray-200' }, `${student.activeEnrollments} activos / ${student.enrollments}`),
        h('td', { class: 'whitespace-nowrap px-4 py-3 text-gray-300' }, timeAgo(student.lastActiveAt)),
      ),
    );
  }
  empty.classList.toggle('hidden', students.length > 0);
  empty.textContent = term ? 'Ningún alumno coincide con la búsqueda.' : 'Aún no hay alumnos registrados.';
  status.textContent = `${students.length} ${students.length === 1 ? 'resultado' : 'resultados'}`;
};

const load = async (term: string) => {
  const ticket = ++current;
  status.textContent = 'Buscando…';
  try {
    const rows = await api<StudentRow[]>(`/admin/students${term ? `?search=${encodeURIComponent(term)}` : ''}`);
    if (ticket === current) render(rows, term);
  } catch (error) {
    if (ticket === current) {
      status.textContent = '';
      toast(errorMessage(error), 'error');
    }
  }
};

byId('students-search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void load(input.value.trim());
});
input.addEventListener(
  'input',
  debounce(() => void load(input.value.trim()), 300),
);

render(data.students, data.search);
