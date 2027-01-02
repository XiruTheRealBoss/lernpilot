import { afterEach, expect, it, vi } from 'vitest';
import { dataTable } from './dataTable';

vi.mock('../../i18n', async load => ({ ...await load<typeof import('../../i18n')>(), locale: () => place }));
let place = 'pt-BR';
afterEach(() => { place = 'pt-BR'; });

const data = {
  account: { email: 'a@example.test' }, profiles: [{ id: 'x' }],
  subjects: [{ id: 's1', name: 'Matemática', archived: false }],
  grade_entries: [
    { subject_id: 's1', label: 'Prova 1; "difícil"', value: 7.5, personal_value: null, scale_min: 0, scale_max: 10, weight: 2, personal_weight: null, recorded_on: '2027-03-01', owner_id: 'x' },
    { subject_id: 's1', label: '=HYPERLINK("https://example.test")', value: 6, personal_value: '8.25', scale_min: 0, scale_max: 10, weight: null, personal_weight: null, recorded_on: '2027-02-01' },
  ],
  exams: [{ subject_id: null, title: 'Prova final', scheduled_on: '2027-06-01' }],
  tasks: [{ subject_id: 's1', title: 'Página 10', due_at: '2027-03-05T12:00:00Z', completed_at: null }, { subject_id: 'gone', title: 'Redação', due_at: null, completed_at: '2027-03-05T12:00:00Z' }],
};

it('writes one table that a spreadsheet opens in columns', () => {
  expect(dataTable(data)).toBe('\uFEFF' + [
    'Tipo;Matéria;Título;Data;Nota;Nota mínima;Nota máxima;Peso;Feita',
    'Lição;;Redação;;;;;;Sim',
    'Lição;Matemática;Página 10;2027-03-05;;;;;Não',
    'Nota;Matemática;"\'=HYPERLINK(""https://example.test"")";2027-02-01;8,25;0;10;;',
    'Nota;Matemática;"Prova 1; ""difícil""";2027-03-01;7,5;0;10;2;',
    'Prova;;Prova final;2027-06-01;;;;;', ''].join('\r\n'));
});

it('uses commas and points for English', () => {
  place = 'en-US';
  expect(dataTable(data)).toContain('"Prova 1; ""difícil""",2027-03-01,7.5,0,10,2,');
});

it('fails loudly instead of leaving something out when the export looks different', () => {
  expect(() => dataTable({ ...data, tasks: undefined })).toThrow();
});
