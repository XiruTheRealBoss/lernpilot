import { useEffect, useRef, useState } from 'react';
import type { GradeCatalog, GradingResult } from '../../shared/contracts/grading';
import { ApiError, gradingClient, type AccountUser } from '../account/client';
import { CatalogEditor, GradeEditor, ProfileEditor, card, field, primary, secondary } from './GradeCenterForms';

const locale = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const display = (value: number | null) => value === null ? '—' : locale.format(value);
const problemLabels: Record<string, string> = {
  invalid_profile: 'As regras do perfil são inválidas.',
  incomplete_profile: 'Informe o modo, a escala e o arredondamento.',
  unknown_category_weight: 'Informe os pesos das categorias.',
  invalid_category_weight_sum: 'Os pesos das categorias devem somar 100%.',
  unassigned_grade: 'Vincule as avaliações às categorias do perfil atual.',
  unexpected_category: 'No modo direto, edite as avaliações para retirar as categorias.',
  incompatible_scale: 'Confira as escalas das avaliações e do perfil.',
  invalid_item_weight: 'Confira os pesos individuais.',
  unknown_item_weight: 'Informe os pesos individuais ou permita peso 1 no perfil.',
  invalid_grade: 'Confira as notas informadas.',
  duplicate_grade: 'Há avaliações duplicadas.',
};
function Calculation({ data }: { data: GradingResult }) {
  const result = data.calculation;
  return <section aria-label="Resultado da média" className={card} aria-live="polite">
    <h2 className="font-semibold">Média calculada</h2>
    {!result ? <p>Salve um perfil para calcular a média.</p> : <>
      <p className="text-xl font-semibold">{result.average === null ? 'Média indisponível'
        : `${result.state === 'provisional' ? 'Média provisória' : 'Média calculada'}: ${display(result.average)}`}</p>
      <p>Peso coberto: {display(result.includedWeightPercent)}%. {result.state === 'complete' ? 'Resultados disponíveis.' : 'Confira a configuração e as avaliações pendentes.'}</p>
      <ul className="space-y-1">{result.problems.map(problem => <li key={problem}>{problemLabels[problem] ?? problemLabels.invalid_profile}</li>)}</ul>
      <ul className="space-y-1">{result.parts.map(part => <li key={part.id ?? 'direct'} className="break-words">
        {part.name ?? 'Pesos diretos'} · peso {part.percent === null ? 'desconhecido' : display(part.percent) + '%'}
        {' · média '}{display(part.mean)} · {part.graded} de {part.entries} avaliadas
        {part.pending > 0 && ` · ${part.pending} pendente(s)`}
      </li>)}</ul>
    </>}
    <p className="text-sm">Resultado da configuração deste perfil, sem certificação escolar.</p>
  </section>;
}

export function GradeCenter({ user, onError, onLogout }: {
  user: AccountUser; onError: (failure: unknown) => void; onLogout: () => void;
}) {
  const owner = user.id;
  const [catalog, setCatalog] = useState<GradeCatalog | null>(null);
  const [subjectId, setSubjectId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{ key: string; result: GradingResult }>();
  const [loadError, setLoadError] = useState<{ key: string; message: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const running = useRef(false);
  const mounted = useRef(false);
  const editor = useRef<HTMLDivElement>(null);
  const key = `${subjectId}/${periodId}/${revision}`;
  const data = snapshot?.key === key ? snapshot.result : undefined;

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (editing) editor.current?.focus(); }, [editing]);
  useEffect(() => {
    let active = true;
    void gradingClient.catalog(owner).then(value => {
      if (!active) return;
      setCatalog(value);
      setSubjectId(current => current || value.subjects.find(s => !s.archived)?.id || value.subjects[0]?.id || '');
      setPeriodId(current => current || value.periods.find(p => !p.archived)?.id || value.periods[0]?.id || '');
    }).catch((failure: unknown) => {
      if (active) { setError(message(failure)); onError(failure); }
    });
    return () => { active = false; };
  }, [owner, onError, revision]);
  useEffect(() => {
    if (!subjectId || !periodId) return;
    let active = true;
    void gradingClient.scope(owner, { subjectId, periodId }).then(result => {
      if (active) setSnapshot({ key, result });
    }).catch((failure: unknown) => {
      if (active) { setLoadError({ key, message: message(failure) }); onError(failure); }
    });
    return () => { active = false; };
  }, [owner, onError, subjectId, periodId, key]);

  function message(failure: unknown) {
    if (failure instanceof ApiError && failure.code === 'GRADE_CONFLICT') return 'O perfil mudou em outra aba. Atualize a lista antes de editar.';
    return failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.';
  }
  function perform(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError('');
    void work().then(() => {
      if (!mounted.current) return;
      setEditing(undefined); setDeleting(undefined); setRevision(value => value + 1);
    }).catch((failure: unknown) => {
      if (mounted.current) { setError(message(failure)); onError(failure); }
    }).finally(() => {
      running.current = false;
      if (mounted.current) setBusy(false);
    });
  }

  const subject = catalog?.subjects.find(row => row.id === subjectId);
  const period = catalog?.periods.find(row => row.id === periodId);
  const archived = Boolean(subject?.archived || period?.archived);
  const scope = { subjectId, periodId };
  const manual = data?.profiles.find(row => row.origin === 'manual');
  const currentProfile = data?.profiles.find(row => row.id === data.calculation?.profileId);
  const rules = currentProfile?.rules ?? null;
  const editedGrade = data?.entries.find(grade => grade.id === editing);

  return <div className="mx-auto max-w-4xl space-y-4 text-texto">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><h1 className="text-2xl font-semibold">Minhas notas</h1>
        <p className="break-words text-sm">Conta de teste: {user.email}</p></div>
      <button type="button" className={secondary} onClick={onLogout}>Sair</button>
    </header>
    {error && <p role="alert" className={card}>{error}</p>}
    <fieldset className="min-w-0 space-y-4 disabled:opacity-70" disabled={busy}>
      <legend className="sr-only">Gerenciar notas</legend>
      {catalog ? <>
        <div className={card + ' grid gap-3 sm:grid-cols-2'}>
          <label>Disciplina<select className={field} value={subjectId} onChange={event => {
            setEditing(undefined); setDeleting(undefined); setSubjectId(event.target.value);
          }}><option value="">Selecione</option>{catalog.subjects.map(row =>
            <option value={row.id} key={row.id}>{row.name}{row.archived ? ' (arquivada)' : ''}</option>)}</select></label>
          <label>Período<select className={field} value={periodId} onChange={event => {
            setEditing(undefined); setDeleting(undefined); setPeriodId(event.target.value);
          }}><option value="">Selecione</option>{catalog.periods.map(row =>
            <option value={row.id} key={row.id}>{row.name}{row.archived ? ' (arquivado)' : ''}</option>)}</select></label>
        </div>
        <CatalogEditor key={revision} subject={subject} period={period}
          onSubject={(input, id) => perform(async () => { const saved = await gradingClient.subject(owner, input, id); if (mounted.current) setSubjectId(saved.id); })}
          onPeriod={(input, id) => perform(async () => { const saved = await gradingClient.period(owner, input, id); if (mounted.current) setPeriodId(saved.id); })} />
      </> : !error && <p role="status">Carregando disciplinas e períodos…</p>}
      {catalog && (!subject || !period) && <p>Crie ou selecione uma disciplina e um período para começar.</p>}
      {subject && period && !data && (loadError?.key === key
        ? <p role="alert">{loadError.message}</p> : <p role="status">Carregando notas…</p>)}
      {data && <>
        {archived && <p role="status">Seleção arquivada. Restaure a disciplina ou o período para editar.</p>}
        <Calculation data={data} />
        {!archived && <ProfileEditor key={key} initial={rules} onSave={newRules =>
          perform(async () => { await gradingClient.profile(owner, { ...scope, rules: newRules, basedOn: manual?.id ?? null }); })} />}
        {!archived && <div ref={editor} tabIndex={-1}>
          <GradeEditor key={key + (editedGrade?.id ?? '/new')} scope={scope} rules={rules} profileId={currentProfile?.id ?? null} grade={editedGrade}
            onCreate={input => perform(async () => { await gradingClient.create(owner, input); })}
            onEdit={(id, input) => perform(async () => { await gradingClient.edit(owner, id, input); })}
            onCancel={() => setEditing(undefined)} />
        </div>}
        <section aria-label="Avaliações" className={card}>
          <h2 className="font-semibold">Avaliações</h2>
          {!data.entries.length && <p>Nenhuma avaliação registrada neste período.</p>}
          <ul className="space-y-2">
            {data.entries.map(grade => {
              const editable = !archived && grade.source === 'manual' && grade.fixture_external_id === null;
              const category = rules?.categories.find(row => row.id === grade.category_id);
              const value = grade.personal_value ?? grade.value;
              const weight = grade.personal_weight ?? grade.weight;
              const personallyEdited = grade.personal_value !== null || grade.personal_weight !== null;
              const origin = grade.fixture_external_id ? 'Importação fictícia' : grade.source === 'manual' ? 'Registro manual' : 'Outro registro';
              return <li key={grade.id} className="space-y-2 rounded-lg border border-borda p-3">
                <p className="break-words font-semibold">{grade.label}</p>
                <p className="text-sm">{grade.recorded_on} · {category?.name ?? 'Sem categoria no perfil atual'} · {origin}</p>
                <p>Nota: {value === null ? 'Pendente' : display(value)} · peso individual: {display(weight)}</p>
                {weight === null && rules?.missingWeight === 'equal' && value !== null && <p className="text-sm">O perfil usa peso 1 quando falta um peso individual.</p>}
                {personallyEdited && <p className="text-sm">Ajuste pessoal. Original: {display(grade.value)} · peso original: {display(grade.weight)}.</p>}
                {data.conflictedGradeIds.includes(grade.id) && <p className="text-sm">O original mudou depois do ajuste pessoal.</p>}
                {editable && <div className="flex flex-wrap gap-2">
                  <button type="button" className={secondary} aria-label={`Editar ${grade.label}`} onClick={() => { setEditing(grade.id); setDeleting(undefined); }}>Editar</button>
                  <button type="button" className={secondary} aria-label={`Excluir ${grade.label}`} onClick={() => setDeleting(grade.id)}>Excluir</button>
                </div>}
                {deleting === grade.id && <div className="space-y-2">
                  <p role="status">Excluir esta avaliação e seu vínculo com o histórico de aprendizagem?</p>
                  <button type="button" className={secondary} onClick={() => perform(async () => { await gradingClient.remove(owner, grade.id); })}>Confirmar exclusão</button>
                  {' '}<button type="button" className={secondary} onClick={() => setDeleting(undefined)}>Cancelar exclusão</button>
                </div>}
              </li>;
            })}
          </ul>
        </section>
      </>}
      <button type="button" className={primary} onClick={() => { setError(''); setRevision(value => value + 1); }}>Atualizar dados</button>
    </fieldset>
  </div>;
}
