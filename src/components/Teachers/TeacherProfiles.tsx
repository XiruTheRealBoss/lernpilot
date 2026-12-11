import { useState } from 'react';
import { DesignCard, DesignPageHead } from '../../design/DesignUi';
import '../../design/supporting-pages.css';
import { EMPTY_STYLE, useStudyStore, type TeacherProfile, type TeacherStyle } from '../../hooks/useStudy';

const input = 'lp-supporting-field';

/** Perfil de estilo de prova de cada professor, preenchido pelo aluno. Fica só neste aparelho. */
export function TeacherProfiles({ profiles }: { profiles: TeacherProfile[] }) {
  const addTeacher = useStudyStore((s) => s.addTeacher);
  const [name, setName] = useState('');

  return (
    <div className="space-y-4">
      <DesignPageHead eyebrow="Estilo de prova" title="Professores">
        Anote como cada professor faz prova. Suas anotações da demonstração ficam neste navegador.
      </DesignPageHead>
      <form
        className="lp-supporting-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) addTeacher(name.trim());
          setName('');
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do professor" aria-label="Nome do professor" className={input} />
        <button className="lp-supporting-button">Adicionar</button>
      </form>
      {profiles.length === 0 ? (
        <DesignCard className="!p-6"><p className="lp-supporting-muted">Adicione um professor fictício para testar.</p></DesignCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
  const pending = profile.tasks.filter((t) => t.status !== 'entregue').length;

  return (
    <section className="lp-design-card flex flex-col gap-3" aria-label={profile.name}>
      <div>
        <h2 className="!mb-0">{profile.name}</h2>
        {profile.courses.length > 0 && <p className="lp-supporting-muted text-[13.5px]">{profile.courses.join(', ')}</p>}
      </div>
      {profile.tasks.length > 0 && (
        <p className="lp-supporting-muted text-[13px]">
          {profile.tasks.length} {profile.tasks.length === 1 ? 'tarefa' : 'tarefas'}, {pending} {pending === 1 ? 'pendente' : 'pendentes'}
        </p>
      )}
      <label className="lp-supporting-muted block space-y-1 text-[12.5px] font-medium">
        <span>Tipos de questão</span>
        <input value={style.questionTypes} onChange={(e) => update({ questionTypes: e.target.value })} placeholder="Múltipla escolha, dissertativa, contas..." className={input} />
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[12.5px] font-medium">
        <span>Dificuldade</span>
        <select value={style.difficulty} onChange={(e) => update({ difficulty: e.target.value as TeacherStyle['difficulty'] })} className={input}>
          <option value="">Não sei ainda</option>
          <option value="facil">Fácil</option>
          <option value="media">Média</option>
          <option value="dificil">Difícil</option>
        </select>
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[12.5px] font-medium">
        <span>Temas que sempre caem</span>
        <input value={style.typicalTopics} onChange={(e) => update({ typicalTopics: e.target.value })} placeholder="Gráficos, interpretação de texto..." className={input} />
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[12.5px] font-medium">
        <span>Pontos por parte</span>
        <input value={style.pointsPerSection} onChange={(e) => update({ pointsPerSection: e.target.value })} placeholder="Parte A: 4 pts, Parte B: 6 pts" className={input} />
      </label>
      <label className="lp-supporting-muted block space-y-1 text-[12.5px] font-medium">
        <span>Dicas (pegadinhas, o que valoriza na resposta)</span>
        <textarea value={style.notes} onChange={(e) => update({ notes: e.target.value })} rows={3} className={`${input} resize-y`} />
      </label>
    </section>
  );
}

/** Resumo curto do estilo, usado no card da prova. */
export function styleSummary(style: TeacherStyle | undefined): string[] {
  if (!style) return [];
  const diff = { facil: 'Fácil', media: 'Média', dificil: 'Difícil', '': '' }[style.difficulty];
  return [
    style.questionTypes && `Questões: ${style.questionTypes}`,
    diff && `Dificuldade: ${diff}`,
    style.typicalTopics && `Sempre cai: ${style.typicalTopics}`,
    style.pointsPerSection && `Pontos: ${style.pointsPerSection}`,
    style.notes && `Dica: ${style.notes}`,
  ].filter(Boolean) as string[];
}
