import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { followOtherTabs, profileStorage } from '../infrastructure/profileStorage';
import type { NormalizedAnnouncement, NormalizedTask } from '../types';
import { normalize } from '../utils/announcementParser';
import { getDaysRemaining } from '../utils/dateUtils';

export type AppTab = 'central' | 'licoes' | 'provas' | 'professores' | 'notas' | 'estatisticas' | 'avisos' | 'privacidade';

/** Como um professor costuma montar a prova (preenchido pelo próprio aluno). */
export interface TeacherStyle {
  questionTypes: string; // ex.: "múltipla escolha, dissertativa, contas"
  difficulty: 'facil' | 'media' | 'dificil' | '';
  typicalTopics: string;
  pointsPerSection: string; // ex.: "Parte A 4 pts, Parte B 6 pts"
  notes: string;
}
export const EMPTY_STYLE: TeacherStyle = { questionTypes: '', difficulty: '', typicalTopics: '', pointsPerSection: '', notes: '' };

export interface TopicItem {
  text: string;
  done: boolean;
}
/** Prova marcada, com a lista de conteúdos para estudar. */
export interface TestEvent {
  id: string;
  subject: string;
  teacher: string;
  date: string; // yyyy-mm-dd
  topics: TopicItem[];
  sourceTaskId?: string;
}

export interface Consent {
  by: 'adulto' | 'responsavel';
  at: string;
}

interface StudyState {
  consent: Consent | null;
  giveConsent: (by: Consent['by']) => void;

  teacherStyles: Record<string, TeacherStyle>;
  setTeacherStyle: (teacher: string, style: Partial<TeacherStyle>) => void;
  extraTeachers: string[]; // professores criados à mão (sem Classroom)
  addTeacher: (name: string) => void;

  tests: TestEvent[];
  saveTest: (test: TestEvent) => void;
  removeTest: (id: string) => void;

  // navegação (não persiste)
  tab: AppTab;
  setTab: (tab: AppTab) => void;
}

export const useStudyStore = create<StudyState>()(
  persist(
    (set) => ({
      consent: null,
      giveConsent: (by) => set({ consent: { by, at: new Date().toISOString() } }),

      teacherStyles: {},
      setTeacherStyle: (teacher, style) =>
        set((s) => ({ teacherStyles: { ...s.teacherStyles, [teacher]: { ...EMPTY_STYLE, ...s.teacherStyles[teacher], ...style } } })),
      extraTeachers: [],
      addTeacher: (name) => set((s) => (s.extraTeachers.includes(name) ? s : { extraTeachers: [...s.extraTeachers, name] })),

      tests: [],
      // In place: moving a saved test to the end would swap two cards of the same day under the student's finger.
      saveTest: (test) => set((s) => ({ tests: s.tests.some((t) => t.id === test.id) ? s.tests.map((t) => (t.id === test.id ? test : t)) : [...s.tests, test] })),
      removeTest: (id) => set((s) => ({ tests: s.tests.filter((t) => t.id !== id) })),

      tab: 'licoes',
      setTab: (tab) => set({ tab }),
    }),
    {
      name: 'study',
      storage: createJSONStorage(() => profileStorage),
      partialize: (s) => ({ consent: s.consent, teacherStyles: s.teacherStyles, extraTeachers: s.extraTeachers, tests: s.tests }),
    },
  ),
);
followOtherTabs('study', () => useStudyStore.persist.rehydrate());

export interface TeacherProfile {
  name: string;
  courses: string[];
  tasks: NormalizedTask[];
  announcements: NormalizedAnnouncement[];
}

/** Agrupa o que veio do Classroom por professor e soma os professores criados à mão. */
export function buildTeacherProfiles(
  tasks: NormalizedTask[],
  announcements: NormalizedAnnouncement[],
  extra: string[] = [],
): TeacherProfile[] {
  const map = new Map<string, TeacherProfile>();
  const get = (name: string) => {
    if (!map.has(name)) map.set(name, { name, courses: [], tasks: [], announcements: [] });
    return map.get(name)!;
  };
  for (const name of extra) get(name);
  for (const t of tasks) {
    const p = get(t.teacherName);
    p.tasks.push(t);
    if (!p.courses.includes(t.courseName)) p.courses.push(t.courseName);
  }
  for (const a of announcements) {
    const p = get(a.teacherName);
    p.announcements.push(a);
    if (!p.courses.includes(a.courseName)) p.courses.push(a.courseName);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Tarefas do Classroom que parecem prova (pelo título). "Exercícios para a prova" e "Prova assinada" são lição; "Prova sexta, estudem" é prova. */
export const looksLikeTest = (task: NormalizedTask) => {
  const [before, ...rest] = normalize(task.title).split(/\b(?:prova|teste|avaliacao|simulado|recuperacao)\b/);
  return rest.length > 0 && !/^ assinad/.test(rest[0])
    && !/\b(?:exerc|lista|licao|atividade|trabalho|entreg|estud(?!os sociais)|revis|resum|resolv|traz|correc|corrig|refaz|refac|prepara[rct]|quest(?:ao|oes)|assin[ae]|ler\b|leia|leitura(?! e (?:producao|interpretacao)))/.test(before);
};

/** Reject normalized impossible dates instead of silently moving an exam to another month. */
export function examDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const result = new Date(0);
  result.setFullYear(year, month - 1, day);
  result.setHours(12, 0, 0, 0);
  return result.getFullYear() === year && result.getMonth() === month - 1 && result.getDate() === day ? result : null;
}

/** A saved test stands for the lesson or notice it came from. Once its day is over, a source that still has a day to come shows again. */
export const isPlanned = (task: NormalizedTask, tests: TestEvent[], now: Date) => tests.some((test) => {
  if (test.sourceTaskId !== task.id) return false;
  const days = getDaysRemaining(examDate(test.date), now);
  return days !== null && (days >= 0 || (getDaysRemaining(task.dueDate, now) ?? -1) < 0);
});
