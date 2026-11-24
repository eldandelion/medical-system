import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataTable, ColumnDefinition } from '../common/DataTable';
import { RecordHeader } from './RecordHeader';
import { STATUS_STYLES, STATUS_LABELS, STATUS_DOT_STYLES, REFERRAL_TYPE_LABELS } from '../../config/styleConstants';
import { StatusBadge } from '../common/StatusBadge';

import { enrichReferralStatus } from '../../utils/referralUtils';
import { useAuth } from '../../contexts/AuthContext';

import { Referral } from '../../types';

export const getRecordIcon = (type: string): string => {
  switch (type) {
    case '初诊转诊':
      return 'clinical_notes';
    case '随访':
      return 'forum';
    default:
      return 'description';
  }
};

interface RecordsViewProps {
  onRecordSelect?: (record: Referral) => void;
  selectedRecordId?: string;
  header?: (loading: boolean) => React.ReactNode;
}

export function RecordsView({ onRecordSelect, selectedRecordId, header }: RecordsViewProps) {
  const { session } = useAuth();
  const { data: recordsData, isLoading: loading } = useQuery<Referral[]>({
    queryKey: ['/api/referrals', session.token],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}/api/referrals`.replace('//api', '/api'), {
        headers: { 'Authorization': `Bearer ${session.token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch referrals');
      const rawData = await res.json();
      return rawData.map((r: any) => enrichReferralStatus(r));
    }
  });
  const records = recordsData || [];

  const columns: ColumnDefinition<Referral>[] = [
    {
      key: 'type',
      label: '类型',
      width: 'w-[30%]',
      render: (item, isSelected) => (
        <div className="flex items-center gap-4">
          <span
            className="material-symbols-outlined text-[18px] shrink-0"
            style={{ 
              color: isSelected ? 'inherit' : 'var(--md-sys-color-on-surface-variant)', 
              fontVariationSettings: isSelected ? "'FILL' 1" : "'FILL' 0" 
            }}
          >
            {getRecordIcon(item.type)}
          </span>
          <span className="text-[14px] font-normal truncate">{REFERRAL_TYPE_LABELS[item.type] || item.type}</span>
        </div>
      )
    },
    {
      key: 'details',
      label: '详情',
      width: 'flex-1',
      render: (item, isSelected) => (
        <div className="flex flex-col justify-center">
          <span className="text-[14px] truncate">{item.title}</span>
          <span className={`text-[12px] ${isSelected ? 'opacity-90' : 'opacity-70'} mt-0.5`}>
            {item.date.split('T')[0]}
          </span>
        </div>
      )
    },
    {
      key: 'status',
      label: '状态',
      width: 'w-[20%]',
      render: (item, isSelected) => {
        const displayStatus = item.displayStatus || item.status;
        const label = STATUS_LABELS[displayStatus] || displayStatus;
        return (
          <div className="flex items-center">
            <StatusBadge
              containerClassName={STATUS_STYLES[displayStatus] || STATUS_STYLES.default}
              dotColorClass={STATUS_DOT_STYLES[displayStatus] || STATUS_DOT_STYLES.default}
              label={label}
              isSelected={isSelected}
            />
          </div>
        );
      }
    },
    {
      key: 'actions',
      label: '',
      width: 'w-[40px]',
      render: () => (
        <div className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity">
          <md-icon-button className="scale-75">
            <md-icon>more_vert</md-icon>
          </md-icon-button>
        </div>
      )
    }
  ];

  return (
    <>
      {header && header(loading)}
      <div className="w-full flex flex-col pt-4 overflow-y-auto custom-scrollbar">
      <div className="px-6">
        <RecordHeader title="精神医学记录" />
      </div>
      
      <div className="mt-2">
        {loading && records.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center min-h-[200px]">
            {/* @ts-ignore */}
            <md-circular-progress indeterminate></md-circular-progress>
            <span className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-4">正在加载记录...</span>
          </div>
        ) : records.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center min-h-[200px] text-[var(--md-sys-color-on-surface-variant)]">
            <span className="material-symbols-outlined text-[48px] opacity-50">description</span>
            <span className="text-[14px] mt-4">暂无记录</span>
          </div>
        ) : (
          <DataTable 
            columns={columns} 
            data={records} 
            onRowClick={onRecordSelect} 
            selectedId={selectedRecordId} 
          />
        )}
      </div>
      </div>
    </>
  );
}
