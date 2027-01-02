import { expect, it } from 'vitest';
import { mockTasks } from '../data/mockTasks';
import { applyFilters } from './useTasks';

it('finds a lesson when the search has no accents', () => {
  const found = applyFilters(mockTasks, { courseId: 'todas', status: 'todos', search: 'exercicios - equacoes' });
  expect(found.map((task) => task.id)).toEqual(['mock-1']);
});
