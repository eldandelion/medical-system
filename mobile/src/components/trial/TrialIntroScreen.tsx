/**
 * Pre-Practice Intro Screen (Mobile MD3)
 * Full-screen overlay showing the scenario title/context and read-only
 * fixed self-check checklist before starting or resuming a practice session.
 */

import React from 'react';
import { motion } from 'motion/react';
import type { TrialTimelinePracticeSlotDto } from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../common/GroupedInfoList';
import { IntroScreenScaffold } from '../common/IntroScreenScaffold';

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

const CHECKLIST_ICONS = [
  'check_circle',
  'psychology',
  'chat',
  'lightbulb',
  'verified',
] as const;

export const TrialIntroScreen: React.FC<TrialIntroScreenProps> = ({
  slot,
  isResuming = false,
  starting = false,
  onStart,
  onBack,
}) => {
  const readingSlot = slot.readingSlot ?? null;
  const isReading = readingSlot !== null;

  const scenarioContext = isReading
    ? readingSlot.instructions || null
    : slot.scenarioContext || slot.session?.controlScript?.scenarioContext || null;

  const checklistItems = isReading
    ? []
    : slot.fixedChecklist?.length
      ? slot.fixedChecklist
      : (slot.session?.controlScript?.fixedChecklist ?? []);

  const groupedChecklistItems: GroupedInfoItemProps[] = checklistItems.map((item, idx) => ({
    id: `intro-checklist-${idx}`,
    icon: CHECKLIST_ICONS[idx % CHECKLIST_ICONS.length],
    label: item,
    value: '',
    labelClassName: 'whitespace-normal!',
  }));

  const pageRangeText = formatReadingPageRange(readingSlot?.pageNumbers ?? []);

  const ctaLabel = starting
    ? '进入中...'
    : isReading
      ? isResuming
        ? '继续阅读'
        : '开始阅读'
      : isResuming
        ? '继续练习'
        : '进入练习';

  return (
    <motion.div
      {...SCREEN_ENTER_MOTION}
      className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
      <IntroScreenScaffold
        headerLabel={isReading ? '阅读前说明' : '练习前说明'}
        backAriaLabel="返回训练中心"
        onBack={onBack}
        backDisabled={starting}
        hideBackButton={false}
        footer={
          <PrimaryButton
            label={ctaLabel}
            icon="play_arrow"
            className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
            disabled={starting}
            onClick={onStart}
          />
        }
      >
        {/* Topic Heading */}
        <section
          aria-label={isReading ? '本次阅读主题' : '本次练习主题'}
          className="space-y-2.5"
        >
          <h3 className="text-3xl font-normal leading-tight tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
            {isReading ? readingSlot.title || slot.scenarioTitle : slot.scenarioTitle}
          </h3>

          {scenarioContext && (
            <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              {scenarioContext}
            </p>
          )}
        </section>

        {isReading && (
          <section aria-label="阅读说明与提示" className="space-y-3">
            {readingSlot.displayNotice && (
              <div className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/40 text-xs leading-relaxed text-[var(--md-sys-color-on-surface)]">
                {readingSlot.displayNotice}
              </div>
            )}
            <GroupedInfoList
              items={[
                {
                  id: 'reading-pages',
                  icon: 'menu_book',
                  label: '阅读页码范围',
                  value: pageRangeText,
                },
                {
                  id: 'reading-duration',
                  icon: 'schedule',
                  label: '建议阅读时长',
                  value: `约 ${readingSlot.plannedMinutes || 30} 分钟（可随时暂停或提前结束）`,
                  valueClassName: 'whitespace-normal',
                },
              ]}
              fallbackText=""
            />
          </section>
        )}

        {/* Read-only Checklist Section (MIST only) */}
        {!isReading && groupedChecklistItems.length > 0 && (
          <section
            aria-label="固定自我核对清单"
            className="space-y-2.5"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                固定自我核对清单
              </h3>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                练习时可随时在右上角“帮助”中回顾以下核对要点。
              </p>
            </div>

            <GroupedInfoList
              items={groupedChecklistItems}
              fallbackText=""
            />
          </section>
        )}
      </IntroScreenScaffold>
    </motion.div>
  );
};

function formatReadingPageRange(pageNumbers: number[]): string {
  if (!pageNumbers.length) return '按顺序阅读全部页面';
  const sorted = [...pageNumbers].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return first === last ? `第 ${first} 页` : `第 ${first}–${last} 页（共 ${sorted.length} 页）`;
}
