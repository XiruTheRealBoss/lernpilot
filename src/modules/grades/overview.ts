import { mediaAnual, num, statusSemestre, type LegacySubject, type Semester } from './engine';
import { display, problemLabels } from './gradeText';
import type { GradeCenterViewProps, GradeEntryView } from './GradeCenterView';
import type { GradingResult } from '../../shared/contracts/grading';

/**
 * Print-ready content of the unofficial grade overview. Pure functions: no network, no storage.
 * The average is taken over as it is and never recalculated. The model deliberately has no field
 * for e-mail addresses, record ids, simulated grades or a pass/fail statement.
 */
export interface OverviewRow {
  name: string;
  date: string | null;
  category: string | null;
  grade: string;
  scale: string | null;
  /** Position of the grade on its own scale, 0 to 1. Only drawn as a bar, never shown as a number. */
  position: number | null;
  weight: string | null;
  notes: string[];
}

export interface GradeOverview {
  subject: string;
  period: string;
  periodRange: string | null;
  createdOn: string;
  fictional: boolean;
  average: { label: string; value: string; details: string[] };
  groups: { name: string; weight: string; percent: number; mean: string; graded: string }[];
  rows: OverviewRow[];
  /** Totals stored by an import. Shown apart because they are never part of the calculation. */
  totals: { name: string; grade: string }[];
  basis: string;
}

const today = (date: Date) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
/** Reformats a calendar date as text, so no time zone can move it to another day. */
export const calendarDate = (value: string) => value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');

function onScale(value: number | null, min: number, max: number) {
  if (value === null) return { grade: 'Pendente', scale: null, position: null };
  return { grade: display(value), scale: `${display(min)} a ${display(max)}`, position: Math.min(1, Math.max(0, (value - min) / (max - min))) };
}

type AccountInput = Required<Pick<GradeCenterViewProps, 'subject' | 'period' | 'data' | 'entries'>> & Pick<GradeCenterViewProps, 'rules'>;

export function accountOverview({ subject, period, data, rules, entries }: AccountInput, now = new Date()): GradeOverview {
  const result = data.calculation;
  const real = entries.filter(({ grade }) => grade.source === 'manual' || grade.source === 'imported');
  const withScale = (value: number | null, grade: { scale_min: number; scale_max: number }) =>
    value === null ? 'Pendente' : `${display(value)} (${display(grade.scale_min)} a ${display(grade.scale_max)})`;
  const details = !result ? ['Nenhum perfil de cálculo foi salvo.'] : [
    `Peso coberto: ${display(result.includedWeightPercent)}%.`,
    ...new Set(result.problems.map(problem => problemLabels[problem] ?? problemLabels.invalid_profile)),
    ...(data.profileConflict ? ['O perfil importado mudou depois do perfil pessoal.'] : []),
    ...(result.state !== 'complete' && !result.problems.length ? ['Há avaliações pendentes ou categorias sem nota.'] : []),
  ];
  return {
    subject: subject.name, period: period.name, createdOn: today(now), fictional: false,
    periodRange: `${calendarDate(period.starts_on)} a ${calendarDate(period.ends_on)}`,
    average: {
      label: result?.average == null ? 'Média indisponível' : result.state === 'provisional' ? 'Média provisória' : 'Média calculada',
      value: display(result?.average ?? null), details,
    },
    groups: (result?.parts ?? []).map(part => ({
      name: part.name ?? 'Pesos diretos', weight: part.percent === null ? 'Desconhecido' : `${display(part.percent)}%`,
      percent: part.percent ?? 0, mean: display(part.mean), graded: `${part.graded} de ${part.entries}`,
    })),
    rows: real.filter(({ grade }) => grade.grade_kind === 'assessment').map(({ grade, categoryName, value, weight, personallyEdited, origin, conflicted }) => ({
      name: grade.label.trim() || 'Avaliação sem nome', date: calendarDate(grade.recorded_on), category: categoryName ?? (rules?.mode === 'direct' ? '—' : 'Sem categoria'),
      ...onScale(value, grade.scale_min, grade.scale_max),
      weight: weight === null && rules?.missingWeight === 'equal' ? '1 (padrão do perfil)' : display(weight),
      notes: [origin,
        ...(personallyEdited ? [`Ajuste pessoal. Original: ${display(grade.value)}, peso ${display(grade.weight)}`] : []),
        ...(conflicted ? ['O original mudou depois do ajuste'] : [])],
    })),
    totals: real.filter(({ grade }) => grade.grade_kind === 'official_total')
      .map(({ grade }) => ({ name: grade.label.trim() || 'Nota total', grade: withScale(grade.value, grade) })),
    basis: 'A média vem do perfil de cálculo configurado nesta conta. As regras não foram confirmadas por uma escola.',
  };
}

/** Resolves what the screen and the overview show for each stored grade. */
export function describeGrades(data: GradingResult, archived: boolean) {
  const profile = data.profiles.find(row => row.id === data.calculation?.profileId);
  const rules = profile?.rules ?? null;
  const entries: GradeEntryView[] = data.entries.map(grade => ({
    grade,
    editable: !archived && grade.source === 'manual' && grade.fixture_external_id === null,
    categoryName: rules?.categories.find(row => row.id === grade.category_id)?.name,
    value: grade.personal_value ?? grade.value,
    weight: grade.personal_weight ?? grade.weight,
    personallyEdited: grade.personal_value !== null || grade.personal_weight !== null,
    origin: grade.fixture_external_id ? 'Importação fictícia' : grade.source === 'manual' ? 'Registro manual' : 'Outro registro',
    conflicted: data.conflictedGradeIds.includes(grade.id),
  }));
  return { profile, rules, entries };
}

/** The offline demo uses the older prototype rules, so it needs its own small mapping. */
export function demoOverview(subject: LegacySubject, semester: Semester | 'ano', target: number, now = new Date()): GradeOverview {
  const annual = semester === 'ano' ? mediaAnual(subject, target) : null;
  const current = semester === 'ano' ? null : statusSemestre(subject, semester, target);
  const assessments = (subject.provas ?? []).filter(({ periodo }) => semester === 'ano' || periodo?.subPeriodo?.codSubPeriodo === semester);
  const pending = assessments.filter(({ nota }) => num(nota) === null).length;
  const average = annual ? annual.media : current?.media ?? null;
  return {
    subject: subject.nomeDisciplina ?? 'Disciplina fictícia', period: semester === 'ano' ? 'Ano' : `${semester}º semestre`,
    periodRange: null, createdOn: today(now), fictional: true,
    average: {
      label: average === null ? 'Média indisponível' : pending || annual?.complete === false ? 'Média parcial do exemplo' : 'Média do exemplo', value: display(average),
      details: [
        ...(average === null ? [] : [current?.origin === 'imported' ? 'Valor importado de exemplo (fictício).' : 'Valor calculado.']),
        ...(pending ? [pending === 1 ? '1 avaliação pendente.' : `${pending} avaliações pendentes.`] : []),
      ],
    },
    groups: [],
    rows: assessments.map(({ nomeProva, nota, periodo }) => {
      const value = num(nota);
      return { name: nomeProva ?? 'Avaliação', date: null, category: null, weight: null,
        notes: semester === 'ano' && periodo?.subPeriodo?.codSubPeriodo ? [`${periodo.subPeriodo.codSubPeriodo}º semestre`] : [],
        ...onScale(value, 0, 10) };
    }),
    totals: [],
    basis: 'Exemplo fictício com as regras do protótipo. Não são regras confirmadas de uma escola.',
  };
}
