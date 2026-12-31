import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { followOtherTabs, profileStorage } from '../infrastructure/profileStorage';
import type { NormalizedTask, TaskFilters, ViewMode } from '../types';
import { normalize } from '../utils/announcementParser';

interface TasksState {
  filters: TaskFilters;
  setFilters: (filters: Partial<TaskFilters>) => void;
  resetFilters: () => void;

  completedIds: string[];
  toggleCompleted: (taskId: string) => void;
  isCompleted: (taskId: string) => boolean;

  notes: Record<string, string>;
  setNote: (taskId: string, note: string) => void;

  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;

  darkMode: boolean;
  toggleDarkMode: () => void;
}

const DEFAULT_FILTERS: TaskFilters = { courseId: 'todas', status: 'todos', search: '' };

/** Store global (Zustand) para filtros, conclusão local de tarefas, anotações, modo de visualização e tema. */
export const useTasksStore = create<TasksState>()(
  persist(
    (set, get) => ({
      filters: DEFAULT_FILTERS,
      setFilters: (filters) => set((state) => ({ filters: { ...state.filters, ...filters } })),
      resetFilters: () => set({ filters: DEFAULT_FILTERS }),

      completedIds: [],
      toggleCompleted: (taskId) =>
        set((state) => ({
          completedIds: state.completedIds.includes(taskId)
            ? state.completedIds.filter((id) => id !== taskId)
            : [...state.completedIds, taskId],
        })),
      isCompleted: (taskId) => get().completedIds.includes(taskId),

      notes: {},
      setNote: (taskId, note) => set((state) => ({ notes: { ...state.notes, [taskId]: note } })),

      viewMode: 'lista',
      setViewMode: (mode) => set({ viewMode: mode }),

      darkMode: Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches), // until the student chooses
      toggleDarkMode: () => set((state) => ({ darkMode: !state.darkMode })),
    }),
    { name: 'tasks', storage: createJSONStorage(() => profileStorage) },
  ),
);
followOtherTabs('tasks', () => useTasksStore.persist.rehydrate());

/** Aplica os filtros de turma, status e busca a uma lista de tarefas. */
export function applyFilters(tasks: NormalizedTask[], filters: TaskFilters): NormalizedTask[] {
  return tasks.filter((task) => {
    if (filters.courseId !== 'todas' && task.courseId !== filters.courseId) return false;
    if (filters.status !== 'todos' && task.status !== filters.status) return false;
    if (filters.search.trim()) {
      if (!normalize(task.title).includes(normalize(filters.search.trim()))) return false;
    }
    return true;
  });
}

/** While the pupil is tapping, the lists stay as they were: a list that moves up would put another lesson under the next tap. */
const useHeld = create<{ ids: string[] | null }>(() => ({ ids: null }));
let release: ReturnType<typeof setTimeout> | undefined;
let movedAt = -Infinity;
export function holdPlaces() {
  clearTimeout(release);
  useHeld.getState().ids ??= useTasksStore.getState().completedIds; // no setState: drawing again in the middle of a tap would lose the tick
  release = setTimeout(() => {
    if (String(useHeld.getState().ids) !== String(useTasksStore.getState().completedIds)) movedAt = performance.now();
    useHeld.setState({ ids: null });
  }, 2000); // a pupil going down the list one by one taps about once a second
}

/** The list moved a moment ago: this tap was aimed at what stood there before. */
export const justMoved = (timeStamp: number) => timeStamp - movedAt < 300;

/** The completed lessons as the lists show them; a lesson just tapped is saved at once, but moves only when the taps stop. */
export function useListedIds() {
  const completedIds = useTasksStore((state) => state.completedIds);
  return useHeld((state) => state.ids) ?? completedIds;
}
