/**
 * Full-screen recovery modal for completing missing post-session mood / burden ratings
 * from the Trial Hub when a participant disconnected before finishing the flow.
 */

import React, { useRef, useState } from 'react';
import { intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { TrialPostBurdenScreen, TrialPostMoodScreen } from './TrialPostSessionFlow';

export interface TrialPostSessionRecoveryModalProps {
  session: TrialPracticeSessionDto;
  onClose: () => void;
  onCompleted: () => void;
}

type RecoveryStep = 'post_mood' | 'post_burden';

export const TrialPostSessionRecoveryModal: React.FC<TrialPostSessionRecoveryModalProps> = ({
  session,
  onClose,
  onCompleted,
}) => {
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const [step, setStep] = useState<RecoveryStep>(
    session.postMood == null ? 'post_mood' : 'post_burden'
  );
  const [postMood, setPostMood] = useState<number>(session.postMood ?? 6);
  const [postBurden, setPostBurden] = useState<number>(session.postBurden ?? 2);
  const [saving, setSaving] = useState(false);
  const latestSaveMoodRef = useRef<() => Promise<void>>(async () => {});
  const latestSaveBurdenRef = useRef<() => Promise<void>>(async () => {});

  const action = session.state === 'ABANDONED' ? 'ABANDON' : 'COMPLETE';

  const handleSaveMood = async () => {
    if (saving) return;
    clearSubmitError();
    setSaving(true);
    try {
      await intakeApi.updateTrialSessionState(session.id, {
        action,
        postMood,
        activeSeconds: session.activeSeconds,
        technicalIssueSeconds: session.technicalIssueSeconds,
        clientEventAt: new Date().toISOString(),
      });
      if (session.postBurden == null) {
        setStep('post_burden');
      } else {
        onCompleted();
      }
    } catch (err: unknown) {
      setSaving(false);
      const msg = err instanceof Error ? err.message : '保存练习后心情评分失败';
      showSubmitError(msg, () => {
        void latestSaveMoodRef.current();
      });
    } finally {
      setSaving(false);
    }
  };
  latestSaveMoodRef.current = handleSaveMood;

  const handleSaveBurden = async () => {
    if (saving) return;
    clearSubmitError();
    setSaving(true);
    try {
      await intakeApi.updateTrialSessionState(session.id, {
        action,
        postBurden,
        activeSeconds: session.activeSeconds,
        technicalIssueSeconds: session.technicalIssueSeconds,
        clientEventAt: new Date().toISOString(),
      });
      onCompleted();
    } catch (err: unknown) {
      setSaving(false);
      const msg = err instanceof Error ? err.message : '保存主观心理负担失败';
      showSubmitError(msg, () => {
        void latestSaveBurdenRef.current();
      });
    } finally {
      setSaving(false);
    }
  };
  latestSaveBurdenRef.current = handleSaveBurden;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="补充练习后感受记录"
      className="fixed inset-0 z-[70] bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
      <SubmissionBlockingOverlay open={saving} />
      {step === 'post_mood' ? (
        <TrialPostMoodScreen
          trialDay={session.trialDay}
          postMood={postMood}
          onPostMoodChange={setPostMood}
          saving={saving}
          onSaveAndContinue={() => void handleSaveMood()}
          onCancel={onClose}
        />
      ) : (
        <TrialPostBurdenScreen
          trialDay={session.trialDay}
          postBurden={postBurden}
          onPostBurdenChange={setPostBurden}
          saving={saving}
          onSaveAndContinue={() => void handleSaveBurden()}
          onCancel={onClose}
        />
      )}
    </div>
  );
};
