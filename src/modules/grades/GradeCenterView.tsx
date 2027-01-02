import type { ComponentProps, RefObject } from 'react';
import { DesignPageHead } from '../../design/DesignUi';
import type { GradeCatalog, GradeRecord, GradeScope, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { CatalogEditor, GradeEditor, type GradeDraft, type ProfileDraft, ImportedCategories, ImportedGradeEditor, ProfileEditor, card, field, quiet, secondary } from './GradeCenterForms';
import { GradeOverviewButton, unofficialNotice } from './GradeOverviewPrint';
import { display, fullDate, problemLabels } from './gradeText';
import { t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import { AccountTarget } from './GradeTarget';
import { PeriodTabs } from './PeriodTabs';
import { accountOverview } from './overview';

interface GradeEntryView {
  grade: GradeRecord;
  editable: boolean;
  /** Imported assessment: the student may add own values and a category, never change the original. */
  adjustable: boolean;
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
  /** A grade was just saved. */
  saved?: boolean;
  loadError?: string;
  revision: number;
  scopeKey: string;
  data?: GradingResult;
  /** undefined while loading; null when the student has not chosen one. */
  target?: number | null;
  targetError?: string;
  rules: GradingRules | null;
  profileId: string | null;
  editedGrade?: GradeRecord;
  deleting?: string;
  draft?: GradeDraft;
  profileDraft?: ProfileDraft;
  catalogDrafts?: ComponentProps<typeof CatalogEditor>['drafts'];
  editor: RefObject<HTMLDivElement>;
  entries: GradeEntryView[];
  actions: {
    selectSubject: (id: string) => void;
    selectPeriod: (id: string) => void;
    saveSubject: ComponentProps<typeof CatalogEditor>['onSubject'];
    savePeriod: ComponentProps<typeof CatalogEditor>['onPeriod'];
    saveTarget: (target: number | null) => Promise<boolean>;
    saveProfile: ComponentProps<typeof ProfileEditor>['onSave'];
    createGrade: ComponentProps<typeof GradeEditor>['onCreate'];
    updateGrade: ComponentProps<typeof GradeEditor>['onEdit'];
    assignCategories: ComponentProps<typeof ImportedCategories>['onSave'];
    keepProfile?: ComponentProps<typeof ProfileEditor>['onDraft'];
    keepDraft?: ComponentProps<typeof GradeEditor>['onDraft'];
    cancelEdit: () => void;
    editGrade: (id: string) => void;
    requestDelete: (id: string) => void;
    removeGrade: (id: string) => void;
    cancelDelete: () => void;
    refresh: () => void;
  };
}

function Calculation({ data, target, targetError, archived, onTarget, onAdd }: {
  data: GradingResult; target?: number | null; targetError?: string; archived: boolean; onTarget: (target: number | null) => Promise<boolean>; onAdd: () => void;
}) {
  const result = data.calculation;
  const average = result && <p aria-live="polite" className="min-h-11 content-center font-display text-3xl font-semibold">{result.average === null ? t('Média indisponível')
    : result.state === 'provisional' ? t('Média provisória: {grade}', { grade: display(result.average) }) : t('Média calculada: {grade}', { grade: display(result.average) })}</p>;
  return <section aria-label={t('Resultado da média')} className={card}>
    <h2 className="sr-only">{t('Média calculada')}</h2>
    {!result ? <p>{t('Salve um perfil para calcular a média.')}</p> : <>
      {target === undefined ? average
        : <AccountTarget data={data} average={average} saved={target} disabled={archived} onSave={onTarget} onAdd={archived ? undefined : onAdd} />}
      {targetError && <p role="alert">{targetError}</p>}
      <ul className="space-y-1">{result.problems.map(problem => <li key={problem}>{problemLabels[problem] ?? problemLabels.invalid_profile}</li>)}</ul>
      <details className="text-sm">
      <summary className="min-h-11 cursor-pointer content-center">{t('Como esta média é calculada')}</summary>
      <p>{t('Peso coberto: {percent}%.', { percent: display(result.includedWeightPercent) })}</p>
      <ul className="divide-y divide-borda">{result.parts.map(part => <li key={part.id ?? 'direct'} className="break-words py-2 first:pt-0 last:pb-0">
        {[part.name ?? t('Pesos diretos'), part.percent === null ? t('peso desconhecido') : t('peso {percent}%', { percent: display(part.percent) }),
          t('média {grade}', { grade: display(part.mean) }), t('{n} de {total} avaliadas', { n: part.graded, total: part.entries }),
          part.pending > 0 && t('{n} pendente(s)', { n: part.pending })].filter(Boolean).join(' · ')}
      </li>)}</ul>
      </details>
    </>}
    <p className="text-sm text-texto-suave">{t('Calculada aqui com os seus pesos. Não é a média oficial da escola.')}</p>
  </section>;
}

export function GradeCenterView({
  email, catalog, scope, subject, period, archived, busy, error, saved, loadError, revision, scopeKey, data, target, targetError, rules,
  profileId, editedGrade, draft, profileDraft, catalogDrafts, deleting, editor, entries, actions,
}: GradeCenterViewProps) {
  const uncategorized = rules?.mode === 'categories' && rules.categories.length
    ? entries.filter(entry => entry.adjustable && entry.categoryName === undefined).map(entry => entry.grade) : [];
  const waiting = (!catalog && !error) || Boolean(subject && period && !data && !loadError);
  return <div className="lp-core-pages space-y-5 text-texto">
    <DesignPageHead eyebrow={t('Boletim')} title={t('Minhas notas')}>
      <span className="break-words print:hidden">{t('Conta de teste: {email}', { email })}</span>
      {/* Ctrl+P prints this page instead of the sheet: it says the same and leaves the e-mail out. */}
      <strong className="hidden print:block">{unofficialNotice}</strong>
    </DesignPageHead>
    {error && <p role="alert" className={card}>{error}</p>}
    <fieldset className="min-w-0 space-y-4 disabled:opacity-70" disabled={busy}>
      <legend className="sr-only">{t('Gerenciar notas')}</legend>
      {catalog ? <div className="lp-appear space-y-4">
        <label className="block max-w-md">{t('Matéria')}<select className={`${field} w-full`} value={scope.subjectId} onChange={event => actions.selectSubject(event.target.value)}><option value="">{t('Selecione')}</option>{catalog.subjects.map(row =>
          <option value={row.id} key={row.id}>{row.archived ? t('{name} (arquivada)', { name: subjectName(row.name) }) : subjectName(row.name)}</option>)}</select></label>
        <PeriodTabs label={t('Período')} value={scope.periodId} onChange={actions.selectPeriod}
          options={catalog.periods.map(row => ({ id: row.id, label: row.archived ? t('{name} (arquivado)', { name: row.name }) : row.name }))} />
      </div> : !error && <p role="status" className="lp-loading">{t('Carregando matérias e períodos…')}</p>}
      {catalog && (!subject || !period) && <p>{subject ? t('Crie ou selecione um período para começar.') : period ? t('Crie ou selecione uma matéria para começar.')
        : t('Crie ou selecione uma matéria e um período para começar.')}</p>}
      {subject && period && !data && (loadError
        ? <p role="alert">{loadError}</p> : <p role="status" className="lp-loading">{t('Carregando notas…')}</p>)}
      {data && <div className="lp-appear space-y-4">
        {archived && <p role="status">{t('Seleção arquivada. Restaure a matéria ou o período para editar.')}</p>}
        <Calculation key={`${scopeKey}/target`} data={data} target={target} targetError={targetError} archived={archived} onTarget={actions.saveTarget}
          onAdd={() => { const form = editor.current?.querySelector('details'); if (form) { form.open = true; form.querySelector('input')?.focus(); } }} />
        {rules && uncategorized.length > 0 && <ImportedCategories key={scopeKey + '/categories'} rules={rules} grades={uncategorized}
          onSave={actions.assignCategories} />}
        <section aria-label={t('Avaliações')} className={card}>
          <h2 className="font-semibold">{t('Avaliações')}</h2>
          {!data.entries.length && <p>{t('Nenhuma avaliação registrada neste período.')}</p>}
          <ul className="divide-y divide-borda">
            {entries.map(({ grade, editable, adjustable, categoryName, value, weight, personallyEdited, origin, conflicted }) => {
              return <li key={grade.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-0.5">
                    <p className="break-words font-semibold">{grade.label}</p>
                    <p className="text-sm text-texto-suave">{[fullDate(grade.recorded_on), categoryName ?? t('Sem categoria'),
                      weight !== null && t('peso {weight}', { weight: display(weight) }), origin].filter(Boolean).join(' · ')}</p>
                    {personallyEdited && <p className="text-sm">{grade.weight === null ? t('Você ajustou. Nota original: {grade}.', { grade: display(grade.value) })
                      : t('Ajuste pessoal. Original: {grade} · peso original: {weight}.', { grade: display(grade.value), weight: display(grade.weight) })}</p>}
                    {conflicted && <p className="text-sm">{t('O original mudou depois do ajuste pessoal.')}</p>}
                  </div>
                  <p className={`shrink-0 ${value === null ? 'text-sm text-texto-suave' : 'font-display text-xl font-semibold'}`}>{value === null ? t('Sem nota') : display(value)}</p>
                </div>
                {(adjustable || editable) && <div className="flex flex-wrap gap-4">
                  <button type="button" className={quiet} aria-label={adjustable ? t('Ajustar {title}', { title: grade.label }) : t('Editar {title}', { title: grade.label })}
                    onClick={() => actions.editGrade(grade.id)}>{adjustable ? t('Ajustar') : t('Editar')}</button>
                  {editable && <button type="button" className={quiet} aria-label={t('Excluir {title}', { title: grade.label })} onClick={() => actions.requestDelete(grade.id)}>{t('Excluir')}</button>}
                </div>}
                {deleting === grade.id && <div className="space-y-2">
                  <p role="status">{t('Excluir esta avaliação e seu vínculo com o histórico de aprendizagem?')}</p>
                  <button type="button" className={secondary} onClick={() => actions.removeGrade(grade.id)}>{t('Confirmar exclusão')}</button>
                  {' '}<button type="button" className={secondary} onClick={actions.cancelDelete}>{t('Cancelar exclusão')}</button>
                </div>}
              </li>;
            })}
          </ul>
        </section>
        {!archived && <div ref={editor} tabIndex={-1} className="space-y-2">
          <p role="status" className="font-semibold empty:hidden">{saved && !busy && (data.calculation && data.calculation.average !== null
            ? t('Nota salva. Média: {grade}.', { grade: display(data.calculation.average) }) : t('Nota salva.'))}</p>
          {editedGrade?.fixture_external_id ? <ImportedGradeEditor key={scopeKey + editedGrade.id} rules={rules} grade={editedGrade}
            draft={draft} onDraft={actions.keepDraft} onEdit={actions.updateGrade} onCancel={actions.cancelEdit} />
          : <GradeEditor key={scopeKey + (editedGrade?.id ?? '/new')} scope={scope} rules={rules} profileId={profileId} grade={editedGrade}
            draft={draft} onDraft={actions.keepDraft} onCreate={actions.createGrade} onEdit={actions.updateGrade} onCancel={actions.cancelEdit} />}
        </div>}
        {subject && period && <GradeOverviewButton overview={accountOverview({ subject, period, data, rules, entries })} />}
      </div>}
      {catalog && <h2 className="pt-4 text-lg font-semibold">{t('Ajustes do boletim')}</h2>}
      {data && !archived && <ProfileEditor key={scopeKey} initial={rules} draft={profileDraft} onDraft={actions.keepProfile} onSave={actions.saveProfile} />}
      {catalog && <CatalogEditor key={`catalog-${revision}`} subject={subject} period={period} drafts={catalogDrafts}
        onSubject={actions.saveSubject} onPeriod={actions.savePeriod} />}
      <button type="button" className={`${secondary}${waiting ? ' lp-loading' : ''}`} onClick={actions.refresh}>{t('Atualizar dados')}</button>
    </fieldset>
  </div>;
}
