import { useState } from 'react';
import { Chevron, DesignCard, DesignPageHead } from '../../design/DesignUi';
import '../../design/supporting-pages.css';
import { EMPTY_STYLE, useStudyStore, type TeacherProfile, type TeacherStyle } from '../../hooks/useStudy';
import { t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

const input = 'lp-supporting-field';

/** Perfil de estilo de prova de cada professor, preenchido pelo aluno. Fica só neste aparelho. */
export function TeacherProfiles({ profiles }: { profiles: TeacherProfile[] }) {
  const addTeacher = useStudyStore((s) => s.addTeacher);
  const [name, setName] = useState('');

  return (
    <div className="space-y-4">
      <DesignPageHead eyebrow={t('Estilo de prova')} title={t('Professores')}>
        {t('Anote como cada professor faz prova. Toque num nome para abrir. Suas anotações da demonstração somem quando você fecha esta aba.')}
      </DesignPageHead>
      <form
        className="lp-supporting-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) addTeacher(name.trim());
          setName('');
        }}
      >
        <input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Nome do professor')} aria-label={t('Nome do professor')} className={input} />
        <button className="lp-supporting-button">{t('Adicionar')}</button>
      </form>
      {profiles.length === 0 ? (
        <DesignCard className="!p-6"><p className="lp-supporting-muted">{t('Adicione um professor fictício para testar.')}</p></DesignCard>
      ) : (
        <div className="grid items-start gap-3 md:grid-cols-2">
          {profiles.map((p) => (
            <TeacherCard key={p.name} profile={p} />
          ))}
        </div>
      )}
    </div>
  );
}

function TeacherCard({ profile }: { profile: TeacherProfile }) {
  const style = useStudyStore((s) => s.teacherStyles[profile.name]) ?? EMPTY_STYLE;
  const setStyle = useStudyStore((s) => s.setTeacherStyle);
  const update = (patch: Partial<TeacherStyle>) => setStyle(profile.name, patch);
  const pending = profile.tasks.filter((task) => task.status !== 'entregue').length;

  const summary = styleSummary(style);

  return (
    <details className="lp-design-card group">
      <summary className="flex min-h-11 cursor-pointer items-center gap-3 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <h2 className="!mb-0">{profile.name}</h2>
          {profile.courses.length > 0 && <span className="lp-supporting-muted block text-[.84375rem]">{profile.courses.map(subjectName).join(', ')}</span>}
          {profile.tasks.length > 0 && (
            <span className="lp-supporting-muted block text-[.8125rem]">
              {profile.tasks.length === 1 ? t('{n} lição', { n: profile.tasks.length }) : t('{n} lições', { n: profile.tasks.length })}, {pending === 1 ? t('{n} pendente', { n: pending }) : t('{n} pendentes', { n: pending })}
            </span>
          )}
          {summary.length > 0 && <span className="mt-1 block truncate text-[.8125rem]">{summary.join(' · ')}</span>}
        </div>
        <Chevron className="group-open:rotate-90" />
      </summary>
      <div className="mt-3 flex flex-col gap-3">
      <label className="lp-supporting-muted block space-y-1 text-[.78125rem] font-medium">
        <span>{t('Tipos de questão')}</span>
        <input maxLength={1000} value={style.questionTypes} onChange={(e) => update({ questionTypes: e.target.value })} placeholder={t('Múltipla escolha, dissertativa, contas...')} className={input} />
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[.78125rem] font-medium">
        <span>{t('Dificuldade')}</span>
        <select value={style.difficulty} onChange={(e) => update({ difficulty: e.target.value as TeacherStyle['difficulty'] })} className={input}>
          <option value="">{t('Não sei ainda')}</option>
          <option value="facil">{t('Fácil')}</option>
          <option value="media">{t('Médio')}</option>
          <option value="dificil">{t('Difícil')}</option>
        </select>
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[.78125rem] font-medium">
        <span>{t('Temas que sempre caem')}</span>
        <input maxLength={1000} value={style.typicalTopics} onChange={(e) => update({ typicalTopics: e.target.value })} placeholder={t('Gráficos, interpretação de texto...')} className={input} />
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[.78125rem] font-medium">
        <span>{t('Pontos por parte')}</span>
        <input maxLength={1000} value={style.pointsPerSection} onChange={(e) => update({ pointsPerSection: e.target.value })} placeholder={t('Parte A: 4 pts, Parte B: 6 pts')} className={input} />
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[.78125rem] font-medium">
        <span>{t('Dicas (pegadinhas, o que valoriza na resposta)')}</span>
        <textarea maxLength={10_000} value={style.notes} onChange={(e) => update({ notes: e.target.value })} rows={3} className={`${input} resize-y`} />
      </label>
      </div>
    </details>
  );
}

/** Resumo curto do estilo, usado no card da prova. */
export function styleSummary(style: TeacherStyle | undefined): string[] {
  if (!style) return [];
  const diff = { facil: t('Fácil'), media: t('Médio'), dificil: t('Difícil'), '': '' }[style.difficulty];
  return [
    style.questionTypes && t('Questões: {value}', { value: style.questionTypes }),
    diff && t('Dificuldade: {value}', { value: diff }),
    style.typicalTopics && t('Sempre cai: {value}', { value: style.typicalTopics }),
    style.pointsPerSection && t('Pontos: {value}', { value: style.pointsPerSection }),
    style.notes && t('Dica: {value}', { value: style.notes }),
  ].filter(Boolean) as string[];
}
