import type { InputHTMLAttributes, ReactNode } from 'react';
import { t } from '../i18n';
import './design.css';

/** The one open/closed sign. Inside a <details>, turn it with className="group-open:rotate-90". */
export function Chevron({ open = false, className = '' }: { open?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
      className={`shrink-0 text-texto-suave transition-transform duration-200 ${open ? 'rotate-90' : ''} ${className}`}>
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

/** Round checkbox with its own tick. Native boxes turn into bright white squares in dark mode. */
export function CheckCircle(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="relative grid shrink-0 place-items-center">
      <input type="checkbox" {...props} className="peer h-6 w-6 cursor-pointer appearance-none rounded-full border-2 border-[#5b6b88] checked:border-[#1d4ed8] checked:bg-[#1d4ed8] disabled:cursor-default disabled:opacity-60 dark:border-[#b0c0dc] dark:checked:border-[#a9c7ff] dark:checked:bg-[#a9c7ff]" />
      <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        className="tick pointer-events-none absolute hidden text-white peer-checked:block dark:text-[#04102b]"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </span>
  );
}

/** Days left until a test, as a navy tile. Below zero the test is over. */
export function DaysTile({ days }: { days: number }) {
  return (
    <span className="grid min-h-14 min-w-14 shrink-0 content-center justify-items-center rounded-xl bg-[#071a44] px-1.5 leading-none text-white dark:bg-[#f4f7fc] dark:text-[#04102b]">
      {days <= 0 ? <span className="text-sm font-semibold">{days ? t('Já foi') : t('Hoje')}</span> : <>
        <span className="font-display text-xl font-semibold tabular-nums">{days}</span>
        <span className="mt-0.5 text-xs">{days === 1 ? t('dia') : t('dias')}</span>
      </>}
    </span>
  );
}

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
