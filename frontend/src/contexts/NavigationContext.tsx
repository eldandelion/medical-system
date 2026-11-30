import React, { createContext, useContext, useState, useCallback } from 'react';

export interface NavigationEvent {
  tab: string;
  entityId?: string | number;
  timestamp: number;
}

interface NavigationContextValue {
  lastEvent: NavigationEvent | null;
  currentTab: string;
  navigateToTab: (tab: string, entityId?: string | number) => void;
  setCurrentTab: (tab: string) => void;
}

const NavigationContext = createContext<NavigationContextValue | undefined>(undefined);

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [lastEvent, setLastEvent] = useState<NavigationEvent | null>(null);
  const [currentTab, setCurrentTabState] = useState<string>('Dashboard');

  const navigateToTab = useCallback((tab: string, entityId?: string | number) => {
    setLastEvent({
      tab,
      entityId,
      timestamp: Date.now(),
    });
  }, []);

  const setCurrentTab = useCallback((tab: string) => {
    setCurrentTabState(tab);
  }, []);

  return (
    <NavigationContext.Provider value={{ lastEvent, currentTab, navigateToTab, setCurrentTab }}>
      {children}
    </NavigationContext.Provider>
  );
}

const defaultNavigationValue: NavigationContextValue = {
  lastEvent: null,
  currentTab: 'Dashboard',
  navigateToTab: () => {},
  setCurrentTab: () => {},
};

export function useNavigation(): NavigationContextValue {
  const context = useContext(NavigationContext);
  return context ?? defaultNavigationValue;
}
