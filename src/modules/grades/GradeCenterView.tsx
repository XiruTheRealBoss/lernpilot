import type { ComponentProps, RefObject } from 'react';
import { DesignPageHead } from '../../design/DesignUi';
import type { GradeCatalog, GradeRecord, GradeScope, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { CatalogEditor, GradeEditor, ProfileEditor, card, field, primary, secondary } from './GradeCenterForms';

interface GradeEntryView {
  grade: GradeRecord;
  editable: boolean;
  categoryName?: string;
  value: number | null;
  weight: number | null;
  personallyEdited: boolean;
  origin: string;
  conflicted: boolean;
}

export interface GradeCenterViewProps {
  email: string;
  catalog: GradeCatalog | null;
  scope: GradeScope;
  subject?: GradeCatalog['subjects'][number];
  period?: GradeCatalog['periods'][number];
  archived: boolean;
  busy: boolean;
  error: string;
  loadError?: string;
  revision: number;
  scopeKey: string;
  data?: GradingResult;
  rules: GradingRules | null;
  profileId: string | null;
  editedGrade?: GradeRecord;
  deleting?: string;
  editor: RefObject<HTMLDivElement>;
  entries: GradeEntryView[];
  actions: {
    logout: () => void;
    selectSubject: (id: string) => void;
    selectPeriod: (id: string) => void;
    saveSubject: ComponentProps<typeof CatalogEditor>['onSubject'];
    savePeriod: ComponentProps<typeof CatalogEditor>['onPeriod'];
    saveProfile: ComponentProps<typeof ProfileEditor>['onSave'];
    createGrade: ComponentProps<typeof GradeEditor>['onCreate'];
    updateGrade: ComponentProps<typeof GradeEditor>['onEdit'];
    cancelEdit: () => void;
    editGrade: (id: string) => void;
    requestDelete: (id: string) => void;
    removeGrade: (id: string) => void;
    cancelDelete: () => void;
    refresh: () => void;
  };
}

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
      <p className="font-display text-2xl font-semibold tabular-nums">{result.average === null ? 'Média indisponível'
        : `${result.state === 'provisional' ? 'Média provisória' : 'Média calculada'}: ${display(result.average)}`}</p>
      <p>Peso coberto: {display(result.includedWeightPercent)}%. {result.state === 'complete' ? 'Resultados disponíveis.' : 'Confira a configuração e as avaliações pendentes.'}</p>
      <ul className="space-y-1">{result.problems.map(problem => <li key={problem}>{problemLabels[problem] ?? problemLabels.invalid_profile}</li>)}</ul>
      <ul className="divide-y divide-borda">{result.parts.map(part => <li key={part.id ?? 'direct'} className="break-words py-2 first:pt-0 last:pb-0">
        {part.name ?? 'Pesos diretos'} · peso {part.percent === null ? 'desconhecido' : display(part.percent) + '%'}
        {' · média '}{display(part.mean)} · {part.graded} de {part.entries} avaliadas
        {part.pending > 0 && ` · ${part.pending} pendente(s)`}
      </li>)}</ul>
    </>}
    <p className="text-sm">Resultado da configuração deste perfil, sem certificação escolar.</p>
  </section>;
}

export function GradeCenterView({
  email, catalog, scope, subject, period, archived, busy, error, loadError, revision, scopeKey, data, rules,
  profileId, editedGrade, deleting, editor, entries, actions,
}: GradeCenterViewProps) {
  return <div className="lp-core-pages mx-auto max-w-5xl space-y-5 text-texto">
    <DesignPageHead eyebrow="Boletim" title="Minhas notas" action={
      <button type="button" className={secondary} onClick={actions.logout}>Sair</button>
    }>
      <span className="break-words">Conta de teste: {email}</span>
    </DesignPageHead>
    {error && <p role="alert" className={card}>{error}</p>}
    <fieldset className="min-w-0 space-y-4 disabled:opacity-70" disabled={busy}>
      <legend className="sr-only">Gerenciar notas</legend>
      {catalog ? <>
        <div className={card + ' grid gap-3 sm:grid-cols-2'}>
          <label>Disciplina<select className={field} value={scope.subjectId} onChange={event => actions.selectSubject(event.target.value)}><option value="">Selecione</option>{catalog.subjects.map(row =>
            <option value={row.id} key={row.id}>{row.name}{row.archived ? ' (arquivada)' : ''}</option>)}</select></label>
          <label>Período<select className={field} value={scope.periodId} onChange={event => actions.selectPeriod(event.target.value)}><option value="">Selecione</option>{catalog.periods.map(row =>
            <option value={row.id} key={row.id}>{row.name}{row.archived ? ' (arquivado)' : ''}</option>)}</select></label>
        </div>
        <CatalogEditor key={revision} subject={subject} period={period}
          onSubject={actions.saveSubject} onPeriod={actions.savePeriod} />
      </> : !error && <p role="status">Carregando disciplinas e períodos…</p>}
      {catalog && (!subject || !period) && <p>Crie ou selecione uma disciplina e um período para começar.</p>}
      {subject && period && !data && (loadError
        ? <p role="alert">{loadError}</p> : <p role="status">Carregando notas…</p>)}
      {data && <>
        {archived && <p role="status">Seleção arquivada. Restaure a disciplina ou o período para editar.</p>}
        <Calculation data={data} />
        {!archived && <ProfileEditor key={scopeKey} initial={rules} onSave={actions.saveProfile} />}
        {!archived && <div ref={editor} tabIndex={-1}>
          <GradeEditor key={scopeKey + (editedGrade?.id ?? '/new')} scope={scope} rules={rules} profileId={profileId} grade={editedGrade}
            onCreate={actions.createGrade} onEdit={actions.updateGrade} onCancel={actions.cancelEdit} />
        </div>}
        <section aria-label="Avaliações" className={card}>
          <h2 className="font-semibold">Avaliações</h2>
          {!data.entries.length && <p>Nenhuma avaliação registrada neste período.</p>}
          <ul className="space-y-2">
            {entries.map(({ grade, editable, categoryName, value, weight, personallyEdited, origin, conflicted }) => {
              return <li key={grade.id} className="space-y-2 rounded-xl border border-borda bg-fundo p-3 sm:p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="min-w-0 break-words font-semibold">{grade.label}</p>
                  <span className="rounded-full border border-borda bg-card px-2.5 py-1 text-xs font-medium text-texto-suave">{origin}</span>
                </div>
                <p className="text-sm text-texto-suave">{grade.recorded_on} · {categoryName ?? 'Sem categoria no perfil atual'}</p>
                <p className="font-semibold tabular-nums">Nota: {value === null ? 'Pendente' : display(value)} · peso individual: {display(weight)}</p>
                {weight === null && rules?.missingWeight === 'equal' && value !== null && <p className="text-sm">O perfil usa peso 1 quando falta um peso individual.</p>}
                {personallyEdited && <p className="text-sm">Ajuste pessoal. Original: {display(grade.value)} · peso original: {display(grade.weight)}.</p>}
                {conflicted && <p className="text-sm">O original mudou depois do ajuste pessoal.</p>}
                {editable && <div className="flex flex-wrap gap-2">
                  <button type="button" className={secondary} aria-label={`Editar ${grade.label}`} onClick={() => actions.editGrade(grade.id)}>Editar</button>
                  <button type="button" className={secondary} aria-label={`Excluir ${grade.label}`} onClick={() => actions.requestDelete(grade.id)}>Excluir</button>
                </div>}
                {deleting === grade.id && <div className="space-y-2">
                  <p role="status">Excluir esta avaliação e seu vínculo com o histórico de aprendizagem?</p>
                  <button type="button" className={secondary} onClick={() => actions.removeGrade(grade.id)}>Confirmar exclusão</button>
                  {' '}<button type="button" className={secondary} onClick={actions.cancelDelete}>Cancelar exclusão</button>
                </div>}
              </li>;
            })}
          </ul>
        </section>
      </>}
      <button type="button" className={primary} onClick={actions.refresh}>Atualizar dados</button>
    </fieldset>
  </div>;
}
