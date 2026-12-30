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
  };
  trial: {
    turnErrors: Record<TrialTurnErrorCategory, string>;
  };
};
