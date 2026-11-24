import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { PrimaryButton, OutlinedButton, TertiaryButton } from '../common/Buttons';
import { useCreationOverlay } from '../../contexts/CreationContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { useAuth } from '../../contexts/AuthContext';
import { GenericDialog } from '../common/GenericDialog';
import { Student, ClinicalStatusType, SevereRiskFactorType } from '../../types';
import { CLINICAL_STATUS_OPTIONS, RISK_FACTOR_OPTIONS } from '../../config/referralConstants';
import { RISK_LEVEL_STYLES } from '../../config/styleConstants';
import { AttachmentList } from '../common/AttachmentList';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { uploadFileDirect } from '../../api/files';

export function ReferralCreationForm({ onClose, initialData }: { onClose: () => void; initialData?: Partial<{
  studentId: string;
  title: string;
  reason: string;
  riskLevel: string;
  clinicalStatus: ClinicalStatusType[];
  severeRiskFactors: SevereRiskFactorType[];
  attachments: { name: string; size: string; fileId?: number }[];
}> }) {
  const { viewState, setHeaderActions, setOnCloseInterceptor } = useCreationOverlay();
  const { showSnackbar } = useSnackbar();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const isFullscreen = viewState === 'FULLSCREEN';

  const [isCloseWarningOpen, setIsCloseWarningOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  
  // Safely grab the portal slot inside an effect to keep the render pure
  const [progressSlot, setProgressSlot] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setProgressSlot(document.getElementById('creation-progress-slot'));
  }, []);

  const initialStudentId = initialData?.studentId ? String(initialData.studentId) : '';
  const initialTitle = initialData?.title || '';
  const initialReason = initialData?.reason || '';

  const [formData, setFormData] = React.useState({
    studentId: initialStudentId,
    title: initialTitle,
    reason: initialReason,
    riskLevel: initialData?.riskLevel || 'LOW',
    clinicalStatus: initialData?.clinicalStatus || (['MEDICATED', 'PRIOR_THERAPY'] as ClinicalStatusType[]),
    severeRiskFactors: initialData?.severeRiskFactors || ([] as SevereRiskFactorType[]),
    attachments: initialData?.attachments || [] as { name: string; size: string; fileId?: number }[]
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const uploaded = await uploadFileDirect(file, 'REFERRAL_ATTACHMENT', session?.token);
        setFormData(prev => ({
          ...prev,
          attachments: [...prev.attachments, uploaded]
        }));
      }
      showSnackbar({ message: '附件上传成功', duration: 3000 });
    } catch (err: any) {
      showSnackbar({ message: err.message || '文件上传失败', duration: 4000 });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Keep a mutable ref of formData to avoid re-registering the close interceptor on every keystroke
  const formDataRef = React.useRef(formData);
  React.useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  const [errors, setErrors] = React.useState({
    studentId: false,
    title: false,
    reason: false,
    riskLevel: false
  });

  // Replace manual useEffect fetching with react-query
  const { data: students = [], isLoading: loading } = useQuery<Student[]>({
    queryKey: ['/api/students', session?.token],
    queryFn: async () => {
      const apiUrl = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api/students`;
      const res = await fetch(apiUrl, {
        headers: { 'Authorization': `Bearer ${session?.token || ''}` }
      });
      if (!res.ok) throw new Error('Failed to fetch students');
      return res.json();
    }
  });

  const handleSubmit = async (actionType: 'draft' | 'submit') => {
    if (actionType === 'submit') {
      const newErrors = {
        studentId: !formData.studentId,
        title: !formData.title.trim(),
        reason: !formData.reason.trim(),
        riskLevel: !formData.riskLevel
      };

      setErrors(newErrors);

      if (Object.values(newErrors).some(isError => isError)) {
        showSnackbar({ message: '请填写所有必填字段', duration: 3000 });
        return;
      }
    }

    setIsSubmitting(true);
    
    try {
      const apiUrl = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api/referrals`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.token || ''}`
        },
        body: JSON.stringify({ ...formData, actionType })
      });

      setIsSubmitting(false);

      if (res.status === 403 || res.status === 401) {
        showSnackbar({ message: '权限不足', duration: 3000 });
        return;
      }

      if (!res.ok) {
        throw new Error('API Error');
      }
      queryClient.invalidateQueries();
      onClose();
      showSnackbar({
        message: actionType === 'draft' ? '草稿已保存' : '转诊申请已成功提交',
        duration: 4000
      });
    } catch (error) {
      setIsSubmitting(false);
      showSnackbar({ message: '提交失败，请稍后重试', duration: 3000 });
    }
  };

  // Register close interceptor safely without constant re-registration
  React.useEffect(() => {
    setOnCloseInterceptor(() => () => {
      const currentData = formDataRef.current;
      const isDirty =
        currentData.studentId !== initialStudentId ||
        currentData.title.trim() !== initialTitle.trim() ||
        currentData.reason.trim() !== initialReason.trim();
      if (isDirty) {
        setIsCloseWarningOpen(true);
        return false; // intercept close
      }
      return true; // allow close
    });
    return () => setOnCloseInterceptor(null);
  }, [setOnCloseInterceptor, initialStudentId, initialTitle, initialReason]);

  const studentSelectRef = React.useRef<(HTMLElement & { value?: string }) | null>(null);

  React.useEffect(() => {
    if (studentSelectRef.current && formData.studentId) {
      studentSelectRef.current.value = String(formData.studentId);
    }
  }, [students, formData.studentId]);

  React.useEffect(() => {
    if (isFullscreen) {
      setHeaderActions(
        <div className="flex items-center gap-3 mr-4">
          <OutlinedButton label="保存草稿" onClick={() => handleSubmit('draft')} disabled={isSubmitting} />
          <PrimaryButton label={isSubmitting ? "提交中" : "提交"} onClick={() => handleSubmit('submit')} disabled={isSubmitting} />
        </div>
      );
    } else {
      setHeaderActions(null);
    }
    return () => {
      setHeaderActions(null);
    };
  }, [isFullscreen, setHeaderActions, isSubmitting]);

  const selectedStudent = students.find(s => String(s.id) === String(formData.studentId));

  return (
    <>
      <div className="flex flex-col h-full bg-[var(--md-sys-color-surface)] relative">
        {isSubmitting && progressSlot && ReactDOM.createPortal(
        <md-linear-progress
          indeterminate
          className="w-full block"
        ></md-linear-progress>,
        progressSlot
      )}
      <div className={`flex-1 overflow-y-auto p-6 ${isFullscreen ? 'pb-8' : 'pb-32'}`}>
        <div className="max-w-3xl mx-auto flex flex-col gap-10">

          <section className="flex flex-col gap-6">
            <h3 className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)] flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px]">person_search</span>
              转诊学生选择
            </h3>
            <div className="relative">
              <md-outlined-select
                ref={studentSelectRef as React.RefObject<HTMLElement>}
                label={loading ? '正在加载学生列表...' : '选择学生'}
                className="w-full relative"
                value={formData.studentId}
                onChange={(e: React.SyntheticEvent) => {
                  const target = e.target as HTMLSelectElement;
                  const val = target.value;
                  setFormData(prev => ({ ...prev, studentId: val }));
                  if (errors.studentId) setErrors(prev => ({ ...prev, studentId: false }));
                }}
                disabled={loading || students.length === 0 || isSubmitting}
                error={errors.studentId || undefined}
                error-text="此项为必填项"
              >
                {students.map((student) => {
                  const studentIdStr = String(student.id);
                  const displayId = student.studentNumber || studentIdStr;
                  const isSelected = studentIdStr === String(formData.studentId);
                  return (
                    <md-select-option key={studentIdStr} value={studentIdStr} selected={isSelected || undefined}>
                      <div slot="headline">{student.name}</div>
                      <div slot="supporting-text" className="text-[12px] opacity-70">
                        {displayId} • {student.major}
                      </div>
                    </md-select-option>
                  );
                })}
              </md-outlined-select>
            </div>

            {selectedStudent && (
              <div className="border border-[var(--md-sys-color-outline-variant)] rounded-[12px] p-6 bg-[var(--md-sys-color-surface)]">
                <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_auto] gap-6 items-center">
                  <div className="flex flex-col">
                    <span className="text-[14px] font-medium tracking-[0.1px] text-[var(--md-sys-color-on-surface-variant)]">学号</span>
                    <span className="text-[16px] leading-[24px] tracking-[0.5px] text-[var(--md-sys-color-on-surface)] mt-1">
                      {selectedStudent.studentNumber || selectedStudent.id}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[14px] font-medium tracking-[0.1px] text-[var(--md-sys-color-on-surface-variant)]">专业</span>
                    <span className="text-[16px] leading-[24px] tracking-[0.5px] text-[var(--md-sys-color-on-surface)] mt-1">
                      {selectedStudent.major}
                    </span>
                  </div>
                  <div className="flex flex-col items-start justify-center">
                    <span className="text-[14px] font-medium tracking-[0.1px] text-[var(--md-sys-color-on-surface-variant)] mb-2">风险因素</span>
                    <div className={`px-3 py-1 rounded-full flex items-center gap-1 font-bold text-[12px] uppercase tracking-[0.5px] shrink-0 whitespace-nowrap ${RISK_LEVEL_STYLES[selectedStudent.riskLevel as keyof typeof RISK_LEVEL_STYLES]}`}>
                      <md-icon style={{ fontSize: '16px' }}>
                        {selectedStudent.riskLevel === 'HIGH' ? 'warning' : 'info'}
                      </md-icon>
                      <span>
                        {selectedStudent.riskLevel === 'HIGH' ? '高风险' : '中低风险'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-6">
            <h3 className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)] flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px]">assignment</span>
              临床背景
            </h3>
            <md-outlined-text-field
              label="标题"
              className="w-full"
              value={formData.title}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                const val = target.value;
                setFormData(prev => ({ ...prev, title: val }));
                if (errors.title) setErrors(prev => ({ ...prev, title: false }));
              }}
              disabled={isSubmitting}
              error={errors.title || undefined}
              error-text="此项为必填项"
            >
            </md-outlined-text-field>
            <md-outlined-text-field
              type="textarea"
              rows={4}
              label="转诊原因"
              className="w-full"
              supporting-text={`* 字数限制: ${formData.reason.length}/500`}
              maxLength={500}
              value={formData.reason}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                const val = target.value;
                setFormData(prev => ({ ...prev, reason: val }));
                if (errors.reason) setErrors(prev => ({ ...prev, reason: false }));
              }}
              disabled={isSubmitting}
              error={errors.reason || undefined}
              error-text="此项为必填项"
            >
            </md-outlined-text-field>
          </section>

          <section className="flex flex-col gap-6">
            <h3 className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)] flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px]">medical_information</span>
              分诊评估分类
            </h3>
            <div className="flex flex-col gap-3">
              <span className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">风险等级</span>
              <div className="flex border border-[var(--md-sys-color-outline)] rounded-full overflow-hidden w-fit">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setFormData(prev => ({ ...prev, riskLevel: 'LOW' }));
                    if (errors.riskLevel) setErrors(prev => ({ ...prev, riskLevel: false }));
                  }}
                  className={`px-6 py-2.5 text-[14px] font-medium transition-colors border-r border-[var(--md-sys-color-outline)] ${formData.riskLevel === 'LOW' ? RISK_LEVEL_STYLES['LOW'] : 'hover:bg-[var(--md-sys-color-surface-variant)] text-[var(--md-sys-color-on-surface)]'}`}
                >低风险</button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setFormData(prev => ({ ...prev, riskLevel: 'MEDIUM' }));
                    if (errors.riskLevel) setErrors(prev => ({ ...prev, riskLevel: false }));
                  }}
                  className={`px-6 py-2.5 text-[14px] font-medium transition-colors border-r border-[var(--md-sys-color-outline)] ${formData.riskLevel === 'MEDIUM' ? RISK_LEVEL_STYLES['MEDIUM'] : 'hover:bg-[var(--md-sys-color-surface-variant)] text-[var(--md-sys-color-on-surface)]'}`}
                >中风险</button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setFormData(prev => ({ ...prev, riskLevel: 'HIGH' }));
                    if (errors.riskLevel) setErrors(prev => ({ ...prev, riskLevel: false }));
                  }}
                  className={`px-6 py-2.5 text-[14px] font-medium transition-colors ${formData.riskLevel === 'HIGH' ? RISK_LEVEL_STYLES['HIGH'] : 'hover:bg-[var(--md-sys-color-surface-variant)] text-[var(--md-sys-color-on-surface)]'}`}
                >高风险</button>
              </div>
              {errors.riskLevel && <span className="text-[12px] text-[var(--md-sys-color-error)] mt-1">此项为必填项</span>}
            </div>

            <div className="flex flex-col gap-3 mt-2">
              <span className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">临床就诊状态</span>
              <md-chip-set>
                {CLINICAL_STATUS_OPTIONS.map(status => (
                  <md-filter-chip
                    key={status.value}
                    label={status.label}
                    selected={formData.clinicalStatus.includes(status.value) ? true : undefined}
                    disabled={isSubmitting}
                    onClick={() => {
                      setFormData(prev => ({
                        ...prev,
                        clinicalStatus: prev.clinicalStatus.includes(status.value)
                          ? prev.clinicalStatus.filter(s => s !== status.value)
                          : [...prev.clinicalStatus, status.value]
                      }));
                    }}
                  ></md-filter-chip>
                ))}
              </md-chip-set>
            </div>

            <div className="flex flex-col gap-3 pt-2">
              <span className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">严重风险因素</span>
              <md-chip-set>
                {RISK_FACTOR_OPTIONS.map(factor => (
                  <md-filter-chip
                    key={factor.value}
                    label={factor.label}
                    selected={formData.severeRiskFactors.includes(factor.value) ? true : undefined}
                    disabled={isSubmitting}
                    onClick={() => {
                      setFormData(prev => ({
                        ...prev,
                        severeRiskFactors: prev.severeRiskFactors.includes(factor.value)
                          ? prev.severeRiskFactors.filter(f => f !== factor.value)
                          : [...prev.severeRiskFactors, factor.value]
                      }));
                    }}
                  ></md-filter-chip>
                ))}
              </md-chip-set>
            </div>
          </section>

          <section className="flex flex-col gap-6">
            <h3 className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)] flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px]">attachment</span>
              附件列表
            </h3>

            <div className="flex flex-col gap-4">
              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  multiple
                  onChange={handleFileChange}
                />
                <md-filled-tonal-button
                  className="[&::part(button)]:px-0"
                  disabled={isSubmitting || isUploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <md-icon slot="icon" className="ml-4">upload</md-icon>
                  <span className="mr-4">{isUploading ? '上传中...' : '上传附件'}</span>
                </md-filled-tonal-button>
              </div>
              <AttachmentList
                title="已上传文件"
                attachments={formData.attachments}
                onDelete={(file) => setFormData(prev => ({
                  ...prev,
                  attachments: prev.attachments.filter(f => f.name !== file.name)
                }))}
              />
            </div>
          </section>
        </div>
      </div>

      {!isFullscreen && (
          <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] z-10 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
            <div className="flex items-center justify-end gap-4 w-full">
              <OutlinedButton label="保存草稿" onClick={() => handleSubmit('draft')} disabled={isSubmitting} />
              <PrimaryButton label={isSubmitting ? "提交中..." : "提交"} onClick={() => handleSubmit('submit')} disabled={isSubmitting} />
            </div>
          </div>
        )}
    </div>
    
    <GenericDialog
      open={isCloseWarningOpen}
      onClose={() => setIsCloseWarningOpen(false)}
      title="确认关闭？"
      actions={
        <>
          <TertiaryButton label="取消" onClick={() => setIsCloseWarningOpen(false)} />
          <PrimaryButton label="确认关闭" onClick={() => {
            setIsCloseWarningOpen(false);
            onClose();
          }} />
        </>
      }
    >
      <p className="text-[var(--md-sys-color-on-surface-variant)]">您有未保存的数据，关闭后将丢失。是否确认关闭？</p>
    </GenericDialog>
    </>
  );
}
