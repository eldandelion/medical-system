import React, { useState, useEffect, useCallback } from 'react';
import {
  intakeApi,
  BehavioralTaskDefinitionResponseDto,
  BehavioralTaskSubmissionDto,
} from '../../api/intakeApi';
import { PrimaryButton, OutlinedButton } from '../common/Buttons';
import { useSnackbar } from '../../contexts/SnackbarContext';

export interface BehavioralTaskPlayerProps {
  timepoint: 'BASELINE' | 'ENDPOINT';
  onComplete?: () => void;
}

export const BehavioralTaskPlayer: React.FC<BehavioralTaskPlayerProps> = ({
  timepoint,
  onComplete,
}) => {
  const { showSnackbar } = useSnackbar();
  const [definition, setDefinition] = useState<BehavioralTaskDefinitionResponseDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [turn1, setTurn1] = useState<string>('');
  const [turn1Locked, setTurn1Locked] = useState<boolean>(false);
  const [turn2, setTurn2] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submission, setSubmission] = useState<BehavioralTaskSubmissionDto | null>(null);

  const loadDefinition = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const def = await intakeApi.getBehavioralTaskDefinition(timepoint);
      setDefinition(def);
      if (def.submitted && def.submission) {
        setSubmission(def.submission);
        setTurn1(def.submission.turn1UserText);
        setTurn2(def.submission.turn2UserText);
        setTurn1Locked(true);
      } else {
        setSubmission(null);
        setTurn1('');
        setTurn2('');
        setTurn1Locked(false);
      }
    } catch (err: any) {
      setError(err?.message || '加载行为任务失败，请重试');
    } finally {
      setLoading(false);
    }
  }, [timepoint]);

  useEffect(() => {
    loadDefinition();
  }, [loadDefinition]);

  const handleConfirmTurn1 = () => {
    if (!turn1.trim()) return;
    setTurn1Locked(true);
  };

  const handleSubmitTask = async () => {
    const cleanTurn1 = turn1.trim();
    const cleanTurn2 = turn2.trim();
    if (!cleanTurn1 || !cleanTurn2 || submitting) return;

    setSubmitting(true);
    try {
      const saved = await intakeApi.submitBehavioralTask(timepoint, cleanTurn1, cleanTurn2);
      setSubmission(saved);
      onComplete?.();
    } catch (err: any) {
      showSnackbar({
        message: err?.message || '提交行为任务失败，请重试',
        variant: 'error',
        icon: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-10 flex flex-col items-center justify-center text-center gap-3">
        <md-circular-progress indeterminate></md-circular-progress>
        <p className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
          正在加载情景沟通任务...
        </p>
      </div>
    );
  }

  if (error || !definition) {
    return (
      <div className="p-5 rounded-2xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] space-y-3 text-center">
        <p className="text-sm font-medium">{error || '无法获取行为任务定义'}</p>
        <OutlinedButton
          label="重新加载"
          icon="refresh"
          className="h-10 min-h-[40px] px-4 text-sm"
          onClick={loadDefinition}
        />
      </div>
    );
  }

  const timepointLabel = timepoint === 'BASELINE' ? 'Day 1 基线行为任务' : 'Day 7 终点行为任务';
  const closingReply = submission?.turn2NpcReply || definition.turn2ClosingNpcReply;
  const firstNpcReply = submission?.turn1NpcReply || definition.turn1FixedNpcReply;

  return (
    <div className="space-y-4">
      {/* Scenario Header Card */}
      <section className="rounded-[24px] p-5 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-2.5">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-xs font-semibold">
          <md-icon style={{ '--md-icon-size': '14px', fontSize: '14px' } as React.CSSProperties}>
            forum
          </md-icon>
          <span>{timepointLabel}</span>
        </div>

        <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)]">
          {definition.title}
        </h3>
        <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          {definition.prompt}
        </p>
      </section>

      {/* Turn 1 */}
      {!turn1Locked ? (
        <section className="rounded-[24px] p-5 bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
              第 1 轮：你的开场回应
            </span>
            <span className="text-xs font-medium text-[var(--md-sys-color-primary)]">
              1 / 2 轮
            </span>
          </div>

          <md-outlined-text-field
            type="textarea"
            rows={4}
            label="第一轮回复"
            placeholder="请写出你在该情景下会说的话..."
            value={turn1}
            className="w-full"
            onInput={(e: any) => setTurn1(e.target?.value ?? e.currentTarget?.value ?? '')}
            onChange={(e: any) => setTurn1(e.target?.value ?? e.currentTarget?.value ?? '')}
          ></md-outlined-text-field>

          <div className="flex justify-end">
            <PrimaryButton
              label="发送第一轮回复"
              icon="send"
              className="h-11 min-h-[44px] px-5 text-sm font-medium rounded-full"
              disabled={!turn1.trim()}
              onClick={handleConfirmTurn1}
            />
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          {/* User Turn 1 Bubble */}
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-sm px-4 py-3 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-sm leading-relaxed">
              <div className="text-[11px] font-semibold opacity-80 mb-1">你的第 1 轮回复</div>
              <p className="whitespace-pre-wrap">{turn1}</p>
            </div>
          </div>

          {/* Fixed NPC Reply 1 */}
          <div className="flex justify-start">
            <div className="max-w-[88%] rounded-2xl rounded-bl-sm px-4 py-3 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-sm leading-relaxed">
              <div className="text-[11px] font-semibold text-[var(--md-sys-color-primary)] mb-1">
                对方回应
              </div>
              <p className="whitespace-pre-wrap">{firstNpcReply}</p>
            </div>
          </div>

          {/* Turn 2 Input or Submitted Transcript */}
          {!submission ? (
            <section className="rounded-[24px] p-5 bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)] space-y-4 mt-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  第 2 轮：继续回应对方
                </span>
                <span className="text-xs font-medium text-[var(--md-sys-color-primary)]">
                  2 / 2 轮
                </span>
              </div>

              <md-outlined-text-field
                type="textarea"
                rows={4}
                label="第二轮回复"
                placeholder="请结合对方的回应继续表达..."
                value={turn2}
                className="w-full"
                onInput={(e: any) => setTurn2(e.target?.value ?? e.currentTarget?.value ?? '')}
                onChange={(e: any) => setTurn2(e.target?.value ?? e.currentTarget?.value ?? '')}
              ></md-outlined-text-field>

              <div className="flex items-center justify-end gap-3">
                <PrimaryButton
                  label={submitting ? '提交中...' : '提交任务'}
                  icon="check"
                  className="h-11 min-h-[44px] px-5 text-sm font-medium rounded-full"
                  disabled={submitting || !turn2.trim()}
                  onClick={handleSubmitTask}
                />
              </div>
            </section>
          ) : (
            <>
              {/* User Turn 2 Bubble */}
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm px-4 py-3 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-sm leading-relaxed">
                  <div className="text-[11px] font-semibold opacity-80 mb-1">你的第 2 轮回复</div>
                  <p className="whitespace-pre-wrap">{submission.turn2UserText}</p>
                </div>
              </div>

              {/* Closing NPC Reply */}
              <div className="flex justify-start">
                <div className="max-w-[88%] rounded-2xl rounded-bl-sm px-4 py-3 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-sm leading-relaxed">
                  <div className="text-[11px] font-semibold text-[var(--md-sys-color-primary)] mb-1">
                    对方结束回应
                  </div>
                  <p className="whitespace-pre-wrap">{closingReply}</p>
                </div>
              </div>

              {/* Completed Callout */}
              <div className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/70 text-[var(--md-sys-color-on-secondary-container)] flex items-center gap-3">
                <md-icon style={{ '--md-icon-size': '22px' } as React.CSSProperties}>
                  task_alt
                </md-icon>
                <div className="text-xs leading-relaxed">
                  <div className="font-bold text-sm">情景沟通任务已提交</div>
                  <div>作答记录已加密保存用于盲评分析。</div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
