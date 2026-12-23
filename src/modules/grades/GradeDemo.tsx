import { useState, type FormEvent } from 'react';
import { mediaAnual, num, parseTarget, statusSemestre, type LegacySubject, type Semester, type SemesterStatus } from './engine';
import { GradeOverviewButton } from './GradeOverviewPrint';
import { GradeTargetRow, TargetField } from './GradeTarget';
import { display } from './gradeText';
import { demoOverview } from './overview';

const makeDemoSubjects = (): LegacySubject[] => [{
  nomeDisciplina: 'Matemática · exemplo fictício',
  provas: [
    { codigoProva: 'P1_1', nomeProva: 'Prova A', nota: 6, periodo: { subPeriodo: { codSubPeriodo: '1' } }, formulaNota: '(PR1+DS1)/2' },
    { codigoProva: 'D1_1', nomeProva: 'Atividade A', nota: 8, periodo: { subPeriodo: { codSubPeriodo: '1' } } },
    { codigoProva: 'P1_2', nomeProva: 'Prova B', nota: 4, periodo: { subPeriodo: { codSubPeriodo: '2' } }, formulaNota: '(PR2+DS2)/2' },
    { codigoProva: 'P2_2', nomeProva: 'Prova C', nota: null, periodo: { subPeriodo: { codSubPeriodo: '2' } } },
    { codigoProva: 'D1_2', nomeProva: 'Atividade B', nota: 6, periodo: { subPeriodo: { codSubPeriodo: '2' } } },
  ],
  mediaSubperiodos: [{ nota: 7, periodo: { subPeriodo: { codSubPeriodo: '1' } } }],
}];

/** Further fictional subjects, listed below the interactive example and included in the printed overview. */
const demoSubject = (name: string, first: [number, number], second: [number | null, number | null]): LegacySubject => ({
  nomeDisciplina: name,
  provas: (['1', '2'] as const).flatMap((half, index) => {
    const [test, activity] = [first, second][index];
    const periodo = { subPeriodo: { codSubPeriodo: half } };
    return [
      { codigoProva: `P1_${half}`, nomeProva: `Prova do ${half}º semestre`, nota: test, periodo, formulaNota: `(PR${half}+DS${half})/2` },
      { codigoProva: `D1_${half}`, nomeProva: `Atividade do ${half}º semestre`, nota: activity, periodo },
    ];
  }),
});
const otherDemoSubjects = [
  demoSubject('Português', [7.5, 8], [8, 7]),
  demoSubject('Química', [5.5, 7], [6, null]),
  demoSubject('História', [8, 9], [8.5, 9]),
  demoSubject('Inglês', [9, 8.5], [null, 9]),
  demoSubject('Física', [6, 6.5], [null, null]),
];

const format = (value: number | null): string => value == null ? 'Sem nota' : value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const demoScale = { min: 0, max: 10 };
const originLabel = { imported: 'Valor importado de exemplo (fictício)', calculated: 'Valor calculado', simulated: 'Simulação' };

/** The preserved prototype search already assumes the same grade in every open assessment; shown rounded up to 0.1. */
function demoNeeded(status: SemesterStatus, target: number | null): string {
  if (target === null) return 'Escolha sua meta';
  if (status.estado === 'precisa' && status.precisa !== undefined) return `Precisa de ${display(Math.ceil(status.precisa * 10 - 1e-6) / 10)}`;
  if (status.estado === 'garantido') return 'Meta já garantida';
  if (status.estado === 'impossivel') return 'Meta fora de alcance';
  return status.estado === 'andamento' ? 'Sem cálculo disponível' : 'Sem provas pendentes';
}

/** No network or browser persistence: only synthetic examples, reset on remount. */
export function GradeDemo() {
  const [subjects, setSubjects] = useState(makeDemoSubjects);
  const [semester, setSemester] = useState<Semester | 'ano'>('2');
  const [chosenTarget, setTarget] = useState<number | null>(6);
  const target = chosenTarget ?? 0; // Only the needed grade depends on it, and that is hidden without a target.
  const [error, setError] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState('');

  const saveManualDemoGrade = (event: FormEvent) => {
    event.preventDefault();
    try {
      const value = manualDraft.trim() === '' ? null : parseTarget(manualDraft);
      setSubjects((previous) => previous.map((subject) => ({
        ...subject,
        provas: subject.provas?.map((assessment) => assessment.codigoProva === 'P2_2' ? { ...assessment, nota: value } : assessment),
      })));
      setError(null);
    } catch { setError('Nota inválida: digite um número entre 0 e 10.'); }
  };

  return (
    <section className="space-y-4" aria-labelledby="grade-demo-title">
      <div className="bg-card rounded-card shadow-card p-5 space-y-2">
        <h1 id="grade-demo-title" className="text-xl font-bold text-texto">Notas · demonstração isolada</h1>
        <p className="text-sm text-texto-suave">Login do Lyceum desativado. Não digite dados reais. Todos os valores são fictícios e ficam apenas na memória desta página.</p>
        <p className="text-sm text-texto-suave">As regras do protótipo foram preservadas para testes; ainda não são regras confirmadas de uma escola. Isto não é um boletim oficial.</p>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex gap-2" role="group" aria-label="Período das notas">
          {(['1', '2', 'ano'] as const).map((period) => (
            <button key={period} aria-pressed={semester === period} onClick={() => setSemester(period)} className={`rounded-lg border px-3 py-2 text-sm ${semester === period ? 'bg-primaria text-white' : 'bg-card text-texto border-borda'}`}>
              {period === 'ano' ? 'Ano' : `${period}º semestre`}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="text-sm font-semibold text-red-800">{error}</p>}

      {subjects.map((subject) => {
        const annual = mediaAnual(subject, target);
        const current = semester === 'ano' ? null : statusSemestre(subject, semester, target);
        return (
          <article key={subject.nomeDisciplina} className="bg-card rounded-card shadow-card p-5 space-y-3">
            <h2 className="font-bold text-texto">{subject.nomeDisciplina}</h2>
            {current ? (
              <>
                <GradeTargetRow needed={demoNeeded(current, chosenTarget)}
                  average={<p className="min-h-11 content-center text-2xl font-semibold tabular-nums text-texto">Média: {format(current.media)}</p>}
                  target={<TargetField label={current.mira === 'ano' ? 'Meta do ano' : 'Meta'} initial={chosenTarget} scale={demoScale} onChange={setTarget} />} />
                <p className="text-sm text-texto-suave">{originLabel[current.origin]}</p>
                <ul className="space-y-1 text-sm text-texto">
                  {subject.provas?.filter((assessment) => assessment.periodo?.subPeriodo?.codSubPeriodo === semester).map((assessment) => <li key={assessment.codigoProva}>{assessment.nomeProva}: {format(num(assessment.nota))}</li>)}
                </ul>
              </>
            ) : (
              <>
                <p className="text-xl font-semibold text-texto">{format(annual.media)}</p>
                <p className="text-sm text-texto-suave">Valor calculado · {annual.complete ? 'dois semestres concluídos no exemplo' : 'estimativa parcial, sem previsão de aprovação'}</p>
                <ul className="text-sm text-texto">
                  {(['1', '2'] as const).map((period) => <li key={period}>{period}º semestre: {format(statusSemestre(subject, period, target).media)}</li>)}
                </ul>
              </>
            )}
          </article>
        );
      })}

      <article className="bg-card rounded-card shadow-card p-5 space-y-3">
        <h2 className="font-bold text-texto">Outras matérias · exemplo fictício</h2>
        <ul className="divide-y divide-borda text-sm text-texto">
          {otherDemoSubjects.map((subject) => (
            <li key={subject.nomeDisciplina} className="flex justify-between gap-3 py-2">
              <span>{subject.nomeDisciplina}</span>
              <span className="tabular-nums">{format(semester === 'ano' ? mediaAnual(subject, target).media : statusSemestre(subject, semester, target).media)}</span>
            </li>
          ))}
        </ul>
      </article>

      <GradeOverviewButton load={() => [...subjects, ...otherDemoSubjects].map((subject) => demoOverview(subject, semester, target))} />

      <form onSubmit={saveManualDemoGrade} className="bg-card rounded-card shadow-card p-5 flex flex-wrap gap-3 items-end">
        <label className="text-sm text-texto">Nota fictícia da Prova C (vazio remove)
          <input aria-label="Nota fictícia da Prova C" inputMode="decimal" value={manualDraft} onChange={(event) => setManualDraft(event.target.value)} className="block mt-1 w-32 rounded-lg border border-borda bg-card px-3 py-2" />
        </label>
        <button type="submit" className="rounded-lg bg-primaria text-white px-3 py-2 text-sm">Aplicar exemplo</button>
        <p className="w-full text-xs text-texto-suave">A alteração é manual e fictícia; média e nota necessária são calculadas só como exemplo. Nenhum valor é enviado ou salvo.</p>
      </form>
    </section>
  );
}
