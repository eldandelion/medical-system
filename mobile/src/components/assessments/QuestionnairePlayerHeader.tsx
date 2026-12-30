import React from 'react';
import { m } from 'motion/react';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/menu/menu.js';
import '@material/web/menu/menu-item.js';
import type { MdMenu } from '@material/web/menu/menu';

export interface QuestionnairePlayerHeaderProps {
  title: string;
  currentCategory?: string;
  answeredCount: number;
  currentIndex: number;
  totalQuestions: number;
  disableExit: boolean;
  isMenuOpen: boolean;
  menuRef: React.RefCallback<MdMenu | null>;
  menuAnchorRef: React.RefObject<HTMLElement | null>;
  onAttemptClose: () => void;
  onOpenQuestionSheet: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onOpenAboutTest: () => void;
}

export const QuestionnairePlayerHeader: React.FC<QuestionnairePlayerHeaderProps> = ({
  title,
  currentCategory,
  answeredCount,
  currentIndex,
  totalQuestions,
  disableExit,
  isMenuOpen,
  menuRef,
  menuAnchorRef,
  onAttemptClose,
  onOpenQuestionSheet,
  onToggleMenu,
  onCloseMenu,
  onOpenAboutTest,
}) => (
  <header className="shrink-0 w-full bg-[var(--md-sys-color-surface)]">
    <md-linear-progress
      value={answeredCount}
      max={totalQuestions}
      style={{ width: '100%', '--md-linear-progress-track-height': '4px', display: 'block' } as React.CSSProperties}
    ></md-linear-progress>
    <div className="w-full px-4 sm:px-8 py-2.5 flex items-center justify-between">
      <div className="flex items-center gap-1 sm:gap-2 min-w-0">
        {!disableExit && (
          <md-icon-button onClick={onAttemptClose} aria-label="退出">
            <md-icon>arrow_back</md-icon>
          </md-icon-button>
        )}
        <div className="flex flex-col min-w-0 max-w-[180px] sm:max-w-xl">
          <h2 className="text-sm sm:text-base font-bold text-[var(--md-sys-color-on-surface)] truncate leading-tight">
            {title}
          </h2>
          {currentCategory && (
            <m.span
              key={currentCategory}
              initial={{ opacity: 0, y: -2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              className="text-[11px] sm:text-xs font-medium text-[var(--md-sys-color-primary)] truncate mt-0.5 leading-tight block"
            >
              {currentCategory}
            </m.span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenQuestionSheet}
          aria-label="查看题目列表并快速跳转"
          title="点击查看所有题目并快速跳转"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-xs sm:text-sm font-semibold shrink-0 cursor-pointer active:scale-95 transition-all hover:opacity-90 select-none focus-visible:ring-2 focus-visible:ring-[var(--md-sys-color-primary)]"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--md-sys-color-primary)] shrink-0" aria-hidden="true" />
          <span>第 {currentIndex + 1} / {totalQuestions} 题</span>
        </button>
        <div className="relative flex items-center">
          <md-icon-button
            ref={menuAnchorRef}
            id="player-menu-anchor"
            onClick={onToggleMenu}
            aria-label="更多选项"
            title="更多选项"
          >
            <md-icon>more_vert</md-icon>
          </md-icon-button>
          <md-menu
            ref={menuRef}
            id="player-menu"
            anchor="player-menu-anchor"
            open={isMenuOpen}
            anchor-corner="end-end"
            menu-corner="start-end"
            onclosed={onCloseMenu}
            onclosing={onCloseMenu}
            onClosed={onCloseMenu}
            style={{ minWidth: '160px', '--md-menu-container-shape': '12px' } as React.CSSProperties}
          >
            <md-menu-item onClick={onOpenAboutTest}>
              <md-icon slot="start">info</md-icon>
              <div slot="headline">关于测评</div>
            </md-menu-item>
          </md-menu>
        </div>
      </div>
    </div>
  </header>
);
