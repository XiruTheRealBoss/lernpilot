import { t } from '../i18n';

export const TERMS_PATH = '/termos';
export const PRIVACY_PATH = '/protecao-de-dados';

/** A new tab, so that nobody loses a half-filled form by reading. */
export const TermsLink = () => <a href={TERMS_PATH} target="_blank" rel="noopener">{t('Termos de uso')}</a>;
export const PrivacyLink = () => <a href={PRIVACY_PATH} target="_blank" rel="noopener">{t('Proteção de dados')}</a>;
