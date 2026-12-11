import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { useRef, type ReactNode } from 'react'

// One motion for the whole landing, tied to the scroll position (not a one-shot timer): a block rises,
// grows and fades in while it travels from the bottom of the screen to 60% up, and goes back if you scroll back.
const RISE = 90
const GROW = 0.92
const SPAN = 0.55 // share of that travel one block takes
const STEP = 0.14 // extra delay per sibling (i), so a row comes in one after the other

/** Scroll-scrubbed entrance. The wrapper is measured, the inner div moves, so the transform never skews the measurement. */
export function ScrollIn({ children, className, i = 0, rise = RISE, grow = GROW }: { children: ReactNode; className?: string; i?: number; rise?: number; grow?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const still = useReducedMotion()
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start end', 'start 0.4'] })
  const a = Math.min(i * STEP, 1 - SPAN)
  const opacity = useTransform(p, [a, a + SPAN * 0.7], [0, 1])
  const y = useTransform(p, [a, a + SPAN], [rise, 0])
  const scale = useTransform(p, [a, a + SPAN], [grow, 1])
  return (
    <div ref={ref}>
      <motion.div className={className} style={still ? undefined : { opacity, y, scale }}>
        {children}
      </motion.div>
    </div>
  )
}
