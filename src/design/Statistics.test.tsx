import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { mockTasks } from '../data/mockTasks';
import { useStudyStore } from '../hooks/useStudy';
import { useTasksStore } from '../hooks/useTasks';
import { Statistics } from './Statistics';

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
