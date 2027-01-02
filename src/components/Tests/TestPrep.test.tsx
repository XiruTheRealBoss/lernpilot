import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { looksLikeTest, useStudyStore, type TestEvent } from '../../hooks/useStudy';
import { useTasksStore } from '../../hooks/useTasks';
import type { NormalizedTask } from '../../types';
import { pickNextTest } from '../Home/route';
import { TeacherProfiles } from '../Teachers/TeacherProfiles';
import { FilterBar } from '../Filters/FilterBar';
import { TestPrep } from './TestPrep';

const exam = (subject: string, date: string, ...topics: string[]): TestEvent =>
  ({ id: subject, subject, teacher: '', date, topics: topics.map((text) => ({ text, done: false })) });
const lesson = (title: string, dueDate: Date, courseName = 'Matemática'): NormalizedTask => ({
  id: title, type: 'tarefa', title, description: '', courseId: courseName, courseName, teacherName: 'Profa. Demo', dueDate,
  alternateLink: '#demo', materials: [], status: 'pendente', urgency: 'none', daysRemaining: 99, creationTime: null });
const show = (tasks: NormalizedTask[] = []) => render(<TestPrep tasks={tasks} teachers={[]} />);
const cardNames = () => screen.getAllByRole('article').map((card) => within(card).getByRole('heading').textContent);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 29, 22));
  useStudyStore.setState({ tests: [] });
  useTasksStore.setState({ completedIds: [] });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('Provas', () => {
  it('agrees with Início: detected tests with date and days, no homework, nothing already done', () => {
    const tasks = [lesson('Exercícios para a prova', new Date(2026, 11, 30, 23)), lesson('Prova de álgebra', new Date(2027, 0, 1, 23)),
      lesson('Teste oral', new Date(2026, 11, 31, 23), 'Inglês')];
    useTasksStore.setState({ completedIds: ['Teste oral'] });
    show(tasks);
    expect(cardNames()).toEqual(['Prova de Matemática']);
    expect(screen.getByRole('article')).toHaveTextContent('3diasProva de MatemáticaSexta-feira, 01/01');
    expect(screen.queryByText('Nenhuma prova marcada ainda.')).toBeNull();
  });

  it('offers a test again when its plan is over and the lesson still has a day to come, as Início does', () => {
    const notice = lesson('Prova de álgebra', new Date(2027, 0, 1, 23));
    const plan = (date: string) => ({ ...exam('Plano', date), sourceTaskId: notice.id });
    useStudyStore.setState({ tests: [plan('2026-12-28')] });
    const { unmount } = show([notice]);
    expect(cardNames()).toEqual(['Prova de Matemática', 'Plano']); // what is over goes last
    expect(pickNextTest([plan('2026-12-28')], [notice], new Date())?.days).toBe(3);
    unmount();
    useStudyStore.setState({ tests: [plan('2026-12-29')] });
    show([notice]);
    expect(cardNames()).toEqual(['Plano']);
  });

  it('says it on the card when the lesson of a planned test moved to another day, as Início does', () => {
    const source = lesson('Prova de álgebra', new Date(2026, 11, 30, 23));
    useStudyStore.setState({ tests: [{ ...exam('Plano', '2027-01-08'), sourceTaskId: source.id }] });
    show([source]);
    expect(screen.getByText('Na lição: amanhã')).toBeTruthy();
  });

  it('counts down to the test and not to the exercise list for it', () => {
    const list = lesson('Exercícios para a prova', new Date(2026, 11, 30, 23));
    expect(pickNextTest([exam('Matemática', '2027-01-08')], [list], new Date(2026, 11, 29, 10))?.days).toBe(10);
  });

  it.each([
    ['Prova de Matemática na sexta, estudem os capítulos 3 e 4.', true], ['Prova sobre o sistema capitalista', true],
    ['Prova de literatura realista', true], ['Avaliação de Estudos Sociais', true], ['Estudos Sociais: prova na sexta', true],
    ['Prova de Física: Trabalho e Energia', true], ['Prova: lista 3', true], ['O sistema capitalista: prova', true],
    ['Prova de Física', true], ['A prova de Matemática foi remarcada para a próxima sexta-feira.', true], ['Prova sexta, estudem', true], ['Preparem-se: prova na sexta', true],
    ['Matemática - Prova 2', true], ['P2 de Química', true], ['Provas bimestrais', true], ['Klausur Mathematik', true], ['Matemática P2', true], ['Química Prova 1', true], ['Physik Test 2', true], ['Lembrem da prova de Química', true], ['Não esqueçam da prova', true], ['Lembrem-se da prova de Química', true], ['Não se esqueçam da prova', true], ['9º ano prova de Matemática', true], ['Testes 1 a 20 da apostila', false], ['Relatório de Física: teste 2', false], ['Sexta tem prova de Física', true], ['2ª prova de História', true],
    ['Na próxima sexta-feira teremos prova', true], ['Dia 12 de novembro haverá avaliação', true], ['[Física] Simulado', true], ['Projeto de Vida: prova', true],
    ['Leitura e Produção de Texto: prova', true], ['Assíntotas e limites: prova', true],
    ['Relatório do teste de pH', false], ['Projeto: teste de solo', false], ['Terminar a prova em casa', false], ['Mapa mental para a prova', false],
    ['Correção da prova de Física', false], ['Prova de Física: correção', false], ['Refazer a prova', false], ['Questões do simulado', false],
    ['Trazer a prova assinada', false], ['Prova assinada pelos pais', false], ['A prova deve ser assinada', false], ['Exercícios para a prova', false], ['Lista 3 - teste de Bhaskara', false],
    ['Fazer os exercícios, prova sexta', false], ['Façam a lista - prova sexta', false], ['Copiar o quadro. Prova dia 10', false], ['Escrever um texto - teste diagnóstico', false], ['Vídeo: teste de Turing', false],
    ['Assistir ao filme, prova sexta', false], ['Página 78: teste 3', false], ['AV1 de Química', true], ['Física - AV4', true],
    ['Estudar para a prova', false], ['Lição: revisar para o teste', false], ['Corrigir a prova', false], ['Preparação para a prova', false], ['Assinar a prova', false],
    ['Leitura para a prova', false], ['Ler o capítulo 3 para o teste', false], ['Sexta não tem prova', false], ['Pré-teste', false],
    ['A prova de sexta foi cancelada.', false], ['Prova de Física: cancelada', false], ['Prova de Física cancelada, nova data 10/02', true], ['Prova na sexta, aula de quinta cancelada', true],
    ['Prova de Química: soluções e suspensões', true], ['A prova de sexta não foi cancelada', true], ['Prova de História: resultados da Segunda Guerra', true],
    ['Prova de Matemática com gabarito para preencher', true], ['Prova de Física: aula de revisão cancelada', true], ['Prova de Química sobre partículas suspensas', true],
    ['Gabarito da prova', false], ['Prova de Física: resultado disponível', false], ['Prova suspensa', false],
    ['Prova: gabarito', false], ['Prova de Física: notas publicadas', false], ['Prova de Física: resultado', false], ['Prova de Física: não tem consulta', true], ['Klausur Mathematik abgesagt', false],
    ['Faremos a prova na sexta-feira', true], ['Próxima aula teremos prova', true], ['Informo que a prova será dia 12/03', true], ['Vocês terão prova sexta', true],
    ['Prova de história sexta: levem o documento assinado', true], ['Prova de matemática dia 12, depois faremos a correção', true],
    ['Teremos prova sexta e a aula de segunda foi cancelada', true], ['Recuperação: prova na sexta', true], ['Recuperação de Matemática', true],
    ['Matemática P2: exercícios 1 a 10', false], ['Recuperação: lista de exercícios', false], ['Faremos a correção da prova', false], ['Depois da prova faremos a correção', false],
    ['Aula teste de robótica', false], ['Trazer o boletim e a prova assinados', false],
  ])('tells a test from homework by where the test word stands: %s', (title, expected) => {
    expect(looksLikeTest(lesson(title, new Date(2027, 0, 1, 23)))).toBe(expected);
  });

  it('keeps two tests of the same day in place when a topic is ticked', () => {
    useStudyStore.setState({ tests: [exam('Matemática', '2027-01-08', 'Frações'), exam('História', '2027-01-08', 'Roma')] });
    show();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(cardNames()).toEqual(['Matemática', 'História']);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(useStudyStore.getState().tests.flatMap((test) => test.topics.map((topic) => topic.done))).toEqual([false, false]);
  });

  it('keeps a topic ticked while the form of the same test is open', () => {
    useStudyStore.setState({ tests: [exam('Matemática', '2027-01-08', 'Frações', 'Potências')] });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Frações' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(useStudyStore.getState().tests[0].topics.map((topic) => topic.done)).toEqual([true, false]);
  });

  it('opens the form of the test chosen on Início, unless it is already planned', () => {
    const notice = lesson('Prova de álgebra', new Date(2027, 0, 1, 23));
    useStudyStore.getState().setTab('provas', notice.id);
    const { unmount } = show([notice]);
    expect(screen.getByRole('heading', { name: 'Anote o que cai na prova de Matemática' })).toHaveFocus();
    expect(screen.getByLabelText('Data')).toHaveValue('2027-01-01');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    unmount();
    show([notice]);
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();
    useStudyStore.getState().setTab('licoes');
    expect(useStudyStore.getState().planId).toBeUndefined();
  });

  it('asks before another test chosen on Início takes the place of a half filled form', () => {
    const notice = lesson('Prova de álgebra', new Date(2027, 0, 1, 23));
    const first = show([notice]);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar prova' }));
    fireEvent.change(screen.getByLabelText('Matéria'), { target: { value: 'História' } });
    first.unmount();
    useStudyStore.getState().setTab('provas', notice.id);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    show([notice]);
    expect(ask).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Matéria')).toHaveValue('História');
    ask.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    ask.mockRestore();
  });

  it('keeps a half filled form until it is saved or given up', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { unmount } = show();
    const open = () => fireEvent.click(screen.getByRole('button', { name: 'Marcar prova' }));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' })); // nothing typed: nothing to ask
    expect(confirm).not.toHaveBeenCalled();
    open();
    fireEvent.change(screen.getByLabelText('Matéria'), { target: { value: 'Química' } });
    fireEvent.change(screen.getByLabelText('Conteúdos (um por linha)'), { target: { value: 'Sais' } });
    unmount(); // another page
    show();
    expect(screen.getByLabelText('Matéria')).toHaveValue('Química');
    expect(screen.getByLabelText('Conteúdos (um por linha)')).toHaveValue('Sais');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Matéria')).toHaveValue('Química');
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Matéria')).toBeNull();
    open();
    expect(screen.getByLabelText('Matéria')).toHaveValue('');
  });

  it('says what is missing, asks before saving a test twice and shows where the saved one went', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    useStudyStore.setState({ tests: [exam('Química', '2027-01-08')] });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar prova' }));
    const save = () => fireEvent.submit(screen.getByRole('button', { name: 'Salvar' }).closest('form')!);
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Digite a matéria da prova.');
    fireEvent.change(screen.getByLabelText('Matéria'), { target: { value: ' química ' } });
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha uma data válida para a prova.');
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-01-08' } });
    save();
    expect(confirm).toHaveBeenCalledOnce();
    expect(useStudyStore.getState().tests).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-01-09' } });
    save();
    expect(useStudyStore.getState().tests).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Prova salva.');
    expect(screen.getByRole('heading', { name: 'química' })).toHaveFocus();
  });

  it('counts the days again when the page stays open overnight', () => {
    useStudyStore.setState({ tests: [exam('Matemática', '2026-12-30')] });
    show();
    expect(screen.getByRole('article')).toHaveTextContent('1dia');
    vi.setSystemTime(new Date(2026, 11, 30, 8));
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(screen.getByRole('article')).toHaveTextContent('Hoje');
  });
});

it('limits every stored text below the size that storage validation rejects', () => {
  const { container } = render(<>
    <TeacherProfiles profiles={[{ name: 'Bia', courses: [], tasks: [], announcements: [] }]} />
    <TestPrep tasks={[]} teachers={[]} /><FilterBar courses={[]} />
  </>);
  fireEvent.click(screen.getByRole('button', { name: 'Marcar prova' }));
  const boxes = [...container.querySelectorAll<HTMLInputElement>('input:not([type="date"]), textarea')];
  expect(boxes).toHaveLength(9);
  for (const box of boxes) {
    expect(box.maxLength).toBeGreaterThan(0);
    expect(box.maxLength).toBeLessThanOrEqual(20_000);
  }
});
