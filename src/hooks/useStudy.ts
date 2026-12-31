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
  /** The lesson or notice whose test Provas opens ready to be planned. */
  planId?: string;
  setTab: (tab: AppTab, planId?: string) => void;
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
      setTab: (tab, planId) => set({ tab, planId }),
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

/** What may come before the test word: "Sexta tem prova", "2ª prova", "A prova", "Matemática P2". "Testes 1 a 20" are exercises. */
const DAY = String.raw`\d\S*(?: feira)?|dia|ano|bimestre|trimestre|semestre|hoje|amanha|depois|proxim[ao]|semana|que vem|primeira|terceira|ultima|(?:segunda|terca|quarta|quinta|sexta)(?:-?feira| feira)?|sabado|domingo|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|heute|morgen|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch`;
const SUBJECT = String.raw`mat|port|hist|geo|fis|quim|matematica|algebra|geometria|fisica|quimica|biologia|ciencias|historia|geografia|portugues|lingua portuguesa|literatura|redacao|ingles|alemao|espanhol|filosofia|sociologia|artes?|educacao fisica|informatica|mathe(?:matik)?|physik|chemie|bio(?:logie)?|geschichte|geographie|erdkunde|deutsch|englisch|spanisch|portugiesisch|philosophie|kunst|musik|informatik|math|english`;
const LEAD = String.raw`(?:${SUBJECT}|(?:(?:n[ao]|nest[ae]|em|de|am) )?(?:${DAY})|lembr\w*(?:-se)?|nao (?:se )?esquec\w*|d?[ao]s?|uma?|nossa|sua|tem|temos|tera|teremos|ha|havera|vai ter|vamos ter|die|eine)`;
const TEST_CLAUSE = new RegExp(String.raw`^\W*(?:${LEAD}\s+){0,6}(?:provas?|avaliac(?:ao|oes)|teste|test|simulados?|recuperac(?:ao|oes)|p[1-4]|av[1-4]|exames?|klausur(?:en)?|klassenarbeit(?:en)?|prufung(?:en)?)\b`);
const HOMEWORK_TITLE = /^\W*(?:[ao]s? )?(?:exerc|lista|licao|licoes|tarefa|ativid|trabalh|projeto(?! de vida)|projekt|relatorio|experi|pesquisa|seminario|apresentac|entreg|estud(?!os\b)|revis|resum|resolv|traz|prepara[rct]|quest(?:ao|oes)|faz(?:er|em)?\b|faca|copi|escrev|assist|video|pagina|ler\b|leia|leitura(?! e )|ubung|aufgabe|hausaufgabe|vorbereit)/;
const HOMEWORK_ABOUT_TEST = /\b(?:correc|corrig|korr|berichtig|refaz|refac|refeit|assina[rd]|assine|unterschr|termin(?:ar|e|ad)|finaliz|acabar|gabarito|resultados? d|notas? (?:ja )?(?:publicad|lancad|disponive))|: *resultad/;
/** Called off, unless the same text gives it another day. */
const TEST_OFF = /\bnao (?:ha|havera|tem|tera|teremos|vai ter) (?:a |mais )?(?:provas?|avaliac\w+|testes?|simulados?|exames?|p[1-4]|av[1-4]|klausur|klassenarbeit|prufung)\b|\b(?:provas?|avaliac\w+|testes?|simulados?|exames?|p[1-4]|av[1-4]|klausur|klassenarbeit|prufung)\b[^,;.!?]*\b(?:cancelad|suspens|abgesagt|entfallt|fallt aus)|\bcancelad\w* (?:a |o )?(?:provas?|avaliac\w+|testes?|simulados?|exames?|p[1-4]|av[1-4]|klausur|klassenarbeit|prufung)\b/;
const isOff = (title: string) => TEST_OFF.test(title) && !/remarc|adiad|transferid|nova data|verschoben/.test(title);
/** By the title: a test word opens it or one of its clauses. When in doubt it is a lesson, which stays visible when late. */
export const looksLikeTest = (task: Pick<NormalizedTask, 'title'>) => {
  const title = normalize(task.title);
  return !HOMEWORK_TITLE.test(title) && !HOMEWORK_ABOUT_TEST.test(title) && !isOff(title) && title.split(/[:;,.|!?()[\]]|\s[-–—]|[-–—]\s/).some((clause) => TEST_CLAUSE.test(clause));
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
