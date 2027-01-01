import type { ComponentProps, RefObject } from 'react';
import { DesignPageHead } from '../../design/DesignUi';
import type { GradeCatalog, GradeRecord, GradeScope, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { CatalogEditor, GradeEditor, ImportedCategories, ImportedGradeEditor, ProfileEditor, card, field, secondary } from './GradeCenterForms';
import { GradeOverviewButton, unofficialNotice } from './GradeOverviewPrint';
import { display, fullDate, problemLabels } from './gradeText';
import { t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import { AccountTarget } from './GradeTarget';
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
  editor: RefObject<HTMLDivElement>;
  entries: GradeEntryView[];
  actions: {
    logout: () => void;
    selectSubject: (id: string) => void;
    selectPeriod: (id: string) => void;
    saveSubject: ComponentProps<typeof CatalogEditor>['onSubject'];
    savePeriod: ComponentProps<typeof CatalogEditor>['onPeriod'];
    saveTarget: (target: number | null) => Promise<boolean>;
    saveProfile: ComponentProps<typeof ProfileEditor>['onSave'];
    createGrade: ComponentProps<typeof GradeEditor>['onCreate'];
    updateGrade: ComponentProps<typeof GradeEditor>['onEdit'];
    assignCategories: ComponentProps<typeof ImportedCategories>['onSave'];
    cancelEdit: () => void;
    editGrade: (id: string) => void;
    requestDelete: (id: string) => void;
    removeGrade: (id: string) => void;
    cancelDelete: () => void;
    refresh: () => void;
  };
}

function Calculation({ data, target, targetError, archived, onTarget }: {
  data: GradingResult; target?: number | null; targetError?: string; archived: boolean; onTarget: (target: number | null) => Promise<boolean>;
}) {
  const result = data.calculation;
  const average = result && <p aria-live="polite" className="min-h-11 content-center font-display text-2xl font-semibold">{result.average === null ? t('Média indisponível')
    : result.state === 'provisional' ? t('Média provisória: {grade}', { grade: display(result.average) }) : t('Média calculada: {grade}', { grade: display(result.average) })}</p>;
  return <section aria-label={t('Resultado da média')} className={card}>
    <h2 className="font-semibold">{t('Média calculada')}</h2>
    {!result ? <p>{t('Salve um perfil para calcular a média.')}</p> : <>
      {target === undefined ? average
        : <AccountTarget data={data} average={average} saved={target} disabled={archived} onSave={onTarget} />}
      {targetError && <p role="alert">{targetError}</p>}
      <p>{t('Peso coberto: {percent}%.', { percent: display(result.includedWeightPercent) })}{' '}{result.state === 'complete' ? t('Resultados disponíveis.') : t('Confira a configuração e as avaliações pendentes.')}</p>
      <ul className="space-y-1">{result.problems.map(problem => <li key={problem}>{problemLabels[problem] ?? problemLabels.invalid_profile}</li>)}</ul>
      <ul className="divide-y divide-borda">{result.parts.map(part => <li key={part.id ?? 'direct'} className="break-words py-2 first:pt-0 last:pb-0">
        {[part.name ?? t('Pesos diretos'), part.percent === null ? t('peso desconhecido') : t('peso {percent}%', { percent: display(part.percent) }),
          t('média {grade}', { grade: display(part.mean) }), t('{n} de {total} avaliadas', { n: part.graded, total: part.entries }),
          part.pending > 0 && t('{n} pendente(s)', { n: part.pending })].filter(Boolean).join(' · ')}
      </li>)}</ul>
    </>}
    <p className="text-sm">{t('Resultado da configuração deste perfil, sem certificação escolar.')}</p>
  </section>;
}

export function GradeCenterView({
  email, catalog, scope, subject, period, archived, busy, error, loadError, revision, scopeKey, data, target, targetError, rules,
  profileId, editedGrade, deleting, editor, entries, actions,
}: GradeCenterViewProps) {
  const uncategorized = rules?.mode === 'categories' && rules.categories.length
    ? entries.filter(entry => entry.adjustable && entry.categoryName === undefined).map(entry => entry.grade) : [];
  const waiting = (!catalog && !error) || Boolean(subject && period && !data && !loadError);
  return <div className="lp-core-pages space-y-5 text-texto">
    <DesignPageHead eyebrow={t('Boletim')} title={t('Minhas notas')} action={
      <button type="button" className={secondary} onClick={actions.logout}>{t('Sair da conta')}</button>
    }>
      <span className="break-words print:hidden">{t('Conta de teste: {email}', { email })}</span>
      {/* Ctrl+P prints this page instead of the sheet: it says the same and leaves the e-mail out. */}
      <strong className="hidden print:block">{unofficialNotice}</strong>
    </DesignPageHead>
    {error && <p role="alert" className={card}>{error}</p>}
    <fieldset className="min-w-0 space-y-4 disabled:opacity-70" disabled={busy}>
      <legend className="sr-only">{t('Gerenciar notas')}</legend>
      {catalog ? <div className="lp-appear space-y-4">
        <div className={card}><div className="grid gap-3 sm:grid-cols-2">
          <label>{t('Disciplina')}<select className={field} value={scope.subjectId} onChange={event => actions.selectSubject(event.target.value)}><option value="">{t('Selecione')}</option>{catalog.subjects.map(row =>
            <option value={row.id} key={row.id}>{row.archived ? t('{name} (arquivada)', { name: subjectName(row.name) }) : subjectName(row.name)}</option>)}</select></label>
          <label>{t('Período')}<select className={field} value={scope.periodId} onChange={event => actions.selectPeriod(event.target.value)}><option value="">{t('Selecione')}</option>{catalog.periods.map(row =>
            <option value={row.id} key={row.id}>{row.archived ? t('{name} (arquivado)', { name: row.name }) : row.name}</option>)}</select></label>
        </div></div>
      </div> : !error && <p role="status" className="lp-loading">{t('Carregando disciplinas e períodos…')}</p>}
      {catalog && (!subject || !period) && <p>{t('Crie ou selecione uma disciplina e um período para começar.')}</p>}
      {subject && period && !data && (loadError
        ? <p role="alert">{loadError}</p> : <p role="status" className="lp-loading">{t('Carregando notas…')}</p>)}
      {data && <div className="lp-appear space-y-4">
        {archived && <p role="status">{t('Seleção arquivada. Restaure a disciplina ou o período para editar.')}</p>}
        <Calculation key={`${scopeKey}/target`} data={data} target={target} targetError={targetError} archived={archived} onTarget={actions.saveTarget} />
        {subject && period && <GradeOverviewButton overview={accountOverview({ subject, period, data, rules, entries })} />}
        {rules && uncategorized.length > 0 && <ImportedCategories key={scopeKey + '/categories'} rules={rules} grades={uncategorized}
          onSave={actions.assignCategories} />}
        <section aria-label={t('Avaliações')} className={card}>
          <h2 className="font-semibold">{t('Avaliações')}</h2>
          {!data.entries.length && <p>{t('Nenhuma avaliação registrada neste período.')}</p>}
          <ul className="space-y-2">
            {entries.map(({ grade, editable, adjustable, categoryName, value, weight, personallyEdited, origin, conflicted }) => {
              return <li key={grade.id} className="space-y-2 rounded-xl border border-borda bg-fundo p-3 sm:p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="min-w-0 break-words font-semibold">{grade.label}</p>
                  <span className="rounded-full border border-borda bg-card px-2.5 py-1 text-xs font-medium text-texto-suave">{origin}</span>
                </div>
                <p className="text-sm text-texto-suave">{fullDate(grade.recorded_on)} · {categoryName ?? t('Sem categoria no perfil atual')}</p>
                <p className="font-semibold tabular-nums">{t('Nota: {grade} · peso individual: {weight}', { grade: value === null ? t('Pendente') : display(value), weight: display(weight) })}</p>
                {weight === null && rules?.missingWeight === 'equal' && value !== null && <p className="text-sm">{t('O perfil usa peso 1 quando falta um peso individual.')}</p>}
                {personallyEdited && <p className="text-sm">{t('Ajuste pessoal. Original: {grade} · peso original: {weight}.', { grade: display(grade.value), weight: display(grade.weight) })}</p>}
                {conflicted && <p className="text-sm">{t('O original mudou depois do ajuste pessoal.')}</p>}
                {adjustable && <button type="button" className={secondary} aria-label={t('Ajustar {title}', { title: grade.label })}
                  onClick={() => actions.editGrade(grade.id)}>{t('Ajustar')}</button>}
                {editable && <div className="flex flex-wrap gap-2">
                  <button type="button" className={secondary} aria-label={t('Editar {title}', { title: grade.label })} onClick={() => actions.editGrade(grade.id)}>{t('Editar')}</button>
                  <button type="button" className={secondary} aria-label={t('Excluir {title}', { title: grade.label })} onClick={() => actions.requestDelete(grade.id)}>{t('Excluir')}</button>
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
        {!archived && <div ref={editor} tabIndex={-1}>
          {editedGrade?.fixture_external_id ? <ImportedGradeEditor key={scopeKey + editedGrade.id} rules={rules} grade={editedGrade}
            onEdit={actions.updateGrade} onCancel={actions.cancelEdit} />
          : <GradeEditor key={scopeKey + (editedGrade?.id ?? '/new')} scope={scope} rules={rules} profileId={profileId} grade={editedGrade}
            onCreate={actions.createGrade} onEdit={actions.updateGrade} onCancel={actions.cancelEdit} />}
        </div>}
        {!archived && <ProfileEditor key={scopeKey} initial={rules} onSave={actions.saveProfile} />}
      </div>}
      {catalog && <CatalogEditor key={`catalog-${revision}`} subject={subject} period={period}
        onSubject={actions.saveSubject} onPeriod={actions.savePeriod} />}
      <button type="button" className={`${secondary}${waiting ? ' lp-loading' : ''}`} onClick={actions.refresh}>{t('Atualizar dados')}</button>
    </fieldset>
  </div>;
}
