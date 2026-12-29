import type { ReactNode } from 'react';
import { DesignPageHead } from './DesignUi';
import { C, ChartCard, Columns, LineChart, MeterList, RankedBars, SegmentedBar, fmt1 } from './charts';
import { t } from '../i18n';

interface DesignStatisticsExample {
  subjects: { label: string; value: number }[];
  timeline: { x: string; y: number; detail: string }[];
  weeks: { x: string; value: number; detail: string }[];
  tasks: { label: string; value: number; color: string }[];
  attendance: { label: string; value: number; max: number; figure: string }[];
}

// Presentation fixtures only. Learning Analytics has no account API yet.
const example: DesignStatisticsExample = {
  subjects: [{ label: 'Matemática', value: 8.4 }, { label: 'Português', value: 7.8 }, { label: 'História', value: 7.2 }],
  timeline: [{ x: t('ago'), y: 7.1, detail: t('agosto') }, { x: t('set'), y: 7.6, detail: t('setembro') }, { x: t('out'), y: 7.8, detail: t('outubro') }, { x: t('nov'), y: 8.2, detail: t('novembro') }],
  weeks: [1, 2, 0, 1, 0, 0, 0, 0].map((value, index) => ({ x: String(index + 1), value, detail: t('Semana {n}', { n: index + 1 }) })),
  tasks: [{ label: t('Concluídas'), value: 8, color: C.good }, { label: t('Pendentes'), value: 3, color: C.series }, { label: t('Atrasadas'), value: 1, color: C.bad }],
  attendance: [{ label: 'Matemática', value: 2, max: 18, figure: t('{n} de {total}', { n: 2, total: 18 }) }, { label: 'História', value: 1, max: 16, figure: t('{n} de {total}', { n: 1, total: 16 }) }],
};

function Tile({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="lp-stat-card lp-stat-rise flex min-w-0 flex-col gap-2 p-4 sm:p-5">
      <span className="lp-stat-muted text-sm font-medium">{label}</span>
      <strong className="lp-stat-ink text-3xl leading-none tracking-tight tabular-nums">{value}</strong>
      <span className="lp-stat-muted text-xs">{note}</span>
    </div>
  );
}

export function Statistics() {
  const { subjects, timeline, weeks, tasks, attendance } = example;
  return (
    <section className="lp-statistics mx-auto w-full max-w-6xl space-y-6" aria-label={t('Estatísticas da demonstração')}>
      <DesignPageHead eyebrow={t('Estatísticas')} title={t('Seu semestre em números')}>
        {t('Dados fictícios. Esta prévia não carrega dados da conta. Abra a tabela para ver os valores.')}
      </DesignPageHead>

      <section aria-label={t('Resumo fictício')} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[1.25fr_1fr_1fr_1fr]">
        <div className="lp-stat-card lp-stat-rise relative overflow-hidden p-4 sm:p-6">
          <span className="lp-stat-decoration pointer-events-none absolute -bottom-12 -right-10 h-40 w-40 rounded-full border-[10px]" aria-hidden="true" />
          <span className="lp-stat-muted text-sm font-medium">{t('Média geral')}</span>
          <p className="lp-stat-ink mt-2 text-4xl sm:text-[56px] leading-none font-semibold tracking-tight tabular-nums">7,8</p>
          <p className="lp-stat-muted mt-2 text-xs">{t('3 matérias de exemplo')}</p>
        </div>
        <Tile label={t('Lições pendentes')} value={3} note={t('Exemplo de organização')} />
        <Tile label={t('Próximas provas')} value={4} note={t('Oito semanas de exemplo')} />
        <Tile label={t('Lições feitas')} value={8} note={t('Conclusões na demonstração')} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title={t('Média por matéria')} note={t('Valores fictícios de 0 a 10')} table={{ head: [t('Matéria'), t('Média')], rows: subjects.map(row => [row.label, fmt1(row.value)]) }}>
          <RankedBars rows={subjects} />
        </ChartCard>
        <ChartCard title={t('Evolução das notas')} note={t('Valores fictícios por mês')} table={{ head: [t('Mês'), t('Média')], rows: timeline.map(point => [point.detail, fmt1(point.y)]) }}>
          <LineChart points={timeline} label={t('Média mensal de exemplo')} />
        </ChartCard>
        <ChartCard title={t('Provas por semana')} note={t('Próximas oito semanas de exemplo')} table={{ head: [t('Semana'), t('Provas')], rows: weeks.map(week => [week.detail, week.value]) }}>
          <Columns cols={weeks} label={t('Provas por semana')} />
        </ChartCard>
        <ChartCard title={t('Situação das lições')} note={t('Conclusões locais de exemplo')} table={{ head: [t('Situação'), t('Quantidade')], rows: tasks.map(task => [task.label, task.value]) }}>
          <SegmentedBar parts={tasks} />
        </ChartCard>
      </div>

      <ChartCard title={t('Faltas por matéria')} note={t('Exemplo visual, sem dados da escola')} table={{ head: [t('Matéria'), t('Faltas'), t('Aulas dadas')], rows: attendance.map(row => [row.label, row.value, row.max]) }}>
        <MeterList rows={attendance} />
      </ChartCard>
    </section>
  );
}
