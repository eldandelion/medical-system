import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { TrialOnboardingWizard } from './TrialOnboardingWizard';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi, TrialOnboardingStatusDto } from '../../api/intakeApi';

describe('TrialOnboardingWizard', () => {
  const studentNumber = '8209220532';

  const makeScaleDetail = (code: string, title: string, qId: string) => ({
    code,
    title,
    description: `${title}说明`,
    estimatedMinutes: 2,
    questions: [
      {
        id: qId,
        text: `${title}题目 1`,
        orderNum: 1,
        type: 'single_choice',
        options: [
          { value: 0, label: '无' },
          { value: 2, label: '经常' },
        ],
      },
    ],
  });

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(intakeApi, 'getDraft').mockResolvedValue(null);
    vi.spyOn(intakeApi, 'saveDraft').mockResolvedValue();
    vi.spyOn(intakeApi, 'deleteDraft').mockResolvedValue();
    vi.spyOn(intakeApi, 'prepareTrialAssessment').mockImplementation(async (timepoint, code) => ({
      assignmentId: 101,
      timepoint,
      scaleCode: code,
      status: 'IN_PROGRESS',
      assessment: {
        id: 101,
        title: code,
        batteryCode: code,
        assignedBy: { name: '系统', initial: 'S' },
        duration: '2分钟',
        status: 'IN_PROGRESS',
        sections: [],
        requiredQuestionIds: [],
      },
    }));
    vi.spyOn(intakeApi, 'submitTrialAssessment').mockImplementation(async (timepoint, code) => ({
      success: true,
      assignmentId: 101,
      timepoint,
      scaleCode: code,
      status: 'COMPLETED',
      totalQuestionsAnswered: 1,
      completedAt: new Date().toISOString(),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const renderWizard = (props: Partial<React.ComponentProps<typeof TrialOnboardingWizard>> = {}) =>
    render(
      <LazyMotion features={domAnimation}>
        <SnackbarProvider>
          <TrialOnboardingWizard
            studentNumber={studentNumber}
            onClose={vi.fn()}
            {...props}
          />
        </SnackbarProvider>
      </LazyMotion>
    );

  it('completes Step 1 consent with md-checkbox and calls recordTrialConsent(true)', async () => {
    vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue({
      status: null,
      consentAccepted: false,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    });
    const consentSpy = vi.spyOn(intakeApi, 'recordTrialConsent').mockResolvedValue({
      status: 'CONSENTED',
      consentAccepted: true,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    });

    renderWizard();

    await waitFor(() => {
      expect(screen.getByText('研究知情同意书')).toBeDefined();
    });

    // Display heading without outer card container
    const heading = screen.getByRole('heading', { name: '研究知情同意书' });
    expect(heading.className).toContain('text-3xl');
    expect(heading.className).toContain('font-normal');
    expect(heading.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');
    expect(heading.closest('section')).toBeNull();

    // Consent bullet points rendered via GroupedInfoList (3 rows, full text wrapping)
    const rows = document.querySelectorAll('.grouped-info-row');
    expect(rows.length).toBe(3);
    expect(rows[0].textContent).toContain('1. 研究目的与流程');
    expect(rows[1].textContent).toContain('2. 自愿参与与退出权');
    expect(rows[2].textContent).toContain('3. 隐私保护与危机处理声明');
    rows.forEach((row) => {
      expect(row.textContent).not.toBe('');
      expect(row.className).toContain('items-start');
    });

    // Borderless consent checkbox row pinned at the bottom with the agree button
    const checkboxRow = screen.getByRole('checkbox');
    expect(checkboxRow.className).not.toContain('border');
    expect(screen.getByText(/自愿原则及隐私与危机处理声明/)).toBeDefined();

    const stepContainer = checkboxRow.closest('[data-testid="consent-step-layout"]') as HTMLElement | null;
    expect(stepContainer).not.toBeNull();
    expect(stepContainer?.className).toContain('flex-col');
    expect(stepContainer?.className).toContain('justify-between');

    const submitBtn = screen.getByText('同意并继续').closest('md-filled-button') as HTMLElement;
    expect(submitBtn.hasAttribute('disabled')).toBe(true);

    const checkbox = document.querySelector('md-checkbox');
    expect(checkbox).not.toBeNull();
    expect(checkbox?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(checkbox!);

    expect(submitBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(consentSpy).toHaveBeenCalledWith(true);
    });

    await waitFor(() => {
      expect(intakeApi.prepareTrialAssessment).toHaveBeenCalledWith('BASELINE', 'lsas_sr');
    });
    expect(screen.queryByText('第二步：社交焦虑筛查 (LSAS-SR)')).toBeNull();
  });

  it('advances to Step 3 (baseline questionnaires) even when LSAS-SR score < 38 or legacy SCREENED_INELIGIBLE', async () => {
    const initialStatus: TrialOnboardingStatusDto = {
      status: 'CONSENTED',
      consentAccepted: true,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(
      makeScaleDetail('lsas_sr', 'LSAS-SR 社交焦虑量表', 'lsas_1')
    );
    const syncSpy = vi.spyOn(intakeApi, 'syncTrialScreening').mockResolvedValue({
      ...initialStatus,
      status: 'SCREENED_INELIGIBLE',
      lsasTotalScore: 26,
      meetsLsasThreshold: false,
    });

    renderWizard({ initialStatus });

    await waitFor(() => {
      expect(intakeApi.prepareTrialAssessment).toHaveBeenCalledWith('BASELINE', 'lsas_sr');
    });
    expect(screen.queryByText('第二步：社交焦虑筛查 (LSAS-SR)')).toBeNull();

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    const lsasHeading = screen.getByRole('heading', { name: 'LSAS-SR 社交焦虑量表' });
    expect(lsasHeading.className).toContain('text-3xl');
    expect(lsasHeading.className).toContain('font-normal');
    expect(lsasHeading.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('经常')).toBeDefined();
    });
    fireEvent.click(screen.getByText('经常'));

    // Verify trialTimepoint-scoped draft key is written
    expect(localStorage.getItem(`intake_draft_${studentNumber}_lsas_sr_BASELINE`)).not.toBeNull();

    const submitScaleBtn = screen.getByText('完成并提交');
    fireEvent.click(submitScaleBtn);

    await waitFor(() => {
      expect(intakeApi.submitTrialAssessment).toHaveBeenCalledWith(
        'BASELINE',
        'lsas_sr',
        expect.objectContaining({ lsas_1: 2 })
      );
    });

    await waitFor(() => {
      expect(screen.getByText('完成并继续')).toBeDefined();
    });
    fireEvent.click(screen.getByText('完成并继续'));

    await waitFor(() => {
      expect(syncSpy).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '完成基线三项问卷' })).toBeDefined();
    });
    expect(screen.getByText('步骤 3 / 5')).toBeDefined();
    expect(screen.queryByText('感谢您的参与与认真作答')).toBeNull();
    expect(screen.queryByText('校园心理健康支持资源')).toBeNull();
  });

  it('advances from Step 2 (>=38) -> Step 3 -> Step 4 BehavioralTaskPlayer -> Step 5 Randomization Reveal', async () => {
    const initialStatus: TrialOnboardingStatusDto = {
      status: 'CONSENTED',
      consentAccepted: true,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockImplementation(async (code) => {
      if (code === 'lsas_sr') return makeScaleDetail('lsas_sr', 'LSAS-SR 社交焦虑量表', 'lsas_1');
      if (code === 'comm_self_efficacy') return makeScaleDetail('comm_self_efficacy', '沟通自我效能量表', 'cse_1');
      if (code === 'bfne_12') return makeScaleDetail('bfne_12', 'BFNE-12 简版负面评价恐惧量表', 'bfne_1');
      return makeScaleDetail('trial_baseline_covariates', '基线协变量问卷', 'cov_1');
    });

    vi.spyOn(intakeApi, 'syncTrialScreening').mockResolvedValue({
      ...initialStatus,
      status: 'BASELINE_PENDING',
      lsasTotalScore: 54,
      meetsLsasThreshold: true,
    });

    vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue({
      ...initialStatus,
      status: 'BASELINE_PENDING',
      lsasTotalScore: 54,
      meetsLsasThreshold: true,
      bfne12Completed: true,
      baselineCovariatesCompleted: true,
      day1BehavioralTaskCompleted: true,
      eligibleForRandomization: true,
    });

    vi.spyOn(intakeApi, 'getBehavioralTaskDefinition').mockResolvedValue({
      timepoint: 'BASELINE',
      dayNumber: 1,
      scenarioCode: 'bt_day1',
      title: '社团招新自我介绍',
      prompt: '你来到感兴趣的社团摊位前，学长正在忙碌。',
      submitted: false,
      submission: null,
    });

    vi.spyOn(intakeApi, 'submitBehavioralTaskTurn1').mockResolvedValue({
      timepoint: 'BASELINE',
      dayNumber: 1,
      scenarioCode: 'bt_day1',
      title: '社团招新自我介绍',
      prompt: '你来到感兴趣的社团摊位前，学长正在忙碌。',
      turn1Submitted: true,
      turn1FixedNpcReply: '你好呀，请问对我们社团哪个部门感兴趣？',
      secondPrompt: '看到这条回复后，你会怎么接着说？',
      turn2ClosingNpcReply: '太好了，欢迎周五晚上来参加我们的招新宣讲会！',
      submitted: false,
      submission: {
        taskId: 88,
        blindToken: 'BLIND-1234',
        timepoint: 'BASELINE',
        scenarioCode: 'bt_day1',
        turn1UserText: '学长你好，我想了解一下活动策划部。',
        turn1NpcReply: '你好呀，请问对我们社团哪个部门感兴趣？',
        turn2UserText: '',
        turn2NpcReply: '',
        status: 'TURN1_SUBMITTED',
        submittedAt: '',
      },
    });

    const submitBtSpy = vi.spyOn(intakeApi, 'submitBehavioralTask').mockResolvedValue({
      taskId: 88,
      blindToken: 'BLIND-1234',
      timepoint: 'BASELINE',
      scenarioCode: 'bt_day1',
      turn1UserText: '学长你好，我想了解一下活动策划部。',
      turn1NpcReply: '你好呀，请问对我们社团哪个部门感兴趣？',
      turn2UserText: '我对策划校内活动很感兴趣，能加个联系方式吗？',
      turn2NpcReply: '太好了，欢迎周五晚上来参加我们的招新宣讲会！',
      status: 'SUBMITTED',
      submittedAt: new Date().toISOString(),
    });

    const randomizeSpy = vi.spyOn(intakeApi, 'randomizeTrial').mockResolvedValue({
      ...initialStatus,
      status: 'RANDOMIZED',
      lsasTotalScore: 54,
      meetsLsasThreshold: true,
      baselineCovariatesCompleted: true,
      day1BehavioralTaskCompleted: true,
      eligibleForRandomization: true,
      trialArm: 'MIST',
      studyCode: 'MIST-042',
    });

    const handleEnterTraining = vi.fn();
    const handleClose = vi.fn();

    renderWizard({
      initialStatus,
      onEnterTraining: handleEnterTraining,
      onClose: handleClose,
    });

    const completeScaleInPlayer = async (optionText: string) => {
      await waitFor(() => {
        expect(screen.getByText('开始作答')).toBeDefined();
      });
      fireEvent.click(screen.getByText('开始作答'));
      await waitFor(() => {
        expect(screen.getByText(optionText)).toBeDefined();
      });
      fireEvent.click(screen.getByText(optionText));
      fireEvent.click(screen.getByText('完成并提交'));
      await waitFor(() => {
        expect(screen.getByText('完成并继续')).toBeDefined();
      });
      fireEvent.click(screen.getByText('完成并继续'));
    };

    // Step 2: LSAS-SR opens directly without intermediate step card
    await completeScaleInPlayer('经常');

    // Step 3: Baseline covariates, BFNE-12 & comm_self_efficacy
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '完成基线三项问卷' })).toBeDefined();
    });
    expect(screen.getByText('步骤 3 / 5')).toBeDefined();
    expect(screen.queryByText('第三步：完成基线三项问卷')).toBeNull();

    const baselineHeading = screen.getByRole('heading', { name: '完成基线三项问卷' });
    expect(baselineHeading.className).toContain('text-3xl');
    expect(baselineHeading.className).toContain('font-normal');
    expect(baselineHeading.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');
    expect(baselineHeading.closest('section')).toBeNull();

    const baselineLayout = baselineHeading.closest(
      '[data-testid="baseline-step-layout"]'
    ) as HTMLElement | null;
    expect(baselineLayout).not.toBeNull();
    expect(baselineLayout?.className).toContain('flex-col');
    expect(baselineLayout?.className).toContain('justify-between');

    const baselineRows = baselineLayout!.querySelectorAll('.grouped-info-row');
    expect(baselineRows.length).toBe(3);
    expect(baselineRows[0].textContent).toContain('沟通自我效能量表');
    expect(baselineRows[1].textContent).toContain('BFNE-12 简版负面评价恐惧量表');
    expect(baselineRows[2].textContent).toContain('基线协变量问卷');

    const fillButtons = screen.getAllByText('开始填写');
    expect(fillButtons.length).toBe(3);
    const firstBtnEl = fillButtons[0].closest('md-filled-button') as HTMLElement;
    const secondBtnEl = fillButtons[1].closest('md-filled-button') as HTMLElement;
    const thirdBtnEl = fillButtons[2].closest('md-filled-button') as HTMLElement;
    expect(firstBtnEl).not.toBeNull();
    expect(secondBtnEl).not.toBeNull();
    expect(thirdBtnEl).not.toBeNull();
    expect(firstBtnEl.hasAttribute('disabled')).toBe(false);
    expect(secondBtnEl.hasAttribute('disabled')).toBe(true);
    expect(thirdBtnEl.hasAttribute('disabled')).toBe(true);

    // Complete 1st scale: comm_self_efficacy
    fireEvent.click(fillButtons[0]);
    await completeScaleInPlayer('经常');

    // Complete 2nd scale: bfne_12
    const afterFirstFillBtns = await screen.findAllByText('开始填写');
    expect(afterFirstFillBtns[0].closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    expect(afterFirstFillBtns[1].closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);
    fireEvent.click(afterFirstFillBtns[0]);
    await completeScaleInPlayer('经常');

    // Complete 3rd scale: trial_baseline_covariates
    const remainingFillBtn = await screen.findByText('开始填写');
    const remainingBtnEl = remainingFillBtn.closest('md-filled-button') as HTMLElement;
    expect(remainingBtnEl).not.toBeNull();
    expect(remainingBtnEl.hasAttribute('disabled')).toBe(false);
    fireEvent.click(remainingFillBtn);
    await completeScaleInPlayer('经常');

    const completedOutlinedButtons = Array.from(
      baselineLayout!.querySelectorAll('md-outlined-button')
    );
    expect(completedOutlinedButtons.length).toBe(3);
    expect(completedOutlinedButtons[0].hasAttribute('disabled')).toBe(true);
    expect(completedOutlinedButtons[1].hasAttribute('disabled')).toBe(true);
    expect(completedOutlinedButtons[2].hasAttribute('disabled')).toBe(true);

    await waitFor(() => {
      const nextBtn = screen.getByText('下一步：Day 1 行为任务').closest('md-filled-button');
      expect(nextBtn?.hasAttribute('disabled')).toBe(false);
    });
    fireEvent.click(screen.getByText('下一步：Day 1 行为任务'));

    // Step 4: Behavioral Task Player (overview first, then reused chat UI)
    await waitFor(() => {
      expect(screen.getByText('社团招新自我介绍')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始任务'));

    const turn1Field = (await screen.findByLabelText('第一轮回复')) as HTMLElement & {
      value: string;
    };
    turn1Field.value = '学长你好，我想了解一下活动策划部。';
    fireEvent(turn1Field, new Event('input', { bubbles: true, composed: true }));

    const sendTurn1Btn = document.querySelector(
      'md-filled-icon-button[aria-label="发送第一轮回复"]'
    ) as HTMLElement;
    expect(sendTurn1Btn).not.toBeNull();
    fireEvent.click(sendTurn1Btn);

    await waitFor(() => {
      expect(screen.getByText('你好呀，请问对我们社团哪个部门感兴趣？')).toBeDefined();
    });

    const turn2Field = screen.getByLabelText('第二轮回复') as HTMLElement & { value: string };
    turn2Field.value = '我对策划校内活动很感兴趣，能加个联系方式吗？';
    fireEvent(turn2Field, new Event('input', { bubbles: true, composed: true }));

    const submitBtn = document.querySelector(
      'md-filled-icon-button[aria-label="提交任务"]'
    ) as HTMLElement;
    expect(submitBtn).not.toBeNull();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitBtSpy).toHaveBeenCalledWith(
        'BASELINE',
        '学长你好，我想了解一下活动策划部。',
        '我对策划校内活动很感兴趣，能加个联系方式吗？'
      );
    });

    await waitFor(() => {
      expect(screen.getByText('太好了，欢迎周五晚上来参加我们的招新宣讲会！')).toBeDefined();
    });

    fireEvent.click(screen.getByText('完成任务'));
    await waitFor(() => {
      expect(screen.getByText('下一步：随机分组揭晓')).toBeDefined();
    });
    fireEvent.click(screen.getByText('下一步：随机分组揭晓'));

    // Step 5: Randomization Reveal
    await waitFor(() => {
      expect(randomizeSpy).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(screen.getByText('MIST AI 沟通训练组')).toBeDefined();
    });
    expect(screen.getByText('匿名研究编号：MIST-042')).toBeDefined();

    fireEvent.click(screen.getByText('进入自主训练'));
    expect(handleEnterTraining).toHaveBeenCalled();
    expect(handleClose).toHaveBeenCalled();
  });

  it('displays 步骤 2 / 4 when LSAS-SR screening was already completed on entry', async () => {
    renderWizard({
      initialStatus: {
        status: 'BASELINE_PENDING',
        consentAccepted: true,
        lsasTotalScore: 54,
        meetsLsasThreshold: true,
        baselineCovariatesCompleted: false,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '完成基线三项问卷' })).toBeDefined();
    });
    expect(screen.getByText('步骤 2 / 4')).toBeDefined();
    const progress = document.querySelector('md-linear-progress');
    expect(progress?.getAttribute('value')).toBe('2');
    expect(progress?.getAttribute('max')).toBe('4');
  });

  it('shows 继续 on an uncompleted baseline task when a local draft exists', async () => {
    const draftKey = `intake_draft_${studentNumber}_comm_self_efficacy_BASELINE`;
    localStorage.setItem(
      draftKey,
      JSON.stringify({ answers: { cse_1: 2 }, updatedAt: Date.now() })
    );
    try {
      renderWizard({
        initialStatus: {
          status: 'BASELINE_PENDING',
          consentAccepted: true,
          lsasTotalScore: 54,
          meetsLsasThreshold: true,
          commSelfEfficacyCompleted: false,
          baselineCovariatesCompleted: false,
          day1BehavioralTaskCompleted: false,
          eligibleForRandomization: false,
        },
      });

      await waitFor(() => {
        expect(screen.getByText('继续')).toBeDefined();
      });
      const continueBtn = screen.getByText('继续').closest('md-filled-button');
      expect(continueBtn).not.toBeNull();
      expect(continueBtn?.hasAttribute('disabled')).toBe(false);

      const secondStartBtn = screen.getAllByText('开始填写')[0].closest('md-filled-button');
      expect(secondStartBtn).not.toBeNull();
      expect(secondStartBtn?.hasAttribute('disabled')).toBe(true);
    } finally {
      localStorage.removeItem(draftKey);
    }
  });

  it('restores first task as disabled outlined and unlocks second task when commSelfEfficacyCompleted is true', async () => {
    renderWizard({
      initialStatus: {
        status: 'BASELINE_PENDING',
        consentAccepted: true,
        lsasTotalScore: 54,
        meetsLsasThreshold: true,
        commSelfEfficacyCompleted: true,
        baselineCovariatesCompleted: false,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '完成基线三项问卷' })).toBeDefined();
    });

    const baselineLayout = screen
      .getByRole('heading', { name: '完成基线三项问卷' })
      .closest('[data-testid="baseline-step-layout"]') as HTMLElement;
    const outlinedButtons = baselineLayout.querySelectorAll('md-outlined-button');
    const filledButtons = baselineLayout.querySelectorAll('md-filled-button');

    expect(outlinedButtons.length).toBe(1);
    expect(outlinedButtons[0].hasAttribute('disabled')).toBe(true);
    expect(outlinedButtons[0].textContent).toContain('已完成');

    // First filled button is the unlocked second task (bfne_12); second is locked third task; third is disabled footer CTA
    expect(filledButtons.length).toBe(3);
    expect(filledButtons[0].textContent).toContain('开始填写');
    expect(filledButtons[0].hasAttribute('disabled')).toBe(false);
    expect(filledButtons[1].textContent).toContain('开始填写');
    expect(filledButtons[1].hasAttribute('disabled')).toBe(true);
    expect(filledButtons[2].textContent).toContain('下一步：Day 1 行为任务');
    expect(filledButtons[2].hasAttribute('disabled')).toBe(true);
  });

  it('shows 继续 when cloud draft exists for a task even without localStorage draft', async () => {
    vi.spyOn(intakeApi, 'getDraft').mockImplementation(async (code) => {
      if (code === 'bfne_12') {
        return {
          scaleCode: code,
          answers: { bfne_1: 1 },
          updatedAt: Date.now(),
        };
      }
      return null;
    });

    renderWizard({
      initialStatus: {
        status: 'BASELINE_PENDING',
        consentAccepted: true,
        lsasTotalScore: 54,
        meetsLsasThreshold: true,
        commSelfEfficacyCompleted: true,
        bfne12Completed: false,
        baselineCovariatesCompleted: false,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByText('继续')).toBeDefined();
    });
    const continueBtn = screen.getByText('继续').closest('md-filled-button');
    expect(continueBtn).not.toBeNull();
    expect(continueBtn?.hasAttribute('disabled')).toBe(false);
  });

  it('keeps questionnaire player mounted during exit animation when clicking back arrow', async () => {
    renderWizard({
      initialStatus: {
        status: 'BASELINE_PENDING',
        consentAccepted: true,
        lsasTotalScore: 54,
        meetsLsasThreshold: true,
        commSelfEfficacyCompleted: false,
        baselineCovariatesCompleted: false,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      },
    });

    const startButtons = await screen.findAllByText('开始填写');
    fireEvent.click(startButtons[0]);

    const backButton = await screen.findByLabelText('返回测评列表');
    fireEvent.click(backButton);

    // With AnimatePresence wrapping QuestionnairePlayerPage, the player stays mounted briefly to play exit slide-down
    expect(screen.queryByLabelText('返回测评列表')).not.toBeNull();

    await waitFor(() => {
      expect(screen.queryByLabelText('返回测评列表')).toBeNull();
    });
  });

  it('shows 下一步：随机分组揭晓 immediately without auto-advancing when Day 1 behavioral task is already submitted despite stale flag', async () => {
    const getStatusSpy = vi.spyOn(intakeApi, 'getOnboardingStatus');
    vi.spyOn(intakeApi, 'getBehavioralTaskDefinition').mockResolvedValue({
      timepoint: 'BASELINE',
      dayNumber: 1,
      scenarioCode: 'SCENE_BASELINE_V1',
      title: '社团招新现场主动沟通',
      prompt: '模拟社团招新现场，请主动开口完成 2 轮简短互动。',
      turn1FixedNpcReply: '听起来不错，你平时最想参与哪类活动？',
      turn2ClosingNpcReply: '谢谢你的分享，期待后续一起合作！',
      rubric: {
        totalMax: 4,
        criteria: [],
      },
      submitted: true,
      submission: {
        taskId: 77,
        blindToken: 'BLIND-077',
        timepoint: 'BASELINE',
        scenarioCode: 'SCENE_BASELINE_V1',
        turn1UserText: '第一轮已提交',
        turn1NpcReply: '听起来不错，你平时最想参与哪类活动？',
        turn2UserText: '第二轮已提交',
        turn2NpcReply: '谢谢你的分享，期待后续一起合作！',
        status: 'SUBMITTED',
        submittedAt: '2026-12-21T10:00:00Z',
      },
    });

    renderWizard({
      initialStatus: {
        status: 'BASELINE_PENDING',
        consentAccepted: true,
        lsasTotalScore: 54,
        meetsLsasThreshold: true,
        commSelfEfficacyCompleted: true,
        baselineCovariatesCompleted: true,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /查看记录/ })).toBeDefined();
    });
    expect(screen.getByText('下一步：随机分组揭晓')).toBeDefined();
    expect(getStatusSpy).not.toHaveBeenCalled();
  });

  it('closes wizard when user backs out of directly launched LSAS-SR overview', async () => {
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(
      makeScaleDetail('lsas_sr', 'LSAS-SR 社交焦虑量表', 'lsas_1')
    );
    const onClose = vi.fn();

    renderWizard({
      onClose,
      initialStatus: {
        status: 'CONSENTED',
        consentAccepted: true,
        baselineCovariatesCompleted: false,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });

    fireEvent.click(screen.getByLabelText('返回测评列表'));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('shows retry button instead of re-opening LSAS-SR when syncTrialScreening fails', async () => {
    const initialStatus: TrialOnboardingStatusDto = {
      status: 'CONSENTED',
      consentAccepted: true,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    };
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(
      makeScaleDetail('lsas_sr', 'LSAS-SR 社交焦虑量表', 'lsas_1')
    );
    const syncSpy = vi
      .spyOn(intakeApi, 'syncTrialScreening')
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({
        ...initialStatus,
        status: 'BASELINE_PENDING',
        lsasTotalScore: 52,
        meetsLsasThreshold: true,
      });

    renderWizard({ initialStatus });

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));
    await waitFor(() => {
      expect(screen.getByText('经常')).toBeDefined();
    });
    fireEvent.click(screen.getByText('经常'));
    fireEvent.click(screen.getByText('完成并提交'));
    await waitFor(() => {
      expect(screen.getByText('完成并继续')).toBeDefined();
    });
    fireEvent.click(screen.getByText('完成并继续'));

    await waitFor(() => {
      expect(screen.getByText('重试同步筛查结果')).toBeDefined();
    });
    expect(syncSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('重试同步筛查结果'));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '完成基线三项问卷' })).toBeDefined();
    });
    expect(syncSpy).toHaveBeenCalledTimes(2);
  });

  it('shows completed LSAS-SR overview instead of SCALE_ALREADY_COMPLETED error and advances to Step 3', async () => {
    const initialStatus: TrialOnboardingStatusDto = {
      status: 'CONSENTED',
      consentAccepted: true,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    };

    vi.spyOn(intakeApi, 'prepareTrialAssessment').mockRejectedValue(
      new Error('SCALE_ALREADY_COMPLETED')
    );
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(
      makeScaleDetail('lsas_sr', 'LSAS-SR 社交焦虑量表', 'lsas_1')
    );
    const syncSpy = vi.spyOn(intakeApi, 'syncTrialScreening').mockResolvedValue({
      ...initialStatus,
      status: 'BASELINE_PENDING',
      lsasTotalScore: 54,
      meetsLsasThreshold: true,
    });

    renderWizard({ initialStatus });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'LSAS-SR 社交焦虑量表' })).toBeDefined();
    });

    expect(screen.queryByText('问卷加载失败')).toBeNull();
    expect(screen.queryByText('SCALE_ALREADY_COMPLETED')).toBeNull();
    expect(screen.getByText('已完成')).toBeDefined();

    fireEvent.click(screen.getByText('继续下一步'));

    await waitFor(() => {
      expect(syncSpy).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '完成基线三项问卷' })).toBeDefined();
    });
  });

  it('shows blocking overlay while submitting consent, undims on reject, and retries via snackbar', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const firstAttempt = new Promise<TrialOnboardingStatusDto>((_resolve, reject) => {
      rejectFirst = reject;
    });
    vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue({
      status: null,
      consentAccepted: false,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    });
    const consentSpy = vi
      .spyOn(intakeApi, 'recordTrialConsent')
      .mockReturnValueOnce(firstAttempt)
      .mockResolvedValueOnce({
        status: 'CONSENTED',
        consentAccepted: true,
        baselineCovariatesCompleted: false,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      });

    renderWizard();

    await waitFor(() => {
      expect(screen.getByText('研究知情同意书')).toBeDefined();
    });

    fireEvent.click(document.querySelector('md-checkbox')!);
    fireEvent.click(screen.getByText('同意并继续').closest('md-filled-button') as HTMLElement);

    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();

    rejectFirst(new Error('同意书提交失败'));

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('同意书提交失败')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => {
      expect(consentSpy).toHaveBeenCalledTimes(2);
      expect(consentSpy).toHaveBeenNthCalledWith(2, true);
      expect(intakeApi.prepareTrialAssessment).toHaveBeenCalledWith('BASELINE', 'lsas_sr');
    });
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
  });

  it('shows retryable error state instead of resetting to Step 1 on non-404 onboarding status failure', async () => {
    const serverError = Object.assign(new Error('入组状态服务异常'), { status: 500 });
    vi.spyOn(intakeApi, 'getOnboardingStatus').mockRejectedValueOnce(serverError);

    renderWizard();

    expect(await screen.findByText('入组状态服务异常')).toBeDefined();
    expect(screen.queryByText('研究知情同意书')).toBeNull();
  });
});
