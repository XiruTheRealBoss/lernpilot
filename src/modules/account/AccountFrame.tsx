import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Brand } from '../../design/Brand';
import { t, tx } from '../../i18n';
import './account-design.css';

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

export function EmailField({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (value: string) => void }) {
  return (
    <div>
      <label htmlFor="account-email">{t('E-mail de teste')}</label>
      <div className="lp-account-field">
        <AccountIcon kind="user" />
        <input id="account-email" type="email" pattern=".+\.test" title={t('Use um e-mail inventado, terminado em .test.')} autoComplete="username" autoCapitalize="none" spellCheck={false}
          required maxLength={254} placeholder="aluno-a@example.test" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      </div>
    </div>
  );
}

export function PasswordField({ id, label, describedBy, value, maxLength, autoComplete, disabled, onChange }: {
  id: string; label: string; describedBy?: string; value: string; maxLength?: number;
  autoComplete: 'current-password' | 'new-password'; disabled: boolean; onChange: (value: string) => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="lp-account-field">
        <AccountIcon kind="key" />
        <input id={id} type={show ? 'text' : 'password'} minLength={12} maxLength={maxLength}
          aria-describedby={describedBy} autoComplete={autoComplete} required value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
        <button type="button" className="lp-account-password-toggle" onClick={() => setShow((current) => !current)}
          disabled={disabled} aria-label={show ? t('Esconder senha') : t('Mostrar senha')} aria-pressed={show}>
          <AccountIcon kind={show ? 'eye-off' : 'eye'} />
        </button>
      </div>
    </div>
  );
}

/** Takes the focus, because the button that caused the error was disabled meanwhile. Use the message as key. */
export function FormError({ children }: { children: string }) {
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => { note.current?.focus(); }, []);
  return <p ref={note} role="alert" tabIndex={-1} className="lp-account-error">{children}</p>;
}

/** Page around every signed-out account form: background, header and introduction. */
export function AccountFrame({ title, children }: { /** Names the browser tab, which a screen reader says first. */ title: string; children: ReactNode }) {
  useEffect(() => { document.title = `${title} - Lernpilot`; }, [title]);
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
          <a href="/?demo">{t('Ver a demonstração, sem conta')}</a>
        </section>
        <div className="lp-account-panel">
          {children}
          <p className="lp-account-safety">{t('Google e Apple ficam desativados, e o Lyceum também, a não ser que alguém o ligue neste computador. Nesta conta de teste, não use uma senha real.')}</p>
        </div>
      </main>
    </div>
  );
}
