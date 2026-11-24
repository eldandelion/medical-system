import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { ActionFooter } from './ActionFooter';
import { DetailsContext } from '../../contexts/DetailsContext';

describe('ActionFooter', () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
  });

  it('uses w-full and flex-wrap without overflow-hidden clipping in non-fullscreen mode', () => {
    const { container } = render(
      <DetailsContext.Provider value={{ isFullScreen: false }}>
        <ActionFooter>
          <button type="button">发起转诊</button>
          <button type="button">分配问卷</button>
          <button type="button">更换教师</button>
          <button type="button">取消分配</button>
        </ActionFooter>
      </DetailsContext.Provider>
    );

    const anchor = container.querySelector('.action-footer-anchor') as HTMLElement;
    const wrapper = container.querySelector('.action-footer-content-wrapper') as HTMLElement;
    expect(anchor).toBeTruthy();
    expect(wrapper).toBeTruthy();
    expect(anchor.className).not.toContain('overflow-hidden');
    expect(wrapper.className).toContain('w-full');
    expect(wrapper.className).toContain('flex-wrap');
    expect(wrapper.className).not.toContain('w-fit');
  });

  it('portals actions into #fullscreen-header-actions when isFullScreen is true', () => {
    const target = document.createElement('div');
    target.id = 'fullscreen-header-actions';
    document.body.appendChild(target);

    render(
      <DetailsContext.Provider value={{ isFullScreen: true }}>
        <ActionFooter>
          <button type="button">分配教师</button>
        </ActionFooter>
      </DetailsContext.Provider>
    );

    expect(target.querySelector('button')?.textContent).toBe('分配教师');
    expect(screen.getByText('分配教师')).toBeDefined();
  });
});
