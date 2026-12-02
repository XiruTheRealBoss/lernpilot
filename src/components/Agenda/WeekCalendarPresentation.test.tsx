import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { WeekCalendar, type WeekCalendarViewProps } from './Agenda';
import type { NormalizedTask } from '../../types';

function task(title: string, dueDate: Date | null): NormalizedTask {
  return {
    id: title, type: 'tarefa', title, description: '', courseId: 'demo', courseName: 'Demo',
    teacherName: '', alternateLink: '', materials: [], dueDate, daysRemaining: null,
    status: 'pendente', urgency: 'none', creationTime: null,
  };
}

it('gives a different calendar layout the same local days and due tasks across New Year', () => {
  const today = new Date(2026, 11, 29, 23, 59);
  const tasks = [
    task('Primeira do calendário', new Date(2026, 11, 29, 0)),
    task('Virada do ano', new Date(2027, 0, 1, 0)),
    task('Última do calendário', new Date(2027, 0, 4, 23, 59)),
    task('Antes da janela', new Date(2026, 11, 28, 23, 59)),
    task('Depois da janela', new Date(2027, 0, 5, 0)),
    task('Sem prazo', null),
  ];
  function AlternativeCalendar({ days }: WeekCalendarViewProps) {
    return <table><tbody>{days.map(day => <tr key={day.id}>
      <th scope="row">{day.weekday} · {day.dateLabel}</th>
      <td>{day.tasks.map(item => item.title).join(', ')}</td>
    </tr>)}</tbody></table>;
  }
  const { rerender } = render(<WeekCalendar tasks={tasks} now={today} />);
  const currentLabels = screen.getAllByRole('heading', { level: 3 }).map(heading =>
    heading.textContent + ' · ' + heading.nextElementSibling?.textContent);
  rerender(<WeekCalendar tasks={tasks} now={today} view={AlternativeCalendar} />);
  expect(screen.getAllByRole('rowheader').map(heading => heading.textContent)).toEqual(currentLabels);
  expect(screen.getAllByRole('cell').map(cell => cell.textContent)).toEqual([
    'Primeira do calendário', '', '', 'Virada do ano', '', '', 'Última do calendário',
  ]);
  expect(currentLabels[0]).toMatch(/29\/12$/);
  expect(currentLabels[3]).toMatch(/01\/01$/);
  expect(currentLabels[6]).toMatch(/04\/01$/);
});
