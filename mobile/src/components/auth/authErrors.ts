export type AuthView = 'login' | 'register_step1' | 'register_step2' | 'register_step3';
export type LoginMode = 'password' | 'sms';

export const VIEW_INDEXES: Record<AuthView, number> = {
  login: 0,
  register_step1: 1,
  register_step2: 2,
  register_step3: 3,
};

export const pageVariants = {
  enter: ({ direction, isStepSlide }: { direction: number; isStepSlide: boolean }) => {
    if (!isStepSlide) {
      return { opacity: 0, scale: 0.98, x: 0 };
    }
    return {
      x: direction > 0 ? '100%' : '-100%',
      opacity: 0,
    };
  },
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
  },
  exit: ({ direction, isStepSlide }: { direction: number; isStepSlide: boolean }) => {
    if (!isStepSlide) {
      return { opacity: 0, scale: 0.98, x: 0 };
    }
    return {
      x: direction > 0 ? '-100%' : '100%',
      opacity: 0,
    };
  },
};

export const getTransition = (isStepSlide: boolean) =>
  isStepSlide
    ? { duration: 0.28, ease: [0.2, 0, 0, 1] as const }
    : { duration: 0.2, ease: 'easeOut' as const };

export const LOGIN_MODE_ITEMS = [
  { label: '学号密码', value: 'password' },
  { label: '手机验证码', value: 'sms' },
];

export function translateAuthError(msg?: string): string {
  if (!msg) return '登录失败，请核对输入信息';
  const lower = msg.toLowerCase().trim();
  if (
    lower.includes('invalid credential') ||
    lower.includes('invalid_credential') ||
    lower === 'unauthorized' ||
    lower.includes('bad credentials')
  ) {
    return '学号或密码错误，请重新输入';
  }
  if (lower.includes('not found') || lower.includes('student not found') || lower.includes('尚未登记')) {
    return '该账号尚未登记，请先创建账号';
  }
  if (
    lower.includes('手机号码已被注册') ||
    lower.includes('手机号已被注册') ||
    (lower.includes('phone') && (lower.includes('already') || lower.includes('registered') || lower.includes('duplicate')))
  ) {
    return '该手机号码已被注册';
  }
  if (
    lower.includes('学号已被注册') ||
    lower.includes('student number already registered') ||
    lower.includes('already registered') ||
    lower.includes('conflict')
  ) {
    return '该学号已被注册';
  }
  if (lower.includes('频繁') || lower.includes('wait') || lower.includes('cooldown')) {
    return msg;
  }
  if (lower.includes('验证码') || lower.includes('code')) {
    return msg;
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return '网络连接异常，请稍后重试';
  }
  return msg;
}
