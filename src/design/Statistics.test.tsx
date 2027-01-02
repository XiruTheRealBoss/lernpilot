import { render, screen } from '@testing-library/react';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { mockTasks } from '../data/mockTasks';
import { useStudyStore } from '../hooks/useStudy';
import { useTasksStore } from '../hooks/useTasks';
import { Statistics } from './Statistics';

// The demo's lessons are due at 23:59 and get their dates on import: in the last minute of the day two are late, not one.
vi.hoisted(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) }));
afterAll(() => { vi.useRealTimers(); });

const tile = (label: string) => screen.getAllByText(label)[0].parentElement!;

beforeEach(() => { useTasksStore.setState({ completedIds: [] }); useStudyStore.setState({ tests: [] }); });

it('counts the lessons of the demo and follows a tick', () => {
  const { unmount } = render(<Statistics tasks={mockTasks} />);
  const open = mockTasks.filter((task) => task.status !== 'entregue');
  expect(tile('Lições pendentes')).toHaveTextContent(String(open.length));
  expect(tile('Lições pendentes')).toHaveTextContent('1 atrasada');
  unmount();
  useTasksStore.setState({ completedIds: [open.find((task) => task.urgency === 'overdue')!.id] });
  render(<Statistics tasks={mockTasks} />);
  expect(tile('Lições pendentes')).toHaveTextContent(String(open.length - 1));
  expect(tile('Lições pendentes')).toHaveTextContent('0 atrasadas');
});
