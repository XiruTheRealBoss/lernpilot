import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, portalClient, type AccountUser } from '../account/client';
import type { PortalNotice, PortalPreview, PortalPreviewGrade } from '../../shared/contracts/portal-import';
import { DesignPageHead } from '../../design/DesignUi';
import { card, field, primary, secondary } from './GradeCenterForms';
import { LyceumConnect } from './LyceumConnect';
import { display } from './gradeText';

type Scope = PortalPreview['subjects'][number];
type Choices = Record<string, string>;
const CREATE = 'create';
const SKIP = 'skip';

const noticeText: Record<PortalNotice['code'], string> = {
  invalid_grade: 'sem uma nota em número; não entraram',
  unknown_period: 'de um semestre desconhecido; não entraram',
  invalid_code: 'com um código que não pode ser usado; não entraram',
  duplicate: 'repetidas; só a primeira entrou',
  out_of_scale: 'fora da escala; não entraram',
  no_date: 'sem data no portal; usamos o último dia do período',
};
const blockedText: Record<NonNullable<PortalPreviewGrade['reason']>, string> = {
  no_scale: 'O portal não informou a escala desta nota.',
  archived: 'A disciplina ou o período está arquivado. Restaure no Boletim para importar.',
  moved: 'O portal mudou a disciplina ou o período desta nota. A nota salva continua como está.',
  personal_out_of_scale: 'Seu ajuste não cabe na nova escala. Altere ou retire o ajuste antes.',
};
const date = (value: string) => value.split('-').reverse().join('/');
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
    {open.map(row => <label key={row.externalId} className="block space-y-1"><span className="break-words">{row.name} (portal)</span>
      <select className={field} value={choices[row.externalId]} onChange={event => onChange({ ...choices, [row.externalId]: event.target.value })}>
        <option value={CREATE}>Criar “{row.name}”</option>
        {own.filter(item => !item.archived && !connected.has(item.id)).map(item => <option key={item.id} value={item.id}>Usar a minha: {item.name}</option>)}
        <option value={SKIP}>Não importar agora</option>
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
        <p className="break-words font-semibold">{row.label}{row.kind === 'official_total' && !/oficial/i.test(row.label) ? ' (média oficial)' : ''}</p>
        <p className="text-sm text-texto-suave [overflow-wrap:anywhere]">{names.get(row.subject)} · {names.get(row.period)} · {date(row.recordedOn)}</p>
        <p className="tabular-nums">{previous && previous.value !== row.value
          ? <>Portal: antes {display(previous.value)}, agora <strong>{display(row.value)}</strong></>
          : <>Nota: <strong>{display(row.value)}</strong></>}{row.scale ? ` (escala de ${display(row.scale.min)} a ${display(row.scale.max)})` : ''}</p>
        {previous && row.status !== 'unchanged' && previous.value === row.value && <p className="text-sm">A nota é a mesma. Mudaram os dados da avaliação.</p>}
        {adjusted && <p className="text-sm">Seu ajuste fica como está: {row.personalValue !== null && `nota ${display(row.personalValue)}`}
          {row.personalValue !== null && row.personalWeight !== null && ', '}{row.personalWeight !== null && `peso ${display(row.personalWeight)}`}.</p>}
        {row.reason && <p className="text-sm">{blockedText[row.reason]}</p>}
      </li>;
    })}</ul>
  </section>;
}

/** Preview of a delivered portal reading. Nothing is saved before the student confirms. */
export function PortalImportPage({ user, onError, onLogout }: {
  user: AccountUser; onError: (failure: unknown) => void; onLogout: () => void;
}) {
  const owner = user.id;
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
      setSubjects(defaults(result?.subjects ?? [])); setPeriods(defaults(result?.periods ?? []));
    }).catch((failure: unknown) => { if (active) { setPreview(undefined); setFailed(true); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError, attempt]);

  const received = useCallback(() => { setMessage(undefined); setAttempt(value => value + 1); }, []);

  async function confirm(current: PortalPreview) {
    if (busy) return;
    setBusy(true); setMessage(undefined);
    try {
      const { created, updated } = await portalClient.confirm(owner, { revision: current.revision, subjects: toInput(subjects), periods: toInput(periods) });
      setMessage({ text: `Importação concluída: ${created} nova(s) e ${updated} atualizada(s).`, saved: true });
      setAttempt(value => value + 1);
    } catch (failure) {
      const changed = failure instanceof ApiError && failure.code === 'PORTAL_CHANGED';
      setMessage({ error: true, text: changed ? 'Os dados mudaram desde esta prévia. Nada foi salvo. Confira a prévia nova.'
        : 'Não foi possível confirmar a importação. Atualize a prévia antes de tentar de novo.' });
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
      setMessage({ text: 'A leitura foi descartada. Nada foi salvo no Boletim.' });
    } catch (failure) {
      setMessage({ error: true, text: 'Não foi possível descartar a leitura. Tente de novo.' });
      onError(failure);
    } finally { setBusy(false); }
  }

  const frame = (content: ReactNode) => <section className="mx-auto w-full max-w-3xl space-y-6" aria-label="Importar notas">
    <DesignPageHead title="Importar notas" action={<button type="button" className={secondary} onClick={onLogout}>Sair</button>}>
      Confira as notas do portal antes de salvar na conta <strong className="break-all">{user.email}</strong>.{preview?.fictional && ' Estes dados são fictícios.'}
    </DesignPageHead>
    <LyceumConnect key={discarded} owner={owner} offerDates={Boolean(preview?.notices.some(notice => notice.code === 'no_date'))} onDone={received} onError={onError} />
    {message && <div role={message.error ? 'alert' : 'status'} className={card}><p>{message.text}</p>
      {message.saved && <p><a className="underline" href="/account/grades">Ver no Boletim</a></p>}</div>}
    {preview === undefined ? content : <div className="lp-appear space-y-6">{content}</div>}
  </section>;
  const reload = <button type="button" className={secondary} disabled={busy} onClick={received}>Atualizar prévia</button>;

  if (failed) return frame(<><p role="alert">Não foi possível carregar a prévia.</p>{reload}</>);
  if (preview === undefined) return frame(<p role="status" className="lp-loading">Carregando…</p>);
  if (preview === null) return frame(<div className={card}>
    <p>Não há notas do portal para conferir.</p>
    <p className="text-sm text-texto-suave">Quando o Lyceum estiver conectado, as notas aparecem aqui para você conferir antes de salvar.</p>
    {reload}
  </div>);

  const names = new Map([...preview.subjects, ...preview.periods].map(row => [row.externalId, row.name]));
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
      <legend className="sr-only">Para onde vão as notas</legend>
      <h2 className="font-semibold">Para onde vão as notas</h2>
      <p className="text-sm text-texto-suave">Você escolhe uma vez. Nas próximas importações, a ligação já fica feita.</p>
      <Matching legend="Disciplinas" rows={preview.subjects} own={preview.catalog.subjects} choices={subjects} onChange={setSubjects} />
      <Matching legend="Períodos" rows={preview.periods} own={preview.catalog.periods} choices={periods} onChange={setPeriods} />
      {conflicting && <p role="alert">Cada disciplina e cada período seu só pode receber uma entrada do portal.</p>}
    </fieldset>}
    <GradeList title="Conflitos" hint="O portal mudou notas que você ajustou. Guardamos a nova nota original e mantemos o seu ajuste." rows={group('conflict')} names={names} />
    <GradeList title="Notas novas" rows={group('new')} names={names} />
    <GradeList title="Notas alteradas" rows={group('changed')} names={names} />
    <GradeList title="Não podem ser importadas" rows={group('blocked')} names={names} />
    <div className={card}>
      {!pending.length && <p>Nada novo para salvar.</p>}
      <ul className="space-y-1 text-sm text-texto-suave">
        {group('unchanged').length > 0 && <li>{group('unchanged').length} nota(s) sem mudança.</li>}
        {skippedCount > 0 && <li>{skippedCount} nota(s) deixada(s) de fora por sua escolha.</li>}
        {preview.missing > 0 && <li>{preview.missing} nota(s) salva(s) antes não vieram desta vez. Elas continuam no Boletim.</li>}
        {preview.notices.map(notice => <li key={notice.code} className="break-words">{notice.count} avaliação(ões) {noticeText[notice.code]} ({notice.examples.join('; ')}{notice.count > notice.examples.length ? '; …' : ''}).</li>)}
      </ul>
      <div className="flex flex-wrap gap-3">
        {pending.length > 0 && <button type="button" className={primary} disabled={busy || conflicting} onClick={() => void confirm(preview)}>
          {busy ? 'Salvando…' : `Salvar ${pending.length} nota(s)`}</button>}
        {reload}
        {unsaved && <button type="button" className={secondary} disabled={busy} onClick={() => void discard()}>Descartar esta leitura</button>}
      </div>
    </div>
  </>);
}
