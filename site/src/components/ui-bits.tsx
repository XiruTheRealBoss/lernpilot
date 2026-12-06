import { Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { sourceLabel, type Source } from '@/lib/types'
import { cn } from '@/lib/utils'

/** Where an item came from, as a quiet label (no coloured pill). */
export const SourceChip = ({ source, className }: { source: Source; className?: string }) => (
  <span className={cn('whitespace-nowrap text-[12px] text-mute', className)}>{sourceLabel[source]}</span>
)

export const PageHead = ({ title, children, action }: { eyebrow?: string; title: string; children?: ReactNode; action?: ReactNode }) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
    <div className="min-w-0">
      <h1 className="text-3xl font-semibold text-navy-950 sm:text-[34px]">{title}</h1>
      {children && <p className="mt-1.5 max-w-2xl text-[15px] text-mute">{children}</p>}
    </div>
    {action}
  </header>
)

export const Empty = ({ title, children, to = '/conexoes', cta = 'Conectar contas' }: { title: string; children: ReactNode; to?: string; cta?: string }) => (
  <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-white p-6">
    <div>
      <p className="font-display text-[17px] font-semibold text-navy-950">{title}</p>
      <p className="mt-1 max-w-md text-sm text-mute">{children}</p>
    </div>
    {to && (
      <Link to={to} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-navy-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-navy-800">
        {cta}
      </Link>
    )}
  </div>
)

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-hidden="true" />

export const Card = ({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cn('card p-5', className)}>
    {(title || action) && (
      <div className="mb-4 flex items-center justify-between gap-3">
        {title && <h2 className="text-[17px] font-semibold text-navy-950">{title}</h2>}
        {action}
      </div>
    )}
    {children}
  </section>
)

export const TextLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="group inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-blue-600 hover:text-blue-500">
    <span className="bg-[length:0%_1px] bg-left-bottom bg-no-repeat bg-gradient-to-r from-current to-current transition-[background-size] duration-300 group-hover:bg-[length:100%_1px]">{children}</span>
  </Link>
)

/** Opens an item at its source (Classroom, Drive…) in a new tab when it has a link. */
export const MaybeLink = ({ url, children, className }: { url?: string; children: ReactNode; className?: string }) =>
  url ? (
    <a href={url} target="_blank" rel="noreferrer" className={cn('hover:text-blue-600', className)}>
      {children}
    </a>
  ) : (
    <span className={className}>{children}</span>
  )
