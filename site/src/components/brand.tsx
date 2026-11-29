import { useId } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

// The logo (LogoMark from the team's main branch): a propeller plane seen from the front, wearing a mortarboard.
// Drawn in currentColor on a 32 grid; the gaps round the propeller are masks, so it reads at any size.
const BLADES = 'M16 10C17.6 13.8 17.6 16.4 16 17.6C14.4 16.4 14.4 13.8 16 10zM16 25.2C17.6 21.4 17.6 18.8 16 17.6C14.4 18.8 14.4 21.4 16 25.2z'
function Plane() {
  const id = useId() // masks need an id of their own per copy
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
  )
}

/** The bare plane logo, in currentColor (the intro draws it large in the logo's blue). */
export const LogoMark = ({ size, className }: { size?: number; className?: string }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} className={cn('shrink-0', className)} aria-hidden="true">
    <Plane />
  </svg>
)

/** Lernpilot mark: the white plane logo on the blue tile, so it holds on light and dark pages and at 16 px. */
export const BrandMark = ({ className }: { className?: string }) => {
  const id = useId()
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8 shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="1" stopColor="#0b2a63" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id}t)`} />
      <g transform="translate(4.5 4.2) scale(.72)" color="#fff">
        <Plane />
      </g>
    </svg>
  )
}

export const Brand = ({ to = '/', className, light = true }: { to?: string; className?: string; light?: boolean }) => (
  <Link to={to} className={cn('inline-flex items-center gap-2.5 rounded-lg', className)} aria-label="Lernpilot, página inicial">
    <BrandMark />
    <span className={cn('font-display text-[19px] font-semibold tracking-tight', light ? 'text-white' : 'text-navy-950')}>Lernpilot</span>
  </Link>
)

/** The school's orange curved lines (as on its banner), drawn once on load. */
export const OrangeLines = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 1440 520" preserveAspectRatio="none" className={cn('pointer-events-none', className)} aria-hidden="true">
    <g fill="none" stroke="#f26b1d" strokeLinecap="round">
      <path className="sb-line" vectorEffect="non-scaling-stroke" d="M-60 470 C 300 120, 760 40, 1500 210" strokeWidth="1.6" strokeOpacity="0.75" />
      <path className="sb-line" vectorEffect="non-scaling-stroke" d="M-40 90 C 380 330, 980 420, 1500 60" strokeWidth="1.2" strokeOpacity="0.5" style={{ animationDelay: '.25s' }} />
      <path className="sb-line" vectorEffect="non-scaling-stroke" d="M260 -40 C 520 260, 900 300, 1180 560" strokeWidth="1" strokeOpacity="0.35" style={{ animationDelay: '.5s' }} />
    </g>
  </svg>
)
