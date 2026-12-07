import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/app-shell'
import { BrandMark } from '@/components/brand'
import { enterDemo, useStore } from '@/lib/store'

const Landing = lazy(() => import('@/pages/Landing'))
const Login = lazy(() => import('@/pages/Login'))
const Central = lazy(() => import('@/pages/Central'))
const Tarefas = lazy(() => import('@/pages/Tarefas'))
const Notas = lazy(() => import('@/pages/Notas'))
const Provas = lazy(() => import('@/pages/Provas'))
const ProvasFeitas = lazy(() => import('@/pages/ProvasFeitas'))
const Professores = lazy(() => import('@/pages/Professores'))
const Estatisticas = lazy(() => import('@/pages/Estatisticas'))
const Progresso = lazy(() => import('@/pages/Progresso'))
const Materiais = lazy(() => import('@/pages/Materiais'))
const Avisos = lazy(() => import('@/pages/Avisos'))
const Conexoes = lazy(() => import('@/pages/Conexoes'))
const Perfil = lazy(() => import('@/pages/Perfil'))

const Loading = () => (
  <div className="grid min-h-[60vh] place-items-center" role="status" aria-label="Carregando">
    <BrandMark className="h-10 w-10 animate-pulse" />
  </div>
)

// Demo: /demo or ?demo on any address opens the fictional student — no login, no OAuth, no network.
if (new URLSearchParams(window.location.search).has('demo')) {
  enterDemo()
  window.history.replaceState(null, '', '/central')
}
type IntroC = ComponentType<{ onLeave: () => void; onDone: () => void; light?: boolean }>

// The demo link (the pitch's QR code) opens with the plane intro played over the app, which is already there
// underneath, so the light sheet dissolves straight into the dashboard; never under reduced motion
function Demo({ onIntro }: { onIntro: (c: IntroC) => void }) {
  const { demo } = useStore()
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return enterDemo()
    // the intro's code is loaded first, so the dashboard never shows before it
    void import('@/components/intro').then((m) => {
      onIntro(m.LernpilotIntro)
      enterDemo()
    }, enterDemo)
  }, [onIntro])
  return demo ? <Navigate to="/central" replace /> : <Loading />
}

export default function App() {
  const [Intro, setIntro] = useState<IntroC | null>(null)
  const [onIntro] = useState(() => (c: IntroC) => setIntro(() => c))
  return (
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Navigate to="/login" replace />} />
          <Route path="/demo" element={<Demo onIntro={onIntro} />} />
          <Route element={<AppShell />}>
            <Route path="/central" element={<Central />} />
            <Route path="/tarefas" element={<Tarefas />} />
            <Route path="/provas" element={<Provas />} />
            <Route path="/provas-feitas" element={<ProvasFeitas />} />
            <Route path="/professores" element={<Professores />} />
            <Route path="/notas" element={<Notas />} />
            <Route path="/estatisticas" element={<Estatisticas />} />
            <Route path="/progresso" element={<Progresso />} />
            <Route path="/materiais" element={<Materiais />} />
            <Route path="/avisos" element={<Avisos />} />
            <Route path="/conexoes" element={<Conexoes />} />
            <Route path="/perfil" element={<Perfil />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      {Intro && (
        <Intro
          light
          onLeave={() => document.documentElement.classList.add('app-enter')}
          onDone={() => {
            setIntro(null)
            setTimeout(() => document.documentElement.classList.remove('app-enter'), 600) // after the pop-in ends
          }}
        />
      )}
    </BrowserRouter>
  )
}
