import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { PrintBrandMark } from '../../design/Brand';
import { secondary } from './GradeCenterForms';
import type { GradeOverview } from './overview';
import './overview-print.css';

/** Required on every page (docs/CONSTITUTION.md): the overview must never pass for a school document. */
export const unofficialNotice = 'Visão geral não oficial das notas. Não é um boletim nem um documento da escola.';

function Bar({ share }: { share: number }) {
  // SVG shapes are printed even when the browser leaves out background colours.
  return <svg className="lp-overview-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
    <rect width="100" height="4" fill="#dfe6f2" /><rect width={share * 100} height="4" fill="#1d4ed8" />
  </svg>;
}

function Frame({ fictional, children }: { fictional: boolean; children: ReactNode }) {
  // Browsers repeat a table header on every printed page, so logo and notice cannot be separated from the content.
  return <table className="lp-overview-print" lang="pt-BR">
    <thead><tr><th scope="col">
      <div className="lp-overview-head">
        <span className="lp-overview-brand"><PrintBrandMark /> Lernpilot</span>
        <span>Visão geral das notas</span>
      </div>
      <p className="lp-overview-notice">{unofficialNotice}{fictional && ' Dados fictícios.'}</p>
    </th></tr></thead>
    <tbody><tr><td>{children}</td></tr></tbody>
  </table>;
}

function Details({ overview, basis }: { overview: GradeOverview; basis?: string }) {
  const { groups, rows, totals } = overview;
  const detailed = rows.some(row => row.date !== null);
  return <>
      {groups.length > 0 && <section>
        <h2>Composição da média</h2>
        <table>
          <thead><tr><th scope="col">Nome</th><th scope="col">Peso</th><th scope="col">Avaliadas</th><th scope="col" className="lp-overview-value">Média</th></tr></thead>
          <tbody>{groups.map((group, index) => <tr key={index}>
            <td><strong>{group.name}</strong></td><td>{group.weight}<Bar share={group.percent / 100} /></td><td>{group.graded}</td>
            <td className="lp-overview-value"><strong>{group.mean}</strong></td>
          </tr>)}</tbody>
        </table>
      </section>}
      {basis && <p className="lp-overview-basis">{basis}</p>}
      <section>
        <h2>Avaliações</h2>
        {rows.length === 0 ? <p>Nenhuma avaliação registrada neste período.</p> : <table className={detailed ? 'lp-overview-detailed' : 'lp-overview-simple'}>
          <thead><tr><th scope="col">Nome</th>{detailed && <><th scope="col">Data</th><th scope="col">Categoria</th><th scope="col">Peso</th></>}<th scope="col" className="lp-overview-value">Nota</th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index}>
            <td><strong>{row.name}</strong>{row.notes.map(note => <small key={note}>{note}</small>)}</td>
            {detailed && <><td>{row.date}</td><td>{row.category}</td><td>{row.weight}</td></>}
            <td className="lp-overview-value">{row.position === null ? <span className="lp-overview-pending">{row.grade}</span>
              : <><strong>{row.grade}</strong> <small>{row.scale}</small><Bar share={row.position} /></>}</td>
          </tr>)}</tbody>
        </table>}
      </section>
      {totals.length > 0 && <section>
        <h2>Nota total importada, fora do cálculo</h2>
        {totals.map((total, index) => <p key={index}>{total.name}: {total.grade}</p>)}
      </section>}
  </>;
}

function SubjectSheet({ overview }: { overview: GradeOverview }) {
  const { average } = overview;
  return <Frame fictional={overview.fictional}>
      <div className="lp-overview-hero">
        <div>
          <h1>{overview.subject}</h1>
          <p className="lp-overview-period">{overview.period}</p>
          <p className="lp-overview-soft">{overview.periodRange && `${overview.periodRange} · `}Criado em {overview.createdOn}</p>
        </div>
        <section className="lp-overview-average">
          <h2>{average.label}</h2>
          <p className="lp-overview-number">{average.value}</p>
          {average.details.map(detail => <p key={detail} className="lp-overview-soft">{detail}</p>)}
        </section>
      </div>
      <Details overview={overview} basis={overview.basis} />
  </Frame>;
}

/** All subjects of one period: the averages at a glance first, then the grades behind each one. */
function PeriodSheet({ overviews }: { overviews: GradeOverview[] }) {
  const [first] = overviews;
  const filled = overviews.filter(({ rows, totals }) => rows.length + totals.length > 0);
  // Deliberately no average across subjects: no school rule for one is confirmed.
  return <Frame fictional={overviews.some(({ fictional }) => fictional)}>
    <div className="lp-overview-hero"><div>
      <h1>Todas as matérias</h1>
      <p className="lp-overview-period">{first.period}</p>
      <p className="lp-overview-soft">{first.periodRange && `${first.periodRange} · `}Criado em {first.createdOn}</p>
    </div></div>
    <section>
      <h2>Médias por matéria</h2>
      <table className="lp-overview-summary">
        <thead><tr><th scope="col">Matéria</th><th scope="col">Situação da média</th><th scope="col">Avaliadas</th><th scope="col" className="lp-overview-value">Média</th></tr></thead>
        <tbody>{overviews.map(({ subject, average, rows }, index) => <tr key={index}>
          <td><strong>{subject}</strong></td>
          <td>{average.label}<small>{average.details.join(' ')}</small></td>
          <td>{rows.length ? `${rows.filter(row => row.position !== null).length} de ${rows.length}` : 'Sem notas'}</td>
          <td className="lp-overview-value"><strong>{average.value}</strong></td>
        </tr>)}</tbody>
      </table>
    </section>
    <p className="lp-overview-basis">{first.basis}</p>
    {filled.map((overview, index) => <div key={index} className="lp-overview-subject">
      <div className="lp-overview-subject-head"><h1>{overview.subject}</h1><p>{overview.average.label}: <strong>{overview.average.value}</strong></p></div>
      <Details overview={overview} />
    </div>)}
  </Frame>;
}

/**
 * Opens the browser's print dialog, where the student can choose "save as PDF". Nothing is sent or stored by the app.
 * `load` returns one overview per subject; a single subject keeps its own sheet.
 */
export function GradeOverviewButton({ load }: { load: () => GradeOverview[] | Promise<GradeOverview[]> }) {
  const [printing, setPrinting] = useState<GradeOverview[]>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!printing) return;
    const title = document.title;
    document.title = `Visão geral não oficial - ${printing.length === 1 ? printing[0].subject : 'Todas as matérias'}`;
    const done = () => setPrinting(undefined);
    window.addEventListener('afterprint', done);
    return () => { window.removeEventListener('afterprint', done); document.title = title; };
  }, [printing]);

  function print(overviews: GradeOverview[]) {
    // A locked session removes this button while loading; its grades must not reach the page afterwards.
    if (!mounted.current || !overviews.length) return;
    // The sheet has to be in the document before the browser takes its snapshot.
    flushSync(() => setPrinting(overviews));
    window.print();
  }
  function start() {
    setFailed(false);
    const overviews = load();
    if (Array.isArray(overviews)) { print(overviews); return; }
    setLoading(true);
    void overviews.then(print).catch(() => { if (mounted.current) setFailed(true); })
      .finally(() => { if (mounted.current) setLoading(false); });
  }
  return <div className="space-y-1">
    <button type="button" className={secondary} disabled={loading} onClick={start}>{loading ? 'Preparando o PDF…' : 'Salvar visão geral em PDF'}</button>
    {failed && <p role="alert" className="text-sm">Não foi possível carregar todas as matérias. O PDF não foi criado.</p>}
    <p className="text-sm text-texto-suave">Inclui todas as matérias do período. Abre a impressão do navegador: escolha “Salvar como PDF”. O arquivo fica no seu aparelho, e o LernPilot não pode apagá-lo.</p>
    {printing && createPortal(printing.length === 1 ? <SubjectSheet overview={printing[0]} /> : <PeriodSheet overviews={printing} />, document.body)}
  </div>;
}
