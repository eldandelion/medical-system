import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { Snackbar } from '../components/common/Snackbar';

export interface SnackbarOptions {
  message: string;
  variant?: 'default' | 'error';
  icon?: string;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
}

export interface SnackbarContextType {
  showSnackbar: (options: SnackbarOptions | string) => void;
  hideSnackbar: () => void;
}

const SnackbarContext = createContext<SnackbarContextType | undefined>(undefined);

export const SnackbarProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<SnackbarOptions>({ message: '' });

  const showSnackbar = useCallback((opts: SnackbarOptions | string) => {
    const resolved: SnackbarOptions = typeof opts === 'string' ? { message: opts } : opts;
    setOptions(resolved);
    setOpen(true);
  }, []);

  const hideSnackbar = useCallback(() => {
    setOpen(false);
  }, []);

  const value = useMemo<SnackbarContextType>(
    () => ({ showSnackbar, hideSnackbar }),
    [showSnackbar, hideSnackbar]
  );

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      <Snackbar
        open={open}
        message={options.message}
        variant={options.variant}
        icon={options.icon}
        actionLabel={options.actionLabel}
        onAction={() => {
          const action = options.onAction;
          hideSnackbar();
          action?.();
        }}
        onClose={hideSnackbar}
        duration={options.duration ?? 4000}
      />
    </SnackbarContext.Provider>
  );
};

const NOOP_SNACKBAR: SnackbarContextType = {
  showSnackbar: () => {},
  hideSnackbar: () => {},
};

export const useSnackbar = (): SnackbarContextType => {
  const context = useContext(SnackbarContext);
  return context ?? NOOP_SNACKBAR;
};
