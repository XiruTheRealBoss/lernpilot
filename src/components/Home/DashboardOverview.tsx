import { OrangeLines } from '../../design/Brand';
import './dashboard-overview.css';

type OverviewSection = 'licoes' | 'provas' | 'notas' | 'avisos';

interface DashboardOverviewProps {
  dateLabel: string;
  taskCount: number;
  examCount: number;
  noticeCount: number;
  onOpen: (section: Exclude<OverviewSection, 'avisos'>) => void;
}

function TileIcon({ section }: { section: OverviewSection }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {section === 'licoes' && <><rect x="5" y="4" width="14" height="16" rx="2" /><path d="m8 12 2.5 2.5 5-5" /></>}
      {section === 'provas' && <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v5m10-5v5M3 10h18m-9 3v4l2 1" /></>}
      {section === 'notas' && <><path d="M12 6a8 8 0 0 0-9-2v15a8 8 0 0 1 9 2 8 8 0 0 1 9-2V4a8 8 0 0 0-9 2Zm0 0v15" /><path d="m15 12 1.5 1.5 2.5-3" /></>}
      {section === 'avisos' && <path d="M3 10v4h4l10 4V6L7 10H3Zm4 4 2 5m11-8 2-1m-2 4 2 1" />}
    </svg>
  );
}

// The banner and Stat tile structure follow the approved Central.tsx.
// Values and destinations are provided by the existing offline application.
export function DashboardOverview({ dateLabel, taskCount, examCount, noticeCount, onOpen }: DashboardOverviewProps) {
  const tiles = [
    { section: 'notas', label: 'Boletim', value: '—', note: 'Ver notas fictícias' },
    { section: 'provas', label: 'Provas planejadas', value: examCount, note: 'Abrir planejamento' },
    { section: 'licoes', label: 'Lições', value: taskCount, note: 'Ver agenda de lições' },
    { section: 'avisos', label: 'Avisos', value: noticeCount, note: 'Ler avisos' },
  ] as const;
  return (
    <>
      <section className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#071a44] via-[#0b2a63] to-[#2563eb] px-6 py-8 text-white shadow-[0_30px_60px_-30px_rgba(7,26,68,.7)] sm:px-9 sm:py-10">
        <OrangeLines className="lp-design-orbits opacity-90" />
        <div className="lp-dashboard-rise relative">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-blue-200">{dateLabel}</p>
          <h1 className="mt-2 font-display text-4xl font-semibold sm:text-5xl">Olá, Aluno.</h1>
          <p className="mt-2 max-w-lg text-[15px] text-blue-100">Organize as lições, acompanhe as provas e veja as notas da demonstração.</p>
        </div>
      </section>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" aria-label="Resumo da demonstração">
        {tiles.map(({ section, label, value, note }) => {
          const className = 'lp-design-card lp-dashboard-summary-tile lp-dashboard-rise flex min-w-0 flex-col gap-3 p-5 text-left';
          const content = (
            <>
              <span className="flex min-w-0 items-center justify-between gap-1">
                <span className="min-w-0 break-words text-[13px] font-medium text-texto-suave">{label}</span>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300"><TileIcon section={section} /></span>
              </span>
              <span className="text-[34px] font-semibold leading-none tracking-tight text-texto">{value}</span>
              <span className="text-[12.5px] text-texto-suave">{note}</span>
            </>
          );
          return section === 'avisos'
            ? <a key={section} className={className} href="#demo-avisos">{content}</a>
            : <button key={section} type="button" className={className} onClick={() => onOpen(section)}>{content}</button>;
        })}
      </section>
    </>
  );
}
