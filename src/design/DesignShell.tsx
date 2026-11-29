import { useId, useRef, useState, type ReactNode } from 'react';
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
  estatisticas: 'M3 3v18h18 M8 17v-5 M13 17V8 M18 17V5',
  privacidade: 'M12 3l8 3v6c0 6-8 9-8 9s-8-3-8-9V6z M9 12l2 2 4-4',
} satisfies Record<string, string>;

function NavIcon({ item }: { item: string }) {
  const path = NAV_ICON_PATHS[item as keyof typeof NAV_ICON_PATHS] ?? NAV_ICON_PATHS.central;
  return <svg aria-hidden="true" className="lp-design-nav-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

/** Layout only. The caller supplies navigation actions and any account controls. */
export function DesignShell({ active, items, children, mode, controls }: DesignShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const contentId = useId();

  function closeMenu() {
    setMobileOpen(false);
    menuButton.current?.focus();
  }

  return (
    <div className="lp-design-shell" onKeyDown={(event) => {
      if (event.key === 'Escape' && mobileOpen) closeMenu();
    }}>
      <a className="lp-design-skip" href={`#${contentId}`}>Pular para o conteúdo</a>
      <header className="lp-design-mobile">
        <Brand />
        <button ref={menuButton} type="button" className="lp-design-menu-toggle" aria-controls={menuId}
          aria-expanded={mobileOpen} aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
          onClick={() => setMobileOpen((open) => !open)}>
          <span aria-hidden="true">{mobileOpen ? '×' : '☰'}</span>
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
          <a href="/">{mode === 'demo' ? 'Sair da demonstração' : 'Página inicial'}</a>
        </div>
      </aside>
      <div className="lp-design-workspace">
        {mode === 'demo' && <div className="lp-design-demo-banner"><strong>Demonstração.</strong> Somente dados fictícios.</div>}
        <main id={contentId} tabIndex={-1} className="lp-design-content">
          {controls && <div className="lp-design-controls">{controls}</div>}
          {children}
        </main>
        <footer className="lp-design-footer"><BrandMark /> Aplicação local de testes.</footer>
      </div>
    </div>
  );
}
