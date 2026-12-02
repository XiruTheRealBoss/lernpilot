import { useEffect, useState } from 'react';
import { LogoMark } from './Brand';

type Stage = 'fly' | 'name' | 'out';
const SESSION_KEY = 'lernpilot:landing-intro';
const FLIGHT_MS = 3200;
const NAME_MS = 1695;
const EXIT_MS = 1000;

function introEnabled() {
  if (typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.location.hash) return false;
  try {
    return !sessionStorage.getItem(SESSION_KEY);
  } catch {
    return false;
  }
}

/** Local logo fallback while the original 3D model rights are unresolved. */
export function LandingIntro() {
  const [stage, setStage] = useState<Stage | null>(() => introEnabled() ? 'fly' : null);

  useEffect(() => {
    if (stage !== 'fly') return;
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // The intro completes even when browser storage becomes unavailable.
    }
  }, [stage]);

  useEffect(() => {
    if (!stage) return;
    const duration = stage === 'fly' ? FLIGHT_MS : stage === 'name' ? NAME_MS : EXIT_MS;
    const timer = window.setTimeout(() => setStage(stage === 'fly' ? 'name' : stage === 'name' ? 'out' : null), duration);
    function skipOnKey() { setStage('out'); }
    window.addEventListener('keydown', skipOnKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', skipOnKey);
    };
  }, [stage]);

  if (!stage) return null;
  return (
    <div className="lp-landing-intro" data-stage={stage}>
      <svg className="lp-landing-intro-lines" viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M-60 760 C 380 420, 900 330, 1500 470" strokeWidth="2" opacity=".7" />
        <path d="M-40 120 C 420 380, 1000 460, 1500 160" strokeWidth="1.2" opacity=".35" />
        <path d="M1500 820 C 1100 560, 600 520, -60 300" strokeWidth=".9" opacity=".25" />
      </svg>
      {stage === 'fly' && (
        <svg className="lp-landing-intro-trail" viewBox="0 0 480 100" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M0 78 C145 0 310 2 476 56" pathLength="1" strokeWidth="4" strokeLinecap="round" />
        </svg>
      )}
      <div className="lp-landing-intro-logo" aria-hidden="true">
        <span className="lp-landing-intro-plane"><LogoMark /></span>
        <span className="lp-landing-intro-name">lernpilot</span>
      </div>
      {stage !== 'out' && <button type="button" className="lp-landing-intro-skip" onClick={() => setStage('out')}>Pular introdução</button>}
    </div>
  );
}
