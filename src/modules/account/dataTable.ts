import { z } from 'zod';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import { localToday } from '../exams/examDates';

/** The part of the export that a table shows. The export has more; what is not named here only stands in the complete file. */
const number = z.coerce.number().nullish().transform(value => value ?? null);
const exported = z.object({
  subjects: z.array(z.object({ id: z.string(), name: z.string() })),
  grade_entries: z.array(z.object({ subject_id: z.string(), label: z.string().nullable(), value: number, personal_value: number, scale_min: number, scale_max: number,
    weight: number, personal_weight: number, recorded_on: z.string().nullable() })),
  exams: z.array(z.object({ subject_id: z.string().nullable(), title: z.string(), scheduled_on: z.string() })),
  tasks: z.array(z.object({ subject_id: z.string().nullable(), title: z.string(), due_at: z.string().nullable(), completed_at: z.string().nullable() })),
});

/** Grades, exams and lessons as one table for Excel, LibreOffice or Google Sheets. */
export function dataTable(data: unknown): string {
  const { subjects, grade_entries: grades, exams, tasks } = exported.parse(data);
  const english = locale().startsWith('en');
  const figure = (value: number | null) => value === null ? '' : String(value).replace('.', english ? '.' : ',');
  const subject = (id: string | null) => { const found = subjects.find(item => item.id === id); return found ? subjectName(found.name) : ''; };
  // A text that begins like a formula would be worked out by the spreadsheet instead of shown.
  const text = (value: string | null) => /^[=+\-@\t\r]/.test(value ?? '') ? `'${value}` : value ?? '';
  const rows = [
    ...grades.map(item => [t('Nota'), text(subject(item.subject_id)), text(item.label), item.recorded_on ?? '', figure(item.personal_value ?? item.value), figure(item.scale_min), figure(item.scale_max), figure(item.personal_weight ?? item.weight), '']),
    ...exams.map(item => [t('Prova'), text(subject(item.subject_id)), text(item.title), item.scheduled_on, '', '', '', '', '']),
    ...tasks.map(item => [t('Lição'), text(subject(item.subject_id)), text(item.title), item.due_at ? localToday(new Date(item.due_at)) : '', '', '', '', '', item.completed_at ? t('Sim') : t('Não')]),
  ].sort((a, b) => a[0].localeCompare(b[0]) || a[3].localeCompare(b[3]));
  const head = [t('Tipo'), t('Matéria'), t('Título'), t('Data'), t('Nota'), t('Nota mínima'), t('Nota máxima'), t('Peso'), t('Feita')];
  // With these the file opens in columns and with its accents: Excel expects a semicolon where the comma is the decimal sign.
  const separator = english ? ',' : ';';
  return '\uFEFF' + [head, ...rows].map(row => row.map(cell => (cell.includes(separator) || /["\r\n]/.test(cell)) ? `"${cell.replace(/"/g, '""')}"` : cell).join(separator)).join('\r\n') + '\r\n';
}
