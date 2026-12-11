import './dashboard-overview.css';

interface DashboardOverviewProps {
  dateLabel: string;
  lateCount: number;
  onOpen: (section: 'licoes') => void;
}

// Greeting on the page itself, without banner, gradient or tile row (design-site b4c9739).
// Only what needs attention is shown, as a plain link; nothing when all is fine.
export function DashboardOverview({ dateLabel, lateCount, onOpen }: DashboardOverviewProps) {
  return (
    <>
      <section className="lp-dashboard-greeting">
        <p className="lp-dashboard-date">{dateLabel}</p>
        <h1 className="font-display">Olá, Aluno.</h1>
        <p className="lp-dashboard-lead">Organize as lições, acompanhe as provas e veja as notas da demonstração.</p>
      </section>
      {lateCount > 0 && (
        <p className="lp-dashboard-attention" role="status">
          <span className="font-semibold">Atenção:</span>
          <button type="button" onClick={() => onOpen('licoes')}>
            {lateCount} {lateCount === 1 ? 'lição atrasada' : 'lições atrasadas'}
          </button>
        </p>
      )}
    </>
  );
}
