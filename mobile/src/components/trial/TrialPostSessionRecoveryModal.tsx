/**
 * Full-screen recovery modal for completing missing post-session mood / burden ratings
 * from the Trial Hub when a participant disconnected before finishing the flow.
 */

import React, { useState } from 'react';
import { intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';
import { useSnackbar } from '../../contexts/SnackbarContext';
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
  const { showSnackbar } = useSnackbar();
  const [step, setStep] = useState<RecoveryStep>(
    session.postMood == null ? 'post_mood' : 'post_burden'
  );
  const [postMood, setPostMood] = useState<number>(session.postMood ?? 6);
  const [postBurden, setPostBurden] = useState<number>(session.postBurden ?? 2);
  const [saving, setSaving] = useState(false);

  const action = session.state === 'ABANDONED' ? 'ABANDON' : 'COMPLETE';

  const handleSaveMood = async () => {
    if (saving) return;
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
      const msg = err instanceof Error ? err.message : '保存练习后心情评分失败';
      showSnackbar({ message: msg, variant: 'error', icon: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBurden = async () => {
    if (saving) return;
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
      const msg = err instanceof Error ? err.message : '保存主观心理负担失败';
      showSnackbar({ message: msg, variant: 'error', icon: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="补充练习后感受记录"
      className="fixed inset-0 z-[70] bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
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
