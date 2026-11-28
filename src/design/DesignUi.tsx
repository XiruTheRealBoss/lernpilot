import type { ReactNode } from 'react';
import './design.css';

export function DesignPageHead({ eyebrow, title, children, action }: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="lp-design-page-head">
      <div>
        <p className="lp-design-eyebrow">{eyebrow}</p>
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
