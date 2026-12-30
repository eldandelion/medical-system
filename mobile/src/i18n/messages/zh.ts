import type { TrialTurnErrorCategory } from '../../api/types/trial';

export const zhMessages = {
  common: {
    clear: '清除',
    or: '或者',
  },
  assessments: {
    number: {
      valueLabel: '数值',
      valuePlaceholder: '请输入数值',
      zeroOptionAgeLabel: '开始饮酒年龄',
      zeroOptionFallback: '从未喝过酒',
      selectedOption: (label: string) => `已选择“${label}”`,
      selectedOptionEditHint: (label: string) =>
        `已选择“${label}”，若需修改请在此直接输入开始饮酒年龄`,
      validRange: (min: number, max: number, unit?: string) =>
        unit ? `有效范围：${min} ~ ${max} ${unit}` : `有效范围：${min} ~ ${max}`,
    },
    singleChoice: {
      detailLabel: '请详细说明',
      detailPlaceholder: '请输入补充内容...',
      clearSelection: '清除选择',
    },
    slider: {
      unselected: '未选择',
      maxScoreSuffix: (max: number) => `/ ${max} 分`,
      currentScoreHint: '当前选择分值',
      dragHint: '拖动滑块以选择分值',
      scoreUnit: (value: number) => `${value} 分`,
    },
    text: {
      answerLabel: '填写回答',
      optionalAnswerLabel: '填写回答（选填）',
      placeholder: '请输入...',
      multilinePlaceholder: (maxLength: number) => `请输入（选填，最多 ${maxLength} 字）...`,
      charCount: (length: number, maxLength: number) => `${length} / ${maxLength} 字`,
      nextHint: '输入完成后点击下方“下一题”即可继续作答',
    },
    date: {
      monthLabel: (month: number) => `${month}月`,
      monthFieldLabel: '月',
      dayFieldLabel: '日',
      yearFieldLabel: '年',
      maxDaysError: (maxDays: number) => `该月最大天数为 ${maxDays} 日`,
      invalidBirthDate: '出生日期不合法',
      supportHint: (minAge: number, maxAge: number) =>
        `请选择出生月份，并填写出生日与出生年份（适用年龄范围：${minAge}–${maxAge} 周岁）`,
    },
  },
  trial: {
    turnErrors: {
      timeout: '发送状态暂时无法确认。你的消息已保留，可以重试，也可以暂停后再回来。',
      delivery: '网络连接异常，消息可能未能送达。你的消息已保留，请检查网络后重试。',
      conflict: '上一条请求可能仍在处理中，请稍候片刻再重试。你的消息已保留。',
      upstream: 'AI 服务暂时不可用，请稍后重试。你的消息已保留。',
      unknown: '发送暂时失败，请稍后重试。你的消息已保留。',
    } satisfies Record<TrialTurnErrorCategory, string>,
  },
} as const;

export type LocaleMessages = {
  common: {
    clear: string;
    or: string;
  };
  assessments: {
    number: {
      valueLabel: string;
      valuePlaceholder: string;
      zeroOptionAgeLabel: string;
      zeroOptionFallback: string;
      selectedOption: (label: string) => string;
      selectedOptionEditHint: (label: string) => string;
      validRange: (min: number, max: number, unit?: string) => string;
    };
    singleChoice: {
      detailLabel: string;
      detailPlaceholder: string;
      clearSelection: string;
    };
    slider: {
      unselected: string;
      maxScoreSuffix: (max: number) => string;
      currentScoreHint: string;
      dragHint: string;
      scoreUnit: (value: number) => string;
    };
    text: {
      answerLabel: string;
      optionalAnswerLabel: string;
      placeholder: string;
      multilinePlaceholder: (maxLength: number) => string;
      charCount: (length: number, maxLength: number) => string;
      nextHint: string;
    };
    date: {
      monthLabel: (month: number) => string;
      monthFieldLabel: string;
      dayFieldLabel: string;
      yearFieldLabel: string;
      maxDaysError: (maxDays: number) => string;
      invalidBirthDate: string;
      supportHint: (minAge: number, maxAge: number) => string;
    };
  };
  trial: {
    turnErrors: Record<TrialTurnErrorCategory, string>;
  };
};
