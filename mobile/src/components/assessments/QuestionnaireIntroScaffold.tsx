import React from 'react';
import type { ScaleDetail, ScaleIntroItem } from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { GroupedInfoList, type GroupedInfoItemProps } from '../common/GroupedInfoList';
import { IntroScreenScaffold } from '../common/IntroScreenScaffold';
import { StatusBadge } from '../common/StatusBadge';

export interface QuestionnaireIntroScaffoldProps {
  scale: ScaleDetail;
  totalQuestions: number;
  hasExistingDraft?: boolean;
  answeredCount?: number;
  hideBackButton?: boolean;
  isAlreadyCompleted?: boolean;
  onStart: () => void;
  onClose: () => void;
}

export const QuestionnaireIntroScaffold: React.FC<QuestionnaireIntroScaffoldProps> = ({
  scale,
  totalQuestions,
  hasExistingDraft = false,
  answeredCount = 0,
  hideBackButton = false,
  isAlreadyCompleted = false,
  onStart,
  onClose,
}) => {
  // Derive notice items from backend scale data, with standard fallback if not supplied
  const introItems: ScaleIntroItem[] =
    scale.introItems && scale.introItems.length > 0
      ? scale.introItems
      : [
          {
            icon: 'assignment',
            title: '评估内容',
            description: `本评估共包含 ${totalQuestions} 道题目，预计用时约 ${scale.estimatedMinutes || 3} 分钟。${scale.description || ''}`,
          },
          {
            icon: 'volunteer_activism',
            title: '客观作答',
            description:
              '所有问题的答案没有对错之分，您的第一反应往往最准确，请按照您的实际感受放心填写。',
          },
          {
            icon: 'lock',
            title: '隐私保密',
            description:
              '您的个人信息及答题数据将被严格加密保密，仅用于高校新生心理健康筛查与支持，请您安心作答。',
          },
        ];

  const groupedIntroItems: GroupedInfoItemProps[] = introItems.map((item, idx) => ({
    id: `${item.icon || 'assignment'}-${idx}`,
    icon: item.icon || 'assignment',
    label: item.title,
    value: item.description,
    className: 'items-start',
    labelClassName: 'whitespace-normal font-semibold',
    valueClassName: 'whitespace-normal leading-relaxed overflow-visible text-clip',
  }));

  const actionLabel = isAlreadyCompleted
    ? '继续下一步'
    : hasExistingDraft && answeredCount > 0
      ? `继续作答 (已完成 ${answeredCount}/${totalQuestions} 题)`
      : '开始作答';

  return (
    <IntroScreenScaffold
      headerLabel="问卷前指导"
      backAriaLabel="返回测评列表"
      hideBackButton={hideBackButton}
      onBack={onClose}
      footer={
        <PrimaryButton
          label={actionLabel}
          icon={isAlreadyCompleted ? 'arrow_forward' : undefined}
          trailingIcon={isAlreadyCompleted}
          className="w-full h-12 text-base font-medium shadow-sm"
          onClick={onStart}
        />
      }
    >
      {/* Title and Subtitle */}
      <div className="pt-2">
        <h1 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)] leading-tight">
          {scale.title}
        </h1>
        {scale.subtitle && (
          <p className="text-sm font-medium text-[var(--md-sys-color-primary)] mt-1.5 leading-snug">
            {scale.subtitle}
          </p>
        )}

        {/* Quick Metrics Text Line */}
        <div className="flex items-center gap-2 text-xs text-[var(--md-sys-color-on-surface-variant)] mt-2.5 flex-wrap">
          {isAlreadyCompleted && (
            <StatusBadge tone="primary" size="md" icon="task_alt">
              已完成
            </StatusBadge>
          )}
          <span className="inline-flex items-center gap-1">
            <md-icon style={{ '--md-icon-size': '14px', fontSize: '14px', width: '14px', height: '14px' } as React.CSSProperties}>schedule</md-icon>
            <span>约 {scale.estimatedMinutes || 3} 分钟</span>
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">
            <md-icon style={{ '--md-icon-size': '14px', fontSize: '14px', width: '14px', height: '14px' } as React.CSSProperties}>quiz</md-icon>
            <span>共 {totalQuestions} 道题目</span>
          </span>
        </div>
      </div>

      {isAlreadyCompleted && (
        <div className="p-4 rounded-2xl bg-[var(--md-sys-color-primary-container)]/40 text-sm leading-relaxed text-[var(--md-sys-color-on-surface)] flex items-start gap-2.5">
          <md-icon
            className="shrink-0 mt-0.5 text-[var(--md-sys-color-primary)]"
            style={{ '--md-icon-size': '20px', fontSize: '20px', width: '20px', height: '20px' } as React.CSSProperties}
          >
            check_circle
          </md-icon>
          <span>您已完成本测评，无需重复作答，点击下方按钮即可继续下一步。</span>
        </div>
      )}

      {/* Notice list styled identically to training consent screen */}
      <GroupedInfoList items={groupedIntroItems} />
    </IntroScreenScaffold>
  );
};
