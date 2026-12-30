/**
 * Barrel re-exporting active post-session screens and MIST review report card
 * for mobile training workspaces.
 */

import { SuccessScreen, type SuccessScreenProps } from '../common/SuccessScreen';

export type TrialSessionPhase =
  | 'chat'
  | 'success'
  | 'post_mood'
  | 'post_burden'
  | 'post_check'
  | 'post_session'
  | 'next_step';

export type TrialSuccessScreenProps = SuccessScreenProps;
export const TrialSuccessScreen = SuccessScreen;

export {
  type ParsedDimensionScore,
  type ParsedMistReport,
  parseMistReport,
  MistReportCard,
} from './MistReportCard';
export {
  type TrialNextStepScreenProps,
  TrialNextStepScreen,
} from './TrialNextStepScreen';
export {
  type TrialPostSessionSurveyScreenProps,
  TrialPostSessionSurveyScreen,
} from './TrialPostSessionSurveyScreen';
