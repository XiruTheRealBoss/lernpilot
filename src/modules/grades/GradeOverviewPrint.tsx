import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { secondary } from './GradeCenterForms';
import type { GradeOverview } from './overview';
import './overview-print.css';

/** Required on every page (docs/CONSTITUTION.md): the overview must never pass for a school document. */
export const unofficialNotice = 'Visão geral não oficial das notas. Não é um boletim nem um documento da escola.';

function Sheet({ overview }: { overview: GradeOverview }) {
  const { average, groups, rows, totals } = overview;
  const detailed = rows.some(row => row.date !== null);
  // Browsers repeat a table header on every printed page, so the notice cannot be separated from the content.
  return <table className="lp-overview-print" lang="pt-BR">
    <thead><tr><th scope="col">{unofficialNotice}{overview.fictional && ' Dados fictícios.'}</th></tr></thead>
    <tbody><tr><td>
      <h1>{overview.subject}</h1>
      <p>{overview.period}{overview.periodRange && ` · ${overview.periodRange}`}<br />Criado em {overview.createdOn}</p>
      <section>
        <h2>{average.label}{average.value !== '—' && `: ${average.value}`}</h2>
        {average.details.map(detail => <p key={detail}>{detail}</p>)}
      </section>
      {groups.length > 0 && <table>
        <caption>Composição da média</caption>
        <thead><tr><th scope="col">Nome</th><th scope="col">Peso</th><th scope="col">Média</th><th scope="col">Avaliadas</th></tr></thead>
        <tbody>{groups.map((group, index) => <tr key={index}><td>{group.name}</td><td>{group.weight}</td><td>{group.mean}</td><td>{group.graded}</td></tr>)}</tbody>
      </table>}
      {rows.length === 0 ? <p>Nenhuma avaliação registrada neste período.</p> : <table className={detailed ? 'lp-overview-detailed' : undefined}>
        <caption>Avaliações</caption>
        <thead><tr><th scope="col">Nome</th>{detailed && <><th scope="col">Data</th><th scope="col">Categoria</th></>}<th scope="col">Nota</th>{detailed && <th scope="col">Peso</th>}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>
          <td>{row.name}{row.notes.map(note => <small key={note}>{note}</small>)}</td>
          {detailed && <><td>{row.date}</td><td>{row.category}</td></>}<td>{row.grade}</td>{detailed && <td>{row.weight}</td>}
        </tr>)}</tbody>
      </table>}
      {totals.length > 0 && <section>
        <h2>Nota total importada, fora do cálculo</h2>
        {totals.map((total, index) => <p key={index}>{total.name}: {total.grade}</p>)}
      </section>}
      <p>{overview.basis}</p>
    </td></tr></tbody>
  </table>;
}

/** Opens the browser's print dialog, where the student can choose "save as PDF". Nothing is sent or stored by the app. */
export function GradeOverviewButton({ overview }: { overview: GradeOverview }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const title = document.title;
    document.title = `Visão geral não oficial - ${overview.subject}`;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    return () => { window.removeEventListener('afterprint', done); document.title = title; };
  }, [printing, overview.subject]);

  function print() {
    // The sheet has to be in the document before the browser takes its snapshot.
    flushSync(() => setPrinting(true));
    window.print();
  }
  return <div className="space-y-1">
    <button type="button" className={secondary} onClick={print}>Salvar visão geral em PDF</button>
    <p className="text-sm text-texto-suave">Abre a impressão do navegador: escolha “Salvar como PDF”. O arquivo fica no seu aparelho, e o LernPilot não pode apagá-lo.</p>
    {printing && createPortal(<Sheet overview={overview} />, document.body)}
  </div>;
}
