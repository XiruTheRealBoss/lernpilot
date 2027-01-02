import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { PrintBrandMark } from '../../design/Brand';
import type { GradeOverview } from './overview';
import './overview-print.css';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

/** Required on every page (docs/CONSTITUTION.md): the overview must never pass for a school document. */
export const unofficialNotice = t('Visão geral não oficial das notas. Não é um boletim nem um documento da escola.');

function Bar({ share }: { share: number }) {
  // SVG shapes are printed even when the browser leaves out background colours.
  return <svg className="lp-overview-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
    <rect width="100" height="4" fill="#dfe6f2" /><rect width={share * 100} height="4" fill="#1d4ed8" />
  </svg>;
}

function Sheet({ overview }: { overview: GradeOverview }) {
  const { average, groups, rows, totals } = overview;
  const detailed = rows.some(row => row.date !== null);
  // Browsers repeat a table header on every printed page, so logo and notice cannot be separated from the content.
  return <table className="lp-overview-print" lang={locale()}>
    <thead><tr><th scope="col">
      <div className="lp-overview-head">
        <span className="lp-overview-brand"><PrintBrandMark />{' '}{t('Lernpilot')}</span>
        <span>{t('Visão geral das notas')}</span>
      </div>
      <p className="lp-overview-notice">{unofficialNotice}{overview.fictional && <>{' '}{t('Dados fictícios.')}</>}</p>
    </th></tr></thead>
    <tbody><tr><td>
      <div className="lp-overview-hero">
        <div>
          <h1>{subjectName(overview.subject)}</h1>
          <p className="lp-overview-period">{overview.period}</p>
          <p className="lp-overview-soft">{overview.periodRange && `${overview.periodRange} · `}{t('Criado em {date}', { date: overview.createdOn })}</p>
        </div>
        <section className="lp-overview-average">
          <h2>{average.label}</h2>
          <p className="lp-overview-number">{average.value}</p>
          {average.details.map(detail => <p key={detail} className="lp-overview-soft">{detail}</p>)}
        </section>
      </div>
      {groups.length > 0 && <section>
        <h2>{t('Composição da média')}</h2>
        <table>
          <thead><tr><th scope="col">{t('Nome')}</th><th scope="col">{t('Peso')}</th><th scope="col">{t('Avaliadas')}</th><th scope="col" className="lp-overview-value">{t('Média')}</th></tr></thead>
          <tbody>{groups.map((group, index) => <tr key={index}>
            <td><strong>{group.name}</strong></td><td>{group.weight}<Bar share={group.percent / 100} /></td><td>{group.graded}</td>
            <td className="lp-overview-value"><strong>{group.mean}</strong></td>
          </tr>)}</tbody>
        </table>
      </section>}
      <p className="lp-overview-basis">{overview.basis}</p>
      <section>
        <h2>{t('Avaliações')}</h2>
        {rows.length === 0 ? <p>{t('Nenhuma avaliação registrada neste período.')}</p> : <table className={detailed ? 'lp-overview-detailed' : 'lp-overview-simple'}>
          <thead><tr><th scope="col">{t('Nome')}</th>{detailed && <><th scope="col">{t('Data')}</th><th scope="col">{t('Categoria')}</th><th scope="col">{t('Peso')}</th></>}<th scope="col" className="lp-overview-value">{t('Nota')}</th></tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index}>
            <td><strong>{row.name}</strong>{row.notes.map(note => <small key={note}>{note}</small>)}</td>
            {detailed && <><td>{row.date}</td><td>{row.category}</td><td>{row.weight}</td></>}
            <td className="lp-overview-value">{row.position === null ? <span className="lp-overview-pending">{row.grade}</span>
              : <><strong>{row.grade}</strong> <small>{row.scale}</small><Bar share={row.position} /></>}</td>
          </tr>)}</tbody>
        </table>}
      </section>
      {totals.length > 0 && <section>
        <h2>{t('Nota total importada, fora do cálculo')}</h2>
        {totals.map((total, index) => <p key={index}>{total.name}: {total.grade}</p>)}
      </section>}
    </td></tr></tbody>
  </table>;
}

/** Opens the browser's print dialog, where the student can choose "save as PDF". Nothing is sent or stored by the app. */
export function GradeOverviewButton({ overview }: { overview: GradeOverview }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const title = document.title;
    document.title = t('Visão geral não oficial - {subject}', { subject: subjectName(overview.subject) });
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    return () => { window.removeEventListener('afterprint', done); document.title = title; };
  }, [printing, overview.subject]);

  function print() {
    // The sheet has to be in the document before the browser takes its snapshot.
    flushSync(() => setPrinting(true));
    window.print();
  }
  return <div>
    <button type="button" className="min-h-11 text-sm font-semibold text-primaria underline underline-offset-4" onClick={print}>{t('Salvar {subject} em PDF', { subject: subjectName(overview.subject) })}</button>
    <p className="text-xs text-texto-suave">{t('Abre a impressão do navegador: escolha “Salvar como PDF”. O arquivo fica no seu aparelho, e o Lernpilot não pode apagá-lo.')}</p>
    {printing && createPortal(<Sheet overview={overview} />, document.body)}
  </div>;
}
