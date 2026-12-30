import React, { useEffect, useState, useCallback } from 'react';
import '@material/web/textfield/outlined-text-field.js';
import '@material/web/radio/radio.js';
import '@material/web/checkbox/checkbox.js';
import { intakeApi, AssessmentCatalogItem, StaffStudentDto } from '../api/intakeApi';
import { getEventTargetValue } from '../utils/errorMessage';
import { useSnackbar } from '../contexts/SnackbarContext';
import { PrimaryButton, TextButton } from '../components/common/Buttons';
import { ErrorState } from '../components/common/AsyncStates';
import { TeacherDispatchTabSkeleton } from '../components/common/TabSkeletons';

export const TeacherDispatchPage: React.FC = () => {
  const { showSnackbar } = useSnackbar();
  const [catalog, setCatalog] = useState<AssessmentCatalogItem[]>([]);
  const [students, setStudents] = useState<StaffStudentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState<string>('');
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(new Set());
  const [dueDate, setDueDate] = useState<string>('');
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [c, s] = await Promise.all([
        intakeApi.getAssessmentCatalog(),
        intakeApi.getStaffStudents(),
      ]);
      const enabled = c.filter(item => item.isEnabled !== false);
      setCatalog(enabled);
      if (enabled.length > 0) setScale(enabled[0].batteryCode);
      setStudents(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleStudent = (id: string) => {
    setSelectedStudents(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = students.filter(s =>
    !normalizedSearch ||
    s.name.toLowerCase().includes(normalizedSearch) ||
    (s.studentNumber || '').toLowerCase().includes(normalizedSearch)
  );
  const allFilteredSelected = filtered.length > 0 && filtered.every(s => selectedStudents.has(s.id));

  const submit = async () => {
    if (!scale || selectedStudents.size === 0) return;
    setSubmitting(true);
    const targetIds = Array.from(selectedStudents);
    const results = await Promise.allSettled(
      targetIds.map(sid =>
        intakeApi.assignAssessment(Number(sid), scale, dueDate || undefined)
      )
    );
    let ok = 0;
    const failedIds = new Set<string>();
    let firstErrorMsg: string | null = null;
    results.forEach((res, idx) => {
      if (res.status === 'fulfilled') {
        ok++;
      } else {
        failedIds.add(targetIds[idx]);
        console.error('Failed to assign assessment for student', targetIds[idx], res.reason);
        if (!firstErrorMsg && res.reason instanceof Error && res.reason.message) {
          firstErrorMsg = res.reason.message;
        }
      }
    });
    const fail = failedIds.size;
    setSubmitting(false);
    setSelectedStudents(failedIds);
    showSnackbar({
      message:
        fail > 0
          ? `发放完成：成功 ${ok} 人，失败 ${fail} 人${firstErrorMsg ? `（${firstErrorMsg}）` : ''}`
          : `发放完成：成功 ${ok} 人`,
      variant: fail > 0 ? 'error' : undefined,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-bold text-[var(--md-sys-color-on-surface)]">发放问卷</h2>

      {error && (
        <ErrorState
          message={error}
          onRetry={load}
          className="p-4 text-left rounded-2xl"
        />
      )}

      {loading ? (
        <TeacherDispatchTabSkeleton includeChrome={false} />
      ) : (
        <>
          <div className="rounded-2xl bg-[var(--md-sys-color-surface-container)] p-4 flex flex-col gap-3">
            <div className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">选择量表</div>
            {catalog.length === 0 ? (
              <div className="text-sm text-[var(--md-sys-color-on-surface-variant)]">暂无可用量表</div>
            ) : (
              <div className="flex flex-col gap-1">
                {catalog.map(c => (
                  <label
                    key={c.batteryCode}
                    className="flex items-center gap-3 min-h-[44px] py-2 px-1 text-sm cursor-pointer select-none rounded-lg hover:bg-[var(--md-sys-color-surface-container-high)]"
                  >
                    <md-radio
                      name="scale"
                      checked={scale === c.batteryCode}
                      value={c.batteryCode}
                      onChange={() => setScale(c.batteryCode)}
                      className="shrink-0"
                    ></md-radio>
                    <span className="text-[var(--md-sys-color-on-surface)] font-medium">
                      {c.title}（{c.questionCount} 题 · 约 {c.duration}）
                    </span>
                  </label>
                ))}
              </div>
            )}

            <div className="pt-1">
              <md-outlined-text-field
                label="截止日期（可选）"
                type="date"
                value={dueDate}
                onInput={(e: Event) => setDueDate(getEventTargetValue(e))}
                className="w-full"
              ></md-outlined-text-field>
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--md-sys-color-surface-container)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                选择学生（已选 {selectedStudents.size} 人）
              </div>
              <TextButton
                label={allFilteredSelected ? '取消全选' : '全选'}
                className="min-h-[44px] px-3 text-sm font-medium"
                onClick={() =>
                  setSelectedStudents(
                    allFilteredSelected ? new Set() : new Set(filtered.map(s => s.id))
                  )
                }
              />
            </div>

            <div>
              <md-outlined-text-field
                label="搜索学生"
                placeholder="搜索姓名或学号"
                value={search}
                onInput={(e: Event) => setSearch(getEventTargetValue(e))}
                className="w-full"
              >
                <md-icon slot="leading-icon">search</md-icon>
              </md-outlined-text-field>
            </div>

            <div className="max-h-72 overflow-y-auto flex flex-col gap-0.5">
              {filtered.map(s => (
                <label
                  key={s.id}
                  className="flex items-center gap-3 min-h-[44px] py-2 px-1 text-sm cursor-pointer select-none rounded-lg hover:bg-[var(--md-sys-color-surface-container-high)]"
                >
                  <md-checkbox
                    checked={selectedStudents.has(s.id)}
                    onChange={() => toggleStudent(s.id)}
                    className="shrink-0"
                  ></md-checkbox>
                  <span className="text-[var(--md-sys-color-on-surface)] font-medium">
                    {s.name}（{s.studentNumber}）
                  </span>
                </label>
              ))}
              {filtered.length === 0 && (
                <div className="py-4 text-center text-sm text-[var(--md-sys-color-on-surface-variant)]">没有匹配的学生</div>
              )}
            </div>
          </div>

          <PrimaryButton
            label={submitting ? '发放中…' : `发放给 ${selectedStudents.size} 名学生`}
            className="w-full mt-1 h-12 min-h-[48px] px-6 text-base font-medium rounded-full"
            disabled={submitting || !scale || selectedStudents.size === 0}
            onClick={submit}
          />
        </>
      )}
    </div>
  );
};
