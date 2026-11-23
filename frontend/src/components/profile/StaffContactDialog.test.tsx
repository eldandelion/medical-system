import React, { useState } from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { StaffContactDialog } from './StaffContactDialog';
import { SnackbarProvider } from '../../contexts/SnackbarContext';

describe('StaffContactDialog (desktop)', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);
  let originalClipboardDesc: PropertyDescriptor | undefined;
  let originalExecCommandDesc: PropertyDescriptor | undefined;

  beforeEach(() => {
    originalClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    originalExecCommandDesc = Object.getOwnPropertyDescriptor(document, 'execCommand');
    writeTextMock.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    if (originalClipboardDesc) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDesc);
    } else {
      delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
    if (originalExecCommandDesc) {
      Object.defineProperty(document, 'execCommand', originalExecCommandDesc);
    } else {
      delete (document as unknown as Record<string, unknown>).execCommand;
    }
    vi.restoreAllMocks();
  });

  it('renders nothing when closed', () => {
    render(
      <StaffContactDialog
        open={false}
        title="主任辅导员"
        contact={{ name: '王主任', phone: '13800138003', email: 'wang_head@univ.edu.cn' }}
        onClose={() => {}}
      />
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('displays named dialog with copy buttons and persists copy toast after immediate close', async () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <SnackbarProvider>
          <StaffContactDialog
            open={open}
            title="主任辅导员"
            contact={{
              name: '王主任',
              phone: '13800138003',
              email: 'wang_head@univ.edu.cn',
            }}
            onClose={() => setOpen(false)}
          />
        </SnackbarProvider>
      );
    }

    render(<Harness />);

    const dialog = screen.getByRole('dialog', { name: '主任辅导员' });
    expect(dialog).toBeDefined();
    expect(screen.getByText('王主任')).toBeDefined();
    expect(screen.getByText('13800138003')).toBeDefined();
    expect(screen.getByText('wang_head@univ.edu.cn')).toBeDefined();

    fireEvent.click(screen.getByLabelText('复制姓名'));
    expect(writeTextMock).toHaveBeenCalledWith('王主任');

    fireEvent.click(screen.getByLabelText('复制手机号码'));
    expect(writeTextMock).toHaveBeenCalledWith('13800138003');

    fireEvent.click(screen.getByLabelText('复制电子邮箱'));
    expect(writeTextMock).toHaveBeenCalledWith('wang_head@univ.edu.cn');

    // Immediately close dialog and verify SnackbarProvider keeps toast visible
    fireEvent.click(screen.getByText('关闭'));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('已复制到剪贴板')).toBeDefined();
    });
  });

  it('supports Escape key and backdrop dismissal', () => {
    const onClose = vi.fn();
    render(
      <StaffContactDialog
        open={true}
        title="主任辅导员"
        contact={{ name: '王主任', phone: '13800138003' }}
        onClose={onClose}
      />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const backdrop = document.querySelector('.generic-dialog-overlay > div') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('uses execCommand fallback when navigator.clipboard is unavailable and shows error feedback when both fail', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });
    const execMock = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
    Object.defineProperty(document, 'execCommand', {
      value: execMock,
      configurable: true,
    });

    render(
      <SnackbarProvider>
        <StaffContactDialog
          open={true}
          title="主任辅导员"
          contact={{ name: '王主任', phone: '13800138003', email: 'wang_head@univ.edu.cn' }}
          onClose={() => {}}
        />
      </SnackbarProvider>
    );

    fireEvent.click(screen.getByLabelText('复制手机号码'));
    expect(execMock).toHaveBeenCalledWith('copy');
    await waitFor(() => {
      expect(screen.getByText('已复制到剪贴板')).toBeDefined();
    });

    fireEvent.click(screen.getByLabelText('复制电子邮箱'));
    await waitFor(() => {
      expect(screen.getByText('复制失败，请手动选择复制')).toBeDefined();
    });
  });

  it('shows 暂无 without copy button for missing phone or email fields and unassigned guidance when null', () => {
    const { rerender } = render(
      <StaffContactDialog
        open={true}
        title="负责教师"
        contact={{ name: '艾米丽·沃森', phone: '  ', email: null }}
        onClose={() => {}}
      />
    );

    expect(screen.getByLabelText('复制姓名')).toBeDefined();
    expect(screen.queryByLabelText('复制手机号码')).toBeNull();
    expect(screen.queryByLabelText('复制电子邮箱')).toBeNull();
    expect(screen.getAllByText('暂无')).toHaveLength(2);

    rerender(
      <StaffContactDialog
        open={true}
        title="负责教师"
        contact={null}
        onClose={() => {}}
      />
    );

    expect(screen.getByText('暂未分配负责教师')).toBeDefined();
    expect(screen.queryByLabelText('复制姓名')).toBeNull();
  });
});
