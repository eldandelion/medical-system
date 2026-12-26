/// <reference types="vite/client" />

import 'react';

interface ImportMetaEnv {
  readonly VITE_ENABLE_TRIAL_DEV_TOOLS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      [elemName: string]: any;
    }
  }
}

export {};
