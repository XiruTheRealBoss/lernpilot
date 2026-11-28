import { useId } from 'react';
import './design.css';

/** Kitaday's blue tile and orange orbit. Each instance has its own gradient ID. */
export function BrandMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="1" y2="1">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="1" stopColor="#0b2a63" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <circle cx="16" cy="16" r="6" fill="white" />
      <ellipse cx="16" cy="16" rx="12.5" ry="4.6" transform="rotate(-22 16 16)" fill="none" stroke="#ff8a3d" strokeWidth="1.8" />
    </svg>
  );
}

export function Brand({ href = '/', className = '' }: { href?: string; className?: string }) {
  return (
    <a href={href} aria-label="Lernpilot, página inicial" className={`lp-design-brand ${className}`}>
      <BrandMark /> Lernpilot
    </a>
  );
}
