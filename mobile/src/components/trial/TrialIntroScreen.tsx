/**
 * Pre-Practice Intro Screen (Mobile MD3)
 * Full-screen overlay showing the day badge, theme, scenario title/context,
 * and read-only fixed self-check checklist before starting or resuming a practice session.
 */

import React from 'react';
import { motion } from 'motion/react';
import type { TrialTimelinePracticeSlotDto } from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../common/GroupedInfoList';

export interface TrialIntroScreenProps {
  slot: TrialTimelinePracticeSlotDto;
  isResuming?: boolean;
  starting?: boolean;
  onStart: () => void;
  onBack: () => void;
}

const SCREEN_ENTER_MOTION = {
  initial: { opacity: 0, scale: 0.97 },
  animate: { opacity: 1, scale: 1 },
  transition: { duration: 0.22, ease: 'easeOut' as const },
};

export const TrialIntroScreen: React.FC<TrialIntroScreenProps> = ({
  slot,
  isResuming = false,
  starting = false,
  onStart,
  onBack,
}) => {
  const scenarioContext =
    slot.scenarioContext || slot.session?.controlScript?.scenarioContext || null;

  const checklistItems = slot.fixedChecklist?.length
    ? slot.fixedChecklist
    : (slot.session?.controlScript?.fixedChecklist ?? []);

  const groupedChecklistItems: GroupedInfoItemProps[] = checklistItems.map((item, idx) => ({
    id: `intro-checklist-${idx}`,
    label: item,
    value: '',
    labelClassName: 'whitespace-normal!',
  }));

  const ctaLabel = starting ? '进入中...' : isResuming ? '继续练习' : '进入练习';

  return (
    <motion.div
      {...SCREEN_ENTER_MOTION}
      className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
      <header className="shrink-0 px-4 py-2.5 border-b border-[var(--md-sys-color-outline-variant)]/60 flex items-center gap-2">
        <div className="max-w-md mx-auto w-full flex items-center gap-2">
          <md-icon-button
            onClick={onBack}
            aria-label="返回训练中心"
            disabled={starting}
          >
            <md-icon>arrow_back</md-icon>
          </md-icon-button>
          <h2 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
            练习前说明
          </h2>
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-5 space-y-4">
        <div className="max-w-md mx-auto w-full space-y-4">
          {/* Topic Card */}
          <section
            aria-label="本次练习主题"
            className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-2.5"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                第 {slot.dayNumber} 天
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-primary)]">
                {slot.theme}
              </span>
            </div>

            <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)] leading-snug">
              {slot.scenarioTitle}
            </h3>

            {scenarioContext && (
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                {scenarioContext}
              </p>
            )}
          </section>

          {/* Read-only Checklist Section */}
          {groupedChecklistItems.length > 0 && (
            <section
              aria-label="固定自我核对清单"
              className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-2.5"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  固定自我核对清单
                </h3>
                <p className="text-[11px] leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  练习时可随时在右上角“帮助”中回顾以下核对要点。
                </p>
              </div>

              <GroupedInfoList
                items={groupedChecklistItems}
                fallbackText=""
                rowClassName="bg-[var(--md-sys-color-surface-container)]"
              />
            </section>
          )}
        </div>
      </div>

      <footer className="shrink-0 px-5 pb-6 pt-3 bg-[var(--md-sys-color-surface)]">
        <div className="max-w-md mx-auto w-full">
          <PrimaryButton
            label={ctaLabel}
            icon="play_arrow"
            className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
            disabled={starting}
            onClick={onStart}
          />
        </div>
      </footer>
    </motion.div>
  );
};
