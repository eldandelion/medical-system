import React, { Suspense } from 'react';
import '@material/web/checkbox/checkbox.js';
import type { TrialOnboardingStatusDto } from '../../../api/intakeApi';
import { lazyNamed } from '../../../utils/lazyWithRetry';
import { LoadingState } from '../../common/AsyncStates';
import { PrimaryButton } from '../../common/Buttons';
import { ChunkErrorBoundary } from '../../common/ChunkErrorBoundary';
import { GroupedInfoList } from '../../common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../../common/GroupedInfoList';

const BehavioralTaskPlayer = lazyNamed(
  () => import('../BehavioralTaskPlayer'),
  'BehavioralTaskPlayer',
);

export const CONSENT_ITEMS: GroupedInfoItemProps[] = [
  {
    id: 'purpose',
    icon: 'flag',
    label: '1. 研究目的与流程',
    value:
      '本研究旨在评估为期 7 天的结构化社交沟通训练对大学生社交自信与日常互动体验的支持效果。完成筛查与基线任务后，系统将为您随机分配训练方案（MIST AI 沟通训练组或静态阅读对照组）。',
    className: 'items-start',
    labelClassName: 'whitespace-normal font-semibold',
    valueClassName: 'whitespace-normal leading-relaxed overflow-visible text-clip',
  },
  {
    id: 'voluntary',
    icon: 'handshake',
    label: '2. 自愿参与与退出权',
    value:
      '参与本研究完全遵循自愿原则。您在研究任意阶段均有权随时暂停或退出，且不会对您的学业、心理普查档案或校内常规心理服务产生任何不利影响。',
    className: 'items-start',
    labelClassName: 'whitespace-normal font-semibold',
    valueClassName: 'whitespace-normal leading-relaxed overflow-visible text-clip',
  },
  {
    id: 'privacy',
    icon: 'shield',
    label: '3. 隐私保护与危机处理声明',
    value:
      '研究数据将以匿名研究编码进行加密存储与统计分析。若在测评或训练过程中出现明显心理困扰或紧急危机风险，学校心理健康教育中心将依规范启动专业关怀与线下支持转介。',
    className: 'items-start',
    labelClassName: 'whitespace-normal font-semibold',
    valueClassName: 'whitespace-normal leading-relaxed overflow-visible text-clip',
  },
];

export interface ConsentStepViewProps {
  consentChecked: boolean;
  submittingConsent: boolean;
  onToggleConsent: () => void;
  onSubmitConsent: () => void;
}

export const ConsentStepView: React.FC<ConsentStepViewProps> = ({
  consentChecked,
  submittingConsent,
  onToggleConsent,
  onSubmitConsent,
}) => (
  <div
    data-testid="consent-step-layout"
    className="flex-1 flex flex-col justify-between gap-6"
  >
    <div className="space-y-4">
      <div className="space-y-1.5">
        <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
          研究知情同意书
        </h3>
        <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          请仔细阅读以下研究说明与权益保障条款
        </p>
      </div>

      <GroupedInfoList items={CONSENT_ITEMS} />
    </div>

    <div className="space-y-3 pt-2">
      <div
        role="checkbox"
        aria-checked={consentChecked}
        tabIndex={0}
        onClick={onToggleConsent}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleConsent();
          }
        }}
        className="flex items-start gap-3 p-4 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] cursor-pointer select-none"
      >
        <md-checkbox
          checked={consentChecked}
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none shrink-0 mt-0.5"
        ></md-checkbox>
        <span className="text-sm font-medium text-[var(--md-sys-color-on-surface)] leading-relaxed">
          我已阅读并充分理解上述研究目的、自愿原则及隐私与危机处理声明，自愿参与本次研究
        </span>
      </div>

      <PrimaryButton
        label={submittingConsent ? '提交中...' : '同意并继续'}
        icon="arrow_forward"
        trailingIcon
        className="w-full h-12 min-h-[48px] text-base font-medium rounded-full"
        disabled={!consentChecked || submittingConsent}
        onClick={onSubmitConsent}
      />
    </div>
  </div>
);

export interface ScreeningStepViewProps {
  ineligible: boolean;
  syncingScreening: boolean;
  lsasSyncError: boolean;
  lsasTotalScore?: number | null;
  onClose: () => void;
  onRetrySync: () => void;
}

export const ScreeningStepView: React.FC<ScreeningStepViewProps> = ({
  ineligible,
  syncingScreening,
  lsasSyncError,
  lsasTotalScore,
  onClose,
  onRetrySync,
}) => {
  if (ineligible) {
    return (
      <section className="rounded-[24px] p-6 bg-[var(--md-sys-color-surface-container-low)] space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] flex items-center justify-center">
          <md-icon style={{ '--md-icon-size': '26px' } as React.CSSProperties}>
            volunteer_activism
          </md-icon>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-bold text-[var(--md-sys-color-on-surface)]">
            感谢您的参与与认真作答
          </h3>
          <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            根据本次 LSAS-SR 社交焦虑筛查结果
            {typeof lsasTotalScore === 'number'
              ? `（总分 ${lsasTotalScore} 分，低于入组阈值 38 分）`
              : '（低于本次研究入组阈值 38 分）'}
            ，您的社交焦虑水平处于常规范围，暂不纳入本次 7 天随机对照研究。
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-2 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          <div className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
            校园心理健康支持资源
          </div>
          <p>
            无论是否参与本次研究，如果您在日常学习或人际交往中需要倾诉与专业支持，欢迎随时联系：
          </p>
          <ul className="list-disc pl-4 space-y-1">
            <li>校内心理健康教育与咨询中心：预约面谈支持</li>
            <li>校内 24 小时心理支持热线与辅导员日常关怀通道</li>
            <li>本端“就医转诊”与右上角头像“个人信息”中的辅导员联系方式</li>
          </ul>
        </div>

        <PrimaryButton
          label="返回测评中心"
          icon="arrow_back"
          className="w-full h-11 min-h-[44px] text-sm font-medium rounded-full"
          onClick={onClose}
        />
      </section>
    );
  }

  if (syncingScreening) {
    return (
      <div className="py-12 flex items-center justify-center gap-3">
        <md-circular-progress indeterminate></md-circular-progress>
        <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
          正在同步筛查评分...
        </span>
      </div>
    );
  }

  if (lsasSyncError) {
    return (
      <div className="py-12 flex flex-col items-center justify-center gap-4">
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          同步筛查结果失败，请重试。
        </p>
        <PrimaryButton
          label="重试同步筛查结果"
          icon="refresh"
          className="w-full h-12 min-h-[48px] text-base font-medium rounded-full"
          onClick={onRetrySync}
        />
      </div>
    );
  }

  return null;
};

export interface BaselineStepViewProps {
  baselineItems: GroupedInfoItemProps[];
  allBaselineScalesDone: boolean;
  onContinue: () => void;
}

export const BaselineStepView: React.FC<BaselineStepViewProps> = ({
  baselineItems,
  allBaselineScalesDone,
  onContinue,
}) => (
  <div
    data-testid="baseline-step-layout"
    className="flex-1 flex flex-col justify-between gap-6"
  >
    <div className="space-y-4">
      <div className="space-y-1.5">
        <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
          完成基线三项问卷
        </h3>
        <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          您的筛查已符合入组条件！请依次完成沟通自我效能量表、BFNE-12 量表与基线协变量问卷，完成后即可进入 Day 1 情景任务。
        </p>
      </div>

      <GroupedInfoList items={baselineItems} />
    </div>

    <div className="pt-2">
      <PrimaryButton
        label="下一步：Day 1 行为任务"
        icon="arrow_forward"
        trailingIcon
        className="w-full h-12 min-h-[48px] text-base font-medium rounded-full"
        disabled={!allBaselineScalesDone}
        onClick={onContinue}
      />
    </div>
  </div>
);

export interface BehavioralTaskStepViewProps {
  behavioralDone: boolean;
  onComplete: () => void;
  onAlreadySubmitted: () => void;
  onContinue: () => void;
}

export const BehavioralTaskStepView: React.FC<BehavioralTaskStepViewProps> = ({
  behavioralDone,
  onComplete,
  onAlreadySubmitted,
  onContinue,
}) => (
  <div className="flex-1 flex flex-col justify-between gap-6">
    <ChunkErrorBoundary fallbackMessage="行为任务加载失败，请重试">
      <Suspense fallback={<LoadingState message="正在加载行为任务..." className="py-12" />}>
        <BehavioralTaskPlayer
          timepoint="BASELINE"
          onComplete={onComplete}
          onAlreadySubmitted={onAlreadySubmitted}
        />
      </Suspense>
    </ChunkErrorBoundary>

    {behavioralDone && (
      <div className="pt-2">
        <PrimaryButton
          label="下一步：随机分组揭晓"
          icon="casino"
          className="w-full h-12 min-h-[48px] text-base font-medium rounded-full"
          onClick={onContinue}
        />
      </div>
    )}
  </div>
);

export interface RandomizationRevealStepViewProps {
  status: TrialOnboardingStatusDto | null;
  randomizing: boolean;
  randomizeError: string | null;
  onRetry: () => void;
  onEnterTraining: () => void;
}

export const RandomizationRevealStepView: React.FC<RandomizationRevealStepViewProps> = ({
  status,
  randomizing,
  randomizeError,
  onRetry,
  onEnterTraining,
}) => (
  <section className="rounded-[24px] p-6 bg-[var(--md-sys-color-surface-container-low)] space-y-5 text-center">
    {randomizing ? (
      <div className="py-10 flex flex-col items-center justify-center gap-3">
        <md-circular-progress indeterminate></md-circular-progress>
        <p className="text-sm font-medium text-[var(--md-sys-color-on-surface-variant)]">
          正在为您进行随机分组并生成匿名研究编码...
        </p>
      </div>
    ) : randomizeError ? (
      <div className="p-4 rounded-2xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] space-y-3">
        <p className="text-sm font-medium">{randomizeError}</p>
        <PrimaryButton
          label="重试随机分组"
          icon="refresh"
          className="h-10 min-h-[40px] px-5 text-sm rounded-full"
          onClick={onRetry}
        />
      </div>
    ) : (
      <>
        <div className="w-16 h-16 mx-auto rounded-3xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center">
          <md-icon style={{ '--md-icon-size': '34px' } as React.CSSProperties}>
            celebration
          </md-icon>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--md-sys-color-primary)]">
            随机分组已揭晓
          </span>
          <h3 className="text-xl font-bold text-[var(--md-sys-color-on-surface)]">
            {status?.trialArm === 'MIST'
              ? 'MIST AI 沟通训练组'
              : '静态阅读对照组'}
          </h3>
        </div>

        {status?.studyCode && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-sm font-semibold">
            <md-icon style={{ '--md-icon-size': '18px' } as React.CSSProperties}>
              badge
            </md-icon>
            <span>匿名研究编号：{status.studyCode}</span>
          </div>
        )}

        <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          {status?.trialArm === 'MIST'
            ? '您将在接下来的 7 天内使用 MIST AI 进行多轮情景对话沟通训练，并完成每日短测记录。'
            : '您将在接下来的 7 天内按日程完成静态阅读材料，并完成每日短测记录。'}
        </p>

        <PrimaryButton
          label="进入自主训练"
          icon="psychology"
          className="w-full h-12 min-h-[48px] text-base font-medium rounded-full"
          onClick={onEnterTraining}
        />
      </>
    )}
  </section>
);
