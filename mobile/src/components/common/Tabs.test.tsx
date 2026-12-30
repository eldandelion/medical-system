import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { SecondaryTabs, TabItem } from './Tabs';

const SAMPLE_TABS: TabItem[] = [
  { id: 'overview', label: '转诊概览', icon: 'clinical_notes' },
  { id: 'tracker', label: '转诊进度', icon: 'timeline' },
  { id: 'feedback', label: '诊疗反馈', icon: 'history_edu' },
];

describe('SecondaryTabs', () => {
  it('fires onTabChange when native md-tabs change event is dispatched', () => {
    const onTabChange = vi.fn();
    const { container } = render(
      <SecondaryTabs
        tabs={SAMPLE_TABS}
        activeTab="overview"
        onTabChange={onTabChange}
      />,
    );

    const mdTabs = container.querySelector('md-tabs') as (HTMLElement & { activeTabIndex?: number }) | null;
    expect(mdTabs).not.toBeNull();
    expect(mdTabs?.activeTabIndex).toBe(0);

    mdTabs!.activeTabIndex = 1;
    mdTabs!.dispatchEvent(new Event('change', { bubbles: true }));

    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenCalledWith('tracker');
  });

  it('uses the latest onTabChange callback and tabs list without re-attaching stale listeners', () => {
    const firstHandler = vi.fn();
    const secondHandler = vi.fn();
    const updatedTabs: TabItem[] = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ];

    const { container, rerender } = render(
      <SecondaryTabs
        tabs={SAMPLE_TABS}
        activeTab="overview"
        onTabChange={firstHandler}
      />,
    );

    rerender(
      <SecondaryTabs
        tabs={updatedTabs}
        activeTab="a"
        onTabChange={secondHandler}
      />,
    );

    const mdTabs = container.querySelector('md-tabs') as (HTMLElement & { activeTabIndex?: number }) | null;
    expect(mdTabs).not.toBeNull();

    mdTabs!.activeTabIndex = 2;
    mdTabs!.dispatchEvent(new Event('change', { bubbles: true }));

    expect(firstHandler).not.toHaveBeenCalled();
    expect(secondHandler).toHaveBeenCalledTimes(1);
    expect(secondHandler).toHaveBeenCalledWith('c');
  });

  it('ignores native change events with out-of-range activeTabIndex', () => {
    const onTabChange = vi.fn();
    const { container } = render(
      <SecondaryTabs
        tabs={SAMPLE_TABS}
        activeTab="overview"
        onTabChange={onTabChange}
      />,
    );

    const mdTabs = container.querySelector('md-tabs') as (HTMLElement & { activeTabIndex?: number }) | null;
    mdTabs!.activeTabIndex = 99;
    mdTabs!.dispatchEvent(new Event('change', { bubbles: true }));

    expect(onTabChange).not.toHaveBeenCalled();
  });

  it('supports click fallback on md-secondary-tab in jsdom', () => {
    const onTabChange = vi.fn();
    const { container } = render(
      <SecondaryTabs
        tabs={SAMPLE_TABS}
        activeTab="overview"
        onTabChange={onTabChange}
      />,
    );

    const tabEls = container.querySelectorAll('md-secondary-tab');
    expect(tabEls.length).toBe(3);

    fireEvent.click(tabEls[2]);
    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenCalledWith('feedback');
  });
});
