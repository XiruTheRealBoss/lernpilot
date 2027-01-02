import { useId, useRef, useState, type ReactNode } from 'react';
import type { GradingResult, GradingRules } from '../../shared/contracts/grading';
import { num } from './engine';
import { display, problemLabels } from './gradeText';
import { isTarget, neededBase, neededGrade, type NeededGrade } from './neededGrade';
import { locale, t } from '../../i18n';

const profileProblems = new Set(['invalid_profile', 'incomplete_profile', 'unknown_category_weight', 'invalid_category_weight_sum']);

export function neededText(result: NeededGrade, exam?: string): string {
  switch (result.status) {
    case 'needed': return result.open > 1 ? t('Precisa de {grade} em cada', { grade: display(result.grade) }) : exam ? t('Precisa de {grade} em “{exam}”', { grade: display(result.grade), exam }) : t('Precisa de {grade}', { grade: display(result.grade) });
    case 'guaranteed': return result.partial ? t('Meta atingida por enquanto') : t('Meta já garantida');
    case 'reached': return t('Meta já atingida');
    case 'impossible': return t('Máximo possível: {grade}', { grade: display(result.bestAverage) });
    case 'missing_assessment': return t('Adicione a próxima prova');
    case 'incomplete': return result.problems.some(problem => profileProblems.has(problem))
      ? t('Complete o perfil de avaliação') : t('Complete os dados da prova');
  }
}

/** Average, own target and needed grade side by side. */
export function GradeTargetRow({ average, target, needed, note, todo }: { average: ReactNode; target?: ReactNode; needed?: ReactNode; note?: string; /** What is still missing, not a result: no pill, which looks like a button. */ todo?: boolean }) {
  return <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
    {average}
    {target}
    {needed && <div aria-live="polite" className="min-h-11 content-center">
      <p className={todo ? 'text-sm' : 'w-fit rounded-full bg-[#ffe6d5] px-3 py-1.5 text-sm font-semibold text-[#7a2e05] dark:bg-[#4d3224] dark:text-[#ffcfae]'}>{needed}</p>
      {note && <p className="text-sm">{note}</p>}
    </div>}
  </div>;
}

const showOnce = (message: HTMLElement | null) => message?.scrollIntoView({ block: 'nearest' }); // the tab bar may cover the line under the field

/** Reports every valid value while typing and again when the student leaves the field or presses Enter. */
export function TargetField({ label = t('Meta'), initial, scale, disabled, onChange, onCommit }: {
  label?: string; initial: number | null; scale: NonNullable<GradingRules['scale']>; disabled?: boolean;
  onChange: (value: number | null) => void; onCommit?: (value: number | null) => void;
}) {
  const id = useId();
  const [text, setText] = useState(initial === null ? '' : initial.toLocaleString(locale(), { useGrouping: false, maximumFractionDigits: 4 }));
  const [invalid, setInvalid] = useState(false);
  const parse = (value: string): number | null | undefined => {
    try {
      const parsed = num(value);
      return parsed === null || isTarget(parsed, scale) ? parsed : undefined;
    } catch { return undefined; }
  };
  const commit = () => {
    const value = parse(text);
    setInvalid(value === undefined);
    if (value !== undefined) onCommit?.(value);
  };
  return <div>
    <label htmlFor={id} className="text-sm">{label}</label>
    <input id={id} inputMode="decimal" autoComplete="off" maxLength={12} disabled={disabled} value={text} placeholder={t('Ex.: 7')}
      aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined}
      className="block min-h-11 w-24 rounded-xl border border-borda bg-fundo px-3 py-2 font-semibold tabular-nums text-texto"
      onChange={event => {
        setText(event.target.value);
        const value = parse(event.target.value);
        // "7," is still being typed; anything else that is no grade is said at once
        setInvalid(value === undefined && !/^\d+[.,]$/.test(event.target.value));
        onChange(value ?? null);
      }}
      onBlur={commit}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit(); } }} />
    {invalid && <p ref={showOnce} id={`${id}-error`} role="alert" className="mt-2 text-sm text-urgente">{t('Digite um número de {min} a {max}.', { min: display(scale.min), max: display(scale.max) })}</p>}
  </div>;
}

/** Keeps the typed target locally, so the needed grade follows every keystroke; saving happens in the Grade Center. */
export function AccountTarget({ data, average, saved, disabled, onSave, onAdd }: {
  data: GradingResult; average: ReactNode; saved: number | null; disabled: boolean;
  onSave: (target: number | null) => Promise<boolean>; onAdd?: () => void;
}) {
  const [target, setTarget] = useState(saved);
  const sent = useRef<number | null | undefined>(saved); // undefined: unknown after a failed save, so the next commit is sent
  const base = neededBase(data);
  if (!base?.rules.scale) return <GradeTargetRow average={average} />;
  const commit = (value: number | null) => {
    if (value === sent.current) return;
    sent.current = value;
    void onSave(value).then(ok => { if (!ok) sent.current = undefined; });
  };
  // A saved target can fall outside the scale after the profile changed.
  const result = target === null || !isTarget(target, base.rules.scale) ? null : neededGrade(base, target);
  const missing = result?.status === 'incomplete'
    ? result.problems.filter(problem => !data.calculation?.problems.includes(problem)).map(problem => problemLabels[problem]).join(' ') : '';
  const open = data.entries.filter(grade => (grade.personal_value ?? grade.value) === null);
  const note = result && 'partial' in result && result.partial ? t('Conta só as provas cadastradas.') : result?.status === 'missing_assessment' ? t('Deixe a nota em branco.') : missing;
  return <GradeTargetRow average={average} note={note} todo={!result || result.status === 'missing_assessment' || result.status === 'incomplete'}
    target={<TargetField initial={saved} scale={base.rules.scale} disabled={disabled} onChange={setTarget} onCommit={commit} />}
    needed={result?.status === 'missing_assessment' && onAdd ? <button type="button" className="min-h-11 font-semibold underline underline-offset-4" disabled={disabled} onClick={onAdd}>{neededText(result)}</button>
      : result ? neededText(result, open.length === 1 ? open[0].label ?? undefined : undefined) : t('Escolha sua meta')} />;
}
