/**
 * Control Group Static Reading Workspace (Mobile MD3)
 * Read-only document reader for static reading control arm sessions.
 * Zero inputs, zero checkboxes, zero AI/turn/coaching/report/repractice calls.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  intakeApi,
  StaticReadingPageDto,
  TrialPracticeSessionDto,
} from '../../api/intakeApi';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import { OutlinedButton, PrimaryButton } from '../common/Buttons';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import {
  TrialPostSessionSurveyScreen,
  TrialSuccessScreen,
} from './TrialPostSessionFlow';
import {
  ConfirmAlertDialog,
  formatDuration,
  SESSION_STATE_LABELS,
  useReadingSessionTimers,
} from './trialSessionShared';

export interface ControlTrainingWorkspaceProps {
  session: TrialPracticeSessionDto;
  studentNumber?: string;
  initialPostCheckCompleted?: boolean;
  onBack: () => void;
  onSessionUpdated?: (session: TrialPracticeSessionDto) => void;
}

type ReaderPhase = 'reading' | 'success' | 'post_session';

export const ControlTrainingWorkspace: React.FC<ControlTrainingWorkspaceProps> = ({
  session: initialSession,
  initialPostCheckCompleted = false,
  onBack,
  onSessionUpdated,
}) => {
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const [session, setSession] = useState<TrialPracticeSessionDto>(initialSession);
  const [largeFont, setLargeFont] = useState(false);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [confirmPauseBackOpen, setConfirmPauseBackOpen] = useState(false);
  const [stateUpdating, setStateUpdating] = useState(false);
  const [blockingSubmitting, setBlockingSubmitting] = useState(false);
  const [phase, setPhase] = useState<ReaderPhase>('reading');
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);
  const latestConfirmCompleteRef = useRef<() => Promise<void>>(async () => {});
  const latestTogglePauseRef = useRef<() => Promise<void>>(async () => {});
  const isBusy = stateUpdating || blockingSubmitting;

  const reading = session.readingSession ?? null;
  const pages: StaticReadingPageDto[] = useMemo(() => reading?.pages ?? [], [reading]);
  const assignedPageNumbers: number[] = useMemo(() => {
    if (reading?.pageNumbers?.length) return reading.pageNumbers;
    return pages.map((p) => p.pageNumber);
  }, [reading, pages]);

  const defaultInitialPage = useMemo(() => {
    if (reading?.currentPage != null && assignedPageNumbers.includes(reading.currentPage)) {
      return reading.currentPage;
    }
    return assignedPageNumbers[0] ?? 1;
  }, [reading, assignedPageNumbers]);

  const defaultInitialViewed = useMemo(() => {
    const base = reading?.viewedPages?.length ? reading.viewedPages : [];
    return base.includes(defaultInitialPage) ? base : [defaultInitialPage, ...base];
  }, [reading, defaultInitialPage]);

  const applySessionUpdate = (updated: TrialPracticeSessionDto) => {
    if (closingRef.current) return;
    setSession(updated);
    onSessionUpdated?.(updated);
  };

  const {
    visibleSec,
    currentPageNumber,
    viewedPageNumbers,
    navigateToPage,
    sendOrQueueEvent,
  } = useReadingSessionTimers({
    sessionId: session.id,
    state: session.state,
    serverVisibleSec: reading?.visibleSeconds ?? session.activeSeconds ?? 0,
    serverPauseSec: reading?.pauseSeconds ?? 0,
    serverWaitSec: reading?.waitSeconds ?? session.technicalIssueSeconds ?? 0,
    initialPageNumber: defaultInitialPage,
    initialViewedPages: defaultInitialViewed,
    serverViewedPages: reading?.viewedPages ?? [],
    deviceSessionToken: reading?.activeDeviceToken,
    onSessionSynced: applySessionUpdate,
  });

  const activePageIndex = useMemo(() => {
    const idx = pages.findIndex((p) => p.pageNumber === currentPageNumber);
    return idx >= 0 ? idx : 0;
  }, [pages, currentPageNumber]);

  const activePage = pages[activePageIndex] ?? null;
  const totalPages = Math.max(assignedPageNumbers.length, pages.length, 1);
  const viewedAssignedCount = useMemo(
    () => assignedPageNumbers.filter((num) => viewedPageNumbers.includes(num)).length,
    [assignedPageNumbers, viewedPageNumbers]
  );
  const allPagesViewed =
    assignedPageNumbers.length > 0 && viewedAssignedCount >= assignedPageNumbers.length;

  const isActive = session.state === 'ACTIVE';
  const isPaused = session.state === 'PAUSED';
  const isEarlyEnded = session.state === 'ABANDONED';
  const isEnded =
    session.state === 'COMPLETED' ||
    session.state === 'ABANDONED' ||
    session.state === 'SKIPPED';

  const handlePrevPage = () => {
    if (activePageIndex <= 0) return;
    const prevPage = pages[activePageIndex - 1];
    navigateToPage(prevPage.pageNumber);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const handleNextPage = () => {
    if (activePageIndex >= pages.length - 1) return;
    const nextPage = pages[activePageIndex + 1];
    navigateToPage(nextPage.pageNumber);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const handleTogglePause = async () => {
    if (isBusy || isEnded) return;
    clearSubmitError();
    setBlockingSubmitting(true);
    try {
      const eventType = isPaused ? 'RESUME' : 'PAUSE';
      const updated = await sendOrQueueEvent(eventType, undefined, {
        queueOnTransientError: false,
      });
      if (updated) {
        applySessionUpdate(updated);
      } else if (typeof navigator === 'undefined' || !navigator.onLine) {
        applySessionUpdate({
          ...session,
          state: isPaused ? 'ACTIVE' : 'PAUSED',
        });
      } else {
        throw new Error('更新阅读状态失败，请重试');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '更新阅读状态失败，请重试';
      showSubmitError(message, () => {
        void latestTogglePauseRef.current();
      });
    } finally {
      setBlockingSubmitting(false);
    }
  };
  latestTogglePauseRef.current = handleTogglePause;

  const handleConfirmComplete = async () => {
    if (isBusy) return;
    setConfirmCompleteOpen(false);
    clearSubmitError();
    setBlockingSubmitting(true);
    try {
      const updated = await sendOrQueueEvent(
        'COMPLETE',
        { confirmed: true },
        { queueOnTransientError: false }
      );
      if (updated) {
        applySessionUpdate(updated);
      } else if (typeof navigator === 'undefined' || !navigator.onLine) {
        applySessionUpdate({
          ...session,
          state: 'COMPLETED',
        });
      } else {
        throw new Error('记录完成状态失败，请稍后重试');
      }
      setPhase('success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '记录完成状态失败，请稍后重试';
      showSubmitError(message, () => {
        void latestConfirmCompleteRef.current();
      });
    } finally {
      setBlockingSubmitting(false);
    }
  };
  latestConfirmCompleteRef.current = handleConfirmComplete;

  const handleBackClick = () => {
    if (isActive) {
      setConfirmPauseBackOpen(true);
      return;
    }
    onBack();
  };

  const handleConfirmPauseAndBack = async () => {
    if (isBusy || closingRef.current) return;
    closingRef.current = true;
    setConfirmPauseBackOpen(false);
    setStateUpdating(true);
    try {
      if (isActive && typeof intakeApi.recordReadingEvent === 'function') {
        await sendOrQueueEvent('PAUSE');
      }
    } catch {
      // Best-effort pause when leaving; sendOrQueueEvent queues offline/on error.
    } finally {
      setStateUpdating(false);
      onBack();
    }
  };

  const handleSuccessContinue = () => {
    if (initialPostCheckCompleted) {
      onBack();
      return;
    }
    setPhase('post_session');
  };

  return (
    <div
      data-testid="training-workspace"
      className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
      {phase === 'reading' && (
        <>
          <header className="shrink-0 bg-[var(--md-sys-color-surface-container)]">
            <md-linear-progress
              value={viewedAssignedCount}
              max={totalPages}
              style={{ width: '100%', display: 'block' } as React.CSSProperties}
            />

            <div className="px-4 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <md-icon-button
                    aria-label="返回"
                    onClick={handleBackClick}
                    disabled={isBusy}
                  >
                    <md-icon>arrow_back</md-icon>
                  </md-icon-button>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[var(--md-sys-color-primary)] truncate">
                      第 {session.trialDay} 天 · 静态阅读 · {SESSION_STATE_LABELS[session.state]}
                    </div>
                    <h2 className="text-sm sm:text-base font-bold text-[var(--md-sys-color-on-surface)] truncate">
                      {session.scenarioTitle}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <md-icon-button
                    aria-label="切换字号"
                    aria-pressed={largeFont}
                    title={largeFont ? '切换为标准字号' : '切换为较大字号'}
                    onClick={() => setLargeFont((prev) => !prev)}
                  >
                    <md-icon>{largeFont ? 'text_decrease' : 'text_increase'}</md-icon>
                  </md-icon-button>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="flex-1 min-w-0">
                  {isPaused ? (
                    <md-filled-button
                      aria-label="继续"
                      title="继续"
                      disabled={isBusy || isEnded}
                      onClick={() => void handleTogglePause()}
                      className="w-full"
                      style={
                        {
                          '--md-filled-button-container-shape': '9999px',
                          '--md-filled-button-container-height': '36px',
                          '--md-filled-button-container-color': 'var(--md-sys-color-tertiary)',
                          '--md-filled-button-label-text-color': 'var(--md-sys-color-on-tertiary)',
                          '--md-filled-button-icon-color': 'var(--md-sys-color-on-tertiary)',
                        } as React.CSSProperties
                      }
                    >
                      <md-icon slot="icon" className="filled">play_arrow</md-icon>
                      继续
                    </md-filled-button>
                  ) : (
                    <md-filled-tonal-button
                      aria-label="暂停"
                      title="暂停"
                      disabled={isBusy || isEnded}
                      onClick={() => void handleTogglePause()}
                      className="w-full"
                      style={
                        {
                          '--md-filled-tonal-button-container-shape': '9999px',
                          '--md-filled-tonal-button-container-height': '36px',
                          '--md-filled-tonal-button-container-color':
                            'var(--md-sys-color-surface-container-high)',
                          '--md-filled-tonal-button-label-text-color':
                            'var(--md-sys-color-on-surface-variant)',
                          '--md-filled-tonal-button-icon-color':
                            'var(--md-sys-color-on-surface-variant)',
                        } as React.CSSProperties
                      }
                    >
                      <md-icon slot="icon">pause</md-icon>
                      暂停
                    </md-filled-tonal-button>
                  )}
                </div>
                <span
                  data-testid="active-timer"
                  className="ml-auto shrink-0 inline-flex items-center gap-1.5 font-mono font-semibold text-sm text-[var(--md-sys-color-on-surface-variant)]"
                >
                  <md-icon style={{ '--md-icon-size': '18px' } as React.CSSProperties}>timer</md-icon>
                  {formatDuration(visibleSec)}
                </span>
              </div>
            </div>
          </header>

          <div className="relative flex-1 min-h-0 flex flex-col bg-[var(--md-sys-color-surface-container)]">
            <div className="relative flex-1 min-h-0 flex flex-col bg-[var(--md-sys-color-surface)] rounded-[28px] overflow-hidden">
              <div
                ref={scrollContainerRef}
                className="flex-1 min-h-0 overflow-y-auto px-5 py-5 pb-12"
              >
                <div className="max-w-2xl mx-auto space-y-5">
                  {(reading?.displayNotice || reading?.instructions) && (
                    <section
                      aria-label="阅读说明"
                      className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/40 text-[var(--md-sys-color-on-surface)] space-y-1.5"
                    >
                      {reading.displayNotice && (
                        <p className="text-xs font-medium leading-relaxed">
                          {reading.displayNotice}
                        </p>
                      )}
                      {reading.instructions && (
                        <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
                          {reading.instructions}
                        </p>
                      )}
                    </section>
                  )}

                  {activePage ? (
                    <article
                      aria-label={`第 ${activePage.pageNumber} 页内容`}
                      className="space-y-4"
                    >
                      {activePage.blocks.map((block, idx) =>
                        block.type === 'heading' ? (
                          <h3
                            key={`${activePage.pageNumber}-h-${idx}`}
                            className={`${
                              largeFont ? 'text-2xl' : 'text-xl'
                            } font-bold leading-snug text-[var(--md-sys-color-on-surface)]`}
                          >
                            {block.text}
                          </h3>
                        ) : (
                          <p
                            key={`${activePage.pageNumber}-p-${idx}`}
                            className={`${
                              largeFont ? 'text-lg leading-loose' : 'text-base leading-relaxed'
                            } text-[var(--md-sys-color-on-surface)]`}
                          >
                            {block.text}
                          </p>
                        )
                      )}
                    </article>
                  ) : (
                    <div className="py-12 text-center text-sm text-[var(--md-sys-color-on-surface-variant)]">
                      暂无可显示的阅读内容
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <footer
            className="shrink-0 bg-[var(--md-sys-color-surface-container)] px-4 pt-3 space-y-2.5"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)' }}
          >
            <div className="max-w-2xl mx-auto space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <OutlinedButton
                  label="上一页"
                  icon="chevron_left"
                  className="h-10 min-h-[40px] px-4 text-xs rounded-full"
                  disabled={activePageIndex <= 0}
                  onClick={handlePrevPage}
                />
                <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] text-center">
                  第 {activePageIndex + 1} / {totalPages} 页
                </span>
                <OutlinedButton
                  label="下一页"
                  icon="chevron_right"
                  trailingIcon
                  className="h-10 min-h-[40px] px-4 text-xs rounded-full"
                  disabled={activePageIndex >= pages.length - 1}
                  onClick={handleNextPage}
                />
              </div>

              {isEnded ? (
                <PrimaryButton
                  label="返回训练中心"
                  icon="arrow_back"
                  className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
                  onClick={onBack}
                />
              ) : (
                <PrimaryButton
                  label="我已读完本次材料"
                  icon="task_alt"
                  className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
                  disabled={!allPagesViewed || isBusy}
                  onClick={() => setConfirmCompleteOpen(true)}
                />
              )}
            </div>
          </footer>

          <ConfirmAlertDialog
            open={confirmPauseBackOpen}
            ariaLabel="暂离本次阅读"
            title="暂离本次阅读？"
            icon="pause_circle"
            iconClassName="text-[var(--md-sys-color-primary)]"
            description="返回后本次阅读将自动暂停，已阅读的页码和计时会保留。之后可点击“继续阅读”恢复。"
            confirmLabel="暂停并返回"
            confirmIcon="pause"
            confirmVariant="secondary"
            disabled={isBusy}
            onCancel={() => setConfirmPauseBackOpen(false)}
            onConfirm={() => void handleConfirmPauseAndBack()}
          />

          <ConfirmAlertDialog
            open={confirmCompleteOpen}
            ariaLabel="确认完成阅读"
            title="确认完成阅读"
            icon="task_alt"
            description="确认已完成本次阅读？未满 30 分钟也可以结束。"
            confirmLabel="确认完成"
            confirmIcon="check"
            disabled={isBusy}
            onCancel={() => setConfirmCompleteOpen(false)}
            onConfirm={() => void handleConfirmComplete()}
          />
        </>
      )}

      {phase === 'success' && (
        <TrialSuccessScreen
          title={isEarlyEnded ? '本次阅读已提前结束' : '本次阅读已完成'}
          subtitle={`第 ${session.trialDay} 天 · 静态阅读`}
          description={
            isEarlyEnded
              ? '已保留您本次的阅读记录。'
              : '感谢您完成本次阅读材料。'
          }
          onContinue={handleSuccessContinue}
        />
      )}

      {phase === 'post_session' && (
        <TrialPostSessionSurveyScreen
          trialDay={session.trialDay}
          onComplete={onBack}
        />
      )}

      <SubmissionBlockingOverlay open={blockingSubmitting} />
    </div>
  );
};
