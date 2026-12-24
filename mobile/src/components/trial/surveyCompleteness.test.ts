import { describe, it, expect } from 'vitest';
import {
  evaluateDaily5Completeness,
  evaluatePostSessionCompleteness,
  evaluateTrialScaleCompleteness,
  isSkippableTrialScale,
  PARTIAL_UNANSWERED_DIALOG_COPY,
  SKIP_SURVEY_DIALOG_COPY,
} from './surveyCompleteness';
import type { ScaleQuestion } from '../../api/intakeApi';

describe('surveyCompleteness', () => {
  describe('isSkippableTrialScale', () => {
    it('returns true only for trial_baseline_covariates and trial_endpoint_feedback', () => {
      expect(isSkippableTrialScale('trial_baseline_covariates')).toBe(true);
      expect(isSkippableTrialScale('trial_endpoint_feedback')).toBe(true);
      expect(isSkippableTrialScale('lsas_sr')).toBe(false);
      expect(isSkippableTrialScale('phq_9')).toBe(false);
      expect(isSkippableTrialScale('gad_7')).toBe(false);
      expect(isSkippableTrialScale('bfne_12')).toBe(false);
    });
  });

  describe('dialog copy presets', () => {
    it('exposes consistent Chinese copy for partial reminder and skip confirmation dialogs', () => {
      expect(PARTIAL_UNANSWERED_DIALOG_COPY.title).toBe('还有题目未作答');
      expect(PARTIAL_UNANSWERED_DIALOG_COPY.getDescription(2)).toBe(
        '还有 2 道题尚未作答。你可以返回继续填写，或确认直接提交。'
      );
      expect(PARTIAL_UNANSWERED_DIALOG_COPY.cancelLabel).toBe('返回填写');
      expect(PARTIAL_UNANSWERED_DIALOG_COPY.confirmLabel).toBe('仍然提交');
      expect(PARTIAL_UNANSWERED_DIALOG_COPY.confirmVariant).toBe('primary');

      expect(SKIP_SURVEY_DIALOG_COPY.title).toBe('跳过整份问卷？');
      expect(SKIP_SURVEY_DIALOG_COPY.description).toBe(
        '所有题目均未作答。确认后本次问卷将记录为“已跳过”，而非“已完成”。'
      );
      expect(SKIP_SURVEY_DIALOG_COPY.cancelLabel).toBe('返回填写');
      expect(SKIP_SURVEY_DIALOG_COPY.confirmLabel).toBe('确认跳过');
    });
  });

  describe('evaluateDaily5Completeness', () => {
    it('returns all_empty when all 5 fields are null/undefined', () => {
      expect(
        evaluateDaily5Completeness({
          mood_now: null,
          interest_low: null,
          mood_low: null,
          participated: null,
          avoided: null,
        })
      ).toEqual({
        state: 'all_empty',
        totalCount: 5,
        answeredCount: 0,
        unansweredCount: 5,
        firstUnansweredIndex: 0,
      });
    });

    it('returns partial with exact counts when some items are answered (including 0)', () => {
      expect(
        evaluateDaily5Completeness({
          mood_now: 0,
          interest_low: null,
          mood_low: 0,
          participated: null,
          avoided: 0,
        })
      ).toEqual({
        state: 'partial',
        totalCount: 5,
        answeredCount: 3,
        unansweredCount: 2,
        firstUnansweredIndex: 1,
      });
    });

    it('returns complete when all 5 items are answered including numeric 0', () => {
      expect(
        evaluateDaily5Completeness({
          mood_now: 0,
          interest_low: 0,
          mood_low: 0,
          participated: 0,
          avoided: 0,
        })
      ).toEqual({
        state: 'complete',
        totalCount: 5,
        answeredCount: 5,
        unansweredCount: 0,
        firstUnansweredIndex: -1,
      });
    });
  });

  describe('evaluatePostSessionCompleteness', () => {
    it('returns all_empty when all 3 structured items and difficulty_other are empty/blank', () => {
      expect(
        evaluatePostSessionCompleteness({
          mood_now: null,
          burden: null,
          difficulty: [],
          difficulty_other: '   ',
        })
      ).toEqual({
        state: 'all_empty',
        totalCount: 3,
        answeredCount: 0,
        unansweredCount: 3,
        firstUnansweredIndex: 0,
      });
    });

    it('excludes difficulty_other from reminder count when all 3 structured items are answered', () => {
      expect(
        evaluatePostSessionCompleteness({
          mood_now: 5,
          burden: 0,
          difficulty: ['其他'],
          difficulty_other: '',
        })
      ).toEqual({
        state: 'complete',
        totalCount: 3,
        answeredCount: 3,
        unansweredCount: 0,
        firstUnansweredIndex: -1,
      });
    });

    it('treats free-text-only difficulty_other as partial so user text is preserved', () => {
      expect(
        evaluatePostSessionCompleteness({
          mood_now: null,
          burden: null,
          difficulty: [],
          difficulty_other: '有些卡顿',
        })
      ).toEqual({
        state: 'partial',
        totalCount: 3,
        answeredCount: 0,
        unansweredCount: 3,
        firstUnansweredIndex: 0,
      });
    });
  });

  describe('evaluateTrialScaleCompleteness', () => {
    const exitQuestions: ScaleQuestion[] = [
      {
        id: 'acceptability',
        text: '可接受度',
        type: 'slider',
        orderNum: 1,
        options: [],
        required: false,
      },
      {
        id: 'other_tool',
        text: '是否使用其他工具',
        type: 'single_choice',
        orderNum: 2,
        options: [{ value: 'yes', label: '是' }, { value: 'no', label: '否' }],
        required: false,
      },
      {
        id: 'support_change',
        text: '支持变化',
        type: 'matrix_single',
        orderNum: 3,
        options: [
          { value: 'same', label: '无变化' },
          { value: 'more', label: '增加' },
        ],
        matrixRows: [
          { key: 'counsel', label: '心理咨询' },
          { key: 'therapy', label: '心理治疗' },
          { key: 'medicine', label: '药物治疗' },
        ],
        required: false,
      },
      {
        id: 'comment',
        text: '补充意见',
        type: 'text',
        orderNum: 4,
        options: [],
        required: false,
      },
    ];

    it('returns all_empty when all structured items are empty and optional comment is blank', () => {
      expect(
        evaluateTrialScaleCompleteness(exitQuestions, {
          comment: '   ',
        })
      ).toEqual({
        state: 'all_empty',
        totalCount: 3,
        answeredCount: 0,
        unansweredCount: 3,
        firstUnansweredIndex: 0,
      });
    });

    it('treats EXIT with only non-blank comment as partial (preserving text as COMPLETED)', () => {
      expect(
        evaluateTrialScaleCompleteness(exitQuestions, {
          comment: '体验不错',
        })
      ).toEqual({
        state: 'partial',
        totalCount: 3,
        answeredCount: 0,
        unansweredCount: 3,
        firstUnansweredIndex: 0,
      });
    });

    it('treats support_change matrix as unanswered until all 3 rows have non-empty answers', () => {
      expect(
        evaluateTrialScaleCompleteness(exitQuestions, {
          acceptability: 8,
          other_tool: 'no',
          support_change: { counsel: 'same', therapy: 'more' },
        })
      ).toEqual({
        state: 'partial',
        totalCount: 3,
        answeredCount: 2,
        unansweredCount: 1,
        firstUnansweredIndex: 2,
      });

      expect(
        evaluateTrialScaleCompleteness(exitQuestions, {
          acceptability: 8,
          other_tool: 'no',
          support_change: { counsel: 'same', therapy: 'more', medicine: '   ' },
        })
      ).toEqual({
        state: 'partial',
        totalCount: 3,
        answeredCount: 2,
        unansweredCount: 1,
        firstUnansweredIndex: 2,
      });

      // Partial matrix rows alone must be partial (NOT all_empty) so answers are preserved
      expect(
        evaluateTrialScaleCompleteness(
          exitQuestions.filter((q) => q.id === 'support_change' || q.id === 'comment'),
          { support_change: { counsel: 'same' } }
        )
      ).toEqual({
        state: 'partial',
        totalCount: 1,
        answeredCount: 0,
        unansweredCount: 1,
        firstUnansweredIndex: 0,
      });
    });

    it('excludes optional free-text comment from reminder count when all 3 structured items are complete', () => {
      expect(
        evaluateTrialScaleCompleteness(exitQuestions, {
          acceptability: 0,
          other_tool: 'no',
          support_change: { counsel: 'same', therapy: 'same', medicine: 'same' },
        })
      ).toEqual({
        state: 'complete',
        totalCount: 3,
        answeredCount: 3,
        unansweredCount: 0,
        firstUnansweredIndex: -1,
      });
    });
  });
});
