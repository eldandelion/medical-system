/**
 * Referrals Page (Mobile MD3)
 * Root page for "就医转诊" tab displaying segmented filter chips, referral cards, and full details modal
 */

import React, { Suspense } from 'react';
import { useReferrals } from '../contexts/ReferralContext';
import { REFERRAL_FILTER_ITEMS, ReferralFilter } from '../utils/referralConstants';
import { getTargetTabForStatus } from '../utils/referralRouting';
import { lazyNamed } from '../utils/lazyWithRetry';
import { SegmentedButton } from '../components/common/Buttons';
import { EmptyState, ErrorState, LoadingState } from '../components/common/AsyncStates';
import { ReferralsTabSkeleton } from '../components/common/TabSkeletons';
import { ChunkErrorBoundary } from '../components/common/ChunkErrorBoundary';
import { ReferralCard } from '../components/referrals/ReferralCard';

const ReferralDetailsFullScreen = lazyNamed(
  () => import('../components/referrals/ReferralDetailsFullScreen'),
  'ReferralDetailsFullScreen',
);

export const ReferralsPage: React.FC = () => {
  const {
    filteredReferrals,
    filter,
    setFilter,
    loading,
    error,
    refreshReferrals,
    isScrolled,
    selectedReferralId,
    setSelectedReferralId,
    activeDetailsTab,
    setActiveDetailsTab,
  } = useReferrals();

  const handleCardClick = (referralId: string) => {
    setSelectedReferralId(referralId);
    setActiveDetailsTab('overview');
  };

  const handleStatusBadgeClick = (referralId: string, status: string) => {
    setSelectedReferralId(referralId);
    setActiveDetailsTab(getTargetTabForStatus(status));
  };

  return (
    <>
      {/* Fullscreen Details Modal Takeover */}
      {selectedReferralId && (
        <ChunkErrorBoundary fallbackMessage="转诊详情加载失败，请重试">
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                <LoadingState message="正在加载转诊详情..." />
              </div>
            }
          >
            <ReferralDetailsFullScreen
              referralId={selectedReferralId}
              initialTab={activeDetailsTab}
              onClose={() => setSelectedReferralId(null)}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      <div className="space-y-4">
        <h2 className="sr-only">转诊进度</h2>
        {/* Segmented Filter */}
        <div
          className={`-mx-4 sm:-mx-5 px-4 sm:px-5 pt-5 sm:pt-6 pb-3 bg-[var(--md-sys-color-surface)] flex justify-start transition-opacity duration-200 ${
            isScrolled ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <SegmentedButton
            items={REFERRAL_FILTER_ITEMS}
            selectedValue={filter}
            onChange={(val) => setFilter(val as ReferralFilter)}
          />
        </div>

        {/* Referrals List Body */}
        {loading ? (
          <ReferralsTabSkeleton includeChrome={false} />
        ) : error ? (
          <ErrorState message={error} onRetry={refreshReferrals} />
        ) : filteredReferrals.length === 0 ? (
          <EmptyState
            icon={filter === 'closed' ? 'inventory_2' : 'medical_services'}
            message={
              filter === 'in_progress'
                ? '暂无进行中的转诊'
                : filter === 'closed'
                ? '暂无已结案转诊'
                : '暂无转诊记录'
            }
          />
        ) : (
          <div className="space-y-3.5">
            {filteredReferrals.map((referral) => (
              <ReferralCard
                key={referral.id}
                referral={referral}
                onClick={() => handleCardClick(referral.id)}
                onStatusClick={(status) => handleStatusBadgeClick(referral.id, status)}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
};
