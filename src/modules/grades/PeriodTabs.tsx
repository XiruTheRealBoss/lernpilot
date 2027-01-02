import { useId } from 'react';
import { MotionConfig, motion } from 'motion/react';

/** Semesters side by side; the line slides to the one picked. */
export function PeriodTabs({ label, options, value, onChange }: {
  label: string; options: readonly { id: string; label: string }[]; value: string; onChange: (id: string) => void;
}) {
  const line = useId();
  return (
    <MotionConfig reducedMotion="user"><div className="flex flex-wrap" role="group" aria-label={label}>
      {options.map(option => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}
          className={`relative min-h-11 border-b-2 border-borda px-3.5 text-sm ${value === option.id ? 'font-semibold text-texto' : 'font-medium text-texto-suave hover:text-texto'}`}>
          {option.label}
          {value === option.id && <motion.span layoutId={line} aria-hidden="true" transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }} className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-[#f26b1d]" />}
        </button>
      ))}
    </div></MotionConfig>
  );
}
