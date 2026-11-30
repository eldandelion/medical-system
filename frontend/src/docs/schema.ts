import type { Root } from 'hast';
import type { Role } from '../contexts/AuthContext';

export type HelpRole = Role | (string & {});

export type HelpLocale = 'en' | 'zh-CN';

export const HELP_LOCALES: readonly HelpLocale[] = ['en', 'zh-CN'];
export const DEFAULT_HELP_LOCALE: HelpLocale = 'en';

export type HelpCategory =
  | 'getting-started'
  | 'assessments'
  | 'referrals'
  | 'students'
  | 'staff'
  | 'admin';

export interface HelpArticleMeta {
  id: string;
  title: string;
  summary: string;
  category: HelpCategory;
  icon?: string;
  locale?: HelpLocale;
  roles: '*' | HelpRole[];
  tabs: string[];
  keywords: string[];
  priority?: number;
}

export interface HelpIndexEntry extends HelpArticleMeta {
  locale: HelpLocale;
  slug: string;
  headings: string[];
  searchText: string;
}

export interface HelpArticleModule {
  meta: HelpArticleMeta;
  hast: Root;
}

export const HELP_CATEGORY_LABELS_BY_LOCALE: Record<HelpLocale, Record<HelpCategory, string>> = {
  en: {
    'getting-started': 'Getting Started',
    assessments: 'Assessments',
    referrals: 'Referrals',
    students: 'Student Management',
    staff: 'Staff Management',
    admin: 'System Administration',
  },
  'zh-CN': {
    'getting-started': '快速入门',
    assessments: '心理测评',
    referrals: '转诊流程',
    students: '学生管理',
    staff: '人员管理',
    admin: '系统管理',
  },
};

export const HELP_CATEGORY_LABELS: Record<HelpCategory, string> = HELP_CATEGORY_LABELS_BY_LOCALE.en;

export const HELP_CATEGORY_ICONS: Record<HelpCategory, string> = {
  'getting-started': 'explore',
  assessments: 'assignment',
  referrals: 'swap_horiz',
  students: 'groups',
  staff: 'badge',
  admin: 'admin_panel_settings',
};

export const HELP_CATEGORY_ORDER: readonly HelpCategory[] = [
  'getting-started',
  'assessments',
  'referrals',
  'students',
  'staff',
  'admin',
];

export interface HelpUIStrings {
  helpTitle: string;
  popularResources: string;
  suggestedForThisPage: string;
  browseAllGuides: string;
  searchPlaceholder: string;
  clearSearchLabel: string;
  searchResults: (count: number) => string;
  noSearchResults: (query: string) => string;
  loadingGuide: string;
  loadErrorFallback: string;
  notAvailableForRole: string;
  articleNotFound: string;
  relatedGuides: string;
  backLabel: string;
  pinToSideLabel: string;
  unpinLabel: string;
  closeHelpLabel: string;
  closeTitle: string;
  scopeLabel: string;
  currentRole: string;
  allRoles: string;
  roleSpecificPreview: (roles: string) => string;
  languageSwitchLabel: string;
  docsBadge: string;
  languageShortLabel: string;
}

export const HELP_UI_STRINGS: Record<HelpLocale, HelpUIStrings> = {
  en: {
    helpTitle: 'Help',
    popularResources: 'Popular help resources',
    suggestedForThisPage: 'Suggested for this page',
    browseAllGuides: 'Browse all guides',
    searchPlaceholder: 'Search Help',
    clearSearchLabel: 'Clear help search',
    searchResults: (count) => `Search results (${count})`,
    noSearchResults: (query) => `No help articles matched "${query}".`,
    loadingGuide: 'Loading guide...',
    loadErrorFallback: 'Unable to load guide content.',
    notAvailableForRole: 'This guide is not available for the active role.',
    articleNotFound: 'Article not found.',
    relatedGuides: 'Related guides',
    backLabel: 'Back',
    pinToSideLabel: 'Pin to side',
    unpinLabel: 'Return to popover',
    closeHelpLabel: 'Close help',
    closeTitle: 'Close',
    scopeLabel: 'Scope',
    currentRole: 'Current role',
    allRoles: 'All roles',
    roleSpecificPreview: (roles) => `Role-specific (${roles})`,
    languageSwitchLabel: 'Help documentation language',
    docsBadge: '帮助文档',
    languageShortLabel: 'EN',
  },
  'zh-CN': {
    helpTitle: '帮助',
    popularResources: '常用帮助指南',
    suggestedForThisPage: '当前页面推荐',
    browseAllGuides: '浏览全部指南',
    searchPlaceholder: '搜索帮助文档...',
    clearSearchLabel: '清空帮助搜索',
    searchResults: (count) => `搜索结果 (${count})`,
    noSearchResults: (query) => `未找到与 "${query}" 匹配的帮助文档。`,
    loadingGuide: '正在加载指南...',
    loadErrorFallback: '无法加载指南内容。',
    notAvailableForRole: '当前角色暂无权限查看该指南。',
    articleNotFound: '未找到该帮助文档。',
    relatedGuides: '相关指南',
    backLabel: '返回',
    pinToSideLabel: '固定到侧栏',
    unpinLabel: '还原为弹窗',
    closeHelpLabel: '关闭帮助',
    closeTitle: '关闭',
    scopeLabel: '可见范围',
    currentRole: '当前角色',
    allRoles: '全部角色',
    roleSpecificPreview: (roles) => `仅限角色 (${roles})`,
    languageSwitchLabel: '帮助文档语言',
    docsBadge: '帮助文档',
    languageShortLabel: '中文',
  },
};

export const ROLE_ALLOWED_TABS: Record<Role, readonly string[]> = {
  student: ['Dashboard', 'Notifications', 'Assessments', 'My Records', 'Security & Consent'],
  teacher: ['Dashboard', 'Notifications', 'Students', 'Assessments', 'Referral Management', 'Security & Consent'],
  'head-councillor': [
    'Dashboard',
    'Notifications',
    'Students',
    'Staff',
    'Assessments',
    'Referral Management',
    'Security & Consent',
  ],
  'trial-admin': ['Dashboard', 'Notifications', 'Staff', 'Referral Management', 'Security & Consent'],
  doctor: ['Dashboard', 'Notifications', 'Referral Management', 'Security & Consent'],
  admin: [
    'Dashboard',
    'User Management',
    'Referral Management',
    'Assessments',
    'Students',
    'Essentials',
    'Notifications',
    'Security & Consent',
  ],
};

export function isArticleVisibleForRole(roles: '*' | HelpRole[], role: Role): boolean {
  if (roles === '*') return true;
  return roles.includes(role);
}
