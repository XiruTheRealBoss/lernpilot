import { motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'

/** Entrance of a whole block: starts when it comes into view and finishes on its own, so stopping mid-scroll never leaves it half faded. */
export function ScrollIn({ children, className }: { children: ReactNode; className?: string }) {
  const still = useReducedMotion()
  return (
    <motion.div className={className} initial={still ? false : { opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
      {children}
    </motion.div>
  )
}
