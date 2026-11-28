import type { ReactNode } from 'react';
import { C, ChartCard, Columns, LineChart, MeterList, RankedBars, SegmentedBar, fmt1 } from './charts';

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
  timeline: [{ x: 'ago', y: 7.1, detail: 'agosto' }, { x: 'set', y: 7.6, detail: 'setembro' }, { x: 'out', y: 7.8, detail: 'outubro' }, { x: 'nov', y: 8.2, detail: 'novembro' }],
  weeks: [1, 2, 0, 1, 0, 0, 0, 0].map((value, index) => ({ x: String(index + 1), value, detail: `Semana ${index + 1}` })),
  tasks: [{ label: 'Concluídas', value: 8, color: C.good }, { label: 'Pendentes', value: 3, color: C.series }, { label: 'Atrasadas', value: 1, color: C.bad }],
  attendance: [{ label: 'Matemática', value: 2, max: 18, figure: '2 de 18' }, { label: 'História', value: 1, max: 16, figure: '1 de 16' }],
};

function Tile({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="lp-stat-card lp-stat-rise flex min-w-0 flex-col gap-2 p-5">
      <span className="lp-stat-muted text-sm font-medium">{label}</span>
      <strong className="lp-stat-ink text-3xl leading-none tracking-tight tabular-nums">{value}</strong>
      <span className="lp-stat-muted text-xs">{note}</span>
    </div>
  );
}

export function Statistics() {
  const { subjects, timeline, weeks, tasks, attendance } = example;
  return (
    <section className="lp-statistics mx-auto w-full max-w-6xl space-y-6" aria-labelledby="lp-statistics-heading">
      <header>
        <p className="lp-stat-overline text-xs font-bold uppercase tracking-widest">Estatísticas</p>
        <h1 id="lp-statistics-heading" className="lp-stat-ink mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Seu semestre em números</h1>
        <p className="lp-stat-muted mt-2 text-sm">Dados fictícios. Esta prévia não carrega dados da conta. Use Tab nos gráficos ou abra a tabela para consultar os valores.</p>
      </header>

      <section aria-label="Resumo fictício" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1fr_1fr]">
        <div className="lp-stat-card lp-stat-rise relative overflow-hidden p-6">
          <span className="lp-stat-decoration pointer-events-none absolute -bottom-12 -right-10 h-40 w-40 rounded-full border-[10px]" aria-hidden="true" />
          <span className="lp-stat-muted text-sm font-medium">Média geral</span>
          <p className="lp-stat-ink mt-2 text-5xl font-semibold tracking-tight tabular-nums">7,8</p>
          <p className="lp-stat-muted mt-2 text-xs">3 matérias de exemplo</p>
        </div>
        <Tile label="Tarefas pendentes" value={3} note="Exemplo de organização" />
        <Tile label="Próximas provas" value={4} note="Oito semanas de exemplo" />
        <Tile label="Tarefas concluídas" value={8} note="Conclusões na demonstração" />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard title="Média por matéria" note="Valores fictícios de 0 a 10" table={{ head: ['Matéria', 'Média'], rows: subjects.map(row => [row.label, fmt1(row.value)]) }}>
          <RankedBars rows={subjects} />
        </ChartCard>
        <ChartCard title="Evolução das notas" note="Valores fictícios por mês" table={{ head: ['Mês', 'Média'], rows: timeline.map(point => [point.detail, fmt1(point.y)]) }}>
          <LineChart points={timeline} label="Média mensal de exemplo" />
        </ChartCard>
        <ChartCard title="Provas por semana" note="Próximas oito semanas de exemplo" table={{ head: ['Semana', 'Provas'], rows: weeks.map(week => [week.detail, week.value]) }}>
          <Columns cols={weeks} label="Provas por semana" />
        </ChartCard>
        <ChartCard title="Situação das tarefas" note="Conclusões locais de exemplo" table={{ head: ['Situação', 'Quantidade'], rows: tasks.map(task => [task.label, task.value]) }}>
          <SegmentedBar parts={tasks} />
        </ChartCard>
      </div>

      <ChartCard title="Faltas por matéria" note="Exemplo visual, sem dados da escola" table={{ head: ['Matéria', 'Faltas', 'Aulas dadas'], rows: attendance.map(row => [row.label, row.value, row.max]) }}>
        <MeterList rows={attendance} />
      </ChartCard>
    </section>
  );
}
