/**
 * Shared Framer Motion transition presets for mobile intake screens and overlays.
 */

export const FULL_SCREEN_SLIDE_MOTION = {
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 28 },
  transition: { duration: 0.25, ease: [0.32, 0.72, 0, 1] as const },
};

export const SCREEN_ENTER_MOTION = {
  initial: { opacity: 0, scale: 0.97 },
  animate: { opacity: 1, scale: 1 },
  transition: { duration: 0.22, ease: 'easeOut' as const },
};

export const TAB_PANEL_TRANSITION = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.2 },
};
