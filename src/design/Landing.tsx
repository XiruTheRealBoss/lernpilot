import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { PrivacyLink, TermsLink } from './LegalLinks';
import { Brand, OrangeLines } from './Brand';
import { LandingIntro } from './LandingIntro';
import { ScrollIn } from './ScrollIn';
import { SceneBoundary } from './SceneBoundary';
import { lightweight } from './scenes';
import './landing.css';
import { language, t, tx } from '../i18n';
import { LanguageSelect } from '../i18n/LanguageSelect';

const OriginalChromebook = lazy(() => import('./three/OriginalChromebook'));
const OriginalBooks = lazy(() => import('./three/books/OriginalBooks'));

const FEATURES = [
  { title: t('Boletim'), text: t('Suas notas e médias.') },
  { title: t('Provas'), text: t('Datas e o que estudar.') },
  { title: t('Lições'), text: t('O que falta entregar.') },
  { title: t('Estatísticas'), text: t('Gráficos de exemplo.') },
  { title: t('Avisos'), text: t('Avisos de exemplo.') },
  { title: t('Calendário'), text: t('Prazos e provas da semana.') },
];

const STEPS = [
  t('Abra a demonstração sem cadastro e explore a central com dados fictícios.'),
  t('Para salvar lições e notas de teste, crie uma conta local com um endereço terminado em .test.'),
  t('Use os recursos disponíveis na central. A conexão com o Google fica desativada nesta versão.'),
];

const PRIVACY = [
  { symbol: 'lock', text: t('Use somente dados fictícios e um endereço .test para experimentar a conta local.') },
  { symbol: 'eye', text: t('A demonstração não consulta dados da escola nem se conecta ao Lyceum ou ao Google.') },
  { symbol: 'laptop', text: t('Os dados da demonstração ficam neste navegador. Os dados da conta de teste são salvos no ambiente local da aplicação.') },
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
  const [light] = useState(lightweight);
  const enabled = !still && !failed && !light;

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

  const [light] = useState(lightweight);
  const enabled = !still && near && !failed && !light;
  return (
    <section id="tela" aria-label={t('O Lernpilot aberto no computador')}>
      <div ref={track} className={still ? undefined : 'lp-landing-device-track'}>
        <div className="lp-landing-device" data-lp-scene="device" data-lp-renderer={enabled && ready ? 'webgl' : 'fallback'}>
          <motion.div ref={heading} className="lp-landing-device-title" style={still ? undefined : { opacity: fade, y: rise }}>
            <h2>{tx('Abra o computador.{br}{screen}', { br: <br />, screen: <span>{t('A central já está na tela.')}</span> })}</h2>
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
                <img className="lp-design-laptop-screen" src="/design-models/tela-inicio.webp" alt="" width={1600} height={1000} loading="lazy" />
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
  const copy = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false); // with large text the buttons are below the fold: they must not fade on the way to them
  useEffect(() => setTall(copy.current!.offsetHeight > window.innerHeight * 0.8), []);
  const still = useReducedMotion() || tall;
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, 420], [1, 0]);
  const y = useTransform(scrollY, [0, 420], [0, -110]);
  const scale = useTransform(scrollY, [0, 420], [1, 0.94]);

  return (
    <div className="lp-design-hero-copy">
      <motion.div ref={copy} className="lp-landing-hero-content" style={still ? undefined : { opacity, y, scale }}>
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
  const at = 0.1 + i * 0.4;
  const fill = useTransform(p, [at - 0.04, at], ['#04102b', '#ff8a3d']);
  const ink = useTransform(p, [at - 0.04, at], ['#ff8a3d', '#04102b']);
  const pop = useTransform(p, [at - 0.04, at, at + 0.08], [1, 1.18, 1]);
  return (
    <li>
      <motion.span className="lp-landing-step-number" style={still ? undefined : { backgroundColor: fill, color: ink, scale: pop }}>{i + 1}</motion.span>
      <p>{text}</p>
    </li>
  );
}

export function Landing({ loginHref = '/account', demoHref = '/demo' }: { loginHref?: string; demoHref?: string }) {
  return (
    <div className="lp-design-landing">
      <LandingIntro />
      <FloatingBooks />
      <a className="lp-design-skip" href="#recursos">{t('Pular para o conteúdo')}</a>
      <header className="lp-design-hero">
        <OrangeLines />
        <nav className="lp-design-topbar" aria-label={t('Principal')}>
          <Brand />
          <div className="lp-design-top-links">
            <a href="#recursos">{t('Recursos')}</a><a href="#como">{t('Como funciona')}</a><a href="#privacidade">{t('Privacidade')}</a>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {/* On a phone only the code of the language shows ("PT"): its full name does not fit beside the brand. */}
            <span className="lp-landing-language">
              <LanguageSelect className="lp-design-language" />
              <span aria-hidden="true">
                {language().slice(0, 2).toUpperCase()}
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
              </span>
            </span>
            <a href={loginHref} className="lp-design-button">{t('Entrar')}</a>
          </div>
        </nav>
        <HeroCopy>
          <h1>{tx('Toda a sua escola, num lugar {only}.', { only: <em>{t('só')}</em> })}</h1>
          <p>{t('Notas, provas, lições e avisos organizados em uma central para experimentar com dados fictícios.')}</p>
          <div className="lp-design-actions">
            <a className="lp-design-button lp-design-primary" href={demoHref}>{t('Abrir demonstração')}</a>
            <a className="lp-design-button" href={loginHref}>{t('Entrar na conta de teste')}</a>
          </div>
          <p className="!text-sm">{t('A demonstração abre sem cadastro.')}</p>
        </HeroCopy>
      </header>
      <main>
        <DevicePreview />
        <section className="lp-design-section" id="recursos">
          <ScrollIn className="lp-landing-panel">
            <h2>{t('O que tem na central')}</h2>
            <div className="lp-landing-resource-grid">
              {FEATURES.map(({ title, text }) => (
                <div key={title} className="lp-landing-resource">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </ScrollIn>
        </section>
        <section className="lp-design-section" id="como">
          <ScrollIn className="lp-landing-panel">
            <h2>{t('Como funciona')}</h2>
            <Steps />
          </ScrollIn>
        </section>
        <section className="lp-design-section" id="privacidade">
          <ScrollIn className="lp-landing-panel">
            <h2>{t('Seus dados')}</h2>
            <div className="lp-landing-privacy-grid">
              {PRIVACY.map(({ symbol, text }) => (
                <div key={symbol}>
                  <PrivacyMark symbol={symbol} />
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </ScrollIn>
        </section>
        <section className="lp-design-section lp-landing-cta" id="cta">
          <ScrollIn className="lp-landing-panel lp-landing-cta-panel">
            <h2>{t('Amanhã tem prova? Abra a central e confira.')}</h2>
            <div className="lp-design-actions">
              <a className="lp-design-button lp-design-primary" href={demoHref}>{t('Abrir demonstração')}</a>
              <a className="lp-design-button" href={loginHref}>{t('Entrar na conta de teste')}</a>
            </div>
          </ScrollIn>
        </section>
      </main>
      <footer className="lp-design-landing-footer">
        <p>{tx('{brand} Não é um app oficial da escola. © {year}', { brand: <Brand />, year: new Date().getFullYear() })}</p>
        <p className="flex flex-wrap gap-x-6 gap-y-2"><TermsLink /><PrivacyLink /></p>
      </footer>
    </div>
  );
}
