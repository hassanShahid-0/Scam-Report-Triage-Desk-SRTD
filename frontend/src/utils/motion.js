/** True when the person asked the operating system for less motion. CSS checks the same setting in _motion.scss. */
export const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
