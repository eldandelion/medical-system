import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { intakeApi, ScaleSummaryDto } from '../api/intakeApi';
import { useAuth } from './AuthContext';

export type AssessmentFilterType = 'all' | 'unfinished' | 'completed';

export const ASSESSMENT_FILTER_ITEMS: { label: string; value: AssessmentFilterType }[] = [
  { label: '全部', value: 'all' },
  { label: '未完成', value: 'unfinished' },
  { label: '已完成', value: 'completed' },
];

export interface AssessmentScrollContextType {
  isScrolled: boolean;
  setIsScrolled: (scrolled: boolean) => void;
}

export const AssessmentScrollContext = createContext<AssessmentScrollContextType | undefined>(undefined);

export interface AssessmentContextType {
  scales: ScaleSummaryDto[];
  loading: boolean;
  error: string | null;
  totalCount: number;
  completedCount: number;
  remainingCount: number;
  isAllCompleted: boolean;
  refreshScales: () => Promise<void>;
  filter: AssessmentFilterType;
  setFilter: (filter: AssessmentFilterType) => void;
  isScrolled: boolean;
  setIsScrolled: (scrolled: boolean) => void;
}

export const AssessmentContext = createContext<AssessmentContextType | undefined>(undefined);

export const AssessmentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { student, token } = useAuth();
  const studentNumber = student?.studentNumber ?? null;

  const [scales, setScales] = useState<ScaleSummaryDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<AssessmentFilterType>('all');
  const [isScrolled, setIsScrolled] = useState<boolean>(false);
  const requestIdRef = useRef<number>(0);

  const refreshScales = useCallback(async () => {
    const reqId = ++requestIdRef.current;

    if (!studentNumber || !token) {
      setScales([]);
      setFilter('all');
      setIsScrolled(false);
      setLoading(false);
      setError(null);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const list = await intakeApi.getScales();
      if (reqId !== requestIdRef.current) return;
      setScales(list);
    } catch (err: unknown) {
      if (reqId !== requestIdRef.current) return;
      console.error('Failed to load scales:', err);
      setError(err instanceof Error ? err.message : '获取问卷列表失败');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [studentNumber, token]);

  useEffect(() => {
    void refreshScales();
  }, [refreshScales]);

  const { totalCount, completedCount, remainingCount, isAllCompleted } = useMemo(() => {
    const total = scales.length;
    let completed = 0;
    let remaining = 0;
    for (const s of scales) {
      if (s.status === 'COMPLETED') {
        completed += 1;
      } else if (s.status !== 'SKIPPED') {
        remaining += 1;
      }
    }
    return {
      totalCount: total,
      completedCount: completed,
      remainingCount: remaining,
      isAllCompleted: total > 0 && remaining === 0,
    };
  }, [scales]);

  const scrollValue = useMemo<AssessmentScrollContextType>(
    () => ({ isScrolled, setIsScrolled }),
    [isScrolled]
  );

  const value = useMemo<AssessmentContextType>(
    () => ({
      scales,
      loading,
      error,
      totalCount,
      completedCount,
      remainingCount,
      isAllCompleted,
      refreshScales,
      filter,
      setFilter,
      isScrolled,
      setIsScrolled,
    }),
    [
      scales,
      loading,
      error,
      totalCount,
      completedCount,
      remainingCount,
      isAllCompleted,
      refreshScales,
      filter,
      isScrolled,
    ]
  );

  return (
    <AssessmentContext.Provider value={value}>
      <AssessmentScrollContext.Provider value={scrollValue}>
        {children}
      </AssessmentScrollContext.Provider>
    </AssessmentContext.Provider>
  );
};

export const useAssessmentScroll = (): AssessmentScrollContextType => {
  const scrollContext = useContext(AssessmentScrollContext);
  if (scrollContext) {
    return scrollContext;
  }
  return {
    isScrolled: false,
    setIsScrolled: () => {},
  };
};

export const useAssessments = (): AssessmentContextType => {
  const context = useContext(AssessmentContext);
  if (!context) {
    return {
      scales: [],
      loading: false,
      error: null,
      totalCount: 0,
      completedCount: 0,
      remainingCount: 0,
      isAllCompleted: false,
      refreshScales: async () => {},
      filter: 'all',
      setFilter: () => {},
      isScrolled: false,
      setIsScrolled: () => {},
    };
  }
  return context;
};
