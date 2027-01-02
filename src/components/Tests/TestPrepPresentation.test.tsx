import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { useStudyStore, type TestEvent } from '../../hooks/useStudy';
import { TestPrep, type TestPrepViewProps } from './TestPrep';

const initial = useStudyStore.getState().tests;

beforeEach(() => { useStudyStore.setState({ tests: [] }); });
afterEach(() => { useStudyStore.setState({ tests: initial }); });

function AlternatePlanner({ editing, onCreate, onDone, tests }: TestPrepViewProps) {
  return (
    <section>
      <button onClick={onCreate}>Novo evento</button>
      {editing && <button onClick={() => onDone({ ...editing, subject: 'Matemática', date: '2026-12-18' })}>Confirmar evento</button>}
      <output>{tests.map((test) => test.subject).join(', ')}</output>
    </section>
  );
}

it('connects a different exam layout to the existing plan and save actions', () => {
  render(<TestPrep tasks={[]} teachers={['Professora Demo']} view={AlternatePlanner} />);
  fireEvent.click(screen.getByRole('button', { name: 'Novo evento' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar evento' }));
  expect(screen.getByRole('status')).toHaveTextContent('Matemática');
  const [saved] = useStudyStore.getState().tests;
  expect(saved).toMatchObject<Partial<TestEvent>>({
    subject: 'Matemática', teacher: '', date: '2026-12-18', topics: [], // no teacher is guessed for the student
  });
  expect(saved.id).toBeTruthy();
});
