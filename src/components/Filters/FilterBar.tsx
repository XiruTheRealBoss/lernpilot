import type { CourseInfo, SubmissionStatus, TaskFilters, ViewMode } from '../../types';
import { useTasksStore } from '../../hooks/useTasks';
import { t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

interface FilterBarProps {
  courses: CourseInfo[];
}

const STATUS_OPTIONS: { value: SubmissionStatus | 'todos'; label: string }[] = [
  { value: 'todos', label: t('Todas') },
  { value: 'pendente', label: t('Pendentes') },
  { value: 'entregue', label: t('Entregues') },
  { value: 'atrasado', label: t('Atrasadas') },
  { value: 'sem_data', label: t('Sem data') },
];

/** Barra de filtros: turma, status, busca por título e alternância lista/calendário. */
export function FilterBar({ courses }: FilterBarProps) {
  const filters = useTasksStore((state) => state.filters);
  const setFilters = useTasksStore((state) => state.setFilters);
  const viewMode = useTasksStore((state) => state.viewMode);
  const setViewMode = useTasksStore((state) => state.setViewMode);

  return <FilterBarView courses={courses} filters={filters} viewMode={viewMode}
    onFiltersChange={setFilters} onViewModeChange={setViewMode} />;
}

interface FilterBarViewProps extends FilterBarProps {
  filters: TaskFilters;
  viewMode: ViewMode;
  onFiltersChange: (value: Partial<TaskFilters>) => void;
  onViewModeChange: (value: ViewMode) => void;
}

export function FilterBarView({ courses, filters, viewMode, onFiltersChange, onViewModeChange }: FilterBarViewProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-card border border-borda bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => onFiltersChange({ courseId: 'todas' })}
          aria-pressed={filters.courseId === 'todas'}
          className={`text-xs font-semibold min-h-11 rounded-full px-3 py-1.5 border transition-colors ${
            filters.courseId === 'todas'
              ? 'bg-[#04102b] text-white border-[#04102b] dark:bg-[#f4f7fc] dark:text-[#04102b] dark:border-[#f4f7fc]'
              : 'border-borda text-texto-suave hover:bg-fundo'
          }`}
        >
          {t('Todas as turmas')}
        </button>
        {courses.map((course) => (
          <button
            key={course.id}
            aria-pressed={filters.courseId === course.id}
            onClick={() => onFiltersChange({ courseId: course.id })}
            className={`text-xs font-semibold min-h-11 rounded-full px-3 py-1.5 border transition-colors ${
              filters.courseId === course.id
                ? 'bg-[#04102b] text-white border-[#04102b] dark:bg-[#f4f7fc] dark:text-[#04102b] dark:border-[#f4f7fc]'
                : 'border-borda text-texto-suave hover:bg-fundo'
            }`}
          >
            {subjectName(course.name)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label={t('Buscar lição')}
          maxLength={200}
          value={filters.search}
          onChange={(event) => onFiltersChange({ search: event.target.value })}
          placeholder={t('Buscar lição...')}
          className="min-h-11 min-w-0 max-w-full flex-1 basis-40 text-sm rounded-xl border border-borda bg-fundo px-3 py-1.5 text-texto placeholder:text-texto-suave"
        />

        <select
          aria-label={t('Situação das lições')}
          value={filters.status}
          onChange={(event) => onFiltersChange({ status: event.target.value as SubmissionStatus | 'todos' })}
          className="min-h-11 text-sm rounded-xl border border-borda bg-fundo px-3 py-1.5 text-texto"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <div className="flex rounded-full border border-borda overflow-hidden">
          <button
            onClick={() => onViewModeChange('lista')}
            aria-pressed={viewMode === 'lista'}
            className={`min-h-11 text-xs font-semibold px-4 py-1.5 transition-colors -outline-offset-2 ${
              viewMode === 'lista' ? 'bg-[#04102b] text-white dark:bg-[#f4f7fc] dark:text-[#04102b]' : 'text-texto-suave hover:bg-fundo'
            }`}
          >
            {t('Lista')}
          </button>
          <button
            onClick={() => onViewModeChange('calendario')}
            aria-pressed={viewMode === 'calendario'}
            className={`min-h-11 text-xs font-semibold px-4 py-1.5 transition-colors -outline-offset-2 ${
              viewMode === 'calendario' ? 'bg-[#04102b] text-white dark:bg-[#f4f7fc] dark:text-[#04102b]' : 'text-texto-suave hover:bg-fundo'
            }`}
          >
            {t('Calendário')}
          </button>
        </div>
      </div>
    </div>
  );
}
