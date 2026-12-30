import * as React from 'react';
import type { MdTabs } from '@material/web/tabs/tabs';
import '@material/web/tabs/tabs.js';
import '@material/web/tabs/secondary-tab.js';

export interface TabItem {
  id: string;
  label: string;
  icon?: string;
}

interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  className?: string;
  fitContent?: boolean;
  hideBorder?: boolean;
}

/**
 * Material Design 3 Secondary Tabs component.
 * Used for sub-section navigation within a content area (e.g. details panels).
 * Uses @material/web components for native MD3 behavior.
 */
export function SecondaryTabs({
  tabs,
  activeTab,
  onTabChange,
  className = '',
  fitContent = false,
  hideBorder = false,
}: TabsProps) {
  const [tabsEl, setTabsEl] = React.useState<MdTabs | null>(null);
  const tabsRef = React.useRef(tabs);
  const onTabChangeRef = React.useRef(onTabChange);

  React.useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  React.useEffect(() => {
    onTabChangeRef.current = onTabChange;
  }, [onTabChange]);

  const setTabsNode = React.useCallback((node: HTMLElement | null) => {
    setTabsEl(node as MdTabs | null);
  }, []);

  const activeIndex = tabs.findIndex((tab) => tab.id === activeTab);

  React.useEffect(() => {
    if (tabsEl) {
      tabsEl.activeTabIndex = activeIndex >= 0 ? activeIndex : 0;
    }
  }, [tabsEl, activeIndex]);

  React.useEffect(() => {
    if (!tabsEl) return;

    const handleChange = (e: Event) => {
      const target = e.target as MdTabs | null;
      const index = target?.activeTabIndex;
      const nextTab = index !== undefined ? tabsRef.current[index] : undefined;
      if (nextTab) {
        onTabChangeRef.current(nextTab.id);
      }
    };

    tabsEl.addEventListener('change', handleChange);
    return () => {
      tabsEl.removeEventListener('change', handleChange);
    };
  }, [tabsEl]);

  const borderClass = hideBorder
    ? ''
    : 'border-b border-[var(--md-sys-color-outline-variant)] border-opacity-30';

  return (
    <div
      className={`sticky top-0 z-20 bg-[var(--md-sys-color-surface)] ${borderClass} shrink-0 details-tabs-list ${className}`}
    >
      <md-tabs
        ref={setTabsNode}
        className={fitContent ? 'w-fit' : ''}
        style={fitContent ? { width: 'fit-content' } : undefined}
      >
        {tabs.map((tab, idx) => (
          <md-secondary-tab
            key={tab.id}
            active={idx === activeIndex ? true : undefined}
            onClick={() => onTabChange(tab.id)}
          >
            {tab.icon && <md-icon slot="icon">{tab.icon}</md-icon>}
            {tab.label}
          </md-secondary-tab>
        ))}
      </md-tabs>
    </div>
  );
}
