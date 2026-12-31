import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Home } from '../components/Home/Home';
import { pickNextTest } from '../components/Home/route';
import { FilterBar } from '../components/Filters/FilterBar';
import { useTasksStore } from '../hooks/useTasks';
import { useStudyStore, type TestEvent } from '../hooks/useStudy';
import type { NormalizedTask } from '../types';

function task(id: string, dueDate: Date | null, extra: Partial<NormalizedTask> = {}): NormalizedTask {
  return { id, type: 'tarefa', title: id, description: '', courseId: 'demo', courseName: 'Demo',
    teacherName: 'Synthetic teacher', dueDate, alternateLink: 'https://example.invalid/private', materials: [],
    status: 'pendente', urgency: 'none', daysRemaining: 999, creationTime: null, ...extra };
}
const details = (title: string) => screen.getByRole('button', { name: `Detalhes de "${title}"` });
const exam = (id: string, date: string): TestEvent => ({ id, subject: id, teacher: '', date, topics: [] });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 27, 12));
  useTasksStore.setState({ completedIds: [], notes: {}, viewMode: 'lista' });
  useTasksStore.getState().resetFilters();
  useStudyStore.setState({ tests: [], tab: 'licoes' });
  window.history.replaceState(null, ''); // the picked day lives there
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('integrated Home dashboard', () => {
  it('keeps every task exactly once across today, overdue, other week days and folded groups', () => {
    render(<Home loading={false} tasks={[
      task('Overdue', new Date(2026, 10, 27, 11)), task('Today', new Date(2026, 10, 27, 15)),
      task('Tomorrow', new Date(2026, 10, 28, 15)), task('Day six', new Date(2026, 11, 3, 15)),
      task('Day seven', new Date(2026, 11, 4, 15)), task('Distant', new Date(2027, 0, 1)),
      task('Undated', null), task('Delivered', null, { status: 'entregue' }),
    ]} />);
    for (const title of ['Overdue', 'Today']) expect(details(title)).toBeVisible();
    for (const name of ['Resto da semana', 'Mais tarde', 'Sem data', 'Feitas']) fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name} `) }));
    for (const title of ['Tomorrow', 'Day six', 'Day seven', 'Distant', 'Undated', 'Delivered']) expect(details(title)).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Detalhes de / })).toHaveLength(8);
    expect(screen.getByRole('checkbox', { name: 'Marcar "Delivered" como feita' })).toBeDisabled();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Dias de estudo' })).getAllByRole('button')[1]);
    expect(within(screen.getByRole('region', { name: 'Lições de Amanhã' })).getByRole('button', { name: 'Detalhes de "Tomorrow"' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /^Outros dias desta semana / }));
    fireEvent.click(screen.getByRole('button', { name: /^Outros dias desta semana / }));
    expect(details('Today')).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Detalhes de / })).toHaveLength(8);
  });

  it('offers undo for eight seconds after a lesson is ticked', () => {
    render(<Home loading={false} tasks={[task('Today', new Date(2026, 10, 27, 15))]} />);
    const tick = () => fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar "Today" como feita' }));
    tick();
    expect(screen.getByRole('status')).toHaveTextContent('Marcada como feita');
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(useTasksStore.getState().completedIds).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    tick();
    act(() => { vi.advanceTimersByTime(8000); });
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    expect(useTasksStore.getState().completedIds).toEqual(['Today']);
  });

  it('uses the same course/search/status filters and preserves the calendar and notes', () => {
    render(<><FilterBar courses={[{ id: 'demo', name: 'Demo' }, { id: 'other', name: 'Other course' }]} />
      <Home loading={false} tasks={[task('Own undated', null), task('Other undated', null, { courseId: 'other' }), task('Distant', new Date(2027, 0, 1))]} /></>);
    fireEvent.change(screen.getByLabelText('Situação das lições'), { target: { value: 'sem_data' } });
    fireEvent.click(screen.getByRole('button', { name: 'Demo' }));
    fireEvent.change(screen.getByLabelText('Buscar lição'), { target: { value: 'Own' } });
    fireEvent.click(screen.getByRole('button', { name: /^Sem data / }));
    expect(details('Own undated')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Detalhes de "Other undated"' })).toBeNull();
    fireEvent.click(details('Own undated'));
    fireEvent.change(screen.getByLabelText('Anotação de "Own undated"'), { target: { value: 'Synthetic note' } });
    expect(useTasksStore.getState().notes['Own undated']).toBe('Synthetic note');
    fireEvent.click(screen.getByRole('button', { name: 'Calendário' }));
    expect(screen.getByRole('region', { name: 'Calendário semanal' })).toBeVisible();
    expect(details('Own undated')).toBeVisible();
  });

  it('completes a lesson from its row and undoes it in Feitas', () => {
    render(<Home loading={false} tasks={[task('First', new Date(2026, 10, 27, 14))]} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar "First" como feita' }));
    expect(useTasksStore.getState().completedIds).toEqual(['First']);
    fireEvent.click(screen.getByRole('button', { name: /^Feitas / }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar "First" como feita' }));
    expect(useTasksStore.getState().completedIds).toEqual([]);
    expect(details('First')).toBeVisible();
  });

  it('keeps the start page to one heading and late or this week\'s lessons, ignoring saved filters', () => {
    useTasksStore.getState().setFilters({ search: 'nothing matches' });
    render(<Home summary noticeCount={6} loading={false} tasks={[
      task('Overdue', new Date(2026, 10, 26)), task('Today', new Date(2026, 10, 27, 15)), task('Tomorrow', new Date(2026, 10, 28)), task('Day seven', new Date(2026, 11, 4)),
    ]} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Detalhes de / }).map((row) => row.getAttribute('aria-label'))).toEqual(['Detalhes de "Overdue"', 'Detalhes de "Today"', 'Detalhes de "Tomorrow"']);
    expect(screen.queryByRole('navigation', { name: 'Dias de estudo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '6 avisos' }));
    expect(useStudyStore.getState().tab).toBe('avisos');
    fireEvent.click(screen.getByRole('button', { name: 'Ver todas as lições' }));
    expect(useStudyStore.getState().tab).toBe('licoes');
  });

  const routeDays = () => within(screen.getByRole('group', { name: 'Próximos 7 dias' })).getAllByRole('button');
  const listed = () => screen.getAllByRole('button', { name: /^Detalhes de / }).map((row) => row.getAttribute('aria-label')!.slice(13, -1));

  it('shows the picked day first and late work after it, and goes back to the whole week', () => {
    render(<Home summary loading={false} tasks={[
      task('Earlier today', new Date(2026, 10, 27, 11)), task('Today', new Date(2026, 10, 27, 15)), task('Tomorrow', new Date(2026, 10, 28, 15)),
    ]} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Uma lição para hoje e uma atrasada');
    expect(routeDays().map((day) => day.getAttribute('aria-pressed'))).toEqual(Array(7).fill('false'));
    expect(listed()).toEqual(['Earlier today', 'Today', 'Tomorrow']);
    fireEvent.click(routeDays()[1]);
    expect(routeDays()[1]).toHaveAttribute('aria-pressed', 'true');
    expect(listed()).toEqual(['Tomorrow', 'Earlier today']);
    fireEvent.click(routeDays()[1]);
    expect(listed()).toEqual(['Earlier today', 'Today', 'Tomorrow']);
    fireEvent.click(routeDays()[3]);
    expect(screen.getByText('Nada para entregar neste dia.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Ver a semana toda' }));
    expect(routeDays()[3]).toHaveFocus();
    expect(listed()).toEqual(['Earlier today', 'Today', 'Tomorrow']);
  });

  it('lowers the day of a ticked lesson and raises it again on undo', () => {
    render(<Home summary loading={false} tasks={[task('Tomorrow', new Date(2026, 10, 28, 15))]} />);
    expect(routeDays()[1]).toHaveAccessibleName('Sábado, 28 de novembro: 1 lição');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar "Tomorrow" como feita' }));
    expect(routeDays()[1]).toHaveAccessibleName('Sábado, 28 de novembro: livre');
    expect(screen.getByText('Tudo em dia!')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(routeDays()[1]).toHaveAccessibleName('Sábado, 28 de novembro: 1 lição');
  });

  it('counts a test and the notice it came from once, before and after it is planned', () => {
    const notice = task('n1', new Date(2026, 10, 29, 23, 59), { title: 'Prova no domingo', courseName: 'Física', fromAnnouncement: true });
    render(<Home summary loading={false} tasks={[notice, task('Lesson', new Date(2026, 10, 29, 15))]} />);
    expect(screen.getByRole('button', { name: 'Planejar: Física' })).toBeVisible();
    expect(routeDays()[2]).toHaveAccessibleName('Domingo, 29 de novembro: 1 lição, Prova de Física');
    expect(listed()).toEqual(['Prova no domingo', 'Lesson']);
    act(() => useStudyStore.setState({ tests: [{ ...exam('Física', '2026-11-29'), sourceTaskId: 'n1' }] }));
    expect(routeDays()[2]).toHaveAccessibleName('Domingo, 29 de novembro: 1 lição, Prova de Física');
    expect(listed()).toEqual(['Prova no domingo', 'Lesson']);
    // Planned for another day: it moves there, and the notice does not stay behind.
    act(() => useStudyStore.setState({ tests: [{ ...exam('Física', '2026-11-30'), sourceTaskId: 'n1' }] }));
    expect(routeDays()[2]).toHaveAccessibleName('Domingo, 29 de novembro: 1 lição');
    expect(routeDays()[3]).toHaveAccessibleName('Segunda, 30 de novembro: Prova de Física');
    expect(listed()).toEqual(['Lesson']);
    fireEvent.click(screen.getByRole('button', { name: 'Ver prova: Física' })); // it is planned already
    expect(useStudyStore.getState().tab).toBe('provas');
  });

  it('shows a test again when only the day planned for it is over, and never as a lesson', () => {
    const notice = task('n1', new Date(2026, 11, 2, 15), { title: 'Prova na quarta', courseName: 'Física', fromAnnouncement: true });
    useStudyStore.setState({ tests: [{ ...exam('Física', '2026-11-26'), sourceTaskId: 'n1' }] });
    render(<Home summary loading={false} tasks={[notice]} />);
    expect(routeDays()[5]).toHaveAccessibleName('Quarta, 2 de dezembro: Prova de Física');
    expect(screen.getByRole('button', { name: 'Planejar: Física' })).toBeVisible();
    act(() => useStudyStore.setState({ tests: [{ ...exam('Física', '2026-11-30'), sourceTaskId: 'n1' }] }));
    expect(routeDays()[5]).toHaveAccessibleName('Quarta, 2 de dezembro: livre');
    expect(routeDays()[3]).toHaveAccessibleName('Segunda, 30 de novembro: Prova de Física');
    vi.setSystemTime(new Date(2026, 11, 3, 12)); // both days are over
    act(() => window.dispatchEvent(new Event('focus')));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sua semana está livre');
    expect(screen.queryByRole('button', { name: /^Detalhes de |^Estudar para / })).toBeNull();
  });

  it('keeps late homework about a test', () => {
    render(<Home summary loading={false} tasks={[task('Correção da prova de Física', new Date(2026, 10, 26, 15))]} />);
    expect(listed()).toEqual(['Correção da prova de Física']);
  });

  it('counts undated lessons beside the link to Lições in a week that is not free, and undated tests apart', () => {
    render(<Home summary loading={false} tasks={[task('Today', new Date(2026, 10, 27, 15)), task('Undated', null), task('Prova sem dia', null)]} />);
    expect(screen.getByRole('button', { name: 'Ver todas as lições 1 lição sem data, 1 prova sem data' })).toBeVisible();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar "Today" como feita' }));
    expect(screen.getByText('Você ainda tem uma lição sem data.')).toBeVisible();
    expect(screen.getByText('Você ainda tem uma prova sem data.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ver todas as lições' })).toBeVisible();
    act(() => useStudyStore.setState({ tests: [{ ...exam('Física', '2026-12-10'), sourceTaskId: 'Prova sem dia' }] })); // planned: it has a day now
    expect(screen.queryByText('Você ainda tem uma prova sem data.')).toBeNull();
  });

  it('keeps the day the pupil planned and says when the lesson has moved to another day', () => {
    const moved = task('Prova de Física', new Date(2026, 10, 28, 23));
    const plan = (date: string) => act(() => useStudyStore.setState({ tests: [{ ...exam('Física', date), sourceTaskId: moved.id }] }));
    const { rerender } = render(<Home summary loading={false} tasks={[moved]} />);
    plan('2026-12-03');
    expect(routeDays()[6]).toHaveAccessibleName('Quinta, 3 de dezembro: Prova de Física');
    expect(routeDays()[1]).toHaveAccessibleName('Sábado, 28 de novembro: livre');
    expect(screen.getAllByText('Na lição: amanhã')).toHaveLength(2); // its row and the next test's card
    plan('2026-11-28');
    expect(screen.queryByText(/^Na lição/)).toBeNull();
    plan('2026-12-03');
    rerender(<Home summary loading={false} tasks={[{ ...moved, dueDate: new Date(2026, 10, 26, 23) }]} />); // that day is over
    expect(screen.queryByText(/^Na lição/)).toBeNull();
  });

  it('does not call a week free while a test planned for later has moved into it', () => {
    const notice = (days: number, id = 'n1', courseName = 'Física') => task(id, new Date(2026, 10, 27 + days, 10), { title: 'Prova remarcada', courseName, fromAnnouncement: true });
    useStudyStore.setState({ tests: [{ ...exam('Física', '2026-12-07'), sourceTaskId: 'n1' }, { ...exam('Artes', '2026-12-08'), sourceTaskId: 'n2' }] });
    const { rerender } = render(<Home summary loading={false} tasks={[notice(1)]} />);
    const title = () => screen.getByRole('heading', { level: 1 });
    expect(title()).toHaveTextContent('Uma prova pode ter mudado de dia');
    expect(title().nextSibling).toHaveTextContent(/^Confira a prova de Física: no aviso, ela é amanhã\.$/);
    expect(screen.queryByText('Tudo em dia!')).toBeNull();
    expect(screen.getByRole('button', { name: 'Estudar para Física. No aviso: amanhã' })).toHaveTextContent('No aviso: amanhã');
    expect(screen.getByRole('heading', { name: 'Para conferir' })).toBeVisible();
    expect(routeDays()[1]).toHaveAccessibleName('Sábado, 28 de novembro: livre'); // the pin stays on the pupil's day
    rerender(<Home summary loading={false} tasks={[notice(0), task('Later', new Date(2026, 10, 30, 15))]} />); // today, though its hour is over
    expect(title()).toHaveTextContent('Uma prova pode ter mudado de dia');
    expect(title().nextSibling).toHaveTextContent('no aviso, ela é hoje.');
    rerender(<Home summary loading={false} tasks={[notice(2), task('Lesson', new Date(2026, 10, 27, 15)), notice(0, 'n2', 'Artes')]} />);
    expect(title()).toHaveTextContent('Uma lição para hoje');
    expect(title().nextSibling).toHaveTextContent('Confira estas provas. Na lição ou no aviso: Artes, hoje; Física, depois de amanhã.');
    rerender(<Home summary loading={false} tasks={[notice(8)]} />); // not this week: the week is free, the card still says it
    expect(title()).toHaveTextContent('Sua semana está livre');
    expect(screen.getByText('Tudo em dia!')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Estudar para Física. No aviso: em 8 dias' })).toBeVisible();
  });

  it('leaves yesterday\'s test out of Início, while Lições still lists it as late', () => {
    const tasks = [task('Prova de álgebra', new Date(2026, 10, 26, 15)), task('Lesson', new Date(2026, 10, 26, 15))];
    const { unmount } = render(<Home summary loading={false} tasks={tasks} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Uma lição atrasada');
    expect(listed()).toEqual(['Lesson']);
    unmount();
    render(<Home loading={false} tasks={tasks} />);
    expect(screen.getByRole('button', { name: 'Atrasadas 2' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Marcar "Prova de álgebra" como feita' })).toBeEnabled();
  });

  it('names both tests of the nearest day, and says when undated lessons are left', () => {
    useStudyStore.setState({ tests: [exam('Física', '2026-12-08'), exam('Artes', '2026-12-08'), exam('Química', '2026-12-09')] });
    render(<Home summary loading={false} tasks={[task('Undated', null), task('Prova sem dia', null)]} />);
    const next = screen.getByRole('button', { name: 'Estudar para Física, Artes' });
    expect(next).toHaveTextContent('Prova de FísicaProva de Artes');
    expect(next).not.toHaveTextContent('Química');
    expect(screen.getByText('Você ainda tem uma lição sem data.')).toBeVisible();
  });

  it('shows only the time of a lesson under its day, no time for a test, and the date of late work', () => {
    render(<Home summary loading={false} tasks={[
      task('Late', new Date(2026, 10, 25, 15)), task('Today', new Date(2026, 10, 27, 15)), task('Prova de álgebra', new Date(2026, 10, 27, 23, 59)),
    ]} />);
    expect(details('Late')).toHaveTextContent('Demo · 25/11, 15h00');
    expect(details('Today')).toHaveTextContent(/Demo · 15h00$/);
    expect(details('Prova de álgebra')).toHaveTextContent(/Demo$/);
  });

  it('keeps the keyboard in the list after a tick and after Desfazer', () => {
    render(<main tabIndex={-1}><Home summary loading={false} tasks={['A', 'B', 'C'].map((id) => task(id, new Date(2026, 10, 28, id === 'C' ? 16 : 15)))} /></main>);
    const box = (id: string) => screen.getByRole('checkbox', { name: `Marcar "${id}" como feita` });
    const press = (element: HTMLElement) => { element.focus(); fireEvent.click(element); };
    press(box('A'));
    expect(box('B')).toHaveFocus();
    press(screen.getByRole('button', { name: 'Desfazer' }));
    expect(box('A')).toHaveFocus();
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toEqual([box('A').closest('li')]);
    press(box('C'));
    expect(screen.getByRole('heading', { name: 'Amanhã, sábado' })).toHaveFocus();
    press(box('A'));
    press(box('B')); // the whole group leaves
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('keeps a test from earlier today as today\'s test, not as late work, and lets it be cleared', () => {
    render(<Home summary loading={false} tasks={[task('Prova de álgebra', new Date(2026, 10, 27, 8), { courseName: 'Matemática' })]} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hoje tem prova de Matemática');
    expect(screen.queryByRole('heading', { name: 'Atrasada' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar "Prova de álgebra" como feita' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sua semana está livre');
  });

  it('shows the number of active filters on the Filtrar button and opens the panel', () => {
    useTasksStore.getState().setFilters({ status: 'pendente', search: 'a' });
    render(<Home loading={false} tasks={[]} filterBar={<p>filter panel</p>} />);
    expect(screen.getByText('filter panel')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar · 2' }));
    expect(screen.getByText('filter panel')).toBeVisible();
  });

  it('labels a test notice instead of offering a checkbox, until it is late', () => {
    const notice = (id: string, day: number) => task(id, new Date(2026, 10, day, 15), { fromAnnouncement: true });
    render(<Home loading={false} tasks={[notice('A prova foi remarcada', 27), notice('A prova antiga', 26), notice('Exercícios para a prova', 27)]} />);
    expect(screen.queryByRole('checkbox', { name: 'Marcar "A prova foi remarcada" como feita' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Marcar "A prova antiga" como feita' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Marcar "Exercícios para a prova" como feita' })).toBeVisible();
  });

  it('navigates to the existing exam manager and excludes invalid or past exam dates', () => {
    useStudyStore.setState({ tests: [exam('Invalid', '2026-02-30'), exam('Past', '2026-11-26'), exam('Mathematics', '2026-11-28')] });
    render(<Home summary loading={false} tasks={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Estudar para Mathematics' }));
    expect(useStudyStore.getState().tab).toBe('provas');
    expect(screen.queryByRole('button', { name: 'Estudar para Invalid' })).toBeNull();
    expect(pickNextTest([exam('Impossible', '2026-13-01')], [], new Date())).toBeNull();
  });

  it('does not offer completed task exams as the next exam', () => {
    useTasksStore.setState({ completedIds: ['Completed exam'] });
    render(<Home summary loading={false} tasks={[task('Completed exam', new Date(2026, 10, 28), { title: 'Prova de álgebra' })]} />);
    expect(screen.queryByRole('button', { name: /^Estudar para / })).toBeNull();
  });

  it('recalculates deadline status before filtering without a click', () => {
    useTasksStore.getState().setFilters({ status: 'atrasado' });
    render(<Home loading={false} tasks={[task('Transition', new Date(2026, 10, 27, 12, 1))]} />);
    expect(screen.queryByRole('button', { name: 'Detalhes de "Transition"' })).toBeNull();
    act(() => { vi.advanceTimersByTime(60_000); });
    act(() => { vi.advanceTimersByTime(1); });
    expect(details('Transition')).toBeVisible();
    expect(screen.getByText('Prazo encerrado hoje')).toBeVisible();
  });

  it('updates the seven-day strip and calendar after midnight', () => {
    vi.setSystemTime(new Date(2026, 10, 27, 23, 59));
    useTasksStore.setState({ viewMode: 'calendario' });
    render(<Home loading={false} tasks={[task('Tomorrow task', new Date(2026, 10, 28, 13))]} />);
    expect(screen.getByRole('navigation', { name: 'Dias de estudo' }).textContent).toContain('27');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(within(screen.getByRole('region', { name: 'Lições de Hoje' })).getByRole('button', { name: 'Detalhes de "Tomorrow task"' })).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Calendário semanal' })).queryByText('27/11')).toBeNull();
  });

  it('builds seven distinct local calendar days across a daylight-saving transition', () => {
    vi.stubEnv('TZ', 'America/New_York');
    vi.setSystemTime(new Date(2026, 2, 7, 12));
    render(<Home loading={false} tasks={[task('DST next day', new Date(2026, 2, 8, 12))]} />);
    const buttons = within(screen.getByRole('navigation', { name: 'Dias de estudo' })).getAllByRole('button');
    expect(buttons).toHaveLength(7);
    expect(buttons.map((button) => button.getAttribute('aria-label')?.match(/\d{2}\/\d{2}/)?.[0])).toEqual(['07/03', '08/03', '09/03', '10/03', '11/03', '12/03', '13/03']);
    expect(buttons[1]).toHaveAttribute('aria-label', expect.stringContaining('1 pendentes'));
  });

  it('refreshes a resumed tab and renders untrusted details only as text', () => {
    const title = '<img src=x onerror=alert(1)>';
    render(<Home loading={false} tasks={[task(title, new Date(2026, 10, 27, 13), {
      description: '<script>untrusted</script>', materials: [{ title: 'Synthetic material', url: 'javascript:alert(1)' }],
    })]} />);
    fireEvent.click(details(title));
    expect(screen.getByText('<script>untrusted</script>')).toBeVisible();
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.querySelector('img,script')).toBeNull();
    vi.setSystemTime(new Date(2026, 10, 27, 14));
    act(() => window.dispatchEvent(new Event('focus')));
    expect(screen.getByText('Prazo encerrado hoje')).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('retains distinct loading and filtered empty states', () => {
    const { rerender } = render(<Home tasks={[]} loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando o painel');
    rerender(<Home tasks={[]} loading={false} />);
    expect(screen.getByText('Nenhuma lição encontrada.')).toBeVisible();
  });

});
