import * as React from 'react';
import { helpIndex } from 'virtual:help-index';
import { useAuth, type Role } from './AuthContext';
import {
  DEFAULT_HELP_LOCALE,
  HELP_LOCALES,
  isArticleVisibleForRole,
  type HelpLocale,
} from '../docs/schema';

export type HelpMode = 'closed' | 'popover' | 'drawer';

const HELP_LOCALE_STORAGE_KEY = 'app-help-locale';

function readStoredLocale(): HelpLocale {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      const saved = localStorage.getItem(HELP_LOCALE_STORAGE_KEY);
      if (saved && (HELP_LOCALES as readonly string[]).includes(saved)) {
        return saved as HelpLocale;
      }
    }
  } catch {
    // ignore storage access errors
  }
  return DEFAULT_HELP_LOCALE;
}

export interface HelpContextValue {
  mode: HelpMode;
  isOpen: boolean;
  activeArticleId: string | null;
  query: string;
  locale: HelpLocale;
  showAllRolesForAdmin: boolean;
  openPopover: (articleId?: string, targetLocale?: HelpLocale) => void;
  togglePopover: () => void;
  closeHelp: () => void;
  openArticle: (id: string) => void;
  backToHome: () => void;
  pinToDrawer: () => void;
  unpinToPopover: () => void;
  setQuery: (query: string) => void;
  setLocale: (locale: HelpLocale) => void;
  setShowAllRolesForAdmin: (showAll: boolean) => void;
}

const HelpContext = React.createContext<HelpContextValue | undefined>(undefined);

const EDITABLE_HOST_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'MD-OUTLINED-TEXT-FIELD',
  'MD-FILLED-TEXT-FIELD',
  'MD-OUTLINED-SELECT',
  'MD-FILLED-SELECT',
]);

function isEditableElementFocused(): boolean {
  const active = document.activeElement;
  if (!active || !(active instanceof HTMLElement)) {
    return false;
  }
  if (active.isContentEditable) {
    return true;
  }
  if (EDITABLE_HOST_TAGS.has(active.tagName.toUpperCase())) {
    return true;
  }
  const shadowActive = active.shadowRoot?.activeElement;
  if (shadowActive instanceof HTMLElement) {
    if (shadowActive.isContentEditable || EDITABLE_HOST_TAGS.has(shadowActive.tagName.toUpperCase())) {
      return true;
    }
  }
  return false;
}

export function HelpProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const role: Role = session.role;

  const [mode, setMode] = React.useState<HelpMode>('closed');
  const [activeArticleId, setActiveArticleId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState<string>('');
  const [locale, setLocaleState] = React.useState<HelpLocale>(() => readStoredLocale());
  const [showAllRolesForAdmin, setShowAllRolesForAdminState] = React.useState<boolean>(false);

  const setLocale = React.useCallback((nextLocale: HelpLocale) => {
    setLocaleState(nextLocale);
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem(HELP_LOCALE_STORAGE_KEY, nextLocale);
      }
    } catch {
      // ignore storage access errors
    }
  }, []);

  const setShowAllRolesForAdmin = React.useCallback(
    (showAll: boolean) => {
      setShowAllRolesForAdminState(role === 'admin' ? showAll : false);
    },
    [role]
  );

  // Prevent cross-role article retention when switching active user role
  React.useEffect(() => {
    if (role !== 'admin') {
      setShowAllRolesForAdminState(false);
    }
    setActiveArticleId((prevId) => {
      if (!prevId) return null;
      const entry = helpIndex.find(
        (item) => item.id === prevId && isArticleVisibleForRole(item.roles, role)
      );
      if (!entry) {
        setMode((prevMode) => (prevMode === 'drawer' ? 'closed' : prevMode));
        return null;
      }
      return prevId;
    });
  }, [role]);

  const openPopover = React.useCallback(
    (articleId?: string, targetLocale?: HelpLocale) => {
      if (targetLocale) {
        setLocale(targetLocale);
      }
      if (articleId) {
        setActiveArticleId(articleId);
      }
      setMode('popover');
    },
    [setLocale]
  );

  const togglePopover = React.useCallback(() => {
    setMode((prev) => (prev === 'closed' ? 'popover' : 'closed'));
  }, []);

  const closeHelp = React.useCallback(() => {
    setMode('closed');
  }, []);

  const openArticle = React.useCallback((id: string) => {
    setActiveArticleId(id);
  }, []);

  const backToHome = React.useCallback(() => {
    setActiveArticleId(null);
  }, []);

  const pinToDrawer = React.useCallback(() => {
    setMode('drawer');
  }, []);

  const unpinToPopover = React.useCallback(() => {
    setMode('popover');
  }, []);

  // Global keyboard shortcuts: '?' toggles Help popover; 'Escape' closes popover
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isEditableElementFocused()) {
          return;
        }
        e.preventDefault();
        togglePopover();
        return;
      }

      if (e.key === 'Escape' && mode === 'popover') {
        e.preventDefault();
        closeHelp();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, togglePopover, closeHelp]);

  const value = React.useMemo<HelpContextValue>(
    () => ({
      mode,
      isOpen: mode !== 'closed',
      activeArticleId,
      query,
      locale,
      showAllRolesForAdmin: role === 'admin' && showAllRolesForAdmin,
      openPopover,
      togglePopover,
      closeHelp,
      openArticle,
      backToHome,
      pinToDrawer,
      unpinToPopover,
      setQuery,
      setLocale,
      setShowAllRolesForAdmin,
    }),
    [
      mode,
      activeArticleId,
      query,
      locale,
      role,
      showAllRolesForAdmin,
      openPopover,
      togglePopover,
      closeHelp,
      openArticle,
      backToHome,
      pinToDrawer,
      unpinToPopover,
      setLocale,
      setShowAllRolesForAdmin,
    ]
  );

  return <HelpContext.Provider value={value}>{children}</HelpContext.Provider>;
}

const defaultHelpValue: HelpContextValue = {
  mode: 'closed',
  isOpen: false,
  activeArticleId: null,
  query: '',
  locale: DEFAULT_HELP_LOCALE,
  showAllRolesForAdmin: false,
  openPopover: () => {},
  togglePopover: () => {},
  closeHelp: () => {},
  openArticle: () => {},
  backToHome: () => {},
  pinToDrawer: () => {},
  unpinToPopover: () => {},
  setQuery: () => {},
  setLocale: () => {},
  setShowAllRolesForAdmin: () => {},
};

export function useHelp(): HelpContextValue {
  const context = React.useContext(HelpContext);
  return context ?? defaultHelpValue;
}
