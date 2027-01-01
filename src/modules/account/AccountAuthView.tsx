import { useState, type FormEvent } from 'react';
import { Brand } from '../../design/Brand';
import './account-design.css';
import { t, tx } from '../../i18n';

export interface AccountAuthViewProps {
  mode: 'login' | 'register';
  email: string;
  password: string;
  loading: boolean;
  busy: boolean;
  error: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onToggleMode: () => void;
}

// The Aurora layers follow site/src/pages/Login.tsx at the approved 505b162 revision.
function Aurora() {
  return (
    <div className="lp-account-aurora" aria-hidden="true">
      <div /><div /><div /><div />
      <div className="lp-account-aurora-grid" />
      <div className="lp-account-aurora-stars" />
      <div className="lp-account-aurora-shade" />
    </div>
  );
}

function AccountIcon({ kind }: { kind: 'user' | 'key' | 'eye' | 'eye-off' }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 'user' && <><circle cx="12" cy="8" r="4" /><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" /></>}
      {kind === 'key' && <path d="M15.5 3a5.5 5.5 0 0 0-4.8 8.2L3 19v2h4v-3h3v-3l3-3a5.5 5.5 0 1 0 2.5-10Z" />}
      {(kind === 'eye' || kind === 'eye-off') && <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></>}
      {kind === 'eye-off' && <path d="M3 3l18 18" />}
    </svg>
  );
}

/** What the account keeps, in full, and who allows it. A change of meaning also changes ACCOUNT_TERMS and private.account_terms(). */
export function AccountTerms({ disabled }: { disabled: boolean }) {
  return <>
    <p>{t('Esta conta guarda neste computador o seu e-mail, o que você escrever nela e quem autorizou, com a data. Outros alunos não veem. Quem cuida deste computador pode ver.')}</p>
    <details className="lp-account-terms">
      <summary>{t('Privacidade desta conta')}</summary>
      <ul>
        <li>{t('O que fica guardado: e-mail, senha embaralhada, datas de entrada, matérias, notas, metas, provas e lições. E também quem autorizou a conta, quando, e a versão deste texto.')}</li>
        <li>{t('Onde: no banco de dados deste computador. Ninguém usa esses dados para anúncios nem para inteligência artificial.')}</li>
        <li>{t('Por quanto tempo: até você excluir a conta. Ela não é apagada sozinha.')}</li>
        <li>{t('Notas do Lyceum só entram se você conectar o Lyceum. Essa leitura pede outra autorização.')}</li>
        <li>{t('Seus direitos: na página Lições, em “Seus dados”, você ou o seu responsável pode ver, baixar e apagar tudo. Excluir a conta também retira a autorização. É preciso a senha da conta; se você esqueceu, peça a quem cuida deste computador.')}</li>
        <li>{t('Ainda falta definir um adulto responsável pelos dados e um e-mail de contato. Por isso, use só dados de teste.')}</li>
      </ul>
    </details>
    <fieldset className="lp-account-consent" disabled={disabled}>
      <legend>{t('Quem autoriza esta conta?')}</legend>
      <label><input type="radio" name="allowed-by" value="guardian" required /><span>{t('Meu responsável já autorizou. Tenho menos de 18 anos.')}</span></label>
      <label><input type="radio" name="allowed-by" value="adult" required /><span>{t('Eu mesmo. Tenho 18 anos ou mais.')}</span></label>
    </fieldset>
  </>;
}

export function AccountAuthView({
  mode, email, password, loading, busy, error, onEmailChange, onPasswordChange, onSubmit, onToggleMode,
}: AccountAuthViewProps) {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <div className="lp-account">
      <Aurora />
      <header className="lp-account-header">
        <div className="lp-account-header-inner">
          <Brand />
          <nav className="lp-account-site-nav" aria-label={t('Site')}>
            <a href="/#recursos">{t('Recursos')}</a>
            <a href="/#como">{t('Como funciona')}</a>
            <a href="/#privacidade">{t('Privacidade')}</a>
          </nav>
          <a className="lp-account-home-link" href="/">{t('Página inicial')}</a>
        </div>
      </header>
      <main className="lp-account-grid">
        <section className="lp-account-intro" aria-labelledby="account-pitch">
          <h1 id="account-pitch">{tx('Notas, provas e lições {screen}.', { screen: <span>{t('numa tela só')}</span> })}</h1>
          <p>{t('Organize sua rotina escolar em um ambiente de teste com dados fictícios.')}</p>
          <dl className="lp-account-sources">
            <div><dt>{tx('Conta de teste {detail}', { detail: <span>{t('Lições e notas manuais no servidor local')}</span> })}</dt><dd>{t('Local')}</dd></div>
            <div><dt>{tx('Demonstração {detail}', { detail: <span>{t('Agenda, provas e estatísticas de exemplo')}</span> })}</dt><dd>{t('Offline')}</dd></div>
            <div><dt>{tx('Integrações escolares {detail}', { detail: <span>{t('Google e Apple')}</span> })}</dt><dd>{t('Desativadas')}</dd></div>
          </dl>
          <a href="/?demo">{t('Abrir demonstração offline separada')}</a>
        </section>
        <div className="lp-account-panel">
          {error && <p role="alert" className="lp-account-error">{error}</p>}
          {loading ? <p role="status">{t('Verificando sessão…')}</p> : (
            <section className="lp-account-login" aria-label={t('Autenticação de teste')}>
              <h2>{mode === 'login' ? t('Entrar') : t('Criar conta de teste')}</h2>
              <p>{t('Use só um e-mail e uma senha de teste.')}</p>
              <form onSubmit={onSubmit}>
                <div>
                  <label htmlFor="account-email">{t('E-mail de teste terminado em .test')}</label>
                  <div className="lp-account-field">
                    <AccountIcon kind="user" />
                    <input id="account-email" type="email" pattern=".+\.test" title={t('E-mail de teste terminado em .test')} autoComplete="username" autoCapitalize="none" spellCheck={false}
                      required maxLength={254} placeholder="aluno-a@example.test" value={email} onChange={(e) => onEmailChange(e.target.value)} disabled={busy} />
                  </div>
                </div>
                <div>
                  <label htmlFor="account-password">{t('Senha de teste (mínimo 12 caracteres)')}</label>
                  <div className="lp-account-field">
                    <AccountIcon kind="key" />
                    <input id="account-password" type={showPassword ? 'text' : 'password'} minLength={12} maxLength={128}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required value={password}
                      onChange={(e) => onPasswordChange(e.target.value)} disabled={busy} />
                    <button type="button" className="lp-account-password-toggle" onClick={() => setShowPassword((value) => !value)}
                      disabled={busy} aria-label={showPassword ? t('Esconder senha') : t('Mostrar senha')} aria-pressed={showPassword}>
                      <AccountIcon kind={showPassword ? 'eye-off' : 'eye'} />
                    </button>
                  </div>
                </div>
                {mode === 'register' && <AccountTerms disabled={busy} />}
                <button type="submit" disabled={busy} className="lp-account-cta">{busy ? t('Aguarde…') : mode === 'login' ? t('Entrar') : t('Criar conta de teste')}</button>
              </form>
              <button type="button" disabled={busy} className="lp-account-link" onClick={() => { setShowPassword(false); onToggleMode(); }}>
                {mode === 'login' ? t('Criar uma conta de teste') : t('Já tenho uma conta de teste')}
              </button>
              <p><a href="/account">{t('Já entrei: recarregar')}</a></p>
            </section>
          )}
          <p className="lp-account-safety">{t('Google e Apple ficam desativados, e o Lyceum também, a não ser que alguém o ligue neste computador. Nesta conta de teste, não use uma senha real.')}</p>
        </div>
      </main>
    </div>
  );
}
