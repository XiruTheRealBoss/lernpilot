import { useState, type FormEvent } from 'react';
import { mediaAnual, num, parseTarget, statusSemestre, type LegacySubject, type Semester, type SemesterStatus } from './engine';
import { GradeOverviewButton } from './GradeOverviewPrint';
import { GradeTargetRow, TargetField } from './GradeTarget';
import { display } from './gradeText';
import { demoOverview } from './overview';
import { locale, t } from '../../i18n';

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

const format = (value: number | null): string => value == null ? t('Sem nota') : value.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const demoScale = { min: 0, max: 10 };
const originLabel = { imported: t('Valor importado de exemplo (fictício)'), calculated: t('Valor calculado'), simulated: t('Simulação') };

/** The preserved prototype search already assumes the same grade in every open assessment; shown rounded up to 0.1. */
function demoNeeded(status: SemesterStatus, target: number | null): string {
  if (target === null) return t('Escolha sua meta');
  if (status.estado === 'precisa' && status.precisa !== undefined) return t('Precisa de {grade}', { grade: display(Math.ceil(status.precisa * 10 - 1e-6) / 10) });
  if (status.estado === 'garantido') return t('Meta já garantida');
  if (status.estado === 'impossivel') return t('Meta fora de alcance');
  return status.estado === 'andamento' ? t('Sem cálculo disponível') : t('Sem provas pendentes');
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
    } catch { setError(t('Nota inválida: digite um número entre 0 e 10.')); }
  };

  return (
    <section className="space-y-4" aria-labelledby="grade-demo-title">
      <div className="bg-card rounded-card shadow-card p-5 space-y-2">
        <h1 id="grade-demo-title" className="text-xl font-bold text-texto">{t('Notas')}</h1>
        <p className="text-sm text-texto-suave">{t('Exemplo, não é boletim oficial.')}</p>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex gap-2" role="group" aria-label={t('Período das notas')}>
          {(['1', '2', 'ano'] as const).map((period) => (
            <button key={period} aria-pressed={semester === period} onClick={() => setSemester(period)} className={`min-h-11 rounded-lg border px-3 py-2 text-sm ${semester === period ? 'bg-primaria text-white' : 'bg-card text-texto border-borda'}`}>
              {period === 'ano' ? t('Ano') : t('{n}º semestre', { n: period })}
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
                  average={<p className="min-h-11 content-center text-2xl font-semibold tabular-nums text-texto">{t('Média: {value}', { value: format(current.media) })}</p>}
                  target={<TargetField label={current.mira === 'ano' ? t('Meta do ano') : t('Meta')} initial={chosenTarget} scale={demoScale} onChange={setTarget} />} />
                <p className="text-sm text-texto-suave">{originLabel[current.origin]}</p>
                <ul className="space-y-1 text-sm text-texto">
                  {subject.provas?.filter((assessment) => assessment.periodo?.subPeriodo?.codSubPeriodo === semester).map((assessment) => <li key={assessment.codigoProva}>{assessment.nomeProva}: {format(num(assessment.nota))}</li>)}
                </ul>
              </>
            ) : (
              <>
                <p className="text-xl font-semibold text-texto">{format(annual.media)}</p>
                <p className="text-sm text-texto-suave">{t('Valor calculado ·')}{' '}{annual.complete ? t('dois semestres concluídos no exemplo') : t('estimativa parcial, sem previsão de aprovação')}</p>
                <ul className="text-sm text-texto">
                  {(['1', '2'] as const).map((period) => <li key={period}>{t('{n}º semestre: {value}', { n: period, value: format(statusSemestre(subject, period, target).media) })}</li>)}
                </ul>
              </>
            )}
            <GradeOverviewButton overview={demoOverview(subject, semester, target)} />
          </article>
        );
      })}

      <form onSubmit={saveManualDemoGrade} className="bg-card rounded-card shadow-card p-5 flex flex-wrap gap-3 items-end">
        <label className="text-sm text-texto">{t('Nota fictícia da Prova C (vazio remove)')}
          <input aria-label={t('Nota fictícia da Prova C')} inputMode="decimal" value={manualDraft} onChange={(event) => setManualDraft(event.target.value)} className="block mt-1 min-h-11 w-32 rounded-lg border border-borda bg-card px-3 py-2" />
        </label>
        <button type="submit" className="min-h-11 rounded-lg bg-primaria text-white px-3 py-2 text-sm">{t('Aplicar exemplo')}</button>
        <p className="w-full text-xs text-texto-suave">{t('A alteração é manual e fictícia; média e nota necessária são calculadas só como exemplo. Nenhum valor é enviado ou salvo.')}</p>
      </form>
    </section>
  );
}
