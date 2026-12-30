/**
 * Barrel re-exporting shared timers, session controls header, and
 * messenger-style chat primitives for MIST and Control training workspaces.
 */

export { ConfirmAlertDialog, type ConfirmAlertDialogProps } from '../common/ConfirmAlertDialog';
export { createIdempotencyKey } from '../../utils/idempotency';
export {
  PENDING_TECH_ISSUE_THRESHOLD_MS,
  timerJournalKey,
  useSessionTimers,
} from '../../hooks/useSessionTimers';
export {
  type ReadingJournalState,
  type UseReadingSessionTimersOptions,
  useReadingSessionTimers,
} from '../../hooks/useReadingSessionTimers';
export { useVisualViewportSync } from '../../hooks/useVisualViewportSync';
export {
  formatChatDayLabel,
  type ChatDayGroup,
  groupTurnsByDay,
  ChatDateDivider,
  type TrialChatScrollAreaProps,
  TrialChatScrollArea,
  ChatComposer,
  MAX_CHAT_INPUT_LENGTH,
  type ChatInputFieldProps,
  ChatInputField,
  type ChatSendButtonProps,
  ChatSendButton,
  type ChatMessageBubbleProps,
  ChatMessageBubble,
  type ChatStatusBubbleProps,
  ChatStatusBubble,
} from './ChatPrimitives';
export {
  SESSION_STATE_LABELS,
  type PracticeSessionHeaderProps,
  PracticeSessionHeader,
} from './PracticeSessionHeader';
