import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Home, type HomeViewProps } from './Home';
import { TaskRowView } from '../Agenda/Agenda';
import { useTasksStore } from '../../hooks/useTasks';
import type { NormalizedTask } from '../../types';

const exampleTask: NormalizedTask = {
  id: 'fixture', type: 'tarefa', title: 'Lição fictícia', description: '',
  courseId: 'demo', courseName: 'Demo', teacherName: '', dueDate: new Date(2026, 10, 28, 15),
  alternateLink: '', materials: [], status: 'pendente', urgency: 'none', daysRemaining: null, creationTime: null,
};

const initialState = useTasksStore.getInitialState();
afterEach(() => { useTasksStore.setState(initialState); vi.useRealTimers(); });

describe('dashboard and task presentation boundaries', () => {
  it('lets another dashboard layout select the same day and complete the same task', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 12));
    useTasksStore.setState({ completedIds: [], filters: initialState.filters });
    function AlternativeDashboard({ onSelectDay, onComplete, tasksByDay, selectedLabel }: HomeViewProps) {
      return (
        <>
          <p>{selectedLabel}</p>
          <button type="button" onClick={() => onSelectDay(1)}>Selecionar dia</button>
          {tasksByDay.selected[0] && <button type="button" onClick={() => onComplete(tasksByDay.selected[0].id)}>Concluir da nova vista</button>}
        </>
      );
    }
    render(<Home view={AlternativeDashboard} tasks={[exampleTask]} loading={false} />);
    expect(screen.getByText('Hoje')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Selecionar dia' }));
    expect(screen.getByText('Amanhã')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Concluir da nova vista' }));
    expect(useTasksStore.getState().completedIds).toEqual([exampleTask.id]);
  });

  it('lets a task view use supplied actions for completion and notes', () => {
    const onToggle = vi.fn();
    const onNoteChange = vi.fn();
    render(<ul><TaskRowView task={exampleTask} done={false} isCompleted={false} note=""
      onToggle={onToggle} onNoteChange={onNoteChange} /></ul>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar "Lição fictícia" como feita' }));
    fireEvent.click(screen.getByRole('button', { name: 'Detalhes de "Lição fictícia"' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Anotação de "Lição fictícia"' }), { target: { value: 'Nota fictícia' } });
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onNoteChange).toHaveBeenCalledExactlyOnceWith('Nota fictícia');
  });
});
