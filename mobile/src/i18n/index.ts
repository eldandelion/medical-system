import type { TrialTurnErrorCategory } from '../api/types/trial';
import { zhMessages, type LocaleMessages } from './messages/zh';

export type SupportedLocale = 'zh';

const LOCALE_MESSAGES: Record<SupportedLocale, LocaleMessages> = {
  zh: zhMessages,
};

let currentLocale: SupportedLocale = 'zh';

export function getLocale(): SupportedLocale {
  return currentLocale;
}

export function setLocale(locale: SupportedLocale): void {
  currentLocale = locale;
}

export function getMessages(locale: SupportedLocale = currentLocale): LocaleMessages {
  return LOCALE_MESSAGES[locale];
}

export function getTrialTurnErrorMessage(
  category: TrialTurnErrorCategory,
  locale: SupportedLocale = currentLocale
): string {
  return LOCALE_MESSAGES[locale].trial.turnErrors[category];
}
