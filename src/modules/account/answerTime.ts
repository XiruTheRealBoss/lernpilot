import { locale } from '../../i18n';

export const answerTime = (iso: string) => new Date(iso).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });
