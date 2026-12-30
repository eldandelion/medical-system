import React from 'react';

const RELOAD_GUARD_PREFIX = 'mist-chunk-reload:';

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      error.message,
    )
  );
}

/**
 * Wrap a dynamic import in React.lazy with one retry and a guarded reload on
 * stale post-deploy chunk errors.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  chunkKey: string,
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      const mod = await factory();
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.removeItem(`${RELOAD_GUARD_PREFIX}${chunkKey}`);
        } catch {
          // Ignore storage access errors in private/restricted WebViews.
        }
      }
      return mod;
    } catch (firstError) {
      // Retry once for transient network blips before escalating.
      try {
        return await factory();
      } catch (secondError) {
        if (typeof window !== 'undefined' && isChunkLoadError(secondError)) {
          try {
            const key = `${RELOAD_GUARD_PREFIX}${chunkKey}`;
            if (!window.sessionStorage.getItem(key)) {
              window.sessionStorage.setItem(key, '1');
              window.location.reload();
              return new Promise<never>(() => {});
            }
          } catch {
            // Fall through to ErrorBoundary if sessionStorage is unavailable.
          }
        }
        throw secondError ?? firstError;
      }
    }
  });
}

export function lazyNamed<
  TModule extends Record<string, unknown>,
  TKey extends keyof TModule,
>(
  factory: () => Promise<TModule>,
  exportName: TKey,
): React.LazyExoticComponent<
  TModule[TKey] extends React.ComponentType<any> ? TModule[TKey] : never
> {
  return lazyWithRetry(
    () =>
      factory().then((mod) => ({
        default: mod[exportName] as TModule[TKey] extends React.ComponentType<any>
          ? TModule[TKey]
          : never,
      })),
    String(exportName),
  );
}
