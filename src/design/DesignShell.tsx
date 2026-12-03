import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Brand, BrandMark } from './Brand';

export interface DesignNavItem {
  id: string;
  label: string;
  href: string;
  onSelect?: () => void;
}

interface DesignShellProps {
  active: string;
  items: readonly DesignNavItem[];
  children: ReactNode;
  mode: 'demo' | 'account';
  controls?: ReactNode;
}

const NAV_ICON_PATHS = {
  central: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  licoes: 'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5 M8 15l2 2 5-5',
  tasks: 'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5 M8 15l2 2 5-5',
  provas: 'M9 3h6v4H9z M8 5H5v16h14V5h-3 M8 11h8 M8 15h8',
  professores: 'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2',
  notas: 'M3 5a10 10 0 0 1 9 2 10 10 0 0 1 9-2v14a10 10 0 0 0-9 2 10 10 0 0 0-9-2z M12 7v14',
  estatisticas: 'M3 3v18h18 M8 17v-5 M13 17v-9 M18 17V5',
  privacidade: 'M12 3l8 3v6c0 6-8 9-8 9s-8-3-8-9V6z M9 12l2 2 4-4',
} satisfies Record<string, string>;

function NavIcon({ item }: { item: string }) {
  const path = NAV_ICON_PATHS[item as keyof typeof NAV_ICON_PATHS] ?? NAV_ICON_PATHS.central;
  return (
    <svg aria-hidden="true" className="lp-design-nav-icon" viewBox="0 0 24 24" width="18" height="18" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

/** Presentation only. Callers remain responsible for destinations and account state. */
export function DesignShell({ active, items, children, mode, controls }: DesignShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const contentId = useId();
  const demo = mode === 'demo';

  useEffect(() => {
    if (!mobileOpen || typeof window.matchMedia !== 'function') return;
    const mobile = window.matchMedia('(max-width: 1023px)');
    if (!mobile.matches) return;
    const content = workspace.current;
    const overflow = document.body.style.overflow;
    const inert = content?.inert ?? false;
    document.body.style.overflow = 'hidden';
    if (content) content.inert = true;

    function onDesktop(event: MediaQueryListEvent) {
      if (!event.matches) setMobileOpen(false);
    }

    function onHistoryChange() { setMobileOpen(false); }
    mobile.addEventListener('change', onDesktop);
    window.addEventListener('popstate', onHistoryChange);
    return () => {
      mobile.removeEventListener('change', onDesktop);
      window.removeEventListener('popstate', onHistoryChange);
      document.body.style.overflow = overflow;
      if (content) content.inert = inert;
    };
  }, [mobileOpen]);

  function closeMenu() {
    setMobileOpen(false);
    menuButton.current?.focus();
  }

  return (
    <div className="lp-design-shell" onKeyDown={(event) => {
      if (event.key === 'Escape' && mobileOpen) closeMenu();
    }}>
      <a className="lp-design-skip" href={`#${contentId}`} tabIndex={mobileOpen ? -1 : undefined}>Pular para o conteúdo</a>
      <header className="lp-design-mobile">
        <Brand />
        <button ref={menuButton} type="button" className="lp-design-menu-toggle" aria-controls={menuId}
          aria-expanded={mobileOpen} aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
          onClick={() => setMobileOpen((open) => !open)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d={mobileOpen ? 'm6 6 12 12 M18 6 6 18' : 'M4 6h16 M4 12h16 M4 18h16'} />
          </svg>
        </button>
      </header>
      <aside id={menuId} className="lp-design-sidebar" data-open={mobileOpen}>
        <Brand />
        <p>Seu espaço</p>
        <nav aria-label="Seções">
          {items.map((item) => item.onSelect ? (
            <button type="button" key={item.id} aria-current={active === item.id ? 'page' : undefined}
              onClick={() => {
                item.onSelect?.();
                if (mobileOpen) closeMenu();
              }}>
              <NavIcon item={item.id} />{item.label}
            </button>
          ) : (
            <a href={item.href} key={item.id} aria-current={active === item.id ? 'page' : undefined}
              onClick={() => { if (mobileOpen) closeMenu(); }}>
              <NavIcon item={item.id} />{item.label}
            </a>
          ))}
        </nav>
        <div className="lp-design-sidebar-end">
          <div className="lp-design-sidebar-profile">
            <div className="lp-design-sidebar-identity">
              <span className="lp-design-sidebar-avatar" aria-hidden="true">{demo ? 'D' : 'C'}</span>
              <div>
                <strong>{demo ? 'Demonstração' : 'Conta de teste'}</strong>
                <span>{demo ? 'Dados fictícios' : 'Ambiente local'}</span>
              </div>
            </div>
            <a href="/">{demo ? 'Sair da demonstração' : 'Página inicial'}</a>
          </div>
        </div>
      </aside>
      <div ref={workspace} className="lp-design-workspace">
        {demo && (
          <div className="lp-design-demo-banner flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <span role="status"><strong>Demonstração.</strong> Somente dados fictícios.</span>
            <a href="/" className="inline-flex min-h-9 items-center font-semibold text-[#a8410e] underline underline-offset-4">
              Sair da demonstração
            </a>
          </div>
        )}
        <main id={contentId} tabIndex={-1} className="lp-design-content">
          {controls && <div className="lp-design-controls">{controls}</div>}
          {children}
        </main>
        <footer className="lp-design-footer"><BrandMark /> Aplicação local de testes.</footer>
      </div>
    </div>
  );
}
