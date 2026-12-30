import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';

function ThrowingChild({ error }: { error: Error | null }): React.ReactElement {
  if (error) {
    throw error;
  }
  return <div>正常内容</div>;
}

describe('ChunkErrorBoundary', () => {
  const originalLocation = window.location;
  const reloadSpy = vi.fn();

  beforeEach(() => {
    reloadSpy.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        reload: reloadSpy,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('reloads the window when retrying after a chunk-load error', () => {
    const chunkError = new TypeError(
      'Failed to fetch dynamically imported module: https://example.com/assets/chunk.js',
    );
    const onReset = vi.fn();

    render(
      <ChunkErrorBoundary fallbackMessage="加载失败" onReset={onReset}>
        <ThrowingChild error={chunkError} />
      </ChunkErrorBoundary>,
    );

    expect(screen.getByText('加载失败')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /重新加载/ }));
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(onReset).not.toHaveBeenCalled();
  });

  it('resets state and calls onReset without reloading on a normal render error', () => {
    let shouldThrow = true;
    function FlakyChild() {
      if (shouldThrow) {
        throw new Error('Unexpected render crash');
      }
      return <div>恢复成功</div>;
    }

    const onReset = vi.fn(() => {
      shouldThrow = false;
    });

    render(
      <ChunkErrorBoundary fallbackMessage="组件出错" onReset={onReset}>
        <FlakyChild />
      </ChunkErrorBoundary>,
    );

    expect(screen.getByText('组件出错')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /重新加载/ }));
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByText('恢复成功')).toBeDefined();
  });
});
