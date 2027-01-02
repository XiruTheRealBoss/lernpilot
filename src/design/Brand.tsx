import { useId, type MouseEventHandler } from 'react';
import './design.css';
import { t } from '../i18n';

// The logo (LogoMark from the team's main branch): a propeller plane seen from the front, wearing a mortarboard.
// Drawn in currentColor on a 32 grid; the gaps round the propeller are masks, so it reads at any size.
const BLADES = 'M16 10C17.6 13.8 17.6 16.4 16 17.6C14.4 16.4 14.4 13.8 16 10zM16 25.2C17.6 21.4 17.6 18.8 16 17.6C14.4 18.8 14.4 21.4 16 25.2z';
function Plane() {
  const id = useId(); // masks need an id of their own per copy
  return (
    <g>
      <mask id={`${id}a`} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
        <rect width="32" height="32" fill="#fff" />
        <path d={BLADES} transform="rotate(60 16 17.6)" fill="#000" stroke="#000" strokeWidth="2.2" />
        <circle cx="16" cy="17.6" r="2.6" fill="#000" />
      </mask>
      <mask id={`${id}b`} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
        <rect width="32" height="32" fill="#fff" />
        <circle cx="16" cy="17.6" r="2.4" fill="#000" />
      </mask>
      <g mask={`url(#${id}a)`} fill="currentColor">
        <path d="M16 3.4l6.6 2.9L16 9.2 9.4 6.3z" />
        <path d="M12.9 7.8v3.6c1-.4 2-.6 3.1-.6s2.1.2 3.1.6V7.8L16 9.2z" />
        <rect x="1.5" y="16.45" width="9.3" height="2.3" rx="1.15" />
        <rect x="21.2" y="16.45" width="9.3" height="2.3" rx="1.15" />
        <circle cx="16" cy="17.6" r="4.8" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M13.3 22l-1.5 3.6M18.7 22l1.5 3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="11.5" cy="28" r="1.6" />
        <circle cx="20.5" cy="28" r="1.6" />
      </g>
      <path d={BLADES} transform="rotate(60 16 17.6)" fill="currentColor" mask={`url(#${id}b)`} />
      <circle cx="16" cy="17.6" r="1.5" fill="currentColor" />
      <path d="M22.6 6.3v3.3" stroke="currentColor" strokeWidth=".9" strokeLinecap="round" />
    </g>
  );
}

// BLADES turned by 60 degrees about the hub, as in Plane.
const TURNED_BLADES = 'M22.582 13.8C20.091 17.086 17.839 18.386 16 17.6C16.239 15.614 18.491 14.314 22.582 13.8zM9.418 21.4C13.509 20.886 15.761 19.586 16 17.6C14.161 16.814 11.909 18.114 9.418 21.4z';

/**
 * The same tile for print. Chromium drops or distorts masks and transforms inside a table header repeated on every page,
 * so the gaps are painted in the tile colour and all coordinates are final. The view box places the plane like BrandMark.
 */
export function PrintBrandMark() {
  const tile = '#1d4ed8';
  return (
    <svg viewBox="-6.25 -5.833 44.444 44.444" width="32" height="32" fill="#fff" aria-hidden="true">
      <rect x="-6.25" y="-5.833" width="44.444" height="44.444" rx="9.722" fill={tile} />
      <path d="M16 3.4l6.6 2.9L16 9.2 9.4 6.3z" />
      <path d="M12.9 7.8v3.6c1-.4 2-.6 3.1-.6s2.1.2 3.1.6V7.8L16 9.2z" />
      <rect x="1.5" y="16.45" width="9.3" height="2.3" rx="1.15" />
      <rect x="21.2" y="16.45" width="9.3" height="2.3" rx="1.15" />
      <circle cx="16" cy="17.6" r="4.8" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M13.3 22l-1.5 3.6M18.7 22l1.5 3.6" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="11.5" cy="28" r="1.6" />
      <circle cx="20.5" cy="28" r="1.6" />
      <path d={TURNED_BLADES} fill={tile} stroke={tile} strokeWidth="2.2" />
      <circle cx="16" cy="17.6" r="2.6" fill={tile} />
      <path d={TURNED_BLADES} />
      <circle cx="16" cy="17.6" r="2.4" fill={tile} />
      <circle cx="16" cy="17.6" r="1.5" />
      <path d="M22.6 6.3v3.3" stroke="#fff" strokeWidth=".9" strokeLinecap="round" />
    </svg>
  );
}

/** Lernpilot's original white airplane on the approved flat blue tile. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#1d4ed8" />
      <g transform="translate(4.5 4.2) scale(.72)" color="#fff">
        <Plane />
      </g>
    </svg>
  );
}

export function Brand({ href = '/', className = '', onClick }: { href?: string; className?: string; onClick?: MouseEventHandler }) {
  return (
    <a href={href} onClick={onClick} aria-label={t('Lernpilot, página inicial')} className={`lp-design-brand ${className}`}>
      <BrandMark />{' '}{t('Lernpilot')}
    </a>
  );
}

/** The bare approved airplane mark, used when the licensed flat graphic replaces a model. */
export function LogoMark() {
  return <svg viewBox="0 0 32 32" aria-hidden="true"><Plane /></svg>;
}

export function OrangeLines({ className = 'lp-design-orbits' }: { className?: string } = {}) {
  return (
    <svg className={className} viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true">
      <g fill="none" stroke="#f26b1d" strokeLinecap="round">
        <path vectorEffect="non-scaling-stroke" d="M-60 470 C 300 120, 760 40, 1500 210" strokeWidth="1.6" strokeOpacity=".75" />
        <path vectorEffect="non-scaling-stroke" d="M-40 90 C 380 330, 980 420, 1500 60" strokeWidth="1.2" strokeOpacity=".5" />
        <path vectorEffect="non-scaling-stroke" d="M260 -40 C 520 260, 900 300, 1180 560" strokeWidth="1" strokeOpacity=".35" />
      </g>
    </svg>
  );
}
