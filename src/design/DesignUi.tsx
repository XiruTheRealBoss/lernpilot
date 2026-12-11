import type { ReactNode } from 'react';
import './design.css';

/** Page title without an eyebrow line (design-site b4c9739): the section tabs already say where the page is. */
export function DesignPageHead({ title, children, action }: {
  /** Kept for existing callers; no longer shown. */
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="lp-design-page-head">
      <div>
        <h1>{title}</h1>
        {children && <p className="lp-design-page-summary">{children}</p>}
      </div>
      {action}
    </header>
  );
}

export function DesignCard({ title, children, className = '' }: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`lp-design-card ${className}`}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}
