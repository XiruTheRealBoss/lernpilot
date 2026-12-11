import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Brand, BrandMark, OrangeLines } from './Brand';
import { LandingIntro } from './LandingIntro';
import { ScrollIn } from './ScrollIn';
import { SceneBoundary } from './SceneBoundary';
import './landing.css';

const OriginalChromebook = lazy(() => import('./three/OriginalChromebook'));
const OriginalBooks = lazy(() => import('./three/books/OriginalBooks'));

const FEATURES = [
  { title: 'Boletim', text: 'Cadastre notas e veja médias da sua conta de teste. Na demonstração, explore notas fictícias.' },
  { title: 'Provas', text: 'Planeje avaliações e acompanhe os conteúdos estudados na demonstração.' },
  { title: 'Lições', text: 'Na demonstração, filtre tarefas e anote o que falta. Na conta de teste, organize suas próprias tarefas.' },
  { title: 'Estatísticas', text: 'Explore gráficos feitos com dados fictícios na demonstração.' },
  { title: 'Avisos', text: 'Leia os comunicados de exemplo na demonstração.' },
  { title: 'Calendário', text: 'Consulte prazos e avaliações ao longo da semana na demonstração.' },
];

const STEPS = [
  'Abra a demonstração sem cadastro e explore a central com dados fictícios.',
  'Para salvar tarefas e notas de teste, crie uma conta local com um endereço terminado em .test.',
  'Use os recursos disponíveis na central. As conexões com Google e Lyceum ficam desativadas nesta versão.',
];

const PRIVACY = [
  { symbol: 'lock', text: 'Use somente dados fictícios e um e-mail .test para experimentar a conta local.' },
  { symbol: 'eye', text: 'Esta versão não consulta dados da escola nem se conecta ao Lyceum ou ao Google.' },
  { symbol: 'laptop', text: 'Os dados da demonstração ficam neste navegador. Os dados da conta de teste são salvos no ambiente local da aplicação.' },
] as const;

const BOOKS = ['Matemática', 'História', 'Geografia', 'Física', 'Português', 'Inglês', 'Ciências'];

function PrivacyMark({ symbol }: { symbol: (typeof PRIVACY)[number]['symbol'] }) {
  const paths = {
    lock: 'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0v3 M12 14v2',
    eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    laptop: 'M5 5h14v11H5z M5 16l-3 4h20l-3-4',
  };
  return <svg className="lp-landing-privacy-mark" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[symbol]} /></svg>;
}

function FloatingBooks() {
  const still = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => setFailed(true), []);
  const enabled = !still && !failed;

  return (
    <div className="lp-original-planet" data-lp-scene="planet" data-lp-renderer={enabled && ready ? 'webgl' : 'fallback'} aria-hidden="true">
      {enabled && (
        <SceneBoundary onError={onError}>
          <Suspense fallback={null}>
            <OriginalBooks className="lp-original-planet-canvas" onReady={onReady} onError={onError} />
          </Suspense>
        </SceneBoundary>
      )}
      {!(enabled && ready) && (
        <div className="lp-design-books">{BOOKS.map((book) => <span key={book}>{book}</span>)}</div>
      )}
    </div>
  );
}

function DevicePreview() {
  const track = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const [near, setNear] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => setFailed(true), []);
  const { scrollYProgress: p } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const fade = useTransform(p, [0.4, 0.62], [1, 0]);
  const rise = useTransform(p, [0.4, 0.62], [0, -48]);
  const lid = useTransform(p, [0, 0.68], [-68, 0]);

  useEffect(() => {
    if (still || !track.current || typeof IntersectionObserver !== 'function') return;
    const section = track.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: '0px 0px 240px 0px' });
    // Preserve the initial page load. Only look ahead once the user has scrolled.
    function observeOnScroll() {
      if (window.scrollY <= 0) return;
      window.removeEventListener('scroll', observeOnScroll);
      observer.observe(section);
    }
    window.addEventListener('scroll', observeOnScroll, { passive: true });
    observeOnScroll();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', observeOnScroll);
    };
  }, [still]);

  const enabled = !still && near && !failed;
  return (
    <section id="tela" aria-label="O Lernpilot aberto no computador">
      <div ref={track} className={still ? undefined : 'lp-landing-device-track'}>
        <div className="lp-landing-device" data-lp-scene="device" data-lp-renderer={enabled && ready ? 'webgl' : 'fallback'}>
          <motion.div ref={heading} className="lp-landing-device-title" style={still ? undefined : { opacity: fade, y: rise }}>
            <h2>Abra o computador.<br /><span>A central já está na tela.</span></h2>
          </motion.div>
          {enabled && (
            <SceneBoundary onError={onError}>
              <Suspense fallback={null}>
                <OriginalChromebook progress={p} heading={heading} onReady={onReady} onError={onError} />
              </Suspense>
            </SceneBoundary>
          )}
          {!(enabled && ready) && (
            <div className="lp-design-laptop" aria-hidden="true">
              <motion.div className="lp-design-laptop-lid" style={{ rotateX: still ? 0 : lid }}>
                <div className="lp-design-laptop-screen">
                  <BrandMark />
                  <b>Lernpilot</b>
                  <span>Entre na sua conta de teste</span>
                  <i /><i /><i />
                </div>
              </motion.div>
              <div className="lp-design-laptop-base" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Hero and steps follow the scroll timing of the approved reference. */
function HeroCopy({ children }: { children: ReactNode }) {
  const still = useReducedMotion();
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, 420], [1, 0]);
  const y = useTransform(scrollY, [0, 420], [0, -110]);
  const scale = useTransform(scrollY, [0, 420], [1, 0.94]);

  return (
    <div className="lp-design-hero-copy">
      <motion.div className="lp-landing-hero-content" style={still ? undefined : { opacity, y, scale }}>
        {children}
      </motion.div>
    </div>
  );
}

function Steps() {
  const ref = useRef<HTMLOListElement>(null);
  const still = !!useReducedMotion();
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start 0.9', 'start 0.3'] });
  const line = useTransform(p, [0.1, 0.9], [0, 1]);
  return (
    <ol ref={ref} className="lp-landing-steps">
      <motion.li aria-hidden="true" className="lp-landing-steps-line" style={still ? undefined : { scaleX: line }} />
      {STEPS.map((text, i) => <Step key={text} p={p} i={i} still={still} text={text} />)}
    </ol>
  );
}

function Step({ p, i, text, still }: { p: MotionValue<number>; i: number; text: string; still: boolean }) {
  const t = 0.1 + i * 0.4;
  const fill = useTransform(p, [t - 0.04, t], ['#04102b', '#ff8a3d']);
  const ink = useTransform(p, [t - 0.04, t], ['#ff8a3d', '#04102b']);
  const pop = useTransform(p, [t - 0.04, t, t + 0.08], [1, 1.18, 1]);
  const opacity = useTransform(p, [t - 0.14, t], [0.2, 1]);
  const y = useTransform(p, [t - 0.14, t], [28, 0]);
  return (
    <li>
      <motion.span className="lp-landing-step-number" style={still ? undefined : { backgroundColor: fill, color: ink, scale: pop }}>{i + 1}</motion.span>
      <motion.p style={still ? undefined : { opacity, y }}>{text}</motion.p>
    </li>
  );
}

export function Landing({ loginHref = '/account', demoHref = '/demo' }: { loginHref?: string; demoHref?: string }) {
  return (
    <div className="lp-design-landing">
      <LandingIntro />
      <FloatingBooks />
      <a className="lp-design-skip" href="#recursos">Pular para o conteúdo</a>
      <header className="lp-design-hero">
        <OrangeLines />
        <nav className="lp-design-topbar" aria-label="Principal">
          <Brand />
          <div className="lp-design-top-links">
            <a href="#recursos">Recursos</a><a href="#como">Como funciona</a><a href="#privacidade">Privacidade</a>
          </div>
          <a href={loginHref} className="lp-design-button">Entrar</a>
        </nav>
        <HeroCopy>
          <h1>Toda a sua escola, num lugar <em>só</em>.</h1>
          <p>Notas, provas, lições e avisos organizados em uma central para experimentar com dados fictícios.</p>
          <div className="lp-design-actions">
            <a className="lp-design-button lp-design-primary" href={loginHref}>Entrar com minha conta</a>
            <a className="lp-design-button" href={demoHref}>Abrir demonstração</a>
          </div>
        </HeroCopy>
      </header>
      <main>
        <DevicePreview />
        <section className="lp-design-section" id="recursos">
          <ScrollIn className="lp-landing-panel" rise={60}>
            <h2>O que tem na central</h2>
            <div className="lp-landing-resource-grid">
              {FEATURES.map(({ title, text }, i) => (
                <ScrollIn key={title} i={(i % 3) + 1} className="lp-landing-resource">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </ScrollIn>
              ))}
            </div>
          </ScrollIn>
        </section>
        <section className="lp-design-section lp-landing-section-tight" id="como">
          <ScrollIn className="lp-landing-panel" rise={60}>
            <h2>Como funciona</h2>
            <Steps />
          </ScrollIn>
        </section>
        <section className="lp-design-section lp-landing-section-tight" id="privacidade">
          <ScrollIn className="lp-landing-panel" rise={60}>
            <h2>Seus dados</h2>
            <div className="lp-landing-privacy-grid">
              {PRIVACY.map(({ symbol, text }, i) => (
                <ScrollIn key={symbol} i={i + 1}>
                  <PrivacyMark symbol={symbol} />
                  <p>{text}</p>
                </ScrollIn>
              ))}
            </div>
          </ScrollIn>
        </section>
        <section className="lp-design-section lp-landing-section-tight lp-landing-cta" id="cta">
          <ScrollIn className="lp-landing-panel lp-landing-cta-panel" grow={0.85}>
            <h2>Amanhã tem prova? Abra a central e confira.</h2>
            <ScrollIn i={1} className="lp-design-actions">
              <a className="lp-design-button lp-design-primary" href={loginHref}>Entrar com minha conta</a>
            </ScrollIn>
          </ScrollIn>
        </section>
      </main>
      <footer className="lp-design-landing-footer">
        <p><Brand /> Não é um app oficial da escola. © {new Date().getFullYear()}</p>
      </footer>
    </div>
  );
}
