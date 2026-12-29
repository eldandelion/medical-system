import type React from 'react';

/**
 * Shared tertiary color theme overrides for `<md-slider>` across trial & assessment flows.
 */
export const SLIDER_TERTIARY_STYLE: React.CSSProperties = {
  width: '100%',
  '--md-sys-color-primary': 'var(--md-sys-color-tertiary)',
  '--md-sys-color-on-primary': 'var(--md-sys-color-on-tertiary)',
  '--md-slider-active-track-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-focus-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-hover-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-pressed-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-hover-state-layer-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-pressed-state-layer-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-label-container-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-label-text-color': 'var(--md-sys-color-on-tertiary)',
  '--md-slider-with-tick-marks-active-container-color': 'var(--md-sys-color-on-tertiary)',
} as React.CSSProperties;
