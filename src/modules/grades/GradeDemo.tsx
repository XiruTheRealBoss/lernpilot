import { useId, useState } from 'react';
import { motion } from 'motion/react';
import { mediaAnual, num, pendentesReais, statusSemestre, type LegacySubject, type Semester, type SemesterStatus } from './engine';
import { demoSubjects } from './demoSubjects';
import { GradeOverviewButton } from './GradeOverviewPrint';
import { TargetField } from './GradeTarget';
import { display } from './gradeText';
import { demoOverview } from './overview';
import { Chevron, DesignPageHead } from '../../design/DesignUi';
import { CountTo } from '../../design/motion';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

const decimals = (value: number, places: number) => value.toLocaleString(locale(), { minimumFractionDigits: places, maximumFractionDigits: places });
const format = (value: number | null): string => value == null ? t('Sem nota') : decimals(value, 2);
const demoScale = { min: 0, max: 10 };

/** The preserved prototype search already assumes the same grade in every open assessment; shown rounded up to 0.1. */
const neededGrade = (precisa: number) => decimals(Math.ceil(precisa * 10 - 1e-6) / 10, 1);

function pill(status: SemesterStatus): { text: string; className: string } | null {
  if (status.estado === 'precisa' && status.precisa !== undefined) return { text: t('Precisa de {grade}', { grade: neededGrade(status.precisa) }), className: 'bg-[#ffe6d5] text-[#7a2e05] dark:bg-[#4d3224] dark:text-[#ffcfae]' };
  if (status.estado === 'garantido') return { text: t('Meta já garantida'), className: 'bg-[#dcf5e5] text-[#14532d] dark:bg-[#1d4a3d] dark:text-[#b5ecc9]' };
  if (status.estado === 'impossivel') return { text: t('Meta fora de alcance'), className: 'bg-[#fde3e4] text-[#8a1c22] dark:bg-[#452c3e] dark:text-[#ffc0c3]' };
  return null;
}

/** What the pill means for this subject: which test, for which target, and what the other semester adds. */
function explanation(status: SemesterStatus, target: number, exam: string): string {
  const values = { exam, target: display(target), other: format(status.mOutro ?? null) };
  if (status.estado === 'precisa' && status.precisa !== undefined) {
    return t('Tire {grade} na {exam} para fechar o ano com {target}. O 1º semestre fechou em {other}.', { ...values, grade: neededGrade(status.precisa) });
  }
  if (status.estado === 'garantido') return t('Mesmo com zero na {exam}, o ano fecha com {target} ou mais. O 1º semestre fechou em {other}.', values);
  if (status.estado === 'impossivel') return t('Nem com 10 na {exam} o ano fecha com {target}. O 1º semestre fechou em {other}.', values);
  return status.estado === 'andamento' ? t('Sem cálculo disponível') : t('Todas as notas deste semestre já saíram.');
}

/** After trying a grade in the open test: where the year would end, and whether that reaches the target. */
function simulation(grade: number, average: number, target: number, exam: string): string {
  const values = { exam, grade: display(grade), average: format(average), target: display(target) };
  // 1e-9: an average that meets the target exactly can come out as 6.109999999999999.
  return average >= target - 1e-9 ? t('Com {grade} na {exam}, o ano fecharia em {average} e chegaria à sua meta de {target}.', values)
    : t('Com {grade} na {exam}, o ano fecharia em {average}, abaixo da sua meta de {target}.', values);
}

/** No network or browser persistence: only synthetic examples, reset on remount. */
export function GradeDemo() {
  const [subjects, setSubjects] = useState(demoSubjects);
  const [semester, setSemester] = useState<Semester | 'ano'>('2');
  const [target, setTarget] = useState<number | null>(6);
  const [open, setOpen] = useState<readonly (string | undefined)[]>([demoSubjects[0].nomeDisciplina]);

  const simulate = (name: string | undefined, nota: number | null) => setSubjects((previous) => previous.map((subject) => subject.nomeDisciplina !== name ? subject
    : { ...subject, provas: subject.provas?.map((assessment) => assessment.codigoProva === 'P2_2' ? { ...assessment, nota } : assessment) }));

  return (
    <section className="space-y-4 text-texto" aria-label={t('Notas')}>
      <DesignPageHead title={t('Notas')}>{t('Exemplo, não é boletim oficial.')}</DesignPageHead>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap" role="group" aria-label={t('Período das notas')}>
          {(['1', '2', 'ano'] as const).map((period) => (
            <button key={period} type="button" aria-pressed={semester === period} onClick={() => setSemester(period)}
              className={`relative min-h-11 border-b-2 border-borda px-3.5 text-sm ${semester === period ? 'font-semibold text-texto' : 'font-medium text-texto-suave hover:text-texto'}`}>
              {period === 'ano' ? t('Ano') : t('{n}º semestre', { n: period })}
              {semester === period && <motion.span layoutId="period" aria-hidden="true" transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }} className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-[#f26b1d]" />}
            </button>
          ))}
        </div>
        {semester === '2' && <TargetField label={t('Meta do ano')} initial={target} scale={demoScale} onChange={setTarget} />}
      </div>
      {semester === '2' && target === null && <p role="status" className="text-sm text-texto-suave">{t('Escolha sua meta')}</p>}

      <ul className="divide-y divide-borda rounded-card border border-borda bg-card px-3 sm:px-5">
        {subjects.map((subject) => {
          const name = subject.nomeDisciplina;
          return <SubjectRow key={name} subject={subject} semester={semester} target={target} open={open.includes(name)}
            onToggle={() => setOpen((current) => current.includes(name) ? current.filter((item) => item !== name) : [...current, name])}
            onSimulate={(value) => simulate(name, value)} />;
        })}
      </ul>
      <p className="text-xs text-texto-suave">{t('As médias são contas de exemplo com dados inventados. Nada do que você digita aqui é enviado ou salvo.')}</p>
    </section>
  );
}

function SubjectRow({ subject, semester, target, open, onToggle, onSimulate }: {
  subject: LegacySubject; semester: Semester | 'ano'; target: number | null; open: boolean;
  onToggle: () => void; onSimulate: (value: number | null) => void;
}) {
  const detailsId = useId();
  const usedTarget = target ?? 0; // Only the needed grade depends on it, and that is hidden without a target.
  const annual = mediaAnual(subject, usedTarget);
  const current = semester === 'ano' ? null : statusSemestre(subject, semester, usedTarget);
  const badge = current && target !== null ? pill(current) : null;
  const pending = pendentesReais(subject, semester === 'ano' ? '2' : semester)[0];
  const average = current ? current.media : annual.media;
  const tried = num(subject.provas?.find((item) => item.codigoProva === 'P2_2')?.nota);
  // The only grade that can change is Prova C, so a second semester or year without an open test is a simulation.
  const origin = current?.origin === 'imported' ? t('importada') : pending ? t('parcial') : t('simulada');
  const rows = semester === 'ano'
    ? (['1', '2'] as const).map((period) => ({ id: period, label: t('{n}º semestre', { n: period }), value: statusSemestre(subject, period, usedTarget).media }))
    : (subject.provas ?? []).filter((item) => item.periodo?.subPeriodo?.codSubPeriodo === semester)
      .map((item) => ({ id: item.codigoProva, label: item.nomeProva, value: num(item.nota) }));

  return (
    <li>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={detailsId} onClick={onToggle} className="flex min-h-16 w-full flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2.5 text-left">
          <span className="flex min-w-0 flex-1 basis-40 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="min-w-0 break-words font-semibold">{subjectName(subject.nomeDisciplina ?? '')}</span>
            {badge && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}>{badge.text}</span>}
          </span>
          <span className="ml-auto flex items-center gap-3">
          <span className="text-right">
            <span className="block font-display text-xl font-semibold leading-tight"><CountTo value={average} format={format} /></span>
            <span className="block text-xs font-normal text-texto-suave">{origin}</span>
          </span>
          <Chevron open={open} />
          </span>
        </button>
      </h2>
      <div id={detailsId} hidden={!open} className="space-y-3 px-2 pb-4 text-sm">
        {open && <>
          <p aria-live="polite" className="text-[.9375rem] leading-relaxed first-letter:uppercase">
            {!current ? annual.complete ? t('dois semestres concluídos no exemplo') : t('estimativa parcial, sem previsão de aprovação')
              : target !== null && (semester === '2' && tried !== null && annual.media !== null ? simulation(tried, annual.media, target, 'Prova C')
                : explanation(current, target, pending?.nomeProva ?? ''))}
          </p>
          <dl className="divide-y divide-borda border-y border-borda">
            {rows.map(({ id, label, value }) => (
              <div key={id} className="flex min-h-11 items-center justify-between gap-3">
                <dt>{label}</dt><dd className={value === null ? 'text-texto-suave' : 'font-semibold tabular-nums'}>{format(value)}</dd>
              </div>
            ))}
          </dl>
          {semester === '2' && <TargetField label={t('Testar uma nota na {exam}', { exam: 'Prova C' })} initial={tried}
            scale={demoScale} onChange={onSimulate} />}
          <GradeOverviewButton overview={demoOverview(subject, semester, usedTarget)} />
        </>}
      </div>
    </li>
  );
}
