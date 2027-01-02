import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Brand, BrandMark } from './Brand';
import { t, tx } from '../i18n';
import { PrivacyLink, TermsLink } from './LegalLinks';
import { LanguageSelect } from '../i18n/LanguageSelect';
import { useUnsaved } from '../infrastructure/profileStorage';
import { useFit } from './useFit';

export interface DesignNavItem {
  id: string;
  label: string;
  href: string;
  onSelect?: () => void;
}

/** A menu section. Its first page opens from the menu; further pages appear as tabs inside the section. */
export interface DesignSection {
  id: string;
  label: string;
  pages: readonly [DesignNavItem, ...DesignNavItem[]];
}

interface DesignShellProps {
  /** Id of the page on screen; the section containing it is lit in the menu. */
  active: string;
  sections: readonly DesignSection[];
  children: ReactNode;
  mode: 'demo' | 'account';
  /** Demo page with the wide two-column layout and the navy route under the top bar. */
  wide?: boolean;
  /** Account or profile page, reached from the icon in the top bar. */
  account?: DesignNavItem;
  /** Way out of the app area (top bar icon). The demo already offers it in its banner. */
  exit?: { label: string; href: string };
  controls?: ReactNode;
  /** Sits in the footer, e.g. the way to the team. */
  help?: ReactNode;
}

const CALENDAR = 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M3 9h18 M8 2v3 M16 2v3 M9 15l2 2 4-4';
const ICON_PATHS = {
  // Lucide (ISC), the same as on the site
  central: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8 M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  licoes: CALENDAR,
  tasks: CALENDAR,
  provas: 'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2 M12 11h4 M12 16h4 M8 11h.01 M8 16h.01',
  notas: 'M12 5v16 M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z',
  avisos: 'M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14 M8 6v8',
  account: 'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2',
} satisfies Record<string, string>;

function NavIcon({ name, size = 22 }: { name: string; size?: number }) {
  const path = ICON_PATHS[name as keyof typeof ICON_PATHS] ?? ICON_PATHS.central;
  return (
    <svg aria-hidden="true" className="lp-design-nav-icon" viewBox="0 0 24 24" width={size} height={size} fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

/** Link or button, as the caller decides: onSelect keeps navigation inside the app. */
function NavEntry({ item, current, className, label, children }: {
  item: DesignNavItem;
  current: boolean;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  const common = { className, 'aria-current': current ? 'page' as const : undefined, 'aria-label': label };
  return item.onSelect
    ? <button type="button" {...common} onClick={item.onSelect}>{children}</button>
    : <a href={item.href} {...common}>{children}</a>;
}

/** Presentation only. Callers remain responsible for destinations and account state. */
export function DesignShell({ active, sections, children, mode, wide = false, account, exit, controls, help }: DesignShellProps) {
  const contentId = useId();
  const current = sections.find((section) => section.pages.some((page) => page.id === active));
  const menu = useFit(current?.id);
  const title = [...sections.flatMap((section) => section.pages), ...(account ? [account] : [])].find((page) => page.id === active)?.label;
  useEffect(() => { if (title) document.title = `${title} - Lernpilot`; }, [title]);
  const tabs = useRef<HTMLElement>(null);
  // On a narrow phone the tabs scroll sideways: the open one must be in view.
  useEffect(() => {
    const row = tabs.current, tab = row?.querySelector('[aria-current]');
    if (row && tab) row.scrollLeft += tab.getBoundingClientRect().right - row.getBoundingClientRect().right;
  }, [active]);
  const demo = mode === 'demo';
  const { unsaved } = useUnsaved();
  const home = sections[0]?.pages[0];

  return (
    <div className="lp-design-shell">
      <a className="lp-design-skip" href={`#${contentId}`}>{t('Pular para o conteúdo')}</a>
      <header className={`lp-design-appbar ${wide ? '!border-transparent' : ''}`}>
        {/* inside the demo the brand goes to Início, not out to the public page; that is what "Sair" is for */}
        {demo && home ? <Brand href={home.href} onClick={(event) => {
          if (!home.onSelect || event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          home.onSelect();
          document.documentElement.scrollTop = 0;
        }} /> : <Brand />}
        <div className="lp-design-appbar-actions">
          {controls}
          {account && (
            <NavEntry item={account} current={active === account.id} className="lp-design-icon-link" label={account.label}>
              <NavIcon name="account" size={20} />
            </NavEntry>
          )}
          {exit && (
            <a href={exit.href} className="lp-design-icon-link" aria-label={exit.label}>
              <NavIcon name="central" size={20} />
            </a>
          )}
        </div>
      </header>
      {/* before the page, so that the keyboard reaches the sections first; it stays fixed at the bottom */}
      {sections.length > 0 && <nav aria-label={t('Seções')} className="lp-design-tabbar">
        <div ref={menu} style={{ gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` }}>
          {sections.map((section) => (
            <NavEntry key={section.id} item={section.pages[0]} current={section === current}>
              <NavIcon name={section.id} />
              <span>{section.label}</span>
            </NavEntry>
          ))}
        </div>
      </nav>}
      <div className={`lp-design-workspace ${wide ? 'lp-design-wide' : demo ? 'lp-design-demo' : ''}`}>
        {demo && (
          <div className="lp-design-demo-banner">
            <span role="status">{tx('{demo} Dados inventados: não digite nada real.', { demo: <strong className="hidden sm:inline">{t('Demonstração.')}</strong> })}</span>
            <a href="/" aria-label={t('Sair da demonstração')}>{t('Sair')}</a>
          </div>
        )}
        {unsaved && <p role="alert" className="mx-4 mb-3 rounded-card border border-borda bg-card p-3 text-sm text-texto">{t('Não deu para salvar neste navegador. O que você mudou agora some quando esta página fechar ou recarregar.')}</p>}
        <main id={contentId} tabIndex={-1} className={mode === 'account' ? 'lp-design-content lp-design-account' : 'lp-design-content'}>
          {current && current.pages.length > 1 && (
            <nav ref={tabs} aria-label={current.label} className="lp-design-subnav">
              {current.pages.map((page) => (
                <NavEntry key={page.id} item={page} current={page.id === active}>{page.label}</NavEntry>
              ))}
            </nav>
          )}
          {children}
        </main>
        <footer className="lp-design-footer">
          {demo ? <span className="inline-flex items-center gap-2">{tx('{brand} Não é um app oficial da escola. © {year}', { brand: <BrandMark />, year: new Date().getFullYear() })}</span>
            : <><BrandMark />{' '}{t('Aplicação local de testes.')}</>}
          <span className="lp-design-legal"><TermsLink /><PrivacyLink /></span>
          {demo && account && <NavEntry item={account} current={false} className="min-h-11 content-center underline underline-offset-4">{t('Privacidade')}</NavEntry>}
          {help}
          <LanguageSelect className={`lp-design-language ${demo ? 'sm:ml-auto' : 'ml-auto'}`} />
        </footer>
      </div>
    </div>
  );
}
