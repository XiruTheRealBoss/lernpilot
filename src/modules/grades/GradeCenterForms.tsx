import { useState, type FormEvent } from 'react';
import { display } from './gradeText';
import { gradeOverride, gradingRules, newGrade, periodEdit, periodInput, subjectEdit, subjectInput,
  type EditGrade, type GradeCatalog, type GradeRecord, type GradeScope, type GradingRules, type NewGrade,
  type PeriodEdit, type PeriodInput, type SubjectEdit, type SubjectInput } from '../../shared/contracts/grading';

export const card = 'space-y-3 rounded-card border border-borda bg-card p-4 shadow-card sm:p-5';
export const field = 'block min-h-11 w-full min-w-0 rounded-xl border border-borda bg-fundo px-3 py-2 text-texto';
export const primary = 'min-h-11 rounded-xl bg-primaria px-4 py-2 text-white disabled:opacity-50';
export const secondary = 'min-h-11 rounded-xl border border-borda px-3 py-2 text-primaria disabled:opacity-50';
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

export function CatalogEditor({ subject, period, onSubject, onPeriod }: {
  subject?: Subject; period?: Period;
  onSubject: (input: SubjectInput | SubjectEdit, id?: string) => void;
  onPeriod: (input: PeriodInput | PeriodEdit, id?: string) => void;
}) {
  const [error, setError] = useState('');
  function saveSubject(event: FormEvent<HTMLFormElement>, current?: Subject) {
    const data = formData(event);
    const input = { name: text(data, 'name') };
    const result = current ? subjectEdit.safeParse({ ...input, archived: current.archived }) : subjectInput.safeParse(input);
    if (!result.success) { setError('Informe um nome válido para a disciplina.'); return; }
    setError('');
    onSubject(result.data, current?.id);
  }
  function savePeriod(event: FormEvent<HTMLFormElement>, current?: Period) {
    const data = formData(event);
    const input = { name: text(data, 'name'), startsOn: text(data, 'starts'), endsOn: text(data, 'ends') };
    const result = current ? periodEdit.safeParse({ ...input, archived: current.archived }) : periodInput.safeParse(input);
    if (!result.success) { setError('Confira o nome e as datas. O início deve ser anterior ou igual ao fim.'); return; }
    setError('');
    onPeriod(result.data, current?.id);
  }
  return <section aria-label="Disciplinas e períodos" className={card}>
    <h2 className="font-semibold">Disciplinas e períodos</h2>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>
      <form aria-label="Nova disciplina" onSubmit={saveSubject} className="space-y-2" key={`subject-${subject?.id ?? 'none'}`}>
        <label>Nova disciplina<input name="name" className={field} required maxLength={120} /></label>
        <button className={primary}>Criar disciplina</button>
      </form>
      <form aria-label="Novo período" onSubmit={savePeriod} className="space-y-2" key={`period-${period?.id ?? 'none'}`}>
        <label>Novo período<input name="name" className={field} required maxLength={120} /></label>
        <div className={grid}>
          <label>Início do novo período<input name="starts" type="date" className={field} required /></label>
          <label>Fim do novo período<input name="ends" type="date" className={field} required /></label>
        </div>
        <button className={primary}>Criar período</button>
      </form>
    </div>
    <details>
      <summary className="cursor-pointer underline">Editar ou arquivar seleção</summary>
      <div className={grid + ' mt-3'}>
        {subject && <form aria-label="Editar disciplina" key={subject.id + subject.name} className="space-y-2" onSubmit={event => saveSubject(event, subject)}>
          <label>Nome da disciplina selecionada<input name="name" defaultValue={subject.name} className={field} required maxLength={120} /></label>
          <div className="flex flex-wrap gap-2"><button className={primary}>Salvar disciplina</button>
            <button type="button" className={secondary} onClick={() => onSubject({ name: subject.name, archived: !subject.archived }, subject.id)}>
              {subject.archived ? 'Restaurar disciplina' : 'Arquivar disciplina'}</button></div>
        </form>}
        {period && <form aria-label="Editar período" key={period.id + period.name + period.starts_on + period.ends_on}
          className="space-y-2" onSubmit={event => savePeriod(event, period)}>
          <label>Nome do período selecionado<input name="name" defaultValue={period.name} className={field} required maxLength={120} /></label>
          <div className={grid}>
            <label>Início do período selecionado<input name="starts" type="date" defaultValue={period.starts_on} className={field} required /></label>
            <label>Fim do período selecionado<input name="ends" type="date" defaultValue={period.ends_on} className={field} required /></label>
          </div>
          <div className="flex flex-wrap gap-2"><button className={primary}>Salvar período</button>
            <button type="button" className={secondary} onClick={() => onPeriod({
              name: period.name, startsOn: period.starts_on, endsOn: period.ends_on, archived: !period.archived,
            }, period.id)}>{period.archived ? 'Restaurar período' : 'Arquivar período'}</button></div>
        </form>}
      </div>
      <p className="mt-2 text-sm">O arquivamento preserva as notas e regras para consulta.</p>
    </details>
  </section>;
}

export function ProfileEditor({ initial, onSave }: { initial: GradingRules | null; onSave: (rules: GradingRules) => void }) {
  const [categories, setCategories] = useState(initial?.categories ?? []);
  const [mode, setMode] = useState(initial?.mode ?? 'categories');
  const [error, setError] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    const min = number(data, 'min');
    const max = number(data, 'max');
    const places = number(data, 'places');
    if ((min === null) !== (max === null)) { setError('Preencha os dois limites da escala ou deixe ambos em branco.'); return; }
    const result = gradingRules.safeParse({
      mode, scale: min === null ? null : { min, max },
      rounding: places === null ? null : { places, method: 'half-away-from-zero' },
      missingWeight: data.get('missing'), allowProvisional: data.has('provisional'),
      categories: mode === 'direct' ? [] : categories.map(c => ({
        id: c.id, name: text(data, 'name-' + c.id), percent: number(data, 'weight-' + c.id),
      })),
    });
    if (!result.success) { setError('Confira nomes, escala, arredondamento e pesos de 0 a 100%.'); return; }
    setError('');
    onSave(result.data);
  }
  return <form aria-label="Perfil de avaliação" onSubmit={save} className={card}>
    <h2 className="font-semibold">Perfil de avaliação</h2>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>
      <label>Modo<select className={field} value={mode} onChange={e => setMode(e.target.value === 'direct' ? 'direct' : 'categories')}>
        <option value="categories">Por categorias</option><option value="direct">Pesos individuais diretos</option>
      </select></label>
      <label>Quando faltar peso individual<select className={field} name="missing" defaultValue={initial?.missingWeight ?? 'unknown'}>
        <option value="unknown">Peso desconhecido</option><option value="equal">Usar peso 1</option>
      </select></label>
      <label>Mínimo da escala<input className={field} name="min" type="number" step="0.0001" defaultValue={initial?.scale?.min} /></label>
      <label>Máximo da escala<input className={field} name="max" type="number" step="0.0001" defaultValue={initial?.scale?.max} /></label>
      <label>Casas decimais<input className={field} name="places" type="number" min="0" max="4" defaultValue={initial?.rounding?.places ?? 2} /></label>
      <label className="self-end py-2"><input name="provisional" type="checkbox" defaultChecked={initial?.allowProvisional} /> Permitir média provisória</label>
    </div>
    <p className="text-sm">O arredondamento é aplicado ao resultado final. Valores na metade são arredondados para longe de zero.</p>
    <fieldset hidden={mode !== 'categories'} disabled={mode !== 'categories'} className="min-w-0 space-y-2">
      <p className="text-sm">Os pesos das categorias devem somar 100%. Uma configuração incompleta pode ser salva.</p>
      {categories.map((c, index) => <fieldset key={c.id} className="space-y-2 rounded-lg border border-borda p-3">
        <legend>Categoria {index + 1}</legend>
        <div className={grid}>
          <label>Nome da categoria {index + 1}<input aria-label={`Nome da categoria ${index + 1}`} required={mode === 'categories'}
            className={field} name={'name-' + c.id} defaultValue={c.name} maxLength={120} /></label>
          <label>Peso da categoria {index + 1} (%)<input aria-label={`Peso da categoria ${index + 1} (%)`} className={field}
            name={'weight-' + c.id} type="number" step="0.01" min="0" max="100" defaultValue={c.percent ?? ''} /></label>
        </div>
        <button type="button" className={secondary} onClick={() => setCategories(items => items.filter(item => item.id !== c.id))}>
          Remover categoria {index + 1}</button>
      </fieldset>)}
      <button type="button" className={secondary} disabled={categories.length >= 32} onClick={() =>
        setCategories(items => [...items, { id: crypto.randomUUID(), name: '', percent: null }])}>Adicionar categoria</button>
    </fieldset>
    <button className={primary}>Salvar perfil</button>
  </form>;
}

export function GradeEditor({ scope, rules, profileId, grade, onCreate, onEdit, onCancel }: {
  scope: GradeScope; rules: GradingRules | null; profileId: string | null; grade?: GradeRecord;
  onCreate: (input: NewGrade) => void; onEdit: (id: string, input: EditGrade) => void; onCancel: () => void;
}) {
  const [error, setError] = useState('');
  const scale = grade ? { min: grade.scale_min, max: grade.scale_max } : rules?.scale;
  function save(event: FormEvent<HTMLFormElement>) {
    const data = formData(event);
    const placement = { profileId, categoryId: rules?.mode === 'categories' ? text(data, 'category') || null : null };
    const parsed = newGrade.safeParse({
      ...scope, ...placement, label: text(data, 'label'), recordedOn: text(data, 'date'), value: number(data, 'grade'),
      weight: number(data, 'weight'), scale: { min: number(data, 'min'), max: number(data, 'max') },
    });
    if (!parsed.success) { setError('Confira data, escala, nota e peso. A nota deve estar dentro da escala.'); return; }
    setError('');
    if (!grade) onCreate(parsed.data);
    else {
      const { label, value, weight, scale, recordedOn } = parsed.data;
      onEdit(grade.id, { kind: 'manual', label, value, weight, scale, recordedOn, placement });
    }
  }
  const title = grade ? 'Editar avaliação' : 'Nova avaliação';
  return <form aria-label={title} className={card} onSubmit={save}>
    <h2 className="font-semibold">{title}</h2>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>
      <label>Nome da avaliação (opcional)<input className={field} name="label" maxLength={200} defaultValue={grade?.label} /></label>
      <label>Data da avaliação<input className={field} name="date" type="date" required defaultValue={grade?.recorded_on} /></label>
      {rules?.mode === 'categories' && <label>Categoria da avaliação<select className={field} name="category"
        defaultValue={rules.categories.some(c => c.id === grade?.category_id) ? grade?.category_id ?? '' : ''}>
        <option value="">Sem categoria</option>
        {rules.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>}
      <label>Nota (em branco se pendente)<input className={field} name="grade" type="number" step="0.0001" defaultValue={grade?.value ?? ''} /></label>
      <label>Peso individual<input className={field} name="weight" type="number" step="0.0001" min="0.0001" defaultValue={grade?.weight ?? ''} /></label>
      <label>Mínimo da escala da avaliação<input className={field} name="min" type="number" step="0.0001" required defaultValue={scale?.min} /></label>
      <label>Máximo da escala da avaliação<input className={field} name="max" type="number" step="0.0001" required defaultValue={scale?.max} /></label>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className={primary}>{grade ? 'Salvar avaliação' : 'Adicionar avaliação'}</button>
      {grade && <button type="button" className={secondary} onClick={onCancel}>Cancelar edição</button>}
    </div>
  </form>;
}

/** Changes only the student's own values; the imported original always stays visible and unchanged. */
export function ImportedGradeEditor({ rules, grade, onEdit, onCancel }: {
  rules: GradingRules | null; grade: GradeRecord; onEdit: (id: string, input: EditGrade) => void; onCancel: () => void;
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
      setError('Confira nota e peso. A nota deve estar dentro da escala.'); return;
    }
    setError('');
    onEdit(grade.id, { kind: 'override', ...parsed.data, ...(byCategory ? { categoryId: text(data, 'category') || null } : {}) });
  }
  const adjusted = grade.personal_value !== null || grade.personal_weight !== null;
  return <form aria-label="Ajustar nota importada" className={card} onSubmit={save}>
    <h2 className="font-semibold">Ajustar nota importada</h2>
    <p className="break-words">{grade.label}</p>
    <p className="text-sm">Original: {display(grade.value)} · peso original: {display(grade.weight)} · escala de {display(grade.scale_min)} a {display(grade.scale_max)}. O ajuste vale só para você e não muda nada no Lyceum.</p>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>
      <label>Minha nota (em branco usa a original)<input className={field} name="grade" type="number" step="0.0001" defaultValue={grade.personal_value ?? ''} /></label>
      <label>Meu peso (em branco usa o original)<input className={field} name="weight" type="number" step="0.0001" min="0.0001" defaultValue={grade.personal_weight ?? ''} /></label>
      {byCategory && <label>Categoria da nota<CategorySelect rules={rules} name="category" initial={grade.personal_category_id} /></label>}
    </div>
    <div className="flex flex-wrap gap-2">
      <button className={primary}>Salvar ajuste</button>
      {adjusted && <button type="button" className={secondary}
        onClick={() => onEdit(grade.id, { kind: 'override', value: null, weight: null })}>Voltar à nota original</button>}
      <button type="button" className={secondary} onClick={onCancel}>Cancelar ajuste</button>
    </div>
  </form>;
}

function CategorySelect({ rules, name, initial = null }: { rules: GradingRules; name: string; initial?: string | null }) {
  return <select className={field} name={name} defaultValue={rules.categories.some(c => c.id === initial) ? initial ?? '' : ''}>
    <option value="">Sem categoria</option>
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
    if (!chosen.length) { setError('Escolha a categoria de pelo menos uma nota.'); return; }
    setError('');
    onSave(chosen);
  }
  return <form aria-label="Notas importadas sem categoria" className={card} onSubmit={save}>
    <h2 className="font-semibold">Notas importadas sem categoria</h2>
    <p className="text-sm">Escolha a categoria de cada nota para a média ser calculada.</p>
    {error && <p role="alert">{error}</p>}
    <div className={grid}>{grades.map(grade => <label key={grade.id} className="min-w-0 break-words">
      {grade.label} · {grade.recorded_on} · nota {display(grade.personal_value ?? grade.value)}
      <CategorySelect rules={rules} name={grade.id} />
    </label>)}</div>
    <button className={primary}>Salvar categorias</button>
  </form>;
}
