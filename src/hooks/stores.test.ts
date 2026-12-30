import { beforeEach, expect, it, vi } from 'vitest';
import { mockTasks } from '../data/mockTasks';
import type { TestEvent } from './useStudy';
import { applyFilters } from './useTasks';

const stored = (name: string) => JSON.parse(localStorage.getItem(`lernpilot:demo:v1:demo-a:${name}`)!).state;
/** Browsers send this event to every tab except the one that saved. */
const tellOtherTabs = (name: string) => {
  const key = `lernpilot:demo:v1:demo-a:${name}`;
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) }));
};
/** A fresh copy of the modules is what a second tab has. */
const openTab = async () => { vi.resetModules(); return { ...await import('./useTasks'), ...await import('./useStudy') }; };

beforeEach(() => { localStorage.clear(); });

it('keeps what two open tabs saved', async () => {
  const one = await openTab();
  const two = await openTab();
  one.useTasksStore.getState().setNote('t1', 'minha nota');
  tellOtherTabs('tasks');
  two.useTasksStore.getState().toggleCompleted('t2');
  expect([stored('tasks').notes, stored('tasks').completedIds]).toEqual([{ t1: 'minha nota' }, ['t2']]);

  const exam: TestEvent = { id: 'p1', subject: 'Matemática', teacher: '', date: '2027-01-08', topics: [] };
  one.useStudyStore.getState().saveTest(exam);
  tellOtherTabs('study');
  two.useStudyStore.getState().addTeacher('Bia');
  expect([stored('study').tests, stored('study').extraTeachers]).toEqual([[exam], ['Bia']]);
});

it('finds a lesson when the search has no accents', () => {
  const found = applyFilters(mockTasks, { courseId: 'todas', status: 'todos', search: 'exercicios - equacoes' });
  expect(found.map((task) => task.id)).toEqual(['mock-1']);
});
