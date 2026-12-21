import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent } from '@testing-library/react';
import { Snackbar } from './Snackbar';

describe('Snackbar', () => {
  it('renders with default styling when open is true', () => {
    render(
      <Snackbar
        open={true}
        message="这是一条普通提示"
        onClose={() => {}}
      />
    );

    const snackbar = screen.getByTestId('snackbar');
    expect(snackbar).toBeDefined();
    expect(snackbar.textContent).toContain('这是一条普通提示');
    expect(snackbar.className).toContain('bg-[var(--md-sys-color-inverse-surface)]');
    expect(snackbar.className).toContain('text-[var(--md-sys-color-inverse-on-surface)]');
  });

  it('renders with error color tokens when variant is error', () => {
    render(
      <Snackbar
        open={true}
        message="这是一条错误提示"
        variant="error"
        actionLabel="前往登录"
        onClose={() => {}}
      />
    );

    const snackbar = screen.getByTestId('snackbar');
    expect(snackbar).toBeDefined();
    expect(snackbar.textContent).toContain('这是一条错误提示');
    expect(snackbar.className).toContain('bg-[var(--md-sys-color-error-container)]');
    expect(snackbar.className).toContain('text-[var(--md-sys-color-on-error-container)]');
    expect(snackbar.className).not.toContain('border');

    const button = screen.getByText('前往登录');
    expect(button.className).toContain('text-[var(--md-sys-color-error)]');
  });

  it('fires onAction when action button is clicked', () => {
    const actionSpy = vi.fn();
    render(
      <Snackbar
        open={true}
        message="账号冲突"
        variant="error"
        actionLabel="前往登录"
        onAction={actionSpy}
        onClose={() => {}}
      />
    );

    fireEvent.click(screen.getByText('前往登录'));
    expect(actionSpy).toHaveBeenCalledTimes(1);
  });

  it('defines inverse surface tokens in light theme CSS so default snackbar is opaque', () => {
    const cssPath = resolve(__dirname, '../../index.css');
    const css = readFileSync(cssPath, 'utf-8');
    const lightBlockMatch = css.match(/:root,\s*\.light\s*\{([\s\S]*?)\}/);
    expect(lightBlockMatch).not.toBeNull();
    const lightBlock = lightBlockMatch![1];

    expect(lightBlock).toContain('--md-sys-color-inverse-surface:');
    expect(lightBlock).toContain('--md-sys-color-inverse-on-surface:');
    expect(lightBlock).toContain('--md-sys-color-inverse-primary:');
  });
});
