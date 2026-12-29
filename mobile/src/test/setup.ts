// Vitest Test Setup
import { vi } from 'vitest';
import { MotionGlobalConfig } from 'motion/react';
import { configure } from '@testing-library/react';

// Route-colocated @material/web side-effect registrations crash in jsdom
// because jsdom does not implement ElementInternals.setFormValue. Keep them
// as plain elements in unit tests (matching the pre-split main.tsx behavior).
vi.mock('@material/web/iconbutton/icon-button.js', () => ({}));
vi.mock('@material/web/iconbutton/filled-icon-button.js', () => ({}));
vi.mock('@material/web/iconbutton/filled-tonal-icon-button.js', () => ({}));
vi.mock('@material/web/tabs/tabs.js', () => ({}));
vi.mock('@material/web/tabs/secondary-tab.js', () => ({}));
vi.mock('@material/web/textfield/outlined-text-field.js', () => ({}));
vi.mock('@material/web/select/outlined-select.js', () => ({}));
vi.mock('@material/web/select/select-option.js', () => ({}));
vi.mock('@material/web/chips/chip-set.js', () => ({}));
vi.mock('@material/web/chips/filter-chip.js', () => ({}));
vi.mock('@material/web/chips/assist-chip.js', () => ({}));
vi.mock('@material/web/radio/radio.js', () => ({}));
vi.mock('@material/web/checkbox/checkbox.js', () => ({}));
vi.mock('@material/web/ripple/ripple.js', () => ({}));
vi.mock('@material/web/slider/slider.js', () => ({}));
vi.mock('@material/web/menu/menu.js', () => ({}));
vi.mock('@material/web/menu/menu-item.js', () => ({}));

MotionGlobalConfig.skipAnimations = true;
configure({ asyncUtilTimeout: 4000 });

const storageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] || null,
  };
})();

Object.defineProperty(window, 'localStorage', {
  value: storageMock,
  writable: true,
});

Object.defineProperty(globalThis, 'localStorage', {
  value: storageMock,
  writable: true,
});
