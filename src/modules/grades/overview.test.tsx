import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { GradeRecord, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { GradeOverviewButton, unofficialNotice } from './GradeOverviewPrint';
import { accountOverview, calendarDate, demoOverview } from './overview';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const subject = { id: uuid(1), name: 'Matemática', archived: false };
const period = { id: uuid(2), name: '2º período', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' };
const rules: GradingRules = {
  mode: 'categories', scale: { min: 0, max: 10 }, rounding: { places: 2, method: 'half-away-from-zero' },
  allowProvisional: true, missingWeight: 'equal', categories: [{ id: uuid(3), name: 'Provas', percent: 100 }],
};
const now = new Date(2026, 11, 12, 12);

function record(n: number, over: Partial<GradeRecord> = {}): GradeRecord {
  return {
    id: uuid(100 + n), subject_id: subject.id, period_id: period.id, label: `Prova ${n}`, value: 7.5, scale_min: 0, scale_max: 10,
    weight: 2, recorded_on: '2026-09-01', source: 'manual', grading_profile_id: uuid(4), category_id: uuid(3), grade_kind: 'assessment',
    fixture_external_id: null, fixture_version: null, personal_value: null, personal_weight: null, personal_basis_version: null, ...over,
  };
}
type Calculation = NonNullable<GradingResult['calculation']>;
function build(records: GradeRecord[], calculation: Partial<Calculation> | null = {}, conflicts: string[] = []) {
  const data: GradingResult = {
    profiles: [], entries: records, portalOriginalCalculation: null, conflictedGradeIds: conflicts, profileConflict: false,
    calculation: calculation && {
      profileId: uuid(4), origin: 'personal', state: 'complete', average: 7.1234, includedWeightPercent: 100, problems: [],
      parts: [{ id: uuid(3), name: 'Provas', percent: 100, mean: 7.1234, contribution: 7.1234, graded: 1, pending: 0, entries: 1 }],
      ...calculation,
    },
  };
  const entries = records.map(grade => ({
    grade, editable: true, categoryName: 'Provas', value: grade.personal_value ?? grade.value, weight: grade.personal_weight ?? grade.weight,
    personallyEdited: grade.personal_value !== null || grade.personal_weight !== null, origin: 'Registro manual',
    conflicted: conflicts.includes(grade.id),
  }));
  return accountOverview({ subject, period, data, rules, entries }, now);
}

it('takes the average over unchanged, even when it does not match the listed grades', () => {
  const overview = build([record(1)]);
  expect(overview.average).toEqual({ label: 'Média calculada', value: '7,1234', details: ['Peso coberto: 100%.'] });
  expect(overview.groups).toEqual([{ name: 'Provas', weight: '100%', percent: 100, mean: '7,1234', graded: '1 de 1' }]);
  expect(overview).toMatchObject({ createdOn: '12/12/2026', periodRange: '01/08/2026 a 01/12/2026', fictional: false });
});

it('names provisional and unavailable averages with their reason', () => {
  expect(build([record(1)], { state: 'provisional', includedWeightPercent: 60 }).average).toEqual({
    label: 'Média provisória', value: '7,1234',
    details: ['Peso coberto: 60%.', 'Há avaliações pendentes ou categorias sem nota.'],
  });
  expect(build([record(1)], { state: 'unavailable', average: null, includedWeightPercent: 0, problems: ['unassigned_grade'] }).average)
    .toEqual({ label: 'Média indisponível', value: '—',
      details: ['Peso coberto: 0%.', 'Vincule as avaliações às categorias do perfil atual.'] });
  expect(build([], null).average).toEqual({ label: 'Média indisponível', value: '—', details: ['Nenhum perfil de cálculo foi salvo.'] });
});

it('lists zero, pending, adjusted and conflicted grades without hiding the original', () => {
  const overview = build([
    record(1, { value: 0 }), record(2, { value: null, weight: null }),
    record(3, { source: 'imported', personal_value: 9.1234 }), record(4, { label: ' ' }),
  ], {}, [uuid(103)]);
  expect(overview.rows.map(row => row.grade)).toEqual(['0', 'Pendente', '9,1234', '7,5']);
  expect(overview.rows.map(row => row.position)).toEqual([0, null, 0.91234, 0.75]);
  expect(overview.rows[0].scale).toBe('0 a 10');
  expect(overview.rows[1].weight).toBe('1 (padrão do perfil)');
  expect(overview.rows[2].notes).toEqual(['Registro manual', 'Ajuste pessoal. Original: 7,5, peso 2', 'O original mudou depois do ajuste']);
  expect(overview.rows[3].name).toBe('Avaliação sem nome');
});

it('leaves out simulated and calculated rows and keeps an imported total apart', () => {
  const overview = build([
    record(1), record(2, { source: 'simulated' }), record(3, { source: 'calculated' }),
    record(4, { source: 'imported', grade_kind: 'official_total', label: 'Total', value: 8 }),
  ]);
  expect(overview.rows.map(row => row.name)).toEqual(['Prova 1']);
  expect(overview.totals).toEqual([{ name: 'Total', grade: '8 (0 a 10)' }]);
  expect(JSON.stringify(overview)).not.toContain('00000000-');
});

it('keeps a profile conflict visible and shows no category in direct mode', () => {
  const grade = record(1, { category_id: null });
  const data: GradingResult = {
    profiles: [], entries: [grade], portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: true,
    calculation: { profileId: uuid(4), origin: 'personal', state: 'complete', average: 7.5, includedWeightPercent: 100, problems: [],
      parts: [{ id: null, name: null, percent: 100, mean: 7.5, contribution: 7.5, graded: 1, pending: 0, entries: 1 }] },
  };
  const overview = accountOverview({ subject, period, data, rules: { ...rules, mode: 'direct', categories: [] }, entries: [{
    grade, editable: true, value: 7.5, weight: 2, personallyEdited: false, origin: 'Registro manual', conflicted: false,
  }] }, now);
  expect(overview.average.details).toContain('O perfil importado mudou depois do perfil pessoal.');
  expect(overview.rows[0].category).toBe('—');
  expect(overview.groups[0].name).toBe('Pesos diretos');
});

it('never shifts a calendar date to another day', () => {
  expect(calendarDate('2026-01-01')).toBe('01/01/2026');
});

it('maps the fictional demo without passing a pending grade off as complete', () => {
  const half = (codSubPeriodo: string) => ({ subPeriodo: { codSubPeriodo } });
  const demo = { nomeDisciplina: 'Exemplo', provas: [
    { codigoProva: 'P1_2', nomeProva: 'Prova B', nota: 4, periodo: half('2'), formulaNota: '(PR2+DS2)/2' },
    { codigoProva: 'P2_2', nomeProva: 'Prova C', nota: null, periodo: half('2') },
    { codigoProva: 'D1_2', nomeProva: 'Atividade B', nota: 6, periodo: half('2') },
  ] };
  const overview = demoOverview(demo, '2', 6, now);
  expect(overview.fictional).toBe(true);
  expect(overview.average.label).toBe('Média parcial do exemplo');
  expect(overview.rows.map(row => row.grade)).toEqual(['4', 'Pendente', '6']);
  expect(overview.average.details).toEqual(['Valor calculado.', '1 avaliação pendente.']);
  const annual = demoOverview(demo, 'ano', 6, now);
  expect(annual.average.label).toBe('Média parcial do exemplo');
  expect(annual.rows[0].notes).toEqual(['2º semestre']);
  const imported = demoOverview({ ...demo, mediaSubperiodos: [{ nota: 7, periodo: half('2') }] }, '2', 6, now);
  expect(imported.average.details).toContain('Valor importado de exemplo (fictício).');
});

it('prints every subject on one sheet, names empty ones and invents no overall average', async () => {
  const math = build([record(1), record(2, { value: null })]);
  const empty = { ...build([], null), subject: 'História' };
  vi.stubGlobal('print', vi.fn());
  render(<GradeOverviewButton load={() => Promise.resolve([math, empty])} />);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar visão geral em PDF' }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  const sheet = document.querySelector<HTMLElement>('body > .lp-overview-print')!;
  const summary = within(sheet.querySelector<HTMLElement>('.lp-overview-summary')!);
  expect(summary.getAllByRole('row').slice(1).map(row => row.textContent)).toEqual([
    'MatemáticaMédia calculadaPeso coberto: 100%.1 de 27,1234', 'HistóriaMédia indisponívelNenhum perfil de cálculo foi salvo.Sem notas—',
  ]);
  expect(within(sheet).getAllByRole('heading', { level: 1 }).map(node => node.textContent)).toEqual(['Todas as matérias', 'Matemática']);
  expect(within(sheet).getByText(unofficialNotice).closest('thead')).not.toBeNull();
  expect(document.title).toBe('Visão geral não oficial - Todas as matérias');
  act(() => { window.dispatchEvent(new Event('afterprint')); });
  vi.unstubAllGlobals();
});

it('creates no incomplete sheet when a subject fails or the session locks meanwhile', async () => {
  vi.stubGlobal('print', vi.fn());
  const button = render(<GradeOverviewButton load={() => Promise.reject(new Error('x'))} />);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar visão geral em PDF' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('O PDF não foi criado');
  button.unmount();
  let deliver!: (value: ReturnType<typeof build>[]) => void;
  const pending = render(<GradeOverviewButton load={() => new Promise(resolve => { deliver = resolve; })} />);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar visão geral em PDF' }));
  pending.unmount();
  await act(async () => deliver([build([record(1)])]));
  expect(document.querySelector('.lp-overview-print')).toBeNull();
  expect(print).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('prints one sheet with the notice, then restores the page without storing or sending anything', () => {
  const store = vi.spyOn(Storage.prototype, 'setItem');
  const request = vi.spyOn(globalThis, 'fetch');
  const title = document.title;
  const print = vi.fn(() => {
    const sheet = document.querySelector<HTMLElement>('body > .lp-overview-print')!;
    expect(within(sheet).getByText(unofficialNotice).closest('thead')).not.toBeNull();
    expect(within(sheet).getByText('Nenhuma avaliação registrada neste período.')).toBeInTheDocument();
  });
  vi.stubGlobal('print', print);
  render(<GradeOverviewButton load={() => [build([], null)]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar visão geral em PDF' }));
  expect(print).toHaveBeenCalledOnce();
  expect(document.title).toBe('Visão geral não oficial - Matemática');
  act(() => { window.dispatchEvent(new Event('afterprint')); });
  expect(document.querySelector('.lp-overview-print')).toBeNull();
  expect(document.title).toBe(title);
  expect(store).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
