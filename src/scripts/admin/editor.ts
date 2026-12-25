import type { CourseDetail } from '../../server/admin.ts';
import { courseFiles, initState, notify, onChange, pendingCount, state } from './state.ts';
import { initTabs } from './tabs.ts';
import { byId, publishedBadge, toast } from './ui.ts';
import './content.ts';
import { FLASH_KEY } from './details.ts';
import './material.ts';
import './enrollments.ts';

initState(JSON.parse(byId('admin-data').textContent ?? '{}') as CourseDetail);
notify(); // the sections above rendered once with an empty state at import time
initTabs(byId('editor-tabs'));

try {
  const flash = sessionStorage.getItem(FLASH_KEY);
  if (flash) {
    sessionStorage.removeItem(FLASH_KEY);
    toast(flash);
  }
} catch {
  // storage unavailable
}

const setCount = (key: string, value: number, label?: string) => {
  const node = document.querySelector<HTMLElement>(`[data-count="${key}"]`);
  if (!node) return;
  node.textContent = String(value);
  if (label) node.setAttribute('aria-label', label);
  node.classList.toggle('hidden', value === 0 && key === 'alumnos-pending');
};

onChange(() => {
  const lessons = state.modules.reduce((sum, module) => sum + module.lessons.length, 0);
  byId('course-title').textContent = state.course.title;
  document.title = `Editar ${state.course.title} | Administración`;
  const badge = byId('course-badge');
  badge.replaceChildren(publishedBadge(state.course.published));
  setCount('contenido', lessons, `${lessons} lecciones`);
  setCount('material', courseFiles().length, `${courseFiles().length} archivos`);
  setCount('alumnos', state.enrollments.length, `${state.enrollments.length} alumnos`);
  setCount('alumnos-pending', pendingCount(), `${pendingCount()} solicitudes pendientes`);
});
