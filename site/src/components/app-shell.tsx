import { BookOpenCheck, CalendarDays, ClipboardList, Home, LogOut, Megaphone, UserRound } from 'lucide-react'
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { signOut, useStore } from '@/lib/store'
import { forgetGoogleToken, lyceumSignOut } from '@/lib/sync'
import { cn } from '@/lib/utils'
import { Brand, BrandMark } from './brand'

// Five sections, no more. Pages that used to have their own menu entry now live as tabs inside their section.
const SECTIONS = [
  { label: 'Início', icon: Home, pages: [{ to: '/central', label: 'Início' }] },
  { label: 'Lições', icon: CalendarDays, pages: [{ to: '/tarefas', label: 'Lições' }, { to: '/materiais', label: 'Materiais' }] },
  {
    label: 'Provas',
    icon: ClipboardList,
    pages: [
      { to: '/provas', label: 'Próximas' },
      { to: '/provas-feitas', label: 'Feitas' },
      { to: '/professores', label: 'Professores' },
      { to: '/progresso', label: 'Meu progresso' },
    ],
  },
  { label: 'Notas', icon: BookOpenCheck, pages: [{ to: '/notas', label: 'Boletim' }, { to: '/estatisticas', label: 'Estatísticas' }] },
  { label: 'Avisos', icon: Megaphone, pages: [{ to: '/avisos', label: 'Avisos' }] },
]
const ACCOUNT = { label: 'Minha conta', icon: UserRound, pages: [{ to: '/perfil', label: 'Perfil e privacidade' }, { to: '/conexoes', label: 'Contas conectadas' }] }
type Section = typeof ACCOUNT
const sectionOf = (path: string) => [...SECTIONS, ACCOUNT].find((s) => s.pages.some((p) => p.to === path))

/** Sidebar entry for a whole section: it opens the section's first page and stays lit on any of its tabs. */
const SideItem = ({ s, active }: { s: Section; active: boolean }) => (
  <NavLink
    to={s.pages[0].to}
    aria-current={active ? 'page' : undefined}
    className={cn('relative flex min-h-12 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors', active ? 'bg-white/10 text-white' : 'text-blue-100/75 hover:bg-white/5 hover:text-white')}
  >
    <span className={cn('absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-flame-500 transition-opacity', active ? 'opacity-100' : 'opacity-0')} />
    <s.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
    {s.label}
  </NavLink>
)

export function AppShell() {
  const { profile, data, demo } = useStore()
  const nav = useNavigate()
  const loc = useLocation()
  const current = sectionOf(loc.pathname)

  if (!profile) return <Navigate to="/login" replace state={{ from: loc.pathname }} />

  const leave = async () => {
    forgetGoogleToken()
    await lyceumSignOut()
    signOut()
    nav('/login', { replace: true })
  }

  const connected = [data.connections.lyceum && 'Lyceum', data.connections.google && 'Google'].filter(Boolean).join(' + ')

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-3 pt-1 pb-6">
        <Brand to="/central" />
      </div>
      <nav className="flex flex-col gap-1" aria-label="Seções">
        {SECTIONS.map((sec) => (
          <SideItem key={sec.label} s={sec} active={current === sec} />
        ))}
      </nav>
      <div className="mt-auto space-y-1 pt-6">
        <SideItem s={ACCOUNT} active={current === ACCOUNT} />
        <p className="truncate px-3 text-[12px] text-blue-200/60">{demo ? 'Demonstração' : connected ? `Conectado: ${connected}` : 'Nenhuma conta conectada'}</p>
        <button onClick={leave} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-blue-100/75 transition-colors hover:bg-white/5 hover:text-white">
          <LogOut className="h-5 w-5" aria-hidden="true" />
          Sair
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-dvh bg-paper lg:pl-[272px]">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-navy-950">
        Pular para o conteúdo
      </a>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[272px] overflow-y-auto bg-navy-950 px-3 py-5 lg:block">
        <div className="relative h-full">{sidebar}</div>
      </aside>

      {/* Phones: brand and account on top, the five sections as a tab bar at the bottom (no hidden menu) */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-white/10 bg-navy-950 px-4 lg:hidden">
        <Brand to="/central" />
        <NavLink to="/perfil" aria-label="Minha conta" className="grid h-11 w-11 place-items-center rounded-xl text-white hover:bg-white/10">
          <UserRound className="h-5 w-5" aria-hidden="true" />
        </NavLink>
      </header>
      <nav aria-label="Seções" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {SECTIONS.map((sec) => (
          <NavLink
            key={sec.label}
            to={sec.pages[0].to}
            aria-current={current === sec ? 'page' : undefined}
            className={cn('flex min-h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium', current === sec ? 'text-blue-600' : 'text-mute')}
          >
            <sec.icon className="h-[22px] w-[22px]" aria-hidden="true" />
            {sec.label}
          </NavLink>
        ))}
      </nav>

      {demo && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-flame-500/40 bg-flame-100 px-4 py-2 text-center text-[13.5px] text-navy-950">
          <span>
            <b>Demonstração.</b> Aluno, professores e notas daqui são fictícios; nada vem de uma conta de verdade.
          </span>
          <button onClick={leave} className="min-h-9 font-semibold text-flame-600 underline underline-offset-4">
            Sair da demonstração
          </button>
        </div>
      )}
      <main id="conteudo" className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        {current && current.pages.length > 1 && (
          <nav aria-label={current.label} className="-mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1">
            {current.pages.map((p) => (
              <NavLink
                key={p.to}
                to={p.to}
                className={({ isActive }) =>
                  cn('inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-[14.5px] font-medium transition-colors', isActive ? 'bg-navy-900 text-white' : 'border border-line bg-white text-navy-800 hover:border-blue-300')
                }
              >
                {p.label}
              </NavLink>
            ))}
          </nav>
        )}
        <Outlet />
      </main>
      <footer className="mx-auto flex max-w-[1240px] items-center gap-2 px-4 pb-24 lg:pb-8 text-[12px] text-mute sm:px-6 lg:px-10">
        <BrandMark className="h-4 w-4" />
        Lernpilot lê suas contas só para mostrar aqui. Não é um app oficial da escola.
      </footer>
    </div>
  )
}
