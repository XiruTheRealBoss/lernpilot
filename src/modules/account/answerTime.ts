import { locale } from '../../i18n';
import { REFUSED_DAYS } from '../../shared/contracts/guardian';

export const answerTime = (iso: string) => new Date(iso).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });
/** The day a refused account is deleted. */
export const deletionDay = (refusedAt: string) => new Date(Date.parse(refusedAt) + REFUSED_DAYS * 86_400_000).toLocaleDateString(locale(), { dateStyle: 'long' });
