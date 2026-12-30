import React from 'react';
import type {
  BehavioralTaskTimepoint,
  TrialDailyLogDto,
  TrialTimelineDto,
  TrialTimelinePracticeSlotDto,
} from '../../api/intakeApi';
import { OutlinedButton, SecondaryButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../common/GroupedInfoList';
import {
  getFollowUpRowState,
  getObservationDayStatus,
  getPracticeRowState,
  getReadingRowState,
  isPracticeSessionEnded,
  OBSERVATION_DAYS_BY_AFTER_PRACTICE_DAY,
  SCALE_TITLES,
} from './trialRowState';
import type { ObservationDayConfig } from './trialRowState';

interface DaySectionHeaderProps {
  dayNumber: number;
  title: string;
  isCurrentDay: boolean;
}

const DaySectionHeader: React.FC<DaySectionHeaderProps> = ({
  dayNumber,
  title,
  isCurrentDay,
}) => (
  <div className="px-1 flex items-center gap-1.5">
    {isCurrentDay && (
      <span
        aria-hidden="true"
        data-current-day-dot=""
        className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--md-sys-color-tertiary)] shrink-0"
      />
    )}
    <h4
      className={`text-xs font-medium leading-tight ${
        isCurrentDay
          ? 'text-[var(--md-sys-color-on-surface)]'
          : 'text-[var(--md-sys-color-on-surface-variant)]'
      }`}
    >
      第 {dayNumber} 天 · {title}
    </h4>
  </div>
);

interface ObservationDayCardProps {
  config: ObservationDayConfig;
  currentTrialDay: number;
  todayStatus: TrialDailyLogDto['status'] | null;
  onOpenDailyMeasure: () => void;
}

const ObservationDayCard: React.FC<ObservationDayCardProps> = ({
  config,
  currentTrialDay,
  todayStatus,
  onOpenDailyMeasure,
}) => {
  const status = getObservationDayStatus(currentTrialDay, config.dayNumber);
  const isCurrentDay = status === 'current';
  const isCompleted = todayStatus === 'COMPLETED';
  const isSkipped = todayStatus === 'SKIPPED';

  return (
    <div data-trial-day={config.dayNumber} className="space-y-1.5">
      <DaySectionHeader
        dayNumber={config.dayNumber}
        title={config.title}
        isCurrentDay={isCurrentDay}
      />

      <GroupedInfoList
        fallbackText=""
        items={[
          {
            id: `observation-daily-measure-${config.dayNumber}`,
            icon: 'calendar_month',
            label: '今日心情与沟通记录',
            value: isCurrentDay
              ? isSkipped
                ? '已跳过'
                : isCompleted
                  ? '已完成'
                  : '待填写'
              : '',
            trailing: (
              <OutlinedButton
                label={
                  isCurrentDay && isSkipped
                    ? '查看记录'
                    : isCurrentDay && isCompleted
                      ? '已完成'
                      : '开始填写'
                }
                size="sm"
                disabled={!isCurrentDay || isCompleted}
                onClick={onOpenDailyMeasure}
              />
            ),
          },
        ]}
      />
    </div>
  );
};

export interface TrialTimelineSectionProps {
  timeline: TrialTimelineDto;
  effectiveArm: string | null;
  startingSlotDay: number | null;
  todayStatus: TrialDailyLogDto['status'] | null;
  onLaunchSlot: (slot: TrialTimelinePracticeSlotDto) => void;
  onOpenDailyMeasure: () => void;
  onOpenPostSession: (dayNumber: number) => void;
  onOpenBehavioralTask: (timepoint: BehavioralTaskTimepoint) => void;
  onOpenTrialScale: (scale: {
    scaleCode: string;
    timepoint: 'BASELINE' | 'ENDPOINT' | 'DAY_2' | 'DAY_4' | 'DAY_6';
  }) => void;
}

export const TrialTimelineSection: React.FC<TrialTimelineSectionProps> = ({
  timeline,
  effectiveArm,
  startingSlotDay,
  todayStatus,
  onLaunchSlot,
  onOpenDailyMeasure,
  onOpenPostSession,
  onOpenBehavioralTask,
  onOpenTrialScale,
}) => {
  const baselineBehavioral = timeline.behavioralTasks?.find(
    (t) => t.timepoint === 'BASELINE'
  );
  const endpointBehavioral = timeline.behavioralTasks?.find(
    (t) => t.timepoint === 'ENDPOINT'
  );

  const baselineItems: GroupedInfoItemProps[] = [];
  if (baselineBehavioral) {
    const isSubmitted = baselineBehavioral.status === 'SUBMITTED';
    baselineItems.push({
      id: 'baselineBehavioral',
      icon: 'assignment',
      label: baselineBehavioral.title,
      value: isSubmitted ? '已完成提交' : '2 轮情境迁移任务',
      trailing: isSubmitted ? (
        <OutlinedButton
          label="已完成"
          size="sm"
          disabled
        />
      ) : (
        <SecondaryButton
          label="开始任务"
          icon="play_arrow"
          size="sm"
          iconSize="16px"
          disabled={!baselineBehavioral.unlocked}
          onClick={() => onOpenBehavioralTask('BASELINE')}
        />
      ),
    });
  }
  for (const item of timeline.baselineAssessments ?? []) {
    const isDone = item.status === 'COMPLETED';
    const isSkipped = item.status === 'SKIPPED';
    baselineItems.push({
      id: item.scaleCode,
      icon: 'fact_check',
      label: SCALE_TITLES[item.scaleCode] || item.scaleCode,
      value: isSkipped ? '已跳过' : isDone ? '已完成' : '待填写',
      trailing: (
        <OutlinedButton
          label={isSkipped ? '已跳过' : isDone ? '已完成' : '开始填写'}
          size="sm"
          disabled={isDone || isSkipped}
          onClick={() => onOpenTrialScale({ scaleCode: item.scaleCode, timepoint: 'BASELINE' })}
        />
      ),
    });
  }

  const endpointItems: GroupedInfoItemProps[] = [];
  const endpointLsasItem = (timeline.endpointAssessments ?? []).find(
    (a) => a.scaleCode === 'lsas_sr'
  );
  const endpointLsasDone =
    endpointLsasItem?.status === 'COMPLETED' || endpointLsasItem?.status === 'SKIPPED';
  const endpointBehavioralLocked = !timeline.endpointUnlocked || !endpointLsasDone;
  const endpointBehavioralItem: GroupedInfoItemProps | null = endpointBehavioral
    ? {
        id: 'endpointBehavioral',
        icon: 'assignment',
        label: endpointBehavioral.title,
        value:
          endpointBehavioral.status === 'SUBMITTED'
            ? '已完成提交'
            : timeline.endpointUnlocked && !endpointLsasDone
              ? '请先完成 LSAS-SR 量表'
              : '2 轮情境迁移任务',
        trailing:
          endpointBehavioral.status === 'SUBMITTED' ? (
            <OutlinedButton
              label="查看记录"
              icon="visibility"
              size="sm"
              iconSize="16px"
              disabled={!timeline.endpointUnlocked}
              onClick={() => onOpenBehavioralTask('ENDPOINT')}
            />
          ) : (
            <SecondaryButton
              label="开始任务"
              icon="play_arrow"
              size="sm"
              iconSize="16px"
              disabled={endpointBehavioralLocked}
              onClick={() => onOpenBehavioralTask('ENDPOINT')}
            />
          ),
      }
    : null;
  let endpointBehavioralInserted = false;
  for (const item of timeline.endpointAssessments ?? []) {
    if (
      endpointBehavioralItem &&
      !endpointBehavioralInserted &&
      item.scaleCode === 'trial_endpoint_feedback'
    ) {
      endpointItems.push(endpointBehavioralItem);
      endpointBehavioralInserted = true;
    }
    const isDone = item.status === 'COMPLETED';
    const isSkipped = item.status === 'SKIPPED';
    endpointItems.push({
      id: item.scaleCode,
      icon: 'fact_check',
      label: SCALE_TITLES[item.scaleCode] || item.scaleCode,
      value: isSkipped ? '已跳过' : isDone ? '已完成' : '终点评估问卷',
      trailing: (
        <OutlinedButton
          label={isSkipped ? '已跳过' : isDone ? '已完成' : '开始填写'}
          size="sm"
          disabled={!timeline.endpointUnlocked || isDone || isSkipped}
          onClick={() => onOpenTrialScale({ scaleCode: item.scaleCode, timepoint: 'ENDPOINT' })}
        />
      ),
    });
  }
  if (endpointBehavioralItem && !endpointBehavioralInserted) {
    endpointItems.push(endpointBehavioralItem);
  }

  return (
    <section aria-label="7天训练日程路线图" className="space-y-6">
      <div className="px-1 flex items-center justify-between">
        <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
          7 天训练日程
        </h3>
        <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
          当前第 {timeline.currentTrialDay} 天
        </span>
      </div>

      {/* Day 1 Baseline Card */}
      <div data-trial-day={1} className="space-y-1.5">
        <DaySectionHeader
          dayNumber={1}
          title="基线评估与迁移任务"
          isCurrentDay={timeline.currentTrialDay === 1}
        />

        {baselineItems.length > 0 && (
          <GroupedInfoList items={baselineItems} />
        )}
      </div>

      {/* Day 2 / Day 4 / Day 6 Practice Cards */}
      {timeline.practiceSlots.map((slot) => {
        const session = slot.session ?? null;
        const sessionState = session?.state ?? null;
        const slotArm = session?.trialArm ?? effectiveArm;
        const isStarting = startingSlotDay === slot.dayNumber;
        const isPracticeEnded = isPracticeSessionEnded(sessionState);
        const isReadingSlot = slotArm === 'CONTROL' || slot.readingSlot != null;
        const isPostCheckDone = slot.postSessionAssessment?.status === 'COMPLETED';
        const isPostCheckSkipped = slot.postSessionAssessment?.status === 'SKIPPED';
        const practiceRow = isReadingSlot
          ? getReadingRowState(sessionState, isStarting)
          : getPracticeRowState(sessionState, isStarting);
        const postCheckRow = getFollowUpRowState({
          unlocked: slot.unlocked,
          isPracticeEnded,
          isDone: isPostCheckDone,
          isSkipped: isPostCheckSkipped,
        });

        const slotItems: GroupedInfoItemProps[] = [
          {
            id: `practice-${slot.practiceNumber}`,
            icon: isReadingSlot ? 'menu_book' : 'forum',
            label: isReadingSlot ? '阅读材料' : '情景对话练习',
            value: practiceRow.statusLabel,
            trailing: (
              <SecondaryButton
                label={practiceRow.actionLabel}
                icon="play_arrow"
                size="sm"
                iconSize="16px"
                disabled={isStarting || !slot.unlocked}
                onClick={() => onLaunchSlot(slot)}
              />
            ),
          },
          {
            id: `post-session-${slot.practiceNumber}`,
            icon: 'mood',
            label: '活动后感受记录',
            value: postCheckRow.statusLabel,
            trailing: (
              <OutlinedButton
                label={postCheckRow.actionLabel}
                size="sm"
                disabled={postCheckRow.disabled}
                onClick={() => onOpenPostSession(slot.dayNumber)}
              />
            ),
          },
        ];

        const observationDay = OBSERVATION_DAYS_BY_AFTER_PRACTICE_DAY[slot.dayNumber];

        return (
          <React.Fragment key={slot.practiceNumber}>
            <div data-trial-day={slot.dayNumber} className="space-y-1.5">
              <DaySectionHeader
                dayNumber={slot.dayNumber}
                title={slot.scenarioTitle}
                isCurrentDay={timeline.currentTrialDay === slot.dayNumber}
              />

              <GroupedInfoList items={slotItems} />
            </div>
            {observationDay && (
              <ObservationDayCard
                config={observationDay}
                currentTrialDay={timeline.currentTrialDay}
                todayStatus={todayStatus}
                onOpenDailyMeasure={onOpenDailyMeasure}
              />
            )}
          </React.Fragment>
        );
      })}

      {/* Day 7 Endpoint Card */}
      <div data-trial-day={7} className="space-y-1.5">
        <DaySectionHeader
          dayNumber={7}
          title="终点行为迁移任务与结项评估"
          isCurrentDay={timeline.currentTrialDay === 7}
        />

        {endpointItems.length > 0 && (
          <GroupedInfoList items={endpointItems} />
        )}
      </div>
    </section>
  );
};
