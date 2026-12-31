import { useId, type ReactNode } from 'react';
import { Brand, BrandMark } from './Brand';
import { t, tx } from '../i18n';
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
}

const ICON_PATHS = {
  central: 'M3 11l9-8 9 8 M5 9.5V21h5v-6h4v6h5V9.5',
  licoes: 'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5 M8 15l2 2 5-5',
  tasks: 'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5 M8 15l2 2 5-5',
  provas: 'M9 3h6v4H9z M8 5H5v16h14V5h-3 M8 11h8 M8 15h8',
  notas: 'M3 5a10 10 0 0 1 9 2 10 10 0 0 1 9-2v14a10 10 0 0 0-9 2 10 10 0 0 0-9-2z M12 7v14',
  avisos: 'M3 10v4h4l10 4V6L7 10H3z M7 14l2 5',
  account: 'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2',
  exit: 'M15 4h4v16h-4 M10 8l-4 4 4 4 M6 12h11',
} satisfies Record<string, string>;

function NavIcon({ name, size = 22 }: { name: string; size?: number }) {
  const path = ICON_PATHS[name as keyof typeof ICON_PATHS] ?? ICON_PATHS.central;
  return (
    <svg aria-hidden="true" className="lp-design-nav-icon" viewBox="0 0 24 24" width={size} height={size} fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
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
export function DesignShell({ active, sections, children, mode, wide = false, account, exit, controls }: DesignShellProps) {
  const contentId = useId();
  const current = sections.find((section) => section.pages.some((page) => page.id === active));
  const menu = useFit(current?.id);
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
              <NavIcon name="exit" size={20} />
            </a>
          )}
        </div>
      </header>
      {/* before the page, so that the keyboard reaches the sections first; it stays fixed at the bottom */}
      <nav aria-label={t('Seções')} className="lp-design-tabbar">
        <div ref={menu} style={{ gridTemplateColumns: `repeat(${sections.length}, auto)` }}>
          {sections.map((section) => (
            <NavEntry key={section.id} item={section.pages[0]} current={section === current}>
              <NavIcon name={section.id} />
              <span>{section.label}</span>
            </NavEntry>
          ))}
        </div>
      </nav>
      <div className={`lp-design-workspace ${wide ? 'lp-design-wide' : demo ? 'lp-design-demo' : ''}`}>
        {demo && (
          <div className="lp-design-demo-banner">
            <span role="status">{tx('{demo} Dados inventados: não digite nada real.', { demo: <strong className="hidden sm:inline">{t('Demonstração.')}</strong> })}</span>
            <a href="/" aria-label={t('Sair da demonstração')}>{t('Sair')}</a>
          </div>
        )}
        {unsaved && <p role="alert" className="mx-4 mb-3 rounded-card border border-borda bg-card p-3 text-sm text-texto">{t('Não deu para salvar neste navegador. O que você mudou agora some quando esta página fechar ou recarregar.')}</p>}
        <main id={contentId} tabIndex={-1} className="lp-design-content">
          {current && current.pages.length > 1 && (
            <nav aria-label={current.label} className="lp-design-subnav">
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
          {demo && account && <NavEntry item={account} current={false} className="min-h-11 content-center underline underline-offset-4">{t('Privacidade')}</NavEntry>}
          <LanguageSelect className={`lp-design-language ${demo ? 'sm:ml-auto' : 'ml-auto'}`} />
        </footer>
      </div>
    </div>
  );
}
