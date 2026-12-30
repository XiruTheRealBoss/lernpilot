import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { t } from '../../i18n';
import { dayTitle, drawRoute, initial, lessons, shortWeekday, TABS, testName, type RouteDay, type RouteSize } from './route';

let pen: CanvasRenderingContext2D | null = null;
const measure = (text: string, px: number, bold: boolean) => {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = `${bold ? 700 : 400} ${px}px "Public Sans", system-ui, sans-serif`;
  return pen.measureText(text).width;
};

/** The test's pin, with its tip at 0,0. */
export const Pin = () => (
  <>
    <path d="M0 0C-4-8-13-13-13-23a13 13 0 0 1 26 0C13-13 4-8 0 0Z" fill="#f26b1d" />
    <path d="M-5-29.5h10v13h-10zM-2.5-25.5h5M-2.5-21.5h5" fill="none" stroke="#04102b" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
  </>
);

/** The logo's plane seen from the side, on the line at 0,0. */
const Plane = () => (
  <>
    <path d="M2-24.5 13-20.5 2-16.5-9-20.5Z" />
    <path d="M-3-17.5v3.5h10v-3.5L2-15.7Z" />
    <path d="M11-20.3v5" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="2" cy="-10.5" r="4.6" />
    <path d="M-22-13.5c0-1 .7-1.5 1.6-1.5h2.2c.8 0 1.3.3 1.7.9l5 7.3H12c5.5 0 8.5 2.5 8.5 6S17.5 6.5 12 6.5H-4C-13 6.5-21.5 3-22-3Z" />
    <path d="M-7 1.2H9" stroke="#04102b" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M-4.5-6.9H8.5" stroke="#04102b" strokeWidth="1.6" />
    <path d="M24-10V9.5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M20 0h4" stroke="#fff" strokeWidth="2.4" />
    <circle cx="6" cy="11" r="2.9" />
  </>
);

const LABEL = {
  test: 'whitespace-nowrap font-bold leading-[1.2] text-[.9375rem] lg:text-[1.125rem]',
  stop: 'whitespace-nowrap font-bold leading-[1.2] text-[.8125rem] lg:text-[.875rem]',
  key: 'text-balance text-[.8125rem] leading-[1.3] text-[#9fb2dc]',
};

/** The week as a flight: the plane is today, the higher the line the fuller the day, and the last test is where it lands. */
export function WeekRoute({ week, title, sub, picked, onPick }: {
  week: RouteDay[]; title: string; sub: string; picked?: RouteDay; onPick: (day: RouteDay) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<RouteSize | null>(null);
  useLayoutEffect(() => {
    const read = () => {
      const { width, left } = box.current!.getBoundingClientRect();
      const big = innerWidth >= 1024;
      // text enlarged by the phone's or the browser's settings is wider than the canvas says
      const zoom = Math.max(1, probe.current!.offsetWidth / measure(probe.current!.textContent!, big ? 14 : 13, true));
      setSize({ w: width, side: left, big, zoom: zoom < 1.05 ? 1 : zoom, text: { w: text.current!.offsetWidth, h: text.current!.offsetHeight } });
    };
    read();
    void document.fonts.ready.then(() => box.current && read()); // the labels are measured with the real font
    const watch = new ResizeObserver(read);
    watch.observe(box.current!);
    watch.observe(text.current!);
    watch.observe(probe.current!);
    addEventListener('resize', read); // on wide screens only the margin grows, and the observer does not see it
    return () => {
      watch.disconnect();
      removeEventListener('resize', read);
    };
  }, []);
  const r = size && drawRoute(week, size, measure);
  const names = week.map((d, i) => (i ? shortWeekday(d.date) : t('hoje')));
  const tight = r && names.some((name) => measure(name, 13 * size.zoom!, true) > r.col - 4);

  return (
    // the navy goes to both edges of the screen, the content stays on the page's margins
    <section className="lp-design-route mx-[calc(50%-50vw)] -mt-6 bg-[#04102b] px-[calc(50vw-50%)] text-white lg:-mt-9">
      <div ref={box} style={{ height: r ? r.height : 386 }} className="relative isolate">
        <div ref={text} className="w-fit pt-4">
          {/* only the name of a test makes the title this long; enlarged text is never cut. The padding keeps the tail of a "g" whole */}
          <h1 className={`${size && size.zoom! > 1 ? '' : '-mb-[.1em] line-clamp-4 pb-[.1em]'} text-balance break-words font-display font-semibold leading-[1.1] tracking-[-.022em] ${title.length > 45 ? 'max-w-[20ch] text-[1.4375rem] lg:text-[2rem]' : 'max-w-[15ch] text-[1.75rem] lg:text-[2.625rem]'}`}>{title}</h1>
          <p className="mt-2 max-w-[42ch] text-[.9375rem] leading-[1.4] text-balance text-[#b9c8ea] lg:max-w-[38ch] lg:text-[1rem]">{sub}</p>
        </div>
        <span ref={probe} aria-hidden="true" className={`invisible absolute left-0 top-0 ${LABEL.stop}`}>0123456789</span>
        {r && (
          <div className="lp-appear pointer-events-none absolute inset-0" aria-hidden="true">
            <svg className="absolute inset-0 h-full w-full overflow-visible" fill="none">
              {r.stems.map((s) => (
                <path key={s.x} d={`M${s.x} ${s.y}V${s.to}`} stroke={s.test ? '#f26b1d' : '#fff'} strokeOpacity={s.test ? 0.6 : 0.4} />
              ))}
              <path d={r.solid} stroke="#f26b1d" strokeWidth="3.5" strokeLinecap="round" />
              {r.legs.map((l) => (
                <path key={l.d} d={l.d} strokeDasharray={l.dash} strokeDashoffset={l.offset} strokeLinecap="round" stroke={l.after ? '#fff' : '#f26b1d'} strokeOpacity={l.after ? 0.3 : 1} strokeWidth={l.after ? 1.5 : 3} />
              ))}
              {r.dots.map((d) => (
                <circle key={d.i} cx={d.x} cy={d.y} r="6" fill="#04102b" stroke="#fff" strokeWidth="2.5" />
              ))}
              {r.pins.map((p) => (
                <g key={p.i} transform={`translate(${p.x} ${p.y}) scale(${p.k})`}><Pin /></g>
              ))}
              <g transform={`translate(${r.plane.x} ${r.plane.y}) scale(${r.plane.k})`} fill="#fff"><Plane /></g>
            </svg>
            {r.labels.map((l) => (
              <div
                key={`${l.kind}${l.x}`}
                style={{ left: l.x, top: l.y, width: l.w, textAlign: l.align }}
                className={`absolute ${LABEL[l.kind]}`}
              >
                {l.text}
                {l.sub && <span className="block text-[.8125rem] leading-[1.3] font-normal text-[#b9c8ea] lg:text-[.875rem]">{l.sub}</span>}
              </div>
            ))}
          </div>
        )}
        <div role="group" aria-label={t('Próximos 7 dias')} style={r ? { height: r.height - r.tabs, left: -r.out, right: -r.out } : { height: TABS, left: -2, right: -2 }} className="absolute bottom-0 grid grid-cols-7">
          {week.map((d, i) => {
            const work = [d.tasks.length > 0 && lessons(d.tasks.length), ...d.tests.map(testName)].filter(Boolean).join(', ') || t('livre');
            const on = d === picked;
            return (
              <button
                key={i}
                id={`dia-${d.date.getDate()}`}
                type="button"
                onClick={() => onPick(d)}
                aria-pressed={on}
                aria-label={`${i ? '' : `${t('hoje')}, `}${dayTitle(d.date)}: ${work}`}
                // the column above the day, up to the line, answers to the same tap
                style={r ? ({ '--up': `${r.tabs - r.tops[i] + 20}px` } as CSSProperties) : undefined}
                // the gap between two days is a clear border inside the button, so it is part of the tap area
                className={`relative flex min-w-0 flex-col items-center justify-center rounded-t-[14px] border-x-2 border-transparent bg-clip-padding text-[.8125rem] leading-[1.25] before:absolute before:-inset-x-0.5 before:bottom-full before:h-[var(--up)] ${on ? 'bg-[#f4f7fc]' : 'bg-[#152448] hover:bg-[#1f3261]'} ${i ? on ? 'text-[#5b6b88]' : 'text-[#c3d0ee]' : on ? 'font-bold text-[#04102b]' : 'font-bold'}`}
              >
                {tight ? initial(d.date) : names[i]}
                <b className={`font-display text-[1.1875rem] font-semibold leading-[1.2] lg:text-[1.3125rem] ${on ? 'text-[#04102b]' : 'text-white'}`}>{d.date.getDate()}</b>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
