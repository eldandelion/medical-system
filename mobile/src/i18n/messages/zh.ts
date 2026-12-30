import type { TrialTurnErrorCategory } from '../../api/types/trial';

export const zhMessages = {
  common: {
    clear: '清除',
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
  };
  trial: {
    turnErrors: Record<TrialTurnErrorCategory, string>;
  };
};
