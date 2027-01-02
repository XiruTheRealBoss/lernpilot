/**
 * Parser de linguagem natural (pt-BR) para extrair tarefas implícitas de avisos de professoras.
 * Detecta menções a lições, entregas, provas e datas dentro do texto livre de anúncios.
 */

import type { CourseInfo, NormalizedAnnouncement, NormalizedTask } from '../types';
import { getDaysRemaining, getUrgencyLevel } from './dateUtils';

// ---- Constantes de detecção ----

const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  segunda: 1, 'segunda-feira': 1,
  terça: 2, terca: 2, 'terça-feira': 2, 'terca-feira': 2,
  quarta: 3, 'quarta-feira': 3,
  quinta: 4, 'quinta-feira': 4,
  sexta: 5, 'sexta-feira': 5,
  sábado: 6, sabado: 6,
};

const MONTHS: Record<string, number> = {
  janeiro: 0, fevereiro: 1, março: 2, marco: 2, abril: 3,
  maio: 4, junho: 5, julho: 6, agosto: 7, setembro: 8,
  outubro: 9, novembro: 10, dezembro: 11,
};

/** Indicadores de que a frase contém uma tarefa/lição. */
const TASK_PATTERNS = [
  /li[çc][aã]o\s+de\s+casa/i,
  /\bli[çc](?:[aã]o|[oõ]es)\b/i,
  /exerc[ií]cios?/i,
  /\batividades?\b/i,
  /\btrabalhos?\b/i,
  /\btarefas?\b/i,
  /reda[çc](?:[aã]o|[oõ]es)/i,
  /\blista\s+(?:d[aeo]\b|\d)/i,
  /relat[oó]rio/i,
  /\bpesquisas?\b/i,
  /\bprojetos?\b/i,
  /\bprovas?\b/i,
  /\btest[ae]s?\b/i,
  /\bentreg(?:ar|uem?)\b/i,
  /\bentregas?\b/i,
  /\bprazos?\b/i,
  /\bfazer\s+(os?\s+)?(exerc|ativ|lista|quest)/i,
  /\bresolv(?:er|am?)\b/i,
  /\brespond(?:er|am?)\b/i,
  /\btra(?:zer|gam?)\b/i,
  /\bestud(?:[ae]r|em?)\b/i,
  /\b(?:fa[çc]am?|fazer|leiam?|ler|copi(?:ar|em)|termin(?:ar|em)|revis(?:ar|em))\b.*\b(?:p[aá]g(?:ina)?s?|cap[ií]tulos?|textos?|livro|apostila|caderno|resumo|mapa)\b/i,
];

// ---- Parsing de datas ----

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function nextOccurrenceOfWeekday(weekday: number, from: Date): Date {
  const result = new Date(from);
  const daysAhead = ((weekday - from.getDay() + 7) % 7) || 7;
  result.setDate(result.getDate() + daysAhead);
  result.setHours(23, 59, 0, 0);
  return result;
}

/** Creates a local calendar date without silently rolling nonexistent dates into another month. */
function calendarDate(year: number, month: number, day: number): Date | null {
  if (![year, month, day].every(Number.isInteger) || year < 1 || year > 9999
    || month < 0 || month > 11 || day < 1 || day > 31) return null;
  const result = new Date(0);
  result.setFullYear(year, month, day);
  result.setHours(23, 59, 0, 0);
  return result.getFullYear() === year && result.getMonth() === month && result.getDate() === day ? result : null;
}

/** A date without a year: "10/01" in a notice from December is next January, and "15/12" in one from January is last December. */
function dateWithoutYear(month: number, day: number, reference: Date): Date | null {
  const date = calendarDate(reference.getFullYear(), month, day);
  if (!date) { // 29/02 in a notice from the year before
    const next = calendarDate(reference.getFullYear() + 1, month, day);
    return next && next.getTime() - reference.getTime() < 183 * 86_400_000 ? next : null;
  }
  const days = (date.getTime() - reference.getTime()) / 86_400_000;
  return days < -183 ? calendarDate(reference.getFullYear() + 1, month, day)
    : days > 274 ? calendarDate(reference.getFullYear() - 1, month, day) : date;
}

// "segunda lista" and "quinta parte" count things, they are not weekdays; "para sexta lista 3" and "segunda entregar" are.
// "para segunda prova" is still the second test. terça, sábado and domingo never count anything ("third" is "terceira").
const COUNTED = 'lista|parte|etapa|avaliacao|fase|unidade|atividade|tarefa|licao|aula|chamada|versao|redacao|questao';
const weekdayPattern = (name: string) => {
  if (!/segunda|quarta|quinta|sexta/.test(name)) return new RegExp(`\\b${name}\\b`);
  const [before, after, counted] = /quinta|sexta/.test(name)
    ? ['para|pra|ate|na', '', COUNTED]
    : ['para|pra|ate', '(?=\\s+(?:lista|atividade|tarefa|licao)\\b)', `${COUNTED}|prova|entrega`];
  return new RegExp(`\\b${name}\\b(?:(?<=\\b(?:${before})\\s+${name})${after}|(?!\\s+(?:${counted})\\b))`);
};
const WEEKDAY_PATTERNS = Object.entries(WEEKDAYS).filter(([name]) => /^[a-z]+$/.test(name))
  .map(([name, weekday]) => [weekdayPattern(name), weekday] as const);
// "exercícios 3/4", "página 10/11" and "vale 1/3 da nota" are not dates
const DAY_MONTH = /(?<![\d/]|\b(?:exercicios?|ex|questao|questoes|paginas?|pag|pg|capitulos?|cap|valem?)\.?\s*)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?!\d|\s*d[ao]s?\s+(?:nota|media|total)\b)/;

/** The text after "para" is cut short, so it may end at "semana que". */
const NEXT_WEEK = /\bpro?xima\s+semana\b|\bsemana\s+que(?:\s+vem\b|$)/;

const HAND_IN = /\bentreg|\btra(?:zer|gam?)\b|\bdevolv|\bassinad/;

/** Inferred dates remain suggestions; null publication time prevents guessing relative dates. */
export function parseDateFromText(text: string, reference: Date | null = new Date()): Date | null {
  const norm = normalize(text);
  // "Prova na sexta, matéria até segunda": for a test, "até" says what it covers, unless something is handed in
  const covers = norm.search(/\bate\b/);
  const day = covers > 0 && norm.search(ANY_TEST_WORD) >= 0 && !HAND_IN.test(norm) && dateIn(norm.slice(0, covers), reference);
  if (day) return day;
  // "Lista da aula do dia 3 para amanhã": the deadline is what follows "até" or "para", if that is a date.
  for (const marker of [/\bate\b/g, /\b(?:para|pra)\b(?!\s+quem\b)/g]) {
    for (const { index } of norm.matchAll(marker)) {
      // "para a prova de quarta da semana que vem" is not cut before the week
      const date = dateIn(/^\S+(?:\s+\S+){0,5}(?:\s+(?:d?[ao]\s+)?(?:proxima\s+)?semana(?:\s+que\s+vem)?\b)?/.exec(norm.slice(index))![0], reference);
      if (date) return date;
    }
  }
  return dateIn(norm, reference);
}

function dateIn(norm: string, reference: Date | null): Date | null {
  const validReference = reference && Number.isFinite(reference.getTime()) ? reference : null;

  // An explicit date takes precedence over weekday/relative words in the same message.
  const dmMatch = norm.match(DAY_MONTH);
  if (dmMatch) {
    const [day, month] = [Number(dmMatch[1]), Number(dmMatch[2]) - 1];
    if (!dmMatch[3]) return validReference && dateWithoutYear(month, day, validReference);
    if (![2, 4].includes(dmMatch[3].length)) return null;
    const year = Number(dmMatch[3]);
    return calendarDate(year < 100 ? year + 2000 : year, month, day);
  }

  for (const [monthName, monthIdx] of Object.entries(MONTHS)) {
    const match = norm.match(new RegExp('(\\d{1,2})\\s+de\\s+' + monthName + '\\b(?:\\s+de\\s+(\\d{4})\\b)?'));
    if (match?.[2]) return calendarDate(Number(match[2]), monthIdx, Number(match[1]));
    if (match) return validReference && dateWithoutYear(monthIdx, Number(match[1]), validReference);
  }
  if (!validReference) return null;

  // "Tragam amanhã a lista do dia 3": that day is only the deadline when nothing else is.
  const tomorrow = /\bamanha\b/.test(norm);
  const diaMatch = norm.match(tomorrow ? /(?<!\bd[ao]\s+)\bdia\s+(\d{1,2})\b/ : /\bdia\s+(\d{1,2})\b/);
  if (diaMatch) {
    // the next month that has that day: no two in a row go without a 31st or a 30th
    for (let ahead = 0; ahead <= 2; ahead++) {
      const month = new Date(validReference.getFullYear(), validReference.getMonth() + ahead, 1);
      const result = calendarDate(month.getFullYear(), month.getMonth(), Number(diaMatch[1]));
      if (result && result >= validReference) return result;
    }
    return null;
  }

  let offset: number | null = null;
  if (/depois\s+de\s+amanha/.test(norm)) offset = 2;
  else if (tomorrow) offset = 1;
  else if (/\bhoje\b/.test(norm) && !/\bn[ao]\s+(?:proxim[ao]\s+)?(?:domingo|segunda|terca|quarta|quinta|sexta|sabado)\b(?!\s+parte)/.test(norm)) offset = 0; // "hoje vimos frações, prova na sexta"
  const weekday = WEEKDAY_PATTERNS.find(([pattern]) => pattern.test(norm))?.[1];
  if (offset === null && NEXT_WEEK.test(norm)) {
    // "na próxima semana, quarta-feira" is the Wednesday of that week, which begins on Monday
    offset = weekday === undefined ? 7 : 7 - (validReference.getDay() + 6) % 7 + (weekday + 6) % 7;
  }
  if (offset !== null) {
    const result = new Date(validReference);
    result.setDate(result.getDate() + offset);
    result.setHours(23, 59, 0, 0);
    return result;
  }

  return weekday === undefined ? null : nextOccurrenceOfWeekday(weekday, validReference);
}

const TEST_WORD = String.raw`(?:provas?|avaliac\w+|testes?|simulados?|exames?|p[1-4]|av[1-4]|klausur|klassenarbeit|prufung)`;
const EVENT = String.raw`(?:aula|passeio|reuniao|saida|excursao|visita|palestra|festa|jogo|treino|monitoria|evento|feira|plantao|atividade|trabalho|entrega)s?`;
/** Where the sentence turns to something else that can be off: "prova sexta e a aula de segunda foi cancelada". */
const OTHER_THING = String.raw`\be\s+(?:[ao]s?\s+(?!d[aeo]s?\b)\w|${EVENT}\b)|\b(?:mas|porque|pois)\s+(?!(?:(?:infelizmente|ela|ele|ja|agora)\s+)?(?:foi|esta|sera|vai ser)\b)`;
/** "A prova e a aula foram canceladas": one plural for both. Not after "teremos", which says that the test takes place. */
const BOTH_OFF = String.raw`(?<!\b(?:tem|temos|tera|teremos|terao|ha|havera|ter|faremos|fazer)\s+(?:[ao]s?\s+|uma?\s+)?)\b${TEST_WORD}(?:\s+d[aeo]s?\s+[\w/-]+)*\s+e\s+(?:(?!\bsobre\b)[^,;.!?:()])*(?<!\bnao (?:foram |estao |serao )?)\b(?:cancelad|suspens)[ao]s\b`;
/** That other thing with its own day, which is not the day of the test */
const OTHER_OFF = new RegExp(String.raw`(?:${OTHER_THING}|(?:^|,)\s*(?:[ao]s?\s+)?${EVENT}\b)[^,;.!?:()]*\b(?:cancelad|suspens)[ao]s?\b`, 'g');
/** Called off, unless the same text gives it another day. "Prova sobre soluções e suspensões" is still a test. */
const TEST_OFF = new RegExp(String.raw`\bnao (?:ha|havera|tem|tera|teremos|vai ter) (?:a |mais )?${TEST_WORD}\b|\b${TEST_WORD}\b(?:(?!\bsobre\b|${OTHER_THING})[^,;.!?:()])*(?:[:(]\s*)?(?<!\bnao (?:foi |esta |sera |e )?)\b(?:cancelad[ao]s?|suspens[ao]s?|abgesagt|entfallt|fallt aus)\b|\bcancelad\w* (?:a |o )?${TEST_WORD}\b|${BOTH_OFF}`);
/** "foi cancelada e passou para sexta": the new day is what counts. When in doubt the test stays on the list. */
const NEW_DAY = /\b(?:passou|passa|mudou|sera|ficou|fica|vai ser|nova prova)\s+(?:\w+\s+)?(?:para|pra|n[ao]|em|dia|amanha|segunda|terca|quarta|quinta|sexta|sabado|\d)/;
/** Expects normalized text. Only the start is read: the time grows with the square of the length. */
export const isCalledOff = (norm: string) => TEST_OFF.test(norm.slice(0, 5000)) && !/remarc|adiad|transferid|nova data|verschoben/.test(norm) && !NEW_DAY.test(norm);
const MOVED = /\b(?:(?:foi|foram|esta|estao)\s+(?:\w+\s+)?)?(?<!\bnao\s+(?:foi\s+|esta\s+|sera\s+)?)(?:adiad|remarcad|transferid)[ao]s?\b(?!\s+(?:para|pra)\s+(?:[ao]\s+)?(?:sala|auditorio|ginasio|quadra|laboratorio))|\bnova\s+data\b/;
const A_DAY = String.raw`(?:dia\s+)?(?:\d{1,2}(?:/\d|\s+de\s|\b)|(?:proxim[ao]\s+)?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)\b|amanha\b|hoje\b)`;
const HAS_DAY = new RegExp(String.raw`\b${A_DAY}`);
/** "do dia 12/03", "de sexta": the day something had, not the one it gets */
const OLD_DAY = new RegExp(String.raw`\bd[aeo]\s+${A_DAY}(?:\d*(?:/\d+)?)(?:-feira)?`, 'g');
const WENT_TO = new RegExp(String.raw`\b(?:passou|mudou|ficou)\s+(?:\w+\s+)?(?:para|pra)\s+(?:[ao]\s+)?${A_DAY}`);
const TASK_NOUN = /\b(?:entregas?|trabalhos?|listas?|licao|licoes|tarefas?|atividades?|aulas?|passeios?|reuniao|reunioes|apresentac\w+|excurs\w+|visitas?|palestras?|festas?|jogos?)\b/;
/** The part of a normalized text that says the day of what was put off: "a prova do dia 12 foi adiada para o dia 19". */
const newDayIn = (norm: string) => {
  const text = norm.slice(0, 5000);
  const moved = MOVED.exec(text) ?? WENT_TO.exec(text);
  const aboutTest = text.search(ANY_TEST_WORD) >= 0;
  const from = (index: number) => `${aboutTest ? 'prova ' : ''}${text.slice(index)}`; // still a test for whoever reads "até"
  if (moved) {
    const before = text.slice(0, moved.index);
    const part = Math.max(before.lastIndexOf(','), before.lastIndexOf(';'), before.lastIndexOf('.'), before.lastIndexOf(' e '));
    // "Prova na sexta, e a entrega do trabalho foi adiada para segunda": the test stays where it was
    if (part > 0 && !/^(?:foram|estao)|^\w+[ao]s\b/.test(moved[0]) && TASK_NOUN.test(before.slice(part))
      && before.slice(part).search(ANY_TEST_WORD) < 0 && before.search(ANY_TEST_WORD) >= 0) return before.slice(0, part);
    const after = text.slice(moved.index);
    // "No dia 19/03 teremos a prova que foi adiada": the day before the word is the new one
    if (/\bque\s+$/.test(before) && !HAS_DAY.test(after.replace(OLD_DAY, '')) && HAS_DAY.test(before.replace(OLD_DAY, ''))) return before.replace(OLD_DAY, '');
    // "No dia 19/03 faremos a prova adiada": the same without "foi" and with no day after it
    if (/^(?:foi|foram|esta|passou|mudou|ficou)/.test(moved[0]) || HAS_DAY.test(after)) return from(moved.index);
  }
  return TEST_OFF.test(text) ? from(Math.max(0, text.search(NEW_DAY))) : text.replace(OTHER_OFF, '');
};
const ANY_TEST_WORD = new RegExp(String.raw`\b${TEST_WORD}\b`, 'g');

/** The chapters, units or pages a notice names for a test: "capítulos 3 e 4". */
export const coveredIn = (text: string) => text.slice(0, 5000).match(/\b(?:cap[íi]tulos?|unidades?|m[óo]dulos?|p[áa]ginas?|kapitel|seiten?)\s+\d+(?:\s*(?:,|[-–]|\b(?:e|a|até|und|bis)\b)\s*\d+)*/gi) ?? [];

// ---- Extração de tarefas ----

interface ExtractedTaskData {
  title: string;
  description: string;
  dueDate: Date | null;
}

/** Tenta criar um título curto e legível a partir da frase. */
function buildTitle(sentence: string): string {
  const clean = sentence.replace(/\s+/g, ' ').trim();
  // Remove frases de contexto genéricas do início
  const stripped = clean
    .replace(/^(pessoal|turma|gente|galera|atenção|atenção turma|lembrete)[,!:]?\s*/i, '')
    .replace(/^(não esqueçam?|lembrem|lembra)[^:]*:\s*/i, '')
    // the list already says the day, and "amanhã" was written on another one
    .replace(/\s*(?:\b(?:para|pra|até|de)\s+)?\b(?:depois\s+de\s+)?amanhã(?![\p{L}])/iu, '').replace(/^[\s,:;]+/, '');
  const result = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  return result.length > 80 ? result.slice(0, 77) + '...' : result;
}

/**
 * Analisa o texto de um aviso e extrai tarefas implícitas.
 * Retorna array de tarefas encontradas (vazio se nenhuma detectada).
 */
/** Padrões que indicam frases de consequência/condição, não tarefas reais. */
const EXCLUSION_PATTERNS = [
  /^quem\s+(n[aã]o\s+)?/i,        // "Quem não entregar..."
  /^se\s+(n[aã]o\s+)?/i,           // "Se não fizer..."
  /^caso\s+/i,                      // "Caso não..."
  /perde\s+(nota|ponto)/i,          // "...perde nota"
  /ser[aá]\s+descontado/i,
  /ficar[aá]\s+sem\s+nota/i,
];

export function extractTasksFromAnnouncementText(text: string, reference: Date | null = new Date()): ExtractedTaskData[] {
  // Quebra em frases por pontuação ou quebras de linha
  const sentences = text
    .split(/(?<=[.!?\n])\s+|[\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 15); // mínimo 15 chars para evitar fragmentos

  const results: ExtractedTaskData[] = [];
  const seen = new Set<string>();

  for (const sentence of sentences) {
    const hasTask = TASK_PATTERNS.some((re) => re.test(sentence));
    if (!hasTask) continue;

    // Ignora frases de consequência, não são tarefas
    const isExclusion = EXCLUSION_PATTERNS.some((re) => re.test(sentence));
    if (isExclusion) continue;

    // "A prova de sexta foi cancelada." asks for nothing, unless the sentence also has homework
    const norm = normalize(sentence);
    if (isCalledOff(norm) && !TASK_PATTERNS.some((re) => re.test(norm.replace(ANY_TEST_WORD, '')))) continue;

    // Tenta achar data na própria frase, depois no texto completo
    const ownDate = parseDateFromText(newDayIn(norm), reference);
    if (results.length >= 2 && !ownDate) continue; // a long notice repeats itself; only a sentence with its own day adds a third
    const found = ownDate ?? parseDateFromText(newDayIn(normalize(text)), reference);
    // "Vista da prova de 15/12" in January tells of a day that is over: no deadline
    const dueDate = found && reference && found < reference ? null : found;

    const title = buildTitle(sentence);
    // Só a frase inteira repetida é duplicata: "página 10" e "página 22" são duas lições
    if (seen.has(norm)) continue;
    seen.add(norm);

    // "Revisem os capítulos 3 e 4." right after the test says what it covers
    const next = sentences[sentences.indexOf(sentence) + 1];
    const covers = norm.search(ANY_TEST_WORD) >= 0 && next && coveredIn(next).length ? ` ${next}` : '';
    results.push({ title, description: sentence + covers, dueDate });
  }

  return results;
}

/** Converte tarefas extraídas de anúncios em NormalizedTask para exibição no dashboard. */
export function buildTasksFromAnnouncement(
  announcement: NormalizedAnnouncement,
  course: CourseInfo,
): NormalizedTask[] {
  const extracted = extractTasksFromAnnouncementText(announcement.text, announcement.creationTime);
  return extracted.map((item, index) => ({
    id: `extracted-${announcement.id}-${index}`,
    type: 'tarefa',
    title: item.title,
    description: item.description,
    courseId: course.id,
    courseName: course.name,
    teacherName: announcement.teacherName,
    dueDate: item.dueDate,
    alternateLink: announcement.alternateLink,
    materials: announcement.materials,
    status: !item.dueDate ? 'sem_data' : item.dueDate < new Date() ? 'atrasado' : 'pendente',
    urgency: getUrgencyLevel(item.dueDate),
    daysRemaining: getDaysRemaining(item.dueDate),
    creationTime: announcement.creationTime,
    fromAnnouncement: true,
    announcementId: announcement.id,
  }));
}

/** Processa uma lista de anúncios e retorna todas as tarefas extraídas. */
export function extractAllTasksFromAnnouncements(
  announcements: NormalizedAnnouncement[],
  courses: CourseInfo[],
): NormalizedTask[] {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const result: NormalizedTask[] = [];

  for (const announcement of announcements) {
    const course = courseMap.get(announcement.courseId);
    if (!course) continue;
    result.push(...buildTasksFromAnnouncement(announcement, course));
  }

  return result;
}
