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
const sectionOf = (path: string) => [...SECTIONS, ACCOUNT].find((s) => s.pages.some((p) => p.to === path))

export function AppShell() {
  const { profile, demo } = useStore()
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

  return (
    <div className="min-h-dvh bg-paper">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-navy-950">
        Pular para o conteúdo
      </a>
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-white/10 bg-navy-950 px-4 sm:px-6 lg:px-10">
        <Brand to="/central" />
        <div className="flex items-center gap-1">
          <NavLink to="/perfil" aria-label="Minha conta" className="grid h-11 w-11 place-items-center rounded-xl text-white hover:bg-white/10">
            <UserRound className="h-5 w-5" aria-hidden="true" />
          </NavLink>
          {!demo && (
            <button type="button" onClick={leave} aria-label="Sair da conta" className="grid h-11 w-11 place-items-center rounded-xl text-white hover:bg-white/10">
              <LogOut className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>
      <nav aria-label="Seções" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-3xl grid-cols-5">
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
        </div>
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
      <footer className="mx-auto flex max-w-[1240px] items-center gap-2 px-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] text-[12px] text-mute sm:px-6 lg:px-10">
        <BrandMark className="h-4 w-4" />
        Lernpilot lê suas contas só para mostrar aqui. Não é um app oficial da escola.
      </footer>
    </div>
  )
}
