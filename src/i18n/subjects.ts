// Imports nothing but the dictionary: `t` uses this file, and any screen text loaded from here would come out in Portuguese.
import { language, t } from './index';

/** Canonical subject → words that point to it (already accent-free, lowercase). */
// Includes the German names used in bilingual schools ("Física / Physik").
const ALIASES: Record<string, string[]> = {
  Matemática: ['matematica', 'mat', 'algebra', 'geometria', 'mathematik', 'mathe', 'mathematics', 'maths', 'math', 'matematicas'],
  Português: ['portugues', 'port', 'lingua portuguesa', 'gramatica', 'portugiesisch', 'portuguese'],
  Redação: ['redacao'],
  Literatura: ['literatura', 'lit'],
  História: ['historia', 'hist', 'geschichte', 'history'],
  Geografia: ['geografia', 'geo', 'geographie', 'erdkunde', 'geography'],
  Biologia: ['biologia', 'bio', 'biologie', 'biology'],
  Química: ['quimica', 'qui', 'chemie', 'chemistry'],
  Física: ['fisica', 'fis', 'physik', 'physics'],
  Inglês: ['ingles', 'english', 'lingua inglesa', 'englisch'],
  Alemão: ['alemao', 'deutsch', 'lingua alema', 'german', 'aleman'],
  Espanhol: ['espanhol', 'spanisch', 'spanish', 'espanol'],
  Filosofia: ['filosofia', 'filo', 'philosophie', 'philosophy'],
  Sociologia: ['sociologia', 'socio'],
  Artes: ['artes', 'arte', 'kunst'],
  Música: ['musica', 'musik'],
  'Educação Física': ['educacao fisica', 'ed fisica', 'ed. fisica', 'sport'],
  Ciências: ['ciencias'],
};

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** The subject in the student's language. A name we do not know, and every name in Portuguese, stays as the school wrote it. */
export function subjectName(name: string): string {
  if (language() === 'pt-BR') return name;
  const names: Record<string, string> = {
    Matemática: t('Matemática'),
    Português: t('Português'),
    Redação: t('Redação'),
    Literatura: t('Literatura'),
    História: t('História'),
    Geografia: t('Geografia'),
    Biologia: t('Biologia'),
    Química: t('Química'),
    Física: t('Física'),
    Inglês: t('Inglês'),
    Alemão: t('Alemão'),
    Espanhol: t('Espanhol'),
    Filosofia: t('Filosofia'),
    Sociologia: t('Sociologia'),
    Artes: t('Artes'),
    Música: t('Música'),
    'Educação Física': t('Educação Física'),
    Ciências: t('Ciências'),
    'Ensino Religioso': t('Ensino Religioso'),
  };
  // "Física / Physik" is one subject in two languages, "Matemática II" keeps its number
  const [, base, level = ''] = /^(.*?)(\s+(?:\d+|[IVX]+))?$/s.exec(name.split('/')[0].trim())!;
  const known = Object.keys(names).find((k) => plain(k) === plain(base) || ALIASES[k]?.includes(plain(base)));
  return known ? names[known] + level : name;
}
