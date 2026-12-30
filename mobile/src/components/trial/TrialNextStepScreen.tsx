import React from 'react';
import '@material/web/textfield/outlined-text-field.js';
import { m } from 'motion/react';
import { OutlinedButton, SecondaryButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';
import { FULL_SCREEN_SLIDE_MOTION } from '../../utils/motionPresets';

const SCREEN_SHELL_CLASS =
  'flex-1 min-h-0 flex flex-col max-w-md mx-auto w-full bg-[var(--md-sys-color-surface)]';

export interface TrialNextStepScreenProps {
  title: string;
  description?: string;
  ariaLabel?: string;
  attemptNumber?: number;
  selfAssessmentCompleted?: boolean;
  repracticeCount: number | null;
  repracticeSteps?: Array<{ step: number; instruction: string }>;
  repracticeNote: string;
  noteLabel: string;
  notePlaceholder: string;
  repracticing?: boolean;
  noteDisabled?: boolean;
  onRepracticeNoteChange: (value: string) => void;
  onRepractice: () => void;
  onFinish: () => void;
}

export const TrialNextStepScreen: React.FC<TrialNextStepScreenProps> = ({
  title,
  description,
  ariaLabel,
  attemptNumber,
  selfAssessmentCompleted = false,
  repracticeCount,
  repracticeSteps,
  repracticeNote,
  noteLabel,
  notePlaceholder,
  repracticing = false,
  noteDisabled = false,
  onRepracticeNoteChange,
  onRepractice,
  onFinish,
}) => {
  const finishLabel = selfAssessmentCompleted
    ? '返回训练中心'
    : (attemptNumber ?? 1) > 1
      ? '完成练习，进入自评'
      : '跳过再练，进入自评';

  return (
    <m.section aria-label={ariaLabel} {...FULL_SCREEN_SLIDE_MOTION} className={SCREEN_SHELL_CLASS}>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-[var(--md-sys-color-on-surface)]">{title}</h2>
          <span className="shrink-0 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface-variant)]">
            已再练 {repracticeCount ?? 0} 次
          </span>
        </div>

        {description && (
          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            {description}
          </p>
        )}

        {repracticeSteps && repracticeSteps.length > 0 && (
          <GroupedInfoList
            items={repracticeSteps.map((step) => ({
              id: `repractice-step-${step.step}`,
              label: `第 ${step.step} 步：${step.instruction}`,
              value: '',
              labelClassName: 'whitespace-normal! text-xs! leading-relaxed! font-normal!',
            }))}
            fallbackText=""
          />
        )}

        <md-outlined-text-field
          type="textarea"
          rows={2}
          maxLength={1000}
          label={noteLabel}
          placeholder={notePlaceholder}
          value={repracticeNote}
          disabled={repracticing || noteDisabled}
          className="w-full"
          onInput={(e: Event) => {
            const target = e.target as HTMLInputElement | null;
            onRepracticeNoteChange(target?.value ?? '');
          }}
        />
      </div>

      <div className="shrink-0 px-5 pb-6 pt-3 space-y-2.5">
        <SecondaryButton
          label={repracticing ? '准备新练习...' : '针对难点再练一次'}
          icon="replay"
          className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
          disabled={repracticing}
          onClick={onRepractice}
        />
        <OutlinedButton
          label={finishLabel}
          className="w-full h-11 min-h-[44px] rounded-full text-sm"
          disabled={repracticing}
          onClick={onFinish}
        />
      </div>
    </m.section>
  );
};
