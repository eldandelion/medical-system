import React, { useCallback, useEffect, useRef, useState } from 'react';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/iconbutton/filled-icon-button.js';
import '@material/web/iconbutton/filled-tonal-icon-button.js';

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parseTimestamp(timestamp: string): Date | null {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatChatDayLabel(timestamp: string): string {
  const date = parseTimestamp(timestamp);
  if (!date) return '';
  return `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_LABELS[date.getDay()]}`;
}

export interface ChatDayGroup<T extends { timestamp: string }> {
  key: string;
  label: string;
  turns: T[];
}

export function groupTurnsByDay<T extends { timestamp: string }>(
  turns: T[]
): ChatDayGroup<T>[] {
  const groups: ChatDayGroup<T>[] = [];
  for (const turn of turns) {
    const date = parseTimestamp(turn.timestamp);
    const key = date
      ? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
      : 'unknown';
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.turns.push(turn);
    } else {
      groups.push({ key, label: formatChatDayLabel(turn.timestamp), turns: [turn] });
    }
  }
  return groups;
}

export const ChatDateDivider: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center justify-center py-1">
    <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
      {label}
    </span>
  </div>
);

export interface TrialChatScrollAreaProps {
  scrollKey: string | number;
  children: React.ReactNode;
  /** Floating composer rendered over the bottom edge of the rounded chat sheet. */
  composer?: React.ReactNode;
  /** Bottom padding on `<main>` so the last message can scroll above the floating composer. */
  scrollPaddingBottomClassName?: string;
  /** Vertical offset class for the floating scroll-to-bottom button. */
  scrollToBottomBottomClassName?: string;
  /** Marks the end of the message stream when trailing panels follow it. */
  endAnchorRef?: React.RefObject<HTMLElement | null>;
}

const SCROLL_TO_BOTTOM_THRESHOLD_PX = 80;

/**
 * Scrollable messenger chat region: keeps the newest content in view whenever
 * scrollKey changes, layout grows, or the viewport shrinks, and offers a
 * floating jump control when the user scrolls away from the latest message.
 */
export const TrialChatScrollArea: React.FC<TrialChatScrollAreaProps> = ({
  scrollKey,
  children,
  composer,
  scrollPaddingBottomClassName = 'pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)] scroll-pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)]',
  scrollToBottomBottomClassName = 'bottom-[calc(env(safe-area-inset-bottom,0px)+6rem)]',
  endAnchorRef,
}) => {
  const scrollRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const autoFollowRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  const scrollToLatest = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    autoFollowRef.current = true;
    const anchor = endAnchorRef?.current;
    if (anchor && el.contains(anchor) && typeof anchor.scrollIntoView === 'function') {
      anchor.scrollIntoView({ block: 'end', inline: 'nearest' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    lastScrollTopRef.current = el.scrollTop;
    setShowScrollToBottom(false);
  }, [endAnchorRef]);

  useEffect(() => {
    scrollToLatest();
  }, [scrollKey, scrollToLatest]);

  // Custom element upgrades, font swaps, and keyboard resizes change layout
  // after the first paint, so re-pin to the newest message while auto-following.
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(() => {
      if (!autoFollowRef.current) return;
      scrollToLatest();
    });
    observer.observe(scroller);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [scrollToLatest]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    const previousTop = lastScrollTopRef.current;
    lastScrollTopRef.current = currentTop;
    const anchor = endAnchorRef?.current;
    const elRect = el.getBoundingClientRect();
    let nearLatest: boolean;
    if (anchor && el.contains(anchor) && elRect.height > 0) {
      const anchorRect = anchor.getBoundingClientRect();
      nearLatest =
        anchorRect.bottom <= elRect.bottom + SCROLL_TO_BOTTOM_THRESHOLD_PX &&
        anchorRect.bottom >= elRect.top;
    } else {
      nearLatest =
        el.scrollHeight - currentTop - el.clientHeight <= SCROLL_TO_BOTTOM_THRESHOLD_PX;
    }
    if (nearLatest) {
      autoFollowRef.current = true;
      setShowScrollToBottom(false);
      return;
    }
    if (autoFollowRef.current && currentTop === previousTop) {
      // A scroll event queued before late layout growth can land after the
      // content expanded; stay pinned instead of treating it as a user scroll.
      scrollToLatest();
      return;
    }
    autoFollowRef.current = false;
    setShowScrollToBottom(true);
  }, [endAnchorRef, scrollToLatest]);

  const effectivePaddingBottom = composer ? scrollPaddingBottomClassName : 'pb-4';
  const effectiveScrollToBottomOffset = composer ? scrollToBottomBottomClassName : 'bottom-3';

  return (
    <div className="relative flex-1 min-h-0 flex flex-col bg-[var(--md-sys-color-surface-container)]">
      <div className="relative flex-1 min-h-0 flex flex-col bg-[var(--md-sys-color-surface)] rounded-t-[28px] overflow-hidden">
        <main
          ref={scrollRef}
          onScroll={handleScroll}
          className={`flex-1 overflow-y-auto overscroll-contain px-4 pt-4 ${effectivePaddingBottom}`}
        >
          <div ref={contentRef}>{children}</div>
        </main>
        {composer}
      </div>
      {showScrollToBottom && (
        <div
          className={`absolute ${effectiveScrollToBottomOffset} left-1/2 -translate-x-1/2 z-30 rounded-full`}
        >
          <md-elevation
            style={{ '--md-elevation-level': '3' } as React.CSSProperties}
          />
          <md-filled-tonal-icon-button
            aria-label="滚动到最新消息"
            className="relative"
            onClick={scrollToLatest}
          >
            <md-icon>arrow_downward</md-icon>
          </md-filled-tonal-icon-button>
        </div>
      )}
    </div>
  );
};

export const ChatComposer: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <footer
    aria-label="消息输入"
    className="absolute inset-x-0 bottom-0 z-20 pointer-events-none px-3 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]"
  >
    <div className="max-w-md mx-auto space-y-2">{children}</div>
  </footer>
);

export const MAX_CHAT_INPUT_LENGTH = 1000;

export interface ChatInputFieldProps {
  label: string;
  value: string;
  disabled?: boolean;
  maxLength?: number;
  onChange: (value: string) => void;
  onSubmit?: () => void;
}

export const ChatInputField: React.FC<ChatInputFieldProps> = ({
  label,
  value,
  disabled = false,
  maxLength = MAX_CHAT_INPUT_LENGTH,
  onChange,
  onSubmit,
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const clamped = raw.length > maxLength ? raw.slice(0, maxLength) : raw;
    onChange(clamped);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !onSubmit) return;
    const nativeComposing = Boolean((e.nativeEvent as KeyboardEvent | undefined)?.isComposing);
    const directComposing = Boolean((e as unknown as { isComposing?: boolean }).isComposing);
    if (nativeComposing || directComposing) return;
    e.preventDefault();
    onSubmit();
  };

  return (
    <div className="relative flex-1 min-w-0 h-11 rounded-full bg-[var(--md-sys-color-surface)]">
      <input
        type="text"
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        className="h-full w-full rounded-full bg-transparent px-4 py-0 text-sm leading-6 text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] placeholder:opacity-100 outline-none disabled:cursor-not-allowed disabled:opacity-60"
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
};

export interface ChatSendButtonProps {
  canSend: boolean;
  sending?: boolean;
  ariaLabel: string;
  onSend: () => void;
}

const SEND_FILLED_STYLE: React.CSSProperties = {
  '--md-filled-icon-button-container-width': '44px',
  '--md-filled-icon-button-container-height': '44px',
  '--md-filled-icon-button-icon-size': '22px',
  '--md-filled-icon-button-container-color': 'var(--md-sys-color-tertiary)',
  '--md-filled-icon-button-icon-color': 'var(--md-sys-color-on-tertiary)',
  '--md-filled-icon-button-hover-icon-color': 'var(--md-sys-color-on-tertiary)',
  '--md-filled-icon-button-focus-icon-color': 'var(--md-sys-color-on-tertiary)',
  '--md-filled-icon-button-pressed-icon-color': 'var(--md-sys-color-on-tertiary)',
  '--md-filled-icon-button-hover-state-layer-color': 'var(--md-sys-color-on-tertiary)',
  '--md-filled-icon-button-pressed-state-layer-color': 'var(--md-sys-color-on-tertiary)',
} as React.CSSProperties;

const SEND_DISABLED_STYLE: React.CSSProperties = {
  '--md-icon-button-state-layer-height': '44px',
  '--md-icon-button-state-layer-width': '44px',
  '--md-icon-button-icon-size': '22px',
  '--md-icon-button-icon-color': 'var(--md-sys-color-on-primary-container)',
} as React.CSSProperties;

export const ChatSendButton: React.FC<ChatSendButtonProps> = ({
  canSend,
  sending = false,
  ariaLabel,
  onSend,
}) => {
  if (canSend) {
    return (
      <md-filled-icon-button
        aria-label={ariaLabel}
        className="shrink-0"
        style={SEND_FILLED_STYLE}
        onClick={onSend}
      >
        <md-icon>send</md-icon>
      </md-filled-icon-button>
    );
  }
  return (
    <md-icon-button
      aria-label={ariaLabel}
      className="shrink-0"
      style={SEND_DISABLED_STYLE}
      disabled
    >
      <md-icon>{sending ? 'hourglass_top' : 'send'}</md-icon>
    </md-icon-button>
  );
};

export interface ChatMessageBubbleProps {
  role: 'user' | 'assistant';
  children: React.ReactNode;
  pending?: boolean;
  className?: string;
}

export const ChatMessageBubble: React.FC<ChatMessageBubbleProps> = ({
  role,
  children,
  pending = false,
  className = '',
}) => {
  const isUser = role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
          isUser
            ? pending
              ? 'rounded-tr-sm bg-[var(--md-sys-color-primary-container)]/80 text-[var(--md-sys-color-on-primary-container)]'
              : 'rounded-tr-sm bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
            : 'rounded-tl-sm bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]'
        } ${className}`}
      >
        {children}
      </div>
    </div>
  );
};

export interface ChatStatusBubbleProps {
  ariaLabel?: string;
  children: React.ReactNode;
}

export const ChatStatusBubble: React.FC<ChatStatusBubbleProps> = ({
  ariaLabel,
  children,
}) => (
  <div className="flex justify-start">
    <div
      role="status"
      aria-label={ariaLabel}
      className="max-w-[85%] rounded-2xl rounded-tl-sm px-4 py-3 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-xs flex items-center gap-3"
    >
      <md-circular-progress
        indeterminate
        style={{ '--md-circular-progress-size': '20px' } as React.CSSProperties}
      />
      {children}
    </div>
  </div>
);
