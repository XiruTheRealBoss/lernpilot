import { Fragment, createElement, type ReactNode } from 'react';
import { subjectName } from './subjects';

/** Languages of the interface, each named in its own language. Portuguese is the source text and needs no dictionary. */
export const LANGUAGES = { 'pt-BR': 'Português', en: 'English', de: 'Deutsch', es: 'Español' } as const;
export type Language = keyof typeof LANGUAGES;

const KEY = 'lernpilot:idioma';
const LOCALES: Record<Language, string> = { 'pt-BR': 'pt-BR', en: 'en-GB', de: 'de-DE', es: 'es-ES' };
const LOADERS = { en: () => import('./en.json'), de: () => import('./de.json'), es: () => import('./es.json') };

let current: Language = 'pt-BR';
let dictionary: Record<string, string> = {};

export const language = () => current;
/** For Intl formats: dates and numbers follow the chosen language. */
export const locale = () => LOCALES[current];

const isLanguage = (value: unknown): value is Language => Object.keys(LANGUAGES).includes(value as string);

function savedLanguage(): Language {
  try {
    const saved = localStorage.getItem(KEY);
    return isLanguage(saved) ? saved : 'pt-BR';
  } catch { return 'pt-BR'; }
}

/** Call before importing any screen, so that texts in module constants are already in the right language. */
export async function loadLanguage(next: Language = savedLanguage()) {
  try {
    dictionary = next === 'pt-BR' ? {} : (await LOADERS[next]()).default;
    current = next;
  } catch {
    dictionary = {}; // Offline or stale deploy: Portuguese still works.
    current = 'pt-BR';
  }
  if (typeof document !== 'undefined') document.documentElement.lang = current;
}

/** Saves the choice and reloads, because the texts are resolved when the screens load. */
export function chooseLanguage(next: Language) {
  try { localStorage.setItem(KEY, next); } catch { return; }
  window.location.reload();
}

/** The Portuguese text is the key. `{name}` marks a value: t('Faltam {n} dias', { n: 3 }). A value called `subject` is translated too. */
export function t(text: string, values?: Record<string, string | number>): string {
  const translated = dictionary[text] ?? text;
  return values ? translated.replace(/\{(\w+)\}/g, (mark, name: string) => name === 'subject' && values.subject !== undefined ? subjectName(String(values.subject)) : String(values[name] ?? mark)) : translated;
}

/** Like t, for a sentence with elements inside: tx('Leia a {link}.', { link: <a href="/privacidade">…</a> }). */
export function tx(text: string, values: Record<string, ReactNode>): ReactNode {
  return t(text).split(/\{(\w+)\}/).map((part, index) => createElement(Fragment, { key: index }, index % 2 ? values[part] : part));
}
