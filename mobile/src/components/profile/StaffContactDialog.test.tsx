import { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { StaffContactDialog } from './StaffContactDialog';
import { SnackbarProvider } from '../../contexts/SnackbarContext';

describe('StaffContactDialog (mobile)', () => {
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

  it('does not render when closed', () => {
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

  it('renders copyable name, phone, and email inside md-dialog and persists toast on close', async () => {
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
    expect(dialog.tagName.toLowerCase()).toBe('md-dialog');
    expect(screen.getByText('王主任')).toBeDefined();
    expect(screen.getByText('13800138003')).toBeDefined();
    expect(screen.getByText('wang_head@univ.edu.cn')).toBeDefined();

    fireEvent.click(screen.getByLabelText('复制姓名'));
    expect(writeTextMock).toHaveBeenCalledWith('王主任');
    fireEvent.click(screen.getByLabelText('复制手机号码'));
    expect(writeTextMock).toHaveBeenCalledWith('13800138003');
    fireEvent.click(screen.getByLabelText('复制电子邮箱'));
    expect(writeTextMock).toHaveBeenCalledWith('wang_head@univ.edu.cn');

    await waitFor(() => {
      expect(within(dialog).getByText('已复制到剪贴板')).toBeDefined();
    });

    fireEvent.click(within(dialog).getByText('关闭'));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('已复制到剪贴板')).toBeDefined();
    });
  });

  it('closes when md-dialog emits closed event and handles clipboard errors', async () => {
    const onClose = vi.fn();
    writeTextMock.mockRejectedValue(new Error('denied'));
    Object.defineProperty(document, 'execCommand', {
      value: vi.fn().mockReturnValue(false),
      configurable: true,
    });

    render(
      <SnackbarProvider>
        <StaffContactDialog
          open={true}
          title="负责教师"
          contact={{ name: '李老师', phone: '13900001111' }}
          onClose={onClose}
        />
      </SnackbarProvider>
    );

    fireEvent.click(screen.getByLabelText('复制手机号码'));
    await waitFor(() => {
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('复制失败，请长按或手动选择复制')).toBeDefined();
    });

    const dialogEl = document.querySelector('md-dialog') as HTMLElement;
    fireEvent(dialogEl, new Event('closed'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders 暂无 for missing contact fields and unassigned guidance when null', () => {
    const { rerender } = render(
      <StaffContactDialog
        open={true}
        title="负责教师"
        contact={{ name: '李老师', phone: null, email: '   ' }}
        onClose={() => {}}
      />
    );

    expect(screen.getAllByText('暂无')).toHaveLength(2);
    expect(screen.queryByLabelText('复制手机号码')).toBeNull();
    expect(screen.queryByLabelText('复制电子邮箱')).toBeNull();

    rerender(
      <StaffContactDialog
        open={true}
        title="负责教师"
        contact={null}
        onClose={() => {}}
      />
    );

    expect(screen.getByText('暂未分配负责教师')).toBeDefined();
  });
});
