import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, portalClient, type AccountUser } from '../account/client';
import type { PortalNotice, PortalPreview, PortalPreviewGrade } from '../../shared/contracts/portal-import';
import { DesignPageHead } from '../../design/DesignUi';
import { card, field, primary, secondary } from './GradeCenterForms';
import { LyceumConnect } from './LyceumConnect';
import { display, fullDate } from './gradeText';
import { t, tx } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

type Scope = PortalPreview['subjects'][number];
type Choices = Record<string, string>;
const CREATE = 'create';
const SKIP = 'skip';

const noticeText: Record<PortalNotice['code'], string> = {
  invalid_grade: t('sem uma nota em número; não entraram'),
  unknown_period: t('de um semestre desconhecido; não entraram'),
  invalid_code: t('com um código que não pode ser usado; não entraram'),
  duplicate: t('repetidas; só a primeira entrou'),
  out_of_scale: t('fora da escala; não entraram'),
  no_date: t('sem data no portal; usamos o último dia do período'),
};
const blockedText: Record<NonNullable<PortalPreviewGrade['reason']>, string> = {
  no_scale: t('O portal não informou a escala desta nota.'),
  archived: t('A disciplina ou o período está arquivado. Restaure no Boletim para importar.'),
  moved: t('O portal mudou a disciplina ou o período desta nota. A nota salva continua como está.'),
  personal_out_of_scale: t('Seu ajuste não cabe na nova escala. Altere ou retire o ajuste antes.'),
};
const defaults = (rows: readonly Scope[]): Choices =>
  Object.fromEntries(rows.filter(row => !row.linkedId).map(row => [row.externalId, row.suggestedId ?? CREATE]));
const toInput = (choices: Choices) => Object.entries(choices).filter(([, choice]) => choice !== SKIP)
  .map(([externalId, choice]) => ({ externalId, id: choice === CREATE ? null : choice }));
const ownChoices = (choices: Choices) => Object.values(choices).filter(choice => choice !== CREATE && choice !== SKIP);
const repeated = (choices: Choices) => new Set(ownChoices(choices)).size !== ownChoices(choices).length;

function Matching({ legend, rows, own, choices, onChange }: {
  legend: string; rows: readonly Scope[]; own: readonly { id: string; name: string; archived: boolean }[];
  choices: Choices; onChange: (choices: Choices) => void;
}) {
  const open = rows.filter(row => !row.linkedId);
  const connected = new Set(rows.map(row => row.linkedId));
  if (!open.length) return null;
  return <fieldset className="min-w-0 space-y-3">
    <legend className="font-semibold">{legend}</legend>
    {open.map(row => <label key={row.externalId} className="block space-y-1"><span className="break-words">{t('{name} (portal)', { name: subjectName(row.name) })}</span>
      <select className={field} value={choices[row.externalId]} onChange={event => onChange({ ...choices, [row.externalId]: event.target.value })}>
        <option value={CREATE}>{t('Criar “{name}”', { name: subjectName(row.name) })}</option>
        {own.filter(item => !item.archived && !connected.has(item.id)).map(item => <option key={item.id} value={item.id}>{t('Usar a minha: {name}', { name: subjectName(item.name) })}</option>)}
        <option value={SKIP}>{t('Não importar agora')}</option>
      </select></label>)}
  </fieldset>;
}

function GradeList({ title, hint, rows, names }: {
  title: string; hint?: string; rows: readonly PortalPreviewGrade[]; names: ReadonlyMap<string, string>;
}) {
  if (!rows.length) return null;
  return <section aria-label={title} className={card}>
    <h2 className="font-semibold">{title} ({rows.length})</h2>
    {hint && <p className="text-sm text-texto-suave">{hint}</p>}
    <ul className="space-y-2">{rows.map(row => {
      const { previous } = row;
      const adjusted = row.personalValue !== null || row.personalWeight !== null;
      return <li key={row.externalId} className="rounded-xl border border-borda bg-fundo p-3">
        <p className="break-words font-semibold">{row.label}{row.kind === 'official_total' && !/oficial/i.test(row.label) ? ` (${t('média oficial')})` : ''}</p>
        <p className="text-sm text-texto-suave [overflow-wrap:anywhere]">{names.get(row.subject)} · {names.get(row.period)} · {fullDate(row.recordedOn)}</p>
        <p className="tabular-nums">{previous && previous.value !== row.value
          ? tx('Portal: antes {before}, agora {now}', { before: display(previous.value), now: <strong>{display(row.value)}</strong> })
          : tx('Nota: {grade}', { grade: <strong>{display(row.value)}</strong> })}{row.scale ? ` ${t('(escala de {min} a {max})', { min: display(row.scale.min), max: display(row.scale.max) })}` : ''}</p>
        {previous && row.status !== 'unchanged' && previous.value === row.value && <p className="text-sm">{t('A nota é a mesma. Mudaram os dados da avaliação.')}</p>}
        {adjusted && <p className="text-sm">{t('Seu ajuste fica como está: {list}.', { list: [
          row.personalValue !== null && t('nota {grade}', { grade: display(row.personalValue) }),
          row.personalWeight !== null && t('peso {weight}', { weight: display(row.personalWeight) })].filter(Boolean).join(', ') })}</p>}
        {row.reason && <p className="text-sm">{blockedText[row.reason]}</p>}
      </li>;
    })}</ul>
  </section>;
}

/** Preview of a delivered portal reading. Nothing is saved before the student confirms. */
/** What the student chose in a preview, kept while the page is away because the tab was hidden. */
export interface ImportPlace { revision?: PortalPreview['revision']; subjects?: Choices; periods?: Choices }

export function PortalImportPage({ user, onError, place: given = {} }: {
  user: AccountUser; onError: (failure: unknown) => void; place?: ImportPlace;
}) {
  const owner = user.id;
  const [place] = useState(given);
  const [preview, setPreview] = useState<PortalPreview | null>();
  const [subjects, setSubjects] = useState<Choices>({});
  const [periods, setPeriods] = useState<Choices>({});
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [discarded, setDiscarded] = useState(0);
  const [message, setMessage] = useState<{ text: string; error?: boolean; saved?: boolean }>();

  useEffect(() => {
    let active = true;
    void portalClient.preview(owner).then(result => {
      if (!active) return;
      setFailed(false); setPreview(result);
      const same = result && place.revision === result.revision;
      setSubjects(same && place.subjects || defaults(result?.subjects ?? [])); setPeriods(same && place.periods || defaults(result?.periods ?? []));
    }).catch((failure: unknown) => { if (active) { setPreview(undefined); setFailed(true); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError, attempt, place]);
  useEffect(() => { if (preview) Object.assign(place, { revision: preview.revision, subjects, periods }); }, [place, preview, subjects, periods]);

  const received = useCallback(() => { setMessage(undefined); setAttempt(value => value + 1); }, []);

  async function confirm(current: PortalPreview) {
    if (busy) return;
    setBusy(true); setMessage(undefined);
    try {
      const { created, updated } = await portalClient.confirm(owner, { revision: current.revision, subjects: toInput(subjects), periods: toInput(periods) });
      setMessage({ text: t('Importação concluída: {created} nova(s) e {updated} atualizada(s).', { created, updated }), saved: true });
      setAttempt(value => value + 1);
    } catch (failure) {
      const changed = failure instanceof ApiError && failure.code === 'PORTAL_CHANGED';
      setMessage({ error: true, text: changed ? t('Os dados mudaram desde esta prévia. Nada foi salvo. Confira a prévia nova.')
        : t('Não foi possível confirmar a importação. Atualize a prévia antes de tentar de novo.') });
      if (changed) setAttempt(value => value + 1);
      onError(failure);
    } finally { setBusy(false); }
  }

  async function discard() {
    if (busy) return;
    setBusy(true);
    try {
      await portalClient.disconnect(owner);
      setDiscarded(value => value + 1); setAttempt(value => value + 1);
      setMessage({ text: t('A leitura foi descartada. Nada foi salvo no Boletim.') });
    } catch (failure) {
      setMessage({ error: true, text: t('Não foi possível descartar a leitura. Tente de novo.') });
      onError(failure);
    } finally { setBusy(false); }
  }

  const frame = (content: ReactNode) => <section className="w-full space-y-6" aria-label={t('Importar notas')}>
    <DesignPageHead title={t('Importar notas')}>
      {tx('Confira as notas do portal antes de salvar na conta {email}.', { email: <strong className="break-all">{user.email}</strong> })}{preview?.fictional && ` ${t('Estes dados são fictícios.')}`}
    </DesignPageHead>
    <LyceumConnect key={discarded} owner={owner} waiting={Boolean(preview)} offerDates={Boolean(preview?.notices.some(notice => notice.code === 'no_date'))} onDone={received} onError={onError} />
    {message && <div role={message.error ? 'alert' : 'status'} className={card}><p>{message.text}</p>
      {message.saved && <p><a className="underline" href="/account/grades">{t('Ver no Boletim')}</a></p>}</div>}
    {preview === undefined ? content : <div className="lp-appear space-y-6">{content}</div>}
  </section>;
  const reload = <button type="button" className={secondary} disabled={busy} onClick={received}>{t('Atualizar prévia')}</button>;

  if (failed) return frame(<><p role="alert">{t('Não foi possível carregar a prévia.')}</p>{reload}</>);
  if (preview === undefined) return frame(<p role="status" className="lp-loading">{t('Carregando…')}</p>);
  if (preview === null) return frame(<div className={card}>
    <p>{t('Não há notas do portal para conferir.')}</p>
    <p className="text-sm text-texto-suave">{t('Quando o Lyceum estiver conectado, as notas aparecem aqui para você conferir antes de salvar.')}</p>
    {reload}
  </div>);

  const names = new Map([...preview.subjects, ...preview.periods].map(row => [row.externalId, subjectName(row.name)]));
  const skipped = (row: PortalPreviewGrade) => subjects[row.subject] === SKIP || periods[row.period] === SKIP;
  const group = (status: PortalPreviewGrade['status']) => preview.grades.filter(row => row.status === status && !skipped(row));
  const pending = [...group('new'), ...group('changed'), ...group('conflict')];
  const skippedCount = preview.grades.filter(skipped).length;
  const conflicting = repeated(subjects) || repeated(periods);
  /** Nothing of this reading was ever saved, so it can go without a trace. */
  const unsaved = ![...preview.subjects, ...preview.periods].some(row => row.linkedId);
  const open = Object.keys(subjects).length + Object.keys(periods).length > 0;

  return frame(<>
    {open && <fieldset disabled={busy} className={card}>
      <legend className="sr-only">{t('Para onde vão as notas')}</legend>
      <details className="space-y-3" open={[...preview.subjects, ...preview.periods].some(row => !row.linkedId)}>
      <summary className="min-h-11 cursor-pointer content-center"><h2 className="inline font-semibold">{t('Para onde vão as notas')}</h2></summary>
      <p className="text-sm text-texto-suave">{t('Você escolhe uma vez. Nas próximas importações, a ligação já fica feita.')}</p>
      <Matching legend={t('Disciplinas')} rows={preview.subjects} own={preview.catalog.subjects} choices={subjects} onChange={setSubjects} />
      <Matching legend={t('Períodos')} rows={preview.periods} own={preview.catalog.periods} choices={periods} onChange={setPeriods} />
      </details>
      {conflicting && <p role="alert">{t('Cada disciplina e cada período seu só pode receber uma entrada do portal.')}</p>}
    </fieldset>}
    <GradeList title={t('Conflitos')} hint={t('O portal mudou notas que você ajustou. Guardamos a nova nota original e mantemos o seu ajuste.')} rows={group('conflict')} names={names} />
    <GradeList title={t('Notas novas')} rows={group('new')} names={names} />
    <GradeList title={t('Notas alteradas')} rows={group('changed')} names={names} />
    <GradeList title={t('Não podem ser importadas')} rows={group('blocked')} names={names} />
    <div className={card}>
      {!pending.length && <p>{t('Nada novo para salvar.')}</p>}
      <ul className="space-y-1 text-sm text-texto-suave">
        {group('unchanged').length > 0 && <li>{t('{n} nota(s) sem mudança.', { n: group('unchanged').length })}</li>}
        {skippedCount > 0 && <li>{t('{n} nota(s) deixada(s) de fora por sua escolha.', { n: skippedCount })}</li>}
        {preview.missing > 0 && <li>{t('{n} nota(s) salva(s) antes não vieram desta vez. Elas continuam no Boletim.', { n: preview.missing })}</li>}
        {preview.notices.map(notice => <li key={notice.code} className="break-words">{t('{n} avaliação(ões) {problem} ({examples}).', {
          n: notice.count, problem: noticeText[notice.code], examples: notice.examples.join('; ') + (notice.count > notice.examples.length ? '; …' : '') })}</li>)}
      </ul>
      <div className="flex flex-wrap gap-3">
        {reload}
        {unsaved && <button type="button" className={secondary} disabled={busy} onClick={() => void discard()}>{t('Descartar esta leitura')}</button>}
      </div>
    </div>
    {/* always in sight, above the menu: it is what the page is for */}
    {pending.length > 0 && <div className="lp-account-save"><button type="button" className={`${primary} w-full shadow-card sm:w-auto`} disabled={busy || conflicting} onClick={() => void confirm(preview)}>
      {busy ? t('Salvando…') : pending.length === 1 ? t('Salvar 1 nota') : t('Salvar {n} notas', { n: pending.length })}</button></div>}
  </>);
}
