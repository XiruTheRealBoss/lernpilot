import { LANGUAGES, chooseLanguage, language, t, type Language } from './index';

export function LanguageSelect({ className }: { className?: string }) {
  return (
    <select aria-label={t('Idioma')} className={className} value={language()} onChange={(event) => chooseLanguage(event.target.value as Language)}>
      {Object.entries(LANGUAGES).map(([id, name]) => <option key={id} value={id} lang={id}>{name}</option>)}
    </select>
  );
}
