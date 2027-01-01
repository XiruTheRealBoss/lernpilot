import { useRef, useState, type FormEvent } from 'react';
import { display, fullDate } from './gradeText';
import { t } from '../../i18n';
import { gradeOverride, gradingRules, newGrade, periodEdit, periodInput, subjectEdit, subjectInput,
  type EditGrade, type GradeCatalog, type GradeRecord, type GradeScope, type GradingRules, type NewGrade,
  type PeriodEdit, type PeriodInput, type SubjectEdit, type SubjectInput } from '../../shared/contracts/grading';

export const card = 'space-y-3 rounded-card border border-borda bg-card p-4 shadow-card sm:p-5';
export const field = 'block min-h-11 w-full min-w-0 rounded-xl border border-borda bg-fundo px-3 py-2 text-texto';
export const primary = 'lp-design-primary min-h-11 rounded-xl px-4 py-2 font-semibold';
export const secondary = 'min-h-11 rounded-xl border border-borda px-3 py-2 text-primaria disabled:opacity-50';
/** Small action inside a list. */
export const quiet = 'min-h-11 text-sm font-semibold text-primaria underline underline-offset-4 disabled:opacity-50';
/** Forms that are used once stay closed below the average. */
const summary = 'min-h-11 cursor-pointer content-center font-semibold';
const grid = 'grid gap-3 sm:grid-cols-2';
const text = (data: FormData, key: string) => String(data.get(key) ?? '').trim();
const number = (data: FormData, key: string) => {
  const value = text(data, key);
  return value === '' ? null : Number(value);
};
const formData = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return new FormData(event.currentTarget);
};

type Subject = GradeCatalog['subjects'][number];
type Period = GradeCatalog['periods'][number];

/** The fields of a form as typed so far, kept while the page is away. */
export type GradeDraft = Partial<Record<string, string>>;
export type ProfileDraft = { fields: GradeDraft; categories: GradingRules['categories'] };
const typedIn = (form: HTMLFormElement): GradeDraft => Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value)]));

/** What the form of the rules shows before the student changes anything. */
export const USUAL_RULES: GradingRules = { mode: 'direct', categories: [], scale: { min: 0, max: 10 }, rounding: { places: 2, method: 'half-away-from-zero' }, missingWeight: 'equal', allowProvisional: true };

export function CatalogEditor({ subject, period, drafts = {}, onSubject, onPeriod }: {
  drafts?: { subject?: GradeDraft; period?: GradeDraft };
  subject?: Subject; period?: Period;
  onSubject: (input: SubjectInput | SubjectEdit, id?: string) => void;
  onPeriod: (input: PeriodInput | PeriodEdit, id?: string) => void;
}) {
  const [error, setError] = useState('');
  function saveSubject(event: FormEvent<HTMLFormElement>, current?: Subject) {
    const data = formData(event);
    const input = { name: text(data, 'name') };
    const result = current ? subjectEdit.safeParse({ ...input, archived: current.archived }) : subjectInput.safeParse(input);
    if (!result.success) { setError(t('Informe um nome válido para a matéria.')); return; }
    setError('');
    onSubject(result.data, current?.id);
  }
  function savePeriod(event: FormEvent<HTMLFormElement>, current?: Period) {
    const data = formData(event);
    const input = { name: text(data, 'name'), startsOn: text(data, 'starts'), endsOn: text(data, 'ends') };
    const result = current ? periodEdit.safeParse({ ...input, archived: current.archived }) : periodInput.safeParse(input);
    if (!result.success) { setError(t('Confira o nome e as datas. O início deve ser anterior ou igual ao fim.')); return; }
    setError('');
    onPeriod(result.data, current?.id);
  }
  return <section aria-label={t('Matérias e períodos')} className={card}>
    <details className="space-y-3" open={!subject || !period || Boolean(drafts.subject ?? drafts.period)}>
    <summary className={summary}><h2 className="inline">{t('Matérias e períodos')}</h2></summary>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>
      <form aria-label={t('Nova matéria')} onSubmit={saveSubject} onChange={event => { drafts.subject = typedIn(event.currentTarget); }} className="space-y-2" key={`subject-${subject?.id ?? 'none'}`}>
        <label>{t('Nova matéria')}<input name="name" defaultValue={drafts.subject?.name} className={field} required maxLength={120} /></label>
        <button className={primary}>{t('Criar matéria')}</button>
      </form>
      <form aria-label={t('Novo período')} onSubmit={savePeriod} onChange={event => { drafts.period = typedIn(event.currentTarget); }} className="space-y-2" key={`period-${period?.id ?? 'none'}`}>
        <label>{t('Novo período')}<input name="name" defaultValue={drafts.period?.name} className={field} required maxLength={120} /></label>
        <div className={grid}>
          <label>{t('Início do novo período')}<input name="starts" type="date" defaultValue={drafts.period?.starts} className={field} required /></label>
          <label>{t('Fim do novo período')}<input name="ends" type="date" defaultValue={drafts.period?.ends} className={field} required /></label>
        </div>
        <button className={primary}>{t('Criar período')}</button>
      </form>
    </div>
    <details>
      <summary className="cursor-pointer underline">{t('Editar ou arquivar seleção')}</summary>
      <div className={grid + ' mt-3'}>
        {subject && <form aria-label={t('Editar matéria')} key={subject.id + subject.name} className="space-y-2" onSubmit={event => saveSubject(event, subject)}>
          <label>{t('Nome da matéria selecionada')}<input name="name" defaultValue={subject.name} className={field} required maxLength={120} /></label>
          <div className="flex flex-wrap gap-2"><button className={primary}>{t('Salvar matéria')}</button>
            <button type="button" className={secondary} onClick={() => onSubject({ name: subject.name, archived: !subject.archived }, subject.id)}>
              {subject.archived ? t('Restaurar matéria') : t('Arquivar matéria')}</button></div>
        </form>}
        {period && <form aria-label={t('Editar período')} key={period.id + period.name + period.starts_on + period.ends_on}
          className="space-y-2" onSubmit={event => savePeriod(event, period)}>
          <label>{t('Nome do período selecionado')}<input name="name" defaultValue={period.name} className={field} required maxLength={120} /></label>
          <div className={grid}>
            <label>{t('Início do período selecionado')}<input name="starts" type="date" defaultValue={period.starts_on} className={field} required /></label>
            <label>{t('Fim do período selecionado')}<input name="ends" type="date" defaultValue={period.ends_on} className={field} required /></label>
          </div>
          <div className="flex flex-wrap gap-2"><button className={primary}>{t('Salvar período')}</button>
            <button type="button" className={secondary} onClick={() => onPeriod({
              name: period.name, startsOn: period.starts_on, endsOn: period.ends_on, archived: !period.archived,
            }, period.id)}>{period.archived ? t('Restaurar período') : t('Arquivar período')}</button></div>
        </form>}
      </div>
      <p className="mt-2 text-sm">{t('O arquivamento preserva as notas e regras para consulta.')}</p>
    </details>
    </details>
  </section>;
}

export function ProfileEditor({ initial: saved, draft, onDraft, onSave }: {
  initial: GradingRules | null; draft?: ProfileDraft; onDraft?: (draft: ProfileDraft) => void; onSave: (rules: GradingRules) => void;
}) {
  const initial = saved ?? USUAL_RULES;
  const typed = draft?.fields;
  const form = useRef<HTMLFormElement>(null);
  const [categories, setCategories] = useState(draft?.categories ?? initial.categories);
  const [mode, setMode] = useState(typed?.mode ?? initial.mode);
  const keep = (rows = categories) => { if (form.current) onDraft?.({ fields: typedIn(form.current), categories: rows }); };
  const change = (rows: typeof categories) => { setCategories(rows); keep(rows); };
  const [error, setError] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    const min = number(data, 'min');
    const max = number(data, 'max');
    const places = number(data, 'places');
    if ((min === null) !== (max === null)) { setError(t('Preencha os dois limites da escala ou deixe ambos em branco.')); return; }
    const result = gradingRules.safeParse({
      mode, scale: min === null ? null : { min, max },
      rounding: places === null ? null : { places, method: 'half-away-from-zero' },
      missingWeight: data.get('missing'), allowProvisional: data.has('provisional'),
      categories: mode === 'direct' ? [] : categories.map(c => ({
        id: c.id, name: text(data, 'name-' + c.id), percent: number(data, 'weight-' + c.id),
      })),
    });
    if (!result.success) { setError(t('Confira nomes, escala, arredondamento e pesos de 0 a 100%.')); return; }
    setError('');
    onSave(result.data);
  }
  return <form aria-label={t('Perfil de avaliação')} ref={form} onSubmit={save} onChange={() => keep()} className={card}>
    <details className="space-y-3" open={!saved || Boolean(draft)}>
    <summary className={summary}><h2 className="inline">{t('Perfil de avaliação')}</h2></summary>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>
      <label>{t('Modo')}<select className={field} name="mode" value={mode ?? undefined} onChange={e => setMode(e.target.value === 'direct' ? 'direct' : 'categories')}>
        <option value="categories">{t('Por categorias')}</option><option value="direct">{t('Pesos individuais diretos')}</option>
      </select></label>
      <label>{t('Quando faltar peso individual')}<select className={field} name="missing" defaultValue={typed?.missing ?? initial.missingWeight ?? undefined}>
        <option value="unknown">{t('Peso desconhecido')}</option><option value="equal">{t('Usar peso 1')}</option>
      </select></label>
      <label>{t('Mínimo da escala')}<input className={field} name="min" type="number" step="0.0001" defaultValue={typed?.min ?? initial.scale?.min} /></label>
      <label>{t('Máximo da escala')}<input className={field} name="max" type="number" step="0.0001" defaultValue={typed?.max ?? initial.scale?.max} /></label>
      <label>{t('Casas decimais')}<input className={field} name="places" type="number" min="0" max="4" defaultValue={typed?.places ?? initial.rounding?.places ?? 2} /></label>
      <label className="self-end py-2"><input name="provisional" type="checkbox" defaultChecked={typed ? 'provisional' in typed : initial.allowProvisional} />{' '}{t('Permitir média provisória')}</label>
    </div>
    <p className="text-sm">{t('O arredondamento é aplicado ao resultado final. Valores na metade são arredondados para longe de zero.')}</p>
    <fieldset hidden={mode !== 'categories'} disabled={mode !== 'categories'} className="min-w-0 space-y-2">
      <p className="text-sm">{t('Os pesos das categorias devem somar 100%. Uma configuração incompleta pode ser salva.')}</p>
      {categories.map((c, index) => <fieldset key={c.id} className="space-y-2 rounded-lg border border-borda p-3">
        <legend>{t('Categoria {n}', { n: index + 1 })}</legend>
        <div className={grid}>
          <label>{t('Nome da categoria {n}', { n: index + 1 })}<input required={mode === 'categories'}
            className={field} name={'name-' + c.id} defaultValue={typed?.['name-' + c.id] ?? c.name} maxLength={120} /></label>
          <label>{t('Peso da categoria {n} (%)', { n: index + 1 })}<input className={field}
            name={'weight-' + c.id} type="number" step="0.01" min="0" max="100" defaultValue={typed?.['weight-' + c.id] ?? c.percent ?? ''} /></label>
        </div>
        <button type="button" className={secondary} onClick={() => change(categories.filter(item => item.id !== c.id))}>
          {t('Remover categoria {n}', { n: index + 1 })}</button>
      </fieldset>)}
      <button type="button" className={secondary} disabled={categories.length >= 32} onClick={() =>
        change([...categories, { id: crypto.randomUUID(), name: '', percent: null }])}>{t('Adicionar categoria')}</button>
    </fieldset>
    <button className={primary}>{t('Salvar perfil')}</button>
    </details>
  </form>;
}

export function GradeEditor({ scope, rules, profileId, grade, draft = {}, onDraft, onCreate, onEdit, onCancel }: {
  scope: GradeScope; rules: GradingRules | null; profileId: string | null; grade?: GradeRecord; draft?: GradeDraft; onDraft?: (draft: GradeDraft) => void;
  onCreate: (input: NewGrade) => void; onEdit: (id: string, input: EditGrade) => void; onCancel: () => void;
}) {
  const [error, setError] = useState('');
  const [outside, setOutside] = useState('');
  const scale = grade ? { min: grade.scale_min, max: grade.scale_max } : rules?.scale;
  function save(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    const placement = { profileId, categoryId: rules?.mode === 'categories' ? text(data, 'category') || null : null };
    const parsed = newGrade.safeParse({
      ...scope, ...placement, label: text(data, 'label'), recordedOn: text(data, 'date'), value: number(data, 'grade'),
      weight: number(data, 'weight'), scale: { min: number(data, 'min'), max: number(data, 'max') },
    });
    const [value, min, max] = [number(data, 'grade'), number(data, 'min'), number(data, 'max')];
    const wrong = value !== null && min !== null && max !== null && min < max && (value < min || value > max);
    setOutside(wrong ? t('Digite um número de {min} a {max}.', { min: display(min), max: display(max) }) : '');
    if (wrong) { setError(''); (event.currentTarget.elements.namedItem('grade') as HTMLInputElement).focus(); return; }
    if (!parsed.success) { setError(t('Confira data, escala, nota e peso. A nota deve estar dentro da escala.')); return; }
    setError('');
    if (!grade) onCreate(parsed.data);
    else {
      const { label, value, weight, scale, recordedOn } = parsed.data;
      onEdit(grade.id, { kind: 'manual', label, value, weight, scale, recordedOn, placement });
    }
  }
  const title = grade ? t('Editar avaliação') : t('Nova avaliação');
  const typed = draft;
  return <form aria-label={title} className={card} onSubmit={save}
    onChange={event => onDraft?.(typedIn(event.currentTarget))}>
    <details className="space-y-3" open={Boolean(grade) || Object.keys(typed).length > 0}>
    <summary className={summary}><h2 className="inline">{title}</h2></summary>
    {error && <p role="alert" className="text-urgente">{error}</p>}
    <div className={grid}>
      <label>{t('Nome da avaliação (opcional)')}<input className={field} name="label" maxLength={200} defaultValue={typed.label ?? grade?.label} /></label>
      <label>{t('Data da avaliação')}<input className={field} name="date" type="date" required defaultValue={typed.date ?? grade?.recorded_on} /></label>
      {rules?.mode === 'categories' && <label>{t('Categoria da avaliação')}<select className={field} name="category"
        defaultValue={typed.category ?? (rules.categories.some(c => c.id === grade?.category_id) ? grade?.category_id ?? '' : '')}>
        <option value="">{t('Sem categoria')}</option>
        {rules.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>}
      <label>{t('Nota (em branco se pendente)')}<input className={field} name="grade" type="number" step="0.0001" defaultValue={typed.grade ?? grade?.value ?? ''}
        aria-invalid={Boolean(outside)} />{outside && <span role="alert" className="mt-1 block text-sm text-urgente">{outside}</span>}</label>
    </div>
    {/* the browser cannot point at a wrong field that is folded away */}
    <details className="space-y-3" open={!scale} onInvalidCapture={event => { event.currentTarget.open = true; }}>
    <summary className="min-h-11 cursor-pointer content-center">{t('Peso e escala')}</summary>
    <div className={grid}>
      <label>{t('Peso individual')}<input className={field} name="weight" type="number" step="0.0001" min="0.0001" defaultValue={typed.weight ?? grade?.weight ?? ''} /></label>
      <label>{t('Mínimo da escala da avaliação')}<input className={field} name="min" type="number" step="0.0001" required defaultValue={typed.min ?? scale?.min} /></label>
      <label>{t('Máximo da escala da avaliação')}<input className={field} name="max" type="number" step="0.0001" required defaultValue={typed.max ?? scale?.max} /></label>
    </div>
    </details>
    <div className="flex flex-wrap gap-2">
      <button className={primary}>{grade ? t('Salvar avaliação') : t('Adicionar avaliação')}</button>
      {grade && <button type="button" className={secondary} onClick={onCancel}>{t('Cancelar edição')}</button>}
    </div>
    </details>
  </form>;
}

/** Changes only the student's own values; the imported original always stays visible and unchanged. */
export function ImportedGradeEditor({ rules, grade, draft = {}, onDraft, onEdit, onCancel }: {
  rules: GradingRules | null; grade: GradeRecord; draft?: GradeDraft; onDraft?: (draft: GradeDraft) => void; onEdit: (id: string, input: EditGrade) => void; onCancel: () => void;
}) {
  const [error, setError] = useState('');
  const byCategory = rules?.mode === 'categories';
  function save(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    const value = number(data, 'grade');
    const weight = number(data, 'weight');
    const parsed = gradeOverride.safeParse({
      // The same number as the original is no adjustment, so later corrections by the school still arrive.
      value: value === grade.value ? null : value, weight: weight === grade.weight ? null : weight,
    });
    if (!parsed.success || (value !== null && (value < grade.scale_min || value > grade.scale_max))) {
      setError(t('Confira nota e peso. A nota deve estar dentro da escala.')); return;
    }
    setError('');
    onEdit(grade.id, { kind: 'override', ...parsed.data, ...(byCategory ? { categoryId: text(data, 'category') || null } : {}) });
  }
  const adjusted = grade.personal_value !== null || grade.personal_weight !== null;
  return <form aria-label={t('Ajustar nota importada')} className={card} onSubmit={save} onChange={event => onDraft?.(typedIn(event.currentTarget))}>
    <h2 className="font-semibold">{t('Ajustar nota importada')}</h2>
    <p className="break-words">{grade.label}</p>
    <p className="text-sm">{t('Original: {grade} · peso original: {weight} · escala de {min} a {max}. O ajuste vale só para você e não muda nada no Lyceum.', {
      grade: display(grade.value), weight: display(grade.weight), min: display(grade.scale_min), max: display(grade.scale_max) })}</p>
    {error && <p role="alert" className="text-urgente">{error}</p>}
    <div className={grid}>
      <label>{t('Minha nota (em branco usa a original)')}<input className={field} name="grade" type="number" step="0.0001" defaultValue={draft.grade ?? grade.personal_value ?? ''} /></label>
      <label>{t('Meu peso (em branco usa o original)')}<input className={field} name="weight" type="number" step="0.0001" min="0.0001" defaultValue={draft.weight ?? grade.personal_weight ?? ''} /></label>
      {byCategory && <label>{t('Categoria da nota')}<CategorySelect rules={rules} name="category" initial={draft.category ?? grade.personal_category_id} /></label>}
    </div>
    <div className="flex flex-wrap gap-2">
      <button className={primary}>{t('Salvar ajuste')}</button>
      {adjusted && <button type="button" className={secondary}
        onClick={() => onEdit(grade.id, { kind: 'override', value: null, weight: null })}>{t('Voltar à nota original')}</button>}
      <button type="button" className={secondary} onClick={onCancel}>{t('Cancelar ajuste')}</button>
    </div>
  </form>;
}

function CategorySelect({ rules, name, initial = null }: { rules: GradingRules; name: string; initial?: string | null }) {
  return <select className={field} name={name} defaultValue={rules.categories.some(c => c.id === initial) ? initial ?? '' : ''}>
    <option value="">{t('Sem categoria')}</option>
    {rules.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
  </select>;
}

/** Imported grades arrive without a category and block a category average until they have one. */
export function ImportedCategories({ rules, grades, onSave }: {
  rules: GradingRules; grades: GradeRecord[]; onSave: (grades: { id: string; input: EditGrade }[]) => void;
}) {
  const [error, setError] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    const chosen = grades.flatMap(grade => {
      const categoryId = text(data, grade.id);
      return categoryId ? [{ id: grade.id, input: { kind: 'override' as const, value: grade.personal_value, weight: grade.personal_weight, categoryId } }] : [];
    });
    if (!chosen.length) { setError(t('Escolha a categoria de pelo menos uma nota.')); return; }
    setError('');
    onSave(chosen);
  }
  return <form aria-label={t('Notas importadas sem categoria')} className={card} onSubmit={save}>
    <h2 className="font-semibold">{t('Falta escolher a categoria')}</h2>
    <p className="text-sm">{t('A média aparece quando cada nota do Lyceum tiver uma categoria.')}</p>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>{grades.map(grade => <label key={grade.id} className="min-w-0 break-words">
      {grade.label} · {fullDate(grade.recorded_on)} · {t('nota {grade}', { grade: display(grade.personal_value ?? grade.value) })}
      <CategorySelect rules={rules} name={grade.id} />
    </label>)}</div>
    <button className={primary}>{t('Salvar categorias')}</button>
  </form>;
}
