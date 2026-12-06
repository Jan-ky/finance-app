import { useEffect, useRef } from 'react';
import { motion, animate, useReducedMotion } from 'framer-motion';

export const ease = [0.2, 0.8, 0.2, 1];

// Variants shared by every screen: the screen staggers its blocks in, each block rises.
export const page = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
  exit: { opacity: 0, transition: { duration: 0.15 } },
};
const rise = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease } },
};

export function Reveal({ className, children }) {
  return <motion.div className={className} variants={rise}>{children}</motion.div>;
}

// Glass card that lifts on hover, as in the reel: whileHover={{ y: -5 }}
export function Card({ className = '', children, ...rest }) {
  return (
    <motion.div
      className={`card ${className}`}
      whileHover={{ y: -5 }}
      transition={{ type: 'spring', stiffness: 320, damping: 22 }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function CountUp({ value, format }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (reduce) { el.textContent = format(value); return undefined; }
    const ctl = animate(0, value, { duration: 0.9, ease, onUpdate: (v) => { el.textContent = format(v); } });
    return () => ctl.stop();
  }, [value, format, reduce]);
  return <strong ref={ref}>{format(value)}</strong>;
}

// Horizontal fill for progress bars and meters
export function Fill({ pct, color }) {
  return (
    <motion.i
      initial={{ width: 0 }}
      animate={{ width: `${pct}%` }}
      transition={{ duration: 1, ease }}
      style={color ? { background: color } : undefined}
    />
  );
}
