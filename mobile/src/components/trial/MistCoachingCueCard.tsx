import React from 'react';
import '@material/web/chips/assist-chip.js';
import type { TrialSessionCoachingEntryDto } from '../../api/intakeApi';

export interface MistCoachingCueCardProps {
  entry: TrialSessionCoachingEntryDto;
  disabled: boolean;
  onAdoptExample: (exampleSentence: string) => void;
}

export const MistCoachingCueCard: React.FC<MistCoachingCueCardProps> = ({
  entry,
  disabled,
  onAdoptExample,
}) => (
  <section
    aria-label="策略辅导建议"
    className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/50 space-y-2.5"
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--md-sys-color-on-surface)]">
        <md-icon className="text-[var(--md-sys-color-primary)]">psychology_alt</md-icon>
        <span>策略辅导（第 {entry.turnNumber} 轮）</span>
      </div>
      {typeof entry.score === 'number' && (
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)]">
          阻力分 {entry.score}/10
        </span>
      )}
    </div>

    {entry.goalContent && (
      <div className="text-xs text-[var(--md-sys-color-on-surface)]">
        <span className="font-semibold">当前目标：</span>
        {entry.goalContent}
      </div>
    )}

    {entry.strategyName && (
      <div className="text-xs text-[var(--md-sys-color-on-surface)]">
        <span className="font-semibold">推荐策略：</span>
        {entry.strategyName}
      </div>
    )}

    {entry.strategyDescription && (
      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {entry.strategyDescription}
      </p>
    )}

    {entry.exampleSentence && (
      <div className="pt-1 space-y-2">
        <div className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface)] text-xs text-[var(--md-sys-color-on-surface)] leading-relaxed">
          <span className="font-semibold text-[var(--md-sys-color-primary)]">示例参考：</span>
          {entry.exampleSentence}
        </div>
        <md-assist-chip
          label="填入可编辑示例句"
          aria-label="填入可编辑示例句"
          disabled={disabled}
          onClick={() => onAdoptExample(entry.exampleSentence!)}
        >
          <md-icon slot="icon">edit_note</md-icon>
        </md-assist-chip>
      </div>
    )}
  </section>
);
