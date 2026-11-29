import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { Brand, BrandMark } from './Brand';

const FEATURES = [
  ['▤', 'Boletim e notas', 'Veja exemplos de notas e simule seus resultados com dados fictícios.'],
  ['□', 'Provas no radar', 'Planeje avaliações e marque o que já estudou.'],
  ['✓', 'Lições organizadas', 'Encontre tarefas por dia, matéria ou status e adicione anotações.'],
  ['▥', 'Estatísticas', 'Explore gráficos de exemplo da atividade escolar.'],
  ['◇', 'Mural de avisos', 'Consulte os comunicados de exemplo na demonstração.'],
  ['◷', 'Calendário', 'Veja prazos e avaliações ao longo da semana.'],
] as const;

const BOOKS = ['Matemática', 'História', 'Geografia', 'Física', 'Português', 'Inglês', 'Ciências'];

function OrangeLines() {
  return (
    <svg className="lp-design-orbits" viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true">
      <g fill="none" stroke="#f26b1d" strokeLinecap="round">
        <path pathLength="1" vectorEffect="non-scaling-stroke" d="M-60 470 C 300 120, 760 40, 1500 210" strokeWidth="1.6" strokeOpacity=".75" />
        <path pathLength="1" vectorEffect="non-scaling-stroke" d="M-40 90 C 380 330, 980 420, 1500 60" strokeWidth="1.2" strokeOpacity=".5" />
        <path pathLength="1" vectorEffect="non-scaling-stroke" d="M260 -40 C 520 260, 900 300, 1180 560" strokeWidth="1" strokeOpacity=".35" />
      </g>
    </svg>
  );
}

function DevicePreview() {
  const track = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: track, offset: ['start end', 'center center'] });
  const lid = useTransform(scrollYProgress, [0, 0.85], [-76, 0]);

  return (
    <section ref={track} className="lp-design-device-section" id="tela">
      <p className="lp-design-eyebrow">No computador e no celular</p>
      <h2>Abra o computador.<br /><em>A escola inteira já está na tela.</em></h2>
      <div className="lp-design-laptop" aria-hidden="true">
        {/* A drawn preview preserves the hinge without shipping the original screenshot. */}
        <motion.div className="lp-design-laptop-lid" style={{ rotateX: reduced ? 0 : lid }}>
          <div className="lp-design-laptop-screen">
            <BrandMark />
            <b>Lernpilot</b>
            <span>Entre na sua conta de teste</span>
            <i /><i /><i />
          </div>
        </motion.div>
        <div className="lp-design-laptop-base" />
      </div>
    </section>
  );
}

export function Landing({ loginHref = '/account', demoHref = '/demo' }: { loginHref?: string; demoHref?: string }) {
  return (
    <div className="lp-design-landing">
      <a className="lp-design-skip" href="#recursos">Pular para o conteúdo</a>
      <header className="lp-design-hero">
        <OrangeLines />
        {/* Neutral book artwork keeps the composition without relying on publisher covers. */}
        <div className="lp-design-books" aria-hidden="true">{BOOKS.map((book) => <span key={book}>{book}</span>)}</div>
        <nav className="lp-design-topbar" aria-label="Principal">
          <Brand />
          <div className="lp-design-top-links">
            <a href="#recursos">Recursos</a><a href="#como">Como funciona</a><a href="#privacidade">Privacidade</a>
          </div>
          <a href={loginHref} className="lp-design-button">Entrar</a>
        </nav>
        <div className="lp-design-hero-copy">
          <h1>Toda a sua escola, num lugar <em>só</em>.</h1>
          <p>Organize suas lições, provas, notas e avisos em uma central.</p>
          <div className="lp-design-actions">
            <a className="lp-design-button lp-design-primary" href={loginHref}>Entrar com minha conta <span aria-hidden="true">→</span></a>
            <a className="lp-design-button" href={demoHref}>Abrir demonstração</a>
          </div>
        </div>
      </header>
      <main>
        <DevicePreview />
        <section className="lp-design-section" id="recursos">
          <div className="lp-design-section-head">
            <p className="lp-design-eyebrow">Tudo num lugar</p>
            <h2>O que aparece na sua central</h2>
          </div>
          <div className="lp-design-features">
            {FEATURES.map(([mark, title, text]) => (
              <article className="lp-design-glass" key={title}>
                <span aria-hidden="true">{mark}</span><h3>{title}</h3><p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="lp-design-section lp-design-how" id="como">
          <div>
            <h2>Como funciona</h2>
            <p>Abra a demonstração sem cadastro. Para salvar suas próprias tarefas de teste, use uma conta fictícia da aplicação local.</p>
            <a className="lp-design-button lp-design-primary" href={demoHref}>Experimentar a demonstração <span aria-hidden="true">→</span></a>
          </div>
          <div className="lp-design-glass">
            <h3>Na demonstração</h3>
            <ul><li>Veja o calendário e filtre as lições.</li><li>Planeje uma prova e acompanhe o progresso.</li><li>Explore notas e estatísticas de exemplo.</li></ul>
          </div>
        </section>
        <section className="lp-design-section" id="privacidade">
          <div className="lp-design-glass lp-design-privacy">
            <h2>Seus dados ficam com você</h2>
            <p>Esta versão local usa dados fictícios. Conexões com Lyceum, Google e Apple estão desativadas. Use somente um e-mail terminado em .test para experimentar a conta local.</p>
          </div>
        </section>
      </main>
      <footer className="lp-design-landing-footer">
        <Brand />
        <a href={demoHref}>Demonstração</a>
        <a href={loginHref}>Entrar</a>
      </footer>
    </div>
  );
}
